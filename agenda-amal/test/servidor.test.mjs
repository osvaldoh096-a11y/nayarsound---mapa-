// Pruebas de Codigo.gs con una hoja simulada y datos inventados.
// Ejecutar: node --test agenda-amal/test/
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { crearHoja, eventoEjemplo, HOY, SERIAL, HOY_ISO } from './simulador.mjs';

const BASE = () => [
  eventoEjemplo(-20, { CIUDAD: 'TEPIC' }),
  eventoEjemplo(-3, { CIUDAD: 'TEPIC', DJ: 'DJ DOS' }),
  eventoEjemplo(0, { CIUDAD: 'GUADALAJARA', 'NOMBRE CLIENTE': 'Cliente Hoy' }),
  eventoEjemplo(2, { 'NOMBRE CLIENTE': 'Cliente Dos' }),
  eventoEjemplo(10, { CIUDAD: 'TEPIC', DJ: 'BUSCAR' }),
  eventoEjemplo(30),
];

const iso = (dias) => {
  const d = new Date(Date.UTC(1899, 11, 30) + (HOY + dias) * 864e5);
  return d.toISOString().slice(0, 10);
};

const nuevo = (extra = {}) => ({
  campos: {
    fecha: iso(5), inicio: '19:30', horas: '6', tipoEvento: 'xv', ciudad: 'leon',
    nombre: 'Persona Inventada', telefono: '477 123 4567', domicilio: 'Calle Falsa 123',
    coordenadas: '21.1, -101.6', musica: 'Banda y cumbias', sonidoDe: 'JORGE', tipoSonido: 'ALIEN',
    dj: 'DJ TRES', horasExtra: '2', factura: true, bloqueado: false, total: '4500', anticipo: '1000',
    fechaAnticipo: HOY_ISO, gasolina: '300', ...extra,
  },
});

test('obtenerDatos: eventos desde hace 7 días, listas con colores y huella', () => {
  const h = crearHoja({ eventos: BASE() });
  const d = h.llamar('obtenerDatos');
  assert.equal(d.hoy, HOY);
  assert.equal(d.totalEventos, 6);
  assert.deepEqual(d.eventos.map((e) => e.fila), [14, 15, 16, 17, 18]); // el de hace 20 días no viene
  assert.equal(d.colPrimera, 'B');
  assert.equal(d.colUltima, 'W');
  assert.equal(d.gid, 0);
  const leon = d.listas.ciudad.find((o) => o.valor === 'LEON');
  assert.equal(leon.fondo, '#ffe84a');
  assert.equal(leon.texto, '#000000');
  assert.equal(d.listas.dj.find((o) => o.valor === 'DJ UNO').fondo, '');
  const e = d.eventos.find((x) => x.fila === 16);
  assert.equal(e.nombre, 'Cliente Dos');
  assert.equal(e.realizado, 'NO');
  assert.equal(e.op, 4);
  assert.ok(e.huella.length > 10);
  assert.equal(d.eventos.find((x) => x.fila === 14).realizado, 'SI');
});

