import {
  APRS_BASE,
  APRS_SIZE,
  BOOT_COLOR_AREA,
  BOOT_IMAGE_KEY,
  BOOT_TEXT,
  CH_SIZE,
  CONTACTS,
  CONTACT_SIZE,
  CodeplugImage,
  DMR_PRIV,
  DTMF_CONTACTS,
  EDITOR_REGIONS,
  GENERAL,
  IDDB_HEADER,
  ID_MAX,
  KEYS,
  LIMITS,
  LISTS,
  LIST_COUNTS,
  LIST_SIZE,
  LUCZ,
  Link,
  RECORD_KEYS,
  RT950,
  VFO,
  ZONE_BITMAP,
  ZONE_DATA,
  ZONE_RECORD,
  bankBitmap,
  bootImageValid,
  channelAddr,
  concat,
  configureRt950Model,
  crc32,
  decodeAprs,
  decodeArea,
  decodeBlock,
  decodeChannel,
  decodeContact,
  decodeDtmf,
  decodeGeneral,
  decodeList,
  decodeRt950Image,
  decodeZone,
  dedupe,
  deleteValue,
  encodeAprs,
  encodeBlock,
  encodeBootColor,
  encodeChannel,
  encodeContact,
  encodeDtmf,
  encodeGeneral,
  encodeList,
  encodeRt950Model,
  encodeZone,
  frame,
  getKey,
  getName,
  getRecord,
  getValue,
  imageFromNative,
  imageToNative,
  isRt950Image,
  keepRt950Identity,
  keyValid,
  keyValue,
  le32,
  note,
  parseFrames,
  probe,
  putArea,
  putName,
  recordValid,
  recordValue,
  sameRecord,
  setValue,
  sleep,
  u16le,
  u32le,
  whyNoAnswer,
  zoneLayout
} from "./chunk-5MUOYFFK.js";

// codeplug/iddb.js
var AREA1 = 327680, AREA1_SIZE = 262144, AREA2 = 884736, HEADER = 12;
function readHeader(b) {
  let h = b.subarray(AREA1, AREA1 + HEADER);
  if (h.length === HEADER && h[0] === 73 && h[1] === 100 && h[2] === 67 && h[3] === 0) return compactHeader(b);
  if (h.length < HEADER || h[0] !== 73 || h[1] !== 100 || h[3] < 74) return null;
  let count = (h[8] | h[9] << 8 | h[10] << 16 | h[11] << 24) >>> 0, packed = h[2] === 78 || h[2] === 110, rec = h[3] - 74;
  return !count || rec <= (packed ? 3 : 4) ? null : { format: String.fromCharCode(h[2]), rec, count, textLen: packed ? Math.floor((rec - 3) * 4 / 3) : rec - 4 };
}
var recAddr = (i, rec) => {
  let per1 = Math.floor((AREA1_SIZE - HEADER) / rec);
  return i < per1 ? AREA1 + HEADER + i * rec : AREA2 + (i - per1) * rec;
};
function extent(b) {
  let h = readHeader(b);
  return h ? h.format === "C" ? dbAddr(h.size - 1) + 1 : recAddr(h.count - 1, h.rec) + h.rec : 0;
}
var PAGE = 4096;
var C_HEADER = 32;
var dbAddr = (o) => o < AREA1_SIZE ? AREA1 + o : AREA2 + (o - AREA1_SIZE);
var le = (b, o, n) => {
  let v = 0;
  for (let i = n - 1; i >= 0; i--) v = v * 256 + b[o + i];
  return v;
};
function compactHeader(b) {
  let h = b.subarray(AREA1, AREA1 + C_HEADER);
  if (h.length < C_HEADER || h[4] !== 1) return null;
  let count = le(h, 8, 4), size = le(h, 12, 4);
  return !count || !size || size % PAGE ? null : {
    format: "C",
    count,
    textLen: h[5],
    size,
    rec: null,
    first: le(h, 6, 2),
    index: le(h, 16, 4),
    pages: le(h, 20, 2),
    dict: le(h, 22, 2),
    table: le(h, 24, 4),
    strings: le(h, 28, 4)
  };
}

// codeplug/modebytes.js
var u8 = (b, o) => b && o < b.length ? b[o] : 0, u16 = (b, o) => b && o + 2 <= b.length ? b[o] | b[o + 1] << 8 : 0, u24 = (b, o) => b && o + 3 <= b.length ? b[o] | b[o + 1] << 8 | b[o + 2] << 16 : 0, u32 = (b, o) => b && o + 4 <= b.length ? (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0 : 0, s8 = (b, o) => u8(b, o) >= 128 ? u8(b, o) - 256 : u8(b, o), put16 = (b, o, v) => {
  b[o] = v & 255, b[o + 1] = v >>> 8 & 255;
}, put24 = (b, o, v) => {
  put16(b, o, v), b[o + 2] = v >>> 16 & 255;
}, put32 = (b, o, v) => {
  for (let i = 0; i < 4; i++) b[o + i] = Math.floor(v / 2 ** (8 * i)) & 255;
};
function grow(prev, len) {
  let v = new Uint8Array(Math.max(len, prev?.length ?? 0));
  return prev && v.set(prev), v;
}
var sameBytes = (a, b) => a === b || a != null && b != null && a.length === b.length && a.every((x, i) => x === b[i]);
function sameValue(a, b) {
  if (a === b) return !0;
  if (a instanceof Uint8Array || b instanceof Uint8Array) return a instanceof Uint8Array && b instanceof Uint8Array && sameBytes(a, b);
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  if (a && b && typeof a == "object" && typeof b == "object") {
    let ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => sameValue(a[k], b[k]));
  }
  return !1;
}
function nameCheck(name) {
  let r = new Uint8Array(16);
  putName(r, 0, 16, name);
  let h = 2166136261, end = !1;
  for (let i = 0; i < 16; i++)
    end = end || r[i] === 0 || r[i] === 255, h = Math.imul(h ^ (end ? 0 : r[i]), 16777619) >>> 0;
  return (h ^ h >>> 16) & 65535;
}
var hex = (b) => [...b ?? []].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
function unhex(s) {
  return s = String(s ?? "").replace(/[\s:-]/g, ""), /^([0-9A-Fa-f]{2})*$/.test(s) ? Uint8Array.from({ length: s.length / 2 }, (_, i) => parseInt(s.slice(2 * i, 2 * i + 2), 16)) : null;
}

// codeplug/mode_t3.js
var T3_BLOCK = 39, T3_SITES = 8, T3_LCN = 4094, T3_CTRL = 4, NET_BITS = [9, 7, 4, 2], netMax = (model) => 2 ** NET_BITS[model & 3] - 1, siteMax = (model) => 2 ** (12 - NET_BITS[model & 3]) - 1, OPTS = {
  allCalls: 2,
  emergencyAny: 4,
  followAll: 8,
  learnSystem: 16,
  privateCalls: 32,
  registerTalkgroups: 64,
  acceptAls: 128,
  acceptKill: 256,
  noRoaming: 512,
  acceptStun: 1024,
  ipGateway: 4096
}, OPT_MASK = Object.values(OPTS).reduce((a, b) => a | b, 0);
function newT3System() {
  return {
    model: 0,
    net: 0,
    category: "a",
    colorCode: 1,
    ...Object.fromEntries(Object.keys(OPTS).map((k) => [k, k === "privateCalls"])),
    fallbackHold: 0,
    planBaseHz: 0,
    planFirstLcn: 0,
    planSep: 0,
    planTxLow: !1,
    planNoLearn: !1,
    planSplitHz: 0,
    leaveDbm: 0,
    powerSave: 0,
    sites: []
  };
}
function decodeBlock2(v) {
  let opts = u16(v, 5), s = {
    model: u8(v, 0) & 3,
    net: u16(v, 1),
    category: u8(v, 3) === 2 ? "b" : "a",
    colorCode: u8(v, 4) & 15,
    fallbackHold: u8(v, 7),
    planBaseHz: u32(v, 8),
    planFirstLcn: u16(v, 12),
    planSep: u8(v, 14) & 7,
    planTxLow: (u8(v, 15) & 1) !== 0,
    planNoLearn: (u8(v, 15) & 2) !== 0,
    planSplitHz: u32(v, 16),
    leaveDbm: s8(v, 20),
    powerSave: u8(v, 21) <= 7 ? u8(v, 21) : 0,
    sites: []
  };
  for (let [k, bit] of Object.entries(OPTS)) s[k] = (opts & bit) !== 0;
  for (let i = 0; i < Math.min(u8(v, 22), T3_SITES); i++) s.sites.push(u16(v, 23 + 2 * i));
  return s;
}
function encodeBlock2(s, prev) {
  let v = grow(prev, T3_BLOCK);
  v[0] = v[0] & -4 | s.model & 3, put16(v, 1, s.net), v[3] = s.category === "b" ? 2 : 1, v[4] = s.colorCode & 15, put16(v, 5, u16(v, 5) & ~OPT_MASK | Object.entries(OPTS).reduce((a, [k, bit]) => a | (s[k] ? bit : 0), 0)), v[7] = s.fallbackHold & 255, put32(v, 8, s.planBaseHz || 0), put16(v, 12, s.planFirstLcn || 0), v[14] = s.planSep & 7, v[15] = v[15] & -4 | (s.planTxLow ? 1 : 0) | (s.planNoLearn ? 2 : 0), put32(v, 16, s.planSplitHz || 0), v[20] = s.leaveDbm & 255, v[21] = s.powerSave & 7;
  let sites = s.sites.slice(0, T3_SITES);
  return v[22] = sites.length, v.fill(0, 23, 39), sites.forEach((x, i) => put16(v, 23 + 2 * i, x)), v;
}
function decodeSecret(v) {
  return !v || v.length < 16 ? null : { key: hex(v.subarray(0, 16)), psn: v.length >= 19 ? v[16] << 16 | v[17] << 8 | v[18] : 0 };
}
function encodeSecret(k, prev) {
  let key = unhex(k.key), v = k.psn ? grow(prev && prev.length >= 19 ? prev : null, 19) : new Uint8Array(16);
  return v.set(key, 0), k.psn && v.set([k.psn >>> 16 & 255, k.psn >>> 8 & 255, k.psn & 255], 16), v;
}
var validKey = (k) => /^[0-9A-Fa-f]{32}$/.test(String(k ?? "").replace(/[\s:-]/g, "")), range = (lo, hi) => ({ type: "int", min: lo, max: hi }), OPT_SECTION = {
  learnSystem: "identity",
  allCalls: "calls",
  emergencyAny: "calls",
  followAll: "calls",
  privateCalls: "calls",
  registerTalkgroups: "radio",
  ipGateway: "radio",
  acceptAls: "commands",
  acceptKill: "commands",
  acceptStun: "commands",
  noRoaming: "roaming"
}, OPT_HELP = /* @__PURE__ */ new Set([
  "learnSystem",
  "allCalls",
  "followAll",
  "registerTalkgroups",
  "ipGateway",
  "acceptAls",
  "acceptKill",
  "acceptStun",
  "noRoaming"
]), optionFields = (section) => Object.keys(OPTS).filter((k) => OPT_SECTION[k] === section).map((k) => ({ key: k, label: `editor.t3.opt.${k}`, type: "bool", section, help: OPT_HELP.has(k) ? `editor.t3.opt.${k}_help` : void 0 })), t3System = {
  id: 1,
  idLen: 4,
  defaultTx: !0,
  newFields: newT3System,
  decode: decodeBlock2,
  encode: encodeBlock2,
  // the header's flag bit 0: the system authenticates
  needsKeyField: "authenticates",
  identity: (s) => `${["tiny", "small", "large", "huge"][s.model]} \xB7 NET ${s.net} \xB7 ${s.category.toUpperCase()}`,
  // The system form's sections, in order (the editor adds its own fields to identity, radio, fallback and sharing)
  sections: [
    { id: "identity", intro: "editor.t3.intro.identity" },
    { id: "radio" },
    { id: "calls" },
    { id: "fallback" },
    { id: "roaming", advanced: !0 },
    { id: "commands", intro: "editor.t3.intro.commands", advanced: !0 },
    { id: "plan", intro: "editor.t3.intro.plan", advanced: !0 },
    { id: "sharing" }
  ],
  fields: () => [
    { key: "model", label: "editor.t3.model", type: "select", options: () => [0, 1, 2, 3].map((n) => [n, `editor.t3.model${n}`]), section: "identity", help: "editor.t3.model_help" },
    { key: "net", label: "editor.t3.net", type: "int", min: 0, max: (s) => netMax(s.model), section: "identity", help: "editor.t3.net_help" },
    { key: "category", label: "editor.t3.category", type: "select", options: () => [["a", "A"], ["b", "B"]], section: "identity", help: "editor.t3.category_help" },
    { key: "colorCode", label: "editor.t3.color_code", type: "select", options: () => [...Array(16).keys()].map((n) => [n, String(n)]), section: "identity", help: "editor.t3.color_code_help" },
    ...optionFields("identity"),
    ...optionFields("radio"),
    { key: "powerSave", label: "editor.t3.power_save", type: "select", options: () => [...Array(8).keys()].map((n) => [n, n ? `1:${2 ** n}` : "editor.general.off"]), section: "radio", help: "editor.t3.power_save_help" },
    ...optionFields("calls"),
    { key: "sites", label: "editor.t3.sites", help: "editor.t3.sites_help", type: "list", min: 0, max: (s) => siteMax(s.model), count: T3_SITES, section: "roaming" },
    ...optionFields("roaming"),
    { key: "leaveDbm", label: "editor.t3.leave_dbm", help: "editor.t3.leave_dbm_help", ...range(-128, 127), section: "roaming" },
    { key: "fallbackHold", label: "editor.t3.fallback_hold", help: "editor.t3.fallback_hold_help", ...range(0, 255), section: "fallback" },
    ...optionFields("commands"),
    { key: "planBaseHz", label: "editor.t3.plan_base", type: "freq", zero: !0, section: "plan", help: "editor.t3.plan_base_help" },
    { key: "planFirstLcn", label: "editor.t3.plan_first", ...range(0, T3_LCN), section: "plan" },
    { key: "planSep", label: "editor.t3.plan_sep", type: "select", options: () => [5, 6.25, 10, 12.5, 15, 20, 25, 30].map((k, i) => [i, `${k} kHz`]), section: "plan" },
    { key: "planSplitHz", label: "editor.t3.plan_split", type: "freq", zero: !0, section: "plan" },
    { key: "planTxLow", label: "editor.t3.plan_tx_low", type: "bool", section: "plan" },
    { key: "planNoLearn", label: "editor.t3.plan_no_learn", type: "bool", section: "plan", help: "editor.t3.plan_no_learn_help" }
  ],
  classes: [
    {
      cls: 0,
      name: "channels",
      group: !1,
      control: !0,
      newEntry: () => ({ control: !0, chan: 1, rxHz: 0, txHz: 0, cc: null }),
      decode: (body) => ({ cc: u8(body, 10) === 255 || body.length < 11 ? null : u8(body, 10) & 15 }),
      encode: (e, body) => {
        let v = grow(body, 11);
        return v[10] = e.cc == null ? 255 : e.cc & 15, v;
      },
      fields: [
        { key: "control", label: "editor.modes.control", type: "bool" },
        { key: "chan", label: "editor.t3.lcn", type: "int", min: 1, max: T3_LCN },
        { key: "rxHz", label: "editor.col.rx", type: "freq" },
        { key: "txHz", label: "editor.col.tx", type: "freq" },
        { key: "cc", label: "editor.col.cc", type: "select", options: () => [[null, "editor.t3.cc_system"], ...[...Array(16).keys()].map((n) => [n, String(n)])] }
      ]
    }
  ],
  secret: {
    decode: decodeSecret,
    encode: encodeSecret,
    fields: [
      { key: "key", label: "editor.t3.key", type: "hexbytes", bytes: 16, help: "editor.t3.key_help" },
      { key: "psn", label: "editor.t3.psn", type: "int", min: 0, max: 16777215, help: "editor.t3.psn_help" }
    ],
    valid: (k) => validKey(k.key) && Number.isInteger(k.psn) && k.psn >= 0 && k.psn <= 16777215,
    empty: () => ({ key: "", psn: 0 })
  },
  // the records of the type's own family (keys 0x0800 and 0x0900 + n: the poll setting and the supplementary data),
  // kept as stored and removed with the system
  ownedKeys: (n) => [2048 + n, 2304 + n],
  validate(s, f, chans, problem) {
    Number.isInteger(f.net) && f.net >= 0 && f.net <= netMax(f.model) || problem.err("net", "t3_net_range", { max: netMax(f.model) }), f.sites.length > T3_SITES && problem.err("sites", "too_many", { max: T3_SITES, count: f.sites.length }), f.sites.some((x) => !Number.isInteger(x) || x < 0 || x > siteMax(f.model)) && problem.err("sites", "range", { min: 0, max: siteMax(f.model) }), chans.filter((c) => c.control).length > T3_CTRL && problem.warn("entries", "t3_ctrl_extra", { max: T3_CTRL }), s.ownId > ID_MAX && problem.err("ownId", "range", { min: 0, max: ID_MAX });
  }
}, t3Kind = {
  id: 1,
  systemType: 1,
  contacts: !0,
  // the talk target is the record's contact, the groups followed its RX group list
  ownFreqs: !1,
  // the record holds the system's first control channel
  defaultTx: !0,
  // a site grants every transmission
  recordFields: ["contact", "rxList", "acceptBadCrc"],
  fallback: !0,
  flags: { noFallback: 16 },
  newParams: () => ({}),
  decode: () => ({}),
  encode: (p, prev) => prev ?? new Uint8Array(0),
  fields: () => []
};

