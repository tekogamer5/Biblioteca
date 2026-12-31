// Ajustes: modo del dispositivo, apariencia, publicación en GitHub, búsqueda y copias de seguridad
import {
  state, isEditor, saveSettings, devicePrefs, setDevicePrefs, exportBackup, importData,
  activateEditor, deactivateEditor, localBookCount, wipeLocal, reloadPublished,
} from '../store.js';
import { getConfig, setConfig, testConnection, guessFromLocation, isConfigured } from '../github.js';
import { publishNow } from '../publish.js';
import { getGoogleKey, setGoogleKey } from '../api.js';
import { html, raw, fmtDate, fmtRelative, downloadBlob, todayISO, plural } from '../util.js';
import { icon } from '../ui/icons.js';
import { openModal, confirmDialog, toast } from '../ui/modal.js';

const WALLS = [
  ['durazno', 'Durazno', '#F2C6A0'],
  ['mostaza', 'Mostaza', '#EFBB45'],
  ['crema', 'Crema', '#F3E5CB'],
  ['noche', 'Noche', '#253047'],
];
export const APP_VERSION = '1.0.0';

function wallPicker(name, selected, { withDefault = false } = {}) {
  return html`<div class="wall-pick" role="radiogroup">
    ${withDefault ? html`<label><input type="radio" name="${name}" value="" ${raw(!selected ? 'checked' : '')}><span class="sw" style="background:linear-gradient(135deg,#F2C6A0 50%,#253047 50%)"></span>La de la biblioteca</label>` : ''}
    ${WALLS.map(([v, l, c]) => html`<label><input type="radio" name="${name}" value="${v}" ${raw(selected === v ? 'checked' : '')}><span class="sw" style="background:${c}"></span>${l}</label>`)}
  </div>`;
}

function deviceSection() {
  if (isEditor()) {
    return html`<section class="panel">
      <h2>Este dispositivo</h2>
      <p>Esta es tu <strong>PC editora</strong>: aquí se guardan tus libros, citas y notas, y desde aquí se publican para verlos en el celular.</p>
      <p class="hint" data-persist></p>
      <div class="form-actions spread"><button type="button" class="btn" data-act="to-viewer">${icon('eye')} Pasar a modo lectura</button></div>
    </section>`;
  }
  return html`<section class="panel">
    <h2>Este dispositivo</h2>
    <p>Está en <strong>modo lectura</strong>: muestra la biblioteca que publicaste desde tu PC y no permite cambios.
      ${state.publishedAt ? html`Última actualización: ${fmtDate(state.publishedAt.slice(0, 10), { long: true })}.` : ''}</p>
    <div class="form-actions spread">
      <button type="button" class="btn" data-act="reload">${icon('refresh')} Buscar cambios ahora</button>
      <button type="button" class="btn ghost" data-act="to-editor">${icon('edit')} Usar este dispositivo como editor</button>
    </div>
    <p class="hint">Activa el modo editor solo en tu PC principal. Si editas en dos lugares, lo último que publiques reemplaza lo anterior.</p>
  </section>`;
}

function lookSection() {
  if (!isEditor()) {
    return html`<section class="panel">
      <h2>Apariencia en este dispositivo</h2>
      <p>Color de la pared detrás de la estantería.</p>
      ${wallPicker('deviceWall', devicePrefs().wall || '', { withDefault: true })}
    </section>`;
  }
  const s = state.settings;
  return html`<section class="panel">
    <h2>Apariencia</h2>
    <p>Se publica junto con la biblioteca, así el celular la ve igual.</p>
    <div class="grid">
      <label class="field c3"><span class="lbl">Nombre de la biblioteca</span><input type="text" name="title" value="${s.title}" maxlength="40"></label>
      <div class="field c6"><span class="lbl">Pared</span>${wallPicker('wall', s.wall)}</div>
      <div class="field c3"><span class="lbl">Estantería</span>
        <div class="seg"><label><input type="radio" name="shelfStyle" value="mueble" ${raw(s.shelfStyle !== 'repisas' ? 'checked' : '')}><span>Mueble de madera</span></label><label><input type="radio" name="shelfStyle" value="repisas" ${raw(s.shelfStyle === 'repisas' ? 'checked' : '')}><span>Repisas en la pared</span></label></div></div>
      <label class="check c3" style="align-self:end"><input type="checkbox" name="spineTitles" ${raw(s.spineTitles !== false ? 'checked' : '')}> Mostrar los títulos en los lomos</label>
    </div>
  </section>`;
}