test('evento nuevo: crece la tabla una fila, queda en orden por fecha y con fórmulas', () => {
  const h = crearHoja({ eventos: BASE() });
  const listaY = h.columnaY(13, 24);
  const r = h.llamar('guardarEvento', nuevo());
  assert.equal(r.ok, true);
  assert.equal(r.aviso, '');
  assert.equal(h.tabla.range.endRowIndex, 19);
  assert.equal(h.registro.updateTable, 1);
  assert.equal(h.registro.sortRange, 1);

  // Fechas en orden (lo que revisa G11 en la hoja)
  const fechas = [];
  for (let f = 13; f <= 19; f++) fechas.push(h.fila(f).FECHA);
  assert.deepEqual(fechas, [...fechas].sort((a, b) => a - b));

  // El nuevo (dentro de 5 días) quedó entre el de +2 (fila 16) y el de +10
  const f = h.fila(17);
  assert.equal(f.FECHA, HOY + 5);
  assert.equal(f.CIUDAD, 'LEON');
  assert.equal(f['TIPO EVENTO'], 'XV');
  assert.equal(f['INICIO DEL EVENTO'], (19 * 60 + 30) / 1440);
  assert.equal(f['TOT.HORAS'], 6);
  assert.equal(f.CLIENTE, 4771234567);
  assert.equal(f['NOMBRE CLIENTE'], 'Persona Inventada');
  assert.equal(f['Horas Extra'], 2);
  assert.equal(f.FACTURA, 'SI');
  assert.equal(f.BLOQUEADO, '');
  assert.equal(f['FECHA ANTICIPO'], HOY);
  assert.equal(f.OP, 5);
  assert.equal(f.REALIZADO, 'NO');
  assert.match(h.celda(17, 'Q').f, /G17/);
  assert.equal(h.celda(17, 'R').f, '=ROW()-12');
  // Las demás filas siguen con su fórmula apuntando a su propia fila
  for (let fila = 13; fila <= 19; fila++) assert.match(h.celda(fila, 'Q').f, new RegExp('G' + fila + '\\b'));

  // La lista de lugares rechazados (Y:AC) no se movió
  assert.deepEqual(h.columnaY(13, 24), listaY);

  // La respuesta trae el evento con la misma huella para resaltarlo
  const guardado = r.datos.eventos.find((e) => e.huella === r.huella);
  assert.ok(guardado, 'el evento guardado viene en la lista');
  assert.equal(guardado.fila, 17);
  assert.equal(r.datos.totalEventos, 7);
});

test('evento nuevo con la fecha más lejana: no hace falta ordenar', () => {
  const h = crearHoja({ eventos: BASE() });
  h.llamar('guardarEvento', nuevo({ fecha: iso(60) }));
  assert.equal(h.registro.sortRange, 0);
  assert.equal(h.fila(19).FECHA, HOY + 60);
});

test('usa una fila vacía al final de la tabla en vez de agrandarla', () => {
  const h = crearHoja({ eventos: BASE(), filasVaciasEnTabla: 2 });
  h.llamar('guardarEvento', nuevo({ fecha: iso(60) }));
  assert.equal(h.registro.updateTable, 0);
  assert.equal(h.tabla.range.endRowIndex, 20);
  assert.equal(h.fila(19).FECHA, HOY + 60);
  assert.equal(h.celda(19, 'R').f, '=ROW()-12');
});

test('no encima datos si la fila de abajo está ocupada', () => {
  const h = crearHoja({ eventos: BASE(), ocupadoDebajo: true });
  assert.throws(() => h.llamar('guardarEvento', nuevo()), /tiene datos/);
  assert.equal(h.tabla.range.endRowIndex, 18);
  assert.equal(h.registro.escrituras, 0);
});

test('faltan obligatorios: no escribe nada y dice qué falta', () => {
  const h = crearHoja({ eventos: BASE() });
  assert.throws(
    () => h.llamar('guardarEvento', nuevo({ fecha: '', dj: '', total: '' })),
    (e) => /Fecha del evento/.test(e.message) && /DJ/.test(e.message) && /Total del evento/.test(e.message),
  );
  assert.equal(h.registro.escrituras, 0);
  assert.equal(h.registro.updateTable, 0);
});

test('valor fuera de la lista o número inválido: error', () => {
  const h = crearHoja({ eventos: BASE() });
  assert.throws(() => h.llamar('guardarEvento', nuevo({ ciudad: 'CDMX' })), /CDMX.*no está en la lista/);
  assert.throws(() => h.llamar('guardarEvento', nuevo({ total: 'mucho' })), /TOTAL EVENTO: escribe un número/);
  assert.throws(() => h.llamar('guardarEvento', nuevo({ inicio: '25:00' })), /hora no válida/);
  assert.throws(() => h.llamar('guardarEvento', nuevo({ telefono: '123' })), /Teléfono/);
  assert.equal(h.registro.escrituras, 0);
});

