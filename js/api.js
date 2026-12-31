// Búsqueda de libros y portadas en Open Library y (opcionalmente) Google Books
import { norm, parseYear, titleCase, langName, uniq } from './util.js';

const OL = 'https://openlibrary.org';
const GB_KEY = 'biblioteca.googleBooksKey';
const OL_FIELDS = [
  'key', 'title', 'subtitle', 'author_name', 'first_publish_year', 'cover_i', 'number_of_pages_median',
  'subject', 'isbn', 'publisher', 'language', 'ratings_average', 'ratings_count',
  'editions', 'editions.key', 'editions.title', 'editions.subtitle', 'editions.language', 'editions.isbn',
  'editions.cover_i', 'editions.publisher', 'editions.publish_date',
].join(',');

export const getGoogleKey = () => localStorage.getItem(GB_KEY) || '';
export const setGoogleKey = (k) => (k ? localStorage.setItem(GB_KEY, k.trim()) : localStorage.removeItem(GB_KEY));

export const olCover = (id, size = 'L') => `https://covers.openlibrary.org/b/id/${id}-${size}.jpg`;
export const olIsbnCover = (isbn, size = 'L') => `https://covers.openlibrary.org/b/isbn/${isbn}-${size}.jpg?default=false`;

export function cleanIsbn(q) {
  const s = String(q).replace(/[\s-]/g, '');
  return /^(97[89]\d{10}|\d{9}[\dXx])$/.test(s) ? s.toUpperCase() : '';
}