function publishSection() {
  if (!isEditor()) return '';
  const cfg = { ...guessFromLocation(), ...Object.fromEntries(Object.entries(getConfig()).filter(([, v]) => v)) };
  const p = state.publish;
  return html`<section class="panel" id="publicar">
    <h2>Publicar en GitHub</h2>
    <p>Al publicar, la app sube tu biblioteca al repositorio donde está alojada. Así el celular (y cualquiera con el enlace) la ve actualizada en uno o dos minutos.</p>
    <div class="grid">
      <label class="field c2"><span class="lbl">Usuario de GitHub</span><input type="text" name="owner" value="${cfg.owner || ''}" autocapitalize="off" spellcheck="false"></label>
      <label class="field c2"><span class="lbl">Repositorio</span><input type="text" name="repo" value="${cfg.repo || ''}" autocapitalize="off" spellcheck="false"></label>
      <label class="field c2"><span class="lbl">Rama</span><input type="text" name="branch" value="${cfg.branch || 'main'}" autocapitalize="off" spellcheck="false"></label>
      <label class="field c6"><span class="lbl">Token de acceso</span><input type="password" name="token" value="${cfg.token || ''}" autocomplete="off" spellcheck="false" placeholder="github_pat_…">
        <small>Se guarda solo en este navegador y nunca se publica.</small></label>
      <label class="check c6"><input type="checkbox" name="publishNotes" ${raw(state.settings.publishNotes ? 'checked' : '')}> Publicar también mis notas personales (si lo desactivas, las notas solo quedan en esta PC)</label>
    </div>
    <details class="help">
      <summary>Cómo crear el token</summary>
      <ol class="steps">
        <li>En GitHub, abre <strong>Settings → Developer settings → Personal access tokens → Fine-grained tokens</strong> y pulsa <strong>Generate new token</strong>.</li>
        <li>Ponle un nombre (por ejemplo, <code>biblioteca</code>) y una fecha de vencimiento.</li>
        <li>En <strong>Repository access</strong>, elige <strong>Only select repositories</strong> y marca solo el repositorio de la biblioteca.</li>
        <li>En <strong>Permissions → Repository permissions</strong>, da a <strong>Contents</strong> el permiso <strong>Read and write</strong>.</li>
        <li>Genera el token, cópialo y pégalo arriba. GitHub no te lo vuelve a mostrar.</li>
      </ol>
    </details>
    <div class="form-actions spread">
      <button type="button" class="btn" data-act="test">${icon('check')} Guardar y probar conexión</button>
      <button type="button" class="btn primary" data-act="publish" ${raw(isConfigured() ? '' : 'disabled')}>${icon('publish')} Publicar ahora</button>
    </div>
    <p class="status-msg" data-gh-status>${p.lastPublishedAt
      ? html`Última publicación: ${fmtRelative(p.lastPublishedAt)}${p.lastCommitUrl ? html` (<a href="${p.lastCommitUrl}" target="_blank" rel="noopener">ver en GitHub</a>)` : ''}.${p.dirty ? ' Tienes cambios sin publicar.' : ''}`
      : p.dirty ? 'Aún no publicas nada desde esta PC.' : ''}</p>
  </section>`;
}

function searchSection() {
  if (!isEditor()) return '';
  return html`<section class="panel">
    <h2>Búsqueda de libros</h2>
    <p>La búsqueda usa Open Library, que es gratuita y no pide nada. Si agregas una clave de Google Books, también buscará ahí: suele tener más ediciones en español.</p>
    <div class="grid">
      <label class="field c4"><span class="lbl">Clave de Google Books <small>(opcional)</small></span>
        <input type="text" name="gbkey" value="${getGoogleKey()}" autocomplete="off" spellcheck="false" placeholder="AIza…"></label>
    </div>
    <details class="help"><summary>Cómo obtener la clave</summary>
      <ol class="steps">
        <li>Entra a <strong>console.cloud.google.com</strong> con tu cuenta de Google y crea un proyecto.</li>
        <li>En <strong>APIs y servicios → Biblioteca</strong>, busca <strong>Books API</strong> y habilítala.</li>
        <li>En <strong>Credenciales</strong>, crea una <strong>clave de API</strong>. Te conviene restringirla a la Books API.</li>
        <li>Pégala aquí. Se guarda solo en este navegador.</li>
      </ol>
    </details>
  </section>`;
}

