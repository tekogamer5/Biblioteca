// Vista "Resumen": qué lees, cuánto, de quién y de qué géneros
import { state, allQuotes } from '../store.js';
import { html, raw, norm, cmp, fmtNum, plural, STATUS, DIFFICULTY, MONTHS_LONG, isAnonymous } from '../util.js';
import { coverHTML } from '../ui/bookart.js';

let period = 'todo';

const STATUS_VARS = { 'leido': '--st-leido', 'leyendo': '--st-leyendo', 'por-leer': '--st-por-leer', 'abandonado': '--st-abandonado' };

function niceStep(max) {
  if (max <= 5) return 1;
  if (max <= 10) return 2;
  const raw0 = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw0));
  const n = raw0 / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

/** Columnas verticales (una serie): eje con números enteros, valor solo en la más alta. */
function columns(data, { unit = ['libro', 'libros'] } = {}) {
  const max = Math.max(0, ...data.map((d) => d.value));
  if (!max) return html`<p class="chart-empty">Sin datos para este periodo.</p>`;
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let t = 0; t <= top; t += step) ticks.push(t);
  const peak = data.reduce((a, b) => (b.value > a.value ? b : a), data[0]);
  return html`<div class="cols">
    <div class="cols-plot">
      <div class="cols-grid" aria-hidden="true">${ticks.map((t) => html`<div style="bottom:${(t / top) * 100}%"><span>${t}</span></div>`)}</div>
      ${data.map((d) => {
        const pct = (d.value / top) * 100;
        return html`<div class="col" tabindex="0" style="--hpct:${pct}%" data-tip-title="${d.label}" data-tip="${plural(d.value, ...unit)}" aria-label="${d.label}: ${plural(d.value, ...unit)}">
          <i style="height:${pct}%"></i>${d === peak ? html`<span class="cap">${d.value}</span>` : ''}
        </div>`;
      })}
    </div>
    <div class="cols-x" aria-hidden="true">${data.map((d) => html`<span>${d.short ?? d.label}</span>`)}</div>
  </div>`;
}

/** Barras horizontales ordenadas: nombre, barra y cifra en cada fila. */
function hbars(rows, { unit = ['libro', 'libros'], href } = {}) {
  if (!rows.length) return html`<p class="chart-empty">Sin datos todavía.</p>`;
  const max = Math.max(...rows.map((r) => r.value));
  return html`<div class="hbars">${rows.map((r) => html`<div class="hbar${r.link === false ? ' rest' : ''}" tabindex="0" data-tip-title="${r.label}" data-tip="${plural(r.value, ...unit)}">
    <span class="h-name" title="${r.label}">${href && r.link !== false ? html`<a href="${href(r.label)}" style="color:inherit;text-decoration:none">${r.label}</a>` : r.label}</span>
    <span class="h-track"><span class="h-fill" style="width:calc((100% - 2.5rem) * ${(r.value / max).toFixed(4)})"></span><span class="h-val">${r.value}</span></span>
  </div>`)}</div>`;
}

function countBy(books, keysOf) {
  const m = new Map();
  for (const b of books) for (const k of keysOf(b)) {
    const key = norm(k);
    if (!key) continue;
    const cur = m.get(key) || { label: k, value: 0 };
    cur.value++;
    m.set(key, cur);
  }
  return [...m.values()].sort((a, b) => b.value - a.value || cmp(a.label, b.label));
}

function topWithOther(rows, n = 8) {
  if (rows.length <= n) return rows;
  const head = rows.slice(0, n - 1);
  const rest = rows.slice(n - 1).reduce((s, r) => s + r.value, 0);
  return [...head, { label: `Otros (${rows.length - n + 1})`, value: rest, link: false }];
}

function daysBetween(a, b) {
  const d = (new Date(b) - new Date(a)) / 86400000;
  return Number.isFinite(d) && d >= 0 ? d + 1 : null;
}

