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

| | What it is |
| --- | --- |
| [**DM32Eternal Flasher**](https://mightyfall08.github.io/DM32Eternal/flash/) | Installs or updates the firmware, in the browser |
| [DM32Eternal-Studio.html](https://github.com/mightyfall08/DM32Eternal/releases/latest/download/DM32Eternal-Studio.html) | The programming app, opened in Chrome or Edge |
| [DM32Eternal-firmware.bin](https://github.com/mightyfall08/DM32Eternal/releases/latest/download/DM32Eternal-firmware.bin) | The firmware file itself, for other flashing tools |

Every version is on the [Releases](https://github.com/mightyfall08/DM32Eternal/releases) page.

## Quick start

1. **Flash the firmware.** Open the [DM32Eternal Flasher](https://mightyfall08.github.io/DM32Eternal/flash/) in
   desktop Chrome or Edge. Choose **Update** if the radio already runs DM32-nxdn-p25, RadioFoundry or DM32Eternal, or
   **Install** if it runs Baofeng's firmware. The flasher backs up your radio first and installs the voice codec from
   your own radio.
2. **Program the radio.** Open `DM32Eternal-Studio.html` in Chrome or Edge, connect the programming cable and click
   **Read**. Make your changes, then click **Write**.

The [website](https://mightyfall08.github.io/DM32Eternal/) has the full instructions, tips for YSF and WIRES-X
through a hotspot, and answers to common questions.

## Support

DM32Eternal is free. If it saves you time, you can [buy me a coffee](https://buymeacoffee.com/mightyfall08) ☕.
Bug reports and ideas are just as welcome: [open an issue](https://github.com/mightyfall08/DM32Eternal/issues).

## What's new

See [CHANGELOG.md](CHANGELOG.md).

## In this repository

- `docs/`: the website (GitHub Pages); `docs/flash/` is the flasher, made by `tools/build_flasher.py`
- `firmware/`: the firmware's source changes as patches on DM32-nxdn-p25, and how to build it
- `studio/`: DM32Eternal Studio's source
- `RELEASING.md`: how a new version is put out

## License

The firmware changes are GPL-3.0-or-later, like the DM32-nxdn-p25 fork they apply to. DM32Eternal Studio and the
flasher are MIT, like the RadioFoundry code they build on. See [LICENSE.md](LICENSE.md).

DM32Eternal is an independent hobby project. It is not affiliated with Baofeng, RadioFoundry or the DM32-nxdn-p25
project. Use it at your own risk and transmit only where you're licensed to.
