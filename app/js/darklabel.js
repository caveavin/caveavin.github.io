// Finds a dark label, which hardly differs from the glass, from where its text is. See docs/labels.md.

import { distance, words } from './text.js';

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

const APART = 0.12; // of the height of the photo, between two groups of lines

// The lines of the label: the group with the most letters. Others can be on the neck, the table or another bottle.
/** @param {LabelLine[]} lines */
function mainText(lines) {
  /** @type {ReturnType<typeof placed>[]} */
  const groups = [];
  let end = 0;
  for (const line of placed(lines).sort((a, b) => a.area[1] - b.area[1])) {
    if (groups.length && line.area[1] - end < APART) groups[groups.length - 1].push(line);
    else groups.push([line]);
    end = Math.max(end, line.area[3]);
  }
  return groups.sort((a, b) => letters(b) - letters(a))[0] ?? [];
}
/**
 * @param {{ area: PhotoArea }[]} text
 * @returns {PhotoArea}
 */
function around(text) {
  const edge = (/** @type {0 | 1 | 2 | 3} */ i) => text.map(({ area }) => area[i]);
  return [Math.min(...edge(0)), Math.min(...edge(1)), Math.max(...edge(2)), Math.max(...edge(3))];
}

const LINES = 6; // fewer do not tell where the label ends: a drawing or a name can be far from them
const LETTERS = 60;
const MARGIN = [0.05, 0.03];

// The part of the photo that holds the text, when the label itself was not found: black paper hardly differs from dark glass.
// Null if there is too little text.
/**
 * @param {LabelLine[]} lines read on the whole photo
 * @returns {PhotoArea | null}
 */
export function textArea(lines) {
  const text = mainText(lines);
  if (text.length < LINES || letters(text) < LETTERS) return null;
  const [left, top, right, bottom] = around(text), [x, y] = MARGIN;
  return [Math.max(0, left - x), Math.max(0, top - y), Math.min(1, right + x), Math.min(1, bottom + y)];
}

// What only the second reading of a label gives, added to the first one. The largest line of the first one stays the largest: it is the name.
/**
 * @param {LabelLine[]} lines
 * @param {LabelLine[]} more
 * @returns {LabelLine[]}
 */
export function addLines(lines, more) {
  if (!lines.length) return more;
  const plain = (/** @type {LabelLine} */ { text }) => words(text).replaceAll(' ', '');
  const largest = (/** @type {LabelLine[]} */ some) => Math.max(...some.map(({ size }) => size)), known = lines.map(plain), most = largest(lines);
  const added = more.filter((line) => {
    const text = plain(line), wrong = Math.floor(text.length / 3); // the same line, with some misread letters
    return text && !known.some((other) => other.includes(text) || distance(other, text, wrong) <= wrong);
  });
  return [...lines, ...added.map(({ text, size }) => ({ text, size: Math.min(most - 1, Math.round(size * most / largest(more))) }))];
}

const SIDE = 400; // the label is looked for in a small copy
const STEP = 0.06; // the least step of lightness of an edge, as a ratio: dark paper is a bit lighter than dark glass
const FEW = 4; // letters: fewer may be a drawing or a reflection
const ROUND = 0.97; // how far around the bottle the edges are supposed to go, to draw them
/** The points of an edge from side to side, and some beyond it, where the edge of a label stops. */
const INSIDE = Array.from({ length: 39 }, (_, i) => (i - 19) / 20), BEYOND = [-1.16, -1.12, -1.08, 1.08, 1.12, 1.16];
const LEAST = 0.45; // of a side: next to a dark background, a part of it is lost
const STRAY = 0.15; // the part of the text that can be across an edge of the label: a medal is often stuck there
const HIDDEN = 2; // for a point of an edge
const TILTS = [-0.04, -0.02, 0, 0.02, 0.04];

