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
        card = pg.locator(".card:has-text('Startup screen')")
        await card.scroll_into_view_if_needed()
        await card.screenshot(path="shots/50-splash-card.png")
        for d in ["Signal", "Tile", "Scope"]:
            await pg.click(f".design:has-text('{d}')"); await pg.wait_for_timeout(250)
            await pg.locator(".card:has-text('Startup screen') canvas.screen").nth(1).screenshot(path=f"shots/51-{d}.png")
        await pg.click(".design:has-text('Signal')"); await pg.wait_for_timeout(200)
        await pg.click(".swatch[title='Teal']"); await pg.wait_for_timeout(200)
        await pg.click("button:has-text('Use this design')"); await pg.wait_for_timeout(300)
        await pg.click("button.btn.primary:has-text('Write')"); await pg.wait_for_timeout(2500)
        print("review:", (await pg.locator(".changes").inner_text()).replace("\n", " / ")[:200])
        await pg.uncheck("#wb"); await pg.click(".modal-foot button:has-text('Write')"); await pg.wait_for_timeout(3500)
        await pg.click("button:has-text('Read')"); await pg.wait_for_timeout(3000)
        await pg.click("button.nav:has-text('Radio settings')"); await pg.wait_for_timeout(400)
        print("caption after readback:", await pg.locator(".card:has-text('Startup screen') figcaption").first.inner_text())
        await pg.locator(".card:has-text('Startup screen')").screenshot(path="shots/52-after-readback.png")
        print("ERRORS:", errs)
        await b.close()
asyncio.run(main())
