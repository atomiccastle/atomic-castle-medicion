#!/usr/bin/env node
// TikTok del nicho: las cuentas de otros canales del nicho, con sus seguidores, sus me gusta y las vistas de sus
// últimos videos. Hermano de nicho_instagram.js y nicho_facebook.js.
//
// TikTok no tiene entrada oficial para leer cuentas ajenas. Se lee, sin sesión y con el navegador de los videos, el
// recuadro público que TikTok da para poner un perfil en otra página: https://www.tiktok.com/embed/@<cuenta>
// Trae los seguidores, los me gusta y los últimos 12 videos con sus vistas (los fijados van primero).
// La página normal del perfil (tiktok.com/@cuenta) NO enseña los videos sin sesión, y no se fuerza.
// Solo lee. Si TikTok pide entrar o enseña un aviso, para, guarda lo que leyó y lo dice (FRENADO).
//
//   node nicho_tiktok.js                    mide las cuentas de rivales/cuentas-tiktok.txt (máximo 40 por corrida)
//   node nicho_tiktok.js --solo <u>         mide una sola
//   node nicho_tiktok.js --ver              mide y enseña, sin guardar
//   node nicho_tiktok.js --descubrir        busca la cuenta de cada canal rival de YouTube; la que exista entra a la lista
//   node nicho_tiktok.js --faltan           dice qué cuentas siguen sin «lo normal» (o ya tiene más de 14 días)
//   node nicho_tiktok.js --guardar <a.json> plan B para las que --faltan: guarda lecturas hechas en el Chrome del usuario con
//                                           scripts/navegador/tiktok_vistas.js del skill crecimiento-canal (hasta 35 videos
//                                           por cuenta); una lista, cada una con «u» (el usuario de la cuenta que se abrió)
//
// «Lo normal» de una cuenta es la mediana de las vistas de sus últimos 30 videos, sin los fijados y solo de los que se
// vieron cuando ya tenían 3 días o más (antes todavía están juntando vistas); con menos de 5, sin dato. Los videos se van
// guardando de una corrida a otra, así que una cuenta que publica varios al día junta su normal en unos días. Una cuenta
// que publica más de 4 al día nunca enseña un video de 3 días en el recuadro: queda sin dato hasta leerla en Chrome.
// Si lo normal se sacó hace más de 14 días, la tabla de posiciones ya no lo usa.
// Escribe datos/nicho_tiktok.json. Pruebas: node --test pruebas/posiciones.cjs
const fs = require('fs');
const path = require('path');
const c = require('./nicho_comun.js');

const AQUI = __dirname, F_LISTA = path.join(AQUI, 'rivales', 'cuentas-tiktok.txt'), F_SAL = path.join(AQUI, 'datos', 'nicho_tiktok.json');
const F_BUSCADOS = path.join(AQUI, 'datos', 'nicho_buscados.json'), F_INSTAGRAM = path.join(AQUI, 'datos', 'nicho_instagram.json');
const ULTIMOS = 30, DIAS_VIGENTE = 14, DIAS_MADURO = 3;
const usuario = t => String(t || '').trim().replace(/^@/, '').toLowerCase();

// El número de un video de TikTok lleva escrita su fecha (los segundos desde 1970, en sus primeras cifras)
function fechaDeId(id) {
  if (!/^\d{17,20}$/.test(String(id))) return null;
  const ms = Number(BigInt(id) >> 32n) * 1000;
  return ms > Date.parse('2016-01-01') && ms < Date.parse('2100-01-01') ? new Date(ms).toISOString() : null;
}