// codeplug/mode_p25.js
var NAC_DEFAULT = 659, NAC_ANY = 3966, NAC_REPEAT_ANY = 3967, NAC_SET = 32768, UNIT_MAX = 16777214, UNIT_WARN = 9999999, WACN_ANY = 16777215, SYSID_ANY = 65535, P25_UNKNOWN = 255, nacField = (f, dflt) => f & NAC_SET && !(f & 28672) ? f & 4095 : dflt, nacOut = (v, dflt) => v === dflt ? 0 : NAC_SET | v & 4095;
function tgRange(c, problem) {
  let tg = c.contact && typeof c.contact == "object" ? c.contact : null;
  tg && tg.type === "group" && tg.id > 65535 && problem.warn("contact", "p25_tg_range");
}
function decodeConv(b) {
  let sq = u8(b, 0) & 3, rx = nacField(u16(b, 1), NAC_DEFAULT);
  rx === NAC_REPEAT_ANY && (rx = NAC_DEFAULT);
  let txDflt = rx === NAC_ANY ? NAC_DEFAULT : rx, tx = nacField(u16(b, 3), txDflt);
  (tx === NAC_ANY || tx === NAC_REPEAT_ANY) && (tx = txDflt);
  let enc = (u8(b, 5) & 1) !== 0, des = enc && (u8(b, 5) & 2) !== 0;
  return {
    squelch: sq === 1 ? 1 : 0,
    rxNac: rx,
    txNac: tx,
    aes: enc && !des,
    keyId: enc ? u16(b, 6) : 0,
    ...des ? { des } : {}
  };
}
function encodeConv(p, prev = null) {
  let v = grow(prev, 8);
  return v[0] = v[0] & -4 | (p.squelch === 1 ? 1 : 0), put16(v, 1, nacOut(p.rxNac, NAC_DEFAULT)), put16(v, 3, nacOut(p.txNac, p.rxNac === NAC_ANY ? NAC_DEFAULT : p.rxNac)), v[5] = v[5] & -4 | (p.des ? 3 : p.aes ? 1 : 0), put16(v, 6, p.aes || p.des ? p.keyId & 65535 : 0), v;
}
function decodeUnit(b) {
  let id = b && b.length >= 4 ? u32(b, 0) : 0;
  return { unitId: id >= 1 && id <= UNIT_MAX ? id : 0 };
}
var nacText = (v) => v.toString(16).toUpperCase().padStart(3, "0"), nacFieldDef = (key, label) => ({ key, label, type: "hex", min: 0, max: 4095, digits: 3, format: nacText }), p25Kind = {
  id: 2,
  feature: "P25",
  systemType: null,
  contacts: !0,
  ownFreqs: !0,
  defaultTx: !0,
  recordFields: ["contact", "rxList", "dmrId", "dmo"],
  flags: {},
  newParams: () => ({ squelch: 0, rxNac: NAC_DEFAULT, txNac: NAC_DEFAULT, aes: !1, keyId: 0 }),
  decode: decodeConv,
  encode: encodeConv,
  fields: () => [
    { key: "squelch", label: "editor.p25.squelch", type: "select", options: () => [[0, "editor.p25.squelch0"], [1, "editor.p25.squelch1"]] },
    // blank: the default NAC; the TX NAC's, the RX NAC
    { ...nacFieldDef("rxNac", "editor.p25.rx_nac"), blank: NAC_DEFAULT, help: "editor.p25.nac_any" },
    { ...nacFieldDef("txNac", "editor.p25.tx_nac"), blank: (p) => p.rxNac === NAC_ANY ? NAC_DEFAULT : p.rxNac },
    {
      key: "aes",
      label: "editor.p25.encryption",
      type: "bool",
      help: "editor.p25.aes_help",
      ciphers: [["aes", "p25"], ["des", "p25des"]]
    },
    { key: "keyId", label: "editor.p25.key_id", type: "hex", min: 0, max: 65535, digits: 4, format: (v) => v.toString(16).toUpperCase().padStart(4, "0") }
  ],
  validate(c, p, problem) {
    tgRange(c, problem), p.rxNac === NAC_REPEAT_ANY && problem.err("rxNac", "p25_nac_repeat"), (p.txNac === NAC_ANY || p.txNac === NAC_REPEAT_ANY) && problem.err("txNac", "p25_nac_any_tx");
  },
  settings: {
    key: "p25",
    decode: decodeUnit,
    encode: (s, prev) => {
      if (!s.unitId) return null;
      let v = grow(prev, 4);
      return put32(v, 0, s.unitId), v;
    },
    fields: [{ key: "unitId", label: "editor.p25.unit_id", type: "int", min: 0, max: UNIT_MAX, blank: 0, help: "editor.p25.unit_id_help" }],
    validate(s, problem) {
      s.unitId > UNIT_WARN && problem.warn("unitId", "p25_unit_long", { max: UNIT_WARN });
    }
  }
};
function decodeTsys(b) {
  let w = b && b.length >= 3 ? u24(b, 0) : 0, s = u16(b, 3);
  return {
    wacn: w === WACN_ANY ? null : w & 1048575,
    sysid: s === SYSID_ANY ? null : s & 4095,
    ccNac: (() => {
      let n = nacField(u16(b, 5), NAC_ANY);
      return n === NAC_ANY ? null : n;
    })(),
    skipEnc: (u8(b, 7) & 1) !== 0,
    planOnly: (u8(b, 7) & 2) !== 0,
    noReg: (u8(b, 7) & 4) !== 0,
    holdS: u8(b, 8),
    roamDbm: s8(b, 9)
  };
}
function encodeTsys(s, prev = null) {
  let v = grow(prev, 10);
  return put24(v, 0, s.wacn == null ? WACN_ANY : s.wacn & 1048575), put16(v, 3, s.sysid == null ? SYSID_ANY : s.sysid & 4095), put16(v, 5, s.ccNac == null ? 0 : NAC_SET | s.ccNac & 4095), v[7] = v[7] & -8 | (s.skipEnc ? 1 : 0) | (s.planOnly ? 2 : 0) | (s.noReg ? 4 : 0), v[8] = s.holdS & 255, v[9] = s.roamDbm & 255, v;
}
var optHex = (key, label, max, digits) => ({ key, label, type: "hex", min: 0, max, digits, any: !0, format: (v) => v.toString(16).toUpperCase().padStart(digits, "0") }), byteOrUnknown = (key, label) => ({ key, label, type: "int", min: 0, max: 254, any: !0 }), p25System = {
  id: 3,
  feature: "P25_TRUNK",
  idLen: 5,
  defaultTx: !1,
  // a new system is listen only until the user turns transmit on
  newFields: () => ({ wacn: null, sysid: null, ccNac: null, skipEnc: !1, planOnly: !1, noReg: !1, holdS: 0, roamDbm: 0 }),
  decode: decodeTsys,
  encode: encodeTsys,
  identity: (s) => `WACN ${s.wacn == null ? "*" : s.wacn.toString(16).toUpperCase()} \xB7 SYS ${s.sysid == null ? "*" : s.sysid.toString(16).toUpperCase()}`,
  sections: [
    { id: "identity", intro: "editor.p25.intro.identity" },
    { id: "radio" },
    { id: "calls" },
    { id: "fallback" },
    { id: "roaming", advanced: !0 },
    { id: "sharing" }
  ],
  // the fallback channel is stored, not used yet (p25-trunking.md)
  fallbackHelp: "editor.p25.fallback_help",
  // a third transmit choice in the system form: transmit without registering (the field set while the radio transmits)
  noRegField: "noReg",
  fields: () => [
    { ...optHex("wacn", "editor.p25.wacn", 1048575, 5), help: "editor.p25.wacn_help", section: "identity" },
    { ...optHex("sysid", "editor.p25.sysid", 4095, 3), help: "editor.p25.any_help", section: "identity" },
    { ...optHex("ccNac", "editor.p25.cc_nac", 4095, 3), help: "editor.p25.any_help", section: "identity" },
    { key: "skipEnc", label: "editor.p25.skip_enc", type: "bool", section: "calls", help: "editor.p25.skip_enc_help" },
    { key: "holdS", label: "editor.p25.hold", type: "int", min: 0, max: 255, section: "calls", help: "editor.p25.hold_help" },
    { key: "planOnly", label: "editor.p25.plan_only", type: "bool", section: "roaming", help: "editor.p25.plan_only_help" },
    { key: "roamDbm", label: "editor.p25.roam_dbm", type: "int", min: -128, max: 127, section: "roaming", help: "editor.p25.roam_dbm_help" }
  ],
  classes: [
    {
      cls: 1,
      name: "sites",
      group: !0,
      groupLabel: "editor.p25.site_no",
      groupMax: 254,
      newEntry: (list) => ({ group: Math.min(254, list.reduce((n, e) => Math.max(n, e.group + 1), 0)), rfss: null, site: null }),
      decode: (body) => ({ rfss: u8(body, 0) === P25_UNKNOWN || !body.length ? null : body[0], site: u8(body, 1) === P25_UNKNOWN || body.length < 2 ? null : body[1] }),
      encode: (e, body) => {
        let v = grow(body, 2);
        return v[0] = e.rfss ?? P25_UNKNOWN, v[1] = e.site ?? P25_UNKNOWN, v;
      },
      fields: [{ ...byteOrUnknown("rfss", "editor.p25.rfss"), help: "editor.p25.unknown_help" }, { ...byteOrUnknown("site", "editor.p25.site"), help: "editor.p25.unknown_help" }]
    },
    {
      cls: 0,
      name: "control",
      group: !0,
      groupLabel: "editor.p25.site_no",
      groupMax: 254,
      control: !0,
      newEntry: (list) => ({ group: list[list.length - 1]?.group ?? 0, control: !0, iden: 0, chanNo: 0, rxHz: 0, txHz: 0 }),
      decode: (body) => ({ iden: u16(body, 0) >> 12, chanNo: u16(body, 0) & 4095 }),
      encode: (e, body) => {
        let v = grow(body, 10);
        return put16(v, 0, (e.iden & 15) << 12 | e.chanNo & 4095), v;
      },
      fields: [
        { key: "rxHz", label: "editor.col.rx", type: "freq" },
        { key: "txHz", label: "editor.col.tx", type: "freq", zero: !0 },
        { key: "iden", label: "editor.p25.iden", type: "int", min: 0, max: 15 },
        { key: "chanNo", label: "editor.p25.chan_no", type: "int", min: 0, max: 4095 }
      ]
    },
    {
      cls: 2,
      name: "plan",
      group: !0,
      groupLabel: "editor.p25.iden",
      groupMax: 15,
      newEntry: (list) => ({ group: Math.min(15, list.reduce((n, e) => Math.max(n, e.group + 1), 0)), baseHz: 0, spacingHz: 12500, txOffsetHz: 0, bwHz: 12500, tdma: !1, slots: 2 }),
      decode: (b) => ({
        baseHz: u32(b, 0),
        spacingHz: u32(b, 4),
        txOffsetHz: u32(b, 8) | 0,
        bwHz: u32(b, 12),
        tdma: u8(b, 16) === 1,
        slots: u8(b, 16) === 1 && u8(b, 17) || 2
      }),
      encode: (e, body) => {
        let v = grow(body, 18);
        return put32(v, 0, e.baseHz), put32(v, 4, e.spacingHz), put32(v, 8, e.txOffsetHz >>> 0), put32(v, 12, e.bwHz), v[16] = e.tdma ? 1 : 0, v[17] = e.tdma ? e.slots & 255 : 0, v;
      },
      fields: [
        { key: "baseHz", label: "editor.p25.base", type: "freq" },
        { key: "spacingHz", label: "editor.p25.spacing", type: "int", min: 1, max: 1e6 },
        { key: "txOffsetHz", label: "editor.p25.tx_offset", type: "int", min: -2147483648, max: 2147483647 },
        { key: "bwHz", label: "editor.p25.bw", type: "int", min: 0, max: 1e6 },
        { key: "tdma", label: "editor.p25.tdma", type: "bool" },
        { key: "slots", label: "editor.p25.slots", type: "int", min: 1, max: 8 }
      ]
    }
  ],
  secret: null,
  ownedKeys: () => [],
  validate(s, f, entries, problem) {
    let sites = entries.filter((e) => e.cls === 1), groups = new Set(sites.map((e) => e.group));
    groups.size !== sites.length && problem.err("entries", "p25_site_twice");
    let plan = entries.filter((e) => e.cls === 2);
    new Set(plan.map((e) => e.group)).size !== plan.length && problem.err("entries", "p25_iden_twice");
    for (let e of entries.filter((x) => x.cls === 0 && x.control))
      sites.length && !groups.has(e.group) && problem.warn("entries", "p25_ctl_no_site", { site: e.group });
  }
}, p25TrunkKind = {
  id: 3,
  rxKeyOnly: !0,
  feature: "P25_TRUNK",
  systemType: 3,
  contacts: !0,
  ownFreqs: !1,
  defaultTx: !1,
  fallback: !0,
  recordFields: ["contact", "rxList"],
  flags: { noFallback: 16 },
  newParams: () => ({ followAll: !1, aes: !1, des: !1, keyId: 0 }),
  decode: (b) => {
    let flags = u8(b, 0), hasKey = (flags & 2) !== 0, des = hasKey && (flags & 4) !== 0;
    return { followAll: (flags & 1) !== 0, aes: hasKey && !des, des, keyId: hasKey ? u16(b, 1) : 0 };
  },
  encode: (p, prev) => {
    let keyed = p.aes || p.des, v = grow(prev, keyed ? 3 : 1);
    return v[0] = v[0] & -8 | (p.followAll ? 1 : 0) | (p.des ? 6 : p.aes ? 2 : 0), keyed ? put16(v, 1, p.keyId & 65535) : u8(prev, 0) & 2 && v.length >= 3 && put16(v, 1, 0), v;
  },
  fields: () => [
    { key: "followAll", label: "editor.p25.follow_all", type: "bool" },
    {
      key: "aes",
      label: "editor.p25.encryption",
      type: "bool",
      help: "editor.p25.trunk_rx_key_help",
      ciphers: [["aes", "p25"], ["des", "p25des"]],
      rxOnly: !0
    }
  ],
  validate: (c, p, problem) => tgRange(c, problem)
};

