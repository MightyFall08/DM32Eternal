// WIRES-X rooms and nodes as YSF call targets: the codeplug settings area's Targets family (RadioFoundry
// channel-modes.md 5.2, keys 0x1000-0x17FF), which exists for addresses a DMR contact can't hold. Record:
//   0 kind (6 = YSF)   1 flags: bits 0-1 call type (1 group), bit 4 a node (else a room)
//   2 name (16, 0xFF padded)   18 room or node ID (u32 LE, 0 none)   22 DG-ID (0xFF none)
// Firmware that doesn't read targets keeps them byte for byte, so they're safe on today's radios.
import { decodeArea, putArea, dedupe } from "../engine/codeplug/kv.js";

export const TARGET_BASE = 0x1000, TARGET_MAX = 0x800, YSF_KIND = 6;
const NAME_LEN = 16, REC_LEN = 23, NODE = 0x10;

export const isYsfTarget = ({ key, value }) => key >= TARGET_BASE && key < TARGET_BASE + TARGET_MAX && value.length >= 18 && value[0] === YSF_KIND;

export function decodeRooms(bytes) {
	const area = decodeArea(bytes);
	if (area.state !== "valid") return [];
	return dedupe(area.entries).filter(isYsfTarget).map(({ key, value: v }) => {
		let name = "";
		for (let i = 2; i < 2 + NAME_LEN && v[i] !== 0xFF && v[i] !== 0; i++) name += String.fromCharCode(v[i]);
		const id = v.length >= 22 ? (v[18] | (v[19] << 8) | (v[20] << 16) | (v[21] << 24)) >>> 0 : 0;
		const dgid = v.length >= 23 && v[22] !== 0xFF ? v[22] : null;
		return { slot: key - TARGET_BASE, name, node: (v[1] & NODE) !== 0, id, dgid, raw: v.slice() };
	});
}

function encodeRoom(r) {
	const v = new Uint8Array(Math.max(REC_LEN, r.raw?.length ?? 0)).fill(0xFF);
	if (r.raw) v.set(r.raw);
	v[0] = YSF_KIND;
	v[1] = (v[1] === 0xFF ? 0 : v[1] & ~(0x03 | NODE)) | 1 | (r.node ? NODE : 0);
	v.fill(0xFF, 2, 2 + NAME_LEN);
	const name = (r.name || "").slice(0, NAME_LEN);
	for (let i = 0; i < name.length; i++) {
		const c = name.charCodeAt(i);
		v[2 + i] = c >= 0x20 && c <= 0x7E ? c : 0x3F;
	}
	const id = r.id >>> 0;
	v[18] = id & 0xFF; v[19] = (id >>> 8) & 0xFF; v[20] = (id >>> 16) & 0xFF; v[21] = (id >>> 24) & 0xFF;
	v[22] = r.dgid == null ? 0xFF : r.dgid & 0x7F;
	return v;
}

// Slots for the rooms, in list order, skipping slots that other targets in this image's area use. Sets r.slot; the
// same slots encodeRooms writes, so a channel's reference (YSF block, roomRef) can be made before the image is
export function assignSlots(bytes, rooms) {
	const area = decodeArea(bytes);
	const used = new Set(area.state === "valid" ? area.entries.filter((e) => !isYsfTarget(e) && e.key >= TARGET_BASE &&
		e.key < TARGET_BASE + TARGET_MAX).map((e) => e.key - TARGET_BASE) : []);
	let next = 0;
	for (const r of rooms) {
		while (used.has(next)) next++;
		if (next >= TARGET_MAX) throw new RangeError("Too many rooms");
		r.slot = next++;
	}
}

// The rooms written into an encoded image's settings area: other targets and keys kept as they are, YSF targets
// replaced by the list, slots reused in order. Throws RangeError when the area is full.
export function encodeRooms(bytes, rooms) {
	const area = decodeArea(bytes);
	if (area.state === "newer") throw new Error("This codeplug's settings area is from a newer firmware; rooms weren't saved.");
	if (area.state === "bad") {
		if (!rooms.length) return;
		throw new Error("The codeplug settings area is damaged; rooms weren't saved.");
	}
	const kept = area.entries.filter((e) => !isYsfTarget(e));
	assignSlots(bytes, rooms);
	const out = [...kept];
	for (const r of rooms) out.push({ key: TARGET_BASE + r.slot, value: encodeRoom(r) });
	if (!out.length && area.state === "empty") return;
	putArea(bytes, out);
}

export const roomValid = (r) => r.name && r.name.length <= NAME_LEN && Number.isInteger(r.id) && r.id >= 0 && r.id <= 99999 &&
	(r.dgid == null || (r.dgid >= 0 && r.dgid <= 127));
