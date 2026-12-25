// Finding a label on the photo of a bottle and unrolling it, on drawn bottles.
import { areaOf, findLabel, holdsText, textArea, turn, unroll } from '../app/js/flatten.js';
import { equal, test } from './harness.js';

const ZOOM = 2; // drawn larger than the copy where the label is looked for, like a real photo
const [WIDTH, HEIGHT] = [300, 400];
// A label with 12 stripes of the same width, wrapped around a bottle. "reach" tells how far around it goes, "drop" how curved it looks.
function bottle({ label = 235, glass = 25, wall = 60, reach = 0.985, drop = 25, half = 90, tilt = 0, extra = () => null } = {}) {
  const [width, height] = [WIDTH * ZOOM, HEIGHT * ZOOM];
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const x = (px + 0.5) / ZOOM, y = (py + 0.5) / ZOOM;
      const s = (x - WIDTH / 2 - tilt * (y - HEIGHT / 2)) / half; // from -1 to 1 across the label
      const arc = drop * Math.sqrt(Math.max(0, 1 - (reach * s) ** 2));
      const [top, bottom] = [120 - arc, 300 - arc];
      let value = Math.abs(s) < 1 / reach + 0.15 ? glass : wall;
      if (Math.abs(s) < 1 && y >= top && y < bottom) {
        const around = Math.asin(s * reach) / Math.asin(reach); // from -1 to 1 along the paper
        const stripe = (around + 1) * 6;
        value = stripe % 1 < 0.3 && y > top + 30 && y < bottom - 30 ? label - 60 : label;
      }
      value = extra(x, y) ?? value;
      data.set(Array.isArray(value) ? value : [value, value, value], (py * width + px) * 4);
    }
  }
  return { data, width, height };
}
/** The start of each stripe on a row of the unrolled label, as a share of its width. */
function stripes({ data, width, height }) {
  const row = (x) => data[(Math.floor(height / 2) * width + x) * 4] < 205;
  return Array.from({ length: width }, (_, x) => x).filter((x) => x > 0 && row(x) && !row(x - 1)).map((x) => x / width);
}
const even = (starts) => starts.slice(1).every((at, i) => Math.abs(at - starts[i] - 1 / 12) < 0.02);

