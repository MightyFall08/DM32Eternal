// flasher/bytes.js
var hex = (n, width = 8) => "0x" + (n >>> 0).toString(16).toUpperCase().padStart(width, "0");
function toHex(bytes) {
  let s = "";
  for (let b of bytes) s += b.toString(16).padStart(2, "0");
  return s;
}
function fromHex(s) {
  let out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(2 * i, 2), 16);
  return out;
}
async function sha256(bytes) {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}
var u32le = (b, off) => (b[off] | b[off + 1] << 8 | b[off + 2] << 16 | b[off + 3] << 24) >>> 0, u16le = (b, off) => b[off] | b[off + 1] << 8, u16be = (b, off) => b[off] << 8 | b[off + 1];
function le32(n) {
  return new Uint8Array([n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255]);
}
function be32(n) {
  return new Uint8Array([n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255]);
}
function concat(...parts) {
  let n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n), o = 0;
  for (let p of parts)
    out.set(p, o), o += p.length;
  return out;
}
function startsWith(bytes, ascii2) {
  for (let i = 0; i < ascii2.length; i++) if (bytes[i] !== ascii2.charCodeAt(i)) return !1;
  return !0;
}
function equal(a, b) {
  if (a.length !== b.length) return !1;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return !1;
  return !0;
}
var crcTable = null;
function crc32(bytes, crc = 0) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  crc = ~crc >>> 0;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ crc >>> 8;
  return ~crc >>> 0;
}
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// flasher/lz4.js
var Lz4Error = class extends Error {
};
function decodeBlock(src, size) {
  let out = new Uint8Array(size), i = 0, o = 0, n = src.length, ext = (v) => {
    for (; ; ) {
      if (i >= n) throw new Lz4Error("truncated LZ4 block");
      let b = src[i++];
      if (v += b, b !== 255) return v;
    }
  };
  for (; i < n; ) {
    let tok = src[i++], lit = tok >> 4;
    if (lit === 15 && (lit = ext(lit)), i + lit > n || o + lit > size) throw new Lz4Error("corrupt LZ4 block");
    if (out.set(src.subarray(i, i + lit), o), i += lit, o += lit, i >= n) break;
    if (i + 2 > n) throw new Lz4Error("truncated LZ4 block");
    let off = src[i] | src[i + 1] << 8;
    i += 2;
    let ml = tok & 15;
    if (ml === 15 && (ml = ext(ml)), ml += 4, off === 0 || off > o || o + ml > size) throw new Lz4Error("corrupt LZ4 block");
    for (let k = 0; k < ml; k++, o++) out[o] = out[o - off];
  }
  if (o !== size) throw new Lz4Error(`LZ4 block decodes to ${o} bytes, wanted ${size}`);
  return out;
}
function encodeBlock(src) {
  let out = [], seen = /* @__PURE__ */ new Map(), ip = 0, anchor = 0, n = src.length, ext = (v) => {
    for (; v >= 255; )
      out.push(255), v -= 255;
    out.push(v);
  }, literals = (from, to) => {
    for (let k = from; k < to; k++) out.push(src[k]);
  };
  for (; n >= 13 && ip <= n - 12; ) {
    let key = (src[ip] | src[ip + 1] << 8 | src[ip + 2] << 16 | src[ip + 3] << 24) >>> 0, ref = seen.get(key);
    if (seen.set(key, ip), ref !== void 0 && ip - ref < 65536) {
      let ml = 4;
      for (; ip + ml < n - 5 && src[ref + ml] === src[ip + ml]; ) ml++;
      let lit2 = ip - anchor;
      out.push(Math.min(lit2, 15) << 4 | Math.min(ml - 4, 15)), lit2 >= 15 && ext(lit2 - 15), literals(anchor, ip), out.push(ip - ref & 255, ip - ref >> 8), ml - 4 >= 15 && ext(ml - 19), ip += ml, anchor = ip;
      continue;
    }
    ip++;
  }
  let lit = n - anchor;
  return out.push(Math.min(lit, 15) << 4), lit >= 15 && ext(lit - 15), literals(anchor, n), Uint8Array.from(out);
}

