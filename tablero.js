#!/usr/bin/env node
// Arma el tablero de las cuatro redes como UNA página cifrada, con los números que dejó medir.js.
// Corre en GitHub después de cada medición (sin Claude y sin la compu) y también en la compu.
//
//   node tablero.js              arma publicar/index.html (cifrado con TABLERO_CLAVE)
//   node tablero.js --abierto    además arma publicar/abierto.html SIN cifrar, solo para revisarlo en la compu
//                                (publicar/ no se sube a este repositorio; abierto.html nunca se publica)
//
// La contraseña sale de la variable TABLERO_CLAVE (en GitHub: Secrets) o del archivo de llaves de la compu.
// Los números van cifrados (AES-256-GCM, llave sacada de la contraseña con PBKDF2): quien abra la dirección
// sin la contraseña solo ve una caja para escribirla.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { PREGUNTAS: PREGUNTAS_FILTRO, EXTRAS: EXTRAS_FILTRO, resultadoFiltro, pegoA3Dias, aciertoFiltro, veredictoAntes } = require('./filtro.js');

const AQUI = __dirname, DATOS = path.join(AQUI, 'datos'), SALIDA = path.join(AQUI, 'publicar');
const REDES = ['facebook', 'instagram', 'tiktok', 'youtube'];
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');

const DIAS_POR_HORA = 7;          // cuántos días de puntos por hora se guardan por video (lo de antes, un punto por día)
const ITERACIONES = 600000;      // lo que recomienda OWASP para PBKDF2-SHA256: hace más lento adivinar la contraseña

// ───────── leer ─────────
const leeCsv = f => {
  if (!fs.existsSync(f)) return [];
  const [cab, ...filas] = fs.readFileSync(f, 'utf8').trim().split(/\r?\n/);
  const k = cab.split(',');
  return filas.filter(Boolean).map(l => { const c = l.split(','); return Object.fromEntries(k.map((x, i) => [x, c[i] ?? ''])); });
};
const num = x => (x === '' || x == null || isNaN(Number(x))) ? null : Number(x);
const ultima = JSON.parse(fs.readFileSync(path.join(DATOS, 'ultima.json'), 'utf8'));
const nombres = JSON.parse(fs.readFileSync(path.join(AQUI, 'nombres.json'), 'utf8')).videos;

// ───────── emparejar cada video entre las cuatro redes ─────────
const PALABRAS_VACIAS = new Set('esto pasa dentro tiene porque cuando solo para esta sobre detras secreto oculto verdad realmente explicado facil nunca debes puedes engañar enganar confiar tuyo tuya este esta estos estas como sabias'.split(' '));
const palabras = t => new Set((t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zñ0-9 ]/g, ' ')
  .split(/\s+/).filter(w => w.length >= 4 && !PALABRAS_VACIAS.has(w)).map(w => w.replace(/(es|s)$/, '')));
const parecido = (a, b) => { let n = 0; for (const w of palabras(a)) if (palabras(b).has(w)) n++; return n; };
const horas = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 36e5;

