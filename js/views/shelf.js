// Vista "Estante": la estantería ilustrada, con arrastrar y soltar en la PC editora
import Sortable from '../../vendor/sortable.esm.js';
import {
  state, isEditor, getBook, reconcileLayout, saveLayout, arrangedLayout, ARRANGEMENTS,
  saveSettings, setDevicePrefs, effectiveWall, activateEditor,
} from '../store.js';
import { spineHTML, decoHTML, DECOS, itemWidth, spineMetrics } from '../ui/bookart.js';
import { html, raw, hash, uid, $, $$, debounce, plural, fmtDate } from '../util.js';
import { icon } from '../ui/icons.js';
import { openPreview } from '../ui/preview.js';
import { toast, confirmDialog } from '../ui/modal.js';

const WALLS = { durazno: 'Durazno', mostaza: 'Mostaza', crema: 'Crema', noche: 'Noche' };

let root = null;
let sortables = [];
let dragging = false;
let lastDragEnd = 0;
let openMenu = null;

export function render(main) {
  root = main;
  draw();
  const onResize = debounce(() => { measure(); decorateRows(); }, 150);
  window.addEventListener('resize', onResize);
  document.addEventListener('click', closeMenusOutside);
  return () => {
    destroySortables();
    window.removeEventListener('resize', onResize);
    document.removeEventListener('click', closeMenusOutside);
    root = null;
  };
}

export function onStoreChange(type) {
  if (type === 'publish' || !root) return;
  draw();
}

function destroySortables() {
  sortables.forEach((s) => s.destroy());
  sortables = [];
}

// ---------- Dibujo ----------
function itemHTML(it, editing) {
  if (it.t === 'b') {
    const b = getBook(it.id);
    return b ? spineHTML(b) : '';
  }
  if (it.t === 's') {
    const books = it.ids.map(getBook).filter(Boolean);
    return html`<div class="stack" data-stack>
      ${editing ? raw('<span class="stack-grip" title="Arrastra para mover la pila" aria-hidden="true"></span>') : ''}
      ${books.map((b) => spineHTML(b, { extraClass: 'lying', extraStyle: `--off:${(hash(b.id) % 9) - 4}px` }))}
    </div>`;
  }
  if (it.t === 'd') return decoHTML(it, { removable: editing });
  return '';
}

function toolbarHTML() {
  return html`<div class="room-toolbar" role="toolbar" aria-label="Herramientas de la estantería">
    <div class="menu">
      <button type="button" class="btn" data-menu="arrange" aria-haspopup="true">${icon('wand')} Reacomodar</button>
      <div class="menu-pop" data-pop="arrange" hidden>
        ${Object.entries(ARRANGEMENTS).map(([k, a]) => html`<button type="button" data-arrange="${k}">${a.label}</button>`)}
      </div>
    </div>
    <div class="menu">
      <button type="button" class="btn" data-menu="deco" aria-haspopup="true">${icon('plant')} Decorar</button>
      <div class="menu-pop" data-pop="deco" hidden>
        ${Object.entries(DECOS).map(([k, d]) => html`<button type="button" data-add-deco="${k}"><span class="deco-thumb">${raw(d.svg)}</span>${d.name}</button>`)}
      </div>
    </div>
    <div class="menu">
      <button type="button" class="btn" data-menu="look" aria-haspopup="true">${icon('sparkles')} Aspecto</button>
      <div class="menu-pop" data-pop="look" hidden>
        ${Object.entries(WALLS).map(([k, n]) => html`<button type="button" data-wall="${k}">Pared ${n.toLowerCase()}${effectiveWall() === k ? raw(' ✓') : ''}</button>`)}
        <button type="button" data-style="${state.settings.shelfStyle === 'repisas' ? 'mueble' : 'repisas'}">${state.settings.shelfStyle === 'repisas' ? 'Cambiar a mueble de madera' : 'Cambiar a repisas en la pared'}</button>
      </div>
    </div>
    <button type="button" class="btn" data-act="add-shelf">${icon('plus')} Estante</button>
    <button type="button" class="btn" data-act="remove-shelf" ${raw(state.layout?.shelves.length > 1 ? '' : 'disabled')}>${icon('minus')} Estante</button>
  </div>`;
}

