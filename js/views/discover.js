// Vista "Descubrir": tu próxima lectura, sugerencias externas y lista de deseos
import { state, isEditor, coverSrc, saveBook, setCoverBlob, normalizeBook, saveSettings } from '../store.js';
import { nextReads, discover } from '../recommend.js';
import { fetchImageBlob } from '../api.js';
import { processImage } from '../images.js';
import { suggestGenres } from '../genres.js';
import { html, raw, hash } from '../util.js';
import { coverHTML, stars } from '../ui/bookart.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/modal.js';

const CACHE_KEY = 'biblioteca.descubrir';
let online = null;
let variant = 0;
let root = null;

function signature(lang) {
  const s = state.books.map((b) => `${b.id}:${b.status}:${b.rating}:${b.genres.join('|')}`).join(',');
  return `${lang}:${hash(s)}:${variant}`;
}

function nextHTML() {
  const list = nextReads(state.books);
  if (!list.length) {
    return html`<p class="muted">Cuando tengas libros marcados como «Por leer», aquí te sugeriré cuál tomar primero según lo que más te ha gustado.</p>`;
  }
  return html`<div class="next-reads">${list.map(({ book: b, reasons }) => html`<a class="next-read" href="#/libro/${b.id}">
    ${coverHTML(b, coverSrc(b), { fit: 'box' })}
    <div>
      <div class="nr-title">${b.title}</div>
      <div class="muted" style="font-size:var(--fs-sm)">${b.authors.join(', ')}</div>
      ${reasons.slice(0, 2).map((r) => html`<div class="nr-why">${r}</div>`)}
    </div>
  </a>`)}</div>`;
}

function onlineHTML() {
  if (!navigator.onLine) return html`<p class="muted">Sin conexión. Las sugerencias externas necesitan internet.</p>`;
  if (!online) return html`<div class="loading"><span class="spinner"></span> Buscando ideas en Open Library…</div>`;
  if (online.error) return html`<p class="muted">No se pudo consultar Open Library. Intenta más tarde.</p>`;
  if (!online.seeds) return html`<p class="muted">Agrega géneros y autores a tus libros leídos para recibir sugerencias.</p>`;
  if (!online.groups.length) return html`<p class="muted">No encontré sugerencias nuevas con estos filtros. Prueba con «Cualquier idioma».</p>`;
  const editing = isEditor();
  const added = new Set(state.books.map((b) => b.olKey).filter(Boolean));
  return html`${online.groups.map((g, gi) => html`<div class="rec-group">
    <h3>${g.reason}</h3>
    <div class="rec-row">${g.items.map((r, i) => {
      const link = r.olKey ? `https://openlibrary.org${r.olKey}` : '';
      const pseudo = { id: r.olKey || r.title, title: r.title, authors: r.authors };
      return html`<div class="rec">
        ${link ? html`<a href="${link}" target="_blank" rel="noopener" aria-label="Ver ${r.title} en Open Library">${coverHTML(pseudo, r.covers[0].replace('-L.jpg', '-M.jpg'), { fit: 'box' })}</a>` : coverHTML(pseudo, r.covers[0], { fit: 'box' })}
        <div class="r-title">${r.title}</div>
        <div class="r-meta">${r.authors.slice(0, 2).join(', ')}${r.year ? `, ${r.year}` : ''}</div>
        <div class="r-actions">
          ${editing ? (added.has(r.olKey)
            ? html`<span class="muted" style="font-size:var(--fs-xs)">${icon('check')} En tu lista</span>`
            : html`<button type="button" class="btn small" data-wish="${gi}:${i}">${icon('heart')} Lo quiero</button>`) : ''}
          ${link ? html`<a class="icon-btn small" href="${link}" target="_blank" rel="noopener" title="Ver en Open Library" aria-label="Ver ${r.title} en Open Library">${icon('external')}</a>` : ''}
        </div>
      </div>`;
    })}</div>
  </div>`)}`;
}

function wishHTML() {
  const wish = state.books.filter((b) => b.wishlist);
  if (!wish.length) return '';
  return html`<section class="rec-section">
    <header><div><h2 class="section-title">Tu lista de deseos</h2>
      <p class="muted">Libros que quieres conseguir. Cuando lo tengas, pásalo a tu estante.</p></div></header>
    <div class="cover-grid">${wish.map((b) => html`<div class="bk">
      <a href="#/libro/${b.id}" style="color:inherit;text-decoration:none;display:grid;gap:.55rem">
        ${coverHTML(b, coverSrc(b), { fit: 'box' })}
        <div><div class="bk-title">${b.title}</div><div class="bk-author">${b.authors.join(', ')}</div></div>
      </a>
      ${isEditor() ? html`<button type="button" class="btn small" data-own="${b.id}">${icon('shelf')} Ya lo tengo</button>` : stars(b.rating)}
    </div>`)}</div>
  </section>`;
}

