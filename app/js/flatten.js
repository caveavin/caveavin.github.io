// Finds the label on the photo of a bottle and unrolls it, as if it were flat. Only for a label with clear edges:
// anything else is refused rather than guessed. See docs/labels.md.

const SIDE = 400; // the label is looked for in a small copy
const MAX_WIDTH = 1200;
const INSIDE = 0.98; // the very edge of the label is dark or blurred
const SHARP = 15; // the least difference of lightness along each edge, out of 255
const CLEAR = 35; // enough for an edge, even next to another light thing
/** How far around the bottle the edges of the label can be, as the sine of the angle. */
const REACHES = [0.985, 0.9, 0.8, 0.7, 0.6, 0.5];

/** @typedef {{ data: Uint8ClampedArray, width: number, height: number }} Pixels RGBA */
/** @typedef {(at: number) => number} Curve */
/** @typedef {{ left: Curve, right: Curve, top: Curve, bottom: Curve, reach: number, lying: boolean }} Label left and right for each row, top and bottom from -1 to 1 across the label, in pixels of the photo. For a lying bottle, rows and columns are swapped */

// Three views of a smaller copy, each point being the average of an area: the lightness, the whiteness, which is lower for skin,
// wood or gold than for paper, and the color, for a red label on dark glass.
/**
 * @param {Pixels} image
 * @param {number} scale
 */
function views({ data, width, height }, scale) {
  const w = Math.max(1, Math.floor(width / scale)), h = Math.max(1, Math.floor(height / scale));
  const light = new Uint8Array(w * h), white = new Uint8Array(w * h), color = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0];
      let count = 0;
      for (let py = Math.floor(y * scale); py < Math.floor((y + 1) * scale); py++) {
        for (let px = Math.floor(x * scale); px < Math.floor((x + 1) * scale); px++, count++) for (let c = 0; c < 3; c++) sum[c] += data[(py * width + px) * 4 + c];
      }
      light[y * w + x] = Math.max(...sum) / count;
      white[y * w + x] = Math.min(...sum) / count;
      color[y * w + x] = light[y * w + x] - white[y * w + x];
    }
  }
  return { maps: [light, white, color], w, h };
}

// The large light areas of the photo, with the first and last point of each row and column.
/**
 * @param {Uint8Array} values
 * @param {number} w
 * @param {number} h
 * @param {number} limit
 * @param {Int32Array} queue as large as the photo, reused: this runs dozens of times
 */
function areas(values, w, h, limit, queue) {
  const seen = new Uint8Array(w * h);
  const found = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || values[start] <= limit) continue;
    seen[start] = 1;
    queue[0] = start;
    let size = 1;
    const reach = (/** @type {number} */ next) => { if (!seen[next] && values[next] > limit) { seen[next] = 1; queue[size++] = next; } };
    for (let i = 0; i < size; i++) {
      const at = queue[i], x = at % w;
      if (x > 0) reach(at - 1);
      if (x < w - 1) reach(at + 1);
      if (at >= w) reach(at - w);
      if (at + w < seen.length) reach(at + w);
    }
    if (size <= w * h * 0.03) continue;
    const rows = { from: new Int32Array(h).fill(w), to: new Int32Array(h).fill(-1) }, columns = { from: new Int32Array(w).fill(h), to: new Int32Array(w).fill(-1) };
    let across = 0, down = 0;
    for (let i = 0; i < size; i++) {
      const x = queue[i] % w, y = (queue[i] - x) / w;
      if (x >= w / 4 && x < w * 3 / 4) across++;
      if (y >= h / 4 && y < h * 3 / 4) down++;
      if (x < rows.from[y]) rows.from[y] = x;
      if (x > rows.to[y]) rows.to[y] = x;
      if (y < columns.from[x]) columns.from[x] = y;
      if (y > columns.to[x]) columns.to[x] = y;
    }
    found.push({ across, down, rows: ends(rows), columns: ends(columns) });
  }
  return found;
}

