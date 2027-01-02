/**
 * Draws the picture in the floating window's drop for every theme. Run it after
 * a scene has changed: node scripts/draw-drops.cjs
 */
const fs = require("node:fs");
const path = require("node:path");
const withPage = require("./drop-page.cjs");

const folder = path.resolve(__dirname, "../src/assets/drops");
void withPage(1433, async ({ artist }) => {
  for (const id of await artist.evaluate(() => window.drops)) {
    // Four pixels for each CSS pixel, and sixty-four samples for each of them.
    const url = await artist.evaluate(
      (id) => window.drop(id, 4, 8)?.toDataURL("image/webp", 0.93),
      id,
    );
    if (!url) throw new Error(`No picture of ${id}.`);
    fs.writeFileSync(
      path.join(folder, `${id}.webp`),
      Buffer.from(url.split(",")[1], "base64"),
    );
  }
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
