// «Tu lugar en cada red» de Rivales, interactivo (24-dic-2026): tocar una red abre su lista completa, tocar una cuenta dice cuánto
// falta para pasarla, un deslizador mueve tu barra y tu lugar, y junto al lugar sale una flecha si subiste o bajaste.
// Aquí se arma la sección con el código de verdad de plantilla.html y su estilo de verdad, en un navegador, y se usa como la usaría
// una persona, en varios anchos de pantalla. Las cuentas y los números son inventados.
// Necesita Playwright; si esta compu no lo tiene, la prueba se salta (dilo al reportar: no quedó comprobado).
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(RAIZ, 'plantilla.html'), 'utf8');

// Una función o constante de plantilla.html, tal cual está escrita
function toma(nombre) {
  let i = html.indexOf('\nfunction ' + nombre + '(');
  if (i >= 0) { const linea = html.slice(i + 1, html.indexOf('\n', i + 1)); return /\}\s*$/.test(linea) ? linea : html.slice(i + 1, html.indexOf('\n}', i) + 2); }
  i = html.indexOf('\nconst ' + nombre + ' = ');
  if (i < 0) throw new Error('falta ' + nombre + ' en plantilla.html');
  const linea = html.slice(i + 1, html.indexOf('\n', i + 1));
  return /\{\s*$/.test(linea) ? html.slice(i + 1, html.indexOf('\n};', i) + 3) : linea;
}
function estilo() {
  const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'));
  return css.replace(/url\("([\w-]+\.ttf)"\)/g, (_, f) => 'url(data:font/ttf;base64,' + fs.readFileSync(path.join(RAIZ, 'estaticos', f)).toString('base64') + ')');
}
function playwright() {
  for (const d of ['playwright', process.env.PLAYWRIGHT_DIR, 'C:/Users/ev3re/Documents/VideoHub/films/node_modules/playwright'].filter(Boolean)) { try { return require(d); } catch { /* el siguiente */ } }
  return null;
}

// Una red inventada: «cuantas» cuentas con vistas que van bajando, y «Canal propio» en el lugar que se pida
function red(cuantas, lugar, tope, extra = {}) {
  const tabla = [];
  for (let i = 1; i <= cuantas; i++) {
    const normal = Math.round(tope / Math.pow(1.6, i - 1) * 10) / 10;
    tabla.push(i === lugar ? { nombre: 'Canal propio', normal, yo: true } : { nombre: i % 4 === 0 ? 'Cuenta inventada número ' + i + ' con un nombre de los largos' : 'Cuenta ' + i, normal });
  }
  return { lugar, de: cuantas, normal: tabla[lugar - 1].normal, siguiente: lugar > 1 ? tabla[lugar - 2] : null, nota: null, tabla, mov: null, ...extra };
}
const POS = { leido: '2026-01-03T10:00:00Z', redes: {
  facebook: red(3, 1, 9000, { mov: { dia: '2026-01-02', hace: 1, cambio: 0, pasaste: [], te_pasaron: [] } }),
  instagram: red(12, 7, 480000, { mov: { dia: '2026-01-02', hace: 1, cambio: 2, pasaste: ['Cuenta 8', 'Cuenta 9'], te_pasaron: [] } }),
  tiktok: red(22, 11, 740000, { mov: { dia: '2026-01-01', hace: 2, cambio: -1, pasaste: [], te_pasaron: ['Cuenta 10'] }, nota: 'Una nota inventada sobre este número.' }),
  youtube: red(30, 9, 1100000) } };
const PIEZAS = ['el', 'PREF', 'compacto', 'NOMBRE', 'lugarEnRed', 'lugarCon', 'contraCuenta', 'fraseContra', 'PASOS_LUGAR', 'escalaDeLugares', 'pasoDeValor', 'valorDePaso', 'redondoDeLugar',
  'fraseDeLugar', 'fraseDeMovimiento', 'LUGARES_UI', 'colocaPanelDeLugar', 'panelDeLugar', 'seccionLugares'];
const ANCHOS = [320, 360, 390, 430, 700, 1280];

