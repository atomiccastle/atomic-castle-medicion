// El menú de abajo «flotando» a media pantalla en el iPhone (24-dic-2026). Después de cerrar el teclado, el iPhone a veces deja
// lo que se ve corrido hacia abajo respecto a la página: la barra de arriba queda escondida y el menú de abajo, a media pantalla.
// corridaDePantalla() dice cuántos puntos hay que bajar cada barra para regresarla a su orilla: { arriba, abajo }.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'plantilla.html'), 'utf8');
const i = html.indexOf('function corridaDePantalla(');
const fuente = i < 0 ? 'function corridaDePantalla() { throw new Error("falta corridaDePantalla en plantilla.html"); }' : html.slice(i, html.indexOf('\n}', i) + 2);
const corridaDePantalla = new Function(fuente + ';return corridaDePantalla')();
const NADA = { arriba: 0, abajo: 0 };

test('con la pantalla en su lugar no hay nada que acomodar', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: 0, height: 812, scale: 1 }, 812), NADA);
  assert.deepEqual(corridaDePantalla({ offsetTop: 0.4, height: 812, scale: 1 }, 812), NADA);   // menos de un punto: redondeo del teléfono
  assert.deepEqual(corridaDePantalla(null, 812), NADA); assert.deepEqual(corridaDePantalla(undefined, 812), NADA);   // navegador sin ese dato
});

test('teclado cerrado y pantalla corrida hacia abajo: las dos barras bajan lo mismo que se corrió', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: 300, height: 812, scale: 1 }, 812), { arriba: 300, abajo: 300 });
  assert.deepEqual(corridaDePantalla({ offsetTop: 24.5, height: 812, scale: 1 }, 812), { arriba: 24.5, abajo: 24.5 });
});

test('la página se quedó con el alto de cuando estaba el teclado: solo baja el menú de abajo, hasta la orilla que sí se ve', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: 0, height: 812, scale: 1 }, 476), { arriba: 0, abajo: 336 });
});

test('con el teclado abierto no se mueve nada: lo que se ve cabe dentro de la página aunque esté recorrido', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: 120, height: 476, scale: 1 }, 812), NADA);
  assert.deepEqual(corridaDePantalla({ offsetTop: 336, height: 476, scale: 1 }, 812), NADA);
});

test('con la página agrandada con los dedos no se mueve nada', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: 300, height: 541, scale: 1.5 }, 812), NADA);
});

test('datos raros no truenan ni mueven nada', () => {
  assert.deepEqual(corridaDePantalla({ offsetTop: NaN, height: 812, scale: 1 }, 812), NADA);
  assert.deepEqual(corridaDePantalla({ offsetTop: 300, height: 812, scale: 1 }, NaN), NADA);
  assert.deepEqual(corridaDePantalla({}, 812), NADA);
});
