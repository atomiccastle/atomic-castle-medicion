#!/usr/bin/env node
// ¿Qué tan seguido acierta Ultron? Junta lo necesario para comprobarlo (lo calcula y lo enseña tablero.js):
//
// 1. Los títulos que calificaste («Calificar un título»): los baja de Ultron (/titulos-calificados) a
//    datos/titulos_calificados.json. tablero.js los junta con el video que publicaste y ve si el puntaje acertó.
// 2. Las probabilidades de cada tema (estadistica.js): cada 7 días guarda una foto en datos/predicciones/temas-AAAA-MM-DD.json
//    con lo que dijo («la olla exprés: 38 %, entre 18 y 61 %»). A los 14 días la revisa contra los Shorts del nicho que salieron
//    después (datos/shorts_nicho.json): de esos, cuántos pegaron (3× lo normal de su canal, contados desde sus 3 días).
//    El resultado se va juntando en datos/aciertos_temas.json, una revisión por foto.
//
//   node aciertos.js            lo de cada vez
//   node aciertos.js --probar   enseña lo que haría, sin guardar
const fs = require('fs');
const path = require('path');

const AQUI = __dirname, DATOS = path.join(AQUI, 'datos'), CARPETA = path.join(DATOS, 'predicciones');
const F_TIT = path.join(DATOS, 'titulos_calificados.json'), F_TEMAS = path.join(DATOS, 'aciertos_temas.json');
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const PROBAR = process.argv.includes('--probar');
const CADA_D = 7, REVISAR_D = 14, PEGA = 3, MADURO_D = 3;
const leeJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const norm = s => ' ' + (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const ahora = Date.now(), hoy = new Date(ahora).toISOString().slice(0, 10);
// La misma Beta de estadistica.js: la media y el rango del 80 % (percentiles 10 y 90)
function lnGamma(z) { const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  z -= 1; let x = c[0]; for (let i = 1; i < g + 2; i++) x += c[i] / (z + i); const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x); }
function betaRango(a, b) {
  const N = 2000, lnB = lnGamma(a) + lnGamma(b) - lnGamma(a + b); let acc = 0, p10 = null, p90 = null; const dx = 1 / N;
  for (let i = 0; i < N; i++) { const x = (i + 0.5) * dx; acc += Math.exp((a - 1) * Math.log(x) + (b - 1) * Math.log(1 - x) - lnB) * dx;
    if (p10 == null && acc >= 0.1) p10 = x; if (p90 == null && acc >= 0.9) { p90 = x; break; } }
  return { p: a / (a + b), p10: p10 ?? 0, p90: p90 ?? 1 };
}
// Con pocos Shorts por tema, «qué porcentaje pegó» salta entre 0, 50 y 100 %: lo correcto es preguntar si «k de m pegaron»
// era algo esperable según lo que dijo la estadística (Beta-Binomial). Da el rango del 80 % de k (cuántos pegarían).
const lnBeta = (a, b) => lnGamma(a) + lnGamma(b) - lnGamma(a + b);
const lnComb = (n, k) => lnGamma(n + 1) - lnGamma(k + 1) - lnGamma(n - k + 1);
function rangoK(m, a, b) {
  let acc = 0, k10 = null, k90 = null;
  for (let k = 0; k <= m; k++) {
    acc += Math.exp(lnComb(m, k) + lnBeta(k + a, m - k + b) - lnBeta(a, b));
    if (k10 == null && acc >= 0.1) k10 = k; if (k90 == null && acc >= 0.9) { k90 = k; break; }
  }
  return { k10: k10 ?? 0, k90: k90 ?? m };
}
// a y b de un tema, con la misma fórmula de estadistica.js (el nicho pesa como 6 videos)
const ab = (nicho, t) => { const p0 = nicho && nicho.videos ? (nicho.pegaron + 1) / (nicho.videos + 2) : 0.1; return { a: 6 * p0 + t.pegaron, b: 6 * (1 - p0) + t.videos - t.pegaron }; };
// Lo que se enseña de cada tema revisado
function revisaTema(t, a, b, suyos) {
  const pegaron = suyos.filter(s => s.o >= PEGA).length, m = suyos.length, r = rangoK(m, a, b);
  return { tema: t.tema, p: t.p, p10: t.p10, p90: t.p90, shorts: m, pegaron, tasa: m ? Math.round(pegaron / m * 100) : null,
    esperado: { de: r.k10, a: r.k90 }, dentro: m ? pegaron >= r.k10 && pegaron <= r.k90 : null,
    lado: !m ? null : pegaron > r.k90 ? 'mas' : pegaron < r.k10 ? 'menos' : null };
}
function resumenDe(temas) {
  const con = temas.filter(t => t.shorts > 0), nS = con.reduce((a, t) => a + t.shorts, 0), c3 = con.filter(t => t.shorts >= 3);
  return { temas_con_shorts: con.length, temas_dentro: con.filter(t => t.dentro).length, temas_con_3: c3.length, temas_con_3_dentro: c3.filter(t => t.dentro).length,
    pego_mas: con.filter(t => t.lado === 'mas').length, pego_menos: con.filter(t => t.lado === 'menos').length, shorts: nS,
    dijo: nS ? Math.round(con.reduce((a, t) => a + t.p * t.shorts, 0) / nS) : null, paso: nS ? Math.round(con.reduce((a, t) => a + t.pegaron, 0) / nS * 100) : null };
}

