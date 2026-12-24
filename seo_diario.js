#!/usr/bin/env node
// Lo que corre solo cada día en la compu del sistema SEO (22-dic-2026, lo pidió el usuario): trae la medición de GitHub, lee
// Facebook y TikTok del nicho, arma la tabla de posiciones y aprende de lo publicado. No usa a Claude ni gasta nada.
//
//   node seo_diario.js            corre todo, un paso tras otro; si uno falla, los demás siguen
//   La tarea de Windows «Atomic SEO diario» lo corre cada día a las 9:15 a.m. (instalar_seo_diario.ps1 la pone y la quita).
//   Bitácora: Atomic/analisis/crecimiento/seo-diario.txt (los últimos 400 renglones, hora del Pacífico).
//
// Al final sube a GitHub la copia de SUS datos y nada más (DATOS; van cifrados, y se comprueba antes de subir). No publica nada.
// Al traer la medición nunca esconde ni borra cambios de la compu (sin stash ni reset),
// y si GitHub trae cambios del hub o de CLAUDE.md no la trae: cambiarles la fecha tumbaría un trabajo del hub que esté corriendo.
// Pruebas: node --test pruebas/seo_diario.cjs
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const AQUI = __dirname;
const F_BITACORA = path.join(AQUI, '..', 'analisis', 'crecimiento', 'seo-diario.txt');
const MAX_RENGLONES = 400, MINUTOS_POR_PASO = 25;
const PASOS = [['Facebook del nicho', 'nicho_facebook.js'], ['TikTok del nicho', 'nicho_tiktok.js'], ['La tabla de posiciones', 'posiciones.js'], ['Aprender de lo publicado', 'aprende.js']];

