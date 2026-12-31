// Importación rápida: pegar una lista de títulos (o ISBN) y confirmar las coincidencias
import { saveMany, setCoverBlob, normalizeBook, state } from '../store.js';
import { searchBooks, enrichResult, fetchImageBlob, cleanIsbn } from '../api.js';
import { processImage } from '../images.js';
import { coverHTML } from '../ui/bookart.js';
import { suggestGenres } from '../genres.js';
import { html, raw, norm, plural, STATUS, FORMATS, sleep, todayISO } from '../util.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/modal.js';

let job = null;

export function onStoreChange() { /* esta vista maneja su propio estado */ }

function parseLines(text) {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const isbn = cleanIsbn(line);
    if (isbn) return { line, query: isbn, title: '', author: '' };
    const [title, author = ''] = line.split(/\s+[-–—|]\s+|;/).map((s) => s.trim());
    return { line, query: `${title} ${author}`.trim(), title, author };
  });
}

function itemHTML(it, i) {
  const r = it.choice >= 0 ? it.results[it.choice] : null;
  const pseudo = { id: 'bulk' + i, title: r?.title || it.title || it.line, authors: r?.authors || (it.author ? [it.author] : []) };
  const searching = it.state === 'pending' || it.state === 'searching';
  return html`<div class="bulk-item${it.choice === -2 ? ' skip' : ''}" data-i="${i}">
    ${coverHTML(pseudo, r?.covers[0]?.replace('-L.jpg', '-M.jpg') || null, { fit: 'box' })}
    <div>
      <div class="line-src">${it.line}</div>
      ${searching ? html`<div class="loading" style="padding:.2rem 0"><span class="spinner"></span> Buscando…</div>`
        : r ? html`<div class="b-ttl">${r.title}</div><div class="muted" style="font-size:var(--fs-sm)">${r.authors.slice(0, 2).join(', ')}${r.year ? `, ${r.year}` : ''}${r.publisher ? `. ${r.publisher}` : ''}</div>`
          : it.choice === -1 ? html`<div class="b-ttl">${it.title || it.line}</div><div class="muted" style="font-size:var(--fs-sm)">Se agregará solo con lo que escribiste${it.author ? '' : ''}.</div>`
            : html`<div class="muted">No se agregará.</div>`}
    </div>
    <div class="bulk-controls">
      ${searching ? '' : html`<select data-choice="${i}" aria-label="Coincidencia para ${it.line}">
        ${it.results.map((res, j) => html`<option value="${j}" ${raw(it.choice === j ? 'selected' : '')}>${res.title} (${res.authors[0] || 'sin autor'}${res.year ? `, ${res.year}` : ''})</option>`)}
        <option value="-1" ${raw(it.choice === -1 ? 'selected' : '')}>Usar solo lo que escribí</option>
        <option value="-2" ${raw(it.choice === -2 ? 'selected' : '')}>No agregar este</option>
      </select>`}
    </div>
  </div>`;
}

function drawList(main) {
  const list = main.querySelector('.bulk-list');
  if (!job) { list.innerHTML = ''; return; }
  list.innerHTML = String(html`${job.items.map(itemHTML)}`);
  const ready = job.items.filter((it) => it.state === 'done' && it.choice !== -2).length;
  const pending = job.items.some((it) => it.state !== 'done');
  const addBtn = main.querySelector('[data-act="add"]');
  addBtn.hidden = false;
  addBtn.disabled = pending || !ready || job.adding;
  addBtn.textContent = job.adding ? 'Agregando…' : `Agregar ${plural(ready, 'libro', 'libros')}`;
}

function progress(main, done, total) {
  const bar = main.querySelector('.progress');
  bar.hidden = !total || done >= total;
  bar.querySelector('i').style.width = `${total ? (done / total) * 100 : 0}%`;
}