test('texto libre se guarda tal cual, aunque parezca fórmula o fecha', () => {
  const h = crearHoja({ eventos: BASE() });
  h.llamar('guardarEvento', nuevo({ fecha: iso(60), musica: '=IMPORTRANGE("x")', nombre: '1/2', domicilio: '+52 algo' }));
  assert.equal(h.celda(19, 'L').f, null);
  assert.equal(h.fila(19)['TIPO MUSICA'], '=IMPORTRANGE("x")');
  assert.equal(h.fila(19)['NOMBRE CLIENTE'], '1/2');
  assert.equal(h.fila(19).DOMICILIO, '+52 algo');
});

test('teléfono con +52 se guarda como 10 dígitos', () => {
  const h = crearHoja({ eventos: BASE() });
  h.llamar('guardarEvento', nuevo({ fecha: iso(60), telefono: '+52 (311) 123-4567' }));
  assert.equal(h.fila(19).CLIENTE, 3111234567);
});

test('editar: cambia solo esa fila y conserva fórmulas', () => {
  const h = crearHoja({ eventos: BASE() });
  const d = h.llamar('obtenerDatos');
  const ev = d.eventos.find((e) => e.fila === 16);
  const antes = [15, 17].map((f) => h.fila(f));
  const r = h.llamar('guardarEvento', {
    fila: ev.fila, huella: ev.huella,
    campos: { ...nuevo().campos, fecha: iso(2), ciudad: 'LEON', anticipo: '2000', nombre: 'Cliente Dos' },
  });
  assert.equal(h.registro.updateTable, 0);
  assert.equal(h.registro.sortRange, 0);
  assert.equal(h.fila(16).ANTICIPO, 2000);
  assert.equal(h.fila(16)['NOMBRE CLIENTE'], 'Cliente Dos');
  assert.equal(h.celda(16, 'R').f, '=ROW()-12');
  assert.deepEqual([15, 17].map((f) => h.fila(f)), antes);
  assert.equal(r.datos.totalEventos, 6);
});

test('editar la fecha reordena la tabla', () => {
  const h = crearHoja({ eventos: BASE() });
  const ev = h.llamar('obtenerDatos').eventos.find((e) => e.fila === 15); // el de hoy
  h.llamar('guardarEvento', { fila: ev.fila, huella: ev.huella, campos: { ...nuevo().campos, fecha: iso(40) } });
  assert.equal(h.registro.sortRange, 1);
  assert.equal(h.fila(18).FECHA, HOY + 40);
  assert.equal(h.fila(15).FECHA, HOY + 2);
  for (let fila = 13; fila <= 18; fila++) assert.match(h.celda(fila, 'Q').f, new RegExp('G' + fila + '\\b'));
});

test('editar después de que la hoja se reordenó: lo encuentra por su huella', () => {
  const h = crearHoja({ eventos: BASE() });
  const ev = h.llamar('obtenerDatos').eventos.find((e) => e.fila === 16); // +2 días
  // Mientras tanto se agrega otro evento antes, y el de +2 baja a la fila 17
  h.llamar('guardarEvento', nuevo({ fecha: iso(1) }));
  assert.equal(h.fila(17).FECHA, HOY + 2);
  h.llamar('guardarEvento', { fila: ev.fila, huella: ev.huella, campos: { ...nuevo().campos, fecha: iso(2), anticipo: '777', ciudad: 'LEON', dj: 'DJ UNO', sonidoDe: 'OSVALDO', telefono: String(ev.telefono), total: '3000', inicio: '18:00' } });
  assert.equal(h.fila(17).ANTICIPO, 777);
  assert.notEqual(h.fila(16).ANTICIPO, 777);
});

test('editar un evento que cambió en la hoja: pide actualizar', () => {
  const h = crearHoja({ eventos: BASE() });
  const ev = h.llamar('obtenerDatos').eventos.find((e) => e.fila === 16);
  assert.throws(
    () => h.llamar('guardarEvento', { fila: ev.fila, huella: ev.huella.replace('LEON', 'TEPIC'), campos: nuevo().campos }),
    /cambió en la hoja/,
  );
  assert.equal(h.registro.escrituras, 0);
});

test('sin el servicio Google Sheets API: mensaje claro', () => {
  const h = crearHoja({ eventos: BASE() });
  h.contexto.Sheets = undefined;
  assert.throws(() => h.llamar('obtenerDatos'), /Google Sheets API/);
});