await test('a label around a bottle is unrolled: its stripes are even again', () => {
  for (const options of [{}, { drop: 0 }, { drop: -25 }, { tilt: 0.08 }]) {
    const image = bottle(options);
    const label = findLabel(image);
    equal([options, Boolean(label)], [options, true]);
    const flat = unroll(image, label);
    const starts = stripes(flat);
    equal([options, starts.length >= 10, even(starts)], [options, true, true]);
    // Nothing but the label, up to the corners.
    const corners = [[2, 2], [flat.width - 3, 2], [2, flat.height - 3], [flat.width - 3, flat.height - 3]];
    equal([options, corners.map(([x, y]) => flat.data[(y * flat.width + x) * 4] > 150)], [options, [true, true, true, true]]);
  }
});
await test('a narrow label is not stretched as if it went around the bottle', () => {
  for (const reach of [0.6, 0.7, 0.8]) {
    const image = bottle({ reach, drop: 60 });
    const label = findLabel(image);
    equal([reach, Math.abs(label.reach - reach) < 0.11, even(stripes(unroll(image, label)))], [reach, true, true]);
  }
});
await test('the next bottles, a medal and a reflection do not change the label', () => {
  const plain = findLabel(bottle());
  const image = bottle({ extra: (x, y) => {
    if ((x < 25 || x > 275) && y > 90 && y < 280) return 230;
    if ((x - 90) ** 2 + (y - 115) ** 2 < 500) return 40;
    return x > 140 && x < 150 && y > 340 ? 240 : null;
  } });
  const label = findLabel(image);
  for (const s of [-0.8, 0, 0.8]) equal([s, Math.abs(label.top(s) - plain.top(s)) < 3 * ZOOM, Math.abs(label.bottom(s) - plain.bottom(s)) < 3 * ZOOM], [s, true, true]);
  equal([Math.abs(label.left(200 * ZOOM) - plain.left(200 * ZOOM)) < 2 * ZOOM, Math.abs(label.right(200 * ZOOM) - plain.right(200 * ZOOM)) < 2 * ZOOM], [true, true]);
});
await test('a dark photo, a light wall and a red label', () => {
  const red = (x, y) => (Math.abs(x - 150) < 90 && y > 100 && y < 290 ? [110, 30, 35] : null);
  for (const [name, image] of Object.entries({ dark: bottle({ label: 75, glass: 12, wall: 20 }), wall: bottle({ wall: 180 }), red: bottle({ wall: 100, extra: red }) })) {
    const label = findLabel(image);
    equal([name, Boolean(label)], [name, true]);
    equal([name, Math.abs(label.left(200 * ZOOM) - 60 * ZOOM) < 3 * ZOOM, Math.abs(label.right(200 * ZOOM) - 240 * ZOOM) < 3 * ZOOM], [name, true, true]);
  }
});
await test('the label of a lying bottle is unrolled the other way, and stays lying', () => {
  const { data, width, height } = bottle();
  const lying = { data: new Uint8ClampedArray(data.length), width: height, height: width };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) lying.data.set(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4), (x * height + y) * 4);
  const label = findLabel(lying);
  equal(label.lying, true);
  equal(findLabel(turn(turn(turn(bottle({ tilt: 0.05 }))))).lying, true);
  const flat = unroll(lying, label);
  const starts = Array.from({ length: flat.height }, (_, y) => flat.data[(y * flat.width + Math.floor(flat.width / 2)) * 4] < 205)
    .flatMap((dark, y, all) => (y && dark && !all[y - 1] ? [y / flat.height] : []));
  equal([starts.length >= 10, even(starts)], [true, true]);
});
// A round bottle seen by a camera above it (positive angle) or below, with a label as high as wide and 5 lines across.
function seen(degrees) {
  const [width, height] = [600, 800], angle = degrees * Math.PI / 180, far = 7, [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const u = (px + 0.5 - width / 2) / 1200, v = (height / 2 - py - 0.5) / 1200;
      const [dx, dy, dz] = [u, v * cos - sin, -v * sin - cos]; // the way this point looks, from [0, far * sin, far * cos]
      const a = dx * dx + dz * dz, b = far * cos * dz, c = (far * cos) ** 2 - 1, inside = b * b - a * c;
      let value = 20;
      if (inside > 0) {
        const at = (-b - Math.sqrt(inside)) / a, y = far * sin + at * dy, around = Math.atan2(at * dx, far * cos + at * dz);
        if (Math.abs(around) < 1.3 && Math.abs(y) < 1.3) value = Math.abs(around) < 1 && Math.abs(y) < 1.1 && Math.abs(((y + 1.3) / 0.4 + 0.25) % 1 - 0.5) < 0.12 ? 150 : 235;
      }
      data.set([value, value, value], (py * width + px) * 4);
    }
  }
  return { data, width, height };
}
await test('a label seen from above or below gets its proportions back', () => {
  for (const degrees of [-30, -15, 0, 15, 30]) {
    const image = seen(degrees);
    const { data, width, height } = unroll(image, findLabel(image));
    const dark = (y) => data[(y * width + Math.floor(width / 2)) * 4] < 195;
    const lines = Array.from({ length: height }, (_, y) => y).filter((y) => y && dark(y) && !dark(y - 1)).map((y) => y / height);
    const gaps = lines.slice(1).map((at, i) => at - lines[i]);
    // The distance of the camera, unknown, changes the proportions a bit: the middle of the label is closer than its sides.
    equal([degrees, gaps.length >= 4, Math.max(...gaps) / Math.min(...gaps) < 1.05, Math.abs(width / height - 1) < 0.08], [degrees, true, true, true]);
  }
});
await test('a quarter of a turn goes clockwise', () => {
  const image = (width, height, ...values) => ({ data: new Uint8ClampedArray(values.flatMap((v) => [v, v, v, 255])), width, height });
  equal(turn(image(3, 2, 1, 2, 3, 4, 5, 6)), image(2, 3, 4, 1, 5, 2, 6, 3));
});
await test('without a clear label, nothing is guessed', () => {
  const refused = {
    'a single color': bottle({ label: 60, glass: 60 }),
    'a light wall that touches the label': bottle({ wall: 235, glass: 235 }),
    'a label larger than the photo': bottle({ half: 160 }),
    'a label as dark as the glass': bottle({ label: 35 }),
    'a band of light on a label that merges with the wall': bottle({ label: 170, glass: 170, wall: 170, extra: (x, y) => (x > 110 && x < 190 && y > 100 && y < 280 ? 195 : null) }),
    'a drawing of any shape': bottle({ glass: 25, label: 25, extra: (x, y) => (Math.abs(x - 150) + Math.abs(y - 200) < 90 ? 230 : null) }),
    'a label cut by the left side of the photo': bottle({ label: 25, extra: (x, y) => (x < 170 && y > 100 && y < 290 ? 235 : null) }),
    'a label cut by the right side of the photo': bottle({ label: 25, extra: (x, y) => (x > 130 && y > 100 && y < 290 ? 235 : null) }),
    'a label too narrow for the photo': bottle({ half: 28 }),
    'a strip much wider than high': bottle({ label: 25, extra: (x, y) => (Math.abs(x - 150) < 90 && y > 180 && y < 220 ? 235 : null) }),
    'a shape much higher in the middle': bottle({ label: 25, extra: (x, y) => (Math.abs(x - 150) < 90 && y > 140 && y < 190 + 90 * Math.sqrt(1 - ((x - 150) / 90) ** 2) ? 235 : null) }),
  };
  for (const [name, image] of Object.entries(refused)) equal([name, findLabel(image)], [name, null]);
  // The same drawings are accepted once they look like a label: it is their shape that was refused.
  equal(Boolean(findLabel(bottle({ label: 25, extra: (x, y) => (Math.abs(x - 150) < 90 && y > 120 && y < 280 ? 235 : null) }))), true);
  equal(findLabel({ data: new Uint8ClampedArray(4), width: 1, height: 1 }), null);
});
await test('the place of a label is known, even on a lying bottle', () => {
  const image = bottle(), upright = areaOf(findLabel(image), image.width, image.height);
  const near = (found, expected) => found.every((at, i) => Math.abs(at - expected[i]) < 0.03);
  equal(near(upright, [60 / WIDTH, 95 / HEIGHT, 240 / WIDTH, 300 / HEIGHT]), true);
  const lying = turn(image), [left, top, right, bottom] = areaOf(findLabel(lying), lying.width, lying.height);
  equal(near([top, 1 - right, bottom, 1 - left], upright), true);
});
// Lines of 20 letters in the middle of the photo, one below the other.
const text = (count, from = 0.3) => Array.from({ length: count }, (_, i) => ({ text: 'x'.repeat(20), size: 20, area: [0.3, from + i * 0.04, 0.7, from + i * 0.04 + 0.02] }));
const rounded = (area) => area && area.map((at) => Math.round(at * 100) / 100);
await test('a barcode or a sticker is not the label: the text is elsewhere', () => {
  equal(holdsText(text(6), [0.2, 0.2, 0.8, 0.8]), true);
  equal(holdsText(text(6), [0.2, 0.45, 0.8, 0.8]), false);
  equal(holdsText(text(6), [0.2, 0.4, 0.8, 0.8]), true); // half of it
  // Too little text, or lines without a place, say nothing.
  equal(holdsText([{ text: 'Fictive', size: 20, area: [0.3, 0.1, 0.7, 0.2] }], [0.2, 0.45, 0.8, 0.8]), true);
  equal(holdsText([{ text: 'x'.repeat(50), size: 20 }], [0.2, 0.45, 0.8, 0.8]), true);
});
await test('a label that was not found is cropped around its text', () => {
  equal(rounded(textArea(text(6))), [0.25, 0.27, 0.75, 0.55]);
  equal(rounded(textArea([...text(6), ...text(2, 0.85)])), [0.25, 0.27, 0.75, 0.55]); // far below: something else
  equal(rounded(textArea(text(6, 0.01))), [0.25, 0, 0.75, 0.26]);
  equal(textArea(text(5)), null);
  equal(textArea(text(6).map((line) => ({ ...line, text: 'abc' }))), null);
  equal(textArea(text(6).map((line) => ({ ...line, area: undefined }))), null);
  equal(textArea([]), null);
});
