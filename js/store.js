// Estado de la biblioteca y persistencia.
// Modo editor (PC): los datos viven en IndexedDB y se publican a GitHub.
// Modo lectura (celular u otros): se lee data/library.json publicado en GitHub Pages.
import * as idb from './idb.js';
import {
  uid, nowISO, splitList, toInt, STATUS_KEYS, cmp, norm, uniq,
  hexToRgb, rgbToHsl, blobToDataURL, dataURLToBlob, authorKey,
} from './util.js';
import { itemWidth, spineMetrics } from './ui/bookart.js';
import { gitBlobSha } from './github.js';

const MODE_KEY = 'biblioteca.modo';
const DEVICE_KEY = 'biblioteca.dispositivo';

export const DEFAULT_SETTINGS = {
  title: 'Mi biblioteca',
  wall: 'durazno',
  shelfStyle: 'mueble',
  spineTitles: true,
  publishNotes: true,
  recLang: 'spa',
};

export const state = {
  mode: localStorage.getItem(MODE_KEY) === 'editor' ? 'editor' : 'viewer',
  books: [],
  byId: new Map(),
  layout: null,
  settings: { ...DEFAULT_SETTINGS },
  publish: { dirty: false, lastPublishedAt: null, lastCommitUrl: '' },
  publishedAt: null,
  loadError: null,
  shelfCapacity: 1020,
  shelfHeight: 200,
};

export const isEditor = () => state.mode === 'editor';
export const getBook = (id) => state.byId.get(id);

// ---------- Eventos ----------
const listeners = new Set();
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(type) {
  listeners.forEach((fn) => {
    try { fn(type); } catch (e) { console.error(e); }
  });
}

// ---------- Preferencias del dispositivo (no se publican) ----------
export function devicePrefs() {
  try { return JSON.parse(localStorage.getItem(DEVICE_KEY)) || {}; } catch { return {}; }
}
export function setDevicePrefs(patch) {
  localStorage.setItem(DEVICE_KEY, JSON.stringify({ ...devicePrefs(), ...patch }));
  emit('settings');
}
export const effectiveWall = () => devicePrefs().wall || state.settings.wall || 'durazno';

// ---------- Normalización ----------
const arr = (v) => (Array.isArray(v) ? v.filter((x) => x != null && x !== '') : []);

export function normalizeBook(b = {}) {
  const now = nowISO();
  return {
    id: b.id || uid(),
    title: String(b.title || 'Sin título').trim(),
    subtitle: b.subtitle || '',
    authors: Array.isArray(b.authors) ? arr(b.authors) : splitList(b.authors || ''),
    year: toInt(b.year),
    editionYear: toInt(b.editionYear),
    publisher: b.publisher || '',
    isbn: b.isbn || '',
    language: b.language || '',
    pages: toInt(b.pages),
    genres: arr(b.genres),
    topics: arr(b.topics),
    difficulty: toInt(b.difficulty) || 0,
    status: STATUS_KEYS.includes(b.status) ? b.status : 'por-leer',
    rating: toInt(b.rating) || 0,
    startDate: b.startDate || '',
    endDate: b.endDate || '',
    format: b.format || 'fisico',
    wishlist: !!b.wishlist,
    description: b.description || '',
    cover: b.cover || null,
    coverColor: b.coverColor || '',
    spineColor: b.spineColor || '',
    spineStyle: Number.isInteger(b.spineStyle) ? b.spineStyle : null,
    quotes: arr(b.quotes).map((q) => ({
      id: q.id || uid(), text: q.text || '', page: q.page || '', tags: arr(q.tags),
      comment: q.comment || '', createdAt: q.createdAt || now,
    })),
    notes: arr(b.notes).map((n) => ({
      id: n.id || uid(), title: n.title || '', text: n.text || '',
      createdAt: n.createdAt || now, updatedAt: n.updatedAt || n.createdAt || now,
    })),
    subjects: arr(b.subjects),
    olKey: b.olKey || '',
    gbId: b.gbId || '',
    addedAt: b.addedAt || now,
    updatedAt: b.updatedAt || now,
  };
}

function setBooks(list) {
  state.books = list;
  state.byId = new Map(list.map((b) => [b.id, b]));
}

// ---------- Portadas ----------
const coverURLs = new Map();

export function coverSrc(book) {
  if (!book?.cover) return null;
  if (book.cover === 'local') return coverURLs.get(book.id) || null;
  return book.cover;
}

export async function getCoverBlob(id) {
  const rec = await idb.get('covers', id);
  return rec?.blob || null;
}

