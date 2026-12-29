// comentarios.js completo, en una carpeta aparte y con redes y Ultron de mentiras (nada sale a internet): lee, contesta solo y guarda.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const raiz = path.join(__dirname, '..');
const FALSO = `
const fs = require('fs'), salidas = [];
process.on('exit', () => fs.writeFileSync(process.env.SALIDAS, JSON.stringify(salidas)));
const hoy = new Date().toISOString(), hilo = (id, t) => ({ id, snippet: { totalReplyCount: 0, topLevelComment: { snippet: { textDisplay: t, likeCount: 0, publishedAt: hoy, authorChannelId: { value: 'otro' } } } } });
globalThis.fetch = async (u, o = {}) => {
  u = String(u); const b = o.body ? JSON.parse(o.body) : null, si = (j, status = 200) => new Response(JSON.stringify(j), { status });
  if (u.includes('/youtube/v3/commentThreads')) return si({ items: [hilo('a', 'Me gustó mucho tu video'), hilo('b', '😂😂'), hilo('c', '¿Y si explota el tanque?')] });
  if (!u.startsWith('https://ultron.prueba')) throw new Error('salida no esperada: ' + u);
  const ruta = u.slice('https://ultron.prueba'.length); salidas.push([ruta, b]);
  if (ruta === '/comentarios/auto') return si({ prendido: process.env.PRENDIDO === '1' });
  if (ruta === '/comentarios/decide') return si({ decisiones: b.items.map(i => ({ id: i.id, d: 'publica', motivo: 'elogio', texto: '¡Gracias!' })) });
  if (ruta === '/publicar') return si({ ok: true });
  if (ruta === '/borradores') return si({ borradores: b.items ? b.items.map(i => ({ id: i.id, texto: 'x' })) : [] });
  return si({ error: 'no' }, 404);
};`;
function corre(entorno) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'com-')); fs.mkdirSync(path.join(d, 'datos'));
  for (const f of ['comentarios.js', 'comentarios_auto.js']) fs.copyFileSync(path.join(raiz, f), path.join(d, f));
  fs.writeFileSync(path.join(d, 'datos', 'ultima.json'), JSON.stringify({ youtube: { videos: [{ id: 'v1', titulo: 'Un aparato', comentarios: 3 }] } }));
  fs.writeFileSync(path.join(d, 'falso.js'), FALSO);
  const limpio = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'GITHUB_ACTIONS'));
  const r = spawnSync(process.execPath, ['-r', path.join(d, 'falso.js'), path.join(d, 'comentarios.js'), '--forzar'], { encoding: 'utf8', env: { ...limpio, YOUTUBE_API_KEY: 'k', ULTRON_URL: 'https://ultron.prueba', ULTRON_SITIO_TOKEN: 't', SALIDAS: path.join(d, 's.json'), ...entorno } });
  const lee = f => { try { return JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { return null; } };
  const x = { r, auto: lee('datos/auto_comentarios.json'), com: lee('datos/comentarios.json'), salidas: lee('s.json') };
  fs.rmSync(d, { recursive: true, force: true }); return x;
}
test('prendido en GitHub: publica el elogio, descarta los emojis, te deja lo delicado y lo guarda', () => {
  const { r, auto, com, salidas } = corre({ GITHUB_ACTIONS: 'true', PRENDIDO: '1' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(['a', 'b', 'c'].map(k => auto.decisiones['youtube:' + k].d), ['publicada', 'descarta', 'revisa']);
  const pub = salidas.filter(x => x[0] === '/publicar'); assert.equal(pub.length, 1); assert.equal(pub[0][1].auto, true); assert.equal(pub[0][1].comentario_id, 'a');
  assert.deepEqual(com.videos[0].comentarios.map(c => c.contestado), [true, false, false]); assert.equal(auto.prendido, true); assert.equal(auto.historial.length, 2);
  const bor = JSON.stringify(salidas.filter(x => x[0] === '/borradores')); assert.match(bor, /explota/); assert.doesNotMatch(bor, /😂😂|gustó/);
});
test('apagado, o en la compu, no decide ni publica nada', () => {
  for (const e of [{ GITHUB_ACTIONS: 'true', PRENDIDO: '0' }, { PRENDIDO: '1' }]) {
    const { r, auto, salidas } = corre(e); assert.equal(r.status, 0, r.stderr); assert.equal(auto, null);
    assert.equal(salidas.filter(x => /publicar|decide/.test(x[0])).length, 0);
  }
});