// De los datos que el recuadro público trae escritos (el bloque __FRONTITY_CONNECT_STATE__ de /embed/@cuenta).
// Los fijados van primero y fuera de orden: un video es fijado si después de él viene uno más nuevo.
function deEmbed(estado) {
  const datos = ((estado || {}).source || {}).data || {}, d = datos[Object.keys(datos).find(k => k.startsWith('/embed/@'))] || {}, info = d.userInfo;
  if (d.isError || !info || info.nickname == null) return { existe: false };
  const n = x => (typeof x === 'number' && isFinite(x) ? x : typeof x === 'string' && /^\d{1,15}$/.test(x.trim()) ? Number(x.trim()) : null);
  const lista = (d.videoList || []).filter(v => v && v.id && !v.privateItem).map(v => ({ id: String(v.id), titulo: c.unRenglon(v.desc).slice(0, 120), vistas: n(v.playCount) }));
  const ms = lista.map(v => { const f = fechaDeId(v.id); return f ? Date.parse(f) : null; });
  return { existe: true, u: usuario(info.uniqueId), nombre: c.unRenglon(info.nickname), seguidores: n(info.followerCount), me_gusta: n(info.heartCount),
    videos: lista.map((v, i) => ({ ...v, fijado: ms[i] != null && ms.slice(i + 1).some(x => x != null && x > ms[i]) })) };
}

// Una lectura con videos pero sin las vistas de ninguno no sirve (TikTok cambió algo): es un error, no una lectura.
const revisada = (l, u) => (l && l.existe && (l.videos || []).length && l.videos.every(v => v.vistas == null) ? { u, error: 'los videos vinieron sin vistas' } : l);

// La lectura corta de Chrome (scripts/navegador/tiktok_vistas.js del skill): los videos vienen en listas separadas por comas,
// porque la extensión de Chrome corta cada texto a 1,000 letras. Se pasa a la forma larga; una lectura larga se deja igual.
function deCorto(lectura) {
  if (lectura.videos || lectura.ids == null) return lectura;
  const lista = k => String(lectura[k] ?? '').split(','), ids = lista('ids').filter(Boolean), vistas = lista('vistas'), fijados = lista('fijados');
  const { ids: _i, vistas: _v, fijados: _f, titulos, ...resto } = lectura;
  return { ...resto, videos: ids.map((id, i) => ({ id, vistas: vistas[i] === '' || vistas[i] == null ? null : Number(vistas[i]), fijado: fijados[i] === '1', titulo: (titulos || {})[id] || null })) };
}

// Los videos de una lectura (del recuadro o de Chrome), sin los fijados, en la forma en que se guardan. «visto» es cuándo se leyeron sus vistas.
const videosDe = (lectura, u, hoy) => (lectura.videos || []).filter(v => v && v.id && !v.fijado)
  .map(v => ({ cuenta: u, id: String(v.id), titulo: String(v.titulo || '').slice(0, 120), publicado: fechaDeId(v.id), vistas: v.vistas ?? null, visto: hoy }));

// Junta los videos ya guardados de una cuenta con los de una lectura nueva: del mismo video se queda la lectura nueva
// (si trae vistas); quedan los más nuevos primero y, como mucho, los últimos 30.
function mezclaVideos(guardados, nuevos, maximo = ULTIMOS) {
  const porId = new Map((guardados || []).map(v => [String(v.id), v]));
  for (const n of nuevos || []) {
    const a = porId.get(String(n.id));
    porId.set(String(n.id), !a ? n : n.vistas == null ? { ...a, titulo: a.titulo || n.titulo } : { ...a, ...n, titulo: n.titulo || a.titulo });
  }
  const ms = v => { const f = fechaDeId(v.id); return f ? Date.parse(f) : Infinity; };
  return [...porId.values()].sort((a, b) => (ms(b) > ms(a)) - (ms(b) < ms(a))).slice(0, maximo);
}

// ¿Las vistas de este video se leyeron cuando ya tenía 3 días o más? (Un video sin fecha en su número se da por bueno.)
const maduro = v => { const p = fechaDeId(v.id); return !p || (!!v.visto && Date.parse(v.visto) - Date.parse(p) >= DIAS_MADURO * 864e5); };

// Lo normal de una cuenta, de sus videos guardados (los más nuevos primero): sin fijados y solo los maduros.
const normalDeVideos = videos => c.normal((videos || []).filter(v => !v.fijado && maduro(v)).slice(0, ULTIMOS).map(v => v.vistas));

const conVeces = (videos, n) => videos.map(v => ({ ...v, veces: n && v.vistas != null ? c.uno(v.vistas / n) : (v.veces ?? null) }));

