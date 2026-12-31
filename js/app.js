// Arranque de la app: barra superior, navegación, tema y registro del service worker
import * as store from './store.js';
import { state, isEditor } from './store.js';
import { icon } from './ui/icons.js';
import { html, raw, $, fmtRelative } from './util.js';
import { toast } from './ui/modal.js';
import { isConfigured } from './github.js';
import { publishNow, isPublishing } from './publish.js';

const ROUTES = [
  { re: /^\/?$/, view: 'shelf' },
  { re: /^\/estante$/, view: 'shelf' },
  { re: /^\/biblioteca$/, view: 'library' },
  { re: /^\/libro\/([^/]+)$/, view: 'book' },
  { re: /^\/libro\/([^/]+)\/editar$/, view: 'edit', editor: true },
  { re: /^\/agregar$/, view: 'add', editor: true },
  { re: /^\/importar$/, view: 'bulk', editor: true },
  { re: /^\/citas$/, view: 'quotes' },
  { re: /^\/resumen$/, view: 'stats' },
  { re: /^\/descubrir$/, view: 'discover' },
  { re: /^\/ajustes$/, view: 'settings' },
];

const VIEWS = {
  shelf: () => import('./views/shelf.js'),
  library: () => import('./views/library.js'),
  book: () => import('./views/book.js'),
  edit: () => import('./views/editor.js'),
  add: () => import('./views/editor.js'),
  bulk: () => import('./views/bulk.js'),
  quotes: () => import('./views/quotes.js'),
  stats: () => import('./views/stats.js'),
  discover: () => import('./views/discover.js'),
  settings: () => import('./views/settings.js'),
};

const NAV = [
  { view: 'shelf', href: '#/', label: 'Estante', icon: 'shelf' },
  { view: 'library', href: '#/biblioteca', label: 'Biblioteca', icon: 'library' },
  { view: 'quotes', href: '#/citas', label: 'Citas', icon: 'quote' },
  { view: 'stats', href: '#/resumen', label: 'Resumen', icon: 'chart' },
  { view: 'discover', href: '#/descubrir', label: 'Descubrir', icon: 'compass' },
];
const NAV_OF = { book: 'library', edit: 'library', add: 'library', bulk: 'library' };

