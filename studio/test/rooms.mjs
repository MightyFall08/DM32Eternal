import assert from "node:assert/strict";
import { buildDemo } from "../src/demo.js";
import { Doc } from "../src/doc.js";
import { decodeRooms } from "../src/rooms.js";
import { decodeArea } from "../engine/codeplug/kv.js";
const img = buildDemo();
const d = new Doc(img, {});
console.log("rooms", d.rooms.map(r => [r.name, r.id, r.dgid]));
console.log("channels", d.model.channels.length, "ysf", d.model.channels.filter(c=>c.kind===6).map(c=>c.params.rxDgid));
assert.equal(d.rooms.length, 3);
// an edit to the model must keep rooms (encodeModes rebuilds the area)
d.change(() => { d.model.channels[0].name = "Renamed"; d.model.channels.find(c=>c.kind===6).params.rxDgid = 33; });
const e = d.encode();
const d2 = new Doc(e, {});
assert.equal(d2.rooms.length, 3); assert.equal(d2.model.channels[0].name, "Renamed");
console.log("after edit: rooms kept", d2.rooms.length, "ysf dgids", d2.model.channels.filter(c=>c.kind===6).map(c=>c.params.rxDgid));
// rooms changes appear in the diff
d2.change(() => { d2.rooms.push({ name: "Test", node: true, id: 12345, dgid: 5 }); d2.rooms[0].name = "AL"; });
console.log(JSON.stringify(d2.changes(), null, 1));
// undo
d2.undo(); assert.equal(d2.rooms.length, 3);
// unedited byte-identical
const d3 = new Doc(e, {}); assert.ok(d3.encode().bytes.every((x,i)=>x===e.bytes[i]), "byte identical with rooms");
// area entries: are other keys preserved
console.log("area keys", decodeArea(e.bytes).entries.map(x=>x.key.toString(16)).join(" "));
console.log("problems", d3.problems().map(p=>p.code));
console.log("OK");
