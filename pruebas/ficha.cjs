// node --test pruebas/ficha.cjs — la ficha SEO de cada video (cómo le dice la gente, los cinco que más pegaron, títulos con sus datos)
const test = require('node:test');
const assert = require('node:assert/strict');
const f = require('../ficha.js');

const v = (id, titulo, canal, vistas, outlier, mas = {}) => ({ id, titulo, canal, suscriptores: 1000, vistas, outlier, publicado: '2026-12-01', segundos: 60, ...mas });
const TEMA = {
  veredicto: 'Casi nadie lo ha hecho en español.',
  en_los_canales_del_nicho: [v('n1', 'Así funciona un cerillo por dentro', 'Rival Uno', 50000, 4.2), v('yo', 'El cerillo', 'Atomic Castle', 9e6, 99)],
  youtube_este_mes: [v('m1', 'Cerillos: por qué solo prenden en la caja', 'Chico', 20000, 12), v('n1', 'Así funciona un cerillo por dentro', 'Rival Uno', 50000, 4.2)],
  youtube_mas_vistos_del_anio: [v('a1', 'LA TIK TOKER GIOVANNA CERILLONI', 'Otro', 900000, null), v('a2', 'El fósforo explicado', 'Grande', 300000, null), v('quitar', 'Cerillo América golazo', 'Futbol', 800000, 50)],
  en_ingles: [v('e1', 'How a match works', 'Eng', 4e6, 30), v('e2', 'Met my match (Official Music Video)', 'Say Now', 5e6, 170), v('e3', 'Why matches only light on the box', 'Eng2', 1e6, 8), v('e4', 'Safety matches explained', 'Eng3', 2e6, null)],
};
const OPC = { palabras: ['cerillo', 'fósforo'], palabrasEn: ['match works', 'matches', 'safety match'], noSon: ['quitar'] };

test('nombra: el texto nombra el aparato como palabra entera, con o sin plural y sin importar acentos', () => {
  assert.equal(f.nombra('Cómo prender CERILLOS sin caja', ['cerillo']), true);
  assert.equal(f.nombra('Giovanna Amedeo Cerilloni', ['cerillo']), false);
  assert.equal(f.nombra('El fosforo explicado', ['cerillo', 'fósforo']), true);
  assert.equal(f.nombra('Los niveles láser por dentro', ['nivel láser']), true);
  assert.equal(f.nombra('', ['cerillo']), false); assert.equal(f.nombra('algo', []), false); assert.equal(f.nombra(null, ['x']), false);
  assert.equal(f.norma('  ¿Cómo  FUNCIONA la Montaña-Rusa? '), 'como funciona la montana rusa');
});

test('deLaGente: de lo que sugiere YouTube solo queda lo que nombra el aparato, en su orden y sin repetir', () => {
  const s = ['cerillos', 'porque se hacen chinches', 'Como prender cerillos sin caja', 'cerillos', 'para qué sirve el fósforo'];
  assert.deepEqual(f.deLaGente(s, ['cerillo', 'fósforo']), ['cerillos', 'Como prender cerillos sin caja', 'para qué sirve el fósforo']);
  assert.deepEqual(f.deLaGente(null, ['cerillo']), []);
});

test('losQueMasPegaron: primero los de español del tema, por veces lo suyo; se llena con inglés; fuera el canal propio, los que no son y los repetidos', () => {
  const g = f.losQueMasPegaron(TEMA, OPC);
  assert.deepEqual(g.map(x => x.id), ['m1', 'n1', 'a2', 'e1', 'e3']);
  assert.deepEqual(g.map(x => x.idioma), ['es', 'es', 'es', 'en', 'en']);
  assert.deepEqual(g[0], { id: 'm1', titulo: 'Cerillos: por qué solo prenden en la caja', canal: 'Chico', suscriptores: 1000, vistas: 20000, veces: 12, publicado: '2026-12-01', segundos: 60, idioma: 'es', enlace: 'https://www.youtube.com/shorts/m1' });
  assert.equal(g[2].veces, null);
  assert.deepEqual(f.losQueMasPegaron(TEMA, { ...OPC, n: 2 }).map(x => x.id), ['m1', 'n1']);
  const otros = [{ id: 'o1', titulo: 'El cerillo explicado a fondo', canal: 'Nicho', vistas: 90000, outlier: 40, publicado: '2026-11-01', segundos: 200, idioma: 'es' }, { id: 'o2', titulo: 'Safety matches, explained', canal: 'NichoEn', vistas: 10000, outlier: 99, idioma: 'en' },
    { id: 'o3', titulo: 'Otra cosa', canal: 'Nicho', vistas: 9e9, outlier: 999, idioma: 'es' }, { id: 'm1', titulo: 'Cerillos repetido', canal: 'Chico', vistas: 1, outlier: 1, idioma: 'es' }, { id: 'o4', titulo: 'El cerillo de casa', canal: 'atomic castle', vistas: 5, outlier: 500 }];
  const con = f.losQueMasPegaron(TEMA, { ...OPC, otros, n: 6 });
  assert.deepEqual(con.map(x => x.id), ['o1', 'm1', 'n1', 'a2', 'o2', 'e1']); assert.equal(con[0].enlace, 'https://www.youtube.com/watch?v=o1'); assert.equal(con[1].vistas, 20000);
  // Un candidato sin idioma (de una búsqueda) vale como inglés si nombra el aparato en inglés y no en español
  const sinIdioma = f.losQueMasPegaron(TEMA, { ...OPC, n: 9, otros: [{ id: 'o5', titulo: 'Why safety matches work', canal: 'Sin idioma', vistas: 20000, outlier: 5 }, { id: 'o6', titulo: 'Why safety matches fail', canal: 'Marcado', vistas: 20000, outlier: 5, idioma: 'es' }] });
  assert.equal(sinIdioma.find(x => x.id === 'o5').idioma, 'en'); assert.equal(sinIdioma.some(x => x.id === 'o6'), false);
  const fresco = f.losQueMasPegaron(TEMA, { ...OPC, frescos: { n1: { vistas: 60000, veces: 50, segundos: 95 }, a2: { hashtags: [] } } });
  assert.deepEqual(fresco.map(x => x.id), ['n1', 'm1', 'a2', 'e1', 'e3']); assert.equal(fresco[0].vistas, 60000); assert.equal(fresco[0].veces, 50); assert.equal(fresco[0].segundos, 95); assert.equal(fresco[2].vistas, 300000);
  // Con menos de 10 mil vistas, las «veces lo suyo» de un canal chiquito no dicen nada: esos van al final, por vistas
  const piso = f.losQueMasPegaron({ youtube_este_mes: [v('chico', 'El cerillo chico', 'Mini', 6264, 113.9), v('medio', 'El cerillo medio', 'Medio', 21528, 13.6), v('nada', 'El cerillo sin vistas', 'Cero', null, 500), v('poco', 'El cerillo poco', 'Poco', 9999, 2)], en_ingles: [v('eng', 'A match', 'E', 1e6, 400), v('engchico', 'A small match', 'E2', 50, 900)] }, { palabras: ['cerillo'], n: 9 });
  assert.deepEqual(piso.map(x => x.id), ['medio', 'eng', 'poco', 'chico', 'nada', 'engchico']);
  assert.deepEqual(f.losQueMasPegaron({}, OPC), []); assert.deepEqual(f.losQueMasPegaron(null, OPC), []);
  assert.deepEqual(f.losQueMasPegaron({ en_ingles: TEMA.en_ingles }, { palabras: ['cerillo'] }).map(x => x.id), ['e2', 'e1', 'e3', 'e4']);
});

