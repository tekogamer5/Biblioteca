// Vista "Citas": todas las frases guardadas, con una al azar destacada
import { allQuotes, coverSrc, usedQuoteTags, state } from '../store.js';
import { html, raw, norm, cmp, debounce, plural } from '../util.js';
import { coverHTML } from '../ui/bookart.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/modal.js';

let f = { q: '', book: '', tag: '' };
let featured = null;

function filtered() {
  const q = norm(f.q);
  return allQuotes().filter((x) => {
    if (f.book && x.book.id !== f.book) return false;
    if (f.tag && !x.tags.some((t) => norm(t) === norm(f.tag))) return false;
    if (q && !norm(`${x.text} ${x.comment} ${x.book.title} ${x.book.authors.join(' ')} ${x.tags.join(' ')}`).includes(q)) return false;
    return true;
  }).sort((a, b) => cmp(b.createdAt, a.createdAt));
}

function pickFeatured(list) {
  if (!list.length) return null;
  let next = list[Math.floor(Math.random() * list.length)];
  if (list.length > 1 && featured && next.id === featured.id) next = list.find((x) => x.id !== featured.id);
  return next;
}

function featuredHTML(x) {
  if (!x) return '';
  return html`<figure class="feature-quote">
    <blockquote>${x.text}</blockquote>
    <figcaption>
      <span class="who"><a href="#/libro/${x.book.id}">${x.book.title}</a>${x.book.authors.length ? html`, ${x.book.authors.join(', ')}` : ''}${x.page ? html`<span class="muted">, página ${x.page}</span>` : ''}</span>
      <span class="grow"></span>
      <button type="button" class="btn small" data-act="copy" data-id="${x.id}">${icon('copy')} Copiar</button>
      <button type="button" class="btn small" data-act="shuffle">${icon('shuffle')} Otra cita</button>
    </figcaption>
  </figure>`;
}

function wallHTML(list) {
  if (!list.length) return html`<div class="empty"><h2>Ninguna cita coincide</h2><p>Prueba con otra palabra o quita los filtros.</p></div>`;
  return html`<p class="result-count">${plural(list.length, 'cita', 'citas')}</p>
  <div class="quote-wall">${list.map((x) => html`<figure class="quote-card">
    <blockquote>${x.text}</blockquote>
    <figcaption class="src">
      ${coverHTML(x.book, coverSrc(x.book), { fit: 'box' })}
      <div><a href="#/libro/${x.book.id}">${x.book.title}</a><span>${x.book.authors.join(', ')}${x.page ? `, página ${x.page}` : ''}</span></div>
    </figcaption>
  </figure>`)}</div>`;
}

export function render(main) {
  const all = allQuotes();
  if (!all.length) {
    main.innerHTML = String(html`<div class="page"><div class="page-head"><div><h1 class="page-title">Citas</h1></div></div>
      <div class="empty"><h2>Aún no hay citas</h2>
      <p>Abre la ficha de un libro y guarda ahí las frases que te marquen, con su página. Aquí se juntan todas.</p>
      <a class="btn" href="#/biblioteca">Ir a la biblioteca</a></div></div>`);
    return;
  }
  if (f.book && !state.byId.has(f.book)) f.book = '';
  featured = pickFeatured(all);
  const books = [...new Map(all.map((x) => [x.book.id, x.book])).values()].sort((a, b) => cmp(a.title, b.title));
  const tags = usedQuoteTags();
  main.innerHTML = String(html`<div class="page">
    <div class="page-head"><div>
      <h1 class="page-title">Citas</h1>
      <p class="page-sub">${plural(all.length, 'frase guardada', 'frases guardadas')} de ${plural(books.length, 'libro', 'libros')}.</p>
    </div></div>
    <div data-featured>${featuredHTML(featured)}</div>
    <div class="toolbar">
      <label class="search"><span class="sr-only">Buscar en las citas</span>${icon('search')}<input type="search" name="q" value="${f.q}" placeholder="Buscar una palabra en tus citas"></label>
      <select name="book" aria-label="Libro"><option value="">Todos los libros</option>${books.map((b) => html`<option value="${b.id}" ${raw(f.book === b.id ? 'selected' : '')}>${b.title}</option>`)}</select>
      ${tags.length ? html`<select name="tag" aria-label="Etiqueta"><option value="">Todas las etiquetas</option>${tags.map((t) => html`<option value="${t.value}" ${raw(norm(f.tag) === norm(t.value) ? 'selected' : '')}>${t.value} (${t.n})</option>`)}</select>` : ''}
    </div>
    <div data-wall>${wallHTML(filtered())}</div>
  </div>`);

  const redraw = () => { main.querySelector('[data-wall]').innerHTML = String(wallHTML(filtered())); };
  const onInput = debounce(redraw, 160);
  main.addEventListener('input', (e) => { if (e.target.name === 'q') { f.q = e.target.value; onInput(); } });
  main.addEventListener('change', (e) => {
    if (e.target.name === 'book' || e.target.name === 'tag') { f[e.target.name] = e.target.value; redraw(); }
  });
  main.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.act === 'shuffle') {
      featured = pickFeatured(filtered().length ? filtered() : allQuotes());
      main.querySelector('[data-featured]').innerHTML = String(featuredHTML(featured));
    } else if (t.dataset.act === 'copy' && featured) {
      const b = featured.book;
      try {
        await navigator.clipboard.writeText(`«${featured.text}»\n— ${b.authors.join(', ')}, ${b.title}${featured.page ? `, p. ${featured.page}` : ''}`);
        toast('Cita copiada.');
      } catch { toast('No se pudo copiar.', { kind: 'err' }); }
    }
  });
}
