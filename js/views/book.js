// Ficha de un libro: información, citas, notas e ideas, sinopsis
import {
  getBook, coverSrc, isEditor, upsertQuote, deleteQuote, upsertNote, deleteNote, usedQuoteTags,
} from '../store.js';
import { html, raw, STATUS, DIFFICULTY, FORMATS, fmtDate, splitList, cmp, plural, toInt } from '../util.js';
import { coverHTML, stars, difficultyDots } from '../ui/bookart.js';
import { icon } from '../ui/icons.js';
import { openModal, confirmDialog, toast } from '../ui/modal.js';

const TAB_KEY = 'biblioteca.pestaña';
let state = { id: null, tab: null, adding: false, quoteSort: 'page' };

function daysBetween(a, b) {
  const d = (new Date(b) - new Date(a)) / 86400000;
  return Number.isFinite(d) && d >= 0 ? Math.round(d) + 1 : null;
}

function factsHTML(b) {
  const facts = [];
  if (b.year) facts.push(['Publicado', b.year]);
  if (b.publisher) facts.push(['Editorial', b.editionYear && b.editionYear !== b.year ? `${b.publisher}, ${b.editionYear}` : b.publisher]);
  else if (b.editionYear) facts.push(['Esta edición', b.editionYear]);
  if (b.pages) facts.push(['Páginas', b.pages]);
  facts.push(['Dificultad', b.difficulty ? html`${difficultyDots(b.difficulty)} ${DIFFICULTY[b.difficulty]}` : html`<span class="muted">Sin indicar</span>`]);
  if (b.language) facts.push(['Idioma', b.language]);
  if (b.format && !b.wishlist) facts.push(['Formato', FORMATS[b.format] || b.format]);
  if (b.isbn) facts.push(['ISBN', b.isbn]);
  if (b.startDate) facts.push(['Empezado', fmtDate(b.startDate)]);
  if (b.endDate) {
    const days = b.startDate ? daysBetween(b.startDate, b.endDate) : null;
    facts.push(['Terminado', days ? html`${fmtDate(b.endDate)} <span class="muted">(${plural(days, 'día', 'días')})</span>` : fmtDate(b.endDate)]);
  }
  return html`<dl class="facts">${facts.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;
}

function quoteHTML(q, editing) {
  return html`<figure class="quote" data-quote="${q.id}">
    <blockquote>${q.text}</blockquote>
    <figcaption>
      ${q.page ? html`<span>Página ${q.page}</span>` : ''}
      ${q.tags.length ? html`<span class="tags">${q.tags.map((t) => html`<span class="tag">${t}</span>`)}</span>` : ''}
      <span class="item-actions">
        <button type="button" class="icon-btn small" data-act="copy-quote" title="Copiar cita" aria-label="Copiar cita">${icon('copy')}</button>
        ${editing ? html`<button type="button" class="icon-btn small" data-act="edit-quote" title="Editar" aria-label="Editar cita">${icon('edit')}</button>
        <button type="button" class="icon-btn small" data-act="del-quote" title="Eliminar" aria-label="Eliminar cita">${icon('trash')}</button>` : ''}
      </span>
    </figcaption>
    ${q.comment ? html`<p class="comment">${q.comment}</p>` : ''}
  </figure>`;
}

function noteHTML(n, editing) {
  return html`<article class="note" data-note="${n.id}">
    <h3>${n.title}</h3>
    ${editing ? html`<span class="item-actions">
      <button type="button" class="icon-btn small" data-act="edit-note" title="Editar" aria-label="Editar nota">${icon('edit')}</button>
      <button type="button" class="icon-btn small" data-act="del-note" title="Eliminar" aria-label="Eliminar nota">${icon('trash')}</button>
    </span>` : ''}
    <p>${n.text}</p>
    <div class="note-date">${fmtDate(n.updatedAt.slice(0, 10))}</div>
  </article>`;
}

function quoteForm(q = {}) {
  const tags = usedQuoteTags().map((t) => t.value);
  return html`<form class="quote-form" data-quote-id="${q.id || ''}">
    <label class="field"><span class="lbl">Cita</span>
      <textarea name="text" required rows="4" placeholder="Copia aquí la frase tal como aparece en el libro">${q.text || ''}</textarea></label>
    <div class="row2">
      <label class="field"><span class="lbl">Página</span><input type="text" name="page" inputmode="numeric" value="${q.page || ''}"></label>
      <label class="field"><span class="lbl">Etiquetas</span><input type="text" name="tags" list="dl-quote-tags" value="${(q.tags || []).join(', ')}" placeholder="Separadas por comas, p. ej. amor, tiempo"></label>
    </div>
    <datalist id="dl-quote-tags">${tags.map((t) => html`<option value="${t}">`)}</datalist>
    <label class="field"><span class="lbl">Comentario <small>(opcional)</small></span>
      <input type="text" name="comment" value="${q.comment || ''}" placeholder="Por qué te gustó o qué te hizo pensar"></label>
    <div class="form-actions">
      <button type="button" class="btn ghost" data-act="cancel">Cancelar</button>
      <button type="submit" class="btn primary">${q.id ? 'Guardar cambios' : 'Guardar cita'}</button>
    </div>
  </form>`;
}

function noteForm(n = {}) {
  return html`<form class="note-form" data-note-id="${n.id || ''}">
    <label class="field"><span class="lbl">Título <small>(opcional)</small></span>
      <input type="text" name="title" value="${n.title || ''}" placeholder="Una idea, un personaje, una pregunta…"></label>
    <label class="field"><span class="lbl">Nota</span>
      <textarea name="text" required rows="6" placeholder="Lo que quieras recordar de este libro">${n.text || ''}</textarea></label>
    <div class="form-actions">
      <button type="button" class="btn ghost" data-act="cancel">Cancelar</button>
      <button type="submit" class="btn primary">${n.id ? 'Guardar cambios' : 'Guardar nota'}</button>
    </div>
  </form>`;
}

function panelHTML(b) {
  const editing = isEditor();
  if (state.tab === 'citas') {
    const quotes = b.quotes.slice().sort((x, y) => state.quoteSort === 'page'
      ? (toInt(x.page) ?? 1e9) - (toInt(y.page) ?? 1e9) || cmp(x.createdAt, y.createdAt)
      : cmp(y.createdAt, x.createdAt));
    return html`
      ${editing ? (state.adding ? html`<div class="panel add-box">${quoteForm()}</div>` : html`<p><button type="button" class="btn" data-act="add">${icon('plus')} Agregar cita</button></p>`) : ''}
      ${quotes.length > 1 ? html`<p class="muted" style="font-size:var(--fs-sm)">Ordenadas por ${state.quoteSort === 'page' ? 'página' : 'fecha'}. <button type="button" class="btn ghost small" data-act="quote-sort">Ordenar por ${state.quoteSort === 'page' ? 'fecha' : 'página'}</button></p>` : ''}
      ${quotes.length ? html`<div class="quote-list">${quotes.map((q) => quoteHTML(q, editing))}</div>`
        : html`<p class="muted">${editing ? 'Aún no guardas citas de este libro. Cuando una frase te detenga, anótala aquí con su página.' : 'Este libro todavía no tiene citas.'}</p>`}`;
  }
  if (state.tab === 'notas') {
    const notes = b.notes.slice().sort((x, y) => cmp(y.updatedAt, x.updatedAt));
    return html`
      ${editing ? (state.adding ? html`<div class="panel add-box">${noteForm()}</div>` : html`<p><button type="button" class="btn" data-act="add">${icon('plus')} Agregar nota</button></p>`) : ''}
      ${notes.length ? html`<div class="note-list">${notes.map((n) => noteHTML(n, editing))}</div>`
        : html`<p class="muted">${editing ? 'Las notas son para tus ideas: lo que pensaste, conexiones con otros libros, personajes, preguntas.' : 'Este libro todavía no tiene notas.'}</p>`}`;
  }
  return b.description
    ? html`<div class="synopsis">${b.description}</div>`
    : html`<p class="muted">Sin sinopsis. ${editing ? html`<a href="#/libro/${b.id}/editar">Agregar una</a>.` : ''}</p>`;
}

function draw(main) {
  const b = getBook(state.id);
  if (!b) {
    main.innerHTML = String(html`<div class="page"><div class="empty"><h2>No se encontró este libro</h2>
      <p>Puede que se haya eliminado.</p><a class="btn" href="#/biblioteca">Volver a la biblioteca</a></div></div>`);
    return;
  }
  const editing = isEditor();
  main.innerHTML = String(html`<div class="page">
    <a class="back-link" href="#/biblioteca">${icon('back')} Biblioteca</a>
    <article class="detail">
      <aside class="detail-aside">
        ${coverHTML(b, coverSrc(b), { fit: 'natural', eager: true })}
        ${editing ? html`<a class="btn" href="#/libro/${b.id}/editar">${icon('edit')} Editar ficha</a>` : ''}
      </aside>
      <div class="detail-main">
        <h1>${b.title}</h1>
        ${b.subtitle ? html`<p class="subtitle">${b.subtitle}</p>` : ''}
        <p class="byline">${b.authors.length
          ? raw(b.authors.map((a) => String(html`<a href="#/biblioteca?q=${encodeURIComponent(a)}">${a}</a>`)).join(', '))
          : html`<span class="muted">Autor sin registrar</span>`}</p>
        <div class="status-row">
          <span class="status ${b.wishlist ? 'deseo' : b.status}">${b.wishlist ? 'En tu lista de deseos' : STATUS[b.status]}</span>
          ${b.rating ? stars(b.rating) : ''}
        </div>
        ${factsHTML(b)}
        ${b.genres.length || b.topics.length ? html`<div class="class-row">
          ${b.genres.length ? html`<div><span class="lbl">Géneros</span><span class="tags">${b.genres.map((g) => html`<a class="tag" href="#/biblioteca?genre=${encodeURIComponent(g)}">${g}</a>`)}</span></div>` : ''}
          ${b.topics.length ? html`<div><span class="lbl">Temas</span><span class="tags">${b.topics.map((g) => html`<a class="tag" href="#/biblioteca?topic=${encodeURIComponent(g)}">${g}</a>`)}</span></div>` : ''}
        </div>` : ''}
        <div class="tabs" role="tablist" aria-label="Contenido del libro">
          <button type="button" role="tab" data-tab="citas" aria-selected="${state.tab === 'citas'}">Citas<span class="count">${b.quotes.length || ''}</span></button>
          <button type="button" role="tab" data-tab="notas" aria-selected="${state.tab === 'notas'}">Notas e ideas<span class="count">${b.notes.length || ''}</span></button>
          <button type="button" role="tab" data-tab="sinopsis" aria-selected="${state.tab === 'sinopsis'}">Sinopsis</button>
        </div>
        <div class="tab-panel" role="tabpanel">${panelHTML(b)}</div>
      </div>
    </article>
  </div>`);
  main.querySelector('.add-box textarea')?.focus();
}

function editInModal(kind, bookId, item) {
  const m = openModal({
    title: kind === 'quote' ? 'Editar cita' : 'Editar nota',
    body: String(kind === 'quote' ? quoteForm(item) : noteForm(item)),
  });
  m.body.addEventListener('click', (e) => { if (e.target.closest('[data-act="cancel"]')) m.close(); });
  m.body.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    if (kind === 'quote') {
      await upsertQuote(bookId, { id: item.id, text: f.get('text').trim(), page: f.get('page').trim(), tags: splitList(f.get('tags')), comment: f.get('comment').trim() });
    } else {
      await upsertNote(bookId, { id: item.id, title: f.get('title').trim(), text: f.get('text').trim() });
    }
    m.close();
    toast(kind === 'quote' ? 'Cita guardada.' : 'Nota guardada.');
  });
}

export function render(main, { params, rerender }) {
  const id = params[0];
  if (!rerender || state.id !== id) {
    const b = getBook(id);
    const saved = sessionStorage.getItem(TAB_KEY);
    const fallback = b && !b.quotes.length && b.notes.length ? 'notas' : (b && !b.quotes.length && !b.notes.length && !isEditor() ? 'sinopsis' : 'citas');
    state = { id, tab: saved && state.id === id ? saved : fallback, adding: false, quoteSort: state.quoteSort || 'page' };
  }
  // Tras guardar una cita o nota, el formulario queda abierto para anotar la siguiente
  state.adding = !!state.keepAdding;
  state.keepAdding = false;
  draw(main);

  main.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const b = getBook(state.id);
    if (t.dataset.tab) {
      state.tab = t.dataset.tab;
      state.adding = false;
      sessionStorage.setItem(TAB_KEY, state.tab);
      draw(main);
      return;
    }
    const act = t.dataset.act;
    if (act === 'add') { state.adding = true; draw(main); return; }
    if (act === 'cancel') { state.adding = false; draw(main); return; }
    if (act === 'quote-sort') { state.quoteSort = state.quoteSort === 'page' ? 'date' : 'page'; draw(main); return; }
    const qid = t.closest('[data-quote]')?.dataset.quote;
    const nid = t.closest('[data-note]')?.dataset.note;
    if (act === 'copy-quote') {
      const q = b.quotes.find((x) => x.id === qid);
      const text = `«${q.text}»\n— ${b.authors.join(', ')}, ${b.title}${q.page ? `, p. ${q.page}` : ''}`;
      try { await navigator.clipboard.writeText(text); toast('Cita copiada.'); } catch { toast('No se pudo copiar.', { kind: 'err' }); }
    } else if (act === 'edit-quote') {
      editInModal('quote', b.id, b.quotes.find((x) => x.id === qid));
    } else if (act === 'del-quote') {
      if (await confirmDialog('Esta cita se borrará de la ficha.', { title: '¿Eliminar la cita?', ok: 'Eliminar', danger: true })) {
        await deleteQuote(b.id, qid);
      }
    } else if (act === 'edit-note') {
      editInModal('note', b.id, b.notes.find((x) => x.id === nid));
    } else if (act === 'del-note') {
      if (await confirmDialog('Esta nota se borrará de la ficha.', { title: '¿Eliminar la nota?', ok: 'Eliminar', danger: true })) {
        await deleteNote(b.id, nid);
      }
    }
  });

  main.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const f = new FormData(form);
    if (form.classList.contains('quote-form')) {
      const text = f.get('text').trim();
      if (!text) return;
      state.keepAdding = true;
      await upsertQuote(state.id, { text, page: f.get('page').trim(), tags: splitList(f.get('tags')), comment: f.get('comment').trim() });
      toast('Cita guardada. Puedes escribir la siguiente.');
    } else if (form.classList.contains('note-form')) {
      const text = f.get('text').trim();
      if (!text) return;
      state.keepAdding = true;
      await upsertNote(state.id, { title: f.get('title').trim(), text });
      toast('Nota guardada.');
    }
  });
}
