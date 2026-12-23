// Finds the label on the photo of a bottle and unrolls it, as if it were flat. Only for a light label between the dark edges of a
// bottle: anything else is refused rather than guessed. See docs/technical.md.

const SIDE = 400; // the label is looked for in a small copy
const MAX_WIDTH = 1200;
const INSIDE = 0.98; // the very edge of the label is dark or blurred
/** How far around the bottle the edges of the label can be, as the sine of the angle. */
const REACHES = [0.985, 0.9, 0.8, 0.7, 0.6, 0.5];

/** @typedef {{ data: Uint8ClampedArray, width: number, height: number }} Pixels RGBA */
/** @typedef {(at: number) => number} Curve */
/** @typedef {{ left: Curve, right: Curve, top: Curve, bottom: Curve, reach: number }} Label left and right for each row, top and bottom from -1 to 1 across the label, in pixels of the photo */

// The lightness of a smaller copy, each point being the average of an area.
/**
 * @param {Pixels} image
 * @param {number} scale
 */
function lightness({ data, width, height }, scale) {
  const w = Math.max(1, Math.floor(width / scale)), h = Math.max(1, Math.floor(height / scale));
  const values = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0];
      let count = 0;
      for (let py = Math.floor(y * scale); py < Math.floor((y + 1) * scale); py++) {
        for (let px = Math.floor(x * scale); px < Math.floor((x + 1) * scale); px++, count++) for (let c = 0; c < 3; c++) sum[c] += data[(py * width + px) * 4 + c];
      }
      values[y * w + x] = Math.max(...sum) / count;
    }
  }
  return { values, w, h };
}

// The value that best separates the light from the dark (Otsu), and how far apart they are on average.
/** @param {number[]} values */
function threshold(values) {
  const counts = new Array(256).fill(0);
  for (const value of values) counts[value]++;
  const total = values.reduce((sum, value) => sum + value, 0);
  let below = 0, sum = 0, best = { score: 0, at: 128, contrast: 0 };
  for (let at = 0; at < 256; at++) {
    below += counts[at];
    sum += at * counts[at];
    if (!below || below === values.length) continue;
    const contrast = (total - sum) / (values.length - below) - sum / below, score = below * (values.length - below) * contrast ** 2;
    if (score > best.score) best = { score, at, contrast };
  }
  return best;
}

// The light area that covers the most of the middle of the photo.
/**
 * @param {Uint8Array} values
 * @param {number} w
 * @param {number} h
 * @param {number} limit
 */
function largest(values, w, h, limit) {
  const seen = new Uint8Array(w * h);
  /** @type {number[]} */
  let best = [];
  let most = 0;
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || values[start] <= limit) continue;
    seen[start] = 1;
    const area = [start];
    let middle = 0;
    for (let i = 0; i < area.length; i++) {
      const at = area[i], x = at % w;
      if (x >= w / 4 && x < w * 3 / 4) middle++;
      for (const next of [x > 0 ? at - 1 : -1, x < w - 1 ? at + 1 : -1, at - w, at + w]) {
        if (next >= 0 && next < seen.length && !seen[next] && values[next] > limit) { seen[next] = 1; area.push(next); }
      }
    }
    if (middle > most) [most, best] = [middle, area];
  }
  return best;
}

/**
 * @param {number[][]} rows
 * @param {number[]} values
 */
function solve(rows, values) {
  const m = rows.map((row, i) => [...row, values[i]]), n = m.length;
  for (let i = 0; i < n; i++) {
    const pivot = m.slice(i).reduce((best, row, k) => (Math.abs(row[i]) > Math.abs(m[best][i]) ? k + i : best), i);
    [m[i], m[pivot]] = [m[pivot], m[i]];
    for (let k = 0; k < n; k++) if (k !== i) { const f = m[k][i] / m[i][i]; m[k] = m[k].map((value, j) => value - f * m[i][j]); }
  }
  return m.map((row, i) => row[n] / row[i]);
}

// The curve through most of the points: a medal, a reflection or a drawing can hide the edge of the label elsewhere.
/**
 * @param {[number, number][]} points
 * @param {(at: number) => number[]} terms
 * @returns {{ curve: Curve, error: number }}
 */
function fit(points, terms) {
  let used = points;
  /** @type {Curve} */
  let curve = () => 0;
  for (let turn = 0; turn < 8; turn++) {
    const lines = used.map(([at]) => terms(at)), n = lines[0].length, range = Array.from({ length: n }, (_, i) => i);
    const factors = solve(range.map((i) => range.map((j) => lines.reduce((sum, line) => sum + line[i] * line[j], 0) + (i === j ? 1e-6 : 0))),
      range.map((i) => lines.reduce((sum, line, p) => sum + line[i] * used[p][1], 0)));
    curve = (at) => terms(at).reduce((sum, term, i) => sum + term * factors[i], 0);
    const { length } = points;
    used = points.map((point) => ({ point, gap: Math.abs(curve(point[0]) - point[1]) })).sort((a, b) => a.gap - b.gap).slice(0, Math.ceil(length * 0.6)).map(({ point }) => point);
  }
  return { curve, error: used.reduce((sum, [at, value]) => sum + Math.abs(curve(at) - value), 0) / used.length };
}

/**
 * @param {Pixels} image
 * @returns {Label | null}
 */
