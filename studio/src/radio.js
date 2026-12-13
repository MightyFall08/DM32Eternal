// The radio on the cable: connect, read, plan and write the codeplug, and the live settings. The safety steps are
// the RadioFoundry editor's (editor/app.js): prepare a radio fresh from stock firmware, notice a swapped radio, read
// before write so only changed blocks go, keep the settings area's radio-only parts, verify after writing.
import { SerialStream, serialSupported, serialApi, RFOUNDRY_USB, knownRadioPort, browserErrorKey, frame, parseFrames } from "../engine/flasher/link.js";
import { CpsSerial, TransportError, estimate } from "../engine/codeplug/transport.js";
import { FastError } from "../engine/codeplug/fastlink.js";
import { FakeCpsRadio } from "../engine/codeplug/fakecps.js";
import { CodeplugImage } from "../engine/codeplug/image.js";
import { writeBaseline, settingsForWrite } from "../engine/editor/files.js";
import { bootColorForWrite } from "../engine/codeplug/bootimage.js";
import { concat } from "../engine/flasher/bytes.js";
import radiosJson from "../engine/radios.json";
import { readSettings, applySetting, readMenu, readGroup, setRow, CMD_SETTINGS } from "./settings.js";
import DEMO_MENU from "./demomenu.json";

const RADIOS = radiosJson.radios;
const CABLES = [0x0403, 0x1A86, 0x10C4, 0x067B].map((usbVendorId) => ({ usbVendorId }));

const ERRORS = {
	no_serial: "This browser can't reach USB serial ports. Use Chrome or Edge on Windows, Linux or macOS.",
	programming_locked: "Programming is locked on the radio. Unlock it in Settings → My radio, then try again.",
	no_answer: "The radio didn't answer. Check it's switched on normally (not in update mode) and the cable is seated.",
	storage_claim_failed: "The radio couldn't prepare its settings storage.",
};

export function radioErrorText(e) {
	if (e instanceof TransportError) return ERRORS[e.code] || `Radio error: ${e.code}`;
	if (e instanceof FastError && e.status === "no answer") return ERRORS.no_answer;
	if (e?.name === "NotFoundError" && !/disconnect/i.test(e.message || "")) return null;
	if (browserErrorKey(e)) return `The serial port failed: ${e.message}. Close any other program using the port, replug the cable and try again.`;
	return e?.message || String(e);
}

// A simulated DM-32UV for trying the app without a radio: the editor's fake CPS radio plus the live settings
class DemoRadio extends FakeCpsRadio {
	constructor(image) {
		super({ board: "DM-32UV", base: 0x700000, end: 0xF00000, image, features: "FM,DMR,YSF,P25,NXDN,M17,DSTAR,SIG_TONES,SPLASH_COLOR" });
		this.settings = { tot_s: 180, tot_warn_s: 10, bcl: "off", roger_beep: 0, tx_inhibit: 0, vox: "off", vox_level: 5,
			vox_tail_ms: 1500, scan_resume: "carrier", scan_hold_s: 5, scan_delay_ms: 2000, scan_priority: 0, scan_beep: 0,
			dual_delay_ms: 1000, beep_level: 50, key_beep: 1, rx_save: 0, rx_save_idle_s: 10, battery_off_s: 0, reply_s: "codeplug" };
		this.theme = 4;
		this.gps = 1;
		this.menu = structuredClone(DEMO_MENU);
	}

	// Debug-link command 0x27 (the radio's Settings rows), answered from a menu like the radio's
	menuAnswer(seq, p) {
		const ok = (t) => frame(0x80 | CMD_SETTINGS, seq, concat(new Uint8Array([0]), new TextEncoder().encode(t)));
		const bad = () => frame(0x80 | CMD_SETTINGS, seq, new Uint8Array([2]));
		const shown = (r) => r.t === 0 ? (r.v ? "On" : "Off") : r.t === 1 ? (r.c.find(([v]) => v === r.v)?.[1] ?? String(r.v)) : `${r.v}${r.unit || ""}`;
		if (p[0] === 0) return ok(`groups=${this.menu.length}\n` + this.menu.map((g, k) => `g${k}=${g.rows.length}|${g.name}\n`).join(""));
		const g = this.menu[p[1]];
		if (p[0] === 1 && g) {
			// eight rows a reply, so the paging is exercised too
			const first = p[2], rows = g.rows.slice(first, first + 8);
			return ok(rows.map((r, k) => `r${first + k}=${r.t},${r.id},${r.v},${r.dim},${r.min},${r.max},${r.step},${r.c?.length || 0}|${r.name}|${r.unit || ""}|${shown(r)}\n`).join("") +
				(first + 8 < g.rows.length ? `next=${first + 8}\n` : ""));
		}
		if (p[0] === 2 && g && g.rows[p[2]]?.c) return ok(g.rows[p[2]].c.slice(p[3]).map(([v, n]) => `c=${v}|${n}\n`).join(""));
		if (p[0] === 3) {
			const v = new DataView(p.buffer, p.byteOffset).getInt32(2, true);
			const r = this.menu.flatMap((x) => x.rows).find((x) => x.id === p[1]);
			if (!r || r.dim || (r.t === 0 && v !== 0 && v !== 1) || (r.t === 1 && !r.c.some(([x]) => x === v)) || (r.t === 2 && (v < r.min || v > r.max))) return bad();
			r.v = v;
			return frame(0x80 | CMD_SETTINGS, seq, new Uint8Array([0]));
		}
		return bad();
	}

