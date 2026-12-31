// Arte de los libros: lomos para la estantería, portadas generadas y objetos decorativos
import { hash, clamp, shade, isDark, harmonize, html, raw, esc } from '../util.js';

// Paleta plana inspirada en las ilustraciones de referencia
export const PALETTE = [
  { hex: '#2C4770', name: 'Azul marino' },
  { hex: '#7C8AA5', name: 'Azul acero' },
  { hex: '#E07A3A', name: 'Naranja' },
  { hex: '#B3472F', name: 'Óxido' },
  { hex: '#5E9B4C', name: 'Verde hoja' },
  { hex: '#2E7C82', name: 'Petróleo' },
  { hex: '#E3A83A', name: 'Mostaza' },
  { hex: '#7C4A7E', name: 'Ciruela' },
  { hex: '#EFE0C2', name: 'Crema' },
  { hex: '#45505E', name: 'Pizarra' },
  { hex: '#E58E86', name: 'Rosa viejo' },
  { hex: '#3E6B48', name: 'Bosque' },
  { hex: '#9C6B3C', name: 'Cuero' },
  { hex: '#D9C9A8', name: 'Lino' },
];

export const SPINE_STYLES = [
  'Filetes', 'Etiqueta', 'Medallón', 'Franja', 'Cabeza y pie', 'Líneas finas',
];

/** Medidas y colores del lomo de un libro, estables entre recargas. */
export function spineMetrics(book) {
  const h = hash(book.id + '|' + book.title);
  const pages = book.pages || 260;
  const width = clamp(Math.round(17 + pages / 15), 21, 62);
  const height = 0.74 + ((h >>> 5) % 23) / 100;
  const color = book.spineColor || (book.coverColor ? harmonize(book.coverColor) : PALETTE[h % PALETTE.length].hex);
  const style = Number.isInteger(book.spineStyle) ? book.spineStyle : (h >>> 9) % SPINE_STYLES.length;
  const dark = isDark(color);
  return {
    width, height, color, style,
    c2: shade(color, -0.28),
    c3: dark ? shade(color, 0.62) : shade(color, -0.42),
    tc: dark ? '#FBF3E4' : '#2A211B',
  };
}

function spineVars(m) {
  return `--c:${m.color};--c2:${m.c2};--c3:${m.c3};--tc:${m.tc};--w:${m.width}px;--h:${m.height.toFixed(2)}`;
}

/** Lomo de un libro (de pie o acostado según el contenedor). */
export function spineHTML(book, { lean = false, extraClass = '', extraStyle = '', metrics = null } = {}) {
  const m = metrics || spineMetrics(book);
  const author = book.authors?.[0] || '';
  return html`<button type="button" class="book s${m.style}${lean ? ' lean' : ''}${book.status === 'leyendo' ? ' reading' : ''} ${extraClass}"
    data-id="${book.id}" style="${spineVars(m)};${extraStyle}"
    aria-label="${book.title}${author ? ', de ' + author : ''}" title="${book.title}${author ? ' — ' + author : ''}">
    <span class="t">${book.title}</span>${book.status === 'leyendo' ? raw('<span class="ribbon" aria-hidden="true"></span>') : ''}
  </button>`;
}

/** Portada generada para libros sin imagen. */
export function generatedCover(book) {
  const m = spineMetrics(book);
  const author = (book.authors || []).join(', ');
  return html`<div class="gcover g${m.style % 3}" style="${spineVars(m)}" aria-hidden="true">
    <div class="gc-in">
      <span class="gc-title">${book.title}</span>
      <span class="gc-rule"></span>
      ${author ? html`<span class="gc-author">${author}</span>` : ''}
    </div>
  </div>`;
}

/**
 * Portada: imagen si existe, con la portada generada como respaldo.
 * fit 'box' = caja 2:3 recortada (cuadrículas); 'natural' = proporción real (ficha).
 */
