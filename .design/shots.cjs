/* Temporary: renders the sample preview for design review. cwd desktop */
const fs = require("node:fs"), path = require("node:path");
const { spawn } = require("node:child_process");
const { chromium } = require(path.resolve("node_modules/@playwright/test"));
const out = path.resolve(__dirname, "out");
fs.mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "1431", "--strictPort"], { stdio: "ignore" });
const base = "http://127.0.0.1:1431/";
const log = [];
const base0 = { version: 2, theme: "rift", followWindows: false, dayTheme: "metro", islandTheme: "same", motion: "full", islandEnabled: true, islandPinned: true, islandTransparency: 0 };
async function one(browser, p) {
  const context = await browser.newContext({ viewport: { width: p.w ?? 1120, height: p.h ?? 790 }, timezoneId: "Asia/Kolkata", deviceScaleFactor: p.scale ?? 1, colorScheme: "dark" });
  const page = await context.newPage();
  page.on("pageerror", (e) => log.push(`${p.name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && log.push(`${p.name}: console ${m.text()}`));
  try {
    // The render computer has no graphics card. Pretend, so that the picture is as sharp as on one.
    if (p.card) await page.addInitScript(() => { for (const G of [WebGLRenderingContext, WebGL2RenderingContext]) { const real = G.prototype.getParameter; G.prototype.getParameter = function (n) { const v = real.call(this, n); return typeof v === "string" && /swiftshader|llvmpipe|software|basic/i.test(v) ? "Test card" : v; }; } });
    await page.addInitScript((v) => { Math.random = () => 0.06; localStorage.setItem("voiceprompt.preferences.v2", JSON.stringify(v)); }, { ...base0, ...p.prefs });
    await page.goto(base + (p.url ?? "?preview=1&full"));
    await page.evaluate(() => document.fonts.ready);
    if (p.bg) await page.addStyleTag({ content: `html{background:${p.bg} !important}` });
    if (p.style) await page.addStyleTag({ content: p.style });
    await page.waitForTimeout(p.wait ?? 2600);
    for (const step of p.steps ?? []) {
      if (step.nav) await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: step.nav, exact: true }).click();
      if (step.click) await page.getByRole(step.role ?? "button", { name: step.click, exact: true }).first().click();
      if (step.css) await page.locator(step.css).first().click();
      if (step.hover) await page.mouse.move(...step.hover, { steps: 6 });
      if (step.key) await page.keyboard.press(step.key);
      if (step.scroll) await page.locator(step.scroll).first().scrollIntoViewIfNeeded();
      if (step.eval) await page.evaluate(step.eval);
      await page.waitForTimeout(step.wait ?? 300);
    }
    const target = p.element ? page.locator(p.element) : page;
    await target.screenshot({ path: path.join(out, p.name + ".png") });
    const bad = await page.evaluate(() => {
      const found = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) found.push("wider than the window");
      const boxes = [...document.querySelectorAll(".home-words,.home-status,.home-recent,.home-ahead,.places,.captions")].map((e) => [e.className, e.getBoundingClientRect()]).filter(([, r]) => r.width && r.height);
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const [a, r] = boxes[i], [b, s] = boxes[j];
        const x = Math.min(r.right, s.right) - Math.max(r.left, s.left), y = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top);
        if (x > 2 && y > 2) found.push(`${a} meets ${b} by ${x | 0}x${y | 0}`);
      }
      for (const e of document.querySelectorAll(".home-words")) if (e.scrollHeight > e.clientHeight + 3) found.push(`words overflow by ${e.scrollHeight - e.clientHeight}`);
      return found;
    });
    for (const b of bad) log.push(`${p.name}: ${b}`);
  } catch (e) { log.push(`${p.name}: FAILED ${String(e).slice(0, 300)}`); try { await page.screenshot({ path: path.join(out, p.name + ".png") }); } catch {} }
  await context.close();
}
(async () => {
  for (let i = 0; ; i++) { try { if ((await fetch(base)).ok) break; } catch {} if (i > 100) throw new Error("no server"); await new Promise((r) => setTimeout(r, 200)); }
  const plan = JSON.parse(fs.readFileSync(path.resolve(__dirname, "plan.json"), "utf8"));
  const mine = plan.filter((_, i) => i % Number(process.env.SHARDS || 1) === Number(process.env.SHARD || 0));
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const work = [...mine];
  await Promise.all([0, 1].map(async () => { while (work.length) await one(browser, work.shift()); }));
  await browser.close();
})().catch((e) => log.push(String(e))).finally(() => { server.kill(); fs.writeFileSync(path.join(out, `log-${process.env.SHARD || 0}.txt`), log.join("\n") + "\n"); });
