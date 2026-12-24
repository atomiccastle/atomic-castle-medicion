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
  const letreros = r.temas.find(x => x.tema === 'Letreros (lugar y tamaño)');
  assert.equal(letreros.veces, 2);
  assert.equal(letreros.ejemplo, 'El letrero de 2.5 V más grande');
  assert.match(r.texto, /Letreros \(lugar y tamaño\) \(2 veces, la última ayer\)/);
});
// Los temas de antes (29-nov-2026) eran adivinados; estos salen de las notas de verdad del hub (24-dic-2026: 50 de 92 no caían en ninguno)
test('los temas son lo que de verdad pides: nada atravesado, parpadeos, conexiones, que la escena enseñe lo que se dice', async () => {
  const { resumenNotas } = await carga();
  const r = resumenNotas([
    nota('El hilo está traspasando la madera', 'Animación'),
    nota('El guante está atravesado con la llave arreglalo', 'Animación'),
    nota('Porque la mano está enterrada', 'Animación'),
    nota('La perrilla está muy pegada y por eso se ve ala mitad corrigelo', 'Animación'),
    nota('No me gusta como se el cable atravesado', 'Animación'),
    nota('En esta escena hubo un parpadeo', 'Animación'),
    nota('Esto está parpadeando', 'Animación'),
    nota('El hilo no está conectado', 'Animación'),
    nota('No se ve que está pegado directo', 'Animación'),
    nota('El video no está enseñando lo que dice la voz', 'Animación'),
    nota('Que pasó en esta escena no estás demostrando nada', 'Animación'),
    nota('Aquí dice la bacteria sigue creciendo y no se ve que crece', 'Animación'),
    nota('Que pasó ahí porque se ve negro ?', 'Animación'),
    nota('Porque las ruedas se convirtieron transparente', 'Animación'),
    nota('Las letras se salen de la pantalla', 'Animación'),
    nota('Aque las letra y números no están respetando las zonas seguras', 'Animación'),
  ], hoy);
  // «lo que dice la voz» es de la escena, no del guion; y decir «pieza» no vuelve la nota de «piezas reales»
  assert.deepEqual(Object.fromEntries(r.temas.map(x => [x.tema, x.veces])),
    { 'Nada atravesado': 5, 'Enseñar lo que se dice': 3, 'Parpadeos': 2, 'Todo bien conectado': 2, 'Sin negro ni transparente': 2, 'Letreros (lugar y tamaño)': 2 });
  assert.equal(r.sinTema, 0);
  const otro = resumenNotas([nota('Casi no se ven las piezas', 'Animación'), nota('No me gusta que desaparece la puerta de la nada', 'Animación'), nota('Cambia el guion del gancho', 'Guion'), nota('Nunca en visto que el cable vaya por fuera', 'Animación')], hoy);
  assert.deepEqual(Object.fromEntries(otro.temas.map(x => [x.tema, x.veces])), { 'La voz y el guion': 1, 'Piezas que se vean reales': 1 });
});
test('las notas de la revisión que llegaron después (parpadeos, inicio, primera frase) tampoco cuentan como temas tuyos', async () => {
  const { resumenNotas } = await carga();
  const r = resumenNotas([
    nota('La primera frase abre con una cifra: que diga la acción que se ve (regla H)', 'Guion'),
    nota('Parpadeo en el segundo 12.4: un cuadro suelto que no es de su escena', 'Animación'),
    nota('El inicio está casi quieto 0:00–0:02: que la pieza ya esté haciendo algo en el primer segundo y medio', 'Animación', { estado: 'borrada' }),
    nota('En los primeros 8 s la cámara cambia 5 veces de lugar: que se quede en un solo lugar', 'Animación'),
  ], hoy);
  assert.deepEqual(r.temas, []);
  assert.equal(r.sinTema, 0);
  assert.deepEqual(r.sugeridas, { primera: { agregadas: 1, quitadas: 0 }, parpadeos: { agregadas: 1, quitadas: 0 }, inicio: { agregadas: 0, quitadas: 1 }, cortes: { agregadas: 1, quitadas: 0 } });
});
test('las notas que no caen en ningún tema no se pierden: se cuentan y salen las más nuevas', async () => {
  const { resumenNotas } = await carga();
  const r = resumenNotas([
    nota('Esa manguera está horrible haz una que tenga boquilla de pistola', 'Animación', { creado: hoy - 3 * D }),
    nota('Que es eso', 'Animación', { creado: hoy - D }),
    nota('El hilo está traspasando la madera', 'Animación'),
  ], hoy);
  assert.equal(r.sinTema, 2);
  assert.match(r.texto, /Otras 2 notas tuyas no caen en ningún tema; las más nuevas: «Que es eso»; «Esa manguera está horrible haz una que tenga boquilla de pistola»\./);
});
test('primero lo que más pides en los últimos 30 días, no lo de hace meses', async () => {
  const { resumenNotas } = await carga();
  const vieja = t => nota(t, 'Animación', { creado: hoy - 60 * D });
  const r = resumenNotas([vieja('En esta escena hubo un parpadeo'), vieja('Hubo otro parpadeo en esta escena'), vieja('Esto está parpadeando'),
    nota('El hilo está traspasando la madera', 'Animación', { creado: hoy - 2 * D }), nota('Porque la mano está enterrada', 'Animación', { creado: hoy - 3600e3 })], hoy);
  assert.deepEqual(r.temas.map(x => [x.tema, x.veces, x.recientes]), [['Nada atravesado', 2, 2], ['Parpadeos', 3, 0]]);
  assert.match(r.texto, /Nada atravesado \(2 veces, la última hoy\)/);
  assert.match(r.texto, /Parpadeos \(3 veces, la última hace 60 días\)/);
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
