#!/usr/bin/env node
// Radar de temas de los lunes, sin Claude: qué aparatos están pegando en el nicho, en una lista numerada para escoger.
// Corre en GitHub los lunes (desde las 9 AM de San Diego) y escribe ideas/radar.md (lo que enseña el sitio) e ideas/radar.json
// (los mismos temas en datos, para el botón «Agregar al banco»).
//
//   node radar_semanal.js            lo hace si es lunes y el radar tiene más de 5 días
//   node radar_semanal.js --forzar   lo hace ya
//   node radar_semanal.js --probar   lo enseña sin guardarlo
//
// De dónde sale: los virales de los rivales (datos/rivales.json, 30 días, 5× o más lo normal de su canal) y el radar en todo
// YouTube (datos/radar_global.json). La IA de Cloudflare (Ultron, /redactar) solo agrupa los títulos por aparato y dice si
// tienen un mecanismo escondido; los números, los canales y los enlaces los pone este programa. Se quitan los temas que ya hiciste
// o descartaste (rivales/banco.json). Primero van los aparatos con mecanismo escondido, que es lo que más jala en el canal.
// Desde el 9-dic-2026 los nuevos con mecanismo escondido entran solos al banco (alBanco, abajo); con --probar no entra nada.
// Desde el 24-dic-2026 cada tema dice además cómo lo busca la gente en YouTube y si a tu canal ya llegó gente buscándolo
// (radar_seo.js: las sugerencias de YouTube y las búsquedas de datos/aprendido.json). No cambia el orden de la lista.
const fs = require('fs');
const path = require('path');
const seo = require('./radar_seo.js');
const justas = require('./veces_justas.js');
const nicho = require('./nicho.js'), LISTAS = nicho.leeNicho();

