// Agregar o editar un libro: búsqueda en línea, portada (buscar, subir, recortar) y ficha completa
import {
  getBook, saveBook, deleteBook, setCoverBlob, removeCoverBlob, coverSrc, usedGenres, usedTopics, normalizeBook,
} from '../store.js';
import { searchBooks, enrichResult, findCovers, fetchImageBlob, getGoogleKey } from '../api.js';
import { processImage, cropDialog } from '../images.js';
import { chipInput } from '../ui/chips.js';
import { coverHTML, spineHTML, PALETTE, SPINE_STYLES } from '../ui/bookart.js';
import { suggestGenres } from '../genres.js';
import {
  html, raw, $, toInt, uniq, debounce, STATUS, DIFFICULTY, FORMATS, GENRES, LANGS, todayISO, plural,
} from '../util.js';
import { icon } from '../ui/icons.js';
import { openModal, confirmDialog, toast } from '../ui/modal.js';

let ed = null;

export function onStoreChange() { /* mientras se edita, no se redibuja */ }

function currentCoverSrc() {
  const pc = ed.pendingCover;
  if (pc?.kind === 'blob') return ed.previewURL;
  if (pc?.kind === 'url') return pc.url;
  if (pc?.kind === 'remove') return null;
  return coverSrc(ed.draft);
}

function previewBook(form) {
  const f = form ? new FormData(form) : null;
  return {
    ...ed.draft,
    title: (f?.get('title') || ed.draft.title || 'Título').trim() || 'Título',
    authors: ed.chips?.authors ? ed.chips.authors.get() : ed.draft.authors,
    pages: toInt(f?.get('pages')) || ed.draft.pages,
    spineColor: ed.spineColor,
    spineStyle: ed.spineStyle,
    coverColor: ed.pendingCover?.kind === 'blob' ? ed.pendingCover.color : ed.pendingCover ? '' : ed.draft.coverColor,
  };
}

function coverBoxHTML(form) {
  return coverHTML(previewBook(form), currentCoverSrc(), { fit: 'natural', eager: true });
}

/** Lomo decorativo (no interactivo) para las opciones de estilo. */
function spanSpine(book) {
  return raw(String(spineHTML(book)).replace(/^<button type="button"/, '<span').replace(/<\/button>$/, '</span>'));
}

const NEIGHBORS = [
  { id: 'vecino-a', title: '', pages: 330, spineColor: '#45505E', spineStyle: 5 },
  { id: 'vecino-b', title: '', pages: 240, spineColor: '#D9C9A8', spineStyle: 0 },
];

function spinePreviewHTML(form) {
  const b = previewBook(form);
  return html`<div class="spine-preview" aria-hidden="true" inert>
    ${spineHTML(NEIGHBORS[0])}${spineHTML(b)}${spineHTML(NEIGHBORS[1])}
  </div><div class="board"></div>`;
}

function resultCard(r, i) {
  const pseudo = { id: 'r' + i + r.title, title: r.title, authors: r.authors, pages: r.pages };
  return html`<button type="button" class="result${ed.selected === i ? ' selected' : ''}" data-result="${i}">
    ${coverHTML(pseudo, r.covers[0] ? r.covers[0].replace('-L.jpg', '-M.jpg') : null, { fit: 'box' })}
    <span class="r-title">${r.title}</span>
    <span class="r-meta">${r.authors.slice(0, 2).join(', ') || 'Autor desconocido'}${r.year || r.editionYear ? html`<br>${r.year || r.editionYear}` : ''}${r.publisher ? html`<br>${r.publisher}` : ''}</span>
    <span class="src">${r.source === 'ol' ? 'Open Library' : 'Google Books'}</span>
  </button>`;
}

function radios(name, entries, selected) {
  return html`<div class="seg" role="radiogroup">${entries.map(([v, l]) => html`<label><input type="radio" name="${name}" value="${v}" ${raw(String(v) === String(selected) ? 'checked' : '')}><span>${l}</span></label>`)}</div>`;
}

