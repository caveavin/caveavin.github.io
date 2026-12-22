// Banc de test minimal, commun au navigateur et à Node.js.
const results = [];

export async function test(name, fn) {
  try { await fn(); results.push(`OK     ${name}`); } catch (e) { results.push(`ÉCHEC  ${name} : ${e.message}`); }
}

export function equal(a, b) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
}

export function throws(fn) {
  try { fn(); } catch { return; }
  throw new Error('aucune erreur levée');
}

export async function rejects(promise, text) {
  try { await promise; } catch (e) {
    if (!e.message.includes(text)) throw new Error(`message inattendu : ${e.message}`);
    return;
  }
  throw new Error('aucune erreur levée');
}

// Lit un fichier du dossier tests, dans le navigateur comme avec Node.js.
export async function read(path) {
  const url = new URL(path, import.meta.url);
  if (url.protocol === 'file:') return (await import('node:fs/promises')).readFile(url, 'utf8');
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${path} introuvable`);
  return response.text();
}

export function report(id) {
  const text = results.splice(0).join('\n');
  if (globalThis.document) {
    document.getElementById(id).textContent = text;
  } else {
    console.log(text);
    if (text.includes('ÉCHEC')) process.exitCode = 1;
  }
}
