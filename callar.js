#!/usr/bin/env node
// Corre un programa de la medición sin dejar sus números en el registro de GitHub.
// En un repositorio público cualquiera puede leer el registro de cada corrida (pestaña Actions), y los programas
// imprimen vistas, seguidores y temas. Esto enseña solo si salió bien y cuánto tardó; los errores (stderr) sí salen,
// para saber qué falló. En la compu se puede correr cada programa directo para ver todo.
//   node callar.js medir.js [argumentos…]
'use strict';
const { spawnSync } = require('child_process');
const [programa, ...args] = process.argv.slice(2);
if (!programa) { console.error('Uso: node callar.js <programa.js> [argumentos]'); process.exit(2); }
const inicio = Date.now();
const r = spawnSync(process.execPath, [programa, ...args], { stdio: ['inherit', 'ignore', 'inherit'] });
const seg = ((Date.now() - inicio) / 1000).toFixed(1);
const codigo = r.status ?? 1;
console.log(`${programa}: ${codigo === 0 ? 'bien' : `falló (código ${codigo})`} en ${seg} s`);
process.exit(codigo);