const AQUI = __dirname, F_MD = path.join(AQUI, 'ideas', 'radar.md'), F_JSON = path.join(AQUI, 'ideas', 'radar.json');
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const FORZAR = process.argv.includes('--forzar'), PROBAR = process.argv.includes('--probar');
const ZONA = 'America/Los_Angeles';
const ahora = Date.now();
const enSD = new Intl.DateTimeFormat('en-US', { timeZone: ZONA, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(ahora));
const diaSemana = enSD.find(p => p.type === 'weekday').value, horaSD = Number(enSD.find(p => p.type === 'hour').value);

if (!FORZAR && !PROBAR) {
  if (diaSemana !== 'Mon' || horaSD < 9) { console.log('radar semanal: toca los lunes desde las 9 AM de San Diego'); process.exit(0); }
  try { const a = JSON.parse(fs.readFileSync(F_JSON, 'utf8')); if (ahora - Date.parse(a.cambiado) < 5 * 864e5) { console.log('radar semanal: ya se hizo esta semana'); process.exit(0); } } catch {}
}

const lee = f => { try { return JSON.parse(fs.readFileSync(path.join(AQUI, f), 'utf8')); } catch { return null; } };
const rivales = lee('datos/rivales.json') || { virales: [], recientes: [] }, global = lee('datos/radar_global.json') || { videos: [] };
const banco = lee('rivales/banco.json') || { temas: [], hechos: [], descartados: [] };
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const sinHashtags = s => String(s || '').replace(/(^|\s)#\S+/g, ' ').replace(/\s+/g, ' ').trim();
const corto = v => v >= 1e6 ? (Math.round(v / 1e5) / 10).toLocaleString('es-MX') + ' millones' : v >= 1e4 ? Math.round(v / 1e3) + ' mil' : Math.round(v).toLocaleString('es-MX');
const deVistas = v => corto(v) + (v >= 1e6 ? ' de vistas' : ' vistas');
const veces = v => v == null ? null : (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('es-MX') + '×';

// Los candidatos: virales de los rivales y del radar en todo YouTube (sin repetir), los 40 que más le ganaron a su canal con las
// veces justas (veces_justas.js: lo normal de un canal nunca cuenta como menos de 10,000 vistas) y solo desde 5 veces. De los
// rivales, solo canales del nicho (nicho.js): los de las listas escritas a mano y los que halló el radar y ya pasaron la revisión.
// De todo YouTube, todos menos los de canales que la revisión dejó fuera o todavía no revisa
const vistos = new Map();
for (const x of rivales.virales || []) if (nicho.delNicho(x.canal_id, LISTAS)) vistos.set(x.id, { id: x.id, t: sinHashtags(x.titulo), canal: x.canal, idioma: x.idioma, vistas: x.vistas, veces: justas.vecesJustas(x.vistas, x.outlier), publicado: x.publicado, de: 'rivales' });
for (const x of global.videos || []) if (!nicho.sinPase(x.canal_id, LISTAS) && !vistos.has(x.id)) vistos.set(x.id, { id: x.id, t: sinHashtags(x.titulo), canal: x.canal, idioma: x.idioma, vistas: x.vistas, veces: justas.vecesJustas(x.vistas, x.veces), publicado: x.publicado, de: 'todo YouTube' });
const conVeces = [...vistos.values()].filter(x => x.veces != null), deVerdad = conVeces.filter(x => x.veces >= justas.VECES_PARA_RECOMENDAR);
const candidatos = deVerdad.slice().sort((a, b) => b.veces - a.veces).slice(0, 40);

// ¿Ya lo hiciste, lo descartaste o está en tu banco? (por las palabras del nombre)
const palabrasDe = s => norm(s).split(' ').filter(w => w.length > 3 && !['como', 'para', 'porque', 'cuando', 'tiene', 'tienen'].includes(w));
const parecido = (a, b) => { const A = new Set(palabrasDe(a)), B = palabrasDe(b); return B.filter(w => A.has(w)).length; };
// Desde el 9-dic-2026 (lo pidió el usuario: «que entren solos»): los temas nuevos con mecanismo escondido entran solos al banco
// como «propuestos», por la misma entrada que el botón «Agregar al banco» del sitio (Ultron /banco, que les da número al instante
// y lanza la medición para que banco_al_dia.js los pase a rivales/banco.json). Sin filtro de temas desde el 20-dic-2026.
// Hasta AL_BANCO por semana, los primeros de la lista.
const AL_BANCO = 4;
const topeBanco = () => Math.max(0, banco.ultimo_n || 0, ...(banco.temas || []).map(t => t.n || 0), ...(banco.descartados || []).map(t => t.n || 0));
async function alBanco(temas, U, T, hoy) {
  const entran = temas.filter(t => t.mecanismo && !t.en_banco).slice(0, AL_BANCO);
  for (const t of entran) {
    try {
      const r = await fetch(U.replace(/\/+$/, '') + '/banco', { method: 'POST', signal: AbortSignal.timeout(20000),
        headers: { authorization: 'Bearer ' + T, 'content-type': 'application/json' },
        body: JSON.stringify({ desde: topeBanco(), nuevo: { tema: t.aparato, de_donde: 'Radar del lunes ' + hoy + ' (entró solo)',
          numero: deVistas(t.mejor.vistas) + ', ' + veces(t.mejor.veces) + ' lo normal (' + t.mejor.canal + ')' + (t.canales > 1 ? ' y ' + (t.canales - 1) + ' canal(es) más' : '') } }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { t.entro_solo = true; if (Number.isInteger(j.n)) t.en_banco = j.n; }
      else console.error('radar semanal: «' + t.aparato + '» no entró al banco (' + (j.error || 'HTTP ' + r.status) + ')');
    } catch (e) { console.error('radar semanal: «' + t.aparato + '» no entró al banco (' + e.message + ')'); }
  }
  return entran.filter(t => t.entro_solo);
}
const hechoO = aparato => [...(banco.hechos || []), ...(banco.descartados || [])].find(h => parecido(h.tema, aparato) >= 1 && palabrasDe(aparato).length <= 3 || parecido(h.tema, aparato) >= 2);
const enBanco = (aparato, titulos) => (banco.temas || []).find(t => parecido(t.tema, aparato) >= 1 || (t.palabras || []).some(p => titulos.some(x => (' ' + norm(x) + ' ').includes(' ' + norm(p) + ' '))));

(async () => {
  const U = llave('ULTRON_URL'), T = llave('ULTRON_SITIO_TOKEN');
  if (!U || !T) { console.error('ERROR: faltan ULTRON_URL y ULTRON_SITIO_TOKEN'); process.exit(1); }
  if (candidatos.length < 5) { console.log('radar semanal: muy pocos virales para armar el radar (' + candidatos.length + ')'); return; }
  const r = await fetch(U.replace(/\/+$/, '') + '/redactar', { method: 'POST', signal: AbortSignal.timeout(180000),
    headers: { authorization: 'Bearer ' + T, 'content-type': 'application/json' }, body: JSON.stringify({ tarea: 'radar-agrupa', items: candidatos.map(x => ({ id: x.id, t: x.t })) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !Array.isArray(j.grupos) || !j.grupos.length) { console.error('ERROR: la IA no agrupó los temas (' + (j.error || 'HTTP ' + r.status) + ')'); process.exit(1); }

  const porId = new Map(candidatos.map(x => [x.id, x]));
  let temas = j.grupos.map(g => {
    const yaHechos = [...(banco.hechos || []), ...(banco.descartados || [])];
    const vids = g.ids.map(id => porId.get(id)).filter(Boolean).filter(v => !yaHechos.some(h => parecido(h.tema, v.t) >= 2)).sort((a, b) => b.veces - a.veces);
    const ya = hechoO(g.aparato), b = enBanco(g.aparato, vids.map(v => v.t));
    return { aparato: g.aparato, mecanismo: g.mecanismo, videos: vids, canales: new Set(vids.map(v => v.canal)).size, mejor: vids[0],
      en_banco: b ? b.n : null, ya: ya ? ya.tema : null };
  }).filter(t => t.videos.length && !t.ya);
  // Orden: primero los de mecanismo escondido; luego cuántos canales lo sacaron y cuánto le ganó el mejor a su canal
  temas.sort((a, b) => (b.mecanismo - a.mecanismo) || (b.canales - a.canales) || (b.mejor.veces - a.mejor.veces));
  temas = temas.slice(0, 12);
  // El sistema SEO: cómo busca la gente cada aparato y si ya te lo buscan (si YouTube no contesta, el radar sale igual y lo dice)
  await seo.conSeo(temas, { aprendido: lee('datos/aprendido.json') });

  const hoy = new Date(ahora).toLocaleDateString('es-MX', { timeZone: ZONA, day: 'numeric', month: 'long', year: 'numeric' });
  const entraron = PROBAR ? [] : await alBanco(temas, U, T, hoy);
  const linea = v => v.canal + ': «' + v.t.slice(0, 90) + '», ' + deVistas(v.vistas) + ', ' + veces(v.veces) + ' lo normal de su canal' + (v.idioma === 'en' ? ' (en inglés)' : '') + ' — https://youtu.be/' + v.id;
  let md = '# Radar de temas — ' + hoy + '\n\nLo hizo el programa de los lunes, sin Claude, con los virales de tus rivales y del radar en todo YouTube. Los números salen de YouTube; la IA de Cloudflare solo agrupó los títulos por aparato. Los temas que ya hiciste o descartaste no salen. «Así lo busca la gente» es lo que YouTube sugiere al escribir «como funciona…» y el nombre del aparato; YouTube no dice cuántas veces se busca cada frase. «A tu canal ya llegó gente buscándolo» sale de las búsquedas con que la gente llegó a tus videos. Solo cuentan los videos que sacaron ' + justas.VECES_PARA_RECOMENDAR + ' veces o más lo normal de su canal, y lo normal de un canal nunca cuenta como menos de ' + justas.NORMAL_MINIMO.toLocaleString('es-MX') + ' vistas: así ninguno tiene menos de ' + (justas.VECES_PARA_RECOMENDAR * justas.NORMAL_MINIMO).toLocaleString('es-MX') + ', y ganarle muchas veces a un canal que casi no tiene vistas no cuenta. Tampoco cuentan los canales que el radar halló solo y que no son de tu nicho, o que todavía no se revisan.\n\n';
  md += '## Lo más importante\n\n' + temas.slice(0, 3).map((t, i) => (i + 1) + '. **' + t.aparato + '**: ' + deVistas(t.mejor.vistas) + ', ' + veces(t.mejor.veces) + ' lo normal (' + t.mejor.canal + ')' + (t.canales > 1 ? ', y ' + (t.canales - 1) + ' canal' + (t.canales > 2 ? 'es' : '') + ' más' : '') + '.').join('\n') + '\n\n';
  md += '## Los temas, para escoger\n\n';
  temas.forEach((t, i) => {
    md += (i + 1) + '. **' + t.aparato + '**' + (t.mecanismo ? ' — tiene un mecanismo escondido' : '') +
      (t.entro_solo ? ' — entró solo a tu banco' + (t.en_banco ? ' como #' + t.en_banco : '') : t.en_banco ? ' — ya está en tu banco como #' + t.en_banco : ' — nuevo') + '\n';
    for (const v of t.videos.slice(0, 3)) md += '   - ' + linea(v) + '\n';
    for (const l of seo.lineasDe(t)) md += l + '\n';
  });
  const aviso = seo.avisoDe(temas); if (aviso) md += '\n' + aviso + '\n';
  md += '\n## Qué hacer\n\n- Escoge uno de la lista: los de mecanismo escondido van primero porque es lo que más jala en tu canal.\n- Si un rival ya lo sacó, busca una pieza o un ángulo que no enseñó; nada de segundas partes de tus videos.\n- Los que tienen mecanismo escondido entran solos a tu banco (hasta ' + AL_BANCO + ' por semana); los demás los pasas con «Agregar al banco».\n';

  const info = { archivo: 'radar_semanal.js', cambiado: new Date(ahora).toISOString(), autor: 'ultron', veces_minimas: justas.VECES_PARA_RECOMENDAR, normal_minimo: justas.NORMAL_MINIMO,
    temas: temas.map(t => ({ aparato: t.aparato, mecanismo: t.mecanismo, en_banco: t.en_banco, entro_solo: !!t.entro_solo,
      numero: deVistas(t.mejor.vistas) + ', ' + veces(t.mejor.veces) + ' lo normal (' + t.mejor.canal + ')' + (t.canales > 1 ? ' y ' + (t.canales - 1) + ' canal(es) más' : ''),
      busquedas: t.busquedas, tal_cual: t.tal_cual, mas_corto: t.mas_corto, te_buscan: t.te_buscan,
      videos: t.videos.slice(0, 3).map(v => ({ id: v.id, titulo: v.t.slice(0, 120), canal: v.canal, vistas: v.vistas, veces: v.veces, idioma: v.idioma })) })) };
  if (PROBAR) { console.log(md); return; }
  fs.mkdirSync(path.dirname(F_MD), { recursive: true });
  fs.writeFileSync(F_MD, md); fs.writeFileSync(F_JSON, JSON.stringify(info, null, 1) + '\n');
  console.log('radar semanal: ' + temas.length + ' temas (' + temas.filter(t => t.mecanismo).length + ' con mecanismo escondido); al banco: ' +
    (entraron.length ? entraron.map(t => (t.en_banco ? '#' + t.en_banco + ' ' : '') + t.aparato).join(', ') : 'ninguno') +
    '; con sus búsquedas: ' + temas.filter(t => t.busquedas != null).length + ' de ' + temas.length + ' (con un nombre más corto: ' + temas.filter(t => t.mas_corto).length + '; solo con su mismo nombre: ' + temas.filter(t => t.tal_cual).length + '); ya te buscan: ' + temas.filter(t => (t.te_buscan || []).length).length +
    '; regla: ' + justas.VECES_PARA_RECOMENDAR + ' veces con lo normal del canal en ' + justas.NORMAL_MINIMO.toLocaleString('es-MX') + ' por lo menos (quedaron fuera ' + (conVeces.length - deVerdad.length) + ' de ' + conVeces.length + ' videos)');
})().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