test('delNicho: el tema en los videos de rivales ya guardados en la compu, cada uno una vez y con su idioma', () => {
  const shorts = { s1: { t: 'El péndulo dentro de un nivelador láser #fisica', p: '2026-11-23', o: 2.2, v: 21429, canal: '¿Por Qué Funciona?', idioma: 'es' }, s2: { t: 'Otra cosa', p: '2026-11-01', o: 9, v: 9, canal: 'X', idioma: 'es' }, r1: { t: 'Nivel láser viejo', p: '2026-01-01', o: 1, v: 1, canal: 'Viejo', idioma: 'es' }, s3: { t: 'Why you need a good laser level', p: '2026-10-01', o: 1.2, v: 5638, canal: 'Sparky', idioma: 'en' } };
  const rivales = { canales: [{ nombre: 'Canal Cero', idioma: 'es', subs: 5000 }, { nombre: 'Canal Uno', idioma: 'en', subs: 70 }], recientes: [{ canal: 'Reciente', idioma: 'es', id: 'r1', titulo: 'Así se endereza un nivel láser', publicado: '2026-12-20T10:00:00Z', vistas: 800, outlier: 3.3, dur: 146 }], virales: [{ canal: 'Viral', idioma: 'en', id: 'v1', titulo: 'Laser level trick', publicado: '2026-12-01T00:00:00Z', vistas: 5e6, outlier: 900, dur: 9 }],
    catalogo: [{ c: 0, id: 'c1', t: 'Niveles láser por dentro', p: '2026-09-09', v: 3000, o: 0.5 }, { c: 1, id: 'c2', t: 'A laser level in my truck', p: '2026-08-08', v: 153, o: 0 }, { c: 0, id: 'c3', t: 'Laser level en español no cuenta', p: '2026-08-08', v: 1, o: 1 }] };
  const r = f.delNicho(['nivel láser', 'nivelador láser'], ['laser level'], shorts, rivales);
  assert.deepEqual(r.map(x => x.id), ['r1', 'v1', 'c1', 'c2', 's1', 's3']);
  assert.deepEqual(r[0], { id: 'r1', titulo: 'Así se endereza un nivel láser', canal: 'Reciente', suscriptores: null, vistas: 800, outlier: 3.3, publicado: '2026-12-20', segundos: 146, idioma: 'es' });
  assert.deepEqual(r[2], { id: 'c1', titulo: 'Niveles láser por dentro', canal: 'Canal Cero', suscriptores: 5000, vistas: 3000, outlier: 0.5, publicado: '2026-09-09', segundos: null, idioma: 'es' });
  assert.deepEqual(r[4], { id: 's1', titulo: 'El péndulo dentro de un nivelador láser #fisica', canal: '¿Por Qué Funciona?', suscriptores: null, vistas: 21429, outlier: 2.2, publicado: '2026-11-23', segundos: null, idioma: 'es' });
  assert.equal(r[3].idioma, 'en'); assert.deepEqual(f.delNicho(['x'], [], null, null), []); assert.deepEqual(f.delNicho(['nivel láser', 'nivelador láser'], [], shorts, null).map(x => x.id), ['s1', 'r1']);
});

test('variantes: la forma de decirlo que más títulos en español usan va primero; luego la que más sugiere YouTube', () => {
  const g = f.losQueMasPegaron(TEMA, OPC), s = [{ busqueda: 'cerillo', lugar: 1, frase: 'cerillos' }, { busqueda: 'cerillo', lugar: 2, frase: 'cerillo electrico' }, { busqueda: 'fosforo', lugar: 1, frase: 'fosforo blanco' }];
  assert.deepEqual(f.variantes(['fósforo', 'cerillo', 'cerilla'], s, g), [
    { frase: 'cerillo', en_sugerencias: 2, lugar: 1, en_titulos: 2, vistas: 70000 },
    { frase: 'fósforo', en_sugerencias: 1, lugar: 1, en_titulos: 1, vistas: 300000 },
    { frase: 'cerilla', en_sugerencias: 0, lugar: null, en_titulos: 0, vistas: 0 }]);
});

test('cuenta y hashtagsDe: cuántos videos usan cada hashtag o etiqueta, sin distinguir mayúsculas ni acentos', () => {
  assert.deepEqual(f.hashtagsDe('Mira esto #ComoFunciona #cerillos. Y #Física_1 (no es # suelto)'), ['#ComoFunciona', '#cerillos', '#Física_1']);
  assert.deepEqual(f.hashtagsDe(null), []); assert.deepEqual(f.hashtagsDe('#Obra #obra #DIY #OBRA #diy'), ['#Obra', '#DIY']);
  assert.deepEqual(f.cuenta([['#ComoFunciona', '#cerillos', '#comofunciona'], ['#comoFunciona'], ['#Shorts', '#cerillos'], []]), [{ texto: '#ComoFunciona', veces: 2 }, { texto: '#cerillos', veces: 2 }, { texto: '#Shorts', veces: 1 }]);
});

