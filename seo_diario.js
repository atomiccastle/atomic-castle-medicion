#!/usr/bin/env node
// Lo que corre solo cada día en la compu del sistema SEO (22-dic-2026, lo pidió el usuario): trae la medición de GitHub, lee
// Facebook y TikTok del nicho, arma la tabla de posiciones y aprende de lo publicado. No usa a Claude ni gasta nada.
//
//   node seo_diario.js            corre todo, un paso tras otro; si uno falla, los demás siguen
//   La tarea de Windows «Atomic SEO diario» lo corre cada día a las 9:15 a.m. (instalar_seo_diario.ps1 la pone y la quita).
//   Bitácora: Atomic/analisis/crecimiento/seo-diario.txt (los últimos 400 renglones, hora del Pacífico).
//
// No sube nada a GitHub y no publica nada. Al traer la medición nunca esconde ni borra cambios de la compu (sin stash ni reset),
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

const ultimo = texto => (String(texto || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).pop() || '').slice(0, 200);

function corre({ ejecuta, anota, trae, pasos = PASOS }) {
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
  const git = (...a) => { const r = spawnSync('git', a, { cwd: AQUI, encoding: 'utf8', windowsHide: true, timeout: 5 * 60000 }); return { ok: r.status === 0, sale: (r.stdout || '').trim() }; };
  const ejecuta = archivo => {
    const r = spawnSync(process.execPath, [path.join(AQUI, archivo)], { cwd: AQUI, encoding: 'utf8', windowsHide: true, timeout: MINUTOS_POR_PASO * 60000, maxBuffer: 64 * 1024 * 1024 });
    if (r.error) throw new Error(r.error.code === 'ETIMEDOUT' ? `tardó más de ${MINUTOS_POR_PASO} minutos` : r.error.message);
    return { codigo: r.status, sale: (r.stdout || '').trim() || (r.stderr || '').trim() };
  };
  const r = corre({ ejecuta, anota, trae: () => traeMedicion(git) });
  process.exit(r.mal ? 1 : 0);
}

module.exports = { PASOS, convieneTraer, traeMedicion, corre, recorta };
if (require.main === module) principal();
