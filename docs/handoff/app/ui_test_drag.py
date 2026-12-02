import asyncio
from pathlib import Path
INDEX = (Path(__file__).parent / 'index.html').resolve().as_uri()
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
        pg = await b.new_page(viewport={"width": 700, "height": 900})
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(INDEX)
        async def wait_done():
            await pg.wait_for_timeout(300)
            await pg.wait_for_function("!document.querySelector('#verdict b').textContent.includes('検証中')", timeout=60000)
        await wait_done()
        await pg.evaluate("document.getElementById('cVer').scrollIntoView({block:'center'})")
        await pg.check("#dragMode")
        for t in ["fill","blur","copy"]:
            await pg.click("#resetEdit"); await wait_done()
            await pg.evaluate("document.getElementById('cVer').scrollIntoView({block:'center'})")
            await pg.click(f"[data-edit={t}]")
            await pg.evaluate("document.getElementById('cVer').scrollIntoView({block:'center'})")
            box = await pg.evaluate("(()=>{const r=document.getElementById('cVer').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()")
            await pg.mouse.move(box[0]+box[2]*0.30, box[1]+box[3]*0.30)
            await pg.mouse.down(); await pg.mouse.move(box[0]+box[2]*0.5, box[1]+box[3]*0.5, steps=5); await pg.mouse.up()
            await wait_done()
            print("ドラッグ", t, ":", (await pg.evaluate("document.getElementById('verdict').innerText.replace(/\\n/g,' / ')"))[:110])
            if t=="fill": await pg.screenshot(path="shot_drag.png")
        print(errs)
        await pg.set_viewport_size({"width":390,"height":844})
        await pg.evaluate("window.scrollTo(0,0)")
        await pg.screenshot(path="shot_mobile.png", full_page=True)
        await b.close()
asyncio.run(main())
