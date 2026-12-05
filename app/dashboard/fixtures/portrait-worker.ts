import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';

env.wasm.numThreads = 1;
env.wasm.wasmPaths = `${self.location.origin}/portrait-runtime/`;
let model: Promise<InferenceSession> | null = null;
let queue = Promise.resolve();

async function loadModel() {
  const url = `${self.location.origin}/portrait-runtime/modnet-fa2fa546.onnx`;
  const cache = typeof caches !== 'undefined' ? await caches.open('botsville-portrait-model-v1').catch(() => null) : null;
  let response = await cache?.match(url);
  if (!response) {
    response = await fetch(url);
    if (!response.ok) throw new Error('The cutout tool could not load. Please try again.');
    await cache?.put(url, response.clone()).catch(() => undefined);
  }
  return InferenceSession.create(await response.arrayBuffer(), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
}

async function removeBackground(id: number, source: string) {
  const progress = (message: string) => self.postMessage({ id, status: 'progress', message });
  let bitmap: ImageBitmap | null = null;
  let input: Tensor | null = null;
  let results: Record<string, Tensor> = {};
  try {
    progress(model ? 'Removing background…' : 'Preparing the cutout tool…');
    model ??= loadModel().catch(error => { model = null; throw error; });
    const session = await model;
    const response = await fetch(new URL(source, self.location.origin).href, { mode: 'cors', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('The saved player photo could not be loaded.');
    bitmap = await createImageBitmap(await response.blob());
    progress('Removing background…');

    // MODNet: RGB, [-1, 1], shortest edge 512, dimensions divisible by 32.
    const scale = Math.min(512 / Math.min(bitmap.width, bitmap.height), 1024 / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(32, Math.round(bitmap.width * scale / 32) * 32);
    const h = Math.max(32, Math.round(bitmap.height * scale / 32) * 32);
    const inputCanvas = new OffscreenCanvas(w, h);
    const inputContext = inputCanvas.getContext('2d', { willReadFrequently: true });
    if (!inputContext) throw new Error('This browser cannot process player images.');
    inputContext.drawImage(bitmap, 0, 0, w, h);
    const pixels = inputContext.getImageData(0, 0, w, h).data;
    const area = w * h;
    const channels = new Float32Array(area * 3);
    for (let i = 0; i < area; i++) {
      channels[i] = pixels[i * 4] / 127.5 - 1;
      channels[area + i] = pixels[i * 4 + 1] / 127.5 - 1;
      channels[area * 2 + i] = pixels[i * 4 + 2] / 127.5 - 1;
    }
    input = new Tensor('float32', channels, [1, 3, h, w]);
    results = await session.run({ [session.inputNames[0]]: input });
    const matte = results[session.outputNames[0]];
    const maskW = matte.dims[matte.dims.length - 1];
    const maskH = matte.dims[matte.dims.length - 2];
    const mask = new OffscreenCanvas(maskW, maskH);
    const maskContext = mask.getContext('2d');
    if (!maskContext) throw new Error('The cutout mask could not be created.');
    const alpha = new ImageData(maskW, maskH);
    let foreground = 0;
    let minX = maskW, minY = maskH, maxX = 0, maxY = 0;
    for (let i = 0; i < maskW * maskH; i++) {
      const value = Math.max(0, Math.min(1, Number(matte.data[i])));
      alpha.data[i * 4] = alpha.data[i * 4 + 1] = alpha.data[i * 4 + 2] = 255;
      alpha.data[i * 4 + 3] = Math.round(value * 255);
      if (value > .2) foreground++;
      if (value > .05) {
        minX = Math.min(minX, i % maskW); maxX = Math.max(maxX, i % maskW);
        minY = Math.min(minY, Math.floor(i / maskW)); maxY = Math.max(maxY, Math.floor(i / maskW));
      }
    }
    if (foreground < maskW * maskH * .005) throw new Error('No clear person was found. Choose another saved player photo.');
    maskContext.putImageData(alpha, 0, 0);
    const outputScale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    const output = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * outputScale)), Math.max(1, Math.round(bitmap.height * outputScale)));
    const outputContext = output.getContext('2d');
    if (!outputContext) throw new Error('The player cutout could not be created.');
    outputContext.drawImage(bitmap, 0, 0, output.width, output.height);
    outputContext.globalCompositeOperation = 'destination-in';
    outputContext.drawImage(mask, 0, 0, output.width, output.height);
    // Trim empty space so wide source photos still produce a useful flyer portrait.
    const margin = Math.max(2, Math.round(Math.max(maskW, maskH) * .015));
    const left = Math.max(0, minX - margin) / maskW * output.width;
    const top = Math.max(0, minY - margin) / maskH * output.height;
    const right = Math.min(maskW, maxX + margin + 1) / maskW * output.width;
    const bottom = Math.min(maskH, maxY + margin + 1) / maskH * output.height;
    const cropped = new OffscreenCanvas(Math.max(1, Math.ceil(right - left)), Math.max(1, Math.ceil(bottom - top)));
    const croppedContext = cropped.getContext('2d');
    if (!croppedContext) throw new Error('The player cutout could not be cropped.');
    croppedContext.drawImage(output, left, top, right - left, bottom - top, 0, 0, cropped.width, cropped.height);
    const blob = await cropped.convertToBlob({ type: 'image/png' });
    self.postMessage({ id, status: 'complete', blob });
  } catch (error) {
    self.postMessage({ id, status: 'error', message: error instanceof Error ? error.message : 'Background removal failed. Choose another player or try again.' });
  } finally { input?.dispose(); Object.values(results).forEach(tensor => tensor.dispose()); bitmap?.close(); }
}

self.onmessage = (event: MessageEvent<{ id: number; source: string }>) => {
  const { id, source } = event.data;
  queue = queue.then(() => removeBackground(id, source));
};
