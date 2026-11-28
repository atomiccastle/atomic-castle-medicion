#!/usr/bin/env node
// Preguntas que se repiten: Ultron junta las preguntas del público que piden lo mismo con otras palabras
// («¿funciona sin internet?» y «¿se puede usar offline?»). Corre en GitHub después de leer los comentarios.
//
//   node preguntas_repetidas.js            lo hace si hay preguntas nuevas y la última vez fue hace 6 horas o más
//   node preguntas_repetidas.js --forzar   lo hace ya
//   node preguntas_repetidas.js --probar   lo enseña sin guardarlo
//
// Lee datos/comentarios.json (todas las preguntas, contestadas o no: todas cuentan como gente que lo quiere saber),
// toma las 120 más nuevas y le pide a Ultron (/redactar, tarea «preguntas-agrupa») solo los grupos, con los id.
// El texto original de cada persona lo pone la página; la IA nunca reescribe lo que dijo la gente.
// Escribe datos/preguntas_repetidas.json.
const fs = require('fs');
const path = require('path');

const AQUI = __dirname, F_COM = path.join(AQUI, 'datos', 'comentarios.json'), F_SAL = path.join(AQUI, 'datos', 'preguntas_repetidas.json');
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const FORZAR = process.argv.includes('--forzar'), PROBAR = process.argv.includes('--probar');
const MAX = 120, CADA_H = 6;
const U = llave('ULTRON_URL').replace(/\/+$/, ''), T = llave('ULTRON_SITIO_TOKEN');
const leeJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

(async () => {
  if (!U || !T) { console.log('preguntas repetidas: faltan ULTRON_URL y ULTRON_SITIO_TOKEN'); return; }
  const com = leeJ(F_COM, null);
  if (!com) { console.log('preguntas repetidas: todavía no hay comentarios'); return; }
  const preguntas = [];
  for (const v of com.videos || []) for (const c of v.comentarios || []) if (c.pregunta && c.id && (c.texto || '').trim()) preguntas.push({ id: v.red + ':' + c.id, t: c.texto, fecha: c.fecha || '', v: v.red });
  preguntas.sort((a, b) => b.fecha.localeCompare(a.fecha));
  const items = preguntas.slice(0, MAX);
  const firma = items.map(x => x.id).sort().join(',');
  const antes = leeJ(F_SAL, null);
  if (!FORZAR && !PROBAR && antes) {
    if (antes.firma === firma) { console.log('preguntas repetidas: sin preguntas nuevas'); return; }
    if (Date.now() - Date.parse(antes.hecho) < CADA_H * 36e5) { console.log('preguntas repetidas: la última vez fue hace menos de ' + CADA_H + ' horas'); return; }
  }
  const r = await fetch(U + '/redactar', { method: 'POST', signal: AbortSignal.timeout(150000), headers: { authorization: 'Bearer ' + T, 'content-type': 'application/json' },
    body: JSON.stringify({ tarea: 'preguntas-agrupa', items: items.map(({ id, t, v }) => ({ id, t, v })) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !Array.isArray(j.grupos)) throw new Error((j.error || 'HTTP ' + r.status) + ' en /redactar');
  const validos = new Set(items.map(x => x.id));
  const grupos = j.grupos.map(g => ({ pregunta: String(g.pregunta || '').slice(0, 160), ids: (g.ids || []).filter(id => validos.has(id)) })).filter(g => g.pregunta && g.ids.length >= 2);
  const salida = { hecho: new Date().toISOString(), revisadas: items.length, firma, grupos };
  if (PROBAR) {
    const porId = new Map(items.map(x => [x.id, x.t]));
    for (const g of grupos) { console.log('\n' + g.ids.length + ' × ' + g.pregunta); for (const id of g.ids) console.log('   «' + String(porId.get(id)).slice(0, 110) + '»'); }
    console.log('\n' + grupos.length + ' grupos de ' + items.length + ' preguntas (sin guardar)');
    return;
  }
  fs.writeFileSync(F_SAL, JSON.stringify(salida, null, 1) + '\n');
  console.log('preguntas repetidas: ' + grupos.length + ' grupos de ' + items.length + ' preguntas (' + grupos.reduce((a, g) => a + g.ids.length, 0) + ' preguntas agrupadas)');
})().catch(e => { console.error('preguntas repetidas: ' + e.message); process.exit(1); });
