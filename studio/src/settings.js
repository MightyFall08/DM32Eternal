// Live radio settings: the ones the radio's own Settings menu holds that the debug link can read and set
// (RadioFoundry debuglink.md, GET_VIEW sections 7/9/14 and radio request 24). A change applies at once and the
// radio saves it itself, so these never go through the codeplug write.
import { parseKv } from "../engine/flasher/link.js";

const MS = "ms", S = "s";

// id: the radio request 24 setting id; view: the GET_VIEW key; names: how the view spells an enum
export const SETTINGS = [
	{ group: "Transmit", key: "tot_s", id: 1, label: "Transmit time-out", type: "num", unit: S, min: 0, max: 65535, help: "0 = never. Used by channels without their own time-out." },
	{ group: "Transmit", key: "tot_warn_s", id: 2, label: "Time-out warning", type: "num", unit: S, min: 0, max: 255, help: "Beep this long before the time-out. 0 = none." },
	{ group: "Transmit", key: "bcl", id: 3, label: "Busy channel lockout (FM)", type: "enum", options: ["Off", "Any carrier", "Wrong tone"], names: ["off", "carrier", "wrong_tone"] },
	{ group: "Transmit", key: "roger_beep", id: 4, label: "Roger beep (FM)", type: "enum", options: ["Off", "Tone", "MDC1200"] },
	{ group: "Transmit", key: "tx_inhibit", id: 5, label: "Block all transmit", type: "bool" },
	{ group: "VOX", key: "vox", id: 13, label: "VOX", type: "enum", options: ["Off", "Channels that allow it", "All FM channels"], names: ["off", "channel", "all"] },
	{ group: "VOX", key: "vox_level", id: 14, label: "Sensitivity", type: "num", min: 0, max: 10, help: "1 needs a loud voice, 10 keys easily." },
	{ group: "VOX", key: "vox_tail_ms", id: 15, label: "Hang time", type: "num", unit: MS, min: 0, max: 65535 },
	{ group: "Scan", key: "scan_resume", id: 6, label: "Resume", type: "enum", options: ["After hold time", "When carrier drops", "Stop on signal"], names: ["time", "carrier", "stop"] },
	{ group: "Scan", key: "scan_hold_s", id: 7, label: "Hold time", type: "num", unit: S, min: 0, max: 255 },
	{ group: "Scan", key: "scan_delay_ms", id: 8, label: "Resume delay", type: "num", unit: MS, min: 0, max: 65535 },
	{ group: "Scan", key: "scan_priority", id: 10, label: "Priority (revisit start channel)", type: "bool" },
	{ group: "Scan", key: "scan_beep", id: 19, label: "Beep when scan stops", type: "bool" },
	{ group: "Scan", key: "dual_delay_ms", id: 30, label: "Dual watch resume delay", type: "num", unit: MS, min: 0, max: 10000 },
	{ group: "Sound", key: "beep_level", id: 11, label: "Beep volume", type: "num", unit: "%", min: 0, max: 100 },
	{ group: "Sound", key: "key_beep", id: 12, label: "Key beep", type: "bool" },
	{ group: "Power", key: "rx_save", id: 16, label: "Battery save", type: "enum", options: ["Off", "Light (200 ms)", "Medium (400 ms)", "Strong (800 ms)"] },
	{ group: "Power", key: "rx_save_idle_s", id: 17, label: "Battery save starts after", type: "num", unit: S, min: 0, max: 65535 },
	{ group: "Power", key: "battery_off_s", id: 18, label: "Power off at critical battery after", type: "num", unit: S, min: 0, max: 65535, help: "0 = never." },
	{ group: "DMR", key: "reply_s", id: 20, label: "Talkback window", type: "reply", min: 0, max: 30, help: "Seconds a reply goes back to the caller. Or use the codeplug's hang times." },
	{ group: "Display", key: "theme", id: 39, label: "Theme", type: "enum", options: ["Dark", "Light", "High contrast", "Night (red)", "Black/orange"], source: "storage", view: "settings.theme" },
	{ group: "Location", key: "gps", id: 37, label: "GPS", type: "bool", source: "aprs", view: "pos.gps_on" },
];

export const GROUPS = [...new Set(SETTINGS.map((s) => s.group))];

async function section(link, n) {
	const data = await link.request(9, Uint8Array.of(n));
	// GET_VIEW: a timestamp (u32) and the next section byte, then key=value text
	return parseKv(new TextDecoder().decode(data.subarray(5)));
}

function fromView(s, raw) {
	if (raw === undefined || raw === "") return undefined;
	if (s.type === "reply") return raw === "codeplug" ? 255 : Number(raw);
	if (s.names) {
		const i = s.names.indexOf(raw);
		return i >= 0 ? i : Number(raw);
	}
	if (s.type === "bool") return raw === "1" || raw === "on" || raw === "true" ? 1 : 0;
	const n = Number(raw);
	return Number.isFinite(n) ? n : undefined;
}

// {key: value} for every setting the radio reports; a setting it doesn't report is absent
export async function readSettings(link) {
	const views = { features: await section(link, 7) };
	try { views.storage = await section(link, 9); } catch { views.storage = {}; }
	try { views.aprs = await section(link, 14); } catch { views.aprs = {}; }
	const out = {};
	for (const s of SETTINGS) {
		const v = fromView(s, views[s.source || "features"][s.view || "set." + s.key]);
		if (v !== undefined) out[s.key] = v;
	}
	return out;
}

export function validSetting(s, v) {
	if (!Number.isInteger(v)) return false;
	if (s.type === "bool") return v === 0 || v === 1;
	if (s.type === "enum") return v >= 0 && v < s.options.length;
	if (s.type === "reply") return v === 255 || (v >= s.min && v <= s.max);
	return v >= s.min && v <= s.max;
}