	answer(req) {
		if (req[0] === 0xA5) {
			const f = parseFrames(req)[0];
			const kv = (o) => concat(new Uint8Array([0, 0, 0, 0, 0, 0]), new TextEncoder().encode(Object.entries(o).map(([k, v]) => `${k}=${v}`).join("\n")));
			if (f?.cmd === CMD_SETTINGS) return this.menuAnswer(f.seq, f.payload);
			if (f?.cmd === 0x09) {
				const n = f.payload[0];
				if (n === 7) return frame(0x89, f.seq, kv(Object.fromEntries(Object.entries(this.settings).map(([k, v]) => ["set." + k, v]))));
				if (n === 9) return frame(0x89, f.seq, kv({ "settings.theme": this.theme }));
				if (n === 14) return frame(0x89, f.seq, kv({ "pos.gps_on": this.gps }));
			}
			if (f?.cmd === 0x0A && f.payload[0] === 24) {
				const [, id, lo, hi] = f.payload, v = lo | (hi << 8);
				const names = { 3: ["off", "carrier", "wrong_tone"], 6: ["time", "carrier", "stop"], 13: ["off", "channel", "all"] };
				const keys = { 1: "tot_s", 2: "tot_warn_s", 3: "bcl", 4: "roger_beep", 5: "tx_inhibit", 6: "scan_resume", 7: "scan_hold_s",
					8: "scan_delay_ms", 10: "scan_priority", 11: "beep_level", 12: "key_beep", 13: "vox", 14: "vox_level", 15: "vox_tail_ms",
					16: "rx_save", 17: "rx_save_idle_s", 18: "battery_off_s", 19: "scan_beep", 20: "reply_s", 30: "dual_delay_ms" };
				if (id === 39) this.theme = v;
				else if (id === 37) this.gps = v;
				else if (keys[id]) this.settings[keys[id]] = names[id] ? names[id][v] : id === 20 && v === 255 ? "codeplug" : v;
				else return frame(0x8A, f.seq, new Uint8Array([4]));
				return frame(0x8A, f.seq, new Uint8Array([0]));
			}
		}
		return super.answer(req);
	}
}

export class RadioSession {
	constructor() {
		this.conn = null;
		this.demo = null;
		this.busy = false;
	}

	get connected() { return !!this.conn; }
	get label() { return this.conn ? (this.demo ? "Demo DM-32UV" : this.conn.radio.name) : null; }
	get features() { return this.conn?.probe.features ?? null; }

	useDemo(seedImage) {
		this.demo = new DemoRadio(seedImage ?? CodeplugImage.blank().bytes);
	}

	async exclusive(fn) {
		if (this.busy) throw new Error("The radio is busy with another operation.");
		this.busy = true;
		try { return await fn(); } finally { this.busy = false; }
	}

	async connect() {
		if (this.conn?.transport.lost) await this.drop();
		if (this.conn) return this.conn;
		let stream, cable = false;
		if (this.demo) stream = this.demo.stream();
		else {
			if (!serialSupported()) throw new TransportError("no_serial");
			const known = await knownRadioPort([RFOUNDRY_USB, ...CABLES]);
			let port = known?.port;
			if (!port) {
				try { port = await serialApi().requestPort({}); }
				catch (e) { if (e?.name === "NotFoundError") return null; throw e; }
			}
			const info = port.getInfo?.() || {};
			cable = !(info.usbVendorId === RFOUNDRY_USB.usbVendorId && info.usbProductId === RFOUNDRY_USB.usbProductId);
			stream = known?.stream || await SerialStream.open(port);
		}
		const tr = new CpsSerial(stream, { cable });
		try {
			const { radio, probe } = await tr.identify(RADIOS);
			const cp = radio.codeplug;
			const sized = tr.end < cp.end - cp.base ? { ...radio, codeplug: { ...cp, end: cp.base + tr.end } } : radio;
			this.conn = { transport: tr, radio: sized, probe, image: null, uid: null, cable };
			return this.conn;
		} catch (e) {
			await tr.close();
			throw e;
		}
	}

