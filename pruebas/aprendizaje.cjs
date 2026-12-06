// Video Hub: lo que Ultron aprende de tus notas de los borradores. Ejecutar con node --test pruebas/*.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const carga = () => import('../ultron-worker/src/aprendizaje.js');

const D = 864e5, hoy = Date.parse('2026-11-29T18:00:00Z');
const nota = (texto, para, extra = {}) => ({ n: 15, t: 10, para, texto, estado: 'pendiente', respuesta: null, creado: hoy - D, ...extra });

test('resumenNotas cuenta por «Para» y saca los temas que más pides, con un ejemplo', async () => {
  const { resumenNotas } = await carga();
  const r = resumenNotas([
    nota('El letrero de 2.5 V más grande', 'Texto en pantalla'),
    nota('Letra más grande en el inglés', 'Texto en pantalla', { n: 7 }),
    nota('Que la cámara siga la corriente', 'Animación'),
    nota('Más lento el rodillo', 'Animación', { estado: 'hecha', respuesta: 'bajé la velocidad' }),
  ], hoy);
  assert.equal(r.total, 4);
  assert.equal(r.videos, 2);
  assert.deepEqual(r.porPara, { 'Texto en pantalla': 2, 'Animación': 2 });
  assert.equal(r.corregidas, 1);
  const letreros = r.temas.find(x => x.tema === 'Letreros y textos más grandes');
  assert.equal(letreros.veces, 2);
  assert.equal(letreros.ejemplo, 'El letrero de 2.5 V más grande');
  assert.match(r.texto, /Letreros y textos más grandes \(2 veces\)/);
});
test('las sugerencias de la revisión: cuántas agregaste y cuántas quitaste, por tipo', async () => {
  const { resumenNotas } = await carga();
  const r = resumenNotas([
    nota('Plano casi quieto 0:24–0:29 (5.2 s): que se mueva algo (cámara o pieza)', 'Animación', { estado: 'borrada' }),
    nota('Plano casi quieto 0:41–0:48 (6.6 s): que se mueva algo (cámara o pieza)', 'Animación', { estado: 'borrada' }),
    nota('Plano casi quieto 1:20–1:25 (4.8 s): que se mueva algo (cámara o pieza)', 'Animación', { estado: 'borrada' }),
    nota('Plano casi quieto 2:27–2:31 (4.9 s): que se mueva algo (cámara o pieza)', 'Animación'),
    nota('El gancho tarda 3.6 s: que se entienda en menos de 3 s.', 'Guion'),
  ], hoy);
  assert.deepEqual(r.sugeridas.quietos, { agregadas: 1, quitadas: 3 });
  assert.deepEqual(r.sugeridas.gancho, { agregadas: 1, quitadas: 0 });
  assert.equal(r.total, 2, 'las borradas no cuentan como notas tuyas');
  // Quitas más de las que agregas: la revisión se vuelve menos estricta con los planos casi quietos
  assert.equal(r.minimoQuieto, 4.5);
  assert.match(r.texto, /casi quietos.*agregaste 1 y quitaste 3/);
});
test('sin notas: resumen vacío y la revisión normal', async () => {
  const { resumenNotas } = await carga();
  const r = resumenNotas([], hoy);
  assert.equal(r.total, 0);
  assert.equal(r.minimoQuieto, 3);
  assert.equal(r.texto, '');
});

test('resumenGuiones: las palabras que cambias, las reglas que quitas, lo que aceptas de Ultron y los ganchos que funcionaron', async () => {
  const { resumenGuiones } = await import('../ultron-worker/src/aprendizaje.js');
  const ed = (antes, despues, quien = 'tu') => ({ antes, despues, quien, aplicada: true });
  const r = resumenGuiones({
    ediciones: [ed('Pero tu contacto da ciento veinte.', 'Pero tu tomacorriente da ciento veinte.'), ed('Conéctalo al contacto.', 'Conéctalo al tomacorriente.'),
      ed('Esta frase es demasiado larga para el gancho del video.', 'Frase corta.'), ed('Sobra.', ''), ed('Más claro así.', 'Más claro.', 'ultron')],
    sugerencias: [{ tipo: 'regla', regla: 'larga', estado: 'descartada' }, { tipo: 'regla', regla: 'larga', estado: 'descartada' }, { tipo: 'regla', regla: 'larga', estado: 'descartada' },
      { tipo: 'regla', regla: 'gancho', estado: 'aceptada' }, { tipo: 'palabras', estado: 'aceptada' }, { tipo: 'dato', estado: 'descartada' }, { tipo: 'ritmo', estado: 'nueva' }],
    corpus: { mejores: [{ gancho: 'A la moneda con hilo, la máquina le corta el hilo.', video: 'Máquina expendedora', veces: 294.3 }], peores: [{ gancho: 'El hoyito de tu lata no es para el popote.', video: 'Lata', veces: 0.1 }], ultimos: ['Cada foco esconde un alambrito.'] }
  });
  assert.deepEqual(r.palabras[0], { antes: 'contacto', despues: 'tomacorriente', veces: 2 });
  assert.deepEqual(r.reglas.larga, { quitadas: 3, aceptadas: 0 });
  assert.equal(r.minGancho, 3);                              // aceptas los avisos de gancho lento
  assert.deepEqual(r.ia, { aceptadas: 1, quitadas: 1 });
  assert.deepEqual(r.ultimos, ['Cada foco esconde un alambrito.']);
  assert.match(r.texto, /«contacto» → «tomacorriente» \(2 veces\)/);
  assert.match(r.texto, /frase larga/);
  assert.match(r.texto, /A la moneda con hilo.*294\.3× lo normal/);
  assert.match(r.texto, /El hoyito de tu lata.*0\.1×/);
  assert.match(r.texto, /1 frase que borraste/);
  // sin nada: vacío
  assert.equal(resumenGuiones({}).texto, '');
});
