import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'public', 'portrait-runtime');
await mkdir(output, { recursive: true });
const runtime = dirname(require.resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm'));
for (const name of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) {
  await copyFile(join(runtime, name), join(output, name));
}
const runtimeLicense = join(output, 'ONNXRUNTIME-LICENSE.txt');
if (!(await readFile(runtimeLicense).catch(() => null))) {
  const response = await fetch('https://raw.githubusercontent.com/microsoft/repo-templates/main/shared/LICENSE', { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Could not download the ONNX Runtime license.');
  await writeFile(runtimeLicense, await response.text());
}

// Pin and verify the Apache-2.0 MODNet portrait-matting model. No inference API is used.
const revision = 'fa2fa546052fba4c08921230a26cc69a333fca12';
const expected = '07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9';
const target = join(output, 'modnet-fa2fa546.onnx');
const digest = buffer => createHash('sha256').update(buffer).digest('hex');
const existing = await readFile(target).catch(() => null);
if (!existing || digest(existing) !== expected) {
  console.log('Preparing portrait background removal (26 MB model, downloaded once)…');
  const response = await fetch(`https://huggingface.co/Xenova/modnet/resolve/${revision}/onnx/model.onnx`, { signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error(`Could not download the portrait model (${response.status}).`);
  const model = Buffer.from(await response.arrayBuffer());
  if (digest(model) !== expected) throw new Error('Portrait model checksum did not match.');
  await writeFile(target, model);
}
const licensePath = join(output, 'MODNET-LICENSE.txt');
if (!(await readFile(licensePath).catch(() => null))) {
  const response = await fetch('https://raw.githubusercontent.com/ZHKKKe/MODNet/master/LICENSE', { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Could not download the MODNet license.');
  await writeFile(licensePath, await response.text());
}
await writeFile(join(output, 'NOTICE.txt'), `MODNet portrait matting: https://github.com/ZHKKKe/MODNet\nCode, models and demos are licensed under Apache-2.0. See MODNET-LICENSE.txt.\nONNX conversion: https://huggingface.co/Xenova/modnet/tree/${revision}\nModel SHA-256: ${expected}\nONNX Runtime Web: https://github.com/microsoft/onnxruntime (MIT). See ONNXRUNTIME-LICENSE.txt.\n`);
console.log('Prepared local portrait background-removal assets.');
