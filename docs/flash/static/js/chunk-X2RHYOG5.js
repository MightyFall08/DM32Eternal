import {
  CH_SIZE,
  CONTACTS,
  CONTACT_SIZE,
  DMR_PRIV,
  GENERAL,
  LIMITS,
  LISTS,
  LIST_COUNTS,
  LIST_SIZE,
  Link,
  LinkError,
  POWER_NAMES,
  TFTP_SIZE,
  ZONE_BITMAP,
  ZONE_DATA,
  bankBitmap,
  be32,
  channelAddr,
  concat,
  crc32,
  decodeBlock,
  decodeChannel,
  decodeContact,
  equal,
  flashBytes,
  fromHex,
  getBcdId,
  getFreq,
  getTone,
  hex,
  isRt950Image,
  le32,
  parseRadioInfo,
  sha256,
  sleep,
  startsWith,
  toHex,
  u32le,
  zoneLayout
} from "./chunk-5MUOYFFK.js";

// flasher/zip.js
var enc = new TextEncoder();
async function streamBytes(bytes, transform) {
  let s = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(s).arrayBuffer());
}
var deflate = (b) => streamBytes(b, new CompressionStream("deflate-raw")), inflate = (b) => streamBytes(b, new DecompressionStream("deflate-raw"));
function dosTime(d) {
  return {
    time: d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1,
    date: d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate()
  };
}
function header(fields) {
  let size = fields.reduce((a, [n]) => a + n, 0), out = new Uint8Array(size), v = new DataView(out.buffer), o = 0;
  for (let [n, val] of fields)
    n === 2 ? v.setUint16(o, val, !0) : n === 4 ? v.setUint32(o, val, !0) : out.set(val, o), o += n;
  return out;
}
async function zip(entries, when = /* @__PURE__ */ new Date()) {
  let { time, date } = dosTime(when), local = [], central = [], offset = 0;
  for (let e of entries) {
    let data = typeof e.data == "string" ? enc.encode(e.data) : e.data, name = enc.encode(e.name), crc = crc32(data), body = data, method = 0;
    if (typeof CompressionStream < "u" && data.length > 256) {
      let d = await deflate(data);
      d.length < data.length && (body = d, method = 8);
    }
    let lh = header([
      [4, 67324752],
      [2, 20],
      [2, 2048],
      [2, method],
      [2, time],
      [2, date],
      [4, crc],
      [4, body.length],
      [4, data.length],
      [2, name.length],
      [2, 0],
      [name.length, name]
    ]);
    local.push(lh, body), central.push(header([
      [4, 33639248],
      [2, 20],
      [2, 20],
      [2, 2048],
      [2, method],
      [2, time],
      [2, date],
      [4, crc],
      [4, body.length],
      [4, data.length],
      [2, name.length],
      [2, 0],
      [2, 0],
      [2, 0],
      [2, 0],
      [4, 0],
      [4, offset],
      [name.length, name]
    ])), offset += lh.length + body.length;
  }
  let cd = concat(...central), eocd = header([[4, 101010256], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, cd.length], [4, offset], [2, 0]]);
  return concat(...local, cd, eocd);
}
async function unzip(bytes) {
  let v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), e = bytes.length - 22;
  for (; e >= 0 && v.getUint32(e, !0) !== 101010256; ) e--;
  if (e < 0) throw new Error("not a zip file");
  let count = v.getUint16(e + 10, !0), p = v.getUint32(e + 16, !0), out = /* @__PURE__ */ new Map(), dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, !0) !== 33639248) throw new Error("damaged zip directory");
    let method = v.getUint16(p + 10, !0), crc = v.getUint32(p + 16, !0), csize = v.getUint32(p + 20, !0), nlen = v.getUint16(p + 28, !0), xlen = v.getUint16(p + 30, !0), clen = v.getUint16(p + 32, !0), lho = v.getUint32(p + 42, !0), name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen)), dataAt = lho + 30 + v.getUint16(lho + 26, !0) + v.getUint16(lho + 28, !0), body = bytes.subarray(dataAt, dataAt + csize), data;
    if (method === 0) data = body.slice();
    else if (method === 8) data = await inflate(body);
    else throw new Error(`${name}: unsupported compression ${method}`);
    if (crc32(data) !== crc) throw new Error(`${name}: CRC mismatch, the file is damaged`);
    out.set(name, data), p += 46 + nlen + xlen + clen;
  }
  return out;
}

// flasher/codecmap.js
var MapError = class extends Error {
}, put32 = (b, off, v) => {
  v >>>= 0, b[off] = v & 255, b[off + 1] = v >>> 8 & 255, b[off + 2] = v >>> 16 & 255, b[off + 3] = v >>> 24;
}, byCodeSha = (maps, sha) => Object.values(maps || {}).filter((m) => m.code.sha256 === sha);
function objectOf(m, addr) {
  let o = (m.objects || []).find((x) => x.start <= addr && addr < x.start + Math.max(x.len, 1));
  return o ? o.start : null;
}
var u16 = (b, off) => b[off] | b[off + 1] << 8, put16 = (b, off, v) => {
  b[off] = v & 255, b[off + 1] = v >>> 8 & 255;
}, MOVW = 62016, MOVT = 62144;
function imm16(b, off, op) {
  let h1 = u16(b, off), h2 = u16(b, off + 2);
  return (h1 & 64496) !== op || h2 & 32768 ? null : (h1 & 15) << 12 | (h1 >> 10 & 1) << 11 | (h2 >> 12 & 7) << 8 | h2 & 255;
}
function putImm16(b, off, v) {
  put16(b, off, u16(b, off) & 64496 | v >> 12 & 15 | (v >> 11 & 1) << 10), put16(b, off + 2, u16(b, off + 2) & 36608 | (v >> 8 & 7) << 12 | v & 255);
}
function pairValue(b, r) {
  let lo = imm16(b, r.off, MOVW), hi = imm16(b, r.off2, MOVT);
  return lo === null || hi === null ? null : (hi << 16 | lo) >>> 0;
}
function blTarget(b, off, at2) {
  let h1 = u16(b, off), h2 = u16(b, off + 2);
  if ((h1 & 63488) !== 61440 || (h2 & 53248) !== 53248) return null;
  let s = h1 >> 10 & 1, i1 = 1 - (h2 >> 13 & 1 ^ s), i2 = 1 - (h2 >> 11 & 1 ^ s), imm = s << 24 | i1 << 23 | i2 << 22 | (h1 & 1023) << 12 | (h2 & 2047) << 1;
  return s && (imm -= 1 << 25), at2 + 4 + imm >>> 0;
}
function putBl(b, off, at2, target) {
  let imm = target - (at2 + 4);
  if (imm % 2 || imm < -(1 << 24) || imm >= 1 << 24) throw new MapError(`bl at ${hex(at2)} can't reach ${hex(target)}`);
  imm &= 33554431;
  let s = imm >>> 24, i1 = imm >>> 23 & 1, i2 = imm >>> 22 & 1, j1 = 1 - i1 ^ s, j2 = 1 - i2 ^ s;
  put16(b, off, 61440 | s << 10 | imm >>> 12 & 1023), put16(b, off + 2, 53248 | j1 << 13 | j2 << 11 | imm >>> 1 & 2047);
}
var kind = (r) => r.kind || "word", read = (b, r) => kind(r) === "word" ? u32le(b, r.off) : pairValue(b, r);
function write(b, r, v) {
  kind(r) === "word" ? put32(b, r.off, v) : (putImm16(b, r.off, v & 65535), putImm16(b, r.off2, v >>> 16 & 65535));
}
function checkWords(code, m) {
  for (let r of [
    ...(m.self_refs || []).map((x) => [x, x.value]),
    ...(m.island_ptrs || []).map((x) => [x, x.target]),
    ...(m.table_refs || []).map((x) => [x, x.target])
  ]) {
    let [ref, want] = r;
    if (ref.off + 4 > code.length || kind(ref) !== "word" && ref.off2 + 4 > code.length || read(code, ref) !== want >>> 0)
      throw new MapError(`${m.profile}: site +${hex(ref.off, 1)} doesn't hold ${hex(want)}`);
  }
}
async function moveCode(code, m, newRun) {
  let c = m.code;
  if (code.length !== c.len) throw new MapError(`${m.profile}: code is ${code.length} bytes, the map says ${c.len}`);
  if (c.sha256 && await sha256(code) !== c.sha256) throw new MapError(`${m.profile}: the code is not the build this map describes`);
  let delta = newRun - c.run;
  if (delta % (c.move_alignment || 4)) throw new MapError(`${m.profile}: a move by ${delta} breaks the code's alignment`);
  let out = code.slice();
  for (let r of [...m.self_refs || [], ...m.island_ptrs || []]) {
    let want = r.value ?? r.target, got = read(out, r);
    if (got !== want >>> 0) throw new MapError(`${m.profile}: site +${hex(r.off, 1)} holds ${got === null ? "nothing" : hex(got)}, the map says ${hex(want)}`);
  }
  for (let r of m.self_refs || []) write(out, r, r.value + delta >>> 0);
  return out;
}
function moveBranches(addr, data, m, newRun) {
  let out = data.slice(), delta = newRun - m.code.run;
  for (let b of m.branches || [])
    if (!(b.at < addr || b.at > addr + data.length - 4)) {
      if (blTarget(out, b.at - addr, b.at) !== b.target >>> 0) throw new MapError(`${m.profile}: no bl to ${hex(b.target)} at ${hex(b.at)}`);
      putBl(out, b.at - addr, b.at, b.target + delta);
    }
  return out;
}
var branchesIn = (m, addr, len) => (m.branches || []).filter((b) => addr <= b.at && b.at < addr + len).length;
function tableWindow(m) {
  let tw = (m.table_windows || [])[0];
  if (!tw || tw.min_len === void 0) throw new MapError(`${m.profile}: no cut table window`);
  let lo = tw.min_start ?? tw.run, n = tw.min_len;
  if ([...m.table_refs || [], ...m.island_ptrs || [], ...m.island_refs || []].map((r) => r.target).concat(
    (m.island_refs || []).map((r) => r.at),
    (m.branches || []).map((b) => b.at),
    (m.islands || []).flatMap((i) => [i.start, i.start + i.len - 1])
  ).some((a) => a < lo || a >= lo + n)) throw new MapError(`${m.profile}: the codec refers outside its table window; the window can't move as one block`);
  return [lo, n];
}
async function moveWindow(code, tables, m, codeRun, tablesRun) {
  let [lo, n] = tableWindow(m);
  if (tables.length !== n) throw new MapError(`${m.profile}: tables are ${tables.length} bytes, the map's window ${n}`);
  if ((tablesRun - lo) % 4) throw new MapError(`${m.profile}: a table move by ${tablesRun - lo} breaks the tables' alignment`);
  let moved = await moveCode(code, m, codeRun), dc = codeRun - m.code.run, dt = tablesRun - lo;
  for (let r of m.table_refs || [])
    if (read(moved, r) !== r.target >>> 0) throw new MapError(`${m.profile}: site +${hex(r.off, 1)} doesn't hold ${hex(r.target)}`);
  for (let r of [...m.island_ptrs || [], ...m.table_refs || []]) write(moved, r, r.target + dt >>> 0);
  let tab = tables.slice();
  for (let r of m.island_refs || []) {
    if (u32le(tab, r.at - lo) !== r.target >>> 0) throw new MapError(`${m.profile}: island ref at ${hex(r.at)} doesn't hold ${hex(r.target)}`);
    put32(tab, r.at - lo, r.target + dt);
  }
  for (let b of m.branches || []) {
    if (blTarget(tab, b.at - lo, b.at) !== b.target >>> 0) throw new MapError(`${m.profile}: no bl to ${hex(b.target)} at ${hex(b.at)}`);
    putBl(tab, b.at - lo, b.at + dt, b.target + dc);
  }
  return [moved, tab];
}
async function unmoveWindow(flash, base, m, codeAt) {
  let lo, n;
  try {
    [lo, n] = tableWindow(m);
  } catch {
    return null;
  }
  let c = m.code, tw = m.table_windows[0], off = codeAt - base;
  if (off < 0 || off + c.len > flash.length || !tw.min_sha256) return null;
  let code = flash.slice(off, off + c.len), dc = codeAt - c.run >>> 0;
  for (let r of m.self_refs || []) {
    let got = read(code, r);
    if (got === null || got - r.value >>> 0 !== dc) return null;
    write(code, r, r.value >>> 0);
  }
  let deltas = /* @__PURE__ */ new Set();
  for (let r of [...m.island_ptrs || [], ...m.table_refs || []]) {
    let got = read(code, r);
    if (got === null) return null;
    deltas.add(got - r.target >>> 0);
  }
  if (deltas.size > 1) return null;
  let dt = deltas.size ? [...deltas][0] | 0 : 0;
  for (let r of [...m.island_ptrs || [], ...m.table_refs || []]) write(code, r, r.target >>> 0);
  if (await sha256(code) !== c.sha256) return null;
  let t0 = lo + dt - base;
  if (t0 < 0 || t0 + n > flash.length) return null;
  let tab = flash.slice(t0, t0 + n);
  for (let r of m.island_refs || []) {
    if (u32le(tab, r.at - lo) !== r.target + dt >>> 0) return null;
    put32(tab, r.at - lo, r.target);
  }
  let bd = /* @__PURE__ */ new Set();
  for (let b of m.branches || []) {
    let got = blTarget(tab, b.at - lo, b.at + dt);
    if (got === null) return null;
    bd.add(got - b.target | 0), putBl(tab, b.at - lo, b.at, b.target);
  }
  return bd.size > 1 || await sha256(tab) !== tw.min_sha256 ? null : [code, tab, lo + dt];
}
function moveTables(code, m, moves) {
  let to = (s) => (moves instanceof Map ? moves.get(s) : moves[s]) ?? s;
  for (let g of m.groups || []) if (new Set(g.map((s) => to(s) - s)).size > 1) throw new MapError(`${m.profile}: objects of one group moved by different amounts`);
  for (let r of m.island_refs || []) {
    let o = objectOf(m, r.target);
    if (o !== null && to(o) !== o) throw new MapError(`${m.profile}: object ${hex(r.target)} is referred to from an island; not supported yet`);
  }
  let out = code.slice();
  for (let r of m.table_refs || []) {
    if (read(out, r) !== r.target >>> 0) throw new MapError(`${m.profile}: site +${hex(r.off, 1)} doesn't hold ${hex(r.target)}`);
    let o = objectOf(m, r.target);
    if (to(o) !== o) {
      if (kind(r) !== "word") throw new MapError(`${m.profile}: table ref at +${hex(r.off, 1)} is a ${r.kind}; not supported yet`);
      write(out, r, r.target + (to(o) - o) >>> 0);
    }
  }
  return out;
}
var windowOf = (wins, addr) => wins.findIndex(([a, n]) => a <= addr && addr < a + n);
function layoutSites(m, wins, src, dst) {
  let p = m.profile;
  if (src.length !== wins.length || dst.length !== wins.length) throw new MapError(`${p}: a layout names ${src.length} windows, the profile has ${wins.length}`);
  if (wins[0][0] !== m.code.run || wins[0][1] !== m.code.len) throw new MapError(`${p}: the first window is not the map's code`);
  let align = m.code.move_alignment || 4;
  for (let [i, [a]] of wins.entries())
    for (let lay of [src, dst]) if ((lay[i] - a) % (i === 0 ? align : 4)) throw new MapError(`${p}: window ${i} moved by ${lay[i] - a} breaks its alignment`);
  let moved = (v, lay, what) => {
    let w = windowOf(wins, v);
    if (w < 0) throw new MapError(`${p}: ${what} ${hex(v)} lies in no codec window`);
    return v + lay[w] - wins[w][0] >>> 0;
  }, out = [];
  for (let r of m.self_refs || []) out.push([0, r.off, r, moved(r.value, src, "self ref"), moved(r.value, dst, "self ref")]);
  for (let r of [...m.island_ptrs || [], ...m.table_refs || []]) out.push([0, r.off, r, moved(r.target, src, "table ref"), moved(r.target, dst, "table ref")]);
  for (let r of m.island_refs || []) {
    let w = windowOf(wins, r.at);
    if (w <= 0) throw new MapError(`${p}: island ref at ${hex(r.at)} lies in no table window`);
    out.push([w, r.at - wins[w][0], { kind: "word" }, moved(r.target, src, "island ref"), moved(r.target, dst, "island ref")]);
  }
  for (let b of m.branches || []) {
    let w = windowOf(wins, b.at);
    if (w <= 0) throw new MapError(`${p}: branch at ${hex(b.at)} lies in no table window`);
    let off = b.at - wins[w][0];
    out.push([w, off, { kind: "bl" }, [src[w] + off, moved(b.target, src, "branch")], [dst[w] + off, moved(b.target, dst, "branch")]]);
  }
  return out;
}
var at = (r, off) => ({ ...r, off, off2: off + (r.off2 ?? r.off) - r.off });
function relocate(m, wins, parts, src, dst) {
  if (parts.length !== wins.length || parts.some((d, i) => d.length !== wins[i][1]))
    throw new MapError(`${m.profile}: the windows are [${parts.map((d) => d.length)}] bytes, the profile says [${wins.map(([, n]) => n)}]`);
  let out = parts.map((d) => d.slice());
  for (let [w, off, r, have, want] of layoutSites(m, wins, src, dst)) {
    if (kind(r) === "bl") {
      if (blTarget(out[w], off, have[0]) !== have[1] >>> 0) throw new MapError(`${m.profile}: no bl to ${hex(have[1])} at ${hex(have[0])}`);
      putBl(out[w], off, want[0], want[1]);
      continue;
    }
    let ref = at(r, off);
    if (read(out[w], ref) !== have) throw new MapError(`${m.profile}: window ${w} +${hex(off, 1)} doesn't hold ${hex(have)}`);
    write(out[w], ref, want);
  }
  return out;
}

