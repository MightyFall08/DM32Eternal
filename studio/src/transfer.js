// Import and export: the engine's CSV tables (RadioFoundry editor format), CHIRP CSV (RepeaterBook's CHIRP export
// too), qdmr YAML, plus Studio's own YSF rooms table and each YSF channel's room. Everything here changes the Doc's
// model in place; the caller wraps it in edit() so one Undo takes it all back.
import { parse, stringify, exportTable, exportAll, exportChirp, importTable, detect, TABLES } from "../engine/codeplug/csv.js";
import { importQdmr, exportQdmr } from "../engine/codeplug/qdmr.js";
import { zip, unzip } from "../engine/flasher/zip.js";
import { LIMITS } from "../engine/codeplug/records.js";
import { roomValid } from "./rooms.js";

export const ROOMS_FILE = "ysf-rooms.csv";
const ROOM_HEADERS = ["Name", "ID", "Type", "DG-ID"];
const ROOM_COLUMN = "YSF Room";

// ---------- export ----------

function roomsCsv(doc) {
	return stringify([ROOM_HEADERS, ...doc.rooms.map((r) => [r.name, r.id || "", r.node ? "Node" : "Room", r.dgid ?? ""])]);
}

// channels.csv with one more column: the saved room a YSF channel connects to
function channelsCsv(doc) {
	const rows = parse(exportTable(doc.model, "channels"));
	rows[0].push(ROOM_COLUMN);
	const byNumber = new Map(doc.model.channels.map((c) => [String(c.number), c]));
	for (const r of rows.slice(1)) r.push(doc.roomOf(byNumber.get(r[0]))?.name ?? "");
	return stringify(rows);
}

export function exportOne(doc, what) {
	if (what === "channels") return { name: "channels.csv", text: channelsCsv(doc) };
	if (what === "rooms") return { name: ROOMS_FILE, text: roomsCsv(doc) };
	if (what === "chirp") {
		const r = exportChirp(doc.model);
		return { name: "chirp.csv", text: r.text, skipped: r.skipped, count: r.count };
	}
	if (what === "qdmr") { const r = exportQdmr(doc.model); return { name: "codeplug.yaml", text: r.text, notes: r.notes }; }
	return { name: TABLES[what].file, text: exportTable(doc.model, what) };
}

// Every table in one .zip: opens back in Studio and in the RadioFoundry editor (which ignores the rooms file)
export async function exportZip(doc) {
	const files = exportAll(doc.model).map((f) => (f.name === TABLES.channels.file ? { name: f.name, data: "﻿" + channelsCsv(doc) } : f));
	files.push({ name: ROOMS_FILE, data: "﻿" + roomsCsv(doc) });
	return zip(files);
}

// ---------- import ----------

// Each record of a table with its exported row (and, for channels, its room), to tell what an import changed
function rowsOf(doc, table) {
	const rows = parse(exportTable(doc.model, table)).slice(1);
	return new Map(doc.model[table].map((rec, i) => [rec, JSON.stringify(rows[i]) + (table === "channels" ? doc.roomOf(rec)?.name ?? "" : "")]));
}

const isRooms = (rows) => {
	const h = (rows[0] || []).map((x) => x.trim().toLowerCase());
	return h.includes("name") && h.includes("id") && h.includes("type") && h.includes("dg-id");
};

function importRooms(doc, text, add) {
	const rows = parse(text);
	const col = Object.fromEntries(rows[0].map((x, i) => [x.trim().toLowerCase(), i]));
	const problems = [];
	let added = 0, updated = 0;
	const seen = new Set();
	for (let i = 1; i < rows.length; i++) {
		const row = rows[i];
		const name = (row[col.name] ?? "").trim();
		if (!name) continue;
		const idText = (row[col.id] ?? "").trim();
		const dgText = (row[col["dg-id"]] ?? "").trim();
		const r = { name, id: idText === "" ? 0 : Number(idText), node: /node/i.test(row[col.type] ?? ""), dgid: dgText === "" ? null : Number(dgText) };
		if (!roomValid(r)) {
			problems.push({ row: i + 1, column: "", code: "bad_room", params: { name }, skipped: true });
			continue;
		}
		const old = doc.rooms.find((x) => x.name === name);
		if (old) {
			if (old.id !== r.id || old.node !== r.node || (old.dgid ?? null) !== r.dgid) updated++;
			Object.assign(old, r);
		}
		else { doc.rooms.push(r); added++; }
		seen.add(old || r);
	}
	let removed = 0;
	if (!add) {
		const gone = doc.rooms.filter((x) => !seen.has(x));
		for (const r of gone) for (const c of doc.channelsOf(r)) doc.setRoom(c, null);
		doc.rooms = doc.rooms.filter((x) => seen.has(x));
		removed = gone.length;
	}
	return { table: "rooms", added, updated, removed, problems, unknown: [] };
}

