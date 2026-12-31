// Vista previa de un libro al hacer clic en su lomo: la portada "sale" del estante
import { getBook, coverSrc, isEditor, toggleLying, isLying } from '../store.js';
import { html, truncate, STATUS, DIFFICULTY, plural } from '../util.js';
import { coverHTML, stars, difficultyDots } from './bookart.js';
import { openModal } from './modal.js';
import { icon } from './icons.js';

export function openPreview(id, originEl) {
  const b = getBook(id);
  if (!b) return;
  const q = b.quotes.length ? b.quotes[Math.floor(Math.random() * b.quotes.length)] : null;
  const editing = isEditor();
  const lying = isLying(id);
  const counts = [
    b.quotes.length ? plural(b.quotes.length, 'cita', 'citas') : '',
    b.notes.length ? plural(b.notes.length, 'nota', 'notas') : '',
  ].filter(Boolean).join(' y ');

  const body = html`<div class="pv">
    <div class="pv-cover">${coverHTML(b, coverSrc(b), { fit: 'natural', eager: true })}</div>
    <div class="pv-info">
      <h2 class="pv-title">${b.title}</h2>
      ${b.subtitle ? html`<p class="pv-sub">${b.subtitle}</p>` : ''}
      <p class="pv-author">${b.authors.join(', ') || 'Autor sin registrar'}</p>
      <div class="pv-line">
        <span class="status ${b.wishlist ? 'deseo' : b.status}">${b.wishlist ? 'Lista de deseos' : STATUS[b.status]}</span>
        ${stars(b.rating)}
        ${b.pages ? html`<span>${b.pages} páginas</span>` : ''}
        ${b.difficulty ? html`<span title="Dificultad">${difficultyDots(b.difficulty)} ${DIFFICULTY[b.difficulty]}</span>` : ''}
      </div>
      ${b.description ? html`<p class="pv-desc">${b.description}</p>` : ''}
      ${q ? html`<blockquote class="pv-quote">${truncate(q.text, 320)}${q.page ? html`<footer>Página ${q.page}</footer>` : ''}</blockquote>` : ''}
      ${counts ? html`<p class="muted" style="margin:0 0 1rem">Tienes ${counts} de este libro.</p>` : ''}
      <div class="pv-actions">
        <a class="btn primary" href="#/libro/${b.id}" data-close>${icon('book')} Abrir ficha</a>
        ${editing ? html`<a class="btn" href="#/libro/${b.id}/editar" data-close>${icon('edit')} Editar</a>` : ''}
        ${editing && originEl?.closest('.row') ? html`<button type="button" class="btn ghost" data-act="lay">${icon('stack')} ${lying ? 'Poner de pie' : 'Acostar en el estante'}</button>` : ''}
      </div>
    </div>
  </div>`;

  const m = openModal({ title: b.title, hideTitle: true, className: 'modal-preview', body: String(body) });

  m.body.addEventListener('click', async (e) => {
    if (e.target.closest('[data-act="lay"]')) {
      m.close();
      await toggleLying(id);
    }
  });

  // La portada vuela desde el lomo hasta su lugar en la ficha
  if (originEl && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const cover = m.el.querySelector('.pv-cover');
    const from = originEl.getBoundingClientRect();
    requestAnimationFrame(() => {
      const to = cover.getBoundingClientRect();
      if (!to.width || !to.height) return;
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top + from.height / 2 - (to.top + to.height / 2);
      cover.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height})`, opacity: 0.4 },
          { transform: 'translate(0, 0) scale(1, 1)', opacity: 1 },
        ],
        { duration: 440, easing: 'cubic-bezier(.2,.8,.2,1)' },
      );
    });
  }
  return m;
}
