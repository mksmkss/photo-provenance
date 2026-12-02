import asyncio
from pathlib import Path
INDEX = (Path(__file__).parent / 'index.html').resolve().as_uri()
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
        pg = await b.new_page(viewport={"width": 1000, "height": 900})
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(INDEX)
        async def wait_done():
            await pg.wait_for_timeout(300)
            await pg.wait_for_function("!document.querySelector('#verdict b').textContent.includes('検証中')", timeout=60000)
        async def verdict():
            return await pg.evaluate("document.getElementById('verdict').innerText.replace(/\\n/g,' / ').slice(0,70)")
        await wait_done()
        for alpha in ["1.0","1.2"]:
            await pg.evaluate("(v)=>{const e=document.getElementById('alpha');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}", alpha)
            await pg.click("#encBtn"); await pg.wait_for_function("document.getElementById('encStatus').textContent==='完了'"); await wait_done()
            ps = await pg.evaluate("[...document.querySelectorAll('#encStats .stat')][1].innerText.replace(/\\n/g,'=')")
            print("alpha", alpha, ps, "| 無改変:", await verdict())
            for q in ["95","85","70"]:
                await pg.select_option("#jpg", q); await wait_done(); print("  JPEG", q, ":", await verdict())
            await pg.select_option("#jpg", "0"); await wait_done()
        # ドラッグ
        await pg.locator("#cVer").scroll_into_view_if_needed()
        await pg.check("#dragMode")
        for t in ["fill","blur","copy"]:
            await pg.click("#resetEdit"); await wait_done()
            await pg.click(f"[data-edit={t}]")
            box = await pg.evaluate("(()=>{const r=document.getElementById('cVer').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()")
            await pg.mouse.move(box[0]+box[2]*0.30, box[1]+box[3]*0.30)
            await pg.mouse.down(); await pg.mouse.move(box[0]+box[2]*0.5, box[1]+box[3]*0.5, steps=5); await pg.mouse.up()
            await wait_done(); print("ドラッグ", t, ":", await verdict())
            if t=="fill": await pg.screenshot(path="shot_drag.png")
        print("errors", errs)
        await b.close()
asyncio.run(main())
