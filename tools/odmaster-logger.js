// Logs every Web Bluetooth write, notification start and notification of a page into the console and into window.__bt.
// Paste into the DevTools console BEFORE the page connects, with the console's context set to the frame that owns the
// Bluetooth code (Odmaster uses an iframe: pick it in the dropdown at the top left, or use Local Overrides, see
// docs/DISCOVERY.md). Afterwards: copy(__bt.join('\n'))
(() => {
  try {
    const P = BluetoothRemoteGATTCharacteristic.prototype, t0 = performance.now();
    const hx = v => [...new Uint8Array(v.buffer || v)].map(b => b.toString(16).padStart(2, "0")).join(" ");
    const asc = v => [...new Uint8Array(v.buffer || v)].map(b => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join("");
    const T = () => ((performance.now() - t0) / 1000).toFixed(2) + "s";
    window.__bt = window.__bt || [];
    const L = e => { window.__bt.push(e); console.log("BTLOG " + e); };
    for (const m of ["writeValue", "writeValueWithResponse", "writeValueWithoutResponse"]) {
      const o = P[m]; if (!o) continue;
      P[m] = function (v) { L(`${T()} ${m} ${this.uuid.slice(4, 8)} ${hx(v)}  |${asc(v)}|`); return o.apply(this, arguments); };
    }
    const s = P.startNotifications;
    P.startNotifications = function () {
      L(`${T()} startNotifications ${this.uuid.slice(4, 8)}`);
      const c = this;
      c.addEventListener("characteristicvaluechanged", e => L(`${T()} notify ${c.uuid.slice(4, 8)} ${hx(e.target.value)}  |${asc(e.target.value)}|`));
      return s.apply(this, arguments);
    };
    L("logger installed");
  } catch (e) { console.log("BTLOG failed " + e); }
})();