/** @typedef {[number, [number, number]][]} Ends the number of a row or column, and its first and last point */
/**
 * @param {{ from: Int32Array, to: Int32Array }} lines
 * @returns {Ends}
 */
const ends = ({ from, to }) => Array.from(from, (first, i) => /** @type {Ends[0]} */ ([i, [first, to[i]]])).filter(([, [, last]]) => last >= 0);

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
 * @returns {{ curve: Curve, error: number, share: number }} "share" is the part of the points that are on the curve
 */
function fit(points, terms) {
  const lines = points.map(([at]) => terms(at)), n = lines[0].length, kept = Math.ceil(points.length * 0.6);
  const gaps = new Float64Array(points.length);
  let used = points.map((_, i) => i);
  /** @type {number[]} */
  let factors = [];
  for (let round = 0; round < 8; round++) {
    // Least squares.
    const sums = lines[0].map((_, i) => lines[0].map((term, j) => (i === j ? 1e-6 : 0))), values = new Array(n).fill(0);
    for (const p of used) {
      for (let i = 0; i < n; i++) {
        values[i] += lines[p][i] * points[p][1];
        for (let j = 0; j < n; j++) sums[i][j] += lines[p][i] * lines[p][j];
      }
    }
    factors = solve(sums, values);
    for (let p = 0; p < points.length; p++) {
      let value = 0;
      for (let i = 0; i < n; i++) value += lines[p][i] * factors[i];
      gaps[p] = Math.abs(value - points[p][1]);
    }
    used = points.map((_, i) => i).sort((a, b) => gaps[a] - gaps[b]).slice(0, kept);
  }
  const curve = (/** @type {number} */ at) => terms(at).reduce((sum, term, i) => sum + term * factors[i], 0);
  return { curve, error: used.reduce((sum, p) => sum + gaps[p], 0) / used.length, share: gaps.filter((gap) => gap < 1.5).length / points.length };
}

// How much an area looks like a label, and its edges in the small copy. Null if it does not.
/**
 * @param {Ends} rows
 * @param {Ends} columns
 * @param {Uint8Array} values
 * @param {number} w
 * @param {number} h
 * @param {number} limit
 * @param {number} least the part of each edge that has to be found
 */
