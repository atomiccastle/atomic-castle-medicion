#!/usr/bin/env node
// Temas al banco del SITIO desde la compu (9-dic-2026, lo pidió el usuario: «que entren solos»). Lo usa Claude en el radar de
// los lunes, en la revisión diaria y cuando busca ideas en el chat. Antes esos temas se apuntaban en
// analisis/crecimiento/banco de temas.md, que desde el 28-nov-2026 ya no llega al sitio.
//
//   node banco_tema.js agregar "<tema>" --de "<de dónde salió>" --numero "<el número que lo apoya>"
//        entra como «propuesto» por la misma entrada que el botón «Agregar al banco» (Ultron /banco): número al instante y
//        GitHub lo pasa a rivales/banco.json en un par de minutos. No agrega lo que ya está, ya se hizo o se descartó.
//   node banco_tema.js filtro <n> mano=si pieza=si trampa=medias inicio=si seve=si segundo=si interes=si facebook=si ingles=si --prueba "<canal, «título», vistas, N× lo normal, duración, fecha>" --nota "<una línea>"
//        pone el filtro de temas (filtro.js, versión 3 del 18-dic-2026: «interes» sale de «prueba_de_interes» de yt.js tema, revisada a ojo; facebook e ingles son opcionales) al tema #n en rivales/banco.json y lo sube a GitHub (solo ese archivo).
//        Cada respuesta: si, medias o no. Si el tema acaba de entrar, espera hasta 6 min a que GitHub lo pase al banco.
//   node banco_tema.js sin-filtro
//        los temas propuestos o escogidos que todavía no tienen filtro (sin él no salen en «Ideas para el siguiente»).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { PREGUNTAS, EXTRAS, resultadoFiltro } = require('./filtro.js');

