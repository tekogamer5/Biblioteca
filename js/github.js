// Publicación en GitHub: sube data/library.json y las portadas en un solo commit
// usando la API de Git (blobs, árbol, commit y referencia).
import { bytesToBase64 } from './util.js';

const CFG_KEY = 'biblioteca.github';
const API = 'https://api.github.com';

export function getConfig() {
  try {
    return { owner: '', repo: '', branch: 'main', token: '', ...(JSON.parse(localStorage.getItem(CFG_KEY)) || {}) };
  } catch {
    return { owner: '', repo: '', branch: 'main', token: '' };
  }
}

export function setConfig(cfg) {
  localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
}

export const isConfigured = (cfg = getConfig()) => !!(cfg.owner && cfg.repo && cfg.token);

/** Intenta deducir usuario y repositorio cuando la app corre en usuario.github.io/repositorio */
export function guessFromLocation() {
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  if (!m) return {};
  const repo = location.pathname.split('/').filter(Boolean)[0] || `${m[1]}.github.io`;
  return { owner: m[1], repo };
}

/** SHA-1 al estilo git ("blob <tamaño>\0<contenido>") para saber si un archivo cambió. */
export async function gitBlobSha(bytes) {
  const head = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head, 0);
  all.set(bytes, head.length);
  const digest = await crypto.subtle.digest('SHA-1', all);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function explain(status, body) {
  if (status === 401) return 'GitHub rechazó el token. Revisa que esté bien copiado y que no haya vencido.';
  if (status === 403) return 'El token no tiene permiso de escritura. Dale acceso "Contents: Read and write" a este repositorio.';
  if (status === 404) return 'No se encontró el repositorio o la rama. Revisa usuario, repositorio y rama (y que el token tenga acceso a ese repositorio).';
  if (status === 409) return 'El repositorio está vacío. Sube primero los archivos de la app.';
  if (status === 422) return 'GitHub no aceptó el cambio. Vuelve a intentarlo en unos segundos.';
  return `Error de GitHub (${status}). ${body?.message || ''}`.trim();
}

async function gh(cfg, path, { method = 'GET', body } = {}) {
  let r;
  try {
    r = await fetch(API + path, {
      method,
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new GitHubError(0, 'No hay conexión con GitHub. Revisa tu internet.');
  }
  let data = null;
  try { data = await r.json(); } catch { /* sin cuerpo */ }
  if (!r.ok) throw new GitHubError(r.status, explain(r.status, data));
  return data;
}

const repoPath = (cfg) => `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;

export async function testConnection(cfg) {
  const repo = await gh(cfg, repoPath(cfg));
  if (repo.permissions && !repo.permissions.push) {
    throw new GitHubError(403, explain(403));
  }
  await gh(cfg, `${repoPath(cfg)}/git/ref/heads/${encodeURIComponent(cfg.branch || 'main')}`);
  return { private: repo.private, url: repo.html_url, pages: repo.has_pages };
}

/**
 * Publica los archivos en un solo commit. Solo sube los que cambiaron y borra
 * las portadas que ya no se usan. files: [{ path, bytes, sha }]
 */
export async function publishFiles(cfg, files, { message, onStep } = {}) {
  const base = repoPath(cfg);
  const branch = encodeURIComponent(cfg.branch || 'main');
  onStep?.('Consultando el repositorio…');
  const ref = await gh(cfg, `${base}/git/ref/heads/${branch}`);
  const commit = await gh(cfg, `${base}/git/commits/${ref.object.sha}`);
  const tree = await gh(cfg, `${base}/git/trees/${commit.tree.sha}?recursive=1`);
  const existing = new Map((tree.tree || []).filter((t) => t.type === 'blob').map((t) => [t.path, t.sha]));

  const entries = [];
  const changed = files.filter((f) => existing.get(f.path) !== f.sha);
  let n = 0;
  for (const f of changed) {
    onStep?.(`Subiendo ${++n} de ${changed.length}…`);
    const blob = await gh(cfg, `${base}/git/blobs`, {
      method: 'POST',
      body: { content: bytesToBase64(f.bytes), encoding: 'base64' },
    });
    entries.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const keep = new Set(files.map((f) => f.path));
  for (const path of existing.keys()) {
    if (path.startsWith('data/covers/') && /\.(jpe?g|png|webp)$/i.test(path) && !keep.has(path)) {
      entries.push({ path, mode: '100644', type: 'blob', sha: null });
    }
  }
  if (!entries.length) return { changed: 0, url: null };

  onStep?.('Creando el commit…');
  const newTree = await gh(cfg, `${base}/git/trees`, { method: 'POST', body: { base_tree: commit.tree.sha, tree: entries } });
  const newCommit = await gh(cfg, `${base}/git/commits`, {
    method: 'POST',
    body: { message: message || 'Actualizar biblioteca', tree: newTree.sha, parents: [ref.object.sha] },
  });
  await gh(cfg, `${base}/git/refs/heads/${branch}`, { method: 'PATCH', body: { sha: newCommit.sha } });
  return { changed: entries.length, url: newCommit.html_url || `https://github.com/${cfg.owner}/${cfg.repo}/commit/${newCommit.sha}` };
}