function measure(rows, columns, values, w, h, limit, least) {
  // The sides, from the rows as wide as the label: neither its rounded top and bottom, nor a light reflection below.
  const widths = rows.map(([, [from, to]]) => to - from).sort((a, b) => a - b);
  const wide = rows.filter(([, [from, to]]) => to - from > widths[Math.floor(widths.length * 0.7)] * 0.85);
  const body = wide.slice(Math.floor(wide.length * 0.1), Math.ceil(wide.length * 0.9));
  if (body.length < 20) return null;
  const side = (/** @type {0 | 1} */ i) => fit(body.map(([y, points]) => [y, points[i] + i]), (y) => [1, y]);
  const [left, right] = [side(0), side(1)];
  const middle = body[Math.floor(body.length / 2)][0], width = right.curve(middle) - left.curve(middle);
  if (Math.min(left.share, right.share) < least) return null;
  // Cut by the photo, or on a light background: where the label ends is unknown.
  if (body.some(([y]) => left.curve(y) < 1 || right.curve(y) > w - 1) || width < w * 0.2) return null;

  const across = (/** @type {number} */ x, /** @type {number} */ y) => (2 * (x + 0.5) - left.curve(y) - right.curve(y)) / (right.curve(y) - left.curve(y));
  /** @type {(i: 0 | 1) => [number, number][]} */
  const edge = (i) => columns.map(([x, points]) => {
    // Between the last light point and the dark one after it, where the lightness crosses the limit.
    const y = points[i], next = y + 2 * i - 1, light = values[y * w + x], dark = next < 0 || next >= h ? 0 : values[next * w + x];
    return /** @type {[number, number]} */ ([across(x, y), y + 0.5 + (2 * i - 1) * (light - limit) / (light - dark)]);
  }).filter(([s]) => Math.abs(s) < 0.95);
  const [above, below] = [edge(0), edge(1)];
  if (above.length < 20) return null;
  const arcs = (/** @type {number} */ reach) => {
    const terms = (/** @type {number} */ s) => [1, s, Math.sqrt(Math.max(0, 1 - (reach * s) ** 2))];
    const [top, bottom] = [fit(above, terms), fit(below, terms)];
    return { reach, top, bottom, error: top.error + bottom.error };
  };
  const { top, bottom } = arcs(REACHES[0]);
  const shares = [left, right, top, bottom].map(({ share }) => share);
  if (Math.min(...shares) < least) return null;
  const heights = [-0.9, 0, 0.9].map((s) => bottom.curve(s) - top.curve(s));
  if (Math.min(...heights) < width * 0.25 || Math.max(...heights) > Math.min(...heights) * 1.3) return null;
  // The edge of a label is sharp, all along. That of a reflection or of a shadow is not.
  /** @type {(x: number, y: number) => number} */
  const at = (x, y) => values[Math.max(0, Math.min(h - 1, Math.floor(y))) * w + Math.max(0, Math.min(w - 1, Math.floor(x)))];
  /** @type {(points: [number, number, number, number][]) => number} */
  const sharpness = (points) => {
    const steps = points.map(([x, y, dx, dy]) => at(x + 2 * dx, y + 2 * dy) - at(x - 2 * dx, y - 2 * dy)).sort((a, b) => a - b);
    return steps[Math.floor(steps.length / 4)];
  };
  const ys = body.map(([y]) => y + 0.5), ss = Array.from({ length: 41 }, (_, i) => (i - 20) / 22);
  const xOf = (/** @type {number} */ s, /** @type {number} */ y) => (left.curve(y) + right.curve(y)) / 2 + s * (right.curve(y) - left.curve(y)) / 2;
  /** @type {[number, number, number, number][][]} the points of each edge, and the way to the inside */
  const edges = [ys.map((y) => [left.curve(y), y, 1, 0]), ys.map((y) => [right.curve(y), y, -1, 0]),
    ss.map((s) => [xOf(s, top.curve(s)), top.curve(s), 0, 1]), ss.map((s) => [xOf(s, bottom.curve(s)), bottom.curve(s), 0, -1])];
  const sharp = edges.map(sharpness);
  if (Math.min(...sharp) < SHARP) return null;
  // Beyond the edge is something else than paper: around a reflection, it is only a bit darker.
  const beyond = (/** @type {[number, number, number, number][]} */ points) => {
    const parts = points.map(([x, y, dx, dy]) => at(x - 5 * dx, y - 5 * dy) / Math.max(1, at(x + 5 * dx, y + 5 * dy))).sort((a, b) => a - b);
    return parts[Math.floor(parts.length / 2)];
  };
  if (edges.some((points, i) => sharp[i] < CLEAR && beyond(points) > 0.5)) return null;
  // The largest shape, among those that fit as well: a label can be made of several light parts.
  return { left, right, arcs, score: shares.reduce((sum, share) => sum + share, 0) + 3 * (width * heights[1]) / (w * h) };
}

/**
 * @param {Pixels} image
 * @returns {Label | null}
 */