// After channels.csv: each YSF channel's room by name (a column Studio writes; other tools leave it out)
function linkRooms(doc, text) {
	const rows = parse(text);
	const head = rows[0] || [];
	const ri = head.findIndex((x) => x.trim().toLowerCase() === ROOM_COLUMN.toLowerCase());
	if (ri < 0) return [];
	const ni = head.findIndex((x) => x.trim().toLowerCase() === "name");
	const problems = [];
	for (let i = 1; i < rows.length; i++) {
		const want = (rows[i][ri] ?? "").trim();
		const c = doc.model.channels.find((x) => x.name === (rows[i][ni] ?? "").trim());
		if (!c || c.kind !== 6) continue;
		const room = want ? doc.rooms.find((r) => r.name === want) : null;
		if (want && !room) problems.push({ row: i + 1, column: ROOM_COLUMN, code: "unknown_ref", params: { name: want } });
		doc.setRoom(c, room);
	}
	return problems;
}

// What a file is, before anything changes: channels / contacts / zones / rxLists / dtmfContacts / aprs /
// channelPrivacy / rooms / chirp / qdmr / zip, or null
export function kindOf(name, text) {
	if (/\.ya?ml$/i.test(name)) return "qdmr";
	const rows = parse(text);
	if (isRooms(rows)) return "rooms";
	const t = detect(text);
	if (t === "channels" && /^(location|loc)$/i.test((rows[0]?.[0] ?? "").trim())) return "chirp";
	return t;
}

// [{name, bytes}] -> [{name, text}], a .zip opened into its files
export async function expand(files) {
	const out = [];
	const dec = new TextDecoder();
	for (const f of files) {
		if (/\.zip$/i.test(f.name)) {
			for (const [name, data] of await unzip(f.bytes)) if (/\.(csv|ya?ml)$/i.test(name)) out.push({ name: name.split("/").pop(), text: dec.decode(data) });
		} else out.push({ name: f.name, text: dec.decode(f.bytes) });
	}
	return out;
}

const ORDER = ["rooms", "contacts", "rxLists", "dtmfContacts", "aprs", "channels", "chirp", "zones", "channelPrivacy"];

// Import into doc (in place). opts.add: add to what's there (match by name, new rows get free numbers) instead of
// making each table match its file. opts.zone: a zone name for the channels a CHIRP / repeater file added.
// Returns {results: [{name, table, added, updated, removed, problems, unknown}], skipped: [names], zone}
export function importFiles(doc, files, { add = false, zone = null } = {}) {
	const tagged = files.map((f) => ({ ...f, kind: kindOf(f.name, f.text) }));
	const results = [], skipped = tagged.filter((f) => !f.kind).map((f) => f.name);
	let madeZone = null;
	for (const kind of ["qdmr", ...ORDER]) {
		for (const f of tagged.filter((x) => x.kind === kind)) {
			if (kind === "qdmr") {
				const r = importQdmr(doc.model, f.text);
				doc.chanRoom = new Map();	// every channel is new
				results.push({ name: f.name, table: "qdmr", counts: r.counts, notes: r.notes, problems: [] });
				continue;
			}
			if (kind === "rooms") { results.push({ name: f.name, ...importRooms(doc, f.text, add) }); continue; }
			const before = new Set(doc.model.channels);
			const table = kind === "chirp" ? "channels" : kind;
			const was = TABLES[table] ? rowsOf(doc, table) : null;
			const r = importTable(doc.model, f.text, table, { add });
			if (kind === "channels") r.problems.push(...linkRooms(doc, f.text));
			r.unknown = (r.unknown || []).filter((x) => x.trim().toLowerCase() !== ROOM_COLUMN.toLowerCase());
			// "updated": records whose row now reads differently, not every row the file named
			if (was) {
				const now = rowsOf(doc, table);
				r.updated = [...now].filter(([rec, text]) => was.has(rec) && was.get(rec) !== text).length;
			}
			results.push({ name: f.name, ...r, table: kind });
			const fresh = doc.model.channels.filter((c) => !before.has(c));
			if (zone && fresh.length && (kind === "chirp" || kind === "channels")) {
				let z = doc.model.zones.find((x) => x.name === zone);
				if (!z) {
					if (doc.model.zones.length >= LIMITS.zones) continue;
					z = { name: zone.slice(0, LIMITS.name), channels: [], slot: null };
					doc.model.zones.push(z);
				}
				z.channels.push(...fresh.slice(0, Math.max(0, LIMITS.zoneChannels - z.channels.length)));
				madeZone = z.name;
			}
		}
	}
	return { results, skipped, zone: madeZone };
}

