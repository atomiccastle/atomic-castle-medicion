const test = require('node:test');
const assert = require('node:assert/strict');
const { leeRssTrends, segundos } = require('../tendencias.js');

test('leeRssTrends saca cada búsqueda con su tráfico y sus noticias (y quita las entidades del XML)', () => {
  const xml = '<rss><channel><item><title>sismo temblor hoy</title><ht:approx_traffic>200+</ht:approx_traffic><ht:news_item><ht:news_item_title>Sismo de 5.1 en Oaxaca &amp; Guerrero</ht:news_item_title></ht:news_item><ht:news_item><ht:news_item_title><![CDATA[Así sonó la alerta]]></ht:news_item_title></ht:news_item></item><item><title>mavs</title><ht:approx_traffic>2000+</ht:approx_traffic></item></channel></rss>';
  const r = leeRssTrends(xml, 'MX');
  assert.equal(r.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(r[0])), { q: 'sismo temblor hoy', trafico: '200+', noticias: ['Sismo de 5.1 en Oaxaca & Guerrero', 'Así sonó la alerta'], pais: 'MX' });
  assert.deepEqual(r[1].noticias, []);
  assert.deepEqual(leeRssTrends('<rss></rss>', 'US'), []);
});
test('segundos lee la duración de YouTube (para saber si es Short)', () => {
  assert.equal(segundos('PT58S'), 58); assert.equal(segundos('PT2M5S'), 125); assert.equal(segundos('PT1H'), 3600); assert.equal(segundos(''), 0);
});
