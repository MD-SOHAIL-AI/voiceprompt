const assert = require("node:assert/strict");
const { expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;

module.exports = async function verifyAppearance({
  main,
  island,
  native,
  rpc,
  report,
  shot,
  expand,
}) {
  async function verifyComposition() {
    if (!native) return;
    await expect
      .poll(() =>
        main.evaluate(() => window.__TAURI_INTERNALS__.invoke("island_status")),
      )
      .toMatchObject({
        noRedirectionBitmap: true,
        nativeFrame: 0,
        minimizable: false,
        maximizable: false,
        closable: false,
      });
  }
  const settings = async () => {
    await main
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "Settings", exact: true })
      .click();
    await main.getByRole("tab", { name: "Look", exact: true }).click();
  };
  await settings();
  const show = main.getByRole("checkbox", {
    name: "Show the floating window",
    exact: true,
  });
  const pin = main.getByRole("checkbox", {
    name: /^Keep it visible when idle/,
  });
  await show.check();
  await pin.check();
  await verifyComposition();
  report.themes = [];
  const choice = main.getByRole("group", { name: "App theme", exact: true });
  const names = await choice.locator(".theme-name").allInnerTexts();
  assert.equal(names.length, 36);
  // Four themes come with use. A new profile still has to earn them, and the
  // preview's year of dictations has.
  await expect(choice.locator("[data-locked]")).toHaveCount(native ? 4 : 0);
  // Colours of every theme are checked in themes.test.ts. The packaged app
  // proves the switch itself with one theme of each layout.
  const chosen = native
    ? ["Deck", "Aurora", "Eclipse", "Vinyl", "Mixtape", "Terminal", "Rift"]
    : [...names.filter((name) => name !== "Rift"), "Rift"];
  for (const name of chosen) {
    await choice.getByText(name, { exact: true }).click();
    for (const page of [main, island])
      await expect(page.locator("html")).toHaveAttribute(
        "data-theme",
        name.toLowerCase(),
      );
    // Without WebGL the app shows a still picture of the scene instead.
    const drawn = main.locator(".app-shell > .scene.ready canvas"),
      still = main.locator(".app-shell > .scene > img");
    if (native)
      await expect(drawn.or(still).first()).toBeAttached({ timeout: 15000 });
    else await expect(drawn).toHaveCount(1, { timeout: 15000 });
    await main.waitForTimeout(700);
    const a11y = await new AxeBuilder({ page: main })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    const violations = a11y.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact),
    );
    assert.equal(
      violations.length,
      0,
      `${name}: ${JSON.stringify(violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })))}`,
    );
    report.themes.push({
      name,
      scene: (await drawn.count()) ? "drawn" : "still",
      accessibility: "passed",
    });
    await shot(main, `appearance-${name.toLowerCase()}`);
  }
  // The native window stays transparent; only the surface fill changes, never text opacity.
  const transparency = main.getByRole("slider", {
    name: /^Transparency/,
  });
  await transparency.focus();
  await transparency.press("End");
  await expect(transparency).toHaveValue("25");
  for (const page of [main, island]) {
    assert.equal(
      await page.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue("--island-opacity")
          .trim(),
      ),
      "75%",
    );
  }
  // Keyboard selection, saved choices, and the island's independently loaded document.
  await main.getByRole("radio", { name: "Aurora", exact: true }).focus();
  await main.getByRole("radio", { name: "Aurora", exact: true }).press("Space");
  await expect(main.locator("html")).toHaveAttribute("data-theme", "aurora");
  await choice.getByText("Tide", { exact: true }).click();
  // The floating window can have a theme of its own.
  await main.getByText("Floating window", { exact: true }).first().click();
  await main.getByRole("checkbox", { name: /^Match the app/ }).uncheck();
  await main
    .getByRole("group", { name: "Floating window theme", exact: true })
    .getByText("Vinyl", { exact: true })
    .click();
  await expect(island.locator("html")).toHaveAttribute("data-theme", "vinyl");
  await expect(main.locator("html")).toHaveAttribute("data-theme", "tide");
  await main.reload();
  await expect(main.locator("html")).toHaveAttribute("data-theme", "tide");
  await settings();
  await expect(pin).toBeChecked();
  await expect(transparency).toHaveValue("25");
  await island.reload();
  await expect(island.locator("html")).toHaveAttribute("data-theme", "vinyl");
  await expand("Focus");
  await verifyComposition();
  await shot(island, "appearance-island-own-theme");
  await expect(island.locator(".island-panel")).toHaveCSS("opacity", "1");
  await island
    .getByRole("button", { name: "Keep island visible", exact: true })
    .click();
  await expect(pin).not.toBeChecked();
  await pin.check();
  await show.uncheck();
  await expect(island.locator(".island-frame")).toHaveCount(0);
  await verifyComposition();
  if (native)
    await expect
      .poll(
        async () =>
          (
            await main.evaluate(() =>
              window.__TAURI_INTERNALS__.invoke("island_status"),
            )
          ).visible,
      )
      .toBe(false);
  await show.check();
  await expect(island.locator(".island-frame")).toHaveCount(1);
  await verifyComposition();
  if (native) {
    // Empty only the disposable acceptance profile to exercise the idle state.
    const hub = await rpc("planner.snapshot");
    for (const alarm of hub.alarms)
      await rpc("planner.delete", { kind: "alarm", id: alarm.id });
    for (const notice of (await rpc("planner.snapshot")).notifications)
      await rpc("planner.notification.act", {
        id: notice.id,
        revision: notice.revision,
      });
    await expect(island.getByText("Not ready", { exact: true })).toBeVisible({
      timeout: 10000,
    });
    await verifyComposition();
    await pin.uncheck();
    await expect
      .poll(
        async () =>
          (
            await main.evaluate(() =>
              window.__TAURI_INTERNALS__.invoke("island_status"),
            )
          ).visible,
      )
      .toBe(false);
    await pin.check();
    await expect
      .poll(
        async () =>
          (
            await main.evaluate(() =>
              window.__TAURI_INTERNALS__.invoke("island_status"),
            )
          ).visible,
      )
      .toBe(true);
    const focus = await main.evaluate(() =>
      window.__TAURI_INTERNALS__.invoke("island_status"),
    );
    assert.equal(focus.foreground, false);
    assert.equal(focus.keyboardFocus, false);
    // Closing to the tray must hand the keyboard to the app behind, not the pill.
    const main_action = (command, args) =>
      main.evaluate(
        ([command, args]) => window.__TAURI_INTERNALS__.invoke(command, args),
        [command, args],
      );
    for (const action of ["close", "minimize"]) {
      await main_action("open_main", {});
      await main_action("window_action", { action });
      await main.waitForTimeout(400);
      const after = await main_action("island_status", {});
      assert.equal(after.visible, true, action);
      assert.equal(after.foreground, false, `${action} focused the pill`);
      assert.equal(after.keyboardFocus, false, `${action} focused the pill`);
    }
    await main_action("open_main", {});
    report.checks.push(
      "Pinned idle island stays visible without taking focus, also when the app closes to the tray or is minimized; auto-hide and explicit hide/reveal work",
    );
  }
  const windows = main.getByRole("checkbox", {
    name: /^Change with Windows light and dark/,
  });
  await main.getByText("Floating window", { exact: true }).first().click();
  await main.getByRole("checkbox", { name: /^Match the app/ }).check();
  await windows.check();
  const day = await main.evaluate(
    () =>
      JSON.parse(localStorage.getItem("voiceprompt.preferences.v2")).dayTheme,
  );
  for (const [colorScheme, theme] of [
    ["light", day],
    ["dark", "tide"],
  ]) {
    await Promise.all([
      main.emulateMedia({ colorScheme }),
      island.emulateMedia({ colorScheme }),
    ]);
    for (const page of [main, island])
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  }
  await Promise.all([
    main.emulateMedia({ colorScheme: null }),
    island.emulateMedia({ colorScheme: null }),
  ]);
  await windows.uncheck();
  await choice.getByText("Rift", { exact: true }).click();
  await shot(island, "appearance-island-translucent");
  await transparency.focus();
  await transparency.press("Home");
  await expect(transparency).toHaveValue("0");
  await pin.uncheck();
  report.checks.push(
    "Themes draw their scenes and pass accessibility; keyboard, Windows light and dark, a floating window theme of its own, persistence, transparency and two-window synchronization verified",
  );
  if (native)
    report.checks.push(
      "The Windows island retains DirectComposition without native minimize/maximize/close controls across compact, expanded, hidden and restored views",
    );
};
