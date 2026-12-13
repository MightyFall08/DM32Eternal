# Licenses

DM32Eternal combines code under two licenses. Each source file's own header has the final say.

| Part | License | Full text |
| --- | --- | --- |
| `firmware/`: the firmware patches, and the firmware built from them | GPL-3.0-or-later | [LICENSES/GPL-3.0-or-later.txt](LICENSES/GPL-3.0-or-later.txt) |
| `studio/`: DM32Eternal Studio | MIT | [studio/LICENSE](studio/LICENSE) |
| `docs/`: the website | MIT | [studio/LICENSE](studio/LICENSE) |
| `docs/flash/`: the flasher (built by `tools/build_flasher.py`) | MIT | [LICENSES/MIT-RadioFoundry.txt](LICENSES/MIT-RadioFoundry.txt) |

## Where the code comes from

- **RadioFoundry** (MIT): the firmware's core, and the codeplug engine in `studio/engine/`.
  © The RadioFoundry Authors.
- **DM32-nxdn-p25** (GPL-3.0-or-later; the RadioFoundry code inside it stays MIT): the firmware that DM32Eternal's
  patches apply to, and changes to the codeplug engine. © lyra XE1POC and contributors.
  <https://github.com/donttellmeimcute/DM32-nxdn-p25>
- **The DM32 web flasher** (MIT): `docs/flash/` is its page and code, bundled and set up for DM32Eternal.
  © The RadioFoundry Authors, lyra XE1POC and contributors. <https://github.com/donttellmeimcute/dm32-web-cps-flasher>
- **DM32Eternal** (this repository): the patches in `firmware/patches/`, the changes to `tools/build_current.py`,
  and Studio's own code in `studio/src/`.

## The firmware download and its source

`DM32Eternal-firmware.bin` (also in `docs/flash/firmware/dm32/`) is built from DM32-nxdn-p25 commit `d12bac8f` with
[`firmware/DM32Eternal-on-d12bac8f.patch`](firmware/DM32Eternal-on-d12bac8f.patch) applied. That is its complete
corresponding source under the GPL. [`firmware/README.md`](firmware/README.md) shows how to build it.

The firmware file contains no AMBE voice codec. The flasher copies the codec from your own radio, or from Baofeng's
official firmware file, when it installs the firmware.
