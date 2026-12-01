import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";

const build = new URL("../build/", import.meta.url);
const imagePath = "img/el-form-social-card.png";
const url = new URL(imagePath, "https://elform.dev/").href;
const png = await readFile(new URL(imagePath, build));
assert.ok(png.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")), "expected a PNG");
assert.equal(png.toString("ascii", 12, 16), "IHDR");
assert.equal(png.readUInt32BE(16), 1200);
assert.equal(png.readUInt32BE(20), 630);

for (const path of ["index.html", "docs/api/use-form.html", "playground.html"]) {
  const dom = new JSDOM(await readFile(new URL(path, build), "utf8"));
  try {
    const { document } = dom.window;
    for (const selector of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
      const values = [...document.querySelectorAll(selector)].map(tag => tag.content);
      assert.deepEqual(values, [url], path + " " + selector);
    }
  } finally {
    dom.window.close();
  }
}
console.log("PASS homepage, API reference and playground use the built 1200×630 El Form social card.");
