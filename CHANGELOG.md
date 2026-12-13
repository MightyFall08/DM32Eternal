# Changelog

All notable changes to DM32Eternal. Versions follow [semantic versioning](https://semver.org/): the first number
changes when something stops working the old way.

## [1.1.0] - 2026-12-13

Firmware build `d12bac8f-wx5`, unchanged from 1.0.0.

### Added

- **DM32Eternal's own flasher** at <https://mightyfall08.github.io/DM32Eternal/flash/>: install, update, back up and
  restore in the browser, with the latest DM32Eternal firmware built in. It's the DM32 web flasher from DM32-nxdn-p25
  (MIT), set up to offer only DM32Eternal and to work without the fork's site.
- **Studio 1.1.0:** a **Flash firmware** link in the sidebar opens the flasher.

## [1.0.0] - 2026-12-13

The first release. Firmware build `d12bac8f-wx5`, based on
[DM32-nxdn-p25](https://github.com/donttellmeimcute/DM32-nxdn-p25) at commit `d12bac8f`.

### Firmware

#### Added

- **WIRES-X saved rooms on the radio.** Rooms and nodes saved from Studio appear in **Quick menu → 9 WX**, between
  *Connect by ID* and *Disconnect* (up to 32). Pick one and press OK to connect.
- **YSF room channels.** A YSF channel can be linked to a saved room. The first PTT on it asks the hotspot to connect
  to that room; after that, PTT talks normally, like a DMR talkgroup. The WIRES-X menu still works too. If the hotspot
  doesn't answer, the next PTT talks anyway, so the channel never locks up.
- **Every menu setting over USB.** Studio can read and change every row of the radio's Settings menu live: status
  LEDs, side keys, colors, tones, mic, VOX, power saving and more. Changes save and apply immediately, just as if you
  had pressed OK on the radio.
- **Modern status bar** (Settings → Display, off by default). It adds a phone-style battery, rising signal bars and a
  map pin for GPS. RX and TX show as a rounded capsule, and nothing shows while idle. It works with every visual
  style, including Bubble.

#### Changed

- **The firmware is English-only.** The Spanish menus are left out to make room for new features; about 49 KB of
  flash is now free.

### DM32Eternal Studio 1.0.0

#### Added

- **Codeplug editing:** channels, zones and contacts, with drag-and-drop reordering (several rows at once), undo and
  redo, and a list of changes to review before every Write.
- **Channels from contacts:** make channels from selected contacts in one step.
- **YSF & WIRES-X page:** save rooms and nodes, paste a list, and make a channel for each room. New YSF channels
  default to DN (V/D mode 2), the mode Yaesu radios and MMDVM hotspots use.
- **Startup screen designer:** four layouts and a choice of accent colors, or use your own picture.
- **Live radio settings:** every setting in the radio's menu, grouped the way the radio groups it, with a search box.
- **Import and export:**
  - CSV tables (also opens files from the RadioFoundry editor)
  - CHIRP and RepeaterBook files, added as new channels in their own zone
  - talkgroup lists, a .zip of every table, and qdmr codeplug files
  - every import can be undone in one step
- **Copy settings between channels:** power, tones, DMR color code and timeslot, digital-mode settings, scan, and more.
- **Demo radio:** try everything without a radio connected.

### Known limits

- Studio and the web flasher need desktop **Chrome or Edge**, which have Web Serial. Firefox and Safari don't.
- Tested on the author's own DM-32UV. Back up before flashing: the web flasher does this for you.

[1.1.0]: https://github.com/mightyfall08/DM32Eternal/releases/tag/v1.1.0
[1.0.0]: https://github.com/mightyfall08/DM32Eternal/releases/tag/V1.0.0
