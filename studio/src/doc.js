// One open codeplug: the RadioFoundry model, the WIRES-X rooms, undo history and the list of changes against what
// was read from the radio (or opened from a file).
import { decode, encode, validate, refNumber } from "../engine/codeplug/model.js";
import { CodeplugImage } from "../engine/codeplug/image.js";
import { kindName } from "../engine/codeplug/modes.js";
import { mhz } from "../engine/codeplug/fields.js";
import { decodeRooms, encodeRooms, roomValid, assignSlots } from "./rooms.js";
import { nameCheck } from "../engine/codeplug/modebytes.js";

const UNDO_MAX = 30;

export class Doc {
	constructor(image, { name = "codeplug", fromRadio = false, restricted = false } = {}) {
		this.name = name;
		this.fromRadio = fromRadio;
		this.restricted = restricted;
		this.origin = image.clone();
		this.load(image);
		this.originSummary = summarize(this.model, this.rooms, (c) => this.roomOf(c));
		this.undoStack = [];
		this.redoStack = [];
		this.dirty = false;
	}

	static blank() {
		return new Doc(CodeplugImage.blank(), { name: "new-codeplug" });
	}

	load(image) {
		this.model = decode(image);
		this.model.modeSettings ??= {};
		this.rooms = decodeRooms(image.bytes);
		// YSF channels linked to a room: their block's reference resolved to the room (slot and name check)
		this.chanRoom = new Map();
		for (const c of this.model.channels) {
			const ref = c.kind === 6 ? c.params?.roomRef : null;
			const r = ref && this.rooms.find((x) => x.slot === ref.index - 1 && nameCheck(x.name) === ref.check);
			if (r) this.chanRoom.set(c, r);
		}
	}

	roomOf(c) {
		const r = this.chanRoom.get(c);
		return r && this.rooms.includes(r) ? r : null;
	}

	// Link a YSF channel to a room, or unlink it (null). Call inside change()
	setRoom(c, r) {
		if (r) this.chanRoom.set(c, r);
		else {
			this.chanRoom.delete(c);
			if (c.params) c.params = { ...c.params, roomRef: null };
		}
	}

	channelsOf(r) {
		return this.model.channels.filter((c) => c.kind === 6 && this.chanRoom.get(c) === r);
	}

	// The image to save or write: the rooms' slots first, so each linked channel's reference names its room's slot,
	// then the model's records, then the rooms into the settings area
	encode() {
		assignSlots(this.model.base?.bytes ?? new Uint8Array(0), this.rooms);
		for (const [c, r] of this.chanRoom) {
			if (c.kind !== 6 || !c.params) continue;
			const ref = this.rooms.includes(r) ? { index: r.slot + 1, check: nameCheck(r.name) } : null;
			if (JSON.stringify(ref) !== JSON.stringify(c.params.roomRef ?? null)) c.params = { ...c.params, roomRef: ref };
		}
		const img = encode(this.model);
		encodeRooms(img.bytes, this.rooms);
		return img;
	}

	// Every edit goes through here: a snapshot for undo first. fn returning false cancels.
	change(fn) {
		const snap = this.encode();
		const r = fn();
		if (r === false) return false;
		this.undoStack.push(snap);
		if (this.undoStack.length > UNDO_MAX) this.undoStack.shift();
		this.redoStack = [];
		this.dirty = true;
		return true;
	}

	undo() {
		if (!this.undoStack.length) return false;
		this.redoStack.push(this.encode());
		this.load(this.undoStack.pop());
		this.dirty = true;
		return true;
	}

	redo() {
		if (!this.redoStack.length) return false;
		this.undoStack.push(this.encode());
		this.load(this.redoStack.pop());
		this.dirty = true;
		return true;
	}

	// After a write or save: the current state becomes the reference for changes
	settle(image) {
		this.origin = image.clone();
		this.load(image);
		this.originSummary = summarize(this.model, this.rooms, (c) => this.roomOf(c));
		this.dirty = false;
	}

	problems(features = null) {
		const out = validate(this.model, { features });
		this.rooms.forEach((r) => {
			if (!roomValid(r)) out.push({ level: "error", table: "rooms", item: r, field: "id", code: "room_invalid", params: {} });
		});
		return out;
	}

	// What changed since the reference, as readable lines grouped by area
	changes() {
		return diff(this.originSummary, summarize(this.model, this.rooms, (c) => this.roomOf(c)));
	}
}

export function channelMode(c) {
	if (c.kind) return kindName(c.kind);
	return c.mode === "dmr" ? "DMR" : "FM";
}

