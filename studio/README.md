# DM32Eternal Studio

Programming software for the Baofeng DM-32UV running DM32Eternal or other RadioFoundry-based firmware.

## Use

Download `DM32Eternal-Studio.html` from the [latest release](https://github.com/mightyfall08/DM32Eternal/releases/latest)
and open it in desktop Chrome or Edge. It's one file and works offline.

## Build

```sh
npm install
node build.mjs          # -> dist/DM32Eternal-Studio.html
```

## Layout

- `src/`: the app
  - `main.js`: the UI
  - `doc.js`: the codeplug, undo, and the change list
  - `radio.js`: the USB session and the demo radio
  - `settings.js`: live radio settings
  - `rooms.js`: WIRES-X rooms
  - `transfer.js`: import, export, and copying settings between channels
  - `splash.js`: the startup screen designer
  - `demo.js`, `demomenu.json`: the demo radio's codeplug and menu
  - `ui.js`, `style.css`: shared UI helpers and styles
- `engine/`: the codeplug and protocol modules from the DM32-nxdn-p25 editor (MIT). The changes are: import paths;
  a room reference in `codeplug/mode_ysf.js`; an add mode and more contact column names in `codeplug/csv.js`.
- `test/`: run `node test/<name>.mjs` for the Node tests. The browser tests are `python3 test/ui_*.py`; they need
  Playwright, Chrome, and a built `dist/`.

## License

MIT. The engine code is © The RadioFoundry Authors and lyra XE1POC; see LICENSE and NOTICE.