function statusCard(owned) {
  const total = owned.length;
  const parts = Object.keys(STATUS).map((k) => ({ k, n: owned.filter((b) => b.status === k).length })).filter((p) => p.n);
  if (!total) return html`<p class="chart-empty">Sin libros todavía.</p>`;
  const dark = { leyendo: true };
  return html`<div class="segbar" role="img" aria-label="${parts.map((p) => `${STATUS[p.k]}: ${p.n}`).join(', ')}">
      ${parts.map((p) => {
        const pct = (p.n / total) * 100;
        return html`<div class="${dark[p.k] ? 'dark-text' : ''}" style="flex:${p.n};background:var(${STATUS_VARS[p.k]})" tabindex="0" data-tip-title="${STATUS[p.k]}" data-tip="${plural(p.n, 'libro', 'libros')} (${Math.round(pct)}%)">${pct >= 9 ? `${Math.round(pct)}%` : ''}</div>`;
      })}
    </div>
    <div class="legend">${parts.map((p) => html`<span><i style="--sc:var(${STATUS_VARS[p.k]})"></i>${STATUS[p.k]}</span>`)}</div>
    <table class="status-table"><tbody>${parts.map((p) => html`<tr><td>${STATUS[p.k]}</td><td class="num">${p.n}</td></tr>`)}</tbody></table>`;
}