// codeplug/mode_nxdn.js
var RAN_MAX = 63, TX_RAN_SET = 128, TX_RAN_DEFAULT = 1, RATE_4800 = 4, UNIT_MAX2 = 65519;
var SCRAMBLER_ALG = 1, SCRAMBLER_KIND = 8, SCRAMBLER_MARK = 2, SCRAMBLER_SEED_MAX = 32767, txDefault = (rx) => rx !== 0 ? rx : TX_RAN_DEFAULT;
function targetRange(c, problem) {
  let t = c.contact && typeof c.contact == "object" ? c.contact : null;
  t && t.type === "group" && t.id > 65535 && problem.warn("contact", "nxdn_group_range"), t && t.type === "private" && t.id > UNIT_MAX2 && problem.warn("contact", "nxdn_unit_range", { max: UNIT_MAX2 });
}
function decodeConv2(b) {
  let f = u8(b, 0), rx = u8(b, 1);
  rx > RAN_MAX && (rx = 0);
  let t = u8(b, 2);
  return {
    rate9600: (f & RATE_4800) === 0,
    squelch: (f & 3) === 1 ? 1 : 0,
    rxRan: rx,
    txRan: (t & 192) === TX_RAN_SET ? t & RAN_MAX : txDefault(rx),
    // AES-256 (docs/spec/air-encryption.md): byte 3 bit 0 and the key id (6 bits) in byte 4; shorter blocks are clear
    aes: (u8(b, 3) & 1) !== 0,
    keyId: u8(b, 3) & 1 ? u8(b, 4) & 63 : 0
  };
}
function encodeConv2(p, prev = null) {
  let v = grow(prev, 5), rx = p.rxRan >= 0 && p.rxRan <= RAN_MAX ? p.rxRan : 0;
  return v[0] = v[0] & -8 | (p.squelch === 1 ? 1 : 0) | (p.rate9600 ? 0 : RATE_4800), v[1] = rx, v[2] = p.txRan === txDefault(rx) ? 0 : TX_RAN_SET | p.txRan & RAN_MAX, v[3] = v[3] & -2 | (p.aes ? 1 : 0), v[4] = p.aes ? p.keyId & 63 : 0, v;
}
function decodeUnit2(b) {
  let id = b && b.length >= 2 ? u16(b, 0) : 0;
  return { unitId: id >= 1 && id <= UNIT_MAX2 ? id : 0 };
}
var ranField = (key, label, extra) => ({ key, label, type: "int", min: 0, max: RAN_MAX, ...extra }), nxdnKind = {
  id: 4,
  feature: "NXDN",
  systemType: null,
  contacts: !0,
  ownFreqs: !0,
  defaultTx: !0,
  recordFields: ["contact", "dmrId"],
  flags: {},
  newParams: () => ({ rate9600: !0, squelch: 0, rxRan: 0, txRan: TX_RAN_DEFAULT, aes: !1, keyId: 0 }),
  decode: decodeConv2,
  encode: encodeConv2,
  fields: () => [
    { key: "rate9600", label: "editor.nxdn.rate", type: "select", options: () => [[!0, "editor.nxdn.rate9600"], [!1, "editor.nxdn.rate4800"]] },
    { key: "squelch", label: "editor.nxdn.squelch", type: "select", options: () => [[0, "editor.nxdn.squelch0"], [1, "editor.nxdn.squelch1"]] },
    ranField("rxRan", "editor.nxdn.rx_ran", { help: "editor.nxdn.ran_any" }),
    // blank: the RX RAN, RAN 1 when that is every RAN
    ranField("txRan", "editor.nxdn.tx_ran", { blank: (p) => txDefault(p.rxRan) }),
    { key: "aes", label: "editor.nxdn.aes", type: "bool", help: "editor.nxdn.aes_help" },
    { key: "keyId", label: "editor.nxdn.key_id", type: "int", min: 0, max: 63 }
  ],
  validate(c, p, problem) {
    targetRange(c, problem), c.dmrId > UNIT_MAX2 && problem.warn("dmrId", "nxdn_unit_range", { max: UNIT_MAX2 });
  },
  settings: {
    key: "nxdn",
    decode: decodeUnit2,
    encode: (s, prev) => {
      if (!s.unitId) return null;
      let v = grow(prev, 2);
      return put16(v, 0, s.unitId), v;
    },
    fields: [{ key: "unitId", label: "editor.nxdn.unit_id", type: "int", min: 0, max: UNIT_MAX2, blank: 0, help: "editor.nxdn.unit_id_help" }],
    validate() {
    }
  }
}, nxdnScramblerKind = {
  ...nxdnKind,
  id: SCRAMBLER_KIND,
  feature: "NXDN_SCRAMBLER",
  settings: null,
  requiredKeyAlg: SCRAMBLER_ALG,
  newParams: () => ({ rate9600: !0, squelch: 0, rxRan: 0, txRan: TX_RAN_DEFAULT, keyId: null }),
  decode(b) {
    let { rate9600, squelch, rxRan, txRan } = decodeConv2(b), trunk = (u8(b, 5) & 1) !== 0, keyId = b?.length >= 5 && b[3] === SCRAMBLER_MARK && b[4] <= 63 && !trunk ? b[4] : null;
    return { rate9600, squelch, rxRan, txRan, keyId };
  },
  encode(p, prev = null) {
    let v = encodeConv2(p, prev), keyOk = Number.isInteger(p.keyId) && p.keyId >= 0 && p.keyId <= 63;
    return v[3] = keyOk ? SCRAMBLER_MARK : 0, v[4] = keyOk ? p.keyId : 0, v.length > 5 && (v[5] &= -4), v;
  },
  fields: () => nxdnKind.fields().filter((f) => ["rate9600", "squelch", "rxRan", "txRan", "keyId"].includes(f.key))
};

// codeplug/mode_am.js
var amKind = {
  id: 5,
  feature: "AM_RX",
  systemType: null,
  contacts: !1,
  ownFreqs: !0,
  defaultTx: !1,
  recordFields: [],
  flags: {},
  newParams: () => ({}),
  decode: () => ({}),
  encode: (p, prev = null) => grow(prev, 0),
  fields: () => [],
  validate() {
  }
};

// codeplug/mode_ysf.js
var DGID_MAX = 127, TX_DGID_SET = 128, DT_MASK = 3, NARROW = 4, EXPLICIT_DEV = 8, DT_VD1 = 0, DT_DATA_FR = 1, DT_VD2 = 2, DT_VW = 3, CALLSIGN_LEN = 10, DEST_ALL = "ALL";
function unpackCall(b, off) {
  let s = "";
  for (let i = 0; i < CALLSIGN_LEN; i++) {
    let c = u8(b, off + i);
    s += c >= 32 && c <= 126 ? String.fromCharCode(c) : " ";
  }
  return s.replace(/ +$/, "");
}
function packCall(v, off, s) {
  for (let i = 0; i < CALLSIGN_LEN; i++) {
    let c = i < s.length ? s.charCodeAt(i) : 32;
    v[off + i] = c >= 32 && c <= 126 ? c : 32;
  }
}
function decodeConv3(b) {
  let f = u8(b, 0), rx = u8(b, 1);
  rx > DGID_MAX && (rx = 0);
  let t = u8(b, 2);
  return {
    dt: f & DT_MASK,
    narrow: (f & (NARROW | EXPLICIT_DEV)) === (NARROW | EXPLICIT_DEV),
    rxDgid: rx,
    txDgid: t & TX_DGID_SET ? t & DGID_MAX : rx,
    // a destination of all spaces or all zeros reads as ALL
    dest: unpackCall(b, 3) || DEST_ALL
  };
}
function encodeConv3(p, prev = null) {
  let v = grow(prev, 13), rx = p.rxDgid >= 0 && p.rxDgid <= DGID_MAX ? p.rxDgid : 0;
  return v[0] = v[0] & ~(DT_MASK | NARROW | EXPLICIT_DEV) | p.dt & DT_MASK | (p.narrow ? NARROW | EXPLICIT_DEV : 0), v[1] = rx, v[2] = p.txDgid === rx ? 0 : TX_DGID_SET | p.txDgid & DGID_MAX, packCall(v, 3, !p.dest || p.dest === DEST_ALL ? DEST_ALL : p.dest), v;
}
function decodeIdentity(b) {
  return { src: unpackCall(b, 0), down: unpackCall(b, 10), up: unpackCall(b, 20) };
}
function encodeIdentity(s, prev = null) {
  if (!s.src && !s.down && !s.up) return null;
  let v = grow(prev, 30);
  return packCall(v, 0, s.src ?? ""), packCall(v, 10, s.down ?? ""), packCall(v, 20, s.up ?? ""), v;
}
var dgidField = (key, label, extra) => ({ key, label, type: "int", min: 0, max: DGID_MAX, ...extra }), ysfKind = {
  id: 6,
  feature: "YSF",
  systemType: null,
  contacts: !1,
  ownFreqs: !0,
  defaultTx: !0,
  recordFields: [],
  flags: {},
  newParams: () => ({ dt: DT_VD1, narrow: !1, rxDgid: 0, txDgid: 0, dest: DEST_ALL }),
  decode: decodeConv3,
  encode: encodeConv3,
  fields: () => [
    { key: "dt", label: "editor.ysf.dt", type: "select", options: () => [[DT_VD1, "editor.ysf.dt_vd1"], [DT_DATA_FR, "editor.ysf.dt_data"], [DT_VD2, "editor.ysf.dt_dn"], [DT_VW, "editor.ysf.dt_vw"]] },
    { key: "narrow", label: "editor.ysf.dev", type: "select", options: () => [[!1, "editor.ysf.dev_wide"], [!0, "editor.ysf.dev_narrow"]] },
    dgidField("rxDgid", "editor.ysf.rx_dgid", { help: "editor.ysf.dgid_any" }),
    // blank: the RX DG-ID
    dgidField("txDgid", "editor.ysf.tx_dgid", { blank: (p) => p.rxDgid }),
    { key: "dest", label: "editor.ysf.dest", type: "text", blank: DEST_ALL, help: "editor.ysf.dest_help" }
  ],
  validate(c, p, problem) {
    p.dest && (p.dest.length > CALLSIGN_LEN || /[^ -~]/.test(p.dest)) && problem.warn("dest", "ysf_dest_chars");
  },
  settings: {
    key: "ysf",
    decode: decodeIdentity,
    encode: encodeIdentity,
    fields: [
      { key: "src", label: "editor.ysf.src", type: "text", help: "editor.ysf.src_help" },
      { key: "down", label: "editor.ysf.down", type: "text", help: "editor.ysf.down_help" },
      { key: "up", label: "editor.ysf.up", type: "text", help: "editor.ysf.up_help" }
    ],
    validate() {
    }
  }
};

// codeplug/mode_m17.js
var CAN_MAX = 15, CALLSIGN_LEN2 = 9, DEST_ALL2 = "ALL", ALPHABET = /^[A-Za-z0-9\-/. ]*$/;
function unpackCall2(b, off) {
  let s = "";
  for (let i = 0; i < CALLSIGN_LEN2; i++) {
    let c = u8(b, off + i);
    s += c >= 32 && c <= 126 ? String.fromCharCode(c) : " ";
  }
  return s.replace(/ +$/, "");
}
function packCall2(v, off, s) {
  let t = (s ?? "").toUpperCase();
  for (let i = 0; i < CALLSIGN_LEN2; i++) {
    let c = i < t.length ? t.charCodeAt(i) : 32;
    v[off + i] = c >= 32 && c <= 126 ? c : 32;
  }
}
function decodeConv4(b) {
  return { can: u8(b, 0) & CAN_MAX, dest: unpackCall2(b, 1) || DEST_ALL2 };
}
function encodeConv4(p, prev = null) {
  let v = grow(prev, 1 + CALLSIGN_LEN2);
  return v[0] = v[0] & ~CAN_MAX | p.can & CAN_MAX, packCall2(v, 1, p.dest ? p.dest : DEST_ALL2), v;
}
function decodeIdentity2(b) {
  return { src: unpackCall2(b, 0) };
}
function encodeIdentity2(s, prev = null) {
  if (!s.src) return null;
  let v = grow(prev, CALLSIGN_LEN2);
  return packCall2(v, 0, s.src), v;
}
var callOk = (s) => !s || s.length <= CALLSIGN_LEN2 && ALPHABET.test(s), m17Kind = {
  id: 7,
  feature: "M17",
  systemType: null,
  contacts: !1,
  ownFreqs: !0,
  defaultTx: !0,
  recordFields: [],
  flags: {},
  newParams: () => ({ can: 0, dest: DEST_ALL2 }),
  decode: decodeConv4,
  encode: encodeConv4,
  fields: () => [
    { key: "can", label: "editor.m17.can", type: "int", min: 0, max: CAN_MAX, help: "editor.m17.can_help" },
    { key: "dest", label: "editor.m17.dest", type: "text", blank: DEST_ALL2, help: "editor.m17.dest_help" }
  ],
  validate(c, p, problem) {
    callOk(p.dest) || problem.warn("dest", "m17_call_chars");
  },
  settings: {
    key: "m17",
    decode: decodeIdentity2,
    encode: encodeIdentity2,
    fields: [{ key: "src", label: "editor.m17.src", type: "text", help: "editor.m17.src_help" }],
    validate(s, problem) {
      callOk(s.src) || problem.warn("src", "m17_call_chars");
    }
  }
};