function emptyHTML(editing) {
  if (editing) {
    return html`<section class="room"><div class="room-empty">
      <h2>Tu estantería está vacía</h2>
      <p class="muted">Agrega tu primer libro buscándolo por título o ISBN, o pega una lista con todos tus libros de una vez.</p>
      <div class="form-actions" style="justify-content:center">
        <a class="btn primary" href="#/agregar">${icon('plus')} Agregar un libro</a>
        <a class="btn" href="#/importar">${icon('listplus')} Importar una lista</a>
      </div>
    </div></section>`;
  }
  return html`<section class="room"><div class="room-empty">
    <h2>Aún no hay libros publicados</h2>
    <p class="muted">Si es la primera vez que abres tu biblioteca y estás en tu PC, empieza aquí: este dispositivo será el editor y desde él publicarás para verla en el celular.</p>
    <div class="form-actions" style="justify-content:center">
      <button type="button" class="btn primary" data-act="start-editor">${icon('edit')} Empezar en este dispositivo</button>
    </div>
    <p class="hint">En el celular no hace falta hacer nada: cuando publiques desde la PC, tus libros aparecerán aquí.</p>
  </div></section>`;
}

function draw() {
  if (!root) return;
  destroySortables();
  const editing = isEditor();
  const owned = state.books.filter((b) => !b.wishlist);
  if (!owned.length) {
    root.innerHTML = String(emptyHTML(editing));
    return;
  }
  const layout = reconcileLayout({ persist: editing });
  const style = state.settings.shelfStyle === 'repisas' ? 'repisas' : 'mueble';
  const wish = state.books.length - owned.length;
  const reading = owned.filter((b) => b.status === 'leyendo').length;

  root.innerHTML = String(html`<section class="room${editing ? ' editing' : ''}" aria-label="Estantería">
    ${editing ? toolbarHTML() : ''}
    <div class="case ${style}">
      <div class="case-sign">${state.settings.title || 'Mi biblioteca'}</div>
      <div class="case-frame">
        ${layout.shelves.map((sh, i) => html`<div class="shelf">
          <div class="row${sh.items.length ? '' : ' empty-row'}" data-shelf="${i}">${sh.items.map((it) => itemHTML(it, editing))}</div>
          <div class="board"></div>
        </div>`)}
      </div>
      <div class="case-base"></div>
    </div>
    <div class="room-foot">
      <span>${plural(owned.length, 'libro en el estante', 'libros en el estante')}${reading ? html`, ${reading} con cinta porque los estás leyendo` : ''}${wish ? html`. ${plural(wish, 'libro más', 'libros más')} en tu lista de deseos` : ''}.</span>
      ${editing ? html`<span>Arrastra los libros para acomodarlos entre los estantes. Haz clic en uno para verlo.</span>` : html`<span>${matchMedia('(hover: none)').matches ? 'Toca' : 'Haz clic en'} un libro para verlo.</span>`}
      <span class="swipe-hint" hidden>Desliza cada estante hacia los lados para ver todos.</span>
      ${!editing && state.publishedAt ? html`<span>Actualizado el ${fmtDate(state.publishedAt.slice(0, 10))}</span>` : ''}
    </div>
  </section>`);

  measure();
  decorateRows();
  if (editing) setupSortables();
}

/**
 * Ajusta el ancho del mueble a su contenido (crece con la colección hasta un máximo)
 * y guarda el ancho útil máximo para repartir libros nuevos.
 */
