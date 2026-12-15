// Generated from src/bl1.mjs by build.sh. Do not edit.
(function (root) {
// tidradio-bl1: a Web Bluetooth library for the TIDRADIO TD-BL-1 wireless programming adapter.
//
// The BL-1 is a BLE-to-UART bridge that plugs into a radio's programming port. This library gives you:
//   * BL1:           connect, a raw byte pipe to the radio (write / events / readExactly / request) and the dongle's
//                    own AT commands (name, serial baud rate)
//   * TextTerminal:  a line/text layer on top, for radios that offer a text console (e.g. a TNC2-style prompt)
//
// The protocol is documented in docs/PROTOCOL.md. Short version, from the dongle's GATT table:
//   service FF00:  FF02 write -> radio UART TX     FF01 notify <- radio UART RX      (the radio data path)
//                  FF22 write -> dongle AT command  FF21 notify <- AT reply            (the dongle's settings)
//
// No dependencies. Runs wherever a Web Bluetooth `bluetooth` object exists: Chrome or Edge, or Node.js with a
// polyfill such as the `webbluetooth` package (pass it in as `new BL1({ bluetooth })`).

/** The 128-bit form of a 16-bit Bluetooth UUID (polyfills are happier with the long form). */
const uuid16 = n => "0000" + n.toString(16).padStart(4, "0") + "-0000-1000-8000-00805f9b34fb";

const UUIDS = {
  SERVICE: uuid16(0xff00),
  RX: uuid16(0xff01),      // notify: bytes from the radio
  TX: uuid16(0xff02),      // write: bytes to the radio
  AT_REPLY: uuid16(0xff21), // notify: replies to AT commands
  AT: uuid16(0xff22),      // write (with response): AT commands
  // Present on the dongle, not used by this library:
  SERVICE_AE00: uuid16(0xae00),
  DEVICE_INFO: uuid16(0x180a),
  BATTERY: uuid16(0x180f),
};

/**
 * The dongle's serial rates: bits per second -> the code `AT+BAUD=<code>` takes. Found by trying codes 0..15 from a
 * 115200 baseline; every other code left the rate unchanged. Odmaster, the vendor tool, picks one per radio model.
 */
const BAUD_CODES = Object.freeze({ 9600: 2, 38400: 5, 57600: 6, 115200: 7 });

const te = new TextEncoder();
const asBytes = d => (typeof d === "string" ? te.encode(d) : d instanceof Uint8Array ? d : new Uint8Array(d));
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Notification payloads are DataViews over a buffer the stack may reuse: copy.
const copyView = v => new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength));

class BL1Error extends Error {
  constructor(message, code) { super(message); this.name = "BL1Error"; this.code = code; }
}

/**
 * One connection to one dongle.
 *
 * Events (`bl1.on(type, fn)` returns an unsubscribe function):
 *   "data"        Uint8Array   bytes the radio sent (FF01)
 *   "at"          string       raw text the dongle sent on its AT channel (FF21), NUL bytes removed
 *   "disconnect"  undefined    the link dropped (also after setBaud: the dongle resets)
 */
class BL1 {
  /**
   * @param {object}  [o]
   * @param {object}  [o.bluetooth]  a Web Bluetooth `bluetooth` object. Default: navigator.bluetooth
   * @param {number}  [o.chunk=20]   bytes per write to the radio. 20 fits the default BLE ATT MTU (23)
   * @param {number}  [o.writeGapMs=0] pause between chunks, for a radio that drops bytes
   * @param {number}  [o.atTimeoutMs=2500] how long an AT command waits for its reply
   * @param {number}  [o.rxLimit=65536] cap on the receive buffer kept for readExactly/request
   */
  constructor(o = {}) {
    // An explicit `bluetooth: null` means "none" (not "use the default"), so a missing API can be tested for
    this.bluetooth = "bluetooth" in o ? o.bluetooth : globalThis.navigator?.bluetooth;
    this.chunk = o.chunk ?? 20;
    this.writeGapMs = o.writeGapMs ?? 0;
    this.atTimeoutMs = o.atTimeoutMs ?? 2500;
    this.rxLimit = o.rxLimit ?? 65536;
    this.device = null;
    this._h = { data: new Set(), at: new Set(), disconnect: new Set() };
    this._rx = new Uint8Array(0);
    this._rxWaiters = new Set();
    this._atText = "";
    this._atWaiters = new Set();
    this._wq = Promise.resolve();   // serialises radio writes
    this._aq = Promise.resolve();   // serialises AT commands
  }

