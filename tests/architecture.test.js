// Keeps the structure described in docs/technical.md: a broken rule fails here instead of slowly spreading.
import { equal, read, test } from './harness.js';
import { modules } from './modules.js';

const graph = await modules();
const name = (path) => path.slice(3, -3);

await test('the logic knows nothing about the interface or the language', () => {
  const allowed = {
    errors: [], version: [], dom: [], i18n: [],
    model: ['errors'],
    agingtable: [], aging: ['agingtable', 'model'],
    appellations: [], flatten: [], grapes: [], label: ['appellations', 'model'], backlabel: ['grapes', 'label', 'model'], details: ['backlabel', 'label', 'model'], wines: ['label', 'model'],
    sync: ['errors', 'model'],
    album: ['errors'],
    store: ['errors', 'model'],
    syncer: ['errors', 'model'],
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
  for (const module of ['aging', 'agingtable', 'album', 'errors', 'model', 'appellations', 'flatten', 'grapes', 'label', 'backlabel', 'details', 'wines', 'sync', 'store', 'syncer', 'i18n']) {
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
  const source = await read('../app/sw.js');
  const cached = [...source.match(/\[('aging'.*?)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  equal(cached.sort(), [...graph.keys()].map(name).sort());
});
await test('the Content-Security-Policy stays strict', async () => {
  const policy = (await read('../app/index.html')).match(/Content-Security-Policy" content="([^"]+)"/)[1];
  equal(policy, "default-src 'self'; connect-src 'self' https://api.github.com; base-uri 'none'; form-action 'none'");
});