/** @typedef {{ x: number, lean: number, share: number }} Side where it is in the middle of the text, and how it leans */
/** @typedef {{ y: number, bend: number, tilt: number, share: number }} Arc "share" is the part of the edge that was found */

// The lightness of a small copy, and its steps in rows or in columns: 1 where there is an edge, and next to it. Lightness is compared as a
// ratio, or dark edges would be lost next to light ones.
/** @param {Pixels} image */
function steps({ data, width, height }) {
  const scale = Math.max(1, Math.max(width, height) / SIDE), w = Math.floor(width / scale), h = Math.floor(height / scale);
  const light = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0];
      let count = 0;
      for (let py = Math.floor(y * scale); py < Math.floor((y + 1) * scale); py++) {
        for (let px = Math.floor(x * scale); px < Math.floor((x + 1) * scale); px++, count++) for (let c = 0; c < 3; c++) sum[c] += data[(py * width + px) * 4 + c];
      }
      light[y * w + x] = Math.log(8 + Math.max(...sum) / count);
    }
  }
  const edges = (/** @type {number} */ across, /** @type {number} */ along, darker = false) => {
    const step = new Float32Array(w * h), found = new Uint8Array(w * h);
    for (let y = 3; y < h - 3; y++) {
      for (let x = 3; x < w - 3; x++) {
        const i = y * w + x;
        let sum = 0;
        for (let k = -2; k <= 2; k++) sum += light[i + k * along + across] + light[i + k * along + 2 * across] - light[i + k * along - across] - light[i + k * along - 2 * across];
        step[i] = (darker ? -sum : Math.abs(sum)) / 10;
      }
    }
    for (let i = 3 * w; i < step.length - 3 * w; i++) {
      if (step[i] >= STEP && step[i] >= step[i - across] && step[i] >= step[i + across]) found[i] = found[i - across] = found[i + across] = 1;
    }
    return found;
  };
  // "below": what is under the edge is darker.
  return { w, h, scale, light, columns: edges(1, w), rows: edges(w, 1), below: edges(w, 1, true) };
}

const DEPTH = 0.9; // the part of the label, from side to side, where its lines are followed
const CLEAR = 0.4; // the most that a point counts, or a medal would hide the lines of text
const EDGE = 2; // rows, to follow the edges too
const FAR = 0.2; // from the edges that were found

// The edges found may be a bit wrong, for example where a medal hides them, and the text would then stay bent once unrolled. What is
// printed on a label is level: the arcs are bent and tilted until its lines, and the edges, are as sharp as possible in rows.
/**
 * @param {Pick<ReturnType<typeof steps>, 'w' | 'h' | 'light'>} image
 * @param {{ score: number, left: Side, right: Side, top: Arc, bottom: Arc, half: number }} label
 * @param {number} middle the row where the sides are measured
 * @returns {{ top: Arc, bottom: Arc }}
 */
