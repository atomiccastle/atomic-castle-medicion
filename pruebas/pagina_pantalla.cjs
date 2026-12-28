// El menú de abajo «flotando» a media pantalla en el iPhone (24-dic-2026, dos fotos del usuario). Después de cerrar el teclado, el iPhone
// (iOS 26) a veces se queda con las medidas de cuando el teclado estaba abierto: lo que se ve sigue «recortado» y corrido hacia abajo
// respecto a la página, así que la barra de arriba queda escondida y el menú de abajo, a media pantalla.
// corridaDePantalla() dice cuántos puntos hay que bajar cada barra para regresarla a su orilla: { arriba, abajo }.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'plantilla.html'), 'utf8');
function saca(nombre) {
  const i = html.indexOf('function ' + nombre + '(');
  const fuente = i < 0 ? 'function ' + nombre + '() { throw new Error("falta ' + nombre + ' en plantilla.html"); }' : html.slice(i, html.indexOf('\n}', i) + 2);
  return new Function(fuente + ';return ' + nombre)();
}
const corridaDePantalla = saca('corridaDePantalla'), abreTeclado = saca('abreTeclado'), anotaCorrida = saca('anotaCorrida'), textoDePantalla = saca('textoDePantalla');
const NADA = { arriba: 0, abajo: 0 };

test('con la pantalla en su lugar no hay nada que acomodar', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: 0, height: 812, scale: 1 }, 812), NADA);
  assert.deepEqual(corridaDePantalla({ offsetTop: 0.4, height: 812, scale: 1 }, 812), NADA);   // menos de un punto: redondeo del teléfono
  assert.deepEqual(corridaDePantalla(null, 812), NADA); assert.deepEqual(corridaDePantalla(undefined, 812), NADA);   // navegador sin ese dato
  assert.deepEqual(corridaDePantalla({ offsetTop: -30, height: 812, scale: 1 }, 812), NADA);   // el rebote al jalar la página hacia abajo
});

test('teclado cerrado y pantalla corrida hacia abajo: las dos barras bajan lo mismo que se corrió', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: 300, height: 812, scale: 1 }, 812), { arriba: 300, abajo: 300 });
  assert.deepEqual(corridaDePantalla({ offsetTop: 24.5, height: 812, scale: 1 }, 812), { arriba: 24.5, abajo: 24.5 });
});

test('la página se quedó con el alto de cuando estaba el teclado: solo baja el menú de abajo, hasta la orilla que sí se ve', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: 0, height: 812, scale: 1 }, 476), { arriba: 0, abajo: 336 });
  assert.deepEqual(corridaDePantalla({ offsetTop: 100, height: 956, scale: 1 }, 625), { arriba: 100, abajo: 431 });   // y además corrida
});

// El caso de las fotos: nadie escribe, pero el iPhone sigue dando lo que se ve recortado (como con teclado) y corrido.
// La pantalla de verdad mide lo que la página; las dos barras bajan lo que se corrió.
test('el iPhone se quedó con las medidas del teclado y nadie está escribiendo: las dos barras bajan lo que se corrió', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: 340, height: 616, scale: 1 }, 956, false), { arriba: 340, abajo: 340 });
  assert.deepEqual(corridaDePantalla({ offsetTop: 120, height: 616, scale: 1 }, 956, false), { arriba: 120, abajo: 120 });   // a medio camino al mover la página
  assert.deepEqual(corridaDePantalla({ offsetTop: 24, height: 932, scale: 1 }, 956), { arriba: 24, abajo: 24 });   // la variante de 24 puntos de los reportes de iOS 26
  assert.deepEqual(corridaDePantalla({ offsetTop: 0, height: 616, scale: 1 }, 956, false), NADA);   // trabado pero con la página hasta arriba: las barras ya están en su orilla
});