function formHTML() {
  const d = ed.draft;
  const autoSelected = !ed.spineColor;
  return html`<form class="editor" novalidate autocomplete="off">
    <aside class="editor-aside">
      <div class="cover-drop" data-cover-drop title="Arrastra aquí una imagen">${coverBoxHTML()}</div>
      <div class="cover-btns">
        <button type="button" class="btn" data-act="upload">${icon('camera')} Subir foto de la portada</button>
        <button type="button" class="btn" data-act="find-covers">${icon('image')} Buscar portadas</button>
        <button type="button" class="btn ghost" data-act="remove-cover">Quitar portada</button>
        <input type="file" accept="image/*" data-file hidden>
      </div>
      <p class="hint">También puedes arrastrar una imagen sobre la portada o pegarla con Ctrl+V.</p>
    </aside>

    <div class="editor-main">
      <fieldset>
        <legend>Información del libro</legend>
        <div class="grid">
          <label class="field c4"><span class="lbl">Título</span><input type="text" name="title" value="${d.title}" required></label>
          <label class="field c2"><span class="lbl">Subtítulo</span><input type="text" name="subtitle" value="${d.subtitle}"></label>
          <div class="field c6"><span class="lbl" id="lbl-authors">Autor o autores</span><div data-chips="authors" aria-labelledby="lbl-authors"></div></div>
          <label class="field c2"><span class="lbl">Año de publicación</span><input type="text" inputmode="numeric" name="year" value="${d.year ?? ''}" placeholder="Primera edición"></label>
          <label class="field c2"><span class="lbl">Páginas</span><input type="text" inputmode="numeric" name="pages" value="${d.pages ?? ''}" placeholder="Aproximadas"></label>
          <label class="field c2"><span class="lbl">Idioma</span><input type="text" name="language" list="dl-langs" value="${d.language}"></label>
          <label class="field c2"><span class="lbl">Editorial</span><input type="text" name="publisher" value="${d.publisher}"></label>
          <label class="field c2"><span class="lbl">Año de tu edición</span><input type="text" inputmode="numeric" name="editionYear" value="${d.editionYear ?? ''}"></label>
          <label class="field c2"><span class="lbl">ISBN</span><input type="text" name="isbn" value="${d.isbn}"></label>
        </div>
        <datalist id="dl-langs">${uniq(Object.values(LANGS)).map((l) => html`<option value="${l}">`)}</datalist>
      </fieldset>

      <fieldset>
        <legend>Clasificación</legend>
        <div class="grid">
          <div class="field c6"><span class="lbl" id="lbl-genres">Géneros</span><div data-chips="genres" aria-labelledby="lbl-genres"></div>
            <div class="suggest" data-genre-suggest></div></div>
          <div class="field c6"><span class="lbl" id="lbl-topics">Temas</span><div data-chips="topics" aria-labelledby="lbl-topics"></div>
            <small>Palabras tuyas para encontrar el libro después: amor, guerra, Guatemala, memoria…</small></div>
          <div class="field c6"><span class="lbl">Dificultad</span>
            ${radios('difficulty', DIFFICULTY.map((l, i) => [i, l]), d.difficulty || 0)}</div>
        </div>
      </fieldset>

      <fieldset>
        <legend>Tu lectura</legend>
        <div class="grid">
          <div class="field c6"><span class="lbl">Estado</span>${radios('status', Object.entries(STATUS), d.status)}</div>
          <label class="field c2"><span class="lbl">Empecé a leerlo</span><input type="date" name="startDate" value="${d.startDate}"></label>
          <label class="field c2"><span class="lbl">Lo terminé</span><input type="date" name="endDate" value="${d.endDate}"></label>
          <label class="field c2"><span class="lbl">Formato</span><select name="format">${Object.entries(FORMATS).map(([k, v]) => html`<option value="${k}" ${raw(d.format === k ? 'selected' : '')}>${v}</option>`)}</select></label>
          <div class="field c3"><span class="lbl">Calificación</span>
            <div class="rating-input" role="radiogroup" aria-label="Calificación">${[1, 2, 3, 4, 5].map((n) => html`<button type="button" data-rate="${n}" class="${ed.rating >= n ? 'on' : ''}" aria-label="${plural(n, 'estrella', 'estrellas')}">★</button>`)}
            <button type="button" class="btn ghost small" data-rate="0">Sin calificar</button></div></div>
          <label class="check c3" style="align-self:end"><input type="checkbox" name="wishlist" ${raw(d.wishlist ? 'checked' : '')}> Aún no lo tengo (lista de deseos)</label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Sinopsis</legend>
        <label class="field"><span class="sr-only">Sinopsis</span><textarea name="description" rows="5" placeholder="De qué trata, con tus palabras o la de la contraportada">${d.description}</textarea></label>
      </fieldset>

      <fieldset>
        <legend>Lomo en la estantería</legend>
        <div class="grid">
          <div class="field c3">
            <span class="lbl">Color</span>
            <div class="swatches" role="group" aria-label="Color del lomo">
              <button type="button" class="swatch auto" data-color="" aria-pressed="${autoSelected}" title="Automático: el color de la portada"></button>
              ${PALETTE.map((p) => html`<button type="button" class="swatch" data-color="${p.hex}" style="background:${p.hex}" aria-pressed="${ed.spineColor.toLowerCase() === p.hex.toLowerCase()}" title="${p.name}"></button>`)}
              <input type="color" data-color-custom value="${ed.spineColor || '#2C4770'}" title="Otro color" aria-label="Elegir otro color">
            </div>
            <small>Automático usa el color principal de la portada.</small>
            <span class="lbl" style="margin-top:1rem">Estilo</span>
            <div class="spine-styles" role="radiogroup" aria-label="Estilo del lomo">
              <label><input type="radio" name="spineStyle" value="" ${raw(ed.spineStyle == null ? 'checked' : '')}><span class="book s9" style="--c:var(--paper-2);--w:22px;border:1.5px dashed var(--muted)"></span>Auto</label>
              ${SPINE_STYLES.map((name, i) => html`<label><input type="radio" name="spineStyle" value="${i}" ${raw(ed.spineStyle === i ? 'checked' : '')}>${spanSpine({ id: 'style' + i, title: '', pages: 200, spineColor: ed.spineColor || '#2C4770', spineStyle: i })}${name}</label>`)}
            </div>
          </div>
          <div class="field c3"><span class="lbl">Vista previa</span><div data-spine-preview>${spinePreviewHTML()}</div></div>
        </div>
      </fieldset>

      <div class="sticky-actions">
        ${ed.isNew ? '' : html`<button type="button" class="btn ghost" data-act="delete" style="margin-right:auto;color:var(--danger)">${icon('trash')} Eliminar libro</button>`}
        <a class="btn ghost" href="${ed.isNew ? '#/biblioteca' : `#/libro/${ed.draft.id}`}">Cancelar</a>
        <button type="submit" class="btn primary" data-save>${ed.isNew ? 'Agregar a mi biblioteca' : 'Guardar cambios'}</button>
      </div>
    </div>
  </form>`;
}

function searchHTML() {
  return html`<section class="panel search-box" aria-label="Buscar el libro en línea">
    <form class="search-form" data-search>
      <label class="sr-only" for="ed-q">Buscar por título, autor o ISBN</label>
      <input id="ed-q" type="search" name="q" placeholder="Busca por título, autor o ISBN para llenar la ficha" autofocus>
      <button type="submit" class="btn primary">${icon('search')} Buscar</button>
    </form>
    <div data-results></div>
    <p class="src-note">Datos de Open Library${getGoogleKey() ? ' y Google Books' : ''}. Revisa lo que se llene: a veces la edición no es la tuya. Si no aparece, llena la ficha a mano.</p>
  </section>`;
}

// ---------- Portada ----------
function setPendingCover(pc) {
  if (ed.previewURL) URL.revokeObjectURL(ed.previewURL);
  ed.previewURL = pc?.kind === 'blob' ? URL.createObjectURL(pc.blob) : null;
  ed.pendingCover = pc;
  refreshPreviews();
}

function refreshPreviews() {
  const form = ed.root.querySelector('form.editor');
  if (!form) return;
  form.querySelector('[data-cover-drop]').innerHTML = String(coverBoxHTML(form));
  form.querySelector('[data-spine-preview]').innerHTML = String(spinePreviewHTML(form));
}

async function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    toast('Ese archivo no es una imagen.', { kind: 'err' });
    return;
  }
  const r = await cropDialog(file);
  if (r) setPendingCover({ kind: 'blob', blob: r.blob, color: r.color });
}

async function chooseCover() {
  const form = ed.root.querySelector('form.editor');
  const f = new FormData(form);
  const m = openModal({
    title: 'Elegir portada',
    className: 'modal-wide',
    body: '<div class="loading"><span class="spinner"></span> Buscando portadas de todas las ediciones…</div>',
  });
  const selected = ed.results[ed.selected];
  const found = await findCovers({
    title: f.get('title'), authors: ed.chips.authors.get(), isbn: f.get('isbn'), olKey: ed.draft.olKey || selected?.olKey,
  });
  const urls = uniq([...(selected?.covers || []), ...found]);
  if (!document.contains(m.el)) return;
  if (!urls.length) {
    m.body.innerHTML = String(html`<p>No se encontraron portadas para este libro. Puedes subir una foto de tu ejemplar.</p>
      <div class="form-actions"><button type="button" class="btn primary" data-act="upload-here">${icon('camera')} Subir foto</button></div>`);
  } else {
    m.body.innerHTML = String(html`<p class="hint">Elige la que se parezca a tu edición. Si ninguna coincide, sube una foto de la tuya.</p>
      <div class="cover-pick">${urls.map((u) => html`<button type="button" data-url="${u}"><img src="${u.replace('-L.jpg', '-M.jpg')}" alt="Portada posible" loading="lazy"></button>`)}</div>
      <div class="form-actions"><button type="button" class="btn" data-act="upload-here">${icon('camera')} Subir mi foto</button></div>`);
    m.body.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.closest('button')?.remove(); }, true);
    m.body.addEventListener('load', (e) => {
      const img = e.target;
      if (img.tagName === 'IMG' && img.naturalWidth < 20) img.closest('button')?.remove();
    }, true);
  }
  m.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-url]');
    if (b) {
      setPendingCover({ kind: 'url', url: b.dataset.url });
      m.close();
    } else if (e.target.closest('[data-act="upload-here"]')) {
      m.close();
      ed.root.querySelector('[data-file]').click();
    }
  });
}

// ---------- Búsqueda ----------
async function runSearch(q) {
  const box = ed.root.querySelector('[data-results]');
  if (!q.trim()) return;
  ed.abort?.abort();
  ed.abort = new AbortController();
  box.innerHTML = '<div class="loading"><span class="spinner"></span> Buscando…</div>';
  try {
    const { results, errors } = await searchBooks(q, { signal: ed.abort.signal });
    ed.results = results;
    ed.selected = -1;
    if (!results.length) {
      box.innerHTML = String(html`<p class="muted" style="margin:1rem 0 0">${errors.ol ? 'No hay conexión con el servicio de libros. Puedes llenar la ficha a mano.' : 'No se encontró nada. Prueba con menos palabras, con el ISBN o llena la ficha a mano.'}</p>`);
      return;
    }
    box.innerHTML = String(html`<div class="results" role="list">${results.map(resultCard)}</div>`);
  } catch (e) {
    if (e.name !== 'AbortError') box.innerHTML = '<p class="muted">No se pudo buscar. Revisa tu conexión.</p>';
  }
}

function setField(form, name, value, { onlyIfEmpty = false } = {}) {
  const el = form.elements[name];
  if (!el || value == null || value === '') return;
  if (onlyIfEmpty && el.value.trim()) return;
  el.value = value;
}

async function pickResult(i) {
  const form = ed.root.querySelector('form.editor');
  ed.selected = i;
  ed.root.querySelectorAll('.result').forEach((el) => el.classList.toggle('selected', Number(el.dataset.result) === i));
  const r = await enrichResult(ed.results[i]);
  ed.results[i] = r;
  const overwrite = { onlyIfEmpty: !ed.isNew };
  setField(form, 'title', r.title, overwrite);
  setField(form, 'subtitle', r.subtitle, overwrite);
  setField(form, 'year', r.year, overwrite);
  setField(form, 'editionYear', r.editionYear, overwrite);
  setField(form, 'publisher', r.publisher, overwrite);
  setField(form, 'isbn', r.isbn, overwrite);
  setField(form, 'language', r.language, overwrite);
  setField(form, 'pages', r.pages, overwrite);
  setField(form, 'description', r.description, overwrite);
  if (r.authors.length && (ed.isNew || !ed.chips.authors.get().length)) ed.chips.authors.set(r.authors);
  ed.draft.subjects = r.subjects;
  if (r.olKey) ed.draft.olKey = r.olKey;
  if (r.gbId) ed.draft.gbId = r.gbId;
  if (r.covers.length && (ed.isNew || !currentCoverSrc())) setPendingCover({ kind: 'url', url: r.covers[0] });
  else refreshPreviews();
  showGenreSuggestions(r.subjects);
  form.querySelector('[name="title"]').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function showGenreSuggestions(subjects = ed.draft.subjects) {
  const box = ed.root.querySelector('[data-genre-suggest]');
  if (!box) return;
  const current = ed.chips.genres.get();
  const sugg = suggestGenres(subjects, current);
  box.innerHTML = sugg.length
    ? String(html`<span>Sugeridos:</span>${sugg.map((g) => html`<button type="button" class="tag add" data-add-genre="${g}">${g}</button>`)}`)
    : '';
}

// ---------- Guardar ----------
function collect(form) {
  const f = new FormData(form);
  const st = f.get('spineStyle');
  return {
    ...ed.draft,
    title: f.get('title').trim(),
    subtitle: f.get('subtitle').trim(),
    authors: ed.chips.authors.get(),
    year: toInt(f.get('year')),
    editionYear: toInt(f.get('editionYear')),
    publisher: f.get('publisher').trim(),
    isbn: f.get('isbn').replace(/[\s-]/g, ''),
    language: f.get('language').trim(),
    pages: toInt(f.get('pages')),
    genres: ed.chips.genres.get(),
    topics: ed.chips.topics.get(),
    difficulty: toInt(f.get('difficulty')) || 0,
    status: f.get('status') || 'por-leer',
    rating: ed.rating,
    startDate: f.get('startDate') || '',
    endDate: f.get('endDate') || '',
    format: f.get('format') || 'fisico',
    wishlist: f.get('wishlist') === 'on',
    description: f.get('description').trim(),
    spineColor: ed.spineColor,
    spineStyle: st === '' || st == null ? null : Number(st),
  };
}

async function save(form) {
  const data = collect(form);
  if (!data.title) {
    toast('Escribe al menos el título del libro.', { kind: 'err' });
    form.elements.title.focus();
    return;
  }
  const btn = form.querySelector('[data-save]');
  btn.disabled = true;
  btn.textContent = 'Guardando…';
  try {
    const pc = ed.pendingCover;
    if (pc?.kind === 'blob') {
      await setCoverBlob(data.id, pc.blob);
      data.cover = 'local';
      data.coverColor = pc.color || '';
    } else if (pc?.kind === 'url') {
      try {
        const r = await processImage(await fetchImageBlob(pc.url));
        await setCoverBlob(data.id, r.blob);
        data.cover = 'local';
        data.coverColor = r.color;
      } catch {
        // El servidor no deja descargarla: se guarda el enlace a la imagen
        await removeCoverBlob(data.id);
        data.cover = pc.url;
        data.coverColor = '';
      }
    } else if (pc?.kind === 'remove') {
      await removeCoverBlob(data.id);
      data.cover = null;
      data.coverColor = '';
    }
    const saved = await saveBook(data);
    ed.done = true;
    location.hash = `#/libro/${saved.id}`;
    toast(ed.isNew ? 'Libro agregado a tu biblioteca.' : 'Cambios guardados.');
  } catch (e) {
    console.error(e);
    toast('No se pudo guardar. Intenta de nuevo.', { kind: 'err' });
    btn.disabled = false;
    btn.textContent = ed.isNew ? 'Agregar a mi biblioteca' : 'Guardar cambios';
  }
}