function revokeAll() {
  coverURLs.forEach((u) => URL.revokeObjectURL(u));
  coverURLs.clear();
}

// ---------- Carga ----------
export async function init() {
  if (isEditor()) await loadLocal();
  else await loadPublished();
}

async function loadLocal() {
  const [books, layoutRec, settingsRec, publishRec, covers] = await Promise.all([
    idb.getAll('books'), idb.get('meta', 'layout'), idb.get('meta', 'settings'),
    idb.get('meta', 'publish'), idb.getAll('covers'),
  ]);
  setBooks(books.map(normalizeBook));
  state.layout = layoutRec?.value || null;
  state.settings = { ...DEFAULT_SETTINGS, ...(settingsRec?.value || {}) };
  state.publish = { dirty: false, lastPublishedAt: null, lastCommitUrl: '', ...(publishRec?.value || {}) };
  revokeAll();
  for (const c of covers) if (c.blob) coverURLs.set(c.id, URL.createObjectURL(c.blob));
  state.loadError = null;
}

export async function fetchPublished() {
  const r = await fetch('data/library.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(`No se encontró data/library.json (${r.status})`);
  return r.json();
}

async function loadPublished() {
  try {
    const data = await fetchPublished();
    setBooks((data.books || []).map(normalizeBook));
    state.layout = data.layout || null;
    state.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
    state.publishedAt = data.publishedAt || null;
    state.loadError = null;
  } catch (e) {
    console.warn(e);
    setBooks([]);
    state.loadError = e;
  }
}

export async function reloadPublished() {
  await loadPublished();
  emit('books');
}

// ---------- Guardado ----------
async function markDirty() {
  state.publish.dirty = true;
  await idb.put('meta', { key: 'publish', value: state.publish });
  emit('publish');
}

export async function markPublished(info) {
  state.publish = { ...state.publish, dirty: false, lastPublishedAt: nowISO(), ...info };
  await idb.put('meta', { key: 'publish', value: state.publish });
  emit('publish');
}

export async function saveBook(book) {
  const b = normalizeBook(book);
  b.updatedAt = nowISO();
  const exists = state.byId.has(b.id);
  await idb.put('books', b);
  if (exists) state.books = state.books.map((x) => (x.id === b.id ? b : x));
  else state.books.push(b);
  state.byId.set(b.id, b);
  reconcileLayout();
  await markDirty();
  emit('books');
  return b;
}

export async function deleteBook(id) {
  await idb.del('books', id);
  await idb.del('covers', id);
  if (coverURLs.has(id)) { URL.revokeObjectURL(coverURLs.get(id)); coverURLs.delete(id); }
  state.books = state.books.filter((b) => b.id !== id);
  state.byId.delete(id);
  reconcileLayout();
  await markDirty();
  emit('books');
}

/** Guarda la imagen de portada (Blob) y deja el libro apuntando a ella. */
export async function setCoverBlob(id, blob) {
  await idb.put('covers', { id, blob });
  if (coverURLs.has(id)) URL.revokeObjectURL(coverURLs.get(id));
  coverURLs.set(id, URL.createObjectURL(blob));
}

export async function removeCoverBlob(id) {
  await idb.del('covers', id);
  if (coverURLs.has(id)) { URL.revokeObjectURL(coverURLs.get(id)); coverURLs.delete(id); }
}

export async function saveSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  if (isEditor()) {
    await idb.put('meta', { key: 'settings', value: state.settings });
    await markDirty();
  }
  emit('settings');
}

// ---------- Citas y notas ----------
export async function upsertQuote(bookId, quote) {
  const b = structuredClone(getBook(bookId));
  if (quote.id && b.quotes.some((q) => q.id === quote.id)) {
    b.quotes = b.quotes.map((q) => (q.id === quote.id ? { ...q, ...quote } : q));
  } else {
    b.quotes.push({ ...quote, id: uid(), createdAt: nowISO() });
  }
  return saveBook(b);
}
export async function deleteQuote(bookId, quoteId) {
  const b = structuredClone(getBook(bookId));
  b.quotes = b.quotes.filter((q) => q.id !== quoteId);
  return saveBook(b);
}
export async function upsertNote(bookId, note) {
  const b = structuredClone(getBook(bookId));
  if (note.id && b.notes.some((n) => n.id === note.id)) {
    b.notes = b.notes.map((n) => (n.id === note.id ? { ...n, ...note, updatedAt: nowISO() } : n));
  } else {
    b.notes.push({ ...note, id: uid(), createdAt: nowISO(), updatedAt: nowISO() });
  }
  return saveBook(b);
}
export async function deleteNote(bookId, noteId) {
  const b = structuredClone(getBook(bookId));
  b.notes = b.notes.filter((n) => n.id !== noteId);
  return saveBook(b);
}

