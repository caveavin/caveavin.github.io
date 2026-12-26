// Reads the text of a photo on this device. The library that does it is not trusted: it runs in a sandboxed frame without
// network, storage or access to the page, and only receives the pixels of the photo. See docs/labels.md.
import { fingerprint } from './album.js';
import { AppError } from './errors.js';
import { findDarkLabel } from './darklabel.js';
import { areaOf, findLabel, turn, unroll } from './flatten.js';

const FOLDER = new URL('../ocr/', import.meta.url);
// Name and SHA-256 fingerprint of each file. A file that differs is never run.
/** @type {Record<string, [string, string]>} */
export const FILES = {
  engine: ['ort.js', '51bd7168175767324ab0acfcfc4ca94a096a3826e3ebac9ccc4f195eb865f8dd'],
  wasm: ['ort.wasm', '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d'],
  detection: ['detection.ort', 'c21be8d8268f0f45e2693b1d52432a290a56d008f6c1ff28b4baa7c35bab250e'],
  recognition: ['recognition.onnx', '497dbed20b7fd86334c9deb5082c2958982a316bb16e3589ebc6502cd85cae79'],
  characters: ['characters.txt', '7274e68c7675355e45dd75c360c83faa0d0624de33a704c799a7da8897662201'],
};
const MAX_SIDE = 1600;
const KEPT_SIDE = 1200;
const KEPT_SIZE = 700_000; // bytes. The GitHub API used gives files up to 1 MB
const REACH = 3000;
const START = 15000;
const READ = 120000;
const SILENCE = 60000; // ms without receiving anything. A slow download goes on, a lost one ends

/** @param {string} name */
export async function download(name, silence = SILENCE) {
  const lost = new AbortController();
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => lost.abort(), silence);
  };
  try {
    alive();
    const response = await fetch(new URL(name, FOLDER), { signal: lost.signal });
    if (!response.ok || !response.body) throw new AppError('scannerOffline');
    const parts = [];
    const reader = response.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      alive();
      parts.push(part.value);
    }
    return await new Blob(parts).arrayBuffer();
  } catch {
    throw new AppError('scannerOffline');
  } finally {
    clearTimeout(timer);
  }
}

const FRAME = new URL('frame.html', FOLDER).href;
// Whether the site can be reached now. The service worker, which answers offline, leaves these requests alone.
const reachable = () => fetch(FRAME, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(REACH) }).then(({ ok }) => ok, () => false);

/** @param {[string, string]} file */
async function verified([name, expected]) {
  // The service worker gives the file it keeps if it has this fingerprint, even if another one is published since.
  const data = await download(`vendor/${name}?${expected}`);
  if (await fingerprint(data) !== expected) {
    if (await reachable()) throw new AppError('scannerAltered');
    throw new AppError('scannerOffline');
  }
  return data;
}

// Only the pixels are kept: neither the place nor the date recorded in the photo.
/**
 * @param {Blob} file
 * @param {number} side
 * @param {PhotoArea} [area] to draw only a part of the photo
 */
async function draw(file, side, [left, top, right, bottom] = [0, 0, 1, 1]) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new AppError('photo'); });
  const width = (right - left) * bitmap.width, height = (bottom - top) * bitmap.height;
  const scale = Math.min(1, side / Math.max(width, height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) });
  const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, left * bitmap.width, top * bitmap.height, width, height, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { canvas, context };
}

/** @param {Blob} file */
async function pixels(file) {
  const { canvas, context } = await draw(file, MAX_SIDE);
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  return { data, width, height };
}

// Removes the descriptions a JPEG file can carry, such as Exif, which can hold a place and a date: Safari adds one to what it writes.
// Only what is needed to draw the photo stays, colors included.
/** @param {ArrayBuffer} file */
export function withoutDescriptions(file) {
  const bytes = new Uint8Array(file);
  const kept = [bytes.subarray(0, 2)];
  let at = 2;
  // Each block: 0xFF, its kind, its size on two bytes. The image itself starts at 0xDA.
  while (bytes[at] === 0xFF && bytes[at + 1] !== 0xDA && at + 4 <= bytes.length) {
    const kind = bytes[at + 1];
    const end = at + 2 + bytes[at + 2] * 256 + bytes[at + 3];
    const described = kind === 0xFE || (kind >= 0xE1 && kind <= 0xEF && kind !== 0xE2); // 0xE2: colors
    if (!described) kept.push(bytes.subarray(at, end));
    at = end;
  }
  if (bytes[0] !== 0xFF || bytes[1] !== 0xD8 || bytes[at] !== 0xFF || bytes[at + 1] !== 0xDA) throw new AppError('photo');
  return new Blob([...kept, bytes.subarray(at)]).arrayBuffer();
}