const AQUI = __dirname, F_BANCO = path.join(AQUI, 'rivales', 'banco.json'), REL = 'rivales/banco.json';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync('C:/Users/ev3re/Documents/VideoHub/films/.env', 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const hoyTxt = (d = new Date()) => d.toLocaleDateString('es-MX', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '').replace(/ /g, '-');
const git = (...a) => execFileSync('git', a, { cwd: AQUI, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const leeBanco = () => JSON.parse(fs.readFileSync(F_BANCO, 'utf8'));
const tope = b => Math.max(0, b.ultimo_n || 0, ...(b.temas || []).map(t => t.n || 0), ...(b.descartados || []).map(t => t.n || 0));
const opcion = (args, nombre) => { const i = args.indexOf('--' + nombre); return i >= 0 ? String(args[i + 1] || '') : ''; };
const espera = ms => new Promise(r => setTimeout(r, ms));
// Al día con GitHub sin tocar lo demás que haya cambiado en esta compu (el despertador también usa este clon)
const alDia = () => git('pull', '--ff-only', '--autostash', '-q');

async function agregar(args) {
  const tema = String(args[0] || '').replace(/\s+/g, ' ').trim();
  if (!tema) throw new Error('Usa: agregar "<tema>" --de "<de dónde salió>" --numero "<lo que lo apoya>"');
  try { alDia(); } catch (e) { console.error('Aviso: no pude poner al día el banco con GitHub (' + e.message.split('\n')[0] + '); reviso con el que hay.'); }
  const b = leeBanco(), n0 = norm(tema);
  const igual = x => norm(x) === n0;
  const ya = (b.temas || []).find(t => igual(t.tema)), hecho = (b.hechos || []).find(t => igual(t.tema)), desc = (b.descartados || []).find(t => igual(t.tema));
  if (ya) return console.log('Ya está en el banco como #' + ya.n + ' (' + ya.estado + '). No lo agregué.');
  if (hecho) return console.log('Ese tema ya se hizo (' + (hecho.publicado || '') + '). No lo agregué.');
  if (desc) return console.log('Ese tema lo descartó el usuario (' + (desc.cuando || '') + '). No lo agregué.');
  const U = llave('ULTRON_URL'), T = llave('ULTRON_SITIO_TOKEN');
  if (!U || !T) throw new Error('faltan ULTRON_URL y ULTRON_SITIO_TOKEN en films/.env');
  const r = await fetch(U.replace(/\/+$/, '') + '/banco', { method: 'POST', signal: AbortSignal.timeout(20000),
    headers: { authorization: 'Bearer ' + T, 'content-type': 'application/json' },
    body: JSON.stringify({ desde: tope(b), nuevo: { tema, de_donde: opcion(args, 'de') || 'Claude', numero: opcion(args, 'numero') } }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Ultron contestó ' + r.status);
  console.log('Agregado al banco del sitio' + (Number.isInteger(j.n) ? ' como #' + j.n : '') + ': ' + tema + (j.lanzada ? ' (GitHub lo pasa a banco.json en un par de minutos)' : ' (entra a banco.json en la siguiente medición)'));
  if (Number.isInteger(j.n)) console.log('Siguiente paso: node banco_tema.js filtro ' + j.n + ' mano=… pieza=… trampa=… inicio=… seve=… segundo=… interes=… facebook=… ingles=… --prueba "…" --nota "…"');
}

async function filtro(args) {
  const n = Number(args[0]);
  if (!Number.isInteger(n) || n < 1) throw new Error('Usa: filtro <n> mano=si pieza=si trampa=medias inicio=si seve=si segundo=si interes=si facebook=si ingles=si --prueba "<el video que lo prueba>" --nota "<una línea>"');
  const f = {};
  for (const a of args.slice(1)) { const m = /^(\w+)=(si|medias|no)$/.exec(a); if (m) f[m[1]] = m[2]; }
  f.nota = opcion(args, 'nota').slice(0, 240); f.fecha = hoyTxt(); f.prueba = opcion(args, 'prueba').slice(0, 240);
  const r = resultadoFiltro(f);
  if (!r || r.incompleto) throw new Error('Faltan respuestas: ' + PREGUNTAS.map(([k]) => k).filter(k => !f[k]).join(', ') + ' (cada una: si, medias o no)');
  if (f.interes !== 'no' && !/\d/.test(f.prueba)) throw new Error('Falta --prueba con el video y sus números (o pon interes=no)');
  for (let intento = 1; intento <= 4; intento++) {
    // Si el tema acaba de entrar por Ultron, GitHub tarda un par de minutos en pasarlo a banco.json
    let t = null;
    for (let i = 0; i < 13; i++) {
      alDia();
      t = (leeBanco().temas || []).find(x => x.n === n);
      if (t) break;
      if (i === 0) console.log('El tema #' + n + ' todavía no está en banco.json; espero a que GitHub lo pase (hasta 6 min)…');
      await espera(30000);
    }
    if (!t) throw new Error('El tema #' + n + ' no está en el banco (¿ya se hizo, se descartó o todavía no lo pasa GitHub?). No cambié nada.');
    const b = leeBanco(), tema = b.temas.find(x => x.n === n);
    tema.filtro = { ...Object.fromEntries(PREGUNTAS.map(([k]) => [k, f[k]])), ...Object.fromEntries(EXTRAS.filter(([k]) => f[k]).map(([k]) => [k, f[k]])), ...(f.prueba ? { prueba: f.prueba } : {}), nota: f.nota, fecha: f.fecha };
    fs.writeFileSync(F_BANCO, JSON.stringify(b, null, 1) + '\n');
    git('add', REL);
    git('commit', '-q', '-m', 'Filtro del tema #' + n + ' (' + tema.tema + '): ' + r.veredicto, '--', REL);
    try {
      git('push', '-q');
      console.log('Filtro puesto al #' + n + ' (' + tema.tema + '): ' + { pasa: 'pasa', medias: 'a medias', otra_pieza: 'otra pieza (un rival ya lo sacó)', no: 'no pasa' }[r.veredicto] +
        (r.reprueba.length ? ' · reprueba: ' + r.reprueba.join(', ') : '') + (r.medias.length ? ' · a medias: ' + r.medias.join(', ') : '') + '. Subido a GitHub.');
      return;
    } catch (e) {
      // GitHub subió una medición mientras tanto: se deshace solo este cambio y se vuelve a intentar sobre lo más nuevo
      git('reset', '-q', 'HEAD~1'); git('checkout', '-q', '--', REL);
      if (intento === 4) throw new Error('GitHub no aceptó el cambio después de 4 intentos: ' + e.message.split('\n')[0]);
      await espera(5000 * intento);
    }
  }
}

function sinFiltro() {
  try { alDia(); } catch {}
  const faltan = (leeBanco().temas || []).filter(t => ['propuesto', 'escogido'].includes(t.estado) && !resultadoFiltro(t.filtro));
  if (!faltan.length) return console.log('Todos los temas del banco tienen su filtro.');
  for (const t of faltan) console.log('#' + t.n + ' · ' + t.tema + ' · ' + t.estado + ' · de: ' + (t.de_donde || '—') + (t.numero ? ' · ' + t.numero : ''));
}

const [cmd, ...args] = process.argv.slice(2);
(cmd === 'agregar' ? agregar(args) : cmd === 'filtro' ? filtro(args) : cmd === 'sin-filtro' ? Promise.resolve(sinFiltro())
  : Promise.reject(new Error('Usa: agregar | filtro | sin-filtro (lee el encabezado de banco_tema.js)')))
  .catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
