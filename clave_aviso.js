// La clave del aviso «¡Despegó…!» no depende del nombre corto: un video sale primero con el inicio de su título y después se le pone
// nombre en nombres.json; con la clave por nombre, el mismo aviso llegaba otra vez al celular (25-dic-2026).
const slug = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const nombreDeTitulo = titulo => (titulo || 'Video nuevo').replace(/[#].*$/, '').trim().slice(0, 42);
// Los publicados antes de esta fecha ya tenían nombre corto y sus avisos se guardaron con él
const CON_NOMBRE = Date.parse('2026-12-07T00:00:00Z');
function claveDespegue(video, red, redes) {
  const v = redes.map(r => video.redes[r]).find(Boolean);
  const por = !v || Date.parse(video.publicado) < CON_NOMBRE ? video.nombre : nombreDeTitulo(v.titulo);
  return 'despegue-' + slug(por) + '-' + red;
}
module.exports = { slug, nombreDeTitulo, claveDespegue };