function backupSection() {
  if (!isEditor()) return '';
  return html`<section class="panel">
    <h2>Copia de seguridad</h2>
    <p>Descarga un archivo con todos tus libros, citas, notas, portadas y el orden de la estantería. Guárdalo en tu Drive de vez en cuando.</p>
    <div class="form-actions spread">
      <button type="button" class="btn" data-act="export">${icon('download')} Descargar copia</button>
      <button type="button" class="btn ghost" data-act="import">${icon('upload')} Restaurar desde un archivo</button>
      <input type="file" accept="application/json,.json" data-import hidden>
    </div>
    <p class="status-msg" data-import-status></p>
  </section>
  <section class="panel">
    <h2>Borrar los datos de esta PC</h2>
    <p>Elimina la biblioteca guardada en este navegador. Lo que ya publicaste en GitHub no se toca.</p>
    <div class="form-actions spread"><button type="button" class="btn danger" data-act="wipe">${icon('trash')} Borrar datos de esta PC</button></div>
  </section>`;
}

function draw(main) {
  main.innerHTML = String(html`<div class="page narrow">
    <div class="page-head"><div><h1 class="page-title">Ajustes</h1></div></div>
    <div class="settings">
      ${deviceSection()}
      ${lookSection()}
      ${publishSection()}
      ${searchSection()}
      ${backupSection()}
      <p class="muted" style="font-size:var(--fs-xs)">Mi biblioteca ${APP_VERSION}. Datos de libros y portadas: Open Library${getGoogleKey() ? ' y Google Books' : ''}.</p>
    </div>
  </div>`);
  const persist = main.querySelector('[data-persist]');
  if (persist && navigator.storage?.persisted) {
    navigator.storage.persisted().then((ok) => {
      persist.textContent = ok
        ? 'El navegador tiene tus datos marcados como permanentes: no los borrará para liberar espacio.'
        : 'Consejo: descarga una copia de seguridad de vez en cuando; el navegador podría borrar datos si se queda sin espacio.';
    });
  }
  if (location.hash.includes('#publicar') || sessionStorage.getItem('biblioteca.irPublicar')) {
    sessionStorage.removeItem('biblioteca.irPublicar');
    main.querySelector('#publicar')?.scrollIntoView({ block: 'start' });
  }
}

function readGitHubForm(main) {
  const get = (n) => main.querySelector(`[name="${n}"]`)?.value.trim() || '';
  return { owner: get('owner'), repo: get('repo'), branch: get('branch') || 'main', token: get('token') };
}

function chooseEditorSource(localCount) {
  return new Promise((resolve) => {
    let done = false;
    const m = openModal({
      title: 'Usar este dispositivo como editor',
      className: 'modal-small',
      body: String(html`<p>Este navegador ya tiene ${plural(localCount, 'libro guardado', 'libros guardados')} de antes. ¿Con qué quieres empezar?</p>
        <div class="form-actions" style="justify-content:stretch;flex-direction:column">
          <button type="button" class="btn primary" data-src="local">Seguir con lo guardado en este dispositivo</button>
          <button type="button" class="btn" data-src="published">Reemplazarlo con la biblioteca publicada</button>
        </div>`),
      onClose: () => { if (!done) resolve(null); },
    });
    m.body.addEventListener('click', (e) => {
      const src = e.target.closest('[data-src]')?.dataset.src;
      if (!src) return;
      done = true;
      resolve(src);
      m.close();
    });
  });
}

