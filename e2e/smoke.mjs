// 画面の通し確認: 鍵作成 → サンプルに署名 → 検証へ送る → 疑似編集 → 再検証
import { chromium } from "playwright-core";
const url = process.env.URL ?? "http://localhost:4173/";
const shot = process.env.SHOT ?? "/tmp/pp";
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
const errs = [];
p.on("pageerror", (e) => errs.push(String(e)));
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto(url);
// 初回は「私の鍵」が自動で作られる(1つだけ)
await p.getByText("公開鍵をコピー").first().waitFor({ state: "attached" });
console.log("keys:", await p.getByRole("button", { name: "公開鍵をコピー" }).count());
await p.getByRole("button", { name: "サンプル画像を使う" }).click();
await p.getByRole("button", { name: "署名して埋め込む" }).click();
await p.getByText("その場の自己検証").waitFor({ timeout: 60000 });
console.log("self:", await p.locator("dt:has-text('その場の自己検証') + dd").innerText());
await p.screenshot({ path: shot + "-embed.png", fullPage: true });
await p.getByRole("button", { name: /②の検証に送る/ }).click();
await p.locator(".verdict").waitFor({ timeout: 60000 });
await p.waitForTimeout(800);
console.log("verify1:", (await p.locator(".v-title").innerText()));
await p.getByRole("button", { name: "ランダムな位置に適用" }).click();
await p.waitForTimeout(2500);
console.log("verify2:", (await p.locator(".v-title").innerText()));
await p.screenshot({ path: shot + "-verify.png", fullPage: true });
console.log("errors:", errs);
await b.close();