// Lo que se mide de la sección, dentro del navegador
function mide() {
  const R = x => Math.round(x * 10) / 10, caja = e => { const c = e.getBoundingClientRect(); return { izq: R(c.left), der: R(c.right), arriba: R(c.top), abajo: R(c.bottom), ancho: R(c.width) }; };
  const rej = document.querySelector('.lugares-r'), panel = document.querySelector('.lugar-panel'), lista = panel && panel.querySelector('.lp-lista');
  const tarjetas = [...rej.querySelectorAll(':scope > .lugar')].map(t => ({ red: t.dataset.red, abierta: t.getAttribute('aria-expanded'), ...caja(t), flecha: t.querySelector('.lugar-mov')?.textContent || null,
    claseFlecha: t.querySelector('.lugar-mov')?.className || null, lugar: t.querySelector('.lugar-n b').textContent }));
  const sale = { anchoPagina: document.documentElement.scrollWidth, anchoPantalla: innerWidth, rej: caja(rej), tarjetas, paneles: document.querySelectorAll('.lugar-panel').length, panel: null };
  if (panel) {
    const p = caja(panel), e = getComputedStyle(panel), izq = p.izq + parseFloat(e.paddingLeft), der = p.der - parseFloat(e.paddingRight), l = lista.getBoundingClientRect(), mia = panel.querySelector('.lp-li.yo');
    sale.panel = { red: panel.dataset.red, ...p, titulo: panel.querySelector('.lp-cab h4').textContent, mov: panel.querySelector('.lp-mov')?.textContent || null,
      numero: panel.querySelector('.lp-num').textContent, frase: panel.querySelector('.lp-frase').textContent, volver: !panel.querySelector('.lp-volver').hidden, regla: panel.querySelector('.lp-sim input').value,
      fuera: [...panel.querySelectorAll('*')].filter(x => !x.hidden && x.offsetParent !== null && !x.closest('.lp-lista') && (x.getBoundingClientRect().right > der + 0.5 || x.getBoundingClientRect().left < izq - 0.5)).map(x => x.className || x.tagName),
      fueraDeLaLista: [...lista.querySelectorAll('*')].filter(x => x.offsetParent !== null && (x.getBoundingClientRect().right > l.right + 0.5 || x.getBoundingClientRect().left < l.left - 0.5)).map(x => x.className || x.tagName),
      filas: [...lista.querySelectorAll('.lp-li')].map(li => ({ lugar: li.querySelector('.lp-l').textContent, nombre: li.querySelector('.lp-n').textContent, yo: li.classList.contains('yo'), detalle: li.querySelector('.lp-d')?.textContent || null })),
      miFilaALaVista: mia.getBoundingClientRect().top >= l.top - 1 && mia.getBoundingClientRect().bottom <= l.bottom + 1, anchoMiBarra: R(mia.querySelector('.lp-b i').getBoundingClientRect().width),
      altoLista: R(l.height), altoPantalla: innerHeight };
  }
  return sale;
}