test('escribiendo (teclado abierto de verdad) no se mueve nada: lo que se ve cabe dentro de la página aunque esté recorrido', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: 120, height: 476, scale: 1 }, 812, true), NADA);
  assert.deepEqual(corridaDePantalla({ offsetTop: 336, height: 476, scale: 1 }, 812, true), NADA);
  assert.deepEqual(corridaDePantalla({ offsetTop: 300, height: 812, scale: 1 }, 812, true), { arriba: 300, abajo: 300 });   // con un campo tocado pero sin recorte: está corrida
});

test('con la página agrandada con los dedos no se mueve nada', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: 300, height: 541, scale: 1.5 }, 812), NADA);
});

test('datos raros no truenan ni mueven nada', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: NaN, height: 812, scale: 1 }, 812), NADA);
  assert.deepEqual(corridaDePantalla({ offsetTop: 300, height: 812, scale: 1 }, NaN), NADA);
  assert.deepEqual(corridaDePantalla({}, 812), NADA);
});

test('abreTeclado: solo un campo de texto abre el teclado; una casilla, un botón o una lista no', () => {
  for (const el of [{ tagName: 'TEXTAREA' }, { tagName: 'INPUT', type: 'text' }, { tagName: 'INPUT', type: 'search' }, { tagName: 'INPUT', type: 'password' }, { tagName: 'INPUT', type: 'number' },
    { tagName: 'INPUT' }, { tagName: 'input', type: 'TEXT' }, { tagName: 'DIV', isContentEditable: true }]) assert.equal(abreTeclado(el), true, JSON.stringify(el));
  for (const el of [null, undefined, {}, { tagName: 'BODY' }, { tagName: 'BUTTON' }, { tagName: 'A' }, { tagName: 'SELECT' }, { tagName: 'INPUT', type: 'checkbox' }, { tagName: 'INPUT', type: 'radio' },
    { tagName: 'INPUT', type: 'range' }, { tagName: 'INPUT', type: 'file' }, { tagName: 'INPUT', type: 'submit' }, { tagName: 'INPUT', type: 'date' }, { tagName: 'IFRAME' }]) assert.equal(abreTeclado(el), false, JSON.stringify(el));
});

// El registro: no se puede ver el teléfono del usuario desde la compu, así que la página guarda las medidas con que halló la pantalla corrida
test('anotaCorrida y textoDePantalla: cuántas veces van y con qué medidas (alto de la página / alto de lo que se ve / cuánto se corrió)', () => {
  const uno = anotaCorrida(null, { offsetTop: 339.6, height: 616.33, scale: 1 }, 956);
  assert.deepEqual(uno, { veces: 1, alto: 956, ve: 616, corre: 340 });
  assert.equal(textoDePantalla(uno), 'Pantalla corrida 1 vez · 956/616/340');
  const dos = anotaCorrida(uno, { offsetTop: 0, height: 956, scale: 1 }, 625);
  assert.deepEqual(dos, { veces: 2, alto: 625, ve: 956, corre: 0 });
  assert.equal(textoDePantalla(dos), 'Pantalla corrida 2 veces · 625/956/0');
  assert.deepEqual(anotaCorrida({ veces: 'x' }, null, NaN), { veces: 1, alto: 0, ve: 0, corre: 0 });   // datos raros no truenan
  for (const r of [null, undefined, {}, { veces: 0 }]) assert.equal(textoDePantalla(r), '');
});

test('el acomodo sabe si se está escribiendo, se revisa al tocar un campo y solo se anota la pantalla que se quedó corrida', () => {
  assert.match(html, /corridaDePantalla\(vv, innerHeight, abreTeclado\(document\.activeElement\)\)/);
  assert.match(html, /addEventListener\("focusin", e => \{ if \(abreTeclado\(e\.target\)\) corridaAnotada = false; acomodaBarras\(\); \}\)/);
  assert.match(html, /if \(abreTeclado\(document\.activeElement\) \|\| !acomodaBarras\(\)\) return;/);   // el empujón, solo sin teclado
  // Cerrar el teclado deja la pantalla corrida un instante aunque el iPhone no falle: se anota solo si sigue corrida poco después
  assert.match(html, /setTimeout\(\(\) => \{ if \(!corridaAnotada && document\.documentElement\.classList\.contains\("corrida"\)\) \{ corridaAnotada = true; guardaCorrida\(\); \} \}, 1500\)/);
  assert.match(html, /<p class="pie-dx" id="pantalla-dx" hidden><\/p>/);
});