export function findLabel(image) {
  const scale = Math.max(1, Math.max(image.width, image.height) / SIDE);
  const { maps, w, h } = views(image, scale);
  // The right limit between the label and what surrounds it depends on the photo: the one that gives the best shape is kept.
  // A bottle can stand or lie: the sides of its label are straight, and the two other edges are arcs.
  let best = null;
  const queue = new Int32Array(w * h);
  /** @type {number[]} */
  const limits = [];
  for (let limit = 225; limit >= 30; limit /= 1.12) limits.push(limit); // smaller steps in the dark
  const all = maps.map((map) => {
    const used = new Set(map);
    /** @type {ReturnType<typeof areas>} */
    let last = [];
    // Without any point between two limits, the areas are the same.
    return limits.map((limit, i) => {
      if (!i || [...used].some((value) => value > limit && value <= limits[i - 1])) last = areas(map, w, h, limit, queue);
      return last;
    });
  });
  for (const lying of [false, true]) {
    const [across, down] = lying ? [h, w] : [w, h], middle = lying ? 'down' : 'across';
    for (const [m, map] of maps.entries()) {
      const values = lying ? map.map((_, i) => map[(i % h) * w + Math.floor(i / h)]) : map;
      for (const [l, limit] of limits.entries()) {
        // Those that cover the most of the middle of the photo.
        for (const { rows, columns } of all[m][l].filter((area) => area[middle]).sort((a, b) => b[middle] - a[middle]).slice(0, 2)) {
          const found = measure(lying ? columns : rows, lying ? rows : columns, values, across, down, limit, lying ? 0.7 : 0.5);
          if (found && found.score > (best?.score ?? 0) + 0.1) best = { ...found, lying };
        }
      }
    }
  }
  if (!best) return null;
  // The edges of a label that goes far around the bottle drop faster at the ends.
  const [widest, ...others] = REACHES.map(best.arcs), closest = others.reduce((a, b) => (b.error < a.error ? b : a));
  // Seen straight on, the edges are almost flat and tell nothing: most labels go as far as the eye can see.
  const { reach, top, bottom } = closest.error < widest.error * 0.8 ? closest : widest;
  const enlarged = (/** @type {Curve} */ curve, by = 1) => (/** @type {number} */ at) => curve(at / by) * scale;
  return { left: enlarged(best.left.curve, scale), right: enlarged(best.right.curve, scale), top: enlarged(top.curve), bottom: enlarged(bottom.curve), reach, lying: best.lying };
}

// Where the label is on the photo.
/**
 * @param {Label} label
 * @param {number} width of the photo
 * @param {number} height
 * @returns {PhotoArea}
 */
export function areaOf({ left, right, top, bottom, lying }, width, height) {
  const ys = [-1, 0, 1].flatMap((s) => [top(s), bottom(s)]), from = Math.min(...ys), to = Math.max(...ys);
  const xs = [from, to].flatMap((y) => [left(y), right(y)]);
  const [across, down] = lying ? [height, width] : [width, height];
  const [l, t, r, b] = [Math.min(...xs) / across, from / down, Math.max(...xs) / across, to / down];
  return lying ? [t, l, b, r] : [l, t, r, b];
}

/** @param {{ text: string }[]} lines */
const letters = (lines) => lines.reduce((sum, { text }) => sum + (text.match(/[\p{L}\p{N}]/gu) ?? []).length, 0);
/** @param {LabelLine[]} lines */
const placed = (lines) => lines.flatMap(({ text, area }) => (area ? [{ text, area }] : []));

const ENOUGH = 20; // letters: with fewer, a label without readable text would be left out for a few words found elsewhere

// Whether the label that was found holds the text of the photo. Otherwise, it is only the barcode or a sticker of a dark label.
/**
 * @param {LabelLine[]} lines read on the whole photo
 * @param {PhotoArea} found
 */
export function holdsText(lines, [left, top, right, bottom]) {
  const all = placed(lines);
  const held = all.filter(({ area: [l, t, r, b] }) => (l + r) / 2 > left && (l + r) / 2 < right && (t + b) / 2 > top && (t + b) / 2 < bottom);
  return letters(all) < ENOUGH || letters(held) >= letters(all) / 2;
}

const LINES = 6; // fewer do not tell where the label ends: a drawing or a name can be far from them
const LETTERS = 60;
const APART = 0.12; // of the height of the photo, between two groups of lines
const MARGIN = [0.05, 0.03];

