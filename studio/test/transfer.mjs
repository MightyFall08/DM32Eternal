import assert from "node:assert/strict";
import { buildDemo } from "../src/demo.js";
import { Doc } from "../src/doc.js";
import { exportOne, exportZip, expand, importFiles, kindOf, copySettings, copyableGroups, problemText } from "../src/transfer.js";

const fresh = () => new Doc(buildDemo(), {});
const sum = (d) => JSON.stringify({ ch: d.model.channels.map((c) => [c.number, c.name, c.rxHz, c.txHz, c.mode, c.kind, c.rxTone, c.txTone, c.contact?.name ?? null, d.roomOf(c)?.name ?? null]),
	ct: d.model.contacts.map((c) => [c.number, c.name, c.id, c.type]), z: d.model.zones.map((z) => [z.name, z.channels.map((c) => c.number)]),
	r: d.rooms.map((r) => [r.name, r.id, r.node, r.dgid]) });

// 1. zip round trip: export everything, wreck the doc, import, same codeplug
{
	const d = fresh();
	const want = sum(d);
	const z = await exportZip(d);
	const files = await expand([{ name: "all.zip", bytes: z }]);
	assert.ok(files.some((f) => f.name === "ysf-rooms.csv"), "rooms in zip");
	const d2 = fresh();
	d2.model.channels[0].name = "WRONG";
	d2.rooms[0].dgid = 99;
	const r = importFiles(d2, files);
	assert.deepEqual(r.skipped, []);
	assert.equal(sum(d2), want, "zip round trip");
	// and the encoded image reads back the same
	assert.equal(sum(new Doc(d2.encode(), {})), want, "encode after import");
	console.log("ok zip round trip:", r.results.map((x) => `${x.table}+${x.added}/~${x.updated}/-${x.removed}`).join(" "));
}

// 2. a YSF channel's room travels in channels.csv
{
	const d = fresh();
	const ysf = d.model.channels.find((c) => c.kind === 6 && d.roomOf(c));
	assert.ok(ysf, "demo has a linked YSF channel");
	const csv = exportOne(d, "channels").text;
	assert.match(csv, /YSF Room/);
	const d2 = fresh();
	const c2 = d2.model.channels.find((c) => c.name === ysf.name);
	d2.setRoom(c2, null);
	importFiles(d2, [{ name: "channels.csv", text: csv }]);
	assert.equal(d2.roomOf(d2.model.channels.find((c) => c.name === ysf.name))?.name, d.roomOf(ysf).name, "room relinked");
	console.log("ok room column");
}

// 3. a RepeaterBook / CHIRP file is added after the channels, in its own zone, nothing overwritten
{
	const chirp = `Location,Name,Frequency,Duplex,Offset,Tone,rToneFreq,cToneFreq,DtcsCode,DtcsPolarity,Mode,TStep,Skip,Comment,URCALL,RPT1CALL,RPT2CALL
1,W1HDN,146.940000,-,0.600000,Tone,110.9,88.5,023,NN,FM,5.00,,Hartford,,,
2,W1NRG,147.345000,+,0.600000,TSQL,88.5,77.0,023,NN,FM,5.00,,,,,
3,K1CT,449.925000,-,5.000000,DTCS,88.5,88.5,244,NN,NFM,5.00,S,,,,
`;
	assert.equal(kindOf("repeaters.csv", chirp), "chirp");
	const d = fresh();
	const before = d.model.channels.map((c) => [c.number, c.name]);
	const r = importFiles(d, [{ name: "repeaters.csv", text: chirp }], { add: true, zone: "CT Repeaters" });
	assert.equal(r.results[0].added, 3);
	for (const [n, name] of before) assert.equal(d.model.channels.find((c) => c.number === n)?.name, name, "kept " + name);
	const z = d.model.zones.find((x) => x.name === "CT Repeaters");
	assert.deepEqual(z.channels.map((c) => c.name), ["W1HDN", "W1NRG", "K1CT"]);
	const w = d.model.channels.find((c) => c.name === "W1HDN");
	assert.equal(w.rxHz, 146940000); assert.equal(w.txHz, 146340000); assert.equal(w.txTone, "110.9"); assert.equal(w.rxTone, "");
	const k = d.model.channels.find((c) => c.name === "K1CT");
	assert.equal(k.txTone, "D244N"); assert.equal(k.bw, 12.5); assert.equal(k.allSkip, true);
	assert.equal(d.model.channels.find((c) => c.name === "W1NRG").rxTone, "77.0");
	new Doc(d.encode(), {});
	console.log("ok CHIRP add:", d.model.channels.length, "channels, zone", z.name);
	// replace mode: Location numbers win (channel 1 is overwritten)
	const d2 = fresh();
	importFiles(d2, [{ name: "r.csv", text: chirp }], { add: false });
	assert.equal(d2.model.channels.find((c) => c.number === 1).name, "W1HDN");
	console.log("ok CHIRP by location");
}

