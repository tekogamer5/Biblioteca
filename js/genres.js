// Relación entre los géneros de la app (en español) y las materias de Open Library
import { uniq, norm } from './util.js';

// Materia (inglés o español) → género sugerido. El orden importa: de lo específico a lo general.
const SUBJECT_TO_GENRE = [
  [/science fiction|ciencia ficci/i, 'Ciencia ficción'],
  [/fantasy|fantas[ií]a/i, 'Fantasía'],
  [/dystop|distop/i, 'Distopía'],
  [/myster|detective|crime|polic[ií]a/i, 'Misterio y policiaca'],
  [/horror|terror/i, 'Terror'],
  [/romance|love stor/i, 'Romance'],
  [/historical fiction|novela hist/i, 'Histórica'],
  [/adventure|aventura/i, 'Aventura'],
  [/humor|humour/i, 'Humor'],
  [/manga/i, 'Manga'],
  [/comic|graphic novel|historieta/i, 'Cómic y novela gráfica'],
  [/poetry|poes[ií]a|poems|poemas/i, 'Poesía'],
  [/drama|teatro|plays/i, 'Teatro'],
  [/short stor|cuento/i, 'Cuento'],
  [/essays?$|ensayo/i, 'Ensayo'],
  [/magic(al)? realism|realismo m[aá]gico/i, 'Realismo mágico'],
  [/latin america|latinoameric/i, 'Literatura latinoamericana'],
  [/classic/i, 'Clásicos'],
  [/philosoph|filosof/i, 'Filosofía'],
  [/psycholog|psicolog/i, 'Psicología'],
  [/politic|pol[ií]tica/i, 'Política'],
  [/sociolog/i, 'Sociología'],
  [/anthropolog|antropolog/i, 'Antropología'],
  [/econom/i, 'Economía'],
  [/ecolog/i, 'Ecología'],
  [/environment|medio ambiente|ambiental|climat|conservation/i, 'Medio ambiente'],
  [/hydrolog|water|agua|r[ií]os|watershed|cuenca/i, 'Agua e hidrología'],
  [/popular science|divulgaci/i, 'Divulgación científica'],
  [/geograph/i, 'Geografía'],
  [/mathemat|matem[aá]tic/i, 'Matemáticas'],
  [/technolog|computer|tecnolog/i, 'Tecnología'],
  [/autobiograph|memoir|memorias/i, 'Memorias'],
  [/biograph/i, 'Biografía'],
  [/self-help|self help|personal development|autoayuda|superaci[oó]n/i, 'Desarrollo personal'],
  [/spiritual/i, 'Espiritualidad'],
  [/religio/i, 'Religión'],
  [/mytholog|mitolog/i, 'Mitología'],
  [/^art$|^arts|arte$/i, 'Arte'],
  [/^music|m[uú]sica/i, 'Música'],
  [/travel|viajes/i, 'Viajes'],
  [/educati|educaci[oó]n/i, 'Educación'],
  [/young adult|juvenil/i, 'Juvenil'],
  [/juvenile|children|infantil/i, 'Infantil'],
  [/history|historia/i, 'Historia'],
  [/science|ciencia/i, 'Ciencia'],
  [/fiction|novel|novela|ficci[oó]n/i, 'Novela'],
];

/** Sugiere géneros en español a partir de las materias que devuelven las APIs. */
export function suggestGenres(subjects = [], exclude = []) {
  const out = [];
  for (const s of subjects) {
    for (const [re, genre] of SUBJECT_TO_GENRE) {
      if (re.test(s)) { out.push(genre); break; }
    }
  }
  const ex = new Set(exclude.map(norm));
  return uniq(out).filter((g) => !ex.has(norm(g))).slice(0, 5);
}

// Género → materia para pedir recomendaciones a Open Library
const GENRE_TO_SUBJECT = {
  'Novela': 'fiction', 'Cuento': 'short stories', 'Poesía': 'poetry', 'Teatro': 'drama', 'Ensayo': 'essays',
  'Clásicos': 'classic literature', 'Literatura latinoamericana': 'latin american fiction', 'Realismo mágico': 'magic realism',
  'Fantasía': 'fantasy', 'Ciencia ficción': 'science fiction', 'Distopía': 'dystopias', 'Misterio y policiaca': 'mystery',
  'Terror': 'horror', 'Romance': 'romance', 'Histórica': 'historical fiction', 'Aventura': 'adventure stories', 'Humor': 'humor',
  'Cómic y novela gráfica': 'graphic novels', 'Manga': 'manga', 'Filosofía': 'philosophy', 'Psicología': 'psychology',
  'Historia': 'history', 'Política': 'political science', 'Sociología': 'sociology', 'Antropología': 'anthropology',
  'Economía': 'economics', 'Ciencia': 'science', 'Divulgación científica': 'popular science', 'Medio ambiente': 'environment',
  'Ecología': 'ecology', 'Agua e hidrología': 'water', 'Geografía': 'geography', 'Matemáticas': 'mathematics',
  'Tecnología': 'technology', 'Biografía': 'biography', 'Memorias': 'autobiography', 'Desarrollo personal': 'self-help',
  'Espiritualidad': 'spirituality', 'Religión': 'religion', 'Mitología': 'mythology', 'Arte': 'art', 'Música': 'music',
  'Viajes': 'travel', 'Educación': 'education', 'Académico': 'textbooks', 'Infantil': 'juvenile fiction', 'Juvenil': 'young adult fiction',
};

export function genreToSubject(genre) {
  return GENRE_TO_SUBJECT[genre] || genre.toLowerCase();
}