// Una sola lectura → lo normal de la cuenta y sus videos con «veces» (cuántas veces lo normal sacó cada uno)
function deLectura(cruda, hoy) {
  const lectura = deCorto(cruda), u = usuario(lectura.u || lectura.cuenta), videos = mezclaVideos([], videosDe(lectura, u, hoy)), n = normalDeVideos(videos);
  return { cuenta: { u, nombre: lectura.nombre || null, seguidores: lectura.seguidores ?? null, me_gusta: lectura.me_gusta ?? null, normal: n, leido_vistas: hoy }, videos: conVeces(videos, n) };
}

// Pone varias lecturas sobre lo ya guardado. De cada cuenta leída: seguidores y me gusta nuevos (si vinieron), sus videos
// juntados con los que ya tenía, y lo normal vuelto a sacar. Una lectura sin videos, o con la que todavía no alcanza para
// lo normal, no borra lo normal que la cuenta ya tenía. Las cuentas que no se leyeron quedan como estaban.
function conLecturas(antes, lecturas, hoy) {
  const cuentas = ((antes && antes.cuentas) || []).map(x => ({ ...x })), sin_lista = [];
  let videos = [...((antes && antes.videos) || [])];
  for (const cruda of lecturas) {
    const lectura = deCorto(cruda), u = usuario(lectura.u || lectura.cuenta), mia = cuentas.find(x => x.u === u);
    if (!mia) { sin_lista.push(u); continue; }
    for (const k of ['seguidores', 'me_gusta']) if (lectura[k] != null) mia[k] = lectura[k];
    if (lectura.nombre) mia.nombre = lectura.nombre;
    const nuevos = videosDe(lectura, u, hoy);
    if (!nuevos.length) continue;
    const suyos = mezclaVideos(videos.filter(v => v.cuenta === u), nuevos), n = normalDeVideos(suyos);
    // la fecha de lo normal solo se renueva si esta lectura trajo vistas (si no, lo normal sigue siendo el de antes y se hará viejo)
    if (n != null && nuevos.some(v => v.vistas != null)) { mia.normal = n; mia.leido_vistas = hoy; }
    videos = [...videos.filter(v => v.cuenta !== u), ...conVeces(suyos, n ?? mia.normal)];
  }
  return { cuentas, videos: videos.sort((a, b) => (b.veces ?? 0) - (a.veces ?? 0)), sin_lista };
}

// Anota en las cuentas las que esta vez no salieron (fecha del intento, motivo y cuántas corridas seguidas van) y limpia las que sí.
function conIntentos(cuentas, vacias, leidas) {
  for (const v of vacias || []) { const x = cuentas.find(y => y.u === v.u); if (x) { x.intento = v.intento; x.error = v.error; x.fallas = (x.fallas || 0) + 1; } }
  for (const u of leidas || []) { const x = cuentas.find(y => y.u === u); if (x) { delete x.intento; delete x.error; delete x.fallas; } }
  return cuentas;
}

async function leePagina(ctx, u) {
  const p = await ctx.newPage();
  try {
    await p.goto('https://www.tiktok.com/embed/@' + encodeURIComponent(u), { waitUntil: 'domcontentloaded', timeout: 45000 });
    await p.waitForSelector('#__FRONTITY_CONNECT_STATE__', { state: 'attached', timeout: c.ESPERA_MS }).catch(() => {});
    const d = await p.evaluate(() => {
      const e = document.getElementById('__FRONTITY_CONNECT_STATE__');
      let estado = null; try { estado = JSON.parse(e.textContent); } catch {}
      return { final: location.href, estado: estado && { source: { data: (estado.source || {}).data } }, aviso: /captcha|verify to continue|verifica para continuar/i.test(((document.body || {}).innerText || '').slice(0, 3000)) };
    });
    if (/\/login/.test(d.final) || (d.aviso && !d.estado)) return { u, frenado: true };
    if (!d.estado) return { u, error: 'la página no trajo sus datos' };
    return revisada(deEmbed(d.estado), u);
  } catch (e) { return { u, error: String(e.message || e).split('\n')[0].slice(0, 120) }; } finally { await p.close(); }
}