export function coverHTML(book, src, { fit = 'box', eager = false } = {}) {
  const alt = `Portada de ${book.title}`;
  if (!src) return html`<div class="cover cover-${fit} no-img">${generatedCover(book)}</div>`;
  return html`<div class="cover cover-${fit}">
    ${generatedCover(book)}
    <img src="${src}" alt="${alt}" ${raw(eager ? '' : 'loading="lazy"')} decoding="async" draggable="false">
  </div>`;
}

// ---------- Decoración de la estantería ----------
export const DECOS = {
  planta: {
    name: 'Planta', h: 0.66, ratio: 64 / 92,
    svg: `<svg viewBox="0 0 64 92"><ellipse cx="20" cy="30" rx="8" ry="20" transform="rotate(-28 20 30)" fill="#5E9B4C"/><ellipse cx="44" cy="28" rx="8" ry="21" transform="rotate(26 44 28)" fill="#3E6B48"/><ellipse cx="32" cy="22" rx="8" ry="22" fill="#7DB363"/><ellipse cx="14" cy="46" rx="6" ry="15" transform="rotate(-58 14 46)" fill="#3E6B48"/><ellipse cx="50" cy="46" rx="6" ry="15" transform="rotate(58 50 46)" fill="#5E9B4C"/><path d="M15 60h34l-4 30H19z" fill="#C8693F"/><rect x="11" y="55" width="42" height="9" rx="2" fill="#B35A33"/></svg>`,
  },
  globo: {
    name: 'Globo terráqueo', h: 0.74, ratio: 64 / 96,
    svg: `<svg viewBox="0 0 64 96"><ellipse cx="32" cy="91" rx="17" ry="4.5" fill="#6B3A22"/><rect x="29.5" y="70" width="5" height="21" fill="#8A4B2B"/><path d="M8 40a24 24 0 0 0 40 18" fill="none" stroke="#D69A2D" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="38" r="22" fill="#4F8FC0"/><path d="M22 22c6-4 12-3 14 2s-3 6-7 7-6 6-9 4-4-9 2-13zM40 40c5-2 10 1 9 6s-6 9-10 8-5-4-3-8 1-5 4-6zM18 44c3 0 5 3 4 6s-4 4-5 1-2-7 1-7z" fill="#7DB363"/><circle cx="25" cy="30" r="5" fill="#fff" opacity=".18"/></svg>`,
  },
  manzana: {
    name: 'Manzana', h: 0.36, ratio: 50 / 56,
    svg: `<svg viewBox="0 0 50 56"><path d="M25 14c-8-6-22-3-22 14 0 14 10 27 17 27 3 0 4-2 5-2s2 2 5 2c7 0 17-13 17-27 0-17-14-20-22-14z" fill="#D2453A"/><path d="M12 22c2-4 6-6 9-5" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none" opacity=".45"/><path d="M25 14c0-5 1-9 4-12" stroke="#6B3A22" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M28 8c4-6 12-6 15-3-4 5-10 6-15 3z" fill="#5E9B4C"/></svg>`,
  },
  vela: {
    name: 'Vela', h: 0.62, ratio: 40 / 92,
    svg: `<svg viewBox="0 0 40 92"><path d="M20 4c5 7 7 11 7 15a7 7 0 0 1-14 0c0-4 2-8 7-15z" fill="#F2B33D"/><path d="M20 12c2 4 3 6 3 8a3 3 0 0 1-6 0c0-2 1-4 3-8z" fill="#FBE08A"/><rect x="18.8" y="24" width="2.4" height="6" fill="#4A3426"/><rect x="11" y="30" width="18" height="50" rx="2" fill="#F3E6C8"/><path d="M11 36c3 0 3 6 6 6s2-6 5-6 3 4 7 4" stroke="#E6D3AC" stroke-width="3" fill="none"/><ellipse cx="20" cy="85" rx="17" ry="5" fill="#D69A2D"/><rect x="5" y="80" width="30" height="5" rx="2" fill="#C2862A"/></svg>`,
  },
  reloj: {
    name: 'Reloj de arena', h: 0.56, ratio: 44 / 80,
    svg: `<svg viewBox="0 0 44 80"><rect x="4" y="2" width="36" height="7" rx="2" fill="#8A4B2B"/><rect x="4" y="71" width="36" height="7" rx="2" fill="#8A4B2B"/><rect x="7" y="9" width="3" height="62" fill="#6B3A22"/><rect x="34" y="9" width="3" height="62" fill="#6B3A22"/><path d="M12 10h20c0 14-8 20-8 30s8 16 8 30H12c0-14 8-20 8-30s-8-16-8-30z" fill="#DCEEF2" opacity=".85"/><path d="M15 16h14c-1 7-5 11-7 15-2-4-6-8-7-15zM13 69c1-9 6-14 9-14s8 5 9 14z" fill="#E3A83A"/></svg>`,
  },
  lapices: {
    name: 'Lápices', h: 0.6, ratio: 50 / 86,
    svg: `<svg viewBox="0 0 50 86"><g transform="rotate(-10 16 40)"><rect x="12" y="10" width="7" height="40" fill="#E3A83A"/><path d="M12 10l3.5-8 3.5 8z" fill="#E9C9A0"/></g><g transform="rotate(8 34 40)"><rect x="30" y="6" width="7" height="44" fill="#2E7C82"/><path d="M30 6l3.5-8 3.5 8z" fill="#E9C9A0"/></g><rect x="22" y="14" width="7" height="36" fill="#B3472F"/><path d="M22 14l3.5-8 3.5 8z" fill="#E9C9A0"/><path d="M8 40h34l-3 44H11z" fill="#45505E"/><rect x="8" y="48" width="34" height="5" fill="#5D6878"/></svg>`,
  },
  taza: {
    name: 'Taza', h: 0.4, ratio: 60 / 56,
    svg: `<svg viewBox="0 0 60 56"><path d="M41 18h6a9 9 0 0 1 0 18h-6" fill="none" stroke="#2C4770" stroke-width="5"/><path d="M6 12h38v30a10 10 0 0 1-10 10H16A10 10 0 0 1 6 42z" fill="#2C4770"/><rect x="6" y="22" width="38" height="6" fill="#EFE0C2"/><path d="M18 2c-3 3 3 5 0 8M28 2c-3 3 3 5 0 8" stroke="#C9B9A0" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`,
  },
};

