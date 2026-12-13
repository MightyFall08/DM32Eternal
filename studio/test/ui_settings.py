import asyncio
from playwright.async_api import async_playwright
import pathlib
URL = (pathlib.Path(__file__).resolve().parent.parent / "dist" / "DM32Eternal-Studio.html").as_uri()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome")
        pg = await b.new_page(viewport={"width": 1440, "height": 1000})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        await pg.goto(URL); await pg.wait_for_timeout(300)
        await pg.click("text=Try the demo radio"); await pg.click("button:has-text('Read')"); await pg.wait_for_timeout(2500)
        await pg.click("button.nav:has-text('Radio settings')"); await pg.wait_for_timeout(400)
        card = pg.locator(".card:has-text('On the radio')")
        await card.locator("button:has-text('Read from radio')").click(); await pg.wait_for_timeout(1500)
        groups = await card.locator(".live-group .section-label").all_inner_texts()
        print("groups:", groups)
        rows = await card.locator(".live-row").count()
        print("rows:", rows)
        await card.scroll_into_view_if_needed()
        await card.screenshot(path="shots/60-settings.png")
        # a list: Status LEDs
        row = card.locator(".live-row:has-text('Status LEDs')")
        opts = await row.locator("select option").all_inner_texts()
        print("status LED choices:", opts)
        await row.locator("select").select_option(index=2); await pg.wait_for_timeout(500)
        row = card.locator(".live-row:has-text('Status LEDs')")
        print("after set:", await row.locator("select").evaluate("e => e.options[e.selectedIndex].text"), await row.locator(".live-state").get_attribute("class"))
        # a toggle
        row = card.locator(".live-row:has-text('Large text')")
        await row.locator("label.toggle").click(); await pg.wait_for_timeout(400)
        row = card.locator(".live-row:has-text('Large text')")
        print("large text checked:", await row.locator("input").is_checked())
        # a number, snapped to its step
        row = card.locator(".live-row:has-text('Brightness')")
        inp = row.locator("input")
        await inp.fill("47"); await inp.press("Enter"); await pg.wait_for_timeout(500)
        print("brightness:", await card.locator(".live-row:has-text('Brightness') input").input_value())
        # out of range is refused before sending
        inp = card.locator(".live-row:has-text('Brightness') input")
        await inp.fill("400"); await inp.press("Enter"); await pg.wait_for_timeout(300)
        print("invalid marked:", await inp.get_attribute("class"))
        # the filter
        await card.locator(".live-filter").fill("tone"); await pg.wait_for_timeout(200)
        vis = await card.locator(".live-row:visible").all_inner_texts()
        print("filter 'tone':", len(vis), [v.split("\n")[0] for v in vis][:6])
        await card.locator(".live-filter").fill(""); await pg.wait_for_timeout(100)
        # re-read shows the stored values
        await card.locator("button:has-text('Read again')").click(); await pg.wait_for_timeout(1500)
        card = pg.locator(".card:has-text('On the radio')")
        print("after re-read: LEDs", await card.locator(".live-row:has-text('Status LEDs') select").evaluate("e => e.options[e.selectedIndex].text"),
              "brightness", await card.locator(".live-row:has-text('Brightness') input").input_value())
        await card.screenshot(path="shots/61-settings-after.png")
        print("ERRORS:", errs)
        await b.close()
asyncio.run(main())
