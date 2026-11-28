// Manda al Worker de Ultron los avisos de esta medición (los arma tablero.js en eventos-avisos.json).
// El Worker los cifra y los manda a cada celular que encendió los avisos; la misma clave no se repite en 7 días.
// Necesita ULTRON_URL y ULTRON_SITIO_TOKEN. Si algo falla, solo lo dice: nunca detiene la publicación.
const fs = require('fs'), path = require('path');
const ARCH = path.join(__dirname, 'eventos-avisos.json');
(async () => {
  const { ULTRON_URL: url, ULTRON_SITIO_TOKEN: token } = process.env;
  if (!url || !token) return console.log('avisos: falta la llave de Ultron, no se manda nada');
  if (!fs.existsSync(ARCH)) return console.log('avisos: no hay eventos');
  const { eventos = [] } = JSON.parse(fs.readFileSync(ARCH, 'utf8'));
  if (!eventos.length) return console.log('avisos: nada que avisar en esta medición');
  const r = await fetch(url.replace(/\/$/, '') + '/avisos/enviar', {
    method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ eventos }), signal: AbortSignal.timeout(60000)
  });
  const j = await r.json().catch(() => ({}));
  console.log(r.ok ? 'avisos: ' + eventos.length + ' revisados, ' + (j.mandados || 0) + ' nuevos mandados' : 'avisos: el Worker contestó ' + r.status + ' ' + (j.error || ''));
})().catch(e => console.log('avisos: no se pudo (' + e.message + ')'));
