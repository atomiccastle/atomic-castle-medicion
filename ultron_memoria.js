#!/usr/bin/env node
// La memoria de Ultron (el chat del tablero). La usa Claude en la revisión diaria para ordenarla. Solo corre en la compu.
//
//   node ultron_memoria.js ver                              la ficha, el cuaderno y las notas nuevas (JSON)
//   node ultron_memoria.js cuaderno <archivo> [--borrar <ids separados por coma>]
//                                                          guarda el cuaderno ordenado y borra las notas ya pasadas a él
//   node ultron_memoria.js ficha <archivo>                  guarda la ficha del canal (resumen, máximo 12 mil letras)
//
// Las llaves salen de films/.env (ULTRON_URL, ULTRON_CLAUDE_TOKEN). Nunca se imprimen.
const fs = require('fs');
const ENV = fs.readFileSync('C:/Users/ev3re/Documents/VideoHub/films/.env', 'utf8');
const llave = n => ((ENV.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const URL_ = llave('ULTRON_URL'), TOKEN = llave('ULTRON_CLAUDE_TOKEN');
if (!URL_ || !TOKEN) { console.error('ERROR: faltan ULTRON_URL o ULTRON_CLAUDE_TOKEN en films/.env'); process.exit(1); }
const llama = async (cuerpo) => {
  const r = await fetch(URL_ + '/memoria', { method: cuerpo ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j;
};
(async () => {
  const [, , orden, archivo, ...resto] = process.argv;
  if (orden === 'ver') {
    const m = await llama();
    console.log(JSON.stringify({ ficha_letras: m.ficha.length, cuaderno: m.cuaderno, notas: m.notas }, null, 1));
  } else if (orden === 'cuaderno' && archivo) {
    const cuaderno = fs.readFileSync(archivo, 'utf8').trim();
    const i = resto.indexOf('--borrar'), borrar = i >= 0 && resto[i + 1] ? resto[i + 1].split(',').map(s => s.trim()).filter(Boolean) : [];
    const r = await llama({ cuaderno, borrar });
    console.log('cuaderno guardado (' + cuaderno.length + ' letras); notas borradas: ' + r.borradas);
  } else if (orden === 'ficha' && archivo) {
    const ficha = fs.readFileSync(archivo, 'utf8').trim();
    await llama({ ficha });
    console.log('ficha guardada (' + ficha.length + ' letras)');
  } else { console.log('uso: node ultron_memoria.js ver | cuaderno <archivo> [--borrar ids] | ficha <archivo>'); process.exit(1); }
})().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