const CABEZA = `# Cuentas de TikTok del nicho. Las mide nicho_tiktok.js sin sesión (seguidores, me gusta y las vistas de sus últimos videos).
# Una por línea: el usuario (sin @) y, después de #, una nota.
# Marcas en la nota: [en] en inglés (no entra al lugar) · [yo] la cuenta propia · [revisar] encontrada sola, falta confirmarla a ojo.
`;
const NOMBRE_LISTA = 'rivales/cuentas-tiktok.txt';
function lista() {
  const cruda = c.leeLista(F_LISTA), ls = cruda.map(x => ({ ...x, u: usuario(x.u) }));
  return Object.assign(ls, { falta: cruda.falta, saltados: cruda.saltados });
}
const vacia = m => ({ u: m.u, nombre: m.u, idioma: m.idioma, seguidores: null, me_gusta: null, normal: null, leido_vistas: null, leido: null });

async function descubre(ctx) {
  const canales = await c.canalesRivales(AQUI), buscados = c.leeJ(F_BUSCADOS, {}), ig = c.leeJ(F_INSTAGRAM, {}).cuentas || [];
  const r = await c.descubreCuentas({
    canales, enLista: new Set(lista().map(x => x.u)), memoria: buscados.tiktok || (buscados.tiktok = {}),
    extraDe: canal => ig.filter(x => c.parecido(x.nombre, canal.titulo)).map(x => x.u),
    lee: async u => { const l = await leePagina(ctx, u); return l.existe ? { ...l, n: l.videos.length } : l; },
  });
  const renglon = h => '«' + h.titulo + '» en YouTube · cuenta «' + (h.nombre || '?') + '» · ' + (h.seguidores ?? 'sin dato') + ' seguidores · ' + h.n + ' videos a la vista';
  c.agregaALista(F_LISTA, CABEZA, r.halladas.map(h => h.u.padEnd(30) + ' # ' + (h.idioma === 'en' ? '[en] ' : '') + (h.revisar ? '[revisar] ' : '') + renglon(h)));
  c.guardaBuscados(F_BUSCADOS, 'tiktok', buscados.tiktok);
  console.log('tiktok del nicho, buscar cuentas: ' + r.paginas + ' páginas abiertas, ' + r.halladas.length + ' halladas, faltan ' + r.faltan + ' canales por buscar');
  for (const h of r.halladas) console.log('  + ' + h.u.padEnd(28) + (h.revisar ? ' [revisar] ' : '           ') + renglon(h));
  for (const e of r.errores) console.log('  ! ' + e);
}

// Pone unas lecturas sobre lo guardado en datos/nicho_tiktok.json, con las marcas de la lista, y lo escribe.
function asienta(lecturas, { ls, errores, marcaLeido, escribe, vacias }) {
  const antes = c.leeJ(F_SAL, { cuentas: [], videos: [] }), ahora = new Date().toISOString(), enLista = new Set(ls.map(m => m.u));
  const sembrado = { ...antes, cuentas: [...(antes.cuentas || []), ...ls.filter(m => !(antes.cuentas || []).some(x => x.u === m.u)).map(vacia)] };
  const r = conLecturas(sembrado, lecturas, ahora);
  for (const x of r.cuentas) delete x.videos;   // «cuántos videos tiene» ya no se mide (el recuadro no lo trae)
  if (marcaLeido) for (const l of lecturas) { const x = r.cuentas.find(y => y.u === usuario(l.u || l.cuenta)); if (x) x.leido = ahora; }
  conIntentos(r.cuentas, vacias, marcaLeido ? lecturas.map(l => usuario(l.u || l.cuenta)) : []);
  const salida = c.junta({ cuentas: [], videos: [] }, { nuevas: r.cuentas, items: r.videos.filter(v => enLista.has(v.cuenta)), errores: errores ?? antes.errores ?? [] }, ls, 'videos');
  if (escribe) fs.writeFileSync(F_SAL, JSON.stringify(salida, null, 1) + '\n');
  return { salida, sin_lista: r.sin_lista };
}