export function findLabel(image) {
  const scale = Math.max(1, Math.max(image.width, image.height) / SIDE);
  const { values, w, h } = lightness(image, scale);
  const { at: limit, contrast } = threshold([...values].filter((_, i) => i % w >= w / 4 && i % w < w * 3 / 4));
  if (contrast < 50) return null;
  const area = largest(values, w, h, limit);
  if (area.length < w * h * 0.05) return null;

  /** @type {Map<number, [number, number]>} */
  const rows = new Map();
  /** @type {Map<number, [number, number]>} */
  const columns = new Map();
  for (const at of area) {
    for (const [map, key, value] of /** @type {const} */ ([[rows, Math.floor(at / w), at % w], [columns, at % w, Math.floor(at / w)]])) {
      const ends = map.get(key);
      if (ends) { ends[0] = Math.min(ends[0], value); ends[1] = Math.max(ends[1], value); } else map.set(key, [value, value]);
    }
  }
  // The sides, from the rows as wide as the label: neither its rounded top and bottom, nor a light reflection below.
  const widths = [...rows.values()].map(([from, to]) => to - from).sort((a, b) => a - b);
  const wide = [...rows].filter(([, [from, to]]) => to - from > widths[Math.floor(widths.length * 0.7)] * 0.85).sort(([a], [b]) => a - b);
  const body = wide.slice(Math.floor(wide.length * 0.1), Math.ceil(wide.length * 0.9));
  if (body.length < 20) return null;
  const side = (/** @type {0 | 1} */ i) => fit(body.map(([y, ends]) => [y, ends[i] + i]), (y) => [1, y]);
  const [left, right] = [side(0), side(1)];
  const middle = body[Math.floor(body.length / 2)][0], width = right.curve(middle) - left.curve(middle);
  // Cut by the photo, or on a light background: where the label ends is unknown.
  if (body.some(([y]) => left.curve(y) < 1 || right.curve(y) > w - 1) || width < w * 0.2) return null;

  const across = (/** @type {number} */ x, /** @type {number} */ y) => (2 * (x + 0.5) - left.curve(y) - right.curve(y)) / (right.curve(y) - left.curve(y));
  /** @type {(i: 0 | 1) => [number, number][]} */
  const edge = (i) => [...columns].map(([x, ends]) => {
    // Between the last light point and the dark one after it, where the lightness crosses the limit.
    const y = ends[i], next = y + 2 * i - 1, light = values[y * w + x], dark = next < 0 || next >= h ? 0 : values[next * w + x];
    return /** @type {[number, number]} */ ([across(x, y), y + 0.5 + (2 * i - 1) * (light - limit) / (light - dark)]);
  }).filter(([s]) => Math.abs(s) < 0.95);
  const [above, below] = [edge(0), edge(1)];
  if (above.length < 20) return null;
  // The edges of a label that goes far around the bottle drop faster at the ends.
  const tries = REACHES.map((reach) => {
    const terms = (/** @type {number} */ s) => [1, s, Math.sqrt(Math.max(0, 1 - (reach * s) ** 2))];
    const [top, bottom] = [fit(above, terms), fit(below, terms)];
    return { reach, top, bottom, error: top.error + bottom.error };
  });
  const { top, bottom, reach } = tries.reduce((a, b) => (b.error < a.error ? b : a));
  if (Math.max(left.error, right.error, top.error, bottom.error) > 1.5) return null;
  const heights = [-0.9, 0, 0.9].map((s) => bottom.curve(s) - top.curve(s));
  if (Math.min(...heights) < width * 0.25 || Math.max(...heights) > Math.min(...heights) * 1.3) return null;

  const enlarged = (/** @type {Curve} */ curve, by = 1) => (/** @type {number} */ at) => curve(at / by) * scale;
  return { left: enlarged(left.curve, scale), right: enlarged(right.curve, scale), top: enlarged(top.curve), bottom: enlarged(bottom.curve), reach };
}

/**
 * @param {Pixels} image
 * @param {Label} label
 * @returns {Pixels}
 */
export function unroll(image, { left, right, top, bottom, reach }) {
  const center = (top(0) + bottom(0)) / 2, half = (right(center) - left(center)) / 2, angle = Math.asin(reach) * INSIDE;
  const wide = 2 * angle * half / reach, tall = (bottom(0) - top(0)) * INSIDE, shrink = Math.min(1, MAX_WIDTH / Math.max(wide, tall));
  const width = Math.round(wide * shrink), height = Math.round(tall * shrink);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let x = 0; x < width; x++) {
    const s = Math.sin(((x + 0.5) / width * 2 - 1) * angle) / reach, from = top(s), to = bottom(s);
    for (let y = 0; y < height; y++) {
      const sy = (from + to) / 2 + (to - from) * ((y + 0.5) / height - 0.5) * INSIDE, l = left(sy), r = right(sy);
      const px = Math.max(0, Math.min(image.width - 1.001, (l + r) / 2 + s * (r - l) / 2 - 0.5)), py = Math.max(0, Math.min(image.height - 1.001, sy - 0.5));
      const x0 = Math.floor(px), y0 = Math.floor(py), dx = px - x0, dy = py - y0, at = (y0 * image.width + x0) * 4, row = image.width * 4;
      for (let c = 0; c < 4; c++) {
        data[(y * width + x) * 4 + c] = (image.data[at + c] * (1 - dx) + image.data[at + 4 + c] * dx) * (1 - dy)
          + (image.data[at + row + c] * (1 - dx) + image.data[at + row + 4 + c] * dx) * dy;
      }
    }
  }
  return { data, width, height };
}