// 28-dic-2026, otra foto del usuario: el menú ya estaba en su orilla, pero la barra «Aceptar video final» flotaba encima del video.
// Las barras pegadas de adentro (y el fondo) también tienen que bajar lo que se corrió la pantalla. Se mide en un navegador con el
// estilo de verdad: con la pantalla corrida, cada cosa debe quedar exactamente esos puntos más abajo que sin correr.
function playwright() {
  for (const d of ['playwright', process.env.PLAYWRIGHT_DIR, 'C:/Users/ev3re/Documents/VideoHub/films/node_modules/playwright'].filter(Boolean)) { try { return require(d); } catch { /* el siguiente */ } }
  return null;
}
const pw = playwright();
test('pantalla corrida: las barras pegadas, los avisos y el fondo bajan igual que el menú, y al final de la página no se salen de su lugar', { skip: pw ? false : 'esta compu no tiene Playwright: no se pudo medir en un navegador' }, async () => {
  const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>')), CORRE = 346;
  const navegador = await pw.chromium.launch();
  try {
    for (const [width, height] of [[390, 844], [440, 956], [1280, 900]]) for (const barra of ['hed-barra', 'b-acciones', 'u-forma']) {
      const pagina = await navegador.newPage({ viewport: { width, height } });
      await pagina.setContent('<style>' + css + '*{animation:none!important;transition:none!important}</style><div id="fondo-fx"></div><main style="display:block"><div id="caja"><div style="height:3000px"></div><div class="' + barra + '" id="b"><button>Uno</button></div></div><div style="height:900px"></div></main>'
        + '<nav class="pestanas"><a>Inicio</a></nav><div class="aviso-deslizar">a</div><div class="hed-aviso">a</div><div class="hed-comp">a</div><div class="fiesta">a</div>');
      const mide = (corre, y) => pagina.evaluate(([corre, y]) => {
        const raiz = document.documentElement; raiz.classList.toggle('corrida', corre > 0);
        for (const k of ['arriba', 'abajo']) { if (corre) raiz.style.setProperty('--corrida-' + k, corre + 'px'); else raiz.style.removeProperty('--corrida-' + k); }
        scrollTo(0, y); const c = s => document.querySelector(s).getBoundingClientRect(), lleno = s => [c(s).top, c(s).bottom].map(Math.round);
        return { barra: Math.round(c('#b').bottom), cajaAbajo: Math.round(c('#caja').bottom), menu: Math.round(c('.pestanas').top), avisos: [Math.round(c('.aviso-deslizar').bottom), Math.round(c('.hed-aviso').bottom)], llenos: ['#fondo-fx', '.hed-comp', '.fiesta'].map(lleno) };
      }, [corre, y]);
      const bien = await mide(0, 500), corrida = await mide(CORRE, 500), donde = barra + ' a ' + width;
      assert.equal(corrida.menu - bien.menu, CORRE, 'menú: ' + donde);
      assert.equal(corrida.barra - bien.barra, CORRE, 'barra: ' + donde);
      assert.deepEqual(corrida.avisos.map((v, i) => v - bien.avisos[i]), [CORRE, CORRE], 'avisos: ' + donde);
      for (const l of corrida.llenos) assert.deepEqual(l, [CORRE, height + CORRE], 'lo que llena la pantalla: ' + donde);
      const fin = await mide(CORRE, 3400);   // ya se pasó la barra: se queda al final de su caja, no baja más
      assert.equal(fin.barra, fin.cajaAbajo, 'al final: ' + donde);
      await pagina.close();
    }
  } finally { await navegador.close(); }
});