const convieneTraer = archivos => !archivos.some(a => /^hub\//.test(a) || a === 'CLAUDE.md');

// git(...args) → { ok, sale }. Solo avanza la copia de la compu cuando va atrás de GitHub y nada del hub cambia.
function traeMedicion(git) {
  if (!git('fetch', '-q', 'origin').ok) return 'no se pudo preguntar a GitHub: se usa la medición que ya está en la compu';
  const atras = Number(git('rev-list', '--count', 'HEAD..origin/main').sale);
  if (!atras) return 'ya estaba al día';
  const archivos = git('diff', '--name-only', 'HEAD', 'origin/main').sale.split(/\r?\n/).filter(Boolean);
  if (!convieneTraer(archivos)) return 'no se trajo: GitHub trae cambios del hub o de CLAUDE.md; se usa la medición que ya está en la compu';
  if (!git('merge', '-q', '--ff-only', 'origin/main').ok) return 'no se pudo traer la medición (la compu tiene cambios que chocan o sin subir): se usa la que ya está';
  return `se trajo la medición (${atras} ${atras === 1 ? 'cambio' : 'cambios'})`;
}

// Los datos que escribe el sistema SEO: lo único que esta tarea sube a GitHub
const DATOS = ['datos/aprendido.json', 'datos/nicho_buscados.json', 'datos/nicho_facebook.json', 'datos/nicho_tiktok.json', 'datos/posiciones.json', 'datos/posiciones_historia.json'];
const CIFRADO = '#atomic-cifrado-1';   // el encabezado que pone cifrado.js (CABEZA)
// La copia de cada día en GitHub (22-dic-2026, el usuario dijo que sí): un cambio aparte con solo esos archivos. No sube si la compu
// va atrás o trae cambios guardados de otra sesión (subiría lo de otro), ni si un archivo no quedó cifrado. Nunca fuerza nada.
// Con otra lista de archivos y otro título sirve para otra subida igual de cuidadosa (nicho.js sube así su revisión de canales).
function subeDatos(git, fecha, archivos = DATOS, titulo = 'Sistema SEO: datos del ' + fecha) {
  const cambiados = git('status', '--porcelain', '--', ...archivos).sale.split(/\r?\n/).map(x => (x.match(/^\s*\S+\s+(.+)$/) || [])[1]).filter(a => archivos.includes(a));
  if (!cambiados.length) return 'sin cambios que subir';
  if (!git('fetch', '-q', 'origin').ok) return 'no se subió: no se pudo preguntar a GitHub; se intenta mañana';
  if (Number(git('rev-list', '--count', 'origin/main..HEAD').sale)) return 'no se subió: la compu tiene cambios guardados sin subir (de otra sesión); cuando se suban, sigue sola';
  if (Number(git('rev-list', '--count', 'HEAD..origin/main').sale)) {
    const nuevos = git('diff', '--name-only', 'HEAD', 'origin/main').sale.split(/\r?\n/).filter(Boolean);
    if (!convieneTraer(nuevos) || !git('merge', '-q', '--ff-only', 'origin/main').ok) return 'no se subió: la compu va atrás de GitHub y no se pudo poner al día; se intenta mañana';
  }
  const suelta = () => git('reset', '-q', '--', ...cambiados);   // los saca de lo preparado; el archivo no se toca
  if (!git('add', '--', ...cambiados).ok) { suelta(); return 'no se subió: no se pudieron preparar los archivos'; }
  const sinCifrar = cambiados.find(a => !git('cat-file', '-p', ':' + a).sale.startsWith(CIFRADO));
  if (sinCifrar) { suelta(); return `no se subió: ${sinCifrar} no quedó cifrado (revisa el cifrado: node cifrado.js instalar)`; }
  if (!git('commit', '-q', '-m', titulo, '--', ...cambiados).ok) { suelta(); return 'no se subió: no se pudo guardar el cambio'; }
  if (!git('push', '-q', 'origin', 'main').ok) {
    // Deshace solo su propio cambio (los archivos quedan igual): si se quedara, la compu ya no podría traer la medición
    if (git('log', '-1', '--format=%s').sale === titulo) { git('reset', '-q', '--soft', 'HEAD~1'); suelta(); }
    return 'no se subió: GitHub no recibió la subida; se intenta mañana';
  }
  return `subida (${cambiados.length} ${cambiados.length === 1 ? 'archivo' : 'archivos'})`;
}

const ultimo = texto => (String(texto || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).pop() || '').slice(0, 200);

function corre({ ejecuta, anota, trae, sube, pasos = PASOS }) {
  let bien = 0, mal = 0;
  anota('empieza');
  try { anota('La medición: ' + trae()); } catch (e) { anota('La medición: no se pudo traer (' + ((e && e.message) || e) + ')'); }
  for (const [nombre, archivo] of pasos) {
    try {
      const r = ejecuta(archivo), dijo = ultimo(r.sale);
      if (r.codigo === 0) { bien++; anota(`${nombre}: bien${dijo ? ' — ' + dijo : ''}`); }
      else { mal++; anota(`${nombre}: FALLÓ (salida ${r.codigo})${dijo ? ' — ' + dijo : ''}`); }
    } catch (e) { mal++; anota(`${nombre}: FALLÓ (${(e && e.message) || e})`); }
  }
  if (sube) { try { anota('La copia en GitHub: ' + sube()); } catch (e) { anota('La copia en GitHub: no se subió (' + ((e && e.message) || e) + ')'); } }
  anota(`termina: ${bien} bien, ${mal} con falla`);
  return { bien, mal };
}

const recorta = (texto, max) => { const r = texto.split('\n'); if (r.at(-1) === '') r.pop(); return r.length ? r.slice(-max).join('\n') + '\n' : ''; };

function principal() {
  const ahora = () => new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Los_Angeles', dateStyle: 'short', timeStyle: 'medium' }).format(new Date());
  const anota = renglon => {
    let antes = ''; try { antes = fs.readFileSync(F_BITACORA, 'utf8'); } catch { /* todavía no hay bitácora */ }
    try { fs.mkdirSync(path.dirname(F_BITACORA), { recursive: true }); fs.writeFileSync(F_BITACORA, recorta(antes + ahora() + '  ' + renglon + '\n', MAX_RENGLONES)); } catch { /* sin bitácora se sigue */ }
    console.log(renglon);
  };
  const git = (...a) => { const r = spawnSync('git', a, { cwd: AQUI, encoding: 'utf8', windowsHide: true, timeout: 5 * 60000, maxBuffer: 64 * 1024 * 1024 }); return { ok: r.status === 0, sale: (r.stdout || '').trim() }; };
  const hoy = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
  const ejecuta = archivo => {
    const r = spawnSync(process.execPath, [path.join(AQUI, archivo)], { cwd: AQUI, encoding: 'utf8', windowsHide: true, timeout: MINUTOS_POR_PASO * 60000, maxBuffer: 64 * 1024 * 1024 });
    if (r.error) throw new Error(r.error.code === 'ETIMEDOUT' ? `tardó más de ${MINUTOS_POR_PASO} minutos` : r.error.message);
    return { codigo: r.status, sale: (r.stdout || '').trim() || (r.stderr || '').trim() };
  };
  const r = corre({ ejecuta, anota, trae: () => traeMedicion(git), sube: () => subeDatos(git, hoy) });
  process.exit(r.mal ? 1 : 0);
}

module.exports = { PASOS, DATOS, convieneTraer, traeMedicion, subeDatos, corre, recorta };
if (require.main === module) principal();
