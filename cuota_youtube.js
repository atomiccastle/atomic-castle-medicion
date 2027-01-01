// El permiso gratis de YouTube son 10,000 unidades al día para TODO lo que usa la llave: la medición y los rivales (aquí, unas
// 6,100 al día), Ultron y el plugin, y yt.js en la compu (con su propio tope). Cuando se acaba, YouTube contesta en inglés y con
// código; aquí se reconoce y se dice claro. Se renueva a la medianoche del Pacífico (hora de San Diego).
const AVISO = 'YouTube: se acabó el permiso gratis de hoy. Vuelve solo después de la medianoche (hora de San Diego).';
const esCuota = e => /quota|dailyLimitExceeded/i.test(String((e && e.message) || e || ''));
module.exports = { AVISO, esCuota };