export function decoHTML(item, { removable = false } = {}) {
  const d = DECOS[item.kind] || DECOS.planta;
  const x = removable
    ? html`<button type="button" class="deco-x" data-remove-deco="${item.id}" aria-label="Quitar ${d.name}">×</button>`
    : '';
  return html`<div class="deco" data-kind="${item.kind}" data-deco-id="${item.id}" style="--dh:${d.h};--dr:${d.ratio}" title="${d.name}" ${raw(removable ? '' : 'role="img"')} aria-label="${d.name}">${raw(d.svg)}${x}</div>`;
}

/** Ancho aproximado (px) de un elemento del estante, para repartir libros entre niveles. */
export function itemWidth(item, getBook, shelfH = 168) {
  const gap = 3;
  if (item.t === 'b') {
    const b = getBook(item.id);
    return b ? spineMetrics(b).width + gap : 0;
  }
  if (item.t === 's') {
    const lens = item.ids.map((id) => getBook(id)).filter(Boolean).map((b) => spineMetrics(b).height * shelfH * 0.86);
    return (lens.length ? Math.max(...lens) : 0) + 10;
  }
  if (item.t === 'd') {
    const d = DECOS[item.kind] || DECOS.planta;
    return d.h * shelfH * d.ratio + 10;
  }
  return 0;
}

export function difficultyDots(n) {
  if (!n) return html`<span class="muted">Sin indicar</span>`;
  return html`<span class="dots" aria-label="Dificultad ${n} de 5">${raw(
    [1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join(''),
  )}</span>`;
}

export function stars(n, { size = '' } = {}) {
  if (!n) return '';
  return raw(`<span class="stars ${size}" aria-label="${n} de 5 estrellas">${'★'.repeat(n)}<span class="off">${'★'.repeat(5 - n)}</span></span>`);
}

export const escAttr = esc;