// codeplug/mode_dstar.js
var CALL_LEN = 8, KEYS2 = ["ur", "rpt1", "rpt2"];
function readCall(b, i) {
  let from = i * CALL_LEN;
  return !b || b.length < from + CALL_LEN ? "" : String.fromCharCode(...b.subarray(from, from + CALL_LEN)).trimEnd();
}
function routeCall(key, raw) {
  let call = (raw ?? "").trim().toUpperCase();
  return key === "ur" ? /^[EIU]$/.test(call) ? call.padStart(CALL_LEN) : call : call.replace(/^([A-Z0-9]{1,6}) +([A-Z])$/, (_, base, module) => base.padEnd(7) + module);
}
function dstarCallValid(key, raw) {
  if (key === "ur") return /^[A-Za-z0-9/ ]{0,8}$/.test(raw ?? "");
  let value = routeCall(key, raw);
  return !value || value.length === CALL_LEN && /^[A-Z0-9]+ *[A-Z]$/.test(value);
}
var dstarKind = {
  id: 9,
  feature: "DSTAR",
  systemType: null,
  contacts: !1,
  ownFreqs: !0,
  defaultTx: !0,
  recordFields: [],
  flags: {},
  newParams: () => ({ ur: "", rpt1: "", rpt2: "" }),
  decode: (b) => Object.fromEntries(KEYS2.map((key, i) => [key, readCall(b, i)])),
  encode(params, prev = null) {
    let calls = KEYS2.map((key) => routeCall(key, params[key]));
    if (!prev?.length && !calls.some(Boolean)) return grow(prev, 0);
    let v = grow(prev, KEYS2.length * CALL_LEN);
    return calls.forEach((call, i) => {
      for (let j = 0; j < CALL_LEN; j++) v[i * CALL_LEN + j] = call.charCodeAt(j) || 32;
    }), v;
  },
  fields: () => [
    { key: "ur", label: "URCALL", type: "text", help: "editor.dstar.ur_help" },
    { key: "rpt1", label: "RPT1", type: "text", help: "editor.dstar.rpt1_help" },
    { key: "rpt2", label: "RPT2", type: "text", help: "editor.dstar.rpt2_help" }
  ],
  validate(c, p, problem) {
    dstarCallValid("ur", p.ur) || problem.err("ur", "dstar_ur_chars");
    let rpt1 = p.rpt1?.trim(), rpt2 = p.rpt2?.trim();
    !!rpt1 != !!rpt2 && problem.err(rpt1 ? "rpt2" : "rpt1", "dstar_route_pair");
    for (let [key, value] of [["rpt1", rpt1], ["rpt2", rpt2]])
      dstarCallValid(key, value) || problem.err(key, "dstar_rpt_format");
  }
};

// codeplug/modes.js
var KINDS = [
  { id: 11, token: "AUTO", short: "AUTO", feature: "AUTO_DIGITAL", module: { ...amKind, id: 11, feature: "AUTO_DIGITAL" } },
  { id: 1, token: "DMR_TRUNK", short: "T3", feature: "DMR_TRUNK", module: t3Kind },
  { id: 2, token: "P25", short: "P25", feature: "P25", module: p25Kind },
  { id: 3, token: "P25_TRUNK", short: "P25T", feature: "P25_TRUNK", module: p25TrunkKind },
  { id: 4, token: "NXDN", short: "NXDN", feature: "NXDN", module: nxdnKind },
  { id: 5, token: "AM", short: "AM", feature: "AM_RX", module: amKind },
  { id: 6, token: "YSF", short: "YSF", feature: "YSF", module: ysfKind },
  { id: 7, token: "M17", short: "M17", feature: "M17", module: m17Kind },
  { id: 8, token: "NXDN_SCRAMBLER", short: "NXDN-S", feature: "NXDN_SCRAMBLER", module: nxdnScramblerKind },
  { id: 9, token: "DSTAR", short: "D-STAR", feature: "DSTAR", module: dstarKind }
], SYSTEM_TYPES = [
  { id: 11, token: "AUTO", short: "AUTO", feature: "AUTO_DIGITAL", module: { ...amKind, id: 11, feature: "AUTO_DIGITAL" } },
  { id: 1, token: "DMR_TRUNK", short: "T3", feature: "DMR_TRUNK", module: t3System },
  { id: 3, token: "P25_TRUNK", short: "P25T", feature: "P25_TRUNK", module: p25System }
], kindRow = (id) => KINDS.find((k) => k.id === id) ?? null, typeRow = (id) => SYSTEM_TYPES.find((k) => k.id === id) ?? null;

// codeplug/channelmodes.js
var MODE_KEY = { system: 256, entry: 512, secret: 768, tag: 1024, setting: 2560 }, MODE_LIMITS = { systems: 255, entries: 256, tags: 1024, name: 16 }, TAG = { tx: 1, baseOwn: 2, fallback: 4, reserved: 8 }, SYS = { needsKey: 1, tx: 2 };
var TAG_HDR = 5, TAG_FB = 4, SYS_HDR = 28, ENTRY_HDR = 4, inFamily = (key, base, count) => key >= base && key < base + count, find = (list, n) => list.find((x) => x.number === n) || n;
function decodeTag(v) {
  if (!v || v.length < TAG_HDR || v[0] === 0 || v[0] === 255) return null;
  let fb = (v[4] & TAG.fallback) !== 0;
  return fb && v.length < TAG_HDR + TAG_FB ? null : { kind: v[0], system: v[1], check: u16(v, 2), flags: v[4], fbChan: fb ? u16(v, 5) : 0, fbCheck: fb ? u16(v, 7) : 0, params: v.subarray(fb ? TAG_HDR + TAG_FB : TAG_HDR) };
}
function encodeTag(t) {
  let at = t.flags & TAG.fallback ? TAG_HDR + TAG_FB : TAG_HDR, v = new Uint8Array(at + t.params.length);
  return v[0] = t.kind, v[1] = t.system, put16(v, 2, t.check), v[4] = t.flags, at > TAG_HDR && (put16(v, 5, t.fbChan), put16(v, 7, t.fbCheck)), v.set(t.params, at), v;
}
var tagLive = (t, rec) => !!t && !!rec && t.check === nameCheck(rec.name) && ((t.flags & TAG.baseOwn) !== 0 || rec.mode === "dmr" && rec.rxOnly);
function decodeSystemRecord(v) {
  return !v || v.length < SYS_HDR || v[0] === 0 || v[0] === 255 ? null : { type: v[0], flags: v[1], sharing: v[2], idLen: v[3], ownId: u32(v, 4), fbChan: u16(v, 8), fbCheck: u16(v, 10), name: getName(v, 12, 16), block: v.subarray(SYS_HDR) };
}
function decodeEntryRecord(v) {
  return !v || v.length < ENTRY_HDR ? null : { system: v[0], cls: v[1], group: v[2], flags: v[3], body: v.subarray(ENTRY_HDR) };
}
function fallbackRef(m, n, check) {
  if (!n) return null;
  let c = m.channels.find((x) => x.number === n);
  return c && nameCheck(c.name) === check ? c : n;
}
function decodeEntry(s, e, raw) {
  let cls = typeRow(s.type)?.module.classes.find((x) => x.cls === e.cls), out = { cls: e.cls, group: e.group, control: (e.flags & 1) !== 0, flags: e.flags & -2 };
  return e.cls === 0 && Object.assign(out, { chan: u16(e.body, 0), rxHz: u32(e.body, 2), txHz: u32(e.body, 6) }), cls && Object.assign(out, cls.decode(e.body)), out.raw = raw, out;
}
var entryFields = (e) => {
  let { raw, ...rest } = e;
  return rest;
};
function decodeModes(m, b) {
  let area = decodeArea(b), entries = area.state === "valid" ? dedupe(area.entries) : [];
  m.systems = [], m.orphanEntries = [], m.modeSettings = {}, m.keyring = entries.filter((e) => inFamily(e.key, KEY_BASE, KEY_MAX)).map((e) => decodeKey(e.key, e.value)).filter(Boolean);
  for (let n = 0; n < MODE_LIMITS.systems; n++) {
    let raw = getValue(entries, MODE_KEY.system + n), h = decodeSystemRecord(raw);
    if (!h) continue;
    let mod = typeRow(h.type)?.module, sec = getValue(entries, MODE_KEY.secret + n);
    m.systems.push({
      number: n + 1,
      type: h.type,
      name: h.name,
      sharing: h.sharing,
      ownId: h.ownId,
      tx: (h.flags & SYS.tx) !== 0,
      needsKey: (h.flags & SYS.needsKey) !== 0,
      flagsRaw: h.flags,
      fallback: null,
      fbChan: h.fbChan,
      fbCheck: h.fbCheck,
      fields: mod ? mod.decode(h.block) : null,
      entries: [],
      secret: sec ? mod?.secret?.decode(sec) ?? { raw: sec } : null,
      raw
    });
  }
  let fam = entries.filter((e) => inFamily(e.key, MODE_KEY.entry, MODE_LIMITS.entries)).sort((a, b2) => a.key - b2.key);
  for (let { value } of fam) {
    let e = decodeEntryRecord(value), s = e && m.systems.find((x) => x.number === e.system + 1);
    s ? s.entries.push(decodeEntry(s, e, value)) : m.orphanEntries.push(value);
  }
  for (let c of m.channels) {
    c.kind = 0;
    let raw = getValue(entries, MODE_KEY.tag + c.number - 1), t = decodeTag(raw);
    if (!tagLive(t, c)) continue;
    let mod = kindRow(t.kind)?.module;
    Object.assign(c, {
      kind: t.kind,
      system: t.system === 255 ? null : find(m.systems, t.system + 1),
      tagTx: (t.flags & TAG.tx) !== 0,
      baseOwn: (t.flags & TAG.baseOwn) !== 0,
      fallback: null,
      params: mod ? mod.decode(t.params) : null,
      tagRaw: raw
    });
    for (let [k, bit] of Object.entries(mod?.flags ?? {})) c[k] = (t.flags & bit) !== 0;
  }
  for (let c of m.channels) {
    let t = c.kind ? decodeTag(c.tagRaw) : null;
    t && t.flags & TAG.fallback && (c.fallback = fallbackRef(m, t.fbChan, t.fbCheck));
  }
  for (let s of m.systems)
    s.fallback = fallbackRef(m, s.fbChan, s.fbCheck), delete s.fbChan, delete s.fbCheck;
  for (let k of KINDS) {
    let set = k.module.settings;
    set && (m.modeSettings[k.id] = set.decode(getValue(entries, MODE_KEY.setting + k.id)));
  }
}
function standIn(m, c) {
  if (!c.kind || c.baseOwn) return {};
  let out = { mode: "dmr", rxOnly: !0 }, mod = kindRow(c.kind)?.module;
  if (mod && mod.ownFreqs === !1 && c.system && typeof c.system == "object") {
    let ctl = c.system.entries.find((e) => e.cls === 0 && e.control && e.rxHz);
    ctl && Object.assign(out, { rxHz: ctl.rxHz, txHz: ctl.txHz || ctl.rxHz });
  }
  return out;
}
function syncModes(m) {
  for (let c of m.channels) c.kind && Object.assign(c, standIn(m, c));
}
function fallbackOut(ref, wasChan, wasCheck) {
  return ref ? typeof ref == "object" ? { chan: ref.number || 0, check: ref.number ? nameCheck(ref.name) : 0 } : { chan: ref, check: ref === wasChan ? wasCheck : 0 } : { chan: 0, check: 0 };
}
function encodeSystem(s, prev) {
  let was = decodeSystemRecord(prev), row = typeRow(s.type);
  if (!row) return prev ?? s.raw;
  let mod = row.module, old = was && was.type === s.type ? was.block : null, block = old && sameValue(mod.decode(old), s.fields) ? old : mod.encode(s.fields, old), v = new Uint8Array(SYS_HDR + block.length);
  v[0] = s.type, v[1] = (was ? was.flags : 0) & ~(SYS.tx | SYS.needsKey) | (s.tx ? SYS.tx : 0) | (s.needsKey ? SYS.needsKey : 0), v[2] = s.sharing & 255, v[3] = mod.idLen, put32(v, 4, s.ownId || 0);
  let fb = fallbackOut(s.fallback, was?.fbChan, was?.fbCheck);
  return put16(v, 8, fb.chan), put16(v, 10, fb.check), was && was.name === s.name ? v.set(prev.subarray(12, SYS_HDR), 12) : putName(v, 12, 16, s.name), v.set(block, SYS_HDR), v;
}
function encodeEntry(s, e) {
  let n = s.number - 1;
  if (e.raw) {
    let d = decodeEntryRecord(e.raw);
    if (d.system === n && sameValue(entryFields(decodeEntry(s, d, null)), entryFields({ ...e, raw: null }))) return e.raw;
  }
  let row = typeRow(s.type);
  if (!row) return e.raw;
  let cls = row.module.classes.find((x) => x.cls === e.cls), body = e.raw ? e.raw.slice(ENTRY_HDR) : new Uint8Array(0);
  if (e.cls === 0) {
    let v2 = new Uint8Array(Math.max(10, body.length));
    v2.set(body), put16(v2, 0, e.chan ?? 0), put32(v2, 2, e.rxHz || 0), put32(v2, 6, e.txHz || 0), body = v2;
  }
  cls && (body = cls.encode(e, body));
  let v = new Uint8Array(ENTRY_HDR + body.length);
  return v[0] = n, v[1] = e.cls, v[2] = e.group ?? 255, v[3] = e.flags & -2 | (e.control ? 1 : 0), v.set(body, ENTRY_HDR), v;
}
function modeEntries(m, entries, baseNames = () => /* @__PURE__ */ new Map()) {
  let out = entries, set = (key, v) => {
    sameBytes(getValue(out, key), v) || (out = setValue(out, key, v));
  }, del = (key) => {
    getValue(out, key) && (out = deleteValue(out, key));
  }, systems = (m.systems ?? []).filter((s) => s.number >= 1 && s.number <= MODE_LIMITS.systems);
  for (let n = 0; n < MODE_LIMITS.systems; n++) {
    let key = MODE_KEY.system + n, prev = getValue(out, key), s = systems.find((x) => x.number === n + 1);
    if (!s) {
      let was2 = decodeSystemRecord(prev);
      if (was2) {
        del(key), del(MODE_KEY.secret + n);
        for (let k of typeRow(was2.type)?.module.ownedKeys(n) ?? []) del(k);
      }
      continue;
    }
    set(key, encodeSystem(s, prev));
    let skey = MODE_KEY.secret + n, sp = getValue(out, skey), sec = typeRow(s.type)?.module.secret;
    s.secret == null ? del(skey) : s.secret.raw ? set(skey, s.secret.raw) : sp && sameValue(sec.decode(sp), s.secret) || set(skey, sec.encode(s.secret, sp));
  }
  let ring = m.keyring ?? [];
  for (let e of out.filter((x) => inFamily(x.key, KEY_BASE, KEY_MAX)))
    decodeKey(e.key, e.value) && !ring.some((k) => k.slot === e.key - KEY_BASE) && del(e.key);
  for (let k of ring) {
    if (!validKeyHex(k.alg, k.key)) continue;
    if (k.slot == null) {
      let n = 0;
      for (; n < KEY_MAX && getValue(out, KEY_BASE + n); ) n++;
      if (n >= KEY_MAX) continue;
      k.slot = n;
    }
    let prev = getValue(out, KEY_BASE + k.slot), v = Uint8Array.from([KEY_RING_SYSTEM, k.alg, k.id & 255, k.id >> 8 & 255, k.flags ?? 0, ...hexToBytes(k.key)]), keep = prev && prev[1] === k.alg && prev.length > v.length ? prev.subarray(v.length) : new Uint8Array(0), full = new Uint8Array(v.length + keep.length);
    full.set(v), full.set(keep, v.length), set(KEY_BASE + k.slot, full);
  }
  let want = [];
  for (let s of [...systems].sort((a, b) => a.number - b.number)) for (let e of s.entries) want.push(encodeEntry(s, e));
  let nums = new Set(systems.map((s) => s.number - 1));
  want.push(...(m.orphanEntries ?? []).filter((v) => !nums.has(v[0]))), want.length = Math.min(want.length, MODE_LIMITS.entries);
  let have = out.filter((e) => inFamily(e.key, MODE_KEY.entry, MODE_LIMITS.entries)).sort((a, b) => a.key - b.key);
  have.length === want.length && have.every((e, i) => e.key === MODE_KEY.entry + i && sameBytes(e.value, want[i])) || (out = out.filter((e) => !inFamily(e.key, MODE_KEY.entry, MODE_LIMITS.entries)), want.forEach((v, i) => out = setValue(out, MODE_KEY.entry + i, v)));
  let tagged = /* @__PURE__ */ new Map();
  for (let c of m.channels) c.kind && c.number && tagged.set(MODE_KEY.tag + c.number - 1, c);
  let names = new Map(m.channels.filter((c) => c.number).map((c) => [c.number, c.name])), was = null;
  for (let e of out.filter((x) => inFamily(x.key, MODE_KEY.tag, MODE_LIMITS.tags))) {
    if (tagged.has(e.key)) continue;
    let n = e.key - MODE_KEY.tag + 1, t = decodeTag(e.value);
    was ??= baseNames(), (!names.has(n) || t && (t.check === nameCheck(names.get(n)) || was.has(n) && t.check === nameCheck(was.get(n)))) && del(e.key);
  }
  for (let [key, c] of tagged) {
    let prev = getValue(out, key), here = decodeTag(prev), read = decodeTag(c.tagRaw), src = here && here.kind === c.kind ? here : read && read.kind === c.kind ? read : null, mod = kindRow(c.kind)?.module, params = src ? src.params : new Uint8Array(0);
    mod && !(src && sameValue(mod.decode(src.params), c.params)) && (params = mod.encode(c.params, src?.params ?? null));
    let tx = c.tagTx && !(mod?.rxKeyOnly && (c.params?.aes || c.params?.des)), flags = (src ? src.flags & (240 | TAG.reserved) : 0) | (tx ? TAG.tx : 0) | (c.baseOwn ? TAG.baseOwn : 0);
    for (let [k, bit] of Object.entries(mod?.flags ?? {})) flags = c[k] ? flags | bit : flags & ~bit;
    let fb = fallbackOut(c.fallback, src?.fbChan, src?.fbCheck);
    fb.chan && (flags |= TAG.fallback);
    let sys = c.system == null ? 255 : (typeof c.system == "number" ? c.system : c.system.number) - 1;
    set(key, encodeTag({ kind: c.kind, system: sys & 255, check: nameCheck(c.name), flags, fbChan: fb.chan, fbCheck: fb.check, params }));
  }
  for (let k of KINDS) {
    let st = k.module.settings, s = m.modeSettings?.[k.id];
    if (!st || !s) continue;
    let key = MODE_KEY.setting + k.id, prev = getValue(out, key);
    if (sameValue(st.decode(prev), s)) continue;
    let v = st.encode(s, prev);
    v ? set(key, v) : del(key);
  }
  if (m.general) {
    for (let row of KEYS) {
      let value = m.general[row.name] ?? null;
      getKey(out, row) !== value && (value === null ? del(row.key) : keyValid(row, value) && set(row.key, keyValue(row, value)));
    }
    for (let row of RECORD_KEYS) {
      if (!(row.name in m.general)) continue;
      let value = m.general[row.name];
      sameRecord(getRecord(out, row), value) || (value === null ? del(row.key) : recordValid(row, value) && set(row.key, recordValue(value, getValue(out, row.key))));
    }
    let image = m.general.bootImage;
    bootImageValid(image) ? set(BOOT_IMAGE_KEY, image) : image === null && bootImageValid(getValue(out, BOOT_IMAGE_KEY)) && del(BOOT_IMAGE_KEY);
  }
  return out;
}
function encodeModes(m, b, baseNames) {
  let area = decodeArea(b);
  if (area.state === "newer") return;
  let entries = area.state === "valid" ? dedupe(area.entries) : [], out = modeEntries(m, entries, baseNames);
  out !== entries && putArea(b, out);
}
var KEY_BASE = 6400, KEY_MAX = 1024, KEY_RING_SYSTEM = 255, KEY_ALGS = [
  { alg: 132, token: "p25", idMax: 65535, hex: !0 },
  { alg: 129, token: "p25des", idMax: 65535, hex: !0, bytes: 8, feature: "P25_DES" },
  { alg: 3, token: "nxdn", idMax: 63, hex: !1 },
  { alg: 37, token: "dmr", idMin: 1, idMax: 255, hex: !1 },
  // DMR AES-256, Motorola layout
  { alg: 36, token: "dmr128", idMin: 1, idMax: 255, hex: !1, bytes: 16 },
  { alg: 33, token: "arc4", idMin: 1, idMax: 255, hex: !1, bytes: 5 },
  { alg: SCRAMBLER_ALG, token: "nxdn_scrambler", idMax: 63, hex: !1, bytes: 2, decimalSeed: !0 }
], keyAlg = (alg) => KEY_ALGS.find((a) => a.alg === alg) ?? null, keyBytes = (alg) => keyAlg(alg)?.bytes ?? 32, hexToBytes = (s) => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16)), bytesToHex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase(), scramblerSeed = (hex2) => u16(hexToBytes(hex2), 0);
function scramblerKeyHex(seed) {
  return !Number.isInteger(seed) || seed < 1 || seed > SCRAMBLER_SEED_MAX ? "" : bytesToHex([seed & 255, seed >> 8]);
}
function decodeKey(key, v) {
  return !v || v[0] !== KEY_RING_SYSTEM || !keyAlg(v[1]) || v.length < 5 + keyBytes(v[1]) ? null : { slot: key - KEY_BASE, alg: v[1], id: v[2] | v[3] << 8, flags: v[4], key: bytesToHex(v.subarray(5, 5 + keyBytes(v[1]))) };
}
var validKeyHex = (alg, s) => keyAlg(alg) != null && typeof s == "string" && s.length === 2 * keyBytes(alg) && /^[0-9A-Fa-f]+$/.test(s) && (alg !== SCRAMBLER_ALG || scramblerKeyHex(scramblerSeed(s)) !== ""), SECRET_FAMILIES = [[MODE_KEY.secret, 256], [6400, 1024]];

