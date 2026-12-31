// Procesamiento de imágenes: compresión, color dominante y recorte de fotos de portada
import { rgbToHsl, rgbToHex, clamp } from './util.js';
import { openModal } from './ui/modal.js';
import { icon } from './ui/icons.js';

async function loadBitmap(blob) {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

const dims = (src) => ({ w: src.naturalWidth || src.width, h: src.naturalHeight || src.height });

function rotateToCanvas(src, deg) {
  const { w, h } = dims(src);
  const swap = deg === 90 || deg === 270;
  const c = document.createElement('canvas');
  c.width = swap ? h : w;
  c.height = swap ? w : h;
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(src, -w / 2, -h / 2);
  return c;
}

/** Color más representativo de una imagen (prefiere tonos con saturación). */
export function dominantColor(src) {
  const s = document.createElement('canvas');
  s.width = 24;
  s.height = 36;
  const ctx = s.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, 24, 36);
  let data;
  try { data = ctx.getImageData(0, 0, 24, 36).data; } catch { return ''; }
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const { s: sat, l } = rgbToHsl({ r, g, b });
    if (l < 0.1 || l > 0.92) continue;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const w = 1 + sat * 3;
    const cur = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    cur.n += w; cur.r += r * w; cur.g += g * w; cur.b += b * w;
    buckets.set(key, cur);
  }
  let best = null;
  for (const v of buckets.values()) if (!best || v.n > best.n) best = v;
  if (!best) return '';
  return rgbToHex({ r: best.r / best.n, g: best.g / best.n, b: best.b / best.n });
}

/**
 * Reduce la imagen a un tamaño razonable para portada (JPEG) y calcula su color.
 * crop está en píxeles de la imagen ya rotada.
 */
export async function processImage(blob, { maxW = 640, maxH = 960, quality = 0.84, crop = null, rotate = 0 } = {}) {
  let src = await loadBitmap(blob);
  const rot = ((rotate % 360) + 360) % 360;
  if (rot) src = rotateToCanvas(src, rot);
  const { w, h } = dims(src);
  const cr = crop || { x: 0, y: 0, w, h };
  const scale = Math.min(1, maxW / cr.w, maxH / cr.h);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(cr.w * scale));
  out.height = Math.max(1, Math.round(cr.h * scale));
  const ctx = out.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(src, cr.x, cr.y, cr.w, cr.h, 0, 0, out.width, out.height);
  const result = await new Promise((res) => out.toBlob(res, 'image/jpeg', quality));
  const color = dominantColor(out);
  src.close?.();
  return { blob: result, color, width: out.width, height: out.height };
}

/**
 * Ventana para recortar (y girar) una foto de portada.
 * Resuelve { blob, color } o null si se cancela.
 */
export function cropDialog(file) {
  return new Promise((resolve) => {
    let rotation = 0;
    let natural = { w: 0, h: 0 };
    let rect = null;
    let resolved = false;
    let url = null;
    let previewBlob = file;

    const m = openModal({
      title: 'Ajustar la foto de portada',
      className: 'modal-crop',
      body: `
        <p class="hint">Arrastra el recuadro o sus esquinas para dejar solo la portada.</p>
        <div class="crop-stage"><img class="crop-img" alt="Foto de la portada"><div class="crop-box">
          <span class="h nw" data-h="nw"></span><span class="h ne" data-h="ne"></span>
          <span class="h sw" data-h="sw"></span><span class="h se" data-h="se"></span>
        </div></div>
        <div class="form-actions spread">
          <button type="button" class="btn ghost" data-act="rotate">${icon('rotate')} Girar</button>
          <span class="grow"></span>
          <button type="button" class="btn ghost" data-act="full">Usar la foto completa</button>
          <button type="button" class="btn primary" data-act="crop">${icon('crop')} Recortar y usar</button>
        </div>`,
      onClose: () => {
        if (url) URL.revokeObjectURL(url);
        if (!resolved) resolve(null);
      },
    });

    const stage = m.body.querySelector('.crop-stage');
    const img = m.body.querySelector('.crop-img');
    const box = m.body.querySelector('.crop-box');

    function show(blob) {
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob);
      img.onload = () => {
        natural = { w: img.naturalWidth, h: img.naturalHeight };
        const W = img.clientWidth, H = img.clientHeight;
        rect = { x: W * 0.05, y: H * 0.04, w: W * 0.9, h: H * 0.92 };
        draw();
      };
      img.src = url;
    }
    function draw() {
      if (!rect) return;
      Object.assign(box.style, {
        left: rect.x + 'px', top: rect.y + 'px', width: rect.w + 'px', height: rect.h + 'px',
      });
    }

    let drag = null;
    box.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      box.setPointerCapture(e.pointerId);
      drag = { mode: e.target.dataset.h || 'move', x: e.clientX, y: e.clientY, start: { ...rect } };
    });
    box.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const W = img.clientWidth, H = img.clientHeight, MIN = 40;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      const s = drag.start;
      let { x, y, w, h } = s;
      if (drag.mode === 'move') {
        x = clamp(s.x + dx, 0, W - s.w);
        y = clamp(s.y + dy, 0, H - s.h);
      } else {
        if (drag.mode.includes('w')) { x = clamp(s.x + dx, 0, s.x + s.w - MIN); w = s.x + s.w - x; }
        if (drag.mode.includes('e')) { w = clamp(s.w + dx, MIN, W - s.x); }
        if (drag.mode.includes('n')) { y = clamp(s.y + dy, 0, s.y + s.h - MIN); h = s.y + s.h - y; }
        if (drag.mode.includes('s')) { h = clamp(s.h + dy, MIN, H - s.y); }
      }
      rect = { x, y, w, h };
      draw();
    });
    const end = () => { drag = null; };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);

    m.body.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      if (act === 'rotate') {
        rotation = (rotation + 90) % 360;
        const r = await processImage(file, { rotate: rotation, maxW: 2400, maxH: 2400, quality: 0.92 });
        previewBlob = r.blob;
        show(previewBlob);
        return;
      }
      let crop = null;
      if (act === 'crop' && rect) {
        const k = natural.w / img.clientWidth;
        crop = { x: rect.x * k, y: rect.y * k, w: rect.w * k, h: rect.h * k };
      }
      const r = await processImage(previewBlob, { crop });
      resolved = true;
      resolve(r);
      m.close();
    });

    stage.addEventListener('dragstart', (e) => e.preventDefault());
    show(previewBlob);
  });
}
