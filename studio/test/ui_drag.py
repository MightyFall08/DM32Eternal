import asyncio
from playwright.async_api import async_playwright
import pathlib
URL = (pathlib.Path(__file__).resolve().parent.parent / "dist" / "DM32Eternal-Studio.html").as_uri()
async def names(pg, sel): return [t.strip() for t in await pg.locator(sel).all_inner_texts()]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome")
        pg = await b.new_page(viewport={"width": 1440, "height": 900})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(300)
        await pg.click("text=Try the demo radio"); await pg.click("button:has-text('Read')"); await pg.wait_for_timeout(2500)
        await pg.click("button.nav:has-text('Zones')")
        M = ".members .item.member .grow"
        print("start   ", await names(pg, M))
        items = pg.locator(".members .item.member")
        await items.nth(0).click(); await items.nth(2).click(modifiers=["Control"]); await pg.wait_for_timeout(100)
        print("selected", await pg.locator(".selbar span").first.inner_text())
        # drag item 0 (selected) onto lower half of item 4
        box = await items.nth(4).bounding_box()
        await items.nth(0).drag_to(items.nth(4), target_position={"x": 40, "y": box["height"]*0.8}); await pg.wait_for_timeout(200)
        print("dragged ", await names(pg, M))
        await pg.screenshot(path="shots/20-zone-multisel.png")
        # shift range then Alt+Up
        items = pg.locator(".members .item.member")
        await items.nth(2).click(); await items.nth(4).click(modifiers=["Shift"]); await pg.wait_for_timeout(100)
        await pg.keyboard.press("Alt+ArrowUp"); await pg.wait_for_timeout(150)
        print("alt-up  ", await names(pg, M))
        await pg.click(".selbar button:has-text('Move to')"); await pg.wait_for_timeout(150)
        await pg.select_option(".modal select", label="Analog"); await pg.click(".modal-foot button:has-text('Move')"); await pg.wait_for_timeout(200)
        print("after move-out", await names(pg, M))
        await pg.click(".list-pane .item:has-text('Analog')"); await pg.wait_for_timeout(150)
        print("analog  ", await names(pg, M))
        # channels: select rows 1-2 and drag to below row 15
        await pg.click("button.nav:has-text('Channels')"); await pg.wait_for_timeout(200)
        cks = pg.locator("table.grid tbody td.ck input")
        await cks.nth(0).check(); await cks.nth(1).check()
        rows = pg.locator("table.grid tbody tr")
        rb = await rows.nth(14).bounding_box()
        await rows.nth(0).locator("td.grip-col").drag_to(rows.nth(14), target_position={"x": 200, "y": rb["height"]*0.8}); await pg.wait_for_timeout(300)
        nums = await pg.locator("table.grid tbody td.num").all_inner_texts()
        nm = await pg.locator("table.grid tbody td.name").all_inner_texts()
        print("channels", list(zip(nums, [n.split('\n')[0] for n in nm]))[:3], "...", list(zip(nums, nm))[-3:])
        await pg.screenshot(path="shots/21-channel-drag.png")
        await pg.click("button.btn.primary:has-text('Write')"); await pg.wait_for_timeout(2500)
        await pg.uncheck("#wb"); await pg.click(".modal-foot button:has-text('Write')"); await pg.wait_for_timeout(3500)
        await pg.click("button:has-text('Read')"); await pg.wait_for_timeout(3000)
        nm2 = await pg.locator("table.grid tbody td.name").all_inner_texts()
        print("readback last 3:", nm2[-3:])
        await pg.click("button.nav:has-text('Zones')"); await pg.click(".list-pane .item:has-text('Analog')"); await pg.wait_for_timeout(150)
        print("readback analog", await names(pg, M))
        print("ERRORS:", errs)
        await b.close()
asyncio.run(main())
