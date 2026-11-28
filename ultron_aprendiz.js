#!/usr/bin/env node
// Modo aprendiz de Ultron (la idea de OpenJarvis: aprender de su propio uso). Corre en GitHub en cada medición.
//
// 1. Cada vez: pasa las preguntas del chat con su respuesta y tu calificación (que Ultron guarda en Cloudflare) a
//    ultron/aprendiz/ejemplos.jsonl, donde se quedan para siempre (es su cuaderno de entrenamiento), y las borra de
//    Cloudflare cuando tienen más de 3 días (para que una calificación tardía todavía alcance a pegarse).
// 2. Los domingos desde las 11 AM de San Diego (o con --mejorar): toma las respuestas que calificaste mal o corregiste y
//    que no se han usado, le pide a GPT-OSS de 1 a 3 reglas nuevas, y las PRUEBA: vuelve a contestar esas preguntas con las
//    reglas nuevas y un juez compara la respuesta vieja contra la nueva (en orden al azar). También repite hasta 3 preguntas
//    que te gustaron, para ver que no empeoren. Solo si gana más de lo que pierde y no empeora las buenas, las reglas se
//    quedan: van a Ultron (/habilidad-aprendida) y a ultron/aprendiz/habilidad_aprendida.md. Todo queda anotado en
//    ultron/aprendiz/mejoras.json.
//
//   node ultron_aprendiz.js            lo de cada vez (y la mejora si es domingo)
//   node ultron_aprendiz.js --mejorar  la mejora ya, aunque no sea domingo
const fs = require('fs');
const path = require('path');

