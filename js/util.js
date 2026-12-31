// Utilidades generales de la app

// ---------- HTML seguro ----------
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s ?? ''));

function renderVal(v) {
  if (v == null || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(renderVal).join('');
  return esc(v);
}

/** Plantilla que escapa todo lo interpolado salvo lo marcado con raw() u otro html``. */
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < vals.length) out += renderVal(vals[i]);
  });
  return new Raw(out);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- Identificadores y hashes ----------
export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

/** Hash FNV-1a de 32 bits: estable para elegir colores y formas de cada lomo. */
export function hash(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// ---------- Texto ----------
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
export const cmp = (a, b) => collator.compare(String(a ?? ''), String(b ?? ''));

const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'van', 'von', 'der', 'di', 'da', 'le', 'du', 'y']);
const ANON = /^(an[oó]nimo|anonymous|varios|varios autores|desconocido|unknown)$/i;
export const isAnonymous = (name) => ANON.test(String(name || '').trim());

/** Clave para ordenar por apellido: "Antoine de Saint-Exupéry" → "saint-exupery antoine de". */
export function authorKey(name) {
  const n = String(name || '').trim();
  if (!n) return '';
  if (n.includes(',')) return norm(n);
  if (isAnonymous(n)) return 'zzz';
  const words = n.split(/\s+/).filter((w) => !/^(jr\.?|sr\.?|ii|iii)$/i.test(w));
  const last = words.pop() || '';
  const rest = words.filter((w) => !PARTICLES.has(w.toLowerCase()));
  return norm(`${last} ${rest.join(' ')}`);
}

export function splitList(str) {
  return uniq(String(str ?? '').split(/[,;\n]/).map((s) => s.trim()).filter(Boolean));
}

export function uniq(arr) {
  const seen = new Set();
  const out = [];
  for (const v of arr) {
    const k = norm(v);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out;
}

export function titleCase(s) {
  const small = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'o', 'u', 'en', 'a', 'al', 'un', 'una', 'por', 'con', 'para', 'sin', 'the', 'of', 'and']);
  return String(s).toLowerCase().split(/(\s+)/).map((w, i) => {
    if (/^\s+$/.test(w)) return w;
    if (i > 0 && small.has(w)) return w;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join('');
}

export function truncate(s, n) {
  s = String(s ?? '');
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
}

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export const toInt = (v) => {
  const n = parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(n) ? n : null;
};

export function parseYear(v) {
  const m = String(v ?? '').match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : null;
}

export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

export function debounce(fn, ms = 250) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const nowISO = () => new Date().toISOString();
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const MONTHS_LONG = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function fmtDate(iso, { long = false } = {}) {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (!m) return String(iso);
  const [, y, mo, d] = m;
  const month = (long ? MONTHS_LONG : MONTHS)[parseInt(mo, 10) - 1];
  if (long) return d ? `${parseInt(d, 10)} de ${month} de ${y}` : `${month} de ${y}`;
  return d ? `${parseInt(d, 10)} ${month} ${y}` : `${month} ${y}`;
}

export function fmtRelative(iso) {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'hace un momento';
  if (diff < 3600) return `hace ${Math.round(diff / 60)} min`;
  if (diff < 86400) return `hace ${Math.round(diff / 3600)} h`;
  const days = Math.round(diff / 86400);
  if (days < 30) return days === 1 ? 'ayer' : `hace ${days} días`;
  return fmtDate(iso.slice(0, 10));
}

export const fmtNum = (n) => new Intl.NumberFormat('es-GT').format(n ?? 0);

// ---------- Archivos ----------
export function downloadBlob(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function blobToDataURL(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

export async function dataURLToBlob(dataURL) {
  const r = await fetch(dataURL);
  return r.blob();
}

export function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

// ---------- Color ----------
export function hexToRgb(hex) {
  let h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (!Number.isFinite(n) || h.length !== 6) return { r: 128, g: 128, b: 128 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export const rgbToHex = ({ r, g, b }) =>
  '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');

export function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex({ r: A.r + (B.r - A.r) * t, g: A.g + (B.g - A.g) * t, b: A.b + (B.b - A.b) * t });
}

export const shade = (hex, t) => (t < 0 ? mix(hex, '#1a120c', -t) : mix(hex, '#fffaf0', t));

export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export const isDark = (hex) => luminance(hex) < 0.36;

export function rgbToHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h, s, l };
}

export function hslToRgb({ h, s, l }) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

/** Suaviza colores muy chillones para que convivan con la paleta plana. */
export function harmonize(hex) {
  const hsl = rgbToHsl(hexToRgb(hex));
  hsl.s = Math.min(hsl.s, 0.6);
  hsl.l = clamp(hsl.l, 0.24, 0.8);
  if (hsl.h >= 45 && hsl.h <= 75 && hsl.l > 0.55) hsl.l = Math.min(hsl.l, 0.62); // amarillos limón
  return rgbToHex(hslToRgb(hsl));
}

// ---------- Vocabulario de la app ----------
export const STATUS = {
  'leido': 'Leído',
  'leyendo': 'Leyendo',
  'por-leer': 'Por leer',
  'abandonado': 'Abandonado',
};
export const STATUS_KEYS = Object.keys(STATUS);

export const DIFFICULTY = ['Sin indicar', 'Muy ligera', 'Ligera', 'Media', 'Exigente', 'Muy densa'];

export const FORMATS = {
  'fisico': 'Libro físico',
  'digital': 'Digital',
  'audio': 'Audiolibro',
  'prestado': 'Prestado',
};

export const GENRES = [
  'Novela', 'Cuento', 'Poesía', 'Teatro', 'Ensayo', 'Clásicos', 'Literatura latinoamericana',
  'Realismo mágico', 'Fantasía', 'Ciencia ficción', 'Distopía', 'Misterio y policiaca', 'Terror',
  'Romance', 'Histórica', 'Aventura', 'Humor', 'Cómic y novela gráfica', 'Manga',
  'Filosofía', 'Psicología', 'Historia', 'Política', 'Sociología', 'Antropología', 'Economía',
  'Ciencia', 'Divulgación científica', 'Medio ambiente', 'Ecología', 'Agua e hidrología',
  'Geografía', 'Matemáticas', 'Tecnología', 'Biografía', 'Memorias', 'Desarrollo personal',
  'Espiritualidad', 'Religión', 'Mitología', 'Arte', 'Música', 'Viajes', 'Educación',
  'Académico', 'Infantil', 'Juvenil',
];

export const LANGS = {
  spa: 'Español', eng: 'Inglés', por: 'Portugués', fre: 'Francés', fra: 'Francés', ger: 'Alemán', deu: 'Alemán',
  ita: 'Italiano', jpn: 'Japonés', rus: 'Ruso', chi: 'Chino', zho: 'Chino', cat: 'Catalán', lat: 'Latín',
  es: 'Español', en: 'Inglés', pt: 'Portugués', fr: 'Francés', de: 'Alemán', it: 'Italiano', ja: 'Japonés', ru: 'Ruso', zh: 'Chino', ca: 'Catalán',
};
export const langName = (code) => (code ? LANGS[String(code).toLowerCase()] || '' : '');
