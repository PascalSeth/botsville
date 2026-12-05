import { createRequire } from "node:module";
import { copyFile, mkdir, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(root, "public", "ocr");
await mkdir(output, { recursive: true });
const engine = dirname(require.resolve("tesseract.js/package.json"));
const core = dirname(require.resolve("tesseract.js-core/package.json"));
const language = dirname(
  require.resolve("@tesseract.js-data/eng/package.json"),
);
await copyFile(
  join(engine, "dist", "worker.min.js"),
  join(output, "worker.min.js"),
);
// Ship all supported CPU variants. The worker selects the right one in the browser.
for (const file of await readdir(core)) {
  if (file.endsWith(".wasm.js"))
    await copyFile(join(core, file), join(output, file));
}
await copyFile(
  join(language, "4.0.0_best_int", "eng.traineddata.gz"),
  join(output, "eng.traineddata.gz"),
);
await copyFile(
  join(engine, "LICENSE.md"),
  join(output, "TESSERACT-LICENSE.md"),
);
console.log("Prepared local screenshot OCR assets.");