// diag.js
var events = [], errors = [], recs = /* @__PURE__ */ new WeakMap(), current = null, started = Date.now(), info = { tool: "", version: "" }, contextFn = () => ({}), sink = null;
function configure({ tool, version, context: context2 } = {}) {
  tool !== void 0 && (info.tool = tool), version !== void 0 && (info.version = version), context2 && (contextFn = context2);
}
function setSink(fn) {
  sink = fn;
}
var since = () => Date.now() - started;
function push(e) {
  events.push(e), events.length > 1500 && events.splice(0, events.length - 1500);
}
function note(text2, data) {
  push({ t: since(), kind: "note", text: String(text2).slice(0, 300), ...data !== void 0 ? { data: plain(data) } : {} }), globalThis.console?.debug && console.debug("[rfoundry]", text2, ...data !== void 0 ? [data] : []);
}
function wire(text2) {
  push({ t: since(), kind: "wire", text: text2 });
}
function expected(e) {
  return e?.name === "NotFoundError" || e?.name === "AbortError" || e?.code === "stopped" || e?.message === "stopped";
}
function error(stage, e, extra) {
  if (e && typeof e == "object" && recs.has(e))
    return current = recs.get(e), current;
  let rec = { t: since(), stage, ...describe(e), ...extra !== void 0 ? { extra: plain(extra) } : {}, expected: expected(e) };
  e && typeof e == "object" && recs.set(e, rec), current = rec, errors.push(rec), errors.length > 50 && errors.shift(), push({ t: rec.t, kind: "error", text: `${stage}: ${rec.message}` }), globalThis.console?.error && console.error(`[rfoundry] ${stage} failed:`, e, ...extra !== void 0 ? [extra] : []);
  try {
    sink?.(rec, e);
  } catch {
  }
  return rec;
}
function describe(e, depth = 0) {
  if (!e || typeof e != "object") return { name: typeof e, message: String(e) };
  let out = { name: e.name || e.constructor?.name || "Error", message: String(e.message ?? e) };
  return e.code !== void 0 && (out.code = e.code), e.params && Object.keys(e.params).length && (out.params = plain(e.params)), e.stack && (out.stack = String(e.stack).split(`
`).slice(0, 30).join(`
`)), e.cause !== void 0 && depth < 4 && (out.cause = describe(e.cause, depth + 1)), out;
}
function plain(v, depth = 0) {
  if (v == null || typeof v == "boolean" || typeof v == "string") return v;
  if (typeof v == "number") return Number.isFinite(v) ? v : String(v);
  if (typeof v == "bigint") return v.toString();
  if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return `<${v.byteLength} bytes>`;
  if (v instanceof Error) return describe(v);
  if (depth > 4) return "\u2026";
  if (Array.isArray(v)) return v.slice(0, 50).map((x) => plain(x, depth + 1));
  if (typeof v == "object") {
    let o = {};
    for (let [k, x] of Object.entries(v).slice(0, 60)) typeof x != "function" && (o[k] = plain(x, depth + 1));
    return o;
  }
  return String(v);
}
function environment() {
  let n = globalThis.navigator || {}, env = {
    userAgent: n.userAgent || "",
    platform: n.userAgentData?.platform || n.platform || "",
    brands: n.userAgentData?.brands?.map((b) => `${b.brand} ${b.version}`) || [],
    mobile: n.userAgentData?.mobile ?? null,
    languages: n.languages ? [...n.languages] : [],
    webSerial: "serial" in n,
    webUsb: "usb" in n,
    online: n.onLine ?? null,
    timeZone: (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        return "";
      }
    })()
  };
  return globalThis.screen && (env.screen = `${screen.width}x${screen.height}@${globalThis.devicePixelRatio || 1}`), globalThis.location && (env.page = location.pathname + location.hash), env;
}
function context() {
  try {
    return plain(contextFn());
  } catch (e) {
    return { failed: String(e?.message || e) };
  }
}
function report(description = "") {
  return {
    format: "rfoundry-bug-report/1",
    tool: info.tool,
    version: info.version,
    created: (/* @__PURE__ */ new Date()).toISOString(),
    sessionSeconds: Math.round(since() / 1e3),
    description,
    environment: environment(),
    context: context(),
    errors: errors.slice(),
    log: events.slice()
  };
}
var currentError = () => current;
function trail(n = 20) {
  return events.filter((e) => e.kind !== "wire" && !String(e.text).startsWith("shown:")).slice(-n).map((e) => {
    let line = `${(e.t / 1e3).toFixed(1)}s ${e.text}${e.data === void 0 ? "" : ` ${JSON.stringify(e.data)}`}`.replace(/(serial["\s:=]+)(?=[0-9a-z]*\d)[0-9a-z]{6,}/gi, "$1[serial]");
    return line.length > 300 ? `${line.slice(0, 299)}\u2026` : line;
  });
}
var SIZE_KEYS = /* @__PURE__ */ new Set(["size", "len", "length", "bytes", "total", "received"]), SIZE_FIELD = new RegExp(`"(?:${[...SIZE_KEYS].join("|")})":$`);
function scrub(text2) {
  return String(text2).replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]").replace(/\b(?:[A-Z]{1,2}|\d[A-Z]|[A-Z]\d)\d[A-Z]{1,4}\b/g, "[call]").replace(/(?<![\w.x])\d{6,8}(?![\w.])/g, (id, at, all) => SIZE_FIELD.test(all.slice(Math.max(0, at - 12), at)) ? id : "[id]");
}

// flasher/usbserial.js
function usbSerialNeeded(nav = globalThis.navigator) {
  return !!nav?.usb && /Android/i.test(nav.userAgentData?.platform || nav.userAgent || "");
}
var wakeLock = null, openPorts = 0;
async function holdScreen() {
  if (!(!openPorts || wakeLock || globalThis.document?.visibilityState !== "visible"))
    try {
      wakeLock = await navigator.wakeLock?.request("screen"), wakeLock?.addEventListener("release", () => {
        wakeLock = null;
      });
    } catch {
    }
}
var watching = !1;
function portOpened() {
  !watching && typeof globalThis.document?.addEventListener == "function" && (document.addEventListener("visibilitychange", holdScreen), watching = !0), openPorts++, holdScreen();
}
function portClosed() {
  --openPorts > 0 || (openPorts = 0, wakeLock?.release().catch(() => {
  }), wakeLock = null);
}
function ftdiDivisor(baud) {
  let eighths = Math.round(24e6 / baud);
  if (eighths <= 8) return { value: 0, index: 0 };
  if (eighths <= 12) return { value: 1, index: 0 };
  let frac = [0, 3, 2, 4, 1, 5, 6, 7][eighths & 7];
  return { value: eighths >> 3 & 16383 | (frac & 3) << 14, index: frac >> 2 };
}
function lineCoding(baud) {
  let b = new Uint8Array(7);
  return new DataView(b.buffer).setUint32(0, baud, !0), b[6] = 8, b;
}
function ftdiPayload(data, packetSize) {
  let out = [];
  for (let i = 0; i < data.length; i += packetSize) out.push(data.subarray(i + 2, Math.min(i + packetSize, data.length)));
  let n = out.reduce((a, p) => a + p.length, 0), r = new Uint8Array(n), o = 0;
  for (let p of out)
    r.set(p, o), o += p.length;
  return r;
}
var bulk = (alt, dir) => alt.endpoints.find((e) => e.type === "bulk" && e.direction === dir);
function serialLayout(device) {
  let ifaces = device.configuration?.interfaces || [];
  if (device.vendorId === 1027) {
    let alt = ifaces[0]?.alternates[0];
    return !alt || !bulk(alt, "in") || !bulk(alt, "out") ? null : {
      kind: "ftdi",
      claim: [ifaces[0].interfaceNumber],
      data: ifaces[0].interfaceNumber,
      alt: alt.alternateSetting,
      in: bulk(alt, "in"),
      out: bulk(alt, "out"),
      control: 0
    };
  }
  let comm = ifaces.find((i) => i.alternates.some((a) => a.interfaceClass === 2 && a.interfaceSubclass === 2)), next = comm && ifaces.find((i) => i.interfaceNumber === comm.interfaceNumber + 1);
  for (let i of next ? [next, ...ifaces.filter((x) => x !== next)] : ifaces) {
    let alt = i.alternates.find((a) => a.interfaceClass === 10 && bulk(a, "in") && bulk(a, "out"));
    if (comm && alt) return {
      kind: "acm",
      claim: [comm.interfaceNumber, i.interfaceNumber],
      data: i.interfaceNumber,
      alt: alt.alternateSetting,
      in: bulk(alt, "in"),
      out: bulk(alt, "out"),
      control: comm.interfaceNumber
    };
  }
  return null;
}
var UsbSerialPort = class {
  constructor(device) {
    this.device = device, this.readable = null, this.writable = null, this.isOpen = !1, this.held = !1;
  }
  getInfo() {
    return { usbVendorId: this.device.vendorId, usbProductId: this.device.productId };
  }
  // As Web Serial: open() on an open port is an InvalidStateError (SerialStream.open closes it and opens again). A
  // failure part way leaves the device closed, so trying again starts clean.
  async open({ baudRate = 115200 } = {}) {
    if (this.isOpen) throw new DOMException("The port is already open.", "InvalidStateError");
    let d = this.device, l = null;
    try {
      if (d.opened || await d.open(), d.configuration || await d.selectConfiguration(1), l = serialLayout(d), !l) throw new DOMException("Not a serial device this page can drive.", "NotSupportedError");
      for (let n of l.claim) await d.claimInterface(n);
      l.alt && await d.selectAlternateInterface(l.data, l.alt), l.kind === "ftdi" ? await this.ftdiSetup(baudRate) : await this.acmSetup(l, baudRate);
    } catch (e) {
      for (let n of l?.claim || [])
        try {
          await d.releaseInterface(n);
        } catch {
        }
      try {
        await d.close();
      } catch {
      }
      throw e;
    }
    this.layout = l, this.closing = !1, this.isOpen = !0, this.readable = this.makeReadable(l), this.writable = new WritableStream({ write: (chunk) => this.send(l, chunk) }), this.held = !0, portOpened();
  }
  // A bulk OUT transfer can end short or stall; the rest is sent again, never skipped: a dropped byte in a codeplug or
  // firmware write is a corrupt radio
  async send(l, chunk) {
    let d = this.device, data = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk.buffer ?? chunk, chunk.byteOffset ?? 0, chunk.byteLength), stalls = 0;
    for (; data.length; ) {
      let r = await d.transferOut(l.out.endpointNumber, data), n = r.bytesWritten ?? (r.status === "ok" ? data.length : 0);
      if (data = data.subarray(n), r.status === "stall" && stalls++ < 3) {
        await d.clearHalt("out", l.out.endpointNumber);
        continue;
      }
      if (r.status !== "ok") throw new DOMException(`USB write ${r.status}`, "NetworkError");
      if (!n && data.length) throw new DOMException("USB write sent nothing", "NetworkError");
    }
  }
  acmSetup(l, baud) {
    return this.acmLines(l, 3, lineCoding(baud));
  }
  async acmLines(l, lines, coding = null) {
    let setup = (request, value) => ({ requestType: "class", recipient: "interface", request, value, index: l.control });
    coding && await this.device.controlTransferOut(setup(32, 0), coding), await this.device.controlTransferOut(setup(34, lines));
  }
  ftdiOut(request, value, index = 0) {
    return this.device.controlTransferOut({ requestType: "vendor", recipient: "device", request, value, index });
  }
  ftdiModem(lines) {
    return this.ftdiOut(1, lines);
  }
  async ftdiSetup(baud) {
    let div = ftdiDivisor(baud);
    await this.ftdiOut(0, 0), await this.ftdiOut(3, div.value, div.index), await this.ftdiOut(4, 8), await this.ftdiOut(2, 0), await this.ftdiModem(771);
    try {
      await this.ftdiOut(9, 2);
    } catch {
    }
  }
  // Bulk IN transfers stay queued on the device whether or not the page is reading: an FTDI chip keeps 256 bytes,
  // 22 ms at 115200 baud, and drops the rest when no transfer is pending (frame checksum errors in a backup over a cable
  // from a phone whose tab went to the background, 2026-11-01). Transfers on one endpoint complete in order. An empty
  // result (an FTDI status-only packet) is skipped; a stall is cleared and read on, anything else ends the stream.
  makeReadable(l) {
    let d = this.device, pending = [], submit = () => pending.push(d.transferIn(l.in.endpointNumber, 4096).then((r) => ({ r }), (e) => ({ e }))), stream = new ReadableStream({
      start: () => {
        for (let i = 0; i < 4; i++) submit();
      },
      pull: async (ctl) => {
        for (; ; ) {
          let { r, e } = await pending.shift();
          if (e)
            return this.closing ? ctl.close() : (this.readable === stream && (this.readable = null), ctl.error(new DOMException(String(e?.message || e), "NetworkError")));
          if (r.status === "stall" && await d.clearHalt("in", l.in.endpointNumber), submit(), r.status !== "ok" || !r.data) continue;
          let data = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
          if (l.kind === "ftdi" && (data = ftdiPayload(data, l.in.packetSize)), data.length) return ctl.enqueue(data.slice());
        }
      }
    }, { highWaterMark: 64 });
    return stream;
  }
  // As Web Serial: a port whose readable or writable is locked (a reader or writer still holds it) refuses to close,
  // so another SerialStream reading it isn't cut off. DTR and RTS drop as when an OS driver closes the port: the
  // radio sees the host go. Releasing the interfaces ends a pending transferIn, which closes the readable (closing
  // set first).
  async close() {
    if (this.readable?.locked || this.writable?.locked) throw new DOMException("A stream of the port is locked.", "InvalidStateError");
    if (!this.isOpen) return;
    let l = this.layout, d = this.device;
    this.closing = !0, this.isOpen = !1, this.readable = null, this.writable = null, this.held && (this.held = !1, portClosed());
    try {
      l.kind === "ftdi" ? await this.ftdiModem(768) : await this.acmLines(l, 0);
    } catch {
    }
    for (let n of l.claim)
      try {
        await d.releaseInterface(n);
      } catch {
      }
    try {
      await d.close();
    } catch {
    }
  }
}, ports = /* @__PURE__ */ new WeakMap(), portOf = (device) => (ports.has(device) || ports.set(device, new UsbSerialPort(device)), ports.get(device)), usbFilters = (filters = []) => filters.filter((f) => f.usbVendorId !== void 0).map((f) => f.usbProductId === void 0 ? { vendorId: f.usbVendorId } : { vendorId: f.usbVendorId, productId: f.usbProductId }), usbSerial = {
  async requestPort({ filters } = {}) {
    return portOf(await navigator.usb.requestDevice({ filters: usbFilters(filters) }));
  },
  async getPorts() {
    return (await navigator.usb.getDevices()).map(portOf);
  }
};
function serialApi() {
  return usbSerialNeeded() ? usbSerial : navigator.serial;
}

// flasher/adapter.js
var CHIPS = /* @__PURE__ */ new Map([[1027, "FTDI"], [6790, "CH340"], [4292, "CP210x"], [1659, "PL2303"]]), AIOC = [
  { usbVendorId: 4617, usbProductId: 29576 },
  { usbVendorId: 3468, usbProductId: 12 }
], K4Y = { usbVendorId: 8448, usbProductId: 40541 }, isK4Y = (vid, pid) => vid === K4Y.usbVendorId && pid === K4Y.usbProductId, CABLES = [...Array.from(CHIPS.keys(), (usbVendorId) => ({ usbVendorId })), ...AIOC, K4Y], RADIO_USB = { vid: 8137, pid: 148 }, id16 = (n) => Number.isInteger(n) && n >= 0 && n <= 65535 ? n : null;
function chipOf(vid, pid) {
  return isK4Y(vid, pid) ? "RT Systems USB-K4Y" : vid === RADIO_USB.vid && pid === RADIO_USB.pid ? "radio USB" : AIOC.some(({ usbVendorId, usbProductId }) => vid === usbVendorId && pid === usbProductId) ? "AIOC" : CHIPS.get(vid) || (vid === null ? "" : "other");
}
function fromSerialInfo(info2) {
  let vid = id16(info2?.usbVendorId), pid = id16(info2?.usbProductId);
  return vid === null ? null : { vid, pid, chip: chipOf(vid, pid), product: "" };
}
function fromUsbDevice(dev) {
  let vid = id16(dev?.vendorId), pid = id16(dev?.productId);
  return vid === null ? null : { vid, pid, chip: vid === 1155 && pid === 57105 ? "DFU bootloader" : chipOf(vid, pid), product: String(dev.productName || "").slice(0, 64) };
}
var isCh340 = (a) => a?.vid === 6790, usbSerialChip = (info2) => CHIPS.has(id16(info2?.usbVendorId)) || isK4Y(info2?.usbVendorId, info2?.usbProductId);
function describe2(a) {
  if (!a) return "";
  let x = (n) => n == null ? "????" : n.toString(16).padStart(4, "0");
  return `${x(a.vid)}:${x(a.pid)} ${a.chip}${a.product ? ` '${a.product}'` : ""}`.trim();
}

// flasher/link.js
var RFOUNDRY_USB = { usbVendorId: 8137, usbProductId: 148 }, RFOUNDRY_NET = { vendorId: 8137, productId: 150 }, SOF1 = 165, SOF2 = 90, CMD = { PING: 1, VERSION: 2, INFO_CHIP: 11, READ_MEM: 12, STORAGE: 15, HWOPT: 33 }, DL_UNAVAILABLE = 4, LinkError = class extends Error {
}, CableError = class extends Error {
  constructor(code, message) {
    super(message), this.name = "CableError", this.code = code;
  }
};
function browserErrorKey(e) {
  let raw = e?.message || String(e);
  switch (e?.name) {
    case "NotFoundError":
      return /disconnect/i.test(raw) ? "flash.err.disconnected" : "flash.err.no_device";
    // "Access denied" on opening a USB device is the device's driver or another program (Windows without WinUSB), not the page
    // "Must be handling a user gesture": the port chooser opens only on a click, and the click was spent on an earlier wait
    // (a lost port closing, a slow check): clicking again works
    case "SecurityError":
      return /access denied/i.test(raw) ? "flash.err.usb_busy" : /user gesture/i.test(raw) ? "flash.err.gesture" : "flash.err.security";
    case "InvalidStateError":
      return "flash.err.port_open";
    case "NotAllowedError":
      return "flash.err.not_allowed";
    case "NetworkError":
      return /open serial port/i.test(raw) ? "flash.err.port_busy" : /claim|access denied/i.test(raw) ? "flash.err.usb_busy" : "flash.err.connection_lost";
    case "BufferOverrunError":
    case "BreakError":
    case "FramingError":
    case "ParityError":
      return "flash.err.connection_lost";
    // usbserial.js on a USB-serial chip it has no driver for (CH340, CP210x, PL2303)
    case "NotSupportedError":
      return /serial device this page/i.test(raw) ? "flash.err.usb_chip" : null;
    default:
      return null;
  }
}
var serialSupported = () => typeof navigator < "u" && ("serial" in navigator || usbSerialNeeded());
function crc16(data, crc = 65535) {
  for (let b of data) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 32768 ? (crc << 1 ^ 4129) & 65535 : crc << 1 & 65535;
  }
  return crc;
}
function frame(cmd, seq, payload = new Uint8Array(0)) {
  let body = concat(new Uint8Array([cmd, seq, payload.length & 255, payload.length >> 8]), payload), c = crc16(body);
  return concat(new Uint8Array([SOF1, SOF2]), body, new Uint8Array([c & 255, c >> 8]));
}
function parseFrames(buf) {
  let out = [], i = 0;
  for (; i + 8 <= buf.length; ) {
    if (buf[i] !== SOF1 || buf[i + 1] !== SOF2) {
      i++;
      continue;
    }
    let n = u16le(buf, i + 4), e = i + 8 + n;
    if (e > buf.length) break;
    let body = buf.subarray(i + 2, i + 6 + n);
    u16le(buf, i + 6 + n) === crc16(body) ? (out.push({ cmd: buf[i + 2], seq: buf[i + 3], payload: buf.slice(i + 6, i + 6 + n), end: e }), i = e) : i++;
  }
  return out;
}
function parseKv(text2) {
  let out = {};
  for (let line of text2.split(`
`)) {
    let k = line.indexOf("=");
    k > 0 && (out[line.slice(0, k).trim()] = line.slice(k + 1).trim());
  }
  return out;
}
var SOFT_READ_ERRORS = /* @__PURE__ */ new Set(["FramingError", "ParityError", "BreakError", "BufferOverrunError"]), GLITCH_BURST = 20, GLITCH_PAUSE = 20, GLITCH_NOTE = 100, limits = { open: 1e4, write: 5e3, sendCheck: 1500 }, SEND_CHECK_BYTES = 8192, SEND_CHECK_CHUNK = 256, MAC_PACKET = 64, MAC_GAP_MS = 5;
function pacedCable(port) {
  let nav = globalThis.navigator;
  return /^Mac/i.test(nav?.userAgentData?.platform || nav?.platform || "") && !(port instanceof UsbSerialPort) && usbSerialChip(port.getInfo?.());
}
async function writePaced(writer, data, deadline) {
  for (let i = 0; i < data.length; i += MAC_PACKET) {
    i && await sleep(MAC_GAP_MS);
    let remaining = deadline - Date.now();
    if (remaining <= 0 || await within(writer.write(data.subarray(i, i + MAC_PACKET)), remaining) === LATE)
      return LATE;
  }
}
var OUT_SETTLE = 150, OUT_WAIT_MAX = 3e3, lineMs = (bytes, baudRate) => Math.ceil(bytes * 10 * 1e3 / (baudRate || 115200)), LATE_GRACE = 500, LATE = Symbol("late");
async function within(p, ms) {
  let timer;
  p.catch(() => {
  });
  let late = new Promise((r) => {
    timer = setTimeout(() => r(LATE), ms);
  });
  try {
    let first = await Promise.race([p, late]);
    return first !== LATE ? first : await Promise.race([p, sleep(LATE_GRACE).then(() => LATE)]);
  } finally {
    clearTimeout(timer);
  }
}
var SerialStream = class _SerialStream {
  constructor(port) {
    this.port = port, this.paced = pacedCable(port), this.buf = new Uint8Array(0), this.closed = !1, this.lost = !1, this.fault = null, this.lineErrors = 0, this.received = 0, this.first = new Uint8Array(0), this.outUntil = 0;
  }
  static async request() {
    let port = await serialApi().requestPort({ filters: [RFOUNDRY_USB] });
    return _SerialStream.open(port);
  }
  // Any serial port (USB-serial programming cables on radios without USB)
  static async requestAny() {
    return _SerialStream.open(await serialApi().requestPort());
  }
  // Chrome's default 255 byte buffer stops the USB reads whenever the page is busy for a moment; the radio gives up
  // on a reply the host doesn't take for a while (drivers/usb/usb_device.c), so a 2 KB read could lose its tail
  // A USB-serial programming cable gets the send check first (sendsData): one whose adapter takes no data fails here,
  // as a cable fault, instead of in a later step as a radio that never answers
  static async open(port, baudRate = 115200) {
    let opening = (p) => within(p, limits.open).then((r) => {
      if (r === LATE)
        throw note("serial port did not open", `${limits.open} ms`), new CableError("stalled", `the port did not open within ${Math.round(limits.open / 1e3)} s`);
    }), openFresh = async (opts) => {
      try {
        await opening(port.open(opts));
      } catch (e) {
        if (e?.name !== "InvalidStateError") throw e;
        try {
          await port.close();
        } catch {
          throw e;
        }
        note("serial port was still open: closed and opened again"), await opening(port.open(opts));
      }
    };
    if (usbSerialChip(port.getInfo?.()) && !(port instanceof UsbSerialPort)) {
      await openFresh({ baudRate, bufferSize: SEND_CHECK_CHUNK });
      let sent;
      try {
        sent = await sendsData(port, baudRate);
      } finally {
        try {
          await within(port.close(), limits.write) === LATE && note("serial port did not close after the send check", `${limits.write} ms`);
        } catch (e) {
          note("serial port did not close after the send check", String(e?.message || e));
        }
      }
      if (!sent.ok)
        throw note("serial send check failed", `${sent.bytes} of ${SEND_CHECK_BYTES} bytes taken in ${sent.ms} ms`), new CableError("stalled", `the cable took ${sent.bytes} of ${SEND_CHECK_BYTES} bytes and then nothing more`);
    }
    await openFresh({ baudRate, bufferSize: 65536 });
    let s = new _SerialStream(port);
    return s.baud = baudRate, s.pumping = s.pump(), s;
  }
  async pump() {
    let glitches = 0;
    for (; !this.closed && this.port.readable; ) {
      this.reader = this.port.readable.getReader();
      try {
        for (; ; ) {
          let { value, done } = await this.reader.read();
          if (done) break;
          value.length && (glitches = 0), this.buf = concat(this.buf, value), this.received += value.length, this.first.length < 16 && (this.first = concat(this.first, value.subarray(0, 16 - this.first.length)));
        }
      } catch (e) {
        let soft = SOFT_READ_ERRORS.has(e?.name);
        if (soft && glitches++, soft && this.lineErrors++, !this.closed && (!soft || glitches <= GLITCH_BURST || glitches % GLITCH_NOTE === 0) && note(soft ? `serial read error${glitches > 1 ? ` (${glitches} in a row)` : ""}, reading on` : "serial read stopped", String(e?.message || e)), !soft) break;
      } finally {
        this.reader.releaseLock();
      }
      glitches > GLITCH_BURST && await sleep(GLITCH_PAUSE);
    }
    this.closed || (this.lost = !0);
  }
  // A port whose device went away has no writable: that is a lost connection (errorKey), not a TypeError. A write
  // the adapter never takes (its driver hung, its USB endpoint stalled) ends as a cable fault after limits.write
  // and its time on the line, instead of holding the page for good; what is still queued is dropped, and the
  // stream takes no more writes: the cable is opened afresh
  async write(data) {
    if (this.fault) throw this.fault;
    if (!this.port.writable) throw new DOMException("The device has been lost.", "NetworkError");
    let w = this.port.writable.getWriter();
    this.outUntil = Math.max(Date.now(), this.outUntil) + lineMs(data.length, this.baud);
    try {
      let split = this.paced && data.length > MAC_PACKET, ms = limits.write + lineMs(data.length, this.baud) + (split ? Math.ceil(data.length / MAC_PACKET) * MAC_GAP_MS : 0);
      if ((split ? await writePaced(w, data, Date.now() + ms) : await within(w.write(data), ms)) === LATE)
        throw this.fault = new CableError("stalled", `the cable took no data for ${Math.round(ms / 1e3)} s`), note("serial write stalled", `${data.length} bytes, ${ms} ms`), Promise.resolve(w.abort?.()).catch(() => {
        }), this.fault;
    } finally {
      try {
        w.releaseLock();
      } catch {
      }
    }
  }
  clear() {
    this.buf = new Uint8Array(0);
  }
  take(n) {
    let out = this.buf.slice(0, n);
    return this.buf = this.buf.slice(n), out;
  }
  // The port closes only once the pump has let go of its reader: WebSerial refuses to close a port whose stream is
  // still locked, and a port left open fails the next connection with "The port is already open"
  // What was written leaves first (OUT_SETTLE): a port closed with data going out can stop a cable for good. Not after
  // a stalled write: nothing leaves then
  async close() {
    this.closed = !0;
    let wait = Math.min(this.outUntil + OUT_SETTLE - Date.now(), OUT_WAIT_MAX);
    !this.fault && wait > 0 && await sleep(wait);
    try {
      await this.reader?.cancel();
    } catch {
    }
    await Promise.race([this.pumping, sleep(2e3)]);
    try {
      await this.port.close();
    } catch (e) {
      note("serial port did not close", String(e?.message || e));
    }
  }
};
async function sendsData(port, baudRate = 115200) {
  let w = port.writable.getWriter(), paced = pacedCable(port), chunk = new Uint8Array(paced ? MAC_PACKET : SEND_CHECK_CHUNK).fill(255), t0 = Date.now(), until = t0 + lineMs(SEND_CHECK_BYTES, baudRate) + limits.sendCheck + (paced ? SEND_CHECK_BYTES / MAC_PACKET * MAC_GAP_MS : 0), bytes = 0;
  try {
    for (; bytes < SEND_CHECK_BYTES && (paced && bytes && await sleep(MAC_GAP_MS), !(Date.now() >= until || await within(w.write(chunk), Math.max(1, until - Date.now())) === LATE)); )
      bytes += chunk.length;
  } finally {
    bytes < SEND_CHECK_BYTES && await within(Promise.resolve(w.abort?.()), 1e3);
    try {
      w.releaseLock();
    } catch {
    }
  }
  let ms = Date.now() - t0;
  return bytes >= SEND_CHECK_BYTES && await sleep(Math.max(0, lineMs(SEND_CHECK_BYTES, baudRate) - ms) + OUT_SETTLE), { ok: bytes >= SEND_CHECK_BYTES, bytes, ms };
}
var CPS_RETRY_WAIT = [300, 1e3, 2e3, 3e3], Link = class {
  constructor(stream, { timeout = 1500 } = {}) {
    this.s = stream, this.timeout = timeout, this.seq = 64;
  }
  async waitFor(test, timeout = this.timeout) {
    let until = Date.now() + timeout;
    for (; ; ) {
      if (this.s.lost) throw this.s.fault || new DOMException("The radio connection was lost.", "NetworkError");
      let r = test(this.s.buf);
      if (r !== void 0) return r;
      if (Date.now() > until) return;
      await sleep(2);
    }
  }
  // ---- debug link
  async request(cmd, payload = new Uint8Array(0)) {
    this.seq = this.seq + 1 & 255;
    let seq = this.seq;
    this.s.clear(), await this.s.write(frame(cmd, seq, payload));
    let reply = await this.waitFor((buf) => parseFrames(buf).find((f) => f.seq === seq && (f.cmd === (cmd | 128) || f.cmd === 255)));
    if (!reply)
      throw wire(`cmd 0x${cmd.toString(16)} seq ${seq} len ${payload.length}: no answer`), new LinkError(`no answer to command 0x${cmd.toString(16)}`);
    if (this.s.take(reply.end), wire(`cmd 0x${cmd.toString(16)} seq ${seq} len ${payload.length}: status ${reply.payload[0]} len ${reply.payload.length}`), !reply.payload.length || reply.payload[0] !== 0)
      throw Object.assign(new LinkError(`command 0x${cmd.toString(16)}: status ${reply.payload[0]}`), { status: reply.payload[0] });
    return reply.payload.subarray(1);
  }
  async version() {
    return parseKv(new TextDecoder().decode(await this.request(CMD.VERSION)));
  }
  // HWOPT LIST (debuglink.md 3.25): [{name, value (-1: none stored), restart, choices, state}]; state ok, ask,
  // restart or hidden (a firmware without the key: ask while nothing is stored, else ok)
  async hwopts() {
    let kv = parseKv(new TextDecoder().decode(await this.request(CMD.HWOPT, new Uint8Array([0]))));
    return Array.from({ length: Number(kv["hwopt.count"] || 0) }, (_, i) => {
      let value = Number(kv[`hwopt.${i}.value`] ?? -1);
      return {
        name: kv[`hwopt.${i}.name`] || "",
        value,
        restart: kv[`hwopt.${i}.restart`] === "1",
        choices: (kv[`hwopt.${i}.choices`] || "").split("|"),
        state: kv[`hwopt.${i}.state`] || (value < 0 ? "ask" : "ok")
      };
    });
  }
  // HWOPT SET: store a choice (LinkError status 7 when the radio refuses: transmitting, or the board can't store it)
  async hwoptSet(option, choice) {
    await this.request(CMD.HWOPT, new Uint8Array([1, option, choice]));
  }
  // INFO_CHIP (debuglink.md 3.9), offsets after the status byte
  async chip() {
    let r = await this.request(CMD.INFO_CHIP);
    return r.length < 28 ? null : {
      idcode: u32le(r, 0),
      flashKb: u16le(r, 4),
      uid: toHex(r.subarray(6, 18)),
      token: u32le(r, 6),
      optcr: u32le(r, 18),
      rdp: r[22],
      wrp: u16le(r, 24),
      bor: r[26],
      user: r[27],
      family: r.length > 28 ? r[28] : 0
    };
  }
  // STORAGE INFO (debuglink.md 3.13): whether the settings and journal region is ours, or still holds another
  // firmware's data ("foreign": the radio then refuses every settings save and codeplug write). "none": the region
  // didn't start (unusable flash). "nomap": the radio has no such region (a memory chip too small for the board's flash
  // map: nothing is stored, no codeplug is there and every write is refused). null from a build without the command
  async storageInfo() {
    let r;
    try {
      r = await this.request(CMD.STORAGE, new Uint8Array([0]));
    } catch (e) {
      if (e instanceof LinkError && e.status === DL_UNAVAILABLE) return { region: "nomap", pending: !1, settings: null, journal: null, calibration: null };
      if (e instanceof LinkError && !/no answer/.test(e.message)) return null;
      throw e;
    }
    if (r.length < 2) return null;
    let region = ["none", "ours", "foreign"][r[0]] || String(r[0]), range = (o) => r.length >= o + 8 ? { addr: u32le(r, o), size: u32le(r, o + 4) } : null;
    return { region, pending: !!r[1], settings: range(2), journal: range(10), calibration: range(18) };
  }
  // STORAGE CLAIM: the radio erases a foreign region and takes it (some 10 sector erases), then the poll sees it
  // ours. The token is the chip UID's low word, so only a client that read INFO_CHIP can ask. True once it is ours
  async storageClaim({ timeout = 2e4 } = {}) {
    let chip = await this.chip();
    if (!chip) throw new LinkError("no chip info");
    await this.request(CMD.STORAGE, concat(new Uint8Array([2]), le32(chip.token))), note("storage claim sent");
    let until = Date.now() + timeout;
    for (; Date.now() < until; )
      if (await sleep(500), (await this.storageInfo().catch(() => null))?.region === "ours") return !0;
    return !1;
  }
  // READ_MEM (debuglink.md 3.10) in 1000-byte pieces: internal flash, the stock bootloader included
  async readMem(addr, size) {
    let out = new Uint8Array(size);
    for (let done = 0; done < size; ) {
      let n = Math.min(1e3, size - done), r = await this.request(CMD.READ_MEM, concat(le32(addr + done), new Uint8Array([n & 255, n >> 8])));
      if (r.length !== 4 + n || u32le(r, 0) !== addr + done) throw new LinkError(`READ_MEM answer does not match 0x${(addr + done).toString(16)}`);
      out.set(r.subarray(4), done), done += n;
    }
    return out;
  }
  // ---- open-firmware CPS
  // R area addr len: the reply is "R" + length (BE) + data, or "-" when refused. A read changes nothing, so one
  // that went unanswered or came back short is asked again, after the rest of a broken reply has drained. The waits
  // grow: a radio busy for a few seconds (a memory chip erase) must not end a minute-long backup halfway
  async cpsRead(area, addr, len, tries = 5) {
    for (let i = 0; i < tries; i++) {
      i && await sleep(CPS_RETRY_WAIT[Math.min(i, CPS_RETRY_WAIT.length) - 1]), this.s.clear(), await this.s.write(concat(new Uint8Array([82, area]), be32(addr), new Uint8Array([len >> 8, len & 255])));
      let got = await this.waitFor((buf) => {
        if (buf.length && buf[0] === 45) return null;
        if (buf.length >= 3 && buf[0] === 82 && buf.length >= 3 + u16be(buf, 1)) return buf.slice(3, 3 + u16be(buf, 1));
      });
      if (this.s.clear(), wire(`R ${area} 0x${addr.toString(16)} ${len}: ${got === void 0 ? "no answer" : got === null ? "refused" : `${got.length} bytes`}`), got !== void 0)
        return i && note("codeplug read answered after retries", { addr: `0x${addr.toString(16)}`, tries: i + 1 }), got;
    }
    throw new LinkError(`no answer to a codeplug read at 0x${addr.toString(16)}`);
  }
  // The memory chip's size in bytes from the CPS radio info (flashBytes), null when the radio doesn't say
  async flashSize() {
    try {
      return flashBytes(parseRadioInfo(await this.cpsRead(9, 0, RADIO_INFO_LEN, 1))?.flashId);
    } catch {
      return null;
    }
  }
  // Read [addr, addr + size) of an area in pieces; stops early (and says so) when the radio refuses. RadioFoundry answers up
  // to 32 KB per read, older builds 2045 bytes (open-firmware-cps.md 2.1): each read takes what comes back.
  async cpsDump(area, addr, size, { chunk = 32768, progress = () => {
  }, signal } = {}) {
    let out = new Uint8Array(size), done = 0;
    for (; done < size; ) {
      if (signal?.aborted) throw new LinkError("stopped");
      let n = Math.min(chunk, size - done), part = await this.cpsRead(area, addr + done, n);
      if (part === null || part.length === 0) return { data: out.subarray(0, done), complete: !1 };
      out.set(part.subarray(0, n), done), done += Math.min(part.length, n), progress(done, size);
    }
    return { data: out, complete: !0 };
  }
  // X 1 (prepare sector), X 2 (merge data), X 3 (commit): one 4 KB sector of the SPI flash
  async cpsWriteSector(addr, data) {
    return this.cpsWriteParts(addr, [[addr, data]]);
  }
  // One sector, changing only the given [addr, bytes] parts (each inside the sector at addr): the radio keeps the
  // sector's other bytes, so a part of a sector the codeplug shares with other data can be written safely. False
  // when a step fails; writeFailure then says which and how ("refused": '-', "no answer")
  async cpsWriteParts(addr, parts) {
    let sector = addr >>> 12, ok = async (req, what) => {
      this.s.clear(), await this.s.write(req);
      let r = await this.waitFor((buf) => buf.length >= 1 && buf[0] === 45 ? !1 : buf.length >= 2 ? !0 : void 0, Math.max(3e3, this.timeout));
      this.s.clear();
      let result = r === !0 ? "ok" : r === !1 ? "refused" : "no answer";
      return wire(`${what}: ${result}`), r !== !0 && (this.writeFailure = { what, result }), r === !0;
    };
    if (this.writeFailure = null, !await ok(new Uint8Array([88, 1, sector >> 16, sector >> 8 & 255, sector & 255]), `X 1 sector 0x${addr.toString(16)}`)) return !1;
    for (let [a, data] of parts)
      for (let o = 0; o < data.length; o += 1024) {
        let part = data.subarray(o, o + 1024);
        if (!await ok(concat(new Uint8Array([88, 2]), be32(a + o), new Uint8Array([part.length >> 8, part.length & 255]), part), `X 2 0x${(a + o).toString(16)} ${part.length}`)) return !1;
      }
    return ok(new Uint8Array([88, 3]), "X 3 commit");
  }
  async cpsClose() {
    this.s.clear(), await this.s.write(new Uint8Array([67, 5])), await this.waitFor((buf) => buf.length ? !0 : void 0, this.s.transport === "bluetooth" ? this.timeout : 500), this.s.clear();
  }
};
async function probe(link) {
  try {
    let v = await link.version(), chip = null;
    try {
      chip = await link.chip();
    } catch {
    }
    return { board: v.board, git: v.git, codec: v.codec, features: v.features || "", display: v.display, version: v, chip };
  } catch (e) {
    return link.probeError = e, null;
  }
}
async function grantedPorts(filters) {
  return serialSupported() ? (await serialApi().getPorts()).filter((p) => {
    let i = p.getInfo();
    return filters.some((f) => i.usbVendorId === f.usbVendorId && (f.usbProductId === void 0 || i.usbProductId === f.usbProductId));
  }) : [];
}
async function knownRadioPort(filters, want = () => !0) {
  let stuck = null;
  for (let port of await grantedPorts(filters)) {
    let stream;
    try {
      stream = await SerialStream.open(port);
    } catch (e) {
      e instanceof CableError && (stuck = e);
      continue;
    }
    let p = await probe(new Link(stream, { timeout: 700 }));
    if (p && want(p)) return { stream, port, probe: p };
    try {
      await stream.close();
    } catch {
    }
  }
  if (stuck) throw stuck;
  return null;
}
function silence(link) {
  let s = link.s || {}, first = s.first || new Uint8Array(0);
  return {
    kind: s.received ? first[0] === SOF1 && first[1] === SOF2 ? "link" : "other" : "silent",
    cause: link.probeError ? String(link.probeError.message || link.probeError) : null,
    received: s.received ?? null,
    first: first.length ? toHex(first) : null
  };
}
var RADIO_INFO_LEN = 46;
function flashBytes(flashId) {
  let code = (flashId ?? 0) & 255;
  return code >= 16 && code <= 28 ? 2 ** code : null;
}
function parseRadioInfo(b) {
  if (!b || b.length < 40) return null;
  let text2 = (o, n) => {
    let f = b.subarray(o, o + n), end = f.indexOf(0) < 0 ? n : f.indexOf(0);
    return f.subarray(0, end).some((c) => c < 32 || c > 126) || f.subarray(end).some((c) => c !== 0) ? null : String.fromCharCode(...f.subarray(0, end));
  }, structVersion = u32le(b, 0), radioType = u32le(b, 4), git = text2(8, 16), built = text2(24, 16);
  return structVersion < 1 || structVersion > 15 || radioType > 63 || git === null || built === null || !git && !built || built && !/^\d{8,14}$/.test(built) ? null : {
    structVersion,
    radioType,
    git,
    built,
    flashId: b.length >= 44 ? u32le(b, 40) : null,
    features: b.length >= 46 ? u16le(b, 44) : null
  };
}
async function openFirmwareInfo(link) {
  let first = link.s?.first;
  if (silence(link).kind !== "other" || first?.[0] !== 45) return null;
  try {
    return parseRadioInfo(await link.cpsRead(9, 0, RADIO_INFO_LEN, 1));
  } catch {
    return null;
  }
}
function writtenWithoutLink(info2, manifest) {
  if (!info2 || !manifest) return !1;
  let feats = String(manifest.features || "").split(",").filter(Boolean);
  if (feats.length) return !feats.includes("DEBUGLINK");
  let head = String(info2.git || "").split("-")[0].toLowerCase();
  return /^[0-9a-f]{7,}$/.test(head) && String(manifest.git || "").toLowerCase().startsWith(head);
}
async function whyNoAnswer(link, { written = null } = {}) {
  let why = silence(link), info2 = await openFirmwareInfo(link);
  return info2 ? { ...why, kind: writtenWithoutLink(info2, written) ? "rfoundry-nodebug" : "openfw", radioType: info2.radioType, git: info2.git } : why;
}
function noAnswerKey(why) {
  return { openfw: "flash.err.openfw", "rfoundry-nodebug": "flash.err.rfoundry_nodebug", other: "flash.err.not_rfoundry" }[why?.kind] || "flash.err.no_answer";
}