// flasher/stockfw.js
var StockError = class extends Error {
  constructor(message, code = "internal", params = void 0) {
    super(message), this.name = "StockError", this.code = code, params && (this.params = params);
  }
};
function parseContainer(data, fb) {
  if (data.length < fb.header_len || !startsWith(data, fb.magic))
    throw new StockError('not a TYT/Baofeng firmware file (no "OutSecurityBin" header)', "not-vendor");
  let count = u32le(data, 124);
  if (count === fb.single_segment && (count = 1), count < 1 || count > 15) throw new StockError(`implausible segment count ${count}`, "damaged");
  let segs = [];
  for (let i = 0; i < count; i++) segs.push([u32le(data, 128 + 8 * i), u32le(data, 132 + 8 * i)]);
  let total = segs.reduce((a, s) => a + s[1], 0);
  if (fb.header_len + total > data.length) throw new StockError("segment lengths run past the end of the file", "damaged");
  return segs;
}
function appFileOffset(segs, addr, fb) {
  let off = fb.header_len;
  for (let [base, length] of segs) {
    if (base <= addr && addr < base + length) return off + addr - base;
    off += length;
  }
  throw new StockError(`address 0x${addr.toString(16)} is in no segment`, "damaged");
}
function decrypt(data, off, length, key, fb) {
  if (off < fb.header_len || off + length > data.length) throw new StockError("window outside the payload", "damaged");
  let out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = data[off + i] ^ key[(off + i - fb.header_len) % fb.key_len];
  return out;
}
var noCodec = (f) => `this file is ${f.name}: ${f.why}. The codec comes from the manufacturer's firmware file or a readout of a radio that holds it`, profileFor = (profiles, sha, boardId = null) => boardId && profiles[`${sha}@${boardId}`] || profiles[sha] || null;
async function identify(data, fb, boardId = null) {
  let sha = await sha256(data);
  return { sha, known: fb.known_files[sha] || null, profile: profileFor(fb.profiles, sha, boardId) };
}
function forms(prof) {
  return prof.placement ? [
    { codec_profile: prof.codec_profile, placement: prof.placement, placed: prof.placed, current: !0 },
    ...(prof.former || []).map((f) => ({ ...f, current: !1 }))
  ] : [];
}
var formOf = (prof, form) => form === void 0 ? forms(prof)[0] ?? null : form;
function placedWindows(prof, form) {
  if (form = formOf(prof, form), !form) return prof.windows;
  let pl = form.placement, pd = form.placed, [code, tab, ...rest] = prof.windows, extra = pl.extra ? pl.extra.map((a, i) => [a, rest[i][1], null]) : rest;
  return [[pl.code, code[1], pd.code[1]], [pl.tables ?? tab[0], pl.tables_len ?? tab[1], pd.tables[1]], ...extra];
}
function carve(prof, form) {
  let pl = formOf(prof, form).placement, [code, tab, ...rest] = prof.windows;
  return [[code[0], code[1]], [tab[0], pl.tables_len ?? tab[1]], ...rest.map(([a, n]) => [a, n])];
}
var crcsOf = (form) => [form.placed.code[0], form.placed.tables[0], ...form.placed.extra || []];
function layoutWindows(prof, fb, form) {
  form = formOf(prof, form);
  let wins = placedWindows(prof, form).map(([a, n]) => [a, n]);
  return form ? [...wins, [fb.descriptor.addr, fb.descriptor.len]] : wins;
}
function descriptor(prof, fb, form) {
  form = formOf(prof, form);
  let wins = placedWindows(prof, form), crcs = crcsOf(form), d = fb.descriptor;
  if (wins.length - 1 > d.windows) throw new StockError(`${wins.length - 1} table windows: the descriptor holds ${d.windows}`);
  let words = [d.magic, d.version, form.placement.tag, wins[0][0], wins[0][1], crcs[0], wins.length - 1];
  for (let i = 0; i < d.windows; i++) words.push(...i + 1 < wins.length ? [wins[i + 1][0], wins[i + 1][1], crcs[i + 1]] : [0, 0, 0]);
  let out = new Uint8Array(d.len), view = new DataView(out.buffer);
  return words.forEach((w, i) => view.setUint32(4 * i, w >>> 0, !0)), view.setUint32(d.len - 4, crc32(out.subarray(0, d.len - 4)), !0), out;
}
var mapOf = (prof, fb) => prof.map || byCodeSha(fb.codec_maps, prof.windows[0][2])[0] || null;
async function unplace(prof, form, parts, fb) {
  let m = mapOf(prof, fb), wins = carve(prof, form);
  if (!m || parts.map(([a]) => a).join() !== placedWindows(prof, form).map(([a]) => a).join()) return null;
  let back;
  try {
    back = relocate(m, wins, parts.map(([, d]) => d), parts.map(([a]) => a), wins.map(([a]) => a));
  } catch (e) {
    if (e instanceof MapError) return null;
    throw e;
  }
  let tw = (m.table_windows || [])[0] || {}, out = [];
  for (let [i, [a, n]] of wins.entries()) {
    let want = prof.windows[i][2];
    if (n !== prof.windows[i][1] && (want = a === tw.min_start && n === tw.min_len ? tw.min_sha256 : null), !want || await sha256(back[i]) !== want) return null;
    out.push([a, back[i]]);
  }
  return out;
}
async function checkForm(prof, form, parts, fb) {
  let wins = form ? placedWindows(prof, form) : prof.windows;
  if (parts.length !== wins.length || parts.some(([a, d], i) => a !== wins[i][0] || d.length !== wins[i][1]) || parts[0][1].length < 4 || u32le(parts[0][1], 0) !== fb.codec_sig) return !1;
  if (wins.every(([, , want]) => want)) {
    for (let [i, [, d]] of parts.entries()) if (await sha256(d) !== wins[i][2]) return !1;
    return !0;
  }
  return await unplace(prof, form, parts, fb) !== null;
}
async function fromForm(prof, form, parts, fb) {
  if (!await checkForm(prof, form, parts, fb)) return null;
  if (form?.current) return [...parts, [fb.descriptor.addr, descriptor(prof, fb, form)]];
  let stock = form ? await unplace(prof, form, parts, fb) : parts;
  return stock && place(prof, stock, fb);
}
async function place(prof, segs, fb) {
  if (!prof.placement) return segs;
  let pl = prof.placement, m = mapOf(prof, fb);
  if (!m) throw new StockError(`no codec map for ${prof.name}: its code can't be moved`, "unmapped");
  let [[, code], [stockTab, tables], ...rest] = segs, moved, tab, tabAddr = stockTab, extra = rest;
  try {
    if (pl.extra) {
      let wins = carve(prof), out = relocate(m, wins, [code, tables.slice(0, wins[1][1]), ...rest.map(([, d]) => d)], wins.map(([a]) => a), placedWindows(prof).map(([a]) => a));
      [moved, tab] = out, tabAddr = pl.tables, extra = pl.extra.map((a, i) => [a, out[i + 2]]);
    } else pl.tables !== void 0 ? ([moved, tab] = await moveWindow(code, tables, m, pl.code, pl.tables), tabAddr = pl.tables) : (moved = await moveCode(code, m, pl.code), tab = moveBranches(tabAddr, tables.slice(0, pl.tables_len ?? tables.length), m, pl.code));
  } catch (e) {
    throw e instanceof MapError ? new StockError(`can't move the codec: ${e.message}`) : e;
  }
  if (!pl.extra && pl.tables === void 0 && branchesIn(m, tabAddr, tab.length) !== (m.branches || []).length) throw new StockError("a branch into the code lies outside the tables the merge keeps");
  let want = placedWindows(prof), crcs = crcsOf(forms(prof)[0]), got = [moved, tab, ...extra.map(([, d]) => d)];
  for (let [i, d] of got.entries())
    if (want[i][2] ? await sha256(d) !== want[i][2] : crc32(d) !== crcs[i] >>> 0) throw new StockError("the moved codec doesn't match the profile");
  return [[pl.code, moved], [tabAddr, tab], ...extra, [fb.descriptor.addr, descriptor(prof, fb)]];
}
async function extract(data, key, fb, profiles = fb.profiles, boardId = null) {
  let sha = await sha256(data), prof = profileFor(profiles, sha, boardId);
  if (!prof) {
    let bare = fb.no_codec_files?.[sha];
    if (bare) throw new StockError(noCodec(bare), "not-vendor", { known: bare.name });
    let known = fb.known_files[sha], names = Object.values(profiles).filter((p) => !boardId || p.board === boardId).map((p) => p.name).join(", ");
    throw new StockError(`${known ? "this file is " + known : "unknown stock file"}, not a supported codec source. Supported: ${names}`, "unmapped", { known: known || null });
  }
  if (boardId && prof.board !== boardId)
    throw new StockError(
      `${prof.name} is a firmware file for the ${fb.boards[prof.board]?.name || prof.board}, not the ${fb.boards[boardId]?.name || boardId}`,
      "other-radio",
      { board: prof.board, file: prof.name }
    );
  if (data.length !== prof.size) throw new StockError(`size ${data.length}, expected ${prof.size}`);
  prof.file_radio && (key = await deriveKey(data, prof.key_sha256, fb));
  let segs = parseContainer(data, fb);
  if (JSON.stringify(segs) !== JSON.stringify(prof.segments)) throw new StockError("unexpected segment table");
  let out = [];
  for (let [i, [addr, length, want]] of prof.windows.entries()) {
    let plain = decrypt(data, appFileOffset(segs, addr, fb), length, key, fb);
    if (await sha256(plain) !== want) throw new StockError(`decrypted ${i === 0 ? "code" : i === 1 ? "tables" : "table"} window does not match (wrong key?)`);
    out.push([addr, plain]);
  }
  if (u32le(out[0][1], 0) !== fb.codec_sig) throw new StockError("the codec's first word is wrong");
  return { profile: prof, segments: await place(prof, out, fb) };
}
async function fromFlash(flash, fb, profiles = fb.profiles, base = 134217728) {
  let grab = (wins) => {
    let parts = [];
    for (let [a, n] of wins) {
      let off = a - base;
      if (off < 0 || off + n > flash.length) return null;
      parts.push([a, flash.slice(off, off + n)]);
    }
    return parts;
  };
  for (let prof of Object.values(profiles)) {
    let parts = grab(prof.windows);
    if (parts && await checkForm(prof, null, parts, fb)) return { profile: prof, segments: await place(prof, parts, fb) };
    for (let form of forms(prof)) {
      let placed = grab(placedWindows(prof, form)), got = placed && await fromForm(prof, form, placed, fb);
      if (got) return { profile: prof, segments: got };
    }
  }
  return null;
}
async function fromMoved(flash, fb, profiles = fb.profiles, base = 134217728, log = null) {
  let cands = [];
  for (let prof of Object.values(profiles)) {
    let m = prof.placement ? prof.map || byCodeSha(fb.codec_maps, prof.windows[0][2])[0] : null;
    if (!(!m || m.code.len !== prof.windows[0][1])) {
      try {
        tableWindow(m);
      } catch {
        continue;
      }
      cands.push([prof, m]);
    }
  }
  if (!cands.length)
    return log?.("moved codec search: no profile with a movable map"), null;
  let starts = 0, failed = [];
  for (let o = 0; o + 4 <= flash.length; o += 4)
    if (u32le(flash, o) === fb.codec_sig) {
      starts++;
      for (let [prof, m] of cands) {
        let got = await unmoveWindow(flash, base, m, base + o);
        if (!got) continue;
        let parts = [[prof.windows[0][0], got[0]], [prof.windows[1][0], got[1]]], ok = !0;
        for (let [a, n, want] of prof.windows.slice(2)) {
          let d = flash.slice(a - base, a - base + n);
          if (a < base || d.length !== n || await sha256(d) !== want) {
            ok = !1;
            break;
          }
          parts.push([a, d]);
        }
        if (!ok) {
          failed.push(`${prof.name} at ${hex(base + o)}: an extra window differs`);
          continue;
        }
        try {
          let segments = await place(prof, parts, fb);
          return log?.(`moved codec search: ${prof.name} at ${hex(base + o)} (${starts} code start(s) checked)`), { profile: prof, segments, at: base + o };
        } catch (e) {
          if (!(e instanceof StockError)) throw e;
          failed.push(`${prof.name} at ${hex(base + o)}: ${e.message}`);
        }
      }
    }
  return log?.(`moved codec search: none in ${starts} code start(s) against ${cands.length} profile(s)${failed.length ? `; ${failed.slice(0, 3).join("; ")}` : ""}`), null;
}
function sameLayout(prof, profiles) {
  let key = (p) => JSON.stringify([p.board, p.windows, p.placement ?? null, p.placed ?? null]);
  return Object.values(profiles).filter((p) => key(p) === key(prof));
}
function layoutName(prof, profiles) {
  let same = sameLayout(prof, profiles), vs = (same.length ? same : [prof]).map((p) => p.version), parts = vs.map((v) => {
    let i = v.indexOf(" ");
    return i < 0 ? [v, ""] : [v.slice(0, i), v.slice(i + 1)];
  }), tails = new Set(parts.map(([, t]) => t));
  return vs.length > 1 && tails.size === 1 && parts[0][1] ? `${parts.map(([h]) => h).join("/")} ${parts[0][1]}` : vs.join(" / ");
}
function stockApplication(data, key, board, fb) {
  let segs = parseContainer(data, fb), seg = segs.find(([base]) => base === board.app_base);
  if (!seg) throw new StockError("the file has no application segment at the radio's application base", "wrong-key");
  return [seg[0], decrypt(data, appFileOffset(segs, seg[0], fb), seg[1], key, fb)];
}
async function deriveKey(data, wantSha, fb, { maxAlternatives = 2, candidates = 24 } = {}) {
  let total = parseContainer(data, fb).reduce((a, s) => a + s[1], 0), payload = data.subarray(fb.header_len, fb.header_len + total), K = fb.key_len;
  if (payload.length < 64 * K) throw new StockError("the file is too short to derive the key from", "damaged");
  let cols = [];
  for (let j = 0; j < K; j++) cols.push(mostCommon(payload, j, K, 8));
  let base = Uint8Array.from(cols.map((c) => c[0][0]));
  if (await sha256(base) === wantSha) return base;
  let cands = cols.map((c) => c.map((x) => x[0])), margin = cols.map((c) => c[0][1] - (c.length > 1 ? c[1][1] : 0)), doubtful = stableOrder(K, (j) => margin[j]).slice(0, candidates), k = await alternatives(base, cands.map((c) => c.slice(0, 4)), doubtful, wantSha, maxAlternatives);
  if (k) return k;
  let pairs = [];
  for (let j = 0; j < K; j++) {
    let m = /* @__PURE__ */ new Map(), start = j || K;
    for (let i = start; i < payload.length; i += K) {
      let p = payload[i - 1] << 8 | payload[i];
      m.set(p, (m.get(p) || 0) + 1);
    }
    pairs.push(m);
  }
  let rel = stableOrder(K, (j) => cols[j].length > 1 ? -(cols[j][0][1] - cols[j][1][1]) / cols[j][0][1] : -1);
  for (let [frac, strict] of [[0.4, !1], [0.4, !0], [0.3, !1], [0.3, !0], [0.2, !0]]) {
    let [refined, scoreMargin] = refine(pairs, cands, base, rel.slice(0, Math.floor(K * frac)), strict, K);
    if (await sha256(refined) === wantSha) return refined;
    let order = stableOrder(K, (j) => scoreMargin[j]).slice(0, Math.floor(candidates / 2)), alt = cands.map((c, j) => [refined[j], ...c.filter((b) => b !== refined[j]).slice(0, 2)]);
    if (k = await alternatives(refined, alt, order, wantSha, maxAlternatives), k) return k;
  }
  throw new StockError("could not derive the bootloader key from this file (is it a stock firmware file for this radio?)", "wrong-key");
}
function mostCommon(payload, j, K, n) {
  let count = new Uint32Array(256), first = new Int32Array(256).fill(-1), seen = 0;
  for (let i = j; i < payload.length; i += K) {
    let b = payload[i];
    first[b] < 0 && (first[b] = seen++), count[b]++;
  }
  return [...Array(256).keys()].filter((b) => count[b]).sort((a, b) => count[b] - count[a] || first[a] - first[b]).slice(0, n).map((b) => [b, count[b]]);
}
function stableOrder(n, key) {
  return [...Array(n).keys()].sort((a, b) => key(a) - key(b) || a - b);
}
async function alternatives(base, cands, order, wantSha, maxAlternatives) {
  for (let r = 1; r <= maxAlternatives; r++)
    for (let js of combinations(order, r))
      for (let alts of product(js.map((j) => cands[j].slice(1)))) {
        let k = base.slice();
        if (js.forEach((j, n) => {
          k[j] = alts[n];
        }), await sha256(k) === wantSha) return k;
      }
  return null;
}
function refine(pairs, cands, start, seedColumns, strict, K, rounds = 8) {
  let key = Uint8Array.from(start), seed = new Set(seedColumns), margin = new Float64Array(K), logp = [new Float64Array(65536), new Float64Array(65536)];
  for (let rnd = 0; rnd < rounds; rnd++) {
    let counts = [new Float64Array(65536).fill(1), new Float64Array(65536).fill(1)];
    for (let j = 0; j < K; j++) {
      let jl = (j - 1 + K) % K;
      if (rnd === 0 && !(seed.has(j) && seed.has(jl))) continue;
      let m = counts[jl & 1], kl = key[jl], kj = key[j];
      for (let [p, n] of pairs[j]) m[(p >> 8 ^ kl) << 8 | p & 255 ^ kj] += n;
    }
    for (let s = 0; s < 2; s++) for (let i = 0; i < 65536; i++) logp[s][i] = Math.log(counts[s][i]);
    let changed = 0;
    for (let j = 0; j < K; j++) {
      if (rnd === 0 && seed.has(j)) continue;
      let jl = (j - 1 + K) % K, jr = (j + 1) % K, left = logp[jl & 1], right = logp[j & 1], kl = key[jl], kr = key[jr], trust = rnd !== 0 || !strict, useL = trust || seed.has(jl), useR = trust || seed.has(jr);
      if (!useL && !useR) continue;
      let scored = [];
      for (let k of cands[j]) {
        let sc = 0;
        if (useL) for (let [p, n] of pairs[j]) sc += n * left[(p >> 8 ^ kl) << 8 | p & 255 ^ k];
        if (useR) for (let [p, n] of pairs[jr]) sc += n * right[(p >> 8 ^ k) << 8 | p & 255 ^ kr];
        scored.push([sc, k]);
      }
      scored.sort((a, b) => b[0] - a[0] || b[1] - a[1]), margin[j] = scored.length > 1 ? scored[0][0] - scored[1][0] : 1e9, scored[0][1] !== key[j] && (key[j] = scored[0][1], changed++);
    }
    if (rnd && !changed) break;
  }
  return [key, margin];
}
function* combinations(items, r, start = 0, acc = []) {
  if (acc.length === r) {
    yield acc.slice();
    return;
  }
  for (let i = start; i < items.length; i++)
    acc.push(items[i]), yield* combinations(items, r, i + 1, acc), acc.pop();
}
function* product(lists, i = 0, acc = []) {
  if (i === lists.length) {
    yield acc.slice();
    return;
  }
  for (let v of lists[i])
    acc.push(v), yield* product(lists, i + 1, acc), acc.pop();
}

// flasher/protect.js
var NAMES = { progmem: "program memory", data: "data memory", nand: "NAND", secreg: "security registers" }, ProtectedError = class extends Error {
  constructor(message, regions) {
    super(message), this.name = "ProtectedError", this.code = "protected", this.regions = regions;
  }
}, hex2 = (x) => "0x" + x.toString(16).toUpperCase(), describe = (p) => `${NAMES[p.mem]} ${hex2(p.start)}-${hex2(p.end)}, ${p.what}`;
function overlapping(protect, mem, start, end2) {
  if (!(mem in NAMES)) throw new Error(`unknown memory ${mem}`);
  return (protect || []).filter((p) => p.mem === mem && p.start < end2 && start < p.end);
}
function check(protect, mem, start, end2, action = "write") {
  let hit = overlapping(protect, mem, start, end2);
  if (hit.length)
    throw new ProtectedError(`refusing to ${action} ${NAMES[mem]} ${hex2(start)}-${hex2(end2)}: it overlaps a protected region (${hit.map(describe).join("; ")}). Nothing was written`, hit);
}
function checkWhole(protect, mem) {
  let hit = (protect || []).filter((p) => p.mem === mem);
  if (hit.length) throw new ProtectedError(`refusing to erase the whole ${NAMES[mem]}: it holds protected regions (${hit.map(describe).join("; ")})`, hit);
}