// One setting to the radio; a refusal (status 4: not in this build or no hardware for it) throws with the reason
export async function applySetting(link, s, v) {
	if (!validSetting(s, v)) throw new Error(`${s.label}: out of range`);
	try {
		await link.request(10, Uint8Array.of(24, s.id, v & 0xFF, (v >>> 8) & 0xFF));
	} catch (e) {
		const why = { 2: "the radio refused the value", 4: "not available on this radio or firmware", 7: "the radio is busy (transmitting?)" }[e.status];
		throw new Error(`${s.label}: ${why || e.message}`);
	}
}

// ---------- The radio's whole Settings menu over USB (firmware wx3+: debug-link command 0x27) ----------
// Every row exactly as the radio's own menu shows it: its group, name, kind, current value, choices and range. A change
// goes to the radio's UI, which stores and applies it as the menu's OK would.
export const CMD_SETTINGS = 0x27;
const OP = { GROUPS: 0, ROWS: 1, CHOICES: 2, SET: 3 };
export const ROW = { TOGGLE: 0, LIST: 1, NUMBER: 2, ACTION: 3 };

// Old live settings the menu doesn't have: still shown (through radio request 24) next to the menu's groups
export const USB_ONLY = ["tot_warn_s", "bcl", "tx_inhibit", "vox", "scan_resume", "scan_hold_s", "scan_delay_ms", "scan_priority", "scan_beep", "rx_save", "rx_save_idle_s", "battery_off_s"];

const text = (b) => new TextDecoder().decode(b);
const lines = (b) => text(b).split("\n").filter(Boolean);

export function parseRow(line, g) {
	const m = /^r(\d+)=(-?\d+),(\d+),(-?\d+),([01]),(-?\d+),(-?\d+),(-?\d+),(\d+)\|([^|]*)\|([^|]*)\|(.*)$/.exec(line);
	if (!m) return null;
	const n = (k) => Number(m[k]);
	return { g, i: n(1), type: n(2), id: n(3), value: n(4), dim: m[5] === "1", min: n(6), max: n(7), step: n(8), count: n(9), name: m[10], unit: m[11], shown: m[12] };
}

async function rows(link, g) {
	const out = [];
	for (let first = 0, guard = 0; guard < 16; guard++) {
		let next = null;
		for (const l of lines(await link.request(CMD_SETTINGS, Uint8Array.of(OP.ROWS, g, first)))) {
			if (l.startsWith("next=")) next = Number(l.slice(5));
			else { const r = parseRow(l, g); if (r) out.push(r); }
		}
		if (next === null || next <= first) break;
		first = next;
	}
	return out;
}

async function choices(link, g, i) {
	const out = [];
	for (let first = 0, guard = 0; guard < 16; guard++) {
		let next = null;
		for (const l of lines(await link.request(CMD_SETTINGS, Uint8Array.of(OP.CHOICES, g, i, first)))) {
			if (l.startsWith("next=")) next = Number(l.slice(5));
			else if (l.startsWith("c=")) { const bar = l.indexOf("|"); out.push([Number(l.slice(2, bar)), l.slice(bar + 1)]); }
		}
		if (next === null || next <= first) break;
		first = next;
	}
	return out;
}

// [{name, rows}] or null when the firmware has no settings command (older than wx3)
export async function readMenu(link) {
	let head;
	try {
		head = lines(await link.request(CMD_SETTINGS, Uint8Array.of(OP.GROUPS)));
	} catch (e) {
		if (e.status === 1 || e.status === 4 || e.status === 2) return null;	// unknown command / not built
		throw e;
	}
	const groups = [];
	for (const l of head) {
		const m = /^g(\d+)=(\d+)\|(.*)$/.exec(l);
		if (m) groups.push({ g: Number(m[1]), name: m[3], rows: [] });
	}
	for (const gr of groups) {
		gr.rows = await rows(link, gr.g);
		for (const r of gr.rows) if (r.type === ROW.LIST) r.choices = await choices(link, gr.g, r.i);
	}
	return groups;
}

// Re-read one group (values and what's greyed out can change with a setting: Mic AGC dims Mic gain), keeping the
// choices already read
export async function readGroup(link, g, old) {
	const fresh = await rows(link, g);
	for (const r of fresh) {
		if (r.type !== ROW.LIST) continue;
		const was = old?.find((o) => o.id === r.id && o.i === r.i);
		r.choices = was?.choices ?? await choices(link, g, r.i);
	}
	return fresh;
}

export function validRow(r, v) {
	if (!Number.isInteger(v) || r.dim || r.type === ROW.ACTION) return false;
	if (r.type === ROW.TOGGLE) return v === 0 || v === 1;
	if (r.type === ROW.LIST) return (r.choices || []).some(([x]) => x === v);
	return v >= r.min && v <= r.max;
}

// A number snapped to the row's step, as the radio's editor moves
export function snapRow(r, v) {
	if (r.type !== ROW.NUMBER || r.step <= 1) return Math.round(v);
	const s = r.min + Math.round((v - r.min) / r.step) * r.step;
	return Math.min(r.max, Math.max(r.min, s));
}

export async function setRow(link, r, v) {
	if (!validRow(r, v)) throw new Error(`${r.name}: not a value it takes`);
	const p = new Uint8Array(6);
	p[0] = OP.SET; p[1] = r.id;
	new DataView(p.buffer).setInt32(2, v, true);
	try {
		await link.request(CMD_SETTINGS, p);
	} catch (e) {
		const why = { 2: "the radio refused the value", 3: "the radio is busy, try again", 4: "not on this firmware" }[e.status];
		throw new Error(`${r.name}: ${why || e.message}`);
	}
}
