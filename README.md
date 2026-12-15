# tidradio-bl1

<img align="right" width="150" alt="The TIDRADIO BL-1 wireless programming adapter" src="docs/images/bl1.jpg">

A small Web Bluetooth library for the **TIDRADIO TD-BL-1** wireless programming adapter (advertises as
`TIDRADIO KIT`), plus the protocol notes we worked out for it.

**[Try the terminal demo in your browser](https://packet-p.github.io/tidradio-bl1/)** (Chrome or Edge)

The dongle is a BLE-to-UART bridge for a handheld's programming port. This library gives you:

- a **byte pipe to the radio**: write, receive events, `readExactly` / `readUntil` / `request` for building a
  programming protocol on top
- the dongle's own **settings**: name and the serial baud rate to the radio (which the vendor tool changes behind your back)
- a **text terminal** layer for radios with a console
- a **demo terminal** page

It contains no radio-specific programming protocol. That is a client of this pipe.

Status: verified on one dongle against a DM-32UV running PACKET/P (a TNC2-style serial console at 115200). Browser
only; the Node.js route is untested.

## Try it

Chrome or Edge. Plug the dongle into the radio's programming port, power both on, then open
[`demo/terminal.html`](demo/terminal.html) straight from disk (or over `http://localhost`), click **Connect** and pick
`TIDRADIO KIT`.

**Live demo (GitHub Pages):** https://packet-p.github.io/tidradio-bl1/ opens the terminal straight away. It is served over https and runs in your browser. For it to
be deployed, set Settings, Pages, Source to **GitHub Actions** on the repo; the workflow in
`.github/workflows/pages.yml` then deploys on every push to `main`. `./build-site.sh` builds the same site locally
into `_site/` (ignored by git).

## Use it

```html
<script src="dist/bl1.js"></script>
<script>
  const { BL1, TextTerminal } = TidradioBL1;
  const bl1 = new BL1();
  button.onclick = async () => {                       // a click: the browser shows a device chooser
    await bl1.connect();
    console.log(await bl1.getName(), await bl1.getBaud());     // "TIDRADIO KIT" 115200
    const term = new TextTerminal(bl1);
    term.on("text", s => console.log(s));
    await term.sendLine("HELP");
  };
</script>
```

See [docs/API.md](docs/API.md).

## Layout

| | |
|---|---|
| `src/bl1.mjs` | the library (ES module) |
| `dist/bl1.js` | the same as a classic script / CommonJS, built by `./build.sh` |
| `demo/terminal.html` | terminal demo |
| `build-site.sh`, `.github/workflows/pages.yml` | build and deploy the GitHub Pages site (the demo is its front page) |
| `docs/PROTOCOL.md` | the dongle's GATT table, AT commands, baud codes, behaviour |
| `docs/DISCOVERY.md` | how it was found, including what failed |
| `docs/TROUBLESHOOTING.md` | silent radio, baud mismatch, Windows and WSL traps |
| `docs/API.md` | the library API |
| `tools/windows/` | `scan`, `gatt` and `at` command-line tools for Windows (C#, built with the compiler Windows ships) |
| `tools/odmaster-logger.js` | console snippet that logs a page's Web Bluetooth traffic |
| `tests/` | mock-dongle tests (`mock-test.html`), a demo smoke test, and `serve.py` |

## Tests

The tests run in a browser against a mock dongle (no hardware):

```
./tests/serve.py            # then open http://localhost:8765/tests/mock-test.html
```

26 checks: AT framing and write-with-response, the baud codes and the link drop after a reset, chunking and write
order, reads across notification boundaries, a reply that beats the write's completion, disconnects, and the text layer's
CR LF and UTF-8 handling across chunks. `tests/demo-smoke.html` checks the demo page loads.

## The things that bite

- The dongle's baud rate is stored on the dongle, and **Odmaster changes it** per radio model. A silent radio is usually this.
- `FF02` is the radio, `FF22` is the dongle. AT commands need write-**with**-response.
- One connection at a time: close other tabs and tools.
- No battery level, firmware or model strings: those standard characteristics exist but are empty (checked, including while charging).

Details and the rest are in [docs/PROTOCOL.md](docs/PROTOCOL.md).

## Not included

The vendor's Odmaster script (it is theirs; the docs explain how to look at it), and any credentials.

## Licence

[MIT](LICENSE).
