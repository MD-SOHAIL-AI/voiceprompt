/* Browser checks use an explicit sample mode. --cdp exercises the real native app. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const { chromium, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;

const root = path.resolve(__dirname, "../..");
const appVersion = require("../package.json").version;
const out = path.join(root, ".impeccable/review");
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(root, "build"), { recursive: true });
const cdp = process.argv.indexOf("--cdp");
const native = cdp !== -1;
const report = {
  mode: native ? "native-webview-and-real-engine" : "explicit-sample-preview",
  checks: [],
  screenshots: [],
  accessibility: [],
};
let browser, server, main, island;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(fn, timeout = 60000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {}
    await wait(250);
  }
  throw new Error("Timed out waiting for verification target.");
}
async function shot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await wait(700); // Pages and words settle into place.
  const filename = path.join(out, `${native ? "native-" : ""}${name}.png`);
  const pixels = await page.screenshot();
  for (let attempt = 0; ; attempt++) {
    try {
      fs.writeFileSync(filename, pixels);
      break;
    } catch (error) {
      if (attempt >= 12 || !["UNKNOWN", "EBUSY", "EPERM"].includes(error.code))
        throw error;
      await wait(300);
    }
  }
  report.screenshots.push(path.relative(root, filename));
}
const timers = ["Tasks", "Focus timer", "Alarms", "Contests"];
async function navigate(name) {
  const timer = timers.includes(name);
  await main
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: timer ? "Timers" : name, exact: true })
    .click();
  if (timer)
    await main
      .getByRole("navigation", { name: "Timers", exact: true })
      .getByRole("button", { name, exact: true })
      .click();
  await expect(
    main.getByRole("heading", { name, exact: true }).first(),
  ).toBeVisible();
}
async function rpc(method, params = {}) {
  return main.evaluate(
    ({ method, params }) =>
      window.__TAURI_INTERNALS__.invoke("engine_request", { method, params }),
    { method, params },
  );
}
async function expand(tab) {
  // Theme attributes are available before the reloaded engine snapshot arrives.
  await expect(island.locator(".island-frame")).toBeVisible({ timeout: 30000 });
  // Chromium drops clicks that arrive before a page has painted anything.
  await expect
    .poll(() =>
      island.evaluate(() => performance.getEntriesByType("paint").length),
    )
    .toBeGreaterThan(0);
  if (await island.locator(".island-capsule").isVisible())
    await island.locator(".island-capsule").click();
  await island.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
}

(async () => {
  if (native) {
    browser = await chromium.connectOverCDP(process.argv[cdp + 1]);
    main = await until(() =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find(
          (page) =>
            page.url().includes("tauri.localhost") &&
            !page.url().includes("surface=island"),
        ),
    );
    island = await until(() =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((page) => page.url().includes("surface=island")),
    );
  } else {
    const vite = path.join(
      path.dirname(require.resolve("vite/package.json")),
      "bin/vite.js",
    );
    server = spawn(
      process.execPath,
      [vite, "--host", "127.0.0.1", "--port", "1426", "--strictPort"],
      { cwd: path.join(root, "desktop"), windowsHide: true, stdio: "ignore" },
    );
    await until(
      async () =>
        (
          await fetch("http://127.0.0.1:1426", {
            signal: AbortSignal.timeout(5000),
          })
        ).ok,
    );
    browser = await chromium.launch({
      headless: true,
      // Scenes are drawn with WebGL, also on machines without graphics.
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
      executablePath: process.env.VOICEPROMPT_BROWSER_PATH || undefined,
    });
    const context = await browser.newContext({
      viewport: { width: 1120, height: 790 },
      timezoneId: "Asia/Kolkata",
    });
    main = await context.newPage();
    await main.goto("http://127.0.0.1:1426/?preview=1&full");
  }
  const errors = [];
  main.on("pageerror", (error) => errors.push(error.message));
  if (native && process.argv.includes("--expect-instance-conflict")) {
    const notice = main.locator(".notice.danger");
    await expect(notice).toContainText(
      "Another VoicePrompt instance is running",
      { timeout: 30000 },
    );
    // EOF must not replace the recovery guidance with the generic stopped error.
    await wait(500);
    await expect(notice).toContainText("system tray");
    const profile = process.env.VOICEPROMPT_ACCEPTANCE_DIR;
    assert(profile, "Conflict verification requires an isolated profile");
    fs.writeFileSync(path.join(profile, ".instance-release"), "");
    await until(
      () => !fs.existsSync(path.join(profile, ".instance-ready")),
      5000,
    );
    await main
      .getByRole("button", { name: "Restart engine", exact: true })
      .click();
    await expect(notice).toHaveCount(0, { timeout: 30000 });
    report.checks.push(
      "Older tray instance shows persistent recovery guidance; Restart engine recovers after it quits",
    );
  }
  await expect(
    main.getByRole("heading", { name: "Home", exact: true }),
  ).toBeVisible({ timeout: 60000 });
  if (native) {
    const state = await rpc("bootstrap");
    assert.equal(state.version, 2);
    assert.equal(state.runtime.acceptanceProfile, true);
    assert.equal(state.credentials, undefined);
    assert.equal(state.settings.cleanup_provider, undefined);
    report.checks.push(
      "Actual packaged bridge and isolated profile bootstrapped",
    );
  }
  for (const name of [
    "Home",
    "History",
    "Voiceprint",
    "Tasks",
    "Focus timer",
    "Alarms",
    "Contests",
    "Settings",
  ]) {
    await navigate(name);
    if (name === "Settings") {
      await main.getByRole("tab", { name: "App", exact: true }).click();
      await expect(
        main.getByRole("heading", {
          name: `VoicePrompt ${appVersion.split(".", 2).join(".")}`,
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        main.getByText(
          `Version ${appVersion}. Speech and text stay on this computer.`,
          { exact: true },
        ),
      ).toBeVisible();
      report.checks.push(
        "Settings displays the installed release version from build metadata",
      );
    }
    await inspect(name);
    if (name !== "Settings") continue;
    for (const tab of [
      "Voice",
      "Models",
      "Text",
      "Prompt mode",
      "Shortcuts",
      "Look",
      "Reminders",
    ]) {
      await main.getByRole("tab", { name: tab, exact: true }).click();
      await inspect(`Settings ${tab}`);
    }
  }
  async function inspect(name) {
    await shot(main, name.toLowerCase().replaceAll(" ", "-"));
    const result = await new AxeBuilder({ page: main })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    const failures = result.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact),
    );
    report.accessibility.push({
      page: name,
      violations: failures.map((v) => ({
        id: v.id,
        impact: v.impact,
        targets: v.nodes.map((n) => n.target),
      })),
    });
    assert.equal(
      failures.length,
      0,
      `${name}: ${JSON.stringify(failures.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })))}`,
    );
  }
  report.checks.push(
    "All eight screens and every settings tab render and pass serious/critical WCAG checks",
  );
  await navigate("Tasks");
  await main
    .getByRole("textbox", { name: "New task", exact: true })
    .fill("Bridge verification task");
  await main.getByRole("button", { name: "Add task", exact: true }).click();
  await expect(
    main.getByText("Bridge verification task", { exact: true }),
  ).toBeVisible();
  await main
    .getByRole("button", { name: "Edit Bridge verification task", exact: true })
    .click();
  const editor = main.getByRole("dialog");
  await editor
    .getByRole("textbox", { name: "Notes", exact: true })
    .fill("Persistent verification note");
  await editor.getByRole("button", { name: "Save task", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(
    main.getByText("Persistent verification note", { exact: true }),
  ).toBeVisible();
  await main
    .getByRole("button", {
      name: "Complete Bridge verification task",
      exact: true,
    })
    .click();
  await expect(
    main.getByRole("button", {
      name: "Reopen Bridge verification task",
      exact: true,
    }),
  ).toBeVisible();
  report.checks.push(
    "Task create, edit and completion persist through service actions",
  );
  await navigate("Focus timer");
  await main
    .getByRole("spinbutton", { name: "Duration (minutes)", exact: true })
    .fill("2");
  await main
    .getByRole("button", { name: "Start focus session", exact: true })
    .click();
  await expect(
    main.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  if (native) {
    await expand("Timer");
    await island.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(
      main.getByRole("button", { name: "Resume", exact: true }),
    ).toBeVisible();
    await island.getByRole("button", { name: "Resume", exact: true }).click();
    await expect(
      main.getByRole("button", { name: "Pause", exact: true }),
    ).toBeVisible();
    await shot(island, "island-focus");
    await island
      .getByRole("button", {
        name: "Fold up the floating window",
        exact: true,
      })
      .click();
    const ring = island.locator(".time-ring .left");
    await expect(ring).toBeVisible();
    await shot(island, "island-compact-timer");
    await main.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(island.locator(".time-ring")).toHaveClass(/paused/);
    await wait(200);
    const remaining = (node) => node.getAttribute("stroke-dasharray");
    const paused = await ring.evaluate(remaining);
    await wait(600);
    assert.equal(await ring.evaluate(remaining), paused);
    await shot(island, "island-compact-paused");
    await island.emulateMedia({ reducedMotion: "reduce" });
    assert(
      await island.locator(".pill").evaluate((node) =>
        getComputedStyle(node)
          .transitionDuration.split(",")
          .every((duration) => parseFloat(duration) < 0.01),
      ),
    );
    await island.emulateMedia({ reducedMotion: null });
    await main.getByRole("button", { name: "Resume", exact: true }).click();
    report.checks.push(
      "Compact timer renders, holds its progress while paused, and respects reduced motion",
    );
  } else {
    await main.getByRole("button", { name: "Pause", exact: true }).click();
    await main.getByRole("button", { name: "Resume", exact: true }).click();
  }
  await main.getByRole("button", { name: "End session", exact: true }).click();
  await main
    .getByRole("dialog")
    .getByRole("button", { name: "End session", exact: true })
    .click();
  await expect(
    main.getByRole("heading", {
      name: "Give one thing your attention",
      exact: true,
    }),
  ).toBeVisible();
  report.checks.push(
    native
      ? "Main app and island share timer pause/resume/end state"
      : "Timer pause/resume/end controls work in explicit preview",
  );
  await navigate("Alarms");
  await main.getByRole("button", { name: "Add alarm", exact: true }).click();
  await main
    .getByRole("dialog")
    .getByRole("textbox", { name: "Alarm name", exact: true })
    .fill("Bridge verification alarm");
  await main
    .getByRole("dialog")
    .getByRole("button", { name: "Save alarm", exact: true })
    .click();
  const alarmToggle = main.getByRole("checkbox", {
    name: "Enable Bridge verification alarm",
    exact: true,
  });
  await expect(alarmToggle).toBeChecked();
  await alarmToggle.click();
  await expect(alarmToggle).not.toBeChecked();
  report.checks.push("Alarm creation and enable/disable controls work");
  if (native) {
    await rpc("planner.task.save", {
      title: "Due bridge reminder",
      due: Date.now() / 1000 - 1,
    });
    const python = process.env.VOICEPROMPT_PYTHON || "python";
    execFileSync(
      python,
      [
        "-c",
        "import sqlite3,json,time,sys; c=sqlite3.connect(sys.argv[1]); r=c.execute(\"SELECT data FROM items WHERE kind='contest' AND id='acceptance-contest'\").fetchone(); d=json.loads(r[0]); d.update(start=time.time()+600,end=time.time()+7800); c.execute(\"UPDATE items SET data=? WHERE kind='contest' AND id='acceptance-contest'\",(json.dumps(d),)); c.commit(); c.close()",
        path.join(process.env.VOICEPROMPT_ACCEPTANCE_DIR, "planner.sqlite3"),
      ],
      { windowsHide: true },
    );
    await until(async () =>
      (await rpc("planner.snapshot")).notifications.some(
        (n) => n.kind === "contest",
      ),
    );
    await expand("Reminders");
    await expect(
      island.getByText("Acceptance Codeforces round", { exact: true }),
    ).toBeVisible();
    await expect(
      island.getByRole("button", { name: /^Open contest/ }),
    ).toBeVisible();
    await expect(
      island.getByText("Due bridge reminder", { exact: true }),
    ).toBeVisible();
    await shot(island, "island-notifications");
    const taskNotice = (await rpc("planner.snapshot")).notifications.find(
      (n) => n.title === "Due bridge reminder",
    );
    await rpc("planner.notification.act", {
      id: taskNotice.id,
      revision: taskNotice.revision,
      snooze: true,
    });
    assert(
      !(await rpc("planner.snapshot")).notifications.some(
        (n) => n.id === taskNotice.id,
      ),
    );
    await island
      .getByRole("button", {
        name: "Fold up the floating window",
        exact: true,
      })
      .click();
    await main.evaluate(() =>
      window.__TAURI_INTERNALS__.invoke("island_view", {
        mode: "compact",
        focus: false,
      }),
    );
    // Small enough for a drop: Windows gives framed windows a minimum width.
    await expect
      .poll(async () => {
        const { width, height } = await main.evaluate(() =>
          window.__TAURI_INTERNALS__.invoke("island_status"),
        );
        // The edge of the shape may round to the next pixel.
        return Math.max(Math.abs(width - 52), Math.abs(height - 52));
      })
      .toBeLessThanOrEqual(1);
    await expect
      .poll(async () => {
        report.islandFocus = await main.evaluate(() =>
          window.__TAURI_INTERNALS__.invoke("island_status"),
        );
        return (
          !report.islandFocus.foreground &&
          !report.islandFocus.keyboardFocus &&
          report.islandFocus.nonActivating
        );
      })
      .toBe(true);
    report.checks.push(
      "Contest and task reminders reach native island; snooze and nonactivating compact state verified",
    );
    const state = await rpc("planner.snapshot");
    assert(state.tasks.some((t) => t.notes === "Persistent verification note"));
    await main.evaluate(() =>
      window.__TAURI_INTERNALS__.invoke("restart_engine"),
    );
    await expect
      .poll(
        async () => {
          try {
            return (await rpc("bootstrap")).version;
          } catch {
            return 0;
          }
        },
        { timeout: 30000 },
      )
      .toBe(2);
    await expect(main.locator(".notice.danger")).toHaveCount(0);
    const restarted = await rpc("planner.snapshot");
    assert(
      restarted.tasks.some((t) => t.notes === "Persistent verification note"),
    );
    report.checks.push(
      "Engine restart reconnects the native interface and preserves planner data",
    );
  } else {
    island = await main.context().newPage();
    await island.setViewportSize({ width: 336, height: 128 });
    await island.goto(
      "http://127.0.0.1:1426/?preview=1&surface=island&panel=timer",
    );
    await expect(
      island.getByRole("button", { name: "Pause", exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await shot(island, "island-focus");
    await island.getByRole("tab", { name: /^Reminders/ }).click();
    await expect(
      island.getByText("Codeforces round", { exact: true }),
    ).toBeVisible();
    await shot(island, "island-notifications");
  }
  await navigate("Settings");
  await main.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const before = await main.getByLabel(/^When I say, shortcut/).count();
  await main.getByRole("button", { name: "Add shortcut", exact: true }).click();
  await main
    .getByLabel(/^When I say, shortcut/)
    .nth(before)
    .fill("bridge phrase");
  await main
    .getByLabel(/^Type this, shortcut/)
    .nth(before)
    .fill("Line one\nLine two");
  await main.getByRole("combobox", { name: /^Chat/ }).selectOption("relaxed");
  await main
    .getByRole("button", { name: "Save settings", exact: true })
    .first()
    .click();
  if (native) {
    await expect
      .poll(async () => (await rpc("bootstrap")).settings.snippets)
      .toEqual({ "bridge phrase": "Line one\nLine two" });
    const { settings } = await rpc("bootstrap");
    assert.equal(settings.writing_styles.chat, "relaxed");
    await assert.rejects(rpc("command.undo", { id: "none" }));
    await assert.rejects(
      rpc("dictation.correct", { sessionId: 1, text: "nothing to fix" }),
    );
    const state = await rpc("runtime");
    assert.deepEqual(
      [state.liveText, state.command, state.changedBy],
      ["", null, ""],
    );
  }
  report.checks.push(
    "Voice shortcuts and writing styles save and reach the engine",
  );
  // A backup from another computer: looked at first, then added and saved.
  const backup = (words) => ({
    name: "VoicePrompt words.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      typeof words === "string"
        ? words
        : JSON.stringify({
            app: "VoicePrompt",
            kind: "words",
            version: 1,
            ...words,
          }),
    ),
  });
  const file = main.locator('input[aria-label="Backup file"]');
  await file.setInputFiles(backup("not a backup"));
  await expect(main.locator(".backup [role=alert]")).toContainText(
    "This isn't a VoicePrompt backup.",
  );
  await file.setInputFiles(
    backup({
      shortcuts: { "from the old laptop": "It moved." },
      dictionary: { "voice promt": "VoicePrompt" },
    }),
  );
  const found = main.locator(".backup .notice");
  await expect(found).toContainText("2 new entries in this backup");
  await found.getByRole("button").first().click();
  await main
    .getByRole("button", { name: "Save settings", exact: true })
    .first()
    .click();
  await expect(
    main.getByRole("button", { name: "Save settings", exact: true }),
  ).toHaveCount(0);
  if (native)
    await expect
      .poll(async () => {
        const { settings } = await rpc("bootstrap");
        return [
          settings.snippets["from the old laptop"],
          settings.snippets["bridge phrase"],
          settings.replacements["voice promt"],
        ];
      })
      .toEqual(["It moved.", "Line one\nLine two", "VoicePrompt"]);
  report.checks.push(
    "A backup is checked, shown, added to what is there and reaches the engine",
  );
  await verifyOwnKeys();
  await require("./verify-appearance.cjs")({
    main,
    island,
    native,
    rpc,
    report,
    shot,
    expand,
  });
  if (native) {
    const invoke = (page, command, params = {}) =>
      page.evaluate(
        ({ command, params }) =>
          window.__TAURI_INTERNALS__.invoke(command, params),
        { command, params },
      );
    const reopen = async (page) => {
      await invoke(main, "window_action", { action: "close" });
      // Playwright keeps document.hidden false in the pages it drives, so this
      // asks for the rest itself. scripts/measure_memory.ps1 waits for it.
      const closed = main.waitForEvent("close");
      await invoke(main, "rest_main").catch(() => undefined);
      await closed;
      await invoke(island, "open_main", { page });
      main = await until(() =>
        browser
          .contexts()
          .flatMap((context) => context.pages())
          .find(
            (found) =>
              found.url().includes("tauri.localhost") &&
              !found.url().includes("surface=island"),
          ),
      );
      main.on("pageerror", (error) => errors.push(error.message));
    };
    await assert.rejects(invoke(main, "rest_main"));
    await main.evaluate(() =>
      localStorage.setItem(
        "voiceprompt.place.v1",
        JSON.stringify({ page: "History", tab: "Voice" }),
      ),
    );
    await reopen(null);
    await expect(
      main.getByRole("heading", { name: "History", exact: true }).first(),
    ).toBeVisible({ timeout: 30000 });
    await reopen("Tasks");
    await expect(
      main.getByRole("heading", { name: "Tasks", exact: true }).first(),
    ).toBeVisible({ timeout: 30000 });
    assert.equal((await rpc("bootstrap")).version, 2);
    report.checks.push(
      "A closed window gives its memory back and reopens on its page, connected to the engine",
    );
  }
  if (!native) {
    // Laptops at 125 and 150 percent, down to the smallest window there is.
    for (const [width, height] of [
      [1101, 640],
      [1000, 524],
      [800, 525],
      [640, 420],
    ]) {
      await main.setViewportSize({ width, height });
      for (const page of [
        "Home",
        "History",
        "Voiceprint",
        "Tasks",
        "Settings",
      ]) {
        await navigate(page);
        const wide = await main.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        assert(
          wide <= 0,
          `${page} is ${wide} px too wide at ${width}x${height}`,
        );
        const lost = await main.evaluate(() =>
          [
            ...document.querySelectorAll(
              ".places button, .captions button, .home-actions button",
            ),
          ]
            .filter((node) => {
              const box = node.getBoundingClientRect();
              return (
                box.width &&
                (box.left < -1 ||
                  box.top < -1 ||
                  box.right > innerWidth + 1 ||
                  box.bottom > innerHeight + 1)
              );
            })
            .map((node) => node.textContent || node.ariaLabel),
        );
        assert.deepEqual(lost, [], `${page} at ${width}x${height}`);
      }
      await navigate("Home");
      await shot(main, `window-${width}x${height}`);
    }
    report.checks.push("Every page fits small laptop windows");
    await main.setViewportSize({ width: 390, height: 844 });
    await shot(main, "mobile");
    await main.setViewportSize({ width: 1120, height: 790 });
    await main.goto("http://127.0.0.1:1426/?preview=1&state=recording");
    await expect(main.locator(".home.is-live .words")).toContainText(
      "rate limit",
    );
    await expect(
      main.getByRole("button", { name: "Finish recording", exact: true }),
    ).toBeVisible();
    await shot(main, "desktop");
  }
  async function verifyOwnKeys() {
    await navigate("Settings");
    await main.getByRole("tab", { name: "Voice", exact: true }).click();
    if (native) {
      // Capture really listens, says so, and gives the keyboard back.
      await rpc("hotkey.capture", { role: "hotkey" });
      assert.equal((await rpc("runtime")).hotkeyCapture?.state, "listening");
      await rpc("hotkey.capture.stop");
      const { settings } = await rpc("bootstrap");
      assert.equal(settings.hotkey, "right_ctrl");
      const cloud = await rpc("cloud.status");
      assert(cloud.providers.length >= 10);
      assert(!cloud.providers.some((provider) => provider.hasKey));
      await assert.rejects(
        rpc("cloud.key.save", { provider: "groq", key: "no" }),
      );
      report.checks.push(
        "Choosing a key starts and stops in the engine; cloud providers are listed and hold no key",
      );
    } else {
      await main.locator("button.hotkey-box").first().click();
      await expect(main.locator("button.hotkey-box").first()).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await main.keyboard.press("Control+Shift+Space");
      await expect(main.locator("button.hotkey-box").first()).toContainText(
        "Space",
      );
      report.checks.push("A combination is chosen by pressing it");
    }
  }
  assert.equal(
    errors.length,
    0,
    `Uncaught renderer errors: ${errors.join("; ")}`,
  );
  report.checks.push("No uncaught renderer errors");
  report.passed = true;
})()
  .catch(async (error) => {
    report.passed = false;
    report.error = error.stack || String(error);
    report.diagnostics = [];
    for (const [name, page] of [
      ["main", main],
      ["island", island],
    ]) {
      if (page && !page.isClosed()) {
        try {
          report.diagnostics.push({
            surface: name,
            url: page.url(),
            text: (await page.locator("body").innerText()).slice(0, 4500),
          });
          await shot(page, `failure-${name}`);
        } catch {}
      }
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    if (browser) await browser.close().catch(() => {});
    if (server) server.kill();
    fs.writeFileSync(
      path.join(
        root,
        "build",
        native ? "native-checks.json" : "ui-checks.json",
      ),
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify(report, null, 2));
  });
