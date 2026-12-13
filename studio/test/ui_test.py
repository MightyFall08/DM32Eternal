import asyncio, sys
from playwright.async_api import async_playwright
import pathlib
URL = (pathlib.Path(__file__).resolve().parent.parent / "dist" / "DM32Eternal-Studio.html").as_uri()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome")
        pg = await b.new_page(viewport={"width": 1440, "height": 900})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        await pg.goto(URL); await pg.wait_for_timeout(500)
        # dismiss toasts / draft prompt if any
        await pg.screenshot(path="shots/00-empty.png")
        await pg.click("text=Try the demo radio"); await pg.wait_for_timeout(200)
        await pg.click("button:has-text('Read')"); await pg.wait_for_timeout(2500)
        await pg.screenshot(path="shots/01-channels.png")
        # open a YSF channel
        await pg.click("td.name:has-text('AmericaLink')"); await pg.wait_for_timeout(300)
        await pg.screenshot(path="shots/02-ysf-drawer.png")
        # change RX DG-ID field: find field label
        f = pg.locator(".drawer label.field:has-text('RX DG-ID') input").first
        await f.fill("21"); await f.press("Enter"); await pg.wait_for_timeout(200)
        # open a DMR channel
        await pg.click("td.name:has-text('HS USA')"); await pg.wait_for_timeout(300)
        await pg.screenshot(path="shots/03-dmr-drawer.png")
        await pg.click("button.nav:has-text('Zones')"); await pg.wait_for_timeout(300)
        await pg.screenshot(path="shots/04-zones.png")
        await pg.click("button.nav:has-text('Contacts')"); await pg.wait_for_timeout(300)
        await pg.screenshot(path="shots/05-contacts.png")
        await pg.click("button.nav:has-text('YSF')"); await pg.wait_for_timeout(300)
        await pg.click("button:has-text('Add room')"); await pg.wait_for_timeout(200)
        await pg.screenshot(path="shots/06-rooms.png", full_page=True)
        await pg.click("button.nav:has-text('Radio settings')"); await pg.wait_for_timeout(300)
        await pg.click("button:has-text('Read from radio')"); await pg.wait_for_timeout(800)
        sel = pg.locator(".live-row:has-text('Theme') select")
        await sel.select_option(label="Dark"); await pg.wait_for_timeout(500)
        await pg.screenshot(path="shots/07-radio.png", full_page=True)
        # write
        await pg.click("button.btn.primary:has-text('Write')"); await pg.wait_for_timeout(2500)
        await pg.screenshot(path="shots/08-write-review.png")
        # untick backup download to avoid download prompt
        await pg.uncheck("#wb")
        await pg.click(".modal-foot button:has-text('Write')"); await pg.wait_for_timeout(4000)
        await pg.screenshot(path="shots/09-after-write.png")
        # read back and verify the DG-ID and the new room
        await pg.click("button:has-text('Read')"); await pg.wait_for_timeout(3000)
        await pg.click("button.nav:has-text('YSF')"); await pg.wait_for_timeout(300)
        txt = await pg.inner_text("main")
        print("readback has New room:", "New room" in await pg.content(), "| DG-ID 21:", "DG-ID 21" in txt)
        await pg.screenshot(path="shots/10-readback.png", full_page=True)
        print("ERRORS:", errs)
        await b.close()
asyncio.run(main())