  /** True where a Web Bluetooth object is available (Chrome/Edge over https, localhost or file://). */
  static isSupported(bluetooth = globalThis.navigator?.bluetooth) { return !!bluetooth; }

  get connected() { return !!this.device?.gatt?.connected; }
  get name() { return this.device?.name ?? null; }

  on(type, fn) {
    if (!this._h[type]) throw new BL1Error("unknown event " + type, "BAD_EVENT");
    this._h[type].add(fn);
    return () => this._h[type].delete(fn);
  }
  _emit(type, arg) { for (const fn of [...this._h[type]]) { try { fn(arg); } catch (e) { console.error(e); } } }

  /**
   * Ask the user to pick a dongle (a browser chooser, so call this from a click handler) and connect to it.
   * @param {object}  [o]
   * @param {string}  [o.namePrefix="TIDRADIO"]  the dongle advertises as "TIDRADIO KIT"
   * @param {object}  [o.device]   skip the chooser and use this BluetoothDevice (e.g. from getDevices())
   */
  async connect(o = {}) {
    if (!this.bluetooth) throw new BL1Error("Web Bluetooth is not available here", "UNSUPPORTED");
    if (this.connected) throw new BL1Error("already connected", "BUSY");
    this.device = o.device ?? await this.bluetooth.requestDevice({
      filters: [{ namePrefix: o.namePrefix ?? "TIDRADIO" }, { services: [UUIDS.SERVICE] }],
      optionalServices: [UUIDS.SERVICE, UUIDS.SERVICE_AE00, UUIDS.DEVICE_INFO, UUIDS.BATTERY],
    });
    this._onGattLost = () => { this._drop(); this._emit("disconnect"); };
    this.device.addEventListener("gattserverdisconnected", this._onGattLost);
    try {
      const server = await this.device.gatt.connect();
      const svc = await server.getPrimaryService(UUIDS.SERVICE);
      const get = u => svc.getCharacteristic(u);
      this._tx = await get(UUIDS.TX);
      this._at = await get(UUIDS.AT);
      this._rxChar = await get(UUIDS.RX);
      this._atReply = await get(UUIDS.AT_REPLY);
      this._rxFn = ev => this._onRx(copyView(ev.target.value));
      this._atFn = ev => this._onAtReply(copyView(ev.target.value));
      this._rxChar.addEventListener("characteristicvaluechanged", this._rxFn);
      this._atReply.addEventListener("characteristicvaluechanged", this._atFn);
      await this._rxChar.startNotifications();
      await this._atReply.startNotifications();
    } catch (e) {
      this.disconnect();
      throw e;
    }
    return this;
  }

  /** Drop the link. Safe to call when already disconnected. */
  disconnect() {
    if (this.device?.gatt?.connected) this.device.gatt.disconnect();
    this._drop();
  }

  _drop() {
    // Reject anything still waiting, so a caller is never left hanging on a dead link
    for (const w of [...this._rxWaiters]) w.fail(new BL1Error("disconnected", "DISCONNECTED"));
    for (const w of [...this._atWaiters]) w.fail(new BL1Error("disconnected", "DISCONNECTED"));
    if (this.device && this._onGattLost) this.device.removeEventListener("gattserverdisconnected", this._onGattLost);
    this._rxChar?.removeEventListener?.("characteristicvaluechanged", this._rxFn);
    this._atReply?.removeEventListener?.("characteristicvaluechanged", this._atFn);
    this._tx = this._at = this._rxChar = this._atReply = null;
  }

  _need() { if (!this.connected || !this._tx) throw new BL1Error("not connected", "DISCONNECTED"); }

  // ---------------------------------------------------------------- the radio data path (FF02 out, FF01 in)

  /**
   * Send bytes to the radio. Writes are queued and split into `chunk`-byte BLE writes, in order.
   * @param {Uint8Array|ArrayBuffer|number[]|string} data   a string is sent as UTF-8
   */
  write(data) {
    const bytes = asBytes(data);
    this._wq = this._wq.then(async () => {
      this._need();
      const noResp = this._tx.properties?.writeWithoutResponse;
      for (let i = 0; i < bytes.length; i += this.chunk) {
        const part = bytes.slice(i, i + this.chunk);
        if (noResp) await this._tx.writeValueWithoutResponse(part);
        else await this._tx.writeValueWithResponse(part);
        if (this.writeGapMs && i + this.chunk < bytes.length) await sleep(this.writeGapMs);
      }
    });
    // A failed write must not poison the queue for later writes, but the caller still sees the error
    const done = this._wq;
    this._wq = this._wq.catch(() => {});
    return done;
  }

