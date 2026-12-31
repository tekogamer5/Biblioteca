// Vista "Biblioteca": listado tradicional con búsqueda, filtros, orden y agrupación
import { state, coverSrc, usedGenres, usedTopics, isEditor } from '../store.js';
import { html, raw, norm, cmp, $, debounce, STATUS, DIFFICULTY, plural, fmtDate, authorKey } from '../util.js';
import { coverHTML, stars, difficultyDots } from '../ui/bookart.js';
import { icon } from '../ui/icons.js';

const PREFS_KEY = 'biblioteca.listado';
const DEFAULTS = { q: '', status: '', genre: '', topic: '', diff: '', own: 'propios', sort: 'author', dir: 'asc', group: '', view: 'grid' };

const SORTS = {
  title: 'Título',
  author: 'Autor (apellido)',
  pages: 'Páginas',
  difficulty: 'Dificultad',
  rating: 'Calificación',
  year: 'Año de publicación',
  finished: 'Fecha de lectura',
  added: 'Fecha de registro',
  quotes: 'Número de citas',
};
const GROUPS = {
  '': 'Sin agrupar',
  status: 'Estado',
  genre: 'Género',
  topic: 'Tema',
  author: 'Autor',
  difficulty: 'Dificultad',
  readYear: 'Año de lectura',
  decade: 'Década de publicación',
};
const STATUS_ORDER = ['leyendo', 'por-leer', 'leido', 'abandonado'];

function loadPrefs() {
  try { return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(PREFS_KEY)) || {}) }; } catch { return { ...DEFAULTS }; }
}
const savePrefs = (p) => localStorage.setItem(PREFS_KEY, JSON.stringify({ ...p, q: '' }));

let prefs = loadPrefs();
let root = null;

const sortValue = {
  title: (b) => b.title,
  author: (b) => authorKey(b.authors[0]),
  pages: (b) => b.pages,
  difficulty: (b) => b.difficulty || null,
  rating: (b) => b.rating || null,
  year: (b) => b.year,
  finished: (b) => b.endDate || null,
  added: (b) => b.addedAt,
  quotes: (b) => b.quotes.length,
};

function sortBooks(list) {
  const get = sortValue[prefs.sort] || sortValue.title;
  const dir = prefs.dir === 'desc' ? -1 : 1;
  return list.slice().sort((a, b) => {
    const va = get(a), vb = get(b);
    const na = va == null || va === '', nb = vb == null || vb === '';
    if (na && nb) return cmp(a.title, b.title);
    if (na) return 1;
    if (nb) return -1;
    const r = typeof va === 'number' && typeof vb === 'number' ? va - vb : cmp(va, vb);
    return r * dir || cmp(a.title, b.title);
  });
}

