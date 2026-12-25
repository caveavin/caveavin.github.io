// Finding a dark label from where its text is, on drawn bottles.
import { addLines, findDarkLabel, holdsText, textArea } from '../app/js/darklabel.js';
import { equal, test } from './harness.js';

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

const [WIDTH, HEIGHT] = [300, 400];
// A black label on a bottle seen from the middle of its height: its top is bent one way, its bottom the other. "extra" draws over it.
function bottle({ paper = 45, glass = 25, wall = 130, half = 80, extra = () => null } = {}) {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const s = (x + 0.5 - WIDTH / 2) / half, bend = 15 * (1 - Math.sqrt(Math.max(0, 1 - (0.97 * s) ** 2)));
      const inside = Math.abs(s) < 1 && y >= 110 + bend && y < 300 - bend;
      const value = (inside ? extra(x, y) ?? paper : null) ?? (Math.abs(s) < 1.12 && y < 360 ? glass : wall);
      data.set([value, value, value], (y * WIDTH + x) * 4);
    }
  }
  return { data, width: WIDTH, height: HEIGHT };
}
const name = [{ text: 'Fictive', size: 20, area: [0.35, 0.45, 0.65, 0.52] }];
await test('a black label is found around a single word', () => {
  // A golden line on the label is not its end, and the word itself has edges.
  const line = (x) => 240 - 15 * 0.37 * (1 - Math.sqrt(1 - (0.97 * (x - 150) / 80) ** 2)); // bent as the label is at this height
  const extra = (x, y) => (y >= 180 && y < 208 && x > 105 && x < 195 && x % 9 < 4) || (Math.abs(x - 150) < 60 && y >= line(x) && y < line(x) + 3) ? 200 : null;
  const { left, right, top, bottom, lying } = findDarkLabel(bottle({ extra }), name);
  const near = (found, expected) => Math.abs(found - expected) <= 3;
  equal([near(left(200), 70), near(right(200), 230), near(top(0), 110), near(bottom(0), 300), near(top(0.9), 118), near(bottom(0.9), 292), lying], [true, true, true, true, true, true, false]);
});
await test('a medal across the edge, and text next to the bottom, do not hide a black label', () => {
  const medal = (x, y) => Math.hypot(x - 225, y - 115) < 28;
  const image = bottle({ extra: (x, y) => (y >= 278 && y < 296 && x > 110 && x < 190 && x % 7 < 3 ? 200 : null) });
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) if (medal(x, y)) image.data.fill(220, (y * WIDTH + x) * 4, (y * WIDTH + x) * 4 + 3);
  const lines = [{ ...name[0], text: 'Maison Fictive' }, { text: 'Or 2021', size: 10, area: [0.67, 0.25, 0.83, 0.3] }, { text: 'Bourgogne', size: 18, area: [0.36, 0.69, 0.64, 0.745] }];
  const { left, right, top, bottom } = findDarkLabel(image, lines);
  equal([left(200), right(200), top(0), bottom(0)].map((found, i) => Math.abs(found - [70, 230, 110, 300][i]) <= 4), [true, true, true, true]);
});
await test('the lines printed on a black label are level once it is unrolled, even when its edges are not', () => {
  // The paper is stuck a bit askew: what is printed on it leans more than its edges.
  const rows = [170, 225, 250], lean = (x) => (x - WIDTH / 2) * 0.05;
  const extra = (x, y) => (Math.abs(x - 150) < 66 && rows.some((row) => Math.abs(y + 0.5 - row - lean(x)) < 2) ? 200 : null);
  const { top, bottom } = findDarkLabel(bottle({ extra }), name);
  for (const row of rows) {
    const part = (row - top(0)) / (bottom(0) - top(0)), at = (s) => top(s) + (bottom(s) - top(s)) * part;
    for (const s of [-0.75, -0.4, 0.4, 0.75]) equal([row, s, Math.abs(at(s) - row - lean(150 + s * 80)) < 2], [row, s, true]);
  }
});
await test('without clear edges or text, a black label is not guessed', () => {
  const refused = {
    'paper as dark as the glass': [bottle({ paper: 25 }), name],
    'a single color': [bottle({ paper: 60, glass: 60, wall: 60 }), name],
    'no text': [bottle(), []],
    'too few letters': [bottle(), [{ ...name[0], text: 'OH' }]],
    'text without a place': [bottle(), [{ text: 'Fictive', size: 20 }]],
  };
  for (const [what, [image, lines]] of Object.entries(refused)) equal([what, findDarkLabel(image, lines)], [what, null]);
});
await test('a second reading only adds the lines that were missed', () => {
  const first = [{ text: 'Médaille dOr', size: 40 }, { text: 'FICTIVE', size: 80 }];
  const second = [{ text: "Médaille d'0r 2", size: 60 }, { text: 'FICTIVE', size: 40 }, { text: 'DOMAINE INVENTÉ', size: 30 }, { text: '--', size: 9 }];
  equal(addLines(first, second), [...first, { text: 'DOMAINE INVENTÉ', size: 40 }]);
  equal(addLines(first, [{ text: 'DOMAINE INVENTÉ', size: 30 }])[2].size, 79); // the name stays the largest line
  equal([addLines([], second), addLines(first, [])], [second, first]);
});
