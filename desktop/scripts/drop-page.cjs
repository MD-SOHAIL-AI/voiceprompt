const { chromium } = require("@playwright/test");
const { spawn } = require("node:child_process");
const path = require("node:path");

/** Serves the app's own source and opens a browser that draws on any computer. */
module.exports = async function withPage(port, work) {
  const root = path.resolve(__dirname, "..");
  const server = spawn(
    process.execPath,
    [
      path.join(root, "node_modules/vite/bin/vite.js"),
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--strictPort",
    ],
    { cwd: root, windowsHide: true, stdio: "ignore" },
  );
  const base = `http://127.0.0.1:${port}/`;
  let browser;
  try {
    for (let i = 0; ; i++) {
      if (
        await fetch(base).then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
      if (i > 150) throw new Error("The page server did not start.");
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    browser = await chromium.launch({
      args: [
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--ignore-gpu-blocklist",
      ],
    });
    const artist = await browser.newPage();
    // The server reloads its pages when it has met another package. That would
    // stop a drawing halfway, and this page needs none of them.
    await artist.route("**/@vite/client", (route) => route.abort());
    await artist.goto(`${base}scripts/drops.html`);
    await artist.waitForFunction(() => window.drops, null, { timeout: 60000 });
    return await work({ browser, artist, base });
  } finally {
    await browser?.close();
    server.kill();
  }
};