// ---------- copy settings between channels ----------

// What can be copied, by group. Frequencies and names never are; the mode's own settings only to the same mode
export const COPY_GROUPS = [
	{ key: "power", label: "Power", fields: ["power"] },
	{ key: "fm", label: "FM: bandwidth, tones, squelch", fields: ["bw", "rxTone", "txTone", "squelch", "toneBurst"], when: (c) => c.mode === "fm" && !c.kind },
	{ key: "dmr", label: "DMR: color code, timeslot, contact, RX group list", fields: ["colorCode", "timeslot", "contact", "rxList"], when: (c) => c.mode === "dmr" && !c.kind },
	{ key: "dmrx", label: "DMR extras: own DMR ID, DMO, roaming, talker alias, privacy", fields: ["dmrId", "dmo", "roam", "aliasTs1", "aliasTs2", "dmrPrivacy", "dmrAesKid", "sfr", "sfrA", "sfrB"], when: (c) => c.mode === "dmr" && !c.kind },
	{ key: "mode", label: "Digital mode settings (YSF, P25, NXDN, D-STAR, M17)", fields: ["params"], when: (c) => !!c.kind },
	{ key: "scan", label: "Scan skip", fields: ["allSkip", "zoneSkip"] },
	{ key: "tx", label: "TX time-out, RX only, VOX", fields: ["tot", "rxOnly", "vox"] },
	{ key: "aprs", label: "APRS and location", fields: ["aprs", "useLocation", "lat", "lon"] },
];

// The groups that apply from src to target: same mode (and digital kind) for the mode groups
export function copyableGroups(src, target) {
	return COPY_GROUPS.filter((g) => !g.when || (g.when(src) && g.when(target) && (g.key !== "mode" || src.kind === target.kind)));
}

export function copySettings(src, targets, keys) {
	let n = 0;
	for (const t of targets) {
		if (t === src) continue;
		for (const g of copyableGroups(src, t)) {
			if (!keys.includes(g.key)) continue;
			for (const f of g.fields) {
				if (!(f in src)) continue;
				t[f] = f === "params" ? structuredClone(src.params) : src[f];
			}
			// the TX frequency follows RX only
			if (g.key === "tx" && t.rxOnly) t.txHz = t.rxHz;
		}
		n++;
	}
	return n;
}

// ---------- wording ----------

const CODES = {
	range: (p) => `must be ${p.min}–${p.max}`,
	bad_freq: () => "not a frequency this radio uses",
	bad_tone: () => "not a CTCSS tone or DCS code",
	bad_value: (p) => `"${p.value}" isn't one of: ${p.allowed}`,
	bad_bool: () => "should be Yes or No",
	bad_dtmf: () => "not DTMF digits",
	bad_path: () => "not an APRS path",
	too_long: (p) => `too long${p.max ? ` (at most ${p.max})` : ""}`,
	too_many: (p) => `${p.count} is more than the radio holds (${p.max})`,
	no_name: () => "no name",
	unknown_ref: (p) => `nothing called "${p.name ?? p.value ?? ""}"`,
	ambiguous_ref: (p) => `more than one "${p.name ?? p.value ?? ""}"`,
	id_range: () => "ID out of range",
	chirp_duplicate: (p) => `Location ${p.location} used twice`,
	chirp_wfm_band: () => "WFM is only for the broadcast band",
	chirp_priority: () => "priority scan (P) isn't kept: scanned normally",
	chirp_name_shortened: (p) => `name cut to ${p.max} characters`,
	bad_room: (p) => `room "${p.name}": its ID must be 0–99999 and DG-ID 0–127`,
	privacy_duplicate: () => "listed twice",
	privacy_key_required: () => "needs a key ID",
	privacy_state: () => "enabled and algorithm don't agree",
};

export function problemText(p) {
	const what = (CODES[p.code] || (() => p.code.replace(/_/g, " ")))(p.params || {});
	const where = p.row ? `Row ${p.row}${p.column ? `, ${p.column}` : ""}: ` : "";
	return `${where}${what}${p.skipped ? " (row skipped)" : ""}`;
}

export const TABLE_NAMES = { channels: "channels", chirp: "channels (CHIRP)", contacts: "contacts", zones: "zones", rxLists: "RX group lists", dtmfContacts: "DTMF contacts", aprs: "APRS settings", channelPrivacy: "channel privacy", rooms: "YSF rooms", qdmr: "qdmr codeplug" };
