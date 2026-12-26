// «¿Le creo a cómo va?» en un navegador: se escogen video y red, la respuesta cambia, las bolitas se tocan y nada se sale de la pantalla.
// Usa el código y el estilo de verdad de plantilla.html. Videos y números inventados. Sin Playwright se salta (dilo al reportar).
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..'), html = fs.readFileSync(path.join(RAIZ, 'plantilla.html'), 'utf8');
const { leCreo } = require('../le_creo.js');
const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'));
const linea = n => { const i = html.indexOf('\nconst ' + n + ' = '); if (i < 0) throw new Error('falta ' + n); return html.slice(i + 1, html.indexOf('\n', i + 1)); };
const seccion = html.slice(html.indexOf('const ACIERTA_UI = '), html.indexOf('function dibujaAciertos('));
const codigo = ['el', 'REDES', 'NOMBRE', 'fmt', 'ZONA', 'dia', 'vecesCorto'].map(linea).join('\n') + '\n' + seccion;
let pw = null; for (const d of ['playwright', process.env.PLAYWRIGHT_DIR, 'C:/Users/ev3re/Documents/VideoHub/films/node_modules/playwright'].filter(Boolean)) { try { pw = require(d); break; } catch { /* el siguiente */ } }

const REDES = ['facebook', 'instagram', 'tiktok', 'youtube'];
const video = (nombre, edad_h, edades) => ({ nombre, edad_h, redes: Object.fromEntries(REDES.map(r => [r, { edad_h, edades: typeof edades === 'function' ? edades(r) : edades }])) });
// 12 aparatos viejos: 4 iban al doble y siguieron; 4 en lo normal; 4 abajo, y la mitad de esos se recuperó
const viejos = Array.from({ length: 12 }, (_, i) => { const g = i % 3, a = [400, 100, 40][g], z = [400, 100, i % 2 ? 900 : 40][g]; return video('Aparato inventado ' + i, 300 + i, { 3: a, 6: a, 24: a, 72: z, 168: z }); });
const NUEVOS = [video('Recién salido', 1, {}), video('Una máquina inventada con un nombre de los largos…', 20, r => ({ 3: 100, 6: r === 'tiktok' ? 900 : r === 'youtube' ? 10 : 100 }))];
const AC = leCreo([...NUEVOS, ...viejos], REDES);

test('se escoge video y red, contesta, y las bolitas dicen qué video fue', { skip: pw ? false : 'esta compu no tiene Playwright: no se pudo probar en un navegador' }, async () => {
  const nav = await pw.chromium.launch();
  try {
    const p = await nav.newPage({ viewport: { width: 390, height: 844 } }), errores = []; p.on('pageerror', e => errores.push(e.message));
    await p.setContent('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + css + '</style></head><body><main id="tablero"><div class="vista" id="v"></div></main></body></html>');
    await p.evaluate(({ codigo, ac }) => { const s = new Function(codigo + '\nreturn seccionLeCreo;')(); window.dibuja = () => document.getElementById('v').replaceChildren(s(ac)); window.dibuja(); }, { codigo, ac: AC });
    const texto = q => p.locator(q).textContent(), boton = t => p.locator('.ac-boton', { hasText: t }), puesto = () => p.locator('.ac-boton[aria-pressed="true"] > span').allTextContents();

    // Abre con el más nuevo que ya tiene 3 horas, no con el recién salido
    assert.deepEqual(await puesto(), [NUEVOS[1].nombre, 'Facebook']);
    await boton('TikTok').click();
    assert.equal(await texto('.ac-dice'), 'Créele: va bien'); assert.equal(await texto('.ac-va'), 'A las 6 horas iba a 9× lo normal');
    const z = AC.pares.find(x => x.de === 6).zonas;
    assert.equal(await texto('.ac-porque'), z.doble.arriba + ' de ' + z.doble.n + ' veces que ibas así, a los 3 días estabas arriba de lo normal.');
    assert.equal(await p.locator('.ac-bola').count(), z.doble.n);
    await boton('YouTube').click();
    assert.equal(await texto('.ac-dice'), 'No lo des por perdido');
    assert.equal(await p.locator('.ac-bola.arr').count(), z.abajo.arriba);
    await p.locator('.ac-bola').first().click();
    assert.match(await texto('.ac-cual'), /^Aparato inventado \d+.+: a las 6 horas iba a [\d.]+× y a los 3 días llegó a .+ lo normal\.$/);
    assert.equal(await p.locator('.ac-bola[aria-pressed="true"]').count(), 1);
    // Al llegar otra medición no se pierde lo escogido
    await p.evaluate(() => window.dibuja()); assert.deepEqual(await puesto(), [NUEVOS[1].nombre, 'YouTube']);
    await boton('Recién salido').click(); assert.equal(await texto('.ac-dice'), 'Todavía es pronto'); assert.equal(await p.locator('.ac-bola').count(), 0);
    assert.equal(await p.locator('.ac-va').isVisible(), false); assert.equal(await p.locator('.ac-cual').isVisible(), false);
    // En un iPhone la respuesta se ve sin bajar, y con la lista larga abierta se acerca sola
    await boton('Una máquina').click(); await p.evaluate(() => scrollTo(0, 0));
    assert.ok(await p.evaluate(() => document.querySelector('.ac-porque').getBoundingClientRect().bottom) < 500, 'la respuesta queda a la vista');
    assert.equal(await p.locator('.ac-boton[title]').count(), 4); await p.getByText('Ver más videos').click(); assert.equal(await p.locator('.ac-boton[title]').count(), AC.videos.length);
    // Con el teclado también
    await boton('Una máquina').focus(); await p.keyboard.press('Enter'); assert.equal((await puesto())[0], NUEVOS[1].nombre);
    for (const ancho of [320, 360, 390, 430, 700, 1280]) {
      await p.setViewportSize({ width: ancho, height: 844 });
      const m = await p.evaluate(() => ({ pagina: document.documentElement.scrollWidth, chicos: [...document.querySelectorAll('.ac-boton')].filter(b => b.getBoundingClientRect().height < 44 || b.scrollWidth > b.clientWidth).length,
        fuera: [...document.querySelectorAll('#v *')].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 0.5).length }));
      assert.deepEqual([m.pagina <= ancho, m.chicos, m.fuera], [true, 0, 0], 'ancho ' + ancho);
    }
    assert.deepEqual(errores, []);
  } finally { await nav.close(); }
});
test('sin videos y sin casos no truena', () => {
  const r = new Function(codigo + '\nreturn respuestaAcierta;')();
  assert.equal(r({ estado: 'sin-dato' }).titulo, 'No hay datos'); assert.equal(r(undefined).titulo, 'No hay datos');
  assert.equal(r({ estado: 'va', zona: 'doble' }, { a: 72, zonas: { doble: { n: 0, arriba: 0, dice: 'no-se-sabe' } } }).porque, 'Ningún otro video tuyo ha ido así.');
  assert.match(r({ estado: 'termino', zona: 'abajo' }).titulo, /abajo de lo normal/);
});
