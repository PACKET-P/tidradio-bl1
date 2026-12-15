# Troubleshooting

## The radio says nothing (or garbage)

1. Read the dongle's rate: in the demo press **Read** next to *Dongle baud* (or `await bl1.getBaud()`). It must equal the
   radio's UART rate (115200 for PACKET/P). If not, set it (**Set + reset**), wait about 6 seconds, reconnect.
   Odmaster changes the rate when you use it, so this is the usual cause.
2. If the rate is right, reboot the radio. A console that was fed garbage can stop answering.
3. Check the plug is fully seated in the programming port, the radio is on, and the radio's serial port is set up for
   a terminal (for PACKET/P: Packet, USB serial, Terminal).
4. Confirm you are writing to `FF02` (radio data), not `FF22` (dongle AT).

## Connect fails or characteristics are missing

- Close other pages and programs holding the dongle: Odmaster, a second tab of the demo, `at.exe`. It accepts one
  connection. `gatt.exe` prints `status=Connected` when something else has it.
- After `AT+RST` or a baud change wait about 6 seconds.
- Windows: remove a stale "TIDRADIO KIT" entry in Settings, Bluetooth, if connects hang. No pairing is needed.

## `NotFoundError: User cancelled the requestDevice() chooser`

You closed the chooser. Click Connect again and pick `TIDRADIO KIT`. If it is not in the list, power-cycle the dongle
and check it is not already connected to a phone.

## Web Bluetooth is not available

Use Chrome or Edge (Firefox and Safari do not implement it). The page must be https, `http://localhost`, or opened as
`file://`. Browsers do not allow Web Bluetooth in an embedded cross-origin frame without permission.

## Windows notes (learned the hard way)

- Windows' Bluetooth stack is the easy route. WSL2's is not: the adapter we tried (Realtek RTL8852AU, `0bda:4852`)
  attached through `usbipd`, showed up as `hci0`, then failed with *firmware file rtl_bt/rtl8852au_fw not found* no
  matter where the file was placed (`/lib/firmware`, `/mnt/wslg/distro/lib/firmware`, `/tmp/fw` in the Ubuntu and in
  the WSL system distro, with `firmware_class.path` set to each). We did not find the cause. A WSL kernel with the
  firmware built in (`CONFIG_EXTRA_FIRMWARE`) is the remaining option. Use Windows-side tools instead.
- **`usbipd bind` replaces the adapter's Windows driver** with a USBIP stub (the device shows as "USBIP Shared Device"
  and Windows loses Bluetooth). `usbipd detach` is not enough; run `usbipd unbind --busid <ID>` as administrator and
  replug the adapter.
- The *Bluetooth Support Service* (`bthserv`) must be running (`Start-Service bthserv`).
- If the C: drive is full, `csc.exe` fails with "There is not enough space on the disk" and other things break in
  odd ways.
- Headless Chrome started from WSL does not print to the terminal. For automated checks, serve the page with
  `tests/serve.py` and have the page POST its result back (see `tests/`).

## Running from Node.js

The library only needs an object shaped like `navigator.bluetooth`. In Node, a polyfill such as the `webbluetooth`
package supplies one. This has **not been tested** here:

```js
import { BL1 } from "tidradio-bl1";
import { bluetooth } from "webbluetooth";
const bl1 = new BL1({ bluetooth });
await bl1.connect();
```