// ---------- Vocabulario usado ----------
function collect(fn) {
  const counts = new Map();
  for (const b of state.books) for (const v of fn(b)) {
    const k = norm(v);
    if (!k) continue;
    const cur = counts.get(k) || { value: v, n: 0 };
    cur.n++;
    counts.set(k, cur);
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || cmp(a.value, b.value));
}
export const usedGenres = () => collect((b) => b.genres);
export const usedTopics = () => collect((b) => b.topics);
export const usedAuthors = () => collect((b) => b.authors);
export const usedQuoteTags = () => collect((b) => b.quotes.flatMap((q) => q.tags));
export const shelfBooks = () => state.books.filter((b) => !b.wishlist);

// ---------- Estantería ----------
function shelfUsed(shelf) {
  return shelf.items.reduce((s, it) => s + itemWidth(it, getBook, state.shelfHeight), 0);
}

/** Coloca un libro nuevo al final del estante con más espacio libre. */
function placeItem(layout, item) {
  const w = itemWidth(item, getBook, state.shelfHeight);
  let best = null, bestUsed = Infinity;
  for (const sh of layout.shelves) {
    const used = shelfUsed(sh);
    if (used + w <= state.shelfCapacity && used < bestUsed) { best = sh; bestUsed = used; }
  }
  if (!best) { layout.shelves.push({ items: [item] }); return; }
  // Los libros nuevos quedan antes de los adornos que cierran el estante
  let at = best.items.length;
  if (item.t !== 'd') while (at > 0 && best.items[at - 1].t === 'd') at--;
  best.items.splice(at, 0, item);
}

/** Asegura que cada libro propio esté en un estante (y solo una vez). */
export function reconcileLayout({ persist = true } = {}) {
  const layout = state.layout ? structuredClone(state.layout) : { shelves: [] };
  if (!Array.isArray(layout.shelves) || !layout.shelves.length) {
    layout.shelves = Array.from({ length: 3 }, () => ({ items: [] }));
  }
  const valid = new Set(shelfBooks().map((b) => b.id));
  const seen = new Set();
  let changed = !state.layout;
  for (const sh of layout.shelves) {
    const before = JSON.stringify(sh.items || []);
    sh.items = (sh.items || []).map((it) => {
      if (it?.t === 'b') {
        if (!valid.has(it.id) || seen.has(it.id)) return null;
        seen.add(it.id);
        return { t: 'b', id: it.id };
      }
      if (it?.t === 's') {
        const ids = (it.ids || []).filter((id) => {
          if (!valid.has(id) || seen.has(id)) return false;
          seen.add(id);
          return true;
        });
        return ids.length ? { t: 's', ids } : null;
      }
      if (it?.t === 'd' && it.kind) return { t: 'd', id: it.id || uid(), kind: it.kind };
      return null;
    }).filter(Boolean);
    if (JSON.stringify(sh.items) !== before) changed = true;
  }
  const missing = shelfBooks().filter((b) => !seen.has(b.id)).sort((a, b) => cmp(a.addedAt, b.addedAt));
  if (missing.length && !seen.size) {
    // Estantería nueva: reparte los libros de forma pareja entre los niveles
    const decos = layout.shelves.flatMap((sh) => sh.items);
    layout.shelves = balance(missing.map((b) => ({ t: 'b', id: b.id })), 3);
    for (const d of decos) placeItem(layout, d);
  } else {
    for (const b of missing) placeItem(layout, { t: 'b', id: b.id });
  }
  if (missing.length) changed = true;
  state.layout = layout;
  if (changed && persist && isEditor()) idb.put('meta', { key: 'layout', value: layout });
  return layout;
}

export async function saveLayout(layout) {
  state.layout = layout;
  if (isEditor()) {
    await idb.put('meta', { key: 'layout', value: layout });
    await markDirty();
  }
  emit('layout');
}

/** Acuesta un libro (lo apila sobre la pila vecina si la hay) o lo vuelve a poner de pie. */
export async function toggleLying(id) {
  const layout = structuredClone(state.layout || reconcileLayout());
  for (const sh of layout.shelves) {
    for (let i = 0; i < sh.items.length; i++) {
      const it = sh.items[i];
      if (it.t === 'b' && it.id === id) {
        const prev = sh.items[i - 1];
        if (prev && prev.t === 's' && prev.ids.length < 8) {
          prev.ids.unshift(id);
          sh.items.splice(i, 1);
        } else {
          sh.items[i] = { t: 's', ids: [id] };
        }
        return saveLayout(layout);
      }
      if (it.t === 's' && it.ids.includes(id)) {
        it.ids = it.ids.filter((x) => x !== id);
        if (it.ids.length) sh.items.splice(i + 1, 0, { t: 'b', id });
        else sh.items.splice(i, 1, { t: 'b', id });
        return saveLayout(layout);
      }
    }
  }
}

