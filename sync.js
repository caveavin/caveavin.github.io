// Synchronisation avec un fichier JSON placé dans un dépôt GitHub privé.
import { canonical, merge, parseBackup } from './model.js';

const API = 'https://api.github.com';
const FILE = 'cave.json';
const ATTEMPTS = 4;

export const isRepo = (repo) => /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo) && !/\/\.{1,2}$/.test(repo);

// Fusionne l'état local avec le fichier distant, l'envoie si nécessaire et renvoie le résultat.
export async function synchronize(state, { repo, token }, request = (...args) => fetch(...args), parse = parseBackup) {
  if (!isRepo(repo)) throw new Error('Le dépôt doit être indiqué sous la forme propriétaire/nom.');

  const call = async (path, options = {}) => {
    try {
      return await request(`${API}/repos/${repo}${path}`, {
        ...options,
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
    } catch {
      throw Object.assign(new Error('GitHub est injoignable. Les modifications restent sur cet appareil.'), { offline: true });
    }
  };

  const info = await call('');
  if (!info.ok) throw failure(info.status);
  // La cave ne doit jamais partir dans un dépôt que tout le monde peut lire.
  if ((await info.json()).private !== true) {
    throw new Error('Synchronisation refusée : ce dépôt est public. Utilisez un dépôt privé.');
  }

  const put = (path, content, message, sha) => call(`/contents/${path}`, {
    method: 'PUT',
    body: JSON.stringify({ message, content, sha }),
  });

  // Avant de convertir le fichier partagé, en garde une copie intacte. Sans copie, pas de conversion.
  const keepOriginal = async (version, content) => {
    const path = `cave-v${version}.json`;
    const exists = async () => {
      const response = await call(`/contents/${path}`);
      if (!response.ok && response.status !== 404) throw failure(response.status);
      return response.ok;
    };
    if (await exists()) return;
    const saved = await put(path, content, `Copie du format ${version} avant conversion`);
    if (!saved.ok && !(await exists())) throw failure(saved.status, true);
  };

  let merged = state;
  for (let i = 0; i < ATTEMPTS; i++) {
    const response = await call(`/contents/${FILE}`);
    let sha;
    let remote = null;
    let original = null;
    if (response.ok) {
      const file = await response.json();
      sha = file.sha;
      try {
        const text = decode(file.content);
        remote = parse(text);
        original = { version: JSON.parse(text).version, content: file.content.replace(/\s/g, '') };
      } catch (error) {
        if (error.newer) {
          throw Object.assign(new Error("La cave partagée utilise un format plus récent. Mettez l'application à jour : "
            + 'vos modifications restent en attente sur cet appareil.'), { newer: true });
        }
        throw new Error(`Le fichier ${FILE} du dépôt est illisible. Il n'a pas été modifié.`);
      }
      merged = merge(merged, remote);
    } else if (response.status !== 404) {
      throw failure(response.status);
    }
    if (remote && canonical(remote) === canonical(merged)) return merged;

    if (original && original.version < merged.version) await keepOriginal(original.version, original.content);
    const saved = await put(FILE, encode(JSON.stringify(merged, null, 1)), 'Mise à jour de la cave', sha);
    if (saved.ok) return merged;
    // 409 ou 422 : l'autre téléphone a écrit entre-temps, on relit et on recommence.
    if (saved.status !== 409 && saved.status !== 422) throw failure(saved.status, true);
  }
  throw new Error("L'autre appareil modifie la cave en même temps. Réessayez dans un instant.");
}

function failure(status, writing = false) {
  if (status === 401) return new Error('Jeton refusé : il est erroné, expiré ou révoqué.');
  if (writing && (status === 403 || status === 404)) return new Error("Le jeton ne permet pas d'écrire dans ce dépôt.");
  if (status === 404) return new Error('Dépôt introuvable, ou jeton sans accès à ce dépôt.');
  if (status === 403 || status === 429) return new Error("Accès refusé par GitHub : droits insuffisants ou trop de requêtes.");
  return new Error(`Erreur de GitHub (${status}). Réessayez plus tard.`);
}

function encode(text) {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

const decode = (base64) => new TextDecoder().decode(Uint8Array.from(atob(base64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
