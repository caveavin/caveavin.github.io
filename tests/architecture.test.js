// Keeps the structure described in docs/technical.md: a broken rule fails here instead of slowly spreading.
import { equal, read, readBytes, test } from './harness.js';
import { modules } from './modules.js';

const graph = await modules();
const name = (path) => path.slice(3, -3);

await test('the logic knows nothing about the interface or the language', () => {
  const allowed = {
    errors: [], version: [], dom: [], i18n: [],
    text: [], records: ['text'], filters: ['records', 'text'], merge: ['records', 'text'],
    format: ['errors', 'merge', 'records', 'text'], model: ['errors', 'format', 'records', 'text'],
    agingtable: [], aging: ['agingtable', 'text'],
    appellations: [], flatten: [], grapes: [], label: ['appellations', 'text'], backlabel: ['grapes', 'records', 'text'], details: ['backlabel', 'text'], wines: ['text'],
    sync: ['errors', 'format', 'merge', 'records', 'text'],
    album: ['errors'],
    store: ['errors', 'format', 'model', 'text'],
    syncer: ['errors', 'merge', 'records'],
  };
  for (const [module, imports] of Object.entries(allowed)) equal([module, graph.get(`js/${module}.js`).map(name).sort()], [module, imports]);
});
await test('no circular import', () => {
  const visit = (path, trail) => {
    if (trail.includes(path)) throw new Error([...trail, path].map(name).join(' > '));
    graph.get(path).forEach((next) => visit(next, [...trail, path]));
  };
  visit('js/main.js', []);
});
await test('the browser page and storage are only used where expected', async () => {
  for (const module of ['aging', 'agingtable', 'album', 'errors', 'text', 'records', 'filters', 'merge', 'format', 'model', 'appellations', 'flatten', 'grapes', 'label', 'backlabel', 'details', 'wines', 'sync', 'store', 'syncer', 'i18n']) {
    const source = (await read(`../app/js/${module}.js`)).replace(/\/\/.*$/gm, '');
    equal([module, /\b(document|window|localStorage)\.|\b(alert|confirm)\(/.test(source)], [module, false]);
  }
});
await test('questions and errors are shown inside the app', async () => {
  for (const path of graph.keys()) {
    const source = (await read(`../app/${path}`)).replace(/\/\/.*$/gm, '');
    equal([path, /\b(alert|confirm|prompt)\(/.test(source)], [path, false]);
  }
});
await test('no module interprets text as HTML or code', async () => {
  for (const path of graph.keys()) {
    const source = (await read(`../app/${path}`)).replace(/\/\/.*$/gm, '');
    equal([path, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/.test(source)], [path, false]);
  }
});
await test('every module is available offline', async () => {
  const files = JSON.parse(await read('../app/files.json'));
  equal(files.filter((file) => file.startsWith('js/')).sort(), [...graph.keys()].sort());
  // So is everything the page uses, and each file exists: with one missing, the app would never be updated.
  const page = [...(await read('../app/index.html')).matchAll(/(?:href|src)="([^":]+)"/g)].map((m) => m[1]);
  const icons = JSON.parse(await read('../app/manifest.webmanifest')).icons.map(({ src }) => src);
  for (const file of ['index.html', ...page, ...icons, 'ocr/frame.html', 'ocr/reader.js']) equal([file, files.includes(file)], [file, true]);
  for (const file of files) equal([file, (await readBytes(`../app/${file}`)).byteLength > 0], [file, true]);
  equal(new Set(files).size, files.length);
});
await test('the Content-Security-Policy stays strict', async () => {
  const policy = (await read('../app/index.html')).match(/Content-Security-Policy" content="([^"]+)"/)[1];
  equal(policy, "default-src 'self'; connect-src 'self' https://api.github.com; base-uri 'none'; form-action 'none'");
});