// codeplug/model.js
var REFS = ["contact", "rxList", "aprs"];
configureRt950Model({ empty, newChannel, newContact, numberAll, refNumber, encode, decode });
function decode(image) {
  if (isRt950Image(image.bytes)) return decodeRt950Image(image);
  let b = image.bytes, m = {
    general: decodeGeneral(b),
    channels: [],
    vfo: [],
    zones: [],
    contacts: [],
    rxLists: [],
    dtmfContacts: [],
    aprs: [],
    systems: [],
    iddb: readHeader(b),
    base: image
  };
  for (let n = 1; n <= LIMITS.contacts; n++) {
    let c = decodeContact(b.subarray(CONTACTS + (n - 1) * CONTACT_SIZE, CONTACTS + n * CONTACT_SIZE));
    c && m.contacts.push({ number: n, ...c });
  }
  for (let n = 1; n <= LIMITS.rxLists; n++) {
    let count = b[LIST_COUNTS + n - 1];
    if (count === 0 || count === 255) continue;
    let l = decodeList(b.subarray(LISTS + (n - 1) * LIST_SIZE, LISTS + n * LIST_SIZE), count);
    m.rxLists.push({ number: n, name: l.name, contacts: l.contacts.map((x) => find2(m.contacts, x)) });
  }
  for (let n = 1; n <= LIMITS.aprs; n++) {
    let a = decodeAprs(b.subarray(APRS_BASE + (n - 1) * APRS_SIZE, APRS_BASE + n * APRS_SIZE));
    a && m.aprs.push({ number: n, ...a });
  }
  for (let n = 1; n <= LIMITS.dtmfContacts; n++) {
    let d = decodeDtmf(b.subarray(DTMF_CONTACTS + (n - 1) * 32, DTMF_CONTACTS + n * 32));
    d && m.dtmfContacts.push({ number: n, ...d });
  }
  for (let n = 1; n <= LIMITS.channels; n++) {
    if (!channelUsed(b, n)) continue;
    let c = decodeChannel(b.subarray(channelAddr(n), channelAddr(n) + CH_SIZE), !0);
    c && m.channels.push(linkRefs(m, { number: n, ...c }));
  }
  decodeModes(m, b);
  for (let a of VFO) {
    let c = decodeChannel(b.subarray(a, a + CH_SIZE));
    m.vfo.push(c ? linkRefs(m, c) : null);
  }
  let per = zoneLayout(b), rec = 16 + 2 * per;
  for (let slot = 0; slot < LIMITS.zones; slot++) {
    if (!(b[ZONE_BITMAP + (slot >> 3)] & 1 << (slot & 7))) continue;
    let r = b.subarray(ZONE_DATA + slot * rec, ZONE_DATA + (slot + 1) * rec);
    if (r[0] === 0 || r[0] === 255) continue;
    let z = decodeZone(r, per);
    m.zones.push({ name: z.name, channels: z.channels.map((x) => find2(m.channels, x)), slot });
  }
  return m;
}
function empty() {
  return decode(CodeplugImage.blank());
}
function channelNames(b) {
  let out = /* @__PURE__ */ new Map();
  for (let n = 1; n <= LIMITS.channels; n++) {
    if (!channelUsed(b, n)) continue;
    let c = decodeChannel(b.subarray(channelAddr(n), channelAddr(n) + CH_SIZE), !0);
    c && out.set(n, c.name);
  }
  return out;
}
function channelUsed(b, n) {
  let bank = Math.floor((n - 1) / 128), k = (n - 1) % 128;
  return (b[bankBitmap(bank) + (k >> 3)] & 1 << (k & 7)) !== 0;
}
function find2(list, n) {
  return list.find((x) => x.number === n) || n;
}
function linkRefs(m, c) {
  return c.contact = c.contact ? find2(m.contacts, c.contact) : null, c.rxList = c.rxList ? find2(m.rxLists, c.rxList) : null, c.aprs = c.aprs ? find2(m.aprs, c.aprs) : null, c;
}
function refNumber(x) {
  return x == null ? 0 : typeof x == "number" ? x : x.number || 0;
}
function assignNumbers(list, max) {
  let taken = /* @__PURE__ */ new Set(), todo = [];
  for (let x of list)
    Number.isInteger(x.number) && x.number >= 1 && x.number <= max && !taken.has(x.number) ? taken.add(x.number) : todo.push(x);
  let n = 1;
  for (let x of todo) {
    for (; taken.has(n); ) n++;
    x.number = n <= max ? n : null, taken.add(n);
  }
}
function numberAll(m) {
  assignNumbers(m.channels, LIMITS.channels), assignNumbers(m.contacts, LIMITS.contacts), assignNumbers(m.rxLists, LIMITS.rxLists), assignNumbers(m.dtmfContacts, LIMITS.dtmfContacts), assignNumbers(m.aprs, LIMITS.aprs), assignNumbers(m.systems ??= [], MODE_LIMITS.systems);
}
function same(a, b, keys) {
  return a ? keys.every((k) => a[k] === b[k] || typeof a[k] == "number" && Math.abs(a[k] - b[k]) < 5e-5) : !1;
}
var CHANNEL_KEYS = [
  "name",
  "rxHz",
  "txHz",
  "mode",
  "power",
  "tot",
  "rxTone",
  "txTone",
  "bw",
  "rxOnly",
  "allSkip",
  "zoneSkip",
  "vox",
  "squelch",
  "colorCode",
  "timeslot",
  "contact",
  "rxList",
  "aprs",
  "dmrId",
  "dmrPrivacy",
  "dmrPrivacyKey",
  "noBeep",
  "noEco",
  "dmo",
  "roam",
  "aliasTs1",
  "aliasTs2",
  "useLocation",
  "lat",
  "lon",
  "sfr",
  "sfrA",
  "sfrB",
  "toneBurst",
  "acceptBadCrc"
];
function flatChannel(c) {
  let privacy = c.mode === "dmr" && !c.kind && (c.dmrPrivacy ?? (c.dmrAesKid ? DMR_PRIV.aes : 0)) || void 0, out = { ...c, dmrPrivacy: privacy, dmrPrivacyKey: privacy ? c.dmrPrivacyKey ?? c.dmrAesKid ?? 0 : void 0 };
  delete out.dmrAesKid;
  for (let k of REFS) out[k] = refNumber(c[k]);
  return out;
}
function putChannel(r, c, memory = !1) {
  let flat = flatChannel(c);
  same(decodeChannel(r, memory), flat, CHANNEL_KEYS) || encodeChannel(flat, r, memory);
}
function encode(m) {
  if (m.rt950) return encodeRt950Model(m);
  numberAll(m);
  let img = m.base.clone(), b = img.bytes;
  syncModes(m);
  let bits = new Uint8Array(LIMITS.channels / 8);
  for (let c of m.channels)
    c.number && (bits[c.number - 1 >> 3] |= 1 << (c.number - 1 & 7), putChannel(b.subarray(channelAddr(c.number), channelAddr(c.number) + CH_SIZE), c, !0));
  for (let bank = 0; bank < 8; bank++) b.set(bits.subarray(bank * 16, bank * 16 + 16), bankBitmap(bank));
  m.vfo.forEach((c, i) => c && putChannel(b.subarray(VFO[i], VFO[i] + CH_SIZE), c));
  let per = zoneLayout(b);
  per !== 80 && m.zones.length && b.fill(0, ZONE_DATA, ZONE_DATA + LIMITS.zones * ZONE_RECORD);
  let zones = m.zones.slice(0, LIMITS.zones);
  zones.forEach((z, slot) => {
    let r = b.subarray(ZONE_DATA + slot * ZONE_RECORD, ZONE_DATA + (slot + 1) * ZONE_RECORD), want = { name: z.name, channels: z.channels.map(refNumber).filter((n) => n) }, have = per === 80 ? decodeZone(r, 80) : null;
    (!have || have.name !== want.name || have.channels.join() !== want.channels.join()) && encodeZone(want, r), z.slot = slot;
  });
  for (let slot = 0; slot < LIMITS.zones; slot++) {
    let a = ZONE_BITMAP + (slot >> 3), bit = 1 << (slot & 7);
    b[a] = slot < zones.length ? b[a] | bit : b[a] & ~bit;
  }
  let contacts = new Map(m.contacts.filter((c) => c.number).map((c) => [c.number, c]));
  for (let n = 1; n <= LIMITS.contacts; n++) {
    let r = b.subarray(CONTACTS + (n - 1) * CONTACT_SIZE, CONTACTS + n * CONTACT_SIZE), c = contacts.get(n), have = decodeContact(r);
    c && !same(have, c, ["name", "id", "type", "timeslot"]) ? encodeContact(c, r) : !c && have && r.fill(255);
  }
  let lists = new Map(m.rxLists.filter((l) => l.number).map((l) => [l.number, l]));
  for (let n = 1; n <= LIMITS.rxLists; n++) {
    let r = b.subarray(LISTS + (n - 1) * LIST_SIZE, LISTS + n * LIST_SIZE), l = lists.get(n), count = b[LIST_COUNTS + n - 1];
    if (!l) {
      count !== 0 && count !== 255 && (b[LIST_COUNTS + n - 1] = 0);
      continue;
    }
    let want = { name: l.name, contacts: l.contacts.map(refNumber).filter((x) => x).slice(0, 32) }, have = count !== 0 && count !== 255 ? decodeList(r, count) : null;
    (!have || have.name !== want.name || have.contacts.join() !== want.contacts.join()) && (encodeList(want, r), b[LIST_COUNTS + n - 1] = want.contacts.length + 1);
  }
  let dtmf = new Map(m.dtmfContacts.filter((d) => d.number).map((d) => [d.number, d]));
  for (let n = 1; n <= LIMITS.dtmfContacts; n++) {
    let r = b.subarray(DTMF_CONTACTS + (n - 1) * 32, DTMF_CONTACTS + n * 32), d = dtmf.get(n), have = decodeDtmf(r);
    d && !same(have, d, ["name", "code"]) ? encodeDtmf(d, r) : !d && have && (r[0] = 255);
  }
  let aprs = new Map(m.aprs.filter((a) => a.number).map((a) => [a.number, a]));
  for (let n = 1; n <= LIMITS.aprs; n++) {
    let r = b.subarray(APRS_BASE + (n - 1) * APRS_SIZE, APRS_BASE + n * APRS_SIZE), a = aprs.get(n), have = decodeAprs(r);
    a && !same(have, a, [
      "name",
      "ssid",
      "lat",
      "lon",
      "path1",
      "path2",
      "symTable",
      "symCode",
      "comment",
      "txHz",
      "baud300",
      "useFixed",
      "qsy",
      "silent",
      "ambiguity"
    ]) ? encodeAprs(a, r) : !a && have && (r[0] = 255);
  }
  return encodeGeneral(m.general, b), encodeModes(m, b, () => channelNames(m.base.bytes)), encodeBootColor(b, m.general.bootColor, m.general.bootImage), fixLucz(b, m), img;
}
function fixLucz(b, m) {
  if (String.fromCharCode(...b.subarray(LUCZ, LUCZ + 4)) !== "LUCZ") return;
  m.zones.forEach((z, slot) => {
    b[LUCZ + 4 + slot] >= z.channels.length && (b[LUCZ + 4 + slot] = 0);
  });
  let all = b[LUCZ + 72] | b[LUCZ + 73] << 8;
  m.channels.some((c) => c.number === all + 1) || (b[LUCZ + 72] = 0, b[LUCZ + 73] = 0);
}
function newChannel(fields = {}) {
  return {
    number: null,
    name: "",
    rxHz: 446006250,
    txHz: 446006250,
    mode: "fm",
    power: 0,
    tot: 0,
    rxTone: "",
    txTone: "",
    bw: 12.5,
    rxOnly: !1,
    allSkip: !1,
    zoneSkip: !1,
    vox: !1,
    squelch: 0,
    colorCode: 1,
    timeslot: 1,
    contact: null,
    rxList: null,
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
    toneBurst: !1,
    acceptBadCrc: !1,
    kind: 0,
    ...fields
  };
}
function newContact(fields = {}) {
  return { number: null, name: "", id: 0, type: "group", timeslot: 0, ...fields };
}

