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
const hoyTxt = (d = new Date()) => d.toLocaleDateString('es-MX', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '').replace(/ /g, '-');
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
// Las palabras con que se buscan los rivales que ya lo sacaron: el nombre sin «el/la/tu…» (igual que hacía sincronizar_ideas.js)
const palabrasDe = tema => { const p = norm(tema.split(/[:—]/)[0]).replace(/^(el|la|los|las|tu|tus|un|una)\s+/, '').replace(/^(de|del)\s+/, ''); return p ? [p] : []; };

// El número de un tema nuevo. Los temas que pasan a «hechos» pierden su número, así que se guarda el último dado
// (ultimo_n) para no volver a usarlo: el Video Hub y el calendario guardan cosas por número de tema.
// piso: el último número que ya dio Ultron (desde el 2-dic-2026 Ultron numera al instante lo que agregas en el sitio).
function siguienteN(banco, piso = 0) {
  const n = Math.max(0, piso || 0, banco.ultimo_n || 0, ...banco.temas.map(t => t.n), ...(banco.descartados || []).map(t => t.n || 0)) + 1;
  banco.ultimo_n = n;
  return n;
}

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
  const banco = JSON.parse(fs.readFileSync(F_BANCO, 'utf8'));
  banco.temas ||= []; banco.descartados ||= [];
  const tope = () => Math.max(0, banco.ultimo_n || 0, ...banco.temas.map(t => t.n), ...banco.descartados.map(t => t.n || 0));
  if (!estados.length && !nuevos.length) {
    // Ultron necesita saber dónde va el banco para numerar al instante: se lo recuerda aunque no haya cambios
    console.log('banco: sin cambios del sitio');
    if (!PROBAR && (Number(c.ultimo_n) || 0) < tope()) await llama({ aplicados: { estados: {}, nuevos: [], decisiones: [], ultimo_n: tope() } });
    return;
  }

  const aplicados = { estados: {}, nuevos: [], decisiones: [] }, fecha = hoyTxt(), log = [];
  // Un envío del público se confirma en la corrida siguiente, al leer su recibo en el banco
  // que GitHub ya guardó. Un fallo al subir el archivo deja la copia de Ultron disponible.
  const recibos = new Set(banco.recibos_publico || []);
  const anterioresPublico = new Set(recibos);
  const piso = Number(c.ultimo_n) || 0;
  // Primero los temas nuevos (los que ya traen número de Ultron, antes), luego Escoger/Descartar: así se puede escoger o
  // descartar un tema recién agregado aunque todavía no estuviera en banco.json.
  const usado = n => banco.temas.some(t => t.n === n) || banco.descartados.some(t => t.n === n);
  const deUltron = x => Number.isInteger(x.n) && x.n > 0 && x.n < 9999;
  for (const x of [...nuevos].sort((a, b) => (deUltron(b) ? 1 : 0) - (deUltron(a) ? 1 : 0))) {
    const publico = x.id.startsWith('publico:');
    if (publico && anterioresPublico.has(x.id)) {
      aplicados.nuevos.push(x.id);
      continue;
    }
    let tema = banco.temas.find(t => norm(t.tema) === norm(x.tema));
    if (!tema) {
      let n;
      if (deUltron(x) && !usado(x.n)) { n = x.n; banco.ultimo_n = Math.max(banco.ultimo_n || 0, n); }
      else n = siguienteN(banco, piso);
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
  banco.hechos ||= [];
  for (const [num, e] of estados) {
    const n = Number(num), i = banco.temas.findIndex(t => t.n === n);
    if (e.estado === 'hecho') {   // se publicó en el Video Hub (la tarjeta y el tema llevan el mismo número): pasa a «Hechos»
      const d = banco.descartados.findIndex(t => t.n === n);
      const t = i >= 0 ? banco.temas.splice(i, 1)[0] : d >= 0 ? banco.descartados.splice(d, 1)[0] : null;
      if (banco.hechos.some(h => h.n === n)) log.push('#' + n + ' ya estaba en hechos');
      else if (t || e.tema) {
        const publicado = hoyTxt(new Date(e.cuando));
        banco.hechos.unshift({ tema: t ? t.tema : e.tema, publicado: /^\d/.test(publicado) ? publicado : fecha, n });
        aplicados.decisiones.push('Publicaste el tema #' + n + ' (' + (t ? t.tema : e.tema) + ') (' + e.cuando.slice(0, 10) + ')');
        log.push('#' + n + ' ' + (t ? t.tema : e.tema) + ' → hecho');
      } else log.push('#' + n + ' publicado, pero no está en el banco');
      aplicados.estados[num] = e.cuando; continue;
    }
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
  banco.recibos_publico = [...recibos];
  banco._nota = 'Desde el 28-nov-2026 este es el banco de verdad: lo cambian los botones del sitio (banco_al_dia.js, en GitHub). Las «palabras» son las que se buscan en los títulos de los rivales; se pueden corregir a mano y se conservan.';
  banco.actualizado = new Date().toISOString();
  if (PROBAR) { console.log('banco (prueba): ' + log.join(' · ')); return; }
  fs.writeFileSync(F_BANCO, JSON.stringify(banco, null, 1) + '\n');
  aplicados.ultimo_n = tope();
  await llama({ aplicados });
  console.log('banco: ' + log.join(' · '));
})().catch(e => { console.error('banco: no se pudo poner al día (' + e.message + ')'); process.exit(1); });