function draw(main) {
  const owned = state.books.filter((b) => !b.wishlist);
  if (!owned.length) {
    main.innerHTML = String(html`<div class="page"><div class="page-head"><div><h1 class="page-title">Resumen</h1></div></div>
      <div class="empty"><h2>Aún no hay nada que resumir</h2><p>Cuando registres libros, aquí verás cuánto lees, qué géneros y qué autores.</p></div></div>`);
    return;
  }
  const readAll = owned.filter((b) => b.status === 'leido');
  const years = [...new Set(readAll.filter((b) => b.endDate).map((b) => b.endDate.slice(0, 4)))].sort().reverse();
  if (period !== 'todo' && !years.includes(period)) period = 'todo';
  const inPeriod = (b) => period === 'todo' || (b.endDate || '').startsWith(period);
  const read = readAll.filter(inPeriod);
  const undated = readAll.filter((b) => !b.endDate).length;
  const pages = read.reduce((s, b) => s + (b.pages || 0), 0);
  const authors = countBy(read, (b) => b.authors.filter((a) => !isAnonymous(a)));
  const genres = countBy(read, (b) => b.genres);
  const topics = countBy(read, (b) => b.topics).slice(0, 18);
  const quotes = allQuotes().filter((q) => period === 'todo' || q.createdAt.startsWith(period));
  const reading = owned.filter((b) => b.status === 'leyendo');
  const toRead = owned.filter((b) => b.status === 'por-leer');
  const scope = period === 'todo' ? '' : ` en ${period}`;

  // Libros terminados en el tiempo
  let timeData;
  if (period === 'todo') {
    const ys = readAll.filter((b) => b.endDate).map((b) => Number(b.endDate.slice(0, 4)));
    if (ys.length) {
      const last = Math.max(...ys, new Date().getFullYear());
      const first = Math.max(Math.min(...ys), last - 14);
      timeData = [];
      for (let y = first; y <= last; y++) timeData.push({ label: String(y), value: ys.filter((x) => x === y).length });
    }
  } else {
    timeData = MONTHS_LONG.map((m, i) => ({
      label: `${m} de ${period}`, short: m.slice(0, 3),
      value: read.filter((b) => Number(b.endDate.slice(5, 7)) === i + 1).length,
    }));
  }

  const diffData = [1, 2, 3, 4, 5].map((d) => ({ label: DIFFICULTY[d], short: DIFFICULTY[d].replace('Muy ', 'Muy '), value: read.filter((b) => b.difficulty === d).length }));
  const noDiff = read.filter((b) => !b.difficulty).length;
  const BUCKETS = [[0, 150, 'Menos de 150'], [150, 300, '150 a 299'], [300, 450, '300 a 449'], [450, 600, '450 a 599'], [600, 1e9, '600 o más']];
  const pageData = BUCKETS.map(([a, z, l]) => ({ label: `${l} páginas`, short: l.replace(' o más', '+').replace('Menos de ', '<'), value: read.filter((b) => b.pages >= a && b.pages < z).length }));

  const withPages = read.filter((b) => b.pages);
  const longest = withPages.reduce((a, b) => (!a || b.pages > a.pages ? b : a), null);
  const shortest = withPages.reduce((a, b) => (!a || b.pages < a.pages ? b : a), null);
  const rated = read.filter((b) => b.rating);
  const favorites = rated.filter((b) => b.rating === 5);
  const spans = read.map((b) => (b.startDate && b.endDate ? daysBetween(b.startDate, b.endDate) : null)).filter(Boolean);
  const avg = (arr) => arr.reduce((s, x) => s + x, 0) / arr.length;

  main.innerHTML = String(html`<div class="page">
    <div class="page-head">
      <div><h1 class="page-title">Resumen</h1><p class="page-sub">Lo que lees, contado.</p></div>
      ${years.length ? html`<div class="stats-filter"><label for="period" class="lbl">Periodo</label>
        <select id="period" name="period"><option value="todo">Toda tu historia</option>${years.map((y) => html`<option value="${y}" ${raw(period === y ? 'selected' : '')}>${y}</option>`)}</select></div>` : ''}
    </div>

    <div class="kpis">
      <div class="kpi"><div class="k-label">Libros leídos${scope}</div><div class="k-value">${fmtNum(read.length)}</div>${period === 'todo' && undated ? html`<div class="k-note">${undated} sin fecha de lectura</div>` : ''}</div>
      <div class="kpi"><div class="k-label">Páginas leídas${scope}</div><div class="k-value">${fmtNum(pages)}</div>${withPages.length ? html`<div class="k-note">${fmtNum(Math.round(pages / withPages.length))} por libro en promedio</div>` : ''}</div>
      <div class="kpi"><div class="k-label">Autores distintos</div><div class="k-value">${fmtNum(authors.length)}</div></div>
      <div class="kpi"><div class="k-label">Citas guardadas${scope}</div><div class="k-value">${fmtNum(quotes.length)}</div></div>
      <div class="kpi"><div class="k-label">Leyendo ahora</div><div class="k-value">${reading.length}</div>${reading[0] ? html`<div class="k-note">${reading.map((b) => b.title).slice(0, 2).join(', ')}</div>` : ''}</div>
      <div class="kpi"><div class="k-label">Por leer</div><div class="k-value">${toRead.length}</div></div>
    </div>

    <div class="charts">
      <section class="chart-card wide">
        <h2>${period === 'todo' ? 'Libros terminados por año' : `Libros terminados en ${period}, por mes`}</h2>
        <p class="c-sub">Cuenta los libros marcados como leídos que tienen fecha de término.</p>
        ${timeData ? columns(timeData) : html`<p class="chart-empty">Agrega la fecha en que terminaste cada libro para ver este gráfico.</p>`}
      </section>
      <section class="chart-card">
        <h2>Géneros que más lees</h2>
        <p class="c-sub">Entre los libros leídos${scope}. Un libro puede contar en varios géneros.</p>
        ${hbars(topWithOther(genres), { href: (g) => `#/biblioteca?genre=${encodeURIComponent(g)}` })}
      </section>
      <section class="chart-card">
        <h2>Autores que más lees</h2>
        <p class="c-sub">Entre los libros leídos${scope}.</p>
        ${hbars(authors.slice(0, 8), { href: (a) => `#/biblioteca?q=${encodeURIComponent(a)}` })}
      </section>
      <section class="chart-card">
        <h2>Tu biblioteca por estado</h2>
        <p class="c-sub">Todos tus libros, sin contar la lista de deseos.</p>
        ${statusCard(owned)}
      </section>
      <section class="chart-card">
        <h2>Dificultad de lo leído</h2>
        <p class="c-sub">${noDiff ? `${plural(noDiff, 'libro', 'libros')} sin dificultad indicada.` : 'Según la dificultad que le diste a cada libro.'}</p>
        ${columns(diffData)}
      </section>
      <section class="chart-card">
        <h2>Extensión de lo leído</h2>
        <p class="c-sub">Libros por número de páginas.</p>
        ${columns(pageData)}
      </section>
      <section class="chart-card">
        <h2>Datos curiosos</h2>
        <dl class="highlights" style="margin-top:1rem">
          ${longest ? html`<div><dt>El más largo</dt><dd><a href="#/libro/${longest.id}">${longest.title}</a>, ${longest.pages} páginas</dd></div>` : ''}
          ${shortest && shortest !== longest ? html`<div><dt>El más corto</dt><dd><a href="#/libro/${shortest.id}">${shortest.title}</a>, ${shortest.pages} páginas</dd></div>` : ''}
          ${rated.length ? html`<div><dt>Calificación promedio</dt><dd>${avg(rated.map((b) => b.rating)).toFixed(1)} de 5, en ${plural(rated.length, 'libro', 'libros')}</dd></div>` : ''}
          ${favorites.length ? html`<div><dt>Con cinco estrellas</dt><dd>${raw(favorites.slice(0, 4).map((b) => String(html`<a href="#/libro/${b.id}">${b.title}</a>`)).join(', '))}${favorites.length > 4 ? ` y ${favorites.length - 4} más` : ''}</dd></div>` : ''}
          ${spans.length ? html`<div><dt>Tiempo promedio por libro</dt><dd>${plural(Math.round(avg(spans)), 'día', 'días')}</dd></div>` : ''}
          ${reading.length ? html`<div><dt>En la mesa de noche</dt><dd>${raw(reading.map((b) => String(html`<a href="#/libro/${b.id}">${b.title}</a>`)).join(', '))}</dd></div>` : ''}
        </dl>
        ${!longest && !rated.length && !spans.length ? html`<p class="chart-empty">Marca libros como leídos, con páginas y calificación, para ver estos datos.</p>` : ''}
      </section>
      ${topics.length ? html`<section class="chart-card wide">
        <h2>Temas frecuentes</h2>
        <p class="c-sub">Los temas que anotaste en los libros leídos${scope}.</p>
        <div class="tags">${topics.map((t) => html`<a class="tag" href="#/biblioteca?topic=${encodeURIComponent(t.label)}">${t.label} <span class="muted">${t.value}</span></a>`)}</div>
      </section>` : ''}
    </div>
  </div>`);
}

// ---------- Tooltip compartido ----------
let tip = null;
function showTip(el) {
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'tip';
    tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
  }
  tip.textContent = '';
  const strong = document.createElement('strong');
  strong.textContent = el.dataset.tip;
  const small = document.createElement('span');
  small.textContent = el.dataset.tipTitle;
  tip.append(strong, small);
  const r = el.getBoundingClientRect();
  const fill = el.querySelector('i, .h-fill');
  const fr = fill ? fill.getBoundingClientRect() : r;
  tip.style.left = `${(fill && el.classList.contains('hbar') ? fr.right : r.left + r.width / 2)}px`;
  tip.style.top = `${(fill && !el.classList.contains('hbar') ? fr.top : r.top)}px`;
  tip.hidden = false;
}
function hideTip() { if (tip) tip.hidden = true; }

export function render(main) {
  draw(main);
  main.addEventListener('change', (e) => {
    if (e.target.name === 'period') { period = e.target.value; draw(main); }
  });
  const over = (e) => { const el = e.target.closest('[data-tip]'); if (el) showTip(el); };
  const out = (e) => { if (e.target.closest('[data-tip]')) hideTip(); };
  main.addEventListener('pointerover', over);
  main.addEventListener('pointerout', out);
  main.addEventListener('focusin', over);
  main.addEventListener('focusout', out);
  return () => hideTip();
}

export { coverHTML };