export function render(main) {
  draw(main);

  main.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.name === 'title') await saveSettings({ title: t.value.trim() || 'Mi biblioteca' });
    else if (t.name === 'wall') { setDevicePrefs({ wall: '' }); await saveSettings({ wall: t.value }); }
    else if (t.name === 'shelfStyle') await saveSettings({ shelfStyle: t.value });
    else if (t.name === 'spineTitles') await saveSettings({ spineTitles: t.checked });
    else if (t.name === 'publishNotes') await saveSettings({ publishNotes: t.checked });
    else if (t.name === 'deviceWall') setDevicePrefs({ wall: t.value });
    else if (t.name === 'gbkey') { setGoogleKey(t.value); toast(t.value.trim() ? 'Clave guardada. La búsqueda usará también Google Books.' : 'Clave quitada.'); }
    else if (t.matches('[data-import]') && t.files[0]) {
      const file = t.files[0];
      t.value = '';
      let data;
      try { data = JSON.parse(await file.text()); } catch { toast('El archivo no es una copia válida.', { kind: 'err' }); return; }
      const n = data?.books?.length ?? 0;
      const ok = await confirmDialog(`El archivo tiene ${plural(n, 'libro', 'libros')}. Reemplazará todo lo que hay en esta PC.`, { title: '¿Restaurar esta copia?', ok: 'Restaurar' });
      if (!ok) return;
      const status = main.querySelector('[data-import-status]');
      try {
        await importData(data, { onProgress: (i, total) => { if (status) status.textContent = `Restaurando ${i} de ${total}…`; } });
        toast('Copia restaurada.');
      } catch (err) {
        toast(err.message, { kind: 'err' });
      }
    }
  });

  main.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const act = t.dataset.act;
    const status = main.querySelector('[data-gh-status]');
    if (act === 'test') {
      const cfg = readGitHubForm(main);
      setConfig(cfg);
      status.className = 'status-msg';
      status.textContent = 'Probando la conexión…';
      try {
        const info = await testConnection(cfg);
        status.className = 'status-msg ok';
        status.textContent = `Conexión correcta con ${cfg.owner}/${cfg.repo}${info.private ? ' (repositorio privado: GitHub Pages necesita un plan de pago para publicarlo)' : ''}. Ya puedes publicar.`;
        main.querySelector('[data-act="publish"]').disabled = false;
      } catch (err) {
        status.className = 'status-msg err';
        status.textContent = err.message;
      }
    } else if (act === 'publish') {
      setConfig(readGitHubForm(main));
      t.disabled = true;
      status.className = 'status-msg';
      try {
        const res = await publishNow({ onStep: (s) => { status.textContent = s; } });
        status.className = 'status-msg ok';
        status.textContent = res.changed ? 'Publicado. El celular verá los cambios en uno o dos minutos.' : 'No había cambios nuevos que publicar.';
      } catch (err) {
        status.className = 'status-msg err';
        status.textContent = err.message;
      }
      t.disabled = false;
    } else if (act === 'export') {
      const data = await exportBackup();
      downloadBlob(`biblioteca-${todayISO()}.json`, new Blob([JSON.stringify(data)], { type: 'application/json' }));
      toast('Copia descargada.');
    } else if (act === 'import') {
      main.querySelector('[data-import]').click();
    } else if (act === 'wipe') {
      const ok = await confirmDialog('Se borrarán de este navegador todos los libros, citas, notas y portadas. Si no tienes una copia o no publicaste, no podrás recuperarlos.', { title: '¿Borrar los datos de esta PC?', ok: 'Borrar todo', danger: true });
      if (!ok) return;
      await wipeLocal();
      await deactivateEditor();
      toast('Datos borrados. Este dispositivo quedó en modo lectura.');
    } else if (act === 'to-viewer') {
      const ok = await confirmDialog('Este dispositivo mostrará la versión publicada y no permitirá cambios. Tus datos locales se conservan: si vuelves a activarlo como editor, seguirán aquí.', { title: '¿Pasar a modo lectura?', ok: 'Pasar a modo lectura' });
      if (ok) await deactivateEditor();
    } else if (act === 'to-editor') {
      const count = await localBookCount();
      let source = 'published';
      if (count) {
        source = await chooseEditorSource(count);
        if (!source) return;
      } else {
        const ok = await confirmDialog('Desde aquí podrás agregar y editar libros y publicarlos. Si ya hay una biblioteca publicada, se copiará a este dispositivo para que sigas desde ahí.', { title: '¿Usar este dispositivo como editor?', ok: 'Activar modo editor' });
        if (!ok) return;
      }
      t.disabled = true;
      t.textContent = 'Preparando…';
      try {
        await activateEditor(source);
        toast('Listo: este dispositivo ahora es el editor.');
      } catch (err) {
        toast(`No se pudo activar: ${err.message}`, { kind: 'err' });
        t.disabled = false;
      }
    } else if (act === 'reload') {
      t.disabled = true;
      await reloadPublished();
      toast(state.publishedAt ? `Biblioteca al día (publicada ${fmtRelative(state.publishedAt)}).` : 'No se encontró una biblioteca publicada.');
    }
  });
}
