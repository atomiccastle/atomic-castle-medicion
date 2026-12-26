const test = require('node:test'), assert = require('node:assert/strict');
const { claveDespegue } = require('../clave_aviso.js');
const REDES = ['facebook', 'instagram'];
const v = (nombre, publicado, titulo = 'Un aparato inventado que hace algo raro y no se sabe por qué #prueba') => ({ nombre, publicado, redes: { facebook: null, instagram: { titulo } } });
test('ponerle nombre corto a un video no cambia la clave de su aviso', () => {
  const antes = claveDespegue(v('Un aparato inventado que hace algo raro y', '2026-12-20T00:00:00Z'), 'instagram', REDES);
  assert.equal(claveDespegue(v('Aparato', '2026-12-20T00:00:00Z'), 'instagram', REDES), antes);
  assert.equal(antes, 'despegue-un-aparato-inventado-que-hace-algo-raro-y-instagram');
});
test('los videos que ya tenían nombre corto conservan su clave', () => {
  assert.equal(claveDespegue(v('Máquina rara', '2026-11-20T00:00:00Z'), 'facebook', REDES), 'despegue-maquina-rara-facebook');
});
test('un video sin título en ninguna red usa su nombre', () => {
  assert.equal(claveDespegue({ nombre: 'Solo', publicado: '2026-12-20T00:00:00Z', redes: {} }, 'facebook', REDES), 'despegue-solo-facebook');
});
