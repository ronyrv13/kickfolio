// iPhone photos (HEIC). sharp cannot open them, so they are decoded here first and handed on as plain pixels.
// Each photo gets its own short-lived worker: the decoder keeps its memory until it ends, and the server is small.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(import.meta.url), MOST = 80_000_000;
export const isHeic = (b) => b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp' && /^(hei[cxms]|hev[cxms]|mif1|msf1)$/.test(b.toString('latin1', 8, 12));
export const fromHeic = (input) => new Promise((resolve, reject) => {
  const w = new Worker(HERE, { workerData: { heic: input } });
  w.once('message', (m) => resolve(Buffer.from(m))); w.once('error', reject);
  w.once('exit', () => reject(new Error('That iPhone photo could not be opened.')));
});

if (!isMainThread && workerData?.heic) {
  const [{ default: lib }, { default: sharp }] = await Promise.all([import('libheif-js/wasm-bundle.js'), import('sharp')]);
  const file = Buffer.from(workerData.heic), bad = (m) => { throw new Error(m); }, ok = (x) => (!x || x.code ? bad(x?.message ?? 'not readable') : x);
  const ctx = lib.heif_context_alloc(), read = lib.heif_context_read_from_memory(ctx, file);
  if (read.code !== lib.heif_error_code.heif_error_Ok) bad(read.message);
  const photo = ok(lib.heif_js_context_get_primary_image_handle(ctx));
  if (lib.heif_image_handle_get_width(photo) * lib.heif_image_handle_get_height(photo) > MOST) bad('too large');
  const alpha = Boolean(lib.heif_image_handle_has_alpha_channel(photo)), channels = alpha ? 4 : 3;
  const { width, height, stride, data } = ok(lib.heif_js_decode_image2(photo, lib.heif_colorspace.heif_colorspace_RGB, lib.heif_chroma[alpha ? 'heif_chroma_interleaved_RGBA' : 'heif_chroma_interleaved_RGB'])).channels[0];
  const row = width * channels; // rows may have padding at the end: close the gaps
  if (stride !== row) for (let y = 1; y < height; y++) data.copyWithin(y * row, y * stride, y * stride + row);
  const img = sharp(data.subarray(0, row * height), { raw: { width, height, channels }, limitInputPixels: MOST }); // already the right way up
  const { data: px, info } = await img.resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
  const m = toSrgb(file); if (m) recolour(px, channels, m);
  parentPort.postMessage(await sharp(px, { raw: { width: info.width, height: info.height, channels } }).png({ compressionLevel: 1 }).toBuffer());
}

// iPhones save in Display P3, a wider range of colour than websites use. Without this, colours look washed out.
// Returns the matrix from the photo's own colours to the web's, or nothing when they are the same already.
function toSrgb(file) {
  const P3 = [0.5151, 0.292, 0.1571, 0.2412, 0.6922, 0.0666, -0.0011, 0.0419, 0.7841];
  let own; const at = file.indexOf('colrprof', 0, 'latin1'), nclx = file.indexOf('colrnclx', 0, 'latin1');
  if (at > 0) {
    const icc = file.subarray(at + 8), tags = {};
    for (let i = 0, n = Math.min(icc.readUInt32BE(128), 60); i < n; i++) tags[icc.toString('latin1', 132 + i * 12, 136 + i * 12)] = icc.readUInt32BE(136 + i * 12);
    const xyz = (k) => [8, 12, 16].map((o) => icc.readInt32BE(tags[k] + o) / 65536);
    if (tags.rXYZ && tags.gXYZ && tags.bXYZ) { const [r, g, b] = ['rXYZ', 'gXYZ', 'bXYZ'].map(xyz); own = [0, 1, 2].flatMap((i) => [r[i], g[i], b[i]]); }
  } else if (nclx > 0 && file.readUInt16BE(nclx + 8) === 12) own = P3;
  if (!own || Math.abs(own[0] - 0.436) < 0.005) return null;
  const web = [3.1339, -1.6169, -0.4906, -0.9788, 1.9161, 0.0335, 0.0719, -0.229, 1.4052]; // XYZ (D50) to sRGB
  return [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => web[r * 3] * own[c] + web[r * 3 + 1] * own[3 + c] + web[r * 3 + 2] * own[6 + c]));
}
function recolour(d, step, m) {
  const lin = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const back = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
  for (let i = 0; i < d.length; i += step) {
    const r = lin[d[i]], g = lin[d[i + 1]], b = lin[d[i + 2]];
    for (let k = 0; k < 3; k++) d[i + k] = back[Math.round(Math.max(0, Math.min(1, m[k * 3] * r + m[k * 3 + 1] * g + m[k * 3 + 2] * b)) * 4096)];
  }
}