function measure() {
  const caseEl = root?.querySelector('.case');
  const rows = root ? $$('.row', root) : [];
  if (!caseEl || !rows.length) return;
  caseEl.style.removeProperty('--case-w');
  const row = rows[0];
  const cs = getComputedStyle(row);
  const rowPad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const full = row.clientWidth - rowPad;
  if (isEditor() && full > 300 && innerWidthIsDesktop()) state.shelfCapacity = full;
  state.shelfHeight = row.clientHeight;
  if (!innerWidthIsDesktop()) return;
  let maxContent = 0;
  for (const r of rows) {
    const kids = [...r.children];
    if (!kids.length) continue;
    const a = kids[0].getBoundingClientRect();
    const z = kids[kids.length - 1].getBoundingClientRect();
    maxContent = Math.max(maxContent, z.right - a.left);
  }
  const frame = root.querySelector('.case-frame');
  const fcs = getComputedStyle(frame);
  const framePad = parseFloat(fcs.paddingLeft) + parseFloat(fcs.paddingRight);
  const want = Math.max(540, maxContent + 80) + rowPad + framePad;
  if (want < caseEl.clientWidth) caseEl.style.setProperty('--case-w', `${Math.round(want)}px`);
}

/** Inclina el último libro de algunos estantes y marca los estantes llenos. */
function decorateRows() {
  if (!root) return;
  let anyOverflow = false;
  $$('.row', root).forEach((row, i) => {
    row.querySelectorAll('.lean').forEach((b) => b.classList.remove('lean'));
    const kids = [...row.children];
    const last = kids[kids.length - 1];
    const prev = kids[kids.length - 2];
    const cs = getComputedStyle(row);
    const innerRight = row.getBoundingClientRect().right - parseFloat(cs.paddingRight);
    if (last?.classList.contains('book') && prev?.classList.contains('book') && row.scrollWidth <= row.clientWidth) {
      const spare = innerRight - last.getBoundingClientRect().right;
      if (spare > 44 && hash(last.dataset.id + i) % 3 !== 0) last.classList.add('lean');
    }
    const over = row.scrollWidth > row.clientWidth + 2;
    if (over) anyOverflow = true;
    row.classList.toggle('over', over && isEditor() && innerWidthIsDesktop());
  });
  const hint = root.querySelector('.swipe-hint');
  if (hint) hint.hidden = !(anyOverflow && !innerWidthIsDesktop());
}
const innerWidthIsDesktop = () => window.innerWidth > 760;

// ---------- Arrastrar y soltar ----------
function setupSortables() {
  const common = {
    group: 'shelf',
    animation: 170,
    forceFallback: true,
    fallbackOnBody: true,
    fallbackTolerance: 4,
    swapThreshold: 0.6,
    filter: '.deco-x',
    preventOnFilter: false,
    onStart: (e) => {
      dragging = true;
      root.classList.add('is-dragging');
      e.item.classList.remove('lean');
    },
    onEnd: () => {
      root?.classList.remove('is-dragging');
      if (dragging) lastDragEnd = Date.now();
      dragging = false;
      persistFromDOM();
    },
  };
  $$('.row', root).forEach((row) => {
    sortables.push(Sortable.create(row, { ...common, direction: 'horizontal', draggable: '.book, .stack, .deco' }));
  });
  $$('.stack', root).forEach((st) => {
    sortables.push(Sortable.create(st, {
      ...common,
      direction: 'vertical',
      draggable: '.book',
      group: {
        name: 'shelf',
        put: (to, from, dragEl) => dragEl.classList.contains('book') && to.el.querySelectorAll(':scope > .book').length < 8,
      },
    }));
  });
}

function readLayout() {
  return {
    shelves: $$('.row', root).map((row) => ({
      items: [...row.children].map((el) => {
        if (el.classList.contains('book')) return { t: 'b', id: el.dataset.id };
        if (el.classList.contains('stack')) {
          const ids = [...el.querySelectorAll(':scope > .book')].map((b) => b.dataset.id);
          return ids.length ? { t: 's', ids } : null;
        }
        if (el.classList.contains('deco')) return { t: 'd', id: el.dataset.decoId, kind: el.dataset.kind };
        return null;
      }).filter(Boolean),
    })),
  };
}