// codeplug/image.js
var REGIONS = [
  [128, 24672],
  [29952, 45056],
  [131072, 135584],
  [634880, 716384]
], SETTINGS_AREA = [57344, 61440], EDITOR_REGIONS = [...REGIONS, SETTINGS_AREA].sort((x, y) => x[0] - y[0]), IDDB_HEADER = [327680, 327712], TFTP_SIZE = 716384;
var CodeplugImage = class _CodeplugImage {
  constructor(bytes) {
    this.bytes = bytes;
  }
  // An empty codeplug: erased flash (0xFF) with the in-use bitmaps, zone table and list counts cleared, so nothing
  // reads as in use, and the zone area zeroed so the firmware sees the 80-channel layout
  static blank(size = 1179648) {
    let b = new Uint8Array(size).fill(255);
    b.fill(0, 14208, 14224);
    for (let bank = 1; bank < 8; bank++) {
      let a = 635312 + (bank - 1) * 7184;
      b.fill(0, a, a + 16);
    }
    return b.fill(0, 32784, 32816 + 68 * 176), b.fill(0, 710176, 710252), new _CodeplugImage(b);
  }
  // From a file or a read: anything shorter than the span is padded with 0xFF (an older 0xAEE60 TFTP file, say)
  static from(bytes) {
    let b = new Uint8Array(Math.max(bytes.length, 1179648)).fill(255);
    return b.set(bytes), new _CodeplugImage(b);
  }
  get size() {
    return this.bytes.length;
  }
  clone() {
    return new _CodeplugImage(this.bytes.slice());
  }
  // Room for size bytes; new bytes are erased flash
  ensure(size) {
    if (size <= this.bytes.length) return;
    let b = new Uint8Array(size).fill(255);
    b.set(this.bytes), this.bytes = b;
  }
  view(addr, len) {
    return this.bytes.subarray(addr, addr + len);
  }
};

