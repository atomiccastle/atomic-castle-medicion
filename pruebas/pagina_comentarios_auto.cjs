// «Ultron contesta solo» en un navegador, con el código y el estilo de verdad de plantilla.html. Comentarios inventados. Sin Playwright se salta (dilo al reportar).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'plantilla.html'), 'utf8');
const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'));
const linea = n => { const i = html.indexOf('\nconst ' + n + ' = '); if (i < 0) throw new Error('falta ' + n); return html.slice(i + 1, html.indexOf('\n', i + 1)); };
const tramo = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); if (i < 0 || j < 0) throw new Error('falta ' + a); return html.slice(i, j); };
const codigo = ['el', '$', 'REDES', 'NOMBRE', 'ZONA', 'hora'].map(linea).join('\n') + '\n' + tramo('const edicionesCom = new Map();', 'function porContestar(d) {') + '\n' + tramo('let COM_TAB = "contestar"', 'function todosComentarios(d) {') + '\n' + tramo('function botonResponder(', 'const enlaceComentario');
let pw = null; for (const d of ['playwright', process.env.PLAYWRIGHT_DIR, 'C:/Users/ev3re/Documents/VideoHub/films/node_modules/playwright'].filter(Boolean)) { try { pw = require(d); break; } catch { /* el siguiente */ } }

const com = (id, texto, mas) => ({ id, red: 'youtube', video_id: 'v', video: 'Aparato inventado', enlace: 'https://www.youtube.com/watch?v=v', texto, me_gusta: 0, fecha: new Date(Date.now() - 36e5).toISOString(), pregunta: false, contestado: false, borrador: 'Respuesta inventada', auto: null, auto_motivo: null, ...mas });
const DATOS = { chat: { url: 'x', token: 'x' }, comentarios: { leido: new Date().toISOString(), no_se_leen: [],
  lista: [com('1', 'Una duda inventada', { auto: 'revisa', auto_motivo: 'duda_tecnica' }), com('2', 'Uno en la fila', { auto: 'publica' }), com('3', 'Uno descartado', { auto: 'descarta' })],
  auto: { prendido: false, contestoHoy: 5, descartoHoy: 9, fila: 1, aviso: null, historial: [
    { red: 'tiktok', video: 'Aparato inventado', enlace: 'https://www.tiktok.com/@x/video/1', comentario: 'Qué risa ' + 'larguísima'.repeat(12), respuesta: 'Gracias por contarlo', d: 'publicada', cuando: new Date().toISOString() },
    { red: 'facebook', video: null, enlace: null, comentario: '', respuesta: null, d: 'descarta', cuando: new Date().toISOString() }] } } };

test('prender pide dos toques, apagar uno; se ve lo que hizo y por qué te dejó cada uno', { skip: pw ? false : 'esta compu no tiene Playwright: no se pudo probar en un navegador' }, async () => {
  const nav = await pw.chromium.launch();
  try {
    const p = await nav.newPage({ viewport: { width: 390, height: 844 } }), errores = []; p.on('pageerror', e => errores.push(e.message));
    await p.setContent('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + css + '</style></head><body><main id="tablero"><div class="vista" id="vista-comentarios"></div></main></body></html>');
    await p.evaluate(({ codigo, D }) => {
      window.DATOS = D; window.pedidos = []; window.servidor = { prendido: false }; window.falla = false;
      const llama = async (d, ruta, b) => { if (b) window.pedidos.push([ruta, b]); if (ruta === '/estado-comentarios') return { publicadas: [], descartados: [] };
        if (window.falla) throw new Error('No hay conexión con Ultron.'); if (b) window.servidor = { prendido: b.prendido }; return window.servidor; };
      // sin almacenamiento en una página sin dirección
      const guarda = { getItem: () => null, setItem: () => {} };
      window.dibuja = new Function('llamaUltron', 'dibujaMas', 'gruposRepetidos', 'ideasDelPublico', 'localStorage', codigo + '\nreturn dibujaComentarios;')(llama, () => {}, () => ({ grupos: [] }), () => document.createElement('div'), guarda);
      window.dibuja(D);
    }, { codigo, D: DATOS });
    const sw = p.getByRole('switch'), sub = () => p.locator('.au-boton small').textContent(), pend = () => p.locator('.com-tab b').first().textContent();
    await p.locator('.b-tarjeta').waitFor();
    // Apagado: salen los dos sin resolver; el descartado no
    assert.equal(await sw.getAttribute('aria-checked'), 'false'); assert.equal(await sub(), 'Apagado: tú apruebas cada respuesta'); assert.equal(await pend(), '2');
    await sw.click(); assert.match(await sub(), /sin preguntarte\. Toca otra vez/); assert.deepEqual(await p.evaluate(() => window.pedidos), []);
    await sw.click(); await p.waitForFunction(() => document.querySelector('.au-boton').getAttribute('aria-checked') === 'true');
    assert.deepEqual(await p.evaluate(() => window.pedidos), [['/comentarios/auto', { prendido: true }]]);
    assert.equal(await sub(), 'Hoy contestó 5 y descartó 9'); assert.equal(await pend(), '1');
    assert.equal(await p.locator('.b-tarjeta .b-porque').textContent(), 'Te lo dejó a ti: es una duda técnica');
    // Lo que hizo
    await p.getByText('Ver lo que hizo').click(); assert.match(await p.locator('.au-lista').textContent(), /Gracias por contarlo/);
    for (const ancho of [320, 390, 430, 1280]) { await p.setViewportSize({ width: ancho, height: 844 });
      assert.equal(await p.evaluate(() => [...document.querySelectorAll('.au-caja *')].filter(e => e.offsetParent && !e.closest('.com-filtros') && e.getBoundingClientRect().right > innerWidth + 0.5).length), 0, 'ancho ' + ancho); }
    await p.setViewportSize({ width: 390, height: 844 }); if (process.env.FOTO) await p.screenshot({ path: process.env.FOTO });
    await p.locator('.au-caja .chip-filtro', { hasText: 'Descartó' }).click(); assert.match(await p.locator('.au-lista').textContent(), /\(sin texto\)/);
    // Si Ultron no contesta, sigue como estaba y lo dice
    await p.evaluate(() => { window.falla = true; }); await sw.click(); await p.waitForFunction(() => /No se pudo cambiar/.test(document.querySelector('.au-boton small').textContent));
    assert.equal(await sw.getAttribute('aria-checked'), 'true');
    // Apagar: un toque
    await p.evaluate(() => { window.falla = false; }); await sw.click(); await p.waitForFunction(() => document.querySelector('.au-boton').getAttribute('aria-checked') === 'false');
    assert.equal(await pend(), '2'); assert.deepEqual(errores, []);
  } finally { await nav.close(); }
});
