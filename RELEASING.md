# Putting out a new version

1. **Build the firmware** (`firmware/README.md`), then package it with the firmware tree's release tool:

   ```sh
   python3 tools/release.py --board dm32 --version <git>-<tag> --bin build/dm32/rfoundry_dm32.bin --out ../release-X.Y.Z
   ```

   If the firmware didn't change, reuse the previous release folder.

2. **Build Studio:** `cd studio && npm install && node build.mjs`, which makes `studio/dist/DM32Eternal-Studio.html`.
   Bump `VERSION` in `studio/src/main.js` first.

3. **Rebuild the flasher** with the new firmware:

   ```sh
   git clone --depth 1 https://github.com/donttellmeimcute/dm32-web-cps-flasher ../upstream-flasher
   python3 tools/build_flasher.py --upstream ../upstream-flasher --release ../release-X.Y.Z --name "DM32Eternal X.Y.Z"
   ```

   This replaces `docs/flash/`. The script stops with a message if the upstream flasher changed somewhere it edits.
   Test the page locally (`cd docs && python3 -m http.server`, then open `localhost:8000/flash/#sim=dm32`) before
   publishing.

4. **Write it down:** add the version to `CHANGELOG.md` and to the changelog section of `docs/index.html`, and update
   the version tag at the top of the page.

5. **Publish:**
   - Commit or upload the changed files.
   - On GitHub, open Releases → Draft a new release.
   - Create the tag `vX.Y.Z` (lowercase v) and attach `DM32Eternal-firmware.bin`, `DM32Eternal-Studio.html` and
     `SHA256SUMS`. Keep those file names exactly: the site's download links ask for the latest release's files by
     name.
