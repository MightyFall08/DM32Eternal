import { h, icon, toast, modal, confirm, withProgress, download, pickFile, pickFiles } from "./ui.js";
import { exportOne, exportZip, expand, importFiles, kindOf, copySettings, copyableGroups, COPY_GROUPS, problemText as csvProblemText, TABLE_NAMES } from "./transfer.js";
import { Doc, channelMode } from "./doc.js";
import { RadioSession, radioErrorText } from "./radio.js";
import { SETTINGS, GROUPS, validSetting, ROW, USB_ONLY, snapRow } from "./settings.js";
import { roomValid } from "./rooms.js";
import { newChannel, newContact, remove, numberAll } from "../engine/codeplug/model.js";
import { setKind } from "../engine/codeplug/channelmodes.js";
import { DT_VD2 } from "../engine/codeplug/mode_ysf.js";

// A new YSF channel: DN (V/D mode 2), what Yaesu radios and MMDVM hotspots use, not the codec's V/D-1 default
function makeYsf(m, c) {
	setKind(m, c, 6);
	c.params = { ...c.params, dt: DT_VD2 };
}
import { KINDS, kindRow, offeredKinds } from "../engine/codeplug/modes.js";
import { LIMITS, POWER_NAMES } from "../engine/codeplug/records.js";
import { mhz, parseFreq, parseTone } from "../engine/codeplug/fields.js";
import { parseSpec, formatSpec } from "../engine/editor/modefields.js";
import { openFile, saveBytes, datedName, saveDraft, loadDraft, clearDraft, imageFrom } from "../engine/editor/files.js";
import { CodeplugImage } from "../engine/codeplug/image.js";
import STRINGS from "./strings.json";
import { buildDemo } from "./demo.js";
import { DESIGNS, ACCENTS, renderDesign, renderPicture, drawPreview } from "./splash.js";

const VERSION = "1.1.0";
// The firmware flasher: DM32Eternal's own copy of the DM32 web flasher, on the project site (it needs https for Web Serial)
const FLASHER_URL = "https://mightyfall08.github.io/DM32Eternal/flash/";
const t = (k, p = {}) => (STRINGS[k] ?? k.replace(/^editor\.[a-z0-9]+\./, "").replace(/_/g, " ")).replace(/\{(\w+)\}/g, (_, x) => p[x] ?? "");
const label = (s) => (typeof s === "string" && s.startsWith("editor.") ? t(s) : s);

const S = {
	doc: Doc.blank(),
	radio: new RadioSession(),
	view: "channels",
	sel: new Set(),		// selected channels
	open: null,			// channel in the drawer
	filter: "",
	modeFilter: "all",
	zone: null,			// zone shown in Zones
	live: null,			// live settings read from the radio
	liveState: {},		// per-setting status text
	lastAnchor: null,
	memberSel: new Set(),
	contactSel: new Set(),	// selected contacts	// selected channels in the zone shown
	memberAnchor: null,
};
const M = () => S.doc.model;

// ---------- edits ----------

function edit(fn, { quiet = false } = {}) {
	const ok = S.doc.change(fn);
	if (ok !== false) {
		draftSoon();
		render();
	}
	return ok;
}

let draftTimer = null;
function draftSoon() {
	clearTimeout(draftTimer);
	draftTimer = setTimeout(() => {
		try {
			saveDraft({ bytes: saveBytes(S.doc.encode()), name: S.doc.name, at: new Date().toISOString(), app: "dm32studio" });
		} catch { /* a draft that can't encode is skipped */ }
	}, 800);
}

function undo() { if (S.doc.undo()) { relink(); render(); } }
function redo() { if (S.doc.redo()) { relink(); render(); } }

// After the model is rebuilt (undo, read, open), selections point at old objects: map them by number
function relink() {
	const byNum = new Map(M().channels.map((c) => [c.number, c]));
	S.sel = new Set([...S.sel].map((c) => byNum.get(c.number)).filter(Boolean));
	S.open = S.open ? byNum.get(S.open.number) ?? null : null;
	S.contactSel = new Set();
	S.memberSel = new Set([...S.memberSel].map((c) => (typeof c === "number" ? c : byNum.get(c.number))).filter(Boolean));
	S.zone = S.zone ? M().zones.find((z) => z.name === S.zone.name) ?? M().zones[0] ?? null : M().zones[0] ?? null;
}

function setDoc(doc) {
	S.doc = doc;
	S.sel = new Set();
	S.contactSel = new Set();
	S.memberSel = new Set();
	S.open = null;
	S.zone = doc.model.zones[0] ?? null;
	render();
}

// ---------- radio actions ----------

async function guard(what, fn) {
	try {
		return await fn();
	} catch (e) {
		if (e?.name === "AbortError" || /abort/i.test(e?.message || "")) return toast(`${what} stopped.`, "info");
		console.error(what, e);
		const msg = radioErrorText(e);
		if (msg) toast(`${what} failed: ${msg}`, "bad");
	} finally {
		renderTop();
	}
}

async function readRadio() {
	if (S.doc.dirty && !(await confirm("Read from radio", "Reading replaces your unsaved edits. Continue?", "Read"))) return;
	await guard("Read", async () => {
		const res = await withProgress("Reading the radio", (set, signal) =>
			S.radio.read({ askPin, signal, progress: (n, tot) => set(n, tot, "Reading codeplug") }));
		if (!res) return;
		setDoc(new Doc(res.image, { name: S.radio.demo ? "demo-radio" : "dm32-radio", fromRadio: true, restricted: res.restricted }));
		const m = M();
		toast(`Read ${m.channels.length} channels, ${m.zones.length} zones, ${m.contacts.length} contacts${S.doc.rooms.length ? `, ${S.doc.rooms.length} rooms` : ""}.`, "ok");
	});
}

async function askPin() {
	const input = h("input", { type: "password", inputmode: "numeric", maxlength: "6", autocomplete: "off", placeholder: "6 digits", autofocus: true });
	const v = await modal("Programming PIN", [h("p", {}, "This radio protects its keys with a programming PIN. Enter it to read everything, or cancel."), input],
		[{ label: "Cancel", value: null }, { label: "Read", kind: "primary", value: () => input.value, check: () => /^\d{6}$/.test(input.value) }]);
	return v || null;
}

async function writeRadio() {
	const problems = S.doc.problems(S.radio.features).filter((p) => p.level === "error");
	if (problems.length) {
		toast(`Fix ${problems.length} problem${problems.length > 1 ? "s" : ""} before writing.`, "bad");
		return showProblems();
	}
	let file;
	try { file = S.doc.encode(); } catch (e) { return toast(e.message, "bad"); }
	await guard("Write", async () => {
		const plan = await withProgress("Comparing with the radio", (set, signal) => S.radio.planWrite(file, {
			model: M(), fromRadio: S.doc.fromRadio, signal, progress: (n, tot) => set(n, tot, "Reading current codeplug"),
			confirmPrepare: () => confirm("Prepare the radio", "This radio still holds its original firmware's settings storage. It must be prepared once before RadioFoundry can save. Your channels aren't touched.", "Prepare"),
		}));
		if (!plan) return;
		if (!plan.blocks) {
			S.doc.settle(file);
			relink();
			render();
			return toast("The radio already has this codeplug. Nothing to write.", "ok");
		}
		const backup = h("input", { type: "checkbox", checked: true, id: "wb" });
		const changes = S.doc.changes();
		const body = [
			h("p", {}, `${plan.blocks} block${plan.blocks > 1 ? "s" : ""} of the radio's memory will be updated (${plan.bytes < 1024 ? plan.bytes + " bytes" : (plan.bytes / 1024).toFixed(1) + " KB"}), about ${plan.seconds} s.`),
			changesView(changes),
			h("label", { class: "check" }, backup, " Download a backup of the radio's current codeplug first"),
		];
		const go = await modal("Write to radio", body, [{ label: "Cancel", value: false }, { label: "Write", kind: "primary", value: true }], { wide: true });
		if (!go) return;
		if (backup.checked && S.radio.conn?.image) download(`${datedName("dm32-before-write")}.bin`, saveBytes(S.radio.conn.image));
		await withProgress("Writing to the radio", (set, signal) => plan.run(set, signal));
		S.doc.settle(file);
		S.doc.fromRadio = true;
		relink();
		render();
		toast("Written and verified.", "ok");
	});
}

function changesView(changes) {
	if (!changes.length) return h("p", { class: "muted" }, "No changes to channels, zones, contacts or rooms (other bytes differ, such as settings the radio changed itself).");
	const sym = { add: "+", remove: "−", change: "~" };
	return h("div", { class: "changes" }, changes.map(({ area, lines }) => h("div", { class: "change-area" },
		h("div", { class: "change-title" }, area, h("span", { class: "muted" }, ` ${lines.length}`)),
		lines.slice(0, 40).map((l) => h("div", { class: `change ${l.op}` }, h("span", { class: "sym" }, sym[l.op]), h("span", {}, l.text),
			l.was && l.op === "change" ? h("span", { class: "was" }, `was ${l.was}`) : null)),
		lines.length > 40 ? h("div", { class: "muted small" }, `…and ${lines.length - 40} more`) : null)));
}

async function disconnect() {
	await S.radio.drop();
	S.live = null;
	S.menu = null;
	renderTop();
	if (S.view === "radio") render();
}

async function toggleDemo() {
	await S.radio.drop();
	if (S.radio.demo) {
		S.radio.demo = null;
		toast("Demo radio off. Read and Write now use the USB cable.");
	} else {
		S.radio.useDemo(buildDemo().bytes);
		toast("Demo radio on: Read, Write and live settings talk to a simulated DM-32UV.", "ok");
	}
	S.live = null;
	S.menu = null;
	render();
}

// ---------- files ----------

async function openCodeplug() {
	const f = await pickFile(".bin,.zip,.data,.img");
	if (!f) return;
	if (S.doc.dirty && !(await confirm("Open file", "Opening replaces your unsaved edits. Continue?", "Open"))) return;
	try {
		const r = await openFile(f.name, f.bytes);
		if (r.kind === "image" || (r.kind === "converted" && r.image)) {
			setDoc(new Doc(r.image, { name: f.name.replace(/\.[^.]+$/, "") }));
			toast(`Opened ${f.name}.`, "ok");
		} else if (r.kind === "protected") toast("This is a PIN-protected backup. Open it in the RadioFoundry editor for now.", "bad");
		else toast("That file isn't a RadioFoundry codeplug. Supported: .bin codeplug images and radio backup .zip files.", "bad");
	} catch (e) {
		toast(`Couldn't open ${f.name}: ${e.message || e.code || e}`, "bad");
	}
}

function saveCodeplug() {
	try {
		const img = S.doc.encode();
		download(`${datedName(S.doc.name)}.bin`, saveBytes(img));
		toast("Saved. Open it here or in the RadioFoundry editor.", "ok");
	} catch (e) {
		toast(`Couldn't save: ${e.message}`, "bad");
	}
}

async function newCodeplug() {
	if (S.doc.dirty && !(await confirm("New codeplug", "Start over with an empty codeplug? Unsaved edits are lost.", "Start over", "danger"))) return;
	setDoc(Doc.blank());
}

// ---------- shell ----------

const NAV = [
	["channels", "Channels", "list"], ["zones", "Zones", "layers"], ["contacts", "Contacts", "users"],
	["rooms", "YSF & WIRES-X", "globe"], ["radio", "Radio settings", "sliders"], ["files", "Files & backup", "file"],
];

let root, topEl, sideEl, mainEl;

function render() {
	renderTop();
	renderSide();
	mainEl.replaceChildren(VIEWS[S.view]());
}

function counts() {
	const m = M();
	return { channels: m.channels.length, zones: m.zones.length, contacts: m.contacts.length, rooms: S.doc.rooms.length };
}

function renderSide() {
	const c = counts();
	sideEl.replaceChildren(
		h("div", { class: "brand" }, h("div", { class: "logo" }, icon("radio", 18)), h("div", {}, h("div", { class: "brand-name" }, "DM32Eternal Studio"), h("div", { class: "brand-sub" }, "for RadioFoundry firmware"))),
		h("nav", {}, NAV.map(([id, name, ic]) => h("button", { class: `nav ${S.view === id ? "on" : ""}`, onclick: () => { S.view = id; render(); } },
			icon(ic), h("span", {}, name), c[id] != null ? h("span", { class: "count" }, c[id]) : null))),
		h("div", { class: "side-foot" },
			h("a", { class: "flash-link", href: FLASHER_URL, target: "_blank", rel: "noopener", title: "Install or update the radio's firmware: the DM32Eternal flasher, in a new tab" },
				icon("upload", 15), h("span", {}, "Flash firmware"), h("span", { class: "ext" }, "↗")),
			h("button", { class: `demo-toggle ${S.radio.demo ? "on" : ""}`, onclick: toggleDemo }, h("span", { class: "dot" }), S.radio.demo ? "Demo radio on" : "Try the demo radio"),
			h("div", { class: "muted small" }, `v${VERSION}`)),
	);
}