// codeplug/fields.js
function bcd(word, digits) {
  let v = 0;
  for (let i = digits - 1; i >= 0; i--) {
    let d = Math.floor(word / 16 ** i) % 16;
    if (d > 9) return null;
    v = v * 10 + d;
  }
  return v;
}
function toBcd(v, digits) {
  let w = 0;
  for (let i = 0; i < digits; i++)
    w += v % 10 * 16 ** i, v = Math.floor(v / 10);
  return w;
}
function getFreq(b, off) {
  let w = (b[off] | b[off + 1] << 8 | b[off + 2] << 16 | b[off + 3] << 24) >>> 0, v = bcd(w, 8);
  return v ? v * 10 : null;
}
function putFreq(b, off, hz) {
  let w = toBcd(Math.round(hz / 10), 8);
  b[off] = w & 255, b[off + 1] = w >>> 8 & 255, b[off + 2] = w >>> 16 & 255, b[off + 3] = w >>> 24 & 255;
}
function getBcdId(b, off) {
  let w = (b[off] << 24 | b[off + 1] << 16 | b[off + 2] << 8 | b[off + 3]) >>> 0, v = bcd(w, 8);
  return v === null || v > 16777215 ? 0 : v;
}
function putBcdId(b, off, id) {
  let w = toBcd(id, 8);
  b[off] = w >>> 24 & 255, b[off + 1] = w >>> 16 & 255, b[off + 2] = w >>> 8 & 255, b[off + 3] = w & 255;
}
function getTone(b, off) {
  let v = b[off] | b[off + 1] << 8;
  if (v === 0 || v === 65535) return "";
  if (v & 32768) {
    let code = "";
    for (let i = 2; i >= 0; i--) {
      let d = v >> 4 * i & 15;
      if (d > 7) return "";
      code += d;
    }
    return "D" + code + (v & 16384 ? "I" : "N");
  }
  if (v & 16384) return "";
  let tenths = bcd(v, 4);
  return tenths === null || tenths < 300 || tenths > 3e3 ? "" : (tenths / 10).toFixed(1);
}
function parseTone(text2) {
  let s = String(text2 ?? "").trim().toUpperCase();
  if (s === "" || s === "NONE" || s === "OFF") return "";
  let m = /^D?([0-7]{1,3})([NI])$/.exec(s) || /^D([0-7]{1,3})$/.exec(s);
  if (m) return "D" + m[1].padStart(3, "0") + (m[2] || "N");
  if (m = /^(\d{2,3})(?:\.(\d))?$/.exec(s), m) {
    let tenths = Number(m[1]) * 10 + Number(m[2] || 0);
    if (tenths >= 300 && tenths <= 3e3) return (tenths / 10).toFixed(1);
  }
  return null;
}
function putTone(b, off, text2) {
  let t = parseTone(text2) ?? "", w = 65535;
  t.startsWith("D") ? w = 32768 | (t.endsWith("I") ? 16384 : 0) | Number(t[1]) << 8 | Number(t[2]) << 4 | Number(t[3]) : t && (w = toBcd(Math.round(Number(t) * 10), 4)), b[off] = w & 255, b[off + 1] = w >> 8;
}
function getName(b, off, len) {
  let s = "";
  for (let i = 0; i < len; i++) {
    let c = b[off + i];
    if (c === 0 || c === 255) break;
    s += String.fromCharCode(c);
  }
  return s;
}
function putName(b, off, len, text2) {
  b.fill(255, off, off + len);
  let s = String(text2 ?? "");
  for (let i = 0; i < len && i < s.length; i++) {
    let c = s.charCodeAt(i);
    b[off + i] = c < 256 && c !== 255 ? c : 63;
  }
}
function getCoord(hi, mid, lo) {
  let v = hi << 16 | mid << 8 | lo, deg = v >> 15 & 255, frac = Math.min(v & 32767, 9999), x = deg + frac / 1e4;
  return v & 8388608 ? -x : x;
}
function coordBytes(x) {
  let a = Math.min(Math.abs(Number(x) || 0), 255.9999), deg = Math.floor(a), frac = Math.round((a - deg) * 1e4);
  frac > 9999 && (deg++, frac = 0);
  let v = (x < 0 ? 8388608 : 0) | deg << 15 | frac;
  return [v >> 16 & 255, v >> 8 & 255, v & 255];
}
var u16 = (b, off) => b[off] | b[off + 1] << 8;
function put16(b, off, v) {
  b[off] = v & 255, b[off + 1] = v >> 8 & 255;
}

