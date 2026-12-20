#!/usr/bin/env node
// Temas al banco del SITIO desde la compu (9-dic-2026, lo pidió el usuario: «que entren solos»). Lo usa Claude en el radar de
// los lunes, en la revisión diaria y cuando busca ideas en el chat. Antes esos temas se apuntaban en
// analisis/crecimiento/banco de temas.md, que desde el 28-nov-2026 ya no llega al sitio.
//
//   node banco_tema.js agregar "<tema>" --de "<de dónde salió>" --numero "<el número que lo apoya>"
//        entra como «propuesto» por la misma entrada que el botón «Agregar al banco» (Ultron /banco): número al instante y
//        GitHub lo pasa a rivales/banco.json en un par de minutos. No agrega lo que ya está, ya se hizo o se descartó.
//   (El comando «filtro» y «sin-filtro» se quitaron el 20-dic-2026: el usuario quitó el filtro de temas.)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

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
}

const [cmd, ...args] = process.argv.slice(2);
(cmd === 'agregar' ? agregar(args)
  : Promise.reject(new Error('Usa: agregar (lee el encabezado de banco_tema.js). El filtro de temas se quitó el 20-dic-2026.')))
  .catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