function draw() {
  if (!root) return;
  const lang = state.settings.recLang || 'spa';
  root.innerHTML = String(html`<div class="page">
    <div class="page-head"><div>
      <h1 class="page-title">Descubrir</h1>
      <p class="page-sub">Ideas para tu próxima lectura, a partir de lo que ya leíste.</p>
    </div></div>

    <section class="rec-section">
      <header><div><h2 class="section-title">De tu propio estante</h2>
        <p class="muted">Libros que ya tienes y aún no lees, ordenados según tus géneros, autores y calificaciones.</p></div></header>
      ${nextHTML()}
    </section>

    <section class="rec-section">
      <header>
        <div><h2 class="section-title">Para descubrir</h2>
          <p class="muted">Sugerencias de Open Library según tus géneros y autores favoritos. Tómalas como punto de partida: el catálogo es amplio pero no conoce tus gustos finos.</p></div>
        <div class="form-actions" style="margin:0">
          <select name="lang" aria-label="Idioma de las sugerencias">
            <option value="spa" ${raw(lang === 'spa' ? 'selected' : '')}>Con edición en español</option>
            <option value="any" ${raw(lang === 'any' ? 'selected' : '')}>Cualquier idioma</option>
          </select>
          <button type="button" class="btn" data-act="refresh">${icon('refresh')} Otras sugerencias</button>
        </div>
      </header>
      <div data-online>${onlineHTML()}</div>
    </section>
    ${wishHTML()}
  </div>`);
}

async function loadOnline(force = false) {
  const lang = state.settings.recLang || 'spa';
  const sig = signature(lang);
  if (!force) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY));
      if (cached?.sig === sig) { online = cached.data; return; }
    } catch { /* sin caché */ }
  }
  online = null;
  const box = root?.querySelector('[data-online]');
  if (box) box.innerHTML = String(onlineHTML());
  if (!navigator.onLine) return;
  try {
    const res = await discover(state.books, { lang, variant });
    online = res.failed ? { error: true } : res;
    if (!res.failed) sessionStorage.setItem(CACHE_KEY, JSON.stringify({ sig, data: online }));
  } catch {
    online = { error: true };
  }
  const box2 = root?.querySelector('[data-online]');
  if (box2) box2.innerHTML = String(onlineHTML());
}

async function addToWishlist(r, btn) {
  btn.disabled = true;
  btn.textContent = 'Agregando…';
  const book = normalizeBook({
    title: r.title, subtitle: r.subtitle, authors: r.authors, year: r.year, editionYear: r.editionYear,
    publisher: r.publisher, isbn: r.isbn, language: r.language, pages: r.pages, subjects: r.subjects,
    olKey: r.olKey, wishlist: true, status: 'por-leer', genres: suggestGenres(r.subjects).slice(0, 2),
  });
  if (r.covers[0]) {
    try {
      const img = await processImage(await fetchImageBlob(r.covers[0]));
      await setCoverBlob(book.id, img.blob);
      book.cover = 'local';
      book.coverColor = img.color;
    } catch { book.cover = r.covers[0]; }
  }
  await saveBook(book);
  toast(`«${r.title}» quedó en tu lista de deseos.`);
}

export function onStoreChange(type) {
  if (type === 'books' || type === 'settings') draw();
}

export function render(main) {
  root = main;
  online = null;
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY));
    if (cached?.sig === signature(state.settings.recLang || 'spa')) online = cached.data;
  } catch { /* sin caché */ }
  draw();
  if (!online) loadOnline();

  main.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.act === 'refresh') {
      variant++;
      loadOnline(true);
    } else if (t.dataset.wish) {
      const [g, i] = t.dataset.wish.split(':').map(Number);
      const r = online?.groups?.[g]?.items?.[i];
      if (r) await addToWishlist(r, t);
    } else if (t.dataset.own) {
      const b = structuredClone(state.byId.get(t.dataset.own));
      b.wishlist = false;
      await saveBook(b);
      toast(`«${b.title}» ya está en tu estante.`, { action: { label: 'Verlo', fn: () => { location.hash = '#/'; } } });
    }
  });
  main.addEventListener('change', async (e) => {
    if (e.target.name === 'lang') {
      if (isEditor()) await saveSettings({ recLang: e.target.value });
      else state.settings.recLang = e.target.value;
      loadOnline(true);
    }
  });
  return () => { root = null; };
}