test('proyecto aparte sin ID de la hoja: mensaje claro', () => {
  const h = crearHoja({ eventos: BASE() });
  h.contexto.SpreadsheetApp.getActiveSpreadsheet = () => null;
  assert.throws(() => h.llamar('obtenerDatos'), /CONFIG\.ID_HOJA/);
});

test('la página se toma de GitHub; si falla, del archivo Index', () => {
  const h = crearHoja({ eventos: BASE() });
  const PAGINA = '<!DOCTYPE html><div id="panelForm"></div><script>google.script.run</script>';
  let descargas = 0;
  let respuesta = { codigo: 200, texto: PAGINA };
  const guardado = {};
  h.contexto.CacheService = { getScriptCache: () => ({ get: (k) => guardado[k] || null, put: (k, v) => { guardado[k] = v; } }) };
  h.contexto.UrlFetchApp = {
    fetch: () => {
      descargas++;
      if (respuesta === 'sin red') throw new Error('sin red');
      return { getResponseCode: () => respuesta.codigo, getContentText: () => respuesta.texto };
    },
  };
  h.contexto.HtmlService = { createHtmlOutputFromFile: (n) => ({ getContent: () => 'ARCHIVO ' + n }) };
  const CONFIG = vm.runInContext('CONFIG', h.contexto);
  assert.ok(CONFIG.URL_PAGINA.startsWith('https://raw.githubusercontent.com/'));

  assert.equal(h.contexto.paginaHtml_(), PAGINA);
  assert.equal(h.contexto.paginaHtml_(), PAGINA);
  assert.equal(descargas, 1, 'la segunda vez sale de la caché');

  delete guardado.pagina;
  respuesta = { codigo: 404, texto: '404: Not Found' };
  assert.equal(h.contexto.paginaHtml_(), 'ARCHIVO Index');
  respuesta = { codigo: 200, texto: '<html>página de error</html>' };
  assert.equal(h.contexto.paginaHtml_(), 'ARCHIVO Index', 'no usa algo que no es la agenda');
  respuesta = 'sin red';
  assert.equal(h.contexto.paginaHtml_(), 'ARCHIVO Index');
  assert.equal(guardado.pagina, undefined, 'lo que falló no se guarda');

  CONFIG.URL_PAGINA = '';
  const antes = descargas;
  assert.equal(h.contexto.paginaHtml_(), 'ARCHIVO Index');
  assert.equal(descargas, antes, 'sin URL no descarga nada');
});

test('la página de GitHub es la misma que la del repositorio', () => {
  const html = fs.readFileSync(new URL('../Index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="panelForm"') && html.includes('google.script.run'));
  assert.ok(Buffer.byteLength(html) < 100 * 1024, 'cabe en la caché de Apps Script (100 KB)');
});

test('DJs por ciudad: los que trabajaron ahí en los últimos meses o tienen eventos', () => {
  const h = crearHoja({ eventos: [
    eventoEjemplo(-400, { CIUDAD: 'TEPIC', DJ: 'DJ TRES' }), // hace más de 6 meses: ya no cuenta
    eventoEjemplo(-20, { CIUDAD: 'TEPIC', DJ: ' dj dos ' }),
    eventoEjemplo(-3, { CIUDAD: 'TEPIC', DJ: 'DJ DOS' }),
    eventoEjemplo(5, { CIUDAD: 'LEON', DJ: 'DJ UNO' }),
    eventoEjemplo(9, { CIUDAD: 'LEON', DJ: 'NO ESTÁ EN LA LISTA' }),
    eventoEjemplo(30, { CIUDAD: 'GUADALAJARA', DJ: '' }),
  ] });
  const d = h.llamar('obtenerDatos');
  assert.deepEqual(d.djsPorCiudad, { TEPIC: { 'DJ DOS': 2 }, LEON: { 'DJ UNO': 1 } });
});

test('fechas: serial de la hoja', () => {
  assert.equal(SERIAL('2026-12-25'), 46381);
});