async function getJSON(url, signal) {
  const r = await fetch(url, { signal });
  if (!r.ok) {
    const err = new Error(`HTTP ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

// Las materias de Open Library traen mucho ruido de catalogación
const NOISE = /accessible book|protected daisy|in library|large type|lending library|nyt:|open library|overdrive|internet archive|fiction, general|^general$|long now|staff picks|reading level|translations into|^spanish language|^english language|\d{4}-/i;
export function cleanSubjects(list = []) {
  return uniq(list.filter((s) => s && s.length < 40 && !NOISE.test(s))).slice(0, 12);
}

function fixCase(s) {
  if (s && s === s.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(s)) return titleCase(s);
  return s;
}

function olDocToResult(doc) {
  const ed = doc.editions?.docs?.[0];
  const edLangs = ed?.language || [];
  // Solo se usa el título de la edición si es una edición en español (no bilingüe)
  const edSpa = !!ed && edLangs.includes('spa') && edLangs.length === 1;
  const title = fixCase(edSpa && ed.title ? ed.title : doc.title) || '';
  const isbns = ed?.isbn?.length ? ed.isbn : doc.isbn || [];
  const isbn = isbns.find((i) => i.length === 13) || isbns[0] || '';
  const coverIds = edSpa ? [ed?.cover_i, doc.cover_i] : [doc.cover_i, ed?.cover_i];
  const covers = uniq(coverIds.filter(Boolean).map((id) => olCover(id)));
  return {
    source: 'ol',
    olKey: doc.key || '',
    editionKey: ed?.key || '',
    title,
    subtitle: fixCase(edSpa ? ed?.subtitle : doc.subtitle) || '',
    authors: doc.author_name || [],
    year: doc.first_publish_year || null,
    editionYear: parseYear(ed?.publish_date?.[0]),
    publisher: (ed?.publisher || doc.publisher || [])[0] || '',
    isbn,
    pages: doc.number_of_pages_median || null,
    language: edSpa ? 'Español' : langName((edLangs.length ? edLangs : doc.language || [])[0]),
    subjects: cleanSubjects(doc.subject),
    covers,
    description: '',
    rating: doc.ratings_average || null,
    ratingCount: doc.ratings_count || 0,
  };
}

function gbCover(url) {
  return url.replace(/^http:/, 'https:').replace('&edge=curl', '');
}

function gbToResult(item) {
  const v = item.volumeInfo || {};
  const ids = v.industryIdentifiers || [];
  const isbn = (ids.find((i) => i.type === 'ISBN_13') || ids.find((i) => i.type === 'ISBN_10'))?.identifier || '';
  const thumb = v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail;
  return {
    source: 'gb',
    gbId: item.id,
    olKey: '',
    title: v.title || '',
    subtitle: v.subtitle || '',
    authors: v.authors || [],
    year: null,
    editionYear: parseYear(v.publishedDate),
    publisher: v.publisher || '',
    isbn,
    pages: v.pageCount || null,
    language: langName(v.language),
    subjects: (v.categories || []).slice(0, 8),
    covers: thumb ? [gbCover(thumb)] : [],
    description: (v.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
  };
}

async function searchOL(query, isbn, signal, limit = 12) {
  const p = new URLSearchParams({ fields: OL_FIELDS, limit: String(limit), lang: 'es' });
  if (isbn) p.set('isbn', isbn); else p.set('q', query);
  const d = await getJSON(`${OL}/search.json?${p}`, signal);
  return (d.docs || []).map(olDocToResult);
}

const GB_OFF = 'biblioteca.gbSinCuota';

async function searchGB(query, isbn, signal, limit = 12) {
  const key = getGoogleKey();
  // Sin clave, Google suele agotar la cuota compartida: si ya falló, no se insiste en esta sesión
  if (!key && sessionStorage.getItem(GB_OFF)) return [];
  const p = new URLSearchParams({ q: isbn ? `isbn:${isbn}` : query, maxResults: String(limit), printType: 'books' });
  if (key) p.set('key', key);
  try {
    const d = await getJSON(`https://www.googleapis.com/books/v1/volumes?${p}`, signal);
    return (d.items || []).map(gbToResult);
  } catch (e) {
    if (!key && (e.status === 429 || e.status === 403)) sessionStorage.setItem(GB_OFF, '1');
    throw e;
  }
}

const resultKey = (r) => (r.isbn ? 'i:' + r.isbn : '') || 't:' + norm(r.title) + '|' + norm(r.authors[0] || '');

/** Busca en ambas fuentes a la vez y mezcla resultados sin duplicados. */
export async function searchBooks(query, { signal } = {}) {
  const isbn = cleanIsbn(query);
  const [ol, gb] = await Promise.allSettled([searchOL(query, isbn, signal), searchGB(query, isbn, signal)]);
  const lists = [ol.status === 'fulfilled' ? ol.value : [], gb.status === 'fulfilled' ? gb.value : []];
  const out = [];
  const seen = new Set();
  const max = Math.max(...lists.map((l) => l.length));
  for (let i = 0; i < max; i++) {
    for (const list of lists) {
      const r = list[i];
      if (!r || !r.title) continue;
      const k = resultKey(r);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(r);
    }
  }
  return {
    results: out,
    errors: {
      ol: ol.status === 'rejected' && ol.reason?.name !== 'AbortError' ? ol.reason : null,
      gb: gb.status === 'rejected' && gb.reason?.name !== 'AbortError' ? gb.reason : null,
    },
  };
}

/** Completa sinopsis, páginas y materias de un resultado de Open Library. */
export async function enrichResult(r) {
  const out = { ...r };
  if (r.source !== 'ol') return out;
  const tasks = [];
  if (r.olKey) {
    tasks.push(getJSON(`${OL}${r.olKey}.json`).then((w) => {
      const d = typeof w.description === 'string' ? w.description : w.description?.value || '';
      out.description = d.replace(/\r/g, '').replace(/\(\[source\]\[\d+\]\)|\[\d+\]: .*$/gm, '').trim();
      if (!out.subjects.length) out.subjects = cleanSubjects(w.subjects);
    }).catch(() => {}));
  }
  if (r.editionKey && !r.pages) {
    tasks.push(getJSON(`${OL}${r.editionKey}.json`).then((e) => {
      out.pages = e.number_of_pages || out.pages;
    }).catch(() => {}));
  }
  await Promise.all(tasks);
  return out;
}

/** Portadas posibles de un libro: de todas sus ediciones en Open Library y por ISBN. */
export async function findCovers({ title, authors = [], isbn, olKey }) {
  const urls = [];
  if (isbn) urls.push(olIsbnCover(isbn));
  try {
    let key = olKey;
    if (!key && title) {
      const p = new URLSearchParams({ q: `${title} ${authors[0] || ''}`.trim(), fields: 'key,cover_i', limit: '3', lang: 'es' });
      const d = await getJSON(`${OL}/search.json?${p}`);
      key = d.docs?.[0]?.key;
      for (const doc of d.docs || []) if (doc.cover_i) urls.push(olCover(doc.cover_i));
    }
    if (key) {
      const eds = await getJSON(`${OL}${key}/editions.json?limit=60`);
      for (const e of eds.entries || []) for (const c of e.covers || []) if (c > 0) urls.push(olCover(c));
    }
  } catch { /* sin conexión: se usa lo que haya */ }
  return uniq(urls).slice(0, 36);
}

/** Descarga una portada remota como Blob (si el servidor lo permite). */
export async function fetchImageBlob(url) {
  const r = await fetch(url, { mode: 'cors' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const blob = await r.blob();
  if (!blob.type.startsWith('image/') || blob.size < 1200) throw new Error('Sin imagen');
  return blob;
}

// ---------- Recomendaciones externas ----------
const REC_FIELDS = 'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,subject,ratings_average,ratings_count,editions,editions.title,editions.language,editions.cover_i,editions.isbn,editions.publisher,editions.publish_date';

export async function olQuery(q, { lang = 'spa', limit = 24, page = 1, sort = 'rating' } = {}) {
  const query = lang === 'spa' ? `${q} language:spa` : q;
  const p = new URLSearchParams({ q: query, fields: REC_FIELDS, limit: String(limit), page: String(page), lang: 'es' });
  if (sort) p.set('sort', sort);
  const d = await getJSON(`${OL}/search.json?${p}`);
  return (d.docs || []).map(olDocToResult);
}