test('enOtrasRedes: los videos del tema que ya subieron las cuentas medidas del nicho en TikTok e Instagram', () => {
  const tiktok = { cuentas: [{ u: 'rival', nombre: 'Rival | TikTok' }], videos: [{ cuenta: 'rival', id: '77', titulo: 'El cerillo por dentro #cerillo', vistas: 5000, veces: 3.1 }, { cuenta: 'rival', id: '78', titulo: 'Otra cosa', vistas: 9e6, veces: 50 }] };
  const instagram = { cuentas: [{ u: 'ig', nombre: 'La de IG' }], reels: [{ cuenta: 'ig', enlace: 'https://www.instagram.com/reel/X/', texto: 'Así prenden los\ncerillos', vistas: 70000, veces: 2 }, { cuenta: 'sin', enlace: 'e', texto: 'cerillos otra vez', vistas: 10, veces: null }] };
  assert.deepEqual(f.enOtrasRedes(['cerillo'], tiktok, instagram), [
    { red: 'TikTok', cuenta: 'Rival | TikTok', titulo: 'El cerillo por dentro #cerillo', vistas: 5000, veces: 3.1, enlace: 'https://www.tiktok.com/@rival/video/77' },
    { red: 'Instagram', cuenta: 'La de IG', titulo: 'Así prenden los cerillos', vistas: 70000, veces: 2, enlace: 'https://www.instagram.com/reel/X/' },
    { red: 'Instagram', cuenta: 'sin', titulo: 'cerillos otra vez', vistas: 10, veces: null, enlace: 'e' }]);
  assert.deepEqual(f.enOtrasRedes(['cerillo'], null, null), []);
});

test('datosDeTitulo: letras, si lleva la frase principal, qué búsquedas de la gente contiene y a cuál de los cinco se parece', () => {
  const g = f.losQueMasPegaron(TEMA, OPC), s = [{ busqueda: 'cerillo', lugar: 3, frase: 'cerillos de seguridad' }, { busqueda: 'como funciona cerillo', lugar: 1, frase: 'Cómo funciona un cerillo' }, { busqueda: 'cerillo', lugar: 9, frase: 'cerillo electrico' }];
  const d = f.datosDeTitulo('¿Cómo funciona un cerillo? Por qué solo prende en la caja', { principal: 'cerillo', palabras: ['cerillo', 'fósforo'], sugerencias: s, ganadores: g });
  assert.equal(d.letras, 57); assert.equal(d.cabe, true); assert.equal(d.lleva_principal, true);
  assert.deepEqual(d.busquedas, [{ frase: 'Cómo funciona un cerillo', lugar: 1, busqueda: 'como funciona cerillo' }]);
  assert.deepEqual(d.parecido, { titulo: 'Cerillos: por qué solo prenden en la caja', canal: 'Chico', vistas: 20000, veces: 12 });
  const largo = f.datosDeTitulo('x'.repeat(101), { principal: 'cerillo', sugerencias: s, ganadores: g });
  assert.equal(largo.cabe, false); assert.equal(largo.lleva_principal, false); assert.deepEqual(largo.busquedas, []); assert.equal(largo.parecido, null);
  assert.equal(f.datosDeTitulo('El cerillo', { principal: '', sugerencias: [], ganadores: [] }).lleva_principal, false);
  // Compartir solo el nombre del aparato no es parecerse (un nombre de dos palabras haría que todo se pareciera a todo)
  const telmo = [{ titulo: 'Nivel Láser Autonivelante a Batería 360° 16 Líneas', canal: 'T', vistas: 13039, veces: 7.6 }, { titulo: 'El péndulo y los imanes escondidos en un nivelador láser', canal: 'P', vistas: 21528, veces: 13.6 }];
  assert.equal(f.datosDeTitulo('¿Cómo sabe un nivel láser que lo pusiste chueco?', { principal: 'nivel láser', palabras: ['nivel láser', 'nivelador láser', 'láser autonivelante'], ganadores: telmo }).parecido, null);
  assert.equal(f.datosDeTitulo('Nivel láser autonivelante: el péndulo y los imanes que lo enderezan', { principal: 'nivel láser', palabras: ['nivel láser', 'nivelador láser', 'láser autonivelante'], ganadores: telmo }).parecido.canal, 'P');
});

const DECISIONES = { frase_principal: 'cerillo', por_que: 'Es como lo escriben.', secundarias: ['fósforo'], titulos: [{ titulo: '¿Cómo funciona un cerillo? Por qué solo prende en la caja', por_que: 'Lleva la búsqueda entera.' }, { titulo: 'El fósforo por dentro' }, { titulo: 'y'.repeat(120) + ' cerillo' }],
  titulo_escogido: null, primera_frase: 'La cabeza de un cerillo no prende sola.', letrero: 'CERILLO', miniatura_texto: 'POR QUÉ SOLO EN LA CAJA', miniatura_estilo: null,
  hashtags: { youtube: ['#cerillo', '#comofunciona', '#Shorts'], cortas: ['#a', '#b', '#c', '#d', '#e', '#f'] }, etiquetas: ['cerillo', 'fosforo'] };

test('avisosDe: avisa lo que no cumple y no corrige nada solo', () => {
  const a = f.avisosDe(DECISIONES).join('\n');
  assert.match(a, /título 2 no lleva la frase principal/i); assert.match(a, /título 3 pasa de 100 letras \(128\)/i); assert.doesNotMatch(a, /título 1/i);
  assert.match(a, /Facebook, Instagram y TikTok llevan 6 hashtags/); assert.doesNotMatch(a, /YouTube lleva/); assert.match(a, /texto de la miniatura no lleva la frase principal/i);
  assert.doesNotMatch(a, /primera frase/i); assert.doesNotMatch(a, /letrero/i);
  assert.deepEqual(f.avisosDe({ ...DECISIONES, titulos: DECISIONES.titulos.slice(0, 1), hashtags: { youtube: ['#1', '#2', '#3', '#4', '#5', '#6'], cortas: [] }, miniatura_texto: '', primera_frase: 'Nada que ver.', etiquetas: ['x'.repeat(501)] }),
    ['Van 1 de los tres títulos.', 'La primera frase de la voz no lleva la frase principal («cerillo»).', 'YouTube lleva 6 hashtags; el máximo es 5 contando #Shorts.', 'Las etiquetas suman 501 letras; el máximo es 500.']);
  assert.deepEqual(f.avisosDe({}), ['Falta escoger la frase principal.', 'Van 0 de los tres títulos.']);
  assert.deepEqual(f.avisosDe(null), []);
});