// codeplug/rt950-transport.js
var RT950_RADIO = Object.freeze({
  id: "rt950",
  name: "Radtel RT-950 Pro",
  model: "RT-950 Pro",
  bands_hz: [[136e6, 174e6], [22e7, 26e7], [3e8, 39e7], [4e8, 52e7]],
  codeplug: { names: ["RT950"], base: 0, end: RT950.trailer + RT950.size, tftp: !1 }
}), RT950_CMD = 48, RT950_OP = Object.freeze({ INFO: 0, READ: 1, BEGIN: 2, WRITE: 3, COMMIT: 4, ABORT: 5, CLOSE: 6 }), word = (b, p, n) => {
  b[p] = n, b[p + 1] = n >>> 8, b[p + 2] = n >>> 16, b[p + 3] = n >>> 24;
}, request = (op, size = 1) => {
  let b = new Uint8Array(size);
  return b[0] = op, b;
}, equal = (a, b) => a?.length === b?.length && a.every((x, i) => x === b[i]), checkAbort = (signal) => {
  if (signal?.aborted) throw new DOMException("RT-950 Pro transfer cancelled.", "AbortError");
}, reasons = {
  1: "invalid request",
  2: "radio busy",
  3: "configuration range rejected",
  4: "unsupported operation",
  5: "checksum mismatch",
  6: "flash write failed",
  7: "configuration validation failed",
  8: "configuration changed; read the radio again",
  9: "expired transfer token"
}, Rt950Protocol = class {
  constructor(link) {
    this.link = link, this.snapshot = null, this.revision = null, this.moved = 0;
  }
  async command(payload) {
    try {
      return await this.link.request(RT950_CMD, payload);
    } catch (e) {
      throw new Error(`RT-950 Pro: ${reasons[e.status] || e.message}`, { cause: e });
    }
  }
  async info() {
    let b = await this.command(request(RT950_OP.INFO));
    if (b.length !== 24 || u16le(b, 0) !== RT950.version || u32le(b, 4) !== RT950.size || u16le(b, 16) !== RT950.channels || b[18] !== RT950.vfos || b[19] !== RT950.zones || u16le(b, 20) !== RT950.record || u16le(b, 22) !== RT950.zoneRecord)
      throw new Error("RT-950 Pro: firmware and editor configuration versions differ.");
    let maxChunk = u16le(b, 2);
    if (maxChunk < 2 || maxChunk > 512 || maxChunk & 1) throw new Error("RT-950 Pro: invalid transfer block size.");
    return { size: u32le(b, 4), generation: u32le(b, 8), crc: u32le(b, 12), maxChunk };
  }
  async read({ progress = () => {
  }, signal } = {}) {
    let info = await this.info(), b = new Uint8Array(info.size);
    for (let offset = 0; offset < b.length; offset += info.maxChunk) {
      checkAbort(signal);
      let size = Math.min(info.maxChunk, b.length - offset), q = request(RT950_OP.READ, 7);
      word(q, 1, offset), q[5] = size, q[6] = size >>> 8;
      let reply = await this.command(q);
      if (reply.length !== size + 4 || u32le(reply, 0) !== offset) throw new Error("RT-950 Pro: incomplete or out-of-order configuration read.");
      b.set(reply.subarray(4), offset), this.moved += size, progress(offset + size, b.length);
    }
    let after = await this.info();
    if (after.generation !== info.generation || after.crc !== info.crc) throw new Error("RT-950 Pro: configuration changed during the read; read again.");
    if (crc32(b) !== info.crc) throw new Error("RT-950 Pro: configuration read checksum mismatch.");
    return this.snapshot = b, this.revision = info, imageFromNative(b);
  }
  async plan(want, have) {
    let native = imageToNative(want, this.snapshot), same2 = equal(native, this.snapshot), plan = same2 ? [] : [[0, native]];
    return plan.rt950 = !0, plan.native = native, plan.generation = this.revision?.generation, { plan, bytes: same2 ? 0 : native.length, blocks: 0 };
  }
  async write(want, have, { progress = () => {
  }, signal, iddb = !1 } = {}) {
    if (iddb) throw new Error("RT-950 Pro: a downloadable ID database is not supported.");
    if (!this.snapshot || !this.revision) throw new Error("RT-950 Pro: read the radio before writing.");
    let { plan, bytes } = await this.plan(want, have), b = plan.native;
    if (!plan.length) return { plan, bytes: 0, sectors: 0 };
    let info = await this.info();
    if (info.generation !== this.revision.generation || info.crc !== this.revision.crc)
      throw new Error("RT-950 Pro: configuration changed since the last read. Read the radio again before writing.");
    checkAbort(signal);
    let crc = crc32(b), begin = request(RT950_OP.BEGIN, 13);
    word(begin, 1, b.length), word(begin, 5, crc), word(begin, 9, info.generation);
    let started = await this.command(begin);
    if (started.length !== 4) throw new Error("RT-950 Pro: invalid begin response.");
    let token = u32le(started, 0);
    try {
      for (let offset = 0; offset < b.length; offset += info.maxChunk) {
        checkAbort(signal);
        let size = Math.min(info.maxChunk, b.length - offset), q = request(RT950_OP.WRITE, 9 + size);
        word(q, 1, token), word(q, 5, offset), q.set(b.subarray(offset, offset + size), 9);
        let r;
        try {
          r = await this.command(q);
        } catch (e) {
          if (!/no answer/.test(e.message)) throw e;
          checkAbort(signal), r = await this.command(q);
        }
        if (r.length !== 4 || u32le(r, 0) !== offset + size) throw new Error("RT-950 Pro: write acknowledgement offset mismatch.");
        progress(offset + size, b.length);
      }
      checkAbort(signal);
      let commit = request(RT950_OP.COMMIT, 5);
      word(commit, 1, token);
      let done = await this.command(commit);
      if (done.length !== 8 || u32le(done, 4) !== crc) throw new Error("RT-950 Pro: invalid commit checksum.");
      return plan.generation = u32le(done, 0), plan.crc = crc, this.snapshot = b.slice(), this.revision = { ...info, generation: plan.generation, crc }, { plan, bytes, sectors: 1 };
    } catch (e) {
      let abort = request(RT950_OP.ABORT, 5);
      word(abort, 1, token);
      try {
        await this.command(abort);
      } catch {
      }
      throw e;
    }
  }
  async verify(want, plan, { progress = () => {
  } } = {}) {
    if (!plan.length) return;
    let info = await this.info();
    if (info.generation !== plan.generation || info.crc !== plan.crc) throw new Error("RT-950 Pro: committed configuration verification failed.");
    if (await this.read({ progress }), !equal(this.snapshot, plan.native)) throw new Error("RT-950 Pro: configuration readback differs from the written data.");
  }
  async finish() {
    await this.command(request(RT950_OP.CLOSE));
  }
};