// 4. a talkgroup list added to the contacts: existing kept, a duplicate name updated, not doubled
{
	const d = fresh();
	const n0 = d.model.contacts.length;
	const keep = d.model.contacts[0];
	const csv = `Radio ID,Callsign,Call Type\n3109,Connecticut,Group\n31090,CT Statewide,Group\n${keep.id},${keep.name},${keep.type === "group" ? "Group" : "Private"}\n`;
	assert.equal(kindOf("tg.csv", csv), "contacts");
	const r = importFiles(d, [{ name: "tg.csv", text: csv }], { add: true });
	const got = r.results[0];
	assert.equal(d.model.contacts.filter((c) => c.name === keep.name).length, 1, "not doubled");
	assert.equal(got.added, 2); assert.equal(got.updated, 0, "an identical row is no change"); assert.equal(d.model.contacts.length, n0 + 2);
	const nums = d.model.contacts.map((c) => c.number);
	assert.equal(new Set(nums).size, nums.length, "unique numbers");
	assert.ok(nums.every((n) => Number.isInteger(n) && n > 0));
	console.log("ok contacts add:", got.added, "added,", got.updated, "updated");
	// replace mode makes contacts exactly the file; channels lose a removed contact
	const d2 = fresh();
	importFiles(d2, [{ name: "tg.csv", text: csv }], { add: false });
	assert.equal(d2.model.contacts.length, 3);
	new Doc(d2.encode(), {});
	console.log("ok contacts replace");
}

// 5. problems are worded, bad rows skipped, the rest kept
{
	const d = fresh();
	const csv = `Name,Receive Frequency,Transmit Frequency,Mode\nGood,145.500,145.500,FM\nBad,9999,9999,FM\n`;
	const r = importFiles(d, [{ name: "ch.csv", text: csv }], { add: true });
	assert.ok(r.results[0].problems.length >= 1);
	console.log("ok problems:", r.results[0].problems.map(problemText).join(" | "));
	assert.ok(d.model.channels.some((c) => c.name === "Good"));
	assert.ok(!d.model.channels.some((c) => c.name === "Bad"));
}

// 6. copy settings
{
	const d = fresh();
	const fm = d.model.channels.filter((c) => c.mode === "fm" && !c.kind);
	const dmr = d.model.channels.filter((c) => c.mode === "dmr" && !c.kind);
	assert.ok(fm.length >= 2 && dmr.length >= 2);
	fm[0].power = 2; fm[0].txTone = "100.0"; fm[0].rxTone = "100.0"; fm[0].bw = 25;
	const rx = fm[1].rxHz;
	copySettings(fm[0], [fm[1], dmr[0]], ["power", "fm"]);
	assert.equal(fm[1].power, 2); assert.equal(fm[1].txTone, "100.0"); assert.equal(fm[1].bw, 25); assert.equal(fm[1].rxHz, rx);
	assert.equal(dmr[0].power, 2, "power crosses modes");
	assert.equal(dmr[0].txTone, dmr[0].txTone);
	assert.ok(!copyableGroups(fm[0], dmr[0]).some((g) => g.key === "fm"), "FM tones don't go to DMR");
	dmr[0].colorCode = 7; dmr[0].timeslot = 2;
	copySettings(dmr[0], [dmr[1]], ["dmr"]);
	assert.equal(dmr[1].colorCode, 7); assert.equal(dmr[1].timeslot, 2);
	new Doc(d.encode(), {});
	console.log("ok copy settings");
}

// 7. qdmr out and back in
{
	const d = fresh();
	const y = exportOne(d, "qdmr").text;
	assert.equal(kindOf("x.yaml", y), "qdmr");
	const d2 = fresh();
	importFiles(d2, [{ name: "x.yaml", text: y }]);
	assert.equal(d2.model.channels.length, d.model.channels.length);
	new Doc(d2.encode(), {});
	console.log("ok qdmr");
}