function chanText(c, roomOf) {
	const parts = [channelMode(c), mhz(c.rxHz)];
	if (c.txHz !== c.rxHz) parts.push(`TX ${mhz(c.txHz)}`);
	if (c.kind === 6 && c.params) parts.push(`DG-ID ${c.params.rxDgid}${c.params.txDgid !== c.params.rxDgid ? "/" + c.params.txDgid : ""}${roomOf(c) ? " → room " + roomOf(c).name : c.params.roomRef ? " → room" : ""}`);
	else if (!c.kind && c.mode === "dmr") parts.push(`CC${c.colorCode} TS${c.timeslot}${c.contact ? " → " + (c.contact.name ?? c.contact) : ""}`);
	else if (!c.kind && (c.rxTone || c.txTone)) parts.push(`tone ${c.txTone || "-"}/${c.rxTone || "-"}`);
	return parts.join(" · ");
}

// A short fingerprint of a startup image, so a new one shows as a change
function splashId(b) {
	let h = 0x811C9DC5;
	for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193) >>> 0;
	return (h >>> 0).toString(16).slice(0, 6);
}

// Text after HIDE is compared but not shown
const HIDE = "\u0001";

// A comparable picture of the codeplug: per area, a key and a text per record
function summarize(m, rooms, roomOf = () => null) {
	const g = m.general;
	const ys = m.modeSettings?.[6] ?? {};
	return {
		Channels: new Map(m.channels.map((c) => [c, `${c.name} (${chanText(c, roomOf)})${HIDE}${JSON.stringify(c.params ?? null)} ${c.power}|${c.bw}|${c.rxOnly}|${c.tagTx}|${c.allSkip}|${c.zoneSkip}|${c.squelch}|${refNumber(c.rxList)}`])),
		Zones: new Map(m.zones.map((z, i) => [z, `${z.name}: ${z.channels.length} channels${HIDE}[${z.channels.map(refNumber).join(",")}] @${i}`])),
		Contacts: new Map(m.contacts.map((c) => [c, `${c.name} (${c.type} ${c.id}${c.timeslot ? " TS" + c.timeslot : ""})`])),
		"RX group lists": new Map(m.rxLists.map((l) => [l, `${l.name}: ${l.contacts.length} contacts${HIDE}[${l.contacts.map(refNumber).join(",")}]`])),
		Rooms: new Map(rooms.map((r) => [r, `${r.name} (${r.node ? "node" : "room"} ${r.id}${r.dgid != null ? ", DG-ID " + r.dgid : ""})`])),
		Radio: new Map([
			["name", `Radio name: ${g.radioName || "—"}`], ["id", `DMR ID: ${g.dmrId || "—"}`],
			["boot", `Boot text: ${g.bootLine1} / ${g.bootLine2}`], ["hang", `Hang times: group ${g.groupHang}, private ${g.privateHang}`],
			["tones", `Tones: call end ${g.callEndTone ?? "default"}, TOT warning ${g.totWarnTone ?? "default"}, battery ${g.batteryTone ?? "default"}, TX denied ${g.txDenyTone ?? "default"}`],
			["ysf", `YSF callsigns: ${ys.src || "—"} / ${ys.down || "—"} / ${ys.up || "—"}`],
			["splash", `Startup screen: ${g.bootColor ? "custom image #" + splashId(g.bootColor) : g.bootColor === null ? "built-in" : "unchanged"}`],
		]),
	};
}

// Records are matched by identity: undo reloads the model, so after an undo everything re-matches by text instead
function diff(a, b) {
	const out = [];
	for (const area of Object.keys(b)) {
		const before = a[area], after = b[area];
		const lines = [];
		const beforeTexts = new Set(before.values()), afterTexts = new Set(after.values());
		const shortName = (t) => t.split(HIDE)[0];
		if (area === "Radio") {
			for (const [k, t] of after) if (before.get(k) !== t) lines.push({ op: "change", text: t, was: before.get(k) });
		} else {
			// the same record object on both sides (no undo since) with new text: a change, whatever was renamed
			const matched = new Set();
			for (const [k, tAfter] of after) {
				if (!before.has(k)) continue;
				matched.add(k);
				const tBefore = before.get(k);
				if (tBefore === tAfter) continue;
				const a = shortName(tAfter), b = shortName(tBefore);
				lines.push(a === b ? { op: "change", text: `${a} · ${area === "Zones" ? "channel order changed" : "other settings changed"}` } : { op: "change", text: a, was: b });
			}
			const removed = [...before].filter(([k, t]) => !matched.has(k) && !afterTexts.has(t)).map(([, t]) => t);
			const added = [...after].filter(([k, t]) => !matched.has(k) && !beforeTexts.has(t)).map(([, t]) => t);
			// a record whose name stayed but whose details moved reads as a change
			const nameOf = (t) => t.split(" (")[0].split(":")[0];
			const removedByName = new Map(removed.map((t) => [nameOf(t), t]));
			for (const t of added) {
				const was = removedByName.get(nameOf(t));
				if (was !== undefined) {
					lines.push({ op: "change", text: shortName(t), was: shortName(was) });
					removedByName.delete(nameOf(t));
				} else lines.push({ op: "add", text: shortName(t) });
			}
			for (const t of removedByName.values()) lines.push({ op: "remove", text: shortName(t) });
		}
		if (lines.length) out.push({ area, lines });
	}
	return out;
}
