import {
  APP_BASE,
  BLOCK,
  CODEPLUG_SPAN,
  CRASH_BOOT_SOFT,
  CRASH_SOFT_MARK,
  DONE_LED,
  ECC,
  F4Stub,
  F4_MAGIC,
  FIRST_BLOCK,
  KEEP,
  MEM,
  MERGE,
  ROM_FLAG,
  ROM_REPEAT,
  SSI_PROG,
  STUB_MAGIC,
  SYS_SOFT_RSTN,
  Stub,
  StubError,
  TIMER2_VALUE,
  WDT_EN,
  appFileOffset,
  bundleFolder,
  bundleName,
  byCodeSha,
  carve,
  check,
  checkForm,
  checkWords,
  codecSectors,
  codeplugLayout,
  codeplugSectors,
  decrypt,
  deriveKey,
  describeFirmware,
  descriptor,
  extract,
  f405Sectors,
  f4Image,
  f4LoaderReader,
  forms,
  fromFlash,
  fromForm,
  fromMoved,
  hasRomFlag,
  identify,
  layoutName,
  layoutWindows,
  makeBundle,
  makePlan,
  moveBranches,
  moveCode,
  moveTables,
  noCodec,
  notBundle,
  openBundle,
  parseContainer,
  place,
  placedWindows,
  planInternal,
  planStock,
  profileFor,
  putBl,
  readRadio,
  registerShort,
  relocate,
  stubImages,
  targets,
  univFits,
  univForBoard,
  unzip,
  withCodec,
  writeCodeplug,
  zip
} from "../chunk-X2RHYOG5.js";
import {
  CABLES,
  CableError,
  Link,
  LinkError,
  RADIO_INFO_LEN,
  RFOUNDRY_NET,
  RFOUNDRY_USB,
  SIZE_KEYS,
  SerialStream,
  be32,
  browserErrorKey,
  concat,
  configure,
  context,
  crc16,
  crc32,
  currentError,
  describe,
  encodeBlock,
  equal,
  error,
  flashBytes,
  frame,
  fromHex,
  fromSerialInfo,
  fromUsbDevice,
  grantedPorts,
  hex,
  isCh340,
  knownRadioPort,
  le32,
  noAnswerKey,
  note,
  parseFrames,
  parseRadioInfo,
  probe,
  report,
  scrub,
  serialApi,
  serialSupported,
  setSink,
  sha256,
  sleep,
  startsWith,
  toHex,
  trail,
  u16be,
  u32le,
  whyNoAnswer
} from "../chunk-5MUOYFFK.js";

// support.js
function supportAfterSuccess(container) {
  let primary = document.querySelector(".creator-card .support-primary");
  if (!primary) return;
  let link = primary.cloneNode(!1);
  link.className = "support-thanks", link.textContent = primary.dataset.thanks + " \u2197", container.append(link);
}

// flasher/c7000.js
var CodecError = class extends Error {
  constructor(message, code = "internal") {
    super(message), this.name = "CodecError", this.code = code;
  }
}, HEAD = 64, ENTRIES = 7, find = (buf, pat, from = 0) => {
  outer: for (let i = from; i + pat.length <= buf.length; i++) {
    for (let k = 0; k < pat.length; k++) if (buf[i + k] !== pat[k]) continue outer;
    return i;
  }
  return -1;
}, sigBytes = (c) => concat(le32(c.codec_sig[0]), le32(c.codec_sig[1])), profilesFor = (c, boardId2) => c.profiles.filter((p) => p.board === boardId2), totalSize = (c, boardId2) => c.boards[boardId2]?.progmem_size || c.progmem_size, dataMemSize = (radio, mem, usual) => mem === "q128" && radio?.backup?.spi_size || usual, lowPart = (c, progmem) => progmem.length > c.progmem_size ? progmem.subarray(0, c.progmem_size) : progmem;
async function locateCodec(progmem, c, boardId2) {
  let profs = profilesFor(c, boardId2);
  if (progmem.length !== c.progmem_size || !profs.length) return null;
  for (let map of Object.values(c.codec_maps || {})) {
    if (map.board !== boardId2 || !map.code || !map.table_windows) continue;
    let p = profs.find((p2) => p2.code_sha256 === map.code.sha256 && p2.code_len === map.code.len), table = p && map.table_windows.find((w) => w.sha256 === p.tables_sha256 && w.len === p.tables_len);
    if (!table) continue;
    let codeAddr = map.code.flash - c.progmem_base, tablesAddr = table.flash - c.progmem_base;
    if (![codeAddr, tablesAddr].every((n) => Number.isInteger(n) && n >= 0) || codeAddr + p.code_len > progmem.length || tablesAddr + p.tables_len > progmem.length) continue;
    let code = progmem.subarray(codeAddr, codeAddr + p.code_len), tables = progmem.subarray(tablesAddr, tablesAddr + p.tables_len);
    if (await sha256(code) === p.code_sha256 && await sha256(tables) === p.tables_sha256)
      return { profile: p, codeAddr, tablesAddr, code: code.slice(), tables: tables.slice(), codeSha: p.code_sha256 };
  }
  let sig = sigBytes(c), heads = null;
  for (let at = find(progmem, sig); at >= 0; at = find(progmem, sig, at + 1)) {
    if (at % 4) continue;
    let here = (p) => p.stock_file?.code === c.progmem_base + at;
    for (let p of [...profs.filter(here), ...profs.filter((p2) => !here(p2))].filter((p2) => p2.code_sha256)) {
      let code = progmem.subarray(at, at + p.code_len);
      if (!(code.length !== p.code_len || await sha256(code) !== p.code_sha256)) {
        if (!heads) {
          heads = /* @__PURE__ */ new Map();
          for (let i = 0; i + HEAD < progmem.length; i += 4) {
            let h2 = crc32(progmem.subarray(i, i + HEAD));
            heads.has(h2) || heads.set(h2, []), heads.get(h2).push(i);
          }
        }
        for (let t2 of heads.get(p.tables_head_crc) || []) {
          let tables = progmem.subarray(t2, t2 + p.tables_len);
          if (tables.length === p.tables_len && await sha256(tables) === p.tables_sha256)
            return { profile: p, codeAddr: at, tablesAddr: t2, code: code.slice(), tables: tables.slice(), codeSha: p.code_sha256 };
        }
      }
    }
  }
  return null;
}
function codecSignature(buf, c, from = 0, to = buf.length) {
  let sig = sigBytes(c);
  for (let at = find(buf, sig, from); at >= 0 && at + sig.length <= to; at = find(buf, sig, at + 1)) if (at % 4 === 0) return at;
  return -1;
}
async function locateInFile(data, c, boardId2) {
  let at = c.app_base - c.progmem_base;
  for (let hdr of new Set(profilesFor(c, boardId2).map((p) => p.stock_header ?? c.stock_header))) {
    let body = data.subarray(hdr);
    if (body.length > c.progmem_size - at) continue;
    let progmem = new Uint8Array(c.progmem_size).fill(255);
    progmem.set(body, at);
    let got = await locateCodec(progmem, c, boardId2);
    if (got) return got;
  }
  return null;
}
var supported = (c, boardId2) => {
  let names = profilesFor(c, boardId2).filter((x) => x.stock_file).map((x) => x.name);
  return names.length ? ` (supported: ${names.join(", ")})` : "";
};
async function codecFromFile(data, c, boardId2) {
  if (data.length === c.progmem_size || data.length === totalSize(c, boardId2)) {
    let low = lowPart(c, data), got = await locateCodec(low, c, boardId2);
    if (got) return got;
    let hasCodec = codecSignature(low, c, c.app_start, c.boards[boardId2].slot[0]) >= 0;
    throw new CodecError(hasCodec ? `this program memory backup holds a stock codec build RadioFoundry has no recipe for; take the codec from a stock firmware file${supported(c, boardId2)}` : "this program memory backup contains no codec recognized for this radio", hasCodec ? "unmapped" : "not-vendor");
  }
  let sha = await sha256(data), p = profilesFor(c, boardId2).find((x) => x.stock_file?.sha256 === sha);
  if (!p) {
    let got = await locateInFile(data, c, boardId2);
    if (got) return got;
    let hasCodec = codecSignature(data, c) >= 0;
    throw new CodecError(hasCodec ? `this file holds a codec build RadioFoundry has no recipe for${supported(c, boardId2)}` : `not a stock firmware file the codec can be taken from${supported(c, boardId2)}`, hasCodec ? "unmapped" : "not-vendor");
  }
  let hdr = p.stock_header ?? c.stock_header, off = (a) => a - c.app_base + hdr, code = data.slice(off(p.stock_file.code), off(p.stock_file.code) + p.code_len), tables = data.slice(off(p.stock_file.tables), off(p.stock_file.tables) + p.tables_len);
  if (code.length !== p.code_len || tables.length !== p.tables_len || u32le(code, 0) !== c.codec_sig[0] || u32le(code, 4) !== c.codec_sig[1] || p.code_sha256 && await sha256(code) !== p.code_sha256 || p.tables_sha256 && await sha256(tables) !== p.tables_sha256)
    throw new CodecError("the codec areas in this file do not match");
  return {
    profile: p,
    codeAddr: p.stock_file.code - c.progmem_base,
    tablesAddr: p.stock_file.tables - c.progmem_base,
    code,
    tables,
    codeSha: await sha256(code)
  };
}
var align4 = (n) => n + 3 & -4, fitsRun = (lay, len) => len <= lay.run[1] - lay.run[0], codecMap = (c, got) => got.codeSha && byCodeSha(c.codec_maps, got.codeSha)[0] || null;
function slotBytes(c, boardId2, got) {
  let { profile: p, tables } = got, code = got.code, lay = c.boards[boardId2], codeOff = c.slot_header, tabOff = codeOff + align4(code.length), tabRam = p.slot_tables_ram ?? p.tables_ram;
  if (!(lay.tables[0] <= tabRam && tabRam + tables.length <= lay.tables[1])) throw new CodecError("table address outside the reserved modem SRAM window");
  let m = codecMap(c, got);
  if (!m) throw new CodecError("no codec map for this build: its code can't be moved to the board's codec window", "unmapped");
  if (m.code.run !== p.run || m.code.len !== code.length) throw new CodecError(`the codec map of ${p.name} doesn't match its profile`);
  if (!fitsRun(lay, code.length)) throw new CodecError("the codec is bigger than the board's codec window");
  if ((lay.run[0] - p.run) % 4) throw new CodecError("the codec window would change the code's word alignment");
  checkWords(code, m), tabRam !== p.tables_ram && (code = moveTables(new Uint8Array(code), m, { [p.tables_ram]: tabRam }));
  let rels = m.self_refs.map((r) => r.off).sort((a, b) => a - b), relOff = tabOff + align4(tables.length), relBytes = concat(...rels.map(le32)), crc = crc32(relBytes, crc32(tables, crc32(code))), words = [
    c.slot_magic,
    c.slot_version,
    codeOff,
    code.length,
    p.run,
    tabOff,
    tables.length,
    tabRam,
    ...p.entries,
    p.tag,
    crc,
    relOff,
    rels.length
  ], out = new Uint8Array(relOff + relBytes.length).fill(255);
  if (out.fill(0, 0, codeOff), words.forEach((w, i) => out.set(le32(w), 4 * i)), out.set(code, codeOff), out.set(tables, tabOff), out.set(relBytes, relOff), out.length > lay.slot[1] - lay.slot[0]) throw new CodecError("the codec does not fit the codec slot");
  return out;
}
async function readSlot(c, slot) {
  if (!slot || slot.length < c.slot_header) return null;
  let w = (i) => u32le(slot, 4 * i), version = w(1);
  if (w(0) !== c.slot_magic || version !== c.slot_version) return null;
  let [codeOff, codeLen, run, tabOff, tabLen, tabRam] = [w(2), w(3), w(4), w(5), w(6), w(7)];
  if (codeOff < c.slot_header || !codeLen || codeOff + codeLen > slot.length || tabOff + tabLen > slot.length) return null;
  let code = slot.subarray(codeOff, codeOff + codeLen), tables = slot.subarray(tabOff, tabOff + tabLen), [relOff, relCount] = [w(17), w(18)];
  if (relCount > c.slot_rel_max || relOff % 4 || relOff + 4 * relCount > slot.length) return null;
  let rels = Array.from({ length: relCount }, (_, i) => u32le(slot, relOff + 4 * i)), crc = crc32(slot.subarray(relOff, relOff + 4 * relCount), crc32(tables, crc32(code))), end = Math.max(tabOff + tabLen, relOff + 4 * relCount);
  return crc !== w(16) || u32le(code, 0) !== c.codec_sig[0] || u32le(code, 4) !== c.codec_sig[1] ? null : { version, run, tabRam, code, tables, rels, end, tag: w(15), crc: w(16), entries: Array.from({ length: ENTRIES }, (_, i) => w(8 + i)) };
}
async function parseSlot(c, boardId2, slot) {
  let r = await readSlot(c, slot);
  if (!r) return null;
  let lay = c.boards[boardId2];
  if (lay && !(fitsRun(lay, r.code.length) && lay.tables[0] <= r.tabRam && r.tabRam + r.tables.length <= lay.tables[1])) return null;
  let codeSha = await sha256(r.code), candidates = profilesFor(c, boardId2).filter((p) => (p.slot_code_sha256 ?? p.code_sha256) === codeSha), known = candidates[0];
  if (lay?.require_known_codec) {
    let tablesSha = await sha256(r.tables);
    if (known = candidates.find((p) => p.tables_sha256 === tablesSha && (p.slot_tables_ram ?? p.tables_ram) === r.tabRam && p.run === r.run && p.tag === r.tag && p.entries.length === r.entries.length && p.entries.every((entry, i) => entry === r.entries[i])), !known) return null;
    let rels = byCodeSha(c.codec_maps, known.code_sha256).find((m) => m.board === boardId2)?.self_refs.map((ref) => ref.off).sort((a, b) => a - b);
    if (!rels || rels.length !== r.rels.length || rels.some((off, i) => off !== r.rels[i])) return null;
  }
  return { length: r.end, version: r.version, tag: r.tag, crc: r.crc, codeSha, name: known?.name || null };
}
var RFOUNDRY_MARK = new TextEncoder().encode("RadioFoundry"), LEGACY_MARK = new TextEncoder().encode("OpenDigitalRadio");
async function analyze(progmem, c, boardId2) {
  let app2 = progmem.subarray(c.app_start, c.boards[boardId2].slot[0]), slotRaw = progmem.subarray(c.boards[boardId2].slot[0], c.boards[boardId2].slot[1]), slot = await parseSlot(c, boardId2, slotRaw), found = await locateCodec(lowPart(c, progmem), c, boardId2), codec = found && codecMap(c, found) ? found : null, firmware2 = app2.subarray(0, 4096).every((b) => b === 255) ? "empty" : find(app2, RFOUNDRY_MARK) >= 0 || find(app2, LEGACY_MARK) >= 0 ? "rfoundry" : found ? "stock" : "unknown", otherCodec = firmware2 === "unknown" && codecSignature(app2, c) >= 0 || !!found && !codec;
  return { firmware: firmware2, slot, slotBytes: slot ? slotRaw.slice(0, slot.length) : null, codec, otherCodec };
}
async function decide(c, boardId2, { slotInFlash = null, movedSlot = null, savedSlot = null, flashCodec = null, fileCodec = null, allowNone = !1 } = {}) {
  return slotInFlash ? { mode: "keep", slot: null, source: "flash", why: "keep" } : movedSlot ? { mode: "write", slot: movedSlot, source: "moved" } : flashCodec ? { mode: "write", slot: await checkedSlot(c, boardId2, flashCodec), source: "radio", name: flashCodec.profile.name, tag: flashCodec.profile.tag } : savedSlot && await parseSlot(c, boardId2, savedSlot) ? { mode: "write", slot: savedSlot, source: "browser" } : fileCodec instanceof Uint8Array && await parseSlot(c, boardId2, fileCodec) ? { mode: "write", slot: fileCodec, source: "image" } : fileCodec?.profile ? { mode: "write", slot: await checkedSlot(c, boardId2, fileCodec), source: "file", name: fileCodec.profile.name } : allowNone ? { mode: "none", slot: null, source: null } : null;
}
async function checkedSlot(c, boardId2, codec) {
  let slot = slotBytes(c, boardId2, codec);
  if (codec.profile.slot_code_sha256 && !await parseSlot(c, boardId2, slot))
    throw new CodecError("the relocated codec does not match its profile");
  return slot;
}
function target(c, boardId2, image, slot = null) {
  let room = c.boards[boardId2].slot[0] - c.app_start;
  if (image.length > room) throw new CodecError(`the image (${image.length} bytes) runs into the codec slot (${room} bytes free)`, "image");
  if (u32le(image, 0) === 0 || new Set(image.subarray(0, 64)).size < 2) throw new CodecError("this file is not a firmware image", "image");
  let end = slot ? c.app_end : c.app_start + Math.ceil(image.length / c.sector) * c.sector, out = new Uint8Array(end - c.app_start).fill(255);
  return out.set(image, 0), slot && out.set(slot, room), [c.app_start, out];
}
function progmemFromFile(c, boardId2, data, header = void 0) {
  if (data.length === c.progmem_size || data.length === totalSize(c, boardId2)) return lowPart(c, data);
  let body = data.subarray(header ?? (startsWith(data, c.stock_magic) ? c.stock_header : 0)), room = c.app_end - c.app_start;
  if (body.length > room) throw new CodecError(`the firmware (${body.length} bytes) is larger than the application area (${room} bytes)`, "internal");
  let progmem = new Uint8Array(c.progmem_size).fill(255);
  return progmem.set(body, c.app_start), progmem;
}
function isProgmemDump(data, c, boardId2) {
  if (data.length !== totalSize(c, boardId2) || bootloaderModel(c, data) !== boardId2) return !1;
  let app2 = data.subarray(c.app_start, Math.min(data.length, c.app_start + 4096));
  return app2.some((b) => b !== 255) && app2.some((b) => b !== 0);
}
function restoreTarget(c, progmem) {
  if (progmem.length < c.progmem_size) throw new CodecError("not a whole program memory backup", "damaged");
  return [c.app_start, progmem.slice(c.app_start, c.app_end)];
}
function bootloaderModel(c, head) {
  let text2 = new TextDecoder("latin1").decode(head.subarray(0, Math.min(head.length, c.app_start)));
  for (let [id, b] of Object.entries(c.boards)) if (b.bootloader_id && text2.includes(b.bootloader_id)) return id;
  return null;
}
function findCalibration(area, { area: end, page_id: id }) {
  for (let a = 4096; a + 4096 <= Math.min(area.length, end); a += 4096) if (area[a + 4095] === id) return a;
  return -1;
}
function calibrationCopies(copies, magic) {
  let m = new TextEncoder().encode(magic), ok = (d) => m.every((b, i) => d[i] === b), good = copies.filter((p) => ok(p.data));
  return {
    found: good.length > 0,
    missing: good.length && good.length < copies.length ? copies.find((p) => !ok(p.data)).where : null,
    keep: good.length ? good : copies
  };
}
var NAND_BLOCK = 131072, CAL_NAND_TRIES = 8;
async function findNandCalibration(read, { nand, magic }) {
  let m = new TextEncoder().encode(magic), first = null;
  for (let i = 0; i < CAL_NAND_TRIES; i++) {
    let addr = nand + i * NAND_BLOCK, data = await read(addr);
    if (first ||= { addr, data }, m.every((b, j) => data[j] === b)) return { addr, data };
  }
  return first;
}
var WIRE_RATE = 9e3, LINE_RATE = 11520, RECORD = 13, BEST_PACK = 0.3, SECTOR = 4096;
function readSeconds(bytes, { sizing = null, rate = null, plainRate = null } = {}) {
  let sectors = Math.ceil(bytes / SECTOR), wireRate = Math.min(rate || WIRE_RATE, LINE_RATE);
  if (sizing?.sectors) {
    let used = sectors * (1 - sizing.blank / sizing.sectors), scan = sizing.ms / 1e3 * (sectors / sizing.sectors), time = (pack) => Math.max((used * SECTOR * pack + sectors * RECORD) / wireRate, scan) + scan;
    return { seconds: time(1), least: time(BEST_PACK), upTo: !1 };
  }
  return plainRate ? { seconds: bytes / plainRate, upTo: !1 } : { seconds: sectors * (SECTOR + RECORD) / wireRate, upTo: !0 };
}
async function blankCount(stub, mem, start, end, { deadline = 8e3, stop = () => !1, window: window2 = 16 } = {}) {
  let t0 = Date.now(), span = window2 * SECTOR, n = Math.ceil((end - start) / span), gcd = (a, b) => b ? gcd(b, a % b) : a, step = Math.max(1, Math.round(n * 0.618));
  for (; gcd(step, n) !== 1; ) step++;
  let sectors = 0, blank = 0;
  for (let i = 0; i < n && !stop() && Date.now() - t0 < deadline; i++) {
    let a = start + i * step % n * span, sums = await stub.sums(mem, a, Math.min(window2, (end - a) / SECTOR)).catch((e) => {
      if (e.status === ECC) return [];
      throw e;
    });
    sectors += sums.length, blank += sums.filter((s) => s.blank).length;
  }
  return sectors ? { sectors, blank, ms: Date.now() - t0 } : null;
}

// flasher/vendorfile.js
var MAX_DEPTH = 3, MIN_SIZE = 64 * 1024;
function notFirmware(d) {
  if (d.length < MIN_SIZE) return "too small for a firmware image";
  if (d[0] === 77 && d[1] === 90) return "a Windows program";
  if (d[0] === 208 && d[1] === 207 && d[2] === 17 && d[3] === 224) return "an Office document";
  if (startsWith(d, "%PDF")) return "a PDF";
  let text2 = 0, n = Math.min(d.length, 4096);
  for (let i = 0; i < n; i++) (d[i] === 9 || d[i] === 10 || d[i] === 13 || d[i] >= 32 && d[i] < 127) && text2++;
  return text2 > n * 0.97 ? "a text file" : null;
}
var isZip = (d) => d.length > 4 && d[0] === 80 && d[1] === 75 && d[2] === 3 && d[3] === 4;
async function unpack(name, data, depth = 0, out = { files: [], skipped: [] }) {
  if (!isZip(data)) {
    let why = notFirmware(data);
    return why ? out.skipped.push({ path: name, why, problem: "not-firmware" }) : out.files.push({ path: name, data }), out;
  }
  if (depth >= MAX_DEPTH)
    return out.skipped.push({ path: name, why: "a zip nested too deep", problem: "too-deep" }), out;
  let entries;
  try {
    entries = await unzip(data);
  } catch (e) {
    return out.skipped.push({ path: name, why: `a damaged zip (${e.message})`, problem: "damaged" }), out;
  }
  for (let [path, body] of entries) {
    let base2 = path.split("/").pop();
    !base2 || path.startsWith("__MACOSX/") || base2.startsWith("._") || await unpack(depth ? `${name}/${path}` : path, body, depth + 1, out);
  }
  return out;
}
var keyedBoards = (fb2, first) => Object.values(fb2.boards).filter((b) => b.key_sha256).sort((a, b) => (b.id === first) - (a.id === first));
async function identifyFile(data, fb2, boardId2 = null) {
  let sha = await sha256(data), prof = profileFor(fb2.profiles, sha, boardId2);
  if (prof) return { sha, board: prof.board, kind: "codec", how: "sha256", profile: prof, known: fb2.known_files[sha] || prof.name };
  let bare = fb2.no_codec_files?.[sha];
  if (bare) return { sha, board: null, known: bare.name, how: "sha256", problem: "not-vendor", why: noCodec(bare) };
  let c = fb2.c7000, cprof = c?.profiles.find((p) => p.stock_file?.sha256 === sha);
  if (cprof)
    try {
      return { sha, board: cprof.board, kind: "codec", how: "sha256", known: cprof.name, codec: await codecFromFile(data, c, cprof.board) };
    } catch (e) {
      return { sha, board: null, known: cprof.name, problem: "internal", why: e.message };
    }
  let known = fb2.known_files[sha];
  if (startsWith(data, fb2.magic)) {
    let segs;
    try {
      segs = parseContainer(data, fb2);
    } catch (e) {
      return { sha, board: null, why: e.message, problem: e.code === "not-vendor" ? "not-vendor" : "damaged" };
    }
    for (let b of keyedBoards(fb2, boardId2)) {
      let key2;
      try {
        key2 = await deriveKey(data, b.key_sha256, fb2);
      } catch {
        continue;
      }
      let seg = segs.find(([base2]) => base2 === b.app_base), codecAt = null;
      if (seg) {
        let app2 = decrypt(data, appFileOffset(segs, seg[0], fb2), seg[1], key2, fb2);
        for (let i = 0; i + 4 <= app2.length; i += 4) if (u32le(app2, i) === fb2.codec_sig) {
          codecAt = seg[0] + i;
          break;
        }
      }
      return { sha, board: b.id, kind: codecAt === null || known ? "key" : "codec-unmapped", how: "key", key: key2, known, codecAt };
    }
    return { sha, board: null, known, problem: "wrong-key", why: "a TYT/Baofeng firmware file for a radio whose bootloader key RadioFoundry doesn't know" };
  }
  if (c) {
    let unmapped = null;
    for (let id of Object.keys(c.boards).sort((a, b) => (b === boardId2) - (a === boardId2)))
      try {
        let codec = await codecFromFile(data, c, id);
        return { sha, board: id, kind: "codec", how: "codec hashes", known: codec.profile?.name, codec };
      } catch (e) {
        if (e.code === "unmapped") unmapped ||= e.message;
        else if (e.code === "internal") return { sha, board: null, problem: "internal", why: e.message };
      }
    if (boardId2 && isProgmemDump(data, c, boardId2))
      return {
        sha,
        board: boardId2,
        kind: "progmem",
        how: "bootloader id",
        unmapped: !!unmapped,
        why: unmapped ? "a program memory dump of this radio whose codec build has no recipe" : "a program memory dump of this radio with no codec RadioFoundry knows"
      };
    if (unmapped) return { sha, board: null, boards: Object.keys(c.boards), known, problem: "unmapped", how: "codec signature", why: unmapped };
  }
  let flash2 = await fromFlash(data, fb2);
  return flash2 ? {
    sha,
    board: flash2.profile.board,
    kind: "readout",
    how: "readout",
    profile: flash2.profile,
    known: `${fb2.boards[flash2.profile.board]?.name || flash2.profile.board} ${layoutName(flash2.profile, fb2.profiles)}`
  } : { sha, board: null, known, problem: "not-vendor", why: known ? `${known}, which gives no codec` : "not a firmware file RadioFoundry knows" };
}
var RANK = { codec: 3, key: 2, "codec-unmapped": 1, progmem: 1, readout: 0 };
async function openVendorFile(name, data, fb2, boardId2) {
  let { files, skipped } = await unpack(name, data);
  for (let f of files)
    f.size = f.data.length, f.match = await identifyFile(f.data, fb2, boardId2);
  let mine = files.filter((f) => f.match.board === boardId2).sort((a, b) => RANK[b.match.kind] - RANK[a.match.kind] || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { files, skipped, best: mine[0] || null };
}
function describe2(opened, fb2, boardId2) {
  let name = (id) => fb2.boards[id]?.name || id;
  return opened.files.map((f) => {
    let m = f.match, what = m.board ? m.board !== boardId2 ? `for the ${name(m.board)}, not this radio` : m.kind === "codec" && m.profile?.file_radio ? `${m.known || "known"}: ${m.profile.file_radio} firmware, the codec only (no bootloader key; never restored as this radio's firmware)` : m.kind === "codec" ? `${m.known || "known"}: the codec${fb2.boards[m.board]?.key_sha256 ? " and the bootloader key" : ""}` : m.kind === "readout" ? `a flash readout of ${m.known}: the installer takes the manufacturer's firmware file instead` : m.kind === "progmem" ? `${m.why}: a restore puts it back, but it gives no codec` : m.kind === "codec-unmapped" ? `${m.known || "a build"} with the codec, but RadioFoundry has no recipe for this build yet${m.key ? " (the bootloader key works)" : ""}` : `${m.known || "a build"}: the bootloader key, not the codec` : m.why;
    return `${f.path}: ${what}${f === opened.best ? " (used)" : ""}`;
  }).concat(opened.skipped.map((s) => `${s.path}: skipped, ${s.why}`));
}
var whyNot = (opened) => opened.files[0]?.match.why || opened.skipped[0]?.why || null;
function logId(st) {
  let m = st.match, i = st.info || {};
  return (m ? m.kind === "codec" ? `codec:${m.known || m.how}` : m.kind === "codec-unmapped" ? `no-recipe:${m.board}` : `${m.kind}:${m.board}` : st.problem ? `problem:${st.problem.problem}` : i.profile ? `profile:${i.profile.name || i.profile.board}` : i.known ? `known:${i.known}` : "unknown").slice(0, 64);
}
function analysisCandidate(opened, fb2, boardId2 = null, maxBytes = 4 << 20) {
  let magics = [fb2.magic, fb2.c7000?.stock_magic].filter(Boolean), f = opened.files.find((x) => x.match.kind !== "codec" && (!boardId2 || !x.match.board || x.match.board === boardId2) && x.data.length <= maxBytes && (x.match.kind === "progmem" || magics.some((m2) => startsWith(x.data, m2))));
  if (!f) return null;
  let m = f.match;
  return { file: f, reason: m.kind === "progmem" ? "progmem-dump" : m.board ? m.kind : m.problem === "unmapped" ? "codec-unmapped" : m.problem === "wrong-key" ? "key-unknown" : m.problem === "internal" ? "internal" : "unknown-container" };
}
function offerFile(file, fb2, reason, maxBytes = 4 << 20) {
  let magics = [fb2.magic, fb2.c7000?.stock_magic].filter(Boolean);
  return !file?.data || file.data.length > maxBytes || !magics.some((m) => startsWith(file.data, m)) ? null : { file, reason };
}

// flasher/explain.js
var PROBLEMS = ["other-radio", "wrong-key", "not-vendor", "unmapped", "damaged", "internal"], OFFER = /* @__PURE__ */ new Set(["unmapped", "wrong-key", "internal", "dump"]), base = (path) => (path || "").split("/").pop();
function pickProblem(opened, boardId2, { need = "codec" } = {}) {
  let best = opened.best;
  if (best && best.match.kind !== "readout")
    return need === "key" || best.match.kind === "codec" ? null : best.match.kind === "progmem" && !best.match.unmapped ? { problem: "dump", file: base(best.path) } : { problem: "unmapped", file: base(best.path), known: best.match.known || null, ...best.match.key ? { key: !0 } : {} };
  if (best) return { problem: "not-vendor", file: base(best.path), known: best.match.known || null };
  let other = opened.files.find((f2) => f2.match.board && f2.match.board !== boardId2);
  if (other) return { problem: "other-radio", file: base(other.path), board: other.match.board, known: other.match.known || null };
  let marked = (p) => opened.files.find((f2) => f2.match.problem === p && (p !== "unmapped" || f2.match.boards?.includes(boardId2))), f = marked("unmapped") || marked("wrong-key") || marked("damaged") || marked("internal");
  return f ? { problem: f.match.problem, file: base(f.path), known: f.match.known || null } : !opened.files.length && opened.skipped.some((s) => s.problem === "damaged" || s.problem === "too-deep") ? { problem: "damaged", file: base(opened.skipped.find((s) => s.problem !== "not-firmware").path) } : { problem: "not-vendor", file: base(opened.files[0]?.path || opened.skipped[0]?.path || "") };
}
var FILE_NAME = /\.[A-Za-z0-9]{2,4}\)?$/;
function supportedFiles(fb2, boardId2) {
  let sources = fb2.boards?.[boardId2]?.codec?.sources || [], files = [...fb2.c7000?.boards?.[boardId2] ? (fb2.c7000.profiles || []).filter((p) => p.board === boardId2 && p.stock_file).map((p) => p.name) : []];
  for (let n of sources) FILE_NAME.test(n) && !files.includes(n) && files.push(n);
  return { files, also: sources.filter((n) => !FILE_NAME.test(n) && !files.includes(n)) };
}
var SUPPORTED_OPEN_MAX = 12, foldSupported = (files) => files.length > SUPPORTED_OPEN_MAX;
function keepNote(problem, decision2) {
  return problem?.problem !== "unmapped" || !decision2 || decision2.mode !== "keep" ? null : decision2.expectCodec ? decision2.risk ? "unverified" : "ok" : "none";
}
function nowFor(id) {
  return id === "stock" ? { kind: "stock", version: null } : id === "openfw" ? { kind: "unknown", openfw: !0 } : { kind: "unknown" };
}
function nowChoice(now) {
  return now?.kind ? now.kind === "unknown" && now.openfw ? "openfw" : now.kind : null;
}
function errorProblem(e) {
  return !e || !PROBLEMS.includes(e.code) || !["StockError", "CodecError"].includes(e.name) ? null : { problem: e.code, board: e.params?.board || null, file: e.params?.file || null, known: e.params?.known || null, raw: e.message };
}
function vendorContext({ boardId: boardId2 = null, picked = null, opened = null, problem = null, keySource = null, decision: decision2 = null } = {}) {
  if (!picked && !opened && !problem) return null;
  let used = opened?.best || null, prof = used?.match.profile;
  return {
    board: boardId2,
    picked: picked ? { name: String(picked.name || "").slice(0, 80), size: picked.size, sha256: picked.sha256 || null } : null,
    files: (opened?.files || []).slice(0, 20).map((f) => ({
      path: String(f.path).slice(0, 80),
      size: f.size ?? f.data?.length,
      sha256: f.match.sha || null,
      board: f.match.board || null,
      kind: f.match.kind || null,
      how: f.match.how || null,
      known: f.match.known || null,
      problem: f.match.problem || null
    })),
    skipped: (opened?.skipped || []).slice(0, 20).map((s) => ({ path: String(s.path).slice(0, 80), problem: s.problem || null })),
    used: used ? String(used.path).slice(0, 80) : null,
    profile: prof ? { name: prof.name, board: prof.board } : null,
    key: keySource,
    decision: decision2,
    problem: problem ? { problem: problem.problem, board: problem.board || null, raw: problem.raw ? String(problem.raw).slice(0, 300) : null } : null
  };
}

// i18n.js
var LANG = globalThis.document?.documentElement?.lang || "en";
function catalog(strings, lang = LANG) {
  let rules = null;
  try {
    rules = new Intl.PluralRules(lang);
  } catch {
  }
  let category = (n) => rules ? rules.select(n) : n === 1 ? "one" : "other", num3 = (n, options) => {
    try {
      return new Intl.NumberFormat(lang, options).format(n);
    } catch {
      return String(n);
    }
  }, pick = (key2, fmt) => key2 in strings ? strings[key2] : `${key2}.other` in strings ? (typeof fmt.n == "number" ? strings[`${key2}.${category(fmt.n)}`] : void 0) ?? strings[`${key2}.other`] : void 0, t2 = (key2, fmt = {}) => (pick(key2, fmt) ?? key2).replace(/\{(\w+)\}(\.?)/g, (_, k, dot) => {
    if (!(k in fmt)) return `{${k}}${dot}`;
    let v = String(k === "n" && typeof fmt.n == "number" ? num3(fmt.n) : fmt[k]);
    return dot && /[.!?]$/.test(v) ? v : v + dot;
  }), has = (key2) => key2 in strings || `${key2}.other` in strings;
  return { t: t2, has, opt: (key2, fallback, fmt = {}) => has(key2) ? t2(key2, fmt) : fallback, num: num3, date: (d, options) => {
    try {
      return d.toLocaleString(lang, options);
    } catch {
      return d.toLocaleString(void 0, options);
    }
  }, lang };
}
var page = catalog(JSON.parse(globalThis.document?.getElementById("i18n")?.textContent || "{}"));

// flasher/dom.js
var { t, num } = page, tOr = page.opt, date = page.date;
var ROOT = globalThis.document?.body.dataset.root || "", HOME = globalThis.document?.body.dataset.home ?? ROOT;
function h(tag, attrs = {}, ...children) {
  let el = document.createElement(tag);
  for (let [k, v] of Object.entries(attrs || {}))
    v === !1 || v === null || v === void 0 || (k.startsWith("on") ? el.addEventListener(k.slice(2), v) : k === "class" ? el.className = v : el.setAttribute(k, v === !0 ? "" : v));
  for (let c of children.flat()) c != null && c !== !1 && el.append(c instanceof Node ? c : String(c));
  return el;
}
function svg(tag, attrs = {}, ...children) {
  let el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (let [k, v] of Object.entries(attrs || {})) v !== !1 && v !== null && v !== void 0 && el.setAttribute(k, v);
  for (let c of children.flat()) c && el.append(c);
  return el;
}
function download(name, bytes, type = "application/octet-stream") {
  let url = URL.createObjectURL(new Blob([bytes], { type })), a = h("a", { href: url, download: name });
  document.body.append(a), a.click(), a.remove(), setTimeout(() => URL.revokeObjectURL(url), 1e4);
}
function localTime(iso) {
  let d = new Date(iso);
  return isNaN(d) ? String(iso || "") : date(d, { dateStyle: "medium", timeStyle: "short" });
}
function partNames(parts) {
  return [...parts.values()].map((p) => {
    let k = `flash.part.${p.what}`;
    return (t(k) !== k ? t(k) : p.file) + (p.complete ? "" : ` (${t("flash.part.incomplete")})`);
  }).join(", ");
}
async function readFile(input) {
  let f = input.files?.[0];
  return f ? { name: f.name, data: new Uint8Array(await f.arrayBuffer()) } : null;
}
function filePicker(label, accept, onFile) {
  let input = h("input", { type: "file", accept });
  return input.addEventListener("change", async () => {
    let f = await readFile(input);
    f && onFile(f);
  }), h("label", { class: "file-pick" }, h("span", {}, label), input);
}
var STALL_S = 4, running = /* @__PURE__ */ new Set(), barsRunning = () => running.size > 0;
function stopBars() {
  for (let stop of [...running]) stop();
}
function progressBar({ stay = !0 } = {}) {
  let bar = h("span"), text2 = h("span", { class: "small muted" }), wait = h("span", { class: "small muted progress-wait", role: "status", hidden: !0 }), track = h("div", { class: "progress", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100 }, bar), warn = stay ? h("p", { class: "notice bad progress-stay", hidden: !0 }, h("strong", {}, t("flash.stay_on_page"))) : null, el = h("div", {}, track, text2, wait, warn), timer = null, changed = 0, key2 = "", stop = () => {
    clearInterval(timer), timer = null, running.delete(stop), wait.hidden = !0, warn && (warn.hidden = !0), track.className = "progress";
  }, tick = () => {
    if (!el.isConnected) return stop();
    let s = Math.floor((Date.now() - changed) / 1e3);
    wait.hidden = s < STALL_S, wait.hidden || (wait.textContent = t("flash.progress.waiting", { s }));
  };
  return {
    el,
    set(done, total, label = "") {
      let pct = total ? Math.round(100 * done / total) : 0;
      bar.style.width = pct + "%", track.setAttribute("aria-valuenow", pct), text2.textContent = `${label} ${pct}%`.trim();
      let now = `${done}/${total}/${label}`;
      if (now !== key2 && (key2 = now, changed = Date.now(), wait.hidden = !0), pct >= 100) return stop();
      track.className = "progress active", warn && (warn.hidden = !1), timer || (timer = setInterval(tick, 1e3), running.add(stop));
    }
  };
}
function logBox() {
  let el = h("pre", { class: "log", "aria-live": "off" });
  return { el, add(line) {
    el.textContent += line + `
`, el.scrollTop = el.scrollHeight, note(line);
  } };
}
var notice = (text2, kind = "") => (kind === "bad" && stopBars(), h("p", { class: `notice ${kind}` }, text2)), spinner = () => {
  let period = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 2400 : 800;
  return h("span", { class: "spinner", "aria-hidden": "true", style: `animation-delay: -${Date.now() % period}ms` });
}, button = (label, onclick, { primary = !1, disabled = !1, danger = !1, quiet: quiet2 = !1 } = {}) => h("button", { class: `btn${primary ? " btn-primary" : ""}${danger ? " btn-danger" : ""}${quiet2 ? " btn-quiet" : ""}`, type: "button", onclick, disabled }, label);
function panel(title, ...children) {
  return h("section", { class: "panel" }, h("h2", {}, title), ...children);
}

// flasher/nocodec.js
function confirmNoCodec(back = null) {
  return new Promise((done) => {
    let close = (answer) => {
      dlg.close(), dlg.remove(), note("no codec confirm", { answer }), done(answer === "go"), answer === "back" && back();
    }, dlg = h(
      "dialog",
      { class: "confirm", "aria-labelledby": "nocodec-confirm-title", oncancel: (e) => {
        e.preventDefault(), close("stay");
      } },
      h("h2", { id: "nocodec-confirm-title" }, t("flash.nocodec.title")),
      h("p", {}, t("flash.nocodec.text")),
      h("p", {}, t(back ? "flash.nocodec.fix_back" : "flash.nocodec.fix_later")),
      h(
        "div",
        { class: "confirm-actions" },
        back ? button(t("flash.nocodec.back"), () => close("back"), { primary: !0 }) : null,
        button(t("flash.nocodec.go"), () => close("go"), { danger: !0 })
      )
    );
    document.body.append(dlg), dlg.showModal();
  });
}

// flasher/radiotop.js
var pictureSrc = (radio) => radio?.frame_image || null, shapeStyle = (radio) => radio?.frame_geometry?.aspect > 0 ? `--rt-aspect:${radio.frame_geometry.aspect}` : "", holdKeys = (radio) => radio?.flash?.bootloader_hold || [], hasNoScreen = (radio) => radio?.display === "none";
function keyLabel(name, tr = t) {
  let k = `flash.key.${name}`, s = tr(k);
  return s && s !== k ? s : name.toUpperCase();
}
function holdCaption(names, tr = t, lang = globalThis.document?.documentElement.lang || "en") {
  if (!names.length) return "";
  let labels = names.map((n) => keyLabel(n, tr));
  return tr("flash.keys.hold", { keys: new Intl.ListFormat(lang, { type: "conjunction" }).format(labels) });
}
function keyMarks(radio, names) {
  let boxes = radio?.frame_geometry?.keys || {};
  return names.filter((n) => boxes[n]).map((n) => ({ name: n, ...boxes[n] }));
}
function radioPicture(radio, { keys = [] } = {}) {
  let src = pictureSrc(radio);
  if (!src) return null;
  let marks = keyMarks(radio, keys).map((m) => h("span", {
    class: "rt-key",
    "aria-hidden": "true",
    "data-key": m.name,
    style: `left:${m.left}%;top:${m.top}%;width:${m.width}%;height:${m.height}%`
  })), caption = keys.length ? h("figcaption", { class: "rt-caption" }, h("span", {}, holdCaption(keys))) : null;
  return h(
    "figure",
    { class: "radio-top radio-pic" },
    h("div", { class: "rt-pic", style: shapeStyle(radio) }, h("img", { src: ROOT + src, alt: radio.name || "", class: "rt-img" }), ...marks),
    caption
  );
}
var SCREEN_SHOTS = { rfoundry: "boot", loader: "stub_entry" }, screenShot = (radio, sc) => radio?.gallery && SCREEN_SHOTS[sc] ? `${ROOT}static/img/screens/${radio.gallery}/${SCREEN_SHOTS[sc]}.png` : null;
function radioTop(radio, initial = {}) {
  let src = pictureSrc(radio), pct = radio?.frame_geometry?.screen_pct, noScreen3 = hasNoScreen(radio), shot = h("img", { alt: "", class: "rt-shot", hidden: !0 }), screen = src && pct ? h("div", { class: "rt-screen", style: `left:${pct.left}%;top:${pct.top}%;width:${pct.width}%;height:${pct.height}%` }, shot) : null, pic = h("div", { class: "rt-pic", role: "img", style: shapeStyle(radio) }, src ? h("img", { src: ROOT + src, alt: "", class: "rt-img" }) : null, screen), led = svg("circle", { cx: 12, cy: 12, r: 5, class: "rt-led" }), glow = svg("circle", { cx: 12, cy: 12, r: 11, class: "rt-glow" }), label = h("strong", {}), lamp = h("div", { class: "rt-lamp" }, svg("svg", { viewBox: "0 0 24 24", width: 24, height: 24, "aria-hidden": "true" }, glow, led), label), caption = h("p", { class: "rt-caption" }), el = h("figure", { class: "radio-top" }, pic, lamp, caption), set = ({ led: l = "off", screen: sc = "off", knob = null, note: note2 = null } = {}) => {
    el.dataset.led = l, el.dataset.screen = sc, el.dataset.knob = knob || "", label.textContent = l === "off" ? "" : t(`flash.c7.visual.tag_${l}`);
    let url = noScreen3 ? null : screenShot(radio, sc);
    shot.hidden = !url, url && shot.getAttribute("src") !== url && shot.setAttribute("src", url);
    let words = [
      knob === "cycle" ? t("flash.c7.visual.cycle") : knob === "on" ? t("flash.c7.visual.on") : null,
      note2 || t(`flash.c7.visual.led_${l}`),
      sc === "any" || noScreen3 ? null : t(`flash.c7.visual.screen_${sc}`)
    ].filter(Boolean);
    caption.replaceChildren(...words.map((w) => h("span", {}, w))), pic.setAttribute("aria-label", [radio?.name, ...words].filter(Boolean).join(" ")), led.style.animation = "none", led.getBBox?.(), led.style.animation = "";
  };
  return set(initial), { el, set };
}

// flasher/version.js
var TAG_RE = /^v[0-9][0-9A-Za-z.\-+]{0,31}$/, HASH_RE = /^[0-9a-f]{40}$/, BRANCH_PART = "[A-Za-z0-9][A-Za-z0-9_.-]{0,39}", BRANCH_RE = new RegExp(`^${BRANCH_PART}(/${BRANCH_PART}){0,3}$`);
function isBranch(ref) {
  return typeof ref == "string" && BRANCH_RE.test(ref) && !ref.includes("..") && !ref.split("/").some((p) => p.endsWith(".lock"));
}
function validRef(ref) {
  return typeof ref == "string" && (TAG_RE.test(ref) || HASH_RE.test(ref) || isBranch(ref));
}
function refShort(ref) {
  return HASH_RE.test(ref) ? ref.slice(0, 7) : ref;
}
function defaultRef(siteBranch) {
  return siteBranch && siteBranch !== "main" && siteBranch !== "master" && isBranch(siteBranch) ? siteBranch : "main";
}
function firmwareName(version) {
  return version.release ? `${version.release} (${version.git})` : version.git;
}
function betaLink(beta, href, versionRef) {
  if (!beta || !validRef(beta) || versionRef) return null;
  let u = new URL(href);
  return u.searchParams.set("version", beta), u.pathname + u.search + u.hash;
}

// flasher/manifest.js
var ManifestError = class extends Error {
}, num2 = (v) => typeof v == "string" ? Number(v) : v;
function ranges(m) {
  return (m.ranges || []).map((r) => [num2(r.addr), num2(r.size)]);
}
function segments(m, image) {
  let out = [], pos = 0;
  for (let [addr, size] of ranges(m))
    out.push([addr, image.subarray(pos, pos + size)]), pos += size;
  return out;
}
function codecConflicts(board, lo, hi) {
  let secs = codecSectors(board);
  return !board.keep_codec_supported && !board.codec.windows.some(([a, n]) => lo < a + n && hi > a) ? [] : secs.filter((s) => lo < s.addr + s.size && hi > s.addr).map((s) => s.index);
}
async function verify(m, image, fb2, boardId2 = null, expectedOptions = {}) {
  if (m.format !== fb2.manifest_format && m.format !== "odr-release/1")
    throw new ManifestError(`unknown manifest format ${m.format} (this flasher reads ${fb2.manifest_format}; reload the page)`);
  let board = fb2.boards[m.board];
  if (!board) throw new ManifestError(`unknown radio ${m.board}`);
  if (boardId2 && boardId2 !== board.id)
    throw new ManifestError(`this image is for the ${board.name}, but the radio is a ${fb2.boards[boardId2]?.name || boardId2}: refusing`);
  for (let [name, value] of Object.entries(expectedOptions))
    if (m.build_options?.[name] !== value)
      throw new ManifestError(`this image must declare ${name}=${value} for the selected radio`);
  if (startsWith(image, fb2.magic)) throw new ManifestError("this is a stock firmware file, not a RadioFoundry image");
  let img = m.image || {};
  if (num2(img.size) !== image.length) throw new ManifestError(`the image is ${image.length} bytes, the manifest says ${img.size}`);
  if (await sha256(image) !== img.sha256) throw new ManifestError("the image's SHA-256 does not match its manifest: the download is damaged or the files do not belong together");
  let rs = ranges(m);
  if (!rs.length || rs.reduce((a, r) => a + r[1], 0) !== image.length) throw new ManifestError("the manifest's ranges do not add up to the image size");
  if (rs[0][0] !== board.app_base) throw new ManifestError(`the first range starts at ${hex(rs[0][0])}, not at the application base ${hex(board.app_base)}`);
  if (rs.length > 1) throw new ManifestError(`the manifest lists ${rs.length} flash ranges: an image from before the codec moved, which this flasher no longer writes`);
  for (let [addr, n] of rs) {
    if (addr < board.app_base || addr + n > board.flash_end) throw new ManifestError(`range ${hex(addr)} is outside the application flash`);
    for (let [lo, hi] of board.protected) if (addr < hi && addr + n > lo) throw new ManifestError(`range ${hex(addr)} overlaps the bootloader`);
    let hit = codecConflicts(board, addr, addr + n);
    if (hit.length && !(m.codec || {}).included) throw new ManifestError(`range ${hex(addr)} reaches into codec sector(s) ${hit.join(", ")}`);
  }
  let codec = m.codec || {};
  if (codec.profile && codec.profile !== board.codec.id)
    throw new ManifestError(`the image expects codec profile ${codec.profile}; this flasher knows ${board.codec.id} (reload the page)`);
  return board;
}
async function forDevBuild(board, image) {
  return {
    format: "rfoundry-release/1",
    board: board.id,
    board_name: board.name,
    version: "dev",
    git: "unknown",
    dev_build: !0,
    image: { file: "local", size: image.length, sha256: await sha256(image) },
    ranges: [{ addr: hex(board.app_base), size: image.length }],
    codec: { included: !1, profile: board.codec.id, keep_supported: board.keep_codec_supported },
    features: ""
  };
}

// flasher/dfu.js
var KEY_LEN = 1024, EXIT_ADDR = 134217728, DNLOAD = 1, GETSTATUS = 3, CLRSTATUS = 4, ABORT = 6, ST_IDLE = 2, ST_DNBUSY = 4, ST_DNIDLE = 5, ST_ERROR = 10, STATE_NAMES = [
  "appIDLE",
  "appDETACH",
  "dfuIDLE",
  "dfuDNLOAD-SYNC",
  "dfuDNBUSY",
  "dfuDNLOAD-IDLE",
  "dfuMANIFEST-SYNC",
  "dfuMANIFEST",
  "dfuMANIFEST-WAIT-RESET",
  "dfuUPLOAD-IDLE",
  "dfuERROR"
], DfuError = class extends Error {
};
async function checkKey(key2, board) {
  if (key2.length !== KEY_LEN) throw new DfuError(`the key is ${key2.length} bytes, expected ${KEY_LEN}`);
  if (await sha256(key2) !== board.key_sha256) throw new DfuError(`this is not the ${board.name} bootloader key`);
  return key2;
}
function xorBlock(block, key2) {
  let out = new Uint8Array(block.length);
  for (let i = 0; i < block.length; i++) out[i] = block[i] ^ key2[i];
  return out;
}
var Dfu = class {
  constructor(transport, { log = () => {
  }, wait = sleep } = {}) {
    this.t = transport, this.log = log, this.wait = wait;
  }
  async getStatus() {
    let r = await this.t.in(GETSTATUS, 6);
    if (r.length !== 6) throw new DfuError(`short GETSTATUS reply (${r.length} bytes)`);
    return { status: r[0], pollMs: r[1] | r[2] << 8 | r[3] << 16, state: r[4] };
  }
  async waitIdle() {
    let st;
    for (let attempt = 0; attempt < 20; attempt++) {
      if (st = await this.getStatus(), st.state === ST_IDLE) return;
      await this.t.out(attempt < 10 ? CLRSTATUS : ABORT, 0);
    }
    throw new DfuError(`the bootloader stays in state ${STATE_NAMES[st.state] || st.state}, not dfuIDLE: power-cycle the radio into the bootloader and try again`);
  }
  async waitDone(what) {
    for (let i = 0; i < 4e3; i++) {
      let st = await this.getStatus();
      if (st.state === ST_ERROR || st.status !== 0) throw new DfuError(`${what} failed: status ${st.status}, state ${STATE_NAMES[st.state] || st.state}`);
      if (st.state === ST_DNIDLE) return;
      if (st.state !== ST_DNBUSY) throw new DfuError(`${what}: unexpected state ${STATE_NAMES[st.state] || st.state}`);
      await this.wait(Math.max(st.pollMs, 1));
    }
    throw new DfuError(`${what}: the bootloader stayed busy`);
  }
  async vendor(b0, b1) {
    await this.t.out(DNLOAD, 0, new Uint8Array([b0, b1])), await this.getStatus(), await this.wait(100), await this.getStatus(), await this.waitIdle();
  }
  async command(cmd, addr, what) {
    let data = new Uint8Array(5);
    data[0] = cmd, data.set(le32(addr), 1), await this.t.out(DNLOAD, 0, data), await this.waitDone(what);
  }
  // Erase the plan's sectors (in the bootloader's order), write each, exit (the radio restarts). A codec move erases the
  // application's first sector first and writes it last (plan.js writeOrder): a move cut short leaves no application
  // to start. programMode: this
  // bootloader session already took 91 01 (a backup read its SPI flash, origbackup.js); the bootloader takes 91 01 only
  // once, so the write starts at 91 31
  async run(plan2, key2, progress = () => {
  }, { programMode = !1 } = {}) {
    let base2 = plan2.board.app_base;
    for (let s of plan2.erase) check(plan2.board.protect, "progmem", s.addr - plan2.board.rom_base, s.addr + s.size - plan2.board.rom_base, "erase");
    for (let st of plan2.writes) if ((st.sector.addr - base2) % KEY_LEN) throw new DfuError(`sector ${hex(st.sector.addr)} is not key-aligned`);
    await this.waitIdle(), programMode || await this.vendor(145, 1), await this.vendor(145, 49);
    for (let s of plan2.eraseOrder)
      this.log(`erase sector ${s.index} at ${hex(s.addr)}`), await this.command(65, s.addr, `erase ${hex(s.addr)}`);
    let total = plan2.totalBlocks, done = 0;
    for (let st of plan2.writeOrder) {
      let addr = st.sector.addr;
      this.log(`write sector ${st.sector.index}: ${st.blocks.length} blocks`), await this.command(33, addr, `set address ${hex(addr)}`);
      for (let [num3, blk] of st.blocks) {
        if (blk.length !== BLOCK) throw new DfuError(`block of ${blk.length} bytes`);
        await this.t.out(DNLOAD, num3, xorBlock(blk, key2)), await this.waitDone(`block ${num3} at ${hex(addr + (num3 - FIRST_BLOCK) * BLOCK)}`), progress(++done, total);
      }
    }
    await this.command(33, EXIT_ADDR, `set address ${hex(EXIT_ADDR)}`), await this.t.out(DNLOAD, 0);
    try {
      await this.getStatus();
    } catch {
    }
  }
}, BOOT_AREA = 49152, UNIT = { K: 1024, M: 1024 * 1024 };
function dfuRegion(name) {
  let m = /\/0x([0-9a-f]+)\/([^/]*)/i.exec(name || "");
  if (!m) return null;
  let bytes = 0;
  for (let [, n, size, unit] of m[2].matchAll(/(\d+)\*(\d+)\s*([KM]?)/g)) bytes += Number(n) * Number(size) * (UNIT[unit] || 1);
  return [parseInt(m[1], 16), bytes];
}
function normalMode(names, board) {
  let norm2 = (n) => (n || "").split(/\s+/).filter(Boolean).join(" "), got = names.filter(Boolean).map(norm2);
  return got.length ? board?.dfu_layout ? got[0] !== norm2(board.dfu_layout) : got.some((n) => {
    let r = dfuRegion(n);
    return !!r && r[0] === 134217728 && r[1] <= BOOT_AREA;
  }) : !1;
}
var NormalModeError = class extends DfuError {
  constructor(layout) {
    super(`the radio is switched on normally, not in its bootloader (layout ${layout})`), this.name = "NormalModeError", this.layout = layout;
  }
}, usbSupported = () => typeof navigator < "u" && "usb" in navigator, USB_TIMEOUT_MS = 1e4;
function timed(promise, what, ms) {
  let timer, late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new DfuError(`USB transfer timeout: no reply to ${what} in ${ms / 1e3} s`)), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}
var WebUsbTransport = class _WebUsbTransport {
  constructor(device, intf, timeoutMs = USB_TIMEOUT_MS) {
    this.device = device, this.intf = intf, this.timeoutMs = timeoutMs;
  }
  static async request(board) {
    let [vendorId, productId] = board.dfu_ids, device = await navigator.usb.requestDevice({ filters: [{ vendorId, productId }] });
    return _WebUsbTransport.open(device, board);
  }
  // board: refuse the radio switched on normally before claiming anything or sending a DFU request
  // timeoutMs: how long any one USB call may go unanswered
  static async open(device, board = null, { timeoutMs = USB_TIMEOUT_MS } = {}) {
    await timed(device.open(), "open", timeoutMs), device.configuration === null && await timed(device.selectConfiguration(1), "select configuration", timeoutMs);
    let names = [];
    for (let i of device.configuration.interfaces)
      for (let alt of i.alternates)
        alt.interfaceClass === 254 && alt.interfaceSubclass === 1 && names.push(alt.interfaceName);
    if (board && normalMode(names, board)) {
      try {
        await device.close();
      } catch {
      }
      throw new NormalModeError(names[0]);
    }
    let intf = null;
    for (let i of device.configuration.interfaces)
      for (let alt of i.alternates)
        alt.interfaceClass === 254 && alt.interfaceSubclass === 1 && intf === null && (intf = i.interfaceNumber);
    if (intf === null) throw new DfuError("the device has no DFU interface");
    try {
      await timed(device.claimInterface(intf), "claim interface", timeoutMs);
    } catch (e) {
      throw e instanceof DfuError ? e : new DfuError(`cannot open the bootloader (${e.message}). Close other programs that use the radio.`);
    }
    return new _WebUsbTransport(device, intf, timeoutMs);
  }
  async out(request, value, data) {
    let r = await timed(this.device.controlTransferOut(
      { requestType: "class", recipient: "interface", request, value, index: this.intf },
      data || new Uint8Array(0)
    ), `request ${request}`, this.timeoutMs);
    if (r.status !== "ok") throw new DfuError(`USB transfer ${r.status}`);
    return r.bytesWritten;
  }
  async in(request, length, value = 0) {
    let r = await timed(
      this.device.controlTransferIn({ requestType: "class", recipient: "interface", request, value, index: this.intf }, length),
      `request ${request}`,
      this.timeoutMs
    );
    if (r.status !== "ok") throw new DfuError(`USB transfer ${r.status}`);
    return new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
  }
  async stringDescriptor(index) {
    try {
      let r = await timed(
        this.device.controlTransferIn({ requestType: "standard", recipient: "device", request: 6, value: 768 | index, index: 1033 }, 255),
        "string descriptor",
        this.timeoutMs
      ), b = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
      return new TextDecoder("utf-16le").decode(b.subarray(2, b[0]));
    } catch {
      return null;
    }
  }
  // What the bootloader shows: the strings the model fingerprint table will be built from
  async fingerprint() {
    let d = this.device, names = [];
    for (let i of d.configuration.interfaces) for (let a of i.alternates) a.interfaceName && names.push(a.interfaceName);
    return {
      string1: await this.stringDescriptor(1),
      manufacturer: d.manufacturerName,
      product: d.productName,
      serial: d.serialNumber,
      version: `${d.deviceVersionMajor}.${d.deviceVersionMinor}.${d.deviceVersionSubminor}`,
      interfaces: names
    };
  }
  async close() {
    try {
      await this.device.close();
    } catch {
    }
  }
};

// flasher/select.js
var Selection = class {
  constructor(radio, features, variants) {
    this.radio = radio, this.features = features, this.byName = Object.fromEntries(features.map((f) => [f.name, f])), this.variants = variants, this.on = /* @__PURE__ */ new Set(), this.base = "full";
  }
  // A switch whose needs the radio can't meet isn't offered either (USB_SERIAL_REQUEST without USB_NETWORK): turned
  // on, enable() would skip the need and the build would stop at the features.mk check. The answer is fixed for the
  // radio, so it is kept (the build step asks for every feature on each draw). path: the needs being followed, so a
  // need cycle ends; a need already answered no stays no on another path
  supported(name, path = /* @__PURE__ */ new Set()) {
    let memo = this.supportMemo ??= /* @__PURE__ */ new Map();
    if (memo.has(name)) return memo.get(name);
    if (path.has(name)) return !0;
    path.add(name);
    let { all = [], any = [] } = this.byName[name]?.needs || {}, ok = this.allowed(name) && all.every((n) => this.supported(n, path)) && (!any.length || any.some((n) => this.supported(n, path)));
    return path.delete(name), memo.set(name, ok), ok;
  }
  // the radio itself can have it, whatever it needs (supported: and the radio can have what it needs too)
  allowed(name) {
    return !this.radio.unsupported.includes(name) && !this.notWritten(name) && name !== "AUDIO_PROBE";
  }
  // what keeps name off on this radio, followed down to the switches the radio itself can't have (a need that is
  // only blocked in turn says nothing to the user): [] when it can be on
  blockers(name, seen = /* @__PURE__ */ new Set()) {
    if (!this.allowed(name)) return [name];
    if (seen.has(name)) return [];
    seen.add(name);
    let { all = [], any = [] } = this.byName[name]?.needs || {}, unmet = all.filter((n) => !this.supported(n));
    return any.length && !any.some((n) => this.supported(n)) && unmet.push(...any), [...new Set(unmet.flatMap((n) => this.blockers(n, seen)))];
  }
  // the hardware can, but the radio's code isn't written yet (config.mk BOARD_NOT_WRITTEN): not offered either
  notWritten(name) {
    return (this.radio.not_written || []).includes(name);
  }
  // a board's reason for leaving a switch it can build off by default (config.mk BOARD_DEFAULT_OFF), or null
  defaultOffWhy(name) {
    return this.radio.default_off?.[name] || null;
  }
  required(name) {
    return this.radio.required.includes(name);
  }
  useVariant(id) {
    this.base = id, this.on = new Set(this.radio.config[id]);
  }
  // Turning a switch on turns on what it needs; off turns off what needs it. Returns the switches that changed.
  set(name, value) {
    let before = new Set(this.on);
    return value ? this.enable(name) : this.disable(name), [.../* @__PURE__ */ new Set([...before, ...this.on])].filter((n) => before.has(n) !== this.on.has(n));
  }
  enable(name) {
    if (this.on.has(name) || !this.supported(name)) return;
    this.on.add(name);
    let needs = this.byName[name]?.needs || { all: [], any: [] };
    for (let n of needs.all) this.enable(n);
    if (needs.any.length && !needs.any.some((n) => this.on.has(n))) {
      let pick = needs.any.find((n) => this.supported(n));
      pick && this.enable(pick);
    }
  }
  disable(name) {
    if (!(!this.on.has(name) || this.required(name))) {
      this.on.delete(name);
      for (let f of this.features) {
        if (!this.on.has(f.name)) continue;
        let { all = [], any = [] } = f.needs || {};
        (all.includes(name) || any.length && !any.some((n) => this.on.has(n))) && this.disable(f.name);
      }
    }
  }
  // The prebuilt variant this selection is, or null. skip(name): switches left out of the comparison
  matches(skip = () => !1) {
    let on = [...this.on].filter((n) => !skip(n));
    for (let v of this.variants) {
      let cfg = this.radio.config[v.id].filter((n) => !skip(n));
      if (cfg.length === on.length && cfg.every((n) => this.on.has(n))) return v.id;
    }
    return null;
  }
  diff(variantId = this.base) {
    let cfg = new Set(this.radio.config[variantId]);
    return { added: [...this.on].filter((n) => !cfg.has(n)), removed: [...cfg].filter((n) => !this.on.has(n)) };
  }
  // For a custom selection: the make command that builds it
  // options: build options such as the MD-380's band ({BAND: "vhf"}), radios.json build_options
  makeCommand(options = {}) {
    let full = new Set(this.radio.config.full), args = Object.entries(options).map(([k, v]) => `${k}=${v}`).concat(
      this.features.filter((f) => this.supported(f.name) && full.has(f.name) !== this.on.has(f.name)).map((f) => `CONFIG_${f.name}=${this.on.has(f.name) ? "y" : "n"}`)
    );
    return `make BOARD=${this.radio.id}${args.length ? " " + args.join(" ") : ""}`;
  }
};

// flasher/decide.js
function codecPresent(board, reported) {
  return reported === board.codec.id ? !0 : !board.codec_tagged || typeof reported != "string" || !reported.startsWith(`${board.id}-`) ? !1 : /^\d{3,5}$/.test(reported.slice(board.id.length + 1));
}
var DecisionError = class extends Error {
  constructor(message, reason = message, { key: key2 = null, args = {}, hint = !1 } = {}) {
    super(message), this.reason = reason, this.key = key2, this.args = args, this.hint = hint;
  }
}, W = "flash.codec.why.", R = "flash.codec.risk.", E = "flash.codec.why_not.";
function decideCodec(board, manifest, { requested = null, haveStock = !1, probe: probe2 = null, stockInstalled = null, runsStock = !1, haveSaved = !1, savedKept: savedKept2 = !0 }) {
  let profile = (manifest.codec || {}).profile || board.codec.id, mergeHint = "select your stock firmware file, and the codec is taken from it";
  if (requested === MERGE) {
    if (!haveStock) throw new DecisionError("Using the codec from your stock firmware file requires that file.", void 0, { key: E + "need_stock" });
    return { mode: MERGE, why: "the codec is taken from your stock file, as selected", whyKey: W + "merge_selected", expectCodec: !0 };
  }
  if (!board.keep_codec_supported) {
    let why = `On the ${board.name}, every installation overwrites part of the codec, so the codec is written back`, lower = `${why.charAt(0).toLowerCase()}${why.slice(1)}`, args = { board: board.name };
    if (haveSaved) return { mode: MERGE, source: "saved", why: `${lower}. The copy saved from your radio is used`, whyKey: W + "overwrite_saved", args, expectCodec: !0 };
    if (haveStock) return { mode: MERGE, source: "stock", why: `${lower}. It is taken from your stock file`, whyKey: W + "overwrite_stock", args, expectCodec: !0 };
    throw new DecisionError(`${why}; ${mergeHint}.`, `${why}.`, { key: E + "overwrite", args, hint: !0 });
  }
  if (probe2) {
    if (!board.debuglink_names.includes(probe2.board)) throw new DecisionError(
      `The radio reports that it is a ${probe2.board}, but this firmware is for the ${board.name}.`,
      void 0,
      { key: E + "wrong_radio", args: { reported: probe2.board, board: board.name } }
    );
    if (probe2.codec === profile || codecPresent(board, probe2.codec)) return { mode: KEEP, why: "the radio has its codec, which is kept", whyKey: W + "kept", expectCodec: !0 };
    if ((board.codec.former || []).includes(probe2.codec) && requested !== KEEP) {
      let moved = `the radio's codec is where earlier releases kept it (${probe2.codec}), in flash this release's firmware uses, so it moves to where this release keeps it`, args2 = { codec: probe2.codec };
      if (haveSaved && savedKept2) return { mode: MERGE, source: "saved", why: `${moved}: it is written from the copy read back from your radio`, whyKey: W + "moved_saved", args: args2, expectCodec: !0, moves: !0 };
      if (haveStock) return { mode: MERGE, source: "stock", why: `${moved}: it is taken from your stock file`, whyKey: W + "moved_stock", args: args2, expectCodec: !0, moves: !0 };
      if (haveSaved) {
        let unkept = `The radio's codec is where earlier releases kept it (${probe2.codec}), in flash this release's firmware uses, and this browser can't keep the copy read back from the radio (for example in a private window), so a move cut short could not be finished: nothing was written.`;
        throw new DecisionError(`${unkept.slice(0, -1)}; ${mergeHint}.`, unkept, { key: E + "moved_unkept", args: args2, hint: !0 });
      }
      let why = `The radio's codec is where earlier releases kept it (${probe2.codec}), in flash this release's firmware uses, and it could not be read back from the radio: nothing was written.`;
      throw new DecisionError(`${why.slice(0, -1)}; ${mergeHint}.`, why, { key: E + "moved", args: args2, hint: !0 });
    }
    let what = probe2.codec ? `it reports ${probe2.codec}` : "its firmware is too old to report it", args = { what: probe2.codec ? { key: W + "what_reports", args: { codec: probe2.codec } } : { key: W + "what_old" } };
    if (haveSaved && requested !== KEEP) return { mode: MERGE, source: "saved", why: `the radio has no codec (${what}), so the copy saved from your radio is used`, whyKey: W + "missing_saved", args, expectCodec: !0 };
    if (haveStock && requested !== KEEP) return { mode: MERGE, why: `the radio has no codec (${what}), so it is taken from your stock file`, whyKey: W + "missing_stock", args, expectCodec: !0 };
    if (requested === KEEP) return { mode: KEEP, why: `the codec is not changed, as selected, although the radio has no codec (${what})`, whyKey: W + "keep_missing", args, risk: "DMR voice is not available (FM works) until the radio is reinstalled with your stock file", riskKey: R + "no_voice", expectCodec: !1 };
    throw new DecisionError(`The radio has no codec (${what}); ${mergeHint}.`, `The radio has no codec (${what}).`, { key: E + "missing", args, hint: !0 });
  }
  if (haveSaved && requested !== KEEP) return { mode: MERGE, source: "saved", why: "the codec is written from the copy saved from your radio, so it does not depend on what the radio holds now", whyKey: W + "saved_first", expectCodec: !0 };
  if ((runsStock || stockInstalled) && requested === KEEP && !board.codec.installed.length)
    return {
      mode: KEEP,
      why: "the codec is not changed, as selected, although the original firmware never stores it where RadioFoundry uses it",
      whyKey: W + "keep_never_stored",
      risk: "DMR voice is not available (FM works) until the radio is reinstalled with your stock file",
      riskKey: R + "no_voice",
      expectCodec: !1
    };
  if (stockInstalled) {
    if (board.codec.installed.some((v) => v.toUpperCase() === stockInstalled.toUpperCase()))
      return {
        mode: KEEP,
        why: `the original firmware ${stockInstalled} stores the codec where RadioFoundry uses it, so it is kept`,
        whyKey: W + "installed_kept",
        args: { version: stockInstalled },
        risk: "if the radio runs a different version, DMR voice is not available (FM works) until the radio is reinstalled with your stock file",
        riskKey: R + "other_version",
        expectCodec: !0
      };
    if (haveStock) return { mode: MERGE, why: `the original firmware ${stockInstalled} stores its codec elsewhere, so it is taken from your stock file`, whyKey: W + "installed_elsewhere", args: { version: stockInstalled }, expectCodec: !0 };
    throw new DecisionError(
      `The original firmware ${stockInstalled} stores its codec elsewhere; ${mergeHint}.`,
      `The original firmware ${stockInstalled} stores its codec elsewhere.`,
      { key: E + "installed_elsewhere", args: { version: stockInstalled }, hint: !0 }
    );
  }
  if (haveStock && requested !== KEEP) return { mode: MERGE, why: "the radio's codec cannot be verified, so it is taken from your stock file", whyKey: W + "unverified_stock", expectCodec: !0 };
  if (requested === KEEP) return { mode: KEEP, why: "the codec is kept as selected, without verification", whyKey: W + "keep_unverified", risk: "if the radio has no codec, DMR voice is not available until the radio is reinstalled with your stock file", riskKey: R + "maybe_no_voice", expectCodec: !0 };
  throw new DecisionError(
    `The radio programming utility cannot determine whether the radio has its codec; ${mergeHint}.`,
    "The radio programming utility cannot determine whether the radio has its codec.",
    { key: E + "unknown", hint: !0 }
  );
}

// flasher/langsuggest.js
var START = /^LANG_DEFAULT_([A-Z]{2,3})$/;
var START_SINCE = {
  LANG_DEFAULT_ES: 1793469559,
  LANG_DEFAULT_IT: 1793469559,
  // #290
  LANG_DEFAULT_ZH: 1794446428,
  // #365
  LANG_DEFAULT_FR: 1794881988
  // #346
};
function startKnownAt(name, gitTime) {
  let since = START_SINCE[name];
  return since !== void 0 && Number(gitTime) >= since;
}
function startCode(name) {
  let m = START.exec(name || "");
  return m ? m[1].toLowerCase() : null;
}

// flasher/bootkey.js
async function findKey(region, keyLen, wantSha) {
  let last = region.length - keyLen;
  for (let pass of [(o) => o % 4 === 0, (o) => o % 4 !== 0])
    for (let start = 0; start <= last; start += 1024) {
      let offs = [];
      for (let o = start; o < Math.min(start + 1024, last + 1); o++) pass(o) && offs.push(o);
      let i = (await Promise.all(offs.map((o) => sha256(region.subarray(o, o + keyLen))))).indexOf(wantSha);
      if (i >= 0) return region.slice(offs[i], offs[i] + keyLen);
    }
  return null;
}
async function readBootKey(link, board, keyLen) {
  let boot = board.protected?.[0];
  if (!board.key_sha256 || !boot) return null;
  let region;
  try {
    region = await link.readMem(boot[0], boot[1] - boot[0]);
  } catch {
    return null;
  }
  let key2 = await findKey(region, keyLen, board.key_sha256);
  return region.fill(0), key2 && await sha256(key2) === board.key_sha256 ? key2 : null;
}

// flasher/codecsave.js
var profilesFor2 = (board, fb2) => Object.values(fb2.profiles).filter((p) => p.board === board.id && p.codec_profile === board.codec.id), formsOf = (prof) => [[null, prof.windows], ...forms(prof).map((f) => [f, placedWindows(prof, f)])];
async function described(link, fb2) {
  let d = fb2.descriptor, b;
  try {
    b = await link.readMem(d.addr, d.len);
  } catch {
    return null;
  }
  if (!b || b.length !== d.len || u32le(b, 0) !== d.magic) return null;
  let n = u32le(b, 24);
  return n < 1 || n > d.windows ? null : [u32le(b, 8), [u32le(b, 12), ...Array.from({ length: n }, (_, i) => u32le(b, 28 + 12 * i))]];
}
async function readCodec(link, board, fb2) {
  let desc = await described(link, fb2), named = ([, form, wins]) => !!desc && !!form && form.placement.tag === desc[0] && wins.map(([a]) => a).join() === desc[1].join(), cands = profilesFor2(board, fb2).flatMap((prof) => formsOf(prof).map(([form, wins]) => [prof, form, wins]));
  cands.sort((x, y) => named(y) - named(x));
  for (let [prof, form, wins] of cands) {
    let parts = [];
    try {
      for (let [addr, length] of wins) parts.push([addr, await link.readMem(addr, length)]);
    } catch {
      return null;
    }
    if (await checkForm(prof, form, parts, fb2)) return { profile: prof, segments: parts };
  }
  return null;
}
function formOfCopy(prof, parts) {
  let at = parts.map(([a]) => a).join(), f = formsOf(prof).find(([, wins]) => wins.map(([a]) => a).join() === at);
  if (!f) throw new Error(`a codec copy at addresses no layout of ${prof.name} has`);
  return f[0];
}
async function codecSegments(prof, segments2, fb2) {
  if (!prof.placement) return segments2;
  let out = await fromForm(prof, formOfCopy(prof, segments2), segments2, fb2);
  if (!out) throw new Error(`the codec copy doesn't check against ${prof.name}`);
  return out;
}
var DB = "rfoundry-flasher", STORE = "codecs", recordId = (board, id = board.codec.id, uid = null) => `${board.id}-${id}${uid ? `-${uid.toLowerCase()}` : ""}`, lastId = (board) => `${board.id}-last`;
function open() {
  return new Promise((resolve, reject) => {
    let r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE), r.onsuccess = () => resolve(r.result), r.onerror = () => reject(r.error);
  });
}
async function tx(mode, fn) {
  let db = await open();
  try {
    return await new Promise((resolve, reject) => {
      let t2 = db.transaction(STORE, mode), r = fn(t2.objectStore(STORE));
      t2.oncomplete = () => resolve(r.result), t2.onerror = t2.onabort = () => reject(t2.error);
    });
  } finally {
    db.close();
  }
}
async function putBlob(id, bytes) {
  try {
    return await tx("readwrite", (s) => s.put(bytes, id)), !0;
  } catch {
    return !1;
  }
}
async function getBlob(id) {
  try {
    let v = await tx("readonly", (s) => s.get(id));
    return v instanceof Uint8Array ? v : null;
  } catch {
    return null;
  }
}
async function saveCodec(board, segments2, uid = null) {
  let blob = new Uint8Array(segments2.reduce((n, [, d]) => n + d.length, 0)), off = 0;
  for (let [, d] of segments2)
    blob.set(d, off), off += d.length;
  try {
    return await tx("readwrite", (s) => (uid && s.put(uid.toLowerCase(), lastId(board)), s.put(blob, recordId(board, board.codec.id, uid)))), !0;
  } catch {
    return !1;
  }
}
async function loadCodec(board, fb2, { uid = null, strict = !1 } = {}) {
  let want = uid ? [uid.toLowerCase(), ...strict ? [] : [null]] : [null];
  if (!uid)
    try {
      let last = await tx("readonly", (s) => s.get(lastId(board)));
      typeof last == "string" && (want = [last, null]);
    } catch {
      return null;
    }
  for (let who of want) {
    let got = await loadRecord(board, fb2, who);
    if (got) return got;
  }
  return null;
}
async function loadRecord(board, fb2, uid) {
  for (let id of [board.codec.id, ...board.codec.former || []]) {
    let blob;
    try {
      blob = await tx("readonly", (s) => s.get(recordId(board, id, uid)));
    } catch {
      return null;
    }
    if (blob instanceof Uint8Array)
      for (let prof of profilesFor2(board, fb2))
        for (let [form, wins] of formsOf(prof)) {
          let parts = [], off = 0;
          for (let [addr, length] of wins)
            parts.push([addr, blob.subarray(off, off + length)]), off += length;
          if (off === blob.length && await checkForm(prof, form, parts, fb2)) return { profile: prof, segments: parts, uid };
        }
  }
  return null;
}

// flasher/fake.js
var FLASH_BASE = 134217728, FLASH_SIZE = 1048576, sum8 = (b) => b.reduce((a, x) => a + x & 255, 0), be322 = (n) => new Uint8Array([n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255]), u32be = (b, o) => (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0;
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => (s ^= s << 13, s >>>= 0, s ^= s >>> 17, s ^= s << 5, s >>>= 0, s & 255);
}
function randomBytes(r, n) {
  let out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = r();
  return out;
}
var SYN_SELF_REF = 64, SYN_BL = 272;
async function simulation(fbReal, boardId2, seed = 1701) {
  let fb2 = structuredClone(fbReal), board = fb2.boards[boardId2], r = rng(seed), key2 = randomBytes(r, fb2.key_len);
  board.key_sha256 = await sha256(key2);
  let realSha = Object.keys(fb2.profiles).find((h2) => fb2.profiles[h2].board === boardId2), real = fb2.profiles[realSha], payloadLen = real.segments.reduce((a, s) => a + s[1], 0), plain = randomBytes(r, payloadLen).map((b) => b < 100 ? b : 0), appOff = real.segments.filter(([base2]) => base2 < board.app_base).reduce((a, s) => a + s[1], 0), windows = [], stockSegments = [], run = real.windows[0][0];
  for (let [i, [addr, length]] of real.windows.entries()) {
    let data = randomBytes(r, length);
    i === 0 && data.set(le32(fb2.codec_sig), 0), i === 0 && real.placement && data.set(le32(run + 513), SYN_SELF_REF), i === 1 && real.placement && putBl(data, SYN_BL, addr + SYN_BL, run + 512), plain.set(data, appOff + addr - board.app_base), windows.push([addr, length, await sha256(data)]), stockSegments.push([addr, data]);
  }
  let header = new Uint8Array(fb2.header_len);
  for (let i = 0; i < fb2.magic.length; i++) header[i] = fb2.magic.charCodeAt(i);
  header.set(le32(real.segments.length > 1 ? real.segments.length : fb2.single_segment), 124), real.segments.forEach(([a, n], i) => {
    header.set(le32(a), 128 + 8 * i), header.set(le32(n), 132 + 8 * i);
  });
  let enc = plain.map((b, i) => b ^ key2[i % fb2.key_len]), stock = concat(header, enc, randomBytes(r, 256)), sha = await sha256(stock);
  delete fb2.profiles[realSha];
  let prof = { ...real, windows, size: stock.length, key_sha256: board.key_sha256, name: real.name + " (simulated)" };
  if (real.placement) {
    let [[, code], [tabAddr, tables]] = stockSegments, pl = real.placement, cut2 = tables.slice(0, pl.tables_len ?? tables.length);
    prof.map = {
      format: "rfoundry-codec-map/1",
      profile: "sim-" + boardId2,
      board: boardId2,
      isa: "thumb2",
      code: { flash: run, len: code.length, run, sha256: windows[0][2] },
      entries: {},
      self_refs: [{ kind: "word", off: SYN_SELF_REF, value: run + 513 }],
      island_ptrs: [],
      table_refs: [],
      island_refs: [],
      islands: [{ start: tabAddr + SYN_BL - 16, len: 64 }],
      branches: [{ at: tabAddr + SYN_BL, target: run + 512, kind: "bl" }],
      objects: [],
      groups: [],
      outside_refs: [],
      table_windows: [{
        id: "tables",
        flash: tabAddr,
        run: tabAddr,
        len: tables.length,
        min_start: tabAddr,
        min_len: cut2.length,
        min_sha256: await sha256(cut2)
      }]
    };
    let placed = async (form) => {
      let wins = carve(prof, form), out = relocate(prof.map, wins, wins.map(([, n], i) => stockSegments[i][1].slice(0, n)), wins.map(([a]) => a), placedWindows(prof, form).map(([a]) => a)), pd = form.placed, sha2 = async (d, had) => had ? sha256(d) : null, q2 = { code: [crc32(out[0]), await sha2(out[0], pd.code[1])], tables: [crc32(out[1]), await sha2(out[1], pd.tables[1])] };
      return out.length > 2 && (q2.extra = out.slice(2).map((d) => crc32(d))), q2;
    }, [cur, ...former] = forms(prof);
    prof.former = await Promise.all(former.map(async ({ current, ...f }) => ({ ...f, placed: await placed(f) }))), prof.placed = await placed(cur);
  }
  fb2.profiles[sha] = prof, fb2.known_files[sha] = real.version + " (simulated)";
  let codecSegments2 = await place(prof, stockSegments, fb2), formerSegments = null;
  if (prof.former?.length) {
    let f = forms(prof)[1], wins = carve(prof, f), out = relocate(prof.map, wins, wins.map(([, n], i) => stockSegments[i][1].slice(0, n)), wins.map(([a]) => a), placedWindows(prof, f).map(([a]) => a));
    formerSegments = [...placedWindows(prof, f).map(([a], i) => [a, out[i]]), [fb2.descriptor.addr, descriptor(prof, fb2, f)]];
  }
  return { fb: fb2, board, key: key2, stock, codecSegments: codecSegments2, stockSegments, formerSegments, profile: prof };
}
var FakeRadio = class _FakeRadio {
  // state: "stock" (stock firmware: codec in place, no serial port), "rfoundry", "rfoundry-nocodec", "bootloader",
  // "rfoundry-former" (RadioFoundry with its codec where an earlier release placed it: sim.formerSegments).
  // stubEntry: RadioFoundry built with CONFIG_STUB_ENTRY; adopt: the stub keeps RadioFoundry's USB device (else the port goes away
  // and serialStream() gives the new one); cutAfter: stub programs before the "cable" is pulled. stubVersion: the
  // STM32F4 stub's protocol (5: SREAD, the security registers; 4: CONFIG and the record echo; 2 and 3: the DM-1701's
  // wiring built in); stubConfig: what the stub does with a record it would accept ("ok", "refuse": answers bad
  // argument, "garble": accepts it but HELLO echoes different bytes). cpsSecurity false: a build whose codeplug
  // protocol doesn't serve the security registers (area 10). noMap: a memory chip smaller than the board's flash map
  // needs: RadioFoundry stores nothing (STORAGE answers unavailable) and gives its radio info (area 9) with the chip's
  // size. radioInfo: the radio info answered on a radio with its map too.
  // state "openfw": another open firmware runs (installOpenFirmware; await radio.ready before using it), options in openfw.
  // On a board with original_version (origversion.js): originalVersion, the 4 bytes the original firmware's version read
  // answers while it runs (null: it stalls the read), and hwoptValue, the choice RadioFoundry's board record holds (-1 none).
  // hwoptRunning: the choice the radio runs with (a restart applies another; null: whatever is stored), hwoptRefuse:
  // a choice the radio refuses (as one that can't match what it found on its board)
  constructor(sim, {
    state = "stock",
    spiSize: spiSize2 = 16777216,
    stubEntry = !0,
    adopt = !0,
    cutAfter = null,
    stubVersion = 5,
    stubConfig = "ok",
    openfw = {},
    flashKb = 1024,
    cpsSecurity = !0,
    noMap = !1,
    radioInfo = noMap,
    originalVersion = new Uint8Array([86, 0, 96, 9]),
    hwoptValue = -1,
    hwoptRunning = null,
    hwoptRefuse = null,
    usbCap = 0
  } = {}) {
    this.sim = sim, Object.assign(this, { noMap, radioInfo }), this.board = sim.board, this.key = sim.key, this.flash = new Uint8Array(FLASH_SIZE);
    let r = rng(380);
    for (let i = 0; i < FLASH_SIZE; i += 4096) this.flash.set(randomBytes(r, 64), i);
    let placed = state === "stock" || state === "bootloader" ? sim.stockSegments : state === "rfoundry-former" ? sim.formerSegments : sim.codecSegments;
    for (let [a, d] of placed) this.flash.set(d, a - FLASH_BASE);
    this.spi = new Uint8Array(spiSize2).fill(255), this.spi.set(randomBytes(r, 262144), 0), this.spi.set(randomBytes(r, 381952), 393216), this.flash.set(this.key, 9024), this.security = randomBytes(r, 768), this.uid = randomBytes(r, 12), this.running = state === "bootloader" ? "stock" : state === "rfoundry-former" ? "rfoundry" : state, this.mode = state === "bootloader" ? "bootloader" : "normal", this.git = "5f034440", this.stubEntry = stubEntry, this.flashKb = flashKb, this.adopt = adopt, this.cutAfter = cutAfter, this.stubVersion = stubVersion, this.cpsSecurity = cpsSecurity, this.stubConfig = stubConfig, this.stubRecord = null, this.configs = 0, this.programs = 0, this.events = [], this.port = 0, this.resetDfu();
    let ov = this.board.original_version;
    this.originalVersion = ov ? originalVersion : null, this.hwopt = ov ? {
      name: ov.hwopt,
      choices: [...new Set(Object.values(ov.major))],
      value: hwoptValue,
      running: hwoptRunning,
      refuse: hwoptRefuse
    } : null, this.dfuRequests = [], this.forbidden = [], this.appMode = 0, this.usbCap = usbCap, this.staleBuffer = new Uint8Array(1024), this.log = [], this.ready = state === "openfw" ? this.installOpenFirmware(openfw) : Promise.resolve();
  }
  resetDfu() {
    this.state = 2, this.busy = 0, this.addr = null, this.vendor = [], this.erased = [], this.blocks = 0, this.violations = [], this.exited = !1, this.loaderMode = 0, this.selector = null, this.dfuPointer = 0;
  }
  enterBootloader() {
    this.mode = "bootloader", this.resetDfu();
  }
  // What RadioFoundry reports: the codec id of the layout the flash holds intact (an earlier release's id for
  // sim.formerSegments), else "absent"
  codecReport() {
    if (this.running === "stock") return null;
    let holds = (segs) => !!segs && segs.every(([a, d]) => crc32(this.flash.subarray(a - FLASH_BASE, a - FLASH_BASE + d.length)) === crc32(d));
    return holds(this.sim.codecSegments) ? this.board.codec.id : holds(this.sim.formerSegments) ? this.sim.profile.former[0].codec_profile : "absent";
  }
  // ---- the bootloader, as a dfu.js transport
  dfuTransport() {
    let radio = this;
    return {
      async out(req, value, data) {
        return radio.dfuOut(req, value, data || new Uint8Array(0));
      },
      async in(req, length, value = 0) {
        return radio.dfuIn(req, length, value);
      },
      async fingerprint() {
        let spi = "@SPI Flash Memory /0x00000000/16*064Kg", interfaces = radio.runsOriginal() ? [radio.board.original_version.interface, spi] : radio.board.original_backup ? [radio.board.original_backup.loader_interface, spi] : ["@Internal Flash  /0x0800C000/01*016Kg,01*064Kg,07*128Kg"];
        return {
          string1: radio.board.dfu_string1,
          manufacturer: "STMicroelectronics",
          product: "Digital Radio in USB mode",
          serial: "SIMULATED",
          version: "2.0.0",
          interfaces
        };
      },
      async close() {
      }
    };
  }
  // The original firmware running normally and the bootloader, as far as the version read and the backup before the
  // install use them (origversion.js, origbackup.js; docs/spec/hardware-md9600.md 15): a mode byte that 91 01 raises
  // to program mode (0x30) and the bootloader's 91 31 to 0x40; UPLOAD of block 2 and up answers the internal flash
  // from 0x08000000 below program mode (block number ignored) and the SPI flash in it (the bootloader's first 1 MB
  // only, a stale buffer above); 91 05 restarts the original firmware before it answers. A request outside the
  // backup's allowlist sent to the original firmware, or a command the bootloader doesn't take, fails the test; every
  // request to the original firmware is in dfuRequests. usbCap: the largest control IN the "host" passes
  runsOriginal() {
    return this.mode === "normal" && this.running === "stock" && !!this.board.original_version;
  }
  // info block ss (A2 ss) as the device answers it: sizes from the original firmware's table; the bootloader's version
  // is 'T', its option and calibration copies blank
  infoBlock(ss, loader) {
    let sizes = { 1: 32, 3: 24, 4: 8, 5: 512, 7: 16, 8: 7, 50: 561, 51: 64, 80: 8 };
    return sizes[ss] ? ss === 7 ? concat(le32(crc32(this.uid)), this.uid) : loader && [1, 3, 4, 5].includes(ss) ? new Uint8Array(sizes[ss]).fill(255) : randomBytes(rng(256 + ss), sizes[ss]) : loader ? new Uint8Array([84, 2, 16, 6]) : this.originalVersion.slice();
  }
  // UPLOAD block >= 2: the mirror of address 0 below program mode, the SPI flash in it
  uploadData(value, length, mode, spiLimit) {
    if (this.usbCap && length > this.usbCap) throw new Error("USB transfer error (EINVAL)");
    if (mode < 48) return this.flash.slice(0, length);
    if (length > 1024) throw new Error(`SPI read of ${length} bytes: the buffer overruns`);
    let a = this.dfuPointer + (value - 2) * 1024;
    return a + length > spiLimit ? this.staleBuffer.slice(0, length) : (this.staleBuffer = this.spi.slice(a, a + length), this.staleBuffer.slice());
  }
  dfuStatus() {
    let st = this.state;
    if (st === 3 && (this.state = 5, st = 4, this.pendingReset))
      throw this.pendingReset = !1, this.port++, this.appMode = 0, this.state = 2, this.events.push("restart (91 05)"), new Error("the device has been lost");
    return new Uint8Array([0, 0, 0, 0, st, 0]);
  }
  originalIn(req, length, value) {
    if (this.dfuRequests.push(["in", req, length, value]), req === 3 && length === 6 && value === 0) return this.dfuStatus();
    if (req === 2 && value === 0 && this.state === 2) {
      let sel = this.selector;
      this.selector = null;
      let d = sel === null ? new Uint8Array([0, 33, 65]) : this.infoBlock(sel, !1);
      return d.slice(0, Math.min(d.length, length));
    }
    if (req === 2 && value >= 2 && (this.state === 2 || this.state === 9))
      return this.state = 9, this.uploadData(value, length, this.appMode, this.spi.length);
    throw this.forbidden.push(["in", req, length, value]), new Error(`IN request ${req} block ${value} (${length}) sent to the original firmware`);
  }
  originalOut(req, value, data) {
    this.dfuRequests.push(["out", req, value, Array.from(data)]);
    let cmd = (...b) => data.length === b.length && b.every((x, i) => data[i] === x);
    if (value === 0 && req === 4 && !data.length)
      return this.state = this.state === 10 ? 2 : 10, 0;
    if (value === 0 && req === 6 && !data.length)
      return this.state = 2, 0;
    if (!(req === 1 && value === 0 && (data.length === 2 && data[0] === 162 || data.length === 5 && data[0] === 33 || cmd(145, 1) || cmd(145, 5))))
      throw this.forbidden.push(["out", req, value, Array.from(data)]), new Error(`request ${req} block ${value} [${Array.from(data)}] sent to the original firmware`);
    if (data[0] === 162 && !this.originalVersion) throw new Error("USB transfer stall");
    if (this.state !== 2 && this.state !== 5) throw new Error("USB transfer stall");
    if (this.state = 3, data[0] === 162) this.selector = data[1];
    else if (data[0] === 33) this.dfuPointer = u32le(data, 1);
    else if (cmd(145, 1))
      this.appMode < 48 && (this.appMode = 48);
    else if (this.appMode >= 48) this.pendingReset = !0;
    else throw new Error("USB transfer stall");
    return data.length;
  }
  dfuIn(req, length, value = 0) {
    if (this.runsOriginal()) return this.originalIn(req, length, value);
    if (this.mode !== "bootloader") throw new Error("the radio is not in its bootloader");
    if (req === 2) {
      if (this.busy || this.state !== 2 && this.state !== 9) throw new Error("USB transfer stall");
      if (value === 0) {
        let sel = this.selector;
        this.selector = null;
        let d = sel === null ? new Uint8Array([0, 33, 65]) : this.infoBlock(sel, !0);
        return d.slice(0, Math.min(d.length, length));
      }
      if (value === 1)
        throw this.state = 10, new Error("USB transfer stall");
      return this.state = 9, this.uploadData(value, length, this.loaderMode, 1048576);
    }
    let st = this.state;
    return this.busy && (this.busy--, st = 4), new Uint8Array([0, 1, 0, 0, st, 0]);
  }
  dfuOut(req, value, data) {
    if (this.runsOriginal()) return this.originalOut(req, value, data);
    if (this.mode !== "bootloader") throw new Error("the radio is not in its bootloader");
    if (req === 4 || req === 6)
      return this.state = 2, 0;
    if (req !== 1) throw new Error(`unexpected request ${req}`);
    this.state = 5, this.busy = 1;
    let sectorAt = (a) => this.board.sectors.find((s) => s.addr <= a && a < s.addr + s.size);
    if (value === 0)
      if (data.length)
        if (data[0] === 145 && data.length === 2 && (data[1] === 1 || data[1] === 49)) {
          let [gate, to] = data[1] === 1 ? [48, 48] : [64, 64];
          if (this.loaderMode >= gate)
            throw this.busy = 0, this.state = 10, new Error("USB transfer stall");
          this.loaderMode = to, this.vendor.push(data[1]);
        } else if (data[0] === 65 && data.length === 5) {
          let a = u32le(data, 1), sec = sectorAt(a);
          if (!sec || sec.addr !== a) throw new Error(`erase of ${a.toString(16)}, not a sector start`);
          if (this.loaderMode < 64) throw new Error("erase before the vendor commands");
          this.flash.fill(255, a - FLASH_BASE, a - FLASH_BASE + sec.size), this.erased.push(a);
        } else if (data[0] === 33 && data.length === 5)
          this.addr = u32le(data, 1), this.dfuPointer = this.addr;
        else if (data[0] === 162 && data.length === 2)
          this.selector = data[1];
        else throw new Error("unknown command");
      else {
        if (this.addr !== 134217728) throw new Error("exit without set address 0x08000000");
        this.exited = !0, this.mode = "normal", this.running = this.afterExit || "rfoundry", this.running === "rfoundry" && this.codecReport() === "absent" && (this.running = "rfoundry-nocodec");
      }
    else {
      if (value < FIRST_BLOCK || data.length !== BLOCK) throw new Error("bad block");
      if (this.loaderMode < 64) throw new Error("a write below mode 0x40: the bootloader drops it");
      let dest = this.addr + (value - FIRST_BLOCK) * BLOCK, sec = sectorAt(this.addr);
      if (!sec || sec.addr !== this.addr || dest + BLOCK > sec.addr + sec.size) throw new Error("block outside its sector");
      let off = dest - this.board.app_base;
      for (let i = 0; i < BLOCK; i++) {
        let plain = data[i] ^ this.key[(off + i) % this.key.length], o = dest - FLASH_BASE + i, old = this.flash[o];
        old !== 255 && plain !== 255 && old !== plain && this.violations.push(dest + i), this.flash[o] = old & plain;
      }
      this.blocks++;
    }
    return data.length;
  }
  // ---- RadioFoundry's serial port, as a link.js stream
  serialStream() {
    let radio = this, port = this.port, s = {
      buf: new Uint8Array(0),
      inb: new Uint8Array(0),
      received: 0,
      first: new Uint8Array(0),
      clear() {
        s.buf = new Uint8Array(0);
      },
      take(n) {
        let o = s.buf.slice(0, n);
        return s.buf = s.buf.slice(n), o;
      },
      async write(data) {
        if (port !== radio.port) throw new Error("the device has been lost");
        if (radio.mode === "stub") {
          if (radio.cutAfter !== null && radio.programs >= radio.cutAfter) throw new Error("the device has been lost");
          s.inb = concat(s.inb, data), s.inb = radio.stubFeed(s.inb, (b) => {
            s.buf = concat(s.buf, b);
          });
          return;
        }
        if (radio.mode === "normal" && radio.running === "openfw") {
          let a = radio.openfwAnswer(data);
          s.buf = concat(s.buf, a), s.received += a.length, s.first.length < 16 && (s.first = concat(s.first, a.subarray(0, 16 - s.first.length)));
          return;
        }
        if (radio.mode !== "normal" || !radio.running.startsWith("rfoundry")) throw new Error("no serial port: the radio isn't running RadioFoundry");
        s.buf = concat(s.buf, radio.serialAnswer(data));
      },
      async close() {
      }
    };
    return s;
  }
  // ---- the STM32F4 stub (stub/common/stubeng.c's and stub/stm32f4/f4stub_board.c's rules)
  word(addr) {
    return u32le(this.flash, addr - FLASH_BASE);
  }
  stubFeed(inb, send) {
    for (; inb.length >= 6; ) {
      if (inb[0] !== 2) {
        inb = inb.slice(1);
        continue;
      }
      let n = inb[2] << 8 | inb[3];
      if (inb.length < 6 + n) break;
      let op = inb[1], p = inb.slice(6, 6 + n), bad = sum8(p) !== inb[4];
      inb = inb.slice(6 + n);
      let reply = (st, body = new Uint8Array(0)) => send(concat(new Uint8Array([2, st, body.length >> 8, body.length & 255, sum8(body), 3]), body));
      bad ? reply(10) : this.stubOp(op, p, reply);
    }
    return inb;
  }
  // The board record the stub would accept (stub-stm32f4.md 5.2 "Checked by the stub"): null if it refuses it
  static recordOk(p) {
    let port = (b) => b >> 4 <= 8, base2 = u32be(p, 8), hse = u32be(p, 4), pins = [p[16], p[17], p[18]];
    return p.length === 24 && p[0] !== 0 && p[1] === 1 && p[2] <= 3 && p[3] <= 3 && hse >= 4e6 && hse <= 26e6 && base2 >= 134266880 && f405Sectors().some((sec) => sec.index > 0 && sec.addr === base2) && u32be(p, 12) >= 1e5 && pins.every(port) && p[19] <= 15 && port(p[20]) && !pins.includes(p[20]) && [p[21], p[22]].every((x) => x === 255 || port(x)) && p[23] === 0;
  }
  // This radio's own wiring (its profile's record): a record with other pins finds no SPI flash chip
  ownRecord() {
    let r = this.sim.fb.f4stub?.boards[this.board.id]?.record;
    return r ? fromHex(r) : null;
  }
  stubSpiSize() {
    let own = this.ownRecord(), rec = this.stubRecord;
    return !rec || !own ? 0 : equal(rec.subarray(2, 23), own.subarray(2, 23)) ? this.spi.length : 0;
  }
  stubOp(op, p, reply) {
    let cfg = this.stubVersion >= 4;
    !cfg && !this.stubRecord && (this.stubRecord = this.ownRecord());
    let rec = this.stubRecord, appBase = rec ? u32be(rec, 8) : 0, spiSize2 = this.stubSpiSize(), isSpi = (baseLen) => p.length > baseLen && p[baseLen] === 1, mem = (baseLen, addr) => isSpi(baseLen) ? [this.spi, addr] : [this.flash, addr - FLASH_BASE], appBlank = () => this.word(APP_BASE) === 4294967295;
    if ([16, 17, 18, 19].includes(op) && !rec) return reply(17);
    if (((op === 7 || op === 9) && isSpi(6) || op === 18 || op === 19) && !spiSize2)
      return reply(13);
    if (op === 1) {
      let body = concat(
        new TextEncoder().encode("F4STUB"),
        new Uint8Array([
          this.stubVersion,
          16,
          8,
          this.flashKb >> 8,
          this.flashKb & 255,
          85,
          (this.adopt ? 1 : 0) | (cfg && rec ? 128 : 0)
        ]),
        be322(cfg ? appBase : APP_BASE),
        be322(spiSize2),
        new Uint8Array([239, 64, 24])
      );
      if (cfg) {
        let echo = rec || new Uint8Array(0);
        rec && this.stubConfig === "garble" && (echo = echo.slice(), echo[20] ^= 1), body = concat(body, new Uint8Array([rec ? rec[0] : 0, echo.length]), echo);
      }
      reply(5, body);
    } else if (op === 20 && cfg) {
      if (this.configs++, this.stubRecord = null, !_FakeRadio.recordOk(p) || this.stubConfig === "refuse") return reply(13);
      this.stubRecord = p.slice(), reply(5);
    } else if (op === 7) {
      let a = u32be(p, 0), k = p[4] << 8 | p[5], [m, o] = mem(6, a), body = new Uint8Array(5 * k);
      for (let i = 0; i < k; i++) {
        let blk = m.subarray(o + i * 4096, o + (i + 1) * 4096);
        body.set(be322(crc32(blk)), i * 5), body[i * 5 + 4] = blk.every((x) => x === 255) ? 1 : 0;
      }
      reply(5, body);
    } else if (op === 9) {
      let a = u32be(p, 0), k = p[4];
      if (!isSpi(6) && a + k * 4096 > FLASH_BASE + this.flashKb * 1024) return reply(13);
      let [m, o0] = mem(6, a);
      for (let i = 0; i < k; i++) {
        let blk = m.subarray(o0 + i * 4096, o0 + (i + 1) * 4096), blank = blk.every((x) => x === 255), data = blank ? new Uint8Array(0) : blk;
        reply(5, concat(be322(crc32(blk)), new Uint8Array([blank ? 2 : 0, data.length >> 8, data.length & 255]), data));
      }
    } else if (op === 16) {
      let sec = f405Sectors()[p[0]];
      if (u32be(p, 1) !== F4_MAGIC || !sec || sec.addr < appBase || sec.addr !== appBase && !appBlank()) return reply(15);
      this.flash.fill(255, sec.addr - FLASH_BASE, sec.addr - FLASH_BASE + sec.size), this.events.push(`erase ${p[0]}`), reply(5);
    } else if (op === 17) {
      let a = u32be(p, 0), data = p.subarray(4), o = a - FLASH_BASE;
      if (a < appBase || a + data.length > 134283264 && !appBlank() || !this.flash.subarray(o, o + data.length).every((x) => x === 255)) return reply(15);
      this.flash.set(data, o), this.programs++, reply(5);
    } else if (op === 18) {
      let a = u32be(p, 0);
      if (u32be(p, 4) !== F4_MAGIC || a % 4096 || a >= spiSize2) return reply(15);
      this.spi.fill(255, a, a + 4096), reply(5);
    } else if (op === 19) {
      let a = u32be(p, 0), data = p.subarray(4);
      if (!this.spi.subarray(a, a + data.length).every((x) => x === 255)) return reply(15);
      this.spi.set(data, a), reply(5);
    } else if (op === 21 && this.stubVersion >= 5) {
      if (!spiSize2 || p[0] > 3) return reply(13);
      if (p[0] === 0) return reply(5, new Uint8Array([0]));
      let d = this.security.subarray((p[0] - 1) * 256, p[0] * 256);
      reply(5, concat(new Uint8Array([0]), be322(crc32(d)), d));
    } else if (op === 13) {
      if (u32be(p, 0) !== F4_MAGIC) return reply(15);
      reply(5), this.events.push("reset"), this.powerOn();
    } else reply(11);
  }
  // A reset or power cycle: the bootloader stays in DFU while the application's first word is erased
  powerOn() {
    if (this.port++, this.word(APP_BASE) === 4294967295) {
      this.mode = "bootloader", this.resetDfu();
      return;
    }
    this.mode = "normal", this.running = this.codecReport() === "absent" ? "rfoundry-nocodec" : "rfoundry";
  }
  // Another open firmware on the radio, as far as docs/spec/open-firmware-cps.md says and as a radio was seen to behave:
  // its own code where the stock firmware was, the stock codec moved to codecAt (its self references and, with tables
  // "patched", the islands' calls into it rewritten by the codec map; "stock": the tables as stock left them), or no
  // codec at all (codec false). Its CPS port: R 1 / R 2 clipped to clip bytes with the VFO overlay (0xEE here) on a read
  // that spans it; R 5 the MCU flash with no bounds check (a read past the end faults the radio: silent until
  // powerCycle()); R 9 the radio info; R 10 no answer; C and anything else "-". hangAfter N: the Nth read goes
  // unanswered, then hangFor more requests (0: until powerCycle()). refuse5: area 5 refused ("-") from this offset.
  // Every request is logged in openfwLog
  async installOpenFirmware({
    codecAt = null,
    tables = "patched",
    codec = !0,
    radioType = null,
    git = "sim-open1",
    clip = 2045,
    hangAfter = 0,
    hangFor = 0,
    refuse5 = null
  } = {}) {
    let r = rng(77);
    for (let [a, d] of [...this.sim.codecSegments, ...this.sim.stockSegments]) this.flash.set(randomBytes(r, d.length), a - FLASH_BASE);
    if (this.openfw = { radioType: radioType ?? this.board.cps_radio_types?.[0] ?? 6, git, clip, hangAfter, hangFor, refuse5, reads: 0, silent: 0, dead: !1, controls: 0 }, this.openfwLog = [], !codec) return;
    let m = this.sim.profile.map;
    if (!m) {
      for (let [a, d] of this.sim.stockSegments) this.flash.set(d, a - FLASH_BASE);
      return;
    }
    let [[run, code], [tabAddr, tabs], ...extra] = this.sim.stockSegments, at = codecAt ?? this.board.app_base + 4096 + (run & 3);
    this.openfw.codecAt = at, this.flash.set(await moveCode(code, m, at), at - FLASH_BASE), this.flash.set(tables === "patched" ? moveBranches(tabAddr, tabs, m, at) : tabs, tabAddr - FLASH_BASE);
    for (let [a, d] of extra) this.flash.set(d, a - FLASH_BASE);
  }
  powerCycle() {
    this.openfw && Object.assign(this.openfw, { dead: !1, silent: 0, hangAfter: 0 });
  }
  openfwAnswer(req) {
    let o = this.openfw, none = new Uint8Array(0), refuse = new Uint8Array([45]);
    if (req[0] !== 82)
      return req[0] === 67 && o.controls++, this.openfwLog.push(req[0] === 67 ? `C ${req[1]}` : `other 0x${req[0].toString(16)}`), o.dead ? none : refuse;
    let area = req[1], addr = u32be(req, 2), len = u16be(req, 6);
    if (this.openfwLog.push(`R ${area} 0x${addr.toString(16)} ${len}`), o.reads++, o.dead) return none;
    if (o.silent)
      return o.silent--, none;
    if (o.hangAfter && o.reads === o.hangAfter)
      return o.hangFor ? o.silent = o.hangFor : o.dead = !0, none;
    let n = Math.min(len, o.clip), reply = (d) => concat(new Uint8Array([82, d.length >> 8, d.length & 255]), d);
    if (area === 1 || area === 2) {
      if (area === 2 && addr + n > 65536 || addr + n > this.spi.length) return refuse;
      let d = this.spi.slice(addr, addr + n);
      return addr <= 30096 && addr + n > 30216 && d.fill(238, 30096 - addr, 30208 - addr), reply(d);
    }
    if (area === 5)
      return addr + n > this.flash.length ? (o.dead = !0, none) : o.refuse5 !== null && addr + n > o.refuse5 ? refuse : reply(this.flash.slice(addr, addr + n));
    if (area === 9) {
      let d = new Uint8Array(46);
      return d.set(le32(3), 0), d.set(le32(o.radioType), 4), d.set(new TextEncoder().encode(o.git.slice(0, 16)), 8), d.set(new TextEncoder().encode("20261025120000"), 24), d.set(le32(16408), 40), reply(d);
    }
    return area === 10 ? none : refuse;
  }
  serialAnswer(req) {
    if (req[0] === 165) {
      let f = parseFrames(req)[0], ok = (p) => frame(f.cmd | 128, f.seq, concat(new Uint8Array([0]), p));
      if (f.cmd === 2) {
        let text2 = `proto=1
git=${this.git}
board=${this.board.debuglink_names[0]}
features=FM,DMR
codec=${this.codecReport()}
display=160x120x16
preset=full
off=
`;
        return ok(new TextEncoder().encode(text2));
      }
      if (f.cmd === 11) {
        let p = new Uint8Array(28);
        return p.set(le32(631827), 0), p[4] = this.flashKb & 255, p[5] = this.flashKb >> 8, p.set(this.uid, 6), p.set(le32(268391917), 18), p[22] = 1, p[23] = 85, ok(p);
      }
      if (f.cmd === 26 && this.stubEntry) {
        let op = f.payload[0], q2 = f.payload;
        return op === 0 ? ok(concat(le32(STUB_MAGIC), le32(536993792), le32(8192), new Uint8Array([59, 0, 0]), le32(0))) : op === 1 ? (this.stubLen = u32le(q2, 5), this.stubCrc = u32le(q2, 9), this.stubEntryAt = u32le(q2, 13), this.loaded = new Uint8Array(this.stubLen), ok(le32(0))) : op === 2 ? (this.loaded.set(q2.subarray(5), u32le(q2, 1)), ok(le32(u32le(q2, 1) + q2.length - 5))) : op === 3 ? !this.loaded || crc32(this.loaded) !== this.stubCrc || this.stubEntryAt !== 536870912 ? frame(f.cmd | 128, f.seq, new Uint8Array([4])) : (this.mode = "stub", this.stubRecord = null, this.events.push("stub (from RadioFoundry)"), this.adopt || this.port++, ok(new Uint8Array(0))) : frame(f.cmd | 128, f.seq, new Uint8Array([3]));
      }
      if (f.cmd === 15 && this.noMap) return frame(f.cmd | 128, f.seq, new Uint8Array([4]));
      if (f.cmd === 15) {
        let foreign = !this.spi.subarray(69632, 110592).every((x) => x === 255) && !this.storageOurs;
        if (f.payload[0] === 0) return ok(concat(new Uint8Array([foreign ? 2 : 1, 0]), le32(69632), le32(32768), le32(102400), le32(8192), le32(65536), le32(512)));
        if (f.payload[0] === 2)
          return foreign ? u32le(f.payload, 1) !== u32le(this.uid, 0) ? frame(f.cmd | 128, f.seq, new Uint8Array([7, 1])) : (this.spi.fill(255, 69632, 110592), this.storageOurs = !0, this.events.push("storage claimed"), ok(new Uint8Array(0))) : frame(f.cmd | 128, f.seq, new Uint8Array([4]));
      }
      if (f.cmd === 33) {
        if (f.payload[0] === 0 && f.payload.length === 1) {
          let o = this.hwopt, st = o ? o.value < 0 ? "ask" : o.running === null || o.running === o.value ? "ok" : "restart" : "", text2 = o ? `hwopt.count=1
hwopt.0.value=${o.value}
hwopt.0.restart=1
hwopt.0.name=${o.name}
hwopt.0.choices=${o.choices.join("|")}
hwopt.0.state=${st}
` : `hwopt.count=0
`;
          return ok(new TextEncoder().encode(text2));
        }
        if (f.payload[0] === 1 && f.payload.length === 3)
          return !this.hwopt || f.payload[1] !== 0 || f.payload[2] >= this.hwopt.choices.length ? frame(f.cmd | 128, f.seq, new Uint8Array([2])) : f.payload[2] === this.hwopt.refuse ? frame(f.cmd | 128, f.seq, new Uint8Array([7])) : (this.hwopt.value = f.payload[2], this.events.push(`hwopt ${this.hwopt.choices[f.payload[2]]}`), ok(new Uint8Array(0)));
      }
      if (f.cmd === 12) {
        let addr = u32le(f.payload, 0), n = f.payload[4] | f.payload[5] << 8;
        return n < 1 || n > 1e3 || addr < FLASH_BASE || addr + n > FLASH_BASE + FLASH_SIZE ? frame(f.cmd | 128, f.seq, new Uint8Array([7])) : ok(concat(le32(addr), this.flash.subarray(addr - FLASH_BASE, addr - FLASH_BASE + n)));
      }
      return frame(f.cmd | 128, f.seq, new Uint8Array([1]));
    }
    if (req[0] === 82) {
      let area = req[1], addr = (req[2] << 24 | req[3] << 16 | req[4] << 8 | req[5]) >>> 0, len = Math.min(u16be(req, 6), this.readMax || 32768), src = null, a = addr;
      if (area === 1) src = this.spi;
      else if (area === 5) src = this.flash;
      else if (area === 10 && this.cpsSecurity)
        src = this.security, a = ((addr >> 12) - 1) * 256 + (addr & 4095);
      else if (area === 9 && this.radioInfo) {
        let d = new Uint8Array(46);
        return d.set(le32(3), 0), d.set(le32(6), 4), d.set(new TextEncoder().encode(this.git), 8), d.set(new TextEncoder().encode("20261101120000"), 24), d.set(le32(16384 | Math.log2(this.spi.length)), 40), concat(new Uint8Array([82, 0, 46]), d);
      }
      return !src || a + len > src.length || len === 0 ? new Uint8Array([45]) : concat(new Uint8Array([82, len >> 8, len & 255]), src.subarray(a, a + len));
    }
    if (req[0] === 88) {
      if (req[1] === 1)
        return this.pending = ((req[2] << 16 | req[3] << 8 | req[4]) >>> 0) * 4096, this.sector = this.spi.slice(this.pending, this.pending + 4096), req.subarray(0, 2);
      if (req[1] === 2 && this.sector) {
        let addr = (req[2] << 24 | req[3] << 16 | req[4] << 8 | req[5]) >>> 0, len = u16be(req, 6);
        return this.sector.set(req.subarray(8, 8 + len), addr - this.pending), req.subarray(0, 2);
      }
      return req[1] === 3 && this.sector ? (this.spi.set(this.sector, this.pending), this.sector = null, req.subarray(0, 2)) : new Uint8Array([45]);
    }
    return req[0] === 67 ? new Uint8Array([45]) : new Uint8Array([45]);
  }
};

// flasher/stephistory.js
function stepHistory(win, { busy: busy2, show }) {
  let { history: history2 } = win, id = Math.random().toString(36).slice(2), trail3 = [], pos = 0, moving = 0, last = null, state = (n) => ({ rfStepTrail: id, n });
  function sync(place2) {
    if (last = place2, !trail3.length) {
      trail3.push(place2), history2.replaceState(state(0), "");
      return;
    }
    if (moving || place2 === trail3[pos]) return;
    let earlier = trail3.lastIndexOf(place2, pos);
    if (earlier >= 0) {
      let by = earlier - pos;
      pos = earlier, trail3.length = pos + 1, moving++, history2.go(by);
      return;
    }
    trail3.length = pos + 1, trail3.push(place2), pos++, history2.pushState(state(pos), "");
  }
  return win.addEventListener("popstate", (e) => {
    if (moving) {
      moving--, moving || sync(last);
      return;
    }
    if (e.state?.rfStepTrail !== id || e.state.n === pos) return;
    let to = e.state.n;
    if (to >= trail3.length || busy2()) {
      moving++, history2.go(pos - to);
      return;
    }
    pos = to, trail3.length = pos + 1, show(trail3[pos]);
  }), { sync };
}

// flasher/c7000v1.js
var V1 = 1, ENTRIES2 = 7;
function readV1(c, slot) {
  if (!slot || slot.length < c.slot_header) return null;
  let w = (i) => u32le(slot, 4 * i);
  if (w(0) !== c.slot_magic || w(1) !== V1) return null;
  let [codeOff, codeLen, run, tabOff, tabLen, tabRam] = [w(2), w(3), w(4), w(5), w(6), w(7)];
  if (codeOff < c.slot_header || !codeLen || codeOff + codeLen > slot.length || tabOff + tabLen > slot.length) return null;
  let code = slot.subarray(codeOff, codeOff + codeLen), tables = slot.subarray(tabOff, tabOff + tabLen);
  return crc32(tables, crc32(code)) !== w(16) || u32le(code, 0) !== c.codec_sig[0] || u32le(code, 4) !== c.codec_sig[1] ? null : { run, tabRam, code, tables, tag: w(15), entries: Array.from({ length: ENTRIES2 }, (_, i) => w(8 + i)) };
}
async function upgradeSlot(c, boardId2, slot) {
  let r = readV1(c, slot);
  if (!r) return null;
  let got = {
    profile: { name: `tag ${r.tag}`, run: r.run, tables_ram: r.tabRam, entries: r.entries, tag: r.tag },
    code: r.code.slice(),
    tables: r.tables.slice(),
    codeSha: await sha256(r.code)
  };
  if (!codecMap(c, got)) return null;
  try {
    return slotBytes(c, boardId2, got);
  } catch {
    return null;
  }
}

// flasher/backends.js
var BACKENDS = /* @__PURE__ */ new Map(), REQUIRED = ["id", "available", "steps", "views", "recovery"], NONE = Object.freeze({
  id: "none",
  available: () => !1,
  steps: () => null,
  views: {},
  recovery: { first: "fix", stock: "restore", reach: null, stockText: "flash.help.fix.stock_text" }
});
function register(b) {
  let missing = REQUIRED.filter((k) => !(k in b));
  if (missing.length) throw new Error(`backend ${b.id || "?"} lacks ${missing.join(", ")}`);
  return BACKENDS.set(b.id, b), b;
}
var backendOf = (radio) => BACKENDS.get(radio?.flash?.backend) || NONE, bundleBackend = (bundle2) => bundle2 && [...BACKENDS.values()].find((b) => b.ownsBundle?.(bundle2)) || null, allBackends = () => [...BACKENDS.values()];

// flasher/usmart.js
var UsmartError = class extends Error {
}, FLASH_BASE2 = 50331648;
var APP_END = 51429376, FRAME = "@AT ", STUB_WINDOW = [344064, 16384], HIJACK = 402655304, APP_SIG = [50380800, 3221295404], BUILDS = [
  { name: "018", date: "2025-01-21", at: 50831164, ram: 402655988, stub: !0 },
  { name: "020", date: "2026-01-10", at: 50846924, ram: 402656116, stub: !0 },
  // from static analysis (hardware-db25d.md 7.1): the heap ends above 0x54000 in these, so each has a window above it;
  // the 2022-2023 command table has no pad word, so cmd_rec is its first entry
  { name: "018", date: "2024-09-23", at: 50830436, ram: 402655996, stub: !1, window: [348160, 12288] },
  { name: "018", date: "2024-05-09", at: 50829216, ram: 402655992, stub: !1, window: [348160, 12288] },
  { name: "018", date: "2023-07-06", at: 50813612, ram: 402655860, stub: !1, window: [348160, 12288], hijack: 402655296 },
  { name: "018", date: "2022-11-23", at: 50813420, ram: 402655844, stub: !1, window: [352256, 8192], hijack: 402655296 },
  { name: "017", date: "2022-10-21", at: 50813416, ram: 402655840, stub: !1, window: [352256, 8192], hijack: 402655296 }
], UNKNOWN_BUILD = { name: null, date: null, stub: !1, window: [352256, 8192], hijack: 402655304 }, VERSION_WORDS = 6, VERSION_SCAN = [402655744, 402656256], stockName = (flash2, build) => (flash2.stock_versions || []).find((v) => v.endsWith(`.${build}`)) || build;
function stockVersion(progmem) {
  let app2 = progmem.subarray(APP_SIG[0] - FLASH_BASE2, Math.min(progmem.length, APP_END - FLASH_BASE2)), m = /909E\.[0-9A-Za-z]{2,4}\.EARSAB\.\d{3}/.exec(latin(app2));
  return m ? m[0] : null;
}
var READ = /^read_addr\(0x[0-9a-f]{8}\)$/, WRITE = /^write_addr\(0x([0-9a-f]{8}),0x[0-9a-f]{8}\)$/, NUM = "(0[xX][0-9A-Fa-f]+|\\d+)", READ_REPLY = new RegExp(`read_addr\\(\\s*${NUM}\\s*\\)\\s*=\\s*${NUM}\\s*;`, "g"), WRITE_REPLY = new RegExp(`write_addr\\(\\s*${NUM}\\s*,\\s*${NUM}\\s*\\)\\s*;`, "g"), latin = (b) => {
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}, hex8 = (n) => (n >>> 0).toString(16).padStart(8, "0"), writable = (a, { window: window2, hijack }) => a === hijack || a >= window2[0] && a + 4 <= window2[0] + window2[1], SRAM = [65536, 360448], STUB_RUN = [196608, 229376], TABLE = [402655296, 402655328];
function stubTarget(build) {
  let window2 = build?.window || STUB_WINDOW, hijack = build?.hijack || HIJACK;
  if (!(window2[0] >= SRAM[0] && window2[0] + window2[1] <= SRAM[1] && (window2[0] >= STUB_RUN[1] || window2[0] + window2[1] <= STUB_RUN[0])))
    throw new UsmartError(`stub window 0x${hex8(window2[0])}+0x${window2[1].toString(16)} is outside the RAM it may use`);
  if (!(hijack >= TABLE[0] && hijack < TABLE[1] && hijack % 4 === 0)) throw new UsmartError(`hijack word 0x${hex8(hijack)} is outside the console's command table`);
  return { window: window2, hijack };
}
var Usmart = class {
  constructor(stream, { log = () => {
  }, quiet: quiet2 = 80 } = {}) {
    this.s = stream, this.log = log, this.quiet = quiet2, this.target = stubTarget(null);
  }
  // The only things this class can send: framed read_addr lines, and write_addr lines to the stub window or the
  // hijack word. Anything else is refused before the port.
  async send(line) {
    let w = WRITE.exec(line);
    if (!(READ.test(line) || w && writable(parseInt(w[1], 16), this.target))) throw new UsmartError(`refused to send ${JSON.stringify(line)}`);
    await this.s.write(new TextEncoder().encode(`${FRAME}${line}\r
`));
  }
  // Wait until a reply matching re with first number `addr` came in; returns its numbers, or null after `timeout`
  async reply(re, addr, timeout) {
    let until = Date.now() + timeout;
    for (; Date.now() < until; ) {
      let text2 = latin(this.s.buf);
      if (text2.endsWith(`
`)) {
        for (let m of text2.matchAll(re))
          if (Number(m[1]) === addr) return [Number(m[1]) >>> 0, Number(m[2]) >>> 0];
      }
      await sleep(1);
    }
    return null;
  }
  // One read_addr: the 32-bit value, or null when no matching reply came in time
  async readWord(addr, timeout = 1e3) {
    this.s.clear(), await this.send(`read_addr(0x${hex8(addr)})`);
    let r = await this.reply(READ_REPLY, addr, timeout);
    return r ? r[1] : null;
  }
  // One write_addr: true once the radio echoed the address and the value, false when it did not. A write to a fixed
  // address can be sent again.
  async writeWord(addr, value, timeout = 1e3) {
    this.s.clear(), await this.send(`write_addr(0x${hex8(addr)},0x${hex8(value)})`);
    let r = await this.reply(WRITE_REPLY, addr, timeout);
    if (!r) return !1;
    let n = this.s.buf.length, last = Date.now(), until = Date.now() + 400;
    for (; Date.now() < until && Date.now() - last < this.quiet; )
      this.s.buf.length !== n && (n = this.s.buf.length, last = Date.now()), await sleep(2);
    return r[1] === value >>> 0;
  }
  async retry(what, addr, fn, tries, signal) {
    for (let i = 0; i < tries; i++) {
      if (signal?.aborted) throw new UsmartError("stopped");
      let v = await fn(1e3 + i * 500);
      if (v !== null && v !== !1) return v;
      await sleep(100);
    }
    throw new UsmartError(`the console did not answer the ${what} of 0x${hex8(addr)} after ${tries} tries`);
  }
  readWordRetry(addr, tries = 6, signal) {
    return this.retry("read", addr, (t2) => this.readWord(addr, t2), tries, signal);
  }
  writeWordRetry(addr, value, tries = 6, signal) {
    return this.retry("write", addr, (t2) => this.writeWord(addr, value, t2), tries, signal);
  }
  // Is a radio with the stock firmware on the cable? true when the console answers a read of the application's
  // first word
  async probe(timeout = 1500) {
    return await this.readWord(APP_SIG[0], timeout) !== null;
  }
  // `n` words from `addr` as text (one char per byte)
  async readText(addr, n, signal) {
    let bytes = new Uint8Array(4 * n);
    for (let i = 0; i < n; i++) new DataView(bytes.buffer).setUint32(4 * i, await this.readWordRetry(addr + 4 * i, 6, signal), !0);
    return latin(bytes);
  }
  // Which stock build runs (a BUILDS entry), or null for one this page does not know (its RAM may differ)
  async build(signal) {
    for (let b of BUILDS)
      if ((await this.readText(b.at, 4, signal)).includes(`EARSAB.${b.name}`)) return b;
    return null;
  }
  // The version string as the running build filled it in ("909E.DBB.EARSAB.018"), from its RAM copy: the text up to
  // its terminator
  async version(build, signal) {
    return (await this.readText(build.ram, VERSION_WORDS, signal)).split("\0")[0];
  }
  // On a build this page doesn't know: the version string's RAM copy, found by reading the RAM around the known
  // builds' copies word by word until `pattern` (the radio's variant_pattern) matches and the string ends. The
  // string ("909E.DBB.EARSAB.018"), or null
  async findVersion(pattern, signal) {
    if (!pattern) return null;
    let re = new RegExp(pattern), text2 = "";
    for (let a = VERSION_SCAN[0]; a < VERSION_SCAN[1]; a += 4) {
      text2 += await this.readText(a, 1, signal);
      let m = re.exec(text2);
      if (!m) continue;
      let end = text2.indexOf("\0", m.index);
      if (end < 0) continue;
      let start = Math.max(text2.lastIndexOf("\0", m.index) + 1, 0);
      return text2.slice(start, end);
    }
    return null;
  }
  // Write the universal stub into the window, read every word back, then point the hijack word at it and send one
  // more frame, which starts it. The console stops answering from then on: the stub owns the cable.
  // onProgress(phase, done, total), phase "write" | "check" | "start". untried: a build whose stub load is not
  // proven; the hijack word must then hold a code address in the application, as in every known build, or nothing
  // is written
  // build: the BUILDS entry (its window and hijack word), or null for the proven builds' own
  async loadStub(image, { onProgress = () => {
  }, signal, untried = !1, build = null } = {}) {
    this.target = stubTarget(build);
    let { window: [load, size], hijack } = this.target;
    univFits(image, load, [load, size]);
    let pad = new Uint8Array(Math.ceil(image.length / 4) * 4);
    pad.set(image);
    let words = Array.from({ length: pad.length / 4 }, (_, i) => new DataView(pad.buffer).getUint32(4 * i, !0)), sig = await this.readWordRetry(APP_SIG[0], 6, signal);
    if (sig !== APP_SIG[1]) throw new UsmartError(`the application does not start as the original firmware does (0x${hex8(sig)})`);
    if (untried) {
      let fn = await this.readWordRetry(hijack, 6, signal);
      if (!(fn >= APP_SIG[0] && fn < APP_END)) throw new UsmartError(`the console's command table is not where the known builds keep it (0x${hex8(hijack)} reads 0x${hex8(fn)})`);
    }
    for (let i = 0; i < words.length; i++)
      await this.writeWordRetry(load + 4 * i, words[i], 6, signal), (i % 16 === 15 || i === words.length - 1) && onProgress("write", i + 1, words.length);
    for (let i = 0; i < words.length; i++) {
      let v = await this.readWordRetry(load + 4 * i, 6, signal);
      if (v !== words[i]) throw new UsmartError(`RAM 0x${hex8(load + 4 * i)} reads 0x${hex8(v)} instead of 0x${hex8(words[i])}`);
      (i % 16 === 15 || i === words.length - 1) && onProgress("check", i + 1, words.length);
    }
    onProgress("start", 0, 1), this.log(`stub written to 0x${hex8(load)} and checked (${words.length} words); starting it`), await this.writeWord(hijack, load) || this.log("no echo for the hijack word; starting anyway"), this.s.clear(), await this.send(`read_addr(0x${hex8(APP_SIG[0])})`), onProgress("start", 1, 1);
  }
};

// flasher/iap.js
var IapError = class extends Error {
}, latin2 = (b) => {
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}, hex82 = (n) => (n >>> 0).toString(16).padStart(8, "0"), APP_ENTRY = [128, 192, 32, 112], headBytes = (fs) => fs.head.match(/../g).map((x) => parseInt(x, 16)), PAGE = 2048, APP_MAX = 1048576, ERASE_FROM = 49152;
function iapPlan(image, pad = 255) {
  if (!image.length || image.length > APP_MAX) throw new IapError(`the image is ${image.length} bytes; it must be 1 to ${APP_MAX}`);
  let n = Math.floor(image.length / PAGE), pages = [], sum = 0;
  for (let i = 0; i <= n; i++) {
    let p = new Uint8Array(PAGE).fill(pad);
    p.set(image.subarray(i * PAGE, (i + 1) * PAGE));
    for (let b of p) sum = sum + b >>> 0;
    pages.push(p);
  }
  return { n, pages, sum };
}
var readPacket = (addr, pages) => concat(new TextEncoder().encode("Flash Read "), be32(addr), be32(pages)), erasePacket = (n) => concat(new TextEncoder().encode("Erase      "), be32(0), be32(n));
function checkInstallImage(image, firstStage) {
  let { size } = firstStage, head = headBytes(firstStage);
  if (image.length <= size) throw new IapError("this file holds only the first stage; the install image is the first stage and the application");
  if (!head.every((b, i) => image[i] === b)) throw new IapError(`this is not an install image for this radio (it does not start with the first stage's ${firstStage.head.toUpperCase()})`);
  if (!APP_ENTRY.every((b, i) => image[size + i] === b)) throw new IapError("the application after the first stage does not start with RadioFoundry's reset handler");
}
function checkRestoreImage(image, firstStage) {
  if (image.length <= firstStage.size || !headBytes(firstStage).every((b, i) => image[i] === b))
    throw new IapError("the backup's application area does not start with an application the loader would start");
}
function trimTail(data) {
  let end = data.length;
  for (; end > PAGE && data[end - 1] === 255; ) end--;
  return data.subarray(0, Math.min(data.length, end + 3 & -4));
}
var isBanner = (t2) => t2.includes("IAPReady"), Iap = class {
  // firstStage: the board's flash.first_stage, which every image the loader takes starts with
  // protect: the board's protected regions (board.toml [[flash.protect]]); a write whose erase reaches one is refused
  constructor(stream, { log = () => {
  }, firstStage = null, protect = [] } = {}) {
    this.s = stream, this.log = log, this.firstStage = firstStage, this.protect = protect || [];
  }
  text() {
    return latin2(this.s.buf);
  }
  // Everything received until done(text) holds and `quiet` ms pass with nothing more, or `timeout` ms in all
  async until(done, timeout, quiet2 = 150) {
    let t0 = Date.now(), last = Date.now(), n = this.s.buf.length;
    for (; ; ) {
      let now = Date.now();
      if (this.s.buf.length !== n)
        n = this.s.buf.length, last = now;
      else if (done(this.text()) && now - last > quiet2 || now - t0 > timeout) return this.text();
      await sleep(2);
    }
  }
  // Is the loader's update mode on the cable now (a radio whose application is missing or incomplete stays in it at
  // every power-on)? Asks for one page of a read, which changes nothing, and never sends Erase. Returns {version} when
  // the loader answers (version is null when only the banner or the checksum was seen), else null.
  // The stock application answers the same request as the vendor programming software's identify: "Read_2M_" with no
  // loader version, then its version string as it filled it in at boot (hardware-db25d.md 7). That returns
  // {version: null, stock: text}, the reply as text, which still changes nothing; the application then shows
  // "Flash Read" and waits for the read to go on until it is switched off and on.
  async probe(timeout = 1500) {
    this.s.clear(), await this.s.write(readPacket(0, 1));
    let loader = /Read_\w+_V\d+\.\d+[A-Z]?|ChecksumR|IAPReady/, stock = /Read_\w+_\0/, seen = (t2) => loader.test(t2) || stock.test(t2), text2 = await this.until(seen, timeout);
    if (!seen(text2)) return null;
    if (this.s.clear(), !loader.test(text2)) return { version: null, stock: text2 };
    let v = /Read_\w+_V\d+\.\d+[A-Z]?/.exec(text2);
    return { version: v ? v[0] : null };
  }
  // Listen for the banner the loader prints when it starts in update mode
  async waitBanner(timeout, { signal } = {}) {
    this.s.clear();
    let until = Date.now() + timeout;
    for (; Date.now() < until; ) {
      if (signal?.aborted) throw new IapError("stopped");
      if (isBanner(this.text())) {
        await this.until(() => !1, 400), this.s.clear();
        return;
      }
      this.s.buf.length > 4096 && this.s.take(this.s.buf.length - 64), await sleep(20);
    }
    throw new IapError("the radio did not report update mode");
  }
  // The factory route waits for a loader the same way whatever its protocol (bfloader.js listen): here, its banner
  listen(timeout, opts) {
    return this.waitBanner(timeout, opts);
  }
  // Erase and write `image`. onPage(i, total). Returns the checksum the radio reported (it matches ours or this throws).
  // restore: the image is a backup's application area (checkRestoreImage), not an install image
  async write(image, { onPage = () => {
  }, onPhase = () => {
  }, signal, eraseTimeout = 6e4, pageTimeout = 1e4, restore = !1 } = {}) {
    if (!this.firstStage) throw new IapError("this radio has no first stage: the loader would not start the image");
    (restore ? checkRestoreImage : checkInstallImage)(image, this.firstStage);
    let { n, pages, sum } = iapPlan(image);
    try {
      check(this.protect, "progmem", ERASE_FROM, ERASE_FROM + pages.length * PAGE, "let the loader erase");
    } catch (e) {
      throw new IapError(e.message);
    }
    if (onPhase("erase"), this.s.clear(), await this.s.write(erasePacket(n)), !(await this.until((t2) => t2.includes("ok"), eraseTimeout)).includes("ok")) throw new IapError("the radio did not confirm the erase. The application area may be erased: enter update mode again and repeat the install");
    onPhase("write");
    let sent = 0, reply = "";
    for (let i = 0; i < pages.length; i++) {
      if (signal?.aborted) throw new IapError("stopped");
      this.s.clear(), await this.s.write(pages[i]);
      for (let b of pages[i]) sent = sent + b >>> 0;
      let last = i === pages.length - 1;
      if (reply = await this.until(
        last ? (t2) => /ChecksumI[\s\S]{4}/.test(t2) : (t2) => (t2.includes("Write") || t2.includes("d")) && !t2.includes("ok"),
        pageTimeout,
        50
      ), onPage(i + 1, pages.length), last) break;
      if (!(reply.includes("Write") || reply.includes("d")) || reply.includes("ok"))
        throw new IapError(`page ${i}: unexpected reply, stopped. Enter update mode again and repeat the install`);
    }
    let k = reply.indexOf("ChecksumI");
    if (k < 0 || reply.length < k + 13) throw new IapError("the radio did not report a checksum after the last page");
    let theirs = (reply.charCodeAt(k + 9) << 24 | reply.charCodeAt(k + 10) << 16 | reply.charCodeAt(k + 11) << 8 | reply.charCodeAt(k + 12)) >>> 0;
    if (theirs !== sent) throw new IapError(`the radio's checksum 0x${hex82(theirs)} does not match the file's 0x${hex82(sent)}: install again`);
    if (sent !== sum) throw new IapError("internal checksum error");
    return theirs;
  }
};

// flasher/variant.js
function versionText(radio, text2) {
  if (!radio?.variant_pattern || !text2) return null;
  let m = new RegExp(radio.variant_pattern).exec(text2);
  if (!m) return null;
  let printable = (c) => c >= " " && c <= "~", a = m.index, b = m.index + m[0].length;
  for (; a > 0 && b - a < 48 && printable(text2[a - 1]); ) a--;
  for (; b < text2.length && b - a < 48 && printable(text2[b]); ) b++;
  return text2.slice(a, b).trim();
}
function variantCode(radio, text2) {
  if (!radio?.variant_pattern || !text2) return null;
  let m = new RegExp(radio.variant_pattern).exec(text2);
  return m ? m[1] : null;
}
function verdict(radio, code, boardId2, options = {}) {
  let v = (radio?.variants || []).find((x) => x.code === code) || null;
  if (!v || !v.runs) return { kind: "unsupported", variant: v, code };
  if (v.runs.board !== boardId2) return { kind: "other_board", variant: v, code, board: v.runs.board };
  let defaults = Object.fromEntries((radio.flash?.build_options || []).map((o) => [o.name, o.values[0].id])), need = Object.entries(v.runs.options || {}).filter(([n, val]) => (options[n] ?? defaults[n]) !== val);
  return need.length ? { kind: "options", variant: v, code, need: Object.fromEntries(need) } : { kind: v.level === "supported" ? "ok" : "dev", variant: v, code };
}
var writable2 = (vd) => vd.kind === "ok" || vd.kind === "dev";
function groups(radio) {
  let vs = radio?.variants || [];
  return {
    supported: vs.filter((v) => v.runs && v.level === "supported"),
    dev: vs.filter((v) => v.runs && v.level !== "supported"),
    none: vs.filter((v) => !v.runs)
  };
}

// problemreport.js
var KINDS = /* @__PURE__ */ new Set(["stock", "backup", "readout"]), TRAIL_MAX = 200, LINE_MAX = 300, ERROR_MAX = 4e3, MESSAGE_MAX = 2e3, CONTACT_MAX = 254, REFUSED = { 400: "empty", 404: "report-gone", 409: "too-many", 410: "too-late", 413: "too-large", 415: "wrong-type", 422: "bad-kind", 429: "rate", 507: "store-full" }, cut = (s, n) => s == null ? void 0 : String(s).slice(0, n);
function reportBody(meta, { message = "", contact = "", result = "failed" } = {}) {
  let body = {
    result,
    tool: meta.tool || "web",
    tool_version: cut(meta.tool_version, 40),
    board: cut(meta.board, 32),
    task: cut(meta.task, 16),
    step: cut(meta.step, 40),
    flash_id: meta.flash_id || void 0,
    decisions: meta.decisions || void 0,
    trail: (meta.trail || []).slice(-TRAIL_MAX).map((l) => String(l).slice(0, LINE_MAX)),
    error: cut(meta.error, ERROR_MAX),
    adapter: meta.adapter || void 0,
    message: cut(message.trim(), MESSAGE_MAX) || void 0,
    contact: cut(contact.trim(), CONTACT_MAX) || void 0
  };
  for (let k of Object.keys(body)) (body[k] === void 0 || body[k] === "") && delete body[k];
  return body;
}
var contactOk = (s) => !s.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
async function detail(r) {
  try {
    let j = await r.json();
    return typeof j.detail == "string" ? j.detail : `HTTP ${r.status}`;
  } catch {
    return `HTTP ${r.status}`;
  }
}
async function sendProblemReport({ api, body, files = [], fetchFn = globalThis.fetch }) {
  let r = await fetchFn(new URL("reports", api), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (r.status !== 201 && r.status !== 200) throw new Error(await detail(r));
  let j = null;
  try {
    j = await r.json();
  } catch {
  }
  if (!j?.id || !j.token) throw new Error(`the report was sent but the answer had no report ID (HTTP ${r.status})`);
  let out = { id: j.id, sent: [], refused: [] };
  for (let f of files) {
    if (!KINDS.has(f.kind)) {
      out.refused.push({ name: f.name, why: "bad-kind", detail: f.kind });
      continue;
    }
    let data;
    try {
      data = f.data();
    } catch (e) {
      out.refused.push({ name: f.name, why: "unreadable", detail: String(e?.message || e) });
      continue;
    }
    let q2 = new URLSearchParams({ kind: f.kind, name: String(f.name).slice(0, 200), token: j.token });
    try {
      let fr = await fetchFn(new URL(`reports/${j.id}/files?${q2}`, api), { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: data });
      fr.ok ? out.sent.push(f.name) : out.refused.push({ name: f.name, why: REFUSED[fr.status] || "failed", detail: await detail(fr) });
    } catch (e) {
      out.refused.push({ name: f.name, why: "network", detail: String(e?.message || e) });
    }
  }
  return out;
}
async function practiceFetch(url, { body } = {}) {
  let reply = (status, j) => ({ status, ok: status < 300, json: async () => j });
  return String(url).includes("/files") ? body?.length ? reply(201, { name: "practice", len: body.length }) : reply(400, { detail: "empty" }) : reply(201, { id: "practice", token: "practice", upload_until: "", max_files: 3, file_max_bytes: 0, max_bytes: 0 });
}

// report.js
var SENTRY_JS = "https://browser.sentry-cdn.com/10.75.3/bundle.min.js", SENTRY_SRI = "sha384-jS9CKUOSAB+VN9i8uqR3dDKFThyW/VFLVW7VU8FJIEA6hwAy3aY71i329xbTIxaN", REPORTING = typeof location > "u" || new URLSearchParams(location.search).get("reporting") !== "0", reportingActive = () => !!sentry, attachmentsFn = () => [], sentry = null, site = {}, backend = null, adapterNow = null;
async function initReporting({ tool, context: context2, attachments, backend: be }) {
  attachments && (attachmentsFn = attachments), be && (backend = be), configure({ tool, context: context2 }), addEventListener("error", (ev) => error("uncaught", ev.error || new Error(ev.message || "script error"))), addEventListener("unhandledrejection", (ev) => error("unhandled", ev.reason));
  try {
    site = await (await fetch(`${ROOT}data/site.json`)).json();
  } catch (e) {
    note("site.json not loaded", String(e?.message || e));
  }
  configure({ version: site.version || site.git || "" }), note(`${tool} opened`, { version: site.version, git: site.git }), REPORTING && site.reports?.sentry_dsn && await startSentry(site.reports.sentry_dsn, tool).catch((e) => note("error reporting off", String(e?.message || e)));
}
function loadScript(src, integrity) {
  return new Promise((resolve, reject) => {
    let s = h("script", { src, integrity, crossorigin: "anonymous" });
    s.onload = resolve, s.onerror = () => reject(new Error(`could not load ${src}`)), document.head.append(s);
  });
}
function scrubDeep(x) {
  if (typeof x == "string") return scrub(x);
  if (typeof x == "number") {
    let t2 = scrub(String(x));
    return t2 === String(x) ? x : t2;
  }
  return Array.isArray(x) ? x.map(scrubDeep) : x && typeof x == "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v == "number" && SIZE_KEYS.has(k) ? v : scrubDeep(v)])) : x;
}
function scrubEvent(ev) {
  let s = (x) => typeof x == "string" ? scrub(x) : x;
  ev.message && (ev.message = s(ev.message));
  for (let v of ev.exception?.values || []) v.value = s(v.value);
  return ev.request?.url && (ev.request.url = ev.request.url.split("?")[0]), ev.contexts?.rfoundry && (ev.contexts.rfoundry = scrubDeep(ev.contexts.rfoundry)), ev.user = void 0, ev;
}
function captureOptions(rec, e, context2) {
  let key2 = typeof e?.key == "string" ? e.key : null;
  return {
    tags: { stage: rec.stage, ...rec.code ? { code: String(rec.code) } : {}, ...key2 ? { msg_key: key2 } : {} },
    ...key2 ? { fingerprint: ["msg_key", key2] } : {},
    contexts: { rfoundry: { ...context2, ...rec.params ? { params: rec.params } : {} } }
  };
}
async function startSentry(dsn, tool) {
  await loadScript(SENTRY_JS, SENTRY_SRI);
  let S3 = globalThis.Sentry;
  S3.init({
    dsn,
    release: site.git ? `rfoundry-site@${site.git}` : void 0,
    environment: location.hostname,
    sendDefaultPii: !1,
    defaultIntegrations: !1,
    // no console, click or fetch breadcrumbs: only what diag.error hands over
    normalizeDepth: 6,
    // the context's params and trail are nested deeper than the default 3 keeps
    beforeSend: (ev, hint) => hint?.attachments?.length ? ev : scrubEvent(ev)
  }), S3.setTag("tool", tool), S3.setTag("web_serial", "serial" in navigator), S3.setTag("web_usb", "usb" in navigator), adapterNow && S3.setTag("adapter_chip", adapterNow.chip || "none"), sentry = S3, S3.getClient?.()?.on?.("afterSendEvent", (ev, res) => {
    let code = res?.statusCode;
    code >= 200 && code < 300 || undelivered(ev?.event_id);
  }), setSink((rec, e) => {
    if (rec.expected) return;
    let err = e instanceof Error ? e : new Error(rec.message);
    rec.eventId = sentry.captureException(err, captureOptions(rec, e, { ...context(), ...adapterNow ? { adapter: adapterNow } : {}, trail: trail(40) }));
  }), note("error reporting on");
}
function setAdapter(a) {
  adapterNow = a || null, sentry?.setTag("adapter_chip", adapterNow?.chip || "none");
}
var stamp = () => (/* @__PURE__ */ new Date()).toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
async function bundle(description, picked) {
  let rep = report(description), files = [{ name: "report.json", data: JSON.stringify(rep, null, 1) }];
  for (let a of picked)
    try {
      files.push({ name: a.name, data: a.data() });
    } catch (e) {
      rep.attachmentErrors = [...rep.attachmentErrors || [], `${a.name}: ${e?.message || e}`], files[0].data = JSON.stringify(rep, null, 1);
    }
  return { rep, files };
}
function reportButton({ quiet: quiet2 = !0 } = {}) {
  return button(t("report.button"), () => reportDialog(), { quiet: quiet2 });
}
function helpLinks() {
  let link = (href, icon, text2) => h(
    "a",
    { href, target: "_blank", rel: "noopener", class: "help-link" },
    h("span", { class: `icon icon-${icon}`, "aria-hidden": "true" }),
    text2
  ), links = [
    site.community && link(site.community, "facebook", t("report.community")),
    site.repo && link(`${site.repo}/issues/new/choose`, "github", t("report.issue"))
  ].filter(Boolean);
  return links.length ? h("span", { class: "help-links" }, t("report.help_lead"), " ", ...links) : null;
}
function reportLine() {
  return h("p", { class: "report-line small" }, t("report.lead"), " ", reportButton(), helpLinks());
}
var shown = /* @__PURE__ */ new Map(), refused = /* @__PURE__ */ new Set();
function undelivered(id) {
  if (!id) return;
  refused.add(id);
  let el = shown.get(id);
  el?.isConnected && el.replaceWith(reportLine());
}
function reportedLine(rec = currentError()) {
  if (rec?.expected) return null;
  if (!sentry || !rec?.eventId || refused.has(rec.eventId)) return reportLine();
  let text2 = h("textarea", { rows: 2, maxlength: 1e3, class: "report-text", placeholder: t("report.reported_hint") }), status = h("span", { class: "small", "aria-live": "polite" }), send = button(t("report.reported_send"), async () => {
    let message = text2.value.trim();
    if (!message) return text2.focus();
    send.disabled = !0;
    try {
      let payload = { message: scrub(message), associatedEventId: rec.eventId };
      if (sentry.captureFeedback ? sentry.captureFeedback(payload) : sentry.captureMessage(`Details: ${payload.message.slice(0, 200)}`, { level: "info", tags: { details_for: rec.eventId } }), !await sentry.flush(8e3)) throw new Error("not delivered in 8 s");
      status.textContent = t("report.reported_thanks"), text2.disabled = !0;
    } catch (e) {
      note("details not sent", String(e?.message || e)), status.textContent = t("report.send_failed"), send.disabled = !1;
    }
  }), el = h(
    "div",
    { class: "report-reported small" },
    h("p", {}, t("report.reported", { id: String(rec.eventId).slice(0, 8) })),
    text2,
    h("p", { class: "report-line" }, send, status, reportButton(), helpLinks())
  );
  return shown.set(rec.eventId, el), el;
}
function errorNotice(text2, { next: next2 = null, retry = null, rec = currentError() } = {}) {
  stopBars();
  let el = h(
    "div",
    { class: "notice bad" },
    h("p", {}, text2),
    next2 ? h("p", {}, next2) : null,
    retry ? h("p", { class: "actions" }, button(t("report.try_again"), () => {
      el.remove(), retry();
    }, { primary: !0 })) : null,
    reportedLine(rec)
  );
  return el;
}
var kb = (n) => n >= 1048576 ? `${num(n / 1048576, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} MB` : `${num(Math.max(1, Math.round(n / 1024)))} KB`;
function reportDialog() {
  let text2 = h("textarea", { rows: 4, class: "report-text", placeholder: t("report.describe_hint") }), boxes = attachmentsFn().map((a) => {
    let box = h("input", { type: "checkbox", checked: !!a.checked }), size = a.size ? ` (${kb(a.size)})` : "";
    return { a, box, el: h("label", { class: "report-check" }, box, " ", a.label, size) };
  }), email = backend ? h("input", { type: "email", class: "report-email", maxlength: 254, autocomplete: "email", placeholder: t("report.email_hint") }) : null, result = h("div", { "aria-live": "polite" }), picked = () => boxes.filter((b) => b.box.checked).map((b) => b.a), d = h("dialog", { class: "confirm report-dialog", "aria-labelledby": "report-title" }), save = button(t("report.download"), async () => {
    let { files } = await bundle(text2.value, picked());
    download(`rfoundry-bug-report-${report().tool || "web"}-${stamp()}.zip`, await zip(files), "application/zip"), result.replaceChildren(h("p", { class: "notice ok" }, t("report.downloaded")));
  }, { primary: !sentry && !backend }), toBackend = async () => {
    if (!contactOk(email.value))
      return result.replaceChildren(h("p", { class: "notice bad" }, t("report.email_bad"))), email.focus();
    send.disabled = !0, result.replaceChildren(h("p", { class: "muted" }, t("report.sending")));
    try {
      let meta = { ...backend.meta(), trail: trail(200).map((l) => scrub(l)) }, body = reportBody(meta, { message: text2.value, contact: email.value, result: meta.result || "failed" }), r = await sendProblemReport({ api: backend.api, body, files: picked(), ...backend.practice?.() ? { fetchFn: practiceFetch } : {} });
      note("problem report sent", { id: r.id, files: r.sent.length, refused: r.refused.map((x) => x.why) }), result.replaceChildren(h(
        "div",
        { class: "notice ok" },
        h("p", {}, t("report.sent_backend", { id: r.id })),
        r.refused.length ? h("ul", {}, r.refused.map((x) => h("li", {}, t("report.file_refused", { name: x.name, why: t(`report.refused.${x.why}`) })))) : null
      ));
    } catch (e) {
      note("problem report not sent", String(e?.message || e)), result.replaceChildren(h("p", { class: "notice bad" }, t("report.send_failed_backend", { error: String(e?.message || e) }))), send.disabled = !1;
    }
  }, toSentry = async () => {
    send.disabled = !0;
    try {
      let { rep, files } = await bundle(text2.value, picked()), id = sentry.withScope((scope) => {
        for (let f of files) scope.addAttachment({ filename: f.name, data: f.data });
        scope.setTag("user_report", "yes"), scope.setContext("rfoundry", rep.context);
        let last = rep.errors.at(-1);
        return sentry.captureMessage(`Bug report: ${(text2.value || last?.message || "no description").slice(0, 120)}`, "error");
      });
      await sentry.flush(8e3), result.replaceChildren(h("p", { class: "notice ok" }, t("report.sent", { id: String(id).slice(0, 8) })));
    } catch (e) {
      note("report not sent", String(e?.message || e)), result.replaceChildren(h("p", { class: "notice bad" }, t("report.send_failed"))), send.disabled = !1;
    }
  }, send = backend || sentry ? button(t("report.send"), backend ? toBackend : toSentry, { primary: !0 }) : null;
  return d.append(...[
    // append() would write a null as "null"
    h("h2", { id: "report-title" }, t("report.title")),
    h("p", {}, t(backend ? "report.text_backend" : sentry ? "report.text_send" : "report.text")),
    h("label", { class: "report-label" }, backend ? t("report.describe_optional") : t("report.describe"), text2),
    email ? h("label", { class: "report-label" }, t("report.email"), email) : null,
    email ? h("p", { class: "small muted" }, t("report.optional_note")) : null,
    ...boxes.map((b) => b.el),
    boxes.length ? h("p", { class: "small muted" }, t(backend ? "report.attach_note_files" : "report.attach_note")) : null,
    backend ? h("p", { class: "small muted" }, t("report.kept")) : null,
    result,
    h("div", { class: "confirm-actions" }, button(t("report.close"), () => d.close()), save, send)
  ].filter(Boolean)), d.addEventListener("close", () => d.remove()), document.body.append(d), d.showModal(), text2.focus(), d;
}

// flasher/iapui.js
var LISTEN_MS = 18e4, TEXTS = {
  iap: { careful: "flash.iap.careful_text", ok: "flash.iap.ok", restored: "flash.iap.restored", written: "flash.c7.write.verified" },
  baofeng: { careful: "flash.factory.careful_restart", ok: "flash.factory.ok", restored: "flash.factory.restored", written: "flash.factory.written" }
}, ERASES_ALL = /* @__PURE__ */ new Set(["baofeng"]);
function factoryInstallImage(c, boardId2, image, decision2) {
  if (!decision2 || decision2.mode === "keep")
    throw new CodecError("the codec slot can't be kept through the factory update mode: select a file to take the codec from", "internal");
  return trimTail(target(c, boardId2, image, decision2.mode === "write" ? decision2.slot : null)[1]);
}
var WORD_RATE = 14;
function noCodecNotice(skipped) {
  return h(
    "div",
    { class: "notice bad" },
    h("p", {}, h("b", {}, t("flash.c7.codec.none_title"))),
    h("p", {}, t(skipped ? "flash.c7.codec.none_text_skipped" : "flash.c7.codec.none_text_missing")),
    h("p", { class: "small" }, t("flash.c7.codec.none_go_back"))
  );
}
function variantVerdict(state, boardId2) {
  let v = state.variant;
  return v?.code ? verdict(state.radio, v.code, boardId2, state.buildOptions || {}) : null;
}
function variantWarning(vd) {
  return vd?.kind === "dev" ? h(
    "div",
    { class: "notice prerelease", role: "note" },
    h("p", {}, h("strong", {}, t("flash.variant.dev_title", { variant: `${vd.code} (${vd.variant.name})` })), " ", vd.variant.notice)
  ) : null;
}
function variantNote(vd) {
  if (!vd || writable2(vd)) return variantWarning(vd);
  let what = vd.variant?.name ? `${vd.code} (${vd.variant.name})` : vd.code;
  return notice(t("flash.variant.backup_only", { variant: what }), "info");
}
function makeStockRoutes(host) {
  let { S: S3, ctx: ctx2, C: C2, boardId: boardId2, session: session2, busy: busy2, loader: makeLoader, fill: fill2, stubImage, cableBanner: cableBanner2 = () => null } = host, protocol = () => S3().radio.flash.update_mode, radioName2 = (id) => S3().data?.radios?.find((r) => r.flash.board === id)?.name || id;
  function seen(version, via, code = variantCode(S3().radio, version)) {
    if (!code) return null;
    S3().variant = { version, code, via };
    let vd = variantVerdict(S3(), boardId2());
    return note("radio variant", { version: version || null, code, via, verdict: vd.kind }), vd;
  }
  let blocks = (vd) => !!vd && !writable2(vd) && S3().task !== "backup";
  function variantStop(vd) {
    let what = vd.variant?.name ? `${vd.code} (${vd.variant.name})` : vd.code, text2 = vd.kind === "other_board" ? t("flash.variant.other_board", { variant: what, radio: radioName2(vd.board) }) : vd.kind === "options" ? t("flash.variant.options", { variant: what, options: Object.entries(vd.need).map(([n, v]) => `${n} ${v}`).join(", ") }) : t("flash.variant.unsupported", { variant: what, radio: S3().radio.name });
    return h("div", {}, notice(text2, "bad"), h("p", {}, t("flash.variant.nothing_written")), howToCheck(), reportLine());
  }
  function howToCheck(open2 = !1) {
    let radio = S3().radio;
    if (!radio.variants?.length) return null;
    let g = groups(radio), line = (key2, vs) => vs.length ? h("li", {}, t(key2, { codes: vs.map((v) => `${v.code} (${v.name})`).join(", ") })) : null;
    return h(
      "details",
      { class: "small", open: open2 || null },
      h("summary", {}, t("flash.variant.how_title")),
      h("p", {}, radio.variant_check),
      h("ul", {}, line("flash.variant.list_supported", g.supported), line("flash.variant.list_dev", g.dev), line("flash.variant.list_none", g.none))
    );
  }
  function variantPicker(onChange) {
    let radio = S3().radio, out = h("div"), say = h("div"), choices = [...radio.variants.map((v) => ({ code: v.code, label: `${v.code}: ${v.name}` })), { code: null, label: t("flash.variant.pick_unknown") }], buttons = choices.map((ch) => h(
      "button",
      { class: "choice", type: "button", "aria-pressed": "false", onclick: () => pick(ch) },
      h("strong", {}, ch.label)
    ));
    function pick(ch) {
      if (buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(choices[i] === ch))), ch.code === null)
        return S3().variant = { version: null, code: null, via: "unknown" }, note("radio variant", { code: null, via: "unknown" }), fill2(say, notice(t("flash.variant.unknown_risk"), "info")), onChange(!0);
      let vd = seen(null, "user", ch.code);
      fill2(say, writable2(vd) ? variantWarning(vd) : variantStop(vd)), onChange(writable2(vd));
    }
    return out.append(
      h("p", {}, h("b", {}, t("flash.variant.pick_title"))),
      h("p", {}, radio.variant_check),
      h("div", { class: "choice-grid" }, buttons),
      say
    ), onChange(!1), out;
  }
  function noBackup({ show, act, onUpdateMode, onAgain }, version, vd, { tryAnyway = null, failed = null } = {}) {
    let versions = BUILDS.filter((b) => b.stub).map((b) => `${stockName(S3().radio.flash, b.name)} (${b.date})`).join(" or ");
    show(
      { led: "off", screen: "on" },
      h("p", { class: "c7-big" }, h("b", {}, t("flash.usmart.found"))),
      version ? h("dl", { class: "kv-list" }, h("dt", {}, t("flash.usmart.version")), h("dd", {}, version)) : null,
      variantNote(vd),
      failed ? notice(t("flash.variant.try_failed"), "info") : notice(t(tryAnyway ? "flash.variant.no_backup_known" : "flash.variant.no_backup"), "info"),
      failed ? h("details", { class: "small" }, h("summary", {}, t("flash.problem.details")), h("pre", { class: "log" }, failed)) : null,
      h(
        "ol",
        { class: "steps" },
        tryAnyway ? h("li", {}, h("b", {}, t("flash.variant.try_title")), " ", t("flash.variant.try")) : null,
        h("li", {}, h("b", {}, t("flash.variant.update_first_title")), " ", t("flash.variant.update_first", { versions })),
        onUpdateMode ? h("li", {}, h("b", {}, t("flash.variant.direct_title")), " ", t("flash.variant.direct")) : null
      ),
      howToCheck(),
      reportLine()
    ), act(
      tryAnyway ? button(t("flash.variant.try_go"), tryAnyway, { primary: !0 }) : null,
      onUpdateMode ? button(t("flash.variant.direct_go"), onUpdateMode, { primary: !tryAnyway, quiet: !!tryAnyway }) : null,
      button(t("flash.iap.none.again"), onAgain, { primary: !onUpdateMode && !tryAnyway, quiet: !!onUpdateMode || !!tryAnyway })
    );
  }
  function stockIdentified(parts, version) {
    let vd = seen(version, "identify");
    if (blocks(vd))
      return parts.show({ led: "off", screen: "on" }, h("dl", { class: "kv-list" }, h("dt", {}, t("flash.usmart.version")), h("dd", {}, version)), variantStop(vd)), parts.act(button(t("flash.iap.none.again"), parts.onAgain, { primary: !0 }));
    noBackup(parts, version, vd);
  }
  let withPicture2 = (steps) => {
    let pic = radioPicture(S3().radio, { keys: holdKeys(S3().radio) });
    return pic ? h("div", { class: "radio-grid" }, steps, pic) : steps;
  };
  async function stockFound({ show, act, onLoaded, onUpdateMode, onAgain }) {
    let c = session2(), con = new Usmart(c.stream, { log: (l) => c.log.add(l), quiet: S3().fakeC7 ? 2 : 80 });
    show(
      { led: "off", screen: "on" },
      h("p", { class: "c7-big" }, h("b", {}, t("flash.usmart.found"))),
      h("p", { class: "muted" }, t("flash.usmart.checking"))
    );
    let other = onUpdateMode && button(t("flash.iap.none.update_mode"), onUpdateMode, { quiet: !0 }), build = null, version = null;
    try {
      build = await con.build(), build && (version = await con.version(build));
    } catch (e) {
      return show({ led: "off", screen: "on" }, errorNotice(t("flash.usmart.failed", { error: ctx2.errorText(e) }))), act(button(t("flash.iap.none.again"), onAgain, { primary: !0 }), other);
    }
    if (version && !variantCode(S3().radio, version) && (version = null), !version)
      try {
        version = await con.findVersion(S3().radio.variant_pattern);
      } catch {
        version = null;
      }
    note("stock firmware", { build: build ? `${build.name} ${build.date}` : null, version: version || null, console_stub: build?.stub ? "proven" : "untried" });
    let vd = version ? seen(version, "console") : null;
    if (blocks(vd))
      return show(
        { led: "off", screen: "on" },
        version ? h("dl", { class: "kv-list" }, h("dt", {}, t("flash.usmart.version")), h("dd", {}, version)) : null,
        variantStop(vd)
      ), act(button(t("flash.iap.none.again"), onAgain, { primary: !0 }));
    let parts = { show, act, onLoaded, onUpdateMode, onAgain }, shown2 = version || build && `${build.name} (${build.date})`;
    return build?.stub ? loadOffer(parts, con, version || stockName(S3().radio.flash, build.name), vd, !1, build) : noBackup(parts, shown2, vd, { tryAnyway: () => loadOffer(parts, con, shown2, vd, !0, build || UNKNOWN_BUILD) });
  }
  async function loadOffer({ show, act, onLoaded, onUpdateMode, onAgain }, con, version, vd, untried, build) {
    let other = onUpdateMode && button(t("flash.iap.none.update_mode"), onUpdateMode, { quiet: !0 }), image = await stubImage(), words = Math.ceil(image.length / 4), prog = progressBar(), status = h("div");
    prog.el.hidden = !0, show(
      { led: "off", screen: "on" },
      h("p", { class: "c7-big" }, h("b", {}, t("flash.usmart.found"))),
      version ? h("dl", { class: "kv-list" }, h("dt", {}, t("flash.usmart.version")), h("dd", {}, version)) : null,
      variantNote(vd),
      untried ? notice(t("flash.variant.try_note"), "info") : null,
      h("p", {}, t("flash.usmart.lead", { min: Math.ceil(2 * words / WORD_RATE / 60) })),
      h("p", { class: "small muted" }, t("flash.usmart.note")),
      prog.el,
      status
    );
    let ac = new AbortController(), go = button(t("flash.usmart.go"), async () => {
      go.disabled = !0, prog.el.hidden = !1, fill2(status), await busy2(!0), act(button(t("flash.usmart.stop"), () => ac.abort(), { quiet: !0 }));
      let t0 = performance.now(), sent = 0;
      try {
        session2().stockUntried = untried ? { version: version || null } : null, await con.loadStub(image, { signal: ac.signal, untried, build, onProgress: (phase, d, n) => {
          if (phase === "start") return prog.set(d, n, t("flash.usmart.starting"));
          sent = (phase === "write" ? 0 : n) + d;
          let rate = sent / Math.max(1, (performance.now() - t0) / 1e3), left = Math.max(1, Math.round((2 * n - sent) / Math.max(rate, 1) / 60));
          prog.set(sent, 2 * n, t(phase === "write" ? "flash.usmart.writing" : "flash.usmart.verifying", { min: left }));
        } }), await busy2(!1), await onLoaded();
      } catch (e) {
        await busy2(!1);
        let stopped = e.message === "stopped";
        if (untried && !stopped)
          return note("untried stock build: stub load failed", { version: version || null, error: ctx2.errorText(e) }), noBackup({ show, act, onUpdateMode, onAgain }, version, vd, { failed: ctx2.errorText(e) });
        fill2(
          status,
          stopped ? notice(t("flash.usmart.stopped"), "info") : errorNotice(t("flash.usmart.failed", { error: ctx2.errorText(e) })),
          stopped ? null : h("p", {}, t("flash.usmart.retry_how"))
        ), act(button(t("flash.iap.none.again"), onAgain, { primary: !0 }), other);
      }
    }, { primary: !0 });
    act(go, other);
  }
  function stubSilent({ show, act, onAgain, onUpdateMode }, error2) {
    let untried = session2().stockUntried;
    untried && note("untried stock build: the stub did not answer", { version: untried.version, error: error2 }), show(
      { led: "off", screen: "any", knob: "cycle" },
      untried ? notice(t("flash.variant.try_silent"), "info") : errorNotice(t("flash.usmart.no_stub", { error: error2 })),
      h("ol", { class: "steps c7-big" }, h("li", {}, t("flash.usmart.no_stub_off")), h("li", {}, t("flash.usmart.no_stub_on")))
    ), act(button(t("flash.iap.none.again"), onAgain, { primary: !0 }), onUpdateMode && button(t("flash.iap.none.update_mode"), onUpdateMode, { quiet: !0 }));
  }
  function nothing({ show, act, onUpdateMode, onPowerOn, onAgain }) {
    show(
      { led: "off", screen: "any" },
      notice(t("flash.iap.none.lead"), "info"),
      h("ul", {}, h("li", {}, t("flash.iap.none.on")), h("li", {}, t("flash.iap.none.cable")), h("li", {}, t("flash.iap.none.stock"))),
      h("p", { class: "small muted" }, t("flash.iap.none.rfoundry")),
      howToCheck()
    ), act(
      button(t("flash.iap.none.again"), onAgain, { primary: !0 }),
      onUpdateMode && button(t("flash.iap.none.update_mode"), onUpdateMode),
      button(t("flash.iap.none.power_on"), onPowerOn, { quiet: !0 })
    );
  }
  function alreadyUpdateMode({ show, act, onUpdateMode, onAgain }, version) {
    show(
      { led: "off", screen: "on" },
      h("p", { class: "c7-big" }, h("b", {}, t("flash.iap.um.found"))),
      version ? h("dl", { class: "kv-list" }, h("dt", {}, t("flash.iap.um.loader")), h("dd", {}, version)) : null,
      h("p", {}, t("flash.iap.um.text")),
      h("p", { class: "small muted" }, t("flash.iap.um.safe")),
      S3().radio.variants?.length ? h("p", { class: "small" }, t("flash.variant.not_read")) : null,
      howToCheck()
    ), act(onUpdateMode ? button(t("flash.iap.um.go"), onUpdateMode, { primary: !0 }) : button(t("flash.iap.none.again"), onAgain, { primary: !0 }));
  }
  function iapWriteView() {
    let fw = S3().firmware, d = session2().decision, image;
    try {
      image = factoryInstallImage(C2(), boardId2(), fw.image, d);
    } catch (e) {
      return panel(t("flash.write.title"), errorNotice(ctx2.errorText(e)));
    }
    let what = d.mode === "keep" ? t("flash.c7.codec.keep") : d.mode === "none" ? t("flash.c7.codec.none") : t(`flash.c7.codec.from_${d.source}`, { name: d.name || "", tag: String(d.tag ?? "").padStart(3, "0") }), vd = variantVerdict(S3(), boardId2());
    if (vd && !writable2(vd)) return panel(t("flash.c7.write.title"), variantStop(vd));
    let gate = vd || S3().variant || !S3().radio.variants?.length ? null : (go) => variantPicker((ok) => {
      go.disabled = !ok;
    }), allowed = () => {
      let now = variantVerdict(S3(), boardId2());
      return now ? writable2(now) : !!S3().variant || !S3().radio.variants?.length;
    };
    return iapPanel({
      title: t("flash.c7.write.title"),
      image,
      restore: !1,
      gate,
      allowed,
      notices: d.mode === "none" ? [noCodecNotice(!0)] : [],
      confirm: d.mode === "none" ? () => confirmNoCodec(() => {
        S3().c7none = !1, S3().step--, ctx2.render();
      }) : null,
      rows: [[t("flash.c7.write.firmware"), `${fw.source} (${Math.round(fw.image.length / 1024)} KB)`], [t("flash.c7.write.codec"), what]],
      report: {
        task: "install",
        source: fw.origin || "",
        radio: boardId2(),
        firmware: String(fw.manifest.version || ""),
        variant: fw.variant || fw.manifest.variant || (fw.manifest.dev_build ? "dev" : ""),
        features: fw.manifest.features || "",
        build: fw.build || null
      },
      done: t(TEXTS[protocol()].ok),
      name: `rfoundry_${boardId2()}.bin`,
      onDone: () => ctx2.next()
    });
  }
  function iapRestoreView(progmem, vendor, onDone) {
    let image;
    try {
      let model = bootloaderModel(C2(), progmem);
      if (model && model !== boardId2()) throw new CodecError("this backup is of another radio model", "internal");
      image = restoreTarget(C2(), progmem)[1], ERASES_ALL.has(protocol()) && (image = trimTail(image));
    } catch (e) {
      return panel(t("flash.c7.restore.title"), errorNotice(ctx2.errorText(e)));
    }
    return iapPanel({
      title: t("flash.c7.restore.title"),
      image,
      restore: !0,
      rows: [],
      lead: vendor ? t("flash.iap.restore_lead_vendor", { file: vendor }) : null,
      report: { task: "restore", source: vendor ? "stock" : "c7000-progmem", radio: boardId2(), firmware: S3().bundle?.meta.firmware_now?.kind || "" },
      done: t(TEXTS[protocol()].restored),
      name: vendor || "restore.bin",
      onDone
    });
  }
  function iapPanel({ title, rows, image, restore, report: report2, done, onDone, name, lead = null, gate = null, allowed = () => !0, notices = [], confirm = null }) {
    let c = session2(), prog = progressBar(), status = h("div"), steps = S3().radio.flash.bootloader || [], go = button(t(restore ? "flash.iap.restore_go" : "flash.iap.go"), async () => {
      (!confirm || await confirm()) && run();
    }, { primary: !0 }), box = panel(
      title,
      cableBanner2(),
      // a CH340 cable: the warning here too (programming through update mode)
      rows.length ? h("dl", { class: "kv-list" }, ...rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])) : null,
      gate ? gate(go) : null,
      ...notices,
      h("p", {}, lead || t(restore ? "flash.iap.restore_lead" : "flash.iap.lead")),
      withPicture2(h("ol", { class: "steps c7-big" }, h("li", {}, t(restore ? "flash.iap.restore_step_go" : "flash.iap.step_go")), ...steps.map((x) => h("li", {}, x)))),
      simKeys(),
      h("div", { class: "notice" }, h("p", {}, h("b", {}, t("flash.c7.write.careful"))), h("p", {}, t(TEXTS[protocol()].careful))),
      prog.el,
      status,
      h("details", { class: "small" }, h("summary", {}, t("flash.c7.log")), c.log.el)
    );
    prog.el.hidden = !0, S3().forward(go);
    async function run() {
      go.disabled = !0, fill2(status, h("p", { class: "muted c7-big" }, t("flash.iap.listening"))), prog.el.hidden = !0;
      let stop = new AbortController();
      S3().forward(button(t("flash.c7.connect.cancel"), () => stop.abort(), { quiet: !0 }));
      let left = () => S3().c7 !== c || !box.isConnected, writing = !1, watch = setInterval(() => {
        !writing && left() && stop.abort();
      }, 250), started = ctx2.flashStarted(report2);
      try {
        let loader = c.loader?.ready && c.loader.s === c.stream ? c.loader : c.loader = makeLoader(c);
        if (c.iapReady ? c.iapReady = !1 : loader.ready || await loader.listen(LISTEN_MS, { signal: stop.signal }), left()) throw new Error("stopped");
        if (!allowed()) throw new Error(t("flash.variant.nothing_written"));
        writing = !0, await busy2(!0), fill2(status, h("p", { class: "muted c7-big" }, t("flash.iap.erasing"))), prog.el.hidden = !1, await loader.write(image, {
          signal: stop.signal,
          restore,
          name,
          onPhase: (p) => fill2(status, h("p", { class: "muted c7-big" }, t(p === "erase" ? "flash.iap.erasing" : "flash.iap.writing"))),
          onPage: (i, n) => {
            i > 0 && ctx2.flashMark(started, "first_byte"), prog.set(i, n, t("flash.iap.page", { done: i, total: n }));
          }
        }), ctx2.flashMark(started, "last_byte"), prog.set(1, 1, t(TEXTS[protocol()].written)), ctx2.flashFinished(started), c.resetAt = Date.now(), await busy2(!1), fill2(status, notice(done, "ok")), await sleep(800), left() || onDone();
      } catch (e) {
        if (ctx2.flashFinished(started, e), await busy2(!1), left()) return;
        let stopped = e.message === "stopped";
        fill2(
          status,
          stopped ? notice(t("flash.iap.cancelled"), "info") : errorNotice(t("flash.iap.failed", { error: ctx2.errorText(e) })),
          stopped ? null : h("div", { class: "notice info" }, h("p", {}, t("flash.iap.retry_safe")), h("p", { class: "small" }, t("flash.iap.retry_how"))),
          stopped ? null : ctx2.helpLink()
        ), prog.el.hidden = !0, go.disabled = !1, S3().forward(button(t("flash.c7.write.again"), () => run(), { primary: !0 }));
      } finally {
        clearInterval(watch);
      }
    }
    return box;
  }
  function simKeys() {
    let fake = S3().fakeC7;
    return fake?.loaderId ? h(
      "div",
      { class: "actions" },
      button(t("flash.sim.c7_off"), () => fake.powerOff()),
      button(t("flash.sim.c7_keys_on"), () => fake.powerOn({ keys: !0 }), { primary: !0 })
    ) : null;
  }
  return { stockFound, stockIdentified, stubSilent, nothing, alreadyUpdateMode, iapWriteView, iapRestoreView, variantStop, variantPicker, howToCheck };
}

// flasher/bfloader.js
var BfError = class extends Error {
}, ACK = 6, NAK = 21, CRC_REQ = 67, SOH = 1, STX = 2, EOT = 4, BLOCK2 = 1024, HEADER_BLOCK = 128, STEP_TIMEOUT = 2e3, ERASE_TIMEOUT = 3e4, RETRIES = 4, xmodem = (data) => crc16(data, 0), hexs = (b) => b?.length ? [...b].map((x) => x.toString(16).toUpperCase().padStart(2, "0")).join(" ") : "nothing", text = (b) => String.fromCharCode(...b), blocksNeeded = (size) => Math.ceil(size / BLOCK2);
function headerBlock(name, size) {
  let body = [...[...String(name).split(/[\\/]/).pop()].slice(0, HEADER_BLOCK - 16).map((ch) => ch.charCodeAt(0) < 128 ? ch.charCodeAt(0) : 63), 0, ...[...String(size)].map((ch) => ch.charCodeAt(0))], out = new Uint8Array(HEADER_BLOCK);
  return out.set(body), out;
}
function dataFrame(n, chunk) {
  let data = new Uint8Array(BLOCK2);
  data.set(chunk);
  let crc = xmodem(data), out = new Uint8Array(2 + BLOCK2 + 2);
  return out[0] = n & 255, out[1] = 255 - (n & 255), out.set(data, 2), out[2 + BLOCK2] = crc >> 8, out[3 + BLOCK2] = crc & 255, out;
}
function checkImage(raw, appMax) {
  if (!raw?.length) throw new BfError("the image is empty");
  if (raw.length > appMax) throw new BfError(`the image is ${raw.length} bytes: it does not fit the application area (${appMax} bytes)`);
  let head = raw.subarray(0, 16);
  if (head.every((b) => b === 255) || head.every((b) => b === 0)) throw new BfError("the image starts with 16 blank bytes: not an application");
}
var BfLoader = class {
  // id: the string the board's loader answers at step 3 (c7000.boards.<id>.bootloader_id); appMax as checkImage's
  // appStart, protect: where the area the loader erases starts (a program flash offset) and the board's protected
  // regions; a protected region in that area refuses every write
  constructor(stream, { id, appMax, appStart = 0, protect = [], log = () => {
  }, stepTimeout = STEP_TIMEOUT, eraseTimeout = ERASE_TIMEOUT, retries = RETRIES, poll = 1e3 } = {}) {
    this.s = stream, this.id = new TextEncoder().encode(id || ""), this.appMax = appMax, this.appStart = appStart, this.protect = protect || [], this.log = log, this.stepTimeout = stepTimeout, this.eraseTimeout = eraseTimeout, this.retries = retries, this.poll = poll, this.ready = !1, this.identity = null;
  }
  // What arrived, up to n bytes, once n are there or the time is up (serial_loader read_exact)
  async readExact(n, timeout) {
    let end = Date.now() + timeout;
    for (; this.s.buf.length < n && Date.now() < end; ) await sleep(2);
    return this.s.take(n);
  }
  async exchange(step, send, want, { timeout = this.stepTimeout, what = "" } = {}) {
    send && await this.s.write(Uint8Array.from(send));
    let got = await this.readExact(want.length, timeout);
    if (!(got.length === want.length && got.every((b, i) => b === want[i])))
      throw got.length ? new BfError(`step ${step}${what}: the radio answered ${hexs(got)}, expected ${hexs(want)}`) : new BfError(`step ${step}${what}: no answer within ${Math.round(timeout / 1e3)} s. Is the radio in its update mode? Switch it off and on again with the keys held, and check the cable is pushed fully into the radio`);
  }
  // Steps 2 and 3, after step 1 was acknowledged: the loader's ID must be this board's
  async identify() {
    await this.exchange(2, [77, 0, 0, 0, 1], [77, 1, this.id.length]);
    let got = await this.readExactAfter([ACK], this.id.length);
    if (got.length === this.id.length && got.every((b, i) => b === this.id[i]))
      return this.ready = !0, this.identity = { id: text(this.id) };
    throw got.length ? new BfError(`step 3 (model): the radio's loader is ${JSON.stringify(text(got))}, not ${text(this.id)}: this is another radio`) : new BfError(`step 3 (model): no answer within ${Math.round(this.stepTimeout / 1e3)} s`);
  }
  async readExactAfter(send, n) {
    return await this.s.write(Uint8Array.from(send)), this.readExact(n, this.stepTimeout);
  }
  // Steps 1-3 as serial_loader's handshake: step 1 a few times (the radio may still be starting), and an answer other
  // than the acknowledgement means the radio runs its firmware, not the loader
  async hello() {
    if (this.ready) return this.identity;
    this.s.clear();
    for (let attempt = 0; attempt < 3; attempt++) {
      await this.s.write(Uint8Array.of(82));
      let got = await this.readExact(1, this.stepTimeout);
      if (got.length === 1 && got[0] === ACK) return this.identify();
      if (got.length) throw new BfError(`step 1: the radio answered ${hexs(got)}, expected 06. If the screen is on, the radio runs its firmware, not its update mode`);
    }
    throw new BfError("step 1: no answer. Is the radio in its update mode?");
  }
  // Listen for update mode while the user switches the radio on with the keys held: step 1 again and again until the
  // loader acknowledges, then steps 2 and 3. Anything else that answers (the boot ROM's greeting, a firmware) is
  // passed over. Nothing in the radio changes before step 7's erase.
  async listen(timeout, { signal } = {}) {
    if (this.ready) return this.identity;
    let until = Date.now() + timeout, other = !1;
    for (; Date.now() < until; ) {
      if (signal?.aborted) throw new BfError("stopped");
      this.s.clear(), await this.s.write(Uint8Array.of(82));
      let got = await this.readExact(1, this.poll);
      if (got.length === 1 && got[0] === ACK) return this.identify();
      got.length && !other && (other = !0, this.log(`something answers that is not the update mode (${hexs(got)}); listening on`));
    }
    throw new BfError("the radio did not report update mode");
  }
  // Is the loader on the cable now? Steps 1-3 for a short time; null when nothing answers as the loader does. A loader
  // found waits for step 4 from this instance
  async probe(timeout = 1500) {
    try {
      return await this.listen(timeout);
    } catch (e) {
      if (e instanceof BfError && /did not report/.test(e.message)) return null;
      throw e;
    }
  }
  // Steps 4-9: the erase, every block, the end. onPage(i, total); onPhase("erase" | "write"). The loader acknowledges
  // each block by its CRC; there is no checksum over the whole image to compare. Returns the blocks written.
  async write(raw, { name = "rfoundry.bin", onPage = () => {
  }, onPhase = () => {
  }, signal } = {}) {
    checkImage(raw, this.appMax);
    try {
      check(this.protect, "progmem", this.appStart, this.appStart + this.appMax, "let the loader erase");
    } catch (e) {
      throw new BfError(e.message);
    }
    if (signal?.aborted) throw new BfError("stopped");
    this.ready || await this.hello(), this.ready = !1, this.log(`   bootloader found (${text(this.id)})`), await this.exchange(4, [69, 0, 0, 0, 0], [ACK]), await this.exchange(5, [49], [CRC_REQ]), await this.exchange(6, [SOH], [CRC_REQ]), onPhase("erase");
    let blk = headerBlock(name, raw.length), crc = xmodem(blk);
    this.log("   step 7: header sent, the radio erases the application area (up to about 15 s) ...");
    let t0 = Date.now();
    await this.exchange(7, [0, 255, ...blk, crc >> 8, crc & 255], [ACK, CRC_REQ], { timeout: this.eraseTimeout, what: " (erase)" }), this.log(`   erased in ${((Date.now() - t0) / 1e3).toFixed(1)} s`), onPhase("write");
    let total = blocksNeeded(raw.length);
    for (let i = 0; i < total; i++) {
      if (signal?.aborted) throw new BfError("stopped");
      await this.sendBlock(i + 1 & 255, raw.subarray(i * BLOCK2, (i + 1) * BLOCK2)), onPage(i + 1, total);
    }
    return await this.s.write(Uint8Array.of(EOT)), await this.readExact(1, 500), this.log("   done"), total;
  }
  async sendBlock(n, chunk) {
    let frame2 = dataFrame(n, chunk), last = null;
    for (let attempt = 0; attempt < 1 + this.retries; attempt++) {
      attempt && this.log(`   block ${n}: ${last}, sending it again (${attempt} of ${this.retries})`), await this.s.write(Uint8Array.of(STX));
      let got = await this.readExact(1, this.stepTimeout);
      if (!(got.length === 1 && got[0] === CRC_REQ)) {
        last = `answered ${hexs(got)} to 02 instead of 43`, this.s.clear();
        continue;
      }
      if (await this.s.write(frame2), got = await this.readExact(1, this.stepTimeout), got.length === 1 && got[0] === ACK) return;
      last = got.length === 1 && got[0] === NAK ? "refused (NAK)" : `answered ${hexs(got)}`, this.s.clear();
    }
    throw new BfError(`step 8, block ${n}: ${last} after ${1 + this.retries} tries. The application area is erased now: the radio won't start until an installation completes. Enter update mode again and repeat it`);
  }
};

// flasher/trail.js
function filePicked(picked, got) {
  let m = got?.match;
  return ["file picked", {
    name: String(picked.name || "").slice(0, 80),
    size: picked.size,
    sha: String(picked.sha256 || "").slice(0, 12),
    id: logId(got || {}),
    match: m?.kind || null,
    board: m?.board || null,
    known: got?.info?.known || m?.known || null,
    problem: got?.problem?.problem || null,
    why: String(got?.why || m?.why || "").slice(0, 120) || null
  }];
}
function decision(d, { err = null, stock = !1, saved = null } = {}) {
  return ["codec decision", d ? { mode: d.mode, source: d.source || "stock", why: d.why || null, risk: d.risk || null } : { mode: null, why: err, stock, saved }];
}
var key = (source) => ["key", { source }];
function planSummary(p) {
  let n = (ss) => ss.map((s) => s.index).join(",") || "-";
  return `${p.mode}: erase ${n(p.erase)}; write ${p.writes.map((s) => `${s.sector.index}${s.content ? `:${s.content}` : ""}`).join(",") || "-"}; keep ${n(p.kept)}; ${p.totalBlocks} blocks`;
}
var plan = (p, prof = null) => [`write plan ${planSummary(p)}${prof ? `; codec ${prof.name}` : ""}`, void 0], verify2 = (p, good) => ["verify", { git: p.git, codec: p.codec || null, good }], c7Check = (want, extra) => ["cable radio check", { ...want, ...extra }];
function c7Decision(d, analysis, fileCodec) {
  return ["cable radio codec decision", d ? { mode: d.mode, source: d.source || null, name: d.name || null, tag: d.tag ?? null } : { mode: null, firmware: analysis?.firmware || null, notRead: !!analysis?.notRead, file: !!fileCodec }];
}

// flasher/c7000ui.js
var CH340 = 6790, ROM_WAIT = 18e4, BOOT_MS = 9e3, ctx = null, S = () => ctx.S, C = () => ctx.fb().c7000, boardId = () => S().radio.flash.board, store = (what) => `c7000-${what}-${boardId()}`, routes = null, flash = () => S().radio.flash, dataMem = () => C().boards[boardId()].data_flash === !1 ? "nand" : "q128", calLayout = () => C().boards[boardId()].calibration || null, hasCal = () => !!calLayout(), CONSOLES = { usmart: Usmart }, stockRadio = () => !!CONSOLES[flash().stock_console], LOADERS = {
  iap: { stuck: !0, make: (c) => new Iap(c.stream, {
    log: (l) => c.log.add(l),
    firstStage: flash().first_stage,
    protect: C().boards[boardId()].protect
  }) },
  baofeng: { stuck: !1, make: (c) => new BfLoader(c.stream, {
    log: (l) => c.log.add(l),
    id: C().boards[boardId()].bootloader_id,
    appMax: C().app_end - C().app_start,
    appStart: C().app_start,
    protect: C().boards[boardId()].protect
  }) }
}, updateMode = () => !!LOADERS[flash().update_mode], requireFullBackup = () => flash().experimental === !0;
function completeBackup(c, board, programBytes, dataBytes) {
  return c.model === board && c.backupSaved === !0 && programBytes > 0 && dataBytes > 0 && c.progmem?.length === programBytes && c.q128?.length === dataBytes;
}
var fullBackupSaved = (c) => completeBackup(c, boardId(), progSize(), dataSize()), stuckMode = () => !!LOADERS[flash().update_mode]?.stuck, iap = (c) => LOADERS[flash().update_mode].make(c), progSize = () => totalSize(C(), boardId()), viaIap = () => session().how === "iap", noScreen = () => hasNoScreen(S().radio), screenNow = () => ({ rfoundry: "loader", usmart: "any" })[session().how] || "off";
function init(context2) {
  ctx = context2, routes = makeStockRoutes({
    S,
    ctx,
    C,
    boardId,
    session,
    busy,
    loader: iap,
    fill: (el, ...p) => fill(el, ...p),
    stubImage: boardStub,
    cableBanner: () => cableBanner()
  });
}
function factoryRoute(radio, fb2) {
  let kind = LOADERS[radio?.flash.update_mode];
  if (!kind) return null;
  let file = (fb2.c7000?.profiles || []).some((p) => p.board === radio.flash.board && p.stock_file);
  return { protocol: radio.flash.update_mode, stuck: kind.stuck, needs: file ? "file" : "backup" };
}
var isC7000 = (radio, fb2) => radio?.flash.backend === "c7000-stub" && !!fb2.c7000?.boards[radio.flash.board], images = null;
async function stubs() {
  return images || (images = stubImages(await ctx.stubJson())), images;
}
var ledFor = (c, board) => c.boards[board]?.stub_board?.led || c.led, stubFor = (c, board, image) => univForBoard(image, ledFor(c, board)), boardLed = () => ledFor(C(), boardId()), boardStub = async () => stubFor(C(), boardId(), (await stubs()).image), wake = null, leaving = (e) => {
  e.preventDefault(), e.returnValue = "";
};
async function busy(on) {
  if (on) {
    window.addEventListener("beforeunload", leaving);
    try {
      wake = await navigator.wakeLock?.request("screen");
    } catch {
    }
  } else {
    window.removeEventListener("beforeunload", leaving);
    try {
      await wake?.release();
    } catch {
    }
    wake = null;
  }
}
function session() {
  return S().c7 ||= {
    stream: null,
    stub: null,
    how: null,
    rfoundry: null,
    progmem: null,
    q128: null,
    slot: null,
    analysis: null,
    decision: null,
    fileCodec: null,
    backupSaved: !1,
    rate: null,
    log: logBox()
  };
}
async function dropC7() {
  let c = S().c7;
  if (!c) return;
  c.stub = null;
  let stream = c.stream;
  if (stream && (c.stream = null, c.stopSizing = !0, c.size = null, !S().fakeC7))
    try {
      await stream.close();
    } catch {
    }
}
async function stale(c, { ask = !1 } = {}) {
  let dead = !c.stub || !!c.stream?.lost;
  return !dead && ask && (dead = !await c.stub.attach().catch(() => null)), dead && (await dropC7(), c.dropped = !0), dead;
}
async function openCable(any = !1) {
  let c = session();
  if (c.stream) return c.stream;
  if (S().fakeC7) return c.stream = S().fakeC7.stream;
  if (!serialSupported()) throw new Error(t("flash.err.no_serial"));
  let known = any ? null : await knownRadioPort(CABLES, (p) => S().board.debuglink_names.includes(p.board)), granted = any || known ? [] : await grantedPorts(CABLES), port = known?.port || (granted.length === 1 ? granted[0] : await serialApi().requestPort(any ? {} : { filters: CABLES }));
  return c.portInfo = port.getInfo(), ctx.useAdapter?.(fromSerialInfo(c.portInfo)), c.stream = known?.stream || await SerialStream.open(port), c.stream;
}
function adoptCable(stream, portInfo, probe2) {
  let c = session();
  c.stream = stream, c.portInfo = portInfo, c.rfoundry = probe2, ctx.useAdapter?.(fromSerialInfo(portInfo));
}
function cableBanner(a = S().adapter) {
  return isCh340(a) ? h(
    "div",
    { class: "notice action cable-warning" },
    h("p", {}, h("b", {}, t("flash.cable.ch340_title"))),
    h("p", {}, t("flash.cable.ch340_text"))
  ) : null;
}
var fill = (el, ...parts) => el.replaceChildren(...parts.filter(Boolean)), USB_SERIAL = /* @__PURE__ */ new Set(["FTDI", "CH340", "CP210x", "PL2303"]), mkStub = () => {
  let c = session();
  c.stub = null;
  let stub = new Stub(c.stream, { log: (l) => c.log.add(l), cable: USB_SERIAL.has(S().adapter?.chip) ? S().adapter.chip : "" });
  return stub.size.progmem = progSize(), stub.size[dataMem()] = dataMemSize(S().radio, dataMem(), MEM[dataMem()].size), stub;
};
function connectPanel(onReady, { onUpdateMode = null, restart = !1 } = {}) {
  let c = session(), radio = S().radio, top = radioTop(radio, { led: "off", screen: "any" }), body = h("div"), box = panel(t("flash.c7.connect.title", { name: radio.name }), h("div", { class: "c7-grid" }, body, top.el)), abort = null, attached = !1, gone = () => {
    box.isConnected && (attached = !0);
    let left = S().c7 !== c || typeof S().forward != "function" || attached && !box.isConnected;
    return left && abort?.abort(), left;
  }, show = (state, ...parts) => {
    gone() || (top.set(state), fill(body, cableBanner(), ...parts), S().forward(null));
  }, act = (...all) => {
    if (gone()) return;
    let btns = all.filter(Boolean);
    S().forward(btns.length > 1 ? btns : btns[0] || null);
  }, cableStep = (err = null) => {
    show(
      { led: "off", screen: "any", note: t("flash.c7.visual.cable") },
      h(
        "ol",
        { class: "steps c7-big" },
        h("li", {}, t("flash.c7.connect.step_cable")),
        h("li", {}, t("flash.c7.connect.step_choose"))
      ),
      err ? typeof err == "string" ? errorNotice(err) : notice(err.text, "bad") : null,
      h(
        "p",
        { class: "small muted" },
        t("flash.c7.connect.no_cable"),
        " ",
        h("a", { href: "#", onclick: (e) => {
          e.preventDefault(), start(!0);
        } }, t("flash.c7.connect.all_ports"))
      ),
      h("details", { class: "small" }, h("summary", {}, t("flash.c7.connect.which_port")), h("p", {}, t("flash.c7.connect.which_port_text")))
    ), act(button(t("flash.c7.connect.choose"), () => start(!1), { primary: !0 }));
  }, start = async (any) => {
    try {
      await openCable(any);
    } catch (e) {
      return e?.name === "NotFoundError" ? cableStep() : e instanceof CableError ? cableFaulty({ code: e.code }) : cableStep(ctx.errorText(e));
    }
    if (c.forceIap && toIap) {
      c.forceIap = !1;
      let um = stuckMode() && await iap(c).probe();
      return c.iapReady = !!um && !um.stock, um && note(um.stock ? "identify answered" : "update mode loader", { version: um.stock ? versionText(S().radio, um.stock) : um.version }), toIap();
    }
    await find2();
  }, cableTrouble = (stub = null) => {
    let s = c.stream;
    return s?.lost ? { code: "dropped" } : s?.fault instanceof CableError ? { code: s.fault.code } : stub?.noise ? { code: "noise", bytes: stub.noise.bytes, s: Math.max(1, Math.round(stub.noise.ms / 1e3)) } : null;
  }, cableFaulty = async (trouble, onAnyway = null) => {
    note("cable fault", trouble), onAnyway || await dropC7(), show(
      { led: "off", screen: "any", note: t("flash.c7.visual.cable") },
      h("div", { class: "notice bad" }, h("p", {}, h("b", {}, t("flash.cable.fault_title"))), h("p", {}, t(`flash.cable.${trouble.code}`, trouble))),
      h("p", {}, t("flash.cable.fix")),
      reportLine()
    ), act(
      onAnyway ? button(t("flash.cable.anyway"), onAnyway, { quiet: !0 }) : null,
      button(t("flash.c7.connect.try_again"), async () => {
        await dropC7(), start(!1);
      }, { primary: !0 })
    );
  }, failed = (otherwise) => {
    let trouble = cableTrouble();
    return trouble ? cableFaulty(trouble) : otherwise();
  }, find2 = async () => {
    show({ led: "off", screen: "any", note: t("flash.c7.visual.cable") }, h("p", { class: "muted c7-big" }, t("flash.c7.connect.looking")));
    try {
      let stub = mkStub();
      if (await stub.attach())
        return c.how = "attach", ready(t("flash.c7.connect.found_stub"), stub);
      let link = new Link(c.stream, { timeout: 1200 }), p = await probe(link);
      if (p) {
        if (c.rfoundry = p, !S().board.debuglink_names.includes(p.board))
          return cableStep({ text: t("flash.err.wrong_board", { board: p.board, name: S().board.name }) });
        let offer = await Stub.rfoundryOffer(link);
        return offer ? fromRFoundry(offer) : await restartRFoundry();
      }
      let next2 = () => stockRadio() || stuckMode() ? stockOrNothing() : powerCycle(), trouble = cableTrouble(stub);
      return trouble ? await cableFaulty(trouble, trouble.code === "noise" ? next2 : null) : await next2();
    } catch (e) {
      if (gone()) return;
      await failed(() => cableStep(ctx.errorText(e)));
    }
  }, toIap = onUpdateMode && updateMode() && (() => {
    c.how = "iap", onUpdateMode();
  }), stockOrNothing = async () => {
    let Console = CONSOLES[flash().stock_console];
    if (Console && await new Console(c.stream, { log: (l) => c.log.add(l) }).probe())
      return routes.stockFound({ show, act, onLoaded: fromStock, onAgain: () => find2(), onUpdateMode: toIap });
    c.iapReady = !1;
    let um = stuckMode() && await iap(c).probe(), version = um?.stock ? versionText(S().radio, um.stock) : null;
    if (um && note(um.stock ? "identify answered" : "update mode loader", { version: um.stock ? version : um.version }), version) return routes.stockIdentified({ show, act, onUpdateMode: toIap, onAgain: () => find2() }, version);
    if (um && !um.stock)
      return c.iapReady = !0, routes.alreadyUpdateMode({ show, act, onUpdateMode: toIap, onAgain: () => find2() }, um.version);
    routes.nothing({ show, act, onAgain: () => find2(), onPowerOn: () => powerCycle(), onUpdateMode: toIap });
  }, fromStock = async () => {
    let stub = mkStub();
    try {
      await sleep(300), await stub.drain(300), await stub.helloWithin(3e3, t("flash.usmart.no_answer"));
    } catch (e) {
      return routes.stubSilent({ show, act, onAgain: () => find2(), onUpdateMode: toIap }, ctx.errorText(e));
    }
    c.how = "usmart", await ready(t("flash.usmart.found_stub"), stub);
  }, fromRFoundry = async (offer) => {
    let prog = progressBar();
    show(
      { led: "off", screen: "rfoundry" },
      h("p", { class: "c7-big" }, h("b", {}, t("flash.c7.connect.rfoundry_found", { git: c.rfoundry.git }))),
      h("p", {}, t(noScreen() ? "flash.c7.connect.rfoundry_loading_noscreen" : "flash.c7.connect.rfoundry_loading")),
      prog.el
    );
    try {
      let stub = mkStub();
      await stub.enterFromRFoundry(await boardStub(), (d, n) => prog.set(d, n, t("flash.c7.connect.loader"))), c.how = "rfoundry", await ready(t("flash.c7.connect.found_rfoundry_stub"), stub);
    } catch (e) {
      failed(() => {
        show({ led: "off", screen: "rfoundry" }, errorNotice(t("flash.c7.connect.rfoundry_failed", { error: ctx.errorText(e) }))), act(button(t("flash.c7.connect.power_instead"), () => powerCycle(), { primary: !0 }));
      });
    }
  }, restartRFoundry = async () => {
    show(
      { led: "off", screen: "rfoundry" },
      h("p", { class: "c7-big" }, h("b", {}, t("flash.c7.connect.rfoundry_found", { git: c.rfoundry.git }))),
      h("p", {}, t("flash.c7.connect.rfoundry_restart"))
    );
    let stub = mkStub();
    await c.stream.write(new Uint8Array([67, 0])), await sleep(100), await c.stream.write(new Uint8Array([67, 6, 1]));
    try {
      let { answered } = await stub.waitForRom(5e3, { repeat: ROM_REPEAT });
      await load(stub, answered);
    } catch {
      failed(() => powerCycle(t("flash.c7.connect.rfoundry_restart_failed")));
    }
  }, simPower = ({ off = !1 } = {}) => S().fakeC7 ? h(
    "div",
    { class: "actions" },
    button(t("flash.sim.c7_off"), () => S().fakeC7.powerOff()),
    off ? null : button(t("flash.sim.c7_on"), () => S().fakeC7.powerOn(), { primary: !0 })
  ) : null, powerCycle = (why = null) => c.rfoundry ? listen(why, !0) : turnOff(why), turnOff = (why) => {
    abort?.abort(), show(
      { led: "off", screen: "off" },
      why ? notice(why, "info") : null,
      h("ol", { class: "steps c7-big" }, h("li", {}, t("flash.c7.connect.step_off"))),
      notice(t("flash.c7.connect.why_off"), "info"),
      simPower({ off: !0 }),
      slowNote()
    ), act(
      button(t("flash.c7.connect.cancel"), () => cableStep(), { quiet: !0 }),
      button(t("flash.c7.connect.is_off"), () => listen(null, !1), { primary: !0 })
    );
  }, slowNote = () => h("details", { class: "small" }, h("summary", {}, t("flash.c7.connect.slow_title")), h("p", {}, t("flash.c7.connect.slow_text"))), listen = async (why, on) => {
    abort?.abort();
    let ac = abort = new AbortController(), t0 = Date.now(), hints = h("div"), clock = h("span", { class: "muted" }), from = heardNow(), heard = () => heardSince(from), tick = setInterval(() => {
      if (ac.signal.aborted) return clearInterval(tick);
      let s = Math.round((Date.now() - t0) / 1e3), got = heard();
      clock.textContent = [t("flash.c7.connect.listening", { s }), got && s >= 5 ? t("flash.cable.heard", got) : null].filter(Boolean).join(" "), s === 25 && hints.replaceChildren(powerHints(got && !got.bytes && !got.errors ? got : null));
    }, 1e3);
    show(
      { led: "off", screen: "off", knob: on ? "cycle" : "on" },
      why ? notice(why, "info") : null,
      h(
        "ol",
        { class: "steps c7-big" },
        on ? h("li", {}, t("flash.c7.connect.step_off")) : null,
        h("li", {}, t("flash.c7.connect.step_on"))
      ),
      h("p", {}, t(noScreen() ? "flash.c7.connect.no_keys_dark" : "flash.c7.connect.no_keys")),
      simPower(),
      h("p", { class: "small" }, clock),
      hints,
      slowNote()
    ), act(button(t("flash.c7.connect.cancel"), () => {
      ac.abort(), clearInterval(tick), cableStep();
    }, { quiet: !0 }));
    let stub = mkStub();
    try {
      let { answered } = await stub.waitForRom(ROM_WAIT, { signal: ac.signal, repeat: ROM_REPEAT });
      if (clearInterval(tick), gone()) return;
      await load(stub, answered);
    } catch (e) {
      if (clearInterval(tick), ac.signal.aborted && e.message === "stopped") return;
      let got = heard();
      if (note("boot ROM wait ended", { why: e?.code || String(e?.message || e).slice(0, 80), ...got || {} }), e?.code === "rom-deaf" && !cableTrouble()) return cableFaulty({ code: "oneway" });
      if (e?.code === "rom-garbled" && !cableTrouble()) return cableFaulty({ code: "rom_garbled", bytes: got?.bytes ?? 0, errors: got?.errors ?? 0 });
      failed(() => romFailed(got, notice(t(e?.code === "rom-booted" ? "flash.c7.connect.rom_booted" : "flash.c7.connect.no_rom"), "bad"), reportLine()));
    }
  }, heardNow = () => typeof c.stream?.received == "number" ? { bytes: c.stream.received, errors: c.stream.lineErrors || 0 } : null, heardSince = (from) => {
    let now = from && heardNow();
    return now ? { bytes: now.bytes - from.bytes, errors: now.errors - from.errors } : null;
  }, romFailed = (got, ...parts) => {
    show({ led: "off", screen: "off" }, ...parts, powerHints(got), factoryWay(), ctx.manualKitLine?.(), slowNote());
    let factory = factoryButton({ primary: !0 });
    act(button(t("flash.c7.connect.try_again"), () => powerCycle(), { primary: !factory, quiet: !!factory }), factory);
  }, factoryWay = () => {
    let route = toIap && factoryRoute(S().radio, S().data.fb);
    if (!route) return null;
    let text2 = S().task === "restore" ? "flash.factory.offer_restore" : `flash.factory.offer_${route.needs}`;
    return h("div", { class: "notice action" }, h("p", {}, h("b", {}, t("flash.factory.offer_title"))), h("p", {}, t(text2)));
  }, factoryButton = (opts = {}) => toIap && button(t("flash.iap.none.update_mode"), toIap, opts), powerHints = (got = null) => {
    let ch340 = c.portInfo?.usbVendorId === CH340, cable = got ? got.bytes || got.errors ? t("flash.cable.rom_garbled", got) : t("flash.cable.rom_silent") : null;
    return h(
      "div",
      { class: "notice info" },
      h("p", {}, h("b", {}, t("flash.c7.connect.hints_title"))),
      h(
        "ul",
        {},
        cable ? h("li", {}, h("b", {}, cable)) : null,
        h("li", {}, t("flash.c7.connect.hint_order")),
        h("li", {}, t("flash.c7.connect.hint_plug")),
        h("li", {}, t("flash.c7.connect.hint_battery")),
        ch340 ? h("li", {}, t("flash.c7.connect.hint_ch340")) : null
      )
    );
  }, load = async (stub, answered = !1) => {
    let prog = progressBar();
    show({ led: "off", screen: "off" }, h("p", { class: "c7-big" }, h("b", {}, t("flash.c7.connect.rom_found"))), prog.el);
    try {
      let st = await stubs();
      await stub.loadThroughRom(await boardStub(), st.load, (d, n) => prog.set(d, n, t("flash.c7.connect.loader")), { answered }), c.how = answered ? "rom-slow" : "rom", await ready(t("flash.c7.connect.found_rom"), stub);
    } catch (e) {
      failed(() => romFailed(null, errorNotice(t("flash.c7.connect.load_failed", { error: ctx.errorText(e) }))));
    }
  }, restarted = () => {
    show({ led: "off", screen: c.rfoundry ? "rfoundry" : "any", knob: "cycle" }, notice(t("flash.c7.restart.done"), "ok"), h("p", {}, t(noScreen() ? "flash.c7.restart.wait_noscreen" : "flash.c7.restart.wait"))), act(button(t("flash.nav.finish"), () => ctx.reset(), { primary: !0 }));
  }, restartNow = async () => {
    act(), await restartRadio(), restarted();
  }, ready = async (how, st) => {
    if (gone() || !st || !c.stream) return;
    c.stub = st;
    let screen = screenNow();
    show({ led: "wait", screen }, h("p", { class: "c7-big" }, h("b", {}, how)), h("p", { class: "muted" }, t("flash.c7.connect.checking")));
    try {
      let led = boardLed();
      if (await st.configure({ ...C().boards[boardId()].stub_board, protect: C().boards[boardId()].protect || [] }, led), await st.setupLed(led.red, led.green), c.jedec = { progmem: await st.checkId("progmem"), [dataMem()]: await st.checkId(dataMem()) }, c.model = c.rfoundry || !C().boards[boardId()].bootloader_id ? boardId() : bootloaderModel(C(), c.progmem || await st.dump("progmem", 0, C().app_start)), !c.model && requireFullBackup() && !restart)
        return show({ led: "wait", screen }, notice(t("flash.dm36.unknown_model"), "bad")), act(leaveLoaderButton());
      if (c.model && c.model !== boardId()) {
        let other = Object.values(S().data.radios).find((r) => r.flash.board === c.model);
        return show({ led: "wait", screen }, notice(t("flash.c7.connect.wrong_radio", { name: S().radio.name, other: other?.name || c.model }), "bad")), act(restart ? button(t("flash.c7.leave"), restartNow, { primary: !0 }) : leaveLoaderButton());
      }
      if (show(
        { led: "wait", screen },
        h("p", { class: "c7-big" }, h("b", {}, how)),
        h(
          "dl",
          { class: "kv-list" },
          h("dt", {}, t("flash.c7.radio")),
          h("dd", {}, c.model ? S().radio.name : t("flash.c7.radio_unconfirmed"))
        ),
        h("p", {}, t(noScreen() && c.how !== "usmart" ? "flash.c7.connect.led_rom_noscreen" : { rfoundry: "flash.c7.connect.led_rfoundry", usmart: "flash.usmart.led" }[c.how] || "flash.c7.connect.led_rom"))
      ), restart)
        return await sleep(S().fakeC7 ? 400 : 1500), gone() ? void 0 : restartNow();
      if (c.how === "attach")
        return act(
          button(t("flash.c7.connect.restart"), restartNow, { quiet: !0 }),
          button(t("flash.c7.connect.continue"), () => onReady(), { primary: !0 })
        );
      await sleep(S().fakeC7 ? 400 : 1500), onReady();
    } catch (e) {
      c.stub = null, show({ led: "wait", screen }, errorNotice(ctx.errorText(e))), act(button(t("flash.c7.connect.try_again"), () => find2(), { primary: !0 }));
    }
  };
  if (c.stream?.lost && (dropC7(), c.dropped = !0), c.stub && c.stream) {
    let st = c.stub;
    c.leaveRead?.abort(), Promise.resolve(c.readDone).then(() => quiet(c)).then(() => st.attach()).then((ok) => ok ? ready(t("flash.c7.connect.still"), st) : cableStep(), () => cableStep());
  } else c.stream ? find2() : (cableStep(c.dropped ? { text: t("flash.c7.connect.lost") } : null), c.dropped = !1);
  return box;
}
async function restartRadio() {
  try {
    await S().c7.stub.resetChip();
  } catch {
  }
  await dropC7();
}
function leaveLoaderButton(label = t("flash.c7.leave"), after = null) {
  let b = button(label, async () => {
    b.disabled = !0, await restartRadio(), after?.(), ctx.render();
  }, { primary: !0 });
  return b;
}
function restartView() {
  return connectPanel(() => {
  }, { restart: !0 });
}
function connectView() {
  return connectPanel(() => ctx.next(), { onUpdateMode: () => {
    session().analysis = { firmware: "unknown", slot: null, codec: null }, ctx.next();
  } });
}
async function readCalibration(c, prog) {
  let progress = (d, n) => prog.set(d, n, t("flash.c7.check.cal")), lay = calLayout();
  if (!lay) {
    c.calFound = !1, c.calCopies = [];
    return;
  }
  if (lay.area) {
    c.calArea = c.q128 ? c.q128.subarray(0, lay.area) : await c.stub.dump("q128", 0, lay.area, { progress });
    let at = findCalibration(c.calArea, lay);
    c.calFound = at >= 0, c.calCopies = c.calFound ? [{ file: "calibration.bin", what: "c7000-calibration", addr: at, data: c.calArea.slice(at, at + 4096) }] : [];
    return;
  }
  let sector = async (mem, addr, whole) => whole ? whole.slice(addr, addr + 4096) : await c.stub.dump(mem, addr, addr + 4096, { progress }), copies = [
    { where: "nand", file: "calibration.bin", what: "c7000-calibration-nand", ...await findNandCalibration((a) => sector("nand", a, c.q128), lay) },
    {
      where: "progmem",
      file: "calibration-program-memory.bin",
      what: "c7000-calibration-progmem",
      addr: C().progmem_base + lay.progmem,
      data: await sector("progmem", lay.progmem, c.progmem)
    }
  ], { found, missing, keep } = calibrationCopies(copies, lay.magic);
  c.calFound = found, c.calMissing = missing, c.calCopies = keep.map(({ where, ...p }) => p);
}
var calOneCopy = (c) => c.calMissing ? notice(t("flash.c7.backup.cal_one_copy", { where: t(`flash.c7.cal_where_${c.calMissing}`) }), "info") : null;
function backupOptions(want, { firstInstall = !1, full = !1, text: text2 = (k) => t(`flash.c7.backup.${k}_text`) } = {}) {
  let box = {}, times = {}, noProgmem = notice(t("flash.c7.backup.no_progmem"), "info"), showNote = () => {
    noProgmem.hidden = !!want.progmem;
  }, opt = (k, title, why, disabled = !1) => h(
    "label",
    { class: "toggle" },
    box[k] = h("input", { type: "checkbox", checked: want[k], disabled, onchange: (e) => {
      want[k] = e.target.checked, k === "q128" && box.cal && (box.cal.checked = want.cal || want.q128, box.cal.disabled = want.q128), showNote();
    } }),
    h("span", {}, h("b", {}, title), h("span", { class: "why" }, why, " ", times[k] = h("span", { "data-time": k }))),
    h("span")
  ), mb = (n) => `${n / 1048576} MB`, calSpan = calLayout()?.area || 8192, spans = { progmem: ["progmem", progSize()], cal: [dataMem(), calSpan], q128: [dataMem(), dataSize()] }, refresh = () => {
    for (let [k, el2] of Object.entries(times)) el2.textContent = readTime(...spans[k]);
  }, calInProgmem = calLayout()?.progmem !== void 0, el = h(
    "div",
    {},
    calInProgmem ? opt("progmem", t("flash.c7.check.opt_progmem_whole", { size: mb(progSize()) }), t("flash.c7.check.opt_progmem_whole_text"), firstInstall) : opt("progmem", t("flash.c7.check.opt_progmem", { size: mb(progSize()) }), text2("progmem"), firstInstall),
    hasCal() ? opt("cal", t("flash.c7.check.opt_cal"), t(calInProgmem ? "flash.c7.check.opt_cal_copies_text" : "flash.c7.check.opt_cal_text"), want.q128) : null,
    opt("q128", t("flash.c7.check.opt_q128", { size: mb(dataSize()) }), text2("q128"), full),
    noProgmem
  );
  return box.cal && (box.cal.checked = want.cal || want.q128), showNote(), refresh(), el.refresh = refresh, el;
}
var backupChoices = (firstInstall, cal) => ({ progmem: firstInstall, cal, q128: !1 }), dataSize = () => session().stub?.size?.[dataMem()] || dataMemSize(S().radio, dataMem(), MEM[dataMem()].size), estimateFor = (mem, bytes) => readSeconds(bytes, {
  sizing: session().size?.[mem],
  rate: session().rate,
  plainRate: mem === "progmem" ? flash().read_rate : null
}), secondsFor = (mem, bytes) => estimateFor(mem, bytes).seconds;
function readTime(mem, bytes) {
  let { seconds: s, least, upTo } = estimateFor(mem, bytes);
  if (upTo) return t("flash.c7.time_upto_min", { n: Math.max(1, Math.ceil(s / 60)) });
  let lo = Math.max(1, Math.round((least ?? s) / 60)), hi = Math.round(s / 60);
  return s - (least ?? s) >= 60 && lo < hi ? t("flash.c7.time_range_min", { lo, hi }) : s < 60 ? t("flash.c7.time_s", { n: Math.max(5, Math.round(s / 5) * 5) }) : t("flash.c7.time_min", { n: Math.round(s / 60) });
}
function sizeUp(c) {
  return !c.stub || viaIap() ? Promise.resolve() : (c.stopSizing = !1, c.sizing ||= (async () => {
    c.size ||= {};
    let stop = () => c.stopSizing;
    try {
      c.size.progmem ||= await blankCount(c.stub, "progmem", 0, progSize(), { stop }), stop() || (c.size[dataMem()] ||= await blankCount(c.stub, dataMem(), 0, dataSize(), { stop }));
    } catch (e) {
      c.log.add(`counting blank sectors: ${e.message}`);
    } finally {
      c.sizing = null;
    }
  })());
}
var sizedFor = (c) => S().c7 === c && !!S().radio;
async function quiet(c) {
  if (c.stopSizing = !0, await c.sizing, !c.stub) throw new StubError(t("flash.c7.write.lost"));
}
function checkView() {
  let c = session(), out = h("div", { class: "flasher" }), forward = S().forward, top = radioTop(S().radio, viaIap() ? { led: "off", screen: "any" } : { led: "wait", screen: screenNow() }), firstInstall = !c.rfoundry, full = requireFullBackup(), update = S().task === "update" && !S().updateBackup && !full, want = S().c7want ||= update ? { progmem: !1, cal: !1, q128: !1 } : backupChoices(firstInstall, hasCal());
  full && Object.assign(want, { progmem: !0, cal: !0, q128: !0 }), viaIap() && !c.analysis && (c.analysis = { firmware: "unknown", slot: null, codec: null });
  let items = {}, item = (key2, title) => items[key2] = h("li", { "data-state": "" }, h("span", {}, h("b", {}, title), h("span", { class: "small muted" }))), say = (key2, state, text2 = "") => {
    items[key2].dataset.state = state, items[key2].querySelector(".small").textContent = text2;
  }, checks = h(
    "ul",
    { class: "c7-checks" },
    item("progmem", t("flash.c7.check.progmem")),
    item("cal", t("flash.c7.check.cal")),
    item("q128", t("flash.c7.check.q128")),
    item("what", t("flash.c7.check.what")),
    item("codec", t("flash.c7.check.codec")),
    item("saved", t("flash.c7.check.saved"))
  ), prog = progressBar(), status = h("div"), options = backupOptions(want, {
    firstInstall: firstInstall || full,
    full,
    text: (k) => t(k === "q128" ? "flash.c7.check.opt_q128_text" : firstInstall ? "flash.c7.check.opt_progmem_first" : "flash.c7.check.opt_progmem_text")
  }), run = button(t("flash.c7.check.run"), () => go(), { primary: !0 }), canSkip = firstInstall && !full && !viaIap() && !!c.stub, reading = null, skipTitle = h("b"), skip = canSkip ? h(
    "div",
    { class: "notice action" },
    h("p", {}, skipTitle),
    h("p", {}, t("flash.c7.check.skip_text")),
    button(t("flash.c7.check.skip_button"), () => go({ skipFirmware: !0 }))
  ) : null, refreshSkip = () => {
    let lay = C().boards[boardId()], saved = secondsFor("progmem", progSize()) - secondsFor("progmem", lay.slot[1] - lay.slot[0]);
    skipTitle.textContent = saved < 90 ? t("flash.c7.check.skip_title_s", { n: Math.max(10, Math.round(saved / 10) * 10) }) : t("flash.c7.check.skip_title", { n: Math.round(saved / 60) });
  };
  skip && refreshSkip();
  let stopRead = canSkip ? button(t("flash.c7.check.skip_stop"), () => reading?.abort()) : null;
  stopRead && (stopRead.hidden = !0), out.append(panel(t("flash.c7.check.title"), h(
    "div",
    { class: "c7-grid" },
    h(
      "div",
      {},
      cableBanner(),
      h("p", {}, t(viaIap() ? "flash.iap.check_lead" : firstInstall ? "flash.c7.check.lead_first" : "flash.c7.check.lead_update")),
      firstInstall && !viaIap() && !S().radio.flash.stock_download ? h("div", { class: "notice action" }, h("p", {}, h("b", {}, t("flash.c7.check.only_copy"))), h("p", {}, t("flash.c7.check.only_copy_text"))) : null,
      skip,
      options,
      checks,
      prog.el,
      stopRead,
      status
    ),
    top.el
  ))), checks.hidden = prog.el.hidden = !0;
  let started = () => {
    checks.hidden = prog.el.hidden = !1, options.hidden = !0, skip && (skip.hidden = !0);
  };
  forward(run), update && !c.analysis ? (c.autoRead || setTimeout(() => go(), 0), c.autoRead = !0) : c.analysis || sizeUp(c).then(() => {
    sizedFor(c) && (options.refresh(), skip && refreshSkip());
  });
  async function go({ skipFirmware = !1 } = {}) {
    if (c.reading) return;
    if (!viaIap() && await stale(c))
      return S().step--, ctx.render();
    c.reading = !0;
    let left = c.leaveRead = new AbortController(), ended;
    c.readDone = new Promise((r) => {
      ended = r;
    }), run.disabled = !0, note(...c7Check(want, { skipFirmware, firstInstall, how: c.how || null, rate: c.rate ? Math.round(c.rate) : null })), started(), await busy(!0), top.set({ led: "busy", screen: screenNow() });
    let lay = C().boards[boardId()], last = [0, 1], bar = (label) => (d, n) => {
      last = [d, n], prog.set(d, n, label);
    }, retrying = (fails, max) => prog.set(last[0], last[1], t("flash.c7.check.retrying", { n: fails, max }));
    try {
      await quiet(c);
      let st = c.stub, t0 = performance.now();
      if (want.progmem && !skipFirmware) {
        say("progmem", "run", t("flash.c7.check.reading")), reading = canSkip ? new AbortController() : null, reading && left.signal.addEventListener("abort", () => reading?.abort(), { once: !0 }), stopRead && (stopRead.hidden = !1);
        try {
          c.progmem = await st.dump("progmem", 0, progSize(), { signal: reading?.signal || left.signal, onRetry: retrying, progress: (d, n, s) => {
            bar(t("flash.c7.check.progmem"))(d, n), c.rate = s.wire / Math.max(0.5, (performance.now() - t0) / 1e3);
          } });
        } catch (e) {
          if (!reading?.signal.aborted || left.signal.aborted) throw e;
          skipFirmware = !0, note("firmware read stopped for the stock file"), c.progmem = null, await st.drain();
        } finally {
          reading = null, stopRead && (stopRead.hidden = !0);
        }
      }
      c.progmem ? (c.slot = c.progmem.subarray(lay.slot[0], lay.slot[1]), await ctx.noteReadout(c.progmem), say("progmem", "ok", t("flash.c7.check.progmem_done", { sha: (await sha256(c.progmem)).slice(0, 12) }))) : (say("progmem", "run", t("flash.c7.check.reading_slot")), c.slot = await st.dump("progmem", lay.slot[0], lay.slot[1], { signal: left.signal, onRetry: retrying, progress: bar(t("flash.c7.check.slot")) }), say("progmem", "skip", t(skipFirmware ? "flash.c7.check.progmem_stock" : "flash.c7.check.progmem_skipped"))), want.q128 ? (say("q128", "run", t("flash.c7.check.reading")), t0 = performance.now(), c.q128 = await st.dump(dataMem(), 0, dataSize(), { signal: left.signal, onRetry: retrying, progress: bar(t("flash.c7.check.q128")) }), c.nandEcc = st.ecc, say("q128", "ok", t("flash.c7.check.q128_done", { sha: (await sha256(c.q128)).slice(0, 12) }))) : say("q128", "skip", t("flash.c7.check.q128_skipped")), want.cal || want.q128 ? (say("cal", "run", t("flash.c7.check.reading")), await readCalibration(c, prog), say("cal", c.calFound ? "ok" : "bad", c.calFound ? c.calMissing ? t("flash.c7.check.cal_one_copy", { where: t(`flash.c7.cal_where_${c.calMissing}`) }) : t("flash.c7.check.cal_done") : t("flash.c7.check.cal_missing"))) : say("cal", "skip", t("flash.c7.check.q128_skipped")), prog.set(1, 1, t("flash.c7.check.done")), top.set({ led: "wait", screen: screenNow() });
      let slotInfo = await parseSlot(C(), boardId(), c.slot);
      c.analysis = c.progmem ? await analyze(c.progmem, C(), boardId()) : { firmware: c.rfoundry ? "rfoundry" : "unknown", notRead: !c.rfoundry, slot: slotInfo, codec: null };
      let fw = c.analysis.firmware;
      if (say("what", c.analysis.notRead ? "skip" : fw === "unknown" ? "bad" : "ok", c.rfoundry ? t("flash.c7.check.is_rfoundry", { git: c.rfoundry.git }) : fwName(c)), slotInfo && (c.slotBytes = c.slot.slice(0, slotInfo.length), await putBlob(store("slot"), c.slotBytes)), c.progmem) {
        let factoryCopy = firstInstall && (boardId() !== "dm36" || !!c.analysis.codec), kept = await putBlob(store(factoryCopy ? "progmem-before-rfoundry" : "progmem"), c.progmem);
        c.analysis.codec && await putBlob(store("slot"), slotBytes(C(), boardId(), c.analysis.codec)), await saveBundle(), say("saved", "ok", t(kept ? "flash.c7.check.saved_both" : "flash.c7.check.saved_download", { name: c.backupName }));
      } else c.q128 || c.analysis.notRead && c.calCopies ? (await saveBundle(), say("saved", "ok", t("flash.c7.check.saved_as", { name: c.backupName }))) : say("saved", c.slotBytes ? "ok" : "skip", c.slotBytes ? t("flash.c7.check.saved_slot") : "");
      await decideView();
    } catch (e) {
      if (left.signal.aborted) return;
      say("progmem", items.progmem.dataset.state === "run" ? "bad" : items.progmem.dataset.state), fill(status, errorNotice(t("flash.c7.check.failed", { error: ctx.errorText(e) })), retryHelp()), viaIap() || await stale(c, { ask: !0 }), run.disabled = !1;
    } finally {
      c.reading = !1, c.leaveRead = null, await busy(!1), ended();
    }
  }
  async function decideView() {
    let saved = await getBlob(store("slot")), slotInFlash = c.slotBytes && await parseSlot(C(), boardId(), c.slotBytes) ? c.slotBytes : null, movedSlot = slotInFlash ? null : await upgradeSlot(C(), boardId(), c.slot) || (saved ? await upgradeSlot(C(), boardId(), saved) : null);
    c.decision = await decide(C(), boardId(), {
      slotInFlash,
      movedSlot,
      savedSlot: saved,
      flashCodec: c.analysis.codec,
      fileCodec: c.fileCodec,
      allowNone: S().c7none
    });
    let d = c.decision;
    note(...c7Decision(d, c.analysis, c.fileCodec));
    let text2 = d ? d.mode === "keep" ? t("flash.c7.codec.keep") : d.mode === "none" ? t("flash.c7.codec.none") : t(`flash.c7.codec.from_${d.source}`, { name: d.name || "", tag: String(d.tag ?? "").padStart(3, "0") }) : t("flash.c7.codec.missing"), waiting = !d && c.analysis.notRead;
    say("codec", d ? d.mode === "none" ? "bad" : "ok" : waiting ? "skip" : "bad", waiting ? t("flash.c7.codec.from_stock_next") : text2);
    let makePick = () => filePicker(t("flash.c7.codec.pick"), ".bin,.zip", async (f) => {
      let opened = null;
      try {
        S().vendorPick = { picked: { name: f.name, size: f.data.length, sha256: await sha256(f.data) }, opened: null, problem: null }, opened = await openVendorFile(f.name, f.data, ctx.fb(), boardId()), S().vendorPick.opened = opened, S().picked = { name: f.name, data: f.data }, note(...filePicked(S().vendorPick.picked, opened.best || { problem: pickProblem(opened, boardId()), why: whyNot(opened) }));
        let got = opened.best?.match;
        if (got?.kind !== "codec") {
          let lines = describe2(opened, ctx.fb(), boardId());
          fill(
            status,
            ctx.problemNotice(pickProblem(opened, boardId()), { offer: analysisCandidate(opened, ctx.fb(), boardId()) }),
            h("details", { class: "small" }, h("summary", {}, t("flash.codec.stock_report")), h("ul", {}, lines.map((l) => h("li", {}, l)))),
            action()
          );
          return;
        }
        c.fileCodec = got.codec, S().vendorPick.decision = { mode: "write", source: "file" }, await decideView();
      } catch (e) {
        c.fileCodec = null;
        let used = opened?.best;
        fill(status, ctx.failureNotice(e, used ? { name: used.path.split("/").pop(), data: used.data } : null), action());
      }
    }), dm36Recovery = boardId() === "dm36" && !d ? button(t("flash.dm36.saved_codec"), async () => {
      try {
        let dump2 = await getBlob(store("progmem-before-rfoundry")), codec = await backupCodec(dump2, C(), boardId());
        if (!codec) throw new Error(t("flash.dm36.choose_backup"));
        c.fileCodec = codec, await decideView();
      } catch (error2) {
        fill(status, notice(error2.message, "bad"), action());
      }
    }) : null, action = () => d ? null : h(
      "div",
      { class: "notice action" },
      h("strong", {}, t("flash.c7.codec.action")),
      h("p", {}, codecActionText()),
      dm36Recovery,
      makePick(),
      h("p", { class: "small" }, h("a", { href: "#", onclick: async (e) => {
        e.preventDefault(), S().c7none = !0, await decideView();
      } }, t("flash.c7.codec.without")))
    );
    fill(
      status,
      untriedOffer(c),
      action(),
      d && d.mode === "none" ? noCodecNotice(c.analysis?.notRead) : null,
      c.progmem ? h("p", { class: "small" }, h("a", { href: "#", onclick: (e) => {
        e.preventDefault(), saveBundle();
      } }, t("flash.c7.check.download_again"))) : null,
      h("details", { class: "small" }, h("summary", {}, t("flash.c7.log")), c.log.el)
    );
    let missingBackup = full && !fullBackupSaved(c);
    missingBackup && status.append(notice(t("flash.dm36.backup_required"), "bad")), forward(button(t("flash.nav.to_write"), () => ctx.next(), { primary: !0, disabled: !d || missingBackup })), update && d?.mode === "keep" && !c.autoNext && (c.autoNext = !0, ctx.next());
  }
  function codecActionText() {
    if (boardId() === "dm36") return t("flash.dm36.choose_backup");
    if (viaIap()) return t(`flash.factory.codec_${factoryRoute(S().radio, S().data.fb).needs}`);
    if (c.analysis?.notRead) return t("flash.c7.codec.action_stock");
    if (!stockRadio()) return t("flash.c7.codec.action_text");
    let file = { model: S().radio.model, codec_version: flash().codec_version || "" };
    if (!c.analysis?.otherCodec) return t("flash.usmart.codec.action_text", file);
    let v = c.progmem && stockVersion(c.progmem), version = S().variant?.version || (v ? stockName(flash(), v.slice(-3)) : t("flash.usmart.codec.version_unknown"));
    return t("flash.usmart.codec.action_other", { ...file, version });
  }
  return c.analysis && (say("progmem", c.progmem ? "ok" : "skip"), say("q128", c.q128 ? "ok" : "skip"), say("cal", c.calCopies ? c.calFound ? "ok" : "bad" : "skip"), say("what", "ok", c.rfoundry ? t("flash.c7.check.is_rfoundry", { git: c.rfoundry.git }) : fwName(c)), c.backupName && say("saved", "ok", t("flash.c7.check.saved_as", { name: c.backupName })), run.disabled = !0, started(), prog.el.hidden = !0, decideView()), out;
}
async function saveBundle() {
  let c = session(), parts = [];
  c.progmem && parts.push({ file: "program-memory.bin", what: "c7000-progmem", addr: C().progmem_base, data: c.progmem, complete: !0 }), c.q128 ? parts.push(dataMem() === "nand" ? { file: "nand.bin", what: "c7000-nand", addr: 0, data: c.q128, complete: !0 } : { file: "data-memory.bin", what: "c7000-data", addr: 0, data: c.q128, complete: !0 }) : c.calArea && parts.push({ file: "original-channels.bin", what: "c7000-data-start", addr: 0, data: c.calArea, complete: !0 });
  for (let p of c.calCopies || []) parts.push({ ...p, complete: !0 });
  if (!parts.length) return;
  let fwNow = c.rfoundry ? { kind: "rfoundry", git: c.rfoundry.git, codec: c.rfoundry.codec, features: c.rfoundry.features } : {
    kind: c.analysis?.firmware === "stock" ? "stock" : "unknown",
    version: c.analysis?.codec ? `with the ${String(c.analysis.codec.profile.tag).padStart(3, "0")} codec` : null
  }, meta = {
    radio: { board: S().radio.id, name: S().radio.name, model: S().radio.model, chip: null, jedec: c.jedec },
    firmware_now: fwNow,
    contents: parts.map((p) => p.what).join("+"),
    notes: [t(dataMem() === "nand" ? "flash.c7.bundle_note_nand" : "flash.c7.bundle_note", { progmem: `${progSize() / 1048576} MB`, data: `${dataSize() / 1048576} MB` })],
    // the NAND sectors whose ECC failed: nand.bin holds them as the chip does, uncorrected (Stub.dump)
    ...c.q128 && c.nandEcc?.length ? { nand_ecc: c.nandEcc.map((a) => `0x${a.toString(16)}`) } : {}
  }, bytes = await makeBundle(meta, parts, { git: S().data.site.git, url: location.origin });
  c.backupName = bundleName(meta), download(c.backupName, bytes, "application/zip"), S().lastBackup = { name: c.backupName, data: bytes }, c.backupSaved = !0;
}
function fwName(c) {
  return c.analysis?.notRead ? t("flash.c7.check.is_not_read") : c.how === "iap" && !c.progmem ? t("flash.iap.check_is") : stockRadio() && c.analysis.firmware === "unknown" ? t("flash.usmart.check_is_other") : t(`flash.c7.check.is_${c.analysis.firmware}`);
}
function retryHelp() {
  return h(
    "div",
    { class: "notice info" },
    h("p", {}, t(romEntry(C(), boardId()) === null ? "flash.c7.retry_safe" : "flash.c7.retry_safe_rom")),
    h("p", { class: "small" }, t("flash.c7.retry_how"))
  );
}
var startState = (c, board, addr) => addr >= c.app_start ? "" : addr === 0 && romEntry(c, board) !== null ? "todo" : "boot";
function sectorMap(c) {
  let n = c.progmem_size / c.sector, cells = Array.from({ length: n }, (_, i) => h("span", { "data-s": startState(c, boardId(), i * c.sector) })), slot0 = c.boards[boardId()].slot[0] / c.sector;
  for (let i = slot0; i < n; i++) cells[i].classList.add("slot");
  let legend = (s, label) => h("li", {}, h("span", { class: "c7-map" }, h("span", { "data-s": s })), label);
  return {
    el: h(
      "div",
      {},
      h("div", { class: "c7-map", role: "img", "aria-label": t("flash.c7.write.map_label") }, cells),
      h(
        "ul",
        { class: "c7-legend" },
        legend("boot", t(romEntry(c, boardId()) === null ? "flash.c7.write.map_boot" : "flash.c7.write.map_unused")),
        legend("same", t("flash.c7.write.map_same")),
        legend("todo", t("flash.c7.write.map_todo")),
        legend("written", t("flash.c7.write.map_written")),
        legend("", t("flash.c7.write.map_untouched")),
        h("li", {}, t("flash.c7.write.map_slot", { addr: hex(C().progmem_base + c.boards[boardId()].slot[0]) }))
      )
    ),
    set(addr, state) {
      cells[addr / c.sector].dataset.s = state;
    }
  };
}
var romEntry = (c, board) => c.boards[board]?.rom_entry ?? null;
async function bootloaderHash(stub, c, board) {
  try {
    return await sha256(await stub.dump("progmem", romEntry(c, board) === null ? 0 : c.sector, c.app_start));
  } catch {
    return null;
  }
}
async function guardedWrite(stub, c, board, write) {
  let sectors = [], range = (bootloader) => note("write range", {
    sectors: sectors.length,
    first: sectors.length ? hex(Math.min(...sectors)) : null,
    last: sectors.length ? hex(Math.max(...sectors)) : null,
    bootloader
  }), before = await bootloaderHash(stub, c, board), res;
  try {
    res = await write((a) => sectors.push(a));
  } catch (e) {
    throw range("not checked"), e;
  }
  let after = before ? await bootloaderHash(stub, c, board) : null;
  if (range(before ? after === before ? "unchanged" : "changed" : "not checked"), before && after !== before) throw new StubError(t("flash.c7.boot.changed"));
  return res;
}
async function romFlagLast(stub, c, board, res, written, onSector, opts) {
  let entry = romEntry(c, board);
  return entry === null ? res : await stub.writeRomFlag(entry, opts) ? (written(0), onSector(0, "todo"), onSector(0, "written"), { ...res, written: res.written + 1 }) : (onSector(0, "same"), res);
}
function installWrite(stub, c, board, start, data, onSector = () => {
}) {
  return guardedWrite(stub, c, board, async (written) => {
    let each = (a, st) => {
      st === "written" && written(a), onSector(a, st);
    }, res = await stub.writeProgram(data, start, { appStart: c.app_start, appEnd: c.app_end, onSector: each });
    return romFlagLast(stub, c, board, res, written, onSector);
  });
}
async function restoreWrite(stub, c, board, pm, onSector = () => {
}) {
  let [start, data] = restoreTarget(c, pm);
  if (romEntry(c, board) !== null) {
    if (!hasRomFlag(pm)) throw new StubError(t("flash.c7.restore.no_rom_flag"));
    let below = pm.subarray(c.sector, c.app_start);
    if ((await stub.verify("progmem", below, c.sector)).length) throw new StubError(t("flash.c7.restore.boot_differs"));
  }
  return guardedWrite(stub, c, board, async (written) => {
    let each = (a, st) => {
      st === "written" && written(a), onSector(a, st);
    }, res = await stub.writeProgram(data, start, { appStart: c.app_start, appEnd: c.app_end, carve: !0, onSector: each });
    return romFlagLast(stub, c, board, res, written, onSector, { sector: pm.slice(0, c.sector) });
  });
}
function writeView() {
  if (viaIap()) return routes.iapWriteView();
  let c = session(), fw = S().firmware, d = c.decision;
  if (requireFullBackup() && !fullBackupSaved(c))
    return panel(t("flash.c7.write.title"), notice(t("flash.dm36.backup_required"), "bad"));
  let top = radioTop(S().radio, { led: "wait", screen: screenNow() }), map = sectorMap(C()), prog = progressBar(), status = h("div"), vd = variantVerdict(S(), boardId());
  if (vd && !writable2(vd)) return panel(t("flash.write.title"), routes.variantStop(vd));
  let start, data;
  try {
    flash().first_stage && checkInstallImage(fw.image, flash().first_stage), [start, data] = target(C(), boardId(), fw.image, d.mode === "write" ? d.slot : null);
  } catch (e) {
    return panel(t("flash.write.title"), errorNotice(ctx.errorText(e)));
  }
  let what = d.mode === "keep" ? t("flash.c7.codec.keep") : d.mode === "none" ? t("flash.c7.codec.none") : t(`flash.c7.codec.from_${d.source}`, { name: d.name || "", tag: String(d.tag ?? "").padStart(3, "0") }), go = button(t("flash.c7.write.go"), async () => {
    d.mode === "none" && !await confirmNoCodec(() => {
      S().c7none = !1, S().step--, ctx.render();
    }) || write();
  }, { primary: !0 }), box = panel(t("flash.c7.write.title"), h(
    "div",
    { class: "c7-grid" },
    h(
      "div",
      {},
      cableBanner(),
      h(
        "dl",
        { class: "kv-list" },
        h("dt", {}, t("flash.c7.write.firmware")),
        h("dd", {}, `${fw.source} (${Math.round(fw.image.length / 1024)} KB)`),
        h("dt", {}, t("flash.c7.write.codec")),
        h("dd", {}, what)
      ),
      d.mode === "none" ? noCodecNotice(c.analysis?.notRead) : null,
      h("div", { class: "notice" }, h("p", {}, h("b", {}, t("flash.c7.write.careful"))), h("p", {}, t("flash.c7.write.careful_text"))),
      romEntry(C(), boardId()) !== null ? h("p", { class: "small muted" }, t("flash.c7.write.rom_flag")) : null,
      prog.el,
      status,
      map.el
    ),
    top.el
  ), h("details", { class: "small" }, h("summary", {}, t("flash.c7.log")), c.log.el));
  S().forward(go), S().task === "update" && d.mode === "keep" && !requireFullBackup() && !c.autoWrite && (c.autoWrite = !0, setTimeout(() => write(), 0));
  async function write() {
    go.disabled = !0, fill(status), await busy(!0), top.set({ led: "busy", screen: screenNow() });
    let started = ctx.flashStarted({
      task: "install",
      source: fw.origin || "",
      radio: boardId(),
      firmware: String(fw.manifest.version || ""),
      variant: fw.variant || fw.manifest.variant || (fw.manifest.dev_build ? "dev" : ""),
      features: fw.manifest.features || "",
      build: fw.build || null
    }), todo = 0, done = 0;
    try {
      if (await quiet(c), !await c.stub.attach()) throw new StubError(t("flash.c7.write.lost"));
      let res = await installWrite(c.stub, C(), boardId(), start, data, (a, st) => {
        map.set(a, st), st === "todo" && todo++, st === "written" && (done++, ctx.flashMark(started, "first_byte")), prog.set(done, todo, t("flash.c7.write.writing", { done, todo }));
      });
      ctx.flashMark(started, "last_byte"), prog.set(1, 1, t("flash.c7.write.verified")), c.log.add(`written ${res.written} sectors, ${res.same} unchanged, all verified by CRC`), ctx.flashFinished(started), c.result = res, await c.stub.ledSequence(DONE_LED), top.set({ led: "done", screen: screenNow() }), fill(status, notice(t("flash.c7.write.ok", { written: res.written, same: res.same }), "ok")), await sleep(1200), await c.stub.resetChip(), c.resetAt = Date.now(), await busy(!1), ctx.next();
    } catch (e) {
      ctx.flashFinished(started, e), await busy(!1), top.set({ led: "wait", screen: "off" }), fill(status, errorNotice(t("flash.c7.write.failed", { error: ctx.errorText(e) })), retryHelp(), ctx.helpLink()), S().forward(button(t("flash.c7.write.again"), async () => {
        if (!c.stub || !await c.stub.attach().catch(() => !1)) {
          await dropC7(), S().step--, S().step--, ctx.render();
          return;
        }
        write();
      }, { primary: !0 })), go.disabled = !1;
    }
  }
  return box;
}
function voiceModes(features) {
  let flags = new Set(String(features || "").split(/[,\s]+/));
  return [
    ["FM", "FM"],
    ["AM_RX", "AM (RX)"],
    ["DMR", "DMR"],
    ["P25", "P25"],
    ["NXDN", "NXDN"],
    ["YSF", "YSF"],
    ["DSTAR", "D-STAR"],
    ["M17", "M17"]
  ].filter(([flag]) => flags.has(flag)).map(([, name]) => name).join(", ");
}
function doneView() {
  let c = session(), top = radioTop(S().radio, { led: "off", screen: "off" }), status = h("div", {}, h("p", { class: "muted c7-big" }, t("flash.c7.done.restarting"))), quiet2 = h("p", { class: "small muted" }, t("report.something_wrong"), " ", reportButton()), box = panel(t("flash.done.title"), h("div", { class: "c7-grid" }, h("div", {}, h("p", {}, t("flash.c7.done.lead")), status, quiet2), top.el)), tries = 0, attached = !1, left = () => (box.isConnected && (attached = !0), S().c7 !== c || typeof S().forward != "function" || attached && !box.isConnected), check2 = async () => {
    if (left()) return;
    S().forward(null), top.set({ led: "off", screen: "off" }), fill(status, h("p", { class: "muted c7-big" }, t("flash.c7.done.restarting"))), await sleep(Math.max(0, (c.resetAt || 0) + (S().fakeC7 ? 1500 : BOOT_MS) - Date.now()));
    let restartsItself = viaIap() && flash().update_mode === "baofeng", until = Date.now() + (tries++ || restartsItself ? 2e4 : 6e3), p = null;
    for (; !p && Date.now() < until && c.stream; )
      p = await probe(new Link(c.stream, { timeout: 1e3 }));
    if (left()) return;
    if (!p)
      return note("verify: no answer", { tries }), top.set({ led: "off", screen: "rfoundry", knob: "cycle" }), fill(
        status,
        notice(t(noScreen() ? "flash.c7.done.no_answer_noscreen" : "flash.c7.done.no_answer"), tries > 1 ? "bad" : ""),
        S().fakeC7 ? h(
          "div",
          { class: "actions" },
          button(t("flash.sim.c7_off"), () => S().fakeC7.powerOff()),
          button(t("flash.sim.c7_on"), () => S().fakeC7.powerOn())
        ) : null,
        tries > 1 ? ctx.helpLink() : null,
        tries > 1 ? reportLine() : null
      ), S().forward(button(t("flash.c7.done.check"), check2, { primary: !0 }));
    let modes = voiceModes(p.features || p.git && p.git === S().firmware?.manifest?.git && S().firmware.manifest.features), wantCodec = c.decision?.mode !== "none", good = !wantCodec || p.codec && !["absent", "none"].includes(p.codec);
    note(...verify2(p, good)), S().reportResult = good ? "problem" : "failed", top.set({ led: "off", screen: "rfoundry" }), fill(
      status,
      h("dl", { class: "kv-list" }, h("dt", {}, t("flash.now.firmware")), h("dd", {}, p.git)),
      notice(wantCodec ? good ? modes ? t("flash.c7.done.modes", { modes }) : t("flash.c7.done.ready") : t("flash.c7.done.no_codec") : t("flash.c7.done.no_codec"), wantCodec ? good ? "ok" : "bad" : "warn"),
      good ? null : ctx.helpLink(),
      good ? null : reportLine(),
      // a backup taken from a radio that ran RadioFoundry holds that RadioFoundry build, not the original firmware
      c.backupSaved ? h("p", { class: "small muted" }, t(c.rfoundry ? "flash.c7.done.backup_kept_rfoundry" : "flash.c7.done.backup_kept")) : null,
      // not asked of the radio: any STUB command parks RadioFoundry's codec until the next restart (platform stub_region, core/stubentry)
      h("p", { class: "small muted" }, t(hasStubEntry() ? "flash.c7.done.next_time" : "flash.c7.done.next_time_power"))
    ), good && await bringChannels(c, status, left), !left() && (S().forward(button(t("flash.nav.finish"), () => ctx.reset(), { primary: !0 })), await dropC7());
  };
  return check2(), box;
}
async function bringChannels(c, status, left) {
  let lay = calLayout();
  if (S().task !== "install" || requireFullBackup() || c.rfoundry || !lay?.area || !S().radio.codeplug || !c.stream) return;
  let box = h("div");
  status.append(box);
  let prog = progressBar(), m, tr, conv, from = c.calArea ? "backup" : "radio";
  try {
    m = await import("../migrate-CLB6IZRZ.js");
    let { CpsSerial } = await import("../transport-DBKPMTRJ.js");
    tr = new CpsSerial(c.stream, { cable: !0 });
    let stock = c.calArea;
    if (!stock) {
      box.append(prog.el);
      let r = await tr.link.cpsDump(1, 0, lay.area, { chunk: tr.chunk, progress: (d, n) => prog.set(d, n, t("flash.channels.reading")) });
      if (!r.complete) throw new Error(`stock area read stopped at ${r.data.length}`);
      stock = r.data;
    }
    conv = m.convertPagedStock(stock);
  } catch (e) {
    error("flash/c7 channels read", e), prog.el.remove(), box.append(notice(t("flash.channels.read_failed"), "bad"), reportLine());
    return;
  }
  if (prog.el.remove(), note("channels", { from, ...conv ? conv.counts : { layout: null } }), !conv || left()) return;
  if (!conv.counts.channels) {
    box.append(notice(t("flash.channels.none"), "info"));
    return;
  }
  let counts = (x) => t("flash.channels.counts", x), notes = conv.notes.length ? h("ul", { class: "small" }, conv.notes.map((x) => h("li", {}, t(`editor.qdmr.note.${x.code}`, { n: x.n })))) : null, ask = (now) => new Promise((done) => {
    box.append(h("p", {}, t("flash.c7.channels.replace", { have: counts(now), want: counts(conv.counts) }))), S().forward([
      button(t("flash.c7.channels.keep"), () => done(!1), { quiet: !0 }),
      button(t("flash.c7.channels.go"), () => done(!0), { primary: !0 })
    ]);
  });
  try {
    box.append(prog.el);
    let r = await m.writeConverted(tr, Object.values(S().data.radios), conv, {
      ask: async (now) => {
        prog.el.remove();
        let yes = await ask(now);
        return S().forward(null), yes && box.append(prog.el), yes;
      },
      progress: (what, d, n) => prog.set(d, n, t(`flash.channels.${what}`))
    });
    if (prog.el.remove(), note("channels written", { written: r.written, ok: r.ok, have: r.have }), !r.written) return;
    r.ok ? box.append(notice(t("flash.channels.done", { counts: counts(conv.counts) }), "ok"), notes) : (S().reportResult = "problem", box.append(notice(t("flash.c7.channels.check_failed", { want: counts(conv.counts), have: r.have ? counts(r.have) : "?" }), "bad"), reportLine()));
  } catch (e) {
    error("flash/c7 channels write", e), prog.el.remove(), S().reportResult = "problem", box.append(notice(t("flash.c7.channels.failed"), "bad"), reportLine());
  }
}
function hasStubEntry() {
  let f = S().firmware;
  return String(f?.manifest?.features || "").split(/[ ,]+/).includes("STUB_ENTRY") || !!S().selection?.on.has("STUB_ENTRY");
}
function untriedOffer(c) {
  if (!c.stockUntried || !c.progmem) return null;
  let v = c.stockUntried.version || stockVersion(c.progmem) || "unknown";
  return S().stockRead = { name: `program-memory-${S().radio.id}-${v.replace(/[^\w.-]/g, "_")}.bin`, data: c.progmem }, h(
    "div",
    { class: "notice report-offer" },
    h("strong", {}, t("flash.variant.send_title")),
    h("p", {}, t("flash.variant.send", { version: v })),
    reportButton({ quiet: !1 })
  );
}
function backupDoneView() {
  let c = session(), out = h("div", { class: "flasher" }), go = (task) => () => {
    S().c7 = null, S().task = task, S().step = 0, ctx.render();
  };
  out.append(panel(
    t("flash.backup.task_title", { name: S().radio.name }),
    notice(t("flash.c7.backup.done", { name: c.backupName }), "ok"),
    notice(t("flash.c7.backup.restarted"), "info"),
    h("p", {}, t("flash.c7.backup.next"))
  ));
  let rfoundry = c.rfoundry || c.analysis?.firmware === "rfoundry";
  return S().forward([
    button(t("flash.task.install"), go("install"), { quiet: !0 }),
    rfoundry ? button(t("flash.task.update"), go("update"), { quiet: !0 }) : null,
    button(t("flash.nav.finish"), () => ctx.reset(), { primary: !0 })
  ].filter(Boolean)), out;
}
function backupView() {
  let c = session();
  if (c.backupDone === S().radio.id) return backupDoneView();
  let out = h("div", { class: "flasher" });
  if (!c.stub || c.stream?.lost)
    return out.append(connectPanel(() => ctx.render())), out;
  let top = radioTop(S().radio, { led: "wait", screen: screenNow() }), prog = progressBar(), status = h("div"), want = { progmem: !0, cal: hasCal(), q128: !0 }, options = backupOptions(want), go = button(t("flash.backup.run"), async () => {
    if (await stale(c)) return ctx.render();
    go.disabled = !0, await busy(!0), top.set({ led: "busy", screen: screenNow() }), S().readout = null;
    let started = ctx.flashStarted({ task: "backup", source: Object.keys(want).filter((k) => want[k]).join("+"), radio: boardId(), firmware: c.rfoundry?.git || "", features: c.rfoundry?.features || "" });
    try {
      await quiet(c), want.progmem && (c.progmem = await c.stub.dump("progmem", 0, progSize(), { progress: (d, n) => prog.set(d, n, t("flash.c7.check.progmem")) })), want.progmem && await ctx.noteReadout(c.progmem), want.q128 && (c.q128 = await c.stub.dump(dataMem(), 0, dataSize(), { progress: (d, n) => prog.set(d, n, t("flash.c7.check.q128")) }), c.nandEcc = c.stub.ecc), (want.cal || want.q128) && await readCalibration(c, prog), c.progmem && (c.analysis = await analyze(c.progmem, C(), boardId())), await saveBundle(), ctx.flashFinished(started), await c.stub.ledSequence(DONE_LED), top.set({ led: "done", screen: screenNow() }), fill(
        status,
        notice(t("flash.c7.backup.done", { name: c.backupName }), "ok"),
        c.calCopies && !c.calFound ? notice(t("flash.c7.backup.cal_missing"), "bad") : calOneCopy(c),
        untriedOffer(c)
      ), S().forward(leaveLoaderButton(t("flash.c7.backup.leave"), () => {
        c.backupDone = S().radio.id;
      }));
    } catch (e) {
      ctx.flashFinished(started, e), fill(status, errorNotice(ctx.errorText(e)), retryHelp()), await stale(c, { ask: !0 }), go.disabled = !1;
    } finally {
      await busy(!1);
    }
  }, { primary: !0 });
  return out.append(panel(t("flash.backup.task_title", { name: S().radio.name }), h(
    "div",
    { class: "c7-grid" },
    h("div", {}, cableBanner(), h("p", {}, t("flash.c7.backup.lead")), options, prog.el, status),
    top.el
  ))), S().forward(go), sizeUp(c).then(() => {
    sizedFor(c) && options.refresh();
  }), out;
}
async function backupCodec(dump2, config, board) {
  if (!dump2 || dump2.length !== totalSize(config, board)) return null;
  let codec = await locateCodec(lowPart(config, dump2), config, board);
  return codec && codecMap(config, codec) ? codec : null;
}
function hasC7Backup(bundle2) {
  return !!bundle2?.parts.get("c7000-progmem");
}
function vendorBundle(radio, file, c) {
  let name = file.path.split("/").pop(), dump2 = file.match.kind === "progmem";
  if (file.match.kind !== "codec" && !dump2 || file.match.board !== radio.flash.board)
    throw new CodecError(`${name} is not identified as the ${radio.name}'s original firmware`, "unmapped");
  let data = progmemFromFile(c, radio.flash.board, file.data, file.match.codec?.profile?.stock_header);
  return {
    meta: {
      radio: { board: radio.id, name: radio.name },
      created: (/* @__PURE__ */ new Date()).toISOString(),
      vendor_file: name,
      firmware_now: dump2 ? { kind: "unknown" } : { kind: "stock", version: file.match.known || null }
    },
    parts: /* @__PURE__ */ new Map([["c7000-progmem", { what: "c7000-progmem", file: name, complete: !0, addr: 0, data }]])
  };
}
function restoreView() {
  let c = session(), out = h("div", { class: "flasher" }), meta = S().bundle.meta, vendor = meta.vendor_file || null;
  out.append(panel(t("flash.restore.what"), h(
    "dl",
    { class: "kv-list" },
    h("dt", {}, t("flash.now.board")),
    h("dd", {}, meta.radio.name),
    vendor ? [h("dt", {}, t("flash.restore.vendor_file")), h("dd", {}, vendor)] : [h("dt", {}, t("flash.restore.taken")), h("dd", {}, localTime(meta.created))],
    h("dt", {}, t("flash.restore.fw_now")),
    h("dd", {}, describeFirmware(meta.firmware_now)),
    h("dt", {}, t("flash.restore.parts")),
    h("dd", {}, partNames(S().bundle.parts))
  )));
  let pm = S().bundle.parts.get("c7000-progmem")?.data;
  if (!pm)
    return note("restore bundle", { progmem: !1, parts: [...S().bundle.parts.keys()].join(",") }), out.append(notice(t("flash.c7.restore.no_progmem", { radio: S().radio.name }), "bad")), S().forward(button(t("flash.c7.restore.pick_file"), () => ctx.reset(), { primary: !0 })), out;
  if (note("restore bundle", { progmem: !0, vendor: !!vendor, parts: [...S().bundle.parts.keys()].join(",") }), c.how === "iap" && c.stream) {
    let after = h("div");
    return out.append(routes.iapRestoreView(pm, vendor, async () => {
      await dropC7(), c.how = null, fill(after, notice(t("flash.iap.restored_text"), "ok")), S().forward(button(t("flash.nav.finish"), () => ctx.reset(), { primary: !0 }));
    }), after), out;
  }
  if (!c.stub || c.stream?.lost)
    return out.append(connectPanel(() => ctx.render(), { onUpdateMode: () => ctx.render() })), out;
  let top = radioTop(S().radio, { led: "wait", screen: screenNow() }), map = sectorMap(C()), prog = progressBar(), status = h("div"), go = button(t("flash.c7.restore.go"), async () => {
    if (await stale(c)) return ctx.render();
    go.disabled = !0, await busy(!0), top.set({ led: "busy", screen: "off" });
    let started = ctx.flashStarted({ task: "restore", source: vendor ? "stock" : "c7000-progmem", radio: boardId(), firmware: S().bundle.meta.firmware_now?.kind || "" });
    try {
      await quiet(c);
      let model = bootloaderModel(C(), pm);
      if (model && model !== boardId()) throw new Error(t("flash.c7.restore.other_radio"));
      let todo = 0, done = 0, [slot0, slot1] = C().boards[boardId()].slot, slotState = { todo: 0, same: 0 }, res = await restoreWrite(c.stub, C(), boardId(), pm, (a, st) => {
        map.set(a, st === "kept" ? "boot" : st), a >= slot0 && a < slot1 && st in slotState && slotState[st]++, st === "todo" && todo++, st === "written" && (done++, ctx.flashMark(started, "first_byte")), prog.set(done, todo, t("flash.c7.write.writing", { done, todo }));
      });
      ctx.flashMark(started, "last_byte"), prog.set(1, 1, t("flash.c7.write.verified")), ctx.flashFinished(started), await c.stub.ledSequence(DONE_LED), top.set({ led: "done", screen: "off" }), await sleep(1200), await c.stub.resetChip(), await dropC7();
      let slotKept = slotState.same > 0 && !slotState.todo && pm.subarray(slot0, slot1).some((b) => b !== 255);
      fill(
        status,
        h(
          "div",
          { class: "notice ok" },
          h("p", {}, t("flash.c7.restore.done")),
          h("p", { class: "small" }, t("flash.c7.restore.counts", { written: res.written, same: res.same })),
          slotKept ? h("p", { class: "small" }, t("flash.c7.restore.slot_same")) : null
        ),
        S().bundle.parts.get("c7000-data") ? notice(t("flash.c7.restore.data_note"), "info") : null
      );
    } catch (e) {
      ctx.flashFinished(started, e), fill(status, errorNotice(ctx.errorText(e)), retryHelp()), await stale(c, { ask: !0 }), go.disabled = !1;
    } finally {
      await busy(!1);
    }
  }, { primary: !0 });
  return out.append(panel(t("flash.c7.restore.title"), h(
    "div",
    { class: "c7-grid" },
    h("div", {}, cableBanner(), h("p", {}, romEntry(C(), boardId()) !== null ? t("flash.c7.restore.lead_rom") : vendor ? t("flash.c7.restore.lead_vendor", { file: vendor }) : t("flash.c7.restore.lead")), prog.el, status, map.el),
    top.el
  ))), S().forward(go), out;
}
async function splitOwnImage(c, board, data) {
  let off = c.boards[board].slot[0] - c.app_start;
  if (data.length <= off) return { image: data, slot: null };
  let slot = data.subarray(off), info = await parseSlot(c, board, slot), end = off;
  for (; end > 0 && data[end - 1] === 255; ) end--;
  return { image: data.slice(0, Math.ceil(end / 4) * 4), slot: info ? slot.slice(0, info.length) : null };
}
var INSTALL = ["radio", "build", "connect", "check", "write", "done"], RECOVER = ["build", "connect", "check", "write", "done"], UPDATE = ["update", "connect", "check", "write", "done"];
register({
  id: "c7000-stub",
  available: (radio, fb2) => isC7000(radio, fb2),
  // install and backup, stock firmware or RadioFoundry
  steps: (task, { recovering }) => task === "install" ? recovering ? RECOVER : INSTALL : task === "update" ? UPDATE : null,
  stepLabel: (step, task) => task !== "backup" && step === "done" ? "c7_done" : step,
  views: { restart: restartView, connect: connectView, check: checkView, write: writeView, done: doneView, backup: backupView, restore: restoreView },
  recovery: {
    first: "fix",
    stock: "restore",
    reach: "flash.help.c7_reach",
    stockText: "flash.help.fix.stock_c7",
    // the factory update mode: a reinstall that needs nothing to answer on the cable but the radio's own loader. stuck:
    // a radio without a complete application stays in it (white screen, red LED), a symptom of its own
    extra: (radio, fb2) => {
      let route = factoryRoute(radio, fb2);
      return route ? [{
        id: "updatemode",
        title: "flash.help.fix.iap",
        stuck: route.stuck,
        text: route.stuck ? "flash.help.fix.iap_text" : `flash.help.fix.factory_text_${route.needs}`,
        prepare: () => {
          session().forceIap = !0;
        }
      }] : [];
    }
  },
  ownsBundle: hasC7Backup,
  vendorRestore: (radio, file, fb2) => vendorBundle(radio, file, fb2.c7000),
  ownImage: async (fb2, board, data) => {
    let { image, slot } = await splitOwnImage(fb2.c7000, board, data);
    return slot && (session().fileCodec = slot), image;
  },
  release: dropC7
});

// flasher/fakec7000.js
var SECTOR2 = 4096, OK = 5, BADSUM = 10, BADOP = 11, sum82 = (b) => b.reduce((a, x) => a + x & 255, 0), be323 = (n) => new Uint8Array([n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255]), u32be2 = (b, o) => (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0, RFOUNDRY_MARK2 = new TextEncoder().encode("RadioFoundry"), LEGACY_MARK2 = new TextEncoder().encode("OpenDigitalRadio"), consoleBuild = (radio) => radio?.flash.stock_console && radio.flash.stock_versions[0]?.slice(-3) || null, buildNamed = (name) => BUILDS.find((b) => b.name === name) || null, runtimeVersion = (build, variant) => `909E.${variant}.EARSAB.${build.name}`, BLANK_SECTOR = new Uint8Array(SECTOR2).fill(255), BLANK_CRC = crc32(BLANK_SECTOR), SparseNand = class {
  constructor(size = 268435456) {
    this.length = size, this.sectors = /* @__PURE__ */ new Map();
  }
  set(data, at) {
    for (let o = 0; o < data.length; o += SECTOR2) {
      let a = at + o, k = Math.floor(a / SECTOR2), sec = this.sectors.get(k) || BLANK_SECTOR.slice();
      sec.set(data.subarray(o, o + SECTOR2 - a % SECTOR2), a % SECTOR2), this.sectors.set(k, sec);
    }
  }
  subarray(a, b) {
    let sec = a % SECTOR2 === 0 && b - a === SECTOR2 ? this.sectors.get(a / SECTOR2) : null;
    if (sec || a % SECTOR2 === 0 && b - a === SECTOR2) return sec || BLANK_SECTOR;
    let out = new Uint8Array(b - a).fill(255);
    for (let x = a; x < b; x += SECTOR2 - x % SECTOR2) {
      let s = this.sectors.get(Math.floor(x / SECTOR2));
      s && out.set(s.subarray(x % SECTOR2, Math.min(SECTOR2, x % SECTOR2 + b - x)), x - a);
    }
    return out;
  }
};
function fakeC7000Options(radio, fb2) {
  let b = fb2.boards[radio.id];
  return {
    board: b.debuglink_names[0],
    codecId: b.codec.id,
    romEntry: fb2.c7000.boards[radio.id].rom_entry ?? null,
    ...fb2.c7000.boards[radio.id].data_flash === !1 ? { dataSize: 2097152, nand: { calibration: fb2.c7000.boards[radio.id].calibration } } : {},
    usmart: consoleBuild(radio),
    loaderId: radio.flash.update_mode === "baofeng" ? fb2.c7000.boards[radio.id].bootloader_id : null
  };
}
var FakeBfLoader = class {
  constructor({ id, send, corrupt = [], silent = !1, badStep2 = !1, eraseMs = 0, onErase = () => {
  }, onBlock = () => {
  }, onEnd = () => {
  } }) {
    this.magic = new TextEncoder().encode(id), this.send = send, this.corrupt = new Set(corrupt), this.silent = silent, this.badStep2 = badStep2, this.eraseMs = eraseMs, this.onErase = onErase, this.onBlock = onBlock, this.onEnd = onEnd, this.inbuf = new Uint8Array(0), this.state = 1, this.expectN = 1, this.blocks = [], this.header = null, this.naks = 0, this.ignored = 0, this.done = !1, this.errors = [];
  }
  feed(b) {
    if (!this.silent)
      for (this.inbuf = concat(this.inbuf, b); this.step(); )
        ;
  }
  take(want) {
    return this.inbuf.length < want.length || !want.every((x, i) => this.inbuf[i] === x) ? !1 : (this.inbuf = this.inbuf.slice(want.length), !0);
  }
  step() {
    let s = this.state, ib = this.inbuf;
    if (!ib.length) return !1;
    if (s === 4 && ib[0] === 82)
      return this.inbuf = ib.slice(1), this.ignored++, !0;
    let fixed = {
      1: [[82], [6]],
      2: [[77, 0, 0, 0, 1], [77, 1, this.magic.length]],
      3: [[6], [...this.magic]],
      4: [[69, 0, 0, 0, 0], [6]],
      5: [[49], [67]],
      6: [[1], [67]]
    };
    if (fixed[s]) {
      let [want, answer] = fixed[s];
      return ib.length < want.length ? !1 : this.take(want) ? (this.send(Uint8Array.from(s === 2 && this.badStep2 ? [77, 1, 8] : answer)), this.state++, !0) : (this.errors.push(`step ${s}: got ${[...ib.subarray(0, want.length)].map((x) => x.toString(16)).join(" ")}`), this.inbuf = new Uint8Array(0), !1);
    }
    if (s === 7) {
      if (ib.length < 2 + HEADER_BLOCK + 2) return !1;
      let f = ib.slice(0, 2 + HEADER_BLOCK + 2);
      this.inbuf = ib.slice(f.length);
      let blk = f.subarray(2, 2 + HEADER_BLOCK);
      if (f[0] !== 0 || f[1] !== 255 || (f.at(-2) << 8 | f.at(-1)) !== xmodem(blk))
        return this.errors.push("header block"), this.send(Uint8Array.of(NAK)), !0;
      let nul = blk.indexOf(0), rest = blk.subarray(nul + 1), end = rest.indexOf(0);
      return this.header = [String.fromCharCode(...blk.subarray(0, nul)), Number(String.fromCharCode(...rest.subarray(0, end < 0 ? rest.length : end)))], this.onErase(), this.send(Uint8Array.of(ACK, CRC_REQ), this.eraseMs), this.state = 8, !0;
    }
    if (s === 8) {
      let c = ib[0];
      return this.inbuf = ib.slice(1), c === STX ? (this.send(Uint8Array.of(CRC_REQ)), this.state = 9) : c === EOT ? (this.send(Uint8Array.of(ACK)), this.done = !0, this.state = 10, this.onEnd()) : this.errors.push(`expected 02 or 04, got ${c.toString(16)}`), !0;
    }
    if (s === 9) {
      if (ib.length < 2 + BLOCK2 + 2) return !1;
      let f = ib.slice(0, 2 + BLOCK2 + 2);
      this.inbuf = ib.slice(f.length);
      let n = f[0];
      this.corrupt.has(n) && (this.corrupt.delete(n), f[10] ^= 64);
      let data = f.subarray(2, 2 + BLOCK2), ok = f[1] === 255 - n && (f.at(-2) << 8 | f.at(-1)) === xmodem(data);
      return ok && n !== (this.expectN & 255) && (this.errors.push(`block number ${n}, expected ${this.expectN & 255}`), ok = !1), ok ? (this.onBlock(this.blocks.length, data.slice()), this.blocks.push(data.slice()), this.expectN++, this.send(Uint8Array.of(ACK))) : (this.naks++, this.send(Uint8Array.of(NAK))), this.state = 8, !0;
    }
    return this.inbuf = new Uint8Array(0), !1;
  }
  image() {
    return this.header ? concat(...this.blocks).subarray(0, this.header[1]) : new Uint8Array(0);
  }
}, STOCK_ENTRY = 50335744;
async function c7000Simulation(cReal, boardId2, seed = 7e3, radio = null) {
  let c = structuredClone(cReal), r = rng(seed), progmem = new Uint8Array(c.boards[boardId2].progmem_size || c.progmem_size).fill(255), direct = (c.boards[boardId2].rom_entry ?? null) !== null;
  direct ? (progmem.set(concat(ROM_FLAG, le32(STOCK_ENTRY)), 0), progmem.set(randomBytes(r, 487424).map((b) => b < 120 ? b : 0), STOCK_ENTRY - FLASH_BASE2)) : (progmem.set(randomBytes(r, 40960), 0), progmem.set(new TextEncoder().encode(c.boards[boardId2].bootloader_id || ""), 20480), progmem.set(randomBytes(r, 786432).map((b) => b < 120 ? b : 0), c.app_start));
  let real = c.profiles.find((p) => p.board === boardId2) ?? { ...c.profiles[0], board: boardId2, name: boardId2 }, code = randomBytes(r, real.code_len);
  code.set(sigBytes(c), 0), code.set(le32(real.run + 256), 64);
  let tables = randomBytes(r, real.tables_len), [codeAt, tabAt] = direct ? [327680, 196608] : [671744, 434176];
  progmem.set(code, codeAt), progmem.set(tables, tabAt);
  let fs = radio?.flash.first_stage;
  fs && progmem.set(fs.head.match(/../g).map((x) => parseInt(x, 16)), c.app_start);
  let build = buildNamed(consoleBuild(radio));
  if (build) {
    let version = runtimeVersion(build, "D6x");
    progmem.set(new TextEncoder().encode(`${version}\0Jan 21 2025\0`), build.at - FLASH_BASE2 + 1 - version.indexOf("EARSAB"));
  }
  c.profiles = c.profiles.filter((p) => p.board !== boardId2), c.profiles.push({
    ...real,
    name: `simulated ${real.name}`,
    code_sha256: await sha256(code),
    tables_sha256: await sha256(tables),
    tables_head_crc: crc32(tables.subarray(0, 64)),
    stock_file: null
  });
  let id = `sim-${boardId2}`;
  return c.codec_maps = { ...c.codec_maps || {}, [id]: {
    format: "rfoundry-codec-map/1",
    profile: id,
    board: boardId2,
    isa: "csky",
    code: { flash: 0, len: code.length, run: real.run, sha256: await sha256(code) },
    entries: {},
    self_refs: [{ off: 64, value: real.run + 256 }],
    table_refs: [],
    objects: [],
    groups: [],
    outside_refs: []
  } }, { c, progmem, codec: { code, tables, codeAt, tabAt } };
}
var FakeC7000 = class {
  // firmware: "stock" | "rfoundry" (with stub entry) | "rfoundry-nostub"; speed: how many times faster than a real cable
  // nand: the data bus holds an SPI NAND (a sparse 256 MB chip with a few used areas) instead of the data flash, and
  // nand.calibration ({progmem, nand, magic}, the board profile's) where its two calibration copies go
  constructor({
    progmem,
    dataSize: dataSize2 = 16777216,
    board = "DM-1801 Pro",
    codecId = "dm1801pro-049",
    stubEntry = !0,
    speed = 1,
    romWindow = 400,
    bootTime = 1500,
    faults = {},
    stubSpan = [94208, 98304],
    usmart = null,
    loaderId = null,
    nand = null,
    stubWrite = !0,
    variant = "DBB",
    romEntry: romEntry2 = null
  } = {}) {
    this.romEntry = romEntry2, this.stubWrite = stubWrite, this.usmart = usmart, this.variant = variant, this.cmdRec = 50391512, this.build = null, this.loaderId = loaderId, this.ram = /* @__PURE__ */ new Map(), this.frames = [], this.stubSpan = stubSpan, this.stubCfg = { board: 0, flags: 0 }, this.configs = [], this.progmem = progmem, this.q128 = new Uint8Array(dataSize2).fill(255), this.q128.set(randomBytes(rng(5), 262144), 4096);
    for (let p = 4096; p < 266240; p += 4096) this.q128[p + 4095] = 16 + (p >> 12);
    if (this.q128.set(randomBytes(rng(6), 4095), 507904), this.q128[511999] = 2, this.nand = null, this.nandPage = 0, nand) {
      this.nand = new SparseNand(), this.nand.set(randomBytes(rng(7), 65536), 262144), this.nand.set(randomBytes(rng(8), 196608), 17825792);
      let cal = nand.calibration;
      if (cal) {
        let page2 = concat(new TextEncoder().encode(cal.magic), randomBytes(rng(9), 2048 - cal.magic.length));
        this.nand.set(page2, cal.nand), this.progmem.set(page2, cal.progmem);
      }
    }
    this.boardName = board, this.codecId = codecId, this.stubEntry = stubEntry, this.speed = speed, this.romWindow = romWindow, this.bootTime = bootTime, this.faults = {
      flip: 0,
      misplace: [],
      silentAfterReset: !1,
      romEcho: !1,
      romNak: !1,
      slowCable: 0,
      deafCable: !1,
      badWrite: 0,
      writeStatus: 0,
      nandEcc: [],
      ...faults
    }, this.rand = rng(11), this.state = "off", this.inb = new Uint8Array(0), this.loaded = new Uint8Array(0), this.wel = !1, this.led = "off", this.events = [], this.ledPins = /* @__PURE__ */ new Set(), this.writes = 0, this.stream = this.makeStream();
  }
  firmware() {
    if (this.fwKind) return this.fwKind;
    if (this.romEntry !== null && !hasRomFlag(this.progmem)) return this.fwKind = "empty";
    if (this.romEntry !== null && u32le(this.progmem, 4) !== this.romEntry) return this.fwKind = "stock";
    let app2 = this.progmem.subarray(49152, 950272), kind = "stock";
    if (app2.subarray(0, 64).every((b) => b === 255)) kind = "empty";
    else for (let i = 0; i + RFOUNDRY_MARK2.length < app2.length; i++)
      if ([RFOUNDRY_MARK2, LEGACY_MARK2].some((m) => app2[i] === m[0] && m.every((b, k) => app2[i + k] === b))) {
        kind = "rfoundry";
        break;
      }
    return this.fwKind = kind;
  }
  codecReport() {
    let s = this.progmem.subarray(950272);
    return u32le(s, 0) === 1129464900 ? this.codecId : "absent";
  }
  // ---- the cable: what the radio sends reaches the host at the cable's speed
  makeStream() {
    let radio = this, s = {
      buf: new Uint8Array(0),
      closed: !1,
      clear() {
        s.buf = new Uint8Array(0);
      },
      take(n) {
        let o = s.buf.slice(0, n);
        return s.buf = s.buf.slice(n), o;
      },
      async write(data) {
        let d = data.slice();
        radio.faults.deafCable || (radio.faults.slowCable ? setTimeout(() => radio.receive(d), radio.faults.slowCable) : radio.receive(d));
      },
      async close() {
        s.closed = !0;
      }
    };
    return s;
  }
  // Each reply arrives when a cable at 115200 baud (times speed) would have carried it, in order
  send(bytes) {
    let s = this.stream, now = performance.now();
    this.wireFree = Math.max(now, this.wireFree || 0) + bytes.length * 1e3 / (11520 * this.speed);
    let gen = this.gen;
    setTimeout(() => {
      !s.closed && this.gen === gen && this.state !== "off" && (s.buf = concat(s.buf, bytes));
    }, Math.max(0, this.wireFree - now));
  }
  stop() {
    this.stream.closed = !0;
  }
  // ---- power and resets
  // keys: the update mode keys held while switching on (a radio with the Baofeng updater enters it after the boot ROM)
  powerOn({ keys = !1 } = {}) {
    this.state === "off" && (this.keysHeld = keys, this.boot());
  }
  powerOff() {
    this.state = "off", this.softReset = !1, this.led = "off", this.gen = (this.gen || 0) + 1, this.events.push("off");
  }
  boot() {
    this.state = "rom", this.ram = /* @__PURE__ */ new Map(), this.flashRead = !1, this.fwKind = null, this.inb = new Uint8Array(0), this.loaded = new Uint8Array(0), this.events.push("rom");
    let gen = this.gen = (this.gen || 0) + 1;
    this.send(new Uint8Array([2, 36, 0, 3])), setTimeout(() => {
      if (!(this.gen !== gen || this.state !== "rom")) {
        if (this.keysHeld && this.loaderId && !this.softReset) return this.updateMode();
        this.send(this.romEntry !== null && hasRomFlag(this.progmem) ? this.progmem.slice(4, 8) : new Uint8Array([0, 16, 0, 3])), this.state = "booting", setTimeout(() => {
          this.gen !== gen || this.state !== "booting" || (this.state = "firmware", this.events.push(`firmware ${this.firmware()}`));
        }, this.bootTime / this.speed);
      }
    }, this.romWindow);
  }
  // The Baofeng updater: its erase and writes go to the program flash model (the loader below 0xC000 is never written).
  // After the end of transfer the radio starts what was written by itself, its link up (hardware-dm32.md 13.2)
  updateMode() {
    this.state = "bfloader", this.inb = new Uint8Array(0), this.events.push("update mode");
    let app2 = 49152, end = this.progmem.length;
    this.bf = new FakeBfLoader({
      id: this.loaderId,
      eraseMs: 12600 / this.speed,
      send: (b, ms = 0) => ms ? setTimeout(() => this.send(b), ms) : this.send(b),
      onErase: () => {
        this.progmem.fill(255, app2, end), this.fwKind = null, this.events.push("erase");
      },
      onBlock: (k, data) => {
        let at = app2 + k * BLOCK2;
        at < end && this.progmem.set(data.subarray(0, Math.min(BLOCK2, end - at)), at), this.writes++;
      },
      onEnd: () => setTimeout(() => {
        this.state === "bfloader" && (this.keysHeld = !1, this.softReset = !1, this.events.push("restart"), this.boot());
      }, 100 / this.speed)
    });
  }
  // ---- what arrives from the host
  receive(data) {
    if (!(this.state === "off" || this.state === "booting")) {
      if (this.state === "bfloader") return this.bf.feed(data);
      if (!(this.state === "firmware" && this.softReset && this.faults.silentAfterReset))
        for (this.faults.romEcho && (this.state === "rom" || this.state === "romload") && this.send(data.slice()), this.inb = concat(this.inb, data); this.state === "rom" || this.state === "romload" ? this.rom() : this.state === "stub" ? this.stub() : this.state === "firmware" ? this.usmart && this.firmware() === "stock" ? this.console() : this.rfoundry() : 0; )
          ;
    }
  }
  rom() {
    let ib = this.inb;
    if (ib.length < 4) return 0;
    if (ib[0] === 2 && ib[1] === 20 && ib[2] === 0 && ib[3] === 3)
      return this.state === "romload" && this.send(new Uint8Array([2, BADSUM, 0, 3])), this.state = "romload", this.inb = ib.slice(4), 1;
    if (this.state !== "romload")
      return this.inb = ib.slice(1), 1;
    let op = ib[1], n = { 24: 268, 27: 8 }[op];
    if (!n)
      return this.inb = new Uint8Array(0), 0;
    if (ib.length < n) return 0;
    let payload = ib.slice(4, n);
    return this.inb = ib.slice(n), sum82(payload) !== ib[2] || (op === 24 ? this.loaded = concat(this.loaded, payload.subarray(8)) : this.startStub("stub (boot ROM)"), this.send(new Uint8Array(this.faults.romNak ? [2, 10, 0, 3] : [2, 5, 0, 3]))), 1;
  }
  rfoundry() {
    let fw = this.firmware(), f = parseFrames(this.inb)[0];
    if (!f)
      return this.inb.length > 4096 && (this.inb = new Uint8Array(0)), 0;
    if (this.inb = this.inb.slice(f.end), fw !== "rfoundry") return 1;
    let reply = (st, p = new Uint8Array(0)) => this.send(frame(f.cmd | 128, f.seq, concat(new Uint8Array([st]), p)));
    if (f.cmd === 2)
      reply(0, new TextEncoder().encode(`proto=1
git=sim1234
board=${this.boardName}
features=FM,DMR
codec=${this.codecReport()}
preset=full
off=
`));
    else if (f.cmd === 26) {
      if (!this.stubEntry) return reply(3), 1;
      let p = f.payload, op = p[0];
      if (op === 0) reply(0, concat(le32(STUB_MAGIC), le32(this.stubSpan[0]), le32(this.stubSpan[1]), new Uint8Array([59, 0, 0]), le32(this.loaded.length)));
      else if (op === 1)
        this.total = u32le(p, 5), this.crc = u32le(p, 9), this.loaded = new Uint8Array(this.total), reply(0, le32(0));
      else if (op === 2)
        this.loaded.set(p.subarray(5), u32le(p, 1)), reply(0, le32(u32le(p, 1) + p.length - 5));
      else if (op === 3) {
        if (crc32(this.loaded) !== this.crc) return reply(4), 1;
        reply(0), setTimeout(() => this.startStub("stub (from RadioFoundry)"), 100);
      }
    } else reply(3);
    return 1;
  }
  // The original firmware's debug console: "@AT", a filler byte, the text, CR LF. The reply, then the application's
  // own log line. With the hijack word pointing at the window, any frame but "01" and "DMRCALL" starts what is there.
  console() {
    let text2 = String.fromCharCode(...this.inb), fr = text2.indexOf("Flash Read ");
    if (fr >= 0) {
      if (text2.length < fr + 19) return 0;
      this.inb = this.inb.slice(fr + 19), this.flashRead = !0;
      let build = buildNamed(this.usmart);
      return this.events.push("identify"), this.send(new TextEncoder().encode("  Read_2M_\0\0\0\0P\x008\0\0" + runtimeVersion(build, this.variant) + "\0Jan 21 2025\0\0\x0011:20:46\0+DRS-300UV+136-480MHZ+")), 1;
    }
    let at = text2.indexOf("@AT");
    if (at < 0)
      return this.inb = this.inb.slice(Math.max(0, this.inb.length - 2)), 0;
    let end = text2.indexOf(`\r
`, at + 4);
    if (end < 0) return 0;
    let cmd = text2.slice(at + 4, end);
    if (this.inb = this.inb.slice(end + 2), this.frames.push(cmd), this.flashRead || this.faults.consoleSilent) return 1;
    let H = (n) => n.toString(16).toUpperCase(), [load, size] = this.build?.window || STUB_WINDOW, hijack = this.build?.hijack || HIJACK;
    if (cmd !== "01" && cmd !== "DMRCALL" && this.ram.get(hijack) === load) {
      let top = 0;
      for (let a of this.ram.keys()) a >= load && a < load + size && (top = Math.max(top, a + 4 - load));
      this.loaded = new Uint8Array(top);
      for (let o = 0; o < top; o += 4) this.loaded.set(le32(this.ram.get(load + o) || 0), o);
      return this.startStub("stub (debug console)"), 1;
    }
    let m = /^read_addr\((0x[0-9a-f]+)\)$/.exec(cmd), out = null;
    if (m) {
      let a = Number(m[1]), off = a - 50331648, v = off >= 0 && off + 4 <= this.progmem.length ? u32le(this.progmem, off) : this.ram.get(a) ?? (a === (this.build?.hijack || HIJACK) ? this.cmdRec : this.versionWord(a));
      out = `\r
read_addr(0X${H(a)})=0X${H(v)};`;
    } else if (m = /^write_addr\((0x[0-9a-f]+),(0x[0-9a-f]+)\)$/.exec(cmd)) {
      let a = Number(m[1]), v = Number(m[2]) >>> 0;
      if (a >= 50331648 && a < 67108864) throw new Error("simulated radio: a console write reached the program flash");
      this.ram.set(a, v), out = `\r
write_addr(0X${H(a)},0X${H(v)});`;
    }
    return out && this.send(new TextEncoder().encode(`${out}\r
close slot.\r
u8PassWord 0 u8EncLevel 0 u8Enc0\r
`)), 1;
  }
  // The stub starts: a universal one drives the LED pins its parameter block names (0xA8, 0xAC) from its first
  // instruction, before CONFIG; ledPins keeps every pin a stub drove as an LED since this radio was made
  startStub(event) {
    if (this.state = "stub", this.led = "slow", this.events.push(event), this.loaded.length >= 192 && String.fromCharCode(...this.loaded.subarray(128, 132)) === "UCFG")
      for (let o of [168, 172]) this.ledPins.add(u32le(this.loaded, o));
  }
  // A word of the RAM copy of the version string (the build's ram address), else 0
  versionWord(a) {
    let build = this.build || buildNamed(this.usmart), text2 = new TextEncoder().encode(`${runtimeVersion(build, this.variant)}\0`), o = a - build.ram;
    if (o < 0 || o >= text2.length) return 0;
    let w = new Uint8Array(4);
    return w.set(text2.subarray(o, o + 4)), u32le(w, 0);
  }
  stub() {
    let ib = this.inb;
    if (ib.length < 6) return 0;
    if (ib[0] !== 2)
      return this.inb = ib.slice(1), 1;
    let op = ib[1], ln = ib[2] << 8 | ib[3];
    if (ib.length < 6 + ln) return 0;
    let p = ib.slice(6, 6 + ln);
    if (this.inb = ib.slice(6 + ln), sum82(p) !== ib[4]) return this.reply(BADSUM, new Uint8Array(0)), 1;
    let mem = (base2, flags, cs) => !(flags & 1) || base2 !== SSI_PROG && !(flags & 2 && cs === 18) ? null : base2 === SSI_PROG ? this.progmem : flags & 4 ? this.nand && this.stubCfg.flags & 1 ? this.nand : null : this.nand ? null : this.q128, blank = (sec) => sec === BLANK_SECTOR || sec.every((b) => b === 255), eccBad = (m, a, n) => m === this.nand && this.faults.nandEcc.some((x) => x >= a && x < a + n), crcOf = (sec) => sec === BLANK_SECTOR ? BLANK_CRC : crc32(sec), univ = this.loaded.length >= 192 && String.fromCharCode(...this.loaded.subarray(128, 132)) === "UCFG", be = (v) => new Uint8Array([v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255]);
    if (op === 1 && univ) {
      let run = u32le(this.loaded, 184), end = u32le(this.loaded, 188);
      this.reply(OK, concat(
        new TextEncoder().encode("C7STUB"),
        new Uint8Array([this.stubWrite ? 7 : 6, 4, 8]),
        be(65536),
        be(2056),
        new Uint8Array([this.stubCfg.board, this.stubCfg.flags]),
        be(run),
        be(this.loaded.length),
        be(end - 4100),
        be(end - 4096),
        be(end),
        be(200)
      ));
    } else if (op === 14 && univ && this.stubWrite) {
      let m = mem(u32be2(p, 0), p[4], p[5]), a = u32be2(p, 6);
      if (p.length !== 10 && p.length !== 10 + SECTOR2 || a % SECTOR2 || p[4] & -4) return this.reply(11, new Uint8Array(0)), 1;
      if (!m || this.nand && m === this.nand) return this.reply(15, new Uint8Array(0)), 1;
      if (m === this.progmem && a < 49152 && !(a === 0 && this.romEntry !== null)) throw new Error("simulated radio: a write reached the bootloader");
      if (this.faults.writeStatus) return this.reply(this.faults.writeStatus, new Uint8Array(0)), 1;
      p.length > 10 ? m.set(p.subarray(10), a) : m.fill(255, a, a + SECTOR2), this.faults.badWrite > 0 && (this.faults.badWrite--, m[a + 100] ^= 16), this.writes++, this.reply(OK, be323(crc32(m.subarray(a, a + SECTOR2))));
    } else if (op === 13 && univ) {
      if (p.length !== 16) return this.reply(11, new Uint8Array(0)), 1;
      this.configs.push(p), this.stubCfg = { board: p[12], flags: p[13] }, this.ledPins.add(p[10]).add(p[11]), this.reply(OK, new Uint8Array(0));
    } else if (op === 1) this.reply(OK, concat(new TextEncoder().encode("C7STUB"), new Uint8Array([1, 4, 8]), le32(65536)));
    else if (op === 2) {
      let a = u32be2(p, 0), n = p[4] << 8 | p[5], now = -Math.floor(performance.now() * 24e3) >>> 0;
      this.reply(OK, a === TIMER2_VALUE ? le32(now) : new Uint8Array(n));
    } else if (op === 3) {
      if (u32be2(p, 0) === WDT_EN && u32le(p, 4) === 0 && this.events.push("wdt-off"), u32be2(p, 0) === CRASH_SOFT_MARK && u32le(p, 4) === CRASH_BOOT_SOFT && this.events.push("soft-mark"), u32be2(p, 0) === SYS_SOFT_RSTN)
        return this.events.push("reset"), this.led = "off", this.softReset = !0, this.boot(), 1;
      this.reply(OK, new Uint8Array(0));
    } else if (op === 5) {
      let m = mem(u32be2(p, 0), p[4], p[5]), txn = p[6] << 8 | p[7], rxn = p[8] << 8 | p[9], tx2 = p.subarray(10, 10 + txn), body = new Uint8Array(rxn), nandBus = this.nand && u32be2(p, 0) !== SSI_PROG && p[4] & 2 && p[5] === 18;
      if (nandBus && tx2[0] === 159 && txn === 2) body = new Uint8Array([152, 226]).subarray(0, rxn);
      else if (nandBus && tx2[0] === 19) this.nandPage = tx2[1] << 16 | tx2[2] << 8 | tx2[3];
      else if (nandBus && tx2[0] === 15 && tx2[1] === 192) body[0] = eccBad(this.nand, this.nandPage * 2048, 2048) ? 32 : 0;
      else if (nandBus && tx2[0] === 3) {
        let at = this.nandPage * 2048 + (tx2[1] << 8 | tx2[2]);
        body = this.nand.subarray(at, at + rxn).slice();
      } else if (!m) body.fill(255);
      else if (tx2[0] === 159) body = new Uint8Array([200, 64, m === this.progmem ? 20 : 24]).subarray(0, rxn);
      else if (tx2[0] === 3) body = m.slice(tx2[1] << 16 | tx2[2] << 8 | tx2[3]).subarray(0, rxn);
      else if (tx2[0] === 6) this.wel = !0;
      else if (tx2[0] === 5) body[0] = this.wel ? 2 : 0;
      else if (tx2[0] === 32 || tx2[0] === 2) {
        let a = tx2[1] << 16 | tx2[2] << 8 | tx2[3];
        if (this.wel && m === this.progmem && a < 49152 && !(a < SECTOR2 && this.romEntry !== null)) throw new Error("simulated radio: a write reached the bootloader");
        if (this.wel) {
          if (tx2[0] === 32) m.fill(255, a, a + SECTOR2);
          else for (let i = 4; i < tx2.length; i++) m[a + i - 4] &= tx2[i];
          this.writes++;
        }
        this.wel = !1;
      }
      this.reply(OK, body);
    } else if (op === 7) {
      let m = mem(u32be2(p, 0), p[4], p[5]), a = u32be2(p, 6), n = p[10] << 8 | p[11];
      if (eccBad(m, a, n * SECTOR2)) return this.reply(13, new Uint8Array(0)), 1;
      let out = [];
      for (let i = 0; i < n; i++) {
        let at = a + i * SECTOR2, k = this.faults.misplace.indexOf(at);
        k >= 0 && (this.faults.misplace.splice(k, 1), at += SECTOR2);
        let sec = m ? m.subarray(at, at + SECTOR2) : BLANK_SECTOR;
        out.push(be323(crcOf(sec)), new Uint8Array([blank(sec) ? 1 : 0]));
      }
      this.reply(OK, concat(...out));
    } else if (op === 8 || op === 10)
      op === 8 && this.ledPins.add(p[0]).add(p[1]), op === 10 && (this.led = p[1] ? "sequence" : "slow"), this.reply(OK, new Uint8Array(0));
    else if (op === 9) {
      let m = mem(u32be2(p, 0), p[4], p[5]), a = u32be2(p, 6), n = p[10], packed = p[11];
      this.led = "fast";
      for (let i = 0; i < n; i++) {
        let at = a + i * SECTOR2, k = this.faults.misplace.indexOf(at);
        if (k >= 0 && (this.faults.misplace.splice(k, 1), at += SECTOR2), eccBad(m, at, SECTOR2)) return this.reply(13, new Uint8Array(0)), 1;
        let sec = m ? m.subarray(at, at + SECTOR2) : BLANK_SECTOR, crc = be323(crcOf(sec)), rec;
        if (blank(sec)) rec = concat(crc, new Uint8Array([2, 0, 0]));
        else {
          let z = packed ? encodeBlock(sec) : sec, use = packed && z.length < SECTOR2 - 16 ? z : sec;
          rec = concat(crc, new Uint8Array([use === z && packed ? 1 : 0, use.length >> 8, use.length & 255]), use);
        }
        this.reply(OK, rec);
      }
    } else this.reply(BADOP, new Uint8Array(0));
    return 1;
  }
  reply(status, body) {
    let f = concat(new Uint8Array([2, status, body.length >> 8, body.length & 255, sum82(body), 3]), body);
    this.faults.flip && body.length > 8 && this.rand() / 255 < this.faults.flip && (f[6 + (body.length >> 1)] ^= 16), this.send(f);
  }
};

// flasher/openfw.js
var CLIP = 2045, VFO = [30096, 30208], PIECE = 32, AREA_SPI = 1, AREA_MCU = 5, AREA_INFO = 9, RATE = 19e4, OpenFwError = class extends Error {
  constructor(message, code, params = void 0) {
    super(message), this.name = "OpenFwError", this.code = code, params && (this.params = params);
  }
}, supported2 = (board) => !!(board?.cps_radio_types?.length && board.family === "usb-dfu" && board.key_sha256 && Number.isInteger(board.rom_base) && board.protected?.length), typeMatches = (board, info) => !!info && (board.cps_radio_types || []).includes(info.radioType);
function recognized(board, why) {
  return why?.kind !== "openfw" ? null : supported2(board) ? typeMatches(board, why) ? "backup" : "wrong-type" : "unsupported";
}
var backupBytes = (board, radio) => board.flash_end - board.rom_base + radio.backup.spi_size;
async function readInfo(link) {
  let raw;
  try {
    raw = await link.cpsRead(AREA_INFO, 0, RADIO_INFO_LEN, 3);
  } catch (e) {
    if (e instanceof LinkError) return null;
    throw e;
  }
  let info = parseRadioInfo(raw);
  return info ? { ...info, raw } : null;
}
function newState(board, radio, info = null) {
  let spi = Math.min(radio.backup.spi_size, flashBytes(info?.flashId) || 1 / 0);
  return {
    info: null,
    rom: { base: board.rom_base, data: new Uint8Array(board.flash_end - board.rom_base).fill(255), done: 0 },
    spi: { data: new Uint8Array(spi).fill(255), done: 0 },
    stopped: null,
    // {part: "internal" | "spi", addr, why: "no answer" | "refused" | "canceled"}
    requests: 0
  };
}
function pieces(from, size, { chunk = CLIP, avoid = null } = {}) {
  let out = [];
  for (let a = from; a < size; ) {
    let n = Math.min(chunk, size - a);
    avoid && a < avoid[1] && a + n > avoid[0] && (n = a >= avoid[0] ? Math.min(PIECE, avoid[1] - a) : avoid[0] - a), out.push([a, n]), a += n;
  }
  return out;
}
async function dump(link, area, part, name, state, { avoid = null, progress = () => {
}, signal } = {}) {
  let size = part.data.length;
  for (; part.done < size; ) {
    let [[a, n]] = pieces(part.done, size, { avoid });
    if (signal?.aborted)
      return state.stopped = { part: name, addr: (part.base || 0) + a, why: "canceled" }, !1;
    let d;
    state.requests++;
    try {
      d = await link.cpsRead(area, a, n);
    } catch (e) {
      if (!(e instanceof LinkError)) throw e;
      return state.stopped = { part: name, addr: (part.base || 0) + a, why: "no answer" }, !1;
    }
    if (!d || !d.length)
      return state.stopped = { part: name, addr: (part.base || 0) + a, why: "refused" }, !1;
    let got = Math.min(d.length, n);
    part.data.set(d.subarray(0, got), a), part.done += got, progress(part.done, size);
  }
  return !0;
}
async function readBackup(link, board, radio, { state = null, progress = () => {
}, signal } = {}) {
  let info = await readInfo(link);
  if (!info) throw new OpenFwError("the radio gave no open-firmware radio info", "no-info");
  if (!typeMatches(board, info)) throw new OpenFwError(`radio type ${info.radioType} is not a ${board.name} (${board.cps_radio_types.join(", ")})`, "type", { radioType: info.radioType });
  (!state || state.info?.git !== info.git || state.info?.radioType !== info.radioType || state.info?.built !== info.built) && (state = newState(board, radio, info)), state.info = info, state.stopped = null;
  let step = (name) => (d, total) => progress(name, d, total);
  return await dump(link, AREA_MCU, state.rom, "internal", state, { progress: step("internal"), signal }) && await dump(link, AREA_SPI, state.spi, "spi", state, { avoid: VFO, progress: step("spi"), signal }), state;
}
var complete = (state) => !!state && state.rom.done === state.rom.data.length && state.spi.done === state.spi.data.length;
function bundleParts(state, board) {
  let parts = [{ file: "radio-info.bin", what: "radio-info", addr: 0, data: state.info.raw, complete: !0 }], app2 = board.app_base - board.rom_base, rom = state.rom, spi = state.spi;
  return rom.done > app2 && parts.push({ file: "internal-flash.bin", what: "internal-flash", addr: board.app_base, data: rom.data.slice(app2, rom.done), complete: rom.done === rom.data.length }), spi.done && parts.push({ file: "spi-flash.bin", what: "spi-flash", addr: 0, data: spi.data.slice(0, spi.done), complete: spi.done === spi.data.length }), parts;
}
var firmware = (info) => ({
  kind: "openfw",
  radio_type: info.radioType,
  git: info.git,
  built: info.built,
  flash_id: info.flashId === null ? null : hex(info.flashId)
});
async function keyFromImage(img, board, keyLen) {
  let [lo, hi] = board.protected[0], s = lo - board.rom_base, e = hi - board.rom_base;
  if (!board.key_sha256 || s < 0 || e > img.length) return null;
  let key2 = await findKey(img.subarray(s, e), keyLen, board.key_sha256);
  return key2 && await sha256(key2) === board.key_sha256 ? key2 : null;
}
async function codecFromImage(img, base2, board, fb2, log = null) {
  let profs = profilesFor2(board, fb2), save = (prof, segs) => segs.filter(([a]) => !(prof.placement && a === fb2.descriptor.addr)), known = await fromFlash(img, fb2, profs, base2);
  if (log?.(`codec search at known addresses: ${known ? known.profile.name : "none"} (${Object.keys(profs).length} profile(s))`), known) return { ...known, save: save(known.profile, known.segments), where: "known" };
  let moved = await fromMoved(img, fb2, profs, base2, log);
  return moved ? { profile: moved.profile, segments: moved.segments, save: save(moved.profile, moved.segments), where: hex(moved.at) } : null;
}
async function analyze2(state, board, fb2, log = null) {
  let img = state.rom.data.subarray(0, state.rom.done);
  return { key: await keyFromImage(img, board, fb2.key_len), codec: await codecFromImage(img, board.rom_base, board, fb2, log) };
}

// flasher/manual.js
var KitError = class extends Error {
};
function kitRoute(radio) {
  return { "usb-dfu": "dfu", "serial-loader": "serial" }[radio?.flash?.family] || null;
}
function missingApi(radio, task, step, { usb, serial, stub = !1 }) {
  if (task !== "install") return null;
  let backend3 = radio?.flash?.backend;
  return backend3 === "anyroad-dfu" && step === "write" ? stub ? serial ? null : "serial" : usb ? null : "usb" : backend3 === "c7000-stub" && step === "connect" ? serial ? null : "serial" : null;
}
function kitBase(manifest, boardId2) {
  let f = manifest?.image?.file || "";
  return /^[\w.+-]+\.bin$/.test(f) ? f.slice(0, -4) : `rfoundry_${boardId2}`;
}
var day = (d) => d.toISOString().slice(0, 10), kitName = (radio, when = /* @__PURE__ */ new Date()) => `RadioFoundry_${radio.name.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-|-$/g, "")}_manual_install_${day(when)}.zip`, q = (p) => `"${p}"`, stockFiles = (board) => (board?.codec?.sources || []).filter((s) => /\.bin$/i.test(s)), PYTHON_MIN = "3.8", PACKAGES = [
  ["pyserial", "the programming cable and the radio's serial port"],
  ["pyusb", "the bootloader over USB"],
  ["libusb-package", "the USB library pyusb needs, built in for Windows, macOS and Linux"],
  ["certifi", "checks downloads from GitHub"]
], hex4 = (n) => n.toString(16).toUpperCase().padStart(4, "0");
function kitSetup(route, board) {
  let [vid, pid] = board?.dfu_ids || [1155, 57105], usbId = `${hex4(vid)}:${hex4(pid)}`, pip = (py) => [`      ${py} -m venv venv`, `      ${py === "py" ? "venv\\Scripts\\python" : "venv/bin/python"} -m pip install -r requirements.txt`], L = [
    `rfoundry needs Python ${PYTHON_MIN} or later and these packages (requirements.txt). pip installs them from the`,
    "internet into a folder of their own (venv) inside this one, so nothing else on the computer changes:",
    ...PACKAGES.map(([n, why]) => `  ${n.padEnd(16)} ${why}`),
    "",
    "Unpack the zip into a folder and open a terminal in it. Then follow your system.",
    "",
    "Windows",
    `  - Install Python ${PYTHON_MIN} or later from https://www.python.org/downloads/. In the first screen of the`,
    '    installer tick "Add python.exe to PATH", then click Install Now.',
    "  - In the folder's address bar type cmd and press Enter. Check the version, then make the venv:",
    "      py --version",
    ...pip("py")
  ];
  return route === "dfu" ? L.push(
    "  - The radio's bootloader needs the WinUSB driver, once:",
    "      1. Download Zadig from https://zadig.akeo.ie and run it.",
    "      2. Put the radio in its bootloader (the steps under INSTALL below) and plug it in.",
    `      3. In Zadig's list pick "${board?.dfu_product || "Digital Radio in USB mode"}" (USB ID ${usbId.replace(":", " ")}).`,
    "         Not listed: Options > List All Devices.",
    "      4. Choose WinUSB and click Install Driver (or Replace Driver).",
    "      5. Unplug the radio, put it back in its bootloader and connect again."
  ) : L.push(
    "  - The cable's port is COM3, COM4, ...: Device Manager lists it under Ports. A cable missing there needs",
    "    the driver from its chip's maker (CH340: WCH; FTDI; CP210x: Silicon Labs; PL2303: Prolific)."
  ), L.push(
    "",
    "macOS",
    `  - Install Python ${PYTHON_MIN} or later from https://www.python.org/downloads/ (or Homebrew: brew install python).`,
    "  - In Terminal:",
    "      cd FOLDER   (type cd and a space, then drag the folder onto the window)",
    "      python3 --version",
    ...pip("python3"),
    "  - Nothing else to install: libusb-package brings the USB library, and macOS has the cable drivers."
  ), route === "serial" && L.push("  - The cable's port is /dev/cu.usbserial-... (or /dev/cu.wchusbserial-...)."), L.push(
    "",
    "Linux",
    `  - Python ${PYTHON_MIN} or later comes with the system. Debian, Ubuntu: sudo apt install python3-venv first.`,
    "  - In a terminal, in the folder:",
    "      python3 --version",
    ...pip("python3")
  ), route === "dfu" && L.push(
    `  - Let your user reach the bootloader (${usbId.toLowerCase()}), once:`,
    `      echo 'SUBSYSTEM=="usb", ATTRS{idVendor}=="${hex4(vid).toLowerCase()}", ATTRS{idProduct}=="${hex4(pid).toLowerCase()}", MODE="0666"' | sudo tee /etc/udev/rules.d/50-rfoundry-dfu.rules`,
    "      sudo udevadm control --reload-rules && sudo udevadm trigger"
  ), L.push(
    "  - Join the dialout group for the serial port, then log out and in again:",
    "      sudo usermod -aG dialout $USER"
  ), route === "serial" && L.push("  - The cable's port is /dev/ttyUSB0 (or /dev/ttyACM0)."), L.push("", "pip needs the internet. If it fails, check the connection and run the pip line again."), L;
}
function kitReadme(o) {
  let route = kitRoute(o.radio);
  if (!route) throw new KitError(`rfoundry does not install the ${o.radio.name}`);
  let name = o.radio.name, m = o.manifest || {}, img = `firmware/${o.base}.bin`, files = stockFiles(o.board), readout = route === "serial" && !files.length, stock = o.stock ? `stock/${o.stock}` : readout ? "stock/progmem.bin" : null, docs = (page2, anchor = "") => `${o.site}docs/user/${page2}.html${anchor ? "#" + anchor : ""}`, L = [], add = (...lines) => L.push(...lines), both = (args) => [`  Windows:        venv\\Scripts\\python ${args}`, `  macOS, Linux:   venv/bin/python ${args}`];
  add(
    `RadioFoundry for the ${name}: manual install kit`,
    "",
    `Made ${o.date} by ${o.site}flash/ (RadioFoundry ${o.git || "?"}).`,
    "This kit installs RadioFoundry from the command line with rfoundry, the tool the web installer is built on.",
    "Use it where the web installer can't: a browser without WebUSB or Web Serial (Safari, Firefox), or an install",
    "that keeps failing.",
    "",
    "WHAT'S INSIDE",
    "",
    `  ${img.padEnd(40)} the firmware you chose (${[m.version, m.variant].filter(Boolean).join(", ") || "RadioFoundry"})`,
    `  ${`firmware/${o.base}.json`.padEnd(40)} its manifest: rfoundry checks the image against it`
  ), o.stock && add(`  ${stock.padEnd(40)} your stock firmware file: ${route === "dfu" ? "the codec and the bootloader key" : "the codec"}`), add(
    `  ${"rfoundry.py".padEnd(40)} starts rfoundry from this folder, nothing to install`,
    `  ${"tools/, stub/".padEnd(40)} rfoundry and the tools it uses`,
    `  ${"requirements.txt".padEnd(40)} the Python packages rfoundry needs`,
    `  ${"LICENSE".padEnd(40)} MIT`,
    "",
    "Nothing here writes the radio's bootloader, so the radio's own update mode always stays available.",
    ""
  ), add("1. SET UP (ONCE)", "", ...kitSetup(route, o.board), "");
  let n = 2;
  readout ? add(
    `${n++}. READ THE CODEC FROM THE RADIO`,
    "",
    `The ${name}'s codec comes from its own program flash. If the radio runs its stock firmware, read it first`,
    "(it is also a backup: keep the file). Switch the radio off, connect the cable, run this and switch the",
    "radio on when the tool says (PORT: the cable's port, see step 1):",
    "",
    ...both(`stub/stubtool.py PORT --board ${o.board?.id || o.radio.flash.board} --progmem ${q(stock)}`),
    "",
    "It takes about a minute; three green flashes end it. Then switch the radio off and on again.",
    "A radio that runs RadioFoundry with working DMR voice keeps its codec: leave out --stock below.",
    ""
  ) : o.stock || add(
    "THE STOCK FILE",
    "",
    `The kit has no stock firmware file, which gives the codec${route === "dfu" ? " and the bootloader key" : ""}. Copy yours into the stock folder`,
    `(${files.slice(0, 3).join(", ")}${files.length > 3 ? ", ..." : ""}) and put its name in the commands below.`,
    `A radio that runs RadioFoundry with working DMR voice keeps its codec${route === "dfu" ? " and gives the key" : ""}: leave out --stock.`,
    ""
  );
  let stockArg = ` --stock ${q(stock || `stock/${files[0] || "STOCK.bin"}`)}`, port = route === "serial" ? " --port PORT" : "", options = Object.entries(o.radio.flash.fixed_options || {}).map(([name2, value]) => ` --option ${name2}=${value}`).join(""), cmd = `rfoundry.py flash ${q(img)}${stockArg}${port}${options}`;
  add(
    `${n++}. CHECK FIRST (WRITES NOTHING)`,
    "",
    ...both(`${cmd} --dry-run`),
    "",
    "rfoundry checks the image against its manifest and prints exactly what it would erase and write."
  ), route === "serial" && add(
    "Only one USB-serial cable plugged in? rfoundry finds it: you can leave out --port PORT.",
    "List the ports: venv/bin/python -m serial.tools.list_ports (Windows: venv\\Scripts\\python ...)."
  ), add("");
  let steps = o.radio.flash.bootloader || [];
  return add(`${n++}. INSTALL`, "", ...both(cmd), ""), route === "dfu" ? add(
    "Leave the radio as it is when you start: if it runs RadioFoundry, rfoundry asks it about its codec first.",
    "Then rfoundry asks you to put the radio in its bootloader:"
  ) : add(
    "A radio that runs RadioFoundry stays on: rfoundry installs over the cable with no keys to hold.",
    "Any other radio: rfoundry asks you to put it in update mode:"
  ), steps.length ? steps.forEach((s, i) => add(`  ${i + 1}. ${tOr(s, s)}`)) : add(`  rfoundry names the keys to hold. Your radio's section: ${docs("23-radios")}`), add(
    "",
    "rfoundry writes, waits for the radio to restart and checks what it reports. Keep the cable in until it",
    "says it is done.",
    ""
  ), add(
    "IF IT FAILS",
    "",
    "  - Run the same command again. The radio's update mode is never written, so it can always be reached.",
    `  - Command line troubleshooting: ${docs("20-troubleshooting", "command-line-installs-advanced")}`,
    `  - rfoundry on the command line: ${docs("02-installing", "advanced-rfoundry-on-the-command-line")}`
  ), o.community && add(`  - Ask the community: ${o.community}`), o.repo && add(`  - Report a bug: ${o.repo}/issues (paste what rfoundry printed)`), L.join(`
`) + `
`;
}
async function toolEntries(site2, root = "", fetchFn = globalThis.fetch) {
  let tool = site2?.tool;
  if (!tool?.zip) throw new KitError('this site was built without the rfoundry tool (site.json has no "tool")');
  let r = await fetchFn(`${root}${tool.zip}`);
  if (!r.ok) throw new KitError(`could not download the rfoundry tool (${r.status || "network error"})`);
  let data = new Uint8Array(await r.arrayBuffer());
  if (data.length !== tool.size || await sha256(data) !== tool.sha256)
    throw new KitError("the rfoundry tool download does not match this page (size or SHA-256): reload the page and try again");
  return unzip(data);
}
function kitEntries(tool, fw, base2, stock, text2) {
  let out = [{ name: "README.txt", data: text2.replace(/\n/g, `\r
`) }];
  out.push({ name: `firmware/${base2}.bin`, data: fw.image }, { name: `firmware/${base2}.json`, data: JSON.stringify(fw.manifest, null, 1) + `
` }), stock ? out.push({ name: `stock/${stock.name}`, data: stock.data }) : out.push({ name: "stock/PUT-YOUR-STOCK-FILE-HERE.txt", data: `Copy your stock firmware file (or program flash read) here. README.txt says which.\r
` });
  for (let [name, data] of tool) out.push({ name, data });
  return out;
}
async function makeKit(o, fetchFn = globalThis.fetch) {
  if (!o.firmware?.image) throw new KitError("no firmware yet: choose and build it first");
  let when = o.when || /* @__PURE__ */ new Date(), base2 = kitBase(o.firmware.manifest, o.radio.flash.board), stock = o.stock?.data ? { name: o.stock.name.split(/[\\/]/).pop(), data: o.stock.data } : null, text2 = kitReadme({
    radio: o.radio,
    board: o.board,
    base: base2,
    manifest: o.firmware.manifest,
    stock: stock?.name || null,
    site: o.url,
    repo: o.site?.repo,
    community: o.site?.community,
    git: o.site?.git,
    date: day(when)
  }), tool = await toolEntries(o.site, o.root, fetchFn);
  return { name: kitName(o.radio, when), bytes: await zip(kitEntries(tool, o.firmware, base2, stock, text2), when) };
}
function kitButton(args, { primary = !1, label = t("flash.kit.download"), status = null } = {}) {
  let b = button(label, async () => {
    b.disabled = !0, status?.replaceChildren(h("span", { class: "muted" }, t("flash.kit.making")));
    try {
      let kit = await makeKit(args());
      download(kit.name, kit.bytes, "application/zip"), status?.replaceChildren(h("span", {}, "\u2713 ", t("flash.kit.saved", { name: kit.name })));
    } catch (e) {
      status?.replaceChildren(h("span", { class: "kit-error" }, t("flash.kit.failed", { error: e.message })));
    }
    b.disabled = !1;
  }, { primary });
  return b;
}
function kitPanel(args, api, { pickStock = null } = {}) {
  let o = args(), route = kitRoute(o.radio), why = t(api === "usb" ? "flash.err.no_usb" : "flash.err.no_serial");
  if (!route)
    return { el: h(
      "section",
      { class: "panel kit" },
      h("h2", {}, t("flash.kit.none_title")),
      h("p", { class: "notice bad" }, why),
      h("p", {}, t("flash.kit.none", { radio: o.radio.name }))
    ), action: null };
  let status = h("p", { class: "small", "aria-live": "polite" }), files = stockFiles(o.board), stockPart = o.stock?.data ? h("li", {}, t("flash.kit.has_stock", { name: o.stock.name })) : files.length ? h(
    "li",
    {},
    t("flash.kit.no_stock", { files: files.slice(0, 3).join(", ") }),
    pickStock ? filePicker(t("flash.codec.stock_pick"), ".bin,.zip", pickStock) : null
  ) : h("li", {}, t("flash.kit.readout"));
  return { el: h(
    "section",
    { class: "panel kit" },
    h("h2", {}, t("flash.kit.title")),
    h("div", { class: "notice info" }, h("p", {}, h("strong", {}, why)), h("p", {}, t("flash.kit.lead"))),
    h(
      "ul",
      { class: "kit-list" },
      h("li", {}, t("flash.kit.has_firmware", { version: o.firmware?.manifest?.version || "", radio: o.radio.name })),
      stockPart,
      h("li", {}, t("flash.kit.has_tool")),
      h("li", {}, t("flash.kit.has_readme"))
    ),
    h("p", { class: "small muted" }, t("flash.kit.needs")),
    status
  ), action: kitButton(args, { primary: !0, status }) };
}
function kitLine(args) {
  let o = args();
  if (!kitRoute(o.radio) || !o.firmware?.image) return null;
  let status = h("span", { class: "small", "aria-live": "polite" });
  return h(
    "div",
    { class: "notice info kit-line" },
    h("p", {}, h("strong", {}, t("flash.kit.line_title")), " ", t("flash.kit.line")),
    h("div", { class: "actions" }, kitButton(args, { status }), status)
  );
}

// flasher/beta.js
var KEY = "rfoundry.betaNoticeSeen";
function showBetaNotice(doc = globalThis.document, store2 = () => globalThis.sessionStorage, now = Date.now) {
  let dlg = doc?.getElementById("beta-notice");
  if (!dlg?.showModal) return !1;
  try {
    let seen = Number(store2()?.getItem(KEY));
    if (seen && now() - seen < 432e5) return !1;
  } catch {
  }
  return dlg.addEventListener("close", () => {
    try {
      store2()?.setItem(KEY, String(now()));
    } catch {
    }
  }, { once: !0 }), dlg.showModal(), dlg.scrollTop = 0, !0;
}

// flasher/update.js
var split = (s) => String(s || "").split(",").filter(Boolean);
function releaseOf(probe2, releases) {
  let git = String(probe2.git || "").replace(/-dirty$/, ""), same2 = git ? releases.filter((e) => e.git && (e.git.startsWith(git) || git.startsWith(e.git))) : [];
  if (same2.length) return same2;
  let at = Number(probe2.version?.git_time) || 0, before = releases.filter((e) => at && e.git_time && e.git_time <= at), newest = before.reduce((a, e) => !a || e.git_time > a.git_time ? e : a, null);
  return newest ? before.filter((e) => e.version === newest.version) : [];
}
function currentBuild(probe2, radio, releases, reported, match = null) {
  let v = probe2.version || {}, old = releaseOf(probe2, releases), said2 = { probe: probe2 };
  if (v.preset && v.off !== void 0) {
    let off = split(v.off), on = match ? match.features : null, told = v.start !== void 0 ? startSwitches(v.start) : null, start = told ?? (on ? on.filter((n) => startCode(n)) : null), startAsk = told === null && match?.from_update && start?.length ? start : null, extra = { ...start ? { start } : {}, ...startAsk ? { startAsk } : {}, ...on ? { known: /* @__PURE__ */ new Set([...on, ...off]) } : {} };
    if (v.preset !== "custom") return { ...said2, kind: "preset", preset: v.preset, off, old, ...extra };
    if (on) {
      let preset2 = variantByRecord(radio, on, extra.known);
      return preset2 ? { ...said2, kind: "preset", preset: preset2, off, old, ...extra } : { ...said2, kind: "custom", off, old, ...extra };
    }
    let preset = variantOf(radio, off, old);
    if (!preset) return { ...said2, kind: "custom", off, old };
    let fromRelease = [.../* @__PURE__ */ new Set([
      ...old.flatMap((e) => [...split(e.features), ...split(e.off)]),
      ...Object.keys(START_SINCE).filter((n) => startKnownAt(n, v.git_time))
    ])].filter((n) => startCode(n) && !off.includes(n));
    return { ...said2, kind: "preset", preset, off, old, start: told ?? fromRelease };
  }
  let rep = new Set(reported), have = new Set(split(probe2.features).filter((n) => rep.has(n))), candidates = old.length ? old.map((e) => ({ id: e.variant, on: split(e.features) })) : Object.entries(radio.config).map(([id, on]) => ({ id, on })), miss = (c) => {
    let want = c.on.filter((n) => rep.has(n));
    return want.filter((n) => !have.has(n)).length + [...have].filter((n) => !want.includes(n)).length;
  }, scored = candidates.map((c) => ({ id: c.id, miss: miss(c) })).sort((a, b) => a.miss - b.miss), exact = scored.filter((c) => c.miss === 0);
  return exact.length === 1 ? { ...said2, kind: "preset", preset: exact[0].id, off: null, old } : { ...said2, kind: "unknown", guess: scored[0]?.id || "full", old };
}
function startSwitches(code) {
  let c = String(code || "").toLowerCase();
  return c && c !== "en" ? [`LANG_DEFAULT_${c.toUpperCase()}`] : [];
}
function sameVariant(on, variantOn) {
  let v = new Set(variantOn), packs = new Set(on.filter((n) => startCode(n)).map((n) => `LANG_${startCode(n).toUpperCase()}`)), mine = on.filter((n) => !startCode(n) && !(packs.has(n) && !v.has(n))), want = [...v].filter((n) => !startCode(n));
  return mine.length === want.length && mine.every((n) => v.has(n));
}
function variantByRecord(radio, on, known) {
  for (let [id, list] of Object.entries(radio.config || {}))
    if (sameVariant(on, list.filter((n) => known.has(n)))) return id;
  return null;
}
function variantOf(radio, off, old) {
  let offSet = new Set(off), universe = new Set([...off, ...old.flatMap((e) => [...split(e.features), ...split(e.off)])].filter((n) => !startCode(n)));
  for (let e of old) {
    let on = new Set(split(e.features));
    if ([...universe].every((n) => on.has(n) !== offSet.has(n))) return e.variant;
  }
  return null;
}
function knownBefore(cur, probe2) {
  return cur.known ? cur.known : cur.old.length ? /* @__PURE__ */ new Set([...cur.off || [], ...split(probe2?.features), ...cur.old.flatMap((e) => [...split(e.features), ...split(e.off)])]) : null;
}
var DROP_OK = "*drop", START_KEEP = "*start";
function planUpdate(cur, sel, decided = {}) {
  let plan2 = planSwitches(cur, sel, decided), starts = sel.features.map((f) => f.name).filter((n) => startCode(n));
  if (cur.start) {
    let keep = cur.startAsk && decided[START_KEEP] !== !0 ? cur.start.filter((n) => !cur.startAsk.includes(n)) : cur.start;
    for (let n of starts) sel.on.has(n) && !keep.includes(n) && sel.set(n, !1);
    for (let n of keep) sel.supported(n) && sel.set(n, !0);
  }
  let startAsk = cur.startAsk || [];
  return { ...plan2, startAsk, ready: plan2.ready && (!startAsk.length || START_KEEP in decided) };
}
function planSwitches(cur, sel, decided) {
  let known = knownBefore(cur, cur.probe), fresh = (names2) => known ? names2.filter((n) => !known.has(n) && sel.supported(n)) : [], variants = Object.keys(sel.radio.config), none = { needed: [], dropped: [], ask: [], ready: !0 };
  if (cur.kind === "unknown")
    return sel.useVariant(variants.includes(cur.guess) ? cur.guess : "full"), { ...none, preset: null, added: [] };
  if (cur.kind === "preset" && variants.includes(cur.preset))
    return sel.useVariant(cur.preset), { ...none, preset: cur.preset, added: fresh(sel.radio.config[cur.preset]) };
  let names = sel.features.map((f) => f.name), gitTime = cur.probe?.version?.git_time, had = (n) => cur.known ? cur.known.has(n) : startKnownAt(n, gitTime), news = fresh(names).filter((n) => !(startCode(n) && had(n))), off = /* @__PURE__ */ new Set([...cur.off || [], ...names.filter((n) => startCode(n) && !had(n))]), kept = names.filter((n) => sel.supported(n) && (!off.has(n) || sel.required(n)) && !news.includes(n));
  sel.useVariant("full"), sel.on = new Set(kept);
  for (let n of kept)
    sel.on.delete(n), sel.enable(n);
  let added = news.filter((n) => !startCode(n) && sel.on.has(n)), dropped = known && cur.off ? names.filter((n) => known.has(n) && !off.has(n) && !news.includes(n) && sel.allowed(n) && !sel.on.has(n)).map((name) => ({ name, blockers: sel.blockers(name) })) : [], ask = news.filter((n) => !startCode(n) && !sel.on.has(n));
  for (let n of ask) decided[n] !== !0 && sel.set(n, !1);
  for (let n of ask) decided[n] === !0 && sel.set(n, !0);
  let forced = ask.filter((n) => decided[n] !== !0 && sel.on.has(n)), needed = [...[...off].filter((n) => sel.on.has(n) && !news.includes(n) && !sel.required(n)), ...forced], ready = ask.every((n) => n in decided || sel.on.has(n)) && (!dropped.length || decided[DROP_OK] === !0);
  return { preset: null, added, needed, dropped, ask, ready };
}

// flasher/releases.js
var SYNCED_RELEASE_ROOT = "https://raw.githubusercontent.com/donttellmeimcute/dm32-web-cps-flasher/main/";
async function loadReleaseCatalog(root, fresh = !1) {
  let results = await Promise.allSettled([root].map(async (releaseRoot) => {
    let query = fresh ? `?check=${Date.now()}` : "", res = await fetch(`${releaseRoot}data/releases.json${query}`, {
      cache: fresh || releaseRoot === SYNCED_RELEASE_ROOT ? "no-store" : "default",
      signal: AbortSignal.timeout(4500)
    });
    if (!res.ok) throw new Error(`releases.json: HTTP ${res.status}`);
    let { releases } = await res.json();
    if (!Array.isArray(releases)) throw new Error("Invalid firmware catalog");
    return { releases, releaseRoot };
  })), catalogs = results.filter((result) => result.status === "fulfilled").map((result) => result.value);
  if (!catalogs.length) throw results[0].reason;
  let latest = /* @__PURE__ */ new Map();
  for (let { releases, releaseRoot } of catalogs) {
    let byRadio = /* @__PURE__ */ new Map();
    for (let release of releases)
      byRadio.has(release.board) || byRadio.set(release.board, []), byRadio.get(release.board).push(release);
    for (let [radio, presets] of byRadio) {
      let time = (presets.find((preset) => !preset.variant || preset.variant === "full") ?? presets[0]).git_time || 0, current = latest.get(radio);
      (!current || time > current.time || time === current.time && presets.length > current.presets.length) && latest.set(radio, { time, presets, releaseRoot });
    }
  }
  return [...latest.values()].flatMap(({ presets, releaseRoot }) => presets.map((preset) => ({ ...preset, releaseRoot })));
}

// flasher/custommodes.js
var modules = [
  ["p25", "P25"],
  ["nxdn", "NXDN"],
  ["ysf", "YSF (System Fusion)"],
  ["m17", "M17"],
  ["dstar", "D-STAR"],
  ["aprs", "APRS"],
  ["mdc1200", "MDC-1200"],
  ["rssi-graph", "RSSI"],
  ["monitor-scan", "Frequency Scan", !0],
  ["cw", "Morse", !0],
  ["satellite", "Satellite", !0]
], feature = (id) => id === "satellite" ? "SATELLITE_TLE" : id.toUpperCase().replaceAll("-", "_"), featureSet = (value) => new Set(Array.isArray(value) ? value : String(value ?? "").split(","));
function moduleOmissions(off, features) {
  if (off === void 0 && features === void 0) return /* @__PURE__ */ new Set(["satellite"]);
  let disabled = featureSet(off), enabled = featureSet(features);
  return new Set(modules.filter(([id, , experimental]) => disabled.has(feature(id)) || experimental && !enabled.has(feature(id))).map(([id]) => id));
}
function availableModules(releases) {
  let known = new Set(releases.flatMap((r) => [...featureSet(r.features), ...featureSet(r.off)]));
  return modules.filter(([id, , experimental]) => !experimental || known.has(feature(id)));
}
function moduleMissingDependency(id, omitted) {
  return (id === "m17" || id === "dstar") && !omitted.has("satellite") || id === "dstar" && omitted.has("p25") || id === "m17" && ["p25", "nxdn", "ysf"].every((mode) => omitted.has(mode)) || id === "mdc1200" && omitted.has("aprs");
}
var moduleEnabled = (id, omitted) => !omitted.has(id) && !moduleMissingDependency(id, omitted), isStandardPreset = (id) => ["p25-phase2", "full", "multimode", "dmr-fm"].includes(id), isPhase2Release = (release) => release?.variant === "p25-phase2" && ["dm32", "dm36"].includes(release.board) && featureSet(release.features).has("P25_PHASE2");
function hasDstarGaussianTx(release) {
  if (!["dm32", "dm36"].includes(release?.board)) return !1;
  let enabled = featureSet(release.features);
  return enabled.has("DSTAR") && enabled.has("DSTAR_TX_GMSK");
}
function preferredFirmwarePreset(releases, board, installedPreset = null, installedFeatures = "", installedRelease = "") {
  let available2 = releases.filter((release) => release.board === board), phase2 = available2.some(isPhase2Release);
  if (installedPreset === "custom") {
    let installed = featureSet(installedFeatures);
    if (phase2 && (installed.has("P25_PHASE2") || /-p25p2$/.test(installedRelease))) return "p25-phase2";
    let full = available2.find((release) => (release.variant || "full") === "full"), enabled = featureSet(full?.features);
    return full && installed.size === enabled.size && [...installed].every((name) => enabled.has(name)) ? phase2 ? "p25-phase2" : "full" : "custom";
  }
  return installedPreset && installedPreset !== "full" && available2.some((release) => (release.variant || "full") === installedPreset && (installedPreset !== "p25-phase2" || isPhase2Release(release))) ? installedPreset : phase2 ? "p25-phase2" : "full";
}
function phase2Omissions(release) {
  if (!isPhase2Release(release)) return [];
  let enabled = featureSet(release.features);
  return ["M17", "DMR_REPLAY"].filter((name) => !enabled.has(name));
}
function customFirmwareRelease(releases, omitted) {
  return releases.find((release) => {
    let preset = release.variant || "full";
    if (preset === "p25-phase2" || !isStandardPreset(preset) && !preset.startsWith("modes-")) return !1;
    let enabled = featureSet(release.features);
    return modules.every(([id]) => enabled.has(feature(id)) === moduleEnabled(id, omitted));
  });
}
function localBuildCommand(omitted) {
  let command = ["python3 tools/build_current.py"];
  for (let [id] of modules)
    id === "satellite" && !omitted.has(id) && command.push(`--with ${id}`), id !== "satellite" && omitted.has(id) && command.push(`--without ${id}`);
  return command.join(" ");
}

// flasher/origversion.js
var ORIGINAL = "original", BOOTLOADER = "bootloader";
function parseVersion(data) {
  if (!data || data.length !== 4 || data[0] !== 86) return null;
  let n = [data[1] >> 4, data[1] & 15, data[2] >> 4, data[2] & 15, data[3] >> 4, data[3] & 15];
  return n[0] || n[3] || n.some((x) => x > 9) ? null : `${n[1]}${n[2]}.${n[4]}${n[5]}`;
}
function answerKind(data) {
  let version = parseVersion(data);
  return version ? { kind: ORIGINAL, version } : data?.length === 4 && data[0] === 84 ? { kind: BOOTLOADER, version: null } : { kind: null, version: null };
}
var norm = (x) => String(x || "").split(/\s+/).filter(Boolean).join(" ");
function runsOriginal(spec, interfaces) {
  let want = norm(spec?.interface);
  return !!want && (interfaces || []).some((i) => i && norm(i) === want);
}
function choiceFor(spec, version) {
  return !spec || !version ? null : spec.major[version.split(".")[0]] ?? null;
}
async function readDfuInfo(transport, { log = () => {
} } = {}) {
  let status = async () => {
    let r2 = await transport.in(3, 6);
    if (r2.length !== 6) throw new Error("short GETSTATUS reply");
    return { status: r2[0], state: r2[4] };
  }, idle = async () => {
    let { state } = await status();
    state === 10 ? await transport.out(4, 0) : state !== 2 && await transport.out(6, 0);
  }, data;
  try {
    await idle(), await transport.out(1, 0, new Uint8Array([162, 2]));
    let a = await status(), b = await status();
    if (a.status || a.state !== 4 || b.status || b.state !== 5) {
      log(`no version: the device answered states ${a.state}, ${b.state}`);
      try {
        await idle();
      } catch {
      }
      return { kind: null, version: null };
    }
    await transport.out(6, 0), data = await transport.in(2, 1024);
  } catch (e) {
    return log(`no version: ${e?.message || e}`), { kind: null, version: null };
  }
  let r = answerKind(data);
  return r.kind || log(`no version: the answer is ${Array.from(data.subarray(0, 16), (x) => x.toString(16).padStart(2, "0")).join("")}`), r;
}
function hwoptAction(opts, name, choice) {
  let option = opts.findIndex((o2) => o2.name === name);
  if (option < 0) return { action: "missing", option: null, choice: null, held: null };
  let o = opts[option], c = o.choices.indexOf(choice);
  return c < 0 ? { action: "missing", option, choice: null, held: null } : o.value < 0 ? { action: "store", option, choice: c, held: null } : o.value >= o.choices.length ? { action: "missing", option, choice: c, held: null } : { action: o.value === c ? "same" : "mismatch", option, choice: c, held: o.choices[o.value] };
}
function pendingHwopt(opts) {
  let i = opts.findIndex((o) => o.state === "ask" || o.state === "restart");
  return i < 0 ? null : { option: i, ...opts[i] };
}
function majorsFor(spec, choice) {
  return Object.entries(spec?.major || {}).filter(([, c]) => c === choice).map(([m]) => m).sort();
}

// flasher/origbackup.js
var DNLOAD2 = 1, UPLOAD = 2, GETSTATUS2 = 3, CLRSTATUS2 = 4, ABORT2 = 6, ST_IDLE2 = 2, ST_DNBUSY2 = 4, ST_DNIDLE2 = 5, ST_ERROR2 = 10, BLOCK3 = 1024, MIRROR_SIZES = [65535, 32768, 16384, 8192, 4096], BYTES_PER_S = 47e3, BackupRefused = class extends Error {
}, same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]), Guard = class {
  constructor(transport, { original }) {
    this.t = transport, this.original = original, this.programMode = !1;
  }
  allowedCommand(d) {
    return d.length === 2 && d[0] === 162 || d.length === 5 && d[0] === 33 || same(d, [145, 1]) ? !0 : this.original && same(d, [145, 5]);
  }
  async out(request, value, data = new Uint8Array(0)) {
    if (!(request === CLRSTATUS2 || request === ABORT2 ? value === 0 && !data.length : request === DNLOAD2 && value === 0 && data.length > 0 && this.allowedCommand(data))) throw new BackupRefused(`refused: request ${request}, block ${value}, ${data.length} bytes [${toHex(data.subarray(0, 2))}]`);
    return request === DNLOAD2 && same(data, [145, 1]) && (this.programMode = !0), this.t.out(request, value, data);
  }
  async in(request, length, value = 0) {
    if (!(request === GETSTATUS2 ? length === 6 && value === 0 : request === UPLOAD && value !== 1 && (length <= BLOCK3 || value === 2 && !this.programMode && length <= 65535))) throw new BackupRefused(`refused: IN request ${request}, block ${value}, ${length} bytes`);
    return this.t.in(request, length, value);
  }
};
function deviceKind(board, fingerprint) {
  let ifs = fingerprint?.interfaces || [];
  return runsOriginal(board.original_version, ifs) ? "original" : runsOriginal({ interface: board.original_backup?.loader_interface }, ifs) ? "bootloader" : null;
}
var spiSeconds = (n) => Math.ceil(n / BYTES_PER_S);
function spiSize(spec, kind, choice) {
  if (choice === "none") return 0;
  let want = choice === "quick" ? spec.quick : spec.spi;
  return kind === "bootloader" ? Math.min(want, spec.loader_spi) : want;
}
var Session = class {
  constructor(guard) {
    this.g = guard;
  }
  async status() {
    let r = await this.g.in(GETSTATUS2, 6);
    return { status: r[0], state: r[4] };
  }
  async idle() {
    let { state } = await this.status();
    state === ST_ERROR2 ? await this.g.out(CLRSTATUS2, 0) : state !== ST_IDLE2 && await this.g.out(ABORT2, 0);
  }
  // a block 0 command: DNLOAD, GETSTATUS (busy: it runs after this reply), GETSTATUS (done), ABORT
  async command(bytes) {
    await this.g.out(DNLOAD2, 0, new Uint8Array(bytes));
    let a = await this.status(), b = await this.status();
    if (a.status || a.state !== ST_DNBUSY2 || b.status || b.state !== ST_DNIDLE2)
      throw new Error(`command ${toHex(bytes)}: states ${a.state}, ${b.state}`);
    await this.g.out(ABORT2, 0);
  }
  async info(ss) {
    return await this.command([162, ss]), await this.g.in(UPLOAD, BLOCK3, 0);
  }
  // One snapshot of the internal flash from 0x08000000, before program mode; the largest the host passes
  async mirror(max, log) {
    for (let n of MIRROR_SIZES.filter((x) => x <= max))
      try {
        let d = await this.g.in(UPLOAD, n, 2);
        if (await this.g.out(ABORT2, 0), d.length) return d;
      } catch (e) {
        if (e instanceof BackupRefused) throw e;
        log(`internal flash read of ${n} bytes: ${e?.message || e}`);
        try {
          await this.idle();
        } catch {
        }
      }
    return null;
  }
  async spi(size, { progress, signal }) {
    await this.command([145, 1]), await this.command([33, 0, 0, 0, 0]);
    let out = new Uint8Array(size), done = 0;
    for (let b = 2; done < size && !signal?.aborted; b++) {
      let d = await this.g.in(UPLOAD, BLOCK3, b);
      if (d.length !== BLOCK3) throw new Error(`SPI block ${b}: ${d.length} bytes`);
      out.set(d.subarray(0, Math.min(BLOCK3, size - done)), done), done += BLOCK3, progress(Math.min(done, size), size);
    }
    return await this.g.out(ABORT2, 0), { data: out.subarray(0, Math.min(done, size)), complete: done >= size };
  }
  // 91 05: the original firmware restarts before it answers, so a failed GETSTATUS is the success
  async restart() {
    await this.g.out(DNLOAD2, 0, new Uint8Array([145, 5]));
    try {
      await this.status();
    } catch {
      return !0;
    }
    try {
      await this.status();
    } catch {
      return !0;
    }
    return !1;
  }
};
async function readOriginal(transport, board, kind, { spi = "full", progress = () => {
}, signal, log = () => {
} } = {}) {
  let spec = board.original_backup;
  if (!spec || !["original", "bootloader"].includes(kind)) throw new BackupRefused("this device is not one this board backs up");
  let g = new Guard(transport, { original: kind === "original" }), s = new Session(g), parts = [];
  await s.idle();
  let infos = {};
  for (let code of spec.info) {
    let ss = parseInt(code, 16);
    try {
      infos[code] = await s.info(ss), parts.push({ file: `info/info-${code}.bin`, what: `info-${code}`, addr: ss, data: infos[code], complete: !0 });
    } catch (e) {
      if (e instanceof BackupRefused) throw e;
      log(`info ${code}: ${e?.message || e}`), await s.idle().catch(() => {
      });
    }
    progress("info", Object.keys(infos).length, spec.info.length);
  }
  let v = infos["02"], version = parseVersion(v), loaderVersion = v?.length === 4 && v[0] === 84 ? toHex(v.subarray(1)) : null, u = infos["07"], uid = u?.length >= 16 ? toHex(u.subarray(4, 16)) : null, mirror = await s.mirror(spec.mirror, log);
  mirror && parts.push({ file: `bootloader-${mirror.length}.bin`, what: "internal-flash-mirror", addr: 134217728, data: mirror, complete: !0 }), progress("mirror", 1, 1);
  let size = spiSize(spec, kind, spi), restarted = !1;
  if (size) {
    let r = await s.spi(size, { progress: (d, n) => progress("spi", d, n), signal }), mb = size >= 1048576 && size % 1048576 === 0 ? `${size / 1048576}MB` : hex(size);
    parts.push({ file: size === spec.spi ? "spi-flash.bin" : `spi-flash-0-${mb}.bin`, what: "spi-flash", addr: 0, data: r.data, complete: r.complete && size === spec.spi }), kind === "original" && (restarted = await s.restart());
  }
  return { parts, version, loaderVersion, uid, programMode: kind === "bootloader" && g.programMode, restarted };
}

// flasher/netmode.js
var SERIAL_MODE_REQUEST = 83, SERIAL_MODE_URL = "http://12.255.255.254/api/usb?mode=serial", CLICK_WAIT_MS = 3e3, isNet = (d) => d.vendorId === RFOUNDRY_NET.vendorId && d.productId === RFOUNDRY_NET.productId;
async function grantedNetworkRadios(usb = globalThis.navigator?.usb) {
  if (!usb) return [];
  try {
    return (await usb.getDevices()).filter(isNet);
  } catch {
    return [];
  }
}
async function requestOverUsb(devices) {
  for (let d of devices)
    try {
      await d.open(), await d.controlTransferOut({ requestType: "vendor", recipient: "device", request: SERIAL_MODE_REQUEST, value: 0, index: 0 });
      try {
        await d.close();
      } catch {
      }
      return !0;
    } catch {
      try {
        await d.close();
      } catch {
      }
    }
  return !1;
}
function requestOverHttp(open2 = globalThis.open?.bind(globalThis)) {
  open2?.(SERIAL_MODE_URL, "_blank", "noopener");
}
async function serialPortPresent(serial = serialSupported() ? serialApi() : null) {
  if (!serial) return !1;
  try {
    return (await serial.getPorts()).some((p) => {
      let i = p.getInfo();
      return i.usbVendorId === RFOUNDRY_USB.usbVendorId && i.usbProductId === RFOUNDRY_USB.usbProductId;
    });
  } catch {
    return !1;
  }
}
async function toSerial({ usb, serial, open: open2, http = !0, ms = 8e3, step = 250, now = Date.now } = {}) {
  let start = now(), how = await requestOverUsb(await grantedNetworkRadios(usb)) ? "usb" : null;
  if (!how && http && (requestOverHttp(open2), how = "http"), !how) return { how, back: !1 };
  for (; now() - start < ms; )
    if (await sleep(step), await serialPortPresent(serial)) return { how, back: !0 };
  return { how, back: !1 };
}

// flasher/app.js
var app = document.getElementById("flasher"), NetworkModeError = class extends Error {
}, ApiError = class extends Error {
};
function errorText(e) {
  error(`${S2.task || "start"}/${stepsFor()?.[S2.step] ?? S2.step}`, e);
  let raw = e?.message || String(e);
  if (e instanceof DecisionError && e.key) return said(e.key, e.args) + (e.hint ? " " + t("flash.codec.why_not.hint") : "");
  let withRaw = (key2) => `${t(key2)} (${raw})`;
  if (e instanceof NetworkModeError) return t("flash.net.found");
  if (e instanceof CableError) return `${withRaw(`flash.cable.${e.code}`)} ${t("flash.cable.fix")}`;
  let browser = browserErrorKey(e);
  return browser ? ["flash.err.no_device", "flash.err.security", "flash.err.gesture"].includes(browser) ? t(browser) : withRaw(browser) : e instanceof DfuError && /^USB transfer/.test(raw) ? withRaw("flash.err.connection_lost") : e instanceof LinkError && /^no answer/.test(raw) ? withRaw("flash.err.no_answer") : e instanceof StubError && /not acknowledged/.test(raw) ? withRaw("flash.err.rom_no_ack") : e instanceof ApiError && /^unknown (feature|option)/i.test(raw) ? withRaw("flash.err.build_mismatch") : e instanceof TypeError && /fetch/i.test(raw) ? withRaw("flash.err.download") : raw;
}
function said(key2, args = {}) {
  return t(key2, Object.fromEntries(Object.entries(args).map(([k, v]) => [k, v?.key ? said(v.key, v.args) : v])));
}
function languageName(code) {
  try {
    return new Intl.DisplayNames([LANG], { type: "language" }).of(code) || code;
  } catch {
    return code;
  }
}
var initialState = () => ({
  task: null,
  step: 0,
  data: null,
  radio: null,
  board: null,
  selection: null,
  sim: null,
  fakeRadio: null,
  firmware: null,
  // {manifest, image, source}
  now: null,
  // what runs on the radio: {kind: "rfoundry", probe} | {kind: "stock", version} | {kind: "unknown"}, with
  // openfw: true when the user chose "Another open firmware" (explain.js nowFor), plus radioType and git
  // once a probe recognized it (openfwRecognized): then the step backs it up (openfw.js)
  openfwRead: null,
  // another open firmware's backup (openfw.readBackup), kept so a stopped read continues
  openfwFound: null,
  // what it found: {key, codec} (booleans; S.key and S.savedCodec hold them)
  openfwSaved: null,
  // the bundle it saved: {name, size}
  openfwAbort: null,
  // stops a backup that is reading
  stock: null,
  // {name, data, info: identify()}
  readout: null,
  // the internal flash read from the radio, for the flash log: {len, sha256, id} (noteReadout)
  learned: null,
  // what the original firmware's version settles (origversion.js): {version, choice, device, stored}
  key: null,
  keySource: null,
  // where the key came from (getKey), for error reports
  vendorPick: null,
  // the last vendor file picked and what was found in it (pickedStock), for error reports
  decision: null,
  backupParts: [],
  backupDone: !1,
  bundle: null,
  restoreTarget: null,
  link: null,
  packsDismissed: /* @__PURE__ */ new Set(),
  // language packs the user said no to on the build step (langsuggest.js)
  startLang: null,
  // the Radio language picked on the build step; null: on an installation the page's (langsuggest.js)
  langAdded: null,
  // the language pack that pick put in the build, taken out again when the pick changes
  customPicked: !1,
  // the Custom card picked before any feature changed
  build: null,
  // a firmware download in progress: {selection, text, error}
  firmwarePreset: "full",
  omittedModules: moduleOmissions(),
  useId: null,
  // the flash log's id for this use (see useId)
  openGroups: /* @__PURE__ */ new Set(),
  // feature groups expanded on the build step
  openTip: null
  // the feature whose ⓘ bubble is open
}), S2 = initialState(), API = "https://api.radiofoundry.org/v1/", FLASH_LOG = !1, VERSION_STORE = "rfoundry-flash-version", VERSION_REF = (() => {
  let q2 = new URLSearchParams(location.search).get("version"), ref = q2 && /^[0-9A-Fa-f]+$/.test(q2) ? q2.toLowerCase() : q2;
  try {
    return ref ? sessionStorage.setItem(VERSION_STORE, ref) : ref === "" && sessionStorage.removeItem(VERSION_STORE), sessionStorage.getItem(VERSION_STORE);
  } catch {
    return ref || null;
  }
})(), versionShort = () => refShort(VERSION_REF);
function dropVersion(redraw = !0) {
  VERSION_REF = null;
  try {
    sessionStorage.removeItem(VERSION_STORE);
  } catch {
  }
  let u = new URL(location.href);
  u.searchParams.delete("version"), history.replaceState(history.state, "", u), S2.firmware?.pinned && (S2.firmware = null), redraw ? render() : document.querySelector(".version-banner")?.remove();
}
function versionBanner() {
  if (!VERSION_REF) return null;
  let ok = validRef(VERSION_REF);
  return h(
    "div",
    { class: `notice ${ok ? "warn" : "bad"} version-banner` },
    h("p", {}, ok ? [h("b", {}, t("flash.version.title", { ref: versionShort() })), " ", t("flash.version.text")] : t("flash.version.bad", { ref: VERSION_REF })),
    h("p", {}, h("a", { href: "#", onclick: (e) => {
      e.preventDefault(), dropVersion();
    } }, t("flash.version.use_release")))
  );
}
var analysisOffer = () => null;
var radioName = (id) => fb().boards[id]?.name || S2.data?.radios?.find((r) => r.id === id || r.flash?.board === id)?.name || id || "";
function problemNotice(p, { offer = null, boardId: boardId2 = S2.board?.id } = {}) {
  S2.vendorPick = { ...S2.vendorPick || {}, problem: p };
  let vars = {
    file: p.file || t("flash.problem.this_file"),
    radio: radioName(boardId2),
    other: radioName(p.board),
    what: p.known || t("flash.codec.stock_build", { radio: radioName(boardId2) })
  }, internal = p.problem === "internal", unmapped = p.problem === "unmapped", dump2 = p.problem === "dump", { files, also } = unmapped || dump2 ? supportedFiles(fb(), boardId2) : { files: [], also: [] }, download2 = dump2 && S2.radio?.flash.stock_download ? h("a", { href: S2.radio.flash.stock_download, target: "_blank", rel: "noopener" }, t("flash.problem.dump.download")) : null, list = h("ul", { class: "supported-files" }, files.map((n) => h("li", {}, n)));
  return h(
    "div",
    { class: "notice bad problem" },
    h("strong", {}, t(`flash.problem.${p.problem}.title`, vars)),
    h(
      "p",
      {},
      t(`flash.problem.${p.problem}.text`, vars),
      internal ? [" ", t(reportingActive() ? "flash.problem.internal.reported" : "flash.problem.internal.report")] : null,
      unmapped && p.key ? [" ", t("flash.problem.unmapped.key")] : null
    ),
    p.raw ? h("details", { class: "small" }, h("summary", {}, t("flash.problem.details")), h("pre", { class: "log" }, p.raw)) : null,
    OFFER.has(p.problem) ? analysisOffer(offer, boardId2, p) : null,
    files.length ? h("p", {}, t(dump2 ? "flash.problem.dump.instead" : "flash.problem.unmapped.instead", vars), download2 ? [" ", download2] : null) : null,
    files.length ? dump2 || foldSupported(files) ? h("details", {}, h("summary", {}, t("flash.problem.unmapped.all", { n: files.length })), list) : list : null,
    also.length && !dump2 ? h("p", {}, t(files.length ? "flash.problem.unmapped.also" : "flash.problem.unmapped.only", { what: also.join("; ") })) : null,
    reportLine()
  );
}
function failureNotice(e, file = null) {
  let text2 = errorText(e), p = errorProblem(e);
  return p ? problemNotice(
    { ...p, file: p.file || file?.name || null },
    { offer: file ? offerFile({ path: file.name, data: file.data }, fb(), p.problem) : null }
  ) : errorNotice(text2);
}
async function noAnswer(link, { written = null } = {}) {
  let why = await whyNoAnswer(link, { written }), key2 = noAnswerKey(why), e = new Error(t(key2));
  return e.key = key2, e.params = why, e;
}
var useId = () => FLASH_LOG && !S2.sim ? S2.useId ||= crypto.randomUUID() : void 0, browserLanguages = () => navigator.languages?.length ? [...navigator.languages].slice(0, 5) : navigator.language ? [navigator.language] : [];
function stockLog() {
  let o = {};
  return S2.stock?.data && S2.stock.info?.sha && Object.assign(o, { stock_len: S2.stock.data.length, stock_sha256: S2.stock.info.sha, stock_id: logId(S2.stock) }), S2.readout && Object.assign(o, { readout_len: S2.readout.len, readout_sha256: S2.readout.sha256, readout_id: S2.readout.id }), o;
}
async function noteReadout(data) {
  try {
    let info = await identify(data, fb(), S2.board?.id);
    S2.readout = { len: data.length, sha256: info.sha, id: (info.known ? `known:${info.known}` : S2.now?.kind || "unidentified").slice(0, 64) }, S2.readoutBytes = data;
  } catch (e) {
    error("flash/readout hash", e);
  }
}
function flashStarted(what) {
  note("flash started", what);
  let id = useId();
  if (!id) return null;
  S2.useId = null;
  let sent = fetch(new URL("flashes", API), {
    method: "POST",
    keepalive: !0,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, tool: "web", tool_version: S2.data.site.version || "", languages: browserLanguages(), ...stockLog(), ...S2.adapter ? { adapter: S2.adapter } : {}, ...what })
  }).catch(() => {
  });
  return S2.lastFlashId = id, S2.lastStarted = { id, sent, marked: /* @__PURE__ */ new Set() };
}
async function flashMark(started, event, outcome = null) {
  !started || started.marked.has(event) || (started.marked.add(event), note("flash " + event, outcome), await started.sent, fetch(new URL(`flashes/${started.id}/events`, API), {
    method: "POST",
    keepalive: !0,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event, ...outcome ? { result: outcome.ok ? "success" : "fail", reason: (outcome.reason || "").slice(0, 300) } : {} })
  }).catch(() => {
  }));
}
async function flashFinished(started, error2 = null) {
  if (stopBars(), error2 ? errorText(error2) : note("flash finished"), !started) return;
  await started.sent;
  let body = {
    ...stockLog(),
    ...error2 ? { result: "fail", reason: errorText(error2).slice(0, 300) } : { result: "success" },
    ...S2.adapter ? { adapter: S2.adapter } : {},
    trail: trail(200).map((l) => scrub(l).slice(0, 300))
  }, json = JSON.stringify(body);
  for (; new TextEncoder().encode(json).length > 6e4 && body.trail.length; )
    body.trail.splice(0, 20), json = JSON.stringify(body);
  fetch(new URL(`flashes/${started.id}`, API), {
    method: "PATCH",
    keepalive: !0,
    headers: { "Content-Type": "application/json" },
    body: json
  }).catch(() => {
  });
}
var STEPS = {
  install: ["radio", "build", "now", "codec", "write", "done"],
  backup: ["radio", "backup"],
  restart: ["radio", "restart"],
  restore: ["bundle", "restore"],
  help: ["radio", "symptom", "recover"]
};
STEPS.update = ["update", "write", "done"];
var STUB_INSTALL = ["radio", "build", "now", "write", "done"], RECOVER_INSTALL = ["build", "codec", "write", "done"];
function stepsFor() {
  let s = S2.radio && backendOf(S2.radio).steps(S2.task, { recovering: !!S2.recovering }) || STEPS[S2.task];
  return S2.task === "update" && S2.editBuild ? [s[0], "build", ...s.slice(1)] : s;
}
var backend2 = () => backendOf(S2.radio), noScreen2 = () => hasNoScreen(S2.radio);
async function loadData() {
  let get = async (name) => (await fetch(`${ROOT}data/${name}`)).json(), [radios, features, variants, fb2, site2, dm36, releases] = await Promise.all([
    ...["radios.json", "features.json", "variants.json", "flash-boards.json", "site.json", "flash-dm36.json"].map(get),
    loadReleaseCatalog(ROOT)
  ]);
  Object.assign(fb2.boards, dm36.boards), Object.assign(fb2.c7000.boards, dm36.c7000.boards), fb2.c7000.profiles.push(...dm36.c7000.profiles), Object.assign(fb2.c7000.codec_maps, dm36.c7000.codec_maps);
  let feats = features.features.map((f) => ({ ...f, title: tOr(`feature.${f.name}.title`, f.title), help: tOr(`feature.${f.name}.help`, f.help) })), vars = variants.variants.map((v) => ({ ...v, title: tOr(`variant.${v.id}.title`, v.title), summary: tOr(`variant.${v.id}.summary`, v.summary) }));
  return {
    radios: radios.radios,
    features: feats,
    groups: features.groups,
    reported: features.reported || [],
    variants: vars,
    fb: fb2,
    site: site2,
    releases
  };
}
var fb = () => S2.sim ? S2.sim.fb : S2.data.fb, available = (r, task) => (!S2.sim?.radio || r.id === S2.sim.radio) && backendOf(r).available(r, fb(), task);
register({
  id: "anyroad-dfu",
  available: (r, fbd, task) => task === "backup" ? r.backup.rfoundry === "full" : !!fbd.boards[r.flash.board]?.key_sha256,
  // an update writes over the cable when it can, through the bootloader otherwise (its codec decided from the radio)
  steps: (task, { recovering }) => task === "update" ? STEPS.update : task !== "install" ? null : recovering ? RECOVER_INSTALL : stubRoute() ? STUB_INSTALL : null,
  views: { now: nowView, codec: codecView, write: writeView2, done: doneView2, backup: backupView2, restore: restoreView2 },
  recovery: { first: "updatemode", stock: "file", reach: null, stockText: "flash.help.fix.stock_text" }
});
var f4Board = () => S2.radio?.flash.dfu_only ? null : fb().f4stub?.boards[S2.board?.id], shortRegister = () => !!(f4Board() && S2.now?.kind === "rfoundry" && registerShort(S2.now.flashKb, f4Board().owned)), codecMoves = (probe2 = S2.now?.probe) => !!probe2?.codec && (S2.board?.codec.former || []).includes(probe2.codec), savedKept = () => !!S2.savedCodec && (!!S2.sim || !!S2.savedCodec.stored), stockGivesCodec = () => !!S2.stock && profileFor(fb().profiles, S2.stock.info?.sha, S2.board.id)?.board === S2.board.id, stubRoute = () => !!((S2.task === "install" || S2.task === "update") && f4Board() && S2.now?.kind === "rfoundry" && S2.now.stubOffer && !S2.requested && (codecPresent(S2.board, S2.now.probe?.codec) || codecMoves()) && !S2.firmware?.manifest.codec?.included && !shortRegister()), loaderOffer = () => f4Board() ? S2.now?.kind === "rfoundry" ? S2.now.stubOffer : S2.now?.afterOffer || null : null, f4Json = null, f4StubJson = async () => f4Json ||= await (await fetch(`${ROOT}data/f4-stub.json`)).json(), buildOptions = () => S2.radio?.flash.build_options || [];
var probedOption = (option, probe2) => option.values.find((value) => value.board_name === probe2.board);
function radioFromProbe(p) {
  return S2.data.radios.find((radio) => S2.data.fb.boards[radio.flash.board]?.debuglink_names.includes(p.board) && (radio.flash.build_options || []).every((option) => !radio.flash.fixed_options?.[option.name] || radio.flash.fixed_options[option.name] === probedOption(option, p)?.id));
}
function optionsFromProbe(p) {
  for (let o of buildOptions()) {
    let v = probedOption(o, p);
    v && !S2.radio.flash.fixed_options?.[o.name] && (S2.buildOptions = { ...S2.buildOptions, [o.name]: v.id });
  }
}
function optionMismatch(p) {
  for (let o of buildOptions()) {
    let v = probedOption(o, p);
    if (v && S2.buildOptions?.[o.name] && S2.buildOptions[o.name] !== v.id) return [o, v];
  }
  return null;
}
async function rfoundryNow(link, p) {
  let storage = await link.storageInfo().catch(() => null);
  storage?.region === "nomap" && note("no storage region", { flash: await link.flashSize() });
  let chip = await Promise.resolve().then(() => link.chip()).catch(() => null), uid = chip?.uid || null;
  return f4Board() ? { kind: "rfoundry", probe: p, stubOffer: await Stub.rfoundryOffer(link), flashKb: chip?.flashKb ?? null, storage, uid } : { kind: "rfoundry", probe: p, stubOffer: null, storage, uid };
}
var grantedRFoundryPorts = async () => (await serialApi().getPorts()).filter((p) => {
  let i = p.getInfo();
  return i.usbVendorId === RFOUNDRY_USB.usbVendorId && i.usbProductId === RFOUNDRY_USB.usbProductId;
});
async function connectSerial() {
  if (S2.link?.s.lost && await dropSerial(), S2.link) return S2.link;
  let stream;
  if (S2.fakeRadio) stream = S2.fakeRadio.serialStream();
  else {
    if (!serialSupported()) throw new Error(t("flash.err.no_serial"));
    if (await networkModeSeen() && !await leaveNetworkMode()) throw new NetworkModeError();
    let granted = await grantedRFoundryPorts();
    stream = granted.length ? await SerialStream.open(granted[0]) : await SerialStream.request(), useAdapter(fromSerialInfo(stream.port?.getInfo?.()));
  }
  return S2.link = new Link(stream), S2.link;
}
async function reopenRFoundryPort() {
  if (S2.fakeRadio) return S2.fakeRadio.serialStream();
  let ports = await grantedRFoundryPorts();
  if (!ports.length) throw new Error("not back yet");
  return SerialStream.open(ports[ports.length - 1]);
}
async function waitForRFoundry(ms = 2e4) {
  let end = Date.now() + ms;
  for (; Date.now() < end; ) {
    await sleep(S2.fakeRadio ? 10 : 1e3);
    let stream = null;
    try {
      stream = await reopenRFoundryPort();
      let link = new Link(stream);
      if (await probe(link))
        return S2.link = link, !0;
    } catch {
    }
    try {
      await stream?.close?.();
    } catch {
    }
  }
  return !1;
}
async function leaveNetworkMode() {
  let r = await toSerial({ http: !1, ms: CLICK_WAIT_MS });
  return r.how && switchedToSerial(), r.how !== null;
}
var netBar = null;
function switchedToSerial() {
  netBar || (netBar = h("div", { class: "notice info" }, h("p", {}, t("flash.net.switched_note"))), app.before(netBar));
}
async function networkModeSeen() {
  if (!usbSupported()) return !1;
  try {
    return (await navigator.usb.getDevices()).some((d) => d.vendorId === RFOUNDRY_NET.vendorId && d.productId === RFOUNDRY_NET.productId);
  } catch {
    return !1;
  }
}
var ANSWERED = /* @__PURE__ */ new Set(["openfw", "rfoundry-nodebug"]);
function connectHelp(e, openfw) {
  let kind = e?.params?.kind;
  return ANSWERED.has(kind) ? h("p", {}, t(kind === "rfoundry-nodebug" ? "flash.err.rfoundry_nodebug_next" : openfw)) : serialHelp();
}
function serialHelp() {
  let out = h("div"), check2 = h("a", { href: "#", class: "small", onclick: async (e) => {
    if (e.preventDefault(), !S2.fakeRadio) {
      if (!usbSupported()) return out.replaceChildren(notice(t("flash.err.no_usb"), "bad"));
      try {
        await navigator.usb.requestDevice({ filters: [RFOUNDRY_NET] }), out.replaceChildren(networkModeHelp());
      } catch (err) {
        out.replaceChildren(notice(err?.name === "NotFoundError" ? t("flash.net.none") : errorText(err)));
      }
    }
  } }, t("flash.net.check")), offer = h("a", { href: "#", class: "small", onclick: (e) => {
    if (e.preventDefault(), S2.fakeRadio) return;
    let help = networkModeHelp({ found: !1 });
    out.replaceChildren(help), help.querySelector("button")?.click();
  } }, t("flash.net.offer"));
  return h("div", {}, h("p", { class: "small" }, check2, " \xB7 ", offer), out);
}
function networkModeHelp({ found = !0 } = {}) {
  let result = h("div"), go = button(t("flash.net.switch"), async () => {
    go.disabled = !0, result.replaceChildren(h("p", { class: "muted" }, t("flash.net.switching")));
    let r = await toSerial();
    go.disabled = !1, r.back && switchedToSerial(), result.replaceChildren(notice(t(r.back ? "flash.net.switched" : "flash.net.switch_unseen"), r.back ? "ok" : ""));
  }, { primary: !0 });
  return h(
    "div",
    { class: "notice info" },
    found ? h("p", {}, h("b", {}, t("flash.net.found"))) : null,
    h("p", {}, go),
    h("p", { class: "small" }, t("flash.net.not_secure")),
    result,
    h("p", { class: "small" }, t("flash.net.manual")),
    h("ol", { class: "steps" }, h("li", {}, t("flash.net.step1")), h("li", {}, t("flash.net.step2")), h("li", {}, t("flash.net.step3")))
  );
}
function connectError(e) {
  return e instanceof NetworkModeError ? networkModeHelp() : errorNotice(errorText(e));
}
async function dropSerial() {
  try {
    await S2.link?.s.close();
  } catch {
  }
  S2.link = null;
}
async function connectBootloader() {
  if (S2.dfuReady) {
    let tr2 = S2.dfuReady;
    return S2.dfuReady = null, tr2;
  }
  if (S2.fakeRadio) {
    if (S2.fakeRadio.mode !== "bootloader") throw new Error(t("flash.err.not_in_bootloader"));
    return S2.fakeRadio.dfuTransport();
  }
  if (!usbSupported()) throw new Error(t("flash.err.no_usb"));
  let tr;
  try {
    tr = await WebUsbTransport.request(S2.board);
  } catch (e) {
    throw e instanceof NormalModeError ? new Error(t("flash.err.normal_mode")) : e;
  }
  return useAdapter(fromUsbDevice(tr.device)), tr;
}
var KEY_STORE = (id) => `rfoundry-key-${id}`, onWindows = () => /win/i.test(navigator.userAgentData?.platform || navigator.platform || ""), WINUSB_STORE = "rfoundry-winusb-ok";
function windowsDriverHelp({ failed = !1 } = {}) {
  let seen = !1;
  try {
    seen = !!localStorage.getItem(WINUSB_STORE);
  } catch {
  }
  let hex2 = (n) => n.toString(16).toUpperCase().padStart(4, "0"), usbId = S2.board.dfu_ids ? S2.board.dfu_ids.map(hex2).join(" ") : "";
  return h(
    "details",
    { class: `notice${failed ? " action" : ""}`, open: failed || !seen },
    h("summary", {}, t("flash.win.title")),
    failed ? h("p", {}, t("flash.win.failed")) : null,
    h(
      "ol",
      { class: "steps" },
      h("li", {}, t("flash.win.step1"), " ", h("a", { href: "https://zadig.akeo.ie", target: "_blank", rel: "noopener" }, "zadig.akeo.ie")),
      h("li", {}, t("flash.win.step2")),
      h("li", {}, t("flash.win.step3", { product: S2.board.dfu_product || "?", usb_id: usbId })),
      h("li", {}, t("flash.win.step4")),
      h("li", {}, t("flash.win.step5"))
    ),
    h("p", { class: "small muted" }, t("flash.win.note"))
  );
}
function savedKey(board) {
  try {
    let k = localStorage.getItem(KEY_STORE(board.id));
    return k ? fromHex(k) : null;
  } catch {
    return null;
  }
}
async function keyFromRadio(link) {
  if (S2.key || !S2.board?.key_sha256) return;
  let key2 = await readBootKey(link, S2.board, fb().key_len);
  if (key2 && (S2.key = key2, S2.keyFromRadio = !0, S2.keySource = "radio", note(...key("radio (debug link)")), !S2.sim))
    try {
      localStorage.setItem(KEY_STORE(S2.board.id), toHex(key2));
    } catch {
    }
}
async function codecFromRadio(link, probe2, status) {
  let moves = codecMoves(probe2);
  if (!codecPresent(S2.board, probe2?.codec) && !moves || S2.savedCodec?.from === "radio") return;
  let uid = S2.now?.uid || null;
  if (S2.board.keep_codec_supported && !S2.sim && !moves && await loadCodec(S2.board, fb(), { uid })) return;
  status?.replaceChildren(h("p", { class: "muted" }, t("flash.now.reading_codec")));
  let got = await readCodec(link, S2.board, fb());
  if (got) S2.savedCodec = { ...got, uid, from: "radio", stored: S2.sim ? !1 : await saveCodec(S2.board, got.segments, uid) };
  else if (moves && !S2.sim) {
    let saved = await loadCodec(S2.board, fb(), { uid, strict: !0 });
    saved && (S2.savedCodec = { ...saved, from: "browser", stored: !0 });
  }
}
async function pickedStock(f) {
  let picked = { name: f.name, size: f.data.length, sha256: await sha256(f.data) }, none = { sha: null, known: null, profile: null };
  try {
    let opened = await openVendorFile(f.name, f.data, fb(), S2.board.id), report2 = describe2(opened, fb(), S2.board.id), b = opened.best, common = {
      picked,
      opened,
      report: report2,
      analysis: analysisCandidate(opened, fb(), S2.board.id),
      problem: pickProblem(opened, S2.board.id),
      keyProblem: pickProblem(opened, S2.board.id, { need: "key" })
    };
    S2.vendorPick = { picked, opened, problem: common.problem };
    let info = b ? await identify(b.data, fb(), S2.board?.id) : none, got = b ? { name: b.path.split("/").pop(), data: b.data, ...common, match: b.match, info } : { ...f, ...common, info };
    return note(...filePicked(picked, got)), S2.picked = { name: f.name, data: f.data }, got;
  } catch (e) {
    error("flash/open file", e);
    let problem = { problem: "internal", file: f.name, raw: e.message };
    return S2.vendorPick = { picked, opened: null, problem }, { ...f, picked, report: [e.message], problem, keyProblem: problem, info: none };
  }
}
var codecOnlyFile = (st) => !!(st?.match?.profile || st?.info?.profile)?.file_radio, stockForRadio = (st) => !!st && !codecOnlyFile(st) && (st.match ? st.match.board === S2.board.id && st.match.kind !== "readout" : !!st.info?.profile && st.info.profile.board === S2.board.id);
async function getKey(board) {
  if (S2.key) return S2.key;
  if (S2.sim)
    return S2.keySource = "sim", S2.key = S2.sim.key;
  let saved = savedKey(board);
  if (saved)
    try {
      return S2.key = await checkKey(saved, board), S2.keySource = "saved", note(...key("saved in this browser")), S2.key;
    } catch {
    }
  if (!S2.stock) throw new Error(t("flash.err.need_stock_for_key"));
  let only = S2.stock.match?.profile || S2.stock.info?.profile;
  if (only?.file_radio) throw new Error(t("flash.err.codec_only_key", { file: only.name, radio: only.file_radio, board: board.name }));
  let found = S2.stock.match?.board === board.id ? S2.stock.match.key : null;
  S2.key = await checkKey(found || await deriveKey(S2.stock.data, board.key_sha256, fb()), board), S2.keySource = "file", note(...key(found ? "file (opener)" : "file (derived)"));
  try {
    localStorage.setItem(KEY_STORE(board.id), toHex(S2.key));
  } catch {
  }
  return S2.key;
}
var NO_TRANSFER = /* @__PURE__ */ new Set(["radio", "build", "bundle", "symptom", "recover", "done"]), transferStep = () => !!S2.task && !NO_TRANSFER.has(stepsFor()[S2.step]), trail2 = stepHistory(window, {
  busy: () => barsRunning() && transferStep(),
  show: (place2) => {
    if (!place2) return reset();
    let [task, step] = place2.split("/");
    S2.task = task, S2.step = Number(step), render();
  }
});
function render() {
  if (S2.openfwAbort?.abort(), trail2.sync(S2.task ? `${S2.task}/${S2.step}` : ""), app.replaceChildren(), document.querySelector(".page-head")?.classList.toggle("compact", !!S2.task), !S2.task) return app.append(...[versionBanner() || betaNotice(), startView()].filter(Boolean));
  let steps = stepsFor(), label = (s) => S2.radio && backend2().stepLabel?.(s, S2.task) || s, stepper = () => h("ol", { class: "stepper" }, stepsFor().map((s, i) => h("li", { class: i < S2.step ? "done" : "", "aria-current": i === S2.step ? "step" : !1 }, t(`flash.step.${label(s)}`)))), shown2 = stepper();
  app.append(shown2), render.stepper = () => {
    let n = stepper();
    shown2.replaceWith(n), shown2 = n;
  }, S2.sim && app.append(h("p", { class: "small muted sim-line" }, t("flash.sim.banner"))), VERSION_REF && S2.task === "install" ? app.append(versionBanner()) : S2.task === "install" && S2.step === 0 && app.append(...[betaNotice()].filter(Boolean)), S2.radio && S2.radio.status !== "supported" && S2.step > 0 && app.append(prereleaseNotice()), S2.radio && S2.variant && S2.step > 0 && app.append(...[variantWarning(variantVerdict(S2, S2.radio.flash.board))].filter(Boolean));
  let info = h("div", { class: "nav-info" }), fwd = h("div", { class: "nav-forward" });
  S2.forward = (btn, text2 = null) => {
    fwd.replaceChildren(...[btn].flat().filter(Boolean)), info.replaceChildren(...[text2].filter(Boolean));
  };
  let step = steps[S2.step];
  note(`step ${S2.task || "start"}/${step}`);
  let here = `${S2.task}/${S2.step}`;
  S2.reportStep !== here && (S2.reportResult = null), S2.reportStep = here;
  let missing = S2.radio && !S2.sim && missingApi(S2.radio, S2.task, step, { usb: usbSupported(), serial: serialSupported(), stub: stubRoute() }), view = missing && (() => S2.radio.id === "dm36" ? panel(
    t("flash.prerelease.title"),
    notice(t("flash.dm36.serial"), "info"),
    h("a", { href: ROOT + "firmware/dm36/source/dm36.md" }, t("flash.dm36.guide"))
  ) : kitView(missing)) || step === "restore" && bundleBackend(S2.bundle)?.views.restore || S2.radio && backend2().views[step] || { update: updateView, radio: radioView, build: buildView, bundle: bundleView, symptom: symptomView, recover: recoverView, restart: restartView2 }[step];
  !missing && transferStep() && app.append(h("p", { class: "notice bad" }, h("strong", {}, t("flash.stay_on_page")))), app.append(view()), app.append(h(
    "div",
    { class: "nav-bar" },
    h(
      "div",
      { class: "nav-back" },
      S2.step > 0 ? button("\u2190 " + t("flash.back"), () => {
        S2.step--, render();
      }) : null,
      h("button", { class: "btn btn-quiet", type: "button", onclick: () => reset() }, t("flash.start_over")),
      // on every step: a page stuck waiting on the radio shows no error, so no error's report button either
      // (#446). The done step has its own; the stylesheet hides this one while the step shows another
      step === "done" ? null : h("span", { class: "nav-report" }, reportButton())
    ),
    info,
    fwd
  ));
}
function betaNotice() {
  let beta = S2.data?.site?.beta, href = betaLink(beta, location.href, VERSION_REF);
  return href ? h(
    "div",
    { class: "notice info beta-notice", role: "note" },
    h("p", {}, h("strong", {}, t("flash.beta.title", { ref: beta })), " ", t("flash.beta.text")),
    h("p", {}, h("a", { href }, t("flash.beta.link", { ref: beta })))
  ) : null;
}
var experimentalText = (radio, label) => t(`flash.${radio.flash.experiment || radio.id}.${label}`, { radio: radio.name });
function prereleaseNotice() {
  let repo = S2.data.site.repo;
  return S2.radio.flash.experimental ? h(
    "div",
    { class: "notice prerelease", role: "note" },
    h("p", {}, h("strong", {}, experimentalText(S2.radio, "experimental")), " ", experimentalText(S2.radio, "notice")),
    h("p", {}, h(
      "a",
      { href: new URL(S2.radio.flash.experimental_guide || "firmware/dm36/source/dm36.md", new URL(ROOT, document.baseURI)).href },
      experimentalText(S2.radio, "guide")
    ))
  ) : h(
    "div",
    { class: "notice prerelease", role: "note" },
    h("p", {}, h("strong", {}, t("flash.prerelease.title")), " ", t("flash.prerelease.text", { radio: S2.radio.name })),
    S2.radio.flash.notice ? h("p", {}, h("strong", {}, S2.radio.flash.notice)) : null,
    repo ? h("p", {}, h("a", { href: `${repo}/issues/new/choose`, target: "_blank", rel: "noopener" }, t("flash.prerelease.link"))) : null
  );
}
function next() {
  S2.step++, render(), app.scrollIntoView({ behavior: "smooth", block: "start" });
}
async function reset() {
  await dropSerial();
  for (let b of allBackends()) await b.release?.();
  let keep = { data: S2.data, sim: S2.sim, fakeRadio: S2.fakeRadio, fakeC7: S2.fakeC7 };
  for (let k of Object.keys(S2)) delete S2[k];
  Object.assign(S2, initialState(), keep), setAdapter(null), render();
}
function startView() {
  let usb = S2.sim || usbSupported(), serial = S2.sim || serialSupported(), support = !usb && !serial ? [notice(t("flash.support.none"), "bad")] : [!usb && notice(t("flash.support.usb"), "bad"), !serial && notice(t("flash.support.serial"), "bad")].filter(Boolean);
  support.length && support.push(notice(t("flash.kit.start"), "info"));
  let choice = (task, icon) => h(
    "button",
    { class: "choice", type: "button", onclick: () => {
      S2.task = task, S2.step = 0, render();
    } },
    h("strong", {}, `${icon} ${t(`flash.task.${task}`)}`),
    h("span", { class: "small muted" }, t(`flash.task.${task}.text`))
  );
  return h(
    "div",
    { class: "flasher" },
    ...support,
    panel(
      t("flash.start.title"),
      h(
        "div",
        { class: "choice-grid" },
        choice("update", "\u27F3"),
        choice("install", "\u2913"),
        choice("backup", "\u2398"),
        choice("restore", "\u21BA"),
        choice("restart", "\u23FB"),
        choice("help", "?")
      )
    ),
    h("details", { class: "small" }, h("summary", {}, t("flash.start.privacy_title")), h("p", {}, t("flash.start.privacy"))),
    h("p", { class: "small muted" }, S2.sim ? h("a", { href: "#", onclick: (e) => {
      e.preventDefault(), location.hash = "", location.reload();
    } }, t("flash.sim.leave")) : simLinks())
  );
}
function simLinks() {
  let link = (hash, text2) => h("a", { href: hash, onclick: () => setTimeout(() => location.reload(), 0) }, text2), c7 = S2.data.radios.find((r) => r.flash.backend === "c7000-stub"), open2 = S2.data.radios.find((r) => supported2(S2.data.fb.boards[r.flash.board]));
  return [
    link("#sim", t("flash.sim.try")),
    ...open2 ? [" \xB7 ", link(`#sim=${open2.id}-openfw`, t("flash.sim.try_openfw"))] : [],
    ...c7 ? [
      " \xB7 ",
      link(`#sim=${c7.id}-stock`, t("flash.sim.try_c7000", { name: c7.model })),
      " \xB7 ",
      link(`#sim=${c7.id}`, t("flash.sim.try_c7000_rfoundry"))
    ] : []
  ];
}
var updateVersion = () => S2.firmwarePreset === "custom" ? S2.firmware?.manifest.version || selectedFirmwareRelease()?.version || t("flash.preset.custom") : VERSION_REF ? versionShort() : selectedFirmwareRelease()?.version || defaultRef(S2.data.site.branch);
async function connectForUpdate(status) {
  let stream = null, link;
  if (S2.fakeRadio) link = await connectSerial();
  else if (S2.fakeC7) link = new Link(stream = S2.fakeC7.stream, { timeout: 1200 });
  else {
    if (!serialSupported()) throw new Error(t("flash.err.no_serial"));
    if (await networkModeSeen() && !await leaveNetworkMode()) throw new NetworkModeError();
    stream = (await knownRadioPort([RFOUNDRY_USB, ...CABLES]))?.stream || await SerialStream.open(await serialApi().requestPort({ filters: [RFOUNDRY_USB, ...CABLES] })), link = new Link(stream, { timeout: 1200 });
  }
  status.replaceChildren(h("p", { class: "muted" }, t("flash.now.connecting")));
  let p, r;
  try {
    if (p = await probe(link), !p) throw await noAnswer(link);
    if (r = radioFromProbe(p), !r) throw new Error(t("flash.err.unknown_board", { board: p.board }));
  } catch (e) {
    if (stream && !S2.fakeC7) try {
      await stream.close();
    } catch {
    }
    throw e;
  }
  selectRadio(r), optionsFromProbe(p), isC7000(r, fb()) ? (adoptCable(stream, stream?.port?.getInfo?.() || {}, p), S2.now = { kind: "rfoundry", probe: p, stubOffer: null }) : (stream && (S2.link = new Link(stream), useAdapter(fromSerialInfo(stream.port?.getInfo?.()))), S2.now = await rfoundryNow(S2.link, p), await keyFromRadio(S2.link), await codecFromRadio(S2.link, p, status));
  let record = await buildRecord(p, r);
  S2.current = currentBuild(p, r, S2.data.releases.filter((x) => x.board === r.id), S2.data.reported, record), S2.decided = {}, planUpdate(S2.current, S2.selection, S2.decided);
  let installedPreset = /-p25p2$/.test(p.version?.release || "") && firmwareReleases().some(isPhase2Release) ? "p25-phase2" : S2.current.preset || p.version?.preset;
  S2.firmware = null, S2.build = null;
  let preferred = preferredFirmwarePreset(firmwareReleases(), r.id, installedPreset, p.features, p.version?.release);
  S2.firmwarePreset = preferred === "custom" ? preferredFirmwarePreset(firmwareReleases(), r.id) : preferred, S2.editBuild = !1, note("update: radio", {
    board: p.board,
    git: p.git,
    git_time: p.version?.git_time ?? null,
    said: p.version?.preset ?? null,
    start: p.version?.start ?? null,
    record: record ? record.from_update ? "update" : "yes" : "no",
    build: S2.current.kind,
    preset: S2.current.preset || S2.current.guess || null
  });
}
async function buildRecord(p, r) {
  let v = p.version || {};
  if (S2.sim || v.preset !== "custom" || v.off === void 0 || !p.git) return null;
  let q2 = new URLSearchParams({
    board: r.id,
    git: p.git,
    off: v.off,
    options: Object.entries(S2.buildOptions || {}).map(([k, x]) => `${k}=${x}`).sort().join(",")
  });
  try {
    let res = await fetch(new URL(`builds/match?${q2}`, API), { signal: AbortSignal.timeout(5e3) });
    if (!res.ok) return null;
    let j = await res.json();
    return Array.isArray(j.features) ? j : null;
  } catch {
    return null;
  }
}
function updateView() {
  let out = h("div", { class: "flasher" }), status = h("div"), draw = () => {
    if (!S2.now?.probe) {
      S2.forward(button(t("flash.update.connect"), async () => {
        try {
          await connectForUpdate(status), status.replaceChildren(), render();
        } catch (e) {
          if (await dropSerial(), await dropC7(), e?.name === "NotFoundError") return status.replaceChildren(serialHelp());
          status.replaceChildren(connectError(e), connectHelp(e, "flash.update.not_rfoundry"));
        }
      }, { primary: !0 })), out.replaceChildren(panel(
        t("flash.update.title"),
        h("p", {}, t("flash.update.lead")),
        h(
          "ol",
          { class: "steps" },
          h("li", {}, t("flash.update.step_on")),
          h("li", {}, t("flash.update.step_cable")),
          h("li", {}, t("flash.update.step_choose"))
        ),
        h(
          "p",
          { class: "small muted" },
          t("flash.update.first_install"),
          " ",
          h("a", { href: "#", onclick: (e) => {
            e.preventDefault(), S2.task = "install", S2.step = 0, render();
          } }, t("flash.update.to_install"))
        ),
        status
      ));
      return;
    }
    let p = S2.now.probe, cur = S2.current, plan2 = S2.editBuild ? { preset: S2.selection.matches(startCode), added: [], needed: [], dropped: [], ask: [], startAsk: [], ready: !0 } : planUpdate(cur, S2.selection, S2.decided);
    S2.firmware?.selection && S2.firmware.selection !== selectionKey(S2.selection) && (S2.firmware = null);
    let vtitle = (id) => t(`variant.${id}.title`) !== `variant.${id}.title` ? t(`variant.${id}.title`) : S2.data.variants.find((v) => v.id === id)?.title || id, title = (n) => S2.selection.byName[n]?.title || n, buildText = cur.kind === "unknown" && !S2.editBuild ? t("flash.update.build_unknown") : plan2.preset ? vtitle(plan2.preset) : t("flash.build.custom"), edit = button(t(S2.editBuild ? "flash.update.keep_build" : "flash.update.edit_build"), () => {
      S2.editBuild = !S2.editBuild, render();
    }, { quiet: !0 }), asks = plan2.ask.length ? h(
      "div",
      { class: "notice action update-note" },
      h("p", {}, h("b", {}, t("flash.update.new_title")), " ", t("flash.update.new_custom")),
      ...plan2.ask.map((n) => [n, S2.decided[n] !== !0 && plan2.needed.includes(n)]).map(([n, forced]) => h(
        "div",
        { class: "update-new" },
        h("span", {}, h("b", {}, title(n)), h("span", { class: "why" }, plainHelp(S2.selection.byName[n]?.help || ""))),
        h("span", { class: "update-pick" }, ...[!0, !1].map((on) => h(
          "label",
          {},
          h("input", {
            type: "radio",
            name: `new-${n}`,
            checked: forced ? on : S2.decided[n] === on,
            disabled: forced,
            onchange: () => {
              S2.decided[n] = on, draw();
            }
          }),
          " ",
          t(on ? "flash.update.turn_on" : "flash.update.leave_off")
        )))
      ))
    ) : null, added = plan2.preset && plan2.added.length ? notice(t("flash.update.new_preset", { names: plan2.added.map(title).join(", ") }), "info update-note") : null, needList = plan2.preset ? plan2.needed : [...plan2.added, ...plan2.needed], neededBy = (n) => S2.selection.features.filter((f) => S2.selection.on.has(f.name) && [...f.needs?.all || [], ...f.needs?.any || []].includes(n)).map((f) => f.title || f.name), needed = needList.length ? h(
      "div",
      { class: "notice info update-note" },
      h("p", {}, h("b", {}, t("flash.update.needed_title")), " ", t("flash.update.needed_text")),
      h("ul", {}, needList.map((n) => {
        let by = neededBy(n);
        return h(
          "li",
          {},
          h("b", {}, title(n)),
          by.length ? [" ", h("span", { class: "muted" }, t("flash.update.needed_for", { names: by.join(", ") }))] : null
        );
      }))
    ) : null, dropOk = S2.decided[DROP_OK] === !0, dropped = plan2.dropped.length ? h(
      "div",
      { class: `notice action update-note${dropOk ? " info" : ""}` },
      h(
        "p",
        {},
        h("b", {}, t("flash.update.dropped_title")),
        " ",
        t(dropOk ? "flash.update.dropped_ok" : "flash.update.dropped_text", { radio: S2.radio.name })
      ),
      h("ul", {}, plan2.dropped.map((d) => h(
        "li",
        {},
        h("b", {}, title(d.name)),
        d.blockers.length ? [" ", h("span", { class: "muted" }, t("flash.update.dropped_needs", { names: d.blockers.map(title).join(", ") }))] : null
      ))),
      dropOk ? null : h(
        "div",
        { class: "actions" },
        button(t("flash.update.drop"), () => {
          S2.decided[DROP_OK] = !0, draw();
        }),
        // straight to the build step (the Edit Build beside the build only switches this page to it), unless the
        // backup asked for first isn't made yet: then Next waits for it as usual
        button(t("flash.update.edit_build"), () => {
          S2.editBuild = !0, S2.updateBackup && backupPanel ? render() : next();
        })
      )
    ) : null, askLang = plan2.startAsk.map((n) => languageName(startCode(n))).join(", "), startAsk = plan2.startAsk.length ? h(
      "div",
      { class: `notice ${START_KEEP in S2.decided ? "info" : "action"} update-note` },
      h("p", {}, h("b", {}, t("flash.update.start_title")), " ", t("flash.update.start_text", { language: askLang })),
      h("div", { class: "update-new" }, h("span", { class: "update-pick" }, ...[!1, !0].map((keep) => h(
        "label",
        {},
        h("input", {
          type: "radio",
          name: "start-lang",
          checked: S2.decided[START_KEEP] === keep,
          onchange: () => {
            S2.decided[START_KEEP] = keep, draw();
          }
        }),
        " ",
        keep ? t("flash.update.start_keep", { language: askLang }) : t("flash.update.start_english")
      ))))
    ) : null, building = S2.build && S2.build.selection === selectionKey(S2.selection), image = S2.firmware ? notice(t("flash.build.image_ready", { what: S2.firmware.source }), "ok") : building && S2.build.error ? buildErrorNotice(S2.build.error) : building ? h("p", { class: "muted", role: "status" }, spinner(), S2.build.text) : null, backup = h(
      "label",
      { class: "toggle" },
      h("input", { type: "checkbox", checked: !!S2.updateBackup, onchange: (e) => {
        S2.updateBackup = e.target.checked, S2.c7want = null, draw();
      } }),
      h("span", {}, h("b", {}, t("flash.update.backup")), h("span", { class: "why" }, t("flash.update.backup_text"))),
      h("span")
    ), backupPanel = S2.updateBackup && !isC7000(S2.radio, fb()) && !S2.backupDone ? backupNow({ when: "before", onDone: draw }) : null, custom = S2.firmwarePreset === "custom";
    out.replaceChildren(panel(
      t("flash.update.title"),
      h(
        "dl",
        { class: "kv-list" },
        h("dt", {}, t("flash.update.radio")),
        h("dd", {}, S2.radio.name),
        h("dt", {}, t("flash.update.version")),
        h("dd", {}, t("flash.update.from_to", { from: firmwareName(p.version), to: updateVersion() }))
      ),
      firmwarePresetPicker(draw),
      firmwarePresetNotice(),
      custom ? customFirmwareOptions(draw) : null,
      backup,
      backupPanel,
      image,
      status
    ));
    let busy2 = building && !S2.build.error, go = async () => {
      if (!(!S2.firmware && custom && !selectedFirmwareRelease())) {
        if (S2.editBuild) return next();
        !S2.firmware && S2.sim && await ensureFirmware(), !S2.firmware && !S2.sim && await requestBuild(draw), S2.firmware && next();
      }
    };
    S2.forward(button(
      busy2 ? [spinner(), t("flash.nav.building")] : t(S2.editBuild ? "flash.update.to_build" : "flash.update.go"),
      go,
      { primary: !0, disabled: busy2 || custom && !S2.firmware && !selectedFirmwareRelease() || S2.updateBackup && !!backupPanel }
    ));
  };
  return draw(), out;
}
function radioView() {
  let list = h("div", { class: "choice-grid" }, S2.data.radios.map((r) => {
    let ok = available(r, S2.task === "backup" ? "backup" : "install");
    return h(
      "button",
      {
        class: "choice",
        type: "button",
        "aria-pressed": String(S2.radio?.id === r.id),
        disabled: !ok,
        onclick: () => {
          selectRadio(r), next();
        }
      },
      h("img", { src: ROOT + r.image, alt: "" }),
      h("strong", {}, r.name),
      h("span", { class: "small muted" }, r.also.join(", ")),
      h("span", { class: "small" }, r.flash.experimental && ok ? experimentalText(r, "experimental") : ok ? t(`status.${r.status}`) : t("flash.radio.not_yet")),
      r.flash.experimental && ok ? h("span", { class: "small muted" }, experimentalText(r, "card")) : null,
      ...variantLines(r)
    );
  })), rt950 = S2.task === "install" && !S2.sim;
  rt950 && list.append(rt950Card());
  let detect = button(t("flash.radio.detect"), async () => {
    status.replaceChildren(h("p", { class: "muted" }, t("flash.now.connecting")));
    try {
      let link = await connectSerial(), p = await probe(link);
      if (!p) throw await noAnswer(link);
      let r = radioFromProbe(p);
      if (!r) throw new Error(t("flash.err.unknown_board", { board: p.board }));
      selectRadio(r), optionsFromProbe(p), S2.now = await rfoundryNow(link, p), await keyFromRadio(link), await codecFromRadio(link, p, status), next();
    } catch (e) {
      await dropSerial(), status.replaceChildren(connectError(e), connectHelp(e, "flash.radio.openfw_next"));
    }
  }, { quiet: !0 }), status = h("div");
  return S2.forward(null), panel(
    t("flash.radio.title"),
    list,
    rt950 ? rt950SourceLinks() : null,
    S2.task === "help" ? null : h("p", { class: "small muted detect" }, t("flash.radio.detect_hint"), " ", detect),
    status
  );
}
var RT950_FLASHER = "https://donttellmeimcute.github.io/RT-950-Pro-Web-Flasher/", RT950_SOURCE = "https://github.com/donttellmeimcute/RT-950-Pro-Web-Flasher/blob/main/firmware/README.md", RT950_LICENSE = "https://github.com/Hertzz58/Radtel-RT950-Pro-Firmware/blob/6c4d419b71eba8e227d9c0de322a51bbb1b755fc/LICENSE";
function rt950Card() {
  return h(
    "a",
    { class: "choice", href: RT950_FLASHER, "data-radio": "rt950pro" },
    h("strong", {}, "Radtel RT-950 Pro"),
    h("span", { class: "small" }, t("flash.rt950pro.experimental")),
    h("span", { class: "small muted" }, t("flash.rt950pro.card")),
    h("span", { class: "small" }, t("flash.rt950pro.open"))
  );
}
function rt950SourceLinks() {
  return h(
    "p",
    { class: "small muted" },
    "RT-950 Pro: ",
    h("a", { href: RT950_SOURCE, target: "_blank", rel: "noopener noreferrer" }, t("flash.rt950pro.source")),
    " \xB7 ",
    h("a", { href: RT950_LICENSE, target: "_blank", rel: "noopener noreferrer" }, t("flash.rt950pro.license"))
  );
}
function variantLines(r) {
  let g = groups(r), line = (key2, vs) => vs.length ? h("span", { class: "small muted" }, t(key2, { codes: vs.map((v) => v.code).join(", ") })) : null;
  return [line("flash.radio.variants_supported", g.supported), line("flash.radio.variants_dev", g.dev), line("flash.radio.variants_none", g.none)].filter(Boolean);
}
function selectRadio(r) {
  S2.radio && S2.radio.id !== r.id && (Promise.resolve(backend2().release?.()).then(() => {
    S2.c7 = null;
  }), S2.backupDone = !1, S2.backupParts = []), S2.radio = r, S2.board = fb().boards[r.flash.board], S2.selection = new Selection(r, S2.data.features, S2.data.variants), S2.selection.useVariant("full"), S2.langAdded = null, S2.firmware = null, S2.buildOptions = { ...r.flash.fixed_options }, S2.firmwarePreset = preferredFirmwarePreset(S2.data.releases, r.id), S2.omittedModules = moduleOmissions(), S2.ownManifest = null, S2.ownImageRequest = null, S2.variant = null, S2.stockRead = null;
}
var firmwarePresetId = (release) => release.variant || "full", firmwareReleases = () => S2.data.releases.filter((r) => r.board === S2.radio.id);
function selectedFirmwareRelease() {
  return S2.firmwarePreset !== "custom" ? firmwareReleases().find((r) => firmwarePresetId(r) === S2.firmwarePreset) : customFirmwareRelease(firmwareReleases(), S2.omittedModules);
}
function firmwarePresetPicker(redraw) {
  let presets = [...new Set(firmwareReleases().filter((release) => release.variant !== "p25-phase2" || isPhase2Release(release)).map(firmwarePresetId).filter((id) => isStandardPreset(id) || id === S2.firmwarePreset))];
  return h(
    "label",
    { class: "form-row" },
    h("span", {}, t("flash.preset.label")),
    h("select", { disabled: !!S2.build && !S2.build.error, onchange: (e) => {
      S2.firmwarePreset = e.target.value, S2.firmware = null, S2.build = null, S2.c7want = null, S2.ownManifest = null, S2.ownImageRequest = null, redraw();
    } }, presets.map((id) => h(
      "option",
      { value: id, selected: id === S2.firmwarePreset },
      tOr(`flash.preset.${id}`, id)
    )))
  );
}
function firmwarePresetNotice() {
  let release = S2.firmware?.manifest || selectedFirmwareRelease(), paragraphs = [];
  if (isPhase2Release(release)) {
    let omitted = phase2Omissions(release).map((name) => tOr(`flash.phase2.omits.${name}`, name));
    paragraphs.push(h("p", {}, t("flash.phase2.receive"))), omitted.length && paragraphs.push(h("p", {}, t("flash.phase2.omits", { names: omitted.join(", ") }))), paragraphs.push(h("p", {}, t("flash.phase2.setup")));
  }
  return hasDstarGaussianTx(release) && paragraphs.push(h("p", {}, t("flash.dstar.gaussian_tx"))), paragraphs.length ? h("div", { class: "notice info" }, ...paragraphs) : null;
}
function ownFirmwareFields(redraw) {
  return [
    filePicker(t("flash.build.own_manifest"), ".json", async (f) => {
      S2.ownManifest = JSON.parse(new TextDecoder().decode(f.data));
    }),
    filePicker(t("flash.build.own_image"), ".bin", (f) => loadOwnImage(f, redraw))
  ];
}
function customFirmwareOptions(redraw) {
  let precompiled = selectedFirmwareRelease(), busy2 = !!S2.build && !S2.build.error, controls = availableModules(firmwareReleases()).map(([id, label]) => {
    let fieldId = `firmware-mode-${id}`, input = h("input", {
      id: fieldId,
      type: "checkbox",
      checked: moduleEnabled(id, S2.omittedModules),
      disabled: busy2 || moduleMissingDependency(id, S2.omittedModules),
      onchange: () => {
        input.checked ? S2.omittedModules.delete(id) : S2.omittedModules.add(id), S2.firmware = null, S2.build = null, S2.c7want = null, S2.ownManifest = null, S2.ownImageRequest = null, redraw(), document.getElementById(fieldId)?.focus();
      }
    });
    return h("label", { class: "toggle" }, input, h("span", {}, tOr(`flash.module.${id}`, label)));
  }), cmd = localBuildCommand(S2.omittedModules), own = h(
    "details",
    { class: "small", open: !precompiled },
    h("summary", {}, t("flash.build.self_title")),
    h(
      "p",
      {},
      t("flash.preset.custom_help"),
      " ",
      h("a", { href: "https://github.com/donttellmeimcute/DM32-nxdn-p25#compilar" }, t("flash.preset.instructions"))
    ),
    h("pre", {}, h("code", {}, cmd)),
    ownFirmwareFields(redraw)
  );
  return h(
    "div",
    {},
    h("fieldset", {}, h("legend", {}, t("flash.preset.modules")), controls),
    precompiled ? h("p", { role: "status" }, t("flash.preset.custom_ready", { version: precompiled.version })) : h("p", { role: "status" }, t("flash.preset.custom_missing")),
    busy2 ? null : own
  );
}
function buildView() {
  let wrap = h("div", { class: "flasher" }), go = async () => {
    !S2.firmware && S2.firmwarePreset === "custom" && !selectedFirmwareRelease() || (!S2.firmware && S2.sim && await ensureFirmware(), !S2.firmware && !S2.sim && await requestBuild(draw), S2.firmware && next());
  }, draw = () => {
    let custom = S2.firmwarePreset === "custom", rel = selectedFirmwareRelease(), busy2 = !!S2.build && !S2.build.error;
    S2.forward(button(
      busy2 ? [spinner(), t("flash.fw.loading")] : t(`flash.nav.to_${stepsFor()[S2.step + 1]}`),
      go,
      { primary: !0, disabled: busy2 || !S2.firmware && !rel && (custom || !S2.sim) }
    ));
    let image = S2.firmware ? notice(t("flash.build.image_ready", { what: S2.firmware.source }), "ok") : S2.build?.error ? buildErrorNotice(S2.build.error) : busy2 ? h("p", { class: "muted", role: "status" }, spinner(), S2.build.text) : S2.sim && !custom ? h("p", { class: "small muted" }, t("flash.sim.image")) : null;
    wrap.replaceChildren(panel(
      t("flash.fw.title"),
      firmwarePresetPicker(draw),
      firmwarePresetNotice(),
      custom ? customFirmwareOptions(draw) : rel ? h(
        "dl",
        { class: "kv-list" },
        h("dt", {}, t("flash.fw.version")),
        h("dd", {}, rel.name || rel.version),
        h("dt", {}, t("flash.fw.size")),
        h("dd", {}, t("flash.fw.kb", { n: Math.round(rel.size / 1024) })),
        h("dt", {}, "SHA-256"),
        h("dd", {}, h("code", { class: "small" }, rel.sha256))
      ) : notice(t("flash.build.no_image"), "bad"),
      custom ? null : h("p", {}, t("flash.fw.lead")),
      h("p", { class: "small muted" }, t("flash.fw.codec")),
      image,
      custom ? null : h(
        "details",
        { class: "small" },
        h("summary", {}, t("flash.build.self_title")),
        h("p", {}, S2.radio.flash.experimental ? experimentalText(S2.radio, "own_image") : t("flash.fw.self_text")),
        ownFirmwareFields(draw)
      )
    ));
  };
  return draw(), wrap;
}
var tipEscape = () => {
};
document.addEventListener("keydown", (e) => {
  e.key === "Escape" && tipEscape();
});
function plainHelp(text2) {
  let t2 = text2.replace(/\s*\([^()]*(?:\/|\.md|needs )[^()]*\)/g, "").trim();
  return t2.charAt(0).toUpperCase() + t2.slice(1);
}
var selectionKey = (sel) => `${VERSION_REF || ""}:${sel.radio.id}:${JSON.stringify(S2.buildOptions || {})}:${[...sel.on].sort().join(",")}`;
async function requestBuild(redraw) {
  let key2 = selectionKey(S2.selection), pending = S2.build = { selection: key2, text: t("flash.fw.loading") }, preset = S2.firmwarePreset, current = () => S2.build === pending && preset === S2.firmwarePreset && key2 === selectionKey(S2.selection);
  redraw();
  try {
    let catalog2 = await loadReleaseCatalog(ROOT, !0);
    if (!current()) return;
    S2.data.releases = catalog2;
    let rel = selectedFirmwareRelease();
    if (!rel) throw new Error(t("flash.build.no_image"));
    let get = async (url) => {
      let r = await fetch(rel.releaseRoot + url, { cache: "no-cache" });
      if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
      return r;
    }, [m, img] = await Promise.all([
      get(rel.manifest).then((r) => r.json()),
      get(rel.image).then((r) => r.arrayBuffer()).then((x) => new Uint8Array(x))
    ]);
    if (m.image?.sha256 !== rel.sha256 || firmwarePresetId(m) !== firmwarePresetId(rel) || m.version !== rel.version)
      throw new Error(`${rel.manifest} is not the manifest releases.json lists`);
    if (await verify(m, img, fb(), S2.board.id, S2.radio.flash?.fixed_options), !current()) return;
    S2.firmware = {
      manifest: m,
      image: img,
      source: rel.name || t("flash.fw.source", { version: m.version }),
      origin: "release",
      variant: m.variant || "full"
    }, S2.build = null;
  } catch (e) {
    current() && (S2.build.error = { text: t("flash.fw.unavailable", { error: errorText(e) }), rec: currentError() });
  }
  redraw();
}
var buildErrorNotice = (err) => err.el ||= err.fit ? notice(err.text, "bad") : errorNotice(err.text, { rec: err.rec });
async function loadOwnImage(f, redraw) {
  let request = S2.ownImageRequest = Symbol(), manifest = S2.ownManifest;
  if (startsWith(f.data, fb().magic)) {
    let st = await pickedStock(f);
    if (request !== S2.ownImageRequest) return;
    let kept = stockForRadio(st) && !st.problem;
    return kept && (S2.stock = st), alert(t(kept ? "flash.build.stock_kept" : "flash.err.stock_as_image", { radio: S2.radio.name })), redraw();
  }
  try {
    if (S2.radio.flash.experimental && !manifest) throw new Error(experimentalText(S2.radio, "own_image"));
    if (backend2().ownImage && (f = { ...f, data: await backend2().ownImage(fb(), S2.radio.flash.board, f.data) }), request !== S2.ownImageRequest) return;
    let m = manifest || await forDevBuild(S2.board, f.data), board = await verify(m, f.data, fb(), S2.board.id, S2.radio.flash?.fixed_options);
    if (request !== S2.ownImageRequest) return;
    S2.firmware = { manifest: m, image: f.data, source: f.name, origin: "own", board };
  } catch (e) {
    if (request !== S2.ownImageRequest) return;
    let text2 = errorText(e);
    alert(reportingActive() && currentError()?.eventId ? `${text2}

${t("report.reported_short")}` : text2);
  }
  redraw();
}
async function ensureFirmware() {
  if (S2.firmware) return S2.firmware;
  if (S2.sim) {
    let img = randomBytes(rng(99), 204800);
    img.set(new TextEncoder().encode("RadioFoundry"), 4096), img.set([252, 255, 1, 32], 0);
    let fs = S2.radio?.flash.first_stage;
    return fs && (img.set(fromHex(fs.head), 0), img.set(APP_ENTRY, fs.size), img.set(new TextEncoder().encode("RadioFoundry"), fs.size + 256)), S2.firmware = { manifest: await forDevBuild(S2.board, img), image: img, source: t("flash.sim.image_name") };
  }
  throw new Error(t("flash.build.no_image"));
}
function nowView() {
  let out = h("div", { class: "flasher" }), forward = S2.forward, runBackup = null, draw = () => {
    runBackup = null;
    let choice = (id, onclick) => h(
      "button",
      { class: "choice", type: "button", "aria-pressed": String(nowChoice(S2.now) === id), onclick },
      h("strong", {}, t(`flash.now.${id}`)),
      h("span", { class: "small muted" }, t(`flash.now.${id}_text`))
    ), pick = (id) => () => {
      S2.now = nowFor(id), draw();
    }, opts = h(
      "div",
      { class: "choice-grid" },
      choice("rfoundry", checkRFoundry),
      choice("stock", pick("stock")),
      choice("openfw", pick("openfw")),
      choice("unknown", pick("unknown"))
    ), detail2 = h("div");
    if (S2.now?.kind === "rfoundry" && S2.now.probe) {
      let p = S2.now.probe;
      detail2.append(
        h(
          "dl",
          { class: "kv-list" },
          h("dt", {}, t("flash.now.board")),
          h("dd", {}, p.board),
          h("dt", {}, t("flash.now.firmware")),
          h("dd", {}, firmwareName(p)),
          h("dt", {}, t("flash.now.codec")),
          h("dd", {}, codecText(p.codec))
        ),
        S2.now.storage?.region === "nomap" ? notice(t("flash.now.no_storage"), "info") : "",
        S2.backupDone ? notice(t("flash.backup.done_before"), "ok") : backupNow({ when: "before", onDone: draw, actions: (b) => {
          runBackup = b;
        } })
      );
    } else if (S2.now?.kind === "stock") {
      let versions = S2.radio.flash.stock_versions;
      detail2.append(
        h(
          "label",
          {},
          t("flash.now.which_version"),
          " ",
          h(
            "select",
            { onchange: (e) => {
              S2.now.version = e.target.value || null;
            } },
            h("option", { value: "" }, t("flash.now.version_unknown")),
            versions.map((v) => h("option", { value: v, selected: S2.now.version === v }, v))
          )
        ),
        notice(t(S2.radio.backup.stock === "none" ? "flash.now.stock_backup_later" : "flash.now.stock_backup_planned"), "info")
      );
    } else openfwShown() && detail2.append(openfwDetail({ draw, check: checkRFoundry, setRun: (b) => {
      runBackup = b;
    } }));
    S2.board.original_version && openfwShown() && detail2.append(notice(t("flash.hwopt.ahead", { option: S2.board.original_version.hwopt }), "warn")), S2.board.original_version && (S2.now?.kind === "stock" || S2.now?.kind === "unknown" && !openfwShown()) && (S2.board.original_backup && detail2.append(originalBackupPanel()), detail2.append(originalVersionPanel())), out.replaceChildren(panel(t("flash.now.title"), opts, detail2, status));
    let skip = (S2.now?.kind === "rfoundry" || openfwRecognizedNow()) && !S2.backupDone && runBackup;
    S2.now && render.stepper?.(), forward(skip ? [button(t("flash.nav.skip_backup"), next, { quiet: !0 }), runBackup] : button(t("flash.nav.to_codec"), next, { primary: !0, disabled: !S2.now || S2.now.kind === "rfoundry" && !S2.now.probe }));
  }, status = h("div");
  async function checkRFoundry() {
    status.replaceChildren(h("p", { class: "muted" }, t("flash.now.connecting")));
    try {
      let link = await connectSerial(), p = await probe(link);
      if (!p) throw await noAnswer(link);
      if (!S2.board.debuglink_names.includes(p.board)) throw new Error(t("flash.err.wrong_board", { board: p.board, name: S2.board.name }));
      let odd = optionMismatch(p);
      if (odd) throw new Error(t("flash.err.wrong_option", { board: p.board, option: odd[0].title.toLowerCase(), value: odd[1].title }));
      S2.now = await rfoundryNow(link, p), await keyFromRadio(link), await codecFromRadio(link, p, status), status.replaceChildren();
    } catch (e) {
      if (await dropSerial(), openfwRecognized(e, status, draw)) return;
      let other = ANSWERED.has(e.params?.kind) ? h(
        "p",
        {},
        t("flash.now.openfw_switch"),
        " ",
        button(t("flash.now.openfw_use"), () => {
          S2.now = nowFor("openfw"), status.replaceChildren(), draw();
        })
      ) : null;
      status.replaceChildren(connectError(e), other || serialHelp());
      return;
    }
    draw();
  }
  return draw(), out;
}
function originalVersionPanel() {
  let spec = S2.board.original_version, box = h("div", { class: "notice info" }), status = h("div"), args = (L) => ({ version: L.version, option: spec.hwopt, choice: L.choice || "" }), draw = () => {
    let L = S2.learned;
    if (L?.version) return box.replaceChildren(h("p", {}, t(L.choice ? "flash.orig.found" : "flash.orig.unlisted", args(L))));
    if (read.disabled = !1, L) return box.replaceChildren(h("p", {}, t(L.bootloader ? "flash.orig.in_bootloader" : "flash.orig.none")), h("p", {}, read), status);
    box.replaceChildren(
      h("p", {}, h("b", {}, t("flash.orig.title"))),
      h("p", {}, t("flash.orig.lead")),
      h("p", {}, read),
      status
    );
  }, read = button(t("flash.orig.read"), async () => {
    read.disabled = !0, status.replaceChildren(h("p", { class: "muted" }, t("flash.orig.reading")));
    let tr = null;
    try {
      if (S2.fakeRadio) tr = S2.fakeRadio.dfuTransport();
      else {
        if (!usbSupported()) throw new Error(t("flash.err.no_usb"));
        tr = await WebUsbTransport.request(S2.board), useAdapter(fromUsbDevice(tr.device));
      }
      let fp = await tr.fingerprint?.(), r = runsOriginal(spec, fp?.interfaces) ? await readDfuInfo(new Guard(tr, { original: !0 }), { log: (m) => note("original version", { m }) }) : { kind: fp?.interfaces?.length ? BOOTLOADER : null, version: null };
      note("original version", r), S2.learned = {
        version: r.version,
        choice: choiceFor(spec, r.version),
        bootloader: r.kind === BOOTLOADER,
        device: r.version && tr.device || null,
        stored: !1
      }, status.replaceChildren(), draw();
    } catch (e) {
      status.replaceChildren(e?.name === "NotFoundError" ? h("div") : errorNotice(errorText(e))), read.disabled = !1;
    } finally {
      S2.fakeRadio || await tr?.close?.();
    }
  });
  return draw(), box;
}
var loaderProgramMode = null;
function originalBackupPanel() {
  let spec = S2.board.original_backup, box = h("div", { class: "notice info" }), status = h("div"), prog = progressBar(), choice = "full", abort = null, mins = (n) => Math.max(1, Math.round(spiSeconds(n) / 60)), radio = (value, text2) => h("label", { class: "small" }, h("input", {
    type: "radio",
    name: "orig-backup",
    value,
    checked: choice === value,
    onchange: () => {
      choice = value;
    }
  }), " ", text2), stop = button(t("flash.origbackup.stop"), () => abort?.abort(), { quiet: !0 }), run = button(t("flash.origbackup.run"), async () => {
    run.disabled = !0, status.replaceChildren(h("p", { class: "muted" }, t("flash.now.connecting")));
    let tr = null;
    abort = new AbortController();
    try {
      if (S2.fakeRadio) tr = S2.fakeRadio.dfuTransport();
      else {
        if (!usbSupported()) throw new Error(t("flash.err.no_usb"));
        tr = await WebUsbTransport.request(S2.board), useAdapter(fromUsbDevice(tr.device));
      }
      let kind = deviceKind(S2.board, await tr.fingerprint?.());
      if (!kind) throw new Error(t("flash.origbackup.unknown_device"));
      status.replaceChildren(
        prog.el,
        h("p", {}, stop),
        kind === "bootloader" ? notice(t("flash.origbackup.loader_note", { mb: spec.loader_spi / 1048576 })) : null
      );
      let res = await readOriginal(tr, S2.board, kind, {
        spi: choice,
        signal: abort.signal,
        log: (m) => note("original backup", { m }),
        progress: (what, d, n) => prog.set(d, n, t(`flash.origbackup.reading_${what}`))
      });
      if (res.programMode && (loaderProgramMode = S2.fakeRadio || tr.device), res.version && !S2.learned?.version) {
        let L = { version: res.version, choice: choiceFor(S2.board.original_version, res.version), bootloader: !1, device: null, stored: !1 };
        S2.learned = L;
      }
      let before = res.version ? { kind: "stock", version: res.version } : null, meta = {
        radio: { board: S2.board.id, name: S2.board.name, model: S2.radio.model, uid: res.uid },
        firmware_now: before || { kind: kind === "bootloader" ? "bootloader" : "unknown" },
        firmware_before: before,
        original_backup: {
          device: kind,
          version: res.version,
          loader_version: res.loaderVersion,
          spi: choice,
          restarted: res.restarted,
          browser: navigator.userAgent
        }
      }, bytes = await makeBundle(meta, res.parts, { git: S2.data.site.git, url: location.origin }), name = bundleName(meta);
      download(name, bytes, "application/zip"), note("original backup", { kind, parts: res.parts.length, size: bytes.length }), S2.originalBackup = { name, size: bytes.length, kind };
      let spi = res.parts.find((x) => x.what === "spi-flash");
      status.replaceChildren(
        notice(t("flash.origbackup.saved", { name, size: num(Math.round(bytes.length / 1024)) }), "ok"),
        spi && !spi.complete && choice === "full" ? notice(t(kind === "bootloader" ? "flash.origbackup.loader_partial" : "flash.origbackup.stopped")) : null,
        notice(t(kind === "bootloader" ? "flash.origbackup.loader_after" : res.restarted ? "flash.origbackup.restarting" : "flash.origbackup.done_normal"), "info")
      );
    } catch (e) {
      status.replaceChildren(e?.name === "NotFoundError" ? h("div") : errorNotice(errorText(e)));
    } finally {
      run.disabled = !1, abort = null, S2.fakeRadio || await tr?.close?.();
    }
  }, { primary: !0 });
  return box.append(
    h("p", {}, h("b", {}, t("flash.origbackup.title"))),
    h("p", {}, t("flash.origbackup.lead")),
    h("p", {}, radio("full", t("flash.origbackup.full", { min: mins(spec.spi) }))),
    h("p", {}, radio("quick", t("flash.origbackup.quick", { s: spiSeconds(spec.quick) }))),
    h("p", { class: "small muted" }, t("flash.origbackup.private")),
    S2.originalBackup ? notice(t("flash.origbackup.have", { name: S2.originalBackup.name }), "ok") : null,
    h("p", {}, run),
    status
  ), box;
}
var stillOriginal = (tr) => !!(S2.learned?.device && tr?.device === S2.learned.device);
async function storeLearned(link) {
  let L = S2.learned, spec = S2.board.original_version;
  if (!L?.choice || !spec || L.stored) return null;
  let args = { option: spec.hwopt, choice: L.choice, version: L.version };
  try {
    let opts = await link.hwopts(), a = hwoptAction(opts, spec.hwopt, L.choice);
    if (note("hwopt", { action: a.action, choice: L.choice }), a.action === "store") {
      await link.hwoptSet(a.option, a.choice), L.stored = !0;
      let now = (await link.hwopts())[a.option];
      return notice(t(now?.state === "restart" ? "flash.orig.stored_restart" : "flash.orig.stored", args), "ok");
    }
    return a.action === "same" ? (L.stored = !0, notice(t("flash.orig.same", args), "ok")) : a.action === "mismatch" ? notice(t("flash.orig.mismatch", { ...args, held: a.held })) : null;
  } catch (e) {
    return notice(t("flash.orig.store_failed", { ...args, error: errorText(e) }));
  }
}
async function hwoptPrompt(link) {
  let opts;
  try {
    opts = await link.hwopts();
  } catch {
    return null;
  }
  let p = pendingHwopt(opts);
  if (!p) return null;
  note("hwopt", { action: "ask", state: p.state, option: p.name });
  let spec = S2.board.original_version, box = h("div", { class: "notice warn" }), status = h("div"), restart = (o) => box.replaceChildren(
    h("p", {}, h("b", {}, t("flash.hwopt.restart_title"))),
    h("p", {}, t("flash.hwopt.restart", { option: o.name }))
  ), pick = async (i) => {
    status.replaceChildren(h("p", { class: "muted" }, t("flash.hwopt.storing")));
    let args = { option: p.name, choice: p.choices[i] };
    try {
      await link.hwoptSet(p.option, i), note("hwopt", { action: "picked", choice: p.choices[i] });
      let o = (await link.hwopts())[p.option];
      if (o?.state === "restart") return restart(o);
      box.className = "notice ok", box.replaceChildren(h("p", {}, t("flash.hwopt.stored", args)));
    } catch (e) {
      status.replaceChildren(errorNotice(t("flash.hwopt.refused", { ...args, error: errorText(e) })));
    }
  };
  if (p.state === "restart")
    return restart(p), box;
  let versions = spec?.hwopt === p.name ? p.choices.map((c) => [c, majorsFor(spec, c)]).filter(([, m]) => m.length).map(([c, m]) => `${m.map((x) => x + ".xx").join(", ")}: ${c}`).join("; ") : "";
  return box.append(
    h("p", {}, h("b", {}, t("flash.hwopt.title", { option: p.name }))),
    h("p", {}, t("flash.hwopt.lead", { option: p.name })),
    versions ? h("p", {}, t("flash.hwopt.by_version", { list: versions })) : null,
    h("p", {}, t("flash.hwopt.unsure")),
    h("p", {}, ...p.choices.flatMap((c, i) => [button(c, () => pick(i), { primary: i === 0 }), " "])),
    status
  ), box;
}
var codecText = (c) => codecPresent(S2.board, c) ? t("flash.now.codec_ok") : !c || c === "absent" ? t("flash.now.codec_none") : c;
function backupNow({ when = "task", onDone = null, actions = null } = {}) {
  let box = h("div", { class: "panel" }), prog = progressBar(), status = h("div"), internalSize = S2.board.flash_end - S2.board.app_base, choices = {
    all: { bytes: internalSize + S2.radio.backup.spi_size, what: { internal: !0, spi: "full" } },
    firmware: { bytes: internalSize, what: { internal: !0, spi: "none" } },
    codeplug: { bytes: CODEPLUG_SPAN, what: { internal: !1, spi: "codeplug" } },
    // the factory calibration is the SPI flash's security registers (readRadio: 3 x 256 bytes, over the debug link or the loader)
    calibration: { bytes: 768, what: { internal: !1, spi: "none" } }
  }, pick = "all", times = {}, viaLoader = () => !!(loaderOffer() && pick !== "codeplug"), seconds = (id) => id !== "codeplug" && id !== "calibration" && loaderOffer() ? 12 + internalSize / 5e5 + (choices[id].what.spi === "full" ? S2.radio.backup.spi_size / 28e4 : 0) : S2.readRate ? choices[id].bytes / S2.readRate : null, run = async () => {
    box.querySelectorAll("button, input").forEach((b) => {
      b.disabled = !0;
    }), runBtn.disabled = !0, status.replaceChildren(), box.append(prog.el, status);
    let started = null, bulk = null;
    try {
      let link = await connectSerial(), p = S2.now?.probe || await probe(link);
      S2.task === "backup" && (started = flashStarted({ task: "backup", source: pick, radio: S2.board.id, firmware: p.git || "", features: p.features || "" }));
      let t0 = performance.now();
      bulk = viaLoader() ? f4LoaderReader(link, { stubJson: f4StubJson, reopen: reopenRFoundryPort, board: f4Board(), onHandOver: () => {
        S2.link = null;
      } }) : null, S2.backupParts = await readRadio(link, S2.board, S2.radio, {
        what: choices[pick].what,
        readers: bulk ? [bulk] : [],
        progress: (part, d, total) => prog.set(d, total, t(`flash.backup.part.${part}`))
      });
      let got = S2.backupParts.reduce((n, x) => n + x.data.length, 0);
      !bulk?.used && got >= 65536 && (S2.readRate = got / Math.max(0.5, (performance.now() - t0) / 1e3)), S2.stock && !codecOnlyFile(S2.stock) && S2.backupParts.push({ file: "stock-firmware.bin", what: "stock-firmware", addr: 0, data: S2.stock.data, complete: !0 });
      let after = when === "after", meta = {
        radio: { board: S2.radio.id, name: S2.radio.name, model: S2.radio.model, chip: p.chip, version: p.version },
        firmware_now: { kind: "rfoundry", git: p.git, codec: p.codec, features: p.features },
        firmware_before: after && S2.now?.kind === "stock" ? { kind: "stock", version: S2.now.version, stock_file_sha256: S2.stock?.info.sha || null } : after && openfwRecognizedNow() ? { kind: "openfw", git: S2.now.git, radio_type: S2.now.radioType } : void 0,
        contents: pick,
        notes: after && S2.now?.kind !== "rfoundry" ? [t("flash.backup.note_after")] : []
      }, bytes = await makeBundle(meta, S2.backupParts, { git: S2.data.site.git, url: location.origin }), name = bundleName(meta);
      download(name, bytes, "application/zip"), S2.lastBackup = { name, data: bytes }, note("backup saved", { contents: pick, size: bytes.length, parts: S2.backupParts.map((x) => `${x.what}${x.complete ? "" : " (incomplete)"}`) }), S2.backupDone = !0, flashFinished(started);
      let incomplete = S2.backupParts.filter((x) => !x.complete && !["spi-flash", "security-registers-unchecked"].includes(x.what)).map((x) => x.file), noCal = !S2.backupParts.some((x) => x.what === "security-registers");
      if (status.append(notice(t("flash.backup.saved", { name, size: Math.round(bytes.length / 1024) }), "ok")), incomplete.length && status.append(notice(t("flash.backup.incomplete", { files: incomplete.join(", ") }))), noCal && status.append(notice(t("flash.backup.no_security"), pick === "calibration" ? "bad" : "")), bulk?.used) {
        if (prog.set(0, 1, t("flash.backup.restarting")), !await waitForRFoundry()) {
          status.append(notice(t(noScreen2() ? "flash.backup.not_back_noscreen" : "flash.backup.not_back"), "action"));
          return;
        }
        prog.el.remove();
      }
      pick === "all" && await prepareStorage(status), onDone?.();
    } catch (e) {
      flashFinished(started, e), bulk?.used && await waitForRFoundry(), await dropSerial(), status.replaceChildren(errorNotice(
        t("flash.backup.failed", { error: errorText(e) }),
        { next: t(`flash.backup.${pick === "calibration" ? "retry_how_small" : "retry_how"}${noScreen2() ? "_noscreen" : ""}`), retry: run }
      )), box.querySelectorAll("button, input").forEach((b) => {
        b.disabled = !1;
      }), runBtn.disabled = !1;
    }
  }, option = (id) => h(
    "label",
    { class: "toggle" },
    h("input", { type: "radio", name: "backup-what", checked: id === pick, onchange: () => {
      pick = id;
    } }),
    h(
      "span",
      {},
      h("b", {}, t(`flash.backup.opt.${id}`)),
      h("span", { class: "why" }, t(`flash.backup.opt.${id}_text`), " ", times[id] = h("span", {}, estimate(choices[id].bytes, seconds(id))))
    ),
    h("span")
  );
  box.append(
    h("h3", {}, t(`flash.backup.title_${when}`)),
    h("p", {}, t(when === "after" && S2.now?.kind !== "rfoundry" ? "flash.backup.after_lead" : "flash.backup.lead")),
    // what comes after it: the channel step (doneView bringChannels), on the radios migrate.js channelsWanted reads
    when === "after" && !["rfoundry", "openfw"].includes(nowChoice(S2.now)) && S2.radio?.backup?.spi_size ? h("p", {}, t("flash.backup.after_channels")) : null,
    option("all"),
    option("firmware"),
    option("codeplug"),
    option("calibration")
  );
  let runBtn = button(t("flash.backup.run"), run, { primary: !0 });
  return actions ? actions(runBtn) : box.append(h("div", { class: "actions" }, runBtn)), S2.readRate || measureRate().then(() => {
    for (let id of Object.keys(choices)) times[id]?.replaceChildren(estimate(choices[id].bytes, seconds(id)));
  }), box;
}
var openfwShown = () => nowChoice(S2.now) === "openfw" && supported2(S2.board), openfwRecognizedNow = () => nowChoice(S2.now) === "openfw" && S2.now.radioType != null;
function openfwDetail({ draw, check: check2, setRun }) {
  return openfwRecognizedNow() ? h(
    "div",
    {},
    h("p", {}, t("flash.now.openfw_found", { git: S2.now.git || "?", type: S2.now.radioType })),
    S2.backupDone ? h("div", {}, notice(S2.openfwSaved ? t("flash.backup.saved", S2.openfwSaved) : t("flash.backup.done_before"), "ok"), ...openfwFound()) : openfwBackupNow({ onDone: draw, actions: setRun })
  ) : h("p", { class: "small" }, t("flash.now.openfw_check_text"), " ", button(t("flash.now.openfw_check"), check2, { quiet: !0 }));
}
function openfwRecognized(e, status, draw) {
  let route = recognized(S2.board, e.params);
  return route !== "backup" && route !== "wrong-type" ? !1 : route === "wrong-type" ? (status.replaceChildren(
    errorNotice(t("flash.openfw.wrong_type", { type: e.params.radioType, name: S2.board.name })),
    h(
      "p",
      {},
      t("flash.openfw.wrong_type_go_on"),
      " ",
      button(t("flash.openfw.wrong_type_use"), () => {
        S2.now = nowFor("unknown"), status.replaceChildren(), draw();
      })
    )
  ), !0) : (S2.now = { ...nowFor("openfw"), radioType: e.params.radioType, git: e.params.git }, status.replaceChildren(), draw(), !0);
}
function openfwCodecNote(needs) {
  if (nowChoice(S2.now) !== "openfw" || !supported2(S2.board) || !needs.length) return null;
  let why = S2.openfwFound ? S2.openfwFound.codec ? "flash.openfw.step_no_key" : "flash.openfw.step_no_codec" : "flash.openfw.step_skipped";
  return notice(t(why), "info");
}
var openfwFound = () => S2.openfwFound ? [
  notice(t(S2.openfwFound.key ? "flash.openfw.key_found" : "flash.openfw.key_missing"), S2.openfwFound.key ? "ok" : "warn"),
  notice(t(S2.openfwFound.codec ? "flash.openfw.codec_found" : "flash.openfw.codec_missing"), S2.openfwFound.codec ? "ok" : "warn")
] : [];
function openfwBackupNow({ onDone = null, actions = null } = {}) {
  let box = h("div", { class: "panel" }), prog = progressBar(), status = h("div"), bytes = backupBytes(S2.board, S2.radio), saveBundle2 = async (st) => {
    let meta = {
      radio: { board: S2.radio.id, name: S2.radio.name, model: S2.radio.model, chip: null, version: null },
      firmware_now: firmware(st.info),
      contents: "all",
      notes: complete(st) ? [] : [t("flash.openfw.note_incomplete")]
    }, parts = bundleParts(st, S2.board);
    S2.stock && !codecOnlyFile(S2.stock) && parts.push({ file: "stock-firmware.bin", what: "stock-firmware", addr: 0, data: S2.stock.data, complete: !0 });
    let zipped = await makeBundle(meta, parts, { git: S2.data.site.git, url: location.origin }), name = bundleName(meta);
    return download(name, zipped, "application/zip"), S2.lastBackup = { name, data: zipped }, { name, size: Math.round(zipped.length / 1024) };
  }, take = async (st) => {
    let { key: key2, codec } = await analyze2(st, S2.board, fb(), (line) => note(line));
    if (key2 && (S2.key = key2, S2.keyFromRadio = !0, S2.keySource = "radio", !S2.sim))
      try {
        localStorage.setItem(KEY_STORE(S2.board.id), toHex(key2));
      } catch {
      }
    return codec && (S2.savedCodec = { profile: codec.profile, segments: codec.save, from: "radio", stored: S2.sim ? !1 : await saveCodec(S2.board, codec.save) }), note("open firmware backup", { key: !!key2, codec: codec ? `${codec.profile.name} ${codec.where}` : null, requests: st.requests, stopped: st.stopped }), S2.openfwFound = { key: !!key2, codec: !!codec }, openfwFound();
  }, savePartial = async () => {
    try {
      let s = await saveBundle2(S2.openfwRead);
      status.append(notice(t("flash.backup.saved", { name: s.name, size: s.size }), "ok"));
    } catch (e) {
      error("flash/openfw save partial", e), status.append(errorNotice(errorText(e), { retry: savePartial }));
    }
  }, partial = button(t("flash.openfw.save_partial"), savePartial, { quiet: !0 }), run = async () => {
    runBtn.disabled = !0;
    let stop = S2.openfwAbort = new AbortController();
    status.replaceChildren(h("div", { class: "actions" }, button(t("flash.openfw.stop"), () => stop.abort(), { quiet: !0 }))), box.append(prog.el);
    let started = flashStarted({ task: "backup", source: "openfw", radio: S2.board.id, firmware: S2.now?.git || "", features: "" });
    try {
      let link = await connectSerial();
      S2.openfwRead = await readBackup(link, S2.board, S2.radio, {
        state: S2.openfwRead,
        signal: stop.signal,
        progress: (part, d, total) => prog.set(d, total, t(`flash.backup.part.${part}`))
      });
      let st = S2.openfwRead, found = await take(st);
      if (st.stopped) {
        flashFinished(started, new Error(`stopped at ${hex(st.stopped.addr)}: ${st.stopped.why}`)), await dropSerial();
        let why = { "no answer": "flash.openfw.stopped", refused: "flash.openfw.refused", canceled: "flash.openfw.canceled" }[st.stopped.why];
        status.replaceChildren(
          notice(t(why, { addr: hex(st.stopped.addr), part: t(`flash.backup.part.${st.stopped.part}`) }), "action"),
          ...found,
          h("div", { class: "actions" }, partial)
        ), runBtn.textContent = t("flash.openfw.again"), runBtn.disabled = !1;
        return;
      }
      let s = await saveBundle2(st);
      S2.openfwSaved = s, S2.backupDone = !0, flashFinished(started), prog.el.remove(), status.replaceChildren(notice(t("flash.backup.saved", { name: s.name, size: s.size }), "ok"), ...found), onDone?.();
    } catch (e) {
      flashFinished(started, e), await dropSerial();
      let key2 = e instanceof OpenFwError ? e.code === "type" ? "flash.openfw.wrong_type" : "flash.openfw.no_info" : null;
      status.replaceChildren(
        errorNotice(key2 ? t(key2, { type: e.params?.radioType, name: S2.board.name }) : errorText(e), { retry: run }),
        h("p", { class: "small" }, t("flash.openfw.skip_hint"))
      ), runBtn.disabled = !1;
    }
  }, runBtn = button(t(S2.openfwRead?.stopped ? "flash.openfw.again" : "flash.openfw.run"), run, { primary: !0 });
  return box.append(
    h("h3", {}, t("flash.openfw.title")),
    h("p", {}, t("flash.openfw.lead"), " ", estimate(bytes, bytes / RATE)),
    status
  ), actions ? actions(runBtn) : box.append(h("div", { class: "actions" }, runBtn)), box;
}
async function prepareStorage(box) {
  try {
    let link = await connectSerial(), st = await link.storageInfo();
    if (note("storage region", st), st?.region !== "foreign") return;
    let line = notice(t("flash.storage.preparing"));
    box.append(line);
    let ok = await link.storageClaim();
    line.replaceWith(notice(t(ok ? "flash.storage.done" : "flash.storage.failed"), ok ? "ok" : "bad"));
  } catch (e) {
    error("flash/prepare storage", e), box.append(notice(t("flash.storage.failed"), "bad"), reportLine());
  }
}
async function measureRate() {
  try {
    let link = await connectSerial(), t0 = performance.now();
    (await link.cpsDump(1, 0, 65536)).complete && (S2.readRate = 65536 / Math.max(0.01, (performance.now() - t0) / 1e3));
  } catch {
  }
}
function estimate(bytes, s) {
  let mb = bytes / 1048576, size = mb >= 1 ? `${num(mb, { maximumFractionDigits: mb >= 10 ? 0 : 1, minimumFractionDigits: mb >= 10 ? 0 : 1 })} MB` : `${num(Math.round(bytes / 1024))} KB`;
  return s == null ? t("flash.backup.time_unknown", { size }) : s < 60 ? t("flash.backup.time_lt1", { size }) : t("flash.backup.time_min", { size, n: Math.round(s / 60) });
}
function codecView() {
  let out = h("div", { class: "flasher" }), forward = S2.forward, draw = async () => {
    let fw;
    try {
      fw = await ensureFirmware();
    } catch (e) {
      out.replaceChildren(panel(t("flash.codec.title"), errorNotice(errorText(e), { retry: draw }))), forward(null);
      return;
    }
    let stockProf = S2.stock ? profileFor(fb().profiles, S2.stock.info.sha, S2.board.id) : null, haveStock = stockProf?.board === S2.board.id, keyStored = S2.sim || !!S2.key || !!savedKey(S2.board), keyKnown = keyStored || S2.stock?.match?.board === S2.board.id && !!S2.stock.match.key;
    if (!S2.savedCodec && !S2.sim) {
      let uid = S2.now?.kind === "rfoundry" ? S2.now.uid : null, got = await loadCodec(S2.board, fb(), { uid, strict: !!uid && codecMoves() });
      got && (S2.savedCodec = { ...got, from: "browser", stored: !0 });
    }
    let err = null;
    try {
      S2.decision = decideCodec(S2.board, fw.manifest, {
        haveStock,
        haveSaved: !!S2.savedCodec,
        savedKept: savedKept(),
        requested: S2.requested || null,
        probe: S2.now?.kind === "rfoundry" ? S2.now.probe : null,
        stockInstalled: S2.now?.kind === "stock" ? S2.now.version : null,
        runsStock: S2.now?.kind === "stock"
      });
    } catch (e) {
      S2.decision = null, err = e.key ? said(e.key, e.args) : e.reason || e.message;
    }
    noteDecision(err);
    let needs = [];
    !S2.decision && !haveStock && needs.push(`${err} ${t("flash.codec.need_codec")}`);
    let codecOnly = haveStock ? stockProf.file_radio : null, stockKey = haveStock && !codecOnly;
    if (S2.decision && !keyKnown && codecOnly) {
      let prof = stockProf;
      needs.push(t("flash.err.codec_only_key", { file: prof.name, radio: codecOnly, board: S2.board.name }));
    } else S2.decision && !keyKnown && !stockKey && needs.push(t("flash.codec.need_key"));
    let ready = S2.decision && (keyKnown || stockKey), modeKey = S2.decision?.mode === MERGE && S2.decision.source === "saved" ? "merge_saved" : S2.decision?.mode, plan2 = S2.decision ? `${t(`flash.codec.mode.${modeKey}`)}: ${S2.decision.whyKey ? said(S2.decision.whyKey, S2.decision.args) : S2.decision.why}.` : null, keyLine = S2.keyFromRadio ? t("flash.codec.key_from_radio") : keyStored && !S2.sim ? t("flash.codec.key_saved") : null, codecLine = S2.decision?.source === "saved" ? S2.savedCodec.from === "browser" ? t("flash.codec.codec_saved") : t(S2.savedCodec.stored ? "flash.codec.codec_from_radio" : "flash.codec.codec_from_radio_unsaved") : null, picker = S2.sim ? button(t("flash.sim.use_stock"), async () => {
      await useStock({ name: "simulated-stock.bin", data: S2.sim.stock });
    }) : filePicker(t("flash.codec.stock_pick"), ".bin,.zip", useStock), loadedText = S2.stock && t("flash.codec.stock_loaded", { name: S2.stock.name, what: S2.stock.info.known || t("flash.codec.stock_build", { radio: S2.board.name }) }), problem = S2.stock?.problem || null, report2 = S2.stock?.report?.length && (S2.stock.report.length > 1 || !haveStock) ? h("details", { class: "small" }, h("summary", {}, t("flash.codec.stock_report")), h("ul", {}, S2.stock.report.map((l) => h("li", {}, l)))) : null, loaded = S2.stock ? [problem ? problemNotice(problem, { offer: S2.stock.analysis }) : h("p", {}, "\u2713 ", loadedText), report2] : null, download2 = S2.radio.flash.stock_download ? h("a", { href: S2.radio.flash.stock_download, target: "_blank", rel: "noopener" }, t("flash.codec.stock_download")) : null, where = problem?.problem === "unmapped" ? download2 ? [h("p", {}, download2)] : [] : [
      h("p", {}, t("flash.codec.stock_files", { files: stockFiles2() }), download2 ? [" ", download2] : null),
      S2.board.codec.sources.length > STOCK_NAMES_MAX ? h(
        "details",
        { class: "small" },
        h("summary", {}, t("flash.codec.stock_all")),
        h("ul", {}, S2.board.codec.sources.map((n) => h("li", {}, n)))
      ) : null
    ], keeping = keepNote(problem, S2.decision), parts = [h("p", {}, t("flash.codec.lead")), openfwCodecNote(needs)].filter(Boolean), viaStub = stubRoute();
    viaStub ? parts.push(h(
      "div",
      { class: "notice ok" },
      h("strong", {}, t("flash.f4.codec_title")),
      h("p", {}, t("flash.f4.codec_text"))
    )) : needs.length ? (parts.push(h(
      "div",
      { class: "notice action" },
      h("strong", {}, t("flash.codec.action_title")),
      needs.length > 1 ? h("ul", {}, needs.map((n) => h("li", {}, n))) : h("p", {}, needs[0]),
      where,
      picker,
      loaded
    )), !S2.decision && S2.now?.kind !== "rfoundry" && !openfwRecognizedNow() && parts.push(h("p", { class: "small muted" }, t("flash.codec.or_connect")))) : S2.decision ? (parts.push(h(
      "div",
      { class: "notice ok" },
      h("strong", {}, t(haveStock && S2.stock ? "flash.codec.ready_title" : "flash.codec.none_title")),
      h("p", {}, plan2),
      codecLine ? h("p", {}, codecLine) : null,
      keyLine ? h("p", {}, keyLine) : null,
      problem ? null : loaded
    )), problem && parts.push(...loaded.filter(Boolean)), keeping && parts.push(h(
      "div",
      { class: `notice ${keeping === "ok" ? "info" : keeping === "none" ? "bad" : "warn"}` },
      h("strong", {}, t(`flash.codec.keep_${keeping}.title`)),
      h("p", {}, t(`flash.codec.keep_${keeping}.text`))
    )), S2.decision.risk && parts.push(h("p", { class: "small muted" }, S2.decision.riskKey ? t(S2.decision.riskKey) : S2.decision.risk[0].toUpperCase() + S2.decision.risk.slice(1) + "."))) : parts.push(notice(err, "bad")), parts.push(h(
      "details",
      { class: "small" },
      h("summary", {}, t("flash.codec.advanced")),
      needs.length ? null : h("div", {}, h("p", {}, t("flash.codec.anyway_text")), where, picker),
      h("label", {}, t("flash.codec.force"), " ", h(
        "select",
        { onchange: (e) => {
          S2.requested = e.target.value || null, draw();
        } },
        h("option", { value: "" }, t("flash.codec.force_auto")),
        h("option", { value: KEEP, selected: S2.requested === KEEP }, t("flash.codec.mode.keep")),
        h("option", { value: MERGE, selected: S2.requested === MERGE }, t("flash.codec.mode.merge"))
      ))
    )), parts.push(h("p", { class: "small muted" }, t("flash.codec.image", { what: fw.source, size: fw.image.length }))), out.replaceChildren(panel(t("flash.codec.title"), ...parts)), forward(button(t("flash.nav.to_write"), next, { primary: !0, disabled: !(ready || viaStub) }));
  };
  async function useStock(f) {
    S2.stock = await pickedStock(f), S2.keyFromRadio || (S2.key = S2.keySource = null), draw();
  }
  return out.append(h("p", { class: "muted" }, t("flash.loading"))), draw(), out;
}
function planTable(plan2) {
  return h("div", { class: "table-wrap" }, h(
    "table",
    { class: "plan" },
    h("thead", {}, h("tr", {}, h("th", {}, t("flash.plan.sector")), h("th", {}, t("flash.plan.address")), h("th", {}, t("flash.plan.size")), h("th", {}, t("flash.plan.action")))),
    h("tbody", {}, plan2.steps.map((st) => h(
      "tr",
      {},
      h("td", {}, st.sector.index),
      h("td", {}, `${hex(st.sector.addr)}`),
      h("td", {}, `${st.sector.size / 1024} KB`),
      h(
        "td",
        { class: st.action === "write" || st.action === "erase" ? "write" : st.action === "keep" ? "keep" : "" },
        st.action === "write" ? t("flash.plan.write", { content: st.content, n: st.blocks.length }) : st.action === "erase" ? t("flash.plan.erase") : st.action === "keep" ? t("flash.plan.keep") : t("flash.plan.skip")
      )
    )))
  ));
}
function withPicture(steps) {
  let pic = radioPicture(S2.radio, { keys: holdKeys(S2.radio) });
  return pic ? h("div", { class: "radio-grid" }, steps, pic) : steps;
}
function bootloaderPanel(title, makePlanFn, onDone, what, { inline = !1 } = {}) {
  let box = h("section", { class: "panel" }), log = logBox(), prog = progressBar(), status = h("div"), plan2 = null, transport = null, noCodecOk = !1, place2 = (btn) => inline ? slot.replaceChildren(btn) : S2.forward(btn), slot = h("div", { class: "actions" }), draw = async () => {
    try {
      let key2 = await getKey(S2.board);
      plan2 = await makePlanFn(key2);
    } catch (e) {
      box.replaceChildren(h("h2", {}, title), failureNotice(e, S2.stock));
      return;
    }
    let fp = h("div"), connect = button(t("flash.write.connect"), async () => {
      try {
        transport = await connectBootloader();
        let f = await transport.fingerprint?.();
        if (stillOriginal(transport) || runsOriginal(S2.board.original_version, f?.interfaces))
          throw await transport.close?.(), transport = null, new Error(t("flash.orig.still_running"));
        if (f && (log.add(`bootloader: ${f.string1 || "?"} / ${f.product || "?"} / serial ${f.serial || "?"} / ${f.interfaces?.[0] || ""}`), S2.board.dfu_string1 && f.string1 && f.string1 !== S2.board.dfu_string1 && fp.append(notice(t("flash.write.unexpected", { what: f.string1 })))), status.replaceChildren(notice(t("flash.write.found"), "ok")), onWindows() && !S2.fakeRadio) try {
          localStorage.setItem(WINUSB_STORE, "1");
        } catch {
        }
        winHelp?.replaceChildren(), place2(write);
      } catch (e) {
        status.replaceChildren(...h(
          "div",
          {},
          errorNotice(errorText(e)),
          onWindows() && usbSupported() ? windowsDriverHelp({ failed: !0 }) : null,
          e?.name === "NotFoundError" ? null : manualKitLine()
        ).childNodes), winHelp?.replaceChildren();
      }
    }, { primary: !0 }), winHelp = onWindows() ? h("div", {}, windowsDriverHelp()) : null, write = button(t("flash.write.go"), async () => {
      if (what?.task === "install" && S2.decision?.expectCodec === !1 && !noCodecOk) {
        let back = stepsFor()[S2.step - 1] === "codec" ? () => {
          S2.requested = null, S2.step--, render();
        } : null;
        if (!await confirmNoCodec(back)) return;
        noCodecOk = !0;
      }
      write.disabled = !0, box.append(prog.el, log.el);
      let started = null;
      try {
        await dropSerial(), started = flashStarted(what);
        let programMode = !!loaderProgramMode && loaderProgramMode === (S2.fakeRadio || transport.device);
        await new Dfu(transport, { log: log.add }).run(plan2, S2.key, (d, total) => {
          d > 0 && flashMark(started, "first_byte"), prog.set(d, total, t("flash.write.writing"));
        }, { programMode }), loaderProgramMode = null, flashMark(started, "last_byte"), flashFinished(started), log.add(t("flash.write.finished")), await transport.close?.(), onDone();
      } catch (e) {
        flashFinished(started, e), status.replaceChildren(...h("div", {}, errorNotice(t("flash.write.failed", { error: errorText(e) })), helpLink(), manualKitLine()).childNodes), write.disabled = !1, place2(connect), connect.disabled = !1;
      }
    }, { primary: !0 });
    place2(connect), box.replaceChildren(...h(
      "div",
      {},
      inline ? null : h("h2", {}, title),
      h("h3", {}, t("flash.write.bootloader_title")),
      withPicture(h(
        "ol",
        { class: "steps" },
        S2.radio.flash.bootloader.map((s) => h("li", {}, tOr(s, s))),
        h("li", {}, t("flash.write.then_connect"))
      )),
      S2.fakeRadio ? h("p", {}, button(t("flash.sim.enter_bootloader"), () => {
        S2.fakeRadio.enterBootloader(), log.add("(simulated) radio in update mode");
      }, { quiet: !0 })) : null,
      winHelp,
      inline ? slot : null,
      fp,
      status,
      h(
        "details",
        { class: "small" },
        h("summary", {}, t("flash.write.plan", { erase: plan2.erase.length, blocks: plan2.totalBlocks })),
        planTable(plan2),
        h("pre", { class: "log" }, plan2.describe().join(`
`))
      )
    ).childNodes);
  };
  return box.append(h("p", { class: "muted" }, t("flash.loading"))), draw(), box;
}
function writeView2() {
  if (!S2.firmware) {
    ensureFirmware().then(render, (e) => out.replaceChildren(errorNotice(errorText(e), { retry: render })));
    let out = h("p", { class: "muted" }, t("flash.loading"));
    return out;
  }
  let fw = S2.firmware, what = {
    task: "install",
    source: fw.origin || "",
    radio: S2.board.id,
    firmware: String(fw.manifest.version || ""),
    variant: fw.variant || fw.manifest.variant || (fw.manifest.dev_build ? "dev" : ""),
    features: fw.manifest.features || "",
    build: fw.build || null
  }, dfu = (opts) => bootloaderPanel(t("flash.write.title"), async () => {
    S2.decision ||= decideCodec(S2.board, fw.manifest, { haveStock: stockGivesCodec(), haveSaved: !!S2.savedCodec, savedKept: savedKept(), probe: S2.now?.probe || null });
    let codec = [], prof = null;
    S2.decision.mode === MERGE && S2.decision.source === "saved" ? (prof = S2.savedCodec.profile, codec = await codecSegments(prof, S2.savedCodec.segments, fb())) : S2.decision.mode === MERGE && ({ profile: prof, segments: codec } = await extract(S2.stock.data, S2.key, fb(), fb().profiles, S2.board.id));
    let plan2 = makePlan(
      S2.board,
      segments(fw.manifest, fw.image),
      S2.decision.mode,
      codec,
      prof ? layoutWindows(prof, fb()) : S2.board.codec.windows,
      { vectorLast: !!S2.decision.moves }
    );
    return notePlan(plan2, prof), plan2;
  }, next, what, opts);
  if (!stubRoute())
    return shortRegister() ? (note("flash size register reads short: update mode", { flashKb: S2.now.flashKb }), h("div", { class: "flasher" }, notice(t("flash.f4.register_short", { kb: S2.now.flashKb }), "action"), dfu())) : dfu();
  let fallback = h("details", { class: "panel" }, h("summary", {}, t("flash.f4.bootloader")));
  return fallback.addEventListener("toggle", () => {
    fallback.open && fallback.children.length < 2 && fallback.append(dfu({ inline: !0 }));
  }), h("div", { class: "flasher" }, stubPanel(fallback, next, what), fallback);
}
async function stubSegments(fw, log) {
  let segs = segments(fw.manifest, fw.image);
  if (!codecMoves() || (S2.decision = decideCodec(S2.board, fw.manifest, { haveSaved: !!S2.savedCodec, savedKept: savedKept(), haveStock: stockGivesCodec(), probe: S2.now.probe }), noteDecision(), log.add(said(S2.decision.whyKey, S2.decision.args)), S2.decision.mode !== MERGE)) return segs;
  if (S2.decision.source === "saved") return withCodec(segs, await codecSegments(S2.savedCodec.profile, S2.savedCodec.segments, fb()), f4Board().codec);
  let { segments: codec } = await extract(S2.stock.data, await getKey(S2.board), fb(), fb().profiles, S2.board.id);
  return withCodec(segs, codec, f4Board().codec);
}
function stubPanel(fallback, onDone, what) {
  let box = h("section", { class: "panel" }), log = logBox(), prog = progressBar(), status = h("div"), stub = null, segs = null, openFallback = () => {
    fallback.open = !0;
  }, install = async () => {
    let fw = S2.firmware, started = null;
    try {
      started = flashStarted(what), await stub.configure(), prog.set(0, 1, t("flash.f4.reading"));
      let r = await stub.writeImage(f4Board().owned, segs, {
        // bytes in a rewritten sector that aren't the firmware's (no radio has them since the codec moved): a copy first
        onKept: async (sec) => {
          let file = `${S2.board.id}_sector${sec.index}_${hex(sec.addr)}.bin`;
          S2.sim || download(file, sec.kept), log.add(t("flash.f4.kept", { sector: sec.index, file }));
        },
        progress: (done, todo) => {
          done > 0 && flashMark(started, "first_byte"), prog.set(done, todo, t("flash.f4.writing", { done, todo }));
        }
      });
      flashMark(started, "last_byte"), prog.set(1, 1, t("flash.c7.write.verified")), S2.stubResult = t(r.written ? "flash.f4.ok" : "flash.f4.same", r), log.add(S2.stubResult), await stub.resetChip();
      try {
        await stub.s.close?.();
      } catch {
      }
      flashFinished(started), onDone();
    } catch (e) {
      if (flashFinished(started, e), e.codecGuard) {
        let restarted2 = !0;
        try {
          await stub.resetChip();
        } catch {
          restarted2 = !1;
        }
        try {
          await stub.s.close?.();
        } catch {
        }
        status.replaceChildren(...h(
          "div",
          {},
          errorNotice(t("flash.f4.failed", { error: errorText(e) })),
          h("p", {}, t(restarted2 ? "flash.f4.guard_restarted" : "flash.f4.guard_leave")),
          helpLink()
        ).childNodes), S2.forward(null), openFallback();
        return;
      }
      let restarted = !1;
      try {
        await stub.resetChip(), restarted = !0;
      } catch {
      }
      if (restarted) {
        try {
          await stub.s.close?.();
        } catch {
        }
        status.replaceChildren(...h(
          "div",
          {},
          errorNotice(t("flash.f4.failed", { error: errorText(e) })),
          h("p", {}, t(stub.erased ? "flash.f4.failed_bootloader" : "flash.f4.guard_restarted")),
          helpLink()
        ).childNodes), S2.forward(null), openFallback();
        return;
      }
      let again = button(t("flash.f4.again"), async () => {
        if (again.disabled = !0, await stub.attach())
          return status.replaceChildren(), install();
        status.replaceChildren(notice(t("flash.f4.failed", { error: t("flash.c7.write.lost") }), "bad"), h("p", {}, t("flash.f4.after_fail")), reportLine()), S2.forward(null);
      }, { primary: !0 });
      status.replaceChildren(...h(
        "div",
        {},
        errorNotice(t("flash.f4.failed", { error: errorText(e) })),
        h("p", {}, t("flash.f4.after_fail")),
        helpLink()
      ).childNodes), S2.forward(again), openFallback();
    }
  }, repick = () => {
    let pick = button(t("flash.f4.repick_button"), async () => {
      try {
        stub.s = await SerialStream.request(), await stub.helloWithin(2e3, t("flash.c7.write.lost")), stub.attached(), status.replaceChildren(), await install();
      } catch (err) {
        status.replaceChildren(errorNotice(t("flash.f4.enter_failed", { error: errorText(err) }))), openFallback();
      }
    }, { primary: !0 });
    status.replaceChildren(notice(t("flash.f4.repick"), "action")), S2.forward(pick);
  }, go = button(t("flash.f4.go"), async () => {
    go.disabled = !0, box.append(prog.el, log.el), status.replaceChildren();
    try {
      segs = await stubSegments(S2.firmware, log);
    } catch (e) {
      status.replaceChildren(errorNotice(errorText(e))), go.disabled = !1, S2.forward(go), openFallback();
      return;
    }
    try {
      let link = await connectSerial(), json = await f4StubJson();
      stub = new F4Stub(link.s, { log: log.add, reopen: reopenRFoundryPort, board: f4Board() }), S2.link = null, await stub.enterFromRFoundry(f4Image(json), (d, n) => prog.set(d, n, t("flash.f4.sending")), { entry: json.run });
    } catch (e) {
      if (stub?.jumped && !S2.fakeRadio) return repick();
      await dropSerial(), status.replaceChildren(errorNotice(t("flash.f4.enter_failed", { error: errorText(e) }))), go.disabled = !1, S2.forward(go), openFallback();
      return;
    }
    await install();
  }, { primary: !0 }), needStock = () => codecMoves() && !savedKept() && !stockGivesCodec(), stockBox = h("div"), useStock = async (f) => {
    S2.stock = await pickedStock(f), S2.keyFromRadio || (S2.key = S2.keySource = null), drawStock();
  }, drawStock = () => {
    if (go.disabled = needStock(), !codecMoves() || savedKept()) return stockBox.replaceChildren();
    let picked = S2.stock ? S2.stock.problem ? problemNotice(S2.stock.problem) : h("p", {}, "\u2713 ", t("flash.codec.stock_loaded", { name: S2.stock.name, what: S2.stock.info.known || t("flash.codec.stock_build", { radio: S2.board.name }) })) : null;
    stockBox.replaceChildren(h(
      "div",
      { class: `notice ${needStock() ? "action" : "ok"}` },
      h("strong", {}, t("flash.f4.move_stock_title")),
      h("p", {}, t(S2.savedCodec ? "flash.f4.move_stock" : "flash.f4.move_stock_unread", { files: stockFiles2() })),
      S2.sim ? button(t("flash.sim.use_stock"), () => useStock({ name: "simulated-stock.bin", data: S2.sim.stock })) : filePicker(t("flash.codec.stock_pick"), ".bin,.zip", useStock),
      picked
    ));
  };
  return drawStock(), box.append(
    h("h2", {}, t("flash.f4.title")),
    h("p", {}, t(codecMoves() ? "flash.f4.move_text" : "flash.f4.codec_text")),
    stockBox,
    h("p", {}, h("b", {}, t("flash.f4.lead"))),
    h("p", { class: "small muted" }, t("flash.f4.safety")),
    status
  ), S2.forward(go), box;
}
function doneView2() {
  let box = h("div", { class: "flasher" }), status = h("div"), finish = () => button(t("flash.nav.finish"), () => reset(), { primary: !0 }), check2 = button(t("flash.done.check"), async () => {
    check2.disabled = !0, status.replaceChildren(h("p", { class: "muted" }, t("flash.now.connecting"))), await dropSerial();
    try {
      let link = await connectSerial(), p = await probe(link);
      if (!p) throw await noAnswer(link, { written: S2.firmware?.manifest });
      let good = !(!S2.decision || S2.decision.expectCodec) || codecPresent(S2.board, p.codec);
      note(...verify2(p, good)), flashMark(S2.lastStarted, "verify", { ok: good, reason: good ? "" : `codec ${p.codec || "none"}` }), S2.reportResult = good ? "problem" : "failed", intro.replaceChildren(), status.replaceChildren(
        h(
          "dl",
          { class: "kv-list" },
          h("dt", {}, t("flash.now.firmware")),
          h("dd", {}, firmwareName(p)),
          h("dt", {}, t("flash.now.codec")),
          h("dd", {}, codecText(p.codec))
        ),
        notice(good ? t("flash.done.ready") : t("flash.done.no_codec"), good ? "ok" : "bad"),
        ...good ? [] : [helpLink(), reportLine()]
      );
      let learnedNote = await storeLearned(link);
      learnedNote && status.append(learnedNote);
      let ask = await hwoptPrompt(link);
      ask && status.prepend(ask);
      let channels = () => bringChannels2(status, { finish });
      S2.backupDone ? (openfwRecognizedNow() && complete(S2.openfwRead) && await prepareStorage(status), await channels()) : (S2.now = {
        ...S2.now,
        probe: S2.now?.kind === "rfoundry" ? p : S2.now?.probe,
        after: p,
        afterOffer: f4Board() ? await Stub.rfoundryOffer(link) : null
      }, status.append(backupNow({
        when: "after",
        onDone: channels,
        actions: (b) => S2.forward([button(t("flash.nav.finish_no_backup"), channels, { quiet: !0 }), b])
      }))), good && supportAfterSuccess(status);
    } catch (e) {
      await dropSerial(), check2.disabled = !1, flashMark(S2.lastStarted, "verify", { ok: !1, reason: String(e?.message || e) }), note("verify failed", { kind: e?.params?.kind || null, message: String(e?.message || e).slice(0, 120) }), S2.reportResult = "failed", status.replaceChildren(connectError(e), connectHelp(e, "flash.done.openfw_next"), helpLink());
    }
  }, { primary: !0 });
  S2.forward(check2);
  let intro = h("div", {}, S2.stubResult ? notice(S2.stubResult, "ok") : null, h("p", {}, t(noScreen2() ? "flash.done.lead_noscreen" : "flash.done.lead"))), quiet2 = h("p", { class: "small muted" }, t("report.something_wrong"), " ", reportButton());
  return box.append(panel(t("flash.done.title"), intro, status, quiet2)), box;
}
async function bringChannels2(status, { finish }) {
  let saved = S2.backupDone ? S2.backupParts?.find((x) => x.what === "spi-flash")?.data : null, m;
  try {
    m = await import("../migrate-CLB6IZRZ.js");
  } catch (e) {
    error("flash/channels load", e);
  }
  if (!m?.channelsWanted({ before: nowChoice(S2.now), spiSize: S2.radio?.backup?.spi_size, saved })) {
    S2.forward(finish());
    return;
  }
  let box = h("div"), prog = progressBar();
  status.append(box);
  let say = (...x) => box.append(...x), failed = (key2, copy2, x = {}) => t(copy2 ? key2 : `${key2}_no_backup`, x), link, read, src = { layout: null };
  try {
    if (link = await connectSerial(), (await link.storageInfo().catch(() => null))?.region === "nomap") {
      say(notice(t("flash.channels.no_storage"), "info")), S2.forward(finish());
      return;
    }
    box.append(prog.el);
    let reading = (d, n) => prog.set(d, n, t("flash.channels.reading"));
    if (read = await link.cpsDump(1, 0, Math.min(m.readSpan(null), await link.flashSize() || 1 / 0), { progress: reading }), !read.complete) throw new Error(`memory chip read stopped at ${read.data.length}`);
    if (src = m.stockSource(read.data, saved), src.from === "radio" && src.layout && m.readSpan(src.layout) > read.data.length) {
      let more = await link.cpsDump(1, read.data.length, m.readSpan(src.layout) - read.data.length, { progress: reading });
      if (!more.complete) throw new Error("memory chip read stopped past the codeplug span");
      let all = new Uint8Array(read.data.length + more.data.length);
      all.set(read.data), all.set(more.data, read.data.length), src = m.stockSource(all, null);
    }
  } catch (e) {
    error("flash/channels read", e), prog.el.remove(), say(notice(failed("flash.channels.read_failed", !!m.savedStock(saved)), "bad"), reportLine()), S2.forward(finish());
    return;
  }
  prog.el.remove();
  let { layout } = src, copy = src.from === "backup";
  if (note("channels", { layout, from: src.from, read: read.data.length }), !layout) {
    S2.forward(finish());
    return;
  }
  let conv;
  try {
    conv = m.convertStock(src.bytes, layout);
  } catch (e) {
    error("flash/channels convert", e), say(notice(failed("flash.channels.convert_failed", copy), "bad"), reportLine()), S2.forward(finish());
    return;
  }
  let counts = (c) => t("flash.channels.counts", c), notes = conv.notes.length ? h("ul", { class: "small" }, conv.notes.map((x) => h("li", {}, t(`editor.qdmr.note.${x.code}`, { n: x.n })))) : null;
  if (note("channels converted", { layout, ...conv.counts, notes: conv.notes.map((x) => `${x.code}:${x.n}`).join(" ") }), !conv.counts.channels) {
    say(notice(t("flash.channels.none"), "info")), S2.forward(finish());
    return;
  }
  let run = async () => {
    S2.forward(null), box.replaceChildren(prog.el);
    try {
      let radio = read.data.subarray(0, m.readSpan(null)), sectors = m.migrationSectors(conv.image, radio, S2.board?.protect);
      await prepareStorage(box);
      let refused2 = await writeCodeplug(link, sectors, (d, n) => prog.set(d, n, t("flash.channels.writing"))), back = await link.cpsDump(1, 0, m.readSpan(null), { progress: (d, n) => prog.set(d, n, t("flash.channels.checking")) }), check2 = m.checkMigration(sectors, back.data, conv.counts);
      prog.el.remove(), note("channels written", { sectors: sectors.length, refused: refused2.length, differ: check2.differ.length, have: check2.have }), refused2.length || !back.complete || !check2.ok ? (S2.reportResult = "problem", say(
        notice(failed("flash.channels.check_failed", copy, { want: counts(conv.counts), have: check2.have ? counts(check2.have) : "?" }), "bad"),
        reportLine()
      )) : say(notice(t("flash.channels.done", { counts: counts(conv.counts) }), "ok"), notes);
    } catch (e) {
      error("flash/channels write", e), prog.el.remove(), S2.reportResult = "problem", say(notice(failed("flash.channels.write_failed", copy), "bad"), connectError(e), reportLine());
    }
    S2.forward(finish());
  };
  if (copy) return run();
  say(h("p", {}, t("flash.channels.found", { counts: counts(conv.counts) })), notes, notice(t("flash.channels.no_backup"), "warn")), S2.forward([
    button(t("flash.nav.finish_no_channels"), () => reset(), { quiet: !0 }),
    button(t("flash.channels.go"), run, { primary: !0 })
  ]);
}
function backupView2() {
  let box = h("div", { class: "flasher" }), status = h("div"), choices = ["rfoundry", ...supported2(S2.board) ? ["openfw"] : [], "stock", "unknown"], choose = (id) => () => {
    S2.backupPick = id, S2.now = id === "openfw" ? nowFor("openfw") : null, status.replaceChildren(), draw();
  }, connect = button(t("flash.backup.connect"), async () => {
    try {
      let link = await connectSerial(), p = await probe(link);
      if (!p) throw await noAnswer(link);
      if (!S2.board.debuglink_names.includes(p.board)) throw new Error(t("flash.err.wrong_board", { board: p.board, name: S2.board.name }));
      S2.now = await rfoundryNow(link, p), status.replaceChildren(
        h(
          "dl",
          { class: "kv-list" },
          h("dt", {}, t("flash.now.firmware")),
          h("dd", {}, firmwareName(p)),
          h("dt", {}, t("flash.now.codec")),
          h("dd", {}, p.codec || "?")
        ),
        h(
          "details",
          { class: "small" },
          h("summary", {}, t("flash.backup.add_stock")),
          filePicker(t("flash.codec.stock_pick"), ".bin,.zip", async (f) => {
            S2.stock = await pickedStock(f);
          })
        ),
        backupNow({
          when: "task",
          actions: (b) => S2.forward(b),
          onDone: () => S2.forward(button(t("flash.nav.finish"), () => reset(), { primary: !0 }))
        })
      );
    } catch (e) {
      if (await dropSerial(), openfwRecognized(e, status, () => {
        S2.backupPick = "openfw", draw();
      })) return;
      status.replaceChildren(connectError(e), connectHelp(e, "flash.backup.openfw_next"));
    }
  }, { primary: !0 }), finish = () => S2.forward(button(t("flash.nav.finish"), () => reset(), { primary: !0 })), draw = () => {
    let pick = S2.backupPick || null, opts = h("div", { class: "choice-grid" }, choices.map((id) => h(
      "button",
      { class: "choice", type: "button", "aria-pressed": String(pick === id), onclick: choose(id) },
      h("strong", {}, t(`flash.now.${id}`)),
      h("span", { class: "small muted" }, t(`flash.backup.from.${id}_text`))
    ))), detail2 = null;
    pick === "rfoundry" ? (detail2 = h("div", {}, h("p", {}, t("flash.backup.task_lead")), status), S2.now?.kind !== "rfoundry" && S2.forward(connect)) : pick === "openfw" ? (detail2 = h("div", {}, openfwDetail({ draw, check: connectOpenfw, setRun: (b) => S2.forward(b) }), status), openfwRecognizedNow() ? S2.backupDone && finish() : S2.forward(null)) : (detail2 = pick ? notice(t("flash.backup.stock_none"), "info") : null, S2.forward(null)), box.replaceChildren(panel(t("flash.backup.task_title", { name: S2.radio.name }), opts, detail2));
  };
  async function connectOpenfw() {
    status.replaceChildren(h("p", { class: "muted" }, t("flash.now.connecting")));
    try {
      let link = await connectSerial();
      if (!await probe(link)) throw await noAnswer(link);
      await dropSerial(), status.replaceChildren(notice(t("flash.backup.is_rfoundry"), "info"));
    } catch (e) {
      if (await dropSerial(), openfwRecognized(e, status, draw)) return;
      status.replaceChildren(connectError(e), serialHelp());
    }
  }
  return draw(), box;
}
function restartView2() {
  return S2.forward(button(t("flash.nav.finish"), () => reset(), { primary: !0 })), panel(t("flash.restart.title", { name: S2.radio.name }), h("p", {}, t(noScreen2() ? "flash.restart.manual_noscreen" : "flash.restart.manual")), notice(t("flash.restart.battery"), "info"));
}
function bundleView() {
  let status = h("div"), vendor = S2.radio && backend2().vendorRestore;
  return panel(
    t("flash.restore.title"),
    h("p", {}, t(vendor ? "flash.restore.lead_or_file" : "flash.restore.lead", { radio: S2.radio?.name })),
    filePicker(t(vendor ? "flash.restore.pick_or_file" : "flash.restore.pick"), vendor ? ".zip,.bin" : ".zip", async (f) => {
      try {
        let files = await unzip(f.data).catch(() => null);
        if (!files || bundleFolder(files) === null)
          return vendor ? await vendorRestoreFile(f, status) : await notABackup(f, files, status);
        S2.bundle = await openBundle(f.data);
        let r = S2.data.radios.find((x) => x.id === S2.bundle.meta.radio.board);
        if (!r) throw new Error(t("flash.err.unknown_board", { board: S2.bundle.meta.radio.board }));
        selectRadio(r);
        let st = S2.bundle.parts.get("stock-firmware");
        st && (S2.stock = await pickedStock({ name: "stock-firmware.bin", data: st.data })), next();
      } catch (e) {
        status.replaceChildren(failureNotice(e, vendor ? f : null));
      }
    }),
    status
  );
}
async function notABackup(f, files, status) {
  let what = notBundle(f.name, f.data, files), radios = [];
  if (what.kind === "other" || /^stock-firmware/.test(what.file || "")) {
    let opened = await openVendorFile(f.name, f.data, fb(), null), boards = new Set(opened.files.map((x) => x.match.board).filter(Boolean));
    radios = S2.data.radios.filter((r) => boards.has(r.flash.board));
  }
  if (note("restore file", { name: f.name, size: f.data.length, zip: files ? files.size : null, kind: what.kind, radios: radios.map((r) => r.id).join(",") || null }), radios.length === 1 && backendOf(radios[0]).vendorRestore)
    return selectRadio(radios[0]), vendorRestoreFile(f, status);
  let key2 = radios.length ? "flash.restore.err.firmware" : `flash.restore.err.${what.kind}`, e = new Error(t(key2, { file: f.name, radio: radios.map((r) => r.name).join(", ") }));
  e.key = key2, status.replaceChildren(errorNotice(errorText(e)));
}
async function vendorRestoreFile(f, status) {
  let boardId2 = S2.radio.flash.board, opened = await openVendorFile(f.name, f.data, fb(), boardId2);
  S2.vendorPick = { picked: { name: f.name, size: f.data.length, sha256: await sha256(f.data) }, opened, decision: "restore" };
  let problem = pickProblem(opened, boardId2, { need: "key" });
  if (note(...filePicked(S2.vendorPick.picked, opened.best || { problem, why: whyNot(opened) })), problem) return status.replaceChildren(problemNotice(problem, { offer: analysisCandidate(opened, fb(), boardId2), boardId: boardId2 }));
  S2.bundle = backend2().vendorRestore(S2.radio, opened.best, fb()), next();
}
function restoreView2() {
  let b = S2.bundle, meta = b.meta, box = h("div", { class: "flasher" }), avail = targets(b);
  S2.restoreTarget || (S2.restoreTarget = avail.includes(S2.restoreHint) ? S2.restoreHint : avail[0] || null);
  let summary = h(
    "dl",
    { class: "kv-list" },
    h("dt", {}, t("flash.now.board")),
    h("dd", {}, meta.radio.name),
    h("dt", {}, t("flash.restore.taken")),
    h("dd", {}, localTime(meta.created)),
    meta.radio.chip ? [h("dt", {}, t("flash.now.uid")), h("dd", {}, meta.radio.chip.uid)] : null,
    h("dt", {}, t("flash.restore.fw_now")),
    h("dd", {}, describeFirmware(meta.firmware_now)),
    meta.firmware_before ? [h("dt", {}, t("flash.restore.fw_before")), h("dd", {}, describeFirmware(meta.firmware_before))] : null,
    h("dt", {}, t("flash.restore.parts")),
    h("dd", {}, partNames(b.parts))
  ), choices = h("div", { class: "choice-grid" }, ["rfoundry", "codeplug", "stock", ...avail.includes("openfw") ? ["openfw"] : []].map((tg) => h(
    "button",
    {
      class: "choice",
      type: "button",
      disabled: !avail.includes(tg),
      "aria-pressed": String(S2.restoreTarget === tg),
      onclick: () => {
        S2.restoreTarget = tg, render();
      }
    },
    h("strong", {}, t(`flash.restore.to_${tg}`)),
    h("span", { class: "small muted" }, t(`flash.restore.to_${tg}_text`))
  ))), parts = [panel(t("flash.restore.what"), summary, choices)];
  return S2.restoreTarget === "codeplug" ? parts.push(afterRestore()) : S2.restoreTarget && !stockForRadio(S2.stock) && (S2.restoreTarget === "stock" || !S2.sim && !S2.key && !savedKey(S2.board)) ? parts.push(panel(
    t("flash.codec.stock_title"),
    h("p", {}, t("flash.restore.stock_needed")),
    stockPickProblem(),
    filePicker(t("flash.codec.stock_pick"), ".bin,.zip", async (f) => {
      S2.stock = await pickedStock(f), render();
    })
  )) : S2.restoreTarget && parts.push(bootloaderPanel(t("flash.restore.write_title"), async (key2) => S2.restoreTarget === "rfoundry" || S2.restoreTarget === "openfw" ? planInternal(b, S2.board) : planStock(S2.stock.data, key2, S2.board, fb()), () => {
    S2.fakeRadio && S2.restoreTarget === "stock" && (S2.fakeRadio.running = "stock"), S2.fakeRadio && S2.restoreTarget === "openfw" && (S2.fakeRadio.running = "openfw"), box.append(afterRestore());
  }, {
    task: "restore",
    source: S2.restoreTarget,
    radio: S2.board.id,
    firmware: S2.restoreTarget === "stock" ? "stock" : describeFirmware(meta.firmware_now)
  })), box.append(...parts), box;
}
function afterRestore() {
  if (S2.restoreTarget === "openfw")
    return S2.forward(button(t("flash.nav.finish"), () => reset(), { primary: !0 })), panel(t("flash.restore.done_openfw_title"), h("p", {}, t("flash.restore.done_openfw")));
  if (S2.restoreTarget === "stock")
    return S2.forward(button(t("flash.nav.finish"), () => reset(), { primary: !0 })), panel(
      t("flash.restore.done_stock_title"),
      h("p", {}, t("flash.restore.done_stock")),
      notice(t("flash.restore.spi_note"), "info")
    );
  if (!S2.bundle.parts.get("spi-flash"))
    return S2.forward(button(t("flash.nav.finish"), () => reset(), { primary: !0 })), panel(t("flash.restore.done_fw_title"), h("p", {}, t("flash.restore.done_fw")));
  if (codeplugLayout(S2.bundle) !== "openfw")
    return S2.forward(button(t("flash.nav.finish"), () => reset(), { primary: !0 })), panel(
      t("flash.restore.done_fw_title"),
      h("p", {}, t("flash.restore.done_fw_only")),
      notice(t("flash.restore.codeplug_not_rfoundry"), "info")
    );
  let status = h("div"), prog = progressBar(), go = button(t("flash.restore.codeplug_go"), async () => {
    go.disabled = !0, status.replaceChildren(prog.el);
    try {
      await dropSerial();
      let link = await connectSerial(), spi = S2.bundle.parts.get("spi-flash"), now = await link.cpsDump(1, 0, Math.min(spi.data.length, 1179648), { progress: (d, n) => prog.set(d, n, t("flash.restore.comparing")) }), sectors = codeplugSectors(spi.data, now.data, S2.board?.protect);
      await prepareStorage(status);
      let refused2 = await writeCodeplug(link, sectors, (d, n) => prog.set(d, n, t("flash.restore.writing_codeplug")));
      status.append(notice(refused2.length ? t("flash.restore.codeplug_refused", { n: refused2.length, total: sectors.length }) : t("flash.restore.codeplug_done", { n: sectors.length }), refused2.length ? "" : "ok")), S2.forward(button(t("flash.nav.finish"), () => reset(), { primary: !0 }));
    } catch (e) {
      status.append(connectError(e), serialHelp()), go.disabled = !1;
    }
  }, { primary: !0 });
  return S2.forward(go), panel(t("flash.restore.codeplug_title"), h("p", {}, t("flash.restore.codeplug_lead")), status);
}
var symptomKey = (id) => id === "dark" && noScreen2() ? "dark_noscreen" : id, SYMPTOMS = ["dark", "stuck", "stopped", "novoice", "channels", "revert"], symptoms = () => backend2().recovery.extra?.(S2.radio, fb()).some((x) => x.stuck) ? ["dark", "iap", ...SYMPTOMS.slice(1)] : SYMPTOMS;
function startHelp() {
  dropSerial(), S2.task = "help", S2.step = S2.radio ? 1 : 0, S2.help = null, S2.recovering = !1, render(), app.scrollIntoView({ behavior: "smooth", block: "start" });
}
function helpLink() {
  return h("div", {}, h(
    "p",
    { class: "help-link" },
    t("flash.help.link_lead"),
    " ",
    h("a", { href: "#", onclick: (e) => {
      e.preventDefault(), startHelp();
    } }, t("flash.help.link"))
  ), reportLine());
}
function useAdapter(a) {
  if (!a) {
    S2.adapter && (S2.adapter = null, setAdapter(null), note("adapter none (no USB ids)"));
    return;
  }
  S2.adapter && describe(S2.adapter) === describe(a) || (S2.adapter = a, setAdapter(a), note(`adapter ${describe(a)}`));
}
function noteDecision(err = null) {
  note(...decision(S2.decision, { err, stock: !!S2.stock?.data, saved: S2.savedCodec?.from || null }));
}
function notePlan(p, prof = null) {
  let [line] = plan(p, prof);
  S2.planText = line.replace(/^write plan /, ""), note(line);
}
function reportAttachments() {
  let out = [];
  return S2.picked?.data && out.push({
    name: S2.picked.name,
    kind: "stock",
    size: S2.picked.data.length,
    checked: !0,
    label: t("report.attach_stock", { name: S2.picked.name }),
    data: () => S2.picked.data
  }), S2.readoutBytes && out.push({
    name: "internal-flash.bin",
    kind: "readout",
    size: S2.readoutBytes.length,
    checked: !0,
    label: t("report.attach_readout"),
    data: () => S2.readoutBytes
  }), S2.stockRead?.data && out.push({
    name: S2.stockRead.name,
    kind: "stock",
    size: S2.stockRead.data.length,
    checked: !0,
    label: t("report.attach_stock_read", { name: S2.stockRead.name }),
    data: () => S2.stockRead.data
  }), S2.lastBackup?.data && out.push({
    name: S2.lastBackup.name,
    kind: "backup",
    size: S2.lastBackup.data.length,
    checked: !0,
    label: t("report.attach_backup", { name: S2.lastBackup.name }),
    data: () => S2.lastBackup.data
  }), out;
}
function reportContext() {
  let p = S2.now?.probe;
  return {
    adapter: S2.adapter ? describe(S2.adapter) : null,
    task: S2.task,
    step: stepsFor()?.[S2.step] ?? S2.step,
    radio: S2.radio?.id || null,
    board: S2.board?.id || null,
    sim: !!S2.sim,
    version: VERSION_REF || null,
    firmware: S2.firmware ? { source: S2.firmware.source, version: S2.firmware.manifest?.version, git: S2.firmware.manifest?.git } : null,
    now: S2.now ? { kind: S2.now.kind, openfw: !!S2.now.openfw, version: S2.now.version || null, board: p?.board, git: p?.git, features: p?.features, codec: p?.codec } : null,
    // the vendor file picked and what was found in it (names, sizes, hashes; never its bytes): enough to tell a wrong
    // radio's file, a build without a codec map or a fault in the page apart from the report alone
    vendor_file: vendorContext({
      boardId: S2.board?.id || null,
      ...S2.vendorPick || {},
      keySource: S2.keySource,
      decision: S2.decision ? { mode: S2.decision.mode, source: S2.decision.source || null } : S2.vendorPick?.decision || null
    })
  };
}
function reassure() {
  return h("div", { class: "notice ok calm" }, h("p", {}, h("b", {}, t("flash.help.calm_title"))), h("p", {}, t("flash.help.calm_text")));
}
function answers(items, pick, chosen = null) {
  return h("div", { class: `choice-grid${items.length % 3 === 0 ? " three" : ""}` }, items.map(([id, title, text2]) => h(
    "button",
    { class: "choice", type: "button", "aria-pressed": String(chosen === id), onclick: () => pick(id) },
    h("strong", {}, title),
    text2 ? h("span", { class: "small muted" }, text2) : null
  )));
}
function symptomView() {
  return S2.forward(null), h(
    "div",
    { class: "flasher" },
    reassure(),
    panel(t("flash.help.symptom_title"), answers(
      symptoms().map((id) => [id, t(`flash.help.s.${symptomKey(id)}`), t(`flash.help.s.${symptomKey(id)}_text`)]),
      (id) => {
        S2.help = { symptom: id, stage: id === "dark" ? "battery" : id === "iap" ? "fix" : ["stuck", "stopped"].includes(id) ? backend2().recovery.first : "fix" }, next();
      }
    ))
  );
}
function recoverView() {
  let st = S2.help, go = (stage, more = {}) => {
    S2.help = { ...st, ...more, stage }, render();
  };
  S2.forward(null);
  let body;
  if (st.stage === "battery")
    body = panel(
      t("flash.help.battery_title"),
      h("p", {}, t("flash.help.battery_text")),
      answers([["ok", t("flash.help.works_now")], ["no", t(noScreen2() ? "flash.help.still_dark_noscreen" : "flash.help.still_dark")]], (a) => go(a === "ok" ? "fixed" : backend2().recovery.first))
    );
  else if (st.stage === "updatemode") body = updateModeCheck(go);
  else if (st.stage === "nohope") body = noResponse(go);
  else if (st.stage === "fix") body = fixChooser(st, go);
  else if (st.stage === "stock") body = stockRecovery(go);
  else if (st.stage === "fixed")
    return S2.forward(button(t("flash.nav.finish"), () => reset(), { primary: !0 })), h("div", { class: "flasher" }, panel(
      t(st.how === "stock" ? "flash.help.stock_done_title" : "flash.help.fixed_title"),
      h("p", {}, t(st.how === "stock" ? "flash.help.stock_done_text" : "flash.help.fixed_text"))
    ));
  return h("div", { class: "flasher" }, st.fine && st.stage !== "stock" ? null : reassure(), body);
}
function updateModeCheck(go) {
  let status = h("div"), giveUp = button(t("flash.help.no_response"), () => go("nohope"), { quiet: !0 }), check2 = button(t("flash.help.um_check"), async () => {
    status.replaceChildren(h("p", { class: "muted" }, t("flash.now.connecting")));
    try {
      S2.dfuReady = await connectBootloader(), go("fix", { fine: !0 });
    } catch {
      status.replaceChildren(
        notice(t("flash.help.um_not_found"), "bad"),
        h("ul", {}, h("li", {}, t("flash.help.hint_battery")), h("li", {}, t("flash.help.hint_cable")), h("li", {}, t("flash.help.hint_keys"))),
        onWindows() && usbSupported() ? windowsDriverHelp({ failed: !0 }) : null
      );
    }
  }, { primary: !0 });
  return S2.forward([giveUp, check2]), panel(
    t("flash.help.um_title"),
    h("p", {}, t("flash.help.um_lead")),
    withPicture(h("ol", { class: "steps" }, S2.radio.flash.bootloader.map((x) => h("li", {}, tOr(x, x))), h("li", {}, t("flash.help.um_then")))),
    S2.fakeRadio ? h("p", {}, button(t("flash.sim.enter_bootloader"), () => S2.fakeRadio.enterBootloader(), { quiet: !0 })) : null,
    status
  );
}
function noResponse(go) {
  let repo = S2.data.site.repo;
  return S2.forward(button(t("flash.help.try_again"), () => go(backend2().recovery.first), { primary: !0 })), panel(
    t("flash.help.nohope_title"),
    h("p", {}, t("flash.help.nohope_lead")),
    h(
      "ol",
      { class: "steps" },
      h("li", {}, t("flash.help.nohope_battery")),
      h("li", {}, t("flash.help.hint_cable")),
      h("li", {}, t("flash.help.nohope_port")),
      h("li", {}, t("flash.help.nohope_again"))
    ),
    repo ? h("p", {}, t("flash.help.ask"), " ", h("a", { href: `${repo}/issues`, target: "_blank", rel: "noopener" }, t("flash.help.ask_link"))) : null
  );
}
function fixChooser(st, go) {
  let rec = backend2().recovery, files = S2.board?.codec?.sources?.join(", ") || "", opts = {
    again: [t("flash.help.fix.again"), t("flash.help.fix.again_text")],
    codec: [t("flash.help.fix.codec"), t("flash.help.fix.codec_text", { files })],
    backup: [t("flash.help.fix.backup"), t(st.symptom === "channels" ? "flash.help.fix.backup_channels" : "flash.help.fix.backup_text")],
    stock: [t("flash.help.fix.stock"), t(rec.stockText, { files })]
  }, extra = rec.extra?.(S2.radio, fb()) || [];
  for (let x of extra) opts[x.id] = [t(x.title), t(x.text)];
  let order = {
    novoice: ["codec", "backup", "stock"],
    channels: ["backup"],
    revert: ["backup", "stock"],
    iap: ["updatemode", "backup"]
  }[st.symptom] || ["again", ...extra.map((x) => x.id), "backup", "stock"], start = () => {
    let pick = st.pick, own = extra.find((x) => x.id === pick);
    if (pick === "stock" && rec.stock === "file") return go("stock");
    pick === "again" || pick === "codec" || own ? (S2.task = "install", S2.recovering = !0, S2.step = 0, S2.now = { kind: "unknown" }, S2.requested = pick === "codec" ? MERGE : S2.board.keep_codec_supported ? KEEP : null, own?.prepare()) : (S2.task = "restore", S2.step = 0, S2.restoreHint = pick === "backup" ? st.symptom === "channels" ? "codeplug" : "rfoundry" : "stock"), render();
  };
  return S2.forward(button(t("flash.help.continue"), start, { primary: !0, disabled: !st.pick })), panel(
    t(st.fine ? "flash.help.fine_title" : "flash.help.fix_title"),
    st.symptom === "iap" ? stuckInUpdateMode() : st.fine ? h("p", {}, t("flash.help.fine_text")) : rec.reach ? h("p", {}, t(noScreen2() && rec.reach === "flash.help.c7_reach" ? "flash.help.c7_reach_noscreen" : rec.reach)) : null,
    answers(order.map((id) => [id, ...opts[id]]), (id) => go("fix", { pick: id }), st.pick)
  );
}
function stuckInUpdateMode() {
  return h(
    "div",
    {},
    h("p", {}, t("flash.help.iap_cause")),
    h("p", {}, t("flash.help.iap_nokeys")),
    h("p", { class: "small" }, t("flash.help.iap_enter")),
    withPicture(h("ol", { class: "steps small" }, S2.radio.flash.bootloader.map((x) => h("li", {}, tOr(x, x))))),
    h("p", { class: "small muted" }, t("flash.help.iap_original"))
  );
}
var STOCK_NAMES_MAX = 6;
function stockFiles2() {
  let names = S2.board.codec.sources;
  if (names.length <= STOCK_NAMES_MAX) return names.join(", ");
  let versions = [...new Set(Object.values(fb().profiles).filter((p) => p.board === S2.board.id).map((p) => p.version.match(/\d+\.\d+/)?.[0]).filter(Boolean))].sort((a, b) => parseFloat(a) - parseFloat(b));
  return t("flash.codec.stock_versions", { n: names.length, versions: versions.join(", ") });
}
function stockPickProblem() {
  if (!S2.stock || stockForRadio(S2.stock)) return null;
  let p = S2.stock.keyProblem || { problem: "not-vendor", file: S2.stock.name };
  return h("div", {}, problemNotice(p, { offer: S2.stock.analysis }), S2.stock.report?.length ? h("details", { class: "small" }, h("summary", {}, t("flash.codec.stock_report")), h("ul", {}, S2.stock.report.map((l) => h("li", {}, l)))) : null);
}
function stockRecovery(go) {
  if (!stockForRadio(S2.stock)) {
    let picker = S2.sim ? button(t("flash.sim.use_stock"), async () => {
      S2.stock = { name: "simulated-stock.bin", data: S2.sim.stock, info: await identify(S2.sim.stock, fb()) }, render();
    }) : filePicker(t("flash.codec.stock_pick"), ".bin,.zip", async (f) => {
      S2.stock = await pickedStock(f), render();
    }), where = S2.radio.flash.stock_download ? h("a", { href: S2.radio.flash.stock_download, target: "_blank", rel: "noopener" }, t("flash.codec.stock_download")) : null;
    return panel(
      t("flash.help.stock_title"),
      h("p", {}, t("flash.help.stock_need", { radio: S2.board.name, files: stockFiles2() }), " ", where),
      stockPickProblem(),
      picker
    );
  }
  return bootloaderPanel(t("flash.help.stock_title"), async (key2) => planStock(S2.stock.data, key2, S2.board, fb()), () => {
    S2.fakeRadio && (S2.fakeRadio.running = "stock"), go("fixed", { how: "stock" });
  }, { task: "restore", source: "stock", radio: S2.board.id, firmware: "stock" });
}
function kitStock() {
  if (S2.stock?.data && !S2.stock.problem) return { name: S2.stock.name, data: S2.stock.data };
  let best = S2.vendorPick?.opened?.best;
  return best?.match?.kind === "codec" && !S2.vendorPick.problem ? { name: best.path.split("/").pop(), data: best.data } : null;
}
var kitArgs = () => ({
  radio: S2.radio,
  board: S2.board,
  firmware: S2.firmware,
  stock: kitStock(),
  site: S2.data.site,
  root: ROOT,
  url: new URL(ROOT || "./", location.href).href
});
function manualKitLine() {
  return S2.sim || !S2.radio ? null : S2.radio.id === "dm36" ? h("p", {}, h("a", { href: ROOT + "firmware/dm36/source/dm36.md" }, t("flash.dm36.guide"))) : kitLine(kitArgs);
}
function kitView(api) {
  let out = h("div", { class: "flasher" }), draw = () => {
    let { el, action } = kitPanel(kitArgs, api, { pickStock: async (f) => {
      S2.stock = await pickedStock(f), draw();
    } });
    out.replaceChildren(el), S2.forward(action);
  };
  return draw(), out;
}
async function main() {
  showBetaNotice(), initReporting({ tool: "flasher", context: reportContext, attachments: reportAttachments }), FLASH_LOG || document.getElementById("flash-log-off")?.replaceWith(t("flash.log.is_off"));
  let mail = ["tseuqer-ycavirp-rdo", "moc.relwofrecneps"].map((x) => [...x].reverse().join("")).join("@"), a = document.getElementById("privacy-mail");
  a && (a.href = `mailto:${mail}`, a.textContent = mail);
  try {
    S2.data = await loadData();
  } catch (e) {
    error("load data", e), app.replaceChildren(notice(t("flash.err.load"), "bad"), reportLine());
    return;
  }
  init({
    S: S2,
    next,
    render,
    reset,
    helpLink,
    manualKitLine,
    fb,
    flashStarted,
    flashFinished,
    flashMark,
    noteReadout,
    errorText,
    analysisOffer,
    problemNotice,
    failureNotice,
    useAdapter,
    stubJson: () => fetch(`${ROOT}data/c7000-stub.json`).then((r2) => r2.json())
  });
  let simAsk = location.hash.match(/(?:^#|&)sim(?:=(\w+?)(-stock|-romfail|-slowcable|-deafcable|-openfw(?:-nocodec)?)?)?(?:&|$)/), simRadio = simAsk && (simAsk[1] ? S2.data.radios.find((r2) => r2.id === simAsk[1]) : S2.data.radios[0]), simOpen = !!simAsk?.[2]?.startsWith("-openfw") && supported2(S2.data.fb.boards[simRadio?.flash.board]), simStock = !!simAsk && (!simAsk[1] || !!simAsk[2] && !simOpen);
  if (simRadio && isC7000(simRadio, S2.data.fb)) {
    let board = simRadio.id, sim = await c7000Simulation(S2.data.fb.c7000, board, 7e3, simRadio);
    S2.sim = { fb: { ...S2.data.fb, c7000: sim.c }, radio: simRadio.id };
    let slow = simAsk[2] === "-slowcable";
    if (S2.fakeC7 = new FakeC7000({
      progmem: sim.progmem,
      speed: 8,
      stubEntry: !0,
      romWindow: slow ? 48 : 600,
      faults: { silentAfterReset: !0, romNak: simAsk[2] === "-romfail", slowCable: slow ? 80 : 0, deafCable: simAsk[2] === "-deafcable" },
      ...fakeC7000Options(simRadio, S2.data.fb)
    }), !simStock) {
      let img = randomBytes(rng(98), 184320);
      img.set(new TextEncoder().encode("RadioFoundry"), 4096), S2.fakeC7.progmem.set(img, sim.c.app_start), S2.fakeC7.progmem.set(slotBytes(sim.c, board, await locateCodec(sim.progmem, sim.c, board)), sim.c.boards[board].slot[0]);
    }
    S2.fakeC7.powerOn();
  } else simRadio && (S2.sim = { ...await simulation(S2.data.fb, simRadio.id), radio: simRadio.id }, S2.fakeRadio = new FakeRadio(S2.sim, {
    state: simOpen ? "openfw" : simStock ? "stock" : "rfoundry",
    spiSize: 4194304,
    openfw: { codec: simAsk[2] !== "-openfw-nocodec" }
  }), await S2.fakeRadio.ready, simRadio.backup = { ...simRadio.backup, spi_size: 4194304 });
  S2.backupParts = [];
  let m = location.hash.match(/radio=(\w+)/), r = m && S2.data.radios.find((x) => x.id === m[1]);
  /(?:^#|&)update(?:&|$)/.test(location.hash) ? (S2.task = "update", S2.step = 0) : r && available(r, "install") && (S2.task = "install", selectRadio(r), S2.step = 1), render();
}
main();
