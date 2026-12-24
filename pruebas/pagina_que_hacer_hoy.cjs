// «Qué hacer hoy» de Rivales salía cortado en el teléfono (24-dic-2026): los botones «Hacer con otra pieza» y «Consejo» juntos
// no cabían en la columna del texto, la columna crecía para darles lugar y el título y «Consejo» quedaban fuera de la tarjeta.
// Aquí se arma la sección con el código de verdad de plantilla.html (seccionQueHacer y accionesRival) y su estilo de verdad,
// en un navegador, y se mide en varios anchos que nada se salga de su fila. Los videos son inventados.
// Necesita Playwright; si esta compu no lo tiene, la prueba se salta (dilo al reportar: no quedó comprobado).
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(RAIZ, 'plantilla.html'), 'utf8');

// Una función o constante de plantilla.html, tal cual está escrita
function toma(nombre) {
  let i = html.indexOf('\nfunction ' + nombre + '(');
  if (i >= 0) { const linea = html.slice(i + 1, html.indexOf('\n', i + 1)); return /\}\s*$/.test(linea) ? linea : html.slice(i + 1, html.indexOf('\n}', i) + 2); }   // una función de una sola línea, o hasta su llave de cierre
  i = html.indexOf('\nconst ' + nombre + ' = ');
  if (i < 0) throw new Error('falta ' + nombre + ' en plantilla.html');
  const linea = html.slice(i + 1, html.indexOf('\n', i + 1));
  return /\{\s*$/.test(linea) ? html.slice(i + 1, html.indexOf('\n};', i) + 3) : linea;
}
// El estilo de la página, con sus letras metidas en el mismo texto (así el ancho de los botones es el de verdad)
function estilo() {
  const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'));
  return css.replace(/url\("([\w-]+\.ttf)"\)/g, (_, f) => 'url(data:font/ttf;base64,' + fs.readFileSync(path.join(RAIZ, 'estaticos', f)).toString('base64') + ')');
}
function playwright() {
  for (const d of ['playwright', process.env.PLAYWRIGHT_DIR, 'C:/Users/ev3re/Documents/VideoHub/films/node_modules/playwright'].filter(Boolean)) { try { return require(d); } catch { /* el siguiente */ } }
  return null;
}

// Cuatro filas inventadas, una por cada juego de botones: «Hacer con otra pieza» + «Consejo» (el más ancho), «+ Banco» + «Consejo»,
// «Tarjeta» + «Consejo» y «Hacer» + «Consejo». Un número de veces largo y un título de una sola línea, a propósito.
const LISTA = [
  { video: { id: 'aaaaaaaaaaa', titulo: 'El truco escondido de la peladora de papas de feria que nadie te había enseñado', canal: 'Canal inventado uno', vistas: 39900, veces: 22, idioma: 'es' }, rec: { accion: 'otra_pieza', n: 7, texto: 'inventado' } },
  { video: { id: 'bbbbbbbbbbb', titulo: 'How the water rocket parachute opens by itself at the very top', canal: 'Made-up channel two', vistas: 130000, veces: 3682, idioma: 'en' }, rec: { accion: 'agregar', texto: 'inventado' } },
  { video: { id: 'ccccccccccc', titulo: 'El cohete de agua', canal: 'Canal tres', vistas: 17600, veces: 8.1, idioma: 'es' }, rec: { accion: 'en_camino', n: 9, etapa: 'Cuadros de escenas', texto: 'inventado' } },
  { video: { id: 'ddddddddddd', titulo: 'Por qué el paracaídas del cohete de agua no se enreda al abrirse', canal: 'Canal inventado cuatro', vistas: 5200, veces: 5.4, idioma: 'es' }, rec: { accion: 'hacer', n: 12, texto: 'inventado' } },
];
const PIEZAS = ['el', 'PREF', 'compacto', 'nivelDeVeces', 'sinHashtags', 'medidorH', 'portadaDe', 'miniYouTube', 'etiquetaRec', 'botonHub', 'accionesRival', 'PISO_SIN_DATO', 'pisoDeVistas', 'seccionQueHacer'];
const ANCHOS = [320, 360, 375, 390, 430, 700, 1280];   // teléfonos chicos y grandes, tableta y compu

