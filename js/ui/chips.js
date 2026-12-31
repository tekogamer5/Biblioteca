// Campo de etiquetas (autores, géneros, temas): Enter o coma para agregar
import { esc, norm, uid } from '../util.js';

export function chipInput(el, { values = [], suggestions = [], placeholder = '', label = '', onChange } = {}) {
  let vals = [...values];
  const listId = 'dl-' + uid().slice(0, 8);

  function render(focus = false) {
    const sugg = suggestions.filter((s) => !vals.some((v) => norm(v) === norm(s)));
    el.innerHTML = vals.map((v, i) => `<span class="chip">${esc(v)}<button type="button" data-i="${i}" aria-label="Quitar ${esc(v)}">×</button></span>`).join('')
      + `<input type="text" list="${listId}" placeholder="${esc(vals.length ? '' : placeholder)}" aria-label="${esc(label || placeholder)}" autocomplete="off">`
      + `<datalist id="${listId}">${sugg.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>`;
    if (focus) el.querySelector('input').focus();
  }

  function add(text, focus = true) {
    const parts = String(text).split(/[,;]/).map((s) => s.trim()).filter(Boolean);
    let changed = false;
    for (const p of parts) {
      if (!vals.some((v) => norm(v) === norm(p))) { vals.push(p); changed = true; }
    }
    if (changed) { render(focus); onChange?.(vals); }
    else if (focus) { el.querySelector('input').value = ''; }
  }

  el.classList.add('chips');
  el.addEventListener('keydown', (e) => {
    if (e.target.tagName !== 'INPUT') return;
    const input = e.target;
    if ((e.key === 'Enter' || e.key === ',') && input.value.trim()) {
      e.preventDefault();
      add(input.value);
    } else if (e.key === 'Enter') {
      e.preventDefault();
    } else if (e.key === 'Backspace' && !input.value && vals.length) {
      vals.pop();
      render(true);
      onChange?.(vals);
    }
  });
  el.addEventListener('input', (e) => {
    // Selección desde la lista de sugerencias
    if (e.target.tagName === 'INPUT' && e.inputType === 'insertReplacementText') add(e.target.value);
  });
  el.addEventListener('focusout', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.value.trim()) add(e.target.value, false);
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b) {
      vals.splice(Number(b.dataset.i), 1);
      render(true);
      onChange?.(vals);
    } else if (e.target === el) {
      el.querySelector('input').focus();
    }
  });
  render();

  return {
    get: () => {
      const pending = el.querySelector('input')?.value.trim();
      if (pending) add(pending, false);
      return [...vals];
    },
    set: (v) => { vals = [...v]; render(); onChange?.(vals); },
    add: (v) => add(v, false),
  };
}