function straighten({ w, h, light }, { left, right, top, bottom, half }, middle) {
  const points = Array.from({ length: 48 }, (_, i) => ((i + 0.5) / 24 - 1) * DEPTH).map((s) => [s, 1 - Math.sqrt(1 - (ROUND * s) ** 2)]);
  const tall = bottom.y - top.y;
  const sharp = (/** @type {number[]} */ [tilt, tiltBelow, bend, bendBelow]) => {
    let total = 0;
    for (let i = -EDGE; i < tall + EDGE; i++) {
      const v = i / tall, slope = half * (tilt + (tiltBelow - tilt) * v), curve = half * (bend + (bendBelow - bend) * v);
      let sum = 0;
      for (const [s, round] of points) {
        const y = top.y + i + slope * s + curve * round, down = y - middle, l = left.x + left.lean * down, r = right.x + right.lean * down;
        const x = Math.max(0, Math.min(w - 1, Math.round((l + r + s * (r - l)) / 2))), row = Math.max(1, Math.min(h - 3, Math.floor(y))), part = y - row, at = row * w + x;
        const step = (light[at + w] - light[at - w]) * (1 - part) + (light[at + 2 * w] - light[at]) * part;
        sum += Math.max(-CLEAR, Math.min(CLEAR, step));
      }
      total += sum ** 2;
    }
    return total;
  };
  const start = [top.tilt, bottom.tilt, top.bend, bottom.bend];
  let best = start, mark = sharp(start);
  for (const step of [0.06, 0.03, 0.015, 0.0075]) {
    for (let turn = 0, moved = true; moved && turn < 6; turn++) {
      moved = false;
      // Both arcs together, then each one.
      for (const way of [[1, 1, 0, 0], [0, 0, 1, 1], [1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]) {
        for (const times of [-3, -2, -1, 1, 2, 3]) {
          const next = best.map((value, i) => value + way[i] * times * step);
          if (next.some((value, i) => Math.abs(value - start[i]) > FAR)) continue;
          const found = sharp(next);
          if (found > mark * 1.0001) [best, mark, moved] = [next, found, true];
        }
      }
    }
  }
  return { top: { ...top, tilt: best[0], bend: best[2] }, bottom: { ...bottom, tilt: best[1], bend: best[3] } };
}

// The label around the text: two straight sides, and an arc above and below. Null if they are not seen.
/**
 * @param {Pixels} image
 * @param {LabelLine[]} lines read on the whole photo
 * @returns {Label | null}
 */
export function findDarkLabel(image, lines) {
  const text = mainText(lines);
  if (letters(text) < FEW) return null;
  const { w, h, scale, light, columns, rows, below } = steps(image);
  // The letters have edges too, and hide those of the paper.
  for (const { area: [l, t, r, b] } of text) {
    for (let y = Math.max(0, Math.floor(t * h) - 1); y <= Math.min(h - 1, b * h + 1); y++) {
      for (let x = Math.max(0, Math.floor(l * w) - 1); x <= Math.min(w - 1, r * w + 1); x++) {
        columns[y * w + x] = 0;
        rows[y * w + x] = below[y * w + x] = HIDDEN;
      }
    }
  }
  const long = (/** @type {typeof text} */ some) => some.reduce((sum, { area }) => sum + area[2] - area[0], 0), stray = long(text) * STRAY;
  // Where the text starts on a side, without the few words that may be on a medal, across the edge.
  const limit = (/** @type {0 | 1 | 2} */ side) => {
    const sorted = text.map(({ area }) => area[side]).sort((a, b) => (side === 2 ? b - a : a - b));
    return sorted.find((at) => long(text.filter(({ area }) => (side === 2 ? area[2] >= at : area[side] <= at))) > stray) ?? sorted[0];
  };
  const start = limit(0) * w, end = limit(2) * w, first = limit(1) * h, last = around(text)[3] * h;
  const middle = (first + last) / 2, reach = Math.max(last - first, h * 0.12) * 0.6;
  const from = Math.ceil(Math.max(4, middle - reach)), to = Math.min(h - 5, middle + reach);

  // The part of a straight line, between two rows, where there is an edge.
  const straight = (/** @type {number} */ x, /** @type {number} */ lean, /** @type {number} */ upper, /** @type {number} */ lower) => {
    let seen = 0, count = 0;
    for (let y = Math.ceil(upper); y <= lower; y++, count++) {
      const at = Math.round(x + lean * (y - middle));
      if (at > 1 && at < w - 2) seen += columns[y * w + at];
    }
    return seen / Math.max(1, count);
  };
  // Whether no line of text crosses a side, except a medal. "way" is 1 for the left one, and -1 for the right one.
  const holds = (/** @type {number} */ x, /** @type {number} */ lean, /** @type {1 | -1} */ way) => long(text.filter(({ area }) => way * ((way > 0 ? area[0] : area[2]) * w - x - lean * ((area[1] + area[3]) / 2 * h - middle)) <= -2)) <= stray;
  const sides = (/** @type {number} */ least, /** @type {number} */ most) => {
    /** @type {Side[]} */
    const all = [];
    for (let x = Math.ceil(Math.max(4, least)); x <= Math.min(w - 5, most); x++) {
      for (let i = -6; i <= 6; i++) {
        const share = straight(x, i * 0.02, from, to);
        if (share >= 0.3) all.push({ x, lean: i * 0.02, share });
      }
    }
    /** @type {Side[]} */
    const kept = [];
    for (const side of all.sort((a, b) => b.share - a.share)) if (kept.length < 9 && !kept.some(({ x }) => Math.abs(x - side.x) < 5)) kept.push(side);
    return kept;
  };

  let best = null;
  const rights = sides(end - 2, w);
  for (const left of sides(0, start + 2)) {
    for (const right of rights) {
      const width = right.x - left.x, upright = -(left.lean + right.lean) / 2;
      if (width < w * 0.25 || Math.abs(left.lean - right.lean) > 0.16 || left.share + right.share < 1.2) continue;
      const center = (left.x + right.x) / 2, lean = (left.lean + right.lean) / 2, closer = (right.lean - left.lean) / 2;
      // The part of an arc where there is an edge, or 0 if it is under "least". What the text hides does not count, unless it is most of it.
      const share = (/** @type {Uint8Array} */ edges, /** @type {number[]} */ points, /** @type {number} */ y, /** @type {number} */ bend, /** @type {number} */ tilt, least = 0) => {
        let missed = 0, hidden = 0;
        for (const s of points) {
          const row = Math.round(y + tilt * s * width / 2 + bend * width / 2 * (1 - Math.sqrt(Math.max(0, 1 - (ROUND * s) ** 2)))), down = row - middle;
          const column = Math.round(center + lean * down + s * (width / 2 + closer * down));
          const edge = row > 2 && row < h - 3 && column > 2 && column < w - 3 ? edges[row * w + column] : 0;
          if (edge === HIDDEN) hidden++;
          else if (!edge && ++missed > points.length * (1 - least)) return 0;
        }
        const known = points.length - hidden, seen = known < points.length / 2 ? 0 : 1 - missed / known;
        return seen >= least ? seen : 0;
      };
      /** @type {Arc | null} */
      let top = null;
      let mark = 0;
      for (let y = 4; y < first; y++) {
        const higher = 0.4 * (first - y) / h; // a line or a drawing on the label is closer to the text
        for (let b = -10; b <= 15; b++) {
          for (const more of TILTS) {
            const bend = b * 0.03, tilt = upright + more, seen = share(rows, INSIDE, y, bend, tilt, Math.max(0.75, mark - higher));
            // An edge that goes on beyond the sides is something else.
            const value = seen && seen - 0.15 * share(rows, BEYOND, y, bend * 0.75, tilt);
            if (value && value + higher > mark) {
              mark = value + higher;
              top = { y, bend, tilt, share: value };
            }
          }
        }
      }
      if (!top) continue;
      const { y: above, bend: bent, tilt } = top;
      // The arc of a row with the best mark. The further below the eye, the more the edge of a round thing bends downward.
      const lower = (/** @type {number} */ y, /** @type {Arc | null} */ found, /** @type {(bend: number, tilt: number, least: number) => number} */ look) => {
        for (let b = -15; b * 0.03 <= bent - 0.08 * (y - above) / width; b++) {
          for (const more of [-0.02, 0, 0.02]) {
            const seen = look(b * 0.03, tilt + more, found?.share ?? 0);
            if (seen > (found?.share ?? 0)) found = { y, bend: b * 0.03, tilt: tilt + more, share: seen };
          }
        }
        return found;
      };
      // The lowest clear edge, mostly above something darker: a line or a drawing on the label is higher, and the table below the bottle is lighter.
      /** @type {Arc | null} */
      let bottom = null;
      for (let y = h - 4, lowest = 0; y > last && !(bottom && y < lowest - 8); y--) {
        bottom = lower(y, bottom, (bend, slope, seen) => {
          const least = Math.max(0.72, seen), any = share(rows, INSIDE, y, bend, slope, 2 * least - 1), both = any && (any + share(below, INSIDE, y, bend, slope)) / 2;
          return both >= least ? both : 0;
        });
        if (bottom) lowest ||= y;
      }
      // Else a weaker one, just below the last line of text.
      if (!bottom) for (let y = Math.ceil(last); y < last + h * 0.06; y++) bottom = lower(y, bottom, (bend, slope, seen) => share(rows, INSIDE, y, bend, slope, Math.max(0.55, seen)));
      if (!bottom) continue;
      // The sides go from one arc to the other, further than the text.
      const [upper, under] = [above + 5, bottom.y - 5];
      const whole = (/** @type {Side} */ { x, lean: slope }, /** @type {1 | -1} */ way) => {
        let side = { x, lean: slope, share: 0 };
        for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
          const seen = straight(x + i, slope + j * 0.02, upper, under);
          if (seen > side.share && holds(x + i, slope + j * 0.02, way)) side = { x: x + i, lean: slope + j * 0.02, share: seen };
        }
        return side;
      };
      const [a, b] = [whole(left, 1), whole(right, -1)], weaker = Math.min(a.share, b.share);
      // Almost the same arc, but it can be followed beyond the sides that are tried.
      const bow = (/** @type {number} */ s) => {
        const square = (ROUND * s) ** 2;
        return square / 2 + square ** 2 / 8 + square ** 3 / 16;
      };
      // Whether an arc goes up to a side, just inside the label: it stops before the side of the bottle, and goes beyond a line printed on the paper.
      const corner = (/** @type {Arc} */ arc, /** @type {Side} */ side, /** @type {1 | -1} */ way) => {
        const down = arc.y - middle, l = a.x + a.lean * down, wide = b.x + b.lean * down - l, at = side.x + side.lean * down;
        let seen = 0, count = 0;
        for (let i = 2; i <= 12; i++) {
          const x = Math.round(at + way * i), s = (x - l) / wide * 2 - 1, y = Math.round(arc.y + wide / 2 * (arc.tilt * s + arc.bend * bow(s)));
          if (x < 2 || x > w - 3 || y < 3 || y > h - 4 || rows[y * w + x] === HIDDEN) continue;
          count++;
          seen += rows[y * w + x];
        }
        return count ? seen / count : 0.5;
      };
      const corners = 0.5 * (corner(top, a, 1) + corner(top, b, -1)) + 0.2 * (corner(bottom, a, 1) + corner(bottom, b, -1));
      // The text is about in the middle of the paper.
      const aside = Math.abs((start + end) / 2 - (a.x + b.x) / 2) / (b.x - a.x);
      // The weaker side counts more: a reflection or the level of the wine easily gives three edges out of four.
      const score = 0.7 * (a.share + b.share) + weaker + 1.5 * top.share + bottom.share + 0.5 * (bottom.y - above) / h + corners - 4 * aside
        - 2 * long(text.filter(({ area }) => area[1] * h < above)) / long(text);
      if (weaker >= LEAST && (!best || score > best.score)) best = { score, left: a, right: b, top, bottom, half: width / 2 };
    }
  }
  if (!best) return null;
  const { left, right, half } = best, { top, bottom } = straighten({ w, h, light }, best, middle);
  const side = (/** @type {Side} */ { x, lean }) => (/** @type {number} */ y) => (x + 0.5 + lean * (y / scale - middle)) * scale;
  const arc = (/** @type {Arc} */ { y, bend, tilt }) => (/** @type {number} */ s) => (y + 0.5 + half * (tilt * s + bend * (1 - Math.sqrt(1 - (ROUND * s) ** 2)))) * scale;
  return { left: side(left), right: side(right), top: arc(top), bottom: arc(bottom), reach: ROUND, lying: false };
}