// Lo que se mide de cada fila, dentro del navegador
function mideFilas() {
  const R = x => Math.round(x * 10) / 10, caja = e => e.getBoundingClientRect();
  return { anchoPagina: document.documentElement.scrollWidth, anchoPantalla: innerWidth, filas: [...document.querySelectorAll('.rh-item')].map(f => {
    const c = caja(f), e = getComputedStyle(f), izq = c.left + parseFloat(e.paddingLeft), der = c.right - parseFloat(e.paddingRight);
    const fuera = [...f.querySelectorAll('*')].filter(x => !x.hidden && x.offsetParent !== null && !x.closest('.medidor-h') && (caja(x).right > der + 0.5 || caja(x).left < izq - 0.5))
      .map(x => x.className.split(' ')[0] + ' ' + R(caja(x).left) + '→' + R(caja(x).right));
    const foto = caja(f.querySelector('.mini-enlace')), acc = caja(f.querySelector('.rh-acc')), veces = caja(f.querySelector('.rh-veces b'));
    return { veces: f.querySelector('.rh-veces b').textContent, limites: R(izq) + '→' + R(der), fuera,
      botonesSobreFoto: acc.left < foto.right - 0.5 && acc.right > foto.left + 0.5 && acc.top < foto.bottom - 0.5 && acc.bottom > foto.top + 0.5,
      numeroSobreFoto: veces.right > foto.left + 0.5 && veces.bottom > foto.top + 0.5 && veces.top < foto.bottom - 0.5,
      botones: [...f.querySelectorAll('.rh-bots > *')].length };
  }) };
}

const pw = playwright();
test('«Qué hacer hoy»: en ningún ancho se sale nada de su fila ni los botones tapan la foto', { skip: pw ? false : 'esta compu no tiene Playwright: no se pudo medir en un navegador' }, async () => {
  const navegador = await pw.chromium.launch();
  try {
    const pagina = await navegador.newPage({ viewport: { width: 390, height: 900 } });
    await pagina.route('**/*', r => r.abort());   // las fotos de los videos no se piden: los ids son inventados
    await pagina.setContent('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + estilo()
      + '</style></head><body><main id="tablero"><div class="vista" data-vista="rivales" id="vista-rivales"></div></main></body></html>');
    await pagina.evaluate(({ codigo, lista }) => {
      // Lo único que no es de la página: de dónde sale la lista y si hay conexión (con conexión salen todos los botones)
      const quePegaHoy = () => lista, tarjetaParaRival = () => null, idsEnBancoRival = () => new Set(), conUltron = () => true, CONSEJOS_RIVAL = new Map();
      const seccion = new Function('quePegaHoy', 'tarjetaParaRival', 'idsEnBancoRival', 'conUltron', 'CONSEJOS_RIVAL', codigo + '\nreturn seccionQueHacer({ ideas: {} }, {});')(quePegaHoy, tarjetaParaRival, idsEnBancoRival, conUltron, CONSEJOS_RIVAL);
      document.getElementById('vista-rivales').append(seccion);
    }, { codigo: PIEZAS.map(toma).join('\n'), lista: LISTA });
    await pagina.evaluate(() => document.fonts.ready);
    for (const ancho of ANCHOS) {
      await pagina.setViewportSize({ width: ancho, height: 900 });
      const m = await pagina.evaluate(mideFilas);
      assert.equal(m.filas.length, LISTA.length, 'ancho ' + ancho + ': deben salir las ' + LISTA.length + ' filas');
      assert.ok(m.anchoPagina <= m.anchoPantalla, 'ancho ' + ancho + ': la página no debe ser más ancha que la pantalla (' + m.anchoPagina + ')');
      for (const f of m.filas) {
        assert.equal(f.botones, 2, 'ancho ' + ancho + ', fila ' + f.veces + ': deben salir sus dos botones');
        assert.deepEqual(f.fuera, [], 'ancho ' + ancho + ', fila ' + f.veces + ': se sale de la fila (' + f.limites + ')');
        assert.equal(f.botonesSobreFoto, false, 'ancho ' + ancho + ', fila ' + f.veces + ': los botones tapan la foto');
      }
    }
  } finally { await navegador.close(); }
});