function filterBooks() {
  const q = norm(prefs.q);
  return state.books.filter((b) => {
    if (prefs.own === 'propios' && b.wishlist) return false;
    if (prefs.own === 'deseos' && !b.wishlist) return false;
    if (prefs.status && b.status !== prefs.status) return false;
    if (prefs.genre && !b.genres.some((g) => norm(g) === norm(prefs.genre))) return false;
    if (prefs.topic && !b.topics.some((g) => norm(g) === norm(prefs.topic))) return false;
    if (prefs.diff && String(b.difficulty) !== prefs.diff) return false;
    if (q) {
      const hay = norm([b.title, b.subtitle, ...b.authors, ...b.genres, ...b.topics, b.publisher, b.isbn].join(' '));
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

function groupKeys(b) {
  switch (prefs.group) {
    case 'status': return [STATUS[b.status]];
    case 'genre': return b.genres.length ? b.genres : ['Sin género'];
    case 'topic': return b.topics.length ? b.topics : ['Sin tema'];
    case 'author': return b.authors.length ? b.authors : ['Autor sin registrar'];
    case 'difficulty': return [b.difficulty ? DIFFICULTY[b.difficulty] : 'Dificultad sin indicar'];
    case 'readYear': return [b.endDate ? b.endDate.slice(0, 4) : 'Sin fecha de lectura'];
    case 'decade': return [b.year ? `Década de ${Math.floor(b.year / 10) * 10}` : 'Año desconocido'];
    default: return [''];
  }
}

function groupOrder(a, b) {
  const tail = /^(Sin |Autor sin|Dificultad sin|Año desconocido)/;
  if (tail.test(a) !== tail.test(b)) return tail.test(a) ? 1 : -1;
  if (prefs.group === 'status') return STATUS_ORDER.indexOf(Object.keys(STATUS).find((k) => STATUS[k] === a)) - STATUS_ORDER.indexOf(Object.keys(STATUS).find((k) => STATUS[k] === b));
  if (prefs.group === 'difficulty') return DIFFICULTY.indexOf(a) - DIFFICULTY.indexOf(b);
  if (prefs.group === 'readYear' || prefs.group === 'decade') return cmp(b, a);
  return cmp(a, b);
}

function cardHTML(b) {
  return html`<a class="bk" href="#/libro/${b.id}">
    ${coverHTML(b, coverSrc(b), { fit: 'box' })}
    <div>
      <div class="bk-title">${b.title}</div>
      <div class="bk-author">${b.authors.join(', ')}</div>
    </div>
    <div class="bk-meta">
      <span class="status ${b.wishlist ? 'deseo' : b.status}">${b.wishlist ? 'Deseado' : STATUS[b.status]}</span>
      ${stars(b.rating)}
    </div>
  </a>`;
}

function tableHTML(list) {
  return html`<div class="tbl-wrap"><table class="tbl">
    <thead><tr>
      <th class="mini"><span class="sr-only">Portada</span></th><th>Título y autor</th>
      <th class="num">Páginas</th><th class="hide-sm">Dificultad</th><th class="hide-sm">Género</th>
      <th>Estado</th><th class="hide-sm">Calificación</th><th class="hide-sm">Terminado</th>
    </tr></thead>
    <tbody>${list.map((b) => html`<tr data-href="#/libro/${b.id}">
      <td class="mini">${coverHTML(b, coverSrc(b), { fit: 'box' })}</td>
      <td><div class="ttl"><a href="#/libro/${b.id}">${b.title}</a></div><div class="sub">${b.authors.join(', ')}</div></td>
      <td class="num">${b.pages || ''}</td>
      <td class="hide-sm">${b.difficulty ? difficultyDots(b.difficulty) : ''}</td>
      <td class="hide-sm">${b.genres.slice(0, 2).join(', ')}</td>
      <td><span class="status ${b.wishlist ? 'deseo' : b.status}">${b.wishlist ? 'Deseado' : STATUS[b.status]}</span></td>
      <td class="hide-sm">${stars(b.rating)}</td>
      <td class="hide-sm">${b.endDate ? fmtDate(b.endDate) : ''}</td>
    </tr>`)}</tbody>
  </table></div>`;
}

function resultsHTML() {
  const list = sortBooks(filterBooks());
  if (!state.books.length) {
    return html`<div class="empty"><h2>Todavía no hay libros</h2>
      <p>${isEditor() ? 'Agrega tu primer libro o importa una lista completa.' : 'Cuando se publique la biblioteca desde la PC, los libros aparecerán aquí.'}</p>
      ${isEditor() ? html`<div class="form-actions"><a class="btn primary" href="#/agregar">${icon('plus')} Agregar un libro</a><a class="btn" href="#/importar">${icon('listplus')} Importar una lista</a></div>` : ''}
    </div>`;
  }
  if (!list.length) {
    return html`<div class="empty"><h2>Ningún libro coincide</h2><p>Prueba con otra búsqueda o quita algún filtro.</p>
      <button type="button" class="btn" data-act="clear">Quitar filtros</button></div>`;
  }
  const count = html`<p class="result-count">${plural(list.length, 'libro', 'libros')}</p>`;
  const body = (items) => (prefs.view === 'table' ? tableHTML(items) : html`<div class="cover-grid">${items.map(cardHTML)}</div>`);
  if (!prefs.group) return html`${count}${body(list)}`;
  const groups = new Map();
  for (const b of list) for (const k of groupKeys(b)) {
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(b);
  }
  const keys = [...groups.keys()].sort(groupOrder);
  return html`${count}${keys.map((k) => html`<section>
    <h2 class="group-title">${k} <small>${groups.get(k).length}</small></h2>
    ${body(groups.get(k))}
  </section>`)}`;
}

function options(map, selected) {
  return Object.entries(map).map(([v, l]) => html`<option value="${v}" ${raw(v === selected ? 'selected' : '')}>${l}</option>`);
}

function toolbarHTML() {
  const genres = usedGenres();
  const topics = usedTopics();
  const hasWish = state.books.some((b) => b.wishlist);
  return html`<div class="toolbar" role="search">
    <label class="search"><span class="sr-only">Buscar</span>${icon('search')}
      <input type="search" name="q" value="${prefs.q}" placeholder="Buscar por título, autor, género o tema" autocomplete="off"></label>
    ${hasWish ? html`<select name="own" aria-label="Qué libros mostrar">${options({ propios: 'Mis libros', deseos: 'Lista de deseos', todos: 'Todos' }, prefs.own)}</select>` : ''}
    <select name="status" aria-label="Estado">${options({ '': 'Cualquier estado', ...STATUS }, prefs.status)}</select>
    ${genres.length ? html`<select name="genre" aria-label="Género">${options({ '': 'Todos los géneros', ...Object.fromEntries(genres.map((g) => [g.value, `${g.value} (${g.n})`])) }, prefs.genre)}</select>` : ''}
    ${topics.length ? html`<select name="topic" aria-label="Tema">${options({ '': 'Todos los temas', ...Object.fromEntries(topics.map((g) => [g.value, `${g.value} (${g.n})`])) }, prefs.topic)}</select>` : ''}
    <select name="diff" aria-label="Dificultad">${options({ '': 'Cualquier dificultad', 1: DIFFICULTY[1], 2: DIFFICULTY[2], 3: DIFFICULTY[3], 4: DIFFICULTY[4], 5: DIFFICULTY[5] }, prefs.diff)}</select>
  </div>
  <div class="toolbar">
    <div class="sort">
      <label class="sr-only" for="sort-sel">Ordenar por</label>
      <select id="sort-sel" name="sort">${options(Object.fromEntries(Object.entries(SORTS).map(([k, v]) => [k, `Ordenar: ${v.toLowerCase()}`])), prefs.sort)}</select>
      <button type="button" class="icon-btn" data-act="dir" aria-label="${prefs.dir === 'asc' ? 'Orden ascendente' : 'Orden descendente'}" title="Invertir el orden">${icon(prefs.dir === 'asc' ? 'sortasc' : 'sortdesc')}</button>
    </div>
    <select name="group" aria-label="Agrupar">${options(Object.fromEntries(Object.entries(GROUPS).map(([k, v]) => [k, k ? `Agrupar: ${v.toLowerCase()}` : v])), prefs.group)}</select>
    <span class="grow"></span>
    <div class="toggle-group" role="group" aria-label="Presentación">
      <button type="button" data-view="grid" aria-pressed="${prefs.view === 'grid'}" title="Portadas">${icon('grid')}<span class="sr-only">Portadas</span></button>
      <button type="button" data-view="table" aria-pressed="${prefs.view === 'table'}" title="Lista">${icon('list')}<span class="sr-only">Lista</span></button>
    </div>
  </div>`;
}

function drawResults() {
  const box = root?.querySelector('.results-box');
  if (box) box.innerHTML = String(resultsHTML());
}

export function render(main, { query }) {
  root = main;
  prefs = loadPrefs();
  if (query?.get('q') != null) prefs.q = query.get('q');
  for (const k of ['genre', 'topic', 'status']) if (query?.get(k)) { prefs[k] = query.get(k); prefs.own = 'todos'; }
  main.innerHTML = String(html`<div class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">Biblioteca</h1>
        <p class="page-sub">Todos tus libros, con distintas formas de ordenarlos.</p>
      </div>
      ${isEditor() ? html`<div class="form-actions" style="margin:0"><a class="btn" href="#/importar">${icon('listplus')} Importar lista</a><a class="btn primary" href="#/agregar">${icon('plus')} Agregar libro</a></div>` : ''}
    </div>
    <details class="filters" ${raw(window.innerWidth > 760 ? 'open' : '')}>
      <summary>${icon('filter')} Buscar, filtrar y ordenar</summary>
      <div class="toolbar-box">${toolbarHTML()}</div>
    </details>
    <div class="results-box">${resultsHTML()}</div>
  </div>`);

  const onInput = debounce(() => drawResults(), 160);
  main.addEventListener('input', (e) => {
    if (e.target.name === 'q') { prefs.q = e.target.value; onInput(); }
  });
  main.addEventListener('change', (e) => {
    const n = e.target.name;
    if (n && n !== 'q' && n in DEFAULTS) {
      prefs[n] = e.target.value;
      savePrefs(prefs);
      drawResults();
    }
  });
  main.addEventListener('click', (e) => {
    const t = e.target.closest('button, tr[data-href]');
    if (!t) return;
    if (t.matches('tr[data-href]')) {
      if (!e.target.closest('a')) location.hash = t.dataset.href;
      return;
    }
    if (t.dataset.view) {
      prefs.view = t.dataset.view;
      savePrefs(prefs);
      main.querySelector('.toolbar-box').innerHTML = String(toolbarHTML());
      drawResults();
    } else if (t.dataset.act === 'dir') {
      prefs.dir = prefs.dir === 'asc' ? 'desc' : 'asc';
      savePrefs(prefs);
      main.querySelector('.toolbar-box').innerHTML = String(toolbarHTML());
      drawResults();
    } else if (t.dataset.act === 'clear') {
      prefs = { ...DEFAULTS, view: prefs.view, sort: prefs.sort, dir: prefs.dir, group: prefs.group };
      savePrefs(prefs);
      main.querySelector('.toolbar-box').innerHTML = String(toolbarHTML());
      drawResults();
    }
  });
  return () => { root = null; };
}
