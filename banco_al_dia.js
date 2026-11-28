#!/usr/bin/env node
// Banco de temas al día, sin la compu: pasa a rivales/banco.json lo que se tocó en el sitio (Escoger, Descartar,
// Volver a propuesto, Agregar al banco). El sitio lo deja en Ultron (/banco); esto corre en GitHub en cada medición.
//
//   node banco_al_dia.js           aplica los cambios y le avisa a Ultron cuáles ya pasaron
//   node banco_al_dia.js --probar  enseña qué cambiaría, sin guardar ni avisar
//
// Desde el 28-nov-2026 rivales/banco.json es el banco de verdad (ya no se copia desde la compu con sincronizar_ideas.js).
const fs = require('fs');
const path = require('path');

const AQUI = __dirname, F_BANCO = path.join(AQUI, 'rivales', 'banco.json');
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const PROBAR = process.argv.includes('--probar');
const hoyTxt = () => new Date().toLocaleDateString('es-MX', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '').replace(/ /g, '-');
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
// Las palabras con que se buscan los rivales que ya lo sacaron: el nombre sin «el/la/tu…» (igual que hacía sincronizar_ideas.js)
const palabrasDe = tema => { const p = norm(tema.split(/[:—]/)[0]).replace(/^(el|la|los|las|tu|tus|un|una)\s+/, '').replace(/^(de|del)\s+/, ''); return p ? [p] : []; };

(async () => {
  const U = llave('ULTRON_URL'), T = llave('ULTRON_SITIO_TOKEN');
  if (!U || !T) { console.log('banco: faltan ULTRON_URL y ULTRON_SITIO_TOKEN'); return; }
  const llama = async cuerpo => {
    const r = await fetch(U.replace(/\/+$/, '') + '/banco', { method: cuerpo ? 'POST' : 'GET', signal: AbortSignal.timeout(20000),
      headers: { authorization: 'Bearer ' + T, 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    if (!r.ok) throw new Error('Ultron contestó ' + r.status); return r.json();
  };
  const c = await llama();
  const estados = Object.entries(c.estados || {}), nuevos = c.nuevos || [];
  if (!estados.length && !nuevos.length) { console.log('banco: sin cambios del sitio'); return; }

  const banco = JSON.parse(fs.readFileSync(F_BANCO, 'utf8'));
  banco.temas ||= []; banco.descartados ||= [];
  const aplicados = { estados: {}, nuevos: [], decisiones: [] }, fecha = hoyTxt(), log = [];
  for (const [num, e] of estados) {
    const n = Number(num), i = banco.temas.findIndex(t => t.n === n);
    if (i < 0) { aplicados.estados[num] = e.cuando; log.push('#' + n + ' ya no está en el banco'); continue; }
    const t = banco.temas[i];
    if (e.estado === 'descartado') {
      banco.temas.splice(i, 1);
      banco.descartados.unshift({ tema: t.tema, porque: 'Lo descartaste en el sitio', cuando: fecha, n: t.n });
      aplicados.decisiones.push('Descartaste el tema #' + n + ' (' + t.tema + ') (' + e.cuando.slice(0, 10) + ')');
    } else {
      t.estado = e.estado;
      if (e.estado === 'escogido') aplicados.decisiones.push('Escogiste el tema #' + n + ' (' + t.tema + ') (' + e.cuando.slice(0, 10) + ')');
    }
    aplicados.estados[num] = e.cuando; log.push('#' + n + ' ' + t.tema + ' → ' + e.estado);
  }
  // Un envío del público se confirma en la corrida siguiente, al leer su recibo en el banco
  // que GitHub ya guardó. Un fallo al subir el archivo deja la copia de Ultron disponible.
  const recibos = new Set(banco.recibos_publico || []);
  const anteriores = new Set(recibos);
  for (const x of nuevos) {
    const publico = x.id.startsWith('publico:');
    if (publico && anteriores.has(x.id)) {
      aplicados.nuevos.push(x.id);
      continue;
    }
    let tema = banco.temas.find(t => norm(t.tema) === norm(x.tema));
    if (!tema) {
      const n = Math.max(0, ...banco.temas.map(t => t.n), ...banco.descartados.map(t => t.n || 0)) + 1;
      tema = { n, tema: x.tema, completo: x.tema, de_donde: x.de_donde || 'Radar del sitio', numero: x.numero || '', ojo: '', estado: 'propuesto', palabras: palabrasDe(x.tema) };
      banco.temas.push(tema);
    }
    if (x.fuentes?.length) {
      const fuentes = new Map((tema.fuentes || []).map(f => [f.red + ':' + f.id, f]));
      for (const f of x.fuentes) fuentes.set(f.red + ':' + f.id, f);
      tema.fuentes = [...fuentes.values()];
    }
    if (publico) recibos.add(x.id);
    else aplicados.nuevos.push(x.id);
    log.push('#' + tema.n + ' ' + tema.tema);
  }
  banco.recibos_publico = [...recibos];
  banco._nota = 'Desde el 28-nov-2026 este es el banco de verdad: lo cambian los botones del sitio (banco_al_dia.js, en GitHub). Las «palabras» son las que se buscan en los títulos de los rivales; se pueden corregir a mano y se conservan.';
  banco.actualizado = new Date().toISOString();
  if (PROBAR) { console.log('banco (prueba): ' + log.join(' · ')); return; }
  fs.writeFileSync(F_BANCO, JSON.stringify(banco, null, 1) + '\n');
  if (Object.keys(aplicados.estados).length || aplicados.nuevos.length) await llama({ aplicados });
  console.log('banco: ' + log.join(' · '));
})().catch(e => { console.error('banco: no se pudo poner al día (' + e.message + ')'); process.exit(1); });
