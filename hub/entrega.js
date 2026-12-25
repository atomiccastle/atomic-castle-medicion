// La entrega de un video (parte 5 del Video Hub): las reglas del texto de cada red, sus ediciones y las fechas de publicar.
// texto.json (en la carpeta del video): { youtube: { titulo, descripcion }, meta: { texto }, tiktok: { texto } }
'use strict';
const crypto = require('crypto');

const CAMPOS_TEXTO = ['youtube.titulo', 'youtube.descripcion', 'meta.texto', 'tiktok.texto'];
const NOMBRE_CAMPO = { 'youtube.titulo': 'el título de YouTube', 'youtube.descripcion': 'la descripción de YouTube', 'meta.texto': 'el texto de Facebook e Instagram', 'tiktok.texto': 'el texto de TikTok' };
const MAX_HASHTAGS = 5, MAX_META = 2200, MAX_TITULO = 100;

const cuentaHashtags = s => new Set((String(s || '').match(/#[\p{L}\p{N}_]+/gu) || []).map(x => x.toLowerCase())).size;
const lee = (t, campo) => { const [a, b] = campo.split('.'); return t && t[a] && typeof t[a][b] === 'string' ? t[a][b] : null; };
const miles = n => n.toLocaleString('en-US');

// Lo que está mal en el texto, dicho para el usuario; vacío si está bien
function validaTexto(t) {
  if (!t || typeof t !== 'object' || CAMPOS_TEXTO.some(c => lee(t, c) === null)) return ['El texto no tiene la forma de texto.json'];
  const mal = [];
  for (const c of CAMPOS_TEXTO) if (!lee(t, c).trim()) mal.push('Falta ' + NOMBRE_CAMPO[c]);
  if (mal.length) return mal;
  if (t.youtube.titulo.length > MAX_TITULO) mal.push('El título de YouTube pasa de 100 caracteres');
  const hy = cuentaHashtags(t.youtube.titulo + ' ' + t.youtube.descripcion);
  if (hy > MAX_HASHTAGS) mal.push('YouTube lleva ' + hy + ' hashtags (con #Shorts): máximo 5');
  const hm = cuentaHashtags(t.meta.texto);
  if (hm > MAX_HASHTAGS) mal.push('Facebook e Instagram llevan ' + hm + ' hashtags: máximo 5');
  if (t.meta.texto.length > MAX_META) mal.push('Facebook e Instagram: ' + miles(t.meta.texto.length) + ' caracteres, máximo 2,200');
  const ht = cuentaHashtags(t.tiktok.texto);
  if (ht > MAX_HASHTAGS) mal.push('TikTok lleva ' + ht + ' hashtags: máximo 5');
  return mal;
}

const huellaTexto = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 12);

// Las ediciones del hub sobre una copia del texto (la última de cada campo es la que vale)
function aplicaEdiciones(t, ediciones) {
  const n = JSON.parse(JSON.stringify(t));
  for (const e of ediciones || []) {
    if (!CAMPOS_TEXTO.includes(e.campo) || typeof e.despues !== 'string') throw new Error('Edición inválida: ' + e.campo);
    const [a, b] = e.campo.split('.'); n[a][b] = e.despues;
  }
  return n;
}

// Cada red con su fecha del calendario, o la de YouTube si no tiene. TikTok siempre va a la bandeja (ahí se le da «Publicar»).
function fechasPublicar(f = {}) {
  const yt = f.youtube || null;
  return { youtube: yt, facebook: f.facebook || yt, instagram: f.instagram || yt, tiktok: 'bandeja' };
}

// ── El paquete para publicar (hub.js paquete <tarjeta>): lo aprobado en el hub, en la carpeta de entrega Atomic/videos/<nombre>/ ──
const fs = require('fs'), path = require('path');
// El nombre de la carpeta: el título del video sin lo que Windows no acepta en un nombre de archivo
const nombreCarpeta = s => String(s || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
const RED = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram' };
// Las 12:00 del centro de México de ese día, en hora de San Diego («10:00 AM»), igual que la página
function horaSanDiego(fecha) {
  const [y, m, d] = String(fecha).split('-').map(Number);
  const hm = ms => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
  let ms = Date.UTC(y, m - 1, d, 18);
  for (let h = 14; h <= 22; h++) if (hm(Date.UTC(y, m - 1, d, h)) === '12:00') { ms = Date.UTC(y, m - 1, d, h); break; }
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' }).format(new Date(ms)).replace(/[  ]/g, ' ');
}
// deps: { api (Ultron con la llave de la compu), dir (carpeta del video en films), atomic (carpeta Atomic), guion (archivo en guiones/) }
async function paquete(n, { api, dir, atomic, guion, candado = null }) {
  const { entrega: e } = await api('/hub/entrega-de?n=' + n);
  const video = JSON.parse(fs.readFileSync(path.join(dir, 'video.json'), 'utf8')), final = path.join(dir, 'render', video.salida || 'final.mp4');
  const faltan = [];
  if (!fs.existsSync(final)) faltan.push('el video final');
  if (!e?.aprobado?.miniatura) faltan.push('la miniatura');
  if (!e?.aprobado?.texto) faltan.push('el texto');
  if (!e?.texto?.srt) faltan.push('los subtítulos');
  if (faltan.length) throw new Error('Falta: ' + faltan.join(', ') + '. Apruébalo en el hub antes de publicar.');
  if (candado) await candado(dir);   // 25-dic-2026: con una flecha que no señala su pieza no hay paquete (_biblioteca/candado_flechas.py)
  const { opcion, idioma } = e.aprobado.miniatura, dm = path.join(dir, 'miniaturas');
  // La que aprobaste: por su nombre exacto y, si el hub tiene su huella, solo si es el mismo archivo que viste
  const op = (e.miniaturas?.opciones || []).find(o => o.id === opcion);
  // Desde el 7-dic-2026 la de inglés es opcional: solo se copia si existe
  const minis = op ? ['miniatura ' + opcion + ' - ' + op.nombre + '.jpg', ...(op.huellaEn || fs.existsSync(path.join(dm, 'miniatura ' + opcion + ' - ' + op.nombre + ' (ingles).jpg')) ? ['miniatura ' + opcion + ' - ' + op.nombre + ' (ingles).jpg'] : [])]
    : fs.readdirSync(dm).filter(f => f.startsWith('miniatura ' + opcion + ' - ') && f.toLowerCase().endsWith('.jpg'));
  if (!minis.length || minis.some(f => !fs.existsSync(path.join(dm, f)))) throw new Error('No encontré la miniatura ' + opcion + ' en ' + dm);
  const huella = f => crypto.createHash('sha256').update(fs.readFileSync(path.join(dm, f))).digest('hex').slice(0, 16);
  if (op && ((op.huella && huella(minis[0]) !== op.huella) || (op.huellaEn && huella(minis[1]) !== op.huellaEn)))
    throw new Error('La miniatura ' + opcion + ' cambió en tu compu desde que la aprobaste: pide que se vuelva a subir al hub y revísala otra vez.');
  const carpeta = path.join(atomic, 'videos', nombreCarpeta(video.titulo || path.basename(dir))), dt = path.join(carpeta, 'titulo descripcion y hashtags');
  for (const d of ['video', 'miniaturas', 'guion']) fs.mkdirSync(path.join(carpeta, d), { recursive: true });
  fs.mkdirSync(dt, { recursive: true });
  fs.copyFileSync(final, path.join(carpeta, 'video', path.basename(final)));
  for (const f of minis) fs.copyFileSync(path.join(dm, f), path.join(carpeta, 'miniaturas', f));
  if (guion && fs.existsSync(path.join(atomic, 'guiones', guion))) fs.copyFileSync(path.join(atomic, 'guiones', guion), path.join(carpeta, 'guion', guion));
  fs.copyFileSync(path.join(dir, e.texto.srt.archivo), path.join(carpeta, e.texto.srt.archivo));
  const t = e.texto.datos;
  fs.writeFileSync(path.join(dt, 'youtube.txt'), 'TÍTULO\n' + t.youtube.titulo + '\n\nDESCRIPCIÓN\n' + t.youtube.descripcion + '\n');
  fs.writeFileSync(path.join(dt, 'facebook e instagram.txt'), t.meta.texto + '\n');
  fs.writeFileSync(path.join(dt, 'tiktok.txt'), t.tiktok.texto + '\n');
  const ahora = e.publicar?.cuando !== 'programar', f = fechasPublicar(e.publicar?.fechas || {});
  const cuando = red => ahora ? 'ahora' : f[red] ? f[red] + ' a las 12:00 del centro de México (' + horaSanDiego(f[red]) + ' en San Diego)' : 'sin fecha en el calendario';
  const resumen = [
    'Paquete de «' + (video.titulo || path.basename(dir)) + '» en ' + carpeta,
    'Miniatura: ' + opcion + ' en ' + (idioma === 'en' ? 'inglés' : 'español') + ' (' + minis.join(', ') + ')',
    'Subtítulos: ' + e.texto.srt.archivo + ' (' + e.texto.srt.lineas + ' líneas)',
    ...Object.entries(RED).map(([k, nombre]) => nombre + ': ' + cuando(k)),
    'TikTok: a tu bandeja (ahí le das «Publicar»)',
    '', 'YouTube · título: ' + t.youtube.titulo, 'YouTube · descripción: ' + t.youtube.descripcion,
    'Facebook e Instagram: ' + t.meta.texto, 'TikTok: ' + t.tiktok.texto,
  ].join('\n');
  return { carpeta, resumen };
}

module.exports = { CAMPOS_TEXTO, cuentaHashtags, validaTexto, huellaTexto, aplicaEdiciones, fechasPublicar, nombreCarpeta, paquete };
