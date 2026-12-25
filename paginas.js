// Pide una lista completa, página por página. Las redes entregan los videos por partes (YouTube, Facebook e Instagram, 50 por página).
//   pide(cursor) → { cosas: [...], sigue: <cursor de la página que sigue, o nada si ya es la última> }
// Si una página falla, el error sale tal cual: quien llama deja la red en «sin dato», nunca con una lista a medias.
const TOPE = 100;
async function todas(pide, id = x => x.id) {
  const lista = new Map(), vistos = new Set(); let cursor;   // el Map quita el video que salga en dos páginas (si se publica uno a media lectura)
  for (let i = 0; i < TOPE; i++) {
    const { cosas, sigue } = await pide(cursor);
    for (const x of cosas || []) lista.set(id(x), x);
    if (!sigue) return [...lista.values()];
    if (vistos.has(sigue)) throw new Error('la lista de videos repitió una página');
    vistos.add(sigue); cursor = sigue;
  }
  throw new Error('la lista de videos no terminó');
}
// Parte una lista en grupos de n (YouTube acepta 50 videos por consulta).
const grupos = (l, n) => { const r = []; for (let i = 0; i < l.length; i += n) r.push(l.slice(i, i + n)); return r; };
// Página de Meta: «next» dice si hay más y «after» es el cursor.
const deMeta = l => {
  const p = l.paging || {}, sigue = p.next ? (p.cursors || {}).after : null;
  if (p.next && !sigue) throw new Error('Meta dice que hay más videos pero no dio cómo pedirlos');
  return { cosas: l.data || [], sigue };
};
module.exports = { todas, grupos, deMeta };
