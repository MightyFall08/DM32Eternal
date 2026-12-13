# DM32Eternal

Better firmware features and a friendlier programming app for the **Baofeng DM-32UV**.

**Website, downloads and instructions: <https://mightyfall08.github.io/DM32Eternal/>**

DM32Eternal has two parts:

- **DM32Eternal firmware**: [DM32-nxdn-p25](https://github.com/donttellmeimcute/DM32-nxdn-p25) (built on
  [RadioFoundry](https://github.com/RadioFoundry)) plus WIRES-X saved rooms on the radio, YSF room channels,
  every menu setting reachable over USB, and an optional modern status bar.
- **DM32Eternal Studio**: a programming app (CPS) in a single HTML file. Open it in Chrome or Edge. It needs no
  install and works offline.

## Download

| File | What it is |
| --- | --- |
| [DM32Eternal-firmware.bin](https://github.com/mightyfall08/DM32Eternal/releases/latest/download/DM32Eternal-firmware.bin) | The radio firmware, flashed with the web flasher |
| [DM32Eternal-Studio.html](https://github.com/mightyfall08/DM32Eternal/releases/latest/download/DM32Eternal-Studio.html) | The programming app, opened in Chrome or Edge |

Every version is on the [Releases](https://github.com/mightyfall08/DM32Eternal/releases) page.

## Quick start

1. **Flash the firmware.** Open the [DM32 web flasher](https://donttellmeimcute.github.io/dm32-web-cps-flasher/)
   in desktop Chrome or Edge and choose **Use my own firmware build** → `DM32Eternal-firmware.bin`. Hold **PTT + SK1**
   while turning the radio on, until the LED is green. The flasher backs up your radio and installs the voice codec
   from your own radio.
2. **Program the radio.** Open `DM32Eternal-Studio.html` in Chrome or Edge, connect the programming cable and click
   **Read**. Make your changes, then click **Write**.

The [website](https://mightyfall08.github.io/DM32Eternal/) has the full instructions, tips for YSF and WIRES-X
through a hotspot, and answers to common questions.

## What's new

See [CHANGELOG.md](CHANGELOG.md).

## In this repository

- `docs/`: the website (GitHub Pages)
- `firmware/`: the firmware's source changes as patches on DM32-nxdn-p25, and how to build it
- `studio/`: DM32Eternal Studio's source

## License

The firmware changes are GPL-3.0-or-later, like the DM32-nxdn-p25 fork they apply to. DM32Eternal Studio is MIT, like
the RadioFoundry editor code it builds on. See [LICENSE.md](LICENSE.md).

DM32Eternal is an independent hobby project. It is not affiliated with Baofeng, RadioFoundry or the DM32-nxdn-p25
project. Use it at your own risk and transmit only where you're licensed to.