// The part of the photo that holds the text, when the label itself was not found: black paper hardly differs from dark glass.
// Null if there is too little text.
/**
 * @param {LabelLine[]} lines read on the whole photo
 * @returns {PhotoArea | null}
 */
export function textArea(lines) {
  /** @type {ReturnType<typeof placed>[]} */
  const groups = [];
  let end = 0;
  for (const line of placed(lines).sort((a, b) => a.area[1] - b.area[1])) {
    if (groups.length && line.area[1] - end < APART) groups[groups.length - 1].push(line);
    else groups.push([line]);
    end = Math.max(end, line.area[3]);
  }
  const text = groups.sort((a, b) => letters(b) - letters(a))[0] ?? [];
  if (text.length < LINES || letters(text) < LETTERS) return null;
  const edge = (/** @type {0 | 1 | 2 | 3} */ i) => text.map(({ area }) => area[i]), [x, y] = MARGIN;
  return [Math.max(0, Math.min(...edge(0)) - x), Math.max(0, Math.min(...edge(1)) - y), Math.min(1, Math.max(...edge(2)) + x), Math.min(1, Math.max(...edge(3)) + y)];
}

/** @param {Pixels} image */
function swap({ data, width, height }) {
  const from = new Uint32Array(data.buffer, data.byteOffset, width * height), to = new Uint32Array(from.length);
  for (let i = 0; i < from.length; i++) to[(i % width) * height + Math.floor(i / width)] = from[i];
  return { data: new Uint8ClampedArray(to.buffer), width: height, height: width };
}

// A quarter of a turn, clockwise.
/** @param {Pixels} image */
export function turn(image) {
  const { data, width, height } = swap(image), all = new Uint32Array(data.buffer);
  for (let y = 0; y < height; y++) all.subarray(y * width, (y + 1) * width).reverse();
  return { data, width, height };
}

// How much of its height a label shows, from 0 to 1: the rounder its edges look, the more it is seen from above or below.
/** @param {Label} label */
function flattening({ left, right, top, bottom, reach }) {
  const [round, end] = [1 - Math.sqrt(1 - (reach * 0.9) ** 2), 0.9];
  const [above, below] = [top, bottom].map((edge) => (edge(0) - (edge(end) + edge(-end)) / 2) / round * 2 * reach / (right(edge(0)) - left(edge(0))));
  return Math.sqrt(1 - Math.min(0.5, Math.abs(above + below) / 2) ** 2);
}

// A lying bottle stays so: which way to turn it is not known here.
/**
 * @param {Pixels} image
 * @param {Label} label
 * @returns {Pixels}
 */
export function unroll(image, label) {
  if (label.lying) return swap(unroll(swap(image), { ...label, lying: false }));
  const { left, right, top, bottom, reach } = label;
  const center = (top(0) + bottom(0)) / 2, half = (right(center) - left(center)) / 2, angle = Math.asin(reach) * INSIDE;
  const wide = 2 * angle * half / reach, tall = (bottom(0) - top(0)) * INSIDE / flattening(label), shrink = Math.min(1, MAX_WIDTH / Math.max(wide, tall));
  const width = Math.round(wide * shrink), height = Math.round(tall * shrink);
  // Seen from above or below, the far end of the label looks narrower, and shorter in the same way.
  const nearer = (right(top(0)) - left(top(0))) / (right(bottom(0)) - left(bottom(0)));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let x = 0; x < width; x++) {
    const s = Math.sin(((x + 0.5) / width * 2 - 1) * angle) / reach, from = top(s), to = bottom(s);
    for (let y = 0; y < height; y++) {
      const down = ((y + 0.5) / height - 0.5) * INSIDE + 0.5;
      const sy = from + (to - from) * down * nearer / (1 - down + down * nearer), l = left(sy), r = right(sy);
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
