// Ventanas modales, confirmaciones y avisos
import { esc } from '../util.js';
import { icon } from './icons.js';

const stack = [];

function onKey(e) {
  if (e.key === 'Escape' && stack.length) {
    e.preventDefault();
    stack[stack.length - 1].close();
  }
}
document.addEventListener('keydown', onKey);

/**
 * Abre una ventana modal. body puede ser HTML (string) o un elemento.
 * Devuelve { el, body, close }.
 */
export function openModal({ title = '', body = '', className = '', onClose, hideTitle = false } = {}) {
  const root = document.getElementById('modals');
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `
    <div class="modal-backdrop" data-close></div>
    <div class="modal ${className}" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1">
      <button type="button" class="icon-btn modal-x" data-close aria-label="Cerrar">${icon('x')}</button>
      ${title && !hideTitle ? `<h2 class="modal-title">${esc(title)}</h2>` : ''}
      <div class="modal-body"></div>
    </div>`;
  const modal = wrap.querySelector('.modal');
  const bodyEl = wrap.querySelector('.modal-body');
  if (body instanceof Node) bodyEl.appendChild(body);
  else bodyEl.innerHTML = String(body);
  root.appendChild(wrap);
  document.body.classList.add('modal-open');
  const prevFocus = document.activeElement;

  let closed = false;
  const api = {
    el: modal,
    body: bodyEl,
    wrap,
    close(result) {
      if (closed) return;
      closed = true;
      const i = stack.indexOf(api);
      if (i >= 0) stack.splice(i, 1);
      wrap.classList.add('closing');
      const finish = () => {
        wrap.remove();
        if (!stack.length) document.body.classList.remove('modal-open');
        if (prevFocus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true });
      };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
      else setTimeout(finish, 160);
      onClose?.(result);
    },
  };
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) api.close();
  });
  stack.push(api);
  requestAnimationFrame(() => {
    const first = modal.querySelector('[autofocus], input:not([type=hidden]), textarea, select');
    (first || modal).focus({ preventScroll: true });
  });
  return api;
}

/** Confirmación con dos botones. Resuelve true o false. */
export function confirmDialog(message, { title = 'Confirmar', ok = 'Aceptar', cancel = 'Cancelar', danger = false } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const m = openModal({
      title,
      className: 'modal-small',
      body: `<p class="confirm-msg">${esc(message)}</p>
        <div class="form-actions">
          <button type="button" class="btn ghost" data-act="no">${esc(cancel)}</button>
          <button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-act="yes" autofocus>${esc(ok)}</button>
        </div>`,
      onClose: () => { if (!answered) resolve(false); },
    });
    m.body.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      answered = true;
      resolve(act === 'yes');
      m.close();
    });
  });
}

/** Aviso breve en la parte inferior. action: { label, fn } */
export function toast(message, { action, timeout = 4200, kind = '' } = {}) {
  const root = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button" class="toast-act">${esc(action.label)}</button>` : ''}`;
  root.appendChild(el);
  let timer;
  const dismiss = () => {
    clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => el.remove(), 200);
  };
  if (action) el.querySelector('.toast-act').addEventListener('click', () => { action.fn(); dismiss(); });
  timer = setTimeout(dismiss, action ? Math.max(timeout, 7000) : timeout);
  return dismiss;
}