  _onRx(bytes) {
    // Keep a bounded buffer for readExactly/request, then tell listeners
    const merged = new Uint8Array(this._rx.length + bytes.length);
    merged.set(this._rx); merged.set(bytes, this._rx.length);
    this._rx = merged.length > this.rxLimit ? merged.slice(merged.length - this.rxLimit) : merged;
    for (const w of [...this._rxWaiters]) w.check();
    this._emit("data", bytes);
  }

  /** Discard bytes received so far that nobody has consumed. Call before a request/response exchange. */
  flush() { this._rx = new Uint8Array(0); }

  /** Bytes received and not yet consumed by readExactly/readUntil/request. */
  get pending() { return this._rx.length; }

  /**
   * Wait until the receive buffer satisfies `pred(buf) -> number|false` and consume that many bytes.
   * The predicate returns how many bytes to take (e.g. up to and including a terminator), or false to keep waiting.
   */
  readUntil(pred, { timeoutMs = 2000 } = {}) {
    this._need();
    return new Promise((resolve, reject) => {
      const w = {
        check: () => {
          const n = pred(this._rx);
          if (n === false || n === undefined) return;
          const out = this._rx.slice(0, n); this._rx = this._rx.slice(n);
          cleanup(); resolve(out);
        },
        fail: e => { cleanup(); reject(e); },
      };
      const timer = setTimeout(() => w.fail(new BL1Error(`timed out after ${timeoutMs} ms (${this._rx.length} bytes pending)`, "TIMEOUT")), timeoutMs);
      const cleanup = () => { clearTimeout(timer); this._rxWaiters.delete(w); };
      this._rxWaiters.add(w);
      w.check();
    });
  }

  /** Consume exactly `n` bytes from the radio. */
  readExactly(n, opts) { return this.readUntil(buf => (buf.length >= n ? n : false), opts); }

  /**
   * Send a request and read the reply, the shape of most radio programming protocols.
   * @param {Uint8Array|string} data
   * @param {object} [o]
   * @param {number|function} o.until  a byte count, or `pred(buf) -> number|false` as in readUntil
   * @param {number} [o.timeoutMs=2000]
   * @param {boolean} [o.flush=true]   drop stale bytes first
   */
  async request(data, { until, timeoutMs = 2000, flush = true } = {}) {
    if (until === undefined) throw new BL1Error("request needs `until`", "BAD_ARGS");
    if (flush) this.flush();
    // Start listening before the write completes: a fast radio can answer before writeValue resolves
    const reply = this.readUntil(typeof until === "number" ? (b => (b.length >= until ? until : false)) : until, { timeoutMs });
    reply.catch(() => {});
    await this.write(data);
    return reply;
  }

  // ---------------------------------------------------------------- the dongle's AT channel (FF22 out, FF21 in)

  _onAtReply(bytes) {
    // The dongle pads some replies with NUL bytes (an "OK" after AT+RST arrives as 0d 0a 4f 4b 00 00 ...)
    const text = new TextDecoder().decode(bytes).replace(/\0+/g, "");
    if (!text) return;
    this._atText += text;
    for (const w of [...this._atWaiters]) w.check();
    this._emit("at", text);
  }

