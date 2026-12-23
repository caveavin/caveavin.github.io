// Minimal test harness, shared by the browser and Node.js.
const results = [];

export async function test(name, fn) {
  try { await fn(); results.push(`OK     ${name}`); } catch (e) { results.push(`FAIL   ${name}: ${e.message}`); }
  if (globalThis.document) await new Promise((next) => { setTimeout(next); }); // the browser can answer between two tests
}

export function equal(a, b) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
}

const checkCode = (error, code) => {
  if (error.code !== code) throw new Error(`expected error "${code}", got "${error.code ?? error.message}"`);
};

// Both check the error code, never the displayed text.
export function throws(fn, code) {
  try { fn(); } catch (error) { checkCode(error, code); return; }
  throw new Error('no error thrown');
}

export async function rejects(promise, code) {
  try { await promise; } catch (error) { checkCode(error, code); return; }
  throw new Error('no error thrown');
}

// Reads a file from the tests folder, in the browser as well as in Node.js.
export async function read(path) {
  const url = new URL(path, import.meta.url);
  if (url.protocol === 'file:') return (await import('node:fs/promises')).readFile(url, 'utf8');
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${path} not found`);
  return response.text();
}

export async function readBytes(path) {
  const url = new URL(path, import.meta.url);
  if (url.protocol === 'file:') return (await import('node:fs/promises')).readFile(url);
  return (await fetch(url)).arrayBuffer();
}

export function report() {
  const failures = results.filter((line) => line.startsWith('FAIL')).length;
  const text = [...results, `${results.length} tests, ${failures} failed`].join('\n');
  if (globalThis.document) {
    document.getElementById('results').textContent = text;
  } else {
    console.log(text);
    if (failures) process.exitCode = 1;
  }
}
