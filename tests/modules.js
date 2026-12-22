// Follows the imports from main.js. Returns a map: module path -> list of imported module paths.
import { read } from './harness.js';

export async function modules() {
  const found = new Map();
  const pending = ['js/main.js'];
  while (pending.length) {
    const path = pending.pop();
    if (found.has(path)) continue;
    const source = await read(`../app/${path}`);
    const imports = [...source.matchAll(/^import .* from '\.\/([^']+)';$/gm)].map((m) => `js/${m[1]}`);
    found.set(path, imports);
    pending.push(...imports);
  }
  return found;
}
