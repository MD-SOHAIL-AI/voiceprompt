/**
 * The floating window on screens of every scale. Its drop has to look like a
 * smooth drawing of the theme, not like one sample for each pixel, and while
 * you talk the window must leave the graphics card to the speech model.
 */
const assert = require("node:assert/strict");
const withPage = require("./drop-page.cjs");

const scales = [1, 1.25, 1.5, 1.75, 2];
/** The mean difference of a colour, of 255, that still counts as the same. */
const same = 5;

/** In the page: how far a screenshot's drop is from a drawing of it. */
async function compare(page, shot, [left, top], id, scale) {
  return page.evaluate(
    async ({ shot, left, top, id, scale }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${shot}`;
      await image.decode();
      const read = (source) => {
        const box = document.createElement("canvas");
        box.width = source.width;
        box.height = source.height;
        const c = box.getContext("2d");
        c.drawImage(source, 0, 0);
        return c.getImageData(0, 0, box.width, box.height);
      };
      const mine = read(image),
        // As fine as draw-drops.cjs draws it. Some scenes count pixels.
        wanted = read(window.drop(id, scale, 32 / scale));
      let sum = 0,
        seen = 0;
      for (let y = 0; y < 36 * scale; y++)
        for (let x = 0; x < 29 * scale; x++) {
          // The edge of the window has a line of its own.
          const middle = 18 * scale - 0.5;
          if (Math.hypot(x - middle, y - middle) > 15.5 * scale) continue;
          for (let i = 0; i < 3; i++)
            sum += Math.abs(
              mine.data[((y + top) * mine.width + x + left) * 4 + i] -
                wanted.data[(y * wanted.width + x) * 4 + i],
            );
          seen += 3;
        }
      return sum / seen;
    },
    { shot, left, top, id, scale },
  );
}

/** In the page: how wide every strand of the voice line is, and its two sides. */
const strandsOf = (canvas) => {
  const c = canvas.getContext("2d"),
    row = c.getImageData(0, Math.floor(canvas.height / 2), canvas.width, 1);
  const strands = [];
  for (let x = 0; x < canvas.width; x++) {
    const now = row.data[x * 4 + 3];
    if (!now) continue;
    if (x && row.data[(x - 1) * 4 + 3]) {
      const strand = strands.at(-1);
      strand.width++;
      strand.right = now;
    } else strands.push({ width: 1, left: now, right: now });
  }
  return strands;
};

void withPage(1434, async ({ launch, artist, base }) => {
  const screens = new Map();
  for (const scale of scales) screens.set(scale, await launch(scale));
  // Once round the app, so that the server knows every package and reloads no
  // page while it is being looked at.
  const first = await screens.get(1).newPage();
  for (let i = 0; i < 2; i++) {
    await first.goto(`${base}?preview=1&surface=island&state=recording`);
    await first.locator(".drop-art").waitFor();
    await first.waitForTimeout(2500);
  }
  await first.close();
  const ids = await artist.evaluate(() => window.drops);
  assert.equal(ids.length, 36);
  // The deck shows a round cut-out of its drop, in a frame of its own.
  const themes = ids.filter((id) => id !== "deck");
  const open = async (theme, scale, state) => {
    const context = await screens.get(scale).newContext({
      viewport: null,
      // Without motion the drop does not light up with the voice.
      reducedMotion: "reduce",
    });
    await context.addInitScript((theme) => {
      localStorage.setItem(
        "voiceprompt.preferences.v2",
        JSON.stringify({
          version: 2,
          theme,
          followWindows: false,
          dayTheme: "metro",
          islandTheme: "same",
          motion: "full",
          islandEnabled: true,
          islandPinned: true,
          islandTransparency: 0,
        }),
      );
      window.scenes = 0;
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
        if (/webgl|webgpu/.test(kind)) window.scenes++;
        return getContext.call(this, kind, ...rest);
      };
    }, theme);
    const page = await context.newPage();
    await page.goto(`${base}?preview=1&surface=island&quiet&state=${state}`);
    await page.locator(".drop-art").waitFor();
    // The line finds its length once the theme's letters are there.
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(900);
    return page;
  };
  const jobs = [
    ...themes.map((theme) => [theme, 1.25, "ready"]),
    ...scales.flatMap((scale) =>
      ["singularity", "rift", "vinyl"].flatMap((theme) => [
        [theme, scale, "recording"],
        [theme, scale, "transcribing"],
      ]),
    ),
  ];
  const found = [];
  const one = async ([theme, scale, state]) => {
    const name = `${theme} at ${scale * 100}%, ${state}`;
    const page = await open(theme, scale, state);
    const place = await page.locator(".pill").evaluate((node) => {
      const { x, y } = node.getBoundingClientRect();
      return [x * devicePixelRatio, y * devicePixelRatio];
    });
    // Browsers lay things out in sixty-fourths.
    for (const at of place)
      assert(
        Math.abs(at - Math.round(at)) < 0.06,
        `${name}: ${at} is between two pixels`,
      );
    assert.equal(await page.evaluate(() => devicePixelRatio), scale, name);
    const far = await compare(
      artist,
      (await page.screenshot()).toString("base64"),
      place.map(Math.round),
      theme,
      scale,
    );
    found.push([far, name]);
    if (state !== "ready") {
      const strands = await page.locator(".strands").evaluate(strandsOf);
      assert(strands.length > 8, `${name}: no voice line`);
      for (const { width, left, right } of strands)
        assert(
          width === strands[0].width && Math.abs(left - right) < 13,
          `${name}: a strand lies between two pixels`,
        );
    }
    assert.equal(
      await page.evaluate(() => window.scenes),
      0,
      `${name}: the window draws with the graphics card`,
    );
    await page.context().close();
  };
  await Promise.all(
    [0, 1, 2, 3].map(async () => {
      while (jobs.length) await one(jobs.shift());
    }),
  );
  // The check can see what it looks for: 2.1.3 drew with one sample a pixel.
  const rough = await artist.evaluate(
    () => window.drop("singularity", 1.25, 1).toDataURL().split(",")[1],
  );
  const before = await compare(artist, rough, [0, 0], "singularity", 1.25);
  found.sort((a, b) => b[0] - a[0]);
  console.log(
    `Furthest from a smooth drawing: ${found
      .slice(0, 5)
      .map(([far, name]) => `${name} ${far.toFixed(1)}`)
      .join(", ")}. One sample a pixel: ${before.toFixed(1)}.`,
  );
  assert(before > same * 1.5, "This check would not notice a rough drop.");
  for (const [far, name] of found) assert(far < same, `${name}: rough, ${far}`);
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