// flasher/stub.js
var GOOD_CHIPS = ["FTDI", "CP210x", "PL2303"], StubError = class extends Error {
  constructor(message, code = null) {
    super(message), this.code = code;
  }
}, FrameError = class extends StubError {
}, EccError = class extends StubError {
}, SECTOR = 4096, PAGE = 256, WINDOW = 16, PACK = 16;
var ROM_BLOCK = 256, OK = 5, BADSUM = 10, BADOP = 11, SPITIMEOUT = 12, TOOLONG = 14, NOWEL = 15, ECC = 13, NAND_PAGE = 2048, WRITE_VERSION = 7, SSI_PROG = 67108864, SSI_DATA = 336199680, QUAD_ENABLE = 285212764, LCSFC_BAUDR = 285212720, SYS_SOFT_RSTN = 285212672, TIMER2_VALUE = 335544344, WDT_LOCK = 335609856, WDT_EN = 335609872, WDT_KEY = 1524265472, CRASH_SOFT_MARK = 402685684, CRASH_BOOT_SOFT = 1413893971, STUB_MAGIC = 1112749891, DL_STUB = 26, ROM_HELLO = [2, 36, 0, 3], ROM_ACK = [2, 5, 0, 3], ROM_REPLY = [2, 20, 0, 3], ROM_NAK = [2, 10, 0, 3], signOffAt = (b, i) => b[i] === 0 && b[i + 3] === 3 && (b[i + 1] | b[i + 2]) !== 0, romSignOffs = (b) => {
  let n = 0;
  for (let i = 0; i + 4 <= b.length; i++) n += signOffAt(b, i) ? 1 : 0;
  return n;
}, gaveUp = (b, sent = null) => romSignOffs(b) > (sent ? romSignOffs(sent) : 0), SIGN_OFF_QUIET = 30, BURST_GAP = 15, GROUP_QUIET = 300, GARBLED_MIN = 2, GARBLED_APART = [25, 300], ROM_REPEAT = 30, ROM_REPEAT_AFTER = 150, limits = { drain: 8e3 }, MEM = {
  progmem: { base: SSI_PROG, cs: null, size: 1048576, name: "program memory" },
  q128: { base: SSI_DATA, cs: 18, size: 16777216, name: "data memory" },
  nand: { base: SSI_DATA, cs: 18, size: 268435456, name: "NAND", nand: !0 }
}, NAND_FLAG = 4, NOREPLY_DRAIN_MS = 50, DONE_LED = [[0, 255, 150], [0, 0, 150], [0, 255, 150], [0, 0, 150], [0, 255, 150], [0, 0, 150]], sum8 = (b) => b.reduce((a, x) => a + x & 255, 0), be16 = (n) => new Uint8Array([n >> 8 & 255, n & 255]), u32be = (b, o) => (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0, romCmd = (op, payload = new Uint8Array(0)) => concat(new Uint8Array([2, op, sum8(payload), 3]), payload), isBlank = (b) => b.every((x) => x === 255), hexBytes = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(" "), memArgs = (m, sectors = !1) => new Uint8Array([1 | (m.cs !== null ? 2 : 0) | (sectors && m.nand ? NAND_FLAG : 0), m.cs || 0]);
function find(buf, pat) {
  outer: for (let i = 0; i + pat.length <= buf.length; i++) {
    for (let k = 0; k < pat.length; k++) if (buf[i + k] !== pat[k]) continue outer;
    return i;
  }
  return -1;
}
var SRAM = [65536, 360448];
function stubImages(json) {
  return { image: Uint8Array.from(atob(json.univ.data), (c) => c.charCodeAt(0)), sha: json.univ.sha256, load: json.univ.load, run: json.univ.run, end: json.univ.end };
}
function univLayout(image) {
  return image.length < 192 || String.fromCharCode(...image.subarray(128, 132)) !== "UCFG" || (image[132] | image[133] << 8) < 2 ? null : [u32le(image, 184), u32le(image, 188)];
}
var ROM_FLAG = Uint8Array.of(116, 104, 100, 12), hasRomFlag = (sector) => sector.length >= 8 && ROM_FLAG.every((b, i) => sector[i] === b);
function romFlagSector(cur, entry) {
  let out = hasRomFlag(cur) ? cur.slice(0, SECTOR) : new Uint8Array(SECTOR).fill(255);
  return out.set(ROM_FLAG, 0), out.set(le32(entry), 4), out;
}
var DEFAULT_LED = { red: 33, green: 32 }, UCFG_LED = 168;
function univForBoard(image, led) {
  if (!led || !univLayout(image)) return image;
  let out = image.slice();
  return out.set(le32(led.red), UCFG_LED), out.set(le32(led.green), UCFG_LED + 4), out;
}
function univFits(image, load, window = null) {
  let lay = univLayout(image);
  if (!lay) throw new StubError("this does not look like the universal stub image");
  let [run, end2] = lay, n = image.length, hex3 = (x) => "0x" + x.toString(16);
  if (!(SRAM[0] <= run && run + n <= end2 && end2 <= SRAM[1])) throw new StubError(`the stub's RAM ${hex3(run)}-${hex3(end2)} is outside SRAM`);
  if (load % 4 || load < SRAM[0] || load + n > SRAM[1]) throw new StubError(`the stub can't be loaded at ${hex3(load)}`);
  if (window && (load < window[0] || load + n > window[0] + window[1])) throw new StubError(`the stub does not fit the RAM the firmware offers at ${hex3(window[0])}`);
  if (load !== run && load < run + n && run < load + n) throw new StubError(`loading the stub at ${hex3(load)} overlaps its run address ${hex3(run)}`);
  return lay;
}
var Stub = class _Stub {
  // stream: link.js SerialStream or a simulated one (buf, write, clear, take)
  constructor(stream, { log = () => {
  }, retries = 6, cable = "" } = {}) {
    this.s = stream, this.log = log, this.cable = cable, this.echo = !1, this.retries = retries, this.retried = 0, this.info = null, this.size = {}, this.v6 = null, this.sectorOp = !1, this.configured = null, this.protect = [], this.noise = null;
  }
  async readExact(n, timeout) {
    let until = Date.now() + timeout;
    for (; this.s.buf.length < n && Date.now() < until; ) await sleep(1);
    return this.s.take(Math.min(n, this.s.buf.length));
  }
  // ---- boot ROM
  // Resolves once the boot ROM greets the host (the radio was just switched on, or soft-reset). signal stops it.
  //
  // The ROM waits only about 48 ms for the answer, and a slow cable or USB hub can take longer than that to carry the
  // greeting in and the answer out. repeat (ms, slow cable mode): send the answer that often all along, so one is on
  // its way when the greeting goes out; only with the radio off at the start, since the firmware of a radio left on
  // would get it too. Resolves {answered}: true when the ROM took one of those (a NAK of a later one shows it, or the
  // greeting and ROM_REPEAT_AFTER ms of answers after it without the ROM giving up).
  //
  // The ROM giving up ends the wait with a code: rom-deaf when its greeting was seen and answers were on their way
  // (nothing the cable sends reaches the radio: no slower sending helps), rom-booted otherwise. rom-garbled: the
  // ROM's two frames came in a shape that can only be them, but not as their bytes (the cable reads the line wrong)
  async waitForRom(timeout, { signal, repeat = 0 } = {}) {
    let until = Date.now() + timeout;
    this.s.clear();
    let sending = Promise.resolve(), next = 0, heard = 0, failed = null, tail = null, had = 0, bursts = [], seen = [];
    try {
      for (; Date.now() < until; ) {
        if (signal?.aborted) throw new StubError("stopped");
        if (repeat && Date.now() >= next && (next = Date.now() + repeat, sending = sending.then(() => this.s.write(new Uint8Array(ROM_REPLY))).catch((e) => {
          failed ||= e;
        })), failed) throw failed;
        let b = this.s.buf, now = Date.now();
        if (b.length > had) {
          let last = bursts[bursts.length - 1];
          last && now - last.end < BURST_GAP ? (last.n += b.length - had, last.end = now) : bursts.push({ at: now, end: now, n: b.length - had }), seen.push(...b.subarray(had));
        }
        if (had = b.length, !heard && bursts.length && now - bursts[bursts.length - 1].end >= GROUP_QUIET) {
          let [one, two] = bursts;
          if (bursts.length === 2 && one.n >= GARBLED_MIN && two.n >= GARBLED_MIN && two.at - one.at >= GARBLED_APART[0] && two.at - one.at <= GARBLED_APART[1])
            throw this.log(`two frames that are not the boot ROM's greeting: ${hexBytes(Uint8Array.from(seen.slice(0, 16)))}`), this.s.take(b.length), new StubError("the radio's boot ROM greeted, but the bytes came through the cable wrong: the cable reads the radio's line at the wrong rate or badly", "rom-garbled");
          bursts = [], seen = [];
        }
        let at2 = find(b, ROM_HELLO);
        if (at2 >= 0) {
          if (this.s.take(at2 + ROM_HELLO.length), !repeat) return { answered: !1 };
          heard = Date.now();
          continue;
        }
        if (repeat && (find(b, ROM_NAK) >= 0 || heard && !gaveUp(b) && Date.now() - heard >= ROM_REPEAT_AFTER))
          return this.s.take(b.length), { answered: !0 };
        if (heard && gaveUp(b))
          throw this.log(`after the boot ROM greeting: ${hexBytes(b.subarray(0, 16))}`), this.s.take(b.length), new StubError("the radio's boot ROM greeted, but none of the answers sent ahead reached it and it started the firmware: the radio does not receive what the cable sends", "rom-deaf");
        if (b.length >= 4 && signOffAt(b, b.length - 4)) {
          if (tail?.n !== b.length) tail = { n: b.length, at: Date.now() };
          else if (Date.now() - tail.at >= SIGN_OFF_QUIET)
            throw this.s.take(b.length), new StubError(repeat ? "the radio started its firmware without taking the loader, even with the answer sent ahead" : "the radio started its firmware: its boot ROM's greeting did not come through", "rom-booted");
        } else
          tail = null;
        b.length > 64 && !tail && this.s.take(b.length - 3), had = this.s.buf.length, await sleep(1);
      }
    } finally {
      await sending;
    }
    throw new StubError("the radio's boot ROM did not answer");
  }
  // The boot ROM's acknowledgement of `sent`, within timeout. A cable that echoes (some USB-serial cables loop TX back
  // to RX) puts an exact copy of the frame first: it is dropped and the reading goes on. Other bytes ahead of the ack
  // (a damaged echo, seen on a CH340 cable) are passed over: the ack is the last thing the ROM sends, so it counts
  // when the bytes end with it. A NAK or the ROM giving up ends the wait. {ok, got, late}: got is what came instead,
  // for the log and the error; late: the ROM gave up
  async romAck(sent, timeout) {
    let until = Date.now() + timeout;
    for (; ; ) {
      let b = this.s.buf, n = Math.min(b.length, sent.length), echo = n > 0;
      for (let k = 0; k < n && echo; k++) echo = b[k] === sent[k];
      if (echo && b.length >= sent.length && !(b.length >= 4 && ROM_ACK.every((x, k) => b[k] === x))) {
        this.s.take(sent.length), this.echo || this.log("the cable echoes what the page sends; the echo is ignored"), this.echo = !0;
        continue;
      }
      let ends = (pat) => b.length >= 4 && pat.every((x, k) => b[b.length - 4 + k] === x);
      if (ends(ROM_ACK) && !(echo && b.length < sent.length))
        return b.length > 4 && this.log(`before the boot ROM's acknowledgement: ${hexBytes(b.subarray(0, Math.min(16, b.length - 4)))}`), this.s.take(b.length), { ok: !0, got: null };
      if (!echo && gaveUp(b, sent)) return { ok: !1, late: !0, got: this.s.take(Math.min(16, b.length)) };
      if (!echo && ends(ROM_NAK)) return { ok: !1, got: this.s.take(Math.min(16, b.length)) };
      if (Date.now() >= until) return { ok: !1, got: this.s.take(Math.min(16, b.length)) };
      await sleep(1);
    }
  }
  // What failed in the boot ROM load, with the bytes received, the cable and the ways out (the page offers the radio's
  // factory update mode next to Try Again: c7000ui.js factoryWay)
  romError(what, got) {
    let bytes = got?.length ? `received ${hexBytes(got)}` : "nothing received", cable = this.cable ? `the ${this.cable} programming cable` : "the programming cable", others = GOOD_CHIPS.filter((x) => x !== this.cable), chips = `${others.slice(0, -1).join(", ")} or ${others[others.length - 1]}`;
    return new StubError(`${what} (${bytes}${this.echo ? "; the cable echoes" : ""}). The radio's boot ROM did not take the loader over ${cable}. Check that the plug is all the way in, try a cable with one of these chips: ${chips}, ` + (this.repeated ? "or install through the radio's factory update mode instead, which needs no load over the cable" : "or try the slow cable mode"));
  }
  // The ROM said it stopped waiting (its sign-off) before the answer to its greeting reached it
  romLate(got) {
    return new StubError(`the radio's boot ROM stopped waiting before the page's answer reached it (received ${hexBytes(got.subarray(0, 16))}). ` + (this.repeated ? "It did so even with the answer sent ahead" : "The cable or a USB hub carries it too slowly: try the slow cable mode"), "rom-late");
  }
  // Answer the ROM's greeting at once (it waits only about 48 ms), load the stub at `load` and start it. answered:
  // waitForRom's slow cable mode answered already. The ROM has no timeout once it took the answer (hardware-dm32.md 13.3)
  async loadThroughRom(image, load, progress = () => {
  }, { answered = !1 } = {}) {
    univFits(image, load), this.repeated = answered;
    let hello = new Uint8Array(ROM_REPLY);
    answered || await this.s.write(hello), await sleep(50);
    let reply = this.s.take(this.s.buf.length);
    for (let quiet = 0, until = Date.now() + 1500; answered && quiet < 100 && Date.now() < until; quiet += 10)
      await sleep(10), this.s.buf.length && (reply = concat(reply, this.s.take(this.s.buf.length)), quiet = -10);
    if (gaveUp(reply))
      throw this.log(`after the boot ROM greeting: ${hexBytes(reply.subarray(0, 16))}`), this.romLate(reply);
    find(reply, hello) >= 0 && (this.echo = !0, this.log("the cable echoes what the page sends; the echo is ignored")), reply.length && this.log(`after the boot ROM greeting: ${hexBytes(reply.subarray(0, 16))}`);
    let padded = new Uint8Array(Math.ceil(image.length / ROM_BLOCK) * ROM_BLOCK).fill(255);
    padded.set(image);
    let blocks = padded.length / ROM_BLOCK;
    this.log(`boot ROM answered; loading the ${padded.length}-byte stub (${blocks} blocks)`);
    for (let i = 0; i < blocks; i++) {
      let payload = concat(be32(load + i * ROM_BLOCK), new Uint8Array([0, 0, 0, 64]), padded.subarray(i * ROM_BLOCK, (i + 1) * ROM_BLOCK)), ok = !1, got = null;
      for (let attempt = 0; attempt < 3 && !ok; attempt++) {
        this.s.clear();
        let frame = romCmd(24, payload);
        await this.s.write(frame);
        let r2 = await this.romAck(frame, 1e3);
        if (ok = r2.ok, got = r2.got, !ok && r2.late) throw this.romLate(got);
        ok || this.log(`stub block ${i} not acknowledged (${got?.length ? `received ${hexBytes(got)}` : "nothing received"}), sending it again`);
      }
      if (!ok) throw this.romError(`stub block ${i} was not acknowledged`, got);
      progress(i + 1, blocks);
    }
    this.s.clear();
    let go = romCmd(27, be32(load));
    await this.s.write(go);
    let r = await this.romAck(go, 1e3);
    if (!r.ok)
      throw this.log(`start command not acknowledged (${r.got?.length ? `received ${hexBytes(r.got)}` : "nothing received"})`), this.romError("the start command was not acknowledged", r.got);
    await this.helloWithin(3e3, "the stub was started but does not answer");
  }
  // ---- entry from RadioFoundry (debug link STUB, docs/spec/debuglink.md 3.18)
  // {load, size, chunk} when the running RadioFoundry offers stub entry, null when it doesn't (built without
  // CONFIG_STUB_ENTRY: it refuses the command). strict: no answer throws instead of giving null. A port that went
  // away (the radio switched off or into update mode since it was connected) once read as "built without" on a
  // build that had stub entry
  static async rfoundryOffer(link, { strict = !1 } = {}) {
    let r;
    try {
      r = await link.request(DL_STUB, new Uint8Array([0]));
    } catch (e) {
      if (!strict || e instanceof LinkError && /status/.test(e.message)) return null;
      throw new StubError(`RadioFoundry does not answer on this port (${e.message}): check that the radio is on and running RadioFoundry, then connect again`);
    }
    return r.length < 14 || u32le(r, 0) !== STUB_MAGIC ? null : { load: u32le(r, 4), size: u32le(r, 8), chunk: Math.min(r[12] | r[13] << 8, 59) };
  }
  // entry: where RadioFoundry jumps (the offered load address unless the stub runs elsewhere, as the STM32F4 one does)
  async enterFromRFoundry(image, progress = () => {
  }, { entry = null } = {}) {
    let link = new Link(this.s), dl = async (payload, what) => {
      let last;
      for (let i = 0; i < 4; i++)
        try {
          return await link.request(DL_STUB, payload);
        } catch (e) {
          if (last = e, !(e instanceof LinkError) || /status/.test(e.message)) break;
        }
      throw new StubError(`RadioFoundry refused ${what} (${last?.message})`);
    }, offer = await _Stub.rfoundryOffer(link, { strict: !0 });
    if (!offer) throw new StubError("this RadioFoundry build cannot hand over to the loader (built without CONFIG_STUB_ENTRY)");
    if (image.length > offer.size) throw new StubError(`the stub (${image.length} bytes) does not fit RadioFoundry's free RAM (${offer.size} bytes)`);
    entry === null && univFits(image, offer.load, [offer.load, offer.size]), this.log(`RadioFoundry offers ${offer.size} bytes of RAM at 0x${offer.load.toString(16)}; sending the ${image.length}-byte stub`), await dl(concat(new Uint8Array([1]), le32(STUB_MAGIC), le32(image.length), le32(crc32(image)), le32(entry ?? offer.load)), "the stub transfer");
    for (let off = 0; off < image.length; off += offer.chunk)
      await dl(concat(new Uint8Array([2]), le32(off), image.subarray(off, off + offer.chunk)), `the chunk at ${off}`), progress(Math.min(off + offer.chunk, image.length), image.length);
    await dl(concat(new Uint8Array([3]), le32(STUB_MAGIC)), "to start the loader (image incomplete or CRC mismatch; status 7: this firmware needs a newer loader, reload the page)"), this.log("RadioFoundry is jumping to the stub"), this.jumped = !0, await this.afterJump();
  }
  async afterJump() {
    await sleep(300), await this.drain(300), await this.helloWithin(3e3, "RadioFoundry jumped to the stub but it does not answer: switch the radio off and on, then connect again");
  }
  // ---- stub frames: 02 op len(2) chk 03 payload -> 02 status len(2) chk 03 payload
  async request(op, payload = new Uint8Array(0), { retries = this.retries, timeout = 1e3 } = {}) {
    let frame = concat(new Uint8Array([2, op, payload.length >> 8, payload.length & 255, sum8(payload), 3]), payload), why = "";
    for (let attempt = 0; attempt <= retries; attempt++) {
      this.s.clear(), await this.s.write(frame);
      let hdr = await this.readExact(6, timeout);
      if (hdr.length !== 6 || hdr[0] !== 2 || hdr[5] !== 3) why = "no or malformed reply header";
      else {
        let n = hdr[2] << 8 | hdr[3], body = await this.readExact(n, 500 + n * 0.2);
        if (body.length !== n) why = `reply short (${body.length} of ${n} bytes)`;
        else if (sum8(body) !== hdr[4]) why = "reply checksum";
        else {
          if (hdr[1] === OK) return body;
          if (hdr[1] === BADSUM) why = "the radio saw a bad request checksum";
          else throw Object.assign(new StubError(`stub op 0x${op.toString(16)} refused: status 0x${hdr[1].toString(16)}`), { status: hdr[1] });
        }
      }
      this.retried++, attempt < retries && (this.log(`op 0x${op.toString(16)}: ${why}, again (${attempt + 1} of ${retries})`), await sleep(20));
    }
    throw new StubError(`op 0x${op.toString(16)}: no clean reply after ${retries + 1} tries (${why})`);
  }
  // The write resolves once the bytes are handed to the cable's driver, not once they are on the line: wait out the
  // frame at the line rate and the driver's queue, or a port closed next (Restart Radio) discards it and the radio stays
  // in the stub
  async sendNoReply(op, payload) {
    this.s.clear();
    let frame = concat(new Uint8Array([2, op, payload.length >> 8, payload.length & 255, sum8(payload), 3]), payload);
    await this.s.write(frame), await sleep(NOREPLY_DRAIN_MS + Math.ceil(frame.length * 10 * 1e3 / (this.s.baud || 115200)));
  }
  async hello({ retries = 0 } = {}) {
    let r = await this.request(1, new Uint8Array(0), { retries });
    if (String.fromCharCode(...r.subarray(0, 6)) !== "C7STUB") throw new StubError("unexpected hello");
    this.info = { version: r[6], maxPayload: r[7] << 8 | r[8] }, this.sectorOp = r[6] >= WRITE_VERSION;
    let g = (o) => (r[o] << 24 | r[o + 1] << 16 | r[o + 2] << 8 | r[o + 3]) >>> 0;
    return this.v6 = r.length >= 43 && r[6] >= 6 ? {
      load: g(9),
      board: r[17],
      flags: r[18],
      run: g(19),
      image: g(23),
      bssEnd: g(27),
      stackLo: g(31),
      stackTop: g(35),
      stackUsed: g(39)
    } : null, this.info;
  }
  // Send the board's profile to the universal stub (CONFIG, op 0x0D: clock, power latch and key pins, LEDs, board id,
  // flags, the UART this request came in on) and check the echo in the next HELLO. Writes wait for this. The clock is
  // the APB clock, measured (24 MHz under the boot ROM, 36 MHz on the DB25-D, 84 MHz under RadioFoundry on the DM-32UV and
  // DM-1801 Pro). An older stub has no CONFIG. The LED pins: the profile's, else the stub's own.
  async configure(profile, led = profile?.led || DEFAULT_LED) {
    if (profile?.protect && (this.protect = profile.protect), !this.v6) return;
    if (this.v6.board && this.v6.board === profile.id && this.v6.flags === (profile.nand ? 1 : 0)) {
      this.configured = profile;
      return;
    }
    let hz = await this.timerHz(300);
    if (!(hz > 1e6 && hz < 4e8)) throw new StubError("the radio's timer rate can't be right: not configuring the loader");
    if (hz = Math.round(hz / 1e6) * 1e6, await this.request(13, concat(be32(hz), be32(hz), new Uint8Array([
      profile.latch,
      profile.key,
      led.red,
      led.green,
      profile.id,
      profile.nand ? 1 : 0,
      3,
      0
    ]))), await this.hello({ retries: this.retries }), !this.v6 || this.v6.board !== profile.id || this.v6.flags !== (profile.nand ? 1 : 0))
      throw new StubError("the loader did not take the radio's configuration: nothing was written");
    this.configured = profile, this.log(`loader configured (board ${profile.id}, clock ${(hz / 1e6).toFixed(1)} MHz); runs at 0x${this.v6.run.toString(16)}-0x${this.v6.stackTop.toString(16)}, stack ${this.v6.stackUsed} of ${this.v6.stackTop - this.v6.stackLo} bytes used`);
  }
  async helloWithin(ms, message) {
    let until = Date.now() + ms;
    for (; ; )
      try {
        let i = await this.hello();
        return this.log(`stub v${i.version} running (max payload ${i.maxPayload})`), i;
      } catch {
        if (Date.now() > until) throw new StubError(message);
      }
  }
  // A stub left running by an earlier run (the radio still in loader mode)
  async attach() {
    await this.drain(300);
    try {
      return await this.hello();
    } catch {
      return null;
    }
  }
  // Drop what the stub still streams until the line has been quiet for `quiet` ms: true once it is. The longest
  // thing a stub still sends is the rest of one read (WINDOW sectors, under 6 s at 115200 baud), so a line that is
  // not quiet after limits.drain carries data nothing asked for: a faulty cable or adapter, a plug half in, or a
  // device that talks by itself. The wait ends there (false) with what came in this.noise, where it once never ended
  async drain(quiet = 400, limit = limits.drain) {
    let t0 = Date.now(), bytes = 0;
    for (; ; ) {
      if (this.s.clear(), await sleep(quiet), !this.s.buf.length) return !0;
      bytes += this.s.buf.length;
      let ms = Date.now() - t0;
      if (ms >= limit)
        return this.noise = { bytes, ms }, this.log(`the line never went quiet: ${bytes} bytes in ${(ms / 1e3).toFixed(1)} s that nothing asked for`), !1;
    }
  }
  peek(addr, n) {
    return this.request(2, concat(be32(addr), be16(n)));
  }
  poke(addr, data) {
    return this.request(3, concat(be32(addr), data));
  }
  async spi(mem, tx, rxLen, opts = {}) {
    let m = MEM[mem], r = await this.request(5, concat(be32(m.base), memArgs(m), be16(tx.length), be16(rxLen), tx), opts);
    if (r.length !== rxLen) throw new StubError(`SPI reply is ${r.length} bytes, wanted ${rxLen}`);
    return r;
  }
  // The JEDEC ID; refuses a chip that doesn't answer (chip select or cable wrong). An SPI NAND answers 0x9F after a
  // dummy byte, with its maker and device
  async checkId(mem) {
    let hexId = [...MEM[mem].nand ? await this.spi(mem, new Uint8Array([159, 0]), 2) : await this.spi(mem, new Uint8Array([159]), 3)].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (/^(ff)+$|^(00)+$/.test(hexId)) throw new StubError(`the ${MEM[mem].name} chip does not answer (${hexId})`);
    return hexId;
  }
  // [{crc, blank}] for `count` sectors from addr, computed by the radio: no flash data crosses the cable
  async sums(mem, addr, count) {
    let m = MEM[mem], r = await this.request(7, concat(be32(m.base), memArgs(m, !0), be32(addr), be16(count)), { timeout: 1e3 + count * 150 });
    if (r.length !== count * 5) throw new StubError(`sector sums reply is ${r.length} bytes, wanted ${count * 5}`);
    return Array.from({ length: count }, (_, i) => ({ crc: u32be(r, i * 5), blank: r[i * 5 + 4] === 1 }));
  }
  // Sector addresses in [start, start + data.length) where the flash differs from data, by CRC. ecc: a NAND's sectors
  // whose ECC fails (Stub.dump), which have no CRC of the radio's: a window holding one is summed sector by sector
  // without them, and a sector that fails its ECC only now counts as differing (read again, it joins them)
  async verify(mem, data, start = 0, progress = () => {
  }, { ecc = null } = {}) {
    if (start % SECTOR || data.length % SECTOR) throw new StubError("verify needs whole 4 KB sectors");
    let bad = [], end2 = start + data.length;
    for (let w = start; w < end2; w += WINDOW * SECTOR) {
      let count = Math.min(WINDOW, (end2 - w) / SECTOR), sums;
      try {
        sums = await this.sums(mem, w, count);
      } catch (e) {
        if (!ecc || e.status !== ECC) throw e;
        sums = [];
        for (let a = w; a < w + count * SECTOR; a += SECTOR)
          ecc.has(a) ? sums.push(null) : sums.push(await this.sums(mem, a, 1).then((r) => r[0], (e1) => {
            if (e1.status !== ECC) throw e1;
            return { crc: -1 };
          }));
      }
      sums.forEach((sum, i) => {
        let off = w + i * SECTOR - start;
        sum && crc32(data.subarray(off, off + SECTOR)) !== sum.crc && bad.push(w + i * SECTOR);
      }), progress(Math.min(w + WINDOW * SECTOR, end2) - start, data.length);
    }
    return bad;
  }
  async readFrame(timeout) {
    let hdr = await this.readExact(6, timeout);
    if (hdr.length !== 6 || hdr[0] !== 2 || hdr[5] !== 3) throw new FrameError("no or malformed frame header");
    let n = hdr[2] << 8 | hdr[3], body = await this.readExact(n, 500 + n * 0.2);
    if (body.length !== n) throw new FrameError(`frame short (${body.length} of ${n} bytes)`);
    if (sum8(body) !== hdr[4]) throw new FrameError("frame checksum");
    return [hdr[1], body];
  }
  // Read [start, end) of a memory. The radio sends each sector blank (a flag), LZ4-compressed or raw with its CRC-32;
  // a sector that doesn't match is asked for again, uncompressed from the second try. A record carries no address, so
  // one left over from a request cut short could pass for another sector: at the end every sector is checked against
  // the radio's own CRCs (op 07) and read again until it matches. A NAND sector whose ECC fails is taken as the chip
  // holds it (nandRaw), without a CRC to check it by; this.ecc lists them after the read. progress(done, total, stats)
  async dump(mem, start, end2, { progress = () => {
  }, onRetry = () => {
  }, signal, compress = !0 } = {}) {
    let m = MEM[mem], size = this.size[mem] || m.size;
    if (!(start >= 0 && start < end2 && end2 <= size)) throw new StubError(`${m.name} range must lie within 0..0x${size.toString(16)}`);
    await this.checkId(mem);
    let lo = Math.floor(start / SECTOR) * SECTOR, hi = Math.ceil(end2 / SECTOR) * SECTOR, full = new Uint8Array(hi - lo), stats = { blank: 0, packed: 0, wire: 0 }, ecc = m.nand ? /* @__PURE__ */ new Set() : null;
    await this.readSectors(m, full, lo, lo, hi, {
      compress,
      signal,
      stats,
      ecc,
      progress: (sa) => progress(Math.min(sa, end2) - start, end2 - start, stats),
      onRetry
    });
    for (let pass = 0; ; pass++) {
      let bad = await this.verify(mem, full, lo, () => {
      }, { ecc });
      if (!bad.length) break;
      if (pass >= this.retries) throw new StubError(`0x${bad[0].toString(16)}: the read does not match the radio's checksum after ${pass + 1} tries`);
      this.log(`${bad.length} sector(s) read wrong (first 0x${bad[0].toString(16)}), reading them again`), this.retried += bad.length;
      for (let sa of bad) await this.readSectors(m, full, lo, sa, sa + SECTOR, { compress: !1, signal, stats, ecc, onRetry });
    }
    return this.stats = stats, this.ecc = ecc ? [...ecc].sort((a, b) => a - b) : [], start === lo && end2 === hi ? full : full.slice(start - lo, end2 - lo);
  }
  // Sectors [from, to) into full (which starts at base), resuming where a damaged frame stopped
  async readSectors(m, full, base, from, to, { compress, signal, stats, ecc = null, progress = () => {
  }, onRetry = () => {
  } }) {
    let sa = from, fails = 0, want = compress;
    for (; sa < to; ) {
      if (signal?.aborted) throw new StubError("stopped");
      let count = Math.min(PACK, (to - sa) / SECTOR);
      try {
        this.s.clear();
        let payload = concat(be32(m.base), memArgs(m, !0), be32(sa), new Uint8Array([count, want ? 1 : 0]));
        await this.s.write(concat(new Uint8Array([2, 9, 0, payload.length, sum8(payload), 3]), payload));
        for (let i = 0; i < count; i++) {
          let [status, r] = await this.readFrame(i === 0 ? 3e3 : 1500);
          if (status !== OK)
            throw status === BADOP || status === TOOLONG ? new StubError(`stub op 0x09 refused: status 0x${status.toString(16)}`) : status === ECC && ecc ? new EccError(`0x${sa.toString(16)}: the NAND's ECC fails`) : new FrameError(`stub op 0x09: status 0x${status.toString(16)}`);
          if (r.length < 7 || r.length !== 7 + (r[5] << 8 | r[6])) throw new FrameError("sector record malformed");
          let sec = unpack(u32be(r, 0), r[4], r.subarray(7));
          if (!sec) throw new FrameError(`0x${sa.toString(16)}: sector does not match the radio's CRC`);
          stats.blank += r[4] === 2, stats.packed += r[4] === 1, stats.wire += r.length - 7, full.set(sec, sa - base), sa += SECTOR, fails = 0, want = compress, progress(sa);
        }
      } catch (e) {
        if (e instanceof EccError) {
          full.set(await this.nandRaw(sa), sa - base), ecc.add(sa), this.log(`0x${sa.toString(16)}: the NAND's ECC can't correct this sector; kept as the chip holds it`), sa += SECTOR, fails = 0, want = compress, progress(sa);
          continue;
        }
        if (!(e instanceof FrameError)) throw e;
        if (fails++, this.retried++, fails > this.retries) throw new StubError(`0x${sa.toString(16)}: no clean read after ${fails} tries (${e.message})`);
        this.log(`0x${sa.toString(16)}: ${e.message}, resuming here (${fails} of ${this.retries})`), fails >= 2 && onRetry(fails, this.retries, sa), await this.drain(), want = compress && fails < 2;
      }
    }
  }
  // The 4 KB at addr of the SPI NAND as the chip holds it, whatever its ECC says, by generic SPI requests: for each 2 KB
  // page a page read (0x13 and the page), the status feature (0x0F 0xC0) until it is not busy, then the cache (0x03, a
  // column, a dummy byte) in halves that fit a reply: the standard SPI NAND commands, as the stub's own NAND reads use
  // them. Read twice; both must be the same
  async nandRaw(addr) {
    let once = async () => {
      let out = new Uint8Array(SECTOR);
      for (let h = 0; h < SECTOR / NAND_PAGE; h++) {
        let pg = (addr + h * NAND_PAGE) / NAND_PAGE;
        await this.spi("nand", new Uint8Array([19, pg >> 16 & 255, pg >> 8 & 255, pg & 255]), 0);
        for (let n = 0; (await this.spi("nand", new Uint8Array([15, 192]), 1))[0] & 1; n++)
          if (n >= 50) throw new StubError(`0x${addr.toString(16)}: the NAND stays busy after a page read`);
        for (let col = 0; col < NAND_PAGE; col += 1024)
          out.set(await this.spi("nand", new Uint8Array([3, col >> 8, col & 255, 0]), 1024), h * NAND_PAGE + col);
      }
      return out;
    };
    for (let i = 0; i <= this.retries; i++) {
      let a = await once(), b = await once();
      if (a.every((x, k) => x === b[k])) return a;
    }
    throw new StubError(`0x${addr.toString(16)}: the NAND's ECC fails here and the page reads differently each time`);
  }
  // ---- writes (generic SPI flash ops: write enable 06, status 05, sector erase 20, page program 02)
  async status(mem) {
    return (await this.spi(mem, new Uint8Array([5]), 1))[0];
  }
  async waitReady(mem, what, timeout) {
    let until = Date.now() + timeout;
    for (; ; ) {
      let st = await this.status(mem);
      if (!(st & 1)) return st;
      if (Date.now() > until) throw new StubError(`${what}: flash still busy after ${timeout / 1e3} s`);
    }
  }
  // The last check before a flash command goes out, whoever built it (stubtool.py _guard): a sector erase or page
  // program must miss the protected regions, a chip erase is refused on a memory that has any
  guard(mem, tx) {
    let m = { progmem: "progmem", q128: "data" }[mem], op = tx[0], a = tx[1] << 16 | tx[2] << 8 | tx[3];
    try {
      if (op === 96 || op === 199) checkWhole(this.protect, m);
      else if (op === 32 || op === 82 || op === 216) {
        let n = { 32: SECTOR, 82: 32768, 216: 65536 }[op];
        check(this.protect, m, a - a % n, a - a % n + n, "erase");
      } else op === 2 && check(this.protect, m, a, a + Math.max(tx.length - 4, 1), "program");
    } catch (e) {
      throw new StubError(e.message);
    }
  }
  async writeCmd(mem, tx, what, timeout) {
    if (MEM[mem].nand) throw new StubError("the NAND is only read here");
    this.guard(mem, tx), await this.spi(mem, new Uint8Array([6]), 0);
    let st = await this.status(mem);
    if (!(st & 2)) throw new StubError(`${what}: write enable did not stick (status 0x${st.toString(16)}): chip write-protected?`);
    await this.spi(mem, tx, 0), await this.waitReady(mem, what, timeout);
  }
  // Erase the program flash sector at addr and program data into it. A protocol 7 stub does all of it in one request
  // (op 0x0E) and answers with the CRC-32 it reads back; an older one takes write enable, status, command and busy
  // polls as separate SPI requests, four or more per page. Resolves the radio's CRC, or null when only a SUMS can tell
  async writeSector(addr, data) {
    if (this.sectorOp) {
      let m = MEM.progmem, payload = concat(be32(m.base), memArgs(m), be32(addr), isBlank(data) ? new Uint8Array(0) : data), r;
      try {
        r = await this.request(14, payload, { timeout: 4e3 + Math.ceil(payload.length * 10 * 1e3 / (this.s.baud || 115200)) });
      } catch (e) {
        throw e.status === NOWEL ? new StubError(`write 0x${addr.toString(16)}: write enable did not stick: chip write-protected?`) : e.status === SPITIMEOUT ? new StubError(`write 0x${addr.toString(16)}: the flash stayed busy past its erase or program time`) : e;
      }
      if (r.length !== 4) throw new StubError(`write 0x${addr.toString(16)}: reply is ${r.length} bytes, wanted 4`);
      return u32be(r, 0);
    }
    let a3 = (a) => new Uint8Array([a >> 16 & 255, a >> 8 & 255, a & 255]);
    await this.writeCmd("progmem", concat(new Uint8Array([32]), a3(addr)), `erase 0x${addr.toString(16)}`, 3e3);
    for (let p = 0; p < SECTOR; p += PAGE) {
      let page = data.subarray(p, p + PAGE);
      isBlank(page) || await this.writeCmd("progmem", concat(new Uint8Array([2]), a3(addr + p), page), `program 0x${(addr + p).toString(16)}`, 1e3);
    }
    return null;
  }
  // Program `data` (whole sectors) into the program flash at `start`, which must lie in the application area
  // [appStart, appEnd). Only sectors whose CRC differs are written; each is read back by CRC at once and written
  // again (up to 3 times) when it doesn't match, the first sector of the application last, so the radio only has a
  // start address when everything else is in place. A final CRC pass over the whole range ends it.
  // A protected region of the board (this.protect) refuses the write before anything is erased; with carve (a
  // restore) its sectors are left as the radio has them instead ("kept") and the rest is written.
  // onSector(addr, state): "todo" | "same" | "kept" | "writing" | "retry" | "written"
  async writeProgram(data, start, { appStart, appEnd, onSector = () => {
  }, signal, carve: carve2 = !1 } = {}) {
    if (start % SECTOR || data.length % SECTOR || !data.length) throw new StubError("writes are whole 4 KB sectors");
    if (start < appStart || start + data.length > appEnd) throw new StubError(`refusing to write outside the application area 0x${appStart.toString(16)}..0x${appEnd.toString(16)}`);
    if (!carve2)
      try {
        check(this.protect, "progmem", start, start + data.length);
      } catch (e) {
        throw new StubError(e.message);
      }
    let kept = (a) => overlapping(this.protect, "progmem", a, a + SECTOR).length > 0;
    if (this.v6 && !this.configured) throw new StubError("the loader's radio configuration is not confirmed: refusing to write");
    await this.checkId("progmem");
    let todo = (await this.verify("progmem", data, start)).filter((a) => !kept(a));
    for (let a = start; a < start + data.length; a += SECTOR) onSector(a, kept(a) ? "kept" : todo.includes(a) ? "todo" : "same");
    let order = todo.filter((a) => a !== appStart).concat(todo.includes(appStart) ? [appStart] : []);
    for (let a of order) {
      if (signal?.aborted) throw new StubError("stopped");
      let sec = data.subarray(a - start, a - start + SECTOR);
      for (let attempt = 1; onSector(a, attempt === 1 ? "writing" : "retry"), (await this.writeSector(a, sec) ?? (await this.sums("progmem", a, 1))[0].crc) !== crc32(sec); attempt++)
        if (this.log(`0x${a.toString(16)}: read back differs, writing it again (${attempt} of 3)`), attempt === 3) throw new StubError(`0x${a.toString(16)}: the sector reads back wrong after 3 writes`);
      onSector(a, "written");
    }
    let bad = todo.length ? (await this.verify("progmem", data, start)).filter((a) => !kept(a)) : [];
    if (bad.length) throw new StubError(`verify after write: sectors differ at ${bad.map((x) => "0x" + x.toString(16)).join(", ")}`);
    return { written: todo.length, same: data.length / SECTOR - todo.length };
  }
  // The boot ROM's flag sector at program flash 0, on a board the boot ROM starts directly (stubtool.py
  // write_rom_flag): made to name entry, or, with sector, made that sector (a restore: the backup's own flag sector,
  // which must start with the flag). The caller writes it after the application is written and verified, so it never
  // names a half-written application; an interrupted install still leaves the application area changed. Only that one sector is written; a protected
  // region over it refuses it. Resolves true when it was written, false when it already held that.
  async writeRomFlag(entry, { sector = null } = {}) {
    if (sector ? sector.length !== SECTOR || !hasRomFlag(sector) : !Number.isInteger(entry)) throw new StubError("not a boot ROM flag sector");
    try {
      check(this.protect, "progmem", 0, SECTOR);
    } catch (e) {
      throw new StubError(e.message);
    }
    if (this.v6 && !this.configured) throw new StubError("the loader's radio configuration is not confirmed: refusing to write");
    let cur = await this.dump("progmem", 0, SECTOR), want = sector || romFlagSector(cur, entry);
    if (equal(cur, want)) return !1;
    for (let attempt = 1; (await this.writeSector(0, want) ?? (await this.sums("progmem", 0, 1))[0].crc) !== crc32(want); attempt++)
      if (this.log(`0x0: read back differs, writing it again (${attempt} of 3)`), attempt === 3) throw new StubError("0x0: the boot ROM flag sector reads back wrong after 3 writes");
    if ((await this.verify("progmem", want, 0)).length) throw new StubError("verify after write: the boot ROM flag sector differs");
    return this.log(`boot ROM flag at 0 now names 0x${u32le(want, 4).toString(16)}`), !0;
  }
  // ---- the LED on top of the radio, and leaving the loader
  // Tick rate of timer 2 (it counts down), measured against this computer's clock
  // Each sample's time is taken as its request goes out: the reply waits up to the cable's latency timer (16 ms on an
  // FTDI) on its way back, and timing to the second reply read an 84 MHz clock as about 80 MHz over 0.3 s
  async timerHz(span = 400) {
    let t0 = performance.now(), v0 = u32le(await this.peek(TIMER2_VALUE, 4), 0);
    await sleep(span);
    let t1 = performance.now(), v1 = u32le(await this.peek(TIMER2_VALUE, 4), 0);
    return (v0 - v1 >>> 0) / (t1 - t0) * 1e3;
  }
  // Status blink: slow while waiting (500 ms phases), fast while data moves (125 ms). Both LEDs full on make yellow.
  async setupLed(red, green) {
    let hz = await this.timerHz();
    hz > 1e6 && hz < 4e8 || (hz = 24e6), this.ledPerMs = Math.round(hz / 1e3), await this.request(8, concat(
      new Uint8Array([red & 255, green & 255, 3]),
      be32(Math.round(hz * 0.5)),
      be32(Math.round(hz * 0.125)),
      be32(this.ledPerMs)
    ));
  }
  // [[red, green, ms]] played by the radio itself; the status blink resumes after unless repeat or hold
  async ledSequence(steps, { repeat = !1, hold = !1 } = {}) {
    let payload = [repeat | hold << 1, steps.length];
    for (let [r, g, ms] of steps) payload.push(ms >> 8 & 255, ms & 255, r, g);
    await this.request(10, Uint8Array.from(payload));
  }
  // Soft-reset the SoC: XIP quad off and the reset divider (the soft reset keeps it, and the ROM can't read flash at
  // RadioFoundry's), then SYS_SOFT_RSTN = 0. The boot ROM runs again and starts the firmware: a power cycle without the cycle.
  // The watchdog goes off first: RadioFoundry leaves it running while the stub feeds it, a soft reset may keep it, and the
  // bootloader never feeds it. RadioFoundry starts it again. The restart-cause mark goes first, so RadioFoundry's next start reports a
  // software restart, not the watchdog
  async resetChip() {
    await this.poke(CRASH_SOFT_MARK, le32(CRASH_BOOT_SOFT)), await this.poke(WDT_LOCK, le32(WDT_KEY)), await this.poke(WDT_EN, le32(0)), await this.poke(WDT_LOCK, le32(0)), await this.poke(QUAD_ENABLE, le32(0)), await this.poke(LCSFC_BAUDR, le32(4)), await this.sendNoReply(3, concat(be32(SYS_SOFT_RSTN), le32(0)));
  }
};
function unpack(crc, method, data) {
  let sec;
  try {
    sec = method === 2 ? new Uint8Array(SECTOR).fill(255) : method === 1 ? decodeBlock(data, SECTOR) : data;
  } catch {
    return null;
  }
  return sec.length === SECTOR && crc32(sec) === crc ? sec : null;
}

// flasher/plan.js
var KEEP = "keep", MERGE = "merge", RESTORE = "restore", BLOCK = 1024, FIRST_BLOCK = 2, PlanError = class extends Error {
}, end = (s) => s.addr + s.size, overlaps = (s, lo, hi) => lo < end(s) && hi > s.addr;
function codecSectors(board) {
  let out = [];
  for (let [lo, n] of board.codec.windows)
    for (let s of board.sectors) overlaps(s, lo, lo + n) && !out.includes(s) && out.push(s);
  return out.sort((a, b) => a.addr - b.addr);
}
function checkSegments(board, segments) {
  let spans = [];
  for (let [addr, data] of segments) {
    if (!data.length) continue;
    let lo = addr, hi = addr + data.length;
    if (lo < board.app_base || hi > board.flash_end)
      throw new PlanError(`data at ${hex(lo)}..${hex(hi)} is outside the application flash`);
    for (let [plo, phi] of board.protected)
      if (lo < phi && hi > plo) throw new PlanError(`data at ${hex(lo)}..${hex(hi)} overlaps the bootloader`);
    for (let [slo, shi] of spans) if (lo < shi && hi > slo) throw new PlanError(`segments overlap at ${hex(Math.max(lo, slo))}`);
    spans.push([lo, hi]);
  }
  if (!spans.length) throw new PlanError("nothing to write");
  if (Math.min(...spans.map((s) => s[0])) !== board.app_base)
    throw new PlanError(`the image must start at the application base ${hex(board.app_base)} (the vector table)`);
}
function makePlan(board, segments, mode, codecSegments = [], codecWindows = board.codec.windows, { vectorLast = !1 } = {}) {
  if (![KEEP, MERGE, RESTORE].includes(mode)) throw new PlanError(`unknown codec mode ${mode}`);
  let codecSecs = codecSectors(board), codecIdx = new Set(codecSecs.map((s) => s.index));
  if (mode !== RESTORE)
    for (let [addr, data] of segments) {
      if (!data.length) continue;
      let win = board.codec.windows.find(([lo, n]) => addr < lo + n && addr + data.length > lo);
      if (win) throw new PlanError(`the firmware image (${hex(addr)}..${hex(addr + data.length)}) overlaps the codec window ${hex(win[0])}+0x${win[1].toString(16).toUpperCase()}; the linker keeps the codec windows free`);
      let hit = codecSecs.filter((s) => overlaps(s, addr, addr + data.length)).map((s) => s.index);
      if (hit.length && (mode === KEEP || board.keep_codec_supported))
        throw new PlanError(`the firmware image reaches into codec sector(s) ${hit.join(", ")}; a release image never does`);
      if (addr !== board.app_base)
        throw new PlanError(`firmware data at ${hex(addr)}: the firmware is one image from ${hex(board.app_base)}`);
    }
  if (mode !== MERGE && codecSegments.length) throw new PlanError(`codec data given in ${mode} mode`);
  if (mode === MERGE) {
    for (let [wlo, wlen] of codecWindows)
      if (!codecSegments.some(([a, d]) => a <= wlo && wlo + wlen <= a + d.length))
        throw new PlanError(`merge mode needs the whole codec window ${hex(wlo)}+0x${wlen.toString(16).toUpperCase()}`);
  }
  checkSegments(board, [...segments, ...codecSegments].filter(([, d]) => d.length));
  let windowsNote = {};
  for (let s of codecSecs) {
    let parts = board.codec.windows.filter(([lo, n]) => overlaps(s, lo, lo + n)).map(([lo, n]) => `${hex(Math.max(lo, s.addr))}..${hex(Math.min(lo + n, end(s)) - 1)}`);
    windowsNote[s.index] = "codec window " + parts.join(", ");
  }
  let spanLo = Math.min(...segments.map(([a]) => a)), spanHi = Math.max(...segments.map(([a, d]) => a + d.length)), steps = [], guarded = (s) => overlapping(board.protect, "progmem", s.addr - board.rom_base, end(s) - board.rom_base);
  for (let s of board.sectors) {
    if (mode === RESTORE && guarded(s).length && overlaps(s, spanLo, spanHi)) {
      steps.push(step(s, "keep", [], "", "protected: " + guarded(s).map((p) => p.what).join("; ")));
      continue;
    }
    let buf = null, last = 0, kinds = /* @__PURE__ */ new Set();
    for (let [kind2, segs] of [["app", segments], ["codec", codecSegments]])
      for (let [addr, data] of segs) {
        let lo = Math.max(addr, s.addr), hi = Math.min(addr + data.length, end(s));
        lo >= hi || (buf || (buf = new Uint8Array(s.size).fill(255)), buf.set(data.subarray(lo - addr, hi - addr), lo - s.addr), last = Math.max(last, hi - s.addr), kinds.add(kind2));
      }
    if (mode === RESTORE && buf)
      for (; last > 0 && buf[last - 1] === 255; ) last--;
    if (!buf || mode === RESTORE && last === 0) {
      mode === RESTORE && overlaps(s, spanLo, spanHi) ? steps.push(step(s, "erase", [], "", "empty in the image")) : codecIdx.has(s.index) && mode === KEEP ? steps.push(step(s, "keep", [], "", windowsNote[s.index])) : steps.push(step(s, "skip", [], "", codecIdx.has(s.index) ? "" : "free"));
      continue;
    }
    let nblocks = Math.ceil(last / BLOCK), blocks = [];
    for (let i = 0; i < nblocks; i++) blocks.push([FIRST_BLOCK + i, buf.slice(i * BLOCK, (i + 1) * BLOCK)]);
    let content = mode === RESTORE ? "image" : ["app", "codec"].filter((k) => kinds.has(k)).join("+");
    steps.push(step(s, "write", blocks, content));
  }
  let plan = new Plan(board, mode, steps, vectorLast);
  for (let s of plan.erase)
    try {
      check(board.protect, "progmem", s.addr - board.rom_base, end(s) - board.rom_base, "erase");
    } catch (e) {
      throw new PlanError(`sector ${s.index}: ${e.message}`);
    }
  if (mode === KEEP && plan.erase.some((s) => codecIdx.has(s.index))) throw new PlanError("internal: keep mode would erase a codec sector");
  return plan;
}
function step(sector, action, blocks, content, note = "") {
  return { sector, action, blocks, content, note };
}
var Plan = class {
  constructor(board, mode, steps, vectorLast = !1) {
    this.board = board, this.mode = mode, this.steps = steps, this.vectorLast = vectorLast;
  }
  get erase() {
    return this.steps.filter((s) => s.action === "write" || s.action === "erase").map((s) => s.sector);
  }
  get writes() {
    return this.steps.filter((s) => s.action === "write");
  }
  // The erases and the writes in the order they run: the board's sector order, or for a codec move (vectorLast) the
  // sector with the application's start (its vector table) erased first and written last, so a move stopped anywhere
  // leaves no application the bootloader would start (plan.py)
  get eraseOrder() {
    let a = this.board.app_base;
    return this.vectorLast ? [...this.erase].sort((x, y) => (x.addr !== a) - (y.addr !== a)) : this.erase;
  }
  get writeOrder() {
    let a = this.board.app_base;
    return this.vectorLast ? [...this.writes].sort((x, y) => (x.sector.addr === a) - (y.sector.addr === a)) : this.writes;
  }
  get kept() {
    return this.steps.filter((s) => s.action === "keep").map((s) => s.sector);
  }
  get totalBlocks() {
    return this.writes.reduce((a, s) => a + s.blocks.length, 0);
  }
  // The same lines as plan.py's describe() for keep and merge (the tests compare them)
  describe() {
    let b = this.board, lines = [`board ${b.name}, codec mode: ${this.mode}`];
    for (let st of this.steps) {
      let s = st.sector, head = `  sector ${String(s.index).padStart(2)}  ${hex(s.addr)}..${hex(end(s) - 1)}  ${String(s.size / 1024).padStart(4)} KB  `;
      if (st.action === "write") {
        let first2 = st.blocks[0][0], lastB = st.blocks[st.blocks.length - 1][0];
        lines.push(head + `ERASE + WRITE ${st.content}: blocks ${first2}..${lastB} (${st.blocks.length} x ${BLOCK} bytes, up to ${hex(s.addr + st.blocks.length * BLOCK - 1)})`);
      } else st.action === "erase" ? lines.push(head + `ERASE (${st.note})`) : st.action === "keep" ? lines.push(head + `keep (codec in the radio stays: ${st.note})`) : lines.push(head + "not touched" + (st.note ? ` (${st.note})` : ""));
    }
    lines.push(`erase ${this.erase.length} sector(s): ${this.erase.map((s) => s.index).join(", ")}`);
    let first = this.vectorLast && this.writes.length ? this.erase.find((s) => s.addr === b.app_base) : null;
    first && lines.push(`order: sector ${first.index} erased first and written last (a codec move: a cut leaves the radio in its bootloader)`), lines.push(`write ${this.totalBlocks} blocks (${this.totalBlocks * BLOCK} bytes)`), this.kept.length && lines.push(`never erased or written: codec sector(s) ${this.kept.map((s) => s.index).join(", ")}`);
    for (let [lo, hi] of b.protected) lines.push(`never erased or written: the bootloader ${hex(lo)}..${hex(hi - 1)}`);
    return lines;
  }
};

// flasher/f4stub.js
var BLOCK2 = 4096, FLASH_BASE = 134217728, APP_BASE = 134266880;
var F4_MAGIC = 1177834306, MEM_INTERNAL = 0, MEM_SPI = 1, OP = { HELLO: 1, PEEK: 2, SUMS: 7, READ: 9, RESET: 13, ERASE: 16, PROGRAM: 17, XERASE: 18, XPROGRAM: 19, CONFIG: 20, SREAD: 21 }, BADARG = 13;
var NOCONFIG = 17, HELLO_CONFIGURED = 128, HELLO_LEN = 26;
var CONFIG_VERSION = 4, SREG_VERSION = 5, SREG_LEN = 256, SREG_COUNT = 3, SUM_MAX = 800, READ_PACK = 16, ERASE_TIMEOUT = 6e3, be162 = (n) => new Uint8Array([n >> 8 & 255, n & 255]), u16be = (b, o) => b[o] << 8 | b[o + 1], u32be2 = (b, o) => (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0, isBlank2 = (b) => b.every((x) => x === 255), memByte = (mem) => mem === MEM_INTERNAL ? new Uint8Array(0) : new Uint8Array([mem]), hex8 = (n) => "0x" + n.toString(16).toUpperCase().padStart(8, "0");
function f4Image(json) {
  return Uint8Array.from(atob(json.data), (c) => c.charCodeAt(0));
}
var HDR = { OFFSET: 16, MAGIC: 1213412422, LAYOUT: 1, SIZE: 16, VERSION_FEEDS_IWDG: 3, FLAG_FEEDS_IWDG: 1 };
function f4StubHeader(image) {
  if (image.length < HDR.OFFSET + HDR.SIZE) return null;
  let v = new DataView(image.buffer, image.byteOffset + HDR.OFFSET, HDR.SIZE), magic = v.getUint32(0, !0), layout = v.getUint16(4, !0), size = v.getUint16(6, !0);
  if (magic !== HDR.MAGIC || layout < HDR.LAYOUT || size < HDR.SIZE) return null;
  let version = v.getUint32(8, !0), flags = v.getUint32(12, !0);
  return { layout, size, version, flags, feedsIwdg: version >= HDR.VERSION_FEEDS_IWDG && (flags & HDR.FLAG_FEEDS_IWDG) !== 0 };
}
function f405Sectors(flashKb = 1024) {
  let out = [];
  for (let i = 0, addr = FLASH_BASE; addr < FLASH_BASE + flashKb * 1024 && i < 12; i++) {
    let size = i < 4 ? 16384 : i === 4 ? 65536 : 131072;
    out.push({ index: i, addr, size }), addr += size;
  }
  return out;
}
var DESC_LEN = 128, DESC_MAGIC = 1129530692;
function withCodec(segs, codecSegs, codec) {
  let [lo, hi] = codec, buf = new Uint8Array(hi - lo).fill(255);
  for (let [a, d] of codecSegs) {
    if (a < lo || a + d.length > hi) throw new StubError(`codec data at ${hex8(a)} is outside the codec's sectors`);
    buf.set(d, a - lo);
  }
  return [...segs, [lo, buf]];
}
var registerShort = (flashKb, owned) => !!flashKb && owned.some(([, hi]) => hi > FLASH_BASE + flashKb * 1024), F4Stub = class extends Stub {
  // reopen: async () => a new stream, for a stub that enumerated again (the old port is gone), or null.
  // board: the radio's entry of data/flash-boards.json f4stub.boards ({name, stub_id, record, v2_wiring, owned, codec}),
  // what configure() sends; without one the stub stays unconfigured and only the internal flash can be read
  constructor(stream, { log = () => {
  }, retries = 3, reopen = null, board = null } = {}) {
    super(stream, { log, retries }), this.reopen = reopen, this.board = board, this.configured = !1, this.erased = !1;
  }
  async enterFromRFoundry(image, progress = () => {
  }, opts = {}) {
    let h = f4StubHeader(image);
    return this.log(h ? `STM32F4 stub image v${h.version}${h.feedsIwdg ? ", feeds the watchdog" : ""}` : "STM32F4 stub image without a header (older than version 3)"), super.enterFromRFoundry(image, progress, opts);
  }
  // Status 0x11 is the stub's own refusal of a write before a board record; the rest stay the generic error
  async request(op, payload, opts) {
    try {
      return await super.request(op, payload, opts);
    } catch (e) {
      throw e.status === NOCONFIG ? (this.configured = !1, Object.assign(new StubError("the loader has no board configuration (status 0x11): nothing was written"), { status: NOCONFIG })) : e;
    }
  }
  async hello({ retries = 0 } = {}) {
    let r = await this.request(OP.HELLO, new Uint8Array(0), { retries, timeout: 500 });
    if (String.fromCharCode(...r.subarray(0, 6)) !== "F4STUB" || r.length < 17) throw new StubError("unexpected hello: not the STM32F4 stub");
    let i = {
      version: r[6],
      maxPayload: u16be(r, 7),
      flashKb: u16be(r, 9),
      rdp: r[11],
      adopted: !!(r[12] & 1),
      appBase: u32be2(r, 13),
      spiSize: r.length >= 24 ? u32be2(r, 17) : 0,
      spiId: r.length >= 24 ? toHex(r.subarray(21, 24)) : "",
      boardId: 0,
      record: new Uint8Array(0)
    };
    if (i.version >= CONFIG_VERSION) {
      if (r.length < HELLO_LEN || r.length !== HELLO_LEN + r[25]) throw new StubError(`HELLO v${i.version} is ${r.length} bytes: malformed`);
      i.boardId = r[12] & HELLO_CONFIGURED ? r[24] : 0, i.record = r.slice(HELLO_LEN);
    } else if (i.appBase !== APP_BASE)
      throw new StubError(`the stub reports the application at ${hex8(i.appBase)}, this page knows ${hex8(APP_BASE)}`);
    return this.info = i, this.configured = i.version >= CONFIG_VERSION ? this.echoes() : this.configured, i;
  }
  // The last HELLO echoes exactly this radio's record, with the application base the page writes from
  echoes() {
    let b = this.board, i = this.info;
    return !!(b && i && i.version >= CONFIG_VERSION && i.boardId === b.stub_id && i.appBase === APP_BASE && equal(i.record, fromHex(b.record)));
  }
  // Send the radio's board record (CONFIG) and check the echo in the next HELLO; the stub writes nothing before. A stub
  // already configured with exactly this record is left as it is. A stub before protocol 4 has no CONFIG: its wiring is the
  // DM-1701's and MD-380's, built in, so it serves only a radio with that wiring (v2_wiring).
  async configure() {
    let b = this.board;
    if (!b) throw new StubError("no board profile for this radio: the loader stays unconfigured and nothing is written");
    if (this.info.version < CONFIG_VERSION) {
      if (!b.v2_wiring) throw new StubError(`this loader (protocol ${this.info.version}) has its SPI flash wiring built in and can't serve the ${b.name}: switch the radio off and on, then start again`);
      this.configured = !0;
      return;
    }
    if (this.configured) return;
    let rec = fromHex(b.record);
    try {
      await this.request(OP.CONFIG, rec, { retries: 0 });
    } catch (e) {
      throw this.configured = !1, e.status === BADARG ? new StubError(`the loader refused the ${b.name}'s board record: nothing was written`) : e;
    }
    if (await this.hello({ retries: this.retries }), !this.configured)
      throw new StubError(`the loader did not take the ${b.name}'s board record (HELLO echoes ${toHex(this.info.record) || "none"}, application base ${hex8(this.info.appBase)}): nothing was written`);
    let i = this.info;
    this.log(`loader configured for the ${b.name}: ${i.spiSize ? `SPI flash ${i.spiSize / 1024} KB (JEDEC ${i.spiId})` : "no SPI flash answered"}`);
  }
  needConfigured() {
    if (!this.configured) throw new StubError(`the loader is not configured for ${this.board ? `the ${this.board.name}` : "this radio"}: nothing was written`);
  }
  // After the jump the stub either adopted RadioFoundry's USB device (the same port answers at once) or enumerated again (the
  // port goes away and comes back with the same serial number)
  async afterJump() {
    let until = Date.now() + 2e3;
    for (; Date.now() < until; )
      try {
        return await this.drain(50), await this.hello(), this.attached();
      } catch {
        await sleep(100);
      }
    if (!this.reopen) throw new StubError("the loader does not answer on this port");
    this.log("waiting for the loader's USB port to come back");
    try {
      await this.s.close?.();
    } catch {
    }
    let end2 = Date.now() + 2e4;
    for (; ; )
      try {
        return this.s = await this.reopen(), await this.hello(), this.attached();
      } catch {
        if (Date.now() > end2) throw new StubError("the loader's USB port did not come back within 20 s: switch the radio off and on (RadioFoundry starts again) and check the cable");
        await sleep(300);
      }
  }
  attached() {
    let i = this.info, spi = i.spiSize ? `SPI flash ${i.spiSize / 1024} KB (JEDEC ${i.spiId})` : i.version >= CONFIG_VERSION && !this.configured ? "not configured yet" : "no SPI flash";
    return this.log(`STM32F4 stub v${i.version}: ${i.flashKb} KB flash, ${spi}, USB ${i.adopted ? "adopted from RadioFoundry" : "enumerated again"}`), i;
  }
  needSpi() {
    if (this.info?.version >= CONFIG_VERSION && this.needConfigured(), !this.info?.spiSize) throw new StubError(`the loader found no SPI flash (stub version ${this.info?.version})`);
  }
  // [{crc, blank}] per 4 KB block from addr (internal flash, or the SPI flash from 0), computed by the radio
  async blockSums(addr, count, mem = MEM_INTERNAL) {
    let out = [];
    for (; count > 0; ) {
      let k = Math.min(count, SUM_MAX), r = await this.request(OP.SUMS, concat(be32(addr), be162(k), memByte(mem)), { timeout: 1e3 + k * (mem === MEM_INTERNAL ? 10 : 20) });
      if (r.length !== 5 * k) throw new StubError(`SUMS reply is ${r.length} bytes, wanted ${5 * k}`);
      for (let i = 0; i < k; i++) out.push({ crc: u32be2(r, i * 5), blank: r[i * 5 + 4] === 1 });
      addr += k * BLOCK2, count -= k;
    }
    return out;
  }
  // Block addresses where the flash differs from data (whole 4 KB blocks from start)
  async diff(data, start, mem = MEM_INTERNAL) {
    let bad = [], n = data.length / BLOCK2;
    for (let off = 0; off < n; off += 256)
      (await this.blockSums(start + off * BLOCK2, Math.min(256, n - off), mem)).forEach(({ crc }, i) => {
        let o = (off + i) * BLOCK2;
        crc32(data.subarray(o, o + BLOCK2)) !== crc && bad.push(start + o);
      });
    return bad;
  }
  // n bytes (whole 4 KB blocks) from addr, every block checked against the radio's CRC-32
  async readFlash(addr, n, { mem = MEM_INTERNAL, progress = () => {
  }, signal } = {}) {
    if (addr % BLOCK2 || n % BLOCK2) throw new StubError("reads are whole 4 KB blocks");
    let out = new Uint8Array(n), a = addr, fails = 0;
    for (; a < addr + n; ) {
      if (signal?.aborted) throw new StubError("stopped");
      let count = Math.min(READ_PACK, (addr + n - a) / BLOCK2);
      try {
        this.s.clear();
        let payload = concat(be32(a), new Uint8Array([count, 0]), memByte(mem));
        await this.s.write(concat(new Uint8Array([2, OP.READ, 0, payload.length, payload.reduce((x, y) => x + y & 255, 0), 3]), payload));
        for (let i = 0; i < count; i++) {
          let [status, r] = await this.readFrame(2e3);
          if (status !== OK) throw new StubError(`READ at ${hex8(a)} refused: status 0x${status.toString(16)}`);
          if (r.length < 7 || r.length !== 7 + u16be(r, 5)) throw new FrameError("READ record malformed");
          let blk = unpack(u32be2(r, 0), r[4], r.subarray(7));
          if (!blk) throw new FrameError(`${hex8(a)}: block does not match the radio's CRC`);
          out.set(blk, a - addr), a += BLOCK2, progress(a - addr, n);
        }
        fails = 0;
      } catch (e) {
        if (!(e instanceof FrameError)) throw e;
        if (++fails > this.retries) throw new StubError(`${hex8(a)}: no clean read after ${fails} tries (${e.message})`);
        this.log(`${hex8(a)}: ${e.message}, reading again`), await this.drain(200);
      }
    }
    return out;
  }
  // The board's protected regions (data/f4-stub.json boards[id].protect, board.toml [[flash.protect]]): every erase and
  // program below checks them before it sends anything, whoever calls it
  guard(mem, start, end2, action = "write") {
    try {
      check(this.board?.protect, mem, start, end2, action);
    } catch (e) {
      throw new StubError(e.message);
    }
  }
  async erase(sector) {
    this.needConfigured();
    let sec = f405Sectors(this.info?.flashKb).find((s) => s.index === sector);
    return sec && this.guard("progmem", sec.addr - FLASH_BASE, sec.addr + sec.size - FLASH_BASE, "erase"), this.request(OP.ERASE, concat(new Uint8Array([sector]), be32(F4_MAGIC)), { retries: 0, timeout: ERASE_TIMEOUT });
  }
  // data (whole words) at addr in pieces of up to 4 KB, all-0xFF pieces skipped (erased already)
  async program(addr, data) {
    if (this.needConfigured(), addr % 4 || data.length % 4) throw new StubError(`program ${hex8(addr)}+${data.length}: words only`);
    this.guard("progmem", addr - FLASH_BASE, addr + data.length - FLASH_BASE);
    for (let off = 0; off < data.length; off += BLOCK2) {
      let piece = data.subarray(off, off + BLOCK2);
      isBlank2(piece) || await this.request(OP.PROGRAM, concat(be32(addr + off), piece), { retries: 0, timeout: 2e3 });
    }
  }
  // System reset: the bootloader runs, then the application (or stays in DFU if sector 3 holds none)
  resetChip() {
    return this.request(OP.RESET, be32(F4_MAGIC), { retries: 0 });
  }
  // owned: the firmware's flash ([[lo, hi)]); the loader refuses everything past the register's size. More than 1 MB
  // is a part with another sector map
  checkChip(owned) {
    if (!this.info.flashKb || this.info.flashKb > 1024) throw new StubError(`the chip reports ${this.info.flashKb} KB of flash; the STM32F405 radios have 1024`);
    if (registerShort(this.info.flashKb, owned)) throw new StubError(`the chip's flash size register reads ${this.info.flashKb} KB, less than the flash the firmware owns, so the loader cannot write it: install in update mode instead`);
  }
  // {sectors: [{index, addr, size, data, kept}], changed: [index]} for every sector holding firmware-owned flash.
  // Owned bytes come from the segments (0xFF where they have none); the rest of a sector is read back from the radio
  // and written again unchanged (kept; no radio shares a sector since the codec moved). owned: [[lo, hi)] (data/f4-stub.json).
  // codec: [lo, hi), the codec's own sectors (default the board's): never written, except from a segment that covers
  // them whole (withCodec), and a plain image that would erase a sector the radio's codec descriptor names is refused
  // here, before anything is erased (guardCodec)
  async plan(owned, segs, codec = this.board?.codec ?? null) {
    owned = [...owned], codec && segs.some(([a, d]) => a === codec[0] && d.length === codec[1] - codec[0]) && owned.push(codec);
    for (let [addr, data] of segs)
      if (!owned.some(([lo, hi]) => lo <= addr && addr + data.length <= hi))
        throw new StubError(`image data at ${hex8(addr)} is outside the flash the firmware owns: a codec-merged image or the wrong radio?`);
    if (!segs.length || segs[0][0] !== APP_BASE || segs[0][1].length < 8) throw new StubError(`the image must start at ${hex8(APP_BASE)} with the vector table`);
    let sp = (segs[0][1][0] | segs[0][1][1] << 8 | segs[0][1][2] << 16 | segs[0][1][3] << 24) >>> 0;
    if ((sp & 805175296) >>> 0 !== 536870912) throw new StubError(`the image's first word ${hex8(sp)} is not a RAM stack pointer: the bootloader would not start it`);
    let sectors = [], changed = [];
    for (let sec of f405Sectors(this.info.flashKb)) {
      let end2 = sec.addr + sec.size, parts = owned.filter(([lo, hi]) => lo < end2 && hi > sec.addr).map(([lo, hi]) => [Math.max(lo, sec.addr), Math.min(hi, end2)]);
      if (!parts.length) continue;
      let whole = parts.length === 1 && parts[0][0] === sec.addr && parts[0][1] === end2, buf = whole ? new Uint8Array(sec.size).fill(255) : await this.readFlash(sec.addr, sec.size), kept = whole ? null : buf.slice();
      for (let [lo, hi] of parts) buf.fill(255, lo - sec.addr, hi - sec.addr);
      for (let [addr, data] of segs) {
        let lo = Math.max(addr, sec.addr), hi = Math.min(addr + data.length, end2);
        lo < hi && buf.set(data.subarray(lo - addr, hi - addr), lo - sec.addr);
      }
      sectors.push({ ...sec, data: buf, kept }), (await this.diff(buf, sec.addr)).length && changed.push(sec.index);
    }
    return codec && !owned.includes(codec) && await this.guardCodec(codec, sectors.filter((x) => changed.includes(x.index))), { sectors, changed };
  }
  // Refuse a plain image that would erase a sector holding the radio's codec (f4stub.py guard_codec). The descriptor at
  // the end of the codec flash says where every codec window is (docs/spec/codec-placement.md); a codec placed by an
  // earlier release can lie in what is now the application's flash. Moving it takes the build merged with the codec
  // (withCodec), made from a copy read back from the radio first
  async guardCodec(codec, changed) {
    let blk = await this.readFlash(codec[1] - BLOCK2, BLOCK2), at2 = BLOCK2 - DESC_LEN, w = (i) => u32le(blk, at2 + 4 * i);
    if (w(0) !== DESC_MAGIC || w(1) !== 1 || w(6) < 1 || w(6) > 5) return;
    let wins = [[w(3), w(4)], ...Array.from({ length: w(6) }, (_, i) => [w(7 + 3 * i), w(8 + 3 * i)])], hit = changed.filter((sec) => wins.some(([a, n]) => a < sec.addr + sec.size && a + n > sec.addr)).map((sec) => sec.index);
    if (hit.length) throw Object.assign(new StubError(`sector(s) ${hit.join(", ")} hold the radio's codec (its descriptor at ${hex8(codec[1] - DESC_LEN)} says so), which this build would erase: nothing was written. Install with the codec read back from the radio or taken from the stock file, which moves it`), { codecGuard: !0 });
  }
  // Install a build, in the order the stub's interlock enforces: erase sector 3 (the bootloader stays in DFU from
  // here to the end), erase and program every other changed sector, program sector 3 but its first word, verify all
  // by CRC, program the first word (the commit), verify it. onKept(sector) runs before anything is erased, for each
  // sector to be rewritten that holds bytes that are not the firmware's (keep a copy). progress(done, total, what).
  // Returns {written, same}.
  async writeImage(owned, segs, { onKept = async () => {
  }, progress = () => {
  }, plan = null } = {}) {
    this.checkChip(owned), this.needConfigured();
    let p = plan || await this.plan(owned, segs);
    if (!p.changed.length) return { written: 0, same: p.sectors.length };
    let by = new Map(p.sectors.map((s) => [s.index, s]));
    for (let i of p.changed) this.guard("progmem", by.get(i).addr - FLASH_BASE, by.get(i).addr + by.get(i).size - FLASH_BASE, "erase");
    for (let i of p.changed) by.get(i).kept && await onKept(by.get(i));
    let order = [3, ...p.changed.filter((i) => i !== 3)], s3 = by.get(3);
    this.erased = !0, await this.erase(3);
    for (let [n, i] of order.slice(1).entries())
      progress(n + 1, order.length, i), await this.erase(i), await this.program(by.get(i).addr, by.get(i).data);
    progress(order.length, order.length, 3), await this.program(APP_BASE + 4, s3.data.subarray(4));
    let bad = [];
    for (let i of order) {
      let want = i === 3 ? concat(new Uint8Array([255, 255, 255, 255]), s3.data.subarray(4)) : by.get(i).data;
      (await this.diff(want, by.get(i).addr)).length && bad.push(i);
    }
    if (bad.length) throw new StubError(`verify before the commit: sector(s) ${bad.join(", ")} differ. Nothing is committed: the radio starts in its bootloader until an install finishes`);
    if (await this.program(APP_BASE, s3.data.subarray(0, 4)), (await this.diff(s3.data.subarray(0, BLOCK2), APP_BASE)).length) throw new StubError("the commit word did not verify");
    return { written: order.length, same: p.sectors.length - order.length };
  }
  // The SPI flash's three security registers (768 bytes), each checked against the stub's CRC-32 and read again when it
  // doesn't match. null: a stub before protocol 5, or a flash it doesn't send their commands to (not Winbond: BADARG)
  async sregReadAll({ tries = 3 } = {}) {
    if (!(this.info?.version >= SREG_VERSION)) return null;
    let out = new Uint8Array(SREG_LEN * SREG_COUNT);
    for (let reg = 1; reg <= SREG_COUNT; reg++)
      for (let i = 0; ; i++) {
        let r;
        try {
          r = await this.request(OP.SREAD, new Uint8Array([reg]), { timeout: 2e3 });
        } catch (e) {
          if (e.status === BADARG) return null;
          throw e;
        }
        if (r.length !== 5 + SREG_LEN) throw new StubError(`SREAD ${reg} reply is ${r.length} bytes, wanted ${5 + SREG_LEN}`);
        let data = r.subarray(5);
        if (crc32(data) === u32be2(r, 1)) {
          out.set(data, (reg - 1) * SREG_LEN);
          break;
        }
        if (i + 1 >= tries) throw new StubError(`security register ${reg}: no read matching the stub's CRC after ${tries} tries`);
        this.log(`security register ${reg}: CRC mismatch, reading again`);
      }
    return out;
  }
  // Write data (whole 4 KB sectors) into the SPI flash from start: only the sectors whose CRC differs are erased and
  // programmed (blank pieces skipped), each read back by the stub, then all checked again. A restore: the board's
  // protected regions are carved out, so the radio keeps its own bytes there. Returns {written, same}; protected
  // sectors count as same.
  async spiWrite(data, start = 0, { progress = () => {
  }, signal } = {}) {
    if (this.needSpi(), start % BLOCK2 || data.length % BLOCK2 || start + data.length > this.info.spiSize) throw new StubError("SPI flash writes are whole 4 KB sectors inside the chip");
    let free = (a) => !overlapping(this.board?.protect, "data", a, a + BLOCK2).length, todo = (await this.diff(data, start, MEM_SPI)).filter(free);
    for (let [n, a] of todo.entries()) {
      if (signal?.aborted) throw new StubError("stopped");
      let sec = data.subarray(a - start, a - start + BLOCK2);
      this.guard("data", a, a + BLOCK2, "erase"), await this.request(OP.XERASE, concat(be32(a), be32(F4_MAGIC)), { retries: 0, timeout: 2e3 });
      for (let off = 0; off < BLOCK2; off += 1024) {
        let piece = sec.subarray(off, off + 1024);
        isBlank2(piece) || await this.request(OP.XPROGRAM, concat(be32(a + off), piece), { retries: 0, timeout: 2e3 });
      }
      progress(n + 1, todo.length);
    }
    let bad = todo.length ? (await this.diff(data, start, MEM_SPI)).filter(free) : [];
    if (bad.length) throw new StubError(`SPI flash verify: ${bad.length} sector(s) differ, first at 0x${bad[0].toString(16)}`);
    return { written: todo.length, same: data.length / BLOCK2 - todo.length };
  }
};

// flasher/readers.js
var CPS_SPI = 1, CPS_MCU = 5, MCU_BASE = 134217728;
function debugLinkReader(link) {
  return {
    id: "debuglink",
    used: !1,
    spiSize: null,
    open: async () => !0,
    read: (mem, addr, n, { progress, signal } = {}) => mem === "internal" ? link.cpsDump(CPS_MCU, addr - MCU_BASE, n, { progress, signal }) : link.cpsDump(CPS_SPI, addr, n, { progress, signal }),
    close: () => link.cpsClose(),
    abort: async () => {
    }
  };
}
function f4LoaderReader(link, { stubJson, reopen, board, log = () => {
}, onHandOver = () => {
} }) {
  let stub = null, holding = !1;
  return {
    id: "f4-loader",
    get used() {
      return !!stub?.jumped;
    },
    get spiSize() {
      return holding && stub.info?.spiSize || null;
    },
    open: async (progress = () => {
    }) => {
      try {
        let json = await stubJson();
        stub = new F4Stub(link.s, { log, reopen, board }), await stub.enterFromRFoundry(f4Image(json), progress, { entry: json.run });
      } catch (e) {
        if (!stub?.jumped)
          return log(`the loader did not start (${e.message}); reading over the debug link`), !1;
        throw onHandOver(), e;
      }
      onHandOver();
      try {
        await stub.configure();
      } catch (e) {
        try {
          await stub.resetChip();
        } catch {
        }
        try {
          await stub.s.close?.();
        } catch {
        }
        throw e;
      }
      return holding = !0, !0;
    },
    read: async (mem, addr, n, { progress } = {}) => ({ data: await stub.readFlash(addr, n, { mem: mem === "spi" ? MEM_SPI : MEM_INTERNAL, progress }), complete: !0 }),
    // the SPI flash's security registers through the stub (SREAD), CRC-checked; null where the stub can't
    security: () => stub.sregReadAll(),
    close: async () => {
      holding = !1, await stub.resetChip();
      try {
        await stub.s.close?.();
      } catch {
      }
    },
    abort: async () => {
      if (holding) {
        holding = !1;
        try {
          await stub.resetChip();
        } catch {
        }
        try {
          await stub.s.close?.();
        } catch {
        }
      }
    }
  };
}

// flasher/backup.js
var FORMAT = "rfoundry-backup/1", LEGACY_FORMAT = "odr-backup/1", CPS_INFO = 9, CPS_SECURITY = 10, MCU_BASE2 = 134217728, CODEPLUG_SPAN = 1179648, BackupError = class extends Error {
};
async function readRadio(link, board, radio, { what = {}, progress = () => {
}, signal, readers = [] } = {}) {
  let parts = [], want = { internal: !0, spi: "full", security: !0, ...what }, step2 = (name) => (done, total) => progress(name, done, total), cps = async (area, addr, len) => {
    try {
      return await link.cpsRead(area, addr, len, 3);
    } catch {
      return null;
    }
  }, info = await cps(CPS_INFO, 0, 128);
  info && parts.push({ file: "radio-info.bin", what: "radio-info", addr: 0, data: info, complete: !0 });
  let security = null;
  if (want.security) {
    let regs = [];
    for (let a of [4096, 8192, 12288]) {
      let d = await cps(CPS_SECURITY, a, 256);
      d && regs.push(d);
    }
    if (regs.length) {
      let data = new Uint8Array(regs.reduce((n, d) => n + d.length, 0)), o = 0;
      for (let d of regs)
        data.set(d, o), o += d.length;
      security = { file: "security-registers.bin", what: "security-registers", addr: 4096, data, complete: regs.length === 3 };
    }
  }
  let internalFirst = !1;
  if (want.internal && readers.length) {
    let chip = await link.chip().catch(() => null) || await link.chip().catch(() => null);
    internalFirst = !chip?.flashKb || MCU_BASE2 + chip.flashKb * 1024 < board.flash_end;
  }
  if (internalFirst) {
    let base = board.app_base, size = board.flash_end - board.app_base, r = await debugLinkReader(link).read("internal", base, size, { progress: step2("internal"), signal });
    parts.push({ file: "internal-flash.bin", what: "internal-flash", addr: base, data: r.data, complete: r.complete });
  }
  let reader = debugLinkReader(link);
  if (readers.length && (want.internal && !internalFirst || want.spi !== "none" || want.security && !security?.complete)) {
    await link.cpsClose();
    for (let r of readers)
      if (await r.open(step2("loader"))) {
        reader = r;
        break;
      }
  }
  try {
    if (want.security && reader.security) {
      let data = await reader.security();
      data && (security && !equal(security.data, data) && parts.push({ ...security, file: "security-registers-codeplug-protocol.bin", what: "security-registers-unchecked", complete: !1 }), security = { file: "security-registers.bin", what: "security-registers", addr: 4096, data, complete: !0 });
    }
    if (security && parts.push(security), want.internal && !internalFirst) {
      let base = board.app_base, size = board.flash_end - board.app_base, r = await reader.read("internal", base, size, { progress: step2("internal"), signal });
      parts.push({ file: "internal-flash.bin", what: "internal-flash", addr: base, data: r.data, complete: r.complete });
    }
    if (want.spi !== "none") {
      let size = Math.min(want.spi === "full" ? radio.backup.spi_size : CODEPLUG_SPAN, spiBytes(radio, info, reader)), r = await reader.read("spi", 0, size, { progress: step2("spi"), signal });
      parts.push({ file: "spi-flash.bin", what: "spi-flash", addr: 0, data: r.data, complete: r.complete && want.spi === "full" });
    }
  } catch (e) {
    throw await reader.abort(), e;
  }
  return await reader.close(), parts;
}
function spiBytes(radio, info, reader = null) {
  let sizes = [radio.backup.spi_size, flashBytes(parseRadioInfo(info)?.flashId), reader?.spiSize].filter((n) => n > 0);
  return Math.min(...sizes);
}
async function makeBundle(meta, parts, site = {}) {
  let files = [], listed = [];
  for (let p of parts)
    listed.push({ file: p.file, what: p.what, addr: hex(p.addr), size: p.data.length, sha256: await sha256(p.data), complete: p.complete }), files.push({ name: p.file, data: p.data });
  let doc = { format: FORMAT, created: (/* @__PURE__ */ new Date()).toISOString(), tool: { site: site.git || "", url: site.url || "" }, ...meta, parts: listed }, readme = [
    `RadioFoundry backup of a ${meta.radio.name}, ${doc.created}`,
    meta.radio.chip ? `Chip UID ${meta.radio.chip.uid}` : "",
    `Firmware when the backup was taken: ${describeFirmware(meta.firmware_now)}`,
    meta.firmware_before ? `Firmware before RadioFoundry was installed: ${describeFirmware(meta.firmware_before)}` : "",
    "",
    "Keep this file. The RadioFoundry radio programming utility (Restore) can restore the radio from it.",
    "It contains your radio's calibration and codeplug. Do not share it.",
    "",
    ...listed.map((p) => `${p.file}: ${p.what} at ${p.addr}, ${p.size} bytes${p.complete ? "" : " (incomplete read)"}, sha256 ${p.sha256}`)
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join(`
`) + `
`;
  return zip([{ name: "backup.json", data: JSON.stringify(doc, null, 1) }, { name: "README.txt", data: readme }, ...files]);
}
function describeFirmware(f) {
  return f ? f.kind === "rfoundry" ? `RadioFoundry ${f.git || ""} (codec ${f.codec || "?"})`.trim() : f.kind === "stock" ? `stock ${f.version || "(version unknown)"}` : f.kind === "openfw" ? `another open firmware ${f.git || "?"} (built ${f.built || "?"}, CPS radio type ${f.radio_type ?? "?"})` : "unknown" : "unknown";
}
function bundleName(meta, when = /* @__PURE__ */ new Date()) {
  let p = (n) => String(n).padStart(2, "0"), model = String(meta.radio.model || meta.radio.board).replace(/[^A-Za-z0-9]/g, "") || "Radio", uid = String(meta.radio.uid || "").replace(/[^0-9a-fA-F]/g, "").slice(-8), kind2 = meta.original_backup ? `Original${uid ? "_" + uid : ""}` : "Backup";
  return `${model}_${kind2}_${when.getFullYear()}-${p(when.getMonth() + 1)}-${p(when.getDate())}.zip`;
}
function bundleFolder(files) {
  if (files.has("backup.json")) return "";
  let found = [...files.keys()].filter((k) => !k.startsWith("__MACOSX/") && /\/backup\.json$/.test(k));
  return found.length === 1 ? found[0].slice(0, -11) : null;
}
var BUNDLE_FILES = /* @__PURE__ */ new Set([
  "backup.json",
  "README.txt",
  "internal-flash.bin",
  "spi-flash.bin",
  "security-registers.bin",
  "security-registers-codeplug-protocol.bin",
  "radio-info.bin",
  "stock-firmware.bin",
  "program-memory.bin",
  "data-memory.bin",
  "nand.bin",
  "original-channels.bin",
  "calibration.bin",
  "calibration-program-memory.bin"
]), bundleFile = (path) => BUNDLE_FILES.has(path.split("/").pop().replace(/ \(\d+\)(?=\.\w+$)/, "")), CODEPLUG_EXT = /\.(rdt|dat|ya?ml|csv)$/i;
function notBundle(name, bytes, files) {
  return !files && bundleFile(name) ? { kind: "part", file: name } : files && [...files.keys()].some((k) => !k.startsWith("__MACOSX/") && bundleFile(k) && !k.endsWith("README.txt")) ? { kind: "parts" } : !files && (bytes.length === CODEPLUG_SPAN || CODEPLUG_EXT.test(name)) ? { kind: "codeplug" } : { kind: "other" };
}
async function openBundle(bytes) {
  let files;
  try {
    files = await unzip(bytes);
  } catch (e) {
    throw new BackupError(`this file is not a backup created by the radio programming utility (${e.message})`);
  }
  let top = bundleFolder(files) ?? "", doc = files.get(top + "backup.json");
  if (!doc) throw new BackupError("this file is not a backup created by the radio programming utility (no backup.json)");
  let meta = JSON.parse(new TextDecoder().decode(doc));
  if (meta.format !== FORMAT && meta.format !== LEGACY_FORMAT) throw new BackupError(`unknown backup format ${meta.format}`);
  for (let k of ["firmware_now", "firmware_before"])
    meta[k]?.kind === "odr" && (meta[k].kind = "rfoundry");
  let parts = /* @__PURE__ */ new Map();
  for (let p of meta.parts) {
    let data = files.get(top + p.file);
    if (!data) throw new BackupError(`${p.file} is missing from the backup file`);
    if (await sha256(data) !== p.sha256) throw new BackupError(`${p.file} does not match its checksum; the backup file is damaged`);
    parts.set(p.what, { ...p, addr: Number(p.addr), data });
  }
  return { meta, parts };
}

// codeplug/stock_tyt.js
var GENERAL2 = { boot1: 8256, boot2: 8276, bootLen: 10, dmrId: 8324, name: 8368, nameLen: 16 }, STOCK = {
  "tyt-uv380": {
    channels: 1114112,
    nChannels: 3e3,
    contacts: 1310720,
    nContacts: 1e4,
    lists: 60448,
    nLists: 250,
    zones: 84448,
    nZones: 250,
    zoneExt: 200704,
    size: 1703936
  },
  "tyt-md380": {
    channels: 126464,
    nChannels: 1e3,
    contacts: 24448,
    nContacts: 1e3,
    lists: 60448,
    nLists: 250,
    zones: 84448,
    nZones: 250,
    zoneExt: 0,
    size: 262144
  }
}, CH = 64, CONTACT = 36, LIST = 96, ZONE = 64, ZONE_EXT = 224, RFOUNDRY_AREA = [69632, 110592], MAGICS = ["OSET", "OJNL", "OJN2"];
function rfoundryClaimed(b) {
  if (b.length < RFOUNDRY_AREA[1]) return !1;
  let at2 = (a) => String.fromCharCode(b[a], b[a + 1], b[a + 2], b[a + 3]);
  for (let a = RFOUNDRY_AREA[0]; a < 102400; a += 256) if (at2(a) === "OSET") return !0;
  return MAGICS.includes(at2(102400)) || MAGICS.includes(at2(106496));
}
function stockDmrId(b) {
  if (b.length < GENERAL2.dmrId + 3) return 0;
  let id = b[GENERAL2.dmrId] | b[GENERAL2.dmrId + 1] << 8 | b[GENERAL2.dmrId + 2] << 16;
  return id >= 1 && id <= 16776415 ? id : 0;
}
var RDT_MD380 = 262709, RDT_UV380 = 852533, RDT_HEADER = 549, HIGH = Number(Object.keys(POWER_NAMES).find((k) => POWER_NAMES[k] === "High")), LOW = Number(Object.keys(POWER_NAMES).find((k) => POWER_NAMES[k] === "Low"));
function stockBytes(bytes) {
  return bytes.length === RDT_MD380 ? bytes.subarray(RDT_HEADER, RDT_HEADER + 262144) : bytes;
}
var u162 = (b, o) => b[o] | b[o + 1] << 8;
function utf16(b, off, n) {
  let text = "", ok = !0, end2 = !1;
  for (let i = 0; i < n; i++) {
    let c = u162(b, off + 2 * i);
    end2 ? c !== 0 && (ok = !1) : c === 0 ? end2 = !0 : ((c < 32 || c === 65535) && (ok = !1), text += String.fromCharCode(c));
  }
  return { text, ok };
}
function okText(b, off, n) {
  let t = utf16(b, off, n);
  return t.ok ? t.text : "";
}
function readChannel(r) {
  let mode = r[0] & 3, nm = utf16(r, 32, 16);
  return !nm.text || mode !== 1 && mode !== 2 ? null : {
    name: nm.text,
    nameOk: nm.ok,
    rxHz: getFreq(r, 16),
    txHz: getFreq(r, 20),
    mode: mode === 2 ? "dmr" : "fm",
    bw: r[0] & 8 ? 25 : 12.5,
    rxOnly: (r[1] & 2) !== 0,
    timeslot: (r[1] >> 2 & 3) === 2 ? 2 : 1,
    colorCode: r[1] >> 4,
    vox: (r[4] & 16) !== 0,
    high: (r[4] & 32) !== 0,
    contact: u162(r, 6),
    tot: r[8] * 15,
    scanList: r[10],
    rxList: r[12],
    rxTone: getTone(r, 24),
    txTone: getTone(r, 26)
  };
}
function stockEvidence(bytes, format) {
  let L = STOCK[format], good = 0, bad = 0;
  for (let i = 0; i < L.nChannels; i++) {
    let a = L.channels + i * CH;
    if (a + CH > bytes.length) break;
    let c = readChannel(bytes.subarray(a, a + CH));
    c && (c.nameOk && c.rxHz && c.txHz ? good++ : bad++);
  }
  return { good, bad };
}
function detectStock(bytes) {
  let b = stockBytes(bytes);
  for (let format of Object.keys(STOCK)) {
    let { good, bad } = stockEvidence(b, format);
    if (good && bad * 4 <= good) return format;
  }
  return null;
}
function readStock(bytes, format) {
  let b = stockBytes(bytes), L = STOCK[format], claimed = rfoundryClaimed(b), rec = (base, size, i) => {
    let a = base + i * size;
    return a + size > b.length || claimed && a < RFOUNDRY_AREA[1] && a + size > RFOUNDRY_AREA[0] ? null : b.subarray(a, a + size);
  }, indexes = (r, off, n) => {
    let out2 = [];
    for (let i = 0; i < n; i++) {
      let x = u162(r, off + 2 * i);
      if (!x) break;
      out2.push(x);
    }
    return out2;
  }, out = {
    general: {
      radioName: okText(b, GENERAL2.name, GENERAL2.nameLen),
      dmrId: b[GENERAL2.dmrId] | b[GENERAL2.dmrId + 1] << 8 | b[GENERAL2.dmrId + 2] << 16,
      bootLine1: okText(b, GENERAL2.boot1, GENERAL2.bootLen),
      bootLine2: okText(b, GENERAL2.boot2, GENERAL2.bootLen)
    },
    channels: [],
    contacts: [],
    rxLists: [],
    zones: [],
    claimed
  };
  out.general.dmrId === 16777215 && (out.general.dmrId = 0);
  for (let i = 0; i < L.nChannels; i++) {
    let r = rec(L.channels, CH, i), c = r && readChannel(r);
    c && out.channels.push({ index: i + 1, ...c });
  }
  for (let i = 0; i < L.nContacts; i++) {
    let r = rec(L.contacts, CONTACT, i);
    if (!r) break;
    let type = [null, "group", "private", "all"][r[3] & 3], name = okText(r, 4, 16);
    type && name && out.contacts.push({ index: i + 1, name, type, id: r[0] | r[1] << 8 | r[2] << 16 });
  }
  for (let i = 0; i < L.nLists; i++) {
    let r = rec(L.lists, LIST, i), name = r && okText(r, 0, 16);
    name && out.rxLists.push({ index: i + 1, name, contacts: indexes(r, 32, 32) });
  }
  for (let i = 0; i < L.nZones; i++) {
    let r = rec(L.zones, ZONE, i), name = r && okText(r, 0, 16);
    if (!name) continue;
    let a = indexes(r, 32, 16), bList = [], x = L.zoneExt ? rec(L.zoneExt, ZONE_EXT, i) : null;
    x && (a.length === 16 && (a = a.concat(indexes(x, 0, 48))), bList = indexes(x, 96, 64)), out.zones.push({ index: i + 1, name, a, b: bList });
  }
  return out;
}
function keepWanted(rows, max, wanted) {
  if (rows.length <= max) return rows;
  let keep = new Set(rows.filter((r) => wanted.has(r.index)).slice(0, max));
  for (let r of rows) {
    if (keep.size >= max) break;
    keep.add(r);
  }
  return rows.filter((r) => keep.has(r));
}
function importStock(m, bytes, format) {
  let s = readStock(bytes, format), notes = /* @__PURE__ */ new Map(), note = (code, n = 1) => notes.set(code, (notes.get(code) || 0) + n), shorten = (t, max) => t.length <= max ? t : (note("shortened"), t.slice(0, max)), stockChannels = s.channels.filter((c) => c.rxHz && c.txHz ? !0 : (note("bad_frequency"), !1));
  stockChannels.length > LIMITS.channels && (note("too_many_channels", stockChannels.length - LIMITS.channels), stockChannels = stockChannels.slice(0, LIMITS.channels)), stockChannels.some((c) => c.scanList) && note("scan_lists");
  let totOff = stockChannels.filter((c) => !c.tot).length;
  totOff && note("tot_off", totOff), s.claimed && note("settings_area");
  let listRefs = new Set(stockChannels.filter((c) => c.mode === "dmr" && c.rxList).map((c) => c.rxList)), stockLists = keepWanted(s.rxLists, LIMITS.rxLists, listRefs);
  s.rxLists.length > stockLists.length && note("too_many_rxLists", s.rxLists.length - stockLists.length);
  let contactRefs = new Set(stockChannels.filter((c) => c.mode === "dmr" && c.contact).map((c) => c.contact));
  for (let l of stockLists) for (let x of l.contacts) contactRefs.add(x);
  let stockContacts = keepWanted(s.contacts, LIMITS.contacts, contactRefs);
  s.contacts.length > stockContacts.length && note("too_many_contacts", s.contacts.length - stockContacts.length);
  let contactOf = /* @__PURE__ */ new Map(), contacts = stockContacts.map((c, i) => {
    let x = { number: i + 1, name: shorten(c.name, LIMITS.name), id: c.type === "all" ? 16777215 : c.id, type: c.type, timeslot: 0 };
    return contactOf.set(c.index, x), x;
  }), listOf = /* @__PURE__ */ new Map(), rxLists = stockLists.map((l, i) => {
    let members = l.contacts.map((n) => contactOf.get(n)).filter(Boolean);
    members.length > LIMITS.rxListContacts && note("list_cut");
    let x = { number: i + 1, name: shorten(l.name, LIMITS.name), contacts: members.slice(0, LIMITS.rxListContacts) };
    return listOf.set(l.index, x), x;
  }), channelOf = /* @__PURE__ */ new Map(), channels = stockChannels.map((c, i) => {
    let dmr = c.mode === "dmr", x = {
      number: i + 1,
      name: shorten(c.name, LIMITS.name),
      rxHz: c.rxHz,
      txHz: c.txHz,
      mode: c.mode,
      power: c.high ? HIGH : LOW,
      tot: c.tot,
      rxTone: dmr ? "" : c.rxTone,
      txTone: dmr ? "" : c.txTone,
      bw: dmr ? 12.5 : c.bw,
      rxOnly: c.rxOnly,
      allSkip: !1,
      zoneSkip: !1,
      vox: c.vox,
      squelch: 0,
      colorCode: dmr ? c.colorCode : 0,
      timeslot: dmr ? c.timeslot : 1,
      contact: dmr && contactOf.get(c.contact) || null,
      rxList: dmr && listOf.get(c.rxList) || null,
      aprs: null,
      dmrId: 0,
      noBeep: !1,
      noEco: !1,
      dmo: !1,
      roam: !1,
      aliasTs1: 0,
      aliasTs2: 0,
      useLocation: !1,
      lat: 0,
      lon: 0,
      sfr: !1,
      sfrA: 0,
      sfrB: 0,
      toneBurst: !1
    };
    return channelOf.set(c.index, x), x;
  }), zones = [];
  for (let z of s.zones) {
    let pick = (list) => list.map((n) => channelOf.get(n)).filter(Boolean), A = pick(z.a), B = pick(z.b);
    B.length ? (zones.push({ name: shorten(`${z.name} A`, LIMITS.name), channels: A, slot: null }), zones.push({ name: shorten(`${z.name} B`, LIMITS.name), channels: B, slot: null })) : zones.push({ name: shorten(z.name, LIMITS.name), channels: A, slot: null });
  }
  for (let z of zones)
    z.channels.length > LIMITS.zoneChannels && (note("zone_cut"), z.channels = z.channels.slice(0, LIMITS.zoneChannels));
  zones.length > LIMITS.zones && (note("too_many_zones", zones.length - LIMITS.zones), zones = zones.slice(0, LIMITS.zones)), Object.assign(m, { channels, contacts, rxLists, zones, dtmfContacts: [], aprs: [] });
  for (let v of m.vfo) v && Object.assign(v, { contact: null, rxList: null, aprs: null });
  let g = m.general;
  return g.dmrId = s.general.dmrId, g.radioName = shorten(s.general.radioName, LIMITS.radioName), g.bootLine1 = shorten(s.general.bootLine1, LIMITS.bootText), g.bootLine2 = shorten(s.general.bootLine2, LIMITS.bootText), { counts: { channels: channels.length, contacts: contacts.length, rxLists: rxLists.length, zones: zones.length }, notes: [...notes].map(([code, n]) => ({ code, n })) };
}

// codeplug/stock_baofeng.js
var DM32_STOCK = "baofeng-dm32", PAGES_START = 4096, PAGES_END = 823296, PAGE2 = 4096, BLK = { settings: 4, contactIndex: 11, lists: 15, channels: 18, txContacts: 66, contacts: 68, zones: 92, ids: 103 }, CH2 = 48, CONTACT2 = 24, LIST2 = 109, ZONE2 = 145, RADIO_ID = 16, STOCK_KEYS = 54016, STOCK_KEYS_END = 57343, STOCK_KEY_SIZE = 44, STOCK_AES256 = 4, DMR_AES256 = 37, STOCK_ENCRYPTED = 64, N_CONTACTS = 800, TX_REFS_PER_BLOCK = 2047, N_LISTS = 32, LIST_MEMBERS = 32, ZONE_CHANNELS = 64, N_IDS = 255, BLOCK_DATA = PAGE2 - 1, CH_FIRST_BLOCK = Math.floor((BLOCK_DATA - 16) / CH2), CH_PER_BLOCK = Math.floor(BLOCK_DATA / CH2), CONTACTS_PER_BLOCK = Math.floor(BLOCK_DATA / CONTACT2), ZONES_PER_BLOCK = Math.floor(BLOCK_DATA / ZONE2), power = (name) => Number(Object.keys(POWER_NAMES).find((k) => POWER_NAMES[k] === name)), POWER = [power("Low"), power("Mid"), power("High")];
function pageMap(bytes) {
  let out = /* @__PURE__ */ new Map();
  for (let a = PAGES_START; a + PAGE2 <= Math.min(bytes.length, PAGES_END); a += PAGE2) {
    let id = bytes[a + PAGE2 - 1];
    if (!(id === 0 || id === 255)) {
      if (out.has(id)) return null;
      out.set(id, bytes.subarray(a, a + PAGE2));
    }
  }
  return out.size ? out : null;
}
function asciiName(b, off, n) {
  let text = "";
  for (let i = 0; i < n; i++) {
    let c = b[off + i];
    if (c === 0 || c === 255) break;
    if (c < 32 || c > 126) return { text, ok: !1 };
    text += String.fromCharCode(c);
  }
  return { text, ok: !0 };
}
var okName = (b, off, n) => {
  let t = asciiName(b, off, n);
  return t.ok ? t.text : "";
}, u163 = (b, o) => b[o] | b[o + 1] << 8, u24 = (b, o) => b[o] | b[o + 1] << 8 | b[o + 2] << 16;
function dm32Tone(b, off) {
  let v = u163(b, off);
  if (v === 65535 || v === 0) return "";
  if (v & 32768) {
    let code = (v & 4095).toString(16).padStart(3, "0");
    return /^[0-7]{3}$/.test(code) ? `D${code}N` : null;
  }
  let tenths = 0;
  for (let i = 3; i >= 0; i--) {
    let d = v >> 4 * i & 15;
    if (d > 9) return null;
    tenths = tenths * 10 + d;
  }
  return tenths >= 300 && tenths <= 3e3 ? (tenths / 10).toFixed(1) : null;
}
function readChannel2(r) {
  let nm = asciiName(r, 0, 16);
  if (!nm.text) return null;
  let dmr = (r[24] & 16) !== 0, encrypted = dmr && r[31] !== 255 && (r[31] & STOCK_ENCRYPTED) !== 0;
  return {
    name: nm.text,
    nameOk: nm.ok,
    rxHz: getFreq(r, 16),
    txHz: getFreq(r, 20),
    mode: dmr ? "dmr" : "fm",
    power: POWER[r[24] >> 1 & 3] ?? POWER[2],
    bw: r[25] & 128 ? 25 : 12.5,
    scanList: r[25] >> 2 & 31,
    timeslot: r[29] & 16 ? 2 : 1,
    colorCode: r[29] & 15,
    encrypted,
    keySlot: encrypted ? r[30] : 0,
    rxList: encrypted ? r[31] & ~STOCK_ENCRYPTED : r[31],
    rxTone: dm32Tone(r, 33),
    txTone: dm32Tone(r, 35)
  };
}
function stockAesPlan(bytes, channels, channelOf, model) {
  let refs = /* @__PURE__ */ new Map();
  for (let c of channels) {
    if (!c.encrypted || c.keySlot === 0 || c.keySlot === 255) continue;
    let linked = refs.get(c.keySlot) ?? [];
    linked.push(channelOf.get(c.index)), refs.set(c.keySlot, linked);
  }
  if (!refs.size) return null;
  let slots = /* @__PURE__ */ new Set(), records = [], ended = !1;
  for (let at2 = STOCK_KEYS; at2 + STOCK_KEY_SIZE <= Math.min(STOCK_KEYS_END, bytes.length); at2 += STOCK_KEY_SIZE) {
    let r = bytes.subarray(at2, at2 + STOCK_KEY_SIZE), slot = r[0];
    if ((slot === 0 || slot === 255) && r.subarray(1).every((b) => b === 255)) {
      ended = !0;
      break;
    }
    let n = r.subarray(1, 11), zero = n.indexOf(0), name = asciiName(n, 0, n.length);
    if (!slot || slot === 255 || slots.has(slot) || !name.ok || !name.text.trim() || name.text.length !== (zero < 0 ? n.length : zero) || zero >= 0 && n.subarray(zero).some((b) => b !== 0) || !r[11] || r[11] === 255) return null;
    slots.add(slot), r[11] === STOCK_AES256 && !r.subarray(12).every((b) => b === 255) && refs.has(slot) && records.push({ slot, name: name.text, at: at2 });
  }
  return !ended || !records.length ? null : {
    rows: records.map(({ slot, name }) => ({ slot, name, channels: refs.get(slot).length })),
    // IDs are supplied by the operator. Validate every selected row before touching the codeplug.
    apply(ids) {
      let used = new Set((model.keyring ?? []).filter((k) => k.alg === DMR_AES256).map((k) => k.id)), selected = [];
      for (let record of records) {
        let value = String(ids.get(record.slot) ?? "").trim();
        if (!value) continue;
        let id = Number(value);
        if (!/^\d{1,3}$/.test(value) || id < 1 || id > 255) return { error: "invalid_id" };
        if (used.has(id)) return { error: "duplicate_id" };
        used.add(id), selected.push({ ...record, id });
      }
      let channels2 = 0;
      for (let { slot, id, at: at2 } of selected) {
        let key = Array.from(bytes.subarray(at2 + 12, at2 + STOCK_KEY_SIZE), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
        (model.keyring ??= []).push({ slot: null, alg: DMR_AES256, id, flags: 0, key });
        for (let c of refs.get(slot))
          Object.assign(c, { dmrPrivacy: DMR_PRIV.aes, dmrPrivacyKey: id, rxOnly: !1 }), channels2++;
      }
      return { keys: selected.length, channels: channels2 };
    }
  };
}
function blocksOf(bytes) {
  let m = pageMap(bytes);
  return m && m.has(BLK.channels) ? m : null;
}
function eachChannel(m, fn) {
  let count = u163(m.get(BLK.channels), 0), n = 0;
  for (let blk = BLK.channels; m.has(blk) && n < count; blk++) {
    let p = m.get(blk), base = blk === BLK.channels ? 16 : 0, per = blk === BLK.channels ? CH_FIRST_BLOCK : CH_PER_BLOCK;
    for (let i = 0; i < per && n < count; i++, n++) fn(p.subarray(base + i * CH2, base + (i + 1) * CH2), n);
  }
  return { count, read: n };
}
function stockEvidence2(bytes) {
  let m = blocksOf(bytes);
  if (!m) return { good: 0, bad: 0 };
  let good = 0, bad = 0;
  return eachChannel(m, (r) => {
    let c = readChannel2(r);
    c && (c.nameOk && c.rxHz && c.txHz ? good++ : bad++);
  }), { good, bad };
}
function detectStock2(bytes) {
  let { good, bad } = stockEvidence2(bytes);
  return good && bad * 4 <= good ? DM32_STOCK : null;
}
function readStock2(bytes) {
  let m = blocksOf(bytes);
  if (!m) throw new Error("no stock DM-32UV codeplug");
  let blank = new Uint8Array(PAGE2).fill(255), blk = (id) => m.get(id) || blank, out = { general: { dmrId: 0, radioName: "", bootLine1: "", bootLine2: "" }, channelCount: 0, channels: [], contacts: [], rxLists: [], zones: [] }, s = blk(BLK.settings);
  out.general.bootLine1 = okName(s, 1, 14), out.general.bootLine2 = okName(s, 15, 14);
  let ids = blk(BLK.ids);
  for (let i = 0; i < Math.min(ids[0], N_IDS); i++) {
    let a = 16 + i * RADIO_ID;
    if (a + RADIO_ID > BLOCK_DATA) break;
    let id = u24(ids, a);
    if (id >= 1 && id <= 16776415) {
      out.general.dmrId = id, out.general.radioName = okName(ids, a + 3, 13);
      break;
    }
  }
  let walked = eachChannel(m, (r, i) => {
    let c = readChannel2(r);
    if (!c) return;
    let ext = blk(BLK.txContacts + Math.floor(i / TX_REFS_PER_BLOCK)), at2 = 2 * (i % TX_REFS_PER_BLOCK), contact = (ext[at2] & 240) << 4 | ext[at2 + 1];
    out.channels.push({ index: i + 1, ...c, contact: c.mode === "dmr" && contact <= N_CONTACTS ? contact : 0 });
  });
  out.channelCount = walked.count, out.channelsRead = walked.read;
  let index = m.get(BLK.contactIndex), live = (i) => (index[16 + (i >> 3)] & 1 << (i & 7)) === 0, marked = 0;
  if (index) for (let i = 0; i < N_CONTACTS; i++) live(i) && marked++;
  let indexed = index && marked === u163(index, 0);
  for (let i = 0; i < N_CONTACTS; i++) {
    if (indexed && !live(i)) continue;
    let page = m.get(BLK.contacts + Math.floor(i / CONTACTS_PER_BLOCK));
    if (!page) continue;
    let at2 = i % CONTACTS_PER_BLOCK * CONTACT2, type = { 3: "private", 4: "group", 5: "all" }[page[at2 + 22]], name = okName(page, at2 + 2, 16), id = type === "all" ? 16777215 : u24(page, at2 + 19);
    type && name && id && out.contacts.push({ index: i + 1, name, type, id });
  }
  let gl = blk(BLK.lists);
  for (let i = 0; i < N_LISTS; i++) {
    let a = 16 + i * LIST2;
    if (a + LIST2 > BLOCK_DATA) break;
    let name = okName(gl, a + 1, 11);
    if (!name) continue;
    let members = [];
    for (let k = 0; k < LIST_MEMBERS; k++) {
      let id = u24(gl, a + 12 + 3 * k);
      if (!id || id === 16777215) break;
      members.push(id);
    }
    out.rxLists.push({ index: i + 1, name, ids: members });
  }
  let zb = blk(BLK.zones), zoneCount = Math.min(zb[0], 255);
  {
    let n = 0;
    for (let blkN = BLK.zones; m.has(blkN) && n < zoneCount; blkN++) {
      let p = m.get(blkN), base = blkN === BLK.zones ? 16 : 0;
      for (let i = 0; i < ZONES_PER_BLOCK && n < zoneCount; i++, n++) {
        let a = base + i * ZONE2;
        if (a + ZONE2 > BLOCK_DATA) break;
        let name = okName(p, a, 16);
        if (!name) continue;
        let cnt = Math.min(p[a + 16], ZONE_CHANNELS), list = [];
        for (let k = 0; k < cnt; k++) {
          let x = u163(p, a + 17 + 2 * k);
          x && x !== 65535 && list.push(x);
        }
        out.zones.push({ index: n + 1, name, a: list });
      }
    }
  }
  return out;
}
function keepWanted2(rows, max, wanted) {
  if (rows.length <= max) return rows;
  let keep = new Set(rows.filter((r) => wanted.has(r.index)).slice(0, max));
  for (let r of rows) {
    if (keep.size >= max) break;
    keep.add(r);
  }
  return rows.filter((r) => keep.has(r));
}
function importStock2(m, bytes, { offerStockAes = !1 } = {}) {
  let s = readStock2(bytes), notes = /* @__PURE__ */ new Map(), note = (code, n = 1) => notes.set(code, (notes.get(code) || 0) + n), shorten = (t, max) => t.length <= max ? t : (note("shortened"), t.slice(0, max));
  s.channelCount > s.channelsRead && note("too_many_channels", s.channelCount - s.channelsRead);
  let stockChannels = s.channels.filter((c) => c.rxHz && c.txHz ? !0 : (note("bad_frequency"), !1));
  stockChannels.length > LIMITS.channels && (note("too_many_channels", stockChannels.length - LIMITS.channels), stockChannels = stockChannels.slice(0, LIMITS.channels)), stockChannels.some((c) => c.scanList) && note("scan_lists");
  let encrypted = stockChannels.filter((c) => c.encrypted).length;
  encrypted && note("stock_aes_rx_only", encrypted);
  let listRefs = new Set(stockChannels.filter((c) => c.mode === "dmr" && c.rxList).map((c) => c.rxList)), named = s.rxLists.filter((l) => l.ids.length || listRefs.has(l.index)), stockLists = keepWanted2(named, LIMITS.rxLists, listRefs);
  named.length > stockLists.length && note("too_many_rxLists", named.length - stockLists.length);
  let byId = /* @__PURE__ */ new Map();
  for (let c of s.contacts) byId.has(c.id) || byId.set(c.id, c);
  let extra = s.contacts.reduce((n, c) => Math.max(n, c.index), 0);
  for (let l of stockLists)
    for (let id of l.ids) {
      if (byId.has(id)) continue;
      let c = { index: ++extra, name: String(id), type: "group", id };
      s.contacts.push(c), byId.set(id, c);
    }
  let contactRefs = new Set(stockChannels.filter((c) => c.mode === "dmr" && c.contact).map((c) => c.contact));
  for (let l of stockLists) for (let id of l.ids) contactRefs.add(byId.get(id).index);
  let stockContacts = keepWanted2(s.contacts, LIMITS.contacts, contactRefs);
  s.contacts.length > stockContacts.length && note("too_many_contacts", s.contacts.length - stockContacts.length);
  let contactOf = /* @__PURE__ */ new Map(), contacts = stockContacts.map((c, i) => {
    let x = { number: i + 1, name: shorten(c.name, LIMITS.name), id: c.id, type: c.type, timeslot: 0 };
    return contactOf.set(c.index, x), x;
  }), listOf = /* @__PURE__ */ new Map(), rxLists = stockLists.map((l, i) => {
    let members = l.ids.map((id) => contactOf.get(byId.get(id).index)).filter(Boolean);
    members.length > LIMITS.rxListContacts && note("list_cut");
    let x = { number: i + 1, name: shorten(l.name, LIMITS.name), contacts: members.slice(0, LIMITS.rxListContacts) };
    return listOf.set(l.index, x), x;
  }), channelOf = /* @__PURE__ */ new Map(), channels = stockChannels.map((c, i) => {
    let dmr = c.mode === "dmr", tone = (t) => dmr ? "" : (t === null ? note("bad_tone") : t.startsWith("D") && note("dcs_polarity"), t || ""), x = {
      number: i + 1,
      name: shorten(c.name, LIMITS.name),
      rxHz: c.rxHz,
      txHz: c.txHz,
      mode: c.mode,
      power: c.power,
      tot: 0,
      rxTone: tone(c.rxTone),
      txTone: tone(c.txTone),
      bw: dmr ? 12.5 : c.bw,
      rxOnly: c.encrypted,
      allSkip: !1,
      zoneSkip: !1,
      vox: !1,
      squelch: 0,
      colorCode: dmr ? c.colorCode : 0,
      timeslot: dmr ? c.timeslot : 1,
      contact: dmr && contactOf.get(c.contact) || null,
      rxList: dmr && listOf.get(c.rxList) || null,
      aprs: null,
      dmrId: 0,
      noBeep: !1,
      noEco: !1,
      dmo: !1,
      roam: !1,
      aliasTs1: 0,
      aliasTs2: 0,
      useLocation: !1,
      lat: 0,
      lon: 0,
      sfr: !1,
      sfrA: 0,
      sfrB: 0,
      toneBurst: !1
    };
    return channelOf.set(c.index, x), x;
  }), zones = s.zones.map((z) => ({ name: shorten(z.name, LIMITS.name), channels: z.a.map((n) => channelOf.get(n)).filter(Boolean), slot: null }));
  for (let z of zones)
    z.channels.length > LIMITS.zoneChannels && (note("zone_cut"), z.channels = z.channels.slice(0, LIMITS.zoneChannels));
  zones.length > LIMITS.zones && (note("too_many_zones", zones.length - LIMITS.zones), zones = zones.slice(0, LIMITS.zones)), Object.assign(m, { channels, contacts, rxLists, zones, dtmfContacts: [], aprs: [] });
  for (let v of m.vfo) v && Object.assign(v, { contact: null, rxList: null, aprs: null });
  let g = m.general;
  g.dmrId = s.general.dmrId, g.radioName = shorten(s.general.radioName, LIMITS.radioName), g.bootLine1 = shorten(s.general.bootLine1, LIMITS.bootText), g.bootLine2 = shorten(s.general.bootLine2, LIMITS.bootText);
  let counts = { channels: channels.length, contacts: contacts.length, rxLists: rxLists.length, zones: zones.length }, stockAes = offerStockAes && encrypted ? stockAesPlan(bytes, stockChannels, channelOf, m) : null;
  return { counts, notes: [...notes].map(([code, n]) => ({ code, n })), stockAes };
}

// codeplug/detect.js
function latinName(b, off, len) {
  let text = "", ok = !0, end2 = !1;
  for (let i = 0; i < len; i++) {
    let c = b[off + i];
    end2 ? c !== 0 && c !== 255 && (ok = !1) : c === 0 || c === 255 ? end2 = !0 : ((c < 32 || c > 126 && c < 160) && (ok = !1), text += String.fromCharCode(c));
  }
  return { text, ok };
}
function openfwEvidence(b) {
  let good = 0, bad = 0, named = (n) => n.ok && n.text ? good++ : bad++, has = (a, len) => a + len <= b.length, erased = (a, len) => b.subarray(a, a + len).every((x) => x === 255);
  if (has(GENERAL, 12)) {
    let call = latinName(b, GENERAL, 8);
    call.ok ? call.text && getBcdId(b, GENERAL + 8) && good++ : bad++;
  }
  for (let n = 1; n <= LIMITS.channels; n++) {
    let bank = Math.floor((n - 1) / 128), k = (n - 1) % 128, bm = bankBitmap(bank) + (k >> 3);
    if (!has(channelAddr(n), CH_SIZE) || !(b[bm] & 1 << (k & 7)) || erased(channelAddr(n), CH_SIZE)) continue;
    let r = b.subarray(channelAddr(n), channelAddr(n) + CH_SIZE);
    decodeChannel(r) ? named(latinName(r, 0, 16)) : bad++;
  }
  if (has(ZONE_DATA, LIMITS.zones * 176)) {
    let rec = 16 + 2 * zoneLayout(b);
    for (let slot = 0; slot < LIMITS.zones; slot++) {
      let a = ZONE_DATA + slot * rec;
      b[ZONE_BITMAP + (slot >> 3)] & 1 << (slot & 7) && !erased(a, rec) && named(latinName(b, a, 16));
    }
  }
  for (let n = 1; n <= LIMITS.contacts; n++) {
    let a = CONTACTS + (n - 1) * CONTACT_SIZE;
    if (!has(a, CONTACT_SIZE)) break;
    decodeContact(b.subarray(a, a + CONTACT_SIZE)) && named(latinName(b, a, 16));
  }
  for (let n = 1; n <= LIMITS.rxLists; n++) {
    let a = LISTS + (n - 1) * LIST_SIZE;
    if (!has(a, LIST_SIZE)) break;
    let count = b[LIST_COUNTS + n - 1];
    count === 0 || count === 255 || (count > LIMITS.rxListContacts + 1 ? bad++ : named(latinName(b, a, 16)));
  }
  return { good, bad };
}
var NAMES2 = {
  "tyt-uv380": "Stock TYT MD-UV380 family codeplug (DM-1701, RT84, MD-UV380, MD-UV390, RT3S, MD-2017)",
  "tyt-md380": "Stock TYT MD-380 family codeplug (MD-380, MD-390, RT3)",
  "tyt-uv380-rdt": "TYT MD-UV380 family CPS file (.rdt)",
  [DM32_STOCK]: "Stock Baofeng DM-32UV codeplug",
  unknown: "Unknown codeplug layout"
};
function classify(bytes) {
  if (isRt950Image(bytes)) return { layout: "openfw", good: 1, bad: 0, radio: "rt950" };
  if (bytes.length === RDT_UV380) return { layout: "tyt-uv380-rdt", good: 0, bad: 0 };
  let ev = bytes.length === RDT_MD380 ? { good: 0, bad: 0 } : openfwEvidence(bytes), sb = stockBytes(bytes), stock = () => {
    for (let format of Object.keys(STOCK)) {
      let st2 = stockEvidence(sb, format);
      if (st2.good && st2.bad * 4 <= st2.good) return { layout: format, ...st2 };
    }
    let st = stockEvidence2(bytes);
    return st.good && st.bad * 4 <= st.good ? { layout: DM32_STOCK, ...st } : null;
  };
  return ev.good && ev.bad * 4 <= ev.good ? (!(bytes.length >= GENERAL + 12 && getBcdId(bytes, GENERAL + 8)) && stockDmrId(sb) ? stock() : null) || { layout: "openfw", ...ev } : stock() || { layout: ev.good || ev.bad ? "unknown" : "blank", ...ev };
}

// flasher/restore.js
var RestoreError = class extends Error {
};
function targets(bundle) {
  let out = [], internal = bundle.parts.get("internal-flash"), spi = bundle.parts.get("spi-flash");
  return bundle.meta.firmware_now?.kind === "rfoundry" && internal?.complete && out.push("rfoundry"), bundle.meta.firmware_now?.kind === "openfw" && internal?.complete && out.push("openfw"), bundle.meta.firmware_now?.kind === "rfoundry" && spi && spi.data.length >= TFTP_SIZE && codeplugLayout(bundle) === "openfw" && out.push("codeplug"), (bundle.parts.has("stock-firmware") || bundle.meta.firmware_before?.kind === "stock") && out.push("stock"), out;
}
function codeplugLayout(bundle) {
  let spi = bundle.parts.get("spi-flash");
  return spi ? classify(spi.data).layout : null;
}
function planInternal(bundle, board) {
  let p = bundle.parts.get("internal-flash");
  if (!p || !p.complete) throw new RestoreError("the bundle has no complete internal flash read");
  if (p.addr !== board.app_base) throw new RestoreError("the internal flash read does not start at the application base");
  return makePlan(board, [[p.addr, p.data]], RESTORE);
}
function planStock(stockFile, key, board, fb) {
  let [addr, app] = stockApplication(stockFile, key, board, fb);
  return makePlan(board, [[addr, app]], RESTORE);
}
function codeplugSectors(backupSpi, radioSpi, protect = []) {
  let out = [];
  for (let a = 0; a < CODEPLUG_SPAN; a += 4096) {
    if (a >= 65536 && a < 131072 || overlapping(protect, "data", a, a + 4096).length) continue;
    let want = backupSpi.subarray(a, a + 4096), have = radioSpi.subarray(a, a + 4096);
    if (want.length < 4096) break;
    let same = have.length === 4096;
    for (let i = 0; same && i < 4096; i++) same = want[i] === have[i];
    same || out.push([a, want]);
  }
  return out;
}
async function writeCodeplug(link, sectors, progress = () => {
}) {
  let refused = [], done = 0;
  for (let [addr, data] of sectors)
    await link.cpsWriteSector(addr, data) || refused.push(addr), progress(++done, sectors.length);
  return await link.cpsClose(), refused;
}

export {
  zip,
  unzip,
  byCodeSha,
  putBl,
  checkWords,
  moveCode,
  moveBranches,
  moveTables,
  relocate,
  parseContainer,
  appFileOffset,
  decrypt,
  noCodec,
  profileFor,
  identify,
  forms,
  placedWindows,
  carve,
  layoutWindows,
  descriptor,
  checkForm,
  fromForm,
  place,
  extract,
  fromFlash,
  fromMoved,
  layoutName,
  deriveKey,
  check,
  StubError,
  ECC,
  SSI_PROG,
  SYS_SOFT_RSTN,
  TIMER2_VALUE,
  WDT_EN,
  CRASH_SOFT_MARK,
  CRASH_BOOT_SOFT,
  STUB_MAGIC,
  ROM_REPEAT,
  MEM,
  DONE_LED,
  stubImages,
  ROM_FLAG,
  hasRomFlag,
  univForBoard,
  univFits,
  Stub,
  KEEP,
  MERGE,
  BLOCK,
  FIRST_BLOCK,
  codecSectors,
  makePlan,
  APP_BASE,
  F4_MAGIC,
  f4Image,
  f405Sectors,
  withCodec,
  registerShort,
  F4Stub,
  f4LoaderReader,
  CODEPLUG_SPAN,
  readRadio,
  makeBundle,
  describeFirmware,
  bundleName,
  bundleFolder,
  notBundle,
  openBundle,
  STOCK,
  detectStock,
  importStock,
  DM32_STOCK,
  detectStock2,
  importStock2,
  classify,
  targets,
  codeplugLayout,
  planInternal,
  planStock,
  codeplugSectors,
  writeCodeplug
};
