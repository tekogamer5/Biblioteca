// Publicar la biblioteca (PC editora → repositorio de GitHub → celular)
import { state, buildPublishFiles, markPublished } from './store.js';
import { getConfig, isConfigured, publishFiles } from './github.js';
import { plural } from './util.js';

let running = null;

export function publishNow({ onStep } = {}) {
  if (running) return running;
  running = (async () => {
    const cfg = getConfig();
    if (!isConfigured(cfg)) throw new Error('Primero conecta tu repositorio de GitHub en Ajustes.');
    onStep?.('Preparando archivos…');
    const files = await buildPublishFiles();
    const res = await publishFiles(cfg, files, {
      message: `Actualizar biblioteca (${plural(state.books.length, 'libro', 'libros')})`,
      onStep,
    });
    await markPublished({ lastCommitUrl: res.url || state.publish.lastCommitUrl || '' });
    return res;
  })();
  running.finally(() => { running = null; });
  return running;
}

export const isPublishing = () => !!running;
