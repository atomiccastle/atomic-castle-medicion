#!/usr/bin/env node
// Facebook del nicho: las páginas de otros canales del nicho, con sus seguidores y las vistas de sus últimos reels,
// y cuáles le ganaron a lo normal de su página. Hermano de nicho_instagram.js.
//
// Facebook no tiene entrada oficial para leer páginas ajenas, así que se lee la página pública de cada una, SIN sesión,
// como la ve cualquiera: https://www.facebook.com/<página>/reels/ enseña el nombre, los seguidores y los 10 reels más nuevos
// con sus vistas. Solo lee. Si Facebook pide entrar o deja de contestar, para, guarda lo que leyó y lo dice (FRENADO).
// Usa el navegador de los videos (Playwright de films/), así que solo corre en la compu.
//
//   node nicho_facebook.js               mide las páginas de rivales/paginas-facebook.txt (máximo 40 por corrida)
//   node nicho_facebook.js --solo <u>    mide una sola
//   node nicho_facebook.js --ver         mide y enseña, sin guardar
//   node nicho_facebook.js --descubrir   busca la página de cada canal rival de YouTube (su usuario de Instagram, su @ y su
//                                        nombre sin espacios); la que exista entra a la lista, con [revisar] si el nombre no se parece
//
// La lista: un renglón por página, «usuario   # [en] [yo] [revisar] nota» (ver leeLista en nicho_comun.js).
// «Lo normal» de una página es la mediana de las vistas de los reels que se alcanzan a ver (hasta 10); con menos de 5, sin dato.
// Escribe datos/nicho_facebook.json. Pruebas: node --test pruebas/posiciones.cjs
const fs = require('fs');
const path = require('path');
const c = require('./nicho_comun.js');

const AQUI = __dirname, F_LISTA = path.join(AQUI, 'rivales', 'paginas-facebook.txt'), F_SAL = path.join(AQUI, 'datos', 'nicho_facebook.json');
const F_BUSCADOS = path.join(AQUI, 'datos', 'nicho_buscados.json'), F_INSTAGRAM = path.join(AQUI, 'datos', 'nicho_instagram.json');

// Del texto de la página: «… ¿Olvidaste la cuenta? Construyelo Wey 168 mil seguidores • 2 seguidos …»
function deTexto(texto) {
  const t = String(texto || '').replace(/\s+/g, ' ');
  const m = t.match(/(?:¿Olvidaste la cuenta\?|Forgot Account\?|Forgot password\?)\s*(.+?)\s+(\d[\d.,]*\s*(?:mill\.?|mil|[KMB])?)\s+(?:seguidores|followers)(?![a-z])/i);
  if (!m) return { nombre: null, seguidores: null };
  const nombre = m[1].replace(/\s+\d[\d.,]*\s*(?:mill\.?|mil|[KMB])?\s+(?:Me gusta|likes)\s*•?\s*$/i, '').trim();
  return { nombre: nombre || null, seguidores: c.aNumero(m[2]) };
}

// Una página leída → su cuenta (con lo normal) y sus reels (con cuántas veces lo normal sacó cada uno)
function aCuenta(leida, marcas, ahora) {
  const reels = leida.reels || [], n = c.normal(reels.map(r => r.vistas));
  return {
    cuenta: { u: leida.u, nombre: leida.nombre || leida.u, idioma: marcas.idioma || 'es', ...(marcas.yo ? { yo: true } : {}), ...(marcas.revisar ? { revisar: true } : {}), seguidores: leida.seguidores ?? null, normal: n, reels: reels.length, leido: ahora, leido_vistas: n != null ? ahora : null },
    reels: reels.map(r => ({ cuenta: leida.u, id: r.id, enlace: 'https://www.facebook.com/reel/' + r.id + '/', vistas: r.vistas, veces: n && r.vistas != null ? c.uno(r.vistas / n) : null })),
  };
}

// Las páginas sin nombre de usuario se abren por su número
const direccion = u => (/^\d{8,}$/.test(u) ? 'https://www.facebook.com/profile.php?id=' + u + '&sk=reels_tab' : 'https://www.facebook.com/' + encodeURIComponent(u) + '/reels/');

// Lo que se sacó de la página → la lectura. Solo cuenta como leída si trae seguidores o al menos un reel:
// una página que sale a medias (solo el nombre) es un error, para que no borre lo que ya se tenía de esa cuenta.
function aLeida(u, d) {
  if (/\/login|checkpoint/.test(d.final || '')) return { u, frenado: true };
  const t = deTexto(d.texto), vistos = new Map();
  for (const r of d.reels || []) if (r.id && !vistos.has(r.id)) vistos.set(r.id, { id: r.id, vistas: c.aNumero(r.texto) });
  const nombre = d.h1 || t.nombre, reels = [...vistos.values()];
  if (t.seguidores == null && !reels.length) return nombre ? { u, error: 'la página salió sin seguidores ni reels' } : { u, existe: false };
  return { u, existe: true, nombre: nombre || null, seguidores: t.seguidores, reels };
}