async function searchAll(main) {
  const items = job.items;
  let done = 0;
  progress(main, 0, items.length);
  const worker = async () => {
    while (job && items.some((it) => it.state === 'pending')) {
      const it = items.find((x) => x.state === 'pending');
      it.state = 'searching';
      try {
        const { results } = await searchBooks(it.query);
        // Prioriza coincidencias con el autor escrito
        if (it.author) results.sort((a, b) => Number(b.authors.some((x) => norm(x).includes(norm(it.author).split(' ').pop()))) - Number(a.authors.some((x) => norm(x).includes(norm(it.author).split(' ').pop()))));
        it.results = results.slice(0, 6);
        it.choice = it.results.length ? 0 : -1;
      } catch {
        it.results = [];
        it.choice = -1;
      }
      it.state = 'done';
      done++;
      progress(main, done, items.length);
      drawList(main);
      await sleep(150);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

async function addAll(main) {
  const status = main.querySelector('[name="status"]').value;
  const format = main.querySelector('[name="format"]').value;
  const chosen = job.items.filter((it) => it.state === 'done' && it.choice !== -2);
  job.adding = true;
  drawList(main);
  const books = new Array(chosen.length);
  let n = 0;
  progress(main, 0, chosen.length);
  const queue = chosen.map((it, idx) => ({ it, idx }));
  const worker = async () => {
    while (queue.length) {
      const { it, idx } = queue.shift();
      let r = it.choice >= 0 ? it.results[it.choice] : null;
      const book = normalizeBook({
        title: r?.title || it.title || it.line,
        authors: r?.authors || (it.author ? [it.author] : []),
        status, format,
      });
      if (r) {
        try { r = await enrichResult(r); } catch { /* sigue con lo que hay */ }
        Object.assign(book, {
          subtitle: r.subtitle || '', year: r.year, editionYear: r.editionYear, publisher: r.publisher || '',
          isbn: r.isbn || '', language: r.language || '', pages: r.pages, description: r.description || '',
          subjects: r.subjects || [], olKey: r.olKey || '', gbId: r.gbId || '',
          genres: suggestGenres(r.subjects || []).slice(0, 2),
        });
        if (r.covers[0]) {
          try {
            const img = await processImage(await fetchImageBlob(r.covers[0]));
            await setCoverBlob(book.id, img.blob);
            book.cover = 'local';
            book.coverColor = img.color;
          } catch {
            book.cover = r.covers[0];
          }
        }
      }
      books[idx] = book;
      progress(main, ++n, chosen.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  // Conserva el orden de la lista original al acomodarlos en el estante
  const stamp = Date.now();
  books.forEach((b, i) => { b.addedAt = new Date(stamp + i).toISOString(); });
  await saveMany(books);
  job = null;
  toast(`${plural(books.length, 'libro agregado', 'libros agregados')}. Revisa la estantería.`);
  location.hash = '#/';
}

export function render(main) {
  job = null;
  main.innerHTML = String(html`<div class="page narrow">
    <a class="back-link" href="#/biblioteca">${icon('back')} Biblioteca</a>
    <div class="page-head"><div>
      <h1 class="page-title">Importar una lista de libros</h1>
      <p class="page-sub">Ideal para registrar de una vez los libros que ya tienes. Escribe uno por línea.</p>
    </div></div>
    <div class="panel">
      <label class="field"><span class="lbl">Tus libros</span>
        <textarea name="lines" rows="10" placeholder="Cien años de soledad - García Márquez&#10;Ficciones - Borges&#10;9788420471839"></textarea>
        <small>Formatos aceptados: el título solo, «Título - Autor», o el ISBN. Así la búsqueda acierta más.</small>
      </label>
      <div class="grid" style="margin-top:1rem">
        <label class="field c3"><span class="lbl">Estado inicial</span><select name="status">${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}" ${raw(k === 'leido' ? 'selected' : '')}>${v}</option>`)}</select></label>
        <label class="field c3"><span class="lbl">Formato</span><select name="format">${Object.entries(FORMATS).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></label>
      </div>
      <p class="hint" style="margin-top:.75rem">Después podrás ajustar cada libro: fechas, dificultad, géneros y calificación.</p>
      <div class="form-actions"><button type="button" class="btn primary" data-act="search">${icon('search')} Buscar coincidencias</button></div>
    </div>
    <div class="progress" hidden><i></i></div>
    <div class="bulk-list"></div>
    <div class="sticky-actions"><button type="button" class="btn primary" data-act="add" hidden>Agregar</button></div>
  </div>`);

  main.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.act === 'search') {
      const items = parseLines(main.querySelector('[name="lines"]').value);
      if (!items.length) { toast('Escribe al menos un libro.', { kind: 'err' }); return; }
      if (items.length > 200) { toast('Máximo 200 libros por vez.', { kind: 'err' }); return; }
      job = { items: items.map((it) => ({ ...it, state: 'pending', results: [], choice: -1 })), adding: false };
      drawList(main);
      await searchAll(main);
      if (job) drawList(main);
    } else if (t.dataset.act === 'add' && job) {
      await addAll(main);
    }
  });
  main.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-choice]');
    if (sel && job) {
      job.items[Number(sel.dataset.choice)].choice = Number(sel.value);
      drawList(main);
    }
  });
  return () => { job = null; };
}

export const _test = { parseLines, todayISO, state };