function renderTop() {
	const d = S.doc;
	const probs = d.problems(S.radio.features);
	const errs = probs.filter((p) => p.level === "error").length, warns = probs.length - errs;
	topEl.replaceChildren(
		h("div", { class: "doc" },
			h("span", { class: "doc-name" }, d.name), d.dirty ? h("span", { class: "dirty", title: "Unsaved changes" }) : null,
			d.fromRadio ? h("span", { class: "tag" }, "from radio") : null),
		h("div", { class: "top-actions" },
			h("button", { class: "icon-btn", title: "Undo (Ctrl+Z)", disabled: !d.undoStack.length, onclick: undo }, icon("undo")),
			h("button", { class: "icon-btn", title: "Redo (Ctrl+Shift+Z)", disabled: !d.redoStack.length, onclick: redo }, icon("redo")),
			probs.length ? h("button", { class: `problems ${errs ? "bad" : "warn"}`, onclick: showProblems }, icon("alert", 14), errs ? `${errs} error${errs > 1 ? "s" : ""}` : `${warns} warning${warns > 1 ? "s" : ""}`) : null,
			h("span", { class: "sep" }),
			h("div", { class: `conn ${S.radio.connected ? "on" : ""}` }, h("span", { class: "dot" }),
				S.radio.connected ? S.radio.label : S.radio.demo ? "Demo radio" : "No radio",
				S.radio.connected ? h("button", { class: "link", onclick: disconnect }, "Disconnect") : null),
			h("button", { class: "btn", onclick: readRadio }, icon("download"), "Read"),
			h("button", { class: "btn primary", onclick: writeRadio }, icon("upload"), "Write")),
	);
}

async function showProblems() {
	const probs = S.doc.problems(S.radio.features);
	const where = (p) => {
		if (p.table === "channels" && p.item) return `Channel “${p.item.name || "(no name)"}”`;
		if (p.table === "zones" && p.item) return `Zone “${p.item.name || "(no name)"}”`;
		if (p.table === "contacts" && p.item) return `Contact “${p.item.name || "(no name)"}”`;
		if (p.table === "rooms" && p.item) return `Room “${p.item.name || "(no name)"}”`;
		if (p.table === "general") return "Radio settings";
		return p.table;
	};
	const go = (p) => {
		if (p.table === "channels" && p.item) { S.view = "channels"; S.open = p.item; }
		else if (p.table === "zones" && p.item) { S.view = "zones"; S.zone = p.item; }
		else if (p.table === "contacts") S.view = "contacts";
		else if (p.table === "rooms") S.view = "rooms";
		else if (p.table === "general") S.view = "radio";
		render();
	};
	let closeIt;
	const body = probs.length ? h("div", { class: "problem-list" }, probs.map((p) => h("button", { class: `problem ${p.level}`, onclick: () => { closeIt(); go(p); } },
		h("span", { class: "lvl" }, p.level === "error" ? "Error" : "Warning"), h("span", {}, `${where(p)}: ${problemText(p)}`)))) : h("p", {}, "No problems.");
	await modal("Problems", body, [], { wide: true, onOpen: (_, close) => { closeIt = close; } });
}

const PROBLEM_TEXT = {
	no_name: "needs a name", too_long: "name is too long (max {max})", bad_freq: "frequency isn't valid", out_of_band: "frequency is outside the radio's bands",
	bad_tone: "tone isn't valid", range: "value out of range ({min}–{max})", no_contact: "DMR channel has no transmit contact", duplicate: "another channel has the same name",
	empty: "zone has no channels", id_range: "ID must be 1–16777215", too_many: "too many ({count} of {max})", dangling: "points at a missing record #{number}",
	no_dmr_id: "no DMR ID set", room_invalid: "room needs a name (max 16) and an ID 0–99999", listen_tx_air: "air band channels must be RX only",
	listen_tx_low_fm: "66–88 MHz channels must be RX only", listen_tx_bcast: "broadcast FM channels must be RX only", ysf_dest_chars: "destination callsign has invalid characters",
};
const problemText = (p) => (PROBLEM_TEXT[p.code] ?? p.code.replace(/_/g, " ")).replace(/\{(\w+)\}/g, (_, x) => p.params?.[x] ?? "");

// ---------- shared field widgets ----------

function field(labelText, control, { help, wide } = {}) {
	return h("label", { class: `field ${wide ? "wide" : ""}` }, h("span", { class: "flabel" }, labelText), control, help ? h("span", { class: "fhelp" }, help) : null);
}

// A text input that commits on change/Enter; parse returns {value} or {error}
function textInput(value, commit, { parse = (s) => ({ value: s }), placeholder, maxlength, mono, cls } = {}) {
	const el = h("input", { type: "text", value: value ?? "", placeholder, maxlength, class: `${mono ? "mono" : ""} ${cls || ""}`, spellcheck: "false" });
	const done = () => {
		const r = parse(el.value);
		if (r.error) {
			el.classList.add("invalid");
			el.title = r.error;
			toast(r.error, "bad", 2500);
			return;
		}
		el.classList.remove("invalid");
		if (r.value !== value) commit(r.value);
	};
	el.addEventListener("change", done);
	el.addEventListener("keydown", (e) => { if (e.key === "Enter") el.blur(); });
	return el;
}

function select(options, value, commit) {
	const el = h("select", {}, options.map(([v, l], i) => h("option", { value: String(i), selected: v === value }, l)));
	if (!options.some(([v]) => v === value) && value !== undefined) el.prepend(h("option", { value: "x", selected: true }, String(value)));
	el.addEventListener("change", () => {
		if (el.value !== "x") commit(options[Number(el.value)][0]);
	});
	return el;
}

function toggle(value, commit, text) {
	const el = h("input", { type: "checkbox", checked: !!value });
	el.addEventListener("change", () => commit(el.checked));
	return h("label", { class: "toggle" }, el, h("span", { class: "track" }), text ? h("span", {}, text) : null);
}

const freqParse = (s) => {
	const hz = parseFreq(s);
	return hz == null ? { error: "Enter a frequency in MHz, like 438.800" } : { value: hz };
};
const nameParse = (max) => (s) => (s.length > max ? { error: `At most ${max} characters` } : { value: s });
const intParse = (lo, hi) => (s) => {
	const n = Number(s.trim());
	return Number.isInteger(n) && n >= lo && n <= hi ? { value: n } : { error: `Enter a whole number ${lo}–${hi}` };
};

// ---------- Channels ----------

const MODE_CLASS = (c) => `mode m-${channelMode(c).toLowerCase().replace(/[^a-z0-9]/g, "")}`;

function channelDetail(c) {
	if (c.kind === 6 && c.params) {
		const p = c.params;
		const room = S.doc.roomOf(c);
		return `${room ? "Room " + room.name + " · " : ""}DG-ID ${p.rxDgid}${p.txDgid !== p.rxDgid ? "→" + p.txDgid : ""}${p.dest && p.dest !== "ALL" ? " · " + p.dest : ""}`;
	}
	if (c.kind && c.params) {
		const mod = kindRow(c.kind)?.module;
		const f = mod?.fields?.().slice(0, 2) ?? [];
		return f.map((s) => `${label(s.label)} ${formatSpec(s, c.params[s.key], t)}`).join(" · ");
	}
	if (c.mode === "dmr") return `CC${c.colorCode} · TS${c.timeslot}${c.contact ? " · " + (c.contact.name ?? "#" + c.contact) : ""}`;
	const tones = [c.txTone && `T ${c.txTone}`, c.rxTone && `R ${c.rxTone}`].filter(Boolean).join(" · ");
	return [c.bw === 25 ? "Wide" : "Narrow", tones].filter(Boolean).join(" · ");
}

function offsetText(c) {
	if (c.kind && kindRow(c.kind)?.module.ownFreqs === false) return "system";
	const d = c.txHz - c.rxHz;
	if (!d) return "simplex";
	return `${d > 0 ? "+" : "−"}${(Math.abs(d) / 1e6).toFixed(3).replace(/\.?0+$/, "")}`;
}

function filteredChannels() {
	const q = S.filter.trim().toLowerCase();
	return M().channels.filter((c) => {
		if (S.modeFilter !== "all" && channelMode(c) !== S.modeFilter) return false;
		if (!q) return true;
		return c.name.toLowerCase().includes(q) || mhz(c.rxHz).includes(q) || channelDetail(c).toLowerCase().includes(q);
	});
}

function zonesOf(c) {
	return M().zones.filter((z) => z.channels.includes(c));
}

function channelsView() {
	const m = M();
	const list = filteredChannels();
	const modes = ["all", ...new Set(m.channels.map(channelMode))];
	const allSel = list.length && list.every((c) => S.sel.has(c));
	const search = h("input", { type: "search", class: "search", placeholder: "Search name, frequency, talkgroup…  ( / )", value: S.filter, id: "search" });
	search.addEventListener("input", () => { S.filter = search.value; rerenderTable(); });
	const tableWrap = h("div", { class: "table-wrap" });
	const rerenderTable = () => tableWrap.replaceChildren(channelTable(filteredChannels()));
	tableWrap.append(channelTable(list));
	const sel = [...S.sel];
	return h("div", { class: "view with-drawer" },
		h("div", { class: "view-main" },
			h("div", { class: "toolbar" },
				h("div", { class: "title" }, h("h1", {}, "Channels"), h("span", { class: "muted" }, `${m.channels.length} of ${LIMITS.channels}`)),
				h("div", { class: "grow" }),
				h("button", { class: "btn primary", onclick: () => addChannel() }, icon("plus"), "New channel")),
			h("div", { class: "toolbar sub" },
				h("div", { class: "search-box" }, icon("search", 14), search),
				h("div", { class: "chips" }, modes.map((md) => h("button", { class: `chip ${S.modeFilter === md ? "on" : ""}`, onclick: () => { S.modeFilter = md; render(); } }, md === "all" ? "All" : md))),
				h("div", { class: "grow" }),
				sel.length ? h("div", { class: "bulk" },
					h("span", { class: "muted" }, `${sel.length} selected`),
					h("button", { class: "btn sm", onclick: () => moveChannels(sel, -1), title: "Move up" }, icon("up")),
					h("button", { class: "btn sm", onclick: () => moveChannels(sel, 1), title: "Move down" }, icon("down")),
					h("button", { class: "btn sm", onclick: () => setContact(sel) }, icon("users"), "Set contact"),
					h("button", { class: "btn sm", onclick: () => addToZone(sel) }, icon("layers"), "Add to zone"),
					h("button", { class: "btn sm", onclick: () => duplicateChannels(sel) }, icon("copy"), "Duplicate"),
					h("button", { class: "btn sm", onclick: () => copySettingsDialog(sel) }, icon("copy"), "Copy settings from…"),
					h("button", { class: "btn sm danger", onclick: () => deleteChannels(sel) }, icon("trash"), "Delete")) : null),
			list.length || m.channels.length ? tableWrap : emptyState("No channels yet", "Read your radio, open a codeplug file, or add a channel.", h("button", { class: "btn primary", onclick: () => addChannel() }, icon("plus"), "New channel"))),
		S.open ? channelDrawer(S.open) : null);

	function channelTable(rows) {
		const head = h("input", { type: "checkbox", checked: allSel, onchange: (e) => { rows.forEach((c) => (e.target.checked ? S.sel.add(c) : S.sel.delete(c))); render(); } });
		return h("table", { class: "grid" },
			h("thead", {}, h("tr", {}, h("th", { class: "grip-col" }), h("th", { class: "ck" }, head), h("th", { class: "num" }, "#"), h("th", {}, "Name"), h("th", {}, "Mode"),
				h("th", { class: "r" }, "RX MHz"), h("th", {}, "Offset"), h("th", {}, "Details"), h("th", {}, "Power"), h("th", {}, "Zones"))),
			h("tbody", {}, rows.map((c) => {
				const zs = zonesOf(c);
				const tx = c.kind ? !c.tagTx : c.rxOnly;
				const tr = h("tr", { class: `${S.open === c ? "open" : ""} ${S.sel.has(c) ? "sel" : ""}`, onclick: (e) => rowClick(e, c, rows) },
					h("td", { class: "grip-col", title: "Drag to move. Selected rows move together." }, h("span", { class: "grip" }, icon("grip", 14))),
					h("td", { class: "ck", onclick: (e) => e.stopPropagation() }, h("input", { type: "checkbox", checked: S.sel.has(c), onchange: (e) => { e.target.checked ? S.sel.add(c) : S.sel.delete(c); S.lastAnchor = c; render(); } })),
					h("td", { class: "num muted" }, c.number ?? "new"),
					h("td", { class: "name" }, c.name || h("span", { class: "muted" }, "(no name)"), tx ? h("span", { class: "rxonly", title: "Receive only" }, "RX") : null),
					h("td", {}, h("span", { class: MODE_CLASS(c) }, channelMode(c))),
					h("td", { class: "r mono" }, mhz(c.rxHz)),
					h("td", { class: "mono muted" }, offsetText(c)),
					h("td", { class: "muted ellip" }, channelDetail(c)),
					h("td", { class: "muted" }, POWER_NAMES[c.power] ?? `P${c.power - 1}`),
					h("td", { class: "muted ellip" }, zs.length ? zs.map((z) => z.name).join(", ") : ""));
				return dragRow(tr, c, { group: "channels", visible: rows, picked: S.sel, onDrop: dropChannels });
			})));
	}
}

function rowClick(e, c, rows) {
	if (e.shiftKey && S.lastAnchor) {
		const a = rows.indexOf(S.lastAnchor), b = rows.indexOf(c);
		if (a >= 0 && b >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) S.sel.add(rows[i]);
	} else if (e.ctrlKey || e.metaKey) {
		S.sel.has(c) ? S.sel.delete(c) : S.sel.add(c);
	} else {
		S.open = S.open === c ? null : c;
	}
	S.lastAnchor = c;
	render();
}

function emptyState(title, text, action) {
	return h("div", { class: "empty" }, h("div", { class: "empty-ico" }, icon("radio", 28)), h("h3", {}, title), h("p", { class: "muted" }, text), action);
}