const renglonDe = (x, aLaVista) => '  ' + String(x.u).padEnd(30) + ' ' + String(x.nombre).slice(0, 26).padEnd(27) + ' seguidores ' + String(x.seguidores ?? 'sin dato').padStart(9) + ' · videos a la vista ' + String(aLaVista).padStart(2) + ' · normal ' + String(x.normal ?? 'sin dato').padStart(9);

function guarda(archivo) {
  const ls = lista(), mala = c.listaUsable(ls, NOMBRE_LISTA);
  if (mala) return console.log('tiktok del nicho: ' + mala);
  const lecturas = [].concat(JSON.parse(fs.readFileSync(archivo, 'utf8'))), { salida, sin_lista } = asienta(lecturas, { ls, marcaLeido: false, escribe: true });
  console.log('tiktok del nicho: guardadas las vistas de ' + (lecturas.length - sin_lista.length) + ' cuentas' + (sin_lista.length ? ' · no están en la lista: ' + sin_lista.join(', ') : ''));
  for (const l of lecturas) { const x = salida.cuentas.find(y => y.u === usuario(l.u || l.cuenta)); if (x) console.log(renglonDe(x, (deCorto(l).videos || []).length)); }
}

function faltan() {
  const medidas = new Map((c.leeJ(F_SAL, { cuentas: [] }).cuentas || []).map(x => [x.u, x])), ahora = Date.now();
  console.log(JSON.stringify(lista().filter(m => !m.revisar && c.normalVigente(medidas.get(m.u), ahora, DIAS_VIGENTE) == null).map(m => m.u)));
}

async function principal() {
  const arg = process.argv.slice(2), VER = arg.includes('--ver'), solo = arg.includes('--solo') ? usuario(arg[arg.indexOf('--solo') + 1]) : null;
  if (arg.includes('--guardar')) return guarda(arg[arg.indexOf('--guardar') + 1]);
  if (arg.includes('--faltan')) return faltan();
  if (arg.includes('--descubrir')) return void await c.conNavegador(descubre, 'tiktok del nicho');
  const ls = lista(), mala = c.listaUsable(ls, NOMBRE_LISTA);
  if (mala) return console.log('tiktok del nicho: ' + mala + ' (node nicho_tiktok.js --descubrir la arma)');
  // primero las que llevan más tiempo sin leerse o sin intentarse (las nuevas, antes que todas)
  const porLeer = solo ? [ls.find(x => x.u === solo) || { u: solo, idioma: 'es', yo: false, revisar: false, nota: '' }] : c.ordenDeLectura(ls, c.leeJ(F_SAL, { cuentas: [] }).cuentas);
  const r = await c.conNavegador(ctx => c.recorre({ lista: porLeer, lee: u => leePagina(ctx, u), red: 'TikTok' }), 'tiktok del nicho');
  if (!r) return;
  const lecturas = r.leidas.map(({ c: m, l }) => ({ ...l, u: m.u }));
  const { salida } = asienta(lecturas, { ls: solo && !ls.some(x => x.u === solo) ? [...ls, porLeer[0]] : ls, errores: r.errores, marcaLeido: true, escribe: !VER, vacias: r.vacias });
  console.log('tiktok del nicho' + (VER ? ' (sin guardar)' : '') + ': ' + r.leidas.length + ' cuentas leídas de ' + porLeer.length);
  for (const l of lecturas) { const x = salida.cuentas.find(y => y.u === l.u); if (x) console.log(renglonDe(x, l.videos.length)); }
  for (const e of [...r.errores, ...c.avisosDeLista(ls, NOMBRE_LISTA), c.avisoDeCaidas(salida.cuentas)].filter(Boolean)) console.log('  ! ' + e);
}

module.exports = { deEmbed, fechaDeId, deCorto, deLectura, conLecturas, conIntentos, revisada, mezclaVideos, normalDeVideos };
if (require.main === module) principal().catch(e => { console.error('tiktok del nicho: ' + (e.message || e)); process.exitCode = 1; });