export function isLying(id) {
  return !!state.layout?.shelves.some((sh) => sh.items.some((it) => it.t === 's' && it.ids.includes(id)));
}

/** Guarda varios libros de una vez (importación rápida). */
export async function saveMany(list) {
  const books = list.map((b) => ({ ...normalizeBook(b), updatedAt: nowISO() }));
  await idb.putMany('books', books);
  for (const b of books) {
    if (state.byId.has(b.id)) state.books = state.books.map((x) => (x.id === b.id ? b : x));
    else state.books.push(b);
    state.byId.set(b.id, b);
  }
  reconcileLayout();
  await markDirty();
  emit('books');
  return books;
}

function hueKey(b) {
  const { h, s, l } = rgbToHsl(hexToRgb(spineMetrics(b).color));
  // Los tonos apagados (grises, cremas) van al final, de claro a oscuro
  return s < 0.18 ? 1000 + (1 - l) * 100 : h;
}
const STATUS_ORDER = { 'leyendo': 0, 'por-leer': 1, 'leido': 2, 'abandonado': 3 };

export const ARRANGEMENTS = {
  color: { label: 'Por color', cmp: (a, b) => hueKey(a) - hueKey(b) },
  autor: { label: 'Por autor', cmp: (a, b) => cmp(authorKey(a.authors[0]), authorKey(b.authors[0])) || cmp(a.year || 0, b.year || 0) || cmp(a.title, b.title) },
  titulo: { label: 'Por título', cmp: (a, b) => cmp(a.title, b.title) },
  genero: { label: 'Por género', cmp: (a, b) => cmp(a.genres[0] || '~', b.genres[0] || '~') || cmp(authorKey(a.authors[0]), authorKey(b.authors[0])) },
  altura: { label: 'Por altura', cmp: (a, b) => spineMetrics(b).height - spineMetrics(a).height },
  grosor: { label: 'Por grosor (páginas)', cmp: (a, b) => (b.pages || 0) - (a.pages || 0) },
  estado: { label: 'Por estado de lectura', cmp: (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || cmp(authorKey(a.authors[0]), authorKey(b.authors[0])) },
  lectura: { label: 'Por fecha de lectura', cmp: (a, b) => cmp(a.endDate || '9999', b.endDate || '9999') },
};

/** Reparte elementos en estantes con anchos parecidos, sin pasarse de la capacidad. */
function balance(items, minShelves) {
  const widths = items.map((it) => itemWidth(it, getBook, state.shelfHeight));
  const total = widths.reduce((a, b) => a + b, 0);
  const cap = state.shelfCapacity;
  const n = Math.max(minShelves, Math.ceil(total / (cap * 0.78)) || 1);
  const target = total / n;
  const shelves = Array.from({ length: n }, () => ({ items: [] }));
  let row = 0, used = 0;
  items.forEach((it, i) => {
    const w = widths[i];
    if (row < n - 1 && used > 0 && (used + w - target > w / 2 || used + w > cap)) { row++; used = 0; }
    shelves[row].items.push(it);
    used += w;
  });
  return shelves;
}

/** Reparte los libros de forma equilibrada entre los estantes según un criterio. */
export function arrangedLayout(key) {
  const books = shelfBooks().slice().sort(ARRANGEMENTS[key].cmp);
  const current = state.layout || { shelves: [] };
  const decos = [];
  current.shelves.forEach((sh, i) => sh.items.forEach((it) => { if (it.t === 'd') decos.push({ it, i }); }));
  const layout = { shelves: balance(books.map((b) => ({ t: 'b', id: b.id })), current.shelves.length || 3) };
  const n = layout.shelves.length;
  for (const { it, i } of decos) {
    const sh = layout.shelves[Math.min(i, n - 1)];
    if (shelfUsed(sh) + itemWidth(it, getBook, state.shelfHeight) <= state.shelfCapacity) sh.items.push(it);
    else placeItem(layout, it);
  }
  return layout;
}

// ---------- Copias de seguridad ----------
export async function exportBackup() {
  const covers = new Map((await idb.getAll('covers')).map((c) => [c.id, c.blob]));
  const books = [];
  for (const b of state.books) {
    const copy = structuredClone(b);
    if (b.cover === 'local' && covers.has(b.id)) copy.coverData = await blobToDataURL(covers.get(b.id));
    books.push(copy);
  }
  return {
    app: 'mi-biblioteca', kind: 'backup', version: 1, exportedAt: nowISO(),
    settings: state.settings, layout: state.layout, books,
  };
}

/** Reemplaza los datos locales con una copia (respaldo o biblioteca publicada). */
export async function importData(data, { onProgress } = {}) {
  if (!data || !Array.isArray(data.books)) throw new Error('El archivo no tiene el formato de una biblioteca.');
  const books = [];
  const covers = [];
  let i = 0;
  for (const rawBook of data.books) {
    const b = normalizeBook(rawBook);
    if (rawBook.coverData) {
      covers.push({ id: b.id, blob: await dataURLToBlob(rawBook.coverData) });
      b.cover = 'local';
    } else if (b.cover && b.cover !== 'local' && !/^https?:/i.test(b.cover)) {
      try {
        const r = await fetch(b.cover);
        if (r.ok) { covers.push({ id: b.id, blob: await r.blob() }); b.cover = 'local'; } else b.cover = null;
      } catch { b.cover = null; }
    } else if (b.cover === 'local') {
      b.cover = null;
    }
    books.push(b);
    onProgress?.(++i, data.books.length);
  }
  await idb.clear('books');
  await idb.clear('covers');
  await idb.putMany('books', books);
  if (covers.length) await idb.putMany('covers', covers);
  await idb.put('meta', { key: 'layout', value: data.layout || null });
  await idb.put('meta', { key: 'settings', value: { ...DEFAULT_SETTINGS, ...(data.settings || {}) } });
  await loadLocal();
  reconcileLayout();
  await markDirty();
  emit('books');
}

// ---------- Publicación ----------
function publicSettings() {
  const { title, wall, shelfStyle, spineTitles, recLang } = state.settings;
  return { title, wall, shelfStyle, spineTitles, recLang };
}

/** Archivos que se suben al repositorio: data/library.json y una imagen por portada. */
export async function buildPublishFiles() {
  const covers = new Map((await idb.getAll('covers')).map((c) => [c.id, c.blob]));
  const files = [];
  const books = [];
  for (const b of state.books) {
    const copy = structuredClone(b);
    if (!state.settings.publishNotes) copy.notes = [];
    if (b.cover === 'local') {
      const blob = covers.get(b.id);
      if (blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const path = `data/covers/${b.id}.jpg`;
        const sha = await gitBlobSha(bytes);
        files.push({ path, bytes, sha });
        copy.cover = `${path}?v=${sha.slice(0, 8)}`;
      } else {
        copy.cover = null;
      }
    }
    books.push(copy);
  }
  const data = {
    app: 'mi-biblioteca', kind: 'published', version: 1, publishedAt: nowISO(),
    settings: publicSettings(), layout: state.layout, books,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(data, null, 1) + '\n');
  files.push({ path: 'data/library.json', bytes, sha: await gitBlobSha(bytes) });
  return files;
}

// ---------- Modo del dispositivo ----------
export async function localBookCount() {
  return (await idb.getAll('books')).length;
}

/** Convierte este dispositivo en editor. source: 'published' | 'local' | 'empty'. */
export async function activateEditor(source) {
  localStorage.setItem(MODE_KEY, 'editor');
  state.mode = 'editor';
  if (source === 'published') {
    let data = { books: [] };
    try { data = await fetchPublished(); } catch { /* biblioteca nueva */ }
    await importData(data);
    state.publish = { dirty: false, lastPublishedAt: data.publishedAt || null, lastCommitUrl: '' };
    await idb.put('meta', { key: 'publish', value: state.publish });
  } else if (source === 'empty') {
    await wipeLocal();
    await loadLocal();
  } else {
    await loadLocal();
  }
  try { await navigator.storage?.persist?.(); } catch { /* opcional */ }
  emit('mode');
}

export async function deactivateEditor() {
  localStorage.removeItem(MODE_KEY);
  state.mode = 'viewer';
  revokeAll();
  await loadPublished();
  emit('mode');
}

export async function wipeLocal() {
  await Promise.all(['books', 'covers', 'meta'].map((s) => idb.clear(s)));
  revokeAll();
}

export function allQuotes() {
  return state.books.flatMap((b) => b.quotes.map((q) => ({ ...q, book: b })));
}

export { uniq };
