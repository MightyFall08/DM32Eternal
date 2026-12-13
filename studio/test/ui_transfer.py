import asyncio
from playwright.async_api import async_playwright
import pathlib
import tempfile
OUT = tempfile.mkdtemp()
URL = (pathlib.Path(__file__).resolve().parent.parent / "dist" / "DM32Eternal-Studio.html").as_uri()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome")
        ctx = await b.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True)
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        await pg.goto(URL); await pg.wait_for_timeout(300)
        await pg.click("text=Try the demo radio"); await pg.click("button:has-text('Read')"); await pg.wait_for_timeout(2500)
        n0 = await pg.locator("table tbody tr").count()
        await pg.click("button.nav:has-text('Files')"); await pg.wait_for_timeout(300)
        await pg.locator(".card:has-text('Import & export')").screenshot(path="shots/70-transfer.png")
        async with pg.expect_file_chooser() as fc:
            await pg.click("button:has-text('Import files')")
        await (await fc.value).set_files(str(pathlib.Path(__file__).resolve().parent / "fixtures" / "RepeaterBook_CT.csv"))
        await pg.wait_for_timeout(400)
        await pg.locator(".modal").screenshot(path="shots/71-import-ask.png")
        print("zone default:", await pg.locator(".modal input[type=text]").input_value())
        await pg.click(".modal-foot button:has-text('Import')"); await pg.wait_for_timeout(500)
        print("result:", (await pg.locator(".modal-body").inner_text()).replace("\n", " / ")[:300])
        await pg.locator(".modal").screenshot(path="shots/72-import-done.png")
        await pg.click(".modal-foot button:has-text('Done')"); await pg.wait_for_timeout(300)
        await pg.click("button.nav:has-text('Channels')"); await pg.wait_for_timeout(300)
        n1 = await pg.locator("table tbody tr").count()
        print("channels", n0, "->", n1)
        await pg.click("button.nav:has-text('Zones')"); await pg.wait_for_timeout(300)
        print("zone listed:", await pg.locator("text=RepeaterBook CT").count() > 0)
        # undo takes it all back
        await pg.keyboard.press("Control+z"); await pg.wait_for_timeout(300)
        await pg.click("button.nav:has-text('Channels')"); await pg.wait_for_timeout(300)
        print("after undo:", await pg.locator("table tbody tr").count())
        await pg.keyboard.press("Control+y"); await pg.wait_for_timeout(300)
        # copy settings: select two rows, copy from the first FM channel
        rows = pg.locator("table tbody tr")
        await rows.nth(n0).locator("td").nth(2).click()
        await rows.nth(n0 + 1).locator("td").nth(2).click(modifiers=["Shift"])
        await pg.wait_for_timeout(200)
        await pg.click("button:has-text('Copy settings from')"); await pg.wait_for_timeout(300)
        await pg.locator(".modal").screenshot(path="shots/73-copy.png")
        print("copy groups:", (await pg.locator(".copy-groups").inner_text()).replace("\n", " | "))
        await pg.click(".modal-foot button:has-text('Copy')"); await pg.wait_for_timeout(300)
        print("toast:", await pg.locator(".toast").last.inner_text())
        # export each kind
        await pg.click("button.nav:has-text('Files')"); await pg.wait_for_timeout(300)
        for v in ["zip", "channels", "chirp", "qdmr", "rooms"]:
            idx = ["zip", "channels", "contacts", "zones", "rooms", "chirp", "qdmr"].index(v)
            await pg.locator(".card:has-text('Import & export') select").select_option(str(idx))
            async with pg.expect_download() as dl:
                await pg.click(".card:has-text('Import & export') button:has-text('Export')")
            d = await dl.value
            path = f"{OUT}/out-{v}-" + d.suggested_filename
            await d.save_as(path)
            print("exported:", d.suggested_filename)
        # the exported zip comes back in with no changes
        import glob
        z = glob.glob(f"{OUT}/out-zip-*.zip")[0]
        async with pg.expect_file_chooser() as fc:
            await pg.click("button:has-text('Import files')")
        await (await fc.value).set_files(z)
        await pg.wait_for_timeout(400)
        print("zip ask:", (await pg.locator(".modal-body").inner_text()).replace("\n", " / ")[:260])
        await pg.click(".modal-foot button:has-text('Import')"); await pg.wait_for_timeout(500)
        print("zip result:", (await pg.locator(".modal-body").inner_text()).replace("\n", " / ")[:400])
        await pg.click(".modal-foot button:has-text('Done')")
        print("ERRORS:", errs)
        await b.close()
asyncio.run(main())
