const fs = require("fs"), { chromium } = require("playwright");
fs.mkdirSync("out", { recursive: true });
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); const log = [];
  for (const f of fs.readdirSync(".").filter((f) => /^d-.*\.html$/.test(f))) {
    const p = await b.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 2 });
    p.on("pageerror", (e) => log.push(f + " " + e.message));
    p.on("console", (m) => m.type() === "error" && log.push(f + " " + m.text()));
    p.setDefaultTimeout(90000); await p.goto("file://" + process.cwd() + "/" + f);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(500);
    for (const e of await p.$$("[data-shot]")) {
      const n = await e.getAttribute("data-shot");
      await e.screenshot({ path: `out/${n}.png` });
    }
    await p.close();
  }
  fs.writeFileSync("out/log.txt", log.join("\n") || "ok");
  await b.close();
})();