	async drop() {
		if (!this.conn) return;
		try { await this.conn.transport.close(); } catch { /* already gone */ }
		this.conn = null;
	}

	// A different radio on the same cable: forget the last one's bytes, so the write reads first
	async onLine(c) {
		const uid = await c.transport.who(RADIOS);
		if (c.image && (!uid || uid !== c.uid)) c.image = null;
		c.uid = uid;
	}

	// read({askPin, progress, signal}) -> {image, restricted}
	async read({ askPin, progress, signal }) {
		return this.exclusive(async () => {
			try {
				const c = await this.connect();
				if (!c) return null;
				await this.onLine(c);
				const restricted = c.transport.needsReadPin;
				if (restricted) {
					const pin = await askPin();
					if (!pin) return null;
					try { await c.transport.beginProtectedRead(new TextEncoder().encode(pin)); }
					catch (e) { throw e; }
				}
				// the ID database (contact names for caller IDs) can be megabytes: left on the radio, untouched by writes
				const img = await c.transport.read({ iddb: false, signal, cache: c.image, progress });
				c.image = img.clone();
				c.imageRestricted = restricted;
				return { image: img, restricted };
			} catch (e) {
				await this.drop();
				throw e;
			} finally {
				this.conn?.transport.endProtectedRead?.();
			}
		});
	}

	// Phase one of a write: connect, prepare, read the baseline and plan. Returns {bytes, blocks, seconds, run}; run()
	// does the write. Nothing is sent before run().
	async planWrite(file, { model, fromRadio, confirmPrepare, progress, signal }) {
		return this.exclusive(async () => {
			try {
				const c = await this.connect();
				if (!c) return null;
				await c.transport.identify(RADIOS);
				if (c.transport.probe.version?.programming_locked === "1") throw new TransportError("programming_locked");
				if (c.storage?.region !== "ours") {
					c.storage = await c.transport.storage();
					if (c.storage?.region === "foreign") {
						if (!await confirmPrepare()) return null;
						if (!await c.transport.claimStorage()) throw new TransportError("storage_claim_failed");
						c.storage = { region: "ours" };
					}
				}
				await this.onLine(c);
				await writeBaseline(c, () => c.transport.read({ iddb: false, signal, progress }), false);
				settingsForWrite(file.bytes, c.image.bytes, model, { fromRadio, stockAes: false });
				if (c.transport.colorSplash) bootColorForWrite(file.bytes, c.image.bytes, model.base?.bytes, model.general, !fromRadio);
				const p = await c.transport.plan(file, c.image, { iddb: false });
				return {
					bytes: p.bytes, blocks: p.plan.length, seconds: estimate(p.bytes, c.cable, p.blocks),
					run: (prog, sig) => this.runWrite(c, file, prog, sig),
				};
			} catch (e) {
				await this.drop();
				throw e;
			}
		});
	}

	async runWrite(c, file, progress, signal) {
		return this.exclusive(async () => {
			try {
				const r = await c.transport.write(file, c.image, { iddb: false, signal, progress: (n, t) => progress(n, t, "Writing") });
				await c.transport.verify(file, r.plan, { progress: (n, t) => progress(n, t, "Verifying") });
				await c.transport.finish();
				c.image = file.clone();
				return r;
			} catch (e) {
				await this.drop();
				throw e;
			}
		});
	}

	async readSettings() {
		return this.exclusive(async () => {
			const c = await this.connect();
			if (!c) return null;
			if (c.transport.probe.version?.programming_locked === "1") throw new TransportError("programming_locked");
			return readSettings(c.transport.link);
		});
	}

	// The radio's whole Settings menu (null: firmware before wx3)
	async readMenu() {
		return this.exclusive(async () => {
			const c = await this.connect();
			if (!c) return null;
			if (c.transport.probe.version?.programming_locked === "1") throw new TransportError("programming_locked");
			return readMenu(c.transport.link);
		});
	}

	// One row to the radio; the radio's UI takes it on its next pass, so its group is read back a moment later
	async setRow(r, v, oldRows) {
		return this.exclusive(async () => {
			const c = await this.connect();
			if (!c) return null;
			await setRow(c.transport.link, r, v);
			await new Promise((ok) => setTimeout(ok, this.demo ? 30 : 250));
			return readGroup(c.transport.link, r.g, oldRows);
		});
	}

	async applySetting(s, v) {
		return this.exclusive(async () => {
			const c = await this.connect();
			if (!c) return;
			await applySetting(c.transport.link, s, v);
		});
	}
}
