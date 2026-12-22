// Reads the text of a photo. Runs in a worker inside the sandbox of frame.html: no network, no storage, no page.
// Two models are used: one finds the lines of text, the other reads each line.

/** @typedef {{ data: Uint8ClampedArray, width: number, height: number }} Pixels RGBA */
/** @typedef {{ x: number, y: number, cos: number, sin: number, width: number, height: number }} Box center, direction and size */

const DETECTION_SIDE = 960;
const LINE_HEIGHT = 48;
const MAX_LINES = 40;

// The color at a point, averaged over the area that one pixel of the result covers.
/**
 * @param {Pixels} image
 * @param {number} x
 * @param {number} y
 * @param {number} scale
 * @param {number} channel
 */
function sample({ data, width, height }, x, y, scale, channel) {
  const n = Math.max(1, Math.min(4, Math.round(scale)));
  let sum = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const px = Math.max(0, Math.min(width - 1.001, x + ((i + 0.5) / n - 0.5) * scale));
      const py = Math.max(0, Math.min(height - 1.001, y + ((j + 0.5) / n - 0.5) * scale));
      const left = Math.floor(px), top = Math.floor(py), dx = px - left, dy = py - top;
      const at = (top * width + left) * 4 + channel, right = left + 1 < width ? 4 : 0, below = top + 1 < height ? width * 4 : 0;
      sum += (data[at] * (1 - dx) + data[at + right] * dx) * (1 - dy) + (data[at + below] * (1 - dx) + data[at + below + right] * dx) * dy;
    }
  }
  return sum / (n * n);
}

// Straightens a part of the image into what a model expects: planes of blue, green and red.
/**
 * @param {Pixels} image
 * @param {Box} box
 * @param {number} width
 * @param {number} height
 * @param {number[]} mean
 * @param {number[]} deviation
 */
function extract(image, box, width, height, mean, deviation) {
  const values = new Float32Array(3 * width * height);
  const scaleX = box.width / width, scaleY = box.height / height, scale = Math.max(scaleX, scaleY);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5 - width / 2) * scaleX, v = (y + 0.5 - height / 2) * scaleY;
      const px = box.x + u * box.cos - v * box.sin - 0.5, py = box.y + u * box.sin + v * box.cos - 0.5;
      for (let c = 0; c < 3; c++) values[(c * height + y) * width + x] = (sample(image, px, py, scale, 2 - c) / 255 - mean[c]) / deviation[c];
    }
  }
  return values;
}

// The smallest rectangle around points, trying every angle: the lines of a bottle are seldom level.
/** @param {number[][]} points */
function rectangle(points) {
  const step = Math.ceil(points.length / 1500);
  let best = null;
  for (let angle = -45; angle < 45; angle++) {
    const cos = Math.cos(angle * Math.PI / 180), sin = Math.sin(angle * Math.PI / 180);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (let i = 0; i < points.length; i += step) {
      const [x, y] = points[i], u = x * cos + y * sin, v = y * cos - x * sin;
      left = Math.min(left, u); right = Math.max(right, u); top = Math.min(top, v); bottom = Math.max(bottom, v);
    }
    const width = right - left + 1, height = bottom - top + 1, u = (left + right) / 2, v = (top + bottom) / 2;
    if (!best || width * height < best.width * best.height) best = { x: u * cos - v * sin, y: u * sin + v * cos, cos, sin, width, height };
  }
  return /** @type {Box} */ (best);
}

// The lines found in the map of the first model, which gives for each point how likely it is to be text.
/**
 * @param {ArrayLike<number>} map
 * @param {number} width
 * @param {number} height
 * @returns {Box[]}
 */
