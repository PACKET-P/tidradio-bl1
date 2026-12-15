# How the protocol was found

The dongle has no public documentation that we could find (searches for the TD-BL-1, `FF02`/`FF22`, and Odmaster
protocol turned up only manuals and product listings). This is the route that worked, in case a different model needs
the same treatment.

## 1. Scan and read the GATT table

Windows' Bluetooth stack worked on the first try with a USB adapter; the same adapter did not work from WSL (see
[TROUBLESHOOTING.md](TROUBLESHOOTING.md)). `tools/windows/` has small C# programs, built with the compiler that comes
with Windows (no SDK, no Python):

- `scan.exe`   20-second BLE scan: MAC, signal, name, advertised service UUIDs
- `gatt.exe <MAC>`  connect and list services and characteristics with properties
- `at.exe <MAC> 'ff22=AT+BAUD?\r\n' ...`  write each argument to the named characteristic and print every notification

The scan found `TIDRADIO KIT` (strong signal, advertising `FF00`); the GATT dump gave the table in
[PROTOCOL.md](PROTOCOL.md).

## 2. Which characteristic is which

Subscribing to every notify characteristic and typing at a radio console showed:

- Output arrived on `FF01` once the dongle's rate matched the radio. That identified the radio read path.
- `FF21` only ever produced short `?` / `00 00` fragments. That looked like noise at first and turned out to be the AT
  channel answering things it did not understand.

We guessed the pairs wrongly several times (`FF02` vs `FF22` for data). The log from Odmaster, below, settled it.

## 3. Read the vendor's code

Odmaster Web is an ordinary web page. After logging in, a Chrome DevTools Network capture ("Save all as HAR with
content") contains its scripts. The Bluetooth code is `ruoyi/bluetooth.js`, about 70 KB, obfuscated with jsjiami v7
(string array, RC4 plus a custom base64). The obfuscation was not worth undoing. What stays readable is enough:

- variable names `readCharacteristic`, `writeCharacteristic`, `atReadCharacteristic`, `atWriteCharacteristic`,
  `baudValue`, `atValue`: two channels, one of them AT
- the UUID strings `0000ff01-…` and `0000ff22-…`
- regular expressions for `+BAUD: (…)` and `+NAME: (…)`
- the string `AT+RST`

## 4. Log what the page actually does

Because the string table was obfuscated, the reliable method was to log the Web Bluetooth calls themselves.

A snippet pasted into the DevTools console (`tools/odmaster-logger.js`) patches
`BluetoothRemoteGATTCharacteristic.prototype` to print every write, every `startNotifications` and every notification.
It printed nothing at first, because **Odmaster runs its pages inside an iframe** (it is a RuoYi admin site with tabs)
and the console patches only the top frame. Two ways around that:

- choose the iframe in the console's context dropdown (top left) before pasting; or
- Chrome **Local Overrides** (DevTools, Sources, Overrides): save a copy of `bluetooth.js` with the logger
  prepended, so it runs in the page's own context before any of its code. That is what worked here.

The capture is reproduced in [PROTOCOL.md](PROTOCOL.md). In short it showed the AT commands, that they go to `FF22`,
and that the baud rate is set by a numeric code followed by `AT+RST`.

*Not included in this repository:* the vendor's script itself, which is theirs. The logger and the instructions to apply
it are.

## 5. Map the baud codes

With the AT syntax known, `at.exe` stepped through codes 0 to 12 and 15: set the code from a 115200 baseline, `AT+RST`,
wait about 7 seconds, query. See the table in [PROTOCOL.md](PROTOCOL.md). A first pass that did not start from a
fixed baseline was inconclusive, because a code that did nothing looked the same as one that matched the previous
rate. Starting each from 115200 fixed that.

## 6. Battery and device information

The GATT table lists the standard Battery (`180F/2A19`, read and notify) and Device Information (`180A`) services, so
a battery level looked possible. `tools/windows/read.exe <MAC> <seconds>` reads every readable characteristic and
watches the battery one for that long. Results on our unit:

- every one of them reads as **0 bytes**, except the device name (`2A00`, "TIDRADIO KIT")
- subscribing to `2A19` works and nothing arrives, with the dongle in the radio's port, and for 90 s while it was
  unplugged from the radio and put on a charger
- 18 read-only AT guesses for a battery or version query (`AT+BAT?`, `AT+VBAT?`, `AT+VER?`, `AT+MAC?`, `AT+HELP` and
  others, all listed in [PROTOCOL.md](PROTOCOL.md)) came back as NUL bytes: "not understood"
- Odmaster never reads these characteristics in the capture either

The dongle declares the standard services and leaves them empty, so there is no battery format to document.

## What did not work (so nobody repeats it)

- Writing AT commands with write-without-response: silently ignored.
- AT commands on `FF02`: forwarded to the radio.
- Guessing command variants (`AT`, `AT+NAME`, `AT+BAUD`, no CR LF) before we had the capture.
- Looking for a battery level: empty characteristic, no notifications, no AT command (section 6).
- PowerShell: version 5.1 cannot subscribe to WinRT events (`Register-ObjectEvent` fails), and `Add-Type` cannot
  reference `.winmd` files. The compiled `csc.exe` tools above work, using `add_Received` / `add_ValueChanged`
  through reflection (the C# event syntax is refused for WinRT events by that old compiler).
- Passing the adapter into WSL with `usbipd`: see TROUBLESHOOTING.md.
