import {
  CODEPLUG_SPAN,
  DM32_STOCK,
  STOCK,
  classify,
  codeplugSectors,
  detectStock,
  detectStock2,
  importStock,
  importStock2
} from "./chunk-X2RHYOG5.js";
import {
  VFOS,
  decode,
  empty,
  encode,
  writeRanges
} from "./chunk-4ZVHPAEH.js";
import {
  CodeplugImage
} from "./chunk-5MUOYFFK.js";

// flasher/migrate.js
function stockLayoutOf(bytes) {
  let { layout } = classify(bytes);
  return STOCK[layout] ? layout : null;
}
var readSpan = (layout) => Math.max(CODEPLUG_SPAN, layout ? STOCK[layout].size : 0);
function channelsWanted({ before, spiSize, saved }) {
  if (before === "rfoundry" || before === "openfw" || !spiSize) return !1;
  let all = Math.max(...Object.keys(STOCK).map(readSpan));
  return !(saved && saved.length >= all && !stockLayoutOf(saved));
}
function stockSource(live, saved) {
  let fromSaved = savedStock(saved);
  return fromSaved ? { bytes: saved.subarray(0, readSpan(fromSaved)), layout: fromSaved, from: "backup" } : { bytes: live, layout: stockLayoutOf(live), from: "radio" };
}
function savedStock(saved) {
  let layout = saved ? stockLayoutOf(saved) : null;
  return layout && saved.length >= readSpan(layout) ? layout : null;
}
function convertStock(bytes, layout) {
  if (!layout || detectStock(bytes) !== layout) throw new Error("no stock codeplug this page can read");
  let m = empty(), { counts, notes } = importStock(m, bytes, layout);
  return { image: encode(m).bytes.slice(0, CODEPLUG_SPAN), counts, notes };
}
function imageCounts(bytes) {
  let m = decode(CodeplugImage.from(bytes.subarray(0, CODEPLUG_SPAN)));
  return { channels: m.channels.length, contacts: m.contacts.length, rxLists: m.rxLists.length, zones: m.zones.length };
}
function migrationSectors(image, radio, protect = []) {
  let want = radio.slice(0, CODEPLUG_SPAN);
  for (let [a, b] of writeRanges()) want.set(image.subarray(a, b), a);
  return want.set(radio.subarray(VFOS[0], VFOS[1]), VFOS[0]), codeplugSectors(want, radio, protect);
}
function checkMigration(sectors, readBack, want) {
  let differ = [];
  for (let [addr, data] of sectors) {
    let got = readBack.subarray(addr, addr + data.length), vfo = (i) => addr + i >= VFOS[0] && addr + i < VFOS[1];
    (got.length !== data.length || got.some((x, i) => x !== data[i] && !vfo(i))) && differ.push(addr);
  }
  let have = null;
  try {
    have = imageCounts(readBack);
  } catch {
  }
  let counted = !!have && Object.keys(want).every((k) => have[k] === want[k]);
  return { ok: !differ.length && counted, differ, have };
}
function convertPagedStock(bytes) {
  if (!bytes || detectStock2(bytes) !== DM32_STOCK) return null;
  let m = empty(), { counts, notes } = importStock2(m, bytes);
  return { image: encode(m), counts, notes };
}
var countsOf = (img) => {
  try {
    return classify(img.bytes).layout === "openfw" ? imageCounts(img.bytes) : null;
  } catch {
    return null;
  }
};
async function writeConverted(tr, radios, conv, { ask = async () => !0, progress = () => {
} } = {}) {
  if (await tr.identify(radios), (await tr.storage())?.region === "foreign" && !await tr.claimStorage()) throw new Error("the settings area could not be claimed");
  let have = await tr.read({ iddb: !1, progress: (d, n) => progress("reading", d, n) }), now = countsOf(have);
  if (now?.channels && !await ask(now)) return { written: !1, ok: !1, have: now };
  let want = CodeplugImage.from(conv.image.bytes.slice(0, CODEPLUG_SPAN));
  want.bytes.set(have.bytes.subarray(VFOS[0], VFOS[1]), VFOS[0]);
  let res = await tr.write(want, have, { progress: (d, n) => progress("writing", d, n) });
  await tr.verify(want, res.plan, { progress: (d, n) => progress("checking", d, n) }), await tr.finish();
  let got = countsOf(await tr.read({ iddb: !1 }));
  return { written: !0, ok: !!got && Object.keys(conv.counts).every((k) => got[k] === conv.counts[k]), have: got };
}
export {
  channelsWanted,
  checkMigration,
  convertPagedStock,
  convertStock,
  imageCounts,
  migrationSectors,
  readSpan,
  savedStock,
  stockLayoutOf,
  stockSource,
  writeConverted
};