// Safari cannot make a file of a canvas drawn by some graphics processors. A copy in memory works, but drawing everything there is much slower.
/** @param {HTMLCanvasElement} canvas */
function inMemory(canvas) {
  const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
  /** @type {CanvasRenderingContext2D} */ (copy.getContext('2d', { willReadFrequently: true })).drawImage(canvas, 0, 0);
  return copy;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {number} quality
 * @returns {Promise<Blob | null>}
 */
const jpeg = (canvas, quality) => new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', quality); });

// The photo to keep: smaller, and drawn again for the same reason.
/** @param {HTMLCanvasElement} canvas */
async function compress(canvas) {
  for (const quality of [0.8, 0.6, 0.4]) {
    const blob = await jpeg(canvas, quality) ?? await jpeg(inMemory(canvas), quality);
    if (blob && blob.size <= KEPT_SIZE) return withoutDescriptions(await blob.arrayBuffer());
  }
  throw new AppError('photo');
}

/**
 * @param {Blob} file
 * @param {PhotoArea} [area]
 */
export const reduce = async (file, area) => compress((await draw(file, KEPT_SIDE, area)).canvas);

// The label of a lying bottle, turned the way that gives the most text: upside down, the reader finds almost nothing.
/** @param {Pixels} image */
async function upright(image) {
  const one = turn(image), other = turn(turn(one));
  /** @type {{ image: Pixels, letters: number, lines: LabelLine[] | null }} */
  let best = { image, letters: 0, lines: null };
  for (const way of [one, other]) {
    const lines = await readPixels({ ...way, data: way.data.slice() }); // the reader takes the pixels away
    const letters = lines.reduce((sum, { text }) => sum + text.length, 0);
    if (letters > best.letters) best = { image: way, letters, lines };
  }
  return best;
}

// The label alone, unrolled, or null if it was not found. That of a lying bottle comes as it was photographed: "turn" gives it upright,
// with its text. It has to be read for that, which is long, and impossible without the reader.
/**
 * @param {Blob} file
 * @returns {Promise<FlatLabel | null>}
 */
export async function flatten(file) {
  const image = await pixels(file);
  const label = findLabel(image);
  if (!label) return null;
  const flat = unroll(image, label);
  const turned = async () => {
    const best = await upright(flat);
    return { photo: await saved(best.image), lines: best.lines };
  };
  return { photo: await saved(flat), area: areaOf(label, image.width, image.height), turn: label.lying ? turned : null };
}

// The same for a dark label, once the text of the whole photo tells where to look.
/**
 * @param {Blob} file
 * @param {LabelLine[]} lines
 */
export async function flattenDark(file, lines) {
  const image = await pixels(file), label = findDarkLabel(image, lines);
  return label && saved(unroll(image, label));
}

/** @param {Pixels} image */
function saved({ data, width, height }) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const copy = context.createImageData(width, height);
  copy.data.set(data);
  context.putImageData(copy, 0, 0);
  return compress(canvas);
}

// A kept photo, ready to show. The security policy allows no image coming from the memory of the page, but allows a canvas.
/** @param {ArrayBuffer} bytes */
export const picture = async (bytes) => (await draw(new Blob([bytes]), KEPT_SIDE)).canvas;

// A line can come without its place, but not with a wrong one.
/** @param {any} area */
const isArea = (area) => Array.isArray(area) && area.length === 4 && area.every((at) => typeof at === 'number' && at >= 0 && at <= 1) && area[0] < area[2] && area[1] < area[3];

// What comes out of the sandbox is checked like any input.
/** @param {any} answer */
export function checkLines(answer) {
  if (!Array.isArray(answer?.lines)) throw new AppError('scanner');
  return answer.lines.slice(0, 100)
    .filter((/** @type {any} */ line) => typeof line?.text === 'string' && Number.isFinite(line.size))
    .map((/** @type {any} */ { text, size, area }) => ({ text: text.slice(0, 200), size, ...(isArea(area) && { area: [...area] }) }));
}

/**
 * @param {Pixels} image
 * @returns {Promise<LabelLine[]>}
 */
async function readPixels(image) {
  const [reader, ...files] = await Promise.all([
    download('reader.js').then((data) => new TextDecoder().decode(data)), ...Object.values(FILES).map(verified)]);
  const input = Object.fromEntries(Object.keys(FILES).map((key, i) => [key, files[i]]));
  const text = (/** @type {string} */ key) => new TextDecoder().decode(input[key]);
  const message = { ...input, reader, engine: text('engine'), characters: text('characters'), image };

  const frame = document.createElement('iframe');
  // Never "allow-same-origin": the frame would be the app again. Offline, only the service worker can answer, which browsers do not
  // allow for a frame with this attribute: sw.js then gives the same sandbox with its answer.
  const seal = () => frame.setAttribute('sandbox', 'allow-scripts');
  // Checked once everything is there: a large download slows the answer down, and the connection can be lost meanwhile.
  if (!navigator.serviceWorker?.controller || await reachable()) seal();
  frame.setAttribute('allow', '');
  frame.hidden = true;
  frame.src = FRAME;
  /** @type {(event: MessageEvent) => void} */
  let listen = () => {};
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  try {
    return checkLines(await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new AppError('scannerOffline')), START);
      listen = ({ source, data, origin }) => {
        if (source !== frame.contentWindow || data !== 'ready') return;
        // A sandboxed frame has no origin. Without a sandbox, whatever the reason, nothing is sent.
        if (origin !== 'null') return void reject(new AppError('scanner'));
        seal(); // for any other page the frame would open
        clearTimeout(timer);
        timer = setTimeout(() => reject(new AppError('scanner')), READ);
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = (answer) => resolve(answer.data);
        frame.contentWindow?.postMessage(message, '*', [port2, input.wasm, input.detection, input.recognition, image.data.buffer]);
      };
      addEventListener('message', listen);
      document.body.append(frame);
    }));
  } finally {
    clearTimeout(timer);
    removeEventListener('message', listen);
    frame.remove(); // stops the reader and forgets the photo
  }
}

/** @param {Blob} file */
export const readPhoto = async (file) => readPixels(await pixels(file));
