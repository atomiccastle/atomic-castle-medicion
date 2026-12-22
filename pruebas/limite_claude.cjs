// Límite del plan de Claude (21-dic-2026): el trabajo espera al reinicio y sigue solo. Ejecutar con node --test pruebas/*.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../hub/trabajos.js');

const MIN = 60000;
// 21-dic-2026 1:58 a. m. en Los Ángeles (PST, UTC-8) = 09:58 UTC
const a_1_58 = Date.UTC(2026, 11, 21, 9, 58);

test('msHastaReinicio lee la hora del aviso de Claude', () => {
  const m = "Claude dio un error: You've hit your 5-hour limit · resets 3:50am (America/Los_Angeles)";
  assert.equal(T.msHastaReinicio(m, a_1_58), (112 + 2) * MIN);             // 1:58 → 3:50, más 2 min
  assert.equal(T.msHastaReinicio(m, Date.UTC(2026, 11, 21, 11, 55)), 5 * MIN); // 3:55: ya pasó hace poco, 5 min
  assert.equal(T.msHastaReinicio(m, Date.UTC(2026, 11, 21, 18, 0)), (17 * 60 + 50 + 2) * MIN); // 10 a. m.: al otro día a las 3:50
  assert.equal(T.msHastaReinicio("You've hit your limit · resets 12pm (America/Los_Angeles)", a_1_58), (10 * 60 + 2 + 2) * MIN);
  assert.equal(T.msHastaReinicio("You've hit your weekly limit · resets Dec 22, 8pm (America/Los_Angeles)", a_1_58), (24 * 60 + 18 * 60 + 2 + 2) * MIN);
  assert.equal(T.msHastaReinicio('limit reached, sin hora', a_1_58), 30 * MIN);
});

test('conEsperaDeLimite espera y vuelve a intentar; otros errores pasan tal cual', async () => {
  let dormido = 0;
  T.configura({ dormir: async t => { dormido += t; } });
  // Que la espera termine ya: el aviso dice una hora que pasó hace poco (5 min de espera, dormir no espera de verdad)
  const ahora = new Date().toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase();
  let intentos = 0;
  const realNow = Date.now; let reloj = realNow();
  Date.now = () => (reloj += 31000);   // cada vuelta de la espera avanza el reloj
  try {
    const r = await T.conEsperaDeLimite(async () => { if (++intentos < 3) throw new Error("Claude dio un error: You've hit your 5-hour limit · resets " + ahora + ' (America/Los_Angeles)'); return 'listo'; });
    assert.equal(r, 'listo'); assert.equal(intentos, 3); assert.ok(dormido > 0);
    await assert.rejects(T.conEsperaDeLimite(async () => { throw new Error('Claude no arrancó'); }), /no arrancó/);
  } finally { Date.now = realNow; T.configura({ dormir: undefined }); }
});

test('enTrabajo: durante la espera solo pasa el aviso de la espera', async () => {
  const vistos = [];
  const ayuda = { avance: async (a, m) => { vistos.push([a, m]); } };
  T.configura({ dormir: () => new Promise(r => setImmediate(r)) });
  const ahora = new Date().toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase();
  const realNow = Date.now; let reloj = realNow(); Date.now = () => (reloj += 31000);
  try {
    let vez = 0;
    await T.enTrabajo('t-limite', async () => {
      await ayuda.avance(0.4, 'Claude armando la escena 3D');
      return T.conEsperaDeLimite(async () => { if (vez++ === 0) { setImmediate(() => ayuda.avance(0.41, 'tapa el aviso')); throw new Error("You've hit your 5-hour limit · resets " + ahora + ' (America/Los_Angeles)'); } return { estado: 'hecho', mensaje: 'ok' }; });
    }, ayuda);
  } finally { Date.now = realNow; T.configura({ dormir: undefined }); }
  assert.equal(vistos[0][1], 'Claude armando la escena 3D');
  assert.match(vistos[1][1], /espero a que se reinicie/); assert.equal(vistos[1][0], 0.4);
  assert.ok(!vistos.some(v => v[1] === 'tapa el aviso'));
  assert.match(vistos.at(-1)[1], /Ya se reinició/);
});