// codeplug/fastlink.js
var BLOCK = 4096, CMD = 28, OP = { INFO: 0, SUMS: 1, READ: 2, BEGIN: 3, BLOCK: 4, DATA: 5, END: 6, COMMIT: 7, STATUS: 8, ABORT: 9 }, REASON = { RANGE: 1, STORAGE: 2, NO_STAGING: 3, STAGE_FULL: 4, STAGE_BUSY: 5, STATE: 6, CRC: 7, STREAM: 8, FLASH: 9 }, WINDOW = 8, FORMAT_LZ4 = 1, FORMAT_BLANK = 2;
var FastError = class extends Error {
  constructor(what, status, reason = 0) {
    super(`${what}: status ${status}${reason ? ` reason ${reason}` : ""}`), this.name = "FastError", Object.assign(this, { what, status, reason });
  }
}, u162 = (n) => [n & 255, n >> 8 & 255], isBlank = (b) => b.every((x) => x === 255), FastLink = class {
  // link: the debug link client (flasher/link.js Link): its stream, sequence counter and wait
  constructor(link) {
    this.link = link, this.s = link.s, this.wire = 0, this.requests = 0;
  }
  next() {
    return this.link.seq = this.link.seq + 1 & 255, this.link.seq;
  }
  // Answers to the frames sent with seqs, in order: [{status, reason, data}], undefined for one that didn't come
  async answers(seqs, timeout) {
    let fs = await this.link.waitFor((buf) => {
      let fs2 = parseFrames(buf), all = seqs.map((q) => fs2.find((f) => f.seq === q && (f.cmd === (CMD | 128) || f.cmd === 255)));
      if (all.every(Boolean)) return all;
    }, timeout) || parseFrames(this.s.buf), out = seqs.map((q) => fs.find((f) => f.seq === q && (f.cmd === (CMD | 128) || f.cmd === 255))), end = out.reduce((n, f) => Math.max(n, f?.end || 0), 0);
    end && this.s.take(end);
    for (let f of out) f && (this.wire += f.payload.length + 8);
    return out.map((f) => f && { status: f.payload[0], reason: f.payload[0] === 7 && f.payload[1] || 0, data: f.payload.subarray(1) });
  }
  // One request and its answer; throws FastError unless the status is OK. Busy (the storage sector buffer taken, a
  // commit running) is waited out for a few seconds
  async op(what, payload, { timeout } = {}) {
    let until = Date.now() + 5e3;
    for (; ; ) {
      this.s.clear();
      let seq = this.next(), guarded = this.readPin && [OP.INFO, OP.SUMS, OP.READ].includes(payload[0]), wirePayload = guarded ? Uint8Array.of(10, ...this.readPin, ...payload) : Uint8Array.from(payload), f = frame(CMD, seq, wirePayload);
      guarded && wirePayload.fill(0), this.wire += f.length, this.requests++;
      try {
        await this.s.write(f);
      } finally {
        guarded && f.fill(0);
      }
      let [r] = await this.answers([seq], timeout);
      if (!r && this.s.lost) throw new DOMException("The device has been lost.", "NetworkError");
      if (!r) throw new FastError(what, "no answer");
      if (r.status === 3 && Date.now() < until) {
        await sleep(20);
        continue;
      }
      if (r.status !== 0) throw new FastError(what, r.status, r.reason);
      return r.data;
    }
  }
  // INFO (3.1), or null from a radio that doesn't speak the protocol
  async info() {
    let d;
    try {
      d = await this.op("info", [OP.INFO]);
    } catch (e) {
      if (e instanceof FastError) return null;
      throw e;
    }
    return d.length < 26 || d[0] !== 1 ? null : (this.limits = {
      version: d[0],
      staging: !!(d[1] & 1),
      writable: !!(d[1] & 2),
      block: u16le(d, 2),
      sums: d[4],
      data: d[5],
      read: u16le(d, 6),
      eeSize: u32le(d, 8),
      flashStart: u32le(d, 12),
      end: u32le(d, 16),
      base: u32le(d, 20),
      stageMax: u16le(d, 24)
    }, this.limits);
  }
  // The CRC and blank flag of each block from addr: [{addr, crc, blank}]
  async sums(addr, count) {
    let out = [];
    for (let i = 0; i < count; ) {
      let n = Math.min(this.limits.sums, count - i), a = addr + i * BLOCK, d = await this.op("sums", [OP.SUMS, ...le32(a), n]), mask = u16le(d, 5);
      for (let k = 0; k < n; k++) out.push({ addr: a + k * BLOCK, crc: u32le(d, 7 + 4 * k), blank: !!(mask & 1 << k) });
      i += n;
    }
    return out;
  }
  // One block's 4096 bytes. A block that changes while it is read (its length or CRC moves) is read again
  async read(addr) {
    for (let tries = 0; tries < 3; tries++) {
      let stream = new Uint8Array(0), len = -1, crc = 0, changed = !1;
      for (; len < 0 || stream.length < len; ) {
        let d = await this.op("read", [OP.READ, ...le32(addr), ...u162(stream.length)]);
        if (d[4] === FORMAT_BLANK) return new Uint8Array(BLOCK).fill(255);
        let l = u16le(d, 5), c = u32le(d, 7);
        if (len >= 0 && (l !== len || c !== crc)) {
          changed = !0;
          break;
        }
        len = l, crc = c, stream = concat(stream, d.subarray(14));
      }
      if (changed) continue;
      let out = decodeBlock(stream, BLOCK);
      if (crc32(out) === crc) return out;
    }
    throw new FastError("read", "changing", 0);
  }
  async begin(staged) {
    let d = await this.op("begin", [OP.BEGIN, staged ? 1 : 0]);
    return u16le(d, 0);
  }
  // One block: BLOCK, its stream in DATA windows of 8, then END. A window that goes wrong sends the block again,
  // one DATA at a time (3.6)
  async write(addr, bytes) {
    let crc = crc32(bytes);
    if (isBlank(bytes))
      return await this.op("block", [OP.BLOCK, ...le32(addr), FORMAT_BLANK, 0, 0, ...le32(crc)]), await this.op("end", [OP.END], { timeout: 5e3 }), 0;
    let stream = encodeBlock(bytes);
    for (let window = this.s.transport === "bluetooth" ? 1 : WINDOW; await this.op("block", [OP.BLOCK, ...le32(addr), FORMAT_LZ4, ...u162(stream.length), ...le32(crc)]), !await this.data(stream, window); window = 1) {
      if (window === 1) throw new FastError("data", "refused", REASON.STREAM);
      note("fast write: window failed, block sent again one DATA at a time", { addr });
    }
    return await this.op("end", [OP.END], { timeout: 5e3 }), stream.length;
  }
  // The stream's DATA requests, window at a time; false when an answer is missing or refused
  async data(stream, window) {
    let per = this.limits.data;
    for (let off = 0; off < stream.length; ) {
      let seqs = [], frames = [];
      for (let k = 0; k < window && off < stream.length; k++) {
        let n = Math.min(per, stream.length - off), seq = this.next();
        frames.push(frame(CMD, seq, Uint8Array.from([OP.DATA, ...u162(off), ...stream.subarray(off, off + n)]))), seqs.push(seq), off += n;
      }
      this.s.clear();
      let all = concat(...frames);
      if (this.wire += all.length, this.requests += frames.length, await this.s.write(all), (await this.answers(seqs)).some((r) => !r || r.status !== 0)) return !1;
    }
    return !0;
  }
  async commit() {
    await this.op("commit", [OP.COMMIT], { timeout: 5e3 });
  }
  async status() {
    let d = await this.op("status", [OP.STATUS]);
    return { state: d[0], mode: d[1], blocks: u16le(d, 2), copied: u16le(d, 4), reason: d[6] };
  }
  async abort() {
    try {
      await this.op("abort", [OP.ABORT]);
    } catch {
    }
  }
};