function addChannel(init = {}) {
	const m = M();
	if (m.channels.length >= LIMITS.channels) return toast("The radio holds at most 1024 channels.", "bad");
	const last = S.open ?? m.channels[m.channels.length - 1];
	const c = newChannel({ name: "New channel", rxHz: last?.rxHz ?? 446006250, txHz: last?.rxHz ?? 446006250, ...init });
	edit(() => { m.channels.push(c); });
	S.open = M().channels.find((x) => x === c) ?? c;
	S.sel = new Set();
	render();
	setTimeout(() => document.querySelector(".drawer input")?.select(), 0);
	return c;
}

function duplicateChannels(sel) {
	const m = M();
	edit(() => {
		for (const c of sel) {
			const copy = structuredClone({ ...c, contact: null, rxList: null, aprs: null, system: null, fallback: null });
			Object.assign(copy, { number: null, name: (c.name + " 2").slice(0, 16), contact: c.contact, rxList: c.rxList, aprs: c.aprs, system: c.system, fallback: c.fallback });
			if (copy.tagRaw) copy.tagRaw = null;
			m.channels.splice(m.channels.indexOf(c) + 1, 0, copy);
			if (S.doc.roomOf(c)) S.doc.setRoom(copy, S.doc.roomOf(c));
		}
	});
	toast(`Duplicated ${sel.length} channel${sel.length > 1 ? "s" : ""}.`, "ok");
}

async function deleteChannels(sel) {
	if (!(await confirm("Delete channels", `Delete ${sel.length} channel${sel.length > 1 ? "s" : ""}? They're removed from every zone too.`, "Delete", "danger"))) return;
	edit(() => remove(M(), "channels", sel));
	S.sel = new Set();
	if (sel.includes(S.open)) S.open = null;
	render();
}

// Channel numbers are the radio's slots: moving hands the slots out again in the new order, so the radio shows it too
function channelOrder(m) {
	return [...m.channels].sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9));
}

function moveChannels(sel, d) {
	const m = M();
	edit(() => renumberChannels(m, stepBlock(channelOrder(m), new Set(sel), d)));
}

function dropChannels(items, target, after) {
	const m = M();
	edit(() => renumberChannels(m, moveBlock(channelOrder(m), items, target, after)));
	toast(`Moved ${items.length} channel${items.length > 1 ? "s" : ""}. Channel numbers follow the new order.`, "ok", 2500);
}

async function addToZone(sel) {
	const m = M();
	const opts = [...m.zones.map((z) => [z, z.name]), ["new", "+ New zone…"]];
	let pick = m.zones[0] ?? "new";
	const nameIn = h("input", { type: "text", placeholder: "Zone name", maxlength: 16 });
	const body = [field("Zone", select(opts, pick, (v) => { pick = v; nameIn.parentElement.style.display = v === "new" ? "" : "none"; })), field("New zone name", nameIn)];
	if (pick !== "new") body[1].style.display = "none";
	const ok = await modal("Add to zone", body, [{ label: "Cancel", value: false }, { label: "Add", kind: "primary", value: true }]);
	if (!ok) return;
	edit(() => {
		let z = pick;
		if (z === "new") {
			if (!nameIn.value.trim()) return false;
			z = { name: nameIn.value.trim().slice(0, 16), channels: [] };
			m.zones.push(z);
		}
		for (const c of sel) if (!z.channels.includes(c) && z.channels.length < LIMITS.zoneChannels) z.channels.push(c);
	});
	toast(`Added to zone.`, "ok");
}

const TONES = ["", "67.0", "69.3", "71.9", "74.4", "77.0", "79.7", "82.5", "85.4", "88.5", "91.5", "94.8", "97.4", "100.0", "103.5", "107.2", "110.9", "114.8", "118.8", "123.0", "127.3", "131.8", "136.5", "141.3", "146.2", "151.4", "156.7", "162.2", "167.9", "173.8", "179.9", "186.2", "192.8", "203.5", "210.7", "218.1", "225.7", "233.6", "241.8", "250.3"];

function channelDrawer(c) {
	const m = M();
	const plain = !c.kind;
	const mod = c.kind ? kindRow(c.kind)?.module : null;
	const own = !mod || mod.ownFreqs !== false;
	const set = (k, v) => edit(() => { c[k] = v; });
	const kinds = offeredKinds(m, S.radio.features).filter((k) => k.id !== 1 && k.id !== 3);	// trunked kinds need systems: not here yet
	const modeOpts = [["fm", "FM (analog)"], ["dmr", "DMR"], ...kinds.map((k) => [k.id, k.short])];
	const modeVal = c.kind || c.mode;
	const changeMode = (v) => edit(() => {
		if (v === "fm" || v === "dmr") setKind(m, c, 0, v);
		else if (v === 6) makeYsf(m, c);
		else setKind(m, c, v);
	});
	const rxOnly = c.kind ? !c.tagTx : c.rxOnly;
	const setRxOnly = (v) => edit(() => { if (c.kind) c.tagTx = !v; else c.rxOnly = v; });
	const offsetBtn = (lbl, d) => h("button", { class: "chip", onclick: () => set("txHz", c.rxHz + d) }, lbl);
	const power = [[0, "Default"], ...Array.from({ length: 10 }, (_, i) => [i + 1, POWER_NAMES[i + 1] ?? `Level ${i}`])];

	const sections = [];
	sections.push(h("div", { class: "fgrid" },
		field("Name", textInput(c.name, (v) => set("name", v), { parse: nameParse(16), maxlength: 16 }), { wide: true }),
		field("Mode", select(modeOpts, modeVal, changeMode)),
		field("Power", select(power, c.power, (v) => set("power", v)))));
	if (own) {
		sections.push(h("div", { class: "fgrid" },
			field("RX frequency (MHz)", textInput(mhz(c.rxHz), (v) => edit(() => { const d = c.txHz - c.rxHz; c.rxHz = v; c.txHz = v + d; }), { parse: freqParse, mono: true }), { help: "TX follows when you change RX" }),
			field("TX frequency (MHz)", textInput(mhz(c.txHz), (v) => set("txHz", v), { parse: freqParse, mono: true }), { help: offsetText(c) === "simplex" ? "Simplex" : `Offset ${offsetText(c)} MHz` }),
			h("div", { class: "chips wide" }, offsetBtn("Simplex", 0), offsetBtn("−600k", -600000), offsetBtn("+600k", 600000), offsetBtn("−5M", -5000000), offsetBtn("+5M", 5000000))));
	} else sections.push(h("p", { class: "muted small" }, "This mode takes its frequencies from its system."));

	if (plain && c.mode === "fm") {
		const toneSel = (k) => {
			const el = textInput(c[k], (v) => set(k, v), { parse: (s) => { const v = parseTone(s); return v === null ? { error: "Tone: CTCSS like 100.0, DCS like D023N, or blank" } : { value: v }; }, placeholder: "None", mono: true });
			el.setAttribute("list", "tones");
			return el;
		};
		sections.push(h("div", { class: "fgrid" },
			field("TX tone (encode)", toneSel("txTone")), field("RX tone (decode)", toneSel("rxTone")),
			field("Bandwidth", select([[12.5, "Narrow 12.5 kHz"], [25, "Wide 25 kHz"]], c.bw, (v) => set("bw", v))),
			field("Squelch", select([[0, "Radio default"], ...Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)])], c.squelch, (v) => set("squelch", v)))));
	}
	if (plain && c.mode === "dmr") {
		const contacts = [[null, "None"], ...m.contacts.map((x) => [x, `${x.name} · ${x.type === "group" ? "TG" : x.type === "private" ? "PC" : "All"} ${x.type === "all" ? "" : x.id}`])];
		const lists = [[null, "None"], ...m.rxLists.map((l) => [l, l.name])];
		sections.push(h("div", { class: "fgrid" },
			field("Color code", select(Array.from({ length: 16 }, (_, i) => [i, String(i)]), c.colorCode, (v) => set("colorCode", v))),
			field("Timeslot", select([[1, "TS1"], [2, "TS2"]], c.timeslot, (v) => set("timeslot", v))),
			field("Transmit contact", select(contacts, c.contact, (v) => set("contact", v)), { wide: true }),
			field("RX group list", select(lists, c.rxList, (v) => set("rxList", v)), { wide: true })));
	}
	if (mod && c.params) {
		const specs = mod.fields(c.params, c) ?? [];
		if (specs.length) {
			const putParam = (k, v) => edit(() => {
				const next = { ...c.params, [k]: v };
				// YSF: a TX DG-ID that matched the RX one keeps following it, as on the radio
				if (c.kind === 6 && k === "rxDgid" && c.params.txDgid === c.params.rxDgid) next.txDgid = v;
				c.params = next;
			});
			sections.push(h("div", { class: "section-label" }, `${channelMode(c)} settings`));
			sections.push(h("div", { class: "fgrid" }, specs.filter((s) => !s.show || s.show(c.params, c)).map((s) => {
				const v = c.params[s.key];
				let ctl;
				if (s.type === "select") ctl = select(s.options(c.params, c).map(([val, l]) => [val, label(l)]), v, (x) => putParam(s.key, x));
				else if (s.type === "bool") ctl = toggle(v, (x) => putParam(s.key, !!x));
				else ctl = textInput(formatSpec(s, v, t), (x) => putParam(s.key, x), { parse: (raw) => parseSpec(s, raw, t, c.params), mono: s.type !== "text" });
				return field(label(s.label), ctl, { help: s.help ? label(s.help) : null });
			})));
		}
		if (c.kind === 6) {
			const rooms = S.doc.rooms.filter((r) => r.id > 0);
			sections.push(h("div", { class: "section-label" }, "WIRES-X room"));
			sections.push(h("div", { class: "fgrid" }, field("Connects to", select([[null, "None: talk to whatever the hotspot is on"], ...rooms.map((r) => [r, `${r.name} · ${String(r.id).padStart(5, "0")}`])],
				S.doc.roomOf(c), (r) => edit(() => S.doc.setRoom(c, r))), { wide: true,
				help: "With DM32Eternal firmware the first PTT on this channel connects the hotspot to the room, then PTT talks. Rooms are listed under YSF & WIRES-X." })));
			sections.push(h("p", { class: "muted small" }, "YSF source callsign is radio-wide: set it under YSF & WIRES-X."));
		}
	}
	sections.push(h("div", { class: "section-label" }, "Options"));
	sections.push(h("div", { class: "toggles" },
		toggle(rxOnly, setRxOnly, "Receive only"),
		toggle(c.allSkip, (v) => set("allSkip", v), "Skip in all-channel scan"),
		toggle(c.zoneSkip, (v) => set("zoneSkip", v), "Skip in zone scan"),
		plain && c.mode === "fm" ? toggle(c.vox, (v) => set("vox", v), "Allow VOX") : null));
	if (m.zones.length) {
		sections.push(h("div", { class: "section-label" }, "Zones"));
		sections.push(h("div", { class: "zone-picks" }, m.zones.map((z) => toggle(z.channels.includes(c), (v) => edit(() => {
			if (v && !z.channels.includes(c)) {
				if (z.channels.length >= LIMITS.zoneChannels) return false;
				z.channels.push(c);
			} else if (!v) z.channels = z.channels.filter((x) => x !== c);
		}), z.name))));
	}
	return h("aside", { class: "drawer" },
		h("div", { class: "drawer-head" },
			h("div", {}, h("div", { class: "muted small" }, c.number ? `Channel ${c.number}` : "New channel"), h("h2", {}, c.name || "(no name)")),
			h("div", { class: "row" },
				h("button", { class: "icon-btn", title: "Duplicate", onclick: () => duplicateChannels([c]) }, icon("copy")),
				h("button", { class: "icon-btn danger", title: "Delete", onclick: () => deleteChannels([c]) }, icon("trash")),
				h("button", { class: "icon-btn", title: "Close", onclick: () => { S.open = null; render(); } }, icon("x")))),
		h("div", { class: "drawer-body" }, sections),
		h("datalist", { id: "tones" }, TONES.map((x) => h("option", { value: x }))));
}

// ---------- Zones ----------

// Drag and drop that carries a selection: dragging a selected row moves every selected row, kept in their order, to
// just before or after the row it's dropped on. Dragging an unselected row moves only that row.
let drag = null;

function clearDropMarks() {
	document.querySelectorAll(".drop-before,.drop-after,.dragging").forEach((el) => el.classList.remove("drop-before", "drop-after", "dragging"));
}

function dragRow(row, item, { group, visible, picked, onDrop }) {
	row.draggable = true;
	row._item = item;
	row.addEventListener("dragstart", (e) => {
		const items = picked.has(item) ? visible.filter((x) => picked.has(x)) : [item];
		drag = { group, items };
		e.dataTransfer.effectAllowed = "move";
		e.dataTransfer.setData("text/plain", "");
		if (items.length > 1) {
			const ghost = document.body.appendChild(h("div", { class: "drag-ghost" }, icon("layers", 14), `${items.length} items`));
			e.dataTransfer.setDragImage(ghost, 14, 14);
			setTimeout(() => ghost.remove(), 0);
		}
		const set = new Set(items);
		requestAnimationFrame(() => [...row.parentElement.children].forEach((el) => set.has(el._item) && el.classList.add("dragging")));
	});
	row.addEventListener("dragover", (e) => {
		if (!drag || drag.group !== group || drag.items.includes(item)) return;
		e.preventDefault();
		e.dataTransfer.dropEffect = "move";
		const r = row.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
		row.classList.toggle("drop-before", !after);
		row.classList.toggle("drop-after", after);
	});
	row.addEventListener("dragleave", () => row.classList.remove("drop-before", "drop-after"));
	row.addEventListener("drop", (e) => {
		if (!drag || drag.group !== group) return;
		e.preventDefault();
		const after = row.classList.contains("drop-after");
		const items = drag.items;
		drag = null;
		clearDropMarks();
		if (!items.includes(item)) onDrop(items, item, after);
	});
	row.addEventListener("dragend", () => { drag = null; clearDropMarks(); });
	return row;
}