const grupos = [];      // {nombre, redes: {red: video}}
const usados = new Set();
for (const n of nombres) {
  const g = { nombre: n.nombre, redes: {} };
  for (const r of REDES) {
    const v = n[r] && ultima[r] && ultima[r].videos.find(x => String(x.id) === String(n[r]));
    if (v) { g.redes[r] = v; usados.add(r + ':' + v.id); }
  }
  if (Object.keys(g.redes).length) grupos.push(g);
}
// Los videos que no están en nombres.json: se juntan por palabras del título y cercanía de hora.
const sueltos = REDES.flatMap(r => (ultima[r] ? ultima[r].videos : []).filter(v => !usados.has(r + ':' + v.id)).map(v => ({ r, v })));
for (const { r, v } of sueltos.sort((a, b) => REDES.indexOf(a.r) - REDES.indexOf(b.r))) {
  let mejor = null, puntos = 0;
  for (const g of grupos) {
    if (g.redes[r] || !g.nuevo) continue;
    const otros = Object.values(g.redes);
    const p = Math.max(...otros.map(o => parecido(o.titulo, v.titulo) * 10 - horas(o.publicado, v.publicado)));
    const cerca = Math.min(...otros.map(o => horas(o.publicado, v.publicado)));
    if ((p >= 5 || cerca < 1.5) && cerca < 48 && (!mejor || p > puntos)) { mejor = g; puntos = p; }
  }
  if (mejor) mejor.redes[r] = v;
  else grupos.push({ nombre: (v.titulo || 'Video nuevo').replace(/[#].*$/, '').trim().slice(0, 42), redes: { [r]: v }, nuevo: true });
}

// ───────── historia ─────────
const ahoraMs = Date.parse(ultima.leido);
const porVideo = leeCsv(path.join(DATOS, 'por_video.csv'));
const historia = {};    // red:id → [[ms, vistas]]
for (const f of porVideo) {
  const v = num(f.vistas); if (v == null) continue;
  (historia[f.red + ':' + f.id] ||= []).push([Date.parse(f.fecha_utc), v]);
}
// Recorta: los últimos DIAS_POR_HORA días completos; lo de antes, el último punto de cada día.
const recorta = l => {
  l.sort((a, b) => a[0] - b[0]);
  const corte = ahoraMs - DIAS_POR_HORA * 864e5, dia = {};
  const viejos = l.filter(p => p[0] < corte); for (const p of viejos) dia[new Date(p[0]).toISOString().slice(0, 10)] = p;
  return [...Object.values(dia), ...l.filter(p => p[0] >= corte)];
};
// Cuánto subió desde hace `h` horas: contra el punto más cercano a esa hora (con al menos 40 minutos de distancia).
const subio = (serie, ahora, h) => {
  if (!serie || !serie.length || ahora == null) return null;
  const meta = ahoraMs - h * 36e5;
  let mejor = null;
  for (const p of serie) if (ahoraMs - p[0] >= 40 * 6e4 && (!mejor || Math.abs(p[0] - meta) < Math.abs(mejor[0] - meta))) mejor = p;
  if (!mejor || Math.abs(mejor[0] - meta) > Math.max(0.6, h * 0.35) * 36e5) return null;
  return { cambio: ahora - mejor[1], horas: (ahoraMs - mejor[0]) / 36e5 };
};

const videos = grupos.map(g => {
  const redes = {};
  for (const r of REDES) {
    const v = g.redes[r]; if (!v) { redes[r] = null; continue; }
    const s = historia[r + ':' + v.id] || [];
    // La portada: la que dio la red; en YouTube, si no vino, la de siempre por su id (no caduca)
    const portada = v.portada || (r === 'youtube' && v.id ? 'https://i.ytimg.com/vi/' + v.id + '/hqdefault.jpg' : null);
    redes[r] = { id: v.id, titulo: v.titulo, publicado: v.publicado, portada, vistas: v.vistas ?? null, me_gusta: v.me_gusta ?? null, comentarios: v.comentarios ?? null,
      compartidos: v.compartidos ?? null, guardados: v.guardados ?? null, personas: v.personas ?? null,
      hora: subio(s, v.vistas, 1), dia: subio(s, v.vistas, 24), serie: recorta(s.slice()) };
  }
  const pub = Object.values(g.redes).map(v => v.publicado).filter(Boolean).sort()[0] || null;
  return { nombre: g.nombre, publicado: pub, nuevo: !!g.nuevo, redes };
});

// Serie de cada red: lo de antes de la nube + cada hora de la nube.
const serie = [];
for (const f of leeCsv(path.join(DATOS, 'antes.csv'))) serie.push({ t: Date.parse(f.fecha_utc), antes: true, ...Object.fromEntries(REDES.map(r => [r, num(f[r + '_vistas'])])) });
for (const f of leeCsv(path.join(DATOS, 'historial.csv'))) serie.push({ t: Date.parse(f.fecha_utc), ...Object.fromEntries(REDES.map(r => [r, num(f[r + '_vistas'])])),
  seguidores: { facebook: num(f.facebook_seguidores), instagram: num(f.instagram_seguidores), tiktok: num(f.tiktok_seguidores), youtube: num(f.youtube_suscriptores) } });
serie.sort((a, b) => a.t - b.t);
// Los cambios («última hora», «24 horas») salen solo de las mediciones de la nube, todas hechas igual;
// las de antes (desde la compu) se ven en las gráficas pero no se usan para comparar.
const serieDe = (r, campo) => serie.filter(p => !p.antes).map(p => [p.t, campo ? (p.seguidores || {})[r] ?? null : p[r]]).filter(p => p[1] != null);

const redes = {};
for (const r of REDES) {
  const m = ultima[r];
  redes[r] = m ? { vistas: m.vistas, seguidores: m.seguidores, hora: subio(serieDe(r), m.vistas, 1), dia: subio(serieDe(r), m.vistas, 24),
    seg_dia: subio(serieDe(r, true), m.seguidores, 24), seg_hora: subio(serieDe(r, true), m.seguidores, 1) } : null;
}

// ───────── vistas de cada día (para «7 días» y «Todo») ─────────
// Días de la hora del Pacífico, como los cuentan Meta y YouTube. Cada red con su propia fuente, sin mezclar cosas distintas:
//   Facebook: Meta, vistas de todo lo de la página por día · Instagram: Meta, cuentas alcanzadas por día (no da vistas por día)
//   YouTube: YouTube Analytics (datos/por_dia_antes.csv) y, donde no hay, lo que subió entre dos mediciones de la nube
//   TikTok: lo que subió entre dos mediciones de la nube (su entrada oficial no da días)
const DIA0 = '2026-11-18';                                   // el primer video del canal de ahora
const fmtP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' });
const diaP = ms => fmtP.format(new Date(ms));
const sigDia = d => new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
const medianoche = d => { for (const h of [8, 7]) { const t = Date.parse(d + 'T0' + h + ':00:00Z'); if (diaP(t) === d && diaP(t - 1) !== d) return t; } return Date.parse(d + 'T08:00:00Z'); };
const hoyP = diaP(ahoraMs);
const dias = []; for (let d = DIA0; d <= hoyP; d = sigDia(d)) dias.push(d);
const nube = serie.filter(p => !p.antes);
const cerca = (r, t) => { let m = null; for (const p of nube) if (p[r] != null && Math.abs(p.t - t) <= 45 * 6e4 && (!m || Math.abs(p.t - t) < Math.abs(m.t - t))) m = p; return m; };
const deNube = (r, d) => {
  const a = cerca(r, medianoche(d)); if (!a) return null;
  if (d === hoyP) return ultima[r] ? { v: ultima[r].vistas - a[r], f: 'mediciones de la nube', parcial: true } : null;
  const b = cerca(r, medianoche(sigDia(d))); return b ? { v: b[r] - a[r], f: 'mediciones de la nube' } : null;
};
const antesDia = {};
for (const f of leeCsv(path.join(DATOS, 'por_dia_antes.csv'))) (antesDia[f.red] ||= {})[f.dia_pacifico] = { v: num(f.vistas), f: f.fuente };
const deMeta = (r, campo, fuente) => { const m = {}; for (const x of ((ultima[r] || {}).diario || [])) m[x.dia] = x[campo]; return d => m[d] == null ? null : { v: m[d], f: fuente, parcial: d === hoyP }; };
const fb = deMeta('facebook', 'vistas', 'Meta: vistas de la página'), ig = deMeta('instagram', 'alcance', 'Meta: cuentas alcanzadas');
const diario = {
  facebook: { tipo: 'vistas', nota: 'Vistas de toda la página por día (Meta)', dias: dias.map(d => ({ d, ...(fb(d) || { v: null }) })) },
  instagram: { tipo: 'alcance', nota: 'Cuentas alcanzadas por día: Instagram no da vistas por día', dias: dias.map(d => ({ d, ...(ig(d) || { v: null }) })) },
  youtube: { tipo: 'vistas', nota: 'Vistas por día (YouTube Analytics, y la nube donde aún no llega)', dias: dias.map(d => ({ d, ...((antesDia.youtube || {})[d] || deNube('youtube', d) || { v: null }) })) },
  tiktok: { tipo: 'vistas', nota: 'Vistas por día, desde que mide la nube (TikTok no da días)', dias: dias.map(d => ({ d, ...((antesDia.tiktok || {})[d] || deNube('tiktok', d) || { v: null }) })) },
};
for (const r of REDES) for (const x of diario[r].dias) if (x.v != null && x.v < 0) x.v = null;   // un video borrado podría dar negativo: mejor «sin dato»

// ───────── ficha de cada video: sus números en cada red ─────────
// «Veces lo normal» (outlier) ya no se calcula aquí: sale de la evaluación de más abajo, después de «A la misma edad».
const mediana = l => { const s = l.filter(x => x != null).sort((a, b) => a - b); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
for (const v of videos) {
  v.edad_h = v.publicado ? Math.round((ahoraMs - Date.parse(v.publicado)) / 36e5 * 10) / 10 : null;
  for (const r of REDES) {
    const x = v.redes[r]; if (!x) continue;
    const edadH = x.publicado ? (ahoraMs - Date.parse(x.publicado)) / 36e5 : null;
    const inter = (x.me_gusta || 0) + (x.comentarios || 0) + (x.compartidos || 0) + (x.guardados || 0);
    Object.assign(x, { outlier: null, normal: null, edad_h: edadH == null ? null : Math.round(edadH * 10) / 10,
      por_hora_prom: edadH > 0.5 ? Math.round(x.vistas / edadH) : null, interaccion_pct: x.vistas ? Math.round(inter / x.vistas * 1000) / 10 : null });
  }
}

// ───────── metas: el siguiente número redondo de seguidores y de vistas, y cuándo llegarías a este ritmo ─────────
// El ritmo sale de las mediciones de la nube de las últimas 72 horas, y solo si cubren 6 horas o más.
const HITOS_SEG = [100, 250, 500, 1e3, 2.5e3, 5e3, 1e4, 2.5e4, 5e4, 1e5, 2.5e5, 5e5, 1e6, 2.5e6, 5e6, 1e7];
const HITOS_VISTAS = [1e5, 2.5e5, 5e5, 1e6, 2.5e6, 5e6, 1e7, 1.5e7, 2e7, 2.5e7, 5e7, 1e8, 2.5e8, 5e8, 1e9, 2.5e9];
const ritmo = puntos => {
  const p = puntos.filter(x => x[0] >= ahoraMs - 72 * 36e5); if (p.length < 2) return null;
  const a = p[0], b = p[p.length - 1], h = (b[0] - a[0]) / 36e5; if (h < 6) return null;
  return { por_dia: (b[1] - a[1]) / h * 24, horas: h };
};
const meta = (actual, hitos, rit) => {
  const sig = hitos.find(h => h > actual); if (sig == null || actual == null) return null;
  const desde = [...hitos].reverse().find(h => h <= actual) || 0, faltan = sig - actual;
  const dias = rit && rit.por_dia > 0 ? faltan / rit.por_dia : null;
  return { meta: sig, desde, actual, faltan, por_dia: rit ? Math.round(rit.por_dia) : null, horas_medidas: rit ? Math.round(rit.horas) : null,
    llega: dias != null && dias < 3650 ? new Date(ahoraMs + dias * 864e5).toISOString() : null };
};
const serieTotal = serie.filter(p => !p.antes && REDES.every(r => p[r] != null)).map(p => [p.t, REDES.reduce((a, r) => a + p[r], 0)]);
const metas = { seguidores: {}, vistas: {}, total: null };
for (const r of REDES) {
  if (!ultima[r]) continue;
  metas.seguidores[r] = meta(ultima[r].seguidores, HITOS_SEG, ritmo(serieDe(r, true)));
  metas.vistas[r] = meta(ultima[r].vistas, HITOS_VISTAS, ritmo(serieDe(r)));
}
if (REDES.every(r => ultima[r])) metas.total = meta(REDES.reduce((a, r) => a + ultima[r].vistas, 0), HITOS_VISTAS, ritmo(serieTotal));

// ───────── logros: cuándo se cruzó un número redondo de seguidores o de vistas (para festejarlo en la página) ─────────
// Sale de las mediciones de la nube: entre dos mediciones seguidas, si el número pasó un hito, el logro es de la segunda.
const logros = [];
const cruces = (puntos, hitos, tipo, red) => {
  for (let i = 1; i < puntos.length; i++) {
    const [ta, a] = puntos[i - 1], [tb, b] = puntos[i];
    for (const h of hitos) if (a < h && b >= h) logros.push({ id: tipo + '-' + red + '-' + h, tipo, red, hito: h, cuando: new Date(tb).toISOString() });
  }
};
for (const r of REDES) { cruces(serieDe(r, true), HITOS_SEG, 'seguidores', r); cruces(serieDe(r), HITOS_VISTAS, 'vistas', r); }
cruces(serieTotal, HITOS_VISTAS, 'vistas', 'total');
// Si el número sube y baja alrededor del hito (999 → 1,000 → 999 → 1,000), el logro cuenta una sola vez: la primera.
{ const primero = new Map(); for (const l of logros) if (!primero.has(l.id) || l.cuando < primero.get(l.id).cuando) primero.set(l.id, l);
  logros.length = 0; logros.push(...primero.values()); }
logros.sort((a, b) => b.cuando.localeCompare(a.cuando));

// ───────── despegues: videos que en la última hora suben mucho más rápido que lo normal del canal en esa red ─────────
const UMBRAL_HORA = { facebook: 2000, instagram: 2000, tiktok: 1000, youtube: 300 };   // menos que esto por hora no se cuenta como despegue
const despegues = [];
for (const r of REDES) {
  const ph = v => v.redes[r] && v.redes[r].hora && v.redes[r].hora.horas > 0 ? v.redes[r].hora.cambio / v.redes[r].hora.horas : null;
  const normal = mediana(videos.map(ph));
  // rango: el lugar del video entre todos tus videos de esa red por vistas en la última hora (1 = el más rápido). Desde el
  // 2-dic-2026 la página y Ultron dicen esto en vez de «1597× lo normal»: con videos viejos casi quietos, la mediana por hora
  // es casi cero y cualquier video sale «mil veces» más rápido, que no dice nada.
  const orden = videos.map(ph).filter(x => x != null).sort((a, b) => b - a);
  // Para el velocímetro y la medalla de «Despegando ahora» (2-dic-2026):
  //  · pico: su mejor hora en esa red: las vistas por hora más altas en tramos de 2 a 4 horas (más cortos no: Meta pone al día
  //    sus números por tandas y un salto de una tanda parece una hora enorme),
  //    y pct: la última hora contra ese pico (100 = va a toda máquina; bajo = ya se está frenando).
  //  · el que sigue en el lugar y cuántas veces le saca (ventaja), para saber si va solo o peleado.
  const picoDe = id => {
    const s = (historia[r + ':' + id] || []).slice().sort((a, b) => a[0] - b[0]); let pico = 0;
    for (let i = 0, j = 0; i < s.length; i++) {
      while (j < i && (s[i][0] - s[j][0]) / 36e5 > 4) j++;
      for (let k = j; k < i; k++) { const h = (s[i][0] - s[k][0]) / 36e5; if (h >= 2 && h <= 4) pico = Math.max(pico, (s[i][1] - s[k][1]) / h); }
    }
    return pico;
  };
  const porLugar = videos.map(v => ({ v, x: ph(v) })).filter(o => o.x != null).sort((a, b) => b.x - a.x);
  for (const v of videos) {
    const x = ph(v); if (x == null || x < UMBRAL_HORA[r] || !normal || x < 3 * normal) continue;
    const k = porLugar.findIndex(o => o.v === v), sig = porLugar[k + 1], pico = Math.max(x, picoDe(v.redes[r].id));
    despegues.push({ video: v.nombre, red: r, por_hora: Math.round(x), veces: Math.round(x / normal * 10) / 10, rango: orden.indexOf(x) + 1, nivel: x >= 10 * normal ? 'despegando' : 'subiendo bien',
      pico: Math.round(pico), pct: Math.round(x / pico * 100), siguiente: sig ? sig.v.nombre : null, ventaja: sig && sig.x > 0 ? Math.round(x / sig.x * 10) / 10 : null,
      anterior: k > 0 ? porLugar[k - 1].v.nombre : null });
  }
}
despegues.sort((a, b) => b.por_hora - a.por_hora);

// ───────── rivales y virales (los mide rivales.js cada 2 horas) ─────────
let rivales = null, catalogo = null;
const bancoTodo = (() => { try { return JSON.parse(fs.readFileSync(path.join(AQUI, 'rivales', 'banco.json'), 'utf8')); } catch { return { temas: [] }; } })();
try {
  const rv = JSON.parse(fs.readFileSync(path.join(DATOS, 'rivales.json'), 'utf8'));
  rivales = { leido: rv.leido, canales: rv.canales.length, errores: rv.errores || [], temas: Object.fromEntries(bancoTodo.temas.map(b => [b.n, b.tema])),
    recientes: rv.recientes.filter((x, i) => i < 40 || x.tema != null), virales: rv.virales.slice(0, 30) };
  // Para «¿Ya está hecho?»: los últimos 30 Shorts de cada canal (nombre del canal aparte, para que pese menos)
  if (rv.catalogo) catalogo = { leido: rv.leido, canales: rv.canales.map(c => ({ n: c.nombre, i: c.idioma, s: c.subs, m: c.mediana })), videos: rv.catalogo };
  // Cómo crece cada rival: de la historia diaria (rivales.js guarda una fila por canal y por día desde el 27-nov-2026)
  try {
    const filas = fs.readFileSync(path.join(DATOS, 'historia_rivales.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.split(','))
      .map(([d, id, n, i, s, v, vids, m]) => ({ d, id, n, i, s: s === '' ? null : +s, v: +v || null, vids: +vids || null, m: m === '' ? null : +m }));
    const porCanal = {}; for (const f of filas) (porCanal[f.id] = porCanal[f.id] || []).push(f);
    const atras = (l, dias) => { const lim = diaP(Date.parse(l[l.length - 1].d + 'T12:00:00Z') - dias * 864e5); const x = l.filter(f => f.d <= lim); return x.length ? x[x.length - 1] : null; };
    rivales.crecimiento = { desde: filas.length ? filas.map(f => f.d).sort()[0] : null, canales: Object.values(porCanal).map(l => {
      l.sort((a, b) => a.d.localeCompare(b.d)); const u = l[l.length - 1], a7 = atras(l, 7), a30 = atras(l, 30), dif = (a, k) => a && u[k] != null && a[k] != null ? u[k] - a[k] : null;
      return { n: u.n, i: u.i, subs: u.s, m: u.m, dias: l.length, s7: dif(a7, 's'), s30: dif(a30, 's'), v7: dif(a7, 'v'), vids7: dif(a7, 'vids') };
    }).sort((a, b) => (b.s7 ?? -1) - (a.s7 ?? -1) || (b.subs || 0) - (a.subs || 0)) };
  } catch { /* todavía no hay historia */ }
} catch { /* todavía no hay rivales.json: la sección lo dice */ }
// Los canales que encontró solo el radar (descubre_canales.js), con por qué entraron
if (rivales) {
  rivales.descubiertos = [];
  for (const [f, idioma] of [['canales-descubiertos.txt', 'es'], ['canales-descubiertos-ingles.txt', 'en']]) {
    try { for (const l of fs.readFileSync(path.join(AQUI, 'rivales', f), 'utf8').split(/\r?\n/)) {
      const m = l.match(/^\s*(UC[\w-]{22})\s*#\s*([^(]*)\((\d{4}-\d{2}-\d{2}) · ([^)]*)\)/); if (m) rivales.descubiertos.push({ id: m[1], nombre: m[2].trim(), idioma, desde: m[3], por_que: m[4].trim() });
    } } catch { /* todavía no hay */ }
  }
}
// Instagram del nicho (nicho_instagram.js): los reels de otras cuentas y cuáles le ganaron a lo normal de su cuenta
let nichoInstagram = null;
try { const j = JSON.parse(fs.readFileSync(path.join(DATOS, 'nicho_instagram.json'), 'utf8')); nichoInstagram = { leido: j.leido, cuentas: j.cuentas, reels: j.reels.slice(0, 40), errores: j.errores || [] }; } catch {}
// Tu público de Instagram (publico_instagram.js, cada 6 horas): seguidores por edad, sexo, país y ciudad, quién sí interactúa y a qué hora están en línea
let publicoInstagram = null;
try { const j = JSON.parse(fs.readFileSync(path.join(DATOS, 'publico_instagram.json'), 'utf8')); publicoInstagram = { ...j, historia: (j.historia || []).slice(-90) }; } catch { /* todavía no se mide */ }

// ───────── YouTube por dentro (youtube_privado.js, cada 3 horas) y el radar en todo YouTube (radar_global.js, cada 4) ─────────
let ytPrivado = null, radarGlobal = null;
try {
  const yp = JSON.parse(fs.readFileSync(path.join(DATOS, 'youtube_privado.json'), 'utf8'));
  ytPrivado = { leido: yp.leido, hasta: yp.hasta, fuentes_28_dias: yp.fuentes_28_dias, publico: yp.publico || null };
  const porId = Object.fromEntries((yp.videos || []).map(x => [x.id, x]));
  for (const v of videos) { const y = v.redes.youtube && porId[v.redes.youtube.id]; if (y) { const { id, ...resto } = y; v.yt = resto; } }
} catch { /* todavía no hay números privados */ }
// Tu público de Facebook (publico_facebook.js, cada 6 horas): países y ciudades de los seguidores de la página y sus 28 días
let publicoFacebook = null;
try { publicoFacebook = JSON.parse(fs.readFileSync(path.join(DATOS, 'publico_facebook.json'), 'utf8')); } catch { /* todavía no se mide */ }
// TikTok por dentro (tiktok_negocio.js, cada 3 horas, por el conector oficial de TikTok): público, días de la cuenta y cada video
let tiktokNegocio = null;
try {
  const tn = JSON.parse(fs.readFileSync(path.join(DATOS, 'tiktok_negocio.json'), 'utf8'));
  tiktokNegocio = { leido: tn.leido, cuenta: tn.cuenta, publico: tn.publico, dias: (tn.dias || []).slice(-60), fuentes: tn.fuentes, avisos: tn.avisos || [], nota: tn.nota };
  const porId = Object.fromEntries((tn.videos || []).map(x => [x.id, x]));
  for (const v of videos) { const t = v.redes.tiktok && porId[String(v.redes.tiktok.id)]; if (t) { const { id, titulo, enlace, ...resto } = t; v.tt = resto; } }
} catch { /* todavía no se mide */ }
try {
  const rg = JSON.parse(fs.readFileSync(path.join(DATOS, 'radar_global.json'), 'utf8'));
  radarGlobal = { leido: rg.leido, dias: rg.dias, videos: (rg.videos || []).slice(0, 40).map(({ consulta, canal_id, ...x }) => x) };
} catch { /* todavía no hay radar global */ }
// Tendencias de hoy (tendencias.js, cada 2 horas): lo más visto en YouTube (Ciencia y tecnología, Hogar) y lo que más se busca en Google
let tendencias = null;
try { const t = JSON.parse(fs.readFileSync(path.join(DATOS, 'tendencias.json'), 'utf8')); tendencias = { leido: t.leido, fuentes: t.fuentes, youtube: (t.youtube || []).slice(0, 40), busquedas: (t.busquedas || []).slice(0, 30) }; } catch { /* todavía no se miden */ }
// El motor de estadística (estadistica.js): probabilidades por tema en el nicho y cómo le va al canal a la misma edad
let estadistica = null;
try { const e = JSON.parse(fs.readFileSync(path.join(DATOS, 'estadistica.json'), 'utf8')); estadistica = { calculado: e.calculado, metodo: e.metodo, nicho: e.nicho, canal: e.canal, viral: e.viral || null, temas: e.temas.map(({ palabras, ...t }) => t) }; } catch { /* todavía no hay estadística */ }
// Preguntas que se repiten (preguntas_repetidas.js): solo los grupos con sus id; el texto original sale de los comentarios
let preguntasRepetidas = null;
try { const p = JSON.parse(fs.readFileSync(path.join(DATOS, 'preguntas_repetidas.json'), 'utf8')); preguntasRepetidas = { hecho: p.hecho, revisadas: p.revisadas, grupos: p.grupos }; } catch { /* todavía no se agrupan */ }

// ───────── ideas: el banco de temas y el radar más nuevo (los pasa sincronizar_ideas.js desde la compu) ─────────
let ideas = null;
try {
  const radar = fs.existsSync(path.join(AQUI, 'ideas', 'radar.md')) ? fs.readFileSync(path.join(AQUI, 'ideas', 'radar.md'), 'utf8') : null;
  const radarInfo = fs.existsSync(path.join(AQUI, 'ideas', 'radar.json')) ? JSON.parse(fs.readFileSync(path.join(AQUI, 'ideas', 'radar.json'), 'utf8')) : null;
  // filtro_res: el veredicto del filtro de 4 preguntas de cada tema (filtro.js), para Rivales, Ideas y Ultron
  ideas = { actualizado: bancoTodo.actualizado || null, ultimo_n: bancoTodo.ultimo_n || 0, temas: bancoTodo.temas.map(({ palabras, ...t }) => ({ ...t, filtro_res: resultadoFiltro(t.filtro) })), hechos: bancoTodo.hechos || [], descartados: bancoTodo.descartados || [], radar, radar_info: radarInfo,
    preguntas_filtro: [...PREGUNTAS_FILTRO, ...EXTRAS_FILTRO].map(([k, pregunta, corto]) => ({ k, pregunta, corto })) };
} catch { /* sin ideas */ }
// Los estudios a fondo (9-dic-2026): cada .md de ideas/estudios/ (por ejemplo, canales de videos largos), el más nuevo primero.
// El nombre del archivo empieza con la fecha («2026-12-09 - …»); el título sale del primer «# …».
if (ideas) try {
  const dir = path.join(AQUI, 'ideas', 'estudios');
  ideas.estudios = (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter(f => /\.md$/i.test(f)).sort().reverse().map(f => {
    const texto = fs.readFileSync(path.join(dir, f), 'utf8');
    return { archivo: f, fecha: (f.match(/^\d{4}-\d{2}-\d{2}/) || [null])[0], titulo: ((texto.match(/^#\s+(.+)$/m) || [])[1] || f.replace(/\.md$/i, '')).trim(), texto };
  });
} catch { ideas.estudios = []; }

// ───────── comentarios de Instagram y YouTube (los lee comentarios.js cada 2 horas) ─────────
let comentarios = null;
try {
  const cm = JSON.parse(fs.readFileSync(path.join(DATOS, 'comentarios.json'), 'utf8'));
  const nombreDe = (red, id) => (videos.find(v => v.redes[red] && String(v.redes[red].id) === String(id)) || {}).nombre || null;
  // Los borradores que escribe Ultron (comentarios.js → datos/borradores.json)
  let bor = {}; try { bor = JSON.parse(fs.readFileSync(path.join(DATOS, 'borradores.json'), 'utf8')).borradores || {}; } catch {}
  comentarios = { leido: cm.leido, errores: cm.errores || [], no_se_leen: cm.no_se_leen || [],
    lista: cm.videos.flatMap(v => v.comentarios.map(c => { const b = bor[v.red + ':' + c.id];
      return { ...c, red: v.red, video_id: String(v.id), video: nombreDe(v.red, v.id) || v.titulo || String(v.id), enlace: c.enlace || v.enlace || null, borrador: b && !c.contestado ? b.texto : null }; })) };
} catch { /* todavía no hay comentarios.json */ }

// Las recomendaciones mantienen su identidad aunque cambien las cifras que las acompañan.
// Solo la huella de la tarea completada se guarda en el navegador.
function idTareaHoy(texto) {
  let accion = texto;
  const tema = texto.match(/^Siguiente video: #(\d+)\b/);
  const rival = texto.match(/^Ojo: (.+») \(.*?\) y es tu tema #(\d+)\b/);
  const meta = texto.match(/^Te faltan .+? suscriptores para los ([\d.,\s]+) de YouTube/);
  if (tema) accion = 'tema:' + tema[1];
  else if (rival) accion = 'rival:' + rival[1] + ':' + rival[2];
  else if (meta) accion = 'meta-youtube:' + meta[1];
  return crypto.createHash('sha256').update(accion).digest('hex');
}
let ultron = null;
try {
  ultron = JSON.parse(fs.readFileSync(path.join(AQUI, 'ultron', 'dia.json'), 'utf8'));
  delete ultron._nota;
  ultron.hoy_ids = (ultron.hoy || []).map(idTareaHoy);
  // La versión anterior guardaba posiciones por fecha. Conserva el orden de su última lista.
  if (ultron.casillas_anteriores === undefined) {
    ultron.casillas_anteriores = { dia: String(ultron.fecha).slice(0, 10), ids: ultron.hoy_ids };
  }
} catch { /* todavía no hay Ultron */ }

// ───────── mejor hora: a qué hora del día (hora de San Diego) suben más las vistas de cada red ─────────
// De las mediciones de la nube: lo que subió entre dos mediciones seguidas (a lo más 2 horas de distancia), por hora, en la hora de en medio.
const horaMx = ms => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' }).format(new Date(ms)));
const mejorHora = { medidas_h: 0, redes: {} };
const nubeTodas = serie.filter(p => !p.antes);
if (nubeTodas.length > 1) mejorHora.medidas_h = Math.round((nubeTodas[nubeTodas.length - 1].t - nubeTodas[0].t) / 36e5);
for (const r of REDES) {
  const cubetas = Array.from({ length: 24 }, () => ({ suma: 0, n: 0 }));
  const p = nubeTodas.filter(x => x[r] != null);
  for (let i = 1; i < p.length; i++) {
    const h = (p[i].t - p[i - 1].t) / 36e5; if (h <= 0.2 || h > 2) continue;
    const c = cubetas[horaMx((p[i].t + p[i - 1].t) / 2)]; c.suma += (p[i][r] - p[i - 1][r]) / h; c.n++;
  }
  mejorHora.redes[r] = cubetas.map((c, h) => ({ h, por_hora: c.n ? Math.round(c.suma / c.n) : null, n: c.n }));
}

// ───────── A la misma edad: las vistas de cada video a las 1, 3, 6, 12, 24, 48, 72 horas y 7 días de salir ─────────
// Sale de las mediciones de la nube de ese video (desde el 27-nov-2026), interpolando entre las dos más cercanas.
// Si la nube empezó a medir cuando el video ya era más viejo que esa edad, queda «sin dato» (null): nunca se inventa.
const EDADES = [1, 3, 6, 12, 24, 48, 72, 168];
for (const v of videos) for (const r of REDES) {
  const x = v.redes[r]; if (!x || !x.publicado) continue;
  const pub = Date.parse(x.publicado), s = (historia[r + ':' + x.id] || []).slice().sort((a, b) => a[0] - b[0]);
  const edades = {};
  for (const e of EDADES) {
    const t = pub + e * 36e5; let antes = null, despues = null;
    for (const p of s) { if (p[0] <= t) antes = p; else { despues = p; break; } }
    if (antes && despues && despues[0] - antes[0] <= 3 * 36e5) edades[e] = Math.round(antes[1] + (despues[1] - antes[1]) * (t - antes[0]) / (despues[0] - antes[0]));
    else if (antes && Math.abs(antes[0] - t) <= 20 * 6e4) edades[e] = antes[1];
    else if (despues && Math.abs(despues[0] - t) <= 20 * 6e4 && !antes) edades[e] = despues[1];
  }
  x.edades = edades;
}

// ───────── La evaluación: cuántas veces lo normal va cada video (y cuándo todavía no se puede decir) ─────────
// Siempre se comparan periodos iguales, nunca vistas acumuladas: un video se compara a la misma edad (7, 3 o 2 días, 24, 12,
// 6, 3 o 1 hora de haber salido; la más grande que ya cumplió y que tenga con qué compararse) contra la mediana de tus otros
// videos a esa misma edad, y solo si hay al menos MIN_COMPARABLES videos con ese dato. Si no hay con qué compararlo, se queda
// «pendiente», sin «veces lo normal»: mejor «todavía no se sabe» que una calificación falsa. Los videos sin historial de esa
// edad (la nube mide cada video desde el 27-nov-2026) no cuentan como comparables ni se califican a esa edad.
const MIN_COMPARABLES = 3, EDADES_EVAL = [168, 72, 48, 24, 12, 6, 3, 1];
const etiquetaEdad = e => e < 48 ? e + ' h' : (e / 24) + ' días';
const r1 = z => Math.round(z * 10) / 10;
const evalua = ({ edadH, enEdad, otros }) => {
  // otros: [{ enEdad(e) }] de los demás videos; enEdad(e): las vistas a esa edad o null
  if (edadH == null) return { estado: 'pendiente', motivo: 'Sin fecha de publicación.' };
  let mejorN = 0, conDato = false;
  for (const e of EDADES_EVAL) {
    if (e > edadH) continue;
    const mio = enEdad(e); if (mio == null) continue;
    conDato = true;
    const comp = otros.map(o => o.enEdad(e)).filter(z => z != null), m = mediana(comp);
    mejorN = Math.max(mejorN, comp.length);
    if (comp.length >= MIN_COMPARABLES && m) return { estado: 'evaluado', base: 'misma_edad', edad: e, etiqueta: etiquetaEdad(e), veces: r1(mio / m), normal: m, comparables: comp.length, vistas_edad: mio };
  }
  // hay/min: cuántos videos hay para comparar y cuántos hacen falta (la página lo enseña en lugar de la barra apagada)
  return { estado: 'pendiente', falta: edadH < 1 ? 'edad' : !conDato ? 'historial' : 'comparables', hay: mejorN, min: MIN_COMPARABLES,
    motivo: edadH < 1 ? 'Lleva menos de 1 hora.'
    : !conDato ? 'No tiene medidas de sus primeras horas (la nube mide cada video desde el 27 de noviembre): no hay un periodo igual para compararlo.'
    : 'Todavía no hay ' + MIN_COMPARABLES + ' videos medidos a la misma edad para compararlo (hay ' + mejorN + ').' };
};
for (const r of REDES) for (const v of videos) {
  const x = v.redes[r]; if (!x) continue;
  const yo = o => ({ edadH: o.redes[r].edad_h, vistas: o.redes[r].vistas, enEdad: e => (o.redes[r].edades || {})[e] ?? null });
  x.evaluacion = evalua({ ...yo(v), otros: videos.filter(o => o !== v && o.redes[r]).map(yo) });
  x.outlier = x.evaluacion.veces ?? null; x.normal = x.evaluacion.normal ?? null;
}
// Lo mismo con el video entero (las cuatro redes sumadas), para la lista de videos.
// A una edad, la suma solo vale si todas las redes donde está el video tienen ese dato.
const enEdadTotal = (o, e) => { let s = 0; for (const r of REDES) { const x = o.redes[r]; if (!x) continue; const z = (x.edades || {})[e]; if (z == null) return null; s += z; } return s; };
const totalDe = o => REDES.reduce((a, r) => a + ((o.redes[r] && o.redes[r].vistas) || 0), 0);
for (const v of videos) {
  const yo = o => ({ edadH: o.edad_h, vistas: totalDe(o), enEdad: e => enEdadTotal(o, e) });
  v.evaluacion = evalua({ ...yo(v), otros: videos.filter(o => o !== v).map(yo) });
}
// El filtro de 4 preguntas de cada video publicado (ideas/filtro_videos.json, por su número de YouTube; filtro.js)
const filtroVideos = (() => { try { return JSON.parse(fs.readFileSync(path.join(AQUI, 'ideas', 'filtro_videos.json'), 'utf8')).videos || []; } catch { return []; } })();
for (const v of videos) {
  const f = v.redes.youtube && filtroVideos.find(x => x.youtube === String(v.redes.youtube.id));
  if (f) { v.filtro = f.filtro; v.filtro_res = resultadoFiltro(f.filtro); v.filtro_base = !!f.base; v.filtro_antes = veredictoAntes(f); }
}
// Lo que repetir y corregir de cada video (ideas/lecciones.json, lo escribe Claude en cada revisión) y lo que se lleva al siguiente guion
const lecciones = (() => { try { return JSON.parse(fs.readFileSync(path.join(AQUI, 'ideas', 'lecciones.json'), 'utf8')); } catch { return { para_el_siguiente: [], videos: [] }; } })();
for (const v of videos) {
  const l = v.redes.youtube && (lecciones.videos || []).find(x => x.youtube === String(v.redes.youtube.id));
  if (l) v.lecciones = { repetir: l.repetir || [], corregir: l.corregir || [] };
}
if (ideas) ideas.lecciones_generales = lecciones.para_el_siguiente || [];
// ───────── ¿Qué tan seguido acierta? (la sección «Aciertos») ─────────
// 1. Las primeras horas: si a las 3 o 6 horas un video iba arriba de lo normal (a esa edad), ¿terminó arriba a los 3 días?
//    Y si a las 24 horas o a los 3 días iba arriba, ¿terminó arriba a los 7 días? Cada red por separado, solo con 3 o más
//    videos para comparar en las dos edades. Nunca vistas acumuladas.
// 2. Los títulos: los que calificaste antes de publicarlos (aciertos.js los baja de Ultron) contra cómo le fue a ese video en
//    YouTube a la misma edad. «Acertó» si 5 o 6 puntos terminó arriba de lo normal, o 4 o menos terminó abajo.
// 3. Los temas: las fotos de probabilidades que revisa aciertos.js a los 14 días, y su prueba hacia atrás.
const aciertos = (() => {
  const PARES = [[3, 72], [6, 72], [24, 168], [72, 168]];
  const vecesA = (r, v, e) => { const mio = (v.redes[r].edades || {})[e]; if (mio == null) return null;
    const otros = videos.filter(o => o !== v && o.redes[r] && (o.redes[r].edades || {})[e] != null).map(o => o.redes[r].edades[e]);
    const m = mediana(otros); return otros.length >= MIN_COMPARABLES && m ? mio / m : null; };
  const primeras = PARES.map(([e, F]) => {
    const casos = [];
    for (const r of REDES) for (const v of videos) {
      if (!v.redes[r]) continue;
      const a = vecesA(r, v, e), b = vecesA(r, v, F); if (a == null || b == null) continue;
      casos.push({ video: v.nombre, red: r, antes: r1(a), despues: r1(b), ok: (a >= 1) === (b >= 1) });
    }
    return { de: e, a: F, n: casos.length, aciertos: casos.filter(c => c.ok).length, casos: casos.slice(0, 30) };
  });
  // Títulos
  let titulos = { n: 0, aciertos: 0, casos: [], calificados: 0 };
  try {
    const tc = JSON.parse(fs.readFileSync(path.join(DATOS, 'titulos_calificados.json'), 'utf8')).titulos || [];
    const nt = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/#\S+/g, ' ').replace(/[^a-z0-9ñ]+/g, ' ').trim();
    const palabras = s => new Set(nt(s).split(' ').filter(w => w.length > 2));
    const parecido = (a, b) => { const A = palabras(a), B = palabras(b); const c = [...A].filter(w => B.has(w)).length; return A.size + B.size - c ? c / (A.size + B.size - c) : 0; };
    const casos = [];
    for (const v of videos) {
      const x = v.redes.youtube; if (!x || !x.titulo || !x.publicado) continue;
      const pub = Date.parse(x.publicado);
      // La última calificación de ese título hecha antes de publicarlo (o en sus primeras 12 horas)
      const suya = tc.filter(t => Date.parse(t.cuando) <= pub + 12 * 36e5 && (nt(t.titulo) === nt(x.titulo) || parecido(t.titulo, x.titulo) >= 0.75)).pop();
      if (!suya) continue;
      const ev = x.evaluacion && x.evaluacion.estado === 'evaluado' ? x.evaluacion : null;
      casos.push({ video: v.nombre, titulo: suya.titulo, puntos: suya.puntos, de: suya.de, veces: ev ? ev.veces : null, edad: ev ? ev.etiqueta : null,
        ok: ev ? ((suya.puntos >= 5) === (ev.veces >= 1)) : null });
    }
    const con = casos.filter(c => c.ok != null);
    titulos = { n: con.length, aciertos: con.filter(c => c.ok).length, casos, calificados: tc.length };
  } catch { /* todavía no hay títulos calificados */ }
  let temas = null;
  try { temas = JSON.parse(fs.readFileSync(path.join(DATOS, 'aciertos_temas.json'), 'utf8')); temas.revisiones = (temas.revisiones || []).slice(-6); } catch {}
  let enRivales = null;
  try { enRivales = JSON.parse(fs.readFileSync(path.join(DATOS, 'aciertos_rivales.json'), 'utf8')); } catch {}
  // 4. El filtro de 4 preguntas: lo que dijo antes de publicar contra si el video le ganó a lo normal a los 3 días.
  //    Los «base» son los videos con los que se armó: solo cuentan si tenían un filtro puesto antes de publicarse («antes», 18-dic-2026).
  const casosFiltro = videos.filter(v => v.filtro_res).map(v => {
    const p = pegoA3Dias(REDES.map(r => v.redes[r] && v.redes[r].evaluacion));
    return { video: v.nombre, veredicto: v.filtro_antes || v.filtro_res.veredicto, base: !v.filtro_antes, pego: p ? p.pego : null, arriba: p ? p.arriba : null, redes: p ? p.redes : null,
      ok: p ? aciertoFiltro(v.filtro_antes || v.filtro_res.veredicto, p.pego) : null };
  });
  const nuevosF = casosFiltro.filter(c => !c.base), juzgados = nuevosF.filter(c => c.ok != null);
  const filtro = { n: juzgados.length, aciertos: juzgados.filter(c => c.ok).length, esperando: nuevosF.filter(c => c.pego == null).length,
    medias: nuevosF.filter(c => c.veredicto === 'medias' && c.pego != null).length, casos: nuevosF, base: casosFiltro.filter(c => c.base) };
  return { primeras, titulos, temas, rivales: enRivales, filtro };
})();

// node tablero.js --evaluacion → solo enseña la calificación de cada video (no arma nada ni pide contraseña).
// La usan la revisión diaria y «Ultron a fondo» para calificar con la misma regla que el tablero.
if (process.argv.includes('--evaluacion')) {
  console.log(JSON.stringify({ leido: ultima.leido, regla: "Siempre a la misma edad (" + EDADES_EVAL.map(etiquetaEdad).join(", ") + ") contra " + MIN_COMPARABLES + "+ videos con ese dato; si no hay, pendiente. Nunca vistas acumuladas.",
    videos: videos.map(v => ({ nombre: v.nombre, edad_h: v.edad_h, total: v.evaluacion, filtro: v.filtro_res ? v.filtro_res.veredicto : null, filtro_antes: v.filtro_antes || null,
      redes: Object.fromEntries(REDES.filter(r => v.redes[r]).map(r => [r, { vistas: v.redes[r].vistas, ...v.redes[r].evaluacion }])) })) }, null, 1));
  process.exit(0);
}

// ───────── Monetización de YouTube (Programa de socios con Shorts): 1,000 suscriptores y 10 millones de vistas de Shorts en 90 días ─────────
// Mientras el canal tenga menos de 90 días, las vistas de Shorts de 90 días son todas las de sus videos (todos son Shorts).
// Después se suman los días de «diario» de YouTube de los últimos 90 días.
let monetizacion = null;
if (ultima.youtube) {
  const diasCanal = (ahoraMs - Date.parse(DIA0 + 'T12:00:00Z')) / 864e5;
  const vistas90 = diasCanal <= 90 ? ultima.youtube.vistas : diario.youtube.dias.filter(x => Date.parse(x.d + 'T12:00:00Z') >= ahoraMs - 90 * 864e5).reduce((a, x) => a + (x.v || 0), 0);
  const rs = ritmo(serieDe('youtube', true)), rv = ritmo(serieDe('youtube'));
  const fecha = (faltan, rit) => faltan <= 0 ? 'ya' : rit && rit.por_dia > 0 && faltan / rit.por_dia < 3650 ? new Date(ahoraMs + faltan / rit.por_dia * 864e5).toISOString() : null;
  monetizacion = {
    suscriptores: { actual: ultima.youtube.seguidores, meta: 1000, por_dia: rs ? Math.round(rs.por_dia) : null, llega: fecha(1000 - ultima.youtube.seguidores, rs) },
    shorts: { actual: vistas90, meta: 1e7, por_dia: rv ? Math.round(rv.por_dia) : null, llega: fecha(1e7 - vistas90, rv), todas: diasCanal <= 90 },
  };
}

// ───────── Tu semana: los últimos 7 días completos contra los 7 de antes (días del Pacífico, de «diario») ─────────
const semana = { redes: {}, mejor: null };
for (const r of REDES) {
  const completos = diario[r].dias.filter(x => !x.parcial && x.d < hoyP);
  const ult = completos.slice(-7), ant = completos.slice(-14, -7);
  const suma = l => l.length === 7 && l.every(x => x.v != null) ? l.reduce((a, x) => a + x.v, 0) : null;
  const seg = serieDe(r, true), s7 = subio(seg, ultima[r] ? ultima[r].seguidores : null, 24 * 7);
  semana.redes[r] = { tipo: diario[r].tipo, esta: suma(ult), antes: suma(ant), desde: ult.length ? ult[0].d : null, hasta: ult.length ? ult[ult.length - 1].d : null,
    seguidores: s7 ? s7.cambio : null };
}
// El video que más subió en los últimos 7 días (sumando las redes; desde que mide la nube si aún no hay 7 días)
{
  let mejor = null;
  for (const v of videos) {
    let suma = 0, horasMin = Infinity, con = false;
    for (const r of REDES) {
      const x = v.redes[r]; if (!x) continue; const s = (historia[r + ':' + x.id] || []).filter(p => p[0] >= ahoraMs - 7 * 864e5).sort((a, b) => a[0] - b[0]);
      if (s.length < 2) continue; suma += x.vistas - s[0][1]; horasMin = Math.min(horasMin, (ahoraMs - s[0][0]) / 36e5); con = true;
    }
    if (con && (!mejor || suma > mejor.vistas)) mejor = { nombre: v.nombre, vistas: suma, horas: Math.round(horasMin) };
  }
  semana.mejor = mejor;
}

// ───────── El chat de Ultron (Worker de Cloudflare) ─────────
// La dirección y la llave van DENTRO de los datos cifrados: solo quien abre el tablero puede preguntarle a Ultron.
let chat = null;
{ const u = llave('ULTRON_URL'), t = llave('ULTRON_SITIO_TOKEN');
  if (/^https:\/\/[a-z0-9.-]+$/i.test(u) && t) chat = { url: u, token: t }; }

const datos = { leido: ultima.leido, armado: new Date().toISOString(), errores: ultima.errores || [], redes, videos, diario, metas, despegues, rivales, catalogo, ideas, comentarios, ultron, chat, monetizacion, semana, yt_privado: ytPrivado, radar_global: radarGlobal, tendencias, estadistica, preguntas_repetidas: preguntasRepetidas, aciertos, nicho_instagram: nichoInstagram, publico_instagram: publicoInstagram, publico_facebook: publicoFacebook, tiktok_negocio: tiktokNegocio, horas: mejorHora, logros: logros.filter(l => ahoraMs - Date.parse(l.cuando) < 30 * 864e5),
  serie: serie.map(p => ({ t: p.t, antes: !!p.antes, ...Object.fromEntries(REDES.map(r => [r, p[r]])) })) };

// node tablero.js --datos-json → los datos ya calculados (sin la llave del chat ni la serie), para ultron_dia.js. No arma nada.
if (process.argv.includes('--datos-json')) {
  const { chat: _c, serie: _s, ...sinLlave } = datos;
  process.stdout.write(JSON.stringify(sinLlave));
  return; // Node termina cuando la tubería ya recibió el JSON completo.
}

// ───────── cifrar y escribir ─────────
// La huella del diseño: la página abierta la compara con la nueva y, si cambió, se recarga completa.
// La página va en español; idiomas/en.json trae sus textos en inglés para «English» en Opciones.
const plantillaCruda = fs.readFileSync(path.join(AQUI, 'plantilla.html'), 'utf8')
  .replace('/*INGLES*/null', () => JSON.stringify(JSON.parse(fs.readFileSync(path.join(AQUI, 'idiomas', 'en.json'), 'utf8'))).replace(/</g, '\\u003c'));
const plantilla = plantillaCruda.replace('/*VERSION*/', crypto.createHash('sha256').update(plantillaCruda).digest('hex').slice(0, 12));
const crudo = zlib.gzipSync(Buffer.from(JSON.stringify(datos)));
fs.mkdirSync(SALIDA, { recursive: true });

const clave = llave('TABLERO_CLAVE');
if (!clave || clave.length < 8) { console.error('ERROR: falta TABLERO_CLAVE (de 8 letras o más)'); process.exit(1); }
// La sal es fija (no es secreta: solo hace que esta llave no sirva en otro lado). Así la llave que sale de la contraseña
// es la misma en cada corrida y el navegador puede guardar esa llave, sin poder leerla, en lugar de guardar la contraseña.
// El iv sí cambia en cada corrida, como debe ser con AES-GCM.
const sal = crypto.createHash('sha256').update('atomic-master-studio/tablero/v1').digest().subarray(0, 16), iv = crypto.randomBytes(12);
const k = crypto.pbkdf2Sync(clave, sal, ITERACIONES, 32, 'sha256');
const c = crypto.createCipheriv('aes-256-gcm', k, iv);
const cifrado = Buffer.concat([c.update(crudo), c.final(), c.getAuthTag()]);
const caja = { v: 1, it: ITERACIONES, sal: sal.toString('base64'), iv: iv.toString('base64'), datos: cifrado.toString('base64') };
// Reglas de seguridad de la página (Content-Security-Policy): solo corre SU código (por su huella), solo carga lo que está
// junto a ella y no manda nada a otro sitio. Las huellas se sacan aquí porque el código lleva dentro los números cifrados.
const conReglas = html => {
  const huella = s => "'sha256-" + crypto.createHash('sha256').update(s, 'utf8').digest('base64') + "'";
  const js = html.match(/<script>([\s\S]*?)<\/script>/)[1], css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  // Ultron también en img-src y media-src: el Video Hub enseña desde ahí el borrador y su tira de fotogramas (enlaces firmados)
  const u = chat ? ' ' + chat.url : '';
  const reglas = `default-src 'none'; script-src ${huella(js)}; style-src ${huella(css)}; img-src 'self' data: https://i.ytimg.com https://*.fbcdn.net https://*.cdninstagram.com https://*.tiktokcdn.com https://*.tiktokcdn-us.com https://*.tiktokcdn-eu.com${u}; media-src${u || " 'none'"}; font-src 'self'; connect-src 'self'${u}; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'`;
  return html.replace('<!--REGLAS-->', `<meta http-equiv="Content-Security-Policy" content="${reglas}">`);
};
fs.writeFileSync(path.join(SALIDA, 'index.html'), conReglas(plantilla.replace('/*CAJA*/null', JSON.stringify(caja))));
fs.writeFileSync(path.join(SALIDA, '.nojekyll'), '');
// El logo, los íconos y las letras Nunito y Chakra Petch (licencia OFL, con su texto) van junto a la página, sin cifrar: son la marca, no números.
for (const f of fs.readdirSync(path.join(AQUI, 'estaticos'))) fs.copyFileSync(path.join(AQUI, 'estaticos', f), path.join(SALIDA, f));

// ───────── avisos al celular: lo que vale la pena avisar de esta medición (lo manda avisos.js al Worker de Ultron) ─────────
// Cada aviso lleva una clave; el Worker no repite la misma clave en 7 días. El archivo no se guarda en git ni se publica.
{
  const RED = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', total: 'Las cuatro redes' };
  const sl = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const n = x => Math.round(x).toLocaleString('es-MX');
  const eventos = [];
  for (const x of despegues.filter(x => x.nivel === 'despegando').slice(0, 3))
    eventos.push({ clave: 'despegue-' + sl(x.video) + '-' + x.red, titulo: '¡Despegó «' + x.video + '»!',
      cuerpo: 'En ' + RED[x.red] + ' va a ' + n(x.por_hora) + ' vistas por hora, ' + (x.veces >= 10 ? n(x.veces) : x.veces) + ' veces lo normal.', url: './#video/' + sl(x.video) });
  // Solo los logros de las últimas 3 horas (los de antes ya pasaron)
  for (const l of logros.filter(l => ahoraMs - Date.parse(l.cuando) < 3 * 36e5).slice(0, 3))
    eventos.push({ clave: 'logro-' + l.id, titulo: '¡Meta cumplida!',
      cuerpo: RED[l.red] + ' llegó a ' + n(l.hito) + (l.tipo === 'seguidores' ? ' seguidores.' : ' vistas.'), url: './#metas' });
  // Un rival subió un video de un tema de tu banco (en las últimas 24 horas)
  try {
    const rv = JSON.parse(fs.readFileSync(path.join(DATOS, 'rivales.json'), 'utf8')), temas = rivales ? rivales.temas : {};
    for (const x of (rv.recientes || []).filter(x => x.tema != null && ahoraMs - Date.parse(x.publicado) < 24 * 36e5).slice(0, 3))
      eventos.push({ clave: 'rival-' + x.id, titulo: 'Un rival sacó un tema de tu banco',
        cuerpo: x.canal + ' subió «' + x.titulo.replace(/\s*#\S+/g, '').trim().slice(0, 70) + '» (tema ' + x.tema + (temas[x.tema] ? ': ' + temas[x.tema] : '') + ').', url: './#rivales' });
  } catch { /* sin rivales.json todavía */ }
  // Un viral en el nicho: un Short de un canal que vigilas (o que encontró el radar) con 20 veces o más lo normal de su canal
  // en sus primeras 48 horas, o un reel de una cuenta del nicho en Instagram con 20 veces o más en sus primeras 72 horas
  try {
    const rv = JSON.parse(fs.readFileSync(path.join(DATOS, 'rivales.json'), 'utf8'));
    for (const x of (rv.recientes || []).filter(x => (x.outlier || 0) >= 20 && ahoraMs - Date.parse(x.publicado) < 48 * 36e5).sort((a, b) => b.outlier - a.outlier).slice(0, 2))
      eventos.push({ clave: 'viral-' + x.id, titulo: 'Un viral en el nicho', cuerpo: x.canal + ' sacó ' + n(x.outlier) + ' veces lo normal de su canal con «' + x.titulo.replace(/\s*#\S+/g, '').trim().slice(0, 70) + '».', url: './#rivales' });
  } catch {}
  try {
    for (const x of (nichoInstagram ? nichoInstagram.reels : []).filter(x => (x.veces || 0) >= 20 && x.horas < 72).slice(0, 2))
      eventos.push({ clave: 'viral-ig-' + x.id, titulo: 'Un viral del nicho en Instagram', cuerpo: '@' + x.cuenta + ' sacó ' + n(x.veces) + ' veces lo normal de su cuenta' + (x.texto ? ' con «' + x.texto.slice(0, 70) + '»' : '') + '.', url: './#rivales' });
  } catch {}
  // Una red no se pudo medir en las dos últimas mediciones (una vez al día por cada falla)
  try {
    const filas = fs.readFileSync(path.join(DATOS, 'historial.csv'), 'utf8').trim().split('\n').slice(-2).map(l => Number(l.split(',').pop()) || 0);
    const err = ultima.errores || [];
    if (filas.length === 2 && filas.every(x => x > 0) && err.length)
      eventos.push({ clave: 'falla-' + hoyP + '-' + sl(err[0].slice(0, 40)), titulo: 'Una red no se pudo medir',
        cuerpo: err.join(' · ').slice(0, 170), url: './#inicio' });
  } catch {}
  // Los lunes entre 8 y 10 de la mañana (San Diego): cómo te fue la semana, cada red por separado
  {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(ahoraMs)).map(x => [x.type, x.value]));
    const corto = x => x >= 1e6 ? (Math.floor(x / 1e5) / 10) + 'M' : x >= 1e3 ? Math.floor(x / 1e3) + 'K' : String(Math.round(x));
    if ((p.weekday === 'Mon' && +p.hour >= 8 && +p.hour < 10) || process.argv.includes('--probar-lunes')) {
      const partes = REDES.map(r => { const s = semana.redes[r]; if (!s || s.esta == null) return null;
        const cambio = s.antes ? Math.round((s.esta - s.antes) / s.antes * 100) : null;
        return RED[r] + (s.tipo && s.tipo !== 'vistas' ? ' (alcance)' : '') + ' ' + corto(s.esta) + (cambio == null ? '' : ' (' + (cambio >= 0 ? '+' : '−') + Math.abs(cambio) + '%)'); }).filter(Boolean);
      if (partes.length) eventos.push({ clave: 'semana-' + hoyP, titulo: 'Tu semana en las cuatro redes',
        cuerpo: (partes.join(' · ') + (semana.mejor ? '. El que más subió: ' + semana.mejor.nombre + '.' : '.')).slice(0, 180), url: './#inicio' });
    }
  }
  fs.writeFileSync(path.join(AQUI, 'eventos-avisos.json'), JSON.stringify({ armado: new Date().toISOString(), eventos }, null, 1));
}

// El CI ya dispone del historial por video. Calcula la comparación aun con el tablero cerrado.
async function midePruebasCanal(chat, videos, leido) {
  async function llama(ruta, cuerpo) {
    const r = await fetch(chat.url + ruta, { method: cuerpo ? "POST" : "GET", signal: AbortSignal.timeout(12000),
      headers: { authorization: "Bearer " + chat.token, "content-type": "application/json" }, body: cuerpo && JSON.stringify(cuerpo) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }
  let cursor = null;
  do {
    const pagina = await llama("/pruebas-canal" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""));
    for (const p of pagina.pendientes) {
      const red = videos.map(v => v.redes[p.red]).filter(Boolean);
      const x = red.find(v => String(v.id) === p.video);
      const publicada = Date.parse(x?.publicado);
      if (!Number.isFinite(x?.edades?.[24]) || !(Date.parse(leido) >= publicada + 86400000)) continue;
      const anteriores = red.filter(v => Date.parse(v.publicado) < publicada && Number.isFinite(v.edades?.[24]))
        .sort((a,b) => Date.parse(b.publicado) - Date.parse(a.publicado)).slice(0, 20);
      if (anteriores.length < 3) continue;
      const resultado = { vistas:x.edades[24], mediana:mediana(anteriores.map(v => v.edades[24])), n:anteriores.length };
      await llama("/pruebas-canal", { id:p.id, resultado });
    }
    cursor = pagina.cursor;
  } while (cursor);
}
if (chat && process.env.GITHUB_ACTIONS === "true") midePruebasCanal(chat, videos, ultima.leido)
  .catch(e => console.warn("El seguimiento de recomendaciones se reintentará en la siguiente medición:", e.message));

if (process.argv.includes('--abierto'))
  fs.writeFileSync(path.join(SALIDA, 'abierto.html'), conReglas(plantilla.replace('/*CAJA*/null', JSON.stringify({ abierto: crudo.toString('base64') }))));

console.log('tablero listo: ' + videos.length + ' videos, ' + serie.length + ' puntos por red, ' + Math.round(cifrado.length / 1024) + ' KB cifrados'
  + (videos.some(v => v.nuevo) ? '\nvideos sin nombre corto (agregarlos a nombres.json): ' + videos.filter(v => v.nuevo).map(v => v.nombre).join(' · ') : ''));