// codeplug/rt950-format.js
var empty, newChannel, newContact, numberAll, refNumber, encode, decode;
function configureRt950Model(api) {
  ({ empty, newChannel, newContact, numberAll, refNumber, encode, decode } = api);
}
var RT950 = Object.freeze({
  version: 1,
  size: 129280,
  header: 256,
  record: 128,
  channels: 990,
  vfos: 3,
  zones: 10,
  zoneRecord: 192,
  zoneChannels: 80,
  vfoOffset: 126976,
  zoneOffset: 127360,
  trailer: 1179648
}), MAGIC = "RT95CP01", CTCSS = [670, 693, 719, 744, 770, 797, 825, 854, 885, 915, 948, 974, 1e3, 1035, 1072, 1109, 1148, 1188, 1230, 1273, 1318, 1365, 1413, 1462, 1514, 1567, 1598, 1622, 1655, 1679, 1713, 1738, 1773, 1799, 1835, 1862, 1899, 1928, 1966, 1995, 2035, 2065, 2107, 2181, 2257, 2291, 2336, 2418, 2503, 2541], DCS = [19, 21, 22, 25, 26, 30, 35, 39, 41, 43, 44, 53, 57, 58, 59, 60, 76, 77, 78, 82, 85, 89, 90, 92, 99, 101, 106, 109, 110, 114, 117, 122, 124, 133, 138, 147, 149, 150, 163, 164, 165, 166, 169, 170, 173, 177, 179, 181, 182, 185, 188, 198, 201, 205, 213, 217, 218, 227, 230, 233, 238, 244, 245, 249, 265, 266, 267, 275, 281, 282, 293, 294, 298, 300, 301, 306, 308, 309, 310, 323, 326, 334, 339, 342, 346, 358, 373, 390, 394, 404, 407, 409, 410, 428, 434, 436, 451, 458, 467, 473, 474, 476, 483, 492], u162 = (b, p) => b[p] | b[p + 1] << 8, u32 = (b, p) => (b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24) >>> 0, put162 = (b, p, v) => {
  b[p] = v, b[p + 1] = v >>> 8;
}, put32 = (b, p, v) => {
  put162(b, p, v), put162(b, p + 2, v >>> 16);
}, text = (b, p, n) => String.fromCharCode(...b.subarray(p, p + n)).replace(/[\0\xff].*$/, "").trimEnd(), putText = (b, p, n, value) => {
  if (text(b, p, n) !== value) {
    b.fill(0, p, p + n);
    for (let i = 0; i < value.length; i++) b[p + i] = value.charCodeAt(i);
  }
}, integer = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi, ascii = (s, n) => typeof s == "string" && s.length <= n && /^[\x20-\x7e]*$/.test(s), rfBand = (hz) => hz >= 136e6 && hz <= 174e6 ? 1 : hz >= 4e8 && hz <= 48e7 ? 2 : 0, analogRx = (hz) => Number.isInteger(hz) && [[136e6, 174e6], [22e7, 26e7], [3e8, 39e7], [4e8, 52e7]].some(([lo, hi]) => hz >= lo && hz <= hi), channelAddress = (i) => RT950.header + i * RT950.record;
function nativeOffset(bytes) {
  for (let offset of [RT950.trailer, 0])
    if (bytes.length >= offset + RT950.size && text(bytes, offset, 8) === MAGIC) return offset;
  return -1;
}
var isRt950Image = (bytes) => nativeOffset(bytes) >= 0;
function nativeBytes(image) {
  let bytes = image.bytes || image, offset = nativeOffset(bytes);
  if (offset < 0) throw new Error("RT-950 Pro: missing RT95CP01 configuration.");
  let b = bytes.slice(offset, offset + RT950.size);
  if (u162(b, 8) !== RT950.version || u162(b, 10) !== RT950.header || u162(b, 12) !== RT950.record || u162(b, 14) !== RT950.channels || u162(b, 16) !== RT950.zones || u162(b, 18) !== RT950.zoneRecord || u32(b, 20) !== RT950.size)
    throw new Error("RT-950 Pro: unsupported configuration version or record sizes.");
  return b;
}
function blankNative() {
  let b = new Uint8Array(RT950.size);
  putText(b, 0, 8, MAGIC);
  for (let [p, v] of [[8, 1], [10, RT950.header], [12, RT950.record], [14, RT950.channels], [16, RT950.zones], [18, RT950.zoneRecord]]) put162(b, p, v);
  put32(b, 20, RT950.size), put162(b, 66, 20), b[68] = 1, b[70] = 2, put162(b, 72, 659), b[74] = 1, b[75] = 1;
  for (let i = 0; i < 3; i++) put162(b, 78 + i * 2, 65535);
  for (let i = 0; i < RT950.channels + RT950.vfos; i++) {
    let a = channelAddress(i);
    if (b.fill(255, a + 29, a + 33), b[a + 24] = 1, b[a + 25] = 1, b[a + 28] = 3, put162(b, a + 20, 659), put162(b, a + 22, 65535), i >= RT950.channels) {
      let v = i - RT950.channels, hz = [14652e4, 446e6, 14439e4][v];
      b[a] = 1, put32(b, a + 4, hz), put32(b, a + 8, hz), putText(b, a + 56, 16, `VFO ${"ABC"[v]}`);
    }
  }
  for (let i = 0; i < RT950.zones; i++) b.fill(255, RT950.zoneOffset + i * RT950.zoneRecord + 32, RT950.zoneOffset + (i + 1) * RT950.zoneRecord);
  return b;
}
function tone(b, a, tx) {
  let ci = b[a + (tx ? 30 : 29)], di = b[a + (tx ? 32 : 31)];
  return ci < CTCSS.length ? (CTCSS[ci] / 10).toFixed(1) : di < DCS.length ? `D${DCS[di].toString(8).padStart(3, "0")}${b[a + 33] & (tx ? 2 : 1) ? "I" : "N"}` : "";
}
function toneIndex(value) {
  let t = parseTone(value);
  if (t === "") return [255, 255, 0];
  if (t?.startsWith("D")) {
    let i2 = DCS.indexOf(parseInt(t.slice(1, 4), 8));
    return i2 < 0 ? null : [255, i2, t.endsWith("I") ? 1 : 0];
  }
  let i = CTCSS.indexOf(Math.round(Number(t) * 10));
  return t && i >= 0 ? [i, 255, 0] : null;
}
function nativeMode(c) {
  return c.kind ? { 2: 7, 5: [2, 3].includes(c.rt950NativeMode) ? c.rt950NativeMode : 1, 6: c.params?.dt === 3 ? 10 : 8, 7: 4, 9: 9 }[c.kind] : c.mode === "dmr" ? c.rt950Inverted ? 6 : 5 : 0;
}
function readChannel(b, a, number, contacts) {
  if (!(b[a] & 1)) return null;
  let mode = b[a + 1];
  if (mode > 10) throw new Error("RT-950 Pro: unsupported native channel mode.");
  let kind = { 1: 5, 2: 5, 3: 5, 4: 7, 7: 2, 8: 6, 9: 9, 10: 6 }[mode] || 0, c = newChannel({
    number,
    name: text(b, a + 56, 16),
    rxHz: u32(b, a + 4),
    txHz: u32(b, a + 8),
    mode: mode === 5 || mode === 6 || kind ? "dmr" : "fm",
    kind,
    power: [3, 6, 9][b[a + 2]] ?? 3,
    bw: b[a + 3] ? 25 : 12.5,
    rxOnly: !!(b[a] & 2),
    allSkip: !(b[a] & 8),
    zoneSkip: !(b[a] & 8),
    squelch: b[a + 28],
    rxTone: tone(b, a, !1),
    txTone: tone(b, a, !0),
    dmrId: u32(b, a + 12),
    colorCode: b[a + 24],
    timeslot: b[a + 25],
    rt950Busy: !!(b[a] & 16),
    rt950Inverted: mode === 6,
    rt950SourceCall: text(b, a + 36, 10),
    rt950NativeMode: mode
  }), cn = u162(b, a + 88);
  return c.contact = contacts.find((x) => x.number === cn) || null, !c.contact && (mode === 5 || mode === 6 || mode === 7) && u32(b, a + 16) && (c.rt950Target = { id: u32(b, a + 16), type: b[a] & 4 ? "private" : "group", name: text(b, a + 72, 16) }), kind && (c.tagTx = !(b[a] & 2), c.baseOwn = !0, c.system = null, c.fallback = null), kind === 2 && (c.params = { squelch: 0, rxNac: u162(b, a + 22) === 65535 ? 3966 : u162(b, a + 22), txNac: u162(b, a + 20), aes: !1, keyId: 0 }), kind === 6 && (c.params = { dt: mode === 10 ? 3 : 2, narrow: !1, rxDgid: b[a + 90], txDgid: b[a + 26], dest: "ALL" }), kind === 7 && (c.params = { can: b[a + 27], dest: text(b, a + 46, 10).replace(/^@ALL$/, "ALL") || "ALL" }), kind === 9 && (c.params = { ur: text(b, a + 46, 10) || "CQCQCQ", rpt1: "", rpt2: "" }), c;
}
function decodeRt950Image(image) {
  let b = nativeBytes(image), m = empty();
  m.base = image, m.rt950 = { raw: b }, m.general.radioName = text(b, 28, 10), m.general.dmrId = u32(b, 24), m.general.rt950DstarCall = text(b, 48, 8), m.general.rt950TxEnable = !!(b[68] & 1), m.general.rt950VfoCount = b[70], m.general.rt950ActiveVfo = b[69];
  for (let i = 0; i < 3; i++) m.general[`rt950Channel${"ABC"[i]}`] = u162(b, 78 + i * 2) === 65535 ? 0 : u162(b, 78 + i * 2) + 1;
  m.modeSettings = { 2: { unitId: u32(b, 84) }, 6: { src: text(b, 38, 10), down: "", up: "" }, 7: { src: text(b, 56, 10) } };
  for (let i = 0; i < RT950.channels; i++) {
    let a = channelAddress(i) + 96;
    b[a] & 1 && m.contacts.push(newContact({ number: i + 1, name: text(b, a + 8, 16), id: u32(b, a + 4), type: b[a] & 2 ? "private" : "group", timeslot: b[a + 1] }));
  }
  for (let i = 0; i < RT950.channels; i++) {
    let c = readChannel(b, channelAddress(i), i + 1, m.contacts);
    c && m.channels.push(c);
  }
  m.vfo = Array.from({ length: RT950.vfos }, (_, i) => readChannel(b, RT950.vfoOffset + i * RT950.record, null, m.contacts));
  for (let i = 0; i < RT950.zones; i++) {
    let a = RT950.zoneOffset + i * RT950.zoneRecord, name = text(b, a, 16), n = u162(b, a + 16);
    if (!(!name && !n)) {
      if (n > RT950.zoneChannels) throw new Error("RT-950 Pro: invalid zone membership count.");
      m.zones.push({ name, slot: i, channels: Array.from({ length: n }, (_, j) => {
        let id = u162(b, a + 32 + j * 2) + 1;
        return m.channels.find((c) => c.number === id) || id;
      }) });
    }
  }
  return m;
}
var unsupportedLists = ["rxLists", "dtmfContacts", "aprs", "systems", "keyring"], unsupportedChannel = ["vox", "rxList", "aprs", "dmrPrivacy", "dmrPrivacyKey", "dmrAesKid", "dmo", "roam", "aliasTs1", "aliasTs2", "useLocation", "sfr", "sfrA", "sfrB", "toneBurst", "aniType", "aniSend", "aniId", "aniDecode", "crcRejects", "acceptBadCrc", "noBeep", "noEco"];
function rt950Problems(m) {
  let out = [], bad = (table, item, field, detail) => out.push({ level: "error", table, item, field, code: "rt950", params: { detail } }), g = m.general;
  for (let [list, max] of [["channels", RT950.channels], ["contacts", RT950.channels], ["zones", RT950.zones]])
    m[list].length > max && bad(list, null, null, `${list}: maximum ${max}.`);
  for (let list of unsupportedLists) m[list]?.length && bad(list, null, null, `${list} are not supported by RT-950 Pro.`);
  m.iddb?.count && bad("iddb", null, null, "The downloadable DMR ID database is not supported by RT-950 Pro."), ascii(g.radioName || "", 10) || bad("general", null, "radioName", "Radio name/callsign: at most 10 printable ASCII characters."), integer(g.dmrId || 0, 0, 16777215) || bad("general", null, "dmrId", "DMR ID must be 0\u201316777215.");
  for (let [name, value, n] of [["D-STAR callsign", g.rt950DstarCall || "", 8], ["YSF callsign", m.modeSettings?.[6]?.src || "", 10], ["M17 callsign", m.modeSettings?.[7]?.src || "", 9]])
    ascii(value, n) || bad("general", null, null, `${name}: at most ${n} printable ASCII characters.`);
  integer(m.modeSettings?.[2]?.unitId || 0, 0, 16777215) || bad("general", null, "unitId", "P25 unit ID must be 0\u201316777215."), (m.modeSettings?.[6]?.down || m.modeSettings?.[6]?.up) && bad("general", null, null, "YSF repeater routing callsigns are not supported; use simplex."), /^[A-Za-z0-9/.-]{0,9}$/.test(m.modeSettings?.[7]?.src || "") || bad("general", null, null, "M17 callsign must use the M17 alphabet, up to 9 characters.");
  for (let i = 0; i < 3; i++) {
    let n = g[`rt950Channel${"ABC"[i]}`];
    n != null && (!integer(n, 0, 990) || n && !m.channels.some((c) => c.number === n)) && bad("general", null, null, `VFO ${"ABC"[i]} startup channel must exist, or be 0 for VFO mode.`);
  }
  g.rt950VfoCount != null && ![2, 3].includes(g.rt950VfoCount) && bad("general", null, null, "RT-950 supports 2 or 3 active VFOs."), g.rt950ActiveVfo != null && !integer(g.rt950ActiveVfo, 0, (g.rt950VfoCount || 2) - 1) && bad("general", null, null, "Active VFO must be among the enabled VFOs."), m.rt950 && m.vfo.some((c) => !c) && bad("general", null, null, "RT-950 requires a valid configuration for all three VFOs.");
  let defaults = empty().general;
  for (let [key, value] of Object.entries(g))
    ["radioName", "dmrId"].includes(key) || key.startsWith("rt950") || value != null && JSON.stringify(value) !== JSON.stringify(defaults[key]) && value !== "" && value !== 0 && value !== !1 && bad("general", null, key, `Radio setting ${key} is not supported by RT-950 Pro.`);
  for (let c of [...m.channels, ...m.vfo.filter(Boolean)]) {
    let label = c.number ? `Channel ${c.number}` : "VFO", mode = nativeMode(c), tx = c.kind ? c.tagTx !== !1 : !c.rxOnly, p = c.params || {};
    ascii(c.name || "", 16) || bad("channels", c, "name", `${label}: name must be at most 16 printable ASCII characters.`), mode == null && bad("channels", c, "mode", `${label}: this digital mode is not supported by RT-950 Pro.`), c.number != null && !integer(c.number, 1, RT950.channels) && bad("channels", c, "number", `${label}: channel slot must be 1\u2013990.`), (!analogRx(c.rxHz) || mode >= 4 && !rfBand(c.rxHz)) && bad("channels", c, "rxHz", `${label}: RX must be within 136\u2013174, 220\u2013260, 300\u2013390 or 400\u2013520 MHz; digital RX uses 136\u2013174 or 400\u2013480 MHz.`), tx && (!rfBand(c.txHz) || rfBand(c.txHz) !== rfBand(c.rxHz)) && bad("channels", c, "txHz", `${label}: TX and RX must be in the same supported VHF/UHF band.`), tx && mode >= 1 && mode <= 3 && bad("channels", c, "rxOnly", `${label}: AM/SSB are receive-only.`), tx && mode >= 4 && mode !== 5 && mode !== 6 && c.txHz !== c.rxHz && bad("channels", c, "txHz", `${label}: this digital mode currently requires simplex operation.`), [0, 1, 3, 6, 9, 10].includes(c.power) || bad("channels", c, "power", `${label}: select Low, Mid or High power.`), mode >= 4 && tx && c.power >= 6 && bad("channels", c, "power", `${label}: digital TX currently uses calibrated LOW power only.`), [12.5, 25].includes(c.bw) || bad("channels", c, "bw", `${label}: bandwidth must be 12.5 or 25 kHz.`), integer(c.squelch ?? 0, 0, 9) || bad("channels", c, "squelch", `${label}: native squelch must be 0\u20139.`), (!integer(c.colorCode ?? 1, 0, 15) || !integer(c.timeslot ?? 1, 1, 2)) && bad("channels", c, "colorCode", `${label}: color code must be 0\u201315 and timeslot 1 or 2.`), integer(c.dmrId || 0, 0, 16777215) || bad("channels", c, "dmrId", `${label}: source ID must be 0\u201316777215.`), ascii(c.rt950SourceCall || "", mode === 9 ? 8 : mode === 4 ? 9 : 10) || bad("channels", c, null, `${label}: invalid source callsign.`), mode === 4 && !/^[A-Za-z0-9/.-]{0,9}$/.test(c.rt950SourceCall || "") && bad("channels", c, null, `${label}: invalid M17 source callsign.`);
    let sourceCall = c.rt950SourceCall || (mode === 4 ? m.modeSettings?.[7]?.src : mode === 9 ? g.rt950DstarCall : m.modeSettings?.[6]?.src) || g.radioName || "";
    mode === 4 && sourceCall && !/^[A-Za-z0-9/.-]{1,9}$/.test(sourceCall) && bad("channels", c, null, `${label}: M17 source callsign must be 1\u20139 letters, digits, slash, dash or dot, without spaces.`), [8, 9, 10].includes(mode) && sourceCall && !(mode === 9 ? /^[A-Za-z0-9/]{1,8}$/ : /^[A-Za-z0-9/]{1,10}$/).test(sourceCall) && bad("channels", c, null, `${label}: source callsign must contain letters, digits or slash (D-STAR max 8; YSF max 10).`), c.tot && c.tot !== 60 && bad("channels", c, "tot", `${label}: digital TX uses the firmware's 60-second timeout.`);
    for (let f of unsupportedChannel) c[f] && bad("channels", c, f, `${label}: ${f} is not supported by RT-950 Pro.`);
    for (let f of ["rxTone", "txTone"]) toneIndex(c[f]) || bad("channels", c, f, `${label}: ${f} is not in the RT-950 Pro CTCSS/DCS table.`);
    if ((c.system != null || c.fallback) && bad("channels", c, "system", `${label}: trunking and fallback systems are not supported.`), (p.aes || p.des || p.keyId) && bad("channels", c, "keyId", `${label}: encrypted calls are not supported.`), c.kind === 6 && (integer(p.txDgid ?? 0, 0, 99) || bad("channels", c, "txDgid", `${label}: DG-ID must be 0\u201399.`), [2, 3].includes(p.dt) || bad("channels", c, "dt", `${label}: select YSF DN (V/D Mode 2) or VW.`), p.narrow && bad("channels", c, "narrow", `${label}: narrow YSF deviation is not supported in TX.`), integer(p.rxDgid ?? 0, 0, 99) || bad("channels", c, "rxDgid", `${label}: RX DG-ID must be 0\u201399 (0 accepts all).`), p.dest && p.dest !== "ALL" && bad("channels", c, "dest", `${label}: YSF TX currently calls ALL.`)), c.kind === 9 && (p.rpt1 && p.rpt1 !== "DIRECT" || p.rpt2 && p.rpt2 !== "DIRECT" || p.ur && p.ur !== "CQCQCQ") && bad("channels", c, "ur", `${label}: D-STAR currently supports simplex CQCQCQ / DIRECT only.`), c.kind === 7 && !integer(p.can ?? 0, 0, 15) && bad("channels", c, "can", `${label}: M17 CAN must be 0\u201315.`), c.kind === 7 && !/^(?:ALL|@ALL|[A-Za-z0-9/.-]{1,9})$/.test(p.dest || "ALL") && bad("channels", c, "dest", `${label}: invalid M17 destination callsign.`), mode === 0 && (toneIndex(c.rxTone)?.[1] !== 255 || toneIndex(c.txTone)?.[1] !== 255) && c.rxTone !== c.txTone && bad("channels", c, "rxTone", `${label}: RT-950 currently requires identical RX/TX DCS codes and polarity.`), c.kind === 2) {
      let source = c.dmrId || m.modeSettings?.[2]?.unitId || g.dmrId || 0, target = c.contact || c.rt950Target;
      tx && (source === 16777215 || target?.type === "private" && target.id === 16777215) && bad("channels", c, "contact", `${label}: P25 unit IDs must not use reserved FFFFFF.`), p.squelch && bad("channels", c, "squelch", `${label}: P25 talkgroup filtering is not supported; select normal NAC squelch.`), (!integer(p.txNac ?? 659, 0, 4095) || [3966, 3967].includes(p.txNac)) && bad("channels", c, "txNac", `${label}: TX NAC must be 000\u2013FFF, excluding the receive wildcard values.`), !integer(p.rxNac ?? 3966, 0, 4095) && p.rxNac !== 65535 && bad("channels", c, "rxNac", `${label}: invalid RX NAC.`);
    }
    c.kind === 2 && c.contact?.type !== "private" && (c.contact?.id || c.rt950Target?.id || 0) > 65535 && bad("channels", c, "contact", `${label}: P25 talkgroup must be 0\u201365535.`), c.rt950Target && (!integer(c.rt950Target.id, 0, 16777215) || !ascii(c.rt950Target.name || "", 16)) && bad("channels", c, "contact", `${label}: invalid native TX target.`), c.contact && (typeof c.contact != "object" || !m.contacts.includes(c.contact)) && bad("channels", c, "contact", `${label}: select an existing contact.`);
  }
  for (let c of m.contacts)
    (!integer(c.number, 1, RT950.channels) || !integer(c.id, 1, 16777215) || !["group", "private"].includes(c.type) || !ascii(c.name, 16) || !integer(c.timeslot ?? 0, 0, 2)) && bad("contacts", c, null, "RT-950 contacts require slot 1\u2013990, ID 1\u201316777215, a group/private type and an ASCII name up to 16 characters.");
  for (let z of m.zones)
    (!ascii(z.name, 16) || z.channels.length > RT950.zoneChannels) && bad("zones", z, null, "RT-950 zones hold up to 80 channels and a 16-character ASCII name."), new Set(z.channels).size !== z.channels.length && bad("zones", z, "channels", "A channel may appear only once in each zone."), z.channels.some((c) => typeof c != "object" || !m.channels.includes(c)) && bad("zones", z, "channels", "Zone contains a missing channel.");
  return out;
}
function writeChannel(b, a, c, m) {
  if (!c) {
    b[a] &= -2;
    return;
  }
  let mode = nativeMode(c), p = c.params || {}, target = c.contact || c.rt950Target, tx = c.kind ? c.tagTx !== !1 : !c.rxOnly;
  b[a] = b[a] & 224 | 1 | (tx ? 0 : 2) | (target?.type === "private" ? 4 : 0) | (!c.allSkip && !c.zoneSkip ? 8 : 0) | (c.rt950Busy ? 16 : 0), b[a + 1] = mode, b[a + 2] = c.power >= 9 ? 2 : c.power >= 6 ? 1 : 0, b[a + 3] = c.bw === 25 ? 1 : 0, put32(b, a + 4, c.rxHz), put32(b, a + 8, c.txHz), put32(b, a + 12, c.dmrId || 0), put32(b, a + 16, target?.id || 0), put162(b, a + 20, p.txNac ?? 659), put162(b, a + 22, [3966, 3967].includes(p.rxNac) ? 65535 : p.rxNac ?? 65535), b[a + 24] = c.colorCode ?? 1, b[a + 25] = c.timeslot ?? 1, b[a + 26] = p.txDgid ?? 0, b[a + 27] = p.can ?? 0, b[a + 28] = c.squelch ?? 0;
  let rx = toneIndex(c.rxTone), tt = toneIndex(c.txTone);
  b[a + 29] = rx[0], b[a + 31] = rx[1], b[a + 30] = tt[0], b[a + 32] = tt[1], b[a + 33] = b[a + 33] & 252 | rx[2] | tt[2] << 1, putText(b, a + 36, 10, c.rt950SourceCall || ""), putText(b, a + 46, 10, c.kind === 7 ? p.dest === "ALL" ? "@ALL" : p.dest || "@ALL" : c.kind === 9 ? "CQCQCQ" : ""), putText(b, a + 56, 16, c.name || ""), putText(b, a + 72, 16, target?.name || ""), put162(b, a + 88, refNumber(c.contact)), b[a + 90] = p.rxDgid ?? 0;
}
function modelToNative(m, previous = null) {
  numberAll(m);
  let issues = rt950Problems(m);
  if (issues.length) throw new Error(`RT-950 Pro: ${issues.map((p) => p.params.detail).slice(0, 8).join(" ")}`);
  let b = previous ? nativeBytes(previous) : m.rt950?.raw ? m.rt950.raw.slice() : blankNative(), g = m.general;
  put32(b, 24, g.dmrId || 0), putText(b, 28, 10, g.radioName || ""), putText(b, 38, 10, m.modeSettings?.[6]?.src || ""), putText(b, 48, 8, g.rt950DstarCall ?? g.radioName ?? ""), putText(b, 56, 10, m.modeSettings?.[7]?.src || ""), b[68] = b[68] & 254 | (g.rt950TxEnable === !1 ? 0 : 1), integer(g.rt950ActiveVfo, 0, 2) && (b[69] = g.rt950ActiveVfo), [2, 3].includes(g.rt950VfoCount) && (b[70] = g.rt950VfoCount), put32(b, 84, m.modeSettings?.[2]?.unitId || 0);
  for (let i = 0; i < 3; i++) {
    let n = g[`rt950Channel${"ABC"[i]}`];
    integer(n, 0, 990) && put162(b, 78 + i * 2, n ? n - 1 : 65535);
  }
  let before = decodeRt950Image(new CodeplugImage(b)), unchanged = (a, c) => JSON.stringify(a) === JSON.stringify(c), channels = new Map(m.channels.map((c) => [c.number, c])), contacts = new Map(m.contacts.map((c) => [c.number, c]));
  for (let i = 0; i < RT950.channels; i++) {
    let a = channelAddress(i), cnow = channels.get(i + 1), cold = before.channels.find((c2) => c2.number === i + 1);
    (cnow || cold) && !unchanged(cnow, cold) && writeChannel(b, a, cnow, m);
    let c = contacts.get(i + 1);
    b[a + 96] = c ? 1 | (c.type === "private" ? 2 : 0) : 0, b[a + 97] = c?.timeslot || 0, put32(b, a + 100, c?.id || 0), putText(b, a + 104, 16, c?.name || "");
  }
  for (let i = 0; i < RT950.vfos; i++) m.vfo[i] && !unchanged(m.vfo[i], before.vfo[i]) && writeChannel(b, RT950.vfoOffset + i * RT950.record, m.vfo[i], m);
  let zones = /* @__PURE__ */ new Map(), pending = [];
  for (let z of m.zones)
    integer(z.slot, 0, RT950.zones - 1) && !zones.has(z.slot) ? zones.set(z.slot, z) : pending.push(z);
  for (let z of pending) {
    let i = 0;
    for (; zones.has(i); ) i++;
    zones.set(i, z);
  }
  for (let i = 0; i < RT950.zones; i++) {
    let a = RT950.zoneOffset + i * RT950.zoneRecord, z = zones.get(i);
    putText(b, a, 16, z?.name || ""), put162(b, a + 16, z?.channels.length || 0);
    for (let j = 0; j < RT950.zoneChannels; j++) put162(b, a + 32 + j * 2, z?.channels[j] ? refNumber(z.channels[j]) - 1 : 65535);
  }
  return b;
}
function projectNative(m, b) {
  let projected = empty();
  projected.general = { ...m.general };
  for (let k of Object.keys(projected.general)) k.startsWith("rt950") && delete projected.general[k];
  projected.channels = m.channels.map((c) => ({ ...c, kind: 0, mode: "fm", params: null, system: null, fallback: null })), projected.contacts = m.contacts, projected.zones = m.zones, projected.vfo = m.vfo.slice(0, 2).map((c) => c ? { ...c, kind: 0, mode: "fm" } : null);
  let common = encode(projected), bytes = new Uint8Array(RT950.trailer + RT950.size).fill(255);
  return bytes.set(common.bytes.subarray(0, RT950.trailer)), bytes.set(b, RT950.trailer), new CodeplugImage(bytes);
}
function encodeRt950Model(m) {
  return projectNative(m, modelToNative(m));
}
function imageFromNative(raw) {
  let image = new CodeplugImage(nativeBytes(raw));
  return projectNative(decodeRt950Image(image), image.bytes);
}
function imageToNative(image, previous = null) {
  return modelToNative(decode(image), previous);
}
function keepRt950Identity(want, have) {
  let m = decode(want), g = decode(have).general;
  return m.general.radioName = g.radioName, m.general.dmrId = g.dmrId, m.rt950 ? encodeRt950Model(m) : encode(m);
}

