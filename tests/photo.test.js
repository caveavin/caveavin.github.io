// The photo reader: its published files, its sandbox and what is accepted from it.
import { fingerprint } from '../app/js/album.js';
import { checkLines, download, FILES, withoutDescriptions } from '../app/js/photo.js';
import { areaOf, decode, findLines } from '../app/ocr/reader.js';
import { equal, read, readBytes, rejects, test, throws } from './harness.js';
import { modules } from './modules.js';

await test('the third-party files are the expected ones, with their licenses', async () => {
  for (const [name, expected] of Object.values(FILES)) equal([name, await fingerprint(await readBytes(`../app/ocr/vendor/${name}`))], [name, expected]);
  for (const name of ['LICENSE-onnxruntime.txt', 'NOTICES-onnxruntime.txt', 'LICENSE-paddleocr.txt']) equal((await read(`../app/ocr/vendor/${name}`)).length > 500, true);
});
await test('the sandbox stays closed', async () => {
  const page = await read('../app/ocr/frame.html');
  equal(page.toLowerCase().split('<script').length, 2); // a single script
  const script = page.slice(page.indexOf('<script>') + '<script>'.length, page.lastIndexOf('</script>'));
  const hash = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(script)))));
  equal(page.match(/Content-Security-Policy" content="([^"]+)"/)[1],
    `default-src 'none'; script-src 'sha256-${hash}' blob: 'wasm-unsafe-eval'; worker-src blob:; base-uri 'none'; form-action 'none'`);
  equal(script.match(/.*addEventListener/g), ["  if (self.origin === 'null') addEventListener"]); // elsewhere, nothing it receives is run
  // Offline, the service worker gives the same sandbox, and nothing is sent to a frame that has an origin.
  equal((await read('../app/sw.js')).match(/sandbox [^'"]*/g), ['sandbox allow-scripts']);
  equal((await read('../app/js/photo.js')).includes("if (origin !== 'null') return"), true);
  equal((await read('../app/js/photo.js')).match(/setAttribute\('(sandbox|allow)', '([^']*)'\)/g), ["setAttribute('sandbox', 'allow-scripts')", "setAttribute('allow', '')"]);
});
await test('the app never runs the third-party code itself', async () => {
  for (const path of (await modules()).keys()) equal([path, /import\(|from '[^']*ocr/.test(await read(`../app/${path}`))], [path, false]);
});
await test('what the sandbox answers is checked', () => {
  equal(checkLines({ lines: [{ text: 'x'.repeat(500), size: 3, other: 1 }, { text: 5, size: 1 }, { text: 'a' }, null] }), [{ text: 'x'.repeat(200), size: 3 }]);
  for (const answer of [null, 'text', { error: 'x' }, { lines: 'x' }]) throws(() => checkLines(answer), 'scanner');
});
await test('the place of a line is kept only if it is on the photo', () => {
  const area = (value) => checkLines({ lines: [{ text: 'a', size: 1, area: value }] })[0].area;
  equal(area([0, 0.1, 0.5, 1]), [0, 0.1, 0.5, 1]);
  for (const wrong of [undefined, 'text', [0, 0, 1], [0, 0, 1, 2], [-1, 0, 1, 1], [0.5, 0, 0.5, 1], [0, 0, 1, NaN], [0, 0, 1, '1']]) equal(area(wrong), undefined);
});
await test('the place of a line includes its curve and stays on the photo', () => {
  const line = { x: 50, y: 40, width: 40, height: 10, cos: 1, sin: 0, bend: 0 };
  equal(areaOf(line, 100, 100), [0.3, 0.35, 0.7, 0.45]);
  equal(areaOf({ ...line, bend: 0.025 }, 100, 100), [0.3, 0.35, 0.7, 0.55]);
  equal(areaOf({ ...line, cos: 0, sin: 1 }, 100, 100), [0.45, 0.2, 0.55, 0.6]);
  equal(areaOf({ ...line, x: 10 }, 100, 100), [0, 0.35, 0.3, 0.45]);
});
await test('a slow download goes on, one that stopped ends', async () => {
  const { fetch } = globalThis;
  const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
  // Four parts, one every "pause" ms, unless the connection is lost after the first one.
  const site = (pause, lost = false) => async (_url, { signal }) => new Response(new ReadableStream({
    async start(stream) {
      signal.addEventListener('abort', () => stream.error(signal.reason));
      for (let i = 0; i < 4 && !signal.aborted && !(lost && i); i++) { stream.enqueue(new Uint8Array([i])); await wait(pause); }
      if (!lost && !signal.aborted) stream.close();
    },
  }));
  try {
    globalThis.fetch = site(50);
    equal([...new Uint8Array(await download('x', 150))], [0, 1, 2, 3]);
    globalThis.fetch = site(1, true);
    await rejects(download('x', 100), 'scannerOffline');
    globalThis.fetch = (_url, { signal }) => new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); });
    await rejects(download('x', 20), 'scannerOffline');
    globalThis.fetch = async () => new Response('missing', { status: 404 });
    await rejects(download('x'), 'scannerOffline');
  } finally {
    globalThis.fetch = fetch;
  }
});
await test('a tilted line is found, specks are not', () => {
  const [width, height] = [120, 80];
  const map = new Float32Array(width * height);
  for (let x = 20; x < 100; x++) for (let y = 0; y < 8; y++) map[(Math.round(20 + x / 4) + y) * width + x] = 0.9;
  map[70 * width + 110] = 1;
  const boxes = findLines(map, width, height);
  equal(boxes.length, 1);
  equal([Math.round(boxes[0].x / 5) * 5, Math.round(Math.asin(boxes[0].sin) * 180 / Math.PI)], [60, 14]);
});
await test('a curved line is followed, and its words are put together', () => {
  const [width, height] = [300, 120];
  const map = new Float32Array(width * height);
  const arc = (x) => Math.round(30 + (x - 150) ** 2 / 500);
  const draw = (from, to, top) => { for (let x = from; x < to; x++) for (let y = 0; y < 10; y++) map[(top(x) + y) * width + x] = 0.9; };
  draw(40, 140, arc);
  draw(148, 260, arc);
  const [box, ...others] = findLines(map, width, height);
  equal(others.length, 0);
  // Without the curve, the line would be more than 40 high.
  equal([Math.abs(box.bend - 1 / 500) < 0.0002, box.height < 30, box.width > 215], [true, true, true]);
});
await test('words at the same height are read from left to right, far ones stay apart', () => {
  const [width, height] = [300, 120];
  const map = new Float32Array(width * height);
  const draw = (from, to, top) => { for (let x = from; x < to; x++) for (let y = 0; y < 10; y++) map[(top + y) * width + x] = 0.9; };
  draw(200, 260, 20);
  draw(30, 90, 22);
  draw(100, 180, 70);
  equal(findLines(map, width, height).map(({ x }) => Math.round(x / 10)), [6, 23, 14]);
});
await test('the labels of the next bottles, cut by the edge of the photo, are left out', () => {
  const [width, height] = [300, 120];
  const lines = (...drawn) => {
    const map = new Float32Array(width * height);
    for (const [from, to, top] of drawn) for (let x = from; x < to; x++) for (let y = 0; y < 10; y++) map[(top + y) * width + x] = 0.9;
    return findLines(map, width, height).map(({ x }) => Math.round(x / 10));
  };
  equal(lines([0, 40, 20], [90, 210, 22], [260, 300, 50]), [15]);
  equal(lines([15, 60, 20], [235, 280, 60]), [4, 26]); // beside the edge, but whole
  equal(lines([0, 200, 20], [80, 300, 60]), [10, 19]); // the photographed label, too large for the photo
  equal(lines([0, 40, 20]), [2]); // better than nothing
});
await test('repeated letters are merged unless separated', () => {
  const steps = [1, 1, 0, 1, 2, 2, 0].map((best) => [0, 1, 2].map((i) => (i === best ? 0.8 : 0.1)));
  const { text, confidence } = decode(steps.flat(), steps.length, ['', 'a', 'b']);
  equal([text, confidence.toFixed(1)], ['aab', '0.8']);
  equal(decode([1, 0, 0], 1, ['', 'a', 'b']), { text: '', confidence: 0 });
});
await test('a kept photo loses its descriptions, and nothing else', async () => {
  const block = (kind, text) => [0xFF, kind, 0, text.length + 2, ...new TextEncoder().encode(text)];
  const image = [0xFF, 0xDA, 0, 2, 1, 0xFF, 0, 0xFF, 0xE1, 9, 0xFF, 0xD9]; // bytes of the image that look like a block stay
  const needed = [...block(0xE0, 'JFIF'), ...block(0xE2, 'ICC_PROFILE'), ...block(0xDB, 'tables')];
  const file = [0xFF, 0xD8, ...block(0xE0, 'JFIF'), ...block(0xE1, 'Exif 2001:02:03'), ...block(0xE2, 'ICC_PROFILE'), ...block(0xED, 'IPTC'), ...block(0xFE, 'note'), ...block(0xDB, 'tables'), ...image];
  equal([...new Uint8Array(await withoutDescriptions(new Uint8Array(file).buffer))], [0xFF, 0xD8, ...needed, ...image]);
  for (const bad of [[], [1, 2, 3], [0xFF, 0xD8], file.slice(0, 20)]) await rejects((async () => withoutDescriptions(new Uint8Array(bad).buffer))(), 'photo');
});