// arr with items taken out and put back, in their order, before (or after) target
function moveBlock(arr, items, target, after) {
	const set = new Set(items);
	const rest = arr.filter((x) => !set.has(x));
	let i = rest.indexOf(target);
	if (i < 0) return arr.slice();
	if (after) i++;
	rest.splice(i, 0, ...arr.filter((x) => set.has(x)));
	return rest;
}

// arr with each picked item one step up (d -1) or down (d 1), a block moving as one
function stepBlock(arr, picked, d) {
	const out = arr.slice();
	const idx = out.map((_, i) => i);
	const order = d < 0 ? idx : idx.reverse();
	for (const i of order) {
		const j = i + d;
		if (j < 0 || j >= out.length) continue;
		if (picked.has(out[i]) && !picked.has(out[j])) [out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

// Click selection: plain click selects one, Ctrl/Cmd toggles, Shift selects a range from the last click
function clickSelect(e, item, visible, picked, anchorKey) {
	const anchor = S[anchorKey];
	if (e.shiftKey && anchor != null && visible.includes(anchor)) {
		const a = visible.indexOf(anchor), b = visible.indexOf(item);
		if (!(e.ctrlKey || e.metaKey)) picked.clear();
		for (let i = Math.min(a, b); i <= Math.max(a, b); i++) picked.add(visible[i]);
	} else if (e.ctrlKey || e.metaKey) {
		picked.has(item) ? picked.delete(item) : picked.add(item);
		S[anchorKey] = item;
	} else {
		if (picked.size === 1 && picked.has(item)) picked.clear();
		else { picked.clear(); picked.add(item); }
		S[anchorKey] = item;
	}
}

// Channels in a new order: the radio's slot numbers they held are handed out again in that order, so the order shows
// on the radio and no slot numbers are used up
function renumberChannels(m, order) {
	numberAll(m);
	const pool = order.map((c) => c.number).sort((a, b) => a - b);
	order.forEach((c, i) => { c.number = pool[i]; });
	m.channels = order;
}

const moveItem = (arr, from, to) => { const [x] = arr.splice(from, 1); arr.splice(to, 0, x); };

function sortable(items, onMove, renderItem, cls) {
	const picked = new Set();
	return h("div", { class: `sortable ${cls || ""}` }, items.map((it, i) => dragRow(renderItem(it, i), it, {
		group: cls || "list", visible: items, picked,
		onDrop: (moved, target, after) => onMove(items.indexOf(moved[0]), Math.max(0, moveBlock(items, moved, target, after).indexOf(moved[0]))),
	})));
}

function zonesView() {
	const m = M();
	if (S.zone && !m.zones.includes(S.zone)) S.zone = m.zones[0] ?? null;
	const z = S.zone;
	const addZone = async () => {
		const name = h("input", { type: "text", maxlength: 16, placeholder: "Zone name", autofocus: true });
		const ok = await modal("New zone", field("Name", name), [{ label: "Cancel", value: false }, { label: "Create", kind: "primary", value: true, check: () => !!name.value.trim() }]);
		if (!ok) return;
		if (m.zones.length >= LIMITS.zones) return toast("The radio holds at most 68 zones.", "bad");
		const nz = { name: name.value.trim().slice(0, 16), channels: [] };
		edit(() => { m.zones.push(nz); });
		S.zone = M().zones[M().zones.length - 1];
		render();
	};
	const list = h("div", { class: "pane list-pane" },
		h("div", { class: "pane-head" }, h("h3", {}, "Zones"), h("span", { class: "muted" }, `${m.zones.length}/${LIMITS.zones}`), h("div", { class: "grow" }),
			h("button", { class: "btn sm", onclick: addZone }, icon("plus"), "New")),
		m.zones.length ? sortable(m.zones, (a, b) => edit(() => moveItem(m.zones, a, b)), (zz) =>
			h("div", { class: `item ${zz === z ? "on" : ""}`, onclick: () => { if (S.zone !== zz) S.memberSel.clear(); S.zone = zz; render(); } },
				h("span", { class: "grip" }, icon("grip", 14)), h("span", { class: "grow" }, zz.name || "(no name)"), h("span", { class: "count" }, zz.channels.length))) :
			h("p", { class: "muted pad" }, "No zones yet."));
	let detail;
	if (!z) detail = h("div", { class: "pane grow" }, emptyState("No zone selected", "Create a zone to group channels the way you scroll through them on the radio.", h("button", { class: "btn primary", onclick: addZone }, icon("plus"), "New zone")));
	else {
		detail = h("div", { class: "pane grow" },
			h("div", { class: "pane-head" },
				textInput(z.name, (v) => edit(() => { z.name = v; }), { parse: nameParse(16), maxlength: 16, cls: "title-input" }),
				h("span", { class: "muted" }, `${z.channels.length}/${LIMITS.zoneChannels} channels`), h("div", { class: "grow" }),
				h("button", { class: "btn sm", onclick: () => pickChannels(z) }, icon("plus"), "Add channels"),
				h("button", { class: "btn sm danger", onclick: async () => {
					if (!(await confirm("Delete zone", `Delete zone “${z.name}”? Its channels stay.`, "Delete", "danger"))) return;
					edit(() => { m.zones = m.zones.filter((x) => x !== z); });
					S.zone = M().zones[0] ?? null;
					render();
				} }, icon("trash"))),
			memberBar(z),
			z.channels.length ? memberList(z) : h("p", { class: "muted pad" }, "Empty zone. Add channels, then drag to reorder."));
	}
	return h("div", { class: "view" }, h("div", { class: "toolbar" }, h("div", { class: "title" }, h("h1", {}, "Zones"), h("span", { class: "muted" }, "Drag to reorder · select several to move them together"))), h("div", { class: "panes" }, list, detail));
}

function memberList(z) {
	const picked = S.memberSel;
	for (const x of [...picked]) if (!z.channels.includes(x)) picked.delete(x);
	const visible = z.channels;
	return h("div", { class: "sortable members" }, z.channels.map((c, i) => {
		const ch = typeof c === "number" ? null : c;
		const row = h("div", { class: `item member ${picked.has(c) ? "sel" : ""}`, onclick: (e) => { clickSelect(e, c, visible, picked, "memberAnchor"); render(); } },
			h("span", { class: "grip" }, icon("grip", 14)), h("span", { class: "pos muted" }, i + 1),
			h("span", { class: "grow" }, ch ? ch.name : `Missing channel #${c}`),
			ch ? h("span", { class: MODE_CLASS(ch) }, channelMode(ch)) : null,
			ch ? h("span", { class: "mono muted" }, mhz(ch.rxHz)) : null,
			h("button", { class: "icon-btn sm", title: "Remove from zone", onclick: (e) => { e.stopPropagation(); picked.delete(c); edit(() => { z.channels.splice(i, 1); }); } }, icon("x", 14)));
		return dragRow(row, c, { group: "members", visible, picked, onDrop: (items, target, after) => edit(() => { z.channels = moveBlock(z.channels, items, target, after); }) });
	}));
}

function memberBar(z) {
	const picked = S.memberSel;
	const sel = z.channels.filter((c) => picked.has(c));
	if (!sel.length) return h("div", { class: "hint muted small" }, "Click to select, Ctrl-click or Shift-click for more, then drag them as a group. Alt+↑/↓ moves the selection.");
	const others = M().zones.filter((x) => x !== z);
	const toZone = async (moveOut) => {
		let pick = others[0];
		if (!pick) return toast("There's no other zone yet.", "bad");
		const ok = await modal(`${moveOut ? "Move" : "Copy"} ${sel.length} channel${sel.length > 1 ? "s" : ""}`, field("To zone", select(others.map((x) => [x, x.name]), pick, (v) => { pick = v; })),
			[{ label: "Cancel", value: false }, { label: moveOut ? "Move" : "Copy", kind: "primary", value: true }]);
		if (!ok) return;
		const add = sel.filter((c) => !pick.channels.includes(c)).slice(0, LIMITS.zoneChannels - pick.channels.length);
		edit(() => {
			pick.channels.push(...add);
			// moved out: every selected channel the other zone now holds leaves this one
			if (moveOut) z.channels = z.channels.filter((c) => !(picked.has(c) && pick.channels.includes(c)));
		});
		if (moveOut) picked.clear();
		toast(`${add.length} channel${add.length === 1 ? "" : "s"} ${moveOut ? "moved" : "copied"} to ${pick.name}.`, "ok");
		render();
	};
	return h("div", { class: "selbar" },
		h("span", {}, `${sel.length} selected`),
		h("button", { class: "link", onclick: () => { z.channels.forEach((c) => picked.add(c)); render(); } }, "Select all"),
		h("button", { class: "link", onclick: () => { picked.clear(); render(); } }, "Clear"),
		h("div", { class: "grow" }),
		h("button", { class: "btn sm", title: "Move to top", onclick: () => edit(() => { z.channels = [...sel, ...z.channels.filter((c) => !picked.has(c))]; }) }, "Top"),
		h("button", { class: "btn sm", title: "Move up (Alt+↑)", onclick: () => edit(() => { z.channels = stepBlock(z.channels, picked, -1); }) }, icon("up")),
		h("button", { class: "btn sm", title: "Move down (Alt+↓)", onclick: () => edit(() => { z.channels = stepBlock(z.channels, picked, 1); }) }, icon("down")),
		h("button", { class: "btn sm", title: "Move to bottom", onclick: () => edit(() => { z.channels = [...z.channels.filter((c) => !picked.has(c)), ...sel]; }) }, "Bottom"),
		h("button", { class: "btn sm", onclick: () => toZone(false) }, icon("copy", 14), "Copy to…"),
		h("button", { class: "btn sm", onclick: () => toZone(true) }, icon("layers", 14), "Move to…"),
		h("button", { class: "btn sm danger", onclick: () => { edit(() => { z.channels = z.channels.filter((c) => !picked.has(c)); }); picked.clear(); render(); } }, icon("x", 14), "Remove"));
}

async function pickChannels(z) {
	const m = M();
	const chosen = new Set();
	const q = h("input", { type: "search", class: "search", placeholder: "Search channels", autofocus: true });
	const box = h("div", { class: "pick-list" });
	const draw = () => {
		const s = q.value.toLowerCase();
		box.replaceChildren(...m.channels.filter((c) => !z.channels.includes(c) && (!s || c.name.toLowerCase().includes(s) || mhz(c.rxHz).includes(s))).map((c) => {
			const cb = h("input", { type: "checkbox", checked: chosen.has(c), onchange: (e) => (e.target.checked ? chosen.add(c) : chosen.delete(c)) });
			return h("label", { class: "pick" }, cb, h("span", { class: "grow" }, c.name), h("span", { class: MODE_CLASS(c) }, channelMode(c)), h("span", { class: "mono muted" }, mhz(c.rxHz)));
		}));
	};
	q.addEventListener("input", draw);
	draw();
	const ok = await modal(`Add channels to ${z.name}`, [q, box], [{ label: "Cancel", value: false }, { label: "Add", kind: "primary", value: true }], { wide: true });
	if (!ok || !chosen.size) return;
	const room = LIMITS.zoneChannels - z.channels.length;
	const add = m.channels.filter((c) => chosen.has(c)).slice(0, room);
	edit(() => { z.channels.push(...add); });
	if (add.length < chosen.size) toast(`A zone holds ${LIMITS.zoneChannels} channels: ${chosen.size - add.length} weren't added.`, "bad");
}

// ---------- Contacts ----------

const CT_TYPES = [["group", "Talkgroup"], ["private", "Private call"], ["all", "All call"]];

function contactsView() {
	const m = M();
	const refs = (ct) => m.channels.filter((c) => c.contact === ct).length;
	const addContact = () => edit(() => { m.contacts.push(newContact({ name: "New talkgroup", id: 9, type: "group" })); });
	const del = async (ct) => {
		const n = refs(ct);
		if (n && !(await confirm("Delete contact", `${n} channel${n > 1 ? "s" : ""} transmit to “${ct.name}”. Delete it anyway?`, "Delete", "danger"))) return;
		edit(() => remove(m, "contacts", [ct]));
	};
	const picked = S.contactSel;
	for (const x of [...picked]) if (!m.contacts.includes(x)) picked.delete(x);
	const allSel = m.contacts.length && m.contacts.every((c) => picked.has(c));
	const rows = m.contacts.map((ct) => h("tr", { class: picked.has(ct) ? "sel" : "" },
		h("td", { class: "ck" }, h("input", { type: "checkbox", checked: picked.has(ct), onchange: (e) => { e.target.checked ? picked.add(ct) : picked.delete(ct); render(); } })),
		h("td", {}, textInput(ct.name, (v) => edit(() => { ct.name = v; }), { parse: nameParse(16), maxlength: 16 })),
		h("td", {}, select(CT_TYPES, ct.type, (v) => edit(() => { ct.type = v; if (v === "all") ct.id = 16777215; }))),
		h("td", {}, ct.type === "all" ? h("span", { class: "muted" }, "—") : textInput(String(ct.id), (v) => edit(() => { ct.id = v; }), { parse: intParse(1, 16777215), mono: true })),
		h("td", {}, select([[0, "Channel's"], [1, "TS1"], [2, "TS2"]], ct.timeslot, (v) => edit(() => { ct.timeslot = v; }))),
		h("td", { class: "muted" }, refs(ct) || ""),
		h("td", { class: "r" }, h("button", { class: "icon-btn sm danger", title: "Delete", onclick: () => del(ct) }, icon("trash", 14)))));
	const sel = m.contacts.filter((c) => picked.has(c));
	const bar = sel.length ? h("div", { class: "selbar card-like" },
		h("span", {}, `${sel.length} selected`),
		h("button", { class: "link", onclick: () => { picked.clear(); render(); } }, "Clear"),
		h("div", { class: "grow" }),
		h("button", { class: "btn sm primary", onclick: () => channelsFromContacts(sel) }, icon("plus", 14), `Make ${sel.length} channel${sel.length > 1 ? "s" : ""}`),
		h("button", { class: "btn sm danger", onclick: async () => {
			const used = sel.reduce((n, c) => n + refs(c), 0);
			if (!(await confirm("Delete contacts", `Delete ${sel.length} contact${sel.length > 1 ? "s" : ""}?${used ? ` ${used} channel${used > 1 ? "s" : ""} will lose their transmit contact.` : ""}`, "Delete", "danger"))) return;
			edit(() => remove(m, "contacts", sel));
			picked.clear();
			render();
		} }, icon("trash", 14), "Delete")) : m.contacts.length ? h("div", { class: "hint muted small" }, "Tick talkgroups, then Make channels to create a DMR channel for each one.") : null;
	const head = h("input", { type: "checkbox", checked: allSel, onchange: (e) => { m.contacts.forEach((c) => (e.target.checked ? picked.add(c) : picked.delete(c))); render(); } });
	return h("div", { class: "view" },
		h("div", { class: "toolbar" }, h("div", { class: "title" }, h("h1", {}, "Contacts"), h("span", { class: "muted" }, `${m.contacts.length} of ${LIMITS.contacts}`)), h("div", { class: "grow" }),
			h("button", { class: "btn", onclick: pasteTalkgroups }, icon("copy"), "Paste list"),
			h("button", { class: "btn primary", onclick: addContact }, icon("plus"), "New contact")),
		m.contacts.length ? h("div", { class: "table-wrap" }, bar, h("table", { class: "grid edit" },
			h("thead", {}, h("tr", {}, h("th", { class: "ck" }, head), h("th", {}, "Name"), h("th", {}, "Type"), h("th", {}, "ID"), h("th", {}, "Timeslot"), h("th", {}, "Used by"), h("th", {}))),
			h("tbody", {}, rows))) : emptyState("No DMR contacts", "Add talkgroups one by one, or paste a list like “3109 Connecticut”.", h("button", { class: "btn primary", onclick: pasteTalkgroups }, icon("copy"), "Paste list")),
		rxListsCard());
}

// One DMR channel per contact: frequencies, color code, timeslot, power and RX list from a channel picked as the
// template, or typed in. A contact's own timeslot wins when it has one.
async function channelsFromContacts(contacts) {
	const m = M();
	const dmrChannels = channelOrder(m).filter((c) => !c.kind && c.mode === "dmr");
	const tpl = { rxHz: 438800000, txHz: 438800000, colorCode: 1, timeslot: 2, power: 0, rxList: null };
	let tplSrc = null;
	const applyTemplate = (c) => { tplSrc = c; if (c) Object.assign(tpl, { rxHz: c.rxHz, txHz: c.txHz, colorCode: c.colorCode, timeslot: c.timeslot, power: c.power, rxList: c.rxList }); };
	applyTemplate(dmrChannels.find((c) => c.rxHz === c.txHz) ?? dmrChannels[0]);
	let prefix = "", zone = null, newZone = "", skipDupes = true;
	const form = h("div", { class: "fgrid" });
	const preview = h("div", { class: "preview-list" });
	const power = [[0, "Default"], ...Array.from({ length: 10 }, (_, i) => [i + 1, POWER_NAMES[i + 1] ?? `Level ${i}`])];
	const nameOf = (ct) => (prefix + ct.name).slice(0, 16);
	const tsOf = (ct) => ct.timeslot || tpl.timeslot;
	const dupe = (ct) => m.channels.some((c) => !c.kind && c.mode === "dmr" && c.contact === ct && c.rxHz === tpl.rxHz && c.colorCode === tpl.colorCode && c.timeslot === tsOf(ct));
	const plan = () => contacts.filter((ct) => !(skipDupes && dupe(ct)));
	const drawPreview = () => {
		const p = plan();
		const skipped = contacts.length - p.length;
		preview.replaceChildren(
			h("div", { class: "muted small" }, `${p.length} channel${p.length === 1 ? "" : "s"} will be created${skipped ? `, ${skipped} skipped (already have a channel)` : ""}`),
			...p.slice(0, 8).map((ct) => h("div", { class: "preview-row" }, h("span", { class: "mode m-dmr" }, "DMR"), h("span", { class: "grow" }, nameOf(ct)),
				h("span", { class: "mono muted" }, `${mhz(tpl.rxHz)} · CC${tpl.colorCode} · TS${tsOf(ct)} → ${ct.id}`))),
			...(p.length > 8 ? [h("div", { class: "muted small" }, `…and ${p.length - 8} more`)] : []));
	};
	const drawForm = () => {
		const zoneOpts = [[null, "Don't add to a zone"], ...m.zones.map((z) => [z, z.name]), ["new", "New zone…"]];
		const zoneName = h("input", { type: "text", maxlength: 16, placeholder: "Zone name", value: newZone, oninput: (e) => { newZone = e.target.value; } });
		form.replaceChildren(
			field("Copy settings from", select([[null, "Type them in"], ...dmrChannels.map((c) => [c, `${c.name} · ${mhz(c.rxHz)}`])], tplSrc, (c) => { applyTemplate(c); drawForm(); drawPreview(); }), { wide: true, help: "Takes its frequencies, color code, timeslot, power and RX group list" }),
			field("RX frequency (MHz)", textInput(mhz(tpl.rxHz), (v) => { const d = tpl.txHz - tpl.rxHz; tpl.rxHz = v; tpl.txHz = v + d; tplSrc = null; drawForm(); drawPreview(); }, { parse: freqParse, mono: true })),
			field("TX frequency (MHz)", textInput(mhz(tpl.txHz), (v) => { tpl.txHz = v; drawPreview(); }, { parse: freqParse, mono: true })),
			field("Color code", select(Array.from({ length: 16 }, (_, i) => [i, String(i)]), tpl.colorCode, (v) => { tpl.colorCode = v; drawPreview(); })),
			field("Timeslot", select([[1, "TS1"], [2, "TS2"]], tpl.timeslot, (v) => { tpl.timeslot = v; drawPreview(); }), { help: "A contact with its own timeslot keeps it" }),
			field("Power", select(power, tpl.power, (v) => { tpl.power = v; })),
			field("RX group list", select([[null, "None"], ...m.rxLists.map((l) => [l, l.name])], tpl.rxList, (v) => { tpl.rxList = v; })),
			field("Name prefix", h("input", { type: "text", maxlength: 8, value: prefix, placeholder: "e.g. HS ", oninput: (e) => { prefix = e.target.value; drawPreview(); } }), { help: "Names are cut to 16 characters" }),
			field("Zone", select(zoneOpts, zone, (v) => { zone = v; drawForm(); })),
			...(zone === "new" ? [field("New zone name", zoneName)] : []),
			h("div", { class: "wide" }, toggle(skipDupes, (v) => { skipDupes = v; drawPreview(); }, "Skip talkgroups that already have this channel")));
	};
	drawForm();
	drawPreview();
	const ok = await modal(`Make channels from ${contacts.length} contact${contacts.length > 1 ? "s" : ""}`, [form, h("div", { class: "section-label" }, "Preview"), preview],
		[{ label: "Cancel", value: false }, { label: "Create channels", kind: "primary", value: true, check: () => zone !== "new" || !!newZone.trim() }], { wide: true });
	if (!ok) return;
	const todo = plan();
	const room = LIMITS.channels - m.channels.length;
	if (!todo.length) return toast("Nothing to create: every talkgroup already has this channel.", "info");
	const make = todo.slice(0, room);
	let made = [];
	edit(() => {
		made = make.map((ct) => newChannel({ name: nameOf(ct), rxHz: tpl.rxHz, txHz: tpl.txHz, mode: "dmr", colorCode: tpl.colorCode, timeslot: tsOf(ct), power: tpl.power, rxList: tpl.rxList, contact: ct }));
		m.channels.push(...made);
		let z = zone;
		if (z === "new") { z = { name: newZone.trim().slice(0, 16), channels: [] }; m.zones.push(z); }
		if (z) z.channels.push(...made.slice(0, LIMITS.zoneChannels - z.channels.length));
	});
	S.contactSel.clear();
	render();
	toast(`Created ${made.length} channel${made.length > 1 ? "s" : ""}.${make.length < todo.length ? ` ${todo.length - make.length} didn't fit: the radio holds 1024.` : ""}`, "ok");
}

// Point the selected DMR channels at one contact
async function setContact(sel) {
	const m = M();
	const dmr = sel.filter((c) => !c.kind && c.mode === "dmr");
	if (!dmr.length) return toast("Only DMR channels have a transmit contact.", "bad");
	if (!m.contacts.length) return toast("There are no contacts yet.", "bad");
	let pick = m.contacts[0];
	const ok = await modal(`Set contact on ${dmr.length} channel${dmr.length > 1 ? "s" : ""}`, [
		field("Transmit contact", select(m.contacts.map((x) => [x, `${x.name} · ${x.id}`]), pick, (v) => { pick = v; })),
		dmr.length < sel.length ? h("p", { class: "muted small" }, `${sel.length - dmr.length} selected channel${sel.length - dmr.length > 1 ? "s aren't" : " isn't"} DMR and won't change.`) : null,
	], [{ label: "Cancel", value: false }, { label: "Set", kind: "primary", value: true }]);
	if (!ok) return;
	edit(() => { dmr.forEach((c) => { c.contact = pick; }); });
	toast(`${dmr.length} channel${dmr.length > 1 ? "s" : ""} now transmit to ${pick.name}.`, "ok");
}

function rxListsCard() {
	const m = M();
	const editList = async (l) => {
		const chosen = new Set(l.contacts);
		const box = h("div", { class: "pick-list" }, m.contacts.map((ct) => h("label", { class: "pick" },
			h("input", { type: "checkbox", checked: chosen.has(ct), onchange: (e) => (e.target.checked ? chosen.add(ct) : chosen.delete(ct)) }),
			h("span", { class: "grow" }, ct.name), h("span", { class: "mono muted" }, ct.id))));
		const name = h("input", { type: "text", value: l.name, maxlength: 16 });
		const ok = await modal("RX group list", [field("Name", name), h("div", { class: "section-label" }, "Talkgroups heard on channels using this list"), box], [{ label: "Cancel", value: false }, { label: "Save", kind: "primary", value: true }], { wide: true });
		if (!ok) return false;
		l.name = name.value.slice(0, 16) || l.name;
		l.contacts = m.contacts.filter((ct) => chosen.has(ct)).slice(0, LIMITS.rxListContacts);
		return true;
	};
	return h("div", { class: "card" },
		h("div", { class: "card-head" }, h("h3", {}, "RX group lists"), h("span", { class: "muted" }, "Which talkgroups a DMR channel listens to"), h("div", { class: "grow" }),
			h("button", { class: "btn sm", onclick: async () => {
				const l = { name: "New list", contacts: [] };
				const snapOk = await editList(l);
				if (snapOk) edit(() => { m.rxLists.push(l); });
			} }, icon("plus"), "New list")),
		m.rxLists.length ? h("div", { class: "list-rows" }, m.rxLists.map((l) => h("div", { class: "list-row" },
			h("span", { class: "grow" }, h("strong", {}, l.name), h("span", { class: "muted" }, `  ${l.contacts.map((x) => x.name ?? "#" + x).join(", ") || "empty"}`)),
			h("button", { class: "btn sm", onclick: async () => { const copy = { name: l.name, contacts: [...l.contacts] }; if (await editList(copy)) edit(() => { l.name = copy.name; l.contacts = copy.contacts; }); } }, icon("edit", 14), "Edit"),
			h("button", { class: "icon-btn sm danger", onclick: () => edit(() => remove(m, "rxLists", [l])) }, icon("trash", 14))))) : h("p", { class: "muted pad" }, "None."));
}

async function pasteTalkgroups() {
	const ta = h("textarea", { rows: 10, placeholder: "3109 Connecticut\n91 Worldwide\n93 North America\n3100 USA", class: "mono", autofocus: true });
	const ok = await modal("Paste talkgroups", [h("p", { class: "muted" }, "One per line: the ID, then the name. Commas or tabs work too. Add “private” on a line for a private call."), ta],
		[{ label: "Cancel", value: false }, { label: "Add", kind: "primary", value: true }], { wide: true });
	if (!ok) return;
	const m = M();
	const have = new Map(m.contacts.map((c) => [`${c.type}:${c.id}`, c]));
	let added = 0, updated = 0, bad = 0;
	edit(() => {
		for (const line of ta.value.split(/\r?\n/)) {
			const s = line.trim();
			if (!s) continue;
			const mm = /^(\d{1,8})[\s,;\t]+(.+?)\s*$/.exec(s) || /^(.+?)[\s,;\t]+(\d{1,8})$/.exec(s);
			if (!mm) { bad++; continue; }
			const [id, name] = /^\d+$/.test(mm[1]) ? [Number(mm[1]), mm[2]] : [Number(mm[2]), mm[1]];
			const priv = /\bprivate\b/i.test(name);
			const clean = name.replace(/\bprivate\b/i, "").replace(/[,;]+$/, "").trim().slice(0, 16) || String(id);
			if (!(id >= 1 && id <= 16777215)) { bad++; continue; }
			const key = `${priv ? "private" : "group"}:${id}`;
			if (have.has(key)) { const c = have.get(key); if (c.name !== clean) { c.name = clean; updated++; } continue; }
			if (m.contacts.length >= LIMITS.contacts) { bad++; continue; }
			const c = newContact({ name: clean, id, type: priv ? "private" : "group" });
			m.contacts.push(c);
			have.set(key, c);
			added++;
		}
		if (!added && !updated) return false;
	});
	toast(`${added} added${updated ? `, ${updated} renamed` : ""}${bad ? `, ${bad} lines skipped` : ""}.`, added || updated ? "ok" : "bad");
}

// ---------- YSF & WIRES-X ----------

function ysfChannels() {
	return M().channels.filter((c) => c.kind === 6);
}

function roomsView() {
	const m = M();
	const d = S.doc;
	const ys = m.modeSettings[6] ?? { src: "", down: "", up: "" };
	const putYs = (k, v) => edit(() => { m.modeSettings[6] = { ...(m.modeSettings[6] ?? { src: "", down: "", up: "" }), [k]: v }; });
	const callParse = (s) => {
		const v = s.trim().toUpperCase();
		return v.length > 10 || /[^ -~]/.test(v) ? { error: "Callsign: up to 10 letters and digits" } : { value: v };
	};
	const addRoom = () => edit(() => { d.rooms.push({ name: "New room", node: false, id: 0, dgid: null }); });
	const rows = d.rooms.map((r) => {
		const linked = d.channelsOf(r);
		return h("tr", { class: roomValid(r) ? "" : "bad" },
			h("td", {}, textInput(r.name, (v) => edit(() => { r.name = v; }), { parse: nameParse(16), maxlength: 16 })),
			h("td", {}, select([[false, "Room"], [true, "Node"]], r.node, (v) => edit(() => { r.node = v; }))),
			h("td", {}, textInput(r.id ? String(r.id).padStart(5, "0") : "", (v) => edit(() => { r.id = v; }), { parse: (s) => (s.trim() === "" ? { value: 0 } : intParse(0, 99999)(s)), mono: true, placeholder: "00000" })),
			h("td", {}, textInput(r.dgid == null ? "" : String(r.dgid), (v) => edit(() => { r.dgid = v; }), { parse: (s) => (s.trim() === "" ? { value: null } : intParse(0, 127)(s)), mono: true, placeholder: "—" })),
			h("td", {}, linked.length ? h("span", { class: "tag ok", title: linked.map((c) => c.name).join(", ") }, `${linked.length} channel${linked.length > 1 ? "s" : ""}`) : h("button", { class: "btn sm", disabled: !r.id, title: r.id ? "" : "Give it an ID first", onclick: () => roomChannels([r]) }, icon("plus", 14), "Make channel")),
			h("td", { class: "r" }, h("button", { class: "icon-btn sm danger", onclick: async () => {
				if (linked.length && !(await confirm("Delete room", `${linked.length} channel${linked.length > 1 ? "s connect" : " connects"} to “${r.name}”. They'll stay as plain YSF channels.`, "Delete", "danger"))) return;
				edit(() => { d.rooms = d.rooms.filter((x) => x !== r); });
			} }, icon("trash", 14))));
	});
	const yc = ysfChannels();
	return h("div", { class: "view" },
		h("div", { class: "toolbar" }, h("div", { class: "title" }, h("h1", {}, "YSF & WIRES-X"))),
		h("div", { class: "cards" },
			h("div", { class: "card" },
				h("div", { class: "card-head" }, h("h3", {}, "Your YSF identity"), h("span", { class: "muted" }, "Sent on every C4FM transmission")),
				h("div", { class: "fgrid three" },
					field("Callsign", textInput(ys.src, (v) => putYs("src", v), { parse: callParse, mono: true, placeholder: "N0CALL" }), { help: "Your source callsign" }),
					field("Downlink", textInput(ys.down, (v) => putYs("down", v), { parse: callParse, mono: true }), { help: "Usually blank" }),
					field("Uplink", textInput(ys.up, (v) => putYs("up", v), { parse: callParse, mono: true }), { help: "Usually blank" }))),
			h("div", { class: "card" },
				h("div", { class: "card-head" }, h("h3", {}, "WIRES-X rooms & nodes"), h("span", { class: "muted" }, `${d.rooms.length} saved`), h("div", { class: "grow" }),
					h("button", { class: "btn sm", onclick: pasteRooms }, icon("copy", 14), "Paste list"),
					d.rooms.some((r) => r.id > 0 && !d.channelsOf(r).length) ? h("button", { class: "btn sm", onclick: () => roomChannels(d.rooms.filter((r) => r.id > 0 && !d.channelsOf(r).length)) }, icon("layers", 14), "Make channels for all") : null,
					h("button", { class: "btn sm primary", onclick: addRoom }, icon("plus", 14), "Add room")),
				h("div", { class: "note" }, icon("zap", 14), h("span", {}, "Two ways to use them with DM32Eternal firmware. ", h("strong", {}, "From the menu:"), " Quick menu → 9 WX lists them between Connect by ID and Disconnect (the first 32 with an ID); pick one, OK. ",
					h("strong", {}, "As channels:"), " Make channel creates a YSF channel linked to the room. Its first PTT connects the hotspot to the room, then PTT talks, like a DMR talkgroup. Through a hotspot the ID is the YSF reflector's number from its list.")),
				d.rooms.filter((r) => r.id > 0).length > 32 ? h("div", { class: "note warn" }, icon("alert", 14), h("span", {}, `The radio's WIRES-X menu shows the first 32 rooms with an ID; ${d.rooms.filter((r) => r.id > 0).length - 32} won't appear there.`)) : null,
				d.rooms.length ? h("table", { class: "grid edit" },
					h("thead", {}, h("tr", {}, h("th", {}, "Name"), h("th", {}, "Type"), h("th", { title: "Through a hotspot: the YSF reflector's ID" }, "Room ID"), h("th", {}, "DG-ID"), h("th", {}, "Channel"), h("th", {}))),
					h("tbody", {}, rows)) : h("p", { class: "muted pad" }, "No rooms yet. Add the rooms and nodes you use, with their 5-digit IDs.")),
			h("div", { class: "card" },
				h("div", { class: "card-head" }, h("h3", {}, "YSF channels"), h("span", { class: "muted" }, `${yc.length}`), h("div", { class: "grow" }),
					h("button", { class: "btn sm", onclick: () => { const c = addChannel({ name: "YSF", rxHz: lastYsfFreq(), txHz: lastYsfFreq() }); edit(() => makeYsf(M(), c)); S.view = "channels"; render(); } }, icon("plus", 14), "New YSF channel")),
				yc.length ? h("div", { class: "list-rows" }, yc.map((c) => h("div", { class: "list-row click", onclick: () => { S.view = "channels"; S.open = c; render(); } },
					h("span", { class: "mode m-ysf" }, "YSF"), h("span", { class: "grow" }, c.name), h("span", { class: "mono muted" }, mhz(c.rxHz)), h("span", { class: "muted" }, channelDetail(c))))) :
					h("p", { class: "muted pad" }, "No YSF channels yet."))));
}

function lastYsfFreq() {
	const c = ysfChannels().at(-1);
	return c?.rxHz ?? 438800000;
}

// YSF channels linked to rooms: one per room, DN, on the hotspot's frequency, DG-ID the room's (else 00), in a zone
async function roomChannels(rooms) {
	const m = M();
	let freq = lastYsfFreq();
	const fIn = textInput(mhz(freq), (v) => { freq = v; }, { parse: freqParse, mono: true });
	const zoneOpts = [[null, "Don't add to a zone"], ...m.zones.map((z) => [z, z.name]), ["new", "New zone “WIRES-X”"]];
	let zone = m.zones.find((z) => /wires|ysf|fusion/i.test(z.name)) ?? null;
	const one = rooms.length === 1;
	const ok = await modal(one ? `Channel for ${rooms[0].name}` : `Channels for ${rooms.length} rooms`, [
		h("p", { class: "muted" }, `${one ? `A YSF channel named “${rooms[0].name}”` : "One YSF channel per room, named after it"}, DN, DG-ID ${one && rooms[0].dgid != null ? rooms[0].dgid : "00"}, linked to the room: its first PTT connects the hotspot there. Use your hotspot's frequency, and set the channel's deviation to match it.`),
		field("Frequency (MHz)", fIn), field("Zone", select(zoneOpts, zone, (v) => { zone = v; })),
	], [{ label: "Cancel", value: false }, { label: "Create", kind: "primary", value: true }]);
	if (!ok) return;
	fIn.dispatchEvent(new Event("change"));
	const room = LIMITS.channels - m.channels.length;
	const todo = rooms.slice(0, room);
	edit(() => {
		let z = zone;
		if (z === "new") { z = { name: "WIRES-X", channels: [] }; m.zones.push(z); }
		const same = m.channels.filter((c) => c.kind === 6 && c.rxHz === freq).at(-1);
		for (const r of todo) {
			const c = newChannel({ name: r.name.slice(0, 16), rxHz: freq, txHz: freq });
			makeYsf(m, c);
			const dg = r.dgid ?? 0;
			// a YSF channel already on this frequency: its deviation (matched to the hotspot) is the one to use
			c.params = { ...c.params, rxDgid: dg, txDgid: dg, narrow: same?.params?.narrow ?? false };
			m.channels.push(c);
			S.doc.setRoom(c, r);
			if (z && z.channels.length < LIMITS.zoneChannels) z.channels.push(c);
		}
	});
	toast(`Created ${todo.length} channel${todo.length === 1 ? "" : "s"}${todo.length < rooms.length ? `; ${rooms.length - todo.length} didn't fit` : ""}.`, "ok");
}

async function pasteRooms() {
	const ta = h("textarea", { rows: 10, class: "mono", placeholder: "12345 My Room\n23456 Another Room\n34567 Club Node node", autofocus: true });
	const ok = await modal("Paste rooms", [h("p", { class: "muted" }, "One per line: the 5-digit ID, then the name (through a hotspot, the YSF reflector ID from its list). Optionally a DG-ID after a comma. Add “node” to mark a node."), ta],
		[{ label: "Cancel", value: false }, { label: "Add", kind: "primary", value: true }], { wide: true });
	if (!ok) return;
	let n = 0, bad = 0;
	edit(() => {
		for (const line of ta.value.split(/\r?\n/)) {
			const s = line.trim();
			if (!s) continue;
			const mm = /^(\d{1,5})[\s,;\t]+(.+?)(?:\s*[,;\t]\s*(\d{1,3}))?\s*$/.exec(s);
			if (!mm) { bad++; continue; }
			const node = /\bnode\b/i.test(mm[2]);
			const dgid = mm[3] != null ? Number(mm[3]) : null;
			const r = { name: mm[2].replace(/\bnode\b/i, "").trim().slice(0, 16), node, id: Number(mm[1]), dgid: dgid != null && dgid <= 127 ? dgid : null };
			if (!roomValid(r)) { bad++; continue; }
			S.doc.rooms.push(r);
			n++;
		}
		if (!n) return false;
	});
	toast(`${n} room${n === 1 ? "" : "s"} added${bad ? `, ${bad} lines skipped` : ""}.`, n ? "ok" : "bad");
}

// ---------- Radio settings ----------

const TRI = [[null, "Radio default"], [true, "On"], [false, "Off"]];

function radioView() {
	const m = M(), g = m.general;
	const setG = (k, v) => edit(() => { g[k] = v; });
	return h("div", { class: "view" },
		h("div", { class: "toolbar" }, h("div", { class: "title" }, h("h1", {}, "Radio settings"))),
		h("div", { class: "cards" },
			h("div", { class: "card" },
				h("div", { class: "card-head" }, h("h3", {}, "In the codeplug"), h("span", { class: "muted" }, "Sent with Write")),
				h("div", { class: "fgrid three" },
					field("Radio name", textInput(g.radioName, (v) => setG("radioName", v), { parse: nameParse(8), maxlength: 8 }), { help: "Your callsign, usually" }),
					field("DMR ID", textInput(g.dmrId ? String(g.dmrId) : "", (v) => setG("dmrId", v), { parse: (s) => (s.trim() === "" ? { value: 0 } : intParse(1, 16776415)(s)), mono: true }), { help: "From radioid.net" }),
					h("div"),
					field("Boot screen line 1", textInput(g.bootLine1, (v) => setG("bootLine1", v), { parse: nameParse(16), maxlength: 16 })),
					field("Boot screen line 2", textInput(g.bootLine2, (v) => setG("bootLine2", v), { parse: nameParse(16), maxlength: 16 })),
					h("div"),
					field("Group call hang time", textInput(String(g.groupHang), (v) => setG("groupHang", v), { parse: intParse(0, 255), mono: true }), { help: "Seconds" }),
					field("Private call hang time", textInput(String(g.privateHang), (v) => setG("privateHang", v), { parse: intParse(0, 255), mono: true }), { help: "Seconds" })),
				h("div", { class: "section-label" }, "Tones"),
				h("div", { class: "fgrid four" },
					field("Call end tone", select(TRI, g.callEndTone ?? null, (v) => setG("callEndTone", v))),
					field("Time-out warning", select(TRI, g.totWarnTone ?? null, (v) => setG("totWarnTone", v))),
					field("Low battery", select(TRI, g.batteryTone ?? null, (v) => setG("batteryTone", v))),
					field("TX denied", select(TRI, g.txDenyTone ?? null, (v) => setG("txDenyTone", v))))),
			splashCard(),
			liveCard()));
}

// ---------- Startup screen ----------

function splashCard() {
	const g = M().general;
	const st = S.splashDraft ??= { design: "callsign", line1: "", line2: "", accent: ACCENTS[0][0], picture: null };
	const line1 = () => st.line1 || g.radioName || M().modeSettings?.[6]?.src || "N0CALL";
	const draft = () => (st.picture ? st.picture : renderDesign(st.design, { line1: line1(), line2: st.line2, accent: st.accent }));
	const current = h("canvas", { class: "screen" });
	const candidate = h("canvas", { class: "screen" });
	drawPreview(current, g.bootColor ?? null);
	const redraw = () => { try { drawPreview(candidate, draft().bootColor); } catch (e) { console.error(e); } };
	const thumbs = Object.entries(DESIGNS).map(([key, d]) => {
		const c = h("canvas", { class: "thumb" });
		drawPreview(c, renderDesign(key, { line1: line1(), line2: st.line2, accent: st.accent }).bootColor, 96, 128);
		return h("button", { class: `design ${!st.picture && st.design === key ? "on" : ""}`, onclick: () => { st.design = key; st.picture = null; render(); } }, c, h("span", {}, d.name));
	});
	const apply = () => {
		const { bootColor, bootImage } = draft();
		edit(() => { g.bootColor = bootColor; g.bootImage = bootImage; });
		toast("Startup screen set. Write to send it to the radio.", "ok");
	};
	const upload = async () => {
		const f = await pickFile("image/*");
		if (!f) return;
		try {
			st.picture = await renderPicture(f.bytes, /\.svg$/i.test(f.name) ? "image/svg+xml" : undefined, "cover");
			render();
		} catch { toast("That picture couldn't be read. Try a PNG or JPEG.", "bad"); }
	};
	const custom = !!g.bootColor;
	setTimeout(redraw, 0);
	return h("div", { class: "card" },
		h("div", { class: "card-head" }, h("h3", {}, "Startup screen"), h("span", { class: "muted" }, "Shown while the radio boots. Sent with Write")),
		h("div", { class: "splash" },
			h("div", { class: "splash-previews" },
				h("figure", {}, current, h("figcaption", { class: "muted small" }, custom ? "In the codeplug now" : "Built-in (none set)")),
				h("figure", {}, candidate, h("figcaption", { class: "muted small" }, st.picture ? "Your picture" : "This design"))),
			h("div", { class: "splash-controls" },
				h("div", { class: "designs" }, thumbs),
				h("div", { class: "fgrid" },
					field("Main text", textInput(st.line1, (v) => { st.line1 = v; render(); }, { parse: nameParse(10), maxlength: 10, placeholder: line1() }), { help: "Your callsign; blank uses the radio name" }),
					field("Small text", textInput(st.line2, (v) => { st.line2 = v; render(); }, { parse: nameParse(16), maxlength: 16, placeholder: "Optional" }), { help: "A name or the radio model" })),
				h("div", { class: "section-label" }, "Accent"),
				h("div", { class: "swatches" }, ACCENTS.map(([hex, name]) => h("button", { class: `swatch ${st.accent === hex ? "on" : ""}`, title: name, style: { background: hex }, onclick: () => { st.accent = hex; render(); } }))),
				h("div", { class: "row wrap" },
					h("button", { class: "btn primary", onclick: apply }, icon("check"), st.picture ? "Use this picture" : "Use this design"),
					h("button", { class: "btn", onclick: upload }, icon("upload"), "Upload picture…"),
					st.picture ? h("button", { class: "btn", onclick: () => { st.picture = null; render(); } }, "Back to designs") : null,
					custom ? h("button", { class: "btn danger", onclick: () => { edit(() => { g.bootColor = null; g.bootImage = null; }); toast("The radio will show its built-in startup screen after Write.", "ok"); } }, "Use built-in") : null),
				h("p", { class: "muted small" }, "The radio shows 16 colors at 128×128, scaled to fill the screen's width. A picture is cropped to a centered square."))));
}

const LIVE_IN_CODEPLUG = { "Call end tone": "callEndTone", "TOT warning tone": "totWarnTone", "Battery tone": "batteryTone", "TX denied tone": "txDenyTone" };

function liveCard() {
	const read = () => guard("Reading settings", async () => {
		const menu = await S.radio.readMenu();
		const v = await S.radio.readSettings();
		if (!v && !menu) return;
		S.menu = menu;
		S.live = v || {};
		S.liveState = {};
		render();
		toast(menu ? `Read ${menu.reduce((n, g) => n + g.rows.filter((r) => r.type !== ROW.ACTION).length, 0)} settings from the radio.` : "Read the radio's settings.", "ok");
	});
	const have = S.live || S.menu;
	const filter = h("input", { type: "search", class: "live-filter", placeholder: "Find a setting", spellcheck: "false" });
	const head = h("div", { class: "card-head" }, h("h3", {}, "On the radio"), h("span", { class: "muted" }, "Live: each change applies immediately, no Write needed"), h("div", { class: "grow" }),
		have && S.menu ? filter : null,
		h("button", { class: "btn sm", onclick: read }, icon("download", 14), have ? "Read again" : "Read from radio"));
	if (!have) return h("div", { class: "card" }, head, h("p", { class: "muted pad" }, S.radio.demo ? "Click Read from radio to load the demo radio's settings." : "Connect the radio with its programming cable and click Read from radio."));

	const mark = (st) => h("span", { class: `live-state ${st || ""}` }, st === "saved" ? icon("check", 14) : st === "saving" ? "…" : st === "error" ? icon("alert", 14) : "");
	const rowEl = (label, help, ctl, st, dim) => h("div", { class: `live-row ${dim ? "dim" : ""}`, "data-name": label.toLowerCase() },
		h("div", { class: "live-label" }, h("div", {}, label), help ? h("div", { class: "fhelp" }, help) : null), ctl, mark(st));

	// The old live settings (radio request 24): all of them on an older firmware, else the few the menu doesn't have
	const oldEls = new Map();
	const applyOld = async (s, v) => {
		S.liveState[s.key] = "saving";
		redrawOld(s);
		try {
			await S.radio.applySetting(s, v);
			S.live[s.key] = v;
			S.liveState[s.key] = "saved";
		} catch (e) {
			S.liveState[s.key] = "error";
			toast(e.message || String(e), "bad");
		}
		redrawOld(s);
	};
	const oldRow = (s) => {
		const v = S.live?.[s.key];
		let ctl;
		if (v === undefined) ctl = h("span", { class: "muted" }, "Not on this firmware");
		else if (s.type === "bool") ctl = toggle(v === 1, (x) => applyOld(s, x ? 1 : 0));
		else if (s.type === "enum") ctl = select(s.options.map((o, i) => [i, o]), v, (x) => applyOld(s, x));
		else if (s.type === "reply") ctl = h("div", { class: "row" }, select([[255, "Codeplug hang times"], [-1, "Fixed seconds…"]], v === 255 ? 255 : -1, (x) => applyOld(s, x === 255 ? 255 : 10)),
			v !== 255 ? textInput(String(v), (x) => applyOld(s, x), { parse: intParse(s.min, s.max), mono: true, cls: "short" }) : null);
		else ctl = h("div", { class: "row" }, textInput(String(v), (x) => applyOld(s, x), { parse: (str) => { const n = Number(str); return validSetting(s, n) ? { value: n } : { error: `${s.label}: ${s.min}–${s.max}` }; }, mono: true, cls: "short" }), s.unit ? h("span", { class: "muted" }, s.unit) : null);
		const el = rowEl(s.label, s.help, ctl, S.liveState[s.key]);
		oldEls.set(s.key, el);
		return el;
	};
	function redrawOld(s) {
		const el = oldEls.get(s.key);
		if (el) el.replaceWith(oldRow(s));
	}

	if (!S.menu) {
		return h("div", { class: "card" }, head,
			h("div", { class: "live-groups" }, GROUPS.map((gname) => h("div", { class: "live-group" }, h("div", { class: "section-label" }, gname),
				SETTINGS.filter((s) => s.group === gname).map(oldRow)))),
			h("p", { class: "muted small pad" }, "This firmware's USB link only reaches the settings above. Flash DM32Eternal 1.0 firmware (or newer) and every setting in the radio's Settings menu shows up here."));
	}

	// The radio's own menu, group by group, as the radio shows it
	const groupEls = new Map();
	const applyRow = async (gr, r, v) => {
		const key = `m${r.id}`;
		S.liveState[key] = "saving";
		redrawGroup(gr);
		try {
			const fresh = await S.radio.setRow(r, v, gr.rows);
			if (fresh) gr.rows = fresh;
			const now = gr.rows.find((x) => x.id === r.id);
			S.liveState[key] = now && now.value !== v ? "error" : "saved";
			// These four live in the codeplug too: the open codeplug follows, so a later Write doesn't put the old value back
			const field = LIVE_IN_CODEPLUG[r.name];
			if (field && now && now.value === v && M().general) { M().general[field] = v === 1; draftSoon(); }
			if (now && now.value !== v) toast(`${r.name}: the radio kept ${now.shown}.`, "bad");
		} catch (e) {
			S.liveState[key] = "error";
			toast(e.message || String(e), "bad");
		}
		redrawGroup(gr);
	};
	const menuRow = (gr, r) => {
		let ctl;
		if (r.dim) ctl = h("span", { class: "muted" }, r.shown || "Not available");
		else if (r.type === ROW.TOGGLE) ctl = toggle(r.value === 1, (x) => applyRow(gr, r, x ? 1 : 0));
		else if (r.type === ROW.LIST) ctl = select(r.choices, r.value, (x) => applyRow(gr, r, x));
		else ctl = h("div", { class: "row" },
			textInput(String(r.value), (x) => applyRow(gr, r, x), { mono: true, cls: "short", parse: (str) => {
				const n = Number(str.trim());
				if (!Number.isFinite(n) || n < r.min || n > r.max) return { error: `${r.name}: ${r.min}–${r.max}${r.unit.trim() ? " " + r.unit.trim() : ""}` };
				return { value: snapRow(r, n) };
			} }),
			h("span", { class: "muted" }, r.unit.trim()));
		const help = r.dim ? "Not available on this radio or firmware" : r.type === ROW.NUMBER ? `${r.min}–${r.max}${r.step > 1 ? `, steps of ${r.step}` : ""}` : null;
		return rowEl(r.name, help, ctl, S.liveState[`m${r.id}`], r.dim);
	};
	const groupEl = (gr) => {
		const rows = gr.rows.filter((r) => r.type !== ROW.ACTION);
		const el = h("div", { class: "live-group" }, h("div", { class: "section-label" }, gr.name), rows.map((r) => menuRow(gr, r)));
		groupEls.set(gr.g, el);
		return el;
	};
	function redrawGroup(gr) {
		const el = groupEls.get(gr.g);
		if (!el) return;
		el.replaceWith(groupEl(gr));
		applyFilter();
	}
	const extra = SETTINGS.filter((s) => USB_ONLY.includes(s.key) && S.live?.[s.key] !== undefined);
	const groups = S.menu.filter((gr) => gr.rows.some((r) => r.type !== ROW.ACTION));
	const grid = h("div", { class: "live-groups menu" },
		groups.map(groupEl),
		extra.length ? h("div", { class: "live-group" }, h("div", { class: "section-label" }, "Scan, VOX & power (USB only)"), extra.map(oldRow)) : null);
	function applyFilter() {
		const q = filter.value.trim().toLowerCase();
		for (const g of grid.querySelectorAll(".live-group")) {
			let any = false;
			for (const r of g.querySelectorAll(".live-row")) {
				const on = !q || r.dataset.name.includes(q);
				r.style.display = on ? "" : "none";
				any ||= on;
			}
			g.style.display = any ? "" : "none";
		}
	}
	filter.addEventListener("input", applyFilter);
	return h("div", { class: "card" }, head, grid,
		h("p", { class: "muted small pad" }, "These are the rows of the radio's own Settings menu. Greyed-out rows aren't available on this radio or firmware. Actions like Factory reset and the PIN stay on the radio."));
}


// ---------- Import & export ----------

const EXPORTS = [
	["zip", "Everything (.zip of spreadsheets)"], ["channels", "Channels (.csv)"], ["contacts", "Contacts (.csv)"], ["zones", "Zones (.csv)"],
	["rooms", "YSF rooms (.csv)"], ["chirp", "CHIRP (.csv, analog and DMR channels)"], ["qdmr", "qdmr (.yaml)"],
];

function transferCard() {
	const st = S.exportWhat ??= "zip";
	const doExport = async () => {
		const base = (S.doc.name || "dm32").replace(/[^\w.-]+/g, "-");
		try {
			if (S.exportWhat === "zip") return download(`${datedName(base)}-spreadsheets.zip`, await exportZip(S.doc), "application/zip");
			const f = exportOne(S.doc, S.exportWhat);
			download(`${base}-${f.name}`, new TextEncoder().encode((f.name.endsWith(".csv") ? "﻿" : "") + f.text), f.name.endsWith(".csv") ? "text/csv" : "text/yaml");
			if (f.skipped) toast(`${f.skipped} channel${f.skipped > 1 ? "s" : ""} left out: CHIRP has no place for them (digital modes other than DMR).`, "info", 6000);
		} catch (e) { toast(`Export failed: ${e.message || e}`, "bad"); }
	};
	return h("div", { class: "card" },
		h("div", { class: "card-head" }, h("h3", {}, "Import & export"), h("span", { class: "muted" }, "Spreadsheets, CHIRP, RepeaterBook, qdmr")),
		h("div", { class: "transfer" },
			h("div", { class: "transfer-col" },
				h("div", { class: "section-label" }, "Import"),
				h("p", { class: "muted" }, "Pick one or more files: .csv tables from Studio or the RadioFoundry editor, a CHIRP or RepeaterBook (CHIRP format) export, a talkgroup list, a .zip of tables, or a qdmr .yaml. You see what changed and can undo it in one step."),
				h("button", { class: "btn primary", onclick: importDialog }, icon("upload"), "Import files…")),
			h("div", { class: "transfer-col" },
				h("div", { class: "section-label" }, "Export"),
				h("p", { class: "muted" }, "Edit in Excel or Google Sheets and import back, or take your channels to CHIRP or qdmr."),
				h("div", { class: "row wrap" }, select(EXPORTS, st, (v) => { S.exportWhat = v; }), h("button", { class: "btn", onclick: doExport }, icon("download"), "Export")))));
}

async function importDialog() {
	const picked = await pickFiles(".csv,.zip,.yaml,.yml,text/csv");
	if (!picked.length) return;
	let files;
	try { files = await expand(picked); } catch (e) { return toast(`Couldn't open ${picked.map((f) => f.name).join(", ")}: ${e.message || e}`, "bad"); }
	const kinds = files.map((f) => ({ ...f, kind: kindOf(f.name, f.text) }));
	const usable = kinds.filter((f) => f.kind);
	if (!usable.length) return toast("None of those files look like a codeplug table, a CHIRP file or a qdmr codeplug.", "bad", 6000);
	const qdmr = usable.some((f) => f.kind === "qdmr");
	const fromZip = picked.some((f) => /\.zip$/i.test(f.name));
	const hasChannels = usable.some((f) => f.kind === "chirp" || f.kind === "channels");
	const onlyChirp = usable.every((f) => f.kind === "chirp");
	const opt = { add: !(fromZip || qdmr), zoneOn: usable.some((f) => f.kind === "chirp"), zone: (usable.find((f) => f.kind === "chirp" || f.kind === "channels")?.name || "Imported").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 16) };
	const list = h("ul", { class: "plain import-list" }, kinds.map((f) => h("li", {}, h("span", { class: "mono" }, f.name), " — ", f.kind ? TABLE_NAMES[f.kind] : h("span", { class: "muted" }, "not recognised, skipped"))));
	const addBox = h("input", { type: "radio", name: "imode", checked: opt.add, onchange: () => { opt.add = true; } });
	const repBox = h("input", { type: "radio", name: "imode", checked: !opt.add, onchange: () => { opt.add = false; } });
	const zoneBox = h("input", { type: "checkbox", checked: opt.zoneOn, onchange: (e) => { opt.zoneOn = e.target.checked; } });
	const zoneName = h("input", { type: "text", value: opt.zone, maxlength: 16, class: "zone-name", oninput: (e) => { opt.zone = e.target.value; } });
	const body = [
		list,
		qdmr ? h("p", { class: "warn" }, "A qdmr file replaces the whole codeplug: channels, contacts, zones and settings.") : h("div", { class: "import-modes" },
			...(onlyChirp ? [
				h("label", { class: "radio" }, addBox, h("span", {}, h("b", {}, "Add as new channels. "), "They take the next free channel numbers. Nothing you have changes.")),
				h("label", { class: "radio" }, repBox, h("span", {}, h("b", {}, "Use the file's Location numbers. "), "Each memory goes to that channel number, replacing the channel there.")),
			] : [
				h("label", { class: "radio" }, addBox, h("span", {}, h("b", {}, "Add to what's there. "), "Rows with a name you already have update that record; the rest are added at the next free numbers. Nothing is removed.")),
				h("label", { class: "radio" }, repBox, h("span", {}, h("b", {}, "Make each table match its file. "), "Records missing from the file are removed. Use this for a file you exported from Studio and edited.")),
			])),
		hasChannels && !qdmr ? h("label", { class: "radio" }, zoneBox, h("span", {}, "Put the new channels in a zone named "), zoneName) : null,
	];
	const go = await modal("Import", body, [{ label: "Cancel", value: false }, { label: "Import", kind: "primary", value: true }], { wide: true });
	if (!go) return;
	let res;
	try {
		edit(() => { res = importFiles(S.doc, usable, { add: opt.add, zone: hasChannels && opt.zoneOn && opt.zone.trim() ? opt.zone.trim() : null }); });
	} catch (e) {
		S.doc.undo();
		relink(); render();
		return toast(`Import failed: ${e.message || e.code || e}`, "bad", 6000);
	}
	relink();
	render();
	const lines = res.results.map((r) => h("li", {}, h("span", { class: "mono" }, r.name), ": ", r.table === "qdmr"
		? `codeplug replaced${r.counts ? ` (${Object.entries(r.counts).map(([k, v]) => `${v} ${k}`).join(", ")})` : ""}`
		: [r.added ? `${r.added} added` : null, r.updated ? `${r.updated} updated` : null, r.removed ? `${r.removed} removed` : null].filter(Boolean).join(", ") || "no changes"));
	const problems = res.results.flatMap((r) => (r.problems || []).map((p) => `${r.name}: ${csvProblemText(p)}`));
	const unknown = [...new Set(res.results.flatMap((r) => r.unknown || []))];
	const again = await modal("Imported", [
		h("ul", { class: "plain" }, lines),
		res.zone ? h("p", {}, `New channels are in the zone “${res.zone}”.`) : null,
		res.skipped.length ? h("p", { class: "muted" }, `Not recognised: ${res.skipped.join(", ")}`) : null,
		unknown.length ? h("p", { class: "muted small" }, `Columns not used: ${unknown.join(", ")}`) : null,
		problems.length ? h("div", {}, h("div", { class: "section-label" }, `${problems.length} problem${problems.length > 1 ? "s" : ""}`),
			h("ul", { class: "plain problems" }, problems.slice(0, 40).map((p) => h("li", {}, p)), problems.length > 40 ? h("li", { class: "muted" }, `and ${problems.length - 40} more`) : null)) : null,
		h("p", { class: "muted small" }, "Nothing has gone to the radio yet. Write sends it."),
	], [{ label: "Undo import", value: "undo" }, { label: "Done", kind: "primary", value: true }], { wide: true });
	if (again === "undo") { undo(); toast("Import undone.", "ok"); }
}

// Copy chosen settings from one channel to the selected ones (names and frequencies stay)
async function copySettingsDialog(targets) {
	const all = [...M().channels].sort((a, b) => a.number - b.number);
	const t0 = targets[0];
	let src = all.find((c) => !targets.includes(c) && c.mode === t0.mode && c.kind === t0.kind) ?? all.find((c) => !targets.includes(c)) ?? all[0];
	const picked = new Set(["power"]);
	const groupsBox = h("div", { class: "copy-groups" });
	const drawGroups = () => {
		const ok = new Set(COPY_GROUPS.filter((g) => targets.some((t) => t !== src && copyableGroups(src, t).includes(g))).map((g) => g.key));
		groupsBox.replaceChildren(...COPY_GROUPS.map((g) => {
			const box = h("input", { type: "checkbox", checked: picked.has(g.key) && ok.has(g.key), disabled: !ok.has(g.key), onchange: (e) => { e.target.checked ? picked.add(g.key) : picked.delete(g.key); } });
			return h("label", { class: `radio ${ok.has(g.key) ? "" : "off"}` }, box, h("span", {}, g.label, ok.has(g.key) ? null : h("span", { class: "muted small" }, "  — not the same mode")));
		}));
	};
	const srcSel = select(all.map((c) => [c, `${c.number}. ${c.name}`]), src, (c) => { src = c; drawGroups(); });
	drawGroups();
	const go = await modal(`Copy settings to ${targets.length} channel${targets.length > 1 ? "s" : ""}`, [
		field("From channel", srcSel),
		h("div", { class: "section-label" }, "Copy"),
		groupsBox,
		h("p", { class: "muted small" }, "Names, frequencies and zones never change. Mode settings only copy between channels of the same mode."),
	], [{ label: "Cancel", value: false }, { label: "Copy", kind: "primary", value: true }]);
	if (!go) return;
	const keys = [...picked];
	if (!keys.length) return toast("Nothing chosen to copy.", "info");
	let n = 0;
	edit(() => { n = copySettings(src, targets, keys); });
	toast(`Copied to ${n} channel${n === 1 ? "" : "s"}.`, "ok");
}

// ---------- Files ----------

function filesView() {
	return h("div", { class: "view" },
		h("div", { class: "toolbar" }, h("div", { class: "title" }, h("h1", {}, "Files & backup"))),
		h("div", { class: "cards tiles" },
			tile("download", "Save codeplug file", "Download what's open as a .bin file. It opens here and in the RadioFoundry editor.", "Save", saveCodeplug, "Ctrl+S"),
			tile("upload", "Open codeplug file", "Open a .bin codeplug or a radio backup .zip from the RadioFoundry flasher.", "Open", openCodeplug),
			tile("plus", "New codeplug", "Start from an empty codeplug.", "Start over", newCodeplug),
			S.radio.conn?.image ? tile("radio", "Backup from last read", "Download the codeplug exactly as it was last read from the radio, before your edits.", "Download", () => download(`${datedName("dm32-radio-backup")}.bin`, saveBytes(S.radio.conn.image))) : null),
		transferCard(),
		h("div", { class: "card" },
			h("div", { class: "card-head" }, h("h3", {}, "How writing works")),
			h("ul", { class: "plain" },
				h("li", {}, "Write reads the radio first and sends only the blocks that changed, then reads them back to verify."),
				h("li", {}, "Before anything is sent you see a list of every change, and a backup of the radio's current codeplug downloads by default."),
				h("li", {}, "Your radio's caller-ID database and its calibration are never touched."),
				h("li", {}, "Edits are kept in this browser as a draft, so closing the tab doesn't lose them."))));
}

function tile(ic, title, text, btn, fn, kbd) {
	return h("div", { class: "card tile" }, h("div", { class: "tile-ico" }, icon(ic, 20)), h("h3", {}, title), h("p", { class: "muted" }, text),
		h("div", { class: "row" }, h("button", { class: "btn", onclick: fn }, btn), kbd ? h("span", { class: "kbd" }, kbd) : null));
}

const VIEWS = { channels: channelsView, zones: zonesView, contacts: contactsView, rooms: roomsView, radio: radioView, files: filesView };

// ---------- start ----------

function keys(e) {
	const mod = e.ctrlKey || e.metaKey;
	const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
	if (document.querySelector(".backdrop")) return;
	if (mod && e.key.toLowerCase() === "z" && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); }
	else if (mod && e.key.toLowerCase() === "y" && !typing) { e.preventDefault(); redo(); }
	else if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); saveCodeplug(); }
	else if (e.key === "/" && !typing && S.view === "channels") { e.preventDefault(); document.getElementById("search")?.focus(); }
	else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && !typing) {
		const d = e.key === "ArrowUp" ? -1 : 1;
		if (S.view === "channels" && S.sel.size) { e.preventDefault(); moveChannels([...S.sel], d); }
		else if (S.view === "zones" && S.zone && S.memberSel.size) { e.preventDefault(); const z = S.zone; edit(() => { z.channels = stepBlock(z.channels, S.memberSel, d); }); }
	}
	else if (e.key === "Escape" && S.open && !typing) { S.open = null; render(); }
	else if (e.key === "Escape" && !typing && (S.sel.size || S.memberSel.size)) { S.sel.clear(); S.memberSel.clear(); render(); }
	else if ((e.key === "Delete" || e.key === "Backspace") && !typing && S.view === "channels" && S.sel.size) { e.preventDefault(); deleteChannels([...S.sel]); }
}

