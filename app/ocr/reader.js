// Reads the text of a photo. Runs in a worker inside the sandbox of frame.html: no network, no storage, no page.
// Two models are used: one finds the lines of text, the other reads each line.

/** @typedef {{ data: Uint8ClampedArray, width: number, height: number }} Pixels RGBA */
/** @typedef {{ x: number, y: number, cos: number, sin: number, width: number, height: number, bend: number }} Box center, direction, size and curve: at a distance u from the center, the line is bend × u² lower */

const DETECTION_SIDE = 960;
const LINE_HEIGHT = 48;
const STRETCH = 1.5; // narrow capitals are too close to each other for the second model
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
      const u = (x + 0.5 - width / 2) * scaleX, v = (y + 0.5 - height / 2) * scaleY + box.bend * u * u;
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
    if (!best || width * height < best.width * best.height) best = { x: u * cos - v * sin, y: u * sin + v * cos, cos, sin, width, height, bend: 0 };
  }
  return /** @type {Box} */ (best);
}

// The text goes around the bottle: seen from above or below, a line is an arc. The rectangle is bent to follow the points.
/**
 * @param {number[][]} points
 * @returns {Box}
 */
function follow(points) {
  let box = rectangle(points);
  // Short words are straight, and too few points tell nothing.
  if (box.width < box.height * 2 || box.width < 24) return box;
  for (let turn = 0; turn < 2; turn++) {
    const { x, y, cos, sin } = box;
    /** @type {Map<number, [number, number]>} top and bottom of each column */
    const columns = new Map();
    for (const [px, py] of points) {
      const u = Math.round((px - x) * cos + (py - y) * sin), v = (py - y) * cos - (px - x) * sin;
      const column = columns.get(u);
      if (column) { column[0] = Math.min(column[0], v); column[1] = Math.max(column[1], v); } else columns.set(u, [v, v]);
    }
    // A drawing that touches the letters makes some columns much taller: they are left out.
    const heights = [...columns.values()].map(([top, bottom]) => bottom - top + 1).sort((p, q) => p - q);
    const usual = heights[Math.floor(heights.length / 2)] * 1.5;
    const kept = [...columns].filter(([, [top, bottom]]) => bottom - top + 1 <= usual);
    // Least squares: middle = a + b × u + c × u².
    let [n, u1, u2, u3, u4, m0, m1, m2] = [0, 0, 0, 0, 0, 0, 0, 0];
    for (const [u, [top, bottom]] of kept) {
      const m = (top + bottom) / 2, uu = u * u;
      n++; u1 += u; u2 += uu; u3 += uu * u; u4 += uu * uu; m0 += m; m1 += m * u; m2 += m * uu;
    }
    /** @param {number[]} k */
    const det = ([a, b, c, d, e, f, g, h, i]) => a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    const whole = det([n, u1, u2, u1, u2, u3, u2, u3, u4]);
    if (Math.abs(whole) < 1e-6) return box;
    const a = det([m0, u1, u2, m1, u2, u3, m2, u3, u4]) / whole, b = det([n, m0, u2, u1, m1, u3, u2, m2, u4]) / whole, c = det([n, u1, m0, u1, u2, m1, u2, u3, m2]) / whole;
    const us = [...columns.keys()], left = Math.min(...us), right = Math.max(...us), middle = (left + right) / 2;
    // The new center is on the curve, and the new direction is its slope there.
    const v = a + b * middle + c * middle * middle, slope = Math.atan(b + 2 * c * middle) + Math.atan2(sin, cos);
    box = { x: x + middle * cos - v * sin, y: y + middle * sin + v * cos, cos: Math.cos(slope), sin: Math.sin(slope),
      width: right - left + 1, height: heights[Math.floor(kept.length * 0.9)], bend: c };
  }
  return box;
}

// The model marks the heart of the letters only.
/** @param {Box} box */
function widen(box) {
  const margin = box.width * box.height * 1.6 / (box.width + box.height);
  return { ...box, width: box.width + margin, height: box.height + margin };
}

// Whether "b" continues the line "a" on its right: about the same size, close, and where the curve of each leads to the other.
/**
 * @param {Box} a
 * @param {Box} b
 */