// codeplug/kv.js
var KV_ADDR = 57344, KV_SIZE = 4096, KV_VERSION = 1, KV_HDR = 16, MAGIC2 = [82, 70, 75, 86], ID_MAX = 16776415, KEYS = [
  { name: "arsServer", key: 1, type: "id", size: 4, min: 0, max: ID_MAX },
  { name: "ipGateway", key: 2, type: "id", size: 4, min: 0, max: ID_MAX },
  { name: "callEndTone", key: 3, type: "bool", size: 1, min: 0, max: 1 },
  { name: "totWarnTone", key: 4, type: "bool", size: 1, min: 0, max: 1 },
  { name: "batteryTone", key: 5, type: "bool", size: 1, min: 0, max: 1 },
  { name: "txDenyTone", key: 6, type: "bool", size: 1, min: 0, max: 1 }
], KEY = Object.fromEntries(KEYS.map((k) => [k.name, k.key])), SIG_STEPS = 10, SIG_BASE = 5, SIG_HZ_MAX = 3400, SIG_HZ_UNIT = 10, SIG_MS_MAX = 900, SIG_REC_LEN = 2 + 3 * SIG_STEPS, recHz = (i) => i < SIG_BASE ? 2 + 2 * i : 2 + 3 * SIG_BASE + 2 * (i - SIG_BASE), recMs = (i) => i < SIG_BASE ? 2 + 2 * SIG_BASE + i : 2 + 3 * SIG_BASE + 2 * (SIG_STEPS - SIG_BASE) + (i - SIG_BASE), RECORD_KEYS = [
  { name: "sigBegin", key: 7, type: "record", air: !0, fmAir: !0 },
  { name: "sigEnd", key: 8, type: "record", air: !0, fmAir: !0 },
  { name: "sigIdle", key: 9, type: "record", air: !1, fmAir: !1 }
], SCALAR_MAX = 8, u163 = (b, o) => b[o] | b[o + 1] << 8, u322 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
function decodeArea(bytes) {
  let s = bytes.subarray(KV_ADDR, KV_ADDR + KV_SIZE);
  if (s.length < KV_SIZE) return { state: "empty", entries: [] };
  if (!MAGIC2.every((x, i) => s[i] === x)) return { state: s.every((x) => x === 255) ? "empty" : "bad", entries: [] };
  if (s[4] !== KV_VERSION) return { state: s[4] > KV_VERSION ? "newer" : "bad", entries: [] };
  let hdr = s[5], len = u163(s, 6);
  if (hdr < KV_HDR || hdr + len > KV_SIZE) return { state: "bad", entries: [] };
  let data = s.subarray(hdr, hdr + len);
  if (crc32(data) !== u322(s, 8)) return { state: "bad", entries: [] };
  let entries = [];
  for (let o = 0; o < len; ) {
    if (o + 4 > len) return { state: "bad", entries: [] };
    let key = u163(data, o), n = u163(data, o + 2);
    if (o + 4 + n > len) return { state: "bad", entries: [] };
    entries.push({ key, value: data.slice(o + 4, o + 4 + n) }), o += 4 + n;
  }
  return { state: "valid", entries };
}
function getValue(entries, key) {
  return entries.find((e) => e.key === key)?.value ?? null;
}
function setValue(entries, key, value) {
  let out = [], done = !1;
  for (let e of entries)
    e.key !== key ? out.push(e) : done || (out.push({ key, value: Uint8Array.from(value) }), done = !0);
  return done || out.push({ key, value: Uint8Array.from(value) }), out;
}
function deleteValue(entries, key) {
  return entries.filter((e) => e.key !== key);
}
function dedupe(entries) {
  let seen = /* @__PURE__ */ new Set();
  return entries.filter((e) => !seen.has(e.key) && seen.add(e.key));
}
function keyValid(row, v) {
  return row.type === "bool" ? typeof v == "boolean" : Number.isInteger(v) && v >= row.min && v <= row.max;
}
function getKey(entries, row) {
  let v = getValue(entries, row.key);
  if (!v || v.length === 0 || v.length > SCALAR_MAX) return null;
  if (row.type === "bool") return v.some((x) => x !== 0);
  let fill = row.type === "int" && v[v.length - 1] & 128 ? 255 : 0, n = 0;
  for (let i = 0; i < 4; i++) n += (i < v.length ? v[i] : fill) * 2 ** (8 * i);
  for (let i = 4; i < v.length; i++) if (v[i] !== fill) return null;
  if (row.type === "int") {
    if (v.length > 4 && n >= 2 ** 31 != (fill !== 0)) return null;
    n >= 2 ** 31 && (n -= 2 ** 32);
  }
  return keyValid(row, n) ? n : null;
}
function keyValue(row, v) {
  let n = row.type === "bool" ? v ? 1 : 0 : v;
  return Uint8Array.from({ length: row.size }, (_, i) => Math.floor(n / 2 ** (8 * i)) & 255);
}
function idValue(id) {
  return Uint8Array.of(id & 255, id >>> 8 & 255, id >>> 16 & 255, id >>> 24 & 255);
}
function recordValid(row, rec) {
  if (!rec || !Array.isArray(rec.hz) || !Array.isArray(rec.ms) || rec.hz.length !== SIG_STEPS || rec.ms.length !== SIG_STEPS) return !1;
  let out = (v, air) => Number.isInteger(v) && v >= 0 && v <= 4 && (air || v !== 3 && v !== 4);
  return out(rec.dmr, row.air) && out(rec.fm, row.fmAir) && rec.hz.every((x) => Number.isInteger(x) && x >= 0 && x <= SIG_HZ_MAX && x % SIG_HZ_UNIT === 0) && rec.ms.every((x) => Number.isInteger(x) && x >= 0 && x <= SIG_MS_MAX && x % 10 === 0);
}
function getRecord(entries, row) {
  let v = getValue(entries, row.key);
  if (!v || v.length === 0) return null;
  let b = new Uint8Array(SIG_REC_LEN);
  b.set(v.subarray(0, SIG_REC_LEN));
  let rec = { dmr: b[0], fm: b[1], hz: [], ms: [] };
  for (let i = 0; i < SIG_STEPS; i++)
    rec.hz.push(u163(b, recHz(i))), rec.ms.push(b[recMs(i)] * 10);
  return recordValid(row, rec) ? rec : null;
}
function recordValue(rec, old = null) {
  let b = new Uint8Array(Math.max(SIG_REC_LEN, old ? old.length : 0));
  old && b.set(old), b[0] = rec.dmr, b[1] = rec.fm;
  for (let i = 0; i < SIG_STEPS; i++)
    b[recHz(i)] = rec.hz[i] & 255, b[recHz(i) + 1] = rec.hz[i] >> 8, b[recMs(i)] = rec.ms[i] / 10;
  return b;
}
var sameRecord = (a, b) => a === b || a != null && b != null && a.dmr === b.dmr && a.fm === b.fm && a.hz.every((x, i) => x === b.hz[i]) && a.ms.every((x, i) => x === b.ms[i]);
function encodeArea(entries, prev = null) {
  entries = dedupe(entries);
  let hdr = prev ? prev[5] : KV_HDR, len = entries.reduce((n, e) => n + 4 + e.value.length, 0);
  if (hdr + len > KV_SIZE) throw new RangeError("codeplug settings area full");
  let s = new Uint8Array(KV_SIZE).fill(255), o = hdr;
  for (let e of entries)
    s[o] = e.key & 255, s[o + 1] = e.key >> 8, s[o + 2] = e.value.length & 255, s[o + 3] = e.value.length >> 8, s.set(e.value, o + 4), o += 4 + e.value.length;
  s.set(MAGIC2, 0), s[4] = KV_VERSION, s[5] = hdr, s[6] = len & 255, s[7] = len >> 8;
  let crc = crc32(s.subarray(hdr, hdr + len));
  return s.set(idValue(crc), 8), prev ? s.set(prev.subarray(12, hdr), 12) : s.fill(0, 12, hdr), s;
}
function putArea(bytes, entries) {
  let state = decodeArea(bytes).state;
  if (state === "newer") return !1;
  let have = bytes.subarray(KV_ADDR, KV_ADDR + KV_SIZE), s = encodeArea(entries, state === "valid" ? have : null);
  return s.every((x, i) => x === have[i]) || have.set(s), !0;
}