const AQUI = __dirname, CARPETA = path.join(AQUI, 'ultron', 'aprendiz');
const F_EJ = path.join(CARPETA, 'ejemplos.jsonl'), F_MEJ = path.join(CARPETA, 'mejoras.json'), F_HAB = path.join(CARPETA, 'habilidad_aprendida.md');
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const MEJORAR = process.argv.includes('--mejorar');
const ZONA = 'America/Los_Angeles';
const partes = new Intl.DateTimeFormat('en-US', { timeZone: ZONA, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date());
const esDomingo = partes.find(p => p.type === 'weekday').value === 'Sun' && Number(partes.find(p => p.type === 'hour').value) >= 11;
const MIN_CASOS = 3, MAX_CASOS = 6, MAX_BUENAS = 3, MAX_REGLAS = 15;

const U = llave('ULTRON_URL').replace(/\/+$/, ''), T = llave('ULTRON_SITIO_TOKEN');
const llama = async (ruta, cuerpo, ms = 30000) => {
  const r = await fetch(U + ruta, { method: cuerpo ? 'POST' : 'GET', signal: AbortSignal.timeout(ms), headers: { authorization: 'Bearer ' + T, 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error || 'HTTP ' + r.status) + ' en ' + ruta); return j;
};
const leeJSONL = f => { try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return []; } };
const leeJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

(async () => {
  if (!U || !T) { console.log('aprendiz: faltan ULTRON_URL y ULTRON_SITIO_TOKEN'); return; }
  fs.mkdirSync(CARPETA, { recursive: true });

  // ── 1. Guardar los ejemplos ──
  const porId = new Map(leeJSONL(F_EJ).map(x => [x.id, x]));
  let cursor = null, nuevos = 0, cambiados = 0; const viejos = [];
  do {
    const p = await llama('/ejemplos' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
    for (const x of p.items) {
      const antes = porId.get(x.id);
      if (!antes) nuevos++; else if (antes.calificacion !== x.calificacion || antes.nota !== x.nota) cambiados++;
      porId.set(x.id, { ...(antes || {}), ...x });
      if (Date.now() - Date.parse(x.cuando) > 3 * 864e5) viejos.push(x.id);
    }
    cursor = p.cursor;
  } while (cursor);
  const todos = [...porId.values()].sort((a, b) => a.cuando.localeCompare(b.cuando));
  fs.writeFileSync(F_EJ, todos.map(x => JSON.stringify(x)).join('\n') + (todos.length ? '\n' : ''));
  if (viejos.length) await llama('/ejemplos', { borrar: viejos });
  const calif = todos.filter(x => x.calificacion);
  console.log('aprendiz: ' + todos.length + ' ejemplos guardados (' + nuevos + ' nuevos, ' + cambiados + ' con calificación nueva; ' + calif.length + ' calificados en total)');

  // ── 2. La mejora semanal ──
  // --probar-mejora: corre la mejora con 3 casos de ejemplo (errores reales de la prueba de modelos) sin guardar nada
  const PROBAR = process.argv.includes('--probar-mejora');
  if (!MEJORAR && !esDomingo && !PROBAR) return;
  const mejoras = leeJ(F_MEJ, { usados: [], vueltas: [] });
  const usados = new Set(mejoras.usados || []);
  if (!MEJORAR && !PROBAR && (mejoras.vueltas || []).some(v => Date.now() - Date.parse(v.fecha) < 5 * 864e5)) return;   // una vez por semana
  const casos = PROBAR ? [
    { id: 'p1', pregunta: '¿Cuándo llego a los 1,000 suscriptores y qué hago para llegar antes?', respuesta: 'Llegas en una hora. Para adelantarlo: publica más videos, optimiza miniaturas y títulos y publica posts de comunidad pidiendo a la audiencia que se suscriba.', calificacion: 'corrige', nota: 'No me pidas que le pida a la gente que se suscriba, va contra mis reglas. Y nada de consejos genéricos.' },
    { id: 'p2', pregunta: '¿Por qué YouTube va tan abajo comparado con Facebook?', respuesta: 'Porque las audiencias son diferentes: los usuarios de Facebook ven más entretenimiento y los de YouTube contenido más específico. Los videos de Facebook pueden ser más cortos.', calificacion: 'mal', nota: 'Inventó razones sin datos.' },
    { id: 'p3', pregunta: 'Escríbeme una respuesta para el comentario del alambre en la máquina expendedora', respuesta: 'Hola, gracias por preguntar. Si le pones un alambre, la máquina podría dañarse porque lee el tamaño de las monedas.', calificacion: 'corrige', nota: 'Eso no es lo que pasa: el alambre se atora en la compuerta que solo abre hacia adentro. No afirmes cosas que no sabes.' },
  ] : todos.filter(x => ['mal', 'corrige'].includes(x.calificacion) && !usados.has(x.id)).slice(-MAX_CASOS);
  if (casos.length < MIN_CASOS) { console.log('aprendiz: mejora semanal — hay ' + casos.length + ' respuestas calificadas mal o corregidas sin usar; hacen falta ' + MIN_CASOS); return; }
  const buenas = PROBAR ? [{ id: 'b1', pregunta: '¿Cuántos seguidores tengo en Instagram?', respuesta: 'Tienes 5,472 seguidores en Instagram.', calificacion: 'bien' }] : todos.filter(x => x.calificacion === 'bien').slice(-MAX_BUENAS);
  const aprendida = (await llama('/habilidad-aprendida')).texto || '';

  const { reglas } = await llama('/redactar', { tarea: 'mejora-reglas', casos, aprendida }, 180000);
  if (!reglas || !reglas.length) { console.log('aprendiz: la IA no propuso reglas'); return; }
  const reglasTxt = reglas.map(r => '- ' + r.regla).join('\n');
  const conNuevas = (aprendida ? aprendida + '\n' : '') + reglasTxt;

  // Comparar la respuesta guardada contra la que da Ultron con las reglas nuevas (el juez no sabe cuál es cuál)
  const compara = async (x, queja) => {
    const nueva = (await llama('/redactar', { tarea: 'responde-prueba', pregunta: x.pregunta, reglas: 'LO QUE APRENDISTE DE TUS ERRORES:\n' + conNuevas }, 60000)).texto;
    const vieja = x.respuesta, alReves = Math.random() < 0.5;
    const j = await llama('/redactar', { tarea: 'juez', pregunta: x.pregunta, queja, a: alReves ? nueva : vieja, b: alReves ? vieja : nueva }, 90000);
    const gana = j.mejor === 'empate' ? 'empate' : ((j.mejor === 'A') === alReves ? 'nueva' : 'vieja');
    return { id: x.id, pregunta: x.pregunta.slice(0, 120), gana, por_que: j.por_que };
  };
  const enMalas = [], enBuenas = [];
  for (const x of casos) enMalas.push(await compara(x, x.calificacion === 'corrige' ? 'La corrigió: ' + (x.nota || '') : 'No le sirvió' + (x.nota ? ': ' + x.nota : '')));
  for (const x of buenas) enBuenas.push(await compara(x, ''));
  const cuenta = (l, q) => l.filter(r => r.gana === q).length;
  const ganadas = cuenta(enMalas, 'nueva'), perdidas = cuenta(enMalas, 'vieja'), empeoradas = cuenta(enBuenas, 'vieja');
  const acepta = ganadas > perdidas && empeoradas <= Math.floor(enBuenas.length / 3);

  const hoy = new Date().toISOString().slice(0, 10);
  if (PROBAR) { console.log(JSON.stringify({ reglas, acepta, ganadas, perdidas, empeoradas, detalle: [...enMalas, ...enBuenas] }, null, 1)); return; }
  if (acepta) {
    const lineas = (aprendida ? aprendida.split('\n').filter(Boolean) : []);
    const nuevas = reglas.map(r => '- ' + r.regla + ' (' + hoy + ')');
    const final = [...nuevas, ...lineas].slice(0, MAX_REGLAS).join('\n');
    await llama('/habilidad-aprendida', { texto: final });
    fs.writeFileSync(F_HAB, '# Lo que Ultron aprendió de sus errores\n\nReglas que la mejora semanal probó con tus calificaciones y que sí mejoraron las respuestas. Ultron las lee en cada pregunta, después de su habilidad escrita (`ultron/habilidad.md`).\n\n' + final + '\n');
  }
  mejoras.usados = [...usados, ...casos.map(x => x.id)];
  mejoras.vueltas = [...(mejoras.vueltas || []), { fecha: new Date().toISOString(), reglas, aceptadas: acepta, en_malas: { ganadas, perdidas, empates: cuenta(enMalas, 'empate') }, en_buenas: { empeoradas, total: enBuenas.length }, detalle: [...enMalas, ...enBuenas] }].slice(-30);
  fs.writeFileSync(F_MEJ, JSON.stringify(mejoras, null, 1) + '\n');
  console.log('aprendiz: mejora semanal — ' + reglas.length + ' reglas probadas; con las malas ganó ' + ganadas + ', perdió ' + perdidas + '; empeoró ' + empeoradas + ' de ' + enBuenas.length + ' buenas → ' + (acepta ? 'SE QUEDAN' : 'no se quedan'));
})().catch(e => { console.error('aprendiz: ' + e.message); process.exit(1); });