async function persistFromDOM() {
  if (!root) return;
  const next = readLayout();
  if (JSON.stringify(next) === JSON.stringify(state.layout)) { decorateRows(); return; }
  await saveLayout(next);
}

async function applyLayout(next, message) {
  const prev = structuredClone(state.layout);
  await saveLayout(next);
  toast(message, { action: { label: 'Deshacer', fn: () => saveLayout(prev) } });
}

// ---------- Acciones ----------
function closeMenusOutside(e) {
  if (openMenu && !e.target.closest('.menu')) {
    openMenu.hidden = true;
    openMenu = null;
  }
}

function freestShelf(layout) {
  let best = 0, bestUsed = Infinity;
  layout.shelves.forEach((sh, i) => {
    const used = sh.items.reduce((s, it) => s + itemWidth(it, getBook, state.shelfHeight), 0);
    if (used < bestUsed) { best = i; bestUsed = used; }
  });
  return best;
}

async function onClick(e) {
  if (!root) return;
  const book = e.target.closest('.book');
  if (book && root.contains(book)) {
    if (Date.now() - lastDragEnd < 350) return;
    openPreview(book.dataset.id, book);
    return;
  }
  const menuBtn = e.target.closest('[data-menu]');
  if (menuBtn) {
    const pop = root.querySelector(`[data-pop="${menuBtn.dataset.menu}"]`);
    const willOpen = pop.hidden;
    $$('.menu-pop', root).forEach((p) => { p.hidden = true; });
    pop.hidden = !willOpen;
    openMenu = willOpen ? pop : null;
    if (willOpen) pop.querySelector('button')?.focus();
    return;
  }
  const t = e.target.closest('button');
  if (!t) return;
  if (openMenu) { openMenu.hidden = true; openMenu = null; }

  if (t.dataset.arrange) {
    const key = t.dataset.arrange;
    await applyLayout(arrangedLayout(key), `Estantería reacomodada: ${ARRANGEMENTS[key].label.toLowerCase()}.`);
  } else if (t.dataset.addDeco) {
    const layout = structuredClone(state.layout);
    layout.shelves[freestShelf(layout)].items.push({ t: 'd', id: uid(), kind: t.dataset.addDeco });
    await saveLayout(layout);
  } else if (t.dataset.removeDeco) {
    const layout = structuredClone(state.layout);
    layout.shelves.forEach((sh) => { sh.items = sh.items.filter((it) => !(it.t === 'd' && it.id === t.dataset.removeDeco)); });
    await saveLayout(layout);
  } else if (t.dataset.wall) {
    if (isEditor()) await saveSettings({ wall: t.dataset.wall });
    setDevicePrefs({ wall: '' });
  } else if (t.dataset.style) {
    await saveSettings({ shelfStyle: t.dataset.style });
  } else if (t.dataset.act === 'start-editor') {
    const ok = await confirmDialog('Aquí guardarás tus libros, citas y notas, y desde aquí los publicarás. Te conviene hacerlo en tu PC principal.', { title: '¿Usar este dispositivo como editor?', ok: 'Empezar' });
    if (ok) {
      await activateEditor('published');
      toast('Listo. Agrega tu primer libro o importa una lista.');
    }
  } else if (t.dataset.act === 'add-shelf') {
    const layout = structuredClone(state.layout);
    layout.shelves.push({ items: [] });
    await saveLayout(layout);
    root.querySelector('.shelf:last-child')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else if (t.dataset.act === 'remove-shelf') {
    const layout = structuredClone(state.layout);
    if (layout.shelves.length < 2) return;
    const removed = layout.shelves.pop();
    layout.shelves[layout.shelves.length - 1].items.push(...removed.items);
    await applyLayout(layout, removed.items.length
      ? 'Se quitó el último estante; sus libros pasaron al estante de arriba.'
      : 'Se quitó el último estante.');
  }
}

document.addEventListener('click', (e) => {
  if (root && root.contains(e.target)) onClick(e);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openMenu) {
    openMenu.hidden = true;
    openMenu = null;
  }
});

export { spineMetrics };
