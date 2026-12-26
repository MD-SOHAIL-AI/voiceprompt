/* Renders every screen of the sample preview. node .design/shots.cjs (cwd desktop) */
const fs = require("node:fs"), path = require("node:path");
const { spawn } = require("node:child_process");
const { chromium } = require(path.resolve("node_modules/@playwright/test"));
const out = path.resolve(__dirname, "out");
fs.mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "1431", "--strictPort"], { stdio: "ignore" });
const base = "http://127.0.0.1:1431/";
const log = [];
(async () => {
  for (let i = 0; ; i++) { try { if ((await fetch(base)).ok) break; } catch {} if (i > 100) throw new Error("no server"); await new Promise((r) => setTimeout(r, 200)); }
  const browser = await chromium.launch();
  const plan = JSON.parse(fs.readFileSync(path.resolve(__dirname, "plan.json"), "utf8"));
  for (const p of plan) {
    const context = await browser.newContext({ viewport: { width: p.w ?? 1120, height: p.h ?? 790 }, timezoneId: "Asia/Kolkata", deviceScaleFactor: p.scale ?? 1, colorScheme: "dark" });
    const page = await context.newPage();
    page.on("pageerror", (e) => log.push(`${p.name}: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && log.push(`${p.name}: console ${m.text()}`));
    try {
      if (p.prefs) await page.addInitScript((v) => { for (const [k, x] of Object.entries(v)) localStorage.setItem(k, typeof x === "string" ? x : JSON.stringify(x)); }, p.prefs);
      await page.goto(base + (p.url ?? "?preview=1"));
      await page.evaluate(() => document.fonts.ready);
      await page.addStyleTag({ content: ".preview-note{display:none}" });
      if (p.bg) await page.addStyleTag({ content: `html{background:${p.bg} !important}` });
      await page.waitForTimeout(p.wait ?? 700);
      for (const step of p.steps ?? []) {
        if (step.nav) await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: step.nav, exact: true }).click();
        if (step.click) await page.getByRole(step.role ?? "button", { name: step.exact === false ? new RegExp(step.click) : step.click, exact: step.exact !== false }).first().click();
        if (step.css) await page.locator(step.css).first().click();
        if (step.hover) await page.locator(step.hover).first().hover();
        if (step.fill) await page.locator(step.fill).first().fill(step.text);
        if (step.key) await page.keyboard.press(step.key);
        if (step.scroll) await page.locator(step.scroll).first().scrollIntoViewIfNeeded();
        if (step.eval) await page.evaluate(step.eval);
        await page.waitForTimeout(step.wait ?? 250);
      }
      await page.screenshot({ path: path.join(out, p.name + ".png"), fullPage: false });
      const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      if (over) log.push(`${p.name}: horizontal overflow`);
    } catch (e) { log.push(`${p.name}: FAILED ${String(e).slice(0, 400)}`); try { await page.screenshot({ path: path.join(out, p.name + ".png") }); } catch {} }
    await context.close();
  }
  await browser.close();
})().catch((e) => log.push(String(e))).finally(() => { server.kill(); fs.writeFileSync(path.join(out, "log.txt"), log.join("\n") + "\n"); });