// ---------- Render ----------
export function render(main, { params, view }) {
  const isNew = view === 'add';
  const existing = isNew ? null : getBook(params[0]);
  if (!isNew && !existing) {
    main.innerHTML = String(html`<div class="page"><div class="empty"><h2>No se encontró este libro</h2><a class="btn" href="#/biblioteca">Volver a la biblioteca</a></div></div>`);
    return;
  }
  const draft = structuredClone(existing || normalizeBook({}));
  if (isNew) draft.title = '';
  ed = {
    root: main, draft, isNew, pendingCover: null, previewURL: null, results: [], selected: -1,
    rating: draft.rating || 0, spineColor: draft.spineColor || '', spineStyle: draft.spineStyle, chips: null, done: false,
  };

  main.innerHTML = String(html`<div class="page">
    <a class="back-link" href="${isNew ? '#/biblioteca' : `#/libro/${draft.id}`}">${icon('back')} ${isNew ? 'Biblioteca' : draft.title}</a>
    <div class="page-head">
      <div>
        <h1 class="page-title">${isNew ? 'Agregar un libro' : 'Editar ficha'}</h1>
        ${isNew ? html`<p class="page-sub">¿Tienes varios por registrar? <a href="#/importar">Importa una lista de títulos</a>.</p>` : ''}
      </div>
    </div>
    ${isNew ? searchHTML() : ''}
    ${formHTML()}
  </div>`);

  const form = main.querySelector('form.editor');
  const genreSugg = uniq([...usedGenres().map((g) => g.value), ...GENRES]);
  ed.chips = {
    authors: chipInput(form.querySelector('[data-chips="authors"]'), { values: draft.authors, placeholder: 'Escribe un nombre y presiona Enter', label: 'Autores', onChange: debounce(refreshPreviews, 300) }),
    genres: chipInput(form.querySelector('[data-chips="genres"]'), { values: draft.genres, suggestions: genreSugg, placeholder: 'Novela, Filosofía, Ensayo…', label: 'Géneros', onChange: () => showGenreSuggestions() }),
    topics: chipInput(form.querySelector('[data-chips="topics"]'), { values: draft.topics, suggestions: usedTopics().map((t) => t.value), placeholder: 'Agrega temas', label: 'Temas' }),
  };
  if (!isNew) showGenreSuggestions();

  const searchForm = main.querySelector('[data-search]');
  searchForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch(new FormData(searchForm).get('q'));
  });

  const fileInput = form.querySelector('[data-file]');
  fileInput.addEventListener('change', () => {
    handleFile(fileInput.files[0]);
    fileInput.value = '';
  });

  main.addEventListener('click', async (e) => {
    const res = e.target.closest('[data-result]');
    if (res) { pickResult(Number(res.dataset.result)); return; }
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.act === 'upload') fileInput.click();
    else if (t.dataset.act === 'find-covers') chooseCover();
    else if (t.dataset.act === 'remove-cover') setPendingCover({ kind: 'remove' });
    else if (t.dataset.addGenre) { ed.chips.genres.add(t.dataset.addGenre); showGenreSuggestions(); }
    else if (t.dataset.rate != null) {
      ed.rating = Number(t.dataset.rate);
      form.querySelectorAll('[data-rate]').forEach((b) => b.classList.toggle('on', Number(b.dataset.rate) > 0 && Number(b.dataset.rate) <= ed.rating));
    } else if (t.dataset.color != null) {
      ed.spineColor = t.dataset.color;
      form.querySelectorAll('.swatch').forEach((s) => s.setAttribute('aria-pressed', String(s === t)));
      refreshPreviews();
    } else if (t.dataset.act === 'delete') {
      const ok = await confirmDialog(`"${ed.draft.title}" y todas sus citas y notas se borrarán. Cuando publiques, también desaparecerá del celular.`, { title: '¿Eliminar este libro?', ok: 'Eliminar libro', danger: true });
      if (ok) {
        await deleteBook(ed.draft.id);
        ed.done = true;
        location.hash = '#/biblioteca';
        toast('Libro eliminado.');
      }
    }
  });

  form.addEventListener('input', debounce((e) => {
    if (['title', 'pages'].includes(e.target.name)) refreshPreviews();
    if (e.target.matches('[data-color-custom]')) {
      ed.spineColor = e.target.value;
      form.querySelectorAll('.swatch').forEach((s) => s.setAttribute('aria-pressed', 'false'));
      refreshPreviews();
    }
  }, 200));

  form.addEventListener('change', (e) => {
    if (e.target.name === 'spineStyle') {
      ed.spineStyle = e.target.value === '' ? null : Number(e.target.value);
      refreshPreviews();
    }
    if (e.target.name === 'status') {
      // Fechas automáticas al cambiar el estado
      if (e.target.value === 'leyendo' && !form.elements.startDate.value) form.elements.startDate.value = todayISO();
      if (e.target.value === 'leido' && !form.elements.endDate.value) form.elements.endDate.value = todayISO();
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    save(form);
  });
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'submit') e.preventDefault();
  });

  const drop = form.querySelector('[data-cover-drop]');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    handleFile(e.dataTransfer.files[0]);
  });

  const onPaste = (e) => {
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) {
      e.preventDefault();
      handleFile(item.getAsFile());
    }
  };
  document.addEventListener('paste', onPaste);

  return () => {
    document.removeEventListener('paste', onPaste);
    ed.abort?.abort();
    if (ed.previewURL) setTimeout(() => URL.revokeObjectURL(ed.previewURL), 2000);
  };
}

export { $ };
