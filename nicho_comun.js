// Lo que comparten los lectores de cuentas ajenas (nicho_facebook.js, nicho_tiktok.js) y la tabla de posiciones (posiciones.js).
// Pruebas: node --test pruebas/posiciones.cjs
const fs = require('fs');
const nicho = require('./nicho.js');

// «7,7 mil» → 7700 · «1,2 mill.» → 1200000 · «7.7K» → 7700 · «12,345» → 12345 · «983» → 983 · sin número → null
// Con unidad (mil, mill., K, M, B) la coma o el punto es decimal; sin unidad, seguido de 3 cifras es separador de miles.
function aNumero(texto) {
  const m = String(texto ?? '').match(/(\d+(?:[.,]\d+)*)\s*(mill|mil|[kmb](?![a-záéíóúñ]))?/i);
  if (!m) return null;
  const unidad = (m[2] || '').toLowerCase(), veces = { mil: 1e3, k: 1e3, mill: 1e6, m: 1e6, b: 1e9 }[unidad];
  if (veces) return Math.round(parseFloat(m[1].replace(',', '.')) * veces);
  if (/^\d{1,3}([.,]\d{3})+$/.test(m[1])) return Number(m[1].replace(/[.,]/g, ''));
  return Math.round(parseFloat(m[1].replace(',', '.')));
}