(async () => {
  // ── 1. Los títulos calificados ──
  const U = llave('ULTRON_URL').replace(/\/+$/, ''), T = llave('ULTRON_SITIO_TOKEN');
  if (U && T) {
    try {
      const r = await fetch(U + '/titulos-calificados', { headers: { authorization: 'Bearer ' + T }, signal: AbortSignal.timeout(30000) });
      const j = await r.json();
      if (!r.ok || !Array.isArray(j.titulos)) throw new Error(j.error || 'HTTP ' + r.status);
      if (!PROBAR) fs.writeFileSync(F_TIT, JSON.stringify({ leido: new Date().toISOString(), titulos: j.titulos }, null, 1) + '\n');
      console.log('aciertos: ' + j.titulos.length + ' títulos calificados');
    } catch (e) { console.log('aciertos: no se pudieron bajar los títulos (' + e.message + ')'); }
  } else console.log('aciertos: faltan ULTRON_URL y ULTRON_SITIO_TOKEN (títulos)');

  // ── 1b. La regla de «a la misma edad», probada en los Shorts de los rivales (se miden cada 2 horas desde el 27-nov-2026):
  //    si a las 3, 6 o 24 horas un Short iba arriba de lo normal de SU canal a esa edad, ¿terminó arriba a las 24 o 72 horas?
  //    «Lo normal» = la mediana de 3 o más Shorts del mismo canal medidos a esa misma edad.
  if (U && T) {
    try {
      const r = await fetch(U + '/historia-canales', { headers: { authorization: 'Bearer ' + T }, signal: AbortSignal.timeout(60000) });
      const j = await r.json(); if (!r.ok || !Array.isArray(j.canales)) throw new Error(j.error || 'HTTP ' + r.status);
      const enEdad = (x, e) => { const t = x.p + e * 36e5, hueco = Math.max(3, e * 0.15) * 36e5, junto = Math.max(20 * 6e4, e * 0.05 * 36e5); let a = null, b = null;
        for (const q of x.s) { if (q[0] <= t) a = q; else { b = q; break; } }
        if (a && b && b[0] - a[0] <= hueco) return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]);
        const c = [a, b].filter(Boolean).find(q => Math.abs(q[0] - t) <= junto); return c ? c[1] : null; };
      const med = l => { const s = l.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
      const PARES = [[3, 24], [6, 24], [6, 72], [24, 72]];
      const pares = PARES.map(([e, F]) => {
        let n = 0, ok = 0, arriba = 0, arribaOk = 0, finArriba = 0;
        for (const c of j.canales) {
          const vids = Object.values(c.v || {}).filter(x => x && Array.isArray(x.s));
          const vecesA = (x, edad) => { const mio = enEdad(x, edad); if (mio == null) return null; const otros = vids.filter(o => o !== x).map(o => enEdad(o, edad)).filter(z => z != null); const m = med(otros); return otros.length >= 3 && m ? mio / m : null; };
          for (const x of vids) {
            const a = vecesA(x, e), b = vecesA(x, F); if (a == null || b == null) continue;
            n++; if ((a >= 1) === (b >= 1)) ok++;
            if (b >= 1) finArriba++;
            if (a >= 2) { arriba++; if (b >= 1) arribaOk++; }   // si iba al doble, ¿terminó arriba?
          }
        }
        // Contra qué comparar: un pronóstico tonto que no mira las primeras horas y siempre dice lo que más pasa
        // («arriba» o «abajo»). Si la regla no le gana a esto, no aporta.
        const tonto = Math.max(finArriba, n - finArriba);
        return { de: e, a: F, n, aciertos: ok, doble: arriba, doble_arriba: arribaOk, tonto, tonto_dice: finArriba * 2 >= n ? 'arriba' : 'abajo' };
      });
      if (!PROBAR) fs.writeFileSync(path.join(DATOS, 'aciertos_rivales.json'), JSON.stringify({ leido: new Date().toISOString(), canales: j.canales.length, pares }, null, 1) + '\n');
      console.log('aciertos: regla probada en rivales (' + j.canales.length + ' canales) — ' + pares.map(p => p.de + 'h→' + p.a + 'h: ' + p.aciertos + ' de ' + p.n).join(' · '));
    } catch (e) { console.log('aciertos: no se pudo leer la historia de los rivales (' + e.message + ')'); }
  }

  // ── 2a. La foto de las probabilidades de los temas (cada 7 días) ──
  fs.mkdirSync(CARPETA, { recursive: true });
  const fotos = fs.readdirSync(CARPETA).filter(f => /^temas-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  const ultima = fotos.length ? fotos[fotos.length - 1].slice(6, 16) : null;
  const est = leeJ(path.join(DATOS, 'estadistica.json'), null);
  if (est && est.temas && (!ultima || ahora - Date.parse(ultima + 'T12:00:00Z') >= CADA_D * 864e5)) {
    const foto = { fecha: hoy, calculado: est.calculado, nicho: est.nicho, temas: est.temas.filter(t => t.palabras && t.palabras.length).map(t => ({ tema: t.tema, palabras: t.palabras, p: t.p, p10: t.p10, p90: t.p90, videos: t.videos, pegaron: t.pegaron })) };
    if (!PROBAR) fs.writeFileSync(path.join(CARPETA, 'temas-' + hoy + '.json'), JSON.stringify(foto, null, 1) + '\n');
    console.log('aciertos: foto de ' + foto.temas.length + ' temas guardada (' + hoy + ')');
    fotos.push('temas-' + hoy + '.json');
  }

  // ── 2b. Revisar las fotos de 14 días o más que todavía no se revisan ──
  const hechas = leeJ(F_TEMAS, { revisiones: [] });
  const ya = new Set(hechas.revisiones.map(r => r.fecha_prediccion));
  const archivo = leeJ(path.join(DATOS, 'shorts_nicho.json'), {});
  const shorts = Object.entries(archivo).map(([id, x]) => ({ id, ...x, t0: Date.parse(x.p + 'T12:00:00Z'), tn: norm(x.t) }));
  for (const f of fotos) {
    const fecha = f.slice(6, 16), t0 = Date.parse(fecha + 'T12:00:00Z');
    if (ya.has(fecha) || ahora - t0 < REVISAR_D * 864e5) continue;
    const foto = leeJ(path.join(CARPETA, f), null); if (!foto) continue;
    // Los Shorts que salieron en los 14 días después de la foto y que ya tienen 3 días
    const despues = shorts.filter(s => s.t0 > t0 && s.t0 <= t0 + REVISAR_D * 864e5 && ahora - s.t0 >= MADURO_D * 864e5);
    const temas = foto.temas.map(t => {
      const suyos = despues.filter(s => t.palabras.some(p => { const q = norm(p); return q.trim().length >= 3 && s.tn.includes(q); }));
      const { a, b } = ab(foto.nicho, { videos: t.videos || 0, pegaron: t.pegaron || 0 });
      return revisaTema(t, a, b, suyos);
    });
    const resumen = resumenDe(temas);
    hechas.revisiones.push({ fecha_prediccion: fecha, revisado: new Date().toISOString(), resumen, temas: temas.filter(t => t.shorts > 0) });
    console.log('aciertos: revisada la foto del ' + fecha + ' — ' + resumen.temas_dentro + ' de ' + resumen.temas_con_shorts + ' temas como se esperaba; dijo ' + resumen.dijo + ' %, pasó ' + resumen.paso + ' % (' + resumen.shorts + ' Shorts)');
  }
  // ── 2c. Prueba hacia atrás (para tener evidencia desde ya): qué habría dicho la estadística hace 14 y 28 días usando solo los
  //    Shorts que ya existían, contra lo que pasó con los que salieron después. Misma fórmula que estadistica.js.
  const est2 = leeJ(path.join(DATOS, 'estadistica.json'), null);
  if (est2 && est2.temas) {
    hechas.hacia_atras = [14, 28].map(dias => {
      const corte = ahora - dias * 864e5;
      const antes = shorts.filter(s => corte - s.t0 >= MADURO_D * 864e5);
      const despues = shorts.filter(s => s.t0 > corte && s.t0 <= corte + 14 * 864e5 && ahora - s.t0 >= MADURO_D * 864e5);
      const nicho = { videos: antes.length, pegaron: antes.filter(s => s.o >= PEGA).length };
      const temas = est2.temas.filter(t => t.palabras && t.palabras.length).map(t => {
        const c = s => t.palabras.some(p => { const q = norm(p); return q.trim().length >= 3 && s.tn.includes(q); });
        const ya = antes.filter(c), suyos = { videos: ya.length, pegaron: ya.filter(s => s.o >= PEGA).length }, { a, b } = ab(nicho, suyos), r = betaRango(a, b);
        return { ...revisaTema({ tema: t.tema, p: Math.round(r.p * 100), p10: Math.round(r.p10 * 100), p90: Math.round(r.p90 * 100) }, a, b, despues.filter(c)), antes: ya.length };
      }).filter(t => t.shorts > 0).sort((a, b) => b.shorts - a.shorts);
      return { dias, desde: new Date(corte).toISOString().slice(0, 10), nicho_antes: antes.length, ...resumenDe(temas), temas };
    });
    for (const x of hechas.hacia_atras) console.log('aciertos: hacia atrás ' + x.dias + ' días — ' + x.temas_dentro + ' de ' + x.temas_con_shorts + ' temas como se esperaba (' + x.pego_mas + ' pegaron más, ' + x.pego_menos + ' menos); dijo ' + x.dijo + ' %, pasó ' + x.paso + ' % (' + x.shorts + ' Shorts después; ' + x.nicho_antes + ' antes)');
  }
  hechas.proxima = (() => { const pend = fotos.map(f => f.slice(6, 16)).filter(d => !hechas.revisiones.some(r => r.fecha_prediccion === d)).sort()[0];
    return pend ? new Date(Date.parse(pend + 'T12:00:00Z') + REVISAR_D * 864e5).toISOString().slice(0, 10) : null; })();
  if (!PROBAR) fs.writeFileSync(F_TEMAS, JSON.stringify(hechas, null, 1) + '\n');
  if (!hechas.revisiones.length) console.log('aciertos: todavía no hay fotos de 14 días para revisar' + (hechas.proxima ? ' (la primera revisión: ' + hechas.proxima + ')' : ''));
})().catch(e => { console.error('aciertos: ' + e.message); process.exit(1); });
