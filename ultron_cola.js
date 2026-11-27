#!/usr/bin/env node
// La cola de preguntas «a fondo» de Ultron (las que se mandan desde el chat del tablero).
// La usa la tarea de Claude de cada 4 horas. Solo corre en la compu: la llave está en films/.env (ULTRON_CLAUDE_TOKEN).
//
//   node ultron_cola.js ver                         las que esperan respuesta (JSON: id, pregunta, creada, contexto)
//   node ultron_cola.js responder <id> <archivo>    guarda como respuesta el texto del archivo (Markdown)
//
// Nunca imprime la llave.
const fs = require('fs');

const ENV = fs.readFileSync('C:/Users/ev3re/Documents/VideoHub/films/.env', 'utf8');
const llave = n => ((ENV.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const URL_ = llave('ULTRON_URL'), TOKEN = llave('ULTRON_CLAUDE_TOKEN');
if (!URL_ || !TOKEN) { console.error('ERROR: faltan ULTRON_URL o ULTRON_CLAUDE_TOKEN en films/.env'); process.exit(1); }

async function llama(ruta, cuerpo) {
  const r = await fetch(URL_ + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}

(async () => {
  const [, , orden, id, archivo] = process.argv;
  if (orden === 'ver') {
    const { pendientes } = await llama('/cola');
    console.log(JSON.stringify({ pendientes: pendientes.length, preguntas: pendientes }, null, 1));
  } else if (orden === 'responder' && id && archivo) {
    const respuesta = fs.readFileSync(archivo, 'utf8').trim();
    if (!respuesta) throw new Error('el archivo de la respuesta está vacío');
    await llama('/responder', { id, respuesta });
    console.log('respondida: ' + id + ' (' + respuesta.length + ' letras)');
  } else {
    console.log('uso: node ultron_cola.js ver | responder <id> <archivo>');
    process.exit(1);
  }
})().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