// codeplug/bootimage.js
var BOOT_IMAGE_KEY = 8192, BOOT_IMAGE_EDGE = 64, BOOT_IMAGE_BYTES = BOOT_IMAGE_EDGE ** 2 / 4;
function bootImageValid(image) {
  return image instanceof Uint8Array && image.length === BOOT_IMAGE_BYTES;
}
var BOOT_COLOR_EDGE = 128, COLOR_TABLE_SIZE = 32, COLOR_BYTES = COLOR_TABLE_SIZE + BOOT_COLOR_EDGE ** 2 / 2, HEADER_SIZE = 12, COLOR_MAGIC = 826426962, BOOT_COLOR_AREA = [45056, 45056 + HEADER_SIZE + COLOR_BYTES];
function bootColorValid(pixels) {
  return pixels instanceof Uint8Array && pixels.length === COLOR_BYTES;
}
function colorRecord(bytes) {
  return bytes.subarray(...BOOT_COLOR_AREA);
}
function decodeBootColor(bytes, legacy) {
  let record = colorRecord(bytes);
  if (record.length !== HEADER_SIZE + COLOR_BYTES || !bootImageValid(legacy)) return;
  let header = new DataView(record.buffer, record.byteOffset, HEADER_SIZE), payload = record.subarray(HEADER_SIZE);
  if (!(header.getUint32(0, !0) !== COLOR_MAGIC || header.getUint32(4, !0) !== crc32(legacy) || header.getUint32(8, !0) !== crc32(payload)))
    return payload.slice();
}
function encodeBootColor(bytes, color, legacy) {
  let record = colorRecord(bytes);
  if (bootColorValid(color) && bootImageValid(legacy)) {
    let header = new DataView(record.buffer, record.byteOffset, HEADER_SIZE);
    header.setUint32(0, COLOR_MAGIC, !0), header.setUint32(4, crc32(legacy), !0), header.setUint32(8, crc32(color), !0), record.set(color, HEADER_SIZE);
  } else color === null && new DataView(record.buffer, record.byteOffset, HEADER_SIZE).getUint32(0, !0) === COLOR_MAGIC && record.fill(255);
}