const DATOS = { aparato: 'El cerillo', n: 70, palabras: ['cerillo', 'fósforo'], palabras_en: OPC.palabrasEn, armado: '2026-12-22T20:00:00.000Z', tema: TEMA,
  sugerencias: [{ busqueda: 'cerillo', lista: ['cerillos', 'cerillo | electrico', 'cerillo america'] }, { busqueda: 'como funciona cerillo', lista: ['Cómo funciona un cerillo'] }], preguntas: ['como prender cerillos sin caja', 'porque se hacen chinches'],
  videos: { m1: { hashtags: ['#cerillos', '#ComoFunciona'], etiquetas: ['cerillo', 'fosforo'] }, n1: { hashtags: ['#comofunciona'], etiquetas: [] } }, aperturas: { m1: 'Si raspas un cerillo\ncontra la pared no pasa nada' },
  otras_redes: [{ red: 'TikTok', cuenta: 'Rival | TikTok', titulo: 'El cerillo por dentro', vistas: 5000, veces: 3.1, enlace: 'https://t' }], portadas: 'portadas.jpg', falto: ['yt.js guion n1: este video no tiene subtítulos en YouTube'] };

test('ficha: el texto lleva la propuesta con sus datos al lado, cómo le dice la gente, los cinco y lo que faltó', () => {
  const t = f.enTexto({ datos: DATOS, decisiones: { ...DECISIONES, no_son: ['quitar'], aperturas: { e1: 'Leída en Chrome' } } });
  assert.match(t, /^# Ficha SEO: El cerillo/); assert.match(t, /## Lo que se propone/); assert.match(t, /Frase principal:\*\* «cerillo»/);
  assert.match(t, /\| 1 \| ¿Cómo funciona un cerillo\? Por qué solo prende en la caja \| 57 \| sí \| «Cómo funciona un cerillo» \(sugerencia 1 de «como funciona cerillo»\) \|\n/);
  assert.match(t, /\n\nEl título 1 se parece al de Chico \(«Cerillos: por qué solo prenden en la caja», 20,000 vistas, 12 veces lo suyo\)\.\n/); assert.ok(!t.includes('Se parece a |'));
  assert.match(t, /\| 2 \| El fósforo por dentro \| 21 \| no \|/); assert.match(t, /### Avisos[\s\S]*título 3 pasa de 100 letras/);
  assert.match(t, /Falta que apruebes el estilo de la miniatura/); assert.match(t, /!\[[^\]]*\]\(portadas\.jpg\)/);
  assert.match(t, /\| cerillo \| 2 \| 70,000 \| 4 \|/); assert.match(t, /«cerillo»: cerillos · cerillo · electrico · cerillo america/);
  assert.match(t, /## Qué pregunta la gente\n\n- como prender cerillos sin caja\n\n/); assert.ok(!t.includes('chinches'));
  assert.match(t, /\| 1 \| Cerillos: por qué solo prenden en la caja \| Chico \| 20,000 \| 12 \| 1:00 \| 2026-12-01 \| español \|/); assert.match(t, /\| 4 \| How a match works \| Eng \| 4,000,000 \| 30 \| 1:00 \| 2026-12-01 \| inglés \|/);
  assert.match(t, /Cómo abre: «Si raspas un cerillo contra la pared no pasa nada»/); assert.match(t, /Cómo abre: «Leída en Chrome»/); assert.match(t, /Cómo abre: sin dato/);
  assert.match(t, /#ComoFunciona \(2\)/); assert.match(t, /TikTok · Rival · TikTok: «El cerillo por dentro» — 5,000 vistas, 3\.1 veces lo suyo/);
  assert.match(t, /de menos de 10 mil vistas van al final/); assert.match(t, /## Lo que faltó leer\n\n- yt\.js guion n1/); assert.ok(!t.includes('Cerillo América'));
  assert.equal(t.split('\n').filter(x => /^\| \d \| .*(español|inglés|sin dato) \|$/.test(x)).every(x => x.split('|').length === 10), true);
  assert.ok(!/undefined|NaN|\bnull\b/.test(t));
});

test('ficha: sin propuesta todavía, con título escogido, y cuando nadie lo ha explicado en español', () => {
  const sola = f.enTexto({ datos: { ...DATOS, tema: { en_ingles: TEMA.en_ingles }, otras_redes: [], preguntas: [], portadas: null, falto: [], videos: {}, aperturas: {} }, decisiones: null });
  assert.match(sola, /Falta la propuesta/); assert.match(sola, /En la búsqueda no salió ninguno en español/); assert.match(sola, /Ninguna cuenta medida del nicho/); assert.match(sola, /YouTube no sugirió preguntas/);
  assert.ok(!sola.includes('portadas.jpg')); assert.ok(!sola.includes('## Lo que faltó leer')); assert.ok(!/undefined|NaN|\bnull\b/.test(sola));
  const lista = f.enTexto({ datos: DATOS, decisiones: { ...DECISIONES, titulo_escogido: 2, miniatura_estilo: 'Aparato grande y dos palabras' } });
  assert.match(lista, /## Lo decidido/); assert.match(lista, /\*\*Escogido: el 2\.\*\* El fósforo por dentro/); assert.match(lista, /Estilo de la miniatura aprobado: Aparato grande y dos palabras/);
  const mas = f.enTexto({ datos: { ...DATOS, del_nicho: [{ id: 'g1', titulo: 'El cerillo | guardado', canal: 'Del nicho', vistas: 100000, outlier: 77, publicado: '2026-10-10', segundos: null, idioma: 'es' }], buscados: [{ id: 'b1', titulo: 'Cómo funciona un cerillo de seguridad', canal: 'Buscado', suscriptores: 10, vistas: 40000, outlier: 60, publicado: '2026-10-11', segundos: 5 }], videos: { ...DATOS.videos, m1: { ...DATOS.videos.m1, vistas: 25000, veces: 15, segundos: 94 } } }, decisiones: { ...DECISIONES, no_son: ['quitar'] } });
  assert.match(mas, /\| 1 \| El cerillo · guardado \| Del nicho \| 100,000 \| 77 \| sin dato \| 2026-10-10 \| español \|/); assert.match(mas, /\| 2 \| Cómo funciona un cerillo de seguridad \| Buscado \| 40,000 \| 60 \| 0:05 \| 2026-10-11 \| español \|/);
  assert.match(mas, /\| 3 \| Cerillos: por qué solo prenden en la caja \| Chico \| 25,000 \| 15 \| 1:34 \| 2026-12-01 \| español \|/); assert.match(mas, /\| cerillo \| 4 \| 215,000 \| 4 \|/);
  // Las portadas guardadas son de ciertos cinco: si los cinco cambian (se quitó uno que no era), no se enseña una imagen que ya no corresponde
  const mismas = f.enTexto({ datos: { ...DATOS, portadas_de: ['m1', 'n1', 'a2', 'e1', 'e3'] }, decisiones: { ...DECISIONES, no_son: ['quitar'] } });
  assert.match(mismas, /\]\(portadas\.jpg\)/); assert.doesNotMatch(mismas, /ya no corresponden/);
  const otras = f.enTexto({ datos: { ...DATOS, portadas_de: ['m1', 'n1', 'a2', 'e1', 'e3'] }, decisiones: { ...DECISIONES, no_son: ['quitar', 'n1'] } });
  assert.ok(!otras.includes('portadas.jpg')); assert.match(otras, /Las portadas guardadas ya no corresponden a estos cinco/);
  // Las preguntas de la gente también cuentan como búsquedas que un título puede llevar
  const conPregunta = f.enTexto({ datos: DATOS, decisiones: { ...DECISIONES, titulos: [{ titulo: 'Como prender cerillos sin caja (y por qué casi nunca sale)' }] } });
  assert.match(conPregunta, /\| sí \| «cerillos» \(sugerencia 1 de «cerillo»\); «como prender cerillos sin caja» \(pregunta de las que sugiere YouTube\) \|/);
  // Lo que faltó de «cómo abre» se dice solo mientras falte: si ya se leyó en Chrome y está en decisiones, deja de salir
  const SIN = { ...DATOS, falto: [], sin_apertura: { n1: 'este video no tiene subtítulos en YouTube', noEsDeLosCinco: 'x' } };
  const falta = f.enTexto({ datos: SIN, decisiones: DECISIONES });
  assert.match(falta, /## Lo que faltó leer\n\n- Cómo abre «[^»]+»: no se pudo leer solo \(este video no tiene subtítulos en YouTube\); se lee en Chrome con la receta 29\n$/);
  assert.ok(!f.enTexto({ datos: SIN, decisiones: { ...DECISIONES, aperturas: { n1: 'Ya leída' } } }).includes('## Lo que faltó leer'));
  const vacia = f.enTexto({ datos: { aparato: 'X', palabras: ['x'], armado: '2026-12-22T20:00:00.000Z' }, decisiones: {} });
  assert.match(vacia, /No salió ningún video de este tema/); assert.ok(!/undefined|NaN|\bnull\b/.test(vacia));
});

test('apertura: de lo que dice el video queda la primera frase, o sus primeras 25 palabras si no trae puntos', () => {
  assert.equal(f.apertura('Si raspas un cerillo contra la pared no pasa nada. Pero en la caja prende.'), 'Si raspas un cerillo contra la pared no pasa nada.');
  assert.equal(f.apertura('¿Sabías esto? La cabeza no prende sola. Y hay más.'), '¿Sabías esto? La cabeza no prende sola.');
  assert.equal(f.apertura(Array.from({ length: 40 }, (_, i) => 'p' + i).join(' ')), Array.from({ length: 25 }, (_, i) => 'p' + i).join(' ') + '…');
  assert.equal(f.apertura('  corto\n y sin punto '), 'corto y sin punto'); assert.equal(f.apertura(''), null); assert.equal(f.apertura(null), null);
});

test('carpetaDe y comandos: el nombre de la carpeta y lo que se le pide a yt.js', () => {
  assert.equal(f.carpetaDe(70, 'El cerillo: qué tiene la cabeza y por qué solo prende'), '70-el-cerillo-que-tiene-la');
  assert.equal(f.carpetaDe(null, '¡Montaña Rusa!'), 'montana-rusa');
  assert.deepEqual(f.comandos({ aparato: 'cerillo', palabras: ['cerillo', 'fósforo'], en: 'how a match works', palabrasEn: ['match', 'matches'] }), [
    ['tema', 'cerillo', '--palabras', 'cerillo,fósforo', '--en', 'how a match works', '--palabras-en', 'match,matches'],
    ['buscar', 'como funciona cerillo', '--anio', '--vistas'], ['buscar', 'fósforo', '--anio', '--vistas'],
    ['sugerencias', 'cerillo'], ['sugerencias', 'fósforo'], ['sugerencias', 'como funciona cerillo'], ['sugerencias', 'cerillo', '--preguntas']]);
  const muchos = f.comandos({ aparato: 'x', palabras: ['a', 'b', 'c', 'd', 'e'] });
  assert.equal(muchos.filter(c => c[0] === 'sugerencias').length, 6); assert.deepEqual(muchos.filter(c => c[0] === 'buscar').map(c => c[1]), ['como funciona a', 'b', 'c', 'd']); assert.deepEqual(muchos[0], ['tema', 'x', '--palabras', 'a,b,c,d,e']);
});

test('junta: lo que esta vez no se pudo leer conserva lo de la ficha anterior y queda anotado', () => {
  const antes = { aparato: 'X', tema: { veredicto: 'v' }, sugerencias: [{ busqueda: 'x', lista: ['a'] }], preguntas: ['p'], videos: { a: {} }, aperturas: { a: 'hola' }, portadas: 'portadas.jpg', otras_redes: [1], buscados: [{ id: 'b' }], del_nicho: [{ id: 'viejo' }], falto: ['viejo'] };
  const r = f.junta(antes, { aparato: 'X', tema: null, sugerencias: [], preguntas: null, videos: { b: {} }, aperturas: { b: 'nueva' }, portadas: null, otras_redes: [], buscados: null, del_nicho: [], falto: ['yt.js tema: FRENADO'] });
  assert.deepEqual(r.buscados, [{ id: 'b' }]); assert.deepEqual(r.del_nicho, []);
  assert.deepEqual(r.tema, { veredicto: 'v' }); assert.deepEqual(r.sugerencias, antes.sugerencias); assert.deepEqual(r.preguntas, ['p']);
  assert.deepEqual(r.videos, { a: {}, b: {} }); assert.deepEqual(r.aperturas, { a: 'hola', b: 'nueva' });
  assert.deepEqual(f.junta({ aparato: 'X', sin_apertura: { a: 'viejo', b: 'viejo' } }, { aparato: 'X', aperturas: { b: 'ya' }, sin_apertura: { c: 'nuevo' }, falto: [] }).sin_apertura, { a: 'viejo', c: 'nuevo' }); assert.equal(r.portadas, 'portadas.jpg'); assert.deepEqual(r.otras_redes, []);
  assert.deepEqual(r.falto, ['yt.js tema: FRENADO', 'El tema se quedó como estaba en la ficha anterior.', 'Las sugerencias se quedaron como estaban en la ficha anterior.', 'Las preguntas se quedaron como estaban en la ficha anterior.', 'Las búsquedas de YouTube se quedaron como estaban en la ficha anterior.']);
  const nuevo = { aparato: 'X', tema: { veredicto: 'n' }, sugerencias: [{ busqueda: 'x', lista: [] }], preguntas: [], videos: {}, aperturas: {}, portadas: 'portadas.jpg', otras_redes: [], buscados: [], del_nicho: [], falto: [] };
  assert.deepEqual(f.junta(null, nuevo), nuevo); assert.deepEqual(f.junta(antes, nuevo).tema, { veredicto: 'n' }); assert.deepEqual(f.junta(antes, nuevo).preguntas, []); assert.deepEqual(f.junta(antes, nuevo).buscados, [{ id: 'b' }]);
  // Las búsquedas de YouTube cambian de una corrida a otra: los candidatos que ya se habían visto no se pierden
  const acum = f.junta({ aparato: 'X', tema: { en_ingles: [{ id: 'viejoEn', titulo: 'Old', canal: 'C', vistas: 5, outlier: 2, publicado: '2026-01-01', segundos: 9, likes: 3 }], youtube_este_mes: [{ id: 'viejoEs', titulo: 'Viejo' }, { id: 'b', titulo: 'B en el tema viejo' }] }, buscados: [{ id: 'b', titulo: 'B viejo' }, { id: 'k', titulo: 'K' }] },
    { aparato: 'X', tema: { en_ingles: [] }, sugerencias: [{ busqueda: 'x', lista: [] }], preguntas: [], buscados: [{ id: 'b', titulo: 'B nuevo' }], videos: {}, aperturas: {}, falto: [] });
  assert.deepEqual(acum.buscados.map(x => x.id + ':' + x.titulo), ['b:B nuevo', 'k:K', 'viejoEs:Viejo', 'viejoEn:Old']); assert.deepEqual(acum.buscados[3], { id: 'viejoEn', titulo: 'Old', canal: 'C', suscriptores: null, vistas: 5, outlier: 2, publicado: '2026-01-01', segundos: 9 });
  // Un tema que esta vez vino vacío (YouTube frenó la lectura y yt.js no lo dice como error) no borra el que ya había
  assert.deepEqual(acum.falto, ['El tema vino vacío esta vez (puede ser que YouTube frenó la lectura): se quedó el de la ficha anterior.']); assert.equal(acum.tema.youtube_este_mes.length, 2);
});

test('deRespuestas: reparte lo que contestó yt.js; lo que falló queda anotado y no tumba lo demás', () => {
  const r = f.deRespuestas([
    [['tema', 'x'], { ok: { veredicto: 'v' } }],
    [['buscar', 'como funciona x', '--anio', '--vistas'], { ok: [{ id: 'a', titulo: 'A', canal: 'C', suscriptores: 5, vistas: 9, outlier: 2, publicado: '2026-12-01T10:00:00Z', segundos: 30, likes: 1, descripcion: 'larga' }, { error: 'x' }] }],
    [['buscar', 'y', '--anio', '--vistas'], { error: 'YouTube no dio la búsqueda (429)' }],
    [['buscar', 'z', '--anio', '--vistas'], { ok: [{ id: 'a', titulo: 'A otra vez' }, { id: 'b', titulo: 'B' }] }],
    [['sugerencias', 'x'], { ok: ['x uno', 'x dos'] }],
    [['sugerencias', 'y'], null],
    [['sugerencias', 'x', '--preguntas'], { ok: [] }],
  ]);
  assert.deepEqual(r.tema, { veredicto: 'v' });
  assert.deepEqual(r.buscados, [{ id: 'a', titulo: 'A', canal: 'C', suscriptores: 5, vistas: 9, outlier: 2, publicado: '2026-12-01', segundos: 30 }, { id: 'b', titulo: 'B', canal: '', suscriptores: null, vistas: null, outlier: null, publicado: null, segundos: null }]);
  assert.deepEqual(r.sugerencias, [{ busqueda: 'x', lista: ['x uno', 'x dos'] }]); assert.deepEqual(r.preguntas, []);
  assert.deepEqual(r.falto, ['yt.js buscar y: YouTube no dio la búsqueda (429)', 'yt.js sugerencias y: sin respuesta']); assert.deepEqual(r.sin_sugerencias, ['y']);
  // Lo que yt.js avisa (por ejemplo, que YouTube lo frenó) aunque conteste, queda anotado una sola vez
  const avisado = f.deRespuestas([[['tema', 'x'], { ok: { veredicto: 'v' }, avisos: ['AVISO: YouTube frenó la lectura'] }], [['sugerencias', 'x'], { ok: ['x uno'], avisos: ['AVISO: YouTube frenó la lectura'] }]]);
  assert.deepEqual(avisado.falto, ['yt.js avisó: YouTube frenó la lectura']); assert.deepEqual(avisado.sin_sugerencias, []);
  const nada = f.deRespuestas([[['tema', 'x'], { error: 'FRENADO' }], [['buscar', 'q'], { error: 'e' }], [['sugerencias', 'x', '--preguntas'], { error: 'e' }]]);
  assert.equal(nada.tema, null); assert.equal(nada.buscados, null); assert.equal(nada.preguntas, null); assert.deepEqual(nada.sugerencias, []); assert.equal(nada.falto.length, 3);
});

test('deVideo: de lo que yt.js da de un video quedan sus números de hoy, sus hashtags sin repetir y sus etiquetas', () => {
  assert.deepEqual(f.deVideo([{ id: 'a', titulo: 'Título #Uno', descripcion: 'Texto\n#uno #Dos ' + 'x'.repeat(500), etiquetas: ['e1', 'e2'], vistas: 77, outlier: 3.5, segundos: 94, likes: 2 }]),
    { vistas: 77, veces: 3.5, segundos: 94, hashtags: ['#Uno', '#Dos'], etiquetas: ['e1', 'e2'], descripcion: ('Texto #uno #Dos ' + 'x'.repeat(500)).slice(0, 400) });
  assert.deepEqual(f.deVideo({ id: 'b', titulo: 'Sin nada' }), { vistas: null, veces: null, segundos: null, hashtags: [], etiquetas: [], descripcion: '' });
  assert.equal(f.deVideo([{ error: 'no existe' }]), null); assert.equal(f.deVideo(null), null); assert.equal(f.deVideo([]), null);
});

// ---------- arreglos de la revisión final (22-dic-2026) ----------
test('apertura: un punto que no va seguido de espacio (2.5, EE.UU., puntos suspensivos pegados, una dirección) no corta ni tira palabras', () => {
  assert.equal(f.apertura('Este láser cuesta 2.5 dólares y sirve igual. Mira.'), 'Este láser cuesta 2.5 dólares y sirve igual.');
  assert.equal(f.apertura('El Dr. Pérez inventó esto en EE.UU. hace años.'), 'El Dr. Pérez inventó esto en EE.UU.');
  assert.equal(f.apertura('Espera...esto no es normal… y sigue así.'), 'Espera...esto no es normal… y sigue así.');
  assert.equal(f.apertura('Visita www.algo.com para ver cómo funciona el aparato. Luego sigue.'), 'Visita www.algo.com para ver cómo funciona el aparato.');
});

test('idiomaDeTitulo y losQueMasPegaron: un video en inglés o portugués no entra como español aunque su título lleve la palabra', () => {
  assert.equal(f.idiomaDeTitulo('How an airbag works in slow motion'), 'en'); assert.equal(f.idiomaDeTitulo('Así funciona el airbag de tu carro'), 'es');
  assert.equal(f.idiomaDeTitulo('Nível Laser 16 linhas verde'), 'pt'); assert.equal(f.idiomaDeTitulo('Você não sabia: nivel laser'), 'pt'); assert.equal(f.idiomaDeTitulo('Airbag'), null); assert.equal(f.idiomaDeTitulo(null), null);
  const tema = { en_los_canales_del_nicho: [v('n1', 'Inside an airbag', 'Rival En', 900000, 30)], youtube_este_mes: [v('m1', 'How an airbag works', 'Eng', 5e6, 80), v('m2', 'Así se infla un airbag', 'Esp', 40000, 3), v('m3', 'Airbag', 'Quién sabe', 70000, 9), v('m4', 'Nível Laser e airbag: você não sabia', 'Brasil', 9e6, 99)] };
  const g = f.losQueMasPegaron(tema, { palabras: ['airbag'], palabrasEn: ['airbag'], otros: [{ id: 'n1', titulo: 'Inside an airbag', canal: 'Rival En', vistas: 900000, outlier: 30, idioma: 'en' }] });
  assert.deepEqual(g.map(x => x.id + ':' + x.idioma), ['m2:es', 'm1:en', 'n1:en', 'm3:null']);
  // Sin palabras en inglés, el que está en inglés tampoco se cuenta como español
  assert.deepEqual(f.losQueMasPegaron(tema, { palabras: ['airbag'] }).map(x => x.id + ':' + x.idioma), ['m3:es', 'm2:es']);
  const texto = f.enTexto({ datos: { aparato: 'La bolsa de aire', palabras: ['airbag'], palabras_en: ['airbag'], armado: '2026-12-22T20:00:00.000Z', tema: { youtube_este_mes: [tema.youtube_este_mes[0], tema.youtube_este_mes[2]] } }, decisiones: null });
  assert.match(texto, /no salió ninguno en español/); assert.match(texto, /\| 2 \| Airbag \| Quién sabe \| 70,000 \| 9 \| 1:00 \| 2026-12-01 \| sin dato \|/); assert.match(texto, /\| airbag \| 0 \| 0 \|/);
});

test('datosDeTitulo: la sugerencia que es la misma frase que se escribió no cuenta como búsqueda que el título lleva', () => {
  const s = [{ busqueda: 'nivel láser', lugar: 1, frase: 'nivel láser' }, { busqueda: 'nivel láser', lugar: 4, frase: 'nivel laser autonivelante' }, { busqueda: 'como funciona nivel láser', lugar: 1, frase: 'como funciona nivel laser' }];
  assert.deepEqual(f.datosDeTitulo('¿Cómo sabe un nivel láser que lo pusiste chueco?', { principal: 'nivel láser', sugerencias: s }).busquedas, []);
  assert.deepEqual(f.datosDeTitulo('Nivel láser autonivelante: el péndulo', { principal: 'nivel láser', sugerencias: s }).busquedas, [{ frase: 'nivel laser autonivelante', lugar: 4, busqueda: 'nivel láser' }]);
});

test('ficha: la tabla de títulos aguanta rayas y saltos de renglón en el título, el porqué y los hashtags', () => {
  const dec = { ...DECISIONES, titulos: [{ titulo: 'El cerillo | por\ndentro', por_que: 'Porque sí | y\notra cosa' }, { titulo: 'El fósforo' }, { titulo: 'Cerillo' }], hashtags: { youtube: ['#a|b', '#c\nd'], cortas: [] } };
  const t = f.enTexto({ datos: DATOS, decisiones: dec }), tabla = t.split('\n').filter(x => /^\| [123] \| /.test(x) && !/(español|inglés|sin dato) \|$/.test(x));
  assert.equal(tabla.length, 3); assert.equal(tabla.every(x => x.split('|').length === 7), true); assert.match(tabla[0], /^\| 1 \| El cerillo · por dentro \| 23 \| sí \|/);
  assert.match(t, /\n1\. Porque sí · y otra cosa\n/); assert.match(t, /- Hashtags de YouTube: #a · b #c d\n/);
});

test('ficha: la descripción y el texto corto también llevan la frase principal, y se avisa si no', () => {
  const con = { ...DECISIONES, descripcion: 'Así prende un cerillo: la cabeza no prende sola.', texto_corto: 'La cabeza de un cerillo no prende sola 🔥 #cerillo' };
  const t = f.enTexto({ datos: DATOS, decisiones: con });
  assert.match(t, /- Primera línea de la descripción de YouTube: «Así prende un cerillo: la cabeza no prende sola\.»\n/); assert.match(t, /- Texto corto de Facebook, Instagram y TikTok: «La cabeza de un cerillo no prende sola 🔥 #cerillo»\n/);
  assert.match(f.enTexto({ datos: DATOS, decisiones: DECISIONES }), /- Primera línea de la descripción de YouTube: falta \(lleva la frase principal; la descripción completa se escribe después del guion\)\n/);
  const a = f.avisosDe({ ...con, descripcion: 'Así prende: la cabeza no prende sola.', texto_corto: 'x'.repeat(201) }).join('\n');
  assert.match(a, /La primera línea de la descripción no lleva la frase principal/); assert.match(a, /El texto corto de Facebook, Instagram y TikTok no lleva la frase principal/); assert.match(a, /El texto corto tiene 201 letras; el máximo es 200\./);
  assert.doesNotMatch(f.avisosDe(con).join('\n'), /descripción|texto corto/i);
});

test('junta: si falló una sola búsqueda de sugerencias o un archivo de la compu, lo de esa parte se queda como estaba', () => {
  const antes = { aparato: 'X', sugerencias: [{ busqueda: 'a', lista: ['a viejo'] }, { busqueda: 'b', lista: ['b viejo'] }, { busqueda: 'c', lista: ['c viejo'] }], del_nicho: [{ id: 'n1', titulo: 'viejo' }, { id: 'n2', titulo: 'se queda' }], otras_redes: [{ red: 'TikTok', enlace: 'e1' }], falto: [] };
  const r = f.junta(antes, { aparato: 'X', tema: { veredicto: 'n' }, sugerencias: [{ busqueda: 'a', lista: ['a nuevo'] }], sin_sugerencias: ['b', 'zz'], preguntas: [], buscados: [], del_nicho: [{ id: 'n1', titulo: 'nuevo' }], otras_redes: [], sin_archivos: ['rivales.json', 'nicho_tiktok.json'], videos: {}, aperturas: {}, falto: ['No se pudo leer datos/rivales.json'] });
  assert.deepEqual(r.sugerencias, [{ busqueda: 'a', lista: ['a nuevo'] }, { busqueda: 'b', lista: ['b viejo'] }]);
  assert.deepEqual(r.falto, ['No se pudo leer datos/rivales.json', 'Las sugerencias de «b» se quedaron como estaban en la ficha anterior.']);
  assert.deepEqual(r.del_nicho, [{ id: 'n1', titulo: 'nuevo' }, { id: 'n2', titulo: 'se queda' }]); assert.deepEqual(r.otras_redes, [{ red: 'TikTok', enlace: 'e1' }]);
  assert.equal('sin_sugerencias' in r, false); assert.equal('sin_archivos' in r, false);
  const primera = f.junta(null, { aparato: 'X', sugerencias: [], sin_sugerencias: ['b'], sin_archivos: ['rivales.json'], falto: [] });
  assert.equal('sin_sugerencias' in primera, false); assert.equal('sin_archivos' in primera, false);
});

test('leeTodo: los que se refrescan, los que se abren y las portadas salen de los candidatos de ahora junto con los de antes', async () => {
  const antes = { aparato: 'El cerillo', palabras: ['cerillo'], palabras_en: [], buscados: [{ id: 'viejo', titulo: 'El cerillo viejo que ya no sale', canal: 'De antes', vistas: 500000, outlier: 90, publicado: '2026-10-01', segundos: 60 }], videos: { viejo: { vistas: 500000, veces: 90, segundos: 60, hashtags: [], etiquetas: [] } }, aperturas: { yaLeido: 'x' }, sin_apertura: {}, del_nicho: [{ id: 'nicho', titulo: 'El cerillo del nicho', canal: 'Nicho', vistas: 80000, outlier: 5, publicado: '2026-09-01', segundos: null, idioma: 'es' }], otras_redes: [], portadas: 'portadas.jpg', portadas_de: ['viejo'], falto: [] };
  const pedidos = [], pegadas = [];
  const yt = cmd => { pedidos.push(cmd.slice(0, 2).join(' '));
    if (cmd[0] === 'tema') return { ok: { veredicto: 'v', youtube_este_mes: [v('m1', 'Así prende un cerillo', 'Chico', 20000, 12)] }, avisos: ['AVISO: van 450 páginas de YouTube leídas hoy'] };
    if (cmd[0] === 'buscar') return { ok: [] };
    if (cmd[0] === 'sugerencias') return cmd[1] === 'cerillo' && !cmd.includes('--preguntas') ? { error: 'se cayó' } : { ok: ['cerillos'] };
    if (cmd[0] === 'video') return cmd[1] === 'm1' ? { error: 'no salió' } : { ok: [{ id: cmd[1], titulo: 't', descripcion: '#uno', etiquetas: [], vistas: 600000, outlier: 95, segundos: 61 }] };
    if (cmd[0] === 'guion') return cmd[1] === 'viejo' ? { ok: { texto: 'Raspa un cerillo contra la pared y no pasa nada. Luego otra cosa.' } } : { ok: { error: 'YouTube no entregó el texto; se puede sacar con el Whisper de la computadora' } };   // bajar el audio no se hace: esa parte no se repite en la ficha
  };
  const d = await f.leeTodo({ antes, decisiones: null, aparato: 'El cerillo', palabras: ['cerillo'], en: null, palabrasEn: [], n: null, dir: 'x' },
    { yt, portadas: async (cinco, dir) => { pegadas.push(cinco.map(g => g.id)); return { ok: 'portadas.jpg', faltan: 0, de: cinco.map(g => g.id) }; }, local: f => (f === 'rivales.json' ? null : {}), ahora: () => '2026-12-22T21:00:00.000Z' });
  assert.ok(pedidos.includes('video viejo')); assert.ok(pedidos.includes('guion viejo')); assert.ok(pedidos.includes('video nicho'));
  assert.deepEqual(pegadas, [['nicho', 'viejo', 'm1']]); assert.deepEqual(d.portadas_de, ['nicho', 'viejo', 'm1']); assert.equal(d.videos.viejo.vistas, 600000);
  assert.equal(d.aperturas.viejo, 'Raspa un cerillo contra la pared y no pasa nada.'); assert.equal(d.sin_apertura.m1, 'YouTube no entregó el texto'); assert.equal(d.armado, '2026-12-22T21:00:00.000Z');
  assert.deepEqual(d.del_nicho.map(x => x.id), ['nicho']);   // rivales.json no se pudo leer: los del nicho que ya había se quedan
  assert.deepEqual(d.falto, ['yt.js sugerencias cerillo: se cayó', 'yt.js avisó: van 450 páginas de YouTube leídas hoy', 'No se pudo leer datos/rivales.json: lo que sale de ahí se quedó como estaba.', 'Los números, hashtags y etiquetas de «Así prende un cerillo»: no salió']);
  // Con --ver no se bajan portadas y se quedan las de antes
  const ver = await f.leeTodo({ antes, decisiones: null, aparato: 'El cerillo', palabras: ['cerillo'], en: null, palabrasEn: [], n: null, dir: 'x', ver: true }, { yt, portadas: async () => { throw new Error('no debe bajar'); }, local: () => ({}), ahora: () => 'a' });
  assert.deepEqual(ver.portadas_de, ['viejo']);
});