  /**
   * Send an AT command to the dongle and return its reply, without the trailing OK.
   * Commands: "AT+NAME?", "AT+BAUD?", "AT+BAUD=<code>", "AT+RST" (see docs/PROTOCOL.md). Prefer getName/getBaud/setBaud.
   * Commands are queued so replies never interleave.
   * @returns {Promise<string>} e.g. "+BAUD: 115200bps"
   */
  at(command, { timeoutMs = this.atTimeoutMs } = {}) {
    const run = async () => {
      this._need();
      this._atText = "";
      const reply = new Promise((resolve, reject) => {
        const w = {
          check: () => {
            const m = /^([\s\S]*?)\r?\n?OK\s*$/.exec(this._atText);
            if (m) { cleanup(); resolve(m[1].trim()); }
            else if (/ERROR/i.test(this._atText)) { cleanup(); reject(new BL1Error("dongle replied " + this._atText.trim(), "AT_ERROR")); }
          },
          fail: e => { cleanup(); reject(e); },
        };
        const timer = setTimeout(() => w.fail(new BL1Error(`no reply to ${command} (got ${JSON.stringify(this._atText)})`, "TIMEOUT")), timeoutMs);
        const cleanup = () => { clearTimeout(timer); this._atWaiters.delete(w); };
        this._atWaiters.add(w);
      });
      reply.catch(() => {});
      // FF22 only works as a write WITH response: without response the dongle ignores it
      await this._at.writeValueWithResponse(te.encode(command + "\r\n"));
      return reply;
    };
    const p = this._aq.then(run);
    this._aq = p.catch(() => {});
    return p;
  }

  /** The dongle's Bluetooth name, normally "TIDRADIO KIT". */
  async getName() {
    const r = await this.at("AT+NAME?");
    const m = /\+NAME:\s*(.*)/.exec(r);
    if (!m) throw new BL1Error("unexpected reply " + JSON.stringify(r), "BAD_REPLY");
    return m[1].trim();
  }

  /** The dongle's current serial rate to the radio, in bits per second. */
  async getBaud() {
    const r = await this.at("AT+BAUD?");
    const m = /\+BAUD:\s*(\d+)/.exec(r);
    if (!m) throw new BL1Error("unexpected reply " + JSON.stringify(r), "BAD_REPLY");
    return Number(m[1]);
  }

  /**
   * Set the dongle's serial rate. The dongle stores it and restarts, which DROPS THE LINK: reconnect after about
   * 6 seconds. A radio that does not run at this rate will answer garbage or nothing (and one console we saw hung
   * until it was rebooted).
   * @param {number} bps  one of 9600, 38400, 57600, 115200
   */
  async setBaud(bps) {
    const code = BAUD_CODES[bps];
    if (code === undefined) throw new BL1Error(`unsupported rate ${bps}; the dongle takes ${Object.keys(BAUD_CODES).join(", ")}`, "BAD_ARGS");
    this._need();
    await this._at.writeValueWithResponse(te.encode(`AT+BAUD=${code}\r\n`));
    await sleep(300);
    // The reset drops the link, so this write may be reported as failed: expected
    await this._at.writeValueWithResponse(te.encode("AT+RST\r\n")).catch(() => {});
  }
}

/**
 * Text on top of a BL1, for a radio console. Decodes UTF-8 across chunk boundaries, drops ANSI escapes and turns
 * CR / CR LF into LF. Events: "text" (string), "disconnect".
 */
class TextTerminal {
  /**
   * @param {BL1} bl1
   * @param {object} [o]
   * @param {string} [o.eol="\r"]  what sendLine appends. A TNC2-style console wants "\r"
   */
  constructor(bl1, o = {}) {
    this.bl1 = bl1;
    this.eol = o.eol ?? "\r";
    this._dec = new TextDecoder("utf-8", { fatal: false });
    this._h = { text: new Set(), disconnect: new Set() };
    this._pendingCR = false;
    this._offData = bl1.on("data", b => this._text(b));
    this._offDisc = bl1.on("disconnect", () => this._emit("disconnect"));
  }
  on(type, fn) { this._h[type].add(fn); return () => this._h[type].delete(fn); }
  _emit(type, arg) { for (const fn of [...this._h[type]]) { try { fn(arg); } catch (e) { console.error(e); } } }
  _text(bytes) {
    let s = this._dec.decode(bytes, { stream: true }).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
    if (this._pendingCR && s.startsWith("\n")) s = s.slice(1);      // a CR LF split across two chunks
    this._pendingCR = s.endsWith("\r");
    s = s.replace(/\r\n?/g, "\n");
    if (s) this._emit("text", s);
  }
  sendLine(line) { return this.bl1.write(line + this.eol); }
  send(text) { return this.bl1.write(text); }
  /** Ctrl-C: PACKET/P's console uses it to leave converse mode. */
  sendCtrlC() { return this.bl1.write([3]); }
  close() { this._offData(); this._offDisc(); }
}
const api = { BL1, BL1Error, TextTerminal, BAUD_CODES, UUIDS, uuid16 };
if (typeof module !== "undefined" && module.exports) module.exports = api;
root.TidradioBL1 = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