// codeplug/transport.js
var TransportError = class extends Error {
  constructor(code, params = {}) {
    super(code), this.name = "TransportError", this.code = code, this.params = params;
  }
}, KEEP_OUT = [[24651, 24672]], VFOS = [30096, 30208], IDENTITY = [[GENERAL, GENERAL + 12], [BOOT_TEXT, BOOT_TEXT + 32]];
function keepIdentity(want, have) {
  if (isRt950Image(want.bytes)) return keepRt950Identity(want, have);
  let out = want.clone();
  for (let [a, b] of IDENTITY)
    out.ensure(b), out.bytes.set(have.bytes.subarray(a, b), a);
  return out;
}
function writeRanges(regions = EDITOR_REGIONS) {
  let out = [];
  for (let [a, b] of regions) {
    let s = a;
    for (let [ka, kb] of KEEP_OUT)
      ka >= s && ka < b && (ka > s && out.push([s, ka]), s = Math.max(s, kb));
    s < b && out.push([s, b]);
  }
  return out;
}
function iddbRanges(image) {
  let top = idDbEnd(image.bytes), out = [[AREA1, Math.min(AREA1 + AREA1_SIZE, top)]];
  return top > AREA2 && out.push([AREA2, top]), out;
}
function idDbEnd(b) {
  return extent(b) || IDDB_HEADER[1];
}
function blocksOf(ranges) {
  let out = /* @__PURE__ */ new Map();
  for (let [a, b] of ranges)
    for (let s = Math.floor(a / BLOCK) * BLOCK; s < b; s += BLOCK)
      out.has(s) || out.set(s, []), out.get(s).push([Math.max(a, s), Math.min(b, s + BLOCK)]);
  return [...out.entries()].sort((x, y) => x[0] - y[0]);
}
var covers = (addr, parts) => parts.reduce((n, [a, b]) => n + b - a, 0) === BLOCK;
function changes(want, have, ranges, gap = 16) {
  let sectors = /* @__PURE__ */ new Map();
  for (let [a, b] of ranges) {
    let i = a;
    for (; i < b; ) {
      if (want[i] === have?.[i] && have) {
        i++;
        continue;
      }
      let j = i + 1, same2 = 0, sectorEnd = (Math.floor(i / 4096) + 1) * 4096;
      for (; j < b && j < sectorEnd && same2 < gap; )
        same2 = have && want[j] === have[j] ? same2 + 1 : 0, j++;
      let end = j - same2, s = Math.floor(i / 4096) * 4096;
      sectors.has(s) || sectors.set(s, []), sectors.get(s).push([i, want.subarray(i, end)]), i = end;
    }
  }
  return [...sectors.entries()].sort((x, y) => x[0] - y[0]);
}
var CpsSerial = class {
  // stream: a SerialStream (or a simulated one); cable: a programming cable at 115200 baud, where a 32 KB read
  // takes about 3 s
  constructor(stream, { cable = !1, bluetooth = stream.transport === "bluetooth" } = {}) {
    this.id = bluetooth ? "cps-bluetooth" : "cps-serial", this.stream = stream, this.cable = cable, this.bluetooth = bluetooth, this.link = new Link(stream, { timeout: bluetooth ? 2e4 : cable ? 8e3 : 2e3 }), this.chunk = bluetooth ? 512 : cable ? 4096 : 32768, this.radio = null, this.base = 0, this.fast = null, this.flash = null, this.compact = !1, this.moved = 0;
  }
  // Which radio answers, matched by the board name it reports to radios.json's codeplug.names. No answer is told
  // apart by what the port gave (link.js whyNoAnswer()): another open firmware that gives its radio info, or bytes
  // that aren't the debug link (another firmware). A radio without a settings region (a memory chip too small for its
  // board's flash map) stores no codeplug and refuses every write: it is no_storage, before anything is read
  async identify(radios) {
    let p = await probe(this.link);
    if (!p) {
      if (this.bluetooth) throw new TransportError("no_answer_bluetooth");
      let why = { ...await whyNoAnswer(this.link), cable: this.cable };
      throw note("no answer", why), new TransportError(why.kind === "openfw" ? "openfw" : why.kind === "other" ? "not_rfoundry" : this.cable ? "no_answer_cable" : "no_answer", why);
    }
    if (p.version?.programming_locked === "1" && p.version?.cps_read_pin !== "1") throw new TransportError("programming_locked");
    let radio = (p.board === "RT950" && String(p.features || "").split(",").includes("RT950_CPS") ? RT950_RADIO : null) || radios.find((r) => r.codeplug?.names?.some((n) => n.toLowerCase() === String(p.board || "").toLowerCase()));
    if (!radio) throw new TransportError("unknown_radio", { board: p.board || "?" });
    if (this.bluetooth && radio.id !== "dm36") throw new TransportError("bluetooth_radio");
    this.radio = radio, this.base = radio.codeplug.base, this.probe = p;
    let features = String(p.features || "").split(",");
    if (radio.id === "rt950" && features.includes("RT950_CPS"))
      return this.rt950 ??= new Rt950Protocol(this.link), await this.rt950.info(), this.fast = null, this.flash = null, this.compact = !1, this.colorSplash = !1, { radio, probe: p };
    if (this.rt950 = null, this.compact = features.includes("IDDB_COMPACT"), this.colorSplash = features.includes("SPLASH_COLOR"), this.fast = null, p.version?.programming_locked === "1")
      return this.flash = null, this.fl = null, { radio, probe: p };
    if (features.includes("CPS_FAST") && !this.noFast) {
      let fl = new FastLink(this.link), info = await fl.info().catch(() => null);
      info?.writable !== void 0 && info.block === BLOCK && (this.fl = fl, this.fast = info);
    }
    if (this.flash = await this.link.flashSize(), note("transport", { fast: !!this.fast, compact: this.compact, staging: this.fast?.stageMax || 0, flash: this.flash }), (await this.storage())?.region === "nomap") throw new TransportError("no_storage", { flash: this.flash });
    return { radio, probe: p };
  }
  get needsReadPin() {
    let version = this.probe?.version;
    return version?.programming_locked === "1" && version.cps_read_pin === "1";
  }
  // Only INFO, SUMS and READ can carry the read PIN. Other programming operations
  // continue to require a local unlock. Keep the PIN only for this single transfer.
  async beginProtectedRead(pinBytes) {
    this.endProtectedRead(), this.fl = new FastLink(this.link), this.fl.readPin = pinBytes;
    try {
      let info = await this.fl.info();
      if (!info || info.block !== BLOCK) throw new TransportError("read_pin_refused");
      this.fast = info;
    } catch (e) {
      throw this.endProtectedRead(), e;
    }
  }
  endProtectedRead() {
    this.fl?.readPin && (this.fl.readPin.fill(0), this.fl.readPin = null, this.fl = null, this.fast = null);
  }
  // Which radio is on the line now: the board again (identify) and the chip UID, null when the radio doesn't say.
  // A programming cable stays open while the radio on it is swapped, so a write can't trust what an earlier read saw
  async who(radios) {
    if (await this.identify(radios), this.probe.version?.programming_locked === "1") return null;
    try {
      return (await this.link.chip())?.uid ?? null;
    } catch {
      return null;
    }
  }
  // The end of the codeplug's room as an image address: the board's (radios.json), or less where the radio says so,
  // by the fast protocol's image end or a memory chip smaller than the board's usual one
  get end() {
    let cp = this.radio?.codeplug;
    return cp ? Math.min(cp.end - cp.base, this.fast?.end || 1 / 0, this.flash ? this.flash - cp.base : 1 / 0) : 1179648;
  }
  get regions() {
    return this.colorSplash ? [...EDITOR_REGIONS, BOOT_COLOR_AREA] : EDITOR_REGIONS;
  }
  // The codeplug's regions read into a fresh image (the rest erased); with iddb, the whole ID database too. cache: an
  // image read before; with the fast protocol its blocks whose CRC still matches aren't read again
  async read({ iddb = !0, progress = () => {
  }, signal, cache = null } = {}) {
    if (this.rt950) {
      let before = this.rt950.moved, image = await this.rt950.read({ progress, signal });
      return this.moved += this.rt950.moved - before, image;
    }
    return this.fastOr(() => this.fastRead({ iddb, progress, signal, cache }), () => this.cpsRead({ iddb, progress, signal }));
  }
  // The ID database's records into img, a read() without iddb (it holds the header): iddbBytes(img) bytes
  async readIddb(img, { progress = () => {
  }, signal, cache = null } = {}) {
    return readHeader(img.bytes) ? this.fastOr(() => this.fastReadIddb(img, { progress, signal, cache }), () => this.cpsReadIddb(img, { progress, signal })) : img;
  }
  // What readIddb() reads, in bytes (0 without a database)
  iddbBytes(img) {
    return readHeader(img.bytes) ? this.iddbRest(img).reduce((n, [a, b]) => n + b - a, 0) : 0;
  }
  // The database's ranges after its header, cut at the end of the radio's flash
  iddbRest(img) {
    return iddbRanges(img).map(([a, b]) => [Math.max(a, IDDB_HEADER[1]), Math.min(b, this.end)]).filter(([a, b]) => b > a);
  }
  // The database's header first, so the progress covers the whole read, database too
  async cpsRead({ iddb, progress, signal }) {
    let img = await this.cpsGet(CodeplugImage.from(new Uint8Array(0)), [IDDB_HEADER], { signal });
    return this.cpsGet(img, [...this.regions, ...iddb ? this.iddbRest(img) : []], { signal, progress });
  }
  cpsReadIddb(img, { progress, signal }) {
    return this.cpsGet(img, this.iddbRest(img), { progress, signal });
  }
  async cpsGet(img, ranges, { signal, progress = () => {
  } }) {
    let total = ranges.reduce((n, [a, b]) => n + b - a, 0), done = 0;
    for (let [a, b] of ranges) {
      let r = await this.link.cpsDump(1, this.base + a, b - a, {
        chunk: this.chunk,
        signal,
        progress: (n) => progress(done + n, total)
      });
      if (!r.complete) throw new TransportError("read_refused", { addr: a });
      img.ensure(b), img.bytes.set(r.data, a), done += b - a, this.moved += b - a;
    }
    return img;
  }
  // The ID database's header alone (iddbBytes() then says what reading the rest takes)
  async readIddbHeader({ signal } = {}) {
    if (this.rt950) return CodeplugImage.blank();
    let img = CodeplugImage.from(new Uint8Array(0));
    return this.fastOr(() => this.fastBlocks(img, [IDDB_HEADER], { signal }).then(() => img), () => this.cpsGet(img, [IDDB_HEADER], { signal }));
  }
  // What a write sends. Fast: the blocks whose CRC on the radio differs from want's (have: the radio's bytes as last
  // read, trusted for a block only where its CRC matches). CPS: the codeplug's bytes that differ from have (null:
  // everything), and with iddb the whole ID database (never read back first: it can be megabytes)
  async plan(want, have, { iddb = !1 } = {}) {
    if (!this.rt950 && isRt950Image(want.bytes)) throw new Error("RT-950 Pro files can only be written to compatible RT-950 Pro firmware.");
    if (this.rt950) {
      if (iddb) throw new Error("RT-950 Pro: downloadable ID databases are not supported.");
      return this.rt950.plan(want, have);
    }
    return this.fastOr(() => this.fastPlan(want, have, { iddb }), () => this.cpsPlan(want, have, { iddb }));
  }
  // fast() with the fast protocol, else cps(); cps() too when the radio refuses a block as out of range. SUMS, READ and
  // BLOCK share that check, so a read or a plan meets it before anything is written
  async fastOr(fast, cps) {
    if (this.fast)
      try {
        return await fast();
      } catch (e) {
        if (this.fl?.readPin || !(e instanceof FastError && e.reason === REASON.RANGE)) throw e;
        note("fast protocol refused a block: the CPS takes over", { error: e.message });
      }
    return cps();
  }
  cpsPlan(want, have, { iddb = !1 } = {}) {
    let plan = changes(want.bytes, have?.bytes ?? null, writeRanges(this.regions));
    iddb && plan.push(...changes(want.bytes, null, iddbRanges(want))), plan.sort((x, y) => x[0] - y[0]);
    let bytes = plan.reduce((n, [, runs]) => n + runs.reduce((m, [, d]) => m + d.length, 0), 0);
    return { plan, bytes };
  }
  // The radio's settings region (debuglink.md 3.13): {region: "ours" | "foreign" | "none", ...}, or null when the
  // radio doesn't say. A foreign region (another firmware's data still there) makes the radio refuse every write
  async storage() {
    if (this.rt950) return { region: "ours", pending: !1 };
    try {
      return await this.link.storageInfo();
    } catch {
      return null;
    }
  }
  // Erase a foreign region and take it; true once the radio reports it ours
  async claimStorage() {
    return this.rt950 ? !0 : this.link.storageClaim();
  }
  // One sector, tried twice: a sector left pending by an interrupted session is refused once and then dropped, and a
  // reply lost on the way is worth one more try (the sector is rewritten whole from the radio's copy, so a repeat is
  // harmless)
  async writeSector(sector, runs) {
    let parts = runs.map(([a, d]) => [this.base + a, d]);
    if (await this.link.cpsWriteParts(this.base + sector, parts)) return;
    let first = this.link.writeFailure;
    if (note("sector write failed, trying again", { sector, ...first }), await sleep(first?.result === "no answer" ? 1500 : 200), this.stream.clear?.(), await this.link.cpsWriteParts(this.base + sector, parts)) return;
    let fail = this.link.writeFailure || first || {};
    throw fail.result === "no answer" ? new TransportError("write_no_answer", { addr: sector, step: fail.what }) : (await this.storage())?.region === "foreign" ? new TransportError("storage_foreign", { addr: sector }) : new TransportError("write_refused", { addr: sector, step: fail.what });
  }
  // Write the plan; throws when the radio refuses a sector
  async write(want, have, { iddb = !1, progress = () => {
  }, signal } = {}) {
    if (!this.rt950 && isRt950Image(want.bytes)) throw new Error("RT-950 Pro files can only be written to compatible RT-950 Pro firmware.");
    if (this.rt950) return this.rt950.write(want, have, { iddb, progress, signal });
    if (iddb && idDbEnd(want.bytes) > this.end) throw new TransportError("iddb_too_big");
    return this.fastOr(() => this.fastWrite(want, have, { iddb, progress, signal }), () => this.cpsWrite(want, have, { iddb, progress, signal }));
  }
  async cpsWrite(want, have, { iddb, progress, signal }) {
    let { plan, bytes: total } = this.cpsPlan(want, have, { iddb }), order = plan, head = iddb ? plan.find(([s]) => s === AREA1) : null;
    head && (await this.writeSector(AREA1, [[AREA1, new Uint8Array(IDDB_HEADER[1] - AREA1).fill(255)]]), order = [...plan.filter((p) => p !== head), head]);
    let done = 0;
    for (let [sector, runs] of order) {
      if (signal?.aborted) throw new TransportError("stopped");
      await this.writeSector(sector, runs), done += runs.reduce((m, [, d]) => m + d.length, 0), progress(done, total);
    }
    return { bytes: total, sectors: plan.length, plan };
  }
  // Read back what a write changed: the fast protocol's blocks by their CRC, the CPS's runs byte by byte
  async verify(want, plan, { progress = () => {
  } } = {}) {
    if (this.rt950) return this.rt950.verify(want, plan, { progress });
    if (plan.fast) return this.fastVerify(plan, { progress });
    let done = 0;
    for (let [, runs] of plan) {
      for (let [a, d] of runs) {
        let r = await this.link.cpsDump(1, this.base + a, d.length, { chunk: this.chunk }), bad = r.data.findIndex((x, i) => x !== d[i] && !(a + i >= VFOS[0] && a + i < VFOS[1]));
        if (bad >= 0) throw new TransportError("verify_failed", { addr: a + bad });
        if (!r.complete) throw new TransportError("verify_incomplete", { addr: a + r.data.length });
      }
      progress(++done, plan.length);
    }
  }
  // --- The fast protocol (cps-fast.md) ---
  // The blocks of ranges into img: blank ones filled, ones whose CRC matches cache copied from it, the rest read
  async fastBlocks(img, ranges, { cache, progress = () => {
  }, signal, done = 0, total = 0 }) {
    let blocks = blocksOf(ranges), sums = await this.fastSums(blocks.map(([a]) => a));
    for (let [a] of blocks) {
      if (signal?.aborted) throw new TransportError("stopped");
      let s = sums.get(a);
      img.ensure(a + BLOCK);
      let c = cache?.bytes.length >= a + BLOCK ? cache.bytes.subarray(a, a + BLOCK) : null;
      s.blank ? img.bytes.fill(255, a, a + BLOCK) : c && crc32(c) === s.crc ? img.bytes.set(c, a) : (img.bytes.set(await this.fl.read(a), a), this.moved += BLOCK), progress(done += BLOCK, total);
    }
    return done;
  }
  // SUMS of the blocks at addrs: a Map addr -> {crc, blank}, in runs of consecutive blocks
  async fastSums(addrs) {
    let out = /* @__PURE__ */ new Map();
    for (let i = 0; i < addrs.length; ) {
      let n = 1;
      for (; i + n < addrs.length && addrs[i + n] === addrs[i] + n * BLOCK; ) n++;
      for (let s of await this.fl.sums(addrs[i], n)) out.set(s.addr, s);
      i += n;
    }
    return out;
  }
  // Whole blocks, so the image also holds the radio's bytes around the ranges (the records after the ID database
  // header): a later read or write matches a block's CRC against it. Nothing writes them back
  async fastRead({ iddb, progress, signal, cache }) {
    let img = CodeplugImage.from(new Uint8Array(0));
    return await this.fastBlocks(img, [IDDB_HEADER], { cache, signal }), this.fastReadIddb(img, { cache, progress, signal, regions: !0, iddb });
  }
  // Whole blocks of the database after its header's block (read whole with the header), and with regions the
  // codeplug's too, in one pass
  async fastReadIddb(img, { cache, progress, signal, regions = !1, iddb = !0 }) {
    let ranges = blocksOf([...regions ? this.regions : [], ...iddb ? this.iddbRest(img) : []]).filter(([a]) => a < IDDB_HEADER[0] || a >= IDDB_HEADER[0] + BLOCK).map(([a]) => [a, a + BLOCK]);
    return await this.fastBlocks(img, ranges, { cache, progress, signal, total: ranges.length * BLOCK }), img;
  }
  // [[addr, bytes]] for every block of ranges whose bytes on the radio differ from want's within the ranges: the
  // radio's own bytes stay outside them (KEEP_OUT, a sector's other contents). A block the ranges fill isn't read
  async fastChanged(want, have, ranges, sums) {
    let out = [];
    for (let [a, parts] of blocksOf(ranges)) {
      let s = sums.get(a), next;
      if (covers(a, parts)) next = new Uint8Array(BLOCK).fill(255);
      else {
        let h = have?.bytes.length >= a + BLOCK ? have.bytes.subarray(a, a + BLOCK) : null;
        next = s.blank ? new Uint8Array(BLOCK).fill(255) : h && crc32(h) === s.crc ? h.slice() : await this.fl.read(a);
      }
      for (let [x, y] of parts) next.set(want.bytes.subarray(x, y), x - a);
      crc32(next) !== s.crc && out.push([a, next]);
    }
    return out;
  }
  async fastPlan(want, have, { iddb = !1 } = {}) {
    let cp = writeRanges(this.regions), db = iddb ? iddbRanges(want) : [];
    want.ensure(Math.max(...[...cp, ...db].map(([, b]) => b)));
    let sums = await this.fastSums(blocksOf([...cp, ...db]).map(([a]) => a)), codeplug = await this.fastChanged(want, have, cp, sums), ids = iddb ? await this.fastChanged(want, have, db, sums) : [];
    ids.length && !ids.some(([a]) => a === AREA1) && ids.unshift([AREA1, want.bytes.slice(AREA1, AREA1 + BLOCK)]);
    let plan = [...codeplug, ...ids];
    plan.fast = !0, plan.codeplug = codeplug.length;
    let bytes = plan.reduce((n, [, b]) => n + (b.every((x) => x === 255) ? 0 : encodedSize(b)), 0);
    return { plan, bytes, blocks: plan.length };
  }
  async fastWrite(want, have, { iddb, progress, signal }) {
    let { plan, bytes } = await this.fastPlan(want, have, { iddb }), codeplug = plan.slice(0, plan.codeplug), ids = plan.slice(plan.codeplug), done = 0, total = plan.length + (ids.length ? 1 : 0), step = () => progress(++done, total), refused = [];
    if (codeplug.length) {
      let staged = this.fast.staging && codeplug.length <= this.fast.stageMax;
      await this.fastSession(staged, codeplug, { signal, step, refused });
    }
    if (ids.length) {
      let head = ids.find(([a]) => a === AREA1), first = head[1].slice();
      first.fill(255, 0, 32);
      let order = [[AREA1, first], ...ids.filter(([a]) => a !== AREA1), head];
      await this.fastSession(!1, order, { signal, step, refused: null });
    }
    for (let a of refused) {
      let runs = changes(want.bytes, null, writeRanges(this.regions).filter(([x, y]) => x < a + BLOCK && y > a).map(([x, y]) => [Math.max(x, a), Math.min(y, a + BLOCK)]));
      for (let [sector, r] of runs) await this.writeSector(sector, r);
    }
    return { bytes, sectors: plan.length, plan };
  }
  async fastSession(staged, blocks, { signal, step, refused }) {
    await this.fl.begin(staged);
    try {
      for (let [a, b] of blocks) {
        if (signal?.aborted) throw new TransportError("stopped");
        try {
          await this.fl.write(a, b);
        } catch (e) {
          if (!refused || !(e instanceof FastError && e.reason === REASON.RANGE)) throw e;
          note("fast write refused a block: the CPS writes it", { addr: a }), refused.push(a);
        }
        step();
      }
      await this.fl.commit();
    } catch (e) {
      throw await this.fl.abort(), e instanceof FastError ? e.status === "no answer" ? new TransportError("write_no_answer", { addr: 0, step: e.what }) : e.reason === REASON.STORAGE ? new TransportError("storage_foreign", { addr: 0 }) : new TransportError("write_refused", { addr: 0, step: `${e.what} (${e.message})` }) : e;
    }
    if (!staged) return;
    let until = Date.now() + 5e3 + blocks.length * 2e3;
    for (; ; ) {
      let st = await this.fl.status();
      if (st.state === 4) return;
      if (st.state === 5) throw new TransportError("write_refused", { addr: 0, step: `commit (reason ${st.reason})` });
      if (Date.now() > until) throw new TransportError("write_no_answer", { addr: 0, step: "commit" });
      await sleep(50);
    }
  }
  // Each written block's CRC on the radio against the bytes written. The VFO pair shows the live VFOs, so a block
  // holding it that differs is read and compared without them
  async fastVerify(plan, { progress }) {
    let sums = await this.fastSums(plan.map(([a]) => a).sort((x, y) => x - y)), done = 0;
    for (let [a, b] of plan) {
      if (sums.get(a).crc !== crc32(b)) {
        let live = a < VFOS[1] && a + BLOCK > VFOS[0] ? await this.fl.read(a) : null, bad = live ? live.findIndex((x, i) => x !== b[i] && !(a + i >= VFOS[0] && a + i < VFOS[1])) : 0;
        if (bad >= 0) throw new TransportError("verify_failed", { addr: a + bad });
      }
      progress(++done, plan.length);
    }
  }
  // End the session: the radio reloads the codeplug (C 5) and shows the new channels without a restart
  async finish() {
    if (this.rt950) return this.rt950.finish();
    await this.link.cpsClose();
  }
  async close() {
    this.endProtectedRead();
    try {
      await this.stream.close?.();
    } catch {
    }
  }
  // The radio's port went away since it was opened (unplugged, or the radio restarted and came back as a new port):
  // nothing sent on this transport reaches it any more
  get lost() {
    return !!this.stream.lost;
  }
};
function encodedSize(b) {
  return encodeBlock(b).length;
}
function estimate(n, cable, blocks = 0, bluetooth = !1) {
  return Math.ceil(n / (bluetooth ? 1e3 : cable ? 9e3 : 15e4) + blocks * 0.15) + 1;
}

export {
  decode,
  empty,
  encode,
  TransportError,
  VFOS,
  IDENTITY,
  keepIdentity,
  writeRanges,
  iddbRanges,
  idDbEnd,
  blocksOf,
  changes,
  CpsSerial,
  estimate
};
