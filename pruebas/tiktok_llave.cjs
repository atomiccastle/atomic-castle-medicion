// El permiso compartido de TikTok (tiktok_llave.js y /tiktok-permiso de Ultron). Sin servicios externos.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ficha, guardaPermiso, cierra, abre } = require('../tiktok_llave.js');

const CLAVE = Buffer.alloc(32, 7).toString('base64');
// Un TikTok y un Ultron de mentiras: TikTok cambia la llave en CADA renovación y la anterior deja de servir (así lo dice su guía)
function mundo({ valida = 'R0', ultronFalla = 0, guardarFalla = 0 } = {}) {
  const m = { valida, n: 0, renovaciones: 0, guardado: null, enviadas: [] };
  m.fetch = async (url, o = {}) => {
    const r = (status, j) => ({ ok: status < 400, status, json: async () => j });
    if (String(url).includes('/oauth/token/')) {
      const p = new URLSearchParams(String(o.body)); m.enviadas.push(p.get('refresh_token'));
      if (p.get('refresh_token') !== m.valida) return r(400, { error: 'invalid_grant', error_description: 'Refresh token is invalid or expired.' });
      m.renovaciones++; m.n++; m.valida = 'R' + m.n;
      return r(200, { access_token: 'A' + m.n, expires_in: 86400, refresh_token: m.valida, refresh_expires_in: 100 * 86400 });
    }
    assert.equal(o.headers.authorization, 'Bearer sitio');
    if (ultronFalla-- > 0) return r(500, { error: 'caído' });
    if (o.method === 'POST') { if (guardarFalla-- > 0) return r(500, { error: 'caído' }); m.guardado = JSON.parse(o.body).dato; return r(200, { ok: true }); }
    return r(200, { dato: m.guardado });
  };
  m.opc = (mas = {}) => ({ CK: 'ck', CS: 'cs', semilla: 'R0', url: 'https://u', token: 'sitio', clave: CLAVE, fetch: m.fetch, espera: 0, ...mas });
  return m;
}

test('la primera vez usa la llave de siempre y guarda la nueva', async () => {
  const m = mundo(); const f = await ficha(m.opc());
  assert.equal(f.access, 'A1'); assert.equal(f.aviso, null);
  assert.equal(abre(m.guardado, CLAVE).refresh, 'R1');
});

test('la siguiente medición usa la ficha del día: no renueva ni avisa', async () => {
  const m = mundo(); await ficha(m.opc()); const f = await ficha(m.opc());
  assert.equal(f.access, 'A1'); assert.equal(f.aviso, null); assert.equal(m.renovaciones, 1);
});

test('60 días seguidos con la llave cambiando cada vez, sin avisos', async () => {
  const m = mundo(); let t = Date.now();
  for (let d = 0; d < 60; d++, t += 86400e3) { const f = await ficha(m.opc({ ahora: () => t })); assert.equal(f.aviso, null); }
  assert.equal(m.renovaciones, 60); assert.deepEqual(m.enviadas.slice(0, 3), ['R0', 'R1', 'R2']);
});

test('lo que se guarda en Ultron va cifrado', async () => {
  const m = mundo(); await ficha(m.opc());
  assert.ok(!/R1|A1|refresh/.test(m.guardado));
  assert.throws(() => abre(m.guardado, Buffer.alloc(32, 8).toString('base64')));
  assert.notEqual(cierra({ a: 1 }, CLAVE), cierra({ a: 1 }, CLAVE));
});

test('si Ultron no contesta, no se gasta la llave', async () => {
  const m = mundo({ ultronFalla: 99 });
  await assert.rejects(ficha(m.opc()), /Ultron/); assert.equal(m.renovaciones, 0);
});

test('un tropiezo de Ultron al leer o al guardar se vuelve a intentar', async () => {
  const a = mundo({ ultronFalla: 1 }); assert.equal((await ficha(a.opc())).aviso, null);
  const b = mundo({ guardarFalla: 2 }); assert.equal((await ficha(b.opc())).aviso, null); assert.equal(abre(b.guardado, CLAVE).refresh, 'R1');
});

test('si no se pudo guardar, mide y lo dice', async () => {
  const m = mundo({ guardarFalla: 99 }); const f = await ficha(m.opc());
  assert.equal(f.access, 'A1'); assert.match(f.aviso, /no se pudo guardar/);
});

test('si la guardada ya no sirve, prueba la de siempre; si ninguna, pide el permiso', async () => {
  const m = mundo({ valida: 'R0' }); m.guardado = cierra({ refresh: 'vieja', access: 'x', hasta: 0 }, CLAVE);
  assert.equal((await ficha(m.opc())).access, 'A1'); assert.deepEqual(m.enviadas, ['vieja', 'R0']);
  const n = mundo({ valida: 'otra' });
  await assert.rejects(ficha(n.opc()), /tiktok_permiso\.js/);
});

test('forzar renueva aunque la ficha del día parezca viva', async () => {
  const m = mundo(); await ficha(m.opc()); assert.equal((await ficha(m.opc({ forzar: true }))).access, 'A2');
});

test('avisa dos semanas antes de que se acabe el permiso', async () => {
  const m = mundo(); const t = Date.now();
  await guardaPermiso({ access_token: 'A', expires_in: 86400, refresh_token: 'R', refresh_expires_in: 10 * 86400 }, m.opc());
  assert.match((await ficha(m.opc({ ahora: () => t }))).aviso, /se acaba el/);
});

test('la ruta de Ultron guarda y entrega solo texto cifrado', async () => {
  const { permiso } = await import('../ultron-worker/src/tiktok_permiso.js');
  const mem = new Map(), env = { COLA: { get: async k => mem.get(k) ?? null, put: async (k, v) => { mem.set(k, v); } } };
  const pide = (method, body) => permiso(new Request('https://u/tiktok-permiso', { method, body: body && JSON.stringify(body) }), env, {});
  assert.deepEqual(await (await pide('GET')).json(), { dato: null });
  const dato = cierra({ refresh: 'R' }, CLAVE);
  assert.equal((await pide('POST', { dato })).status, 200);
  assert.deepEqual(await (await pide('GET')).json(), { dato });
  for (const malo of ['rft.sin-cifrar', '', null, 'v1.' + 'a'.repeat(9000)]) assert.equal((await pide('POST', { dato: malo })).status, 400);
  assert.deepEqual(await (await pide('GET')).json(), { dato });
});