const pw = playwright();
test('«Tu lugar en cada red»: se abre la lista de una red, se toca una cuenta y se mueve el deslizador, sin que nada se salga', { skip: pw ? false : 'esta compu no tiene Playwright: no se pudo probar en un navegador' }, async () => {
  const navegador = await pw.chromium.launch();
  try {
    const pagina = await navegador.newPage({ viewport: { width: 390, height: 844 } });
    const errores = []; pagina.on('pageerror', e => errores.push(e.message));
    await pagina.setContent('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + estilo()
      + '</style></head><body><main id="tablero"><div class="vista" data-vista="rivales" id="vista-rivales"></div></main></body></html>');
    await pagina.evaluate(({ codigo, pos }) => {
      // Lo único que no es de la página: la hora de «Última vez»
      const hora = () => 'una hora inventada';
      const seccionLugares = new Function('hora', codigo + '\nreturn seccionLugares;')(hora);
      window.dibuja = () => document.getElementById('vista-rivales').replaceChildren(seccionLugares({ posiciones: pos }));
      window.dibuja();
    }, { codigo: PIEZAS.map(toma).join('\n'), pos: POS });
    await pagina.evaluate(() => document.fonts.ready);
    const cuadro = () => pagina.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const tarjeta = r => pagina.locator('.lugar[data-red="' + r + '"]'), fila = n => pagina.locator('.lp-li:not(.yo) .lp-fila', { hasText: n }).first();

    // Cerradas: las cuatro tarjetas, sin lista, y la flecha solo donde hubo cambio
    let m = await pagina.evaluate(mide);
    assert.deepEqual(m.tarjetas.map(t => t.red), ['facebook', 'instagram', 'tiktok', 'youtube']); assert.equal(m.paneles, 0);
    assert.deepEqual(m.tarjetas.map(t => t.flecha), [null, '▲ 2', '▼ 1', null]);
    assert.match(m.tarjetas[1].claseFlecha, /sube/); assert.match(m.tarjetas[2].claseFlecha, /baja/);
    assert.deepEqual(m.tarjetas.map(t => t.abierta), ['false', 'false', 'false', 'false']);

    for (const ancho of ANCHOS) {
      await pagina.setViewportSize({ width: ancho, height: 844 }); await cuadro();
      const cerrada = await pagina.evaluate(mide);
      assert.equal(cerrada.paneles, 0, 'ancho ' + ancho + ': empieza cerrada');
      await tarjeta('youtube').click(); await cuadro();
      m = await pagina.evaluate(mide);
      const donde = 'ancho ' + ancho + ': ';
      assert.equal(m.paneles, 1, donde + 'al tocar YouTube se abre su lista'); assert.equal(m.panel.red, 'youtube');
      assert.deepEqual(m.tarjetas.map(t => t.abierta), ['false', 'false', 'false', 'true']);
      assert.equal(m.panel.titulo, 'YouTube: vas en el lugar 9 de 30'); assert.equal(m.panel.mov, null, donde + 'sin medición anterior no dice nada de ayer');
      // La lista va debajo de la fila de su tarjeta, a todo lo ancho, y las tarjetas no cambian de tamaño al abrirla
      const yt = m.tarjetas[3], misma = m.tarjetas.filter(t => t.arriba === yt.arriba), abajo = m.tarjetas.filter(t => t.arriba > yt.arriba);
      assert.ok(m.panel.arriba >= Math.max(...misma.map(t => t.abajo)) - 0.5, donde + 'la lista va debajo de la fila de YouTube');
      for (const t of abajo) assert.ok(t.arriba >= m.panel.abajo - 0.5, donde + 'las tarjetas de la fila siguiente van debajo de la lista');
      assert.ok(Math.abs(m.panel.izq - m.rej.izq) < 1 && Math.abs(m.panel.der - m.rej.der) < 1, donde + 'la lista va a todo lo ancho (' + m.panel.izq + '→' + m.panel.der + ' contra ' + m.rej.izq + '→' + m.rej.der + ')');
      assert.deepEqual(m.tarjetas.map(t => t.ancho), cerrada.tarjetas.map(t => t.ancho), donde + 'las tarjetas no cambian de ancho al abrir la lista');
      assert.ok(m.anchoPagina <= m.anchoPantalla, donde + 'la página no debe ser más ancha que la pantalla (' + m.anchoPagina + ')');
      assert.deepEqual(m.panel.fuera, [], donde + 'algo se sale del panel'); assert.deepEqual(m.panel.fueraDeLaLista, [], donde + 'algo se sale de la lista');
      // Todas las cuentas, en orden, con «Tú» en tu lugar y a la vista
      assert.equal(m.panel.filas.length, 30, donde + 'salen las 30 cuentas'); assert.deepEqual(m.panel.filas.map(f => +f.lugar), Array.from({ length: 30 }, (_, i) => i + 1));
      assert.deepEqual(m.panel.filas.map((f, i) => f.yo ? i + 1 : 0).filter(Boolean), [9], donde + 'tu fila va en el lugar 9'); assert.match(m.panel.filas[8].nombre, /^Tú/);
      assert.equal(m.panel.miFilaALaVista, true, donde + 'tu fila queda a la vista en la lista'); assert.ok(m.panel.altoLista < m.panel.altoPantalla * 0.6, donde + 'la lista no se come la pantalla');
      assert.equal(m.panel.frase, 'Es lo que hacen normalmente tus videos hoy.'); assert.equal(m.panel.volver, false);

      // Tocar una cuenta de arriba dice cuánto falta; una de abajo, por cuánto le ganas; solo una abierta a la vez
      await fila('Cuenta 7').click(); m = await pagina.evaluate(mide);
      assert.match(m.panel.filas[6].detalle, /^Hoy te faltan [\d,]+ vistas por video para pasarla\.$/, donde + 'cuenta de arriba');
      await fila('Cuenta 10').click(); m = await pagina.evaluate(mide);
      assert.match(m.panel.filas[9].detalle, /^Hoy le ganas por [\d,]+ vistas por video\.$/, donde + 'cuenta de abajo'); assert.equal(m.panel.filas.filter(f => f.detalle).length, 1, donde + 'solo una cuenta abierta a la vez');
      assert.deepEqual(m.panel.fueraDeLaLista, [], donde + 'la frase de la cuenta se sale de la lista');
      await fila('Cuenta 10').click(); m = await pagina.evaluate(mide);
      assert.equal(m.panel.filas.filter(f => f.detalle).length, 0, donde + 'tocarla otra vez la cierra');

      // El deslizador: hasta arriba eres el primero; hasta abajo, el último; «Volver a hoy» regresa todo
      const barraHoy = m.panel.anchoMiBarra;
      await pagina.locator('.lp-sim input').focus(); await pagina.keyboard.press('End'); m = await pagina.evaluate(mide);
      assert.equal(m.panel.frase, 'Serías el primer lugar de 30: pasarías a 8 cuentas.', donde + 'deslizador hasta arriba'); assert.equal(m.panel.volver, true);
      assert.equal(m.panel.filas[0].yo, true); assert.deepEqual(m.panel.filas.map(f => +f.lugar), Array.from({ length: 30 }, (_, i) => i + 1), donde + 'los lugares se vuelven a numerar');
      assert.ok(m.panel.anchoMiBarra > barraHoy, donde + 'tu barra crece'); assert.equal(m.panel.miFilaALaVista, true, donde + 'tu fila sigue a la vista'); assert.match(m.panel.numero, /^[\d,]+ vistas por video$/);
      await pagina.keyboard.press('Home'); m = await pagina.evaluate(mide);
      assert.equal(m.panel.frase, 'Bajarías al lugar 30 de 30.', donde + 'deslizador hasta abajo'); assert.equal(m.panel.filas[29].yo, true); assert.ok(m.panel.anchoMiBarra < barraHoy); assert.equal(m.panel.miFilaALaVista, true);
      assert.deepEqual(m.panel.fuera, [], donde + 'con el deslizador movido algo se sale del panel');
      await pagina.locator('.lp-volver').click(); m = await pagina.evaluate(mide);
      assert.equal(m.panel.frase, 'Es lo que hacen normalmente tus videos hoy.'); assert.equal(m.panel.volver, false); assert.equal(m.panel.filas[8].yo, true); assert.equal(m.panel.anchoMiBarra, barraHoy);
      assert.equal(m.panel.numero, POS.redes.youtube.normal.toLocaleString('es-MX', { maximumFractionDigits: 0 }) + ' vistas por video');

      // Otra red cierra la anterior; la misma otra vez, la cierra
      await tarjeta('instagram').click(); await cuadro(); m = await pagina.evaluate(mide);
      assert.equal(m.paneles, 1, donde + 'una sola lista abierta'); assert.equal(m.panel.red, 'instagram'); assert.equal(m.panel.mov, 'Desde ayer subiste 2 lugares: pasaste a Cuenta 8 y Cuenta 9.');
      assert.equal(m.panel.filas.length, 12); assert.deepEqual(m.tarjetas.map(t => t.abierta), ['false', 'true', 'false', 'false']);
      const ig = m.tarjetas[1];
      assert.ok(m.panel.arriba >= Math.max(...m.tarjetas.filter(t => t.arriba === ig.arriba).map(t => t.abajo)) - 0.5, donde + 'la lista de Instagram va debajo de su fila');
      for (const t of m.tarjetas.filter(t => t.arriba > ig.arriba)) assert.ok(t.arriba >= m.panel.abajo - 0.5, donde + 'las tarjetas de abajo quedan debajo de la lista de Instagram');
      await tarjeta('instagram').click(); await cuadro(); m = await pagina.evaluate(mide);
      assert.equal(m.paneles, 0, donde + 'tocar la misma red la cierra'); assert.deepEqual(m.tarjetas.map(t => t.abierta), ['false', 'false', 'false', 'false']);
      assert.deepEqual(m.tarjetas.map(t => t.ancho), cerrada.tarjetas.map(t => t.ancho), donde + 'al cerrar todo queda como estaba');
    }

    // Con la lista abierta, cambiar el ancho de la pantalla la deja debajo de su fila
    await pagina.setViewportSize({ width: 1280, height: 844 }); await cuadro();
    await tarjeta('facebook').click(); await cuadro();
    for (const ancho of [390, 1280, 320]) {
      await pagina.setViewportSize({ width: ancho, height: 844 }); await cuadro(); await cuadro();
      m = await pagina.evaluate(mide);
      const fb = m.tarjetas[0];
      assert.equal(m.paneles, 1); assert.ok(m.panel.arriba >= Math.max(...m.tarjetas.filter(t => t.arriba === fb.arriba).map(t => t.abajo)) - 0.5, 'al pasar a ' + ancho + ' la lista sigue debajo de su fila');
      for (const t of m.tarjetas.filter(t => t.arriba > fb.arriba)) assert.ok(t.arriba >= m.panel.abajo - 0.5, 'al pasar a ' + ancho + ' las tarjetas de abajo quedan debajo de la lista');
      assert.ok(m.anchoPagina <= m.anchoPantalla, 'al pasar a ' + ancho + ' la página no se ensancha');
    }
    // En primer lugar: nadie arriba, y la frase de ayer cuando no hubo cambio
    assert.equal(m.panel.titulo, 'Facebook: vas en el lugar 1 de 3'); assert.equal(m.panel.mov, 'Desde ayer sigues en el mismo lugar.'); assert.equal(m.panel.filas[0].yo, true);

    // Si la página se vuelve a dibujar con datos nuevos, la lista abierta no se cierra sola
    await pagina.evaluate(() => window.dibuja()); await cuadro(); await cuadro(); m = await pagina.evaluate(mide);
    assert.equal(m.paneles, 1, 'al redibujar, la lista sigue abierta'); assert.equal(m.panel.red, 'facebook'); assert.equal(m.tarjetas[0].abierta, 'true');
    await pagina.locator('.lp-x').click(); await cuadro(); m = await pagina.evaluate(mide);
    assert.equal(m.paneles, 0, '«Cerrar» la cierra');
    await pagina.evaluate(() => window.dibuja()); await cuadro(); await cuadro();
    assert.equal((await pagina.evaluate(mide)).paneles, 0, 'cerrada se queda cerrada al redibujar');

    // «Ojo con este número» se abre sin abrir la lista; con el teclado también se abre
    await pagina.locator('.lugar[data-red="tiktok"] summary').click(); await cuadro(); m = await pagina.evaluate(mide);
    assert.equal(m.paneles, 0, 'abrir la nota de una tarjeta no abre su lista');
    await tarjeta('tiktok').focus(); await pagina.keyboard.press('Enter'); await cuadro(); m = await pagina.evaluate(mide);
    assert.equal(m.paneles, 1); assert.equal(m.panel.red, 'tiktok'); assert.equal(m.panel.mov, 'Desde hace 2 días bajaste 1 lugar: te pasó Cuenta 10.');
    assert.deepEqual(errores, [], 'la página no debe dar errores');
  } finally { await navegador.close(); }
});
