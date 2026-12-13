# DM32Eternal firmware: source and build

The firmware is [DM32-nxdn-p25](https://github.com/donttellmeimcute/DM32-nxdn-p25) at commit `d12bac8f` with
DM32Eternal's changes applied. The fork's `tools/build_current.py` builds it: the script applies the fork's patch
series to RadioFoundry, then DM32Eternal's patches.

## The changes

`DM32Eternal-on-d12bac8f.patch` is everything DM32Eternal changes in the fork, in one file. The same patches are in
`patches/`, one per feature, to make them easier to read:

| Patch | What it does |
| --- | --- |
| `ysf-wiresx-saved-rooms.patch` | Saved rooms and nodes in Quick menu → 9 WX |
| `ysf-room-channels.patch` | A YSF channel linked to a room: its first PTT connects the hotspot to the room |
| `usb-settings.patch` | Debug-link command `0x27`: lists every Settings row with its choices and sets values through the UI task |
| `modern-status-bar.patch` | Settings → Display → Modern status bar |

Each patch includes host tests (`tests/host`).

## Build

You need Python 3 and git. You also need a C-SKY cross toolchain (`csky-elf-gcc`). The fork's README explains how to
get or build one.

```sh
git clone https://github.com/donttellmeimcute/DM32-nxdn-p25
cd DM32-nxdn-p25
git checkout d12bac8f
git apply /path/to/DM32Eternal/firmware/DM32Eternal-on-d12bac8f.patch

python3 tools/build_current.py --tree ../dm32-build --cross /path/to/csky-elf- --english-only
# the image: ../dm32-build/build/dm32/rfoundry_dm32.bin
```

Leave out `--english-only` to keep the Spanish menus. The full build then fills about 99% of the flash.

Run the host tests in the built tree:

```sh
cd ../dm32-build/tests/host
make uiFlowTest radioCoreTest ysfCodeplugTest codeplugKvTest
./uiFlowTest && ./radioCoreTest && ./ysfCodeplugTest && ./codeplugKvTest
```

## Flash your own build

Use the [web flasher](https://donttellmeimcute.github.io/dm32-web-cps-flasher/) → **Use my own firmware build**,
as described on the [website](https://mightyfall08.github.io/DM32Eternal/#install).