async function start() {
	root = document.getElementById("app");
	sideEl = h("aside", { class: "side" });
	topEl = h("header", { class: "top" });
	mainEl = h("main", { class: "main" });
	root.replaceChildren(sideEl, h("div", { class: "body" }, topEl, mainEl));
	document.addEventListener("keydown", keys);
	window.addEventListener("beforeunload", (e) => { if (S.doc.dirty) { e.preventDefault(); e.returnValue = ""; } });
	render();
	const draft = await loadDraft();
	if (draft?.app === "dm32studio" && draft.bytes?.length) {
		const when = new Date(draft.at).toLocaleString();
		const ok = await modal("Pick up where you left off?", h("p", {}, `There's an unsaved draft “${draft.name}” from ${when}.`), [{ label: "Discard", value: false }, { label: "Restore", kind: "primary", value: true }]);
		if (ok) {
			try {
				const d = new Doc(imageFrom(draft.bytes), { name: draft.name });
				d.dirty = true;
				setDoc(d);
			} catch { toast("The draft couldn't be opened.", "bad"); }
		} else clearDraft();
	}
	if (!("serial" in navigator)) toast("This browser can't reach USB serial ports. Use Chrome or Edge to read and write the radio. Files and the demo radio work anywhere.", "info", 9000);
}

start();
