// El nicho, canal por canal (24-dic-2026). Solo se recomienda un video (en «Qué hacer hoy», con los botones «Hacer» y
// «+ Banco», en los avisos al teléfono y en el radar de los lunes) si su canal es del nicho:
//
//   - los canales de las listas escritas a mano (rivales/canales.txt y rivales/canales-ingles.txt) son el nicho;
//   - un canal que halló solo el radar en todo YouTube (rivales/canales-descubiertos*.txt, descubre_canales.js) cuenta
//     solo cuando ya se revisó y pasó: una línea «UC…   si» en rivales/canales-revisados.txt;
//   - con «UC…   no» en ese archivo el canal queda fuera: rivales.js ya no lo mide y descubre_canales.js no lo vuelve a meter;
//   - un canal hallado y sin revisar se mide y se ve en las listas, pero sus videos no se recomiendan;
//   - un canal que no está en ninguna lista: en lo que suben los rivales no cuenta (ya lo quitaron de las listas); en el
//     radar en todo YouTube sí, como siempre: ese radar existe para hallar lo de afuera, y el video salió de una búsqueda
//     del nicho. De ahí solo se apartan los de canales que la revisión dejó fuera o todavía no revisa.
//
// Por qué: descubre_canales.js mete un canal por UN video que salió en una búsqueda («how it works inside»…) y le ganó a
// lo normal de su canal. Así entraron un cirujano que da pláticas, canales de clips «satisfying» y un electricista que
// graba su día, y «Qué hacer hoy» abría con sus videos. El usuario: «no todo tiene que ser aparatos, el canal es libre,
// pero obviamente que esté en mi nicho». El tema es libre; lo que se pide es que el canal sea de explicar cómo funcionan
// las cosas. Una lista escrita a mano manda sobre la revisión: lo que el usuario puso en su lista no lo saca nadie más.
const fs = require('fs');
const path = require('path');

const ID = /^\s*(UC[\w-]{22})/, REVISION = /^\s*(UC[\w-]{22})\s+(si|no)(?=\s|$)/;
const lineas = f => { try { return fs.readFileSync(f, 'utf8').split(/\r?\n/); } catch { return []; } };

// Las listas como están en disco: { mano: [id], descubiertos: [id], revision: { id: 'si' | 'no' } }
function leeNicho(dir = path.join(__dirname, 'rivales')) {
  const ids = (...archivos) => [...new Set(archivos.flatMap(f => lineas(path.join(dir, f)).map(l => (l.match(ID) || [])[1]).filter(Boolean)))];
  const revision = {};
  for (const l of lineas(path.join(dir, 'canales-revisados.txt'))) { const m = l.match(REVISION); if (m) revision[m[1]] = m[2]; }
  return { mano: ids('canales.txt', 'canales-ingles.txt'), descubiertos: ids('canales-descubiertos.txt', 'canales-descubiertos-ingles.txt'), revision };
}

// 'nicho' | 'fuera' | 'sin_revisar' | 'desconocido'
function estadoDe(canalId, listas) {
  if (!canalId || !listas) return 'desconocido';
  if ((listas.mano || []).includes(canalId)) return 'nicho';
  const r = (listas.revision || {})[canalId];
  if (r === 'no') return 'fuera';
  if (r === 'si') return 'nicho';
  return (listas.descubiertos || []).includes(canalId) ? 'sin_revisar' : 'desconocido';
}
const delNicho = (canalId, listas) => estadoDe(canalId, listas) === 'nicho';

// Un canal que halló el radar y que la revisión dejó fuera o todavía no revisa
const sinPase = (canalId, listas) => ['fuera', 'sin_revisar'].includes(estadoDe(canalId, listas));
const marcaSi = condicion => x => condicion(x) ? { ...x, fuera_de_nicho: true } : x;

// rivales.json para la página y los avisos: lo que subieron se queda (es lo que pasó), marcado cuando su canal no es del
// nicho; en los virales del mes solo quedan los del nicho. No cambia lo que recibe.
function rivalesDelNicho(rv, listas) {
  if (!rv) return rv;
  return { ...rv, recientes: (rv.recientes || []).map(marcaSi(x => !delNicho(x && x.canal_id, listas))), virales: (rv.virales || []).filter(x => delNicho(x.canal_id, listas)) };
}