const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="27" width="28" height="3.2" rx="1" fill="#A65F38"/><rect x="4.5" y="9" width="5" height="18" rx="1" fill="#2C4770"/><rect x="10.5" y="5" width="6" height="22" rx="1" fill="#E07A3A"/><rect x="11.5" y="8" width="4" height="2" fill="#F3E6C8"/><rect x="17.5" y="11" width="4.5" height="16" rx="1" fill="#5E9B4C"/><rect x="24.6" y="8.5" width="4.6" height="18.6" rx="1" fill="#E3A83A" transform="rotate(-9 24.6 27)"/></svg>`;

let current = { view: null, mod: null, cleanup: null, path: null };

export function parseHash() {
  const raw0 = location.hash.replace(/^#/, '').split('#')[0] || '/';
  const [path, query = ''] = raw0.split('?');
  return { path: path || '/', query: new URLSearchParams(query) };
}

// ---------- Tema ----------
function applyTheme() {
  const wall = store.effectiveWall();
  document.body.dataset.wall = wall;
  document.body.classList.toggle('no-spine-titles', state.settings.spineTitles === false);
  const meta = document.querySelector('meta[name="theme-color"]');
  const colors = { durazno: '#FBEEE2', mostaza: '#FCF3DB', crema: '#F7F2E8', noche: '#1B2130' };
  if (meta) meta.content = colors[wall] || colors.durazno;
}

// ---------- Barra superior ----------
function publishPill() {
  if (!isEditor()) {
    return html`<a class="pill readonly" href="#/ajustes" title="Este dispositivo solo muestra la biblioteca publicada">${icon('eye')} Solo lectura</a>`;
  }
  if (!state.books.length) return '';
  if (!isConfigured()) {
    return state.publish.dirty
      ? html`<a class="pill" href="#/ajustes#publicar">${icon('publish')} Publicar en GitHub</a>`
      : '';
  }
  if (isPublishing()) return html`<span class="pill">${raw('<span class="spinner" style="width:12px;height:12px;border-width:2px"></span>')} Publicando…</span>`;
  if (state.publish.dirty) {
    return html`<button type="button" class="pill dirty" data-publish title="Subir los cambios para verlos en el celular">Publicar cambios</button>`;
  }
  return state.publish.lastPublishedAt
    ? html`<span class="pill" title="Todo está publicado">${icon('check')} Publicado ${fmtRelative(state.publish.lastPublishedAt)}</span>`
    : '';
}

function renderTopbar() {
  const bar = $('#topbar');
  const active = NAV_OF[current.view] || current.view;
  bar.innerHTML = String(html`
    <a class="brand" href="#/">${raw(LOGO)}<span>${state.settings.title || 'Mi biblioteca'}</span></a>
    <nav class="nav" aria-label="Secciones">
      ${NAV.map((n) => html`<a href="${n.href}" ${raw(active === n.view ? 'aria-current="page"' : '')}>${icon(n.icon)}<span>${n.label}</span></a>`)}
    </nav>
    <div class="top-actions">
      ${publishPill()}
      ${isEditor() ? html`<a class="btn primary small" href="#/agregar">${icon('plus')} <span class="hide-sm">Agregar libro</span></a>` : ''}
      <a class="icon-btn" href="#/ajustes" aria-label="Ajustes" title="Ajustes" ${raw(current.view === 'settings' ? 'aria-current="page"' : '')}>${icon('settings')}</a>
    </div>`);
  const tab = $('#tabbar');
  tab.innerHTML = String(html`${NAV.map((n) => html`<a href="${n.href}" ${raw(active === n.view ? 'aria-current="page"' : '')}>${icon(n.icon)}<span>${n.label}</span></a>`)}`);
}

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-publish]');
  if (!btn) return;
  e.preventDefault();
  const p = publishNow();
  renderTopbar();
  try {
    const res = await p;
    toast(res.changed
      ? 'Publicado. El celular verá los cambios en uno o dos minutos.'
      : 'No había cambios nuevos que publicar.');
  } catch (err) {
    toast(err.message, { kind: 'err', timeout: 8000 });
  }
  renderTopbar();
});

// ---------- Rutas ----------
async function route() {
  const { path } = parseHash();
  let match = null, params = [];
  for (const r of ROUTES) {
    const m = path.match(r.re);
    if (m) { match = r; params = m.slice(1).map(decodeURIComponent); break; }
  }
  if (!match || (match.editor && !isEditor())) {
    location.replace('#/');
    return;
  }
  const mod = await VIEWS[match.view]();
  try { current.cleanup?.(); } catch (e) { console.error(e); }
  const main = $('#main');
  main.className = `view-${match.view}`;
  const host = freshHost(main);
  const samePage = current.path === path;
  current = { view: match.view, mod, cleanup: null, path, params };
  renderTopbar();
  const cleanup = await mod.render(host, { params, view: match.view, query: parseHash().query });
  current.cleanup = typeof cleanup === 'function' ? cleanup : null;
  if (!samePage) window.scrollTo(0, 0);
  const label = NAV.find((n) => n.view === (NAV_OF[match.view] || match.view))?.label;
  document.title = `${label ? label + ' · ' : ''}${state.settings.title || 'Mi biblioteca'}`;
}

/** Cada vista se dibuja en un contenedor nuevo, así sus eventos no se acumulan. */
function freshHost(main) {
  main.innerHTML = '';
  const host = document.createElement('div');
  host.className = 'view-host';
  main.appendChild(host);
  return host;
}

async function rerender() {
  if (!current.mod) return;
  const y = window.scrollY;
  try { current.cleanup?.(); } catch (e) { console.error(e); }
  const host = freshHost($('#main'));
  const cleanup = await current.mod.render(host, { params: current.params, view: current.view, query: parseHash().query, rerender: true });
  current.cleanup = typeof cleanup === 'function' ? cleanup : null;
  window.scrollTo(0, y);
}

store.subscribe((type) => {
  applyTheme();
  renderTopbar();
  if (type === 'mode') { route(); return; }
  if (type === 'books' && !isEditor()) precachePublished();
  if (type === 'publish') return;
  if (current.mod?.onStoreChange) current.mod.onStoreChange(type);
  else rerender();
});

window.addEventListener('hashchange', route);

// Si una imagen de portada falla, se muestra la portada generada
document.addEventListener('error', (e) => {
  const t = e.target;
  if (t instanceof HTMLImageElement) t.closest('.cover')?.classList.add('no-img');
}, true);

// En modo lectura, al volver a la app se buscan datos nuevos
let lastFetch = Date.now();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !isEditor() && Date.now() - lastFetch > 5 * 60 * 1000) {
    lastFetch = Date.now();
    store.reloadPublished();
  }
});

// ---------- Service worker (para instalarla y usarla sin internet) ----------
/** En modo lectura, deja guardada la biblioteca y sus portadas para usarlas sin internet. */
function precachePublished() {
  if (isEditor() || !('serviceWorker' in navigator)) return;
  const urls = ['data/library.json', ...state.books.map((b) => b.cover).filter((c) => c && !/^https?:/i.test(c))];
  navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ type: 'precache', urls })).catch(() => {});
}

function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    precachePublished();
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          toast('Hay una versión nueva de la app.', { action: { label: 'Recargar', fn: () => location.reload() } });
        }
      });
    });
  }).catch((e) => console.warn('Service worker no registrado', e));
}

async function boot() {
  applyTheme();
  renderTopbar();
  try {
    await store.init();
  } catch (e) {
    console.error(e);
    toast('No se pudieron cargar los datos de este dispositivo.', { kind: 'err' });
  }
  applyTheme();
  await route();
  registerSW();
}

boot();
