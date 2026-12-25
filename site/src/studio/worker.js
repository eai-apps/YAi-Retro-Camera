// Neural networks run here, away from the page, so buttons never freeze. Nothing leaves the device: only the model files are downloaded.
let ort, ready = {};
const say = (kind, value) => postMessage({ kind, value });
async function file(name, parts) {
  const store = await caches.open('yai-models-1').catch(() => null), pieces = []; let got = 0; const total = parts.reduce((a, p) => a + p, 0);
  for (let i = 0; i < parts.length; i++) {
    const url = `/models/${name}.${i}`; let r = await store?.match(url);
    if (!r) {
      r = await fetch(url); if (!r.ok) throw Error('net');
      const reader = r.body.getReader(), bits = [];
      for (;;) { const { done, value } = await reader.read(); if (done) break; bits.push(value); got += value.length; say('load', Math.min(1, got / total)); }
      const blob = new Blob(bits); if (blob.size !== parts[i]) throw Error('net');
      await store?.put(url, new Response(blob)).catch(() => 0); pieces.push(blob);
    } else { pieces.push(await r.blob()); got += parts[i]; say('load', got / total); }
  }
  return new Uint8Array(await new Blob(pieces).arrayBuffer());
}
async function model(name, parts) {
  if (ready[name]) return ready[name];
  ort ??= await import('/ort/ort.wasm.min.mjs');
  ort.env.wasm.wasmPaths = '/ort/'; ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(6, Math.max(1, (navigator.hardwareConcurrency || 4) - 1)) : 1;
  const bytes = await file(name, parts); say('think', 0);
  // Old phones have little memory: only one network lives at a time.
  for (const k of Object.keys(ready)) { await ready[k].release?.(); delete ready[k]; }
  return ready[name] = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
}
const run = async (s, data, dims) => { const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', data, dims) }); return out[s.outputNames[0]]; };
const sized = (bitmap, w, h, x = 0, y = 0, sw = bitmap.width, sh = bitmap.height) => { const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(bitmap, x, y, sw, sh, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
const M = [.485, .456, .406], S = [.229, .224, .225];
const grey = (values, w, h, low, high) => { const d = new ImageData(w, h), k = 255 / (high - low || 1); for (let i = 0; i < w * h; i++) { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = (values[i] - low) * k; d.data[i * 4 + 3] = 255; } return createImageBitmap(d); };
const ends = v => { let a = Infinity, b = -Infinity; for (const x of v) { if (x < a) a = x; if (x > b) b = x; } return [a, b]; };
const jobs = {
  /** White where the main thing is. */
  async cutout(s, { image }) {
    const n = 320, p = sized(image, n, n), x = new Float32Array(3 * n * n); let top = 1; for (let i = 0; i < p.length; i += 4) top = Math.max(top, p[i], p[i + 1], p[i + 2]);
    for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) x[c * n * n + i] = (p[i * 4 + c] / top - M[c]) / S[c];
    const y = (await run(s, x, [1, 3, n, n])).data; return grey(y, n, n, ...ends(y));
  },
  /** White is near. */
  async depth(s, { image }) {
    const n = 256, p = sized(image, n, n), x = new Float32Array(3 * n * n);
    for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) x[c * n * n + i] = (p[i * 4 + c] / 255 - M[c]) / S[c];
    const y = (await run(s, x, [1, 3, n, n])).data; return grey(y, n, n, ...ends(y));
  },
  /** Colours only; the page lays them on the sharp original. */
  async colour(s, { image }) {
    const n = 256, p = sized(image, n, n), x = new Float32Array(3 * n * n);
    for (let i = 0; i < n * n; i++) { const g = p[i * 4] * .299 + p[i * 4 + 1] * .587 + p[i * 4 + 2] * .114; x[i] = x[n * n + i] = x[2 * n * n + i] = g; }
    const y = (await run(s, x, [1, 3, n, n])).data, d = new ImageData(n, n);
    for (let i = 0; i < n * n; i++) { for (let c = 0; c < 3; c++) d.data[i * 4 + c] = y[c * n * n + i]; d.data[i * 4 + 3] = 255; }
    return createImageBitmap(d);
  },
  /** image and mask are the same square part of the picture. */
  async erase(s, { image, mask }) {
    const n = 512, p = sized(image, n, n), m = sized(mask, n, n), x = new Float32Array(4 * n * n);
    for (let i = 0; i < n * n; i++) { const keep = m[i * 4 + 3] > 20 ? 0 : 1; x[i] = keep - .5; for (let c = 0; c < 3; c++) x[(c + 1) * n * n + i] = (p[i * 4 + c] / 127.5 - 1) * keep; }
    const y = (await run(s, x, [1, 4, n, n])).data, d = new ImageData(n, n);
    for (let i = 0; i < n * n; i++) { for (let c = 0; c < 3; c++) d.data[i * 4 + c] = (y[c * n * n + i] + 1) * 127.5; d.data[i * 4 + 3] = 255; }
    return createImageBitmap(d);
  },
  /** Four times larger, tile by tile. */
  async enhance(s, { image, out }) {
    const T = 192, P = 10, w = image.width, h = image.height, canvas = new OffscreenCanvas(w * 4, h * 4), g = canvas.getContext('2d'), cols = Math.ceil(w / T), rows = Math.ceil(h / T); let done = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x0 = Math.max(0, c * T - P), y0 = Math.max(0, r * T - P), x1 = Math.min(w, (c + 1) * T + P), y1 = Math.min(h, (r + 1) * T + P), tw = x1 - x0, th = y1 - y0, p = sized(image, tw, th, x0, y0, tw, th), x = new Float32Array(3 * tw * th);
      for (let i = 0; i < tw * th; i++) for (let k = 0; k < 3; k++) x[k * tw * th + i] = p[i * 4 + k] / 255;
      const y = (await run(s, x, [1, 3, th, tw])).data, W = tw * 4, H = th * 4, d = new ImageData(W, H);
      for (let i = 0; i < W * H; i++) { for (let k = 0; k < 3; k++) d.data[i * 4 + k] = y[k * W * H + i] * 255; d.data[i * 4 + 3] = 255; }
      const l = (c * T - x0) * 4, t = (r * T - y0) * 4, vw = (Math.min(w, (c + 1) * T) - c * T) * 4, vh = (Math.min(h, (r + 1) * T) - r * T) * 4;
      g.putImageData(d, c * T * 4 - l, r * T * 4 - t, l, t, vw, vh); say('work', ++done / (rows * cols));
    }
    if (out && out < w * 4) { const f = new OffscreenCanvas(out, Math.round(h * out / w)), q = f.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(canvas, 0, 0, f.width, f.height); return f.transferToImageBitmap(); }
    return canvas.transferToImageBitmap();
  },
};
onmessage = async ({ data }) => {
  try { const s = await model(data.name, data.parts); say('think', 0); const made = await jobs[data.name](s, data); postMessage({ kind: 'done', value: made }, [made]); }
  catch (e) { console.warn(e); postMessage({ kind: 'fail', value: String(e.message || e) }); }
};
