// The demo radio's starting codeplug: a few channels of each kind so every screen has something to show
import { CodeplugImage } from "../engine/codeplug/image.js";
import { decode, encode, newChannel, newContact } from "../engine/codeplug/model.js";
import { setKind } from "../engine/codeplug/channelmodes.js";
import { Doc } from "./doc.js";

export function buildDemo() {
	const m = decode(CodeplugImage.blank());
	m.general.radioName = "N0CALL";
	m.general.dmrId = 3100001;
	m.general.bootLine1 = "DM32Eternal";
	m.general.bootLine2 = "Demo radio";
	const ct = (name, id, type = "group") => { const c = newContact({ name, id, type }); m.contacts.push(c); return c; };
	const ww = ct("Worldwide", 91), na = ct("North America", 93), usa = ct("USA", 3100), ne = ct("New England", 3181), parrot = ct("Parrot", 9990, "private");
	ct("Local", 9);
	m.rxLists.push({ name: "Hotspot TGs", contacts: [ww, na, usa, ne] });
	const ch = (o) => { const c = newChannel(o); m.channels.push(c); return c; };
	const hs = 438800000;
	const dmr = [
		ch({ name: "HS Worldwide", rxHz: hs, txHz: hs, mode: "dmr", colorCode: 1, timeslot: 2, contact: ww, rxList: m.rxLists[0] }),
		ch({ name: "HS North Amer", rxHz: hs, txHz: hs, mode: "dmr", colorCode: 1, timeslot: 2, contact: na, rxList: m.rxLists[0] }),
		ch({ name: "HS USA", rxHz: hs, txHz: hs, mode: "dmr", colorCode: 1, timeslot: 2, contact: usa, rxList: m.rxLists[0] }),
		ch({ name: "HS New England", rxHz: hs, txHz: hs, mode: "dmr", colorCode: 1, timeslot: 2, contact: ne, rxList: m.rxLists[0] }),
		ch({ name: "HS Parrot", rxHz: hs, txHz: hs, mode: "dmr", colorCode: 1, timeslot: 2, contact: parrot }),
	];
	const ysf = (name, dg) => { const c = ch({ name, rxHz: 438825000, txHz: 438825000 }); setKind(m, c, 6); c.params = { ...c.params, dt: 2, rxDgid: dg, txDgid: dg }; return c; };
	const ys = [ysf("YSF Local", 0), ysf("AmericaLink", 20), ysf("Florida Link", 40)];
	const fm = [
		ch({ name: "2m Calling", rxHz: 146520000, txHz: 146520000, bw: 25 }),
		ch({ name: "70cm Calling", rxHz: 446000000, txHz: 446000000, bw: 25 }),
		ch({ name: "Repeater A", rxHz: 146940000, txHz: 146340000, bw: 25, txTone: "110.9" }),
		ch({ name: "Repeater B", rxHz: 443350000, txHz: 448350000, bw: 25, txTone: "77.0", rxTone: "77.0" }),
	];
	const wx = [162400000, 162475000, 162550000].map((hz, i) => ch({ name: `NOAA WX${i + 1}`, rxHz: hz, txHz: hz, bw: 25, rxOnly: true }));
	m.zones.push({ name: "Hotspot DMR", channels: dmr }, { name: "Fusion", channels: ys }, { name: "Analog", channels: fm }, { name: "Weather", channels: wx });
	m.modeSettings[6] = { src: "N0CALL", down: "", up: "" };
	const img = encode(m);
	// the rooms, and the Fusion channels linked to theirs
	const d = new Doc(img);
	d.rooms.push({ name: "AmericaLink", node: false, id: 21080, dgid: null },
		{ name: "Florida Link", node: false, id: 40595, dgid: null }, { name: "CQ-UK", node: false, id: 28250, dgid: null });
	const fusion = d.model.channels.filter((c) => c.kind === 6);
	d.setRoom(fusion[1], d.rooms[0]);
	d.setRoom(fusion[2], d.rooms[1]);
	return d.encode();
}
