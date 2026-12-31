// Recomendaciones: de tu propio estante (sin internet) y de Open Library (con internet)
import { norm, cmp, hash, isAnonymous } from './util.js';
import { genreToSubject } from './genres.js';
import { olQuery } from './api.js';

function addTo(map, key, w, label) {
  const k = norm(key);
  if (!k) return;
  const cur = map.get(k) || { label: label || key, w: 0, n: 0 };
  cur.w += w;
  cur.n += 1;
  map.set(k, cur);
}

// Géneros muy amplios: cuentan menos para no ahogar a los más específicos
const GENERIC = new Set(['novela', 'clasicos', 'cuento', 'ensayo', 'academico']);

function affinity(books) {
  const genres = new Map(), authors = new Map(), topics = new Map(), subjects = new Map();
  for (const b of books) {
    // Las calificaciones altas pesan más; sin calificar cuenta como "me gustó algo"
    const w = b.rating ? b.rating - 2.5 : 0.6;
    b.genres.forEach((g) => addTo(genres, g, GENERIC.has(norm(g)) ? w * 0.4 : w));
    b.authors.filter((a) => !isAnonymous(a)).forEach((a) => addTo(authors, a, w));
    b.topics.forEach((t) => addTo(topics, t, w));
    b.subjects.slice(0, 6).forEach((s) => addTo(subjects, s, w));
  }
  return { genres, authors, topics, subjects };
}

/** Siguiente lectura entre los libros que ya tienes y aún no lees. */
export function nextReads(books, n = 3) {
  const owned = books.filter((b) => !b.wishlist);
  const candidates = owned.filter((b) => b.status === 'por-leer');
  if (!candidates.length) return [];
  const read = owned.filter((b) => b.status === 'leido' || b.status === 'leyendo');
  const aff = affinity(read);
  const last = read.filter((b) => b.endDate).sort((a, b) => cmp(b.endDate, a.endDate))[0];

  return candidates.map((c) => {
    let score = 0;
    const reasons = [];
    let bestGenre = null;
    for (const g of c.genres) {
      const a = aff.genres.get(norm(g));
      if (!a) continue;
      score += a.w;
      if (a.w > 0 && (!bestGenre || a.w > bestGenre.w)) bestGenre = { label: g, w: a.w, n: a.n };
    }
    if (bestGenre) reasons.push(`Es de ${bestGenre.label.toLowerCase()}, un género que lees seguido (${bestGenre.n} ${bestGenre.n === 1 ? 'libro' : 'libros'}).`);
    for (const au of c.authors) {
      const a = aff.authors.get(norm(au));
      if (!a) continue;
      score += a.w * 1.5;
      if (a.w > 0) reasons.push(`Ya leíste a ${au} y te gustó.`);
    }
    for (const t of c.topics) {
      const a = aff.topics.get(norm(t));
      if (a && a.w > 0) score += a.w * 0.5;
    }
    if (last?.difficulty >= 4 && c.difficulty && c.difficulty <= 2) {
      score += 1.2;
      reasons.push(`Más ligero, para descansar después de «${last.title}».`);
    } else if (last?.difficulty && last.difficulty <= 2 && c.difficulty >= 4) {
      score += 0.6;
      reasons.push(`Un reto después de una lectura ligera.`);
    }
    // pequeño desempate estable para no mostrar siempre el mismo orden alfabético
    score += (hash(c.id) % 100) / 1000;
    if (!reasons.length) reasons.push('Está en tu estante esperando turno.');
    return { book: c, score, reasons };
  }).sort((a, b) => b.score - a.score).slice(0, n);
}

/** Temas de búsqueda ("semillas") según lo que más lees y mejor calificas. */
export function seeds(books) {
  const owned = books.filter((b) => !b.wishlist);
  const read = owned.filter((b) => b.status === 'leido' || b.status === 'leyendo');
  const base = read.length >= 3 ? read : owned;
  const aff = affinity(base.map((b) => ({ ...b, rating: b.rating || 3.5 })));
  const top = (m, k) => [...m.values()].filter((x) => x.w > 0).sort((a, b) => b.w - a.w).slice(0, k);
  const out = [];
  for (const g of top(aff.genres, 3)) out.push({ reason: `Porque lees ${g.label.toLowerCase()}`, q: `subject:"${genreToSubject(g.label)}"` });
  for (const a of top(aff.authors, 3).filter((x) => x.n >= 2 || x.w >= 2).slice(0, 2)) out.push({ reason: `Más de ${a.label}`, q: `author:"${a.label}"`, author: a.label });
  const covered = new Set(out.map((s) => s.q));
  for (const s of top(aff.subjects, 4)) {
    const q = `subject:"${s.label.toLowerCase()}"`;
    if (out.length >= 6) break;
    if (!covered.has(q)) { out.push({ reason: `Sobre ${s.label.toLowerCase()}`, q }); covered.add(q); }
  }
  return out.slice(0, 6);
}

const STOP = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'y', 'e', 'en', 'a', 'the', 'of', 'and', 'o']);
const stem = (w) => (w.length > 3 ? w.replace(/s$/, '') : w);
const words = (s) => new Set(norm(s).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map(stem));
const surname = (a) => norm(a).split(/\s+/).pop();

/** ¿Este resultado es un libro que ya está en la biblioteca (aunque sea otra edición)? */
function ownedMatcher(books) {
  const keys = new Set(books.map((b) => b.olKey).filter(Boolean));
  const titles = new Set(books.map((b) => norm(b.title)));
  const sigs = books.map((b) => ({ w: words(b.title), s: new Set(b.authors.map(surname)) }));
  return (r) => {
    if (r.olKey && keys.has(r.olKey)) return true;
    if (titles.has(norm(r.title))) return true;
    const rw = words(r.title);
    const rs = r.authors.map(surname);
    return sigs.some((o) => o.w.size && rs.some((x) => o.s.has(x))
      && ([...o.w].every((w) => rw.has(w)) || [...rw].every((w) => o.w.has(w))));
  };
}

/** Pide sugerencias a Open Library y quita los libros que ya tienes. */
export async function discover(books, { lang = 'spa', variant = 0 } = {}) {
  const isOwned = ownedMatcher(books);
  const seen = new Set();
  const groups = [];
  const list = seeds(books);
  // Por materia, la relevancia trae lo más representativo; por autor, lo más leído
  const results = await Promise.allSettled(list.map((s) => olQuery(s.q, { lang, limit: 40, page: 1 + (variant % 2), sort: s.author ? 'readinglog' : '' })));
  results.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    const items = [];
    for (const x of r.value) {
      const k = x.olKey || norm(x.title);
      if (!x.covers.length || !x.title) continue;
      if (seen.has(k) || isOwned(x)) continue;
      if (list[i].author && !x.authors.some((a) => norm(a) === norm(list[i].author))) continue;
      seen.add(k);
      items.push(x);
    }
    // Variedad: rota el punto de partida en cada actualización
    const start = items.length > 8 ? (variant * 5) % (items.length - 7) : 0;
    const pick = items.slice(start, start + 8);
    if (pick.length) groups.push({ reason: list[i].reason, items: pick });
  });
  const failed = results.filter((r) => r.status === 'rejected').length;
  return { groups, failed: failed === results.length && results.length > 0, seeds: list.length };
}