// codeplug/records.js
var LIMITS = {
  channels: 1024,
  zones: 68,
  zoneChannels: 80,
  contacts: 1024,
  rxLists: 76,
  rxListContacts: 32,
  dtmfContacts: 63,
  aprs: 8,
  name: 16,
  radioName: 8,
  bootText: 16,
  aprsName: 8,
  aprsComment: 23,
  dtmfCode: 16
}, CH_SIZE = 56, FM_SQUELCH_OPEN = 22, DMR_PRIV = { default: 0, aes: 1, basic: 2, enhanced: 3, off: 4, aes128: 5 }, DMR_PRIV_BASE = 23204, DMR_AES128_TX = 23210, CH_PER_BANK = 128, BANK0 = 14208, BANK1 = 635312, BANK_STRIDE = 16 + CH_PER_BANK * CH_SIZE, bankBitmap = (bank) => bank === 0 ? BANK0 : BANK1 + (bank - 1) * BANK_STRIDE, channelAddr = (n) => bankBitmap(Math.floor((n - 1) / CH_PER_BANK)) + 16 + (n - 1) % CH_PER_BANK * CH_SIZE, GENERAL = 224, GENERAL_SIZE = 40, DTMF_CONTACTS = 12168, APRS_BASE = 5512, LUCZ = 24576, BOOT_TEXT = 30016, VFO = [30096, 30152], ZONE_BITMAP = 32784, ZONE_DATA = 32816, ZONE_LAYOUT = 32879, ZONE_RECORD = 176, CONTACTS = 685600, CONTACT_SIZE = 24, LIST_COUNTS = 710176, LISTS = 710304, LIST_SIZE = 80, POWER_NAMES = { 0: "Default", 1: "Min", 3: "Low", 6: "Mid", 9: "High", 10: "Max" };
function blankChannel() {
  let r = new Uint8Array(CH_SIZE);
  return r.fill(255, 0, 16), put16(r, 32, 65535), put16(r, 34, 65535), r[40] = 22, r;
}
function decodeChannel(r, memory = !1) {
  let rxHz = getFreq(r, 16), txHz = getFreq(r, 20);
  if (rxHz === null || txHz === null) return null;
  let l1 = r[38], f1 = r[48], f4 = r[51], hasLoc = (l1 & 8) !== 0;
  return {
    name: getName(r, 0, 16),
    rxHz,
    txHz,
    mode: r[24] === 1 ? "dmr" : "fm",
    power: r[25],
    tot: r[27] * 15,
    rxTone: getTone(r, 32),
    txTone: getTone(r, 34),
    bw: f4 & 2 ? 25 : 12.5,
    rxOnly: (f4 & 4) !== 0 && !(memory && r[24] === 1 && u16(r, 52) === DMR_AES128_TX),
    allSkip: (f4 & 16) !== 0,
    zoneSkip: (f4 & 32) !== 0,
    vox: (f4 & 64) !== 0,
    squelch: r[55] <= FM_SQUELCH_OPEN ? r[55] : 10,
    colorCode: r[44] & 15,
    timeslot: r[49] & 64 ? 2 : 1,
    contact: u16(r, 46),
    rxList: r[43],
    aprs: r[45],
    ...memory && r[24] === 1 && dmrPrivacy(r) ? { dmrPrivacy: dmrPrivacy(r), dmrPrivacyKey: r[54] } : {},
    dmrId: l1 & 128 ? r[39] << 16 | r[40] << 8 | r[41] : 0,
    noBeep: (l1 & 64) !== 0,
    noEco: (l1 & 32) !== 0,
    dmo: (l1 & 4) !== 0,
    roam: (l1 & 1) !== 0,
    aliasTs1: f1 & 3,
    aliasTs2: f1 >> 2 & 3,
    useLocation: hasLoc,
    lat: getCoord(r[29], r[28], r[26]),
    lon: getCoord(r[36], r[31], r[30]),
    sfr: (l1 & 2) !== 0,
    sfrA: r[37],
    sfrB: r[42] & -65,
    acceptBadCrc: (r[42] & 48) === 32,
    toneBurst: r[42] !== 255 && (r[42] & 64) !== 0
    // FM: SFR byte B bit 6, read without the SFR flag (7.3.3); 0xFF = not set
  };
}
function encodeChannel(c, r, memory = !1) {
  getFreq(r, 16) === null && r.set(blankChannel()), putName(r, 0, 16, c.name), putFreq(r, 16, c.rxHz), putFreq(r, 20, c.txHz), r[24] = c.mode === "dmr" ? 1 : 0;
  let priv = c.dmrPrivacy ?? (c.dmrAesKid ? DMR_PRIV.aes : DMR_PRIV.default), aes128 = memory && !c.kind && c.mode === "dmr" && priv === DMR_PRIV.aes128;
  memory && !c.kind && c.mode === "dmr" && priv > DMR_PRIV.default && priv <= DMR_PRIV.aes128 ? (put16(r, 52, aes128 && !c.rxOnly ? DMR_AES128_TX : DMR_PRIV_BASE + priv), r[54] = priv === DMR_PRIV.off ? 0 : clamp(c.dmrPrivacyKey ?? c.dmrAesKid ?? 0, 0, 255)) : memory && dmrPrivacy(r) && r.fill(0, 52, 55), r[25] = clamp(c.power, 0, 255), r[27] = clamp(Math.ceil((c.tot || 0) / 15), 0, 255), putTone(r, 32, c.rxTone), putTone(r, 34, c.txTone), r[51] = r[51] & -119 | (c.bw === 25 ? 2 : 0) | (c.rxOnly || aes128 ? 4 : 0) | (c.allSkip ? 16 : 0) | (c.zoneSkip ? 32 : 0) | (c.vox ? 64 : 0), r[55] = clamp(c.squelch, 0, FM_SQUELCH_OPEN), r[44] = r[44] & 240 | c.colorCode & 15, r[49] = r[49] & -65 | (c.timeslot === 2 ? 64 : 0), put16(r, 46, c.contact || 0), r[43] = clamp(c.rxList || 0, 0, 255), r[45] = clamp(c.aprs || 0, 0, 255), r[38] = r[38] & -240 | (c.dmrId ? 128 : 0) | (c.noBeep ? 64 : 0) | (c.noEco ? 32 : 0) | (c.useLocation ? 8 : 0) | (c.dmo ? 4 : 0) | (c.sfr ? 2 : 0) | (c.roam ? 1 : 0), c.dmrId ? (r[39] = c.dmrId >> 16 & 255, r[40] = c.dmrId >> 8 & 255, r[41] = c.dmrId & 255) : (r[39] !== 0 || r[40] !== 22 || r[41] !== 0) && (r[39] = 0, r[40] = 22, r[41] = 0), r[48] = r[48] & -16 | c.aliasTs1 & 3 | (c.aliasTs2 & 3) << 2;
  let old = { lat: getCoord(r[29], r[28], r[26]), lon: getCoord(r[36], r[31], r[30]) };
  if (Math.abs(old.lat - (c.lat || 0)) > 5e-5 || Math.abs(old.lon - (c.lon || 0)) > 5e-5) {
    let [ah, am, al] = coordBytes(c.lat || 0), [oh, om, ol] = coordBytes(c.lon || 0);
    r[29] = ah, r[28] = am, r[26] = al, r[36] = oh, r[31] = om, r[30] = ol;
  }
  return r[37] = c.sfrA & 255, r[42] = c.sfrB & 191 | (c.toneBurst ? 64 : 0), c.acceptBadCrc ? r[42] = r[42] & -49 | 32 : (r[42] & 48) === 32 && (r[42] &= -49), r[42] === 255 && (r[42] = 207), r;
}
function dmrPrivacy(r) {
  let marker = u16(r, 52);
  if (marker === DMR_AES128_TX) return DMR_PRIV.aes128;
  let priv = marker - DMR_PRIV_BASE;
  return priv > DMR_PRIV.default && priv <= DMR_PRIV.aes128 ? priv : DMR_PRIV.default;
}
function clamp(v, lo, hi) {
  return v = Math.round(Number(v) || 0), v < lo ? lo : v > hi ? hi : v;
}
function zoneLayout(b) {
  return b[ZONE_LAYOUT] <= 4 ? 80 : 16;
}
function decodeZone(r, per) {
  let out = { name: getName(r, 0, 16), channels: [] };
  for (let i = 0; i < per; i++) {
    let n = u16(r, 16 + 2 * i);
    if (n === 0) break;
    out.channels.push(n);
  }
  return out;
}
function encodeZone(z, r) {
  return r.fill(0, 0, ZONE_RECORD), putName(r, 0, 16, z.name), z.channels.slice(0, 80).forEach((n, i) => put16(r, 16 + 2 * i, n)), r;
}
var CALL_TYPES = ["group", "private", "all"];
function decodeContact(r) {
  if (r[0] === 255 || r[20] > 2) return null;
  let type = CALL_TYPES[r[20]], id = type === "all" ? 16777215 : getBcdId(r, 16);
  if (!id) return null;
  let ts = r[23] !== 255 && !(r[23] & 1) ? r[23] & 2 ? 2 : 1 : 0;
  return { name: getName(r, 0, 16), id, type, timeslot: ts };
}
function encodeContact(c, r) {
  let was = decodeContact(r);
  return putName(r, 0, 16, c.name), putBcdId(r, 16, c.type === "all" ? 16777215 : c.id), r[20] = CALL_TYPES.indexOf(c.type), was || (r[21] = 0, r[22] = 0), (!was || was.timeslot !== c.timeslot) && (r[23] = c.timeslot ? c.timeslot - 1 << 1 : 1), r;
}
function decodeList(r, count) {
  let out = { name: getName(r, 0, 16), contacts: [] };
  for (let i = 0; i < Math.min(count - 1, 32); i++) {
    let c = u16(r, 16 + 2 * i);
    if (c === 0 || c > 1024) break;
    out.contacts.push(c);
  }
  return out;
}
function encodeList(l, r) {
  return r.fill(0, 0, LIST_SIZE), putName(r, 0, 16, l.name), l.contacts.slice(0, 32).forEach((n, i) => put16(r, 16 + 2 * i, n)), r;
}
var DTMF = "0123456789ABCD*#";
function decodeDtmf(r) {
  if (r[0] === 255 || r[0] === 0) return null;
  let code = "";
  for (let i = 16; i < 32 && r[i] < 16; i++) code += DTMF[r[i]];
  return { name: getName(r, 0, 16), code };
}
function encodeDtmf(d, r) {
  putName(r, 0, 16, d.name), r.fill(255, 16, 32);
  let code = String(d.code || "").toUpperCase(), n = 0;
  for (let ch of code) {
    let v = DTMF.indexOf(ch);
    v >= 0 && n < 16 && (r[16 + n++] = v);
  }
  return r;
}
var APRS_SIZE = 64, APRS_MAGIC = 16723;
function getPath(r, off) {
  let call = getName(r, off, 6).replace(/ +$/, "");
  if (!call) return "";
  let ssid = r[off + 6];
  return ssid >= 1 && ssid <= 15 ? `${call}-${ssid}` : call;
}
function putPath(r, off, text2) {
  let [call, ssid] = String(text2 || "").toUpperCase().split("-");
  r.fill(32, off, off + 6);
  for (let i = 0; i < 6 && i < call.length; i++) r[off + i] = call.charCodeAt(i) & 127;
  let s = Number(ssid);
  r[off + 6] = s >= 1 && s <= 15 ? s : 0;
}
function decodeAprs(r) {
  let magic = u16(r, 62);
  if (r[0] === 255 || r[0] === 0 || magic !== APRS_MAGIC && magic !== APRS_MAGIC - 1) return null;
  let flags = r[61], amb = magic === APRS_MAGIC ? flags >> 5 : flags >> 4 & 7;
  return {
    name: getName(r, 0, 8),
    ssid: r[8] <= 15 ? r[8] : 0,
    lat: getCoord(r[9], r[10], r[11]),
    lon: getCoord(r[12], r[13], r[14]),
    path1: getPath(r, 15),
    path2: getPath(r, 22),
    symTable: String.fromCharCode(r[29]),
    symCode: String.fromCharCode(r[30]),
    comment: getName(r, 31, 23),
    txHz: getFreq(r, 55) || 0,
    baud300: (flags & 1) !== 0,
    useFixed: (flags & 2) !== 0,
    qsy: (flags & 4) !== 0,
    silent: (flags & 8) !== 0,
    ambiguity: Math.min(amb, 4)
  };
}
function encodeAprs(a, r) {
  let was = decodeAprs(r);
  return was || r.fill(0), putName(r, 0, 8, a.name), r[8] = a.ssid & 15, (!was || was.lat !== a.lat || was.lon !== a.lon) && (r.set(coordBytes(a.lat), 9), r.set(coordBytes(a.lon), 12)), (!was || was.path1 !== a.path1) && putPath(r, 15, a.path1), (!was || was.path2 !== a.path2) && putPath(r, 22, a.path2), r[29] = (a.symTable || "/").charCodeAt(0) & 255, r[30] = (a.symCode || ">").charCodeAt(0) & 255, (!was || was.comment !== a.comment) && putName(r, 31, 24, a.comment), a.txHz ? putFreq(r, 55, a.txHz) : r.fill(0, 55, 59), r[61] = (a.baud300 ? 1 : 0) | (a.useFixed ? 2 : 0) | (a.qsy ? 4 : 0) | (a.silent ? 8 : 0) | (a.ambiguity & 7) << 5, put16(r, 62, APRS_MAGIC), r;
}
var QUICK_KEYS = 29988, QUICK_KEYS_V1 = 19201, QUICK_KEYS_V2 = 19202, KEYFN_TALKAROUND = 25, RT10_KEYS = 4;
function rt10QuickKeys(b) {
  return new DataView(b.buffer, b.byteOffset + QUICK_KEYS, 20);
}
function rt10TalkaroundKeys(b) {
  let slots = rt10QuickKeys(b), layout = slots.getUint16(0, !0);
  return Array.from({ length: RT10_KEYS }, (_, index) => layout === QUICK_KEYS_V2 ? slots.getUint8(2 + index) === KEYFN_TALKAROUND : layout === QUICK_KEYS_V1 ? slots.getUint16(2 + 2 * index, !0) === KEYFN_TALKAROUND : !1);
}
function encodeRt10TalkaroundKeys(b, previous, next) {
  if (!Array.isArray(next) || next.length !== RT10_KEYS || !next.every((value) => typeof value == "boolean") || next.every((enabled, index) => enabled === previous[index])) return;
  let slots = rt10QuickKeys(b);
  if (slots.getUint16(0, !0) !== QUICK_KEYS_V2) {
    let old = slots.getUint16(0, !0) === QUICK_KEYS_V1 ? Array.from({ length: 6 }, (_, index) => slots.getUint16(2 + 2 * index, !0)) : [];
    new Uint8Array(slots.buffer, slots.byteOffset, slots.byteLength).fill(0), slots.setUint16(0, QUICK_KEYS_V2, !0), old.forEach((value, index) => slots.setUint8(2 + index, value <= 255 ? value : 0));
  }
  next.forEach((enabled, index) => {
    enabled !== previous[index] && slots.setUint8(2 + index, enabled ? KEYFN_TALKAROUND : 0);
  });
}
function decodeGeneral(b) {
  let g = b.subarray(GENERAL, GENERAL + GENERAL_SIZE), kv = decodeArea(b).entries, bootImage = getValue(kv, BOOT_IMAGE_KEY), bootColor = decodeBootColor(b, bootImage);
  return {
    radioName: getName(g, 0, 8),
    dmrId: getBcdId(g, 8),
    groupHang: g[24] === 255 ? 0 : g[24],
    privateHang: g[25] === 255 ? 0 : g[25],
    bootLine1: getName(b, BOOT_TEXT, 16),
    bootLine2: getName(b, BOOT_TEXT + 16, 16),
    rt10TalkaroundKeys: rt10TalkaroundKeys(b),
    ...bootImageValid(bootImage) ? { bootImage } : {},
    ...bootColor ? { bootColor } : {},
    ...Object.fromEntries(KEYS.map((row) => [row.name, getKey(kv, row)])),
    ...Object.fromEntries(RECORD_KEYS.map((row) => [row.name, getRecord(kv, row)]))
  };
}
function encodeGeneral(s, b) {
  let was = decodeGeneral(b), g = b.subarray(GENERAL, GENERAL + GENERAL_SIZE);
  was.radioName !== s.radioName && putName(g, 0, 8, s.radioName), was.dmrId !== s.dmrId && (s.dmrId ? putBcdId(g, 8, s.dmrId) : g.fill(255, 8, 12)), was.groupHang !== s.groupHang && (g[24] = s.groupHang & 255), was.privateHang !== s.privateHang && (g[25] = s.privateHang & 255), was.bootLine1 !== s.bootLine1 && putName(b, BOOT_TEXT, 16, s.bootLine1), was.bootLine2 !== s.bootLine2 && putName(b, BOOT_TEXT + 16, 16, s.bootLine2), encodeRt10TalkaroundKeys(b, was.rt10TalkaroundKeys, s.rt10TalkaroundKeys);
}

export {
  hex,
  toHex,
  fromHex,
  sha256,
  u32le,
  u16le,
  u16be,
  le32,
  be32,
  concat,
  startsWith,
  equal,
  crc32,
  sleep,
  decodeBlock,
  encodeBlock,
  configure,
  setSink,
  note,
  error,
  context,
  report,
  currentError,
  trail,
  SIZE_KEYS,
  scrub,
  serialApi,
  CABLES,
  fromSerialInfo,
  fromUsbDevice,
  isCh340,
  describe2 as describe,
  RFOUNDRY_USB,
  RFOUNDRY_NET,
  LinkError,
  CableError,
  browserErrorKey,
  serialSupported,
  crc16,
  frame,
  parseFrames,
  SerialStream,
  Link,
  probe,
  grantedPorts,
  knownRadioPort,
  RADIO_INFO_LEN,
  flashBytes,
  parseRadioInfo,
  whyNoAnswer,
  noAnswerKey,
  EDITOR_REGIONS,
  IDDB_HEADER,
  TFTP_SIZE,
  CodeplugImage,
  getFreq,
  getBcdId,
  getTone,
  getName,
  putName,
  configureRt950Model,
  RT950,
  isRt950Image,
  decodeRt950Image,
  encodeRt950Model,
  imageFromNative,
  imageToNative,
  keepRt950Identity,
  ID_MAX,
  KEYS,
  RECORD_KEYS,
  decodeArea,
  getValue,
  setValue,
  deleteValue,
  dedupe,
  keyValid,
  getKey,
  keyValue,
  recordValid,
  getRecord,
  recordValue,
  sameRecord,
  putArea,
  BOOT_IMAGE_KEY,
  bootImageValid,
  BOOT_COLOR_AREA,
  encodeBootColor,
  LIMITS,
  CH_SIZE,
  DMR_PRIV,
  bankBitmap,
  channelAddr,
  GENERAL,
  DTMF_CONTACTS,
  APRS_BASE,
  LUCZ,
  BOOT_TEXT,
  VFO,
  ZONE_BITMAP,
  ZONE_DATA,
  ZONE_RECORD,
  CONTACTS,
  CONTACT_SIZE,
  LIST_COUNTS,
  LISTS,
  LIST_SIZE,
  POWER_NAMES,
  decodeChannel,
  encodeChannel,
  zoneLayout,
  decodeZone,
  encodeZone,
  decodeContact,
  encodeContact,
  decodeList,
  encodeList,
  decodeDtmf,
  encodeDtmf,
  APRS_SIZE,
  decodeAprs,
  encodeAprs,
  decodeGeneral,
  encodeGeneral
};
