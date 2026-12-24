// Follows the imports from main.js. Returns a map: module path -> list of imported module paths.
import { read } from './harness.js';

// On one line or several, with names or without. "export ... from" imports too.
const IMPORT = /^\s*(?:import|export)\b(?:[^'";=(]*?\bfrom\b)?\s*['"]([^'"]+)['"]/gm;

/**
 * @param {string} path
 * @param {string} source
 */
export function importsOf(path, source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
  if (/\bimport\s*\(/.test(code)) throw new Error(`${path} imports a module while it runs: nothing could check it`);
  return [...code.matchAll(IMPORT)].map(([, address]) => {
    if (!/^\.\/\w+\.js$/.test(address)) throw new Error(`${path} imports ${address}, which is not a module of the app`);
    return `js/${address.slice(2)}`;
  });
}

export async function modules() {
  const found = new Map();
  const pending = ['js/main.js'];
  while (pending.length) {
    const path = pending.pop();
    if (found.has(path)) continue;
    const imports = importsOf(path, await read(`../app/${path}`));
    found.set(path, imports);
    pending.push(...imports);
  }
  return found;
}