async function leePagina(ctx, u) {
  const p = await ctx.newPage();
  try {
    await p.goto(direccion(u), { waitUntil: 'domcontentloaded', timeout: 45000 });
    await p.waitForFunction(() => document.querySelector('a[href*="/reel/"]') || /no está disponible|isn.t available/i.test(document.body.innerText), null, { timeout: c.ESPERA_MS }).catch(() => {});
    await p.waitForTimeout(1200);
    const d = await p.evaluate(() => ({
      final: location.href, h1: ((document.querySelector('h1') || {}).innerText || '').trim(), texto: document.body.innerText.replace(/\s+/g, ' ').slice(0, 700),
      reels: [...document.querySelectorAll('a[href*="/reel/"]')].map(a => ({ id: ((a.getAttribute('href') || '').match(/\/reel\/(\d+)/) || [])[1] || null, texto: a.innerText })),
    }));
    return aLeida(u, d);
  } catch (e) { return { u, error: String(e.message || e).split('\n')[0].slice(0, 120) }; } finally { await p.close(); }
}

const CABEZA = `# Páginas de Facebook del nicho. Las mide nicho_facebook.js leyendo su página pública, sin sesión.
# Una por línea: el usuario de la página (lo que va después de facebook.com/) y, después de #, una nota.
# Marcas en la nota: [en] en inglés (no entra al lugar) · [yo] la página propia · [revisar] encontrada sola, falta confirmarla a ojo.
`;

async function descubre(ctx) {
  const canales = await c.canalesRivales(AQUI), buscados = c.leeJ(F_BUSCADOS, {}), ig = c.leeJ(F_INSTAGRAM, {}).cuentas || [];
  const r = await c.descubreCuentas({
    canales, enLista: new Set(c.leeLista(F_LISTA).map(x => x.u.toLowerCase())), memoria: buscados.facebook || (buscados.facebook = {}), minimo: 5,
    extraDe: canal => ig.filter(x => c.parecido(x.nombre, canal.titulo)).map(x => x.u),
    lee: async u => { const l = await leePagina(ctx, u); return l.existe ? { ...l, n: l.reels.length } : l; },
  });
  c.agregaALista(F_LISTA, CABEZA, r.halladas.map(h => h.u.padEnd(30) + ' # ' + (h.idioma === 'en' ? '[en] ' : '') + (h.revisar ? '[revisar] ' : '') + '«' + h.titulo + '» en YouTube · página «' + (h.nombre || '?') + '» · ' + (h.seguidores ?? 'sin dato') + ' seguidores · ' + h.n + ' reels a la vista'));
  c.guardaBuscados(F_BUSCADOS, 'facebook', buscados.facebook);
  console.log('facebook del nicho, buscar páginas: ' + r.paginas + ' páginas abiertas, ' + r.halladas.length + ' halladas, faltan ' + r.faltan + ' canales por buscar');
  for (const h of r.halladas) console.log('  + ' + h.u.padEnd(28) + (h.revisar ? ' [revisar]' : '          ') + ' «' + h.titulo + '» → «' + (h.nombre || '?') + '» · ' + (h.seguidores ?? 'sin dato') + ' seguidores · ' + h.n + ' reels');
  for (const e of r.errores) console.log('  ! ' + e);
}

async function principal() {
  const arg = process.argv.slice(2), VER = arg.includes('--ver'), solo = arg.includes('--solo') ? arg[arg.indexOf('--solo') + 1] : null;
  if (arg.includes('--descubrir')) return void await c.conNavegador(descubre, 'facebook del nicho');
  const lista = c.leeLista(F_LISTA), antes = c.leeJ(F_SAL, { cuentas: [], reels: [] }), mala = c.listaUsable(lista, 'rivales/paginas-facebook.txt');
  if (mala) return console.log('facebook del nicho: ' + mala + ' (node nicho_facebook.js --descubrir la arma)');
  // primero las que llevan más tiempo sin leerse o sin intentarse (las nuevas, antes que todas)
  const porLeer = solo ? [lista.find(x => x.u === solo) || { u: solo, idioma: 'es', yo: false, revisar: false, nota: '' }] : c.ordenDeLectura(lista, antes.cuentas);
  const r = await c.conNavegador(ctx => c.recorre({ lista: porLeer, lee: u => leePagina(ctx, u), red: 'Facebook' }), 'facebook del nicho');
  if (!r) return;
  const ahora = new Date().toISOString(), hechas = r.leidas.map(({ c: m, l }) => aCuenta(l, m, ahora));
  const salida = c.junta(antes, { nuevas: [...hechas.map(h => h.cuenta), ...r.vacias], items: hechas.flatMap(h => h.reels), errores: r.errores }, solo && !lista.some(x => x.u === solo) ? [...lista, porLeer[0]] : lista, 'reels');
  if (!VER) fs.writeFileSync(F_SAL, JSON.stringify(salida, null, 1) + '\n');
  console.log('facebook del nicho' + (VER ? ' (sin guardar)' : '') + ': ' + r.leidas.length + ' páginas leídas de ' + porLeer.length);
  for (const x of salida.cuentas.filter(y => r.leidas.some(z => z.c.u === y.u))) console.log('  ' + String(x.u).padEnd(30) + ' ' + String(x.nombre).slice(0, 28).padEnd(29) + ' seguidores ' + String(x.seguidores ?? 'sin dato').padStart(9) + ' · normal ' + String(x.normal ?? 'sin dato').padStart(9) + ' · reels ' + x.reels);
  for (const e of [...r.errores, ...c.avisosDeLista(lista, 'rivales/paginas-facebook.txt'), c.avisoDeCaidas(salida.cuentas)].filter(Boolean)) console.log('  ! ' + e);
}

module.exports = { deTexto, aCuenta, aLeida, direccion };
if (require.main === module) principal().catch(e => { console.error('facebook del nicho: ' + (e.message || e)); process.exitCode = 1; });