function continues(a, b) {
  const size = Math.min(a.height, b.height);
  if (Math.max(a.height, b.height) > size * 1.5) return false;
  /** @type {(box: Box, side: number) => { x: number, y: number, angle: number }} */
  const end = ({ x, y, cos, sin, width, bend }, side) => {
    const u = side * width / 2, v = bend * u * u;
    return { x: x + u * cos - v * sin, y: y + u * sin + v * cos, angle: Math.atan2(sin, cos) + Math.atan(2 * bend * u) };
  };
  const from = end(a, 1), to = end(b, -1), angle = (from.angle + to.angle) / 2;
  const along = (to.x - from.x) * Math.cos(angle) + (to.y - from.y) * Math.sin(angle), across = (to.y - from.y) * Math.cos(angle) - (to.x - from.x) * Math.sin(angle);
  return Math.abs(from.angle - to.angle) < 0.35 && along > -size && along < size * 0.8 && Math.abs(across) < size * 0.3;
}

// Bottles are often side by side: the edge of the photo cuts the label of the next one. A line of the photographed label can be cut
// too, but it is not near the edge as a whole.
/**
 * @param {Box[]} boxes
 * @param {number} width of the photo
 */
function withoutNeighbors(boxes, width) {
  const own = boxes.filter((box) => {
    const half = (box.width * box.cos + box.height * Math.abs(box.sin)) / 2;
    return (box.x > width / 4 || box.x - half > 0) && (box.x < width * 3 / 4 || box.x + half < width - 1);
  });
  return own.length ? own : boxes;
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
  /** @type {{ points: number[][], box: Box }[]} */
  const words = [];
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
    const points = area.map((at) => [at % width, Math.floor(at / width)]);
    const box = follow(points);
    if (box.height < 4 || box.width < box.height * 0.8) continue;
    words.push({ points, box: widen(box) });
  }
  // The model often cuts a line between two words.
  for (let i = 0; i < words.length; i++) {
    const next = words.findIndex((word, j) => j !== i && continues(words[i].box, word.box));
    if (next < 0) continue;
    const points = [...words[i].points, ...words[next].points];
    words[i] = { points, box: widen(follow(points)) };
    words.splice(next, 1);
    i = -1;
  }
  const boxes = withoutNeighbors(words.map(({ box }) => box), width).sort((a, b) => b.width * b.height - a.width * a.height).slice(0, MAX_LINES).sort((a, b) => a.y - b.y);
  // From top to bottom, and from left to right at the same height.
  /** @type {Box[][]} */
  const rows = [];
  for (const box of boxes) {
    const row = rows.at(-1);
    if (row && box.y - row[0].y < 0.4 * Math.min(box.height, row[0].height)) row.push(box);
    else rows.push([box]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
}

// Where a line is on the photo, bent as it is: left, top, right and bottom, from 0 to 1.
/**
 * @param {Box} box
 * @param {number} width of the photo
 * @param {number} height
 * @returns {[number, number, number, number]}
 */
export function areaOf(box, width, height) {
  const xs = [], ys = [];
  for (const side of [-0.5, 0, 0.5]) {
    const u = side * box.width;
    for (const v of [box.bend * u * u - box.height / 2, box.bend * u * u + box.height / 2]) {
      xs.push((box.x + u * box.cos - v * box.sin) / width);
      ys.push((box.y + u * box.sin + v * box.cos) / height);
    }
  }
  const inside = (/** @type {number} */ value) => Math.max(0, Math.min(1, value));
  return [inside(Math.min(...xs)), inside(Math.min(...ys)), inside(Math.max(...xs)), inside(Math.max(...ys))];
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
  const whole = { x: image.width / 2, y: image.height / 2, cos: 1, sin: 0, width: image.width, height: image.height, bend: 0 };
  const finder = await ort.InferenceSession.create(new Uint8Array(detection));
  const map = await run(finder, extract(image, whole, width, height, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]), width, height);
  await finder.release();

  const reader = await ort.InferenceSession.create(new Uint8Array(recognition));
  const names = characters.split('\n');
  const lines = [];
  for (const box of findLines(map.data, width, height)) {
    const line = { ...box, x: (box.x + 0.5) * image.width / width, y: (box.y + 0.5) * image.height / height, width: box.width * image.width / width, height: box.height * image.height / height, bend: box.bend * width / image.width };
    const length = Math.max(LINE_HEIGHT, Math.min(1600, Math.round(line.width / line.height * LINE_HEIGHT * STRETCH)));
    const scores = await run(reader, extract(image, line, length, LINE_HEIGHT, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]), length, LINE_HEIGHT);
    const { text, confidence } = decode(scores.data, scores.dims[1], names);
    if (text.length > 1 && confidence > 0.6) lines.push({ text, size: Math.round(line.height), area: areaOf(line, image.width, image.height) });
  }
  return lines;
}

globalThis.onmessage = async (/** @type {MessageEvent} */ { data }) => {
  if (!data?.engine) return;
  try { postMessage({ lines: await read(data) }); } catch (error) { postMessage({ error: String(error) }); }
};