// radar_global.json para la página: no se pierde ningún video (esa lista es para ver qué hay fuera). Van marcados, y no se
// recomiendan, los de canales que la revisión dejó fuera o no ha revisado; los de canales que nadie conoce siguen igual.
function globalDelNicho(g, listas) {
  if (!g) return g;
  return { ...g, videos: (g.videos || []).map(marcaSi(x => sinPase(x && x.canal_id, listas))) };
}

// ── La revisión de los canales que halló solo el radar (rivales/canales-revisados.txt) ──
const CABEZA_REVISION = '# Revisión de nicho de los canales que halló solo el radar (nicho.js). Una línea por canal: el ID, «si» o «no», y después de # su nombre y por qué.\n' +
  '# «si»: es de explicar cómo funcionan las cosas; sus videos se recomiendan. «no»: ya no se mide ni se recomienda, y el radar no lo vuelve a meter.\n' +
  '# Un canal de las listas escritas a mano (canales.txt, canales-ingles.txt) siempre cuenta, diga lo que diga este archivo.\n';
// El texto del archivo con el veredicto de un canal puesto o cambiado. No toca las demás líneas.
function conVeredicto(texto, canalId, veredicto, nota = '') {
  if (!/^UC[\w-]{22}$/.test(String(canalId))) throw new Error('no es el ID de un canal: ' + canalId);
  if (veredicto !== 'si' && veredicto !== 'no') throw new Error('el veredicto es «si» o «no», no «' + veredicto + '»');
  const linea = canalId + '   ' + veredicto + '   # ' + String(nota).replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const otras = String(texto || '').split(/\r?\n/).filter(l => l.trim() && !l.startsWith(canalId));
  return (otras.some(l => l.startsWith('#')) ? '' : CABEZA_REVISION) + [...otras, linea].join('\n') + '\n';
}
// Los canales hallados que nadie ha revisado, con sus últimos títulos (de datos/rivales.json) para poder juzgarlos
function pendientes(listas, rv, cuantos = 12) {
  const canales = (rv && rv.canales) || [], catalogo = (rv && rv.catalogo) || [];
  return (listas.descubiertos || []).filter(id => estadoDe(id, listas) === 'sin_revisar').map(id => {
    const i = canales.findIndex(c => c.id === id), c = canales[i] || {};
    return { id, nombre: c.nombre ?? null, idioma: c.idioma ?? null, subs: c.subs ?? null,
      titulos: i < 0 ? [] : catalogo.filter(x => x.c === i).sort((a, b) => String(b.p || '').localeCompare(String(a.p || ''))).slice(0, cuantos).map(x => x.t) };
  });
}

module.exports = { leeNicho, estadoDe, delNicho, sinPase, rivalesDelNicho, globalDelNicho, conVeredicto, pendientes };

// Desde la terminal:
//   node nicho.js                              cuántos canales hay de cada clase y los que faltan de revisar, con sus títulos
//   node nicho.js revisa <UC…> si|no "<nombre y por qué>"    anota el veredicto de un canal
if (require.main === module) {
  const dir = path.join(__dirname, 'rivales'), F = path.join(dir, 'canales-revisados.txt'), [orden, canalId, veredicto, ...nota] = process.argv.slice(2);
  if (orden === 'revisa') {
    let antes = ''; try { antes = fs.readFileSync(F, 'utf8'); } catch {}
    fs.writeFileSync(F, conVeredicto(antes, canalId, veredicto, nota.join(' ')));
    console.log('nicho: ' + canalId + ' quedó en «' + veredicto + '»');
  } else {
    const listas = leeNicho(dir); let rv = null; try { rv = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'rivales.json'), 'utf8')); } catch {}
    const de = estado => listas.descubiertos.filter(id => estadoDe(id, listas) === estado).length, faltan = pendientes(listas, rv);
    console.log('nicho: ' + listas.mano.length + ' canales de tu lista; de los que halló el radar, ' + de('nicho') + ' dentro (revisados, o ya en tu lista), ' +
      Object.values(listas.revision).filter(v => v === 'no').length + ' fuera y ' + faltan.length + ' sin revisar');
    for (const c of faltan) console.log('\n' + c.id + '   # ' + (c.nombre || 'sin medir todavía') + (c.idioma ? ' [' + c.idioma + ']' : '') + (c.subs != null ? ' · ' + c.subs + ' suscr.' : '') +
      (c.titulos.length ? '\n' + c.titulos.map(t => '   - ' + t).join('\n') : '\n   (todavía no se miden sus videos: sale en la próxima medición)'));
  }
}