export function findLines(map, width, height) {
  const seen = new Uint8Array(width * height);
  const boxes = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || map[start] < 0.3) continue;
    seen[start] = 1;
    const area = [start];
    let sum = 0;
    for (let i = 0; i < area.length; i++) {
      const at = area[i], x = at % width;
      sum += map[at];
      for (const next of [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width]) {
        if (next >= 0 && next < seen.length && !seen[next] && map[next] >= 0.3) { seen[next] = 1; area.push(next); }
      }
    }
    if (area.length < 40 || sum / area.length < 0.5) continue;
    const box = rectangle(area.map((at) => [at % width, Math.floor(at / width)]));
    if (box.height < 4 || box.width < box.height * 0.8) continue;
    // The model marks the heart of the letters only.
    const margin = box.width * box.height * 1.6 / (box.width + box.height);
    boxes.push({ ...box, width: box.width + margin, height: box.height + margin });
  }
  return boxes.sort((a, b) => b.width * b.height - a.width * a.height).slice(0, MAX_LINES).sort((a, b) => a.y - b.y);
}

// The second model gives, for each step along the line, a score for each character. The first one means "nothing new", and the one after the last is the space.
/**
 * @param {ArrayLike<number>} scores
 * @param {number} steps
 * @param {string[]} characters
 */
export function decode(scores, steps, characters) {
  const count = scores.length / steps;
  let text = '', last = 0, sum = 0, letters = 0;
  for (let step = 0; step < steps; step++) {
    let best = 0;
    for (let i = 1; i < count; i++) if (scores[step * count + i] > scores[step * count + best]) best = i;
    if (best && best !== last) { text += characters[best] || ' '; sum += scores[step * count + best]; letters++; }
    last = best;
  }
  return { text: text.trim(), confidence: letters ? sum / letters : 0 };
}

/** @param {{ engine: string, wasm: ArrayBuffer, detection: ArrayBuffer, recognition: ArrayBuffer, characters: string, image: Pixels }} input */
async function read({ engine, wasm, detection, recognition, characters, image }) {
  const ort = await import(engine);
  ort.env.wasm.numThreads = 1; // threads need headers that GitHub Pages does not send
  ort.env.wasm.wasmBinary = wasm;
  /** @type {(model: any, values: Float32Array, width: number, height: number) => Promise<{ data: Float32Array, dims: number[] }>} */
  const run = async (model, values, width, height) =>
    (await model.run({ [model.inputNames[0]]: new ort.Tensor('float32', values, [1, 3, height, width]) }))[model.outputNames[0]];

  const scale = DETECTION_SIDE / Math.max(image.width, image.height);
  const width = Math.max(32, Math.round(image.width * scale / 32) * 32), height = Math.max(32, Math.round(image.height * scale / 32) * 32);
  const whole = { x: image.width / 2, y: image.height / 2, cos: 1, sin: 0, width: image.width, height: image.height };
  const finder = await ort.InferenceSession.create(new Uint8Array(detection));
  const map = await run(finder, extract(image, whole, width, height, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]), width, height);
  await finder.release();

  const reader = await ort.InferenceSession.create(new Uint8Array(recognition));
  const names = characters.split('\n');
  const lines = [];
  for (const box of findLines(map.data, width, height)) {
    const line = { ...box, x: (box.x + 0.5) * image.width / width, y: (box.y + 0.5) * image.height / height, width: box.width * image.width / width, height: box.height * image.height / height };
    const length = Math.max(LINE_HEIGHT, Math.min(1600, Math.round(line.width / line.height * LINE_HEIGHT)));
    const scores = await run(reader, extract(image, line, length, LINE_HEIGHT, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]), length, LINE_HEIGHT);
    const { text, confidence } = decode(scores.data, scores.dims[1], names);
    if (text.length > 1 && confidence > 0.6) lines.push({ text, size: Math.round(line.height) });
  }
  return lines;
}

globalThis.onmessage = async (/** @type {MessageEvent} */ { data }) => {
  if (!data?.engine) return;
  try { postMessage({ lines: await read(data) }); } catch (error) { postMessage({ error: String(error) }); }
};