const mediana = l => { const s = (l || []).filter(x => x != null).sort((a, b) => a - b); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// «Lo normal» de una cuenta: la mediana de las vistas de sus últimos videos. Con menos de 5 no se puede saber.
const MIN_VIDEOS = 5;
const normal = vistas => { const s = (vistas || []).filter(x => x != null); return s.length >= MIN_VIDEOS ? mediana(s) : null; };

const unRenglon = t => String(t ?? '').replace(/\s+/g, ' ').trim();
const limpio = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

// ¿El nombre de la cuenta encontrada es el del canal que se buscaba? Iguales, o uno dentro del otro si el corto tiene 5 letras o más.
function parecido(a, b) {
  const x = limpio(a), y = limpio(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [corto, largo] = x.length <= y.length ? [x, y] : [y, x];
  return corto.length >= 5 && largo.includes(corto);
}

// Una lista de cuentas: un renglón por cuenta, «usuario   # [en] [yo] [revisar] nota».
// [en] cuenta en inglés (no entra al lugar) · [yo] la cuenta propia · [revisar] encontrada sola y sin confirmar a ojo (no entra al lugar)
// El usuario puede ir solo, con @ o como la dirección de su perfil (tiktok.com/@x, facebook.com/x/, facebook.com/profile.php?id=1, instagram.com/x).
// La lista trae además, sin que estorben al recorrerla: «saltados» (los renglones que no se entendieron, con su número) y «falta» (no se pudo leer el archivo).
const EN_DIRECCION = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:tiktok\.com\/@|facebook\.com\/profile\.php\?id=|facebook\.com\/|instagram\.com\/)([A-Za-z0-9._-]{1,60})(?:[\/?&].*)?$/i;
function leeLista(archivo) {
  const salida = [], saltados = [];
  let texto = '', falta = false; try { texto = fs.readFileSync(archivo, 'utf8'); } catch { falta = true; }
  texto.split(/\r?\n/).forEach((renglon, i) => {
    const corte = renglon.indexOf('#'), cuerpo = (corte < 0 ? renglon : renglon.slice(0, corte)).trim(), nota = corte < 0 ? '' : renglon.slice(corte + 1);
    if (!cuerpo) return;
    const m = cuerpo.match(/^@?([A-Za-z0-9._-]{1,60})$/) || cuerpo.match(EN_DIRECCION);
    if (!m) return void saltados.push({ renglon: i + 1, texto: cuerpo.slice(0, 60) });
    salida.push({ u: m[1], idioma: /\[en\]/i.test(nota) ? 'en' : 'es', yo: /\[yo\]/i.test(nota), revisar: /\[revisar\]/i.test(nota), nota: nota.replace(/\[(en|yo|revisar)\]/gi, '').replace(/\s+/g, ' ').trim() });
  });
  Object.defineProperty(salida, 'saltados', { value: saltados }); Object.defineProperty(salida, 'falta', { value: falta });
  return salida;
}

// ¿Se puede trabajar con esta lista? Si no se pudo leer o está vacía, no: guardar con ella borraría las cuentas ya medidas.
const listaUsable = (lista, nombre) => (lista.falta ? 'la lista ' + nombre + ' no se pudo leer; no se guarda nada' : !lista.length ? 'la lista ' + nombre + ' está vacía; no se guarda nada' : null);
const avisosDeLista = (lista, nombre) => ((lista && lista.saltados) || []).map(s => 'renglón ' + s.renglon + ' de ' + nombre + ' no se entendió y esa cuenta no se mide: «' + s.texto + '»');

// Junta la lectura nueva con la anterior: una cuenta que llegó vacía (la red frenó o cambió su página) conserva su lectura anterior.
// La que no salió queda como estaba, con la fecha del intento, el motivo y cuántas corridas seguidas lleva así («fallas»).
// La que salió a medias (sin lo normal) conserva lo normal que ya tenía, con su fecha, para que no se borre lo medido.
// «conservan» son las cuentas cuyos videos guardados hay que dejar como estaban. «campo» es donde la cuenta lleva cuántos videos se le vieron.
function mezcla(antes, nuevas, clave = 'u', campo = null) {
  const todas = new Map(((antes && antes.cuentas) || []).map(c => [c[clave], c])), conservan = new Set();
  for (const n of nuevas) {
    const a = todas.get(n[clave]);
    if (!a) { todas.set(n[clave], n.error ? { ...n, fallas: 1 } : n); continue; }
    if (n.error || (n.seguidores == null && n.normal == null)) {
      todas.set(n[clave], { ...a, ...(n.intento ? { intento: n.intento } : {}), error: n.error || 'llegó sin seguidores ni lo normal', fallas: (a.fallas || 0) + 1 });
      conservan.add(n[clave]); continue;
    }
    const s = { ...n, seguidores: n.seguidores ?? a.seguidores ?? null };
    if (n.normal == null && a.normal != null) {
      s.normal = a.normal; s.leido_vistas = a.leido_vistas ?? a.leido ?? null; conservan.add(n[clave]);
      if (campo && typeof a[campo] === 'number') s[campo] = a[campo];
    }
    todas.set(n[clave], s);
  }
  return { cuentas: [...todas.values()], conservan };
}
const une = (antes, nuevas, clave = 'u') => mezcla(antes, nuevas, clave).cuentas;

// En qué orden leer: primero las que nunca se han leído y al final las que se leyeron o se intentaron hace menos
// (así una cuenta borrada o renombrada no se queda siempre al principio, frenando la corrida).
function ordenDeLectura(lista, cuentasAntes) {
  const toque = new Map((cuentasAntes || []).map(x => [x.u, [x.leido, x.intento].filter(Boolean).sort().pop() || '']));
  return [...lista].sort((a, b) => (toque.get(a.u) || '').localeCompare(toque.get(b.u) || ''));
}
const CAIDAS = 3;
function avisoDeCaidas(cuentas) {
  const caidas = (cuentas || []).filter(x => (x.fallas || 0) >= CAIDAS).map(x => x.u);
  return caidas.length ? 'Llevan ' + CAIDAS + ' corridas o más sin salir (puede que se hayan borrado o cambiado de nombre): ' + caidas.join(', ') + '.' : null;
}

// Los nombres de usuario que se prueban para hallar la cuenta de un canal de YouTube en otra red, en orden:
// los que ya se conocen (por ejemplo su usuario de Instagram), su @ de YouTube y su nombre sin espacios ni acentos.
function candidatos(customUrl, titulo, extra = []) {
  const lista = [...extra, String(customUrl || '').replace(/^@/, ''), limpio(titulo)].map(x => String(x || '').toLowerCase().trim());
  return [...new Set(lista)].filter(x => x.length >= 3 && x.length <= 50 && /^[a-z0-9._-]+$/.test(x));
}

const leeJ = (archivo, siFalta) => { try { return JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch { return siFalta; } };

// Una llave: de las variables de la corrida (la nube) o del .env de los videos (la compu). Nunca se imprime.
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
function llave(nombre) {
  let local = ''; try { local = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
  return (process.env[nombre] || (local.match(new RegExp('^' + nombre + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
}

// Los canales rivales de YouTube (las cuatro listas de rivales/), con su nombre y su @: primero los de español.
async function canalesRivales(aqui) {
  const path = require('path'), yt = llave('YOUTUBE_API_KEY');
  if (!yt) throw new Error('falta la llave de YouTube');
  const idioma = new Map(), listas = nicho.leeNicho(path.join(aqui, 'rivales'));   // sin los canales fuera del nicho ni los que faltan de revisar
  for (const [f, i] of [['canales.txt', 'es'], ['canales-descubiertos.txt', 'es'], ['canales-ingles.txt', 'en'], ['canales-descubiertos-ingles.txt', 'en']]) {
    let texto = ''; try { texto = fs.readFileSync(path.join(aqui, 'rivales', f), 'utf8'); } catch {}
    for (const renglon of texto.split(/\r?\n/)) { const m = renglon.match(/^\s*(UC[\w-]{22})/); if (m && !idioma.has(m[1]) && nicho.seVigila(m[1], listas)) idioma.set(m[1], i); }
  }
  const ids = [...idioma.keys()], salida = [];
  for (let i = 0; i < ids.length; i += 50) {
    const r = await fetch('https://www.googleapis.com/youtube/v3/channels?' + new URLSearchParams({ part: 'snippet', id: ids.slice(i, i + 50).join(','), maxResults: '50' }), { headers: { 'X-Goog-Api-Key': yt }, signal: AbortSignal.timeout(30000) });
    const j = await r.json();
    if (j.error) throw new Error('YouTube: ' + String(j.error.message || 'error').slice(0, 120));
    for (const c of j.items || []) salida.push({ id: c.id, titulo: c.snippet.title, customUrl: c.snippet.customUrl || '', idioma: idioma.get(c.id) });
  }
  return salida.sort((a, b) => (a.idioma === 'es' ? 0 : 1) - (b.idioma === 'es' ? 0 : 1) || ids.indexOf(a.id) - ids.indexOf(b.id));
}

// ¿Sigue valiendo lo normal de una cuenta? Si sus vistas se leyeron hace más de 14 días, ya no (sin dato).
function normalVigente(cuenta, ahoraMs, dias = 14) {
  if (!cuenta || cuenta.normal == null) return null;
  if (cuenta.leido_vistas && ahoraMs - Date.parse(cuenta.leido_vistas) > dias * 864e5) return null;
  return cuenta.normal;
}

// Junta una lectura con lo anterior: pone a cada cuenta las marcas de la lista (idioma, [yo], [revisar]), quita las que ya no
// están en la lista, y conserva los videos de las cuentas que esta vez no se pudieron leer. «campo» es 'reels' o 'videos'.
function junta(antes, lectura, lista, campo) {
  const enLista = new Map(lista.map(c => [c.u, c])), leidas = new Set(lectura.nuevas.map(n => n.u)), m0 = mezcla(antes, lectura.nuevas, 'u', campo);
  const cuentas = m0.cuentas.filter(c => enLista.has(c.u)).map(c => {
    const m = enLista.get(c.u), s = { ...c, idioma: m.idioma || 'es' }; delete s.yo; delete s.revisar;
    if (m.yo) s.yo = true; if (m.revisar) s.revisar = true; return s;
  });
  const items = [...((antes && antes[campo]) || []).filter(x => enLista.has(x.cuenta) && (!leidas.has(x.cuenta) || m0.conservan.has(x.cuenta))), ...(lectura.items || []).filter(x => !m0.conservan.has(x.cuenta))].sort((a, b) => (b.veces ?? 0) - (a.veces ?? 0));
  return { leido: new Date().toISOString(), cuentas, [campo]: items, errores: lectura.errores || [] };
}

// Los topes de lectura de páginas ajenas: despacio y poco, como una persona.
const PAUSA_MS = 3500, MAX_PAGINAS = 40, ESPERA_MS = 8000, VACIAS_SEGUIDAS = 3;
const pausa = ms => new Promise(r => setTimeout(r, ms));
const uno = x => Math.round(x * 10) / 10;

// Lee una lista de cuentas, una por una. lee(u) contesta {frenado} | {error} | {existe: false} | {existe: true, ...}.
// Para en seco si la red frena (pide entrar o enseña un aviso de robot) o si salen 3 páginas vacías seguidas; entrega lo leído.
async function recorre({ lista, lee, maximo = MAX_PAGINAS, pausaMs = PAUSA_MS, red, ahora = () => new Date().toISOString() }) {
  const leidas = [], vacias = [], errores = [];
  let seguidas = 0;
  for (const [i, c] of lista.slice(0, maximo).entries()) {
    if (i && pausaMs) await pausa(pausaMs);
    const l = await lee(c.u);
    if (l.frenado) { errores.push('FRENADO: ' + red + ' pidió entrar o enseñó un aviso al leer ' + c.u + '; se guarda lo leído'); return { leidas, vacias, errores }; }
    if (l.error || !l.existe) {
      const error = l.error || 'la página no salió';
      errores.push(c.u + ': ' + error); vacias.push({ u: c.u, nombre: c.u, error, intento: ahora() });
      if (++seguidas >= VACIAS_SEGUIDAS) { errores.push('FRENADO: ' + VACIAS_SEGUIDAS + ' páginas seguidas sin nada en ' + red + '; se guarda lo leído'); return { leidas, vacias, errores }; }
      continue;
    }
    seguidas = 0; leidas.push({ c, l });
  }
  if (lista.length > maximo) errores.unshift('quedaron ' + (lista.length - maximo) + ' cuentas para la siguiente corrida (máximo ' + maximo + ' por corrida)');
  return { leidas, vacias, errores };
}

// Busca en otra red la cuenta de cada canal rival de YouTube, probando sus candidatos (ver candidatos()).
// memoria recuerda qué se probó de cada canal, para seguir en otra corrida. La cuenta hallada cuyo nombre no se parece
// al del canal, o que no tiene videos a la vista, sale con revisar: true (hay que confirmarla a ojo).
// Después de una dudosa se siguen probando los demás nombres (la buena puede ser el siguiente). Un canal al que no se le halló
// cuenta se vuelve a buscar pasados 30 días (pudo abrirla después). Tres errores seguidos paran la búsqueda.
const DIAS_REBUSCAR = 30, ERRORES_SEGUIDOS = 3;
async function descubreCuentas({ canales, lee, enLista, memoria, extraDe, maximo = MAX_PAGINAS, pausaMs = PAUSA_MS, minimo = 3, ahoraMs = Date.now() }) {
  const halladas = [], errores = [], hoy = new Date(ahoraMs).toISOString();
  let paginas = 0, alto = false, malas = 0;
  for (const c of canales) {
    if (alto) break;
    const m = memoria[c.id] || (memoria[c.id] = { titulo: c.titulo, probados: [], hallada: null });
    if (m.listo && !m.hallada) {
      if (!m.visto) m.visto = hoy;
      else if (ahoraMs - Date.parse(m.visto) > DIAS_REBUSCAR * 864e5) { m.listo = false; m.probados = (m.dudosa ? [m.dudosa] : []); }
    }
    if (m.listo) continue;
    const cand = candidatos(c.customUrl, c.titulo, extraDe(c)).filter(u => u.length >= minimo);
    for (const u of cand) {
      if (m.probados.includes(u)) continue;
      if (enLista.has(u)) { m.hallada = u; break; }
      if (paginas >= maximo) { alto = true; break; }
      if (paginas++ && pausaMs) await pausa(pausaMs);
      const l = await lee(u);
      if (l.frenado) { errores.push('FRENADO: la red pidió entrar o enseñó un aviso; se sigue en otra corrida'); alto = true; break; }
      if (l.error) {
        errores.push(u + ': ' + l.error);
        if (++malas >= ERRORES_SEGUIDOS) { errores.push('FRENADO: ' + ERRORES_SEGUIDOS + ' errores seguidos al buscar cuentas; se sigue en otra corrida'); alto = true; break; }
        continue;
      }
      malas = 0; m.probados.push(u);
      if (!l.existe) continue;
      const dudosa = !parecido(l.nombre, c.titulo) || !l.n;
      halladas.push({ u, idioma: c.idioma, revisar: dudosa, titulo: unRenglon(c.titulo), nombre: l.nombre == null ? null : unRenglon(l.nombre), seguidores: l.seguidores ?? null, n: l.n ?? 0 });
      enLista.add(u);
      if (dudosa) { m.dudosa = u; continue; }
      m.hallada = u; break;
    }
    if (m.hallada || (!alto && cand.every(u => m.probados.includes(u)))) { m.listo = true; m.visto = hoy; }
  }
  return { halladas, paginas, faltan: canales.filter(c => !(memoria[c.id] || {}).listo).length, errores };
}

// El navegador de los videos (Playwright de films/), sin sesión. Solo está en la compu.
const PLAYWRIGHT = 'C:/Users/ev3re/Documents/VideoHub/films/node_modules/playwright';
async function conNavegador(tarea, quien) {
  let chromium; try { ({ chromium } = require(PLAYWRIGHT)); } catch { console.log(quien + ': aquí no está el navegador de los videos; esto solo corre en la compu'); return null; }
  const navegador = await chromium.launch();
  try { return await tarea(await navegador.newContext({ locale: 'es-MX', viewport: { width: 1280, height: 900 } })); } finally { await navegador.close(); }
}

// Guarda lo que una red ya buscó (qué nombres probó de cada canal) sin tocar lo de las otras redes: vuelve a leer el archivo antes.
function guardaBuscados(archivo, red, memoria) {
  fs.writeFileSync(archivo, JSON.stringify({ ...leeJ(archivo, {}), [red]: memoria }, null, 1) + '\n');
}

function agregaALista(archivo, cabeza, renglones) {
  if (!renglones.length) return;
  let texto; try { texto = fs.readFileSync(archivo, 'utf8'); } catch { texto = cabeza; }
  fs.writeFileSync(archivo, texto.replace(/\n*$/, '\n') + renglones.join('\n') + '\n');
}

module.exports = { aNumero, mediana, normal, normalVigente, limpio, unRenglon, parecido, leeLista, listaUsable, avisosDeLista, une, mezcla, ordenDeLectura, avisoDeCaidas, junta, candidatos, leeJ, llave, canalesRivales, recorre, descubreCuentas, conNavegador, agregaALista, guardaBuscados, pausa, uno, MIN_VIDEOS, PAUSA_MS, MAX_PAGINAS, ESPERA_MS, VACIAS_SEGUIDAS };
