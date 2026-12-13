import assert from "node:assert/strict";
import { buildDemo } from "../src/demo.js";
import { Doc } from "../src/doc.js";
import { nameCheck } from "../engine/codeplug/modebytes.js";
import { decodeArea } from "../engine/codeplug/kv.js";
const d = new Doc(buildDemo(), {});
const ysf = d.model.channels.filter((c) => c.kind === 6);
const al = d.rooms.find((r) => r.name === "AmericaLink");
d.change(() => { d.setRoom(ysf[1], al); });
let img = d.encode();
let d2 = new Doc(img, {});
const c2 = d2.model.channels.filter((c) => c.kind === 6)[1];
assert.equal(d2.roomOf(c2)?.name, "AmericaLink", "link survives save");
assert.deepEqual(c2.params.roomRef, { index: al.slot + 1, check: nameCheck("AmericaLink") });
// the tag bytes the firmware reads: block offset 13..16
console.log("ref", c2.params.roomRef, "slot", d2.rooms.find(r=>r.name==="AmericaLink").slot);
// untouched: byte identical
assert.ok(new Doc(img, {}).encode().bytes.every((x, i) => x === img.bytes[i]), "byte identical");
// rename the room: still linked, new check
d2.change(() => { d2.rooms.find((r) => r.name === "AmericaLink").name = "America Link"; });
let d3 = new Doc(d2.encode(), {});
const c3 = d3.model.channels.filter((c) => c.kind === 6)[1];
assert.equal(d3.roomOf(c3)?.name, "America Link", "follows rename");
// a room before it deleted: slots shift, link follows
d3.change(() => { d3.rooms.splice(0, 0); d3.rooms.unshift({ name: "First", node: false, id: 11111, dgid: null }); });
let d4 = new Doc(d3.encode(), {});
assert.equal(d4.roomOf(d4.model.channels.filter((c) => c.kind === 6)[1])?.name, "America Link", "follows slot shift");
// delete the room: link cleared
d4.change(() => { d4.rooms = d4.rooms.filter((r) => r.name !== "America Link"); });
let d5 = new Doc(d4.encode(), {});
const c5 = d5.model.channels.filter((c) => c.kind === 6)[1];
assert.equal(d5.roomOf(c5), null); assert.equal(c5.params.roomRef, null);
// unlink explicitly
d4.change(() => { d4.setRoom(d4.model.channels.filter((c) => c.kind === 6)[1], null); });
// undo restores link
const d6 = new Doc(img, {});
const c6 = d6.model.channels.filter((c) => c.kind === 6)[1];
d6.change(() => d6.setRoom(c6, null));
assert.equal(d6.roomOf(c6), null);
d6.undo();
assert.equal(d6.roomOf(d6.model.channels.filter((c) => c.kind === 6)[1])?.name, "AmericaLink", "undo restores");
console.log("changes:", JSON.stringify(new Doc(buildDemo(),{}).changes()));
console.log("OK");
