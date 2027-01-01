// Pruebas de Codigo.gs con una hoja simulada y datos inventados.
// Ejecutar: node --test agenda-amal/test/
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { crearHoja, eventoEjemplo, HOY, SERIAL, HOY_ISO, ENCABEZADOS_ESPERA } from './simulador.mjs';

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
  assert.deepEqual(d.eventos.map((e) => e.fila), [13, 14, 15, 16, 17, 18]); // hace 20 días: es de este mes, sí viene
  assert.equal(d.inicioMes, SERIAL('2026-12-01'));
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

test('obtenerDatos: viene todo el mes pasado (para Finalizados), no lo de antes', () => {
  const h = crearHoja({ eventos: [
    eventoEjemplo(-55, { 'NOMBRE CLIENTE': 'Octubre Viejo' }), // 31 oct: no viene
    eventoEjemplo(-54, { 'NOMBRE CLIENTE': 'Primero De Noviembre' }), // 1 nov: sí
    eventoEjemplo(-30, { 'NOMBRE CLIENTE': 'Noviembre Viejo' }), // 25 nov: sí
    eventoEjemplo(-24, { 'NOMBRE CLIENTE': 'Día Uno' }), ...BASE().slice(1)] });
  const d = h.llamar('obtenerDatos'); // HOY = 25 dic
  assert.equal(d.inicioMesAnterior, SERIAL('2026-11-01'));
  assert.ok(!d.eventos.some((e) => e.nombre === 'Octubre Viejo'));
  assert.ok(d.eventos.some((e) => e.nombre === 'Primero De Noviembre'));
  assert.ok(d.eventos.some((e) => e.nombre === 'Noviembre Viejo'));
  assert.ok(d.eventos.some((e) => e.nombre === 'Día Uno'));
  // En enero, el mes pasado es diciembre del año anterior
  assert.equal(h.contexto.inicioMes_(h.contexto.inicioMes_(SERIAL('2027-01-15')) - 1), SERIAL('2026-12-01'));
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

test('eventos escritos debajo de la tabla: la agenda los mete a la tabla al abrir y los muestra', () => {
  // Como en la hoja real: dos eventos pegados debajo de la tabla, con sus fórmulas.
  const h = crearHoja({ eventos: BASE(), debajo: [eventoEjemplo(40, { 'NOMBRE CLIENTE': 'Abajo Uno' }), eventoEjemplo(50, { 'NOMBRE CLIENTE': 'Abajo Dos' })] });
  const d = h.llamar('obtenerDatos');
  assert.equal(h.tabla.range.endRowIndex, 20, 'la tabla crece 2 filas');
  assert.equal(h.registro.updateTable, 1);
  assert.equal(h.registro.escrituras, 0, 'no se tocan sus datos');
  assert.deepEqual(d.eventos.filter((e) => /Abajo/.test(e.nombre)).map((e) => [e.fila, e.op]), [[19, 7], [20, 8]]);
  assert.equal(h.columnaY(13, 24).length, 12);
  // Ya dentro, la siguiente apertura no cambia nada.
  h.llamar('obtenerDatos');
  assert.equal(h.registro.updateTable, 1);
});

test('eventos debajo de la tabla: guardar uno nuevo ya no da error; quedan todos en la tabla y en orden', () => {
  const h = crearHoja({ eventos: BASE(), debajo: [eventoEjemplo(40, { sinFormulas: true, 'NOMBRE CLIENTE': 'Sin Fórmulas' }), eventoEjemplo(1, { 'NOMBRE CLIENTE': 'Abajo Antes' })] });
  const listaY = h.columnaY(13, 26);
  const r = h.llamar('guardarEvento', nuevo());
  assert.equal(r.ok, true);
  assert.equal(h.tabla.range.endRowIndex, 21, '6 + 2 de abajo + el nuevo');
  const nombres = r.datos.eventos.map((e) => e.nombre);
  assert.ok(nombres.includes('Sin Fórmulas') && nombres.includes('Abajo Antes') && nombres.includes('Persona Inventada'));
  const fechas = [];
  for (let f = 13; f <= 21; f++) fechas.push(h.fila(f).FECHA);
  assert.deepEqual(fechas, fechas.slice().sort((a, b) => a - b), 'la tabla queda ordenada por fecha');
  const sinFormulas = [13, 14, 15, 16, 17, 18, 19, 20, 21].find((f) => h.fila(f)['NOMBRE CLIENTE'] === 'Sin Fórmulas');
  assert.equal(h.celda(sinFormulas, 'R').f, '=ROW()-12', 'se le ponen REALIZADO y OP que le faltaban');
  assert.match(h.celda(sinFormulas, 'Q').f, /^=IF\(G\d+/);
  assert.deepEqual(h.columnaY(13, 26), listaY, 'la lista de Y:AC no se mueve');
});

test('fila de abajo con solo fórmulas: se usa para el evento nuevo; al abrir no se mete a la tabla', () => {
  const h = crearHoja({ eventos: BASE(), debajo: ['formulas'] });
  h.llamar('obtenerDatos');
  assert.equal(h.registro.updateTable, 0);
  const r = h.llamar('guardarEvento', nuevo({ fecha: iso(60) })); // el más tardío: queda en esa fila
  assert.equal(r.ok, true);
  assert.equal(h.tabla.range.endRowIndex, 19);
  assert.equal(h.fila(19)['NOMBRE CLIENTE'], 'Persona Inventada');
  assert.equal(h.celda(19, 'R').f, '=ROW()-12');
});

test('debajo: un evento y luego algo que no es evento: mete el evento y avisa claro sobre la otra fila', () => {
  const h = crearHoja({ eventos: BASE(), debajo: [eventoEjemplo(40, { 'NOMBRE CLIENTE': 'Abajo Uno' }), { 'TIPO MUSICA': 'nota suelta' }] });
  assert.throws(() => h.llamar('guardarEvento', nuevo()), /La fila 20, debajo de la tabla, tiene datos que no parecen un evento \(no tiene FECHA\)/);
  assert.equal(h.tabla.range.endRowIndex, 19, 'el evento sí entró a la tabla');
  assert.equal(h.fila(20)['TIPO MUSICA'], 'nota suelta', 'lo otro no se toca');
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

test('eliminar: sale de la tabla, los de abajo suben, la tabla se acorta y Y:AC no se mueve', () => {
  const h = crearHoja({ eventos: BASE() }); // filas 13 a 18
  const listaY = h.columnaY(13, 24);
  const d = h.llamar('obtenerDatos');
  const ev = d.eventos.find((e) => e.nombre === 'Cliente Dos');
  assert.equal(ev.fila, 16);
  // La página llama por el despachador «servidor», así no hay que volver a pegar código en Apps Script
  const r = h.llamar('servidor', 'eliminarEvento', { fila: ev.fila, huella: ev.huella });
  assert.equal(r.ok, true);
  assert.equal(r.aviso, '');
  assert.equal(h.tabla.range.endRowIndex, 17); // una fila menos
  assert.equal(h.fila(16).CIUDAD, 'TEPIC'); // el de abajo subió
  assert.equal(h.fila(16).DJ, 'BUSCAR');
  assert.equal(h.fila(17).FECHA, HOY + 30);
  for (const col of ['B', 'G', 'Q', 'R', 'W']) assert.deepEqual([h.celda(18, col).v, h.celda(18, col).f], ['', null], 'fila 18 libre: ' + col);
  assert.equal(h.celda(17, 'R').f, '=ROW()-12'); // OP sigue siendo fórmula
  assert.deepEqual(h.columnaY(13, 24), listaY);
  assert.equal(r.datos.totalEventos, 5);
  assert.ok(!r.datos.eventos.some((e) => e.nombre === 'Cliente Dos'));
  assert.equal(r.datos.eventos.find((e) => e.fila === 17).op, 5);
});

test('eliminar el último evento: solo se acorta la tabla (sin ordenar)', () => {
  const h = crearHoja({ eventos: BASE() });
  const ev = h.llamar('obtenerDatos').eventos.find((e) => e.fila === 18);
  h.llamar('servidor', 'eliminarEvento', { fila: ev.fila, huella: ev.huella });
  assert.equal(h.registro.sortRange, 0);
  assert.equal(h.tabla.range.endRowIndex, 17);
  assert.equal(h.fila(17).DJ, 'BUSCAR');
  assert.equal(h.celda(18, 'R').f, null);
});

test('eliminar con renglones vacíos al final de la tabla: quita uno y deja los demás en orden', () => {
  const h = crearHoja({ eventos: BASE(), filasVaciasEnTabla: 2 }); // datos 13-18, vacías 19-20
  const ev = h.llamar('obtenerDatos').eventos.find((e) => e.nombre === 'Cliente Hoy');
  h.llamar('servidor', 'eliminarEvento', { fila: ev.fila, huella: ev.huella });
  assert.equal(h.tabla.range.endRowIndex, 19);
  const fechas = [13, 14, 15, 16, 17].map((r) => h.fila(r).FECHA);
  assert.deepEqual(fechas, [-20, -3, 2, 10, 30].map((x) => HOY + x));
  assert.equal(h.fila(18).FECHA, '');
});

test('eliminar un evento que cambió en la hoja: no borra nada', () => {
  const h = crearHoja({ eventos: BASE() });
  const ev = h.llamar('obtenerDatos').eventos.find((e) => e.fila === 16);
  assert.throws(() => h.llamar('servidor', 'eliminarEvento', { fila: ev.fila, huella: ev.huella.replace('LEON', 'TEPIC') }), /cambió en la hoja/);
  assert.equal(h.tabla.range.endRowIndex, 18);
  assert.equal(h.fila(16)['NOMBRE CLIENTE'], 'Cliente Dos');
  assert.equal(h.registro.escrituras, 0);
});

test('después de eliminar, el evento nuevo usa el renglón liberado', () => {
  const h = crearHoja({ eventos: BASE() });
  const ev = h.llamar('obtenerDatos').eventos.find((e) => e.fila === 16);
  h.llamar('servidor', 'eliminarEvento', { fila: ev.fila, huella: ev.huella });
  const r = h.llamar('guardarEvento', nuevo());
  assert.equal(r.ok, true);
  assert.equal(h.tabla.range.endRowIndex, 18);
  assert.equal(h.celda(18, 'R').f, '=ROW()-12'); // la fila nueva tiene sus fórmulas
});

// ---- DJ CERCANO (DJs y rutas inventados) ----
const DJS_DATA = [
  ['LEON', 'DJ UNO', '21.13, -101.68'],
  ['LEON', 'DJ DOS', '21.10, -101.70'],
  ['LEON', 'DJ TRES', '21.20, -101.60'],
  ['LEON', 'SIN COORD', ''],
  ['GUADALAJARA', 'DJ GDL', '20.66, -103.35'],
];
const EVENTO_LEON = { lat: 21.125, lng: -101.686 };
// Minutos de manejo inventados: DJ TRES está más lejos en línea recta pero llega antes.
const MINUTOS_RUTA = { 'DJ UNO': 14, 'DJ DOS': 9, 'DJ TRES': 6, 'DJ GDL': 240 };
function conRutas(h, { clave = 'CLAVE_PRUEBA', falla = false, redirecciones = {}, osrm = false, google = false } = {}) {
  const r = { peticiones: [], osrm: [], google: [] };
  // Google (servicio Maps de Apps Script): con google=true responde con minutos inventados
  h.contexto.Maps = google ? {
    DirectionFinder: { Mode: { DRIVING: 'driving' } },
    decodePolyline: () => [21.2, -101.6, 21.125, -101.686],
    newDirectionFinder() {
      const q = {};
      const f = {
        setOrigin: (la, ln) => { q.o = [la, ln]; return f; },
        setDestination: (la, ln) => { q.d = [la, ln]; return f; },
        setMode: () => f,
        getDirections: () => {
          r.google.push(q);
          const n = DJS_DATA.find((d) => [q.o.join(), q.d.join()].includes(d[2].split(',').map(Number).join()));
          return { routes: [{ overview_polyline: { points: 'x' }, legs: [{ duration: { value: MINUTOS_RUTA[n[1]] * 60 + 30 }, distance: { value: MINUTOS_RUTA[n[1]] * 800 } }] }] };
        },
      };
      return f;
    },
  } : undefined;
  h.contexto.PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => (k === 'ORS_KEY' ? clave : null) }) };
  h.contexto.UrlFetchApp = {
    fetch(url, opts = {}) {
      if (url.includes('raw.githubusercontent')) return { getResponseCode: () => 404, getContentText: () => '' };
      if (redirecciones[url]) {
        return { getResponseCode: () => 302, getHeaders: () => ({ Location: redirecciones[url] }), getContentText: () => '' };
      }
      if (url.startsWith('https://router.project-osrm.org/')) {
        r.osrm.push(url);
        if (!osrm) return { getResponseCode: () => 503, getContentText: () => 'no' };
        if (url.includes('/route/v1/')) {
          return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ code: 'Ok', routes: [{
            geometry: { coordinates: [[-101.6, 21.2], [-101.6, 21.125], [-101.686, 21.125]] }, distance: 5150, duration: 455 }] }) };
        }
        const pares = url.split('/table/v1/driving/')[1].split('?')[0].split(';').slice(1);
        const nombres = pares.map((c) => DJS_DATA.find((d) => d[2].split(',').map(Number).reverse().join() === c.split(',').map(Number).join())[1]);
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({
          code: 'Ok', durations: [[0, ...nombres.map((n) => MINUTOS_RUTA[n] * 60 + 60)]], distances: [[0, ...nombres.map((n) => MINUTOS_RUTA[n] * 750)]] }) };
      }
      if (!url.includes('openrouteservice')) throw new Error('URL inesperada ' + url);
      if (url.includes('/directions/')) {
        r.peticiones.push({ url, opts });
        if (falla) return { getResponseCode: () => 500, getContentText: () => 'error' };
        return {
          getResponseCode: () => 200,
          getContentText: () => JSON.stringify({ features: [{
            geometry: { coordinates: [[-101.6, 21.2], [-101.65, 21.15], [-101.686, 21.125]] },
            properties: { summary: { distance: 4230, duration: 365 } },
          }] }),
        };
      }
      r.peticiones.push({ url, opts, cuerpo: JSON.parse(opts.payload) });
      if (falla) return { getResponseCode: () => 500, getContentText: () => 'error' };
      const cuerpo = JSON.parse(opts.payload);
      const nombres = cuerpo.locations.slice(1).map(([lng, lat]) => DJS_DATA.find((d) => {
        const [la, ln] = d[2].split(',').map(Number);
        return la === lat && ln === lng;
      })[1]);
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({
          durations: [nombres.map((n) => MINUTOS_RUTA[n] * 60)],
          distances: [nombres.map((n) => MINUTOS_RUTA[n] * 700)],
        }),
      };
    },
  };
  return r;
}
const pedidoCercano = (extra = {}) => ({ fecha: HOY + 2, inicio: 20 * 60, horas: 4, ubicacion: '21.125, -101.686', ciudad: 'LEON', ...extra });
const BASE_CERCANO = () => [
  ...BASE(), // HOY+2: DJ UNO en León 6 pm–11 pm (fila 16)
  eventoEjemplo(2, { DJ: 'DJ DOS', 'INICIO DEL EVENTO': 10 / 24, 'TOT.HORAS': 3, 'NOMBRE CLIENTE': 'Mañanero' }),
];

test('DJ CERCANO: ordena por tiempo de manejo real y dice quién está libre a esa hora', () => {
  const h = crearHoja({ eventos: BASE_CERCANO(), djs: DJS_DATA });
  const rutas = conRutas(h);
  const r = h.llamar('servidor', 'djCercano', pedidoCercano());
  assert.equal(r.ciudad, 'LEON');
  assert.equal(r.ruta, 'real');
  assert.equal(r.aviso, '');
  assert.equal(r.sinDjs, false);
  assert.deepEqual(r.djs.map((d) => d.nombre), ['DJ TRES', 'DJ DOS', 'DJ UNO']); // por minutos, no por línea recta; sin DJ GDL ni el que no tiene coordenadas
  assert.deepEqual(r.djs.map((d) => d.min), [6, 9, 14]);
  assert.equal(r.djs[0].km, 4.2);
  assert.deepEqual(r.djs.map((d) => d.estado), ['DISPONIBLE', '2º EVENTO', 'OCUPADO']);
  assert.equal(r.djs[1].detalle, 'Termina otro a las 1 pm · 7 h para llegar');
  assert.equal(r.djs[2].detalle, 'Evento 6 pm–11 pm');
  // Una sola llamada a OpenRouteService, con la clave guardada en el proyecto (no en el código)
  assert.equal(rutas.peticiones.length, 1);
  assert.equal(rutas.peticiones[0].opts.headers.Authorization, 'CLAVE_PRUEBA');
  assert.deepEqual(rutas.peticiones[0].cuerpo.locations[0], [-101.686, 21.125]);
  assert.deepEqual(rutas.peticiones[0].cuerpo.sources, [0]);
  assert.doesNotMatch(fs.readFileSync(new URL('../Codigo.gs', import.meta.url), 'utf8'), /eyJvcmci/, 'la clave no va en el código');
});

test('DJ CERCANO: el colchón de traslado (60 min) cuenta como choque', () => {
  const h = crearHoja({ eventos: BASE_CERCANO(), djs: DJS_DATA });
  conRutas(h);
  // DJ DOS termina a la 1 pm: a las 1:30 pm no alcanza (menos de 60 min); a las 2 pm sí
  const a = h.llamar('servidor', 'djCercano', pedidoCercano({ inicio: 13 * 60 + 30, horas: 2 }));
  assert.equal(a.djs.find((d) => d.nombre === 'DJ DOS').estado, 'OCUPADO');
  const b = h.llamar('servidor', 'djCercano', pedidoCercano({ inicio: 14 * 60, horas: 2 }));
  assert.equal(b.djs.find((d) => d.nombre === 'DJ DOS').estado, '2º EVENTO');
  // DJ UNO empieza a las 6 pm: un evento de 2 a 5 pm no deja 60 min → ocupado
  assert.equal(b.djs.find((d) => d.nombre === 'DJ UNO').estado, '2º EVENTO');
  const c = h.llamar('servidor', 'djCercano', pedidoCercano({ inicio: 14 * 60, horas: 3.5 }));
  assert.equal(c.djs.find((d) => d.nombre === 'DJ UNO').estado, 'OCUPADO');
});

test('DJ CERCANO: al editar, el evento no choca consigo mismo; sin horario = ocupado', () => {
  const h = crearHoja({ eventos: [...BASE_CERCANO(), eventoEjemplo(2, { DJ: 'DJ TRES', 'INICIO DEL EVENTO': '' })], djs: DJS_DATA });
  conRutas(h);
  const r = h.llamar('servidor', 'djCercano', pedidoCercano({ fila: 16 }));
  assert.equal(r.djs.find((d) => d.nombre === 'DJ UNO').estado, 'DISPONIBLE');
  const tres = r.djs.find((d) => d.nombre === 'DJ TRES');
  assert.equal(tres.estado, 'OCUPADO');
  assert.equal(tres.detalle, 'Evento sin horario ese día');
});

test('DJ CERCANO: si OpenRouteService falla o no hay clave, usa OSRM y luego Google (por calle)', () => {
  const h = crearHoja({ eventos: BASE_CERCANO(), djs: DJS_DATA });
  // ORS falla → OSRM
  let rutas = conRutas(h, { falla: true, osrm: true });
  let r = h.llamar('servidor', 'djCercano', pedidoCercano());
  assert.equal(r.ruta, 'real');
  assert.equal(r.fuente, 'osrm');
  assert.equal(r.aviso, '');
  assert.deepEqual(r.djs.map((d) => [d.nombre, d.min, d.km]), [['DJ TRES', 7, 4.5], ['DJ DOS', 10, 6.8], ['DJ UNO', 15, 10.5]]);
  assert.match(rutas.osrm[0], /^https:\/\/router\.project-osrm\.org\/table\/v1\/driving\/-101\.686,21\.125;.*\?sources=0&annotations=duration,distance$/);
  // Sin clave: ni se intenta ORS
  rutas = conRutas(h, { clave: null, osrm: true });
  r = h.llamar('servidor', 'djCercano', pedidoCercano());
  assert.equal(r.fuente, 'osrm');
  assert.equal(rutas.peticiones.length, 0);
  // ORS y OSRM fallan → Google, uno por DJ
  rutas = conRutas(h, { falla: true, google: true });
  r = h.llamar('servidor', 'djCercano', pedidoCercano());
  assert.equal(r.ruta, 'real');
  assert.equal(r.fuente, 'google');
  assert.deepEqual(r.djs.map((d) => [d.nombre, d.min]), [['DJ TRES', 7], ['DJ DOS', 10], ['DJ UNO', 15]]);
  assert.equal(rutas.google.length, 3);
  assert.deepEqual(rutas.google[0].o, [21.125, -101.686]);
});

test('DJ CERCANO: si ningún servicio de rutas responde, línea recta y aviso', () => {
  const h = crearHoja({ eventos: BASE_CERCANO(), djs: DJS_DATA });
  conRutas(h, { falla: true });
  const r = h.llamar('servidor', 'djCercano', pedidoCercano());
  assert.equal(r.ruta, 'recta');
  assert.equal(r.fuente, '');
  assert.equal(r.aviso, 'No se pudo calcular la ruta por calle: distancia en línea recta.');
  assert.deepEqual(r.djs.map((d) => d.nombre), ['DJ UNO', 'DJ DOS', 'DJ TRES']); // por km
  assert.ok(r.djs.every((d) => d.min === null));
  assert.deepEqual(r.djs.map((d) => d.km), [0.8, 3.1, 12.2], 'en línea recta: los km de un servicio que falló no se quedan');
});

test('DJ CERCANO: solo DJs de la ciudad del evento (nunca de otra); sin ciudad la detecta siempre', () => {
  const h = crearHoja({ eventos: BASE_CERCANO(), djs: DJS_DATA });
  const rutas = conRutas(h);
  // TEPIC no tiene DJs en DATA: la lista sale vacía (no se ofrecen los de León ni Guadalajara)
  const r = h.llamar('servidor', 'djCercano', pedidoCercano({ ciudad: 'TEPIC' }));
  assert.equal(r.ciudad, 'TEPIC');
  assert.equal(r.sinDjs, true);
  assert.deepEqual(r.djs, []);
  assert.equal(r.detectada, false);
  assert.deepEqual(r.punto, EVENTO_LEON);
  assert.equal(rutas.peticiones.length, 0, 'sin DJs no se piden rutas');
  const s = h.llamar('servidor', 'djCercano', pedidoCercano({ ciudad: '' }));
  assert.equal(s.ciudad, 'LEON');
  assert.equal(s.detectada, true);
  assert.equal(s.sinDjs, false);
  assert.deepEqual(s.djs.map((d) => d.ciudad), ['LEON', 'LEON', 'LEON']);
  // Fuera de la zona (Silao, a ~30 km del centro de León): la ciudad más cercana
  const silao = h.llamar('servidor', 'djCercano', pedidoCercano({ ciudad: '', ubicacion: '20.9437, -101.4270' }));
  assert.equal(silao.ciudad, 'LEON');
  // Tlajomulco (afuera de la zona de Guadalajara): GUADALAJARA
  assert.equal(h.contexto.ciudadDePunto_({ lat: 20.4736, lng: -103.4430 }), 'GUADALAJARA');
  assert.equal(h.contexto.ciudadDePunto_({ lat: 21.5041, lng: -104.8946 }), 'TEPIC');
  // Lejos de todas (San Blas, Puerto Vallarta): igual se detecta la más cercana, TEPIC; nunca otra ciudad
  assert.equal(h.contexto.ciudadDePunto_({ lat: 21.5177, lng: -105.2166 }), 'TEPIC');
  const lejos = h.llamar('servidor', 'djCercano', pedidoCercano({ ciudad: '', ubicacion: '20.6534, -105.2253' }));
  assert.equal(lejos.ciudad, 'TEPIC');
  assert.equal(lejos.detectada, true);
  assert.equal(lejos.sinDjs, true);
  assert.deepEqual(lejos.djs, []);
  assert.equal(h.contexto.ciudadDePunto_({ lat: 21.16, lng: -86.85 }) !== '', true, 'aun muy lejos hay ciudad');
});

test('DJ CERCANO: acepta links de Google Maps, también cortos', () => {
  const h = crearHoja({ eventos: BASE_CERCANO(), djs: DJS_DATA });
  conRutas(h, { redirecciones: { 'https://maps.app.goo.gl/abc': 'https://www.google.com/maps/place/X/@21.125,-101.686,17z' } });
  const r = h.llamar('servidor', 'djCercano', pedidoCercano({ ubicacion: 'https://maps.app.goo.gl/abc' }));
  assert.deepEqual(r.punto, EVENTO_LEON);
  const l = h.llamar('servidor', 'djCercano', pedidoCercano({ ubicacion: 'https://www.google.com/maps/search/?api=1&query=21.125,-101.686' }));
  assert.deepEqual(l.punto, EVENTO_LEON);
});

test('DJ CERCANO: datos que faltan o ubicación que no se entiende', () => {
  const h = crearHoja({ eventos: BASE_CERCANO(), djs: DJS_DATA });
  conRutas(h);
  assert.throws(() => h.llamar('servidor', 'djCercano', pedidoCercano({ inicio: '', ubicacion: '' })), /Falta: inicio, ubicación\./);
  assert.throws(() => h.llamar('servidor', 'djCercano', pedidoCercano({ ubicacion: 'Calle 5, 23' })), /No encontré la ubicación/);
  const sinDjs = crearHoja({ eventos: BASE_CERCANO() });
  conRutas(sinDjs);
  assert.throws(() => sinDjs.llamar('servidor', 'djCercano', pedidoCercano()), /pestaña DATA/);
});

test('MAPA: eventos del día con su ubicación (coordenadas o link de Maps) y los DJs de DATA', () => {
  const h = crearHoja({
    eventos: [
      ...BASE_CERCANO(),
      eventoEjemplo(2, { DJ: 'DJ TRES', 'INICIO DEL EVENTO': 12 / 24, COORDENADAS: '21.11, -101.66', DOMICILIO: 'Salón' }),
      eventoEjemplo(2, { DJ: 'DJ TRES', 'INICIO DEL EVENTO': 0.9, DOMICILIO: 'Jardín https://maps.app.goo.gl/corto' }),
      eventoEjemplo(2, { DJ: '', DOMICILIO: 'Calle 5, 23' }), // sin ubicación
      eventoEjemplo(3, { COORDENADAS: '21.0, -101.0' }), // otro día
    ],
    djs: DJS_DATA,
  });
  const rutas = conRutas(h, { redirecciones: { 'https://maps.app.goo.gl/corto': 'https://www.google.com/maps/place/J/@21.14,-101.7,17z' } });
  const cache = {};
  h.contexto.CacheService = { getScriptCache: () => ({ get: (k) => cache[k] || null, put: (k, v) => { cache[k] = v; } }) };
  h.contexto.Utilities.base64Encode = (b) => Buffer.from(b).toString('base64');
  h.contexto.Utilities.computeDigest = (_, s) => [...createHash('md5').update(s).digest()];
  h.contexto.Utilities.DigestAlgorithm = { MD5: 'MD5' };
  const r = h.llamar('servidor', 'mapa', { fecha: HOY + 2 });
  assert.equal(r.dia, HOY + 2);
  assert.deepEqual(r.djs.map((d) => d.nombre), ['DJ UNO', 'DJ DOS', 'DJ TRES', 'DJ GDL']);
  assert.deepEqual(r.zonas.LEON, { lat: 21.125, lng: -101.686, km: 15 });
  assert.equal(r.trasladoMin, 60);
  assert.equal(r.hoy, HOY);
  assert.equal(r.ahora, 12 * 60, 'mediodía en la zona de la hoja');
  assert.deepEqual(r.enEventoAhora, []);
  // Ordenados por hora; el link del domicilio (https://maps.example/x) no trae coordenadas
  assert.deepEqual(r.eventos.map((e) => [e.dj, e.punto]), [
    ['DJ DOS', null],
    ['DJ TRES', { lat: 21.11, lng: -101.66 }],
    ['DJ UNO', null],
    ['', null],
    ['DJ TRES', { lat: 21.14, lng: -101.7 }],
  ]);
  assert.ok(r.eventos.every((e) => e.fila && e.huella));
  // El link corto se recuerda: la segunda vez no se vuelve a resolver
  const antes = Object.keys(cache).length;
  assert.ok(antes >= 1);
  h.contexto.UrlFetchApp.fetch = () => { throw new Error('no debía volver a resolver'); };
  const otra = h.llamar('servidor', 'mapa', { fecha: HOY + 2 });
  assert.deepEqual(otra.eventos[4].punto, { lat: 21.14, lng: -101.7 });
  assert.equal(rutas.peticiones.length, 0, 'el mapa del día no gasta rutas');
  assert.throws(() => h.llamar('servidor', 'mapa', {}), /Falta la fecha/);
});

test('MAPA: tiempo real, quién está en evento ahora mismo (hoy y lo de anoche que sigue)', () => {
  // El simulador está a las 12:00 pm de HOY.
  const h = crearHoja({
    eventos: [
      ...BASE(),
      eventoEjemplo(0, { DJ: 'DJ UNO', 'INICIO DEL EVENTO': 10 / 24, 'TOT.HORAS': 3 }), // 10 am–1 pm: en evento
      eventoEjemplo(-1, { DJ: 'dj dos', 'INICIO DEL EVENTO': 23 / 24, 'TOT.HORAS': 14 }), // anoche 11 pm–1 pm: en evento
      eventoEjemplo(0, { DJ: 'DJ TRES', 'INICIO DEL EVENTO': 13 / 24, 'TOT.HORAS': 4 }), // empieza a la 1 pm: todavía no
      eventoEjemplo(0, { DJ: 'DJ GDL', 'INICIO DEL EVENTO': 9 / 24, 'TOT.HORAS': 3 }), // 9 am–12 pm: ya terminó
      eventoEjemplo(-1, { DJ: 'DJ GDL', 'INICIO DEL EVENTO': 22 / 24, 'TOT.HORAS': 5 }), // anoche hasta las 3 am
      eventoEjemplo(0, { DJ: '', 'INICIO DEL EVENTO': 11 / 24, 'TOT.HORAS': 3 }), // sin DJ
    ],
    djs: DJS_DATA,
  });
  conRutas(h);
  const r = h.llamar('servidor', 'mapa', { fecha: HOY + 5 });
  assert.equal(r.hoy, HOY);
  assert.deepEqual(r.enEventoAhora, ['DJ DOS', 'DJ UNO'], 'no depende del día que se ve en el mapa');
  const hoy = h.llamar('servidor', 'mapa', { fecha: HOY });
  assert.deepEqual(hoy.eventos.map((e) => [e.dj, e.ini]), [['DJ GDL', 540], ['DJ UNO', 600], ['', 660], ['DJ TRES', 780], ['DJ UNO', 1080]]);
});

test('MAPA: ruta por calle entre un DJ y el evento, para dibujarla', () => {
  const h = crearHoja({ eventos: BASE(), djs: DJS_DATA });
  const rutas = conRutas(h);
  const r = h.llamar('servidor', 'rutaDj', { desde: { lat: 21.2, lng: -101.6 }, hasta: EVENTO_LEON });
  assert.deepEqual(r.puntos, [[21.2, -101.6], [21.15, -101.65], [21.125, -101.686]]);
  assert.equal(r.km, 4.2);
  assert.equal(r.min, 6);
  assert.match(rutas.peticiones[0].url, /directions\/driving-car\?api_key=CLAVE_PRUEBA&start=-101\.6,21\.2&end=-101\.686,21\.125$/);
  assert.equal(r.fuente, 'ors');
  const ruta = () => h.llamar('servidor', 'rutaDj', { desde: { lat: 21.2, lng: -101.6 }, hasta: EVENTO_LEON });
  conRutas(h, { clave: null, osrm: true });
  const o = ruta();
  assert.equal(o.fuente, 'osrm');
  assert.deepEqual(o.puntos, [[21.2, -101.6], [21.125, -101.6], [21.125, -101.686]]);
  assert.deepEqual([o.km, o.min], [5.2, 8]);
  conRutas(h, { falla: true, google: true });
  const g = ruta();
  assert.equal(g.fuente, 'google');
  assert.deepEqual(g.puntos, [[21.2, -101.6], [21.125, -101.686]]);
  conRutas(h, { falla: true });
  assert.throws(ruta, /No se pudo calcular la ruta por calle/);
  assert.throws(() => h.llamar('servidor', 'rutaDj', { desde: {}, hasta: EVENTO_LEON }), /Faltan los puntos/);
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

test('doGet: título, viewport e ícono de la pestaña; si el ícono falla, la página abre igual', () => {
  const h = crearHoja({ eventos: BASE() });
  const hechos = [];
  let iconoFalla = false;
  const salida = { setTitle: (t) => (hechos.push('titulo ' + t), salida), addMetaTag: (n, v) => (hechos.push(n + ' ' + v), salida),
    setFaviconUrl: (u) => { if (iconoFalla) throw new Error('Invalid argument'); hechos.push('icono ' + u); return salida; } };
  h.contexto.HtmlService = { createHtmlOutput: (html) => (hechos.push('html ' + html), salida), createHtmlOutputFromFile: () => ({ getContent: () => 'PAGINA' }) };
  vm.runInContext("CONFIG.URL_PAGINA = ''; CONFIG.URL_SERVIDOR = ''", h.contexto);
  assert.equal(h.contexto.doGet(), salida);
  assert.deepEqual(hechos, ['html PAGINA', 'titulo Agenda NayarSound', 'viewport width=device-width, initial-scale=1',
    'icono https://raw.githubusercontent.com/osvaldoh096-a11y/nayarsound---mapa-/claude/elegant-pascal-2veuyu/agenda-amal/icono.png']);
  assert.ok(fs.existsSync(new URL('../icono.png', import.meta.url)), 'el ícono está en el repositorio');
  iconoFalla = true;
  hechos.length = 0;
  assert.equal(h.contexto.doGet(), salida);
  assert.deepEqual(hechos.slice(0, 2), ['html PAGINA', 'titulo Agenda NayarSound']);
  // Servidor anterior (sin «salida»): la página abre igual, sin ícono
  vm.runInContext('delete API_PUBLICA.salida', h.contexto);
  hechos.length = 0;
  assert.equal(h.contexto.doGet(), salida);
  assert.deepEqual(hechos, ['html PAGINA', 'titulo Agenda NayarSound', 'viewport width=device-width, initial-scale=1']);
  // doGet se puede pegar sola en una copia instalada vieja: solo usa funcion_ y HtmlService
  const cuerpo = /function doGet\(\) \{[\s\S]*?\n\}/.exec(fs.readFileSync(new URL('../Codigo.gs', import.meta.url), 'utf8'))[0];
  assert.deepEqual([...new Set(cuerpo.match(/\b[a-zA-Z]+_\b/g))], ['funcion_']);
});

test('la página se toma de GitHub; si falla, del archivo Index', () => {
  const h = crearHoja({ eventos: BASE() });
  const PAGINA = '<!DOCTYPE html><div id="panelForm"></div><script>google.script.run</script>';
  let descargas = 0;
  let respuesta = { codigo: 200, texto: PAGINA };
  const guardado = {};
  h.contexto.CacheService = { getScriptCache: () => cacheDePrueba(guardado) };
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

  for (const k of Object.keys(guardado)) delete guardado[k];
  respuesta = { codigo: 404, texto: '404: Not Found' };
  assert.equal(h.contexto.paginaHtml_(), 'ARCHIVO Index');
  respuesta = { codigo: 200, texto: '<html>página de error</html>' };
  assert.equal(h.contexto.paginaHtml_(), 'ARCHIVO Index', 'no usa algo que no es la agenda');
  respuesta = 'sin red';
  assert.equal(h.contexto.paginaHtml_(), 'ARCHIVO Index');
  assert.deepEqual(Object.keys(guardado), [], 'lo que falló no se guarda');

  CONFIG.URL_PAGINA = '';
  const antes = descargas;
  assert.equal(h.contexto.paginaHtml_(), 'ARCHIVO Index');
  assert.equal(descargas, antes, 'sin URL no descarga nada');
});

test('la página de GitHub es la misma que la del repositorio', () => {
  const html = fs.readFileSync(new URL('../Index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="panelForm"') && html.includes('google.script.run'));
  assert.ok(Buffer.byteLength(html) < 1000 * 1024, 'cabe en la caché en pedazos');
});

test('la página grande se guarda en la caché en pedazos de menos de 100 KB', () => {
  const h = crearHoja({ eventos: BASE() });
  const guardado = {};
  h.contexto.CacheService = { getScriptCache: () => cacheDePrueba(guardado) };
  let descargas = 0;
  const real = fs.readFileSync(new URL('../Index.html', import.meta.url), 'utf8');
  // Más grande que la real y con emojis justo en el corte de cada pedazo
  const relleno = 'x'.repeat(23999) + '📍';
  const PAGINA = real + '<!--' + relleno.repeat(6) + 'ñ🎧-->';
  h.contexto.UrlFetchApp = { fetch: () => { descargas++; return { getResponseCode: () => 200, getContentText: () => PAGINA }; } };
  assert.equal(h.contexto.paginaHtml_(), PAGINA);
  const pedazos = Object.keys(guardado).filter((k) => /^pagina:\d+$/.test(k));
  assert.ok(pedazos.length > 1);
  assert.equal(guardado['pagina:n'], String(pedazos.length));
  for (const k of pedazos) {
    assert.ok(Buffer.byteLength(guardado[k]) < 100 * 1024, k + ' cabe');
    assert.ok(!/[\uD800-\uDBFF]$/.test(guardado[k]), k + ' no parte un emoji');
  }
  assert.equal(h.contexto.paginaHtml_(), PAGINA);
  assert.equal(descargas, 1, 'la segunda vez sale de la caché');
  delete guardado['pagina:2']; // la caché puede soltar un pedazo: se vuelve a descargar
  assert.equal(h.contexto.paginaHtml_(), PAGINA);
  assert.equal(descargas, 2);
});

test('DJs por ciudad: los que trabajaron ahí en los últimos meses o tienen eventos', () => {
  const h = crearHoja({ eventos: [
    eventoEjemplo(-400, { CIUDAD: 'TEPIC', DJ: 'DJ TRES' }), // hace más de 6 meses: ya no cuenta
    eventoEjemplo(-20, { CIUDAD: 'TEPIC', DJ: ' dj dos ' }),
    eventoEjemplo(-3, { CIUDAD: 'TEPIC', DJ: 'DJ DOS' }),
    eventoEjemplo(5, { CIUDAD: 'LEON', DJ: 'DJ UNO' }),
    eventoEjemplo(9, { CIUDAD: 'LEON', DJ: 'NO ESTÁ EN LA LISTA' }),
    eventoEjemplo(30, { CIUDAD: 'GUADALAJARA', DJ: '' }),
  ], djs: [
    // La lista de DATA: cuentan aunque no tengan eventos (si están en la lista de DJs de la agenda).
    ['GUADALAJARA', 'TONY', '20.7, -103.4'], ['leon', 'dj uno', '21.1, -101.7'], ['LEON', 'NO ESTA', '21.1, -101.7'], ['', 'DJ TRES', ''],
  ] });
  const d = h.llamar('obtenerDatos');
  assert.deepEqual(d.djsPorCiudad, { TEPIC: { 'DJ DOS': 2 }, LEON: { 'DJ UNO': 1 }, GUADALAJARA: { TONY: 0 } });
});

// ---- El servidor se actualiza solo desde GitHub ----
const CODIGO = fs.readFileSync(new URL('../Codigo.gs', import.meta.url), 'utf8');
const VERSION = Number(/const VERSION_SERVIDOR = (\d+);/.exec(CODIGO)[1]);
const conVersion = (codigo, v) => codigo.replace(/const VERSION_SERVIDOR = \d+;/, `const VERSION_SERVIDOR = ${v};`);

// Caché como la de Apps Script (con putAll/getAll), guardada en «guardado».
function cacheDePrueba(guardado) {
  return {
    get: (k) => (k in guardado ? guardado[k] : null),
    put: (k, v) => { guardado[k] = v; },
    getAll: (ks) => Object.fromEntries(ks.filter((k) => k in guardado).map((k) => [k, guardado[k]])),
    putAll: (vals) => {
      for (const [k, v] of Object.entries(vals)) {
        if (Buffer.byteLength(v) > 100 * 1024) throw new Error('Argumento demasiado grande: value');
      }
      Object.assign(guardado, vals);
    },
  };
}

function conGithub(h, codigoRemoto) {
  const r = { descargas: 0, urls: [], cache: {} };
  h.contexto.CacheService = { getScriptCache: () => ({ get: (k) => (k in r.cache ? r.cache[k] : null), put: (k, v) => { r.cache[k] = v; } }) };
  h.contexto.UrlFetchApp = {
    fetch: (url) => {
      r.descargas++;
      r.urls.push(url);
      if (codigoRemoto === 'sin red') throw new Error('sin red');
      if (codigoRemoto === 404) return { getResponseCode: () => 404, getContentText: () => '404: Not Found' };
      return { getResponseCode: () => 200, getContentText: () => codigoRemoto };
    },
  };
  r.reiniciar = () => vm.runInContext('remoto_ = undefined;', h.contexto); // como una ejecución nueva de Apps Script
  return r;
}

test('servidor desde GitHub: usa la versión más nueva y le pasa el ID de la hoja', () => {
  const h = crearHoja({ eventos: BASE() });
  vm.runInContext("CONFIG.ID_HOJA = 'ID_INSTALADO';", h.contexto);
  h.contexto.SpreadsheetApp.openById = (id) => { assert.equal(id, 'ID_INSTALADO'); return h.contexto.SpreadsheetApp.getActiveSpreadsheet(); };
  const remoto = conVersion(CODIGO, VERSION + 1)
    .replace('return respuesta_(t);', 'const r = respuesta_(t); r.desdeGithub = true; return r;')
    .replace('const API_PUBLICA = {', 'const API_PUBLICA = { idHoja: function () { return CONFIG.ID_HOJA; }, ')
    .replace('      ok: true,', '      ok: true, desdeGithub: true,');
  const g = conGithub(h, remoto);
  const d = h.llamar('obtenerDatos');
  assert.equal(d.desdeGithub, true);
  assert.equal(d.eventos.length, 6);
  assert.equal(h.llamar('servidor', 'idHoja'), 'ID_INSTALADO');
  assert.equal(g.descargas, 1, 'la copia descargada no vuelve a descargar');
  assert.match(g.urls[0], /^https:\/\/raw\.githubusercontent\.com\/.+\/agenda-amal\/Codigo\.gs\?v=\d+$/); // ?v= evita la copia vieja de GitHub
  // Guardar también pasa por la versión nueva
  const r = h.llamar('guardarEvento', nuevo());
  assert.equal(r.ok, true);
  assert.equal(r.desdeGithub, true);
  // Ejecución nueva: sale de la caché, sin descargar otra vez
  g.reiniciar();
  assert.equal(h.llamar('obtenerDatos').desdeGithub, true);
  assert.equal(g.descargas, 1);
});

test('servidor desde GitHub: si no es más nuevo, falla o trae errores, usa la copia instalada', () => {
  const casos = [
    ['misma versión', conVersion(CODIGO, VERSION).replace('return respuesta_(t);', 'throw new Error("no debía usarse");')],
    ['versión vieja', conVersion(CODIGO, VERSION - 1).replace('return respuesta_(t);', 'throw new Error("no debía usarse");')],
    ['error de sintaxis', conVersion(CODIGO, VERSION + 1) + '\nfunction roto( {'],
    ['no es el servidor', `const VERSION_SERVIDOR = ${VERSION + 1};\nconst API_PUBLICA = {};`],
    ['página de error', '<html>error</html>'],
    ['no existe', 404],
    ['sin red', 'sin red'],
  ];
  for (const [nombre, remoto] of casos) {
    const h = crearHoja({ eventos: BASE() });
    const g = conGithub(h, remoto);
    const d = h.llamar('obtenerDatos');
    assert.equal(d.desdeGithub, undefined, nombre);
    assert.equal(d.eventos.length, 6, nombre);
    assert.equal(h.llamar('guardarEvento', nuevo()).ok, true, nombre);
    if (remoto === 404) { // lo que falló se recuerda unos minutos: no se descarga en cada clic
      g.reiniciar();
      h.llamar('obtenerDatos');
      assert.equal(g.descargas, 1, nombre);
    }
  }
});

test('servidor: la página solo puede llamar funciones públicas', () => {
  const h = crearHoja({ eventos: BASE() });
  assert.equal(h.llamar('servidor', 'obtenerDatos').eventos.length, 6);
  for (const n of ['leer_', 'eval', 'constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    assert.throws(() => h.llamar('servidor', n), /no tiene la función/, n);
  }
});

test('proyecto aparte: sin candado de documento usa el del proyecto', () => {
  const h = crearHoja({ eventos: BASE() });
  let usado = '';
  h.contexto.LockService = {
    getDocumentLock: () => null,
    getScriptLock: () => ({ tryLock: () => { usado = 'proyecto'; return true; }, releaseLock() {} }),
  };
  assert.equal(h.llamar('guardarEvento', nuevo()).ok, true);
  assert.equal(usado, 'proyecto');
});

test('cada cambio del servidor sube VERSION_SERVIDOR (si no, la copia instalada no lo usaría)', () => {
  const guardado = JSON.parse(fs.readFileSync(new URL('./version-servidor.json', import.meta.url), 'utf8'));
  const huella = createHash('sha256').update(CODIGO.replace(/const VERSION_SERVIDOR = \d+;/, '')).digest('hex');
  if (huella !== guardado.huella) {
    assert.ok(VERSION > guardado.version,
      'Codigo.gs cambió: sube VERSION_SERVIDOR y luego actualiza test/version-servidor.json (node agenda-amal/test/version-servidor.mjs)');
  } else {
    assert.equal(VERSION, guardado.version);
  }
});

test('fechas: serial de la hoja', () => {
  assert.equal(SERIAL('2026-12-25'), 46381);
});

// ---------------- OPTIMIZAR ASIGNACIONES ----------------
const DJS_OPT = [
  ['LEON', 'DJ UNO', '21.13, -101.68'],  // centro
  ['LEON', 'DJ DOS', '21.05, -101.75'],  // suroeste
  ['LEON', 'DJ TRES', '21.20, -101.60'], // noreste
  ['GUADALAJARA', 'DJ GDL', '20.66, -103.35'],
];
const CERCA_TRES = '21.19, -101.61';
const CERCA_DOS = '21.06, -101.74';
const CENTRO = '21.13, -101.68';
function kmRecta(a, b) {
  const rad = (x) => (x * Math.PI) / 180;
  const [la1, lo1] = a.split(',').map(Number), [la2, lo2] = b.split(',').map(Number);
  const h = Math.sin(rad(la2 - la1) / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
const FACTOR_CALLE = 1.3; // la «ruta por calle» simulada: 1.3 veces la línea recta
// OpenRouteService Matrix simulado. Cualquier otra llamada a la red falla y se anota.
function conMatriz(h, { clave = 'CLAVE_PRUEBA', falla = false } = {}) {
  const r = { pedidos: [], otras: [], lotes: 0 };
  h.contexto.PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => (k === 'ORS_KEY' ? clave : null) }) };
  h.contexto.Maps = { newDirectionFinder() { r.otras.push('google'); throw new Error('sin red'); } };
  h.contexto.UrlFetchApp = {
    fetch(url) { r.otras.push(url); throw new Error('sin red'); },
    fetchAll(pedidos) {
      r.lotes++;
      return pedidos.map((p) => {
        assert.equal(p.url, 'https://api.openrouteservice.org/v2/matrix/driving-car');
        assert.equal(p.headers.Authorization, clave);
        const body = JSON.parse(p.payload);
        r.pedidos.push(body);
        if (falla) return { getResponseCode: () => 429, getContentText: () => '{"error":"cuota"}' };
        const lugar = (i) => body.locations[i][1] + ',' + body.locations[i][0];
        const distances = body.sources.map((s) => body.destinations.map((d) => kmRecta(lugar(s), lugar(d)) * FACTOR_CALLE * 1000));
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ distances }) };
      });
    },
  };
  return r;
}
const evOpt = (dias, dj, coords, extra = {}) => eventoEjemplo(dias, { CIUDAD: 'LEON', DJ: dj, COORDENADAS: coords, DOMICILIO: '', ...extra });
const sinEscribir = (h) => assert.deepEqual([h.registro.escrituras, h.registro.updateTable, h.registro.sortRange], [0, 0, 0], 'nunca escribe en la hoja');

test('OPTIMIZAR: dos DJs cruzados → sugiere el intercambio, con totales; una llamada a la matriz por grupo; no escribe', () => {
  const h = crearHoja({ eventos: [
    evOpt(2, 'DJ DOS', CERCA_TRES, { 'NOMBRE CLIENTE': 'Cerca de Tres' }),
    evOpt(2, 'DJ TRES', CERCA_DOS, { 'NOMBRE CLIENTE': 'Cerca de Dos' }),
  ], djs: DJS_OPT });
  const red = conMatriz(h);
  const r = h.llamar('servidor', 'optimizar', { dias: 15 });
  sinEscribir(h);
  assert.equal(red.lotes, 1);
  assert.equal(red.pedidos.length, 1);
  assert.deepEqual(red.pedidos[0].sources, [0, 1]);
  assert.deepEqual(red.pedidos[0].destinations, [2, 3, 4], 'los 3 DJs de León');
  assert.deepEqual(red.pedidos[0].metrics, ['distance']);
  assert.deepEqual(red.otras, []);
  assert.equal(r.dias, 15);
  assert.equal(r.desde, HOY);
  assert.equal(r.hasta, HOY + 15);
  assert.equal(r.analizados, 2);
  assert.equal(r.numReacomodos, 2);
  assert.equal(r.reacomodos.length, 1, 'un intercambio');
  const [cambio] = r.reacomodos;
  assert.equal(cambio.ciudad, 'LEON');
  assert.equal(cambio.dia, HOY + 2);
  const movs = Object.fromEntries(cambio.movimientos.map((m) => [m.nombre, m]));
  assert.equal(movs['Cerca de Tres'].djActual, 'DJ DOS');
  assert.equal(movs['Cerca de Tres'].djPropuesto, 'DJ TRES');
  assert.equal(movs['Cerca de Dos'].djActual, 'DJ TRES');
  assert.equal(movs['Cerca de Dos'].djPropuesto, 'DJ DOS');
  const km = (a, b) => Math.round(kmRecta(a, b) * FACTOR_CALLE * 10) / 10;
  assert.equal(movs['Cerca de Tres'].kmActual, km(CERCA_TRES, '21.05,-101.75'));
  assert.equal(movs['Cerca de Tres'].kmPropuesto, km(CERCA_TRES, '21.20,-101.60'));
  const actual = kmRecta(CERCA_TRES, '21.05,-101.75') + kmRecta(CERCA_DOS, '21.20,-101.60');
  const optimo = kmRecta(CERCA_TRES, '21.20,-101.60') + kmRecta(CERCA_DOS, '21.05,-101.75');
  assert.equal(r.kmActual, Math.round(actual * FACTOR_CALLE * 10) / 10);
  assert.equal(r.kmOptimizado, Math.round(optimo * FACTOR_CALLE * 10) / 10);
  assert.ok(Math.abs(r.ahorroKm - (actual - optimo) * FACTOR_CALLE) < 0.06);
  assert.ok(Math.abs(cambio.ahorroKm - r.ahorroKm) < 0.06);
  assert.deepEqual(r.respaldo, []);
  assert.equal(r.sinClave, false);
  assert.equal(r.datos.eventos.length, 2, 'trae los datos frescos para la lista');
});

test('OPTIMIZAR: un DJ libre más cerca → un solo cambio; ordenados de mayor a menor ahorro', () => {
  const h = crearHoja({ eventos: [
    evOpt(3, 'DJ DOS', CENTRO, { 'NOMBRE CLIENTE': 'Centro' }),        // DOS está lejos; UNO (libre) está ahí
    evOpt(5, 'DJ TRES', CERCA_DOS, { 'NOMBRE CLIENTE': 'Suroeste' }),  // otro día: DOS libre y más cerca
  ], djs: DJS_OPT });
  conMatriz(h);
  const r = h.llamar('servidor', 'optimizar', { dias: 7 });
  assert.equal(r.reacomodos.length, 2);
  assert.deepEqual(r.reacomodos.map((x) => x.movimientos.map((m) => m.djActual + '→' + m.djPropuesto)), [['DJ TRES→DJ DOS'], ['DJ DOS→DJ UNO']]);
  assert.ok(r.reacomodos[0].ahorroKm > r.reacomodos[1].ahorroKm);
  assert.equal(r.numReacomodos, 2);
  sinEscribir(h);
});

test('OPTIMIZAR: si el ahorro no llega a 3 km no sugiere nada y los totales quedan iguales', () => {
  const lugar = '21.095, -101.71';
  const ahorro = (kmRecta(lugar, '21.05,-101.75') - kmRecta(lugar, '21.13,-101.68')) * FACTOR_CALLE;
  assert.ok(ahorro > 0 && ahorro < 3, 'el caso de prueba ahorra menos de 3 km: ' + ahorro);
  const h = crearHoja({ eventos: [evOpt(2, 'DJ DOS', lugar)], djs: DJS_OPT });
  conMatriz(h);
  const r = h.llamar('servidor', 'optimizar', { dias: 15 });
  assert.equal(r.analizados, 1);
  assert.deepEqual(r.reacomodos, []);
  assert.equal(r.numReacomodos, 0);
  assert.equal(r.kmActual, r.kmOptimizado);
  assert.equal(r.ahorroKm, 0);
  assert.equal(r.umbralKm, 3);
});

test('OPTIMIZAR: BLOQUEADO se queda con su DJ, no se analiza y ese DJ no se propone a otro evento del día', () => {
  const h = crearHoja({ eventos: [
    evOpt(2, 'DJ UNO', CERCA_DOS, { BLOQUEADO: 'SI', 'NOMBRE CLIENTE': 'Bloqueado' }),
    evOpt(2, 'DJ DOS', CENTRO, { 'NOMBRE CLIENTE': 'Centro' }), // UNO sería el mejor, pero está ocupado
  ], djs: DJS_OPT });
  const red = conMatriz(h);
  const r = h.llamar('servidor', 'optimizar', { dias: 15 });
  assert.equal(r.analizados, 1);
  assert.equal(r.excluidos.bloqueados, 1);
  assert.deepEqual(red.pedidos[0].sources, [0]);
  assert.equal(red.pedidos[0].destinations.length, 2, 'DOS y TRES; UNO no');
  assert.ok(!r.reacomodos.some((x) => x.movimientos.some((m) => m.djPropuesto === 'DJ UNO' || m.nombre === 'Bloqueado')));
});

test('OPTIMIZAR: sin DJ en DATA (o BUSCAR) o sin ubicación no se analiza; su DJ sigue ocupado; Tepic no tiene DJs', () => {
  const h = crearHoja({ eventos: [
    evOpt(1, 'BUSCAR', CENTRO),
    evOpt(1, 'DJ FANTASMA', CENTRO),
    evOpt(1, 'DJ UNO', '', { DOMICILIO: 'https://maps.example/sin-coordenadas' }), // sin ubicación
    evOpt(1, 'DJ DOS', CENTRO, { 'NOMBRE CLIENTE': 'Centro' }),
    evOpt(1, 'DJ TRES', '21.48, -104.89', { CIUDAD: 'TEPIC' }),
  ], djs: DJS_OPT });
  const red = conMatriz(h);
  const r = h.llamar('servidor', 'optimizar', { dias: 7 });
  assert.equal(r.analizados, 1);
  assert.deepEqual(r.excluidos, { bloqueados: 0, sinDj: 2, sinUbicacion: 1, sinDjsLibres: 1 });
  assert.equal(red.pedidos.length, 1, 'Tepic se descarta: no hay DJs de Tepic en DATA');
  assert.ok(!r.reacomodos.some((x) => x.movimientos.some((m) => m.djPropuesto === 'DJ UNO')), 'UNO tiene un evento ese día');
  assert.deepEqual(red.otras, ['https://maps.example/sin-coordenadas'], 'solo intentó leer el link; nada de OSRM ni Google');
});

test('OPTIMIZAR: un DJ que ese día trabaja en otra ciudad no se propone', () => {
  const h = crearHoja({ eventos: [
    evOpt(2, 'DJ UNO', '20.67, -103.36', { CIUDAD: 'GUADALAJARA' }),
    evOpt(2, 'DJ DOS', CENTRO),
  ], djs: DJS_OPT });
  const red = conMatriz(h);
  const r = h.llamar('servidor', 'optimizar', { dias: 7 });
  const leon = red.pedidos.find((p) => p.sources.length === 1 && p.destinations.length === 2);
  assert.ok(leon, 'en León solo DOS y TRES');
  assert.ok(!r.reacomodos.some((x) => x.movimientos.some((m) => m.djPropuesto === 'DJ UNO')));
});

test('OPTIMIZAR: si OpenRouteService falla usa la línea recta, sin reintentar, y avisa qué grupos', () => {
  const eventos = [evOpt(2, 'DJ DOS', CERCA_TRES), evOpt(2, 'DJ TRES', CERCA_DOS), evOpt(4, 'DJ DOS', CENTRO)];
  const h = crearHoja({ eventos, djs: DJS_OPT });
  const red = conMatriz(h, { falla: true });
  const r = h.llamar('servidor', 'optimizar', { dias: 7 });
  assert.equal(red.lotes, 1);
  assert.equal(red.pedidos.length, 2, 'una vez por grupo');
  assert.deepEqual(red.otras, []);
  assert.deepEqual(r.respaldo, [{ dia: HOY + 2, ciudad: 'LEON' }, { dia: HOY + 4, ciudad: 'LEON' }]);
  const actual = kmRecta(CERCA_TRES, '21.05,-101.75') + kmRecta(CERCA_DOS, '21.20,-101.60') + kmRecta(CENTRO, '21.05,-101.75');
  assert.equal(r.kmActual, Math.round(actual * 10) / 10, 'km en línea recta');
  assert.equal(r.numReacomodos, 3);
  // Sin clave: ni se llama
  const h2 = crearHoja({ eventos, djs: DJS_OPT });
  const red2 = conMatriz(h2, { clave: '' });
  const r2 = h2.llamar('servidor', 'optimizar', { dias: 7 });
  assert.equal(red2.lotes, 0);
  assert.equal(r2.sinClave, true);
  assert.equal(r2.respaldo.length, 2);
});

test('OPTIMIZAR: solo eventos de hoy a hoy+N días; cada análisis vuelve a leer la hoja', () => {
  const h = crearHoja({ eventos: [
    evOpt(-1, 'DJ DOS', CENTRO, { 'NOMBRE CLIENTE': 'Ayer' }),
    evOpt(0, 'DJ DOS', CENTRO, { 'NOMBRE CLIENTE': 'Hoy' }),
    evOpt(7, 'DJ DOS', CENTRO, { 'NOMBRE CLIENTE': 'En 7' }),
    evOpt(10, 'DJ DOS', CENTRO, { 'NOMBRE CLIENTE': 'En 10' }),
    evOpt(31, 'DJ DOS', CENTRO, { 'NOMBRE CLIENTE': 'En 31' }),
  ], djs: DJS_OPT });
  conMatriz(h);
  const nombres = (r) => r.reacomodos.map((x) => x.movimientos[0].nombre).sort();
  assert.deepEqual(nombres(h.llamar('servidor', 'optimizar', { dias: 7 })), ['En 7', 'Hoy']);
  assert.deepEqual(nombres(h.llamar('servidor', 'optimizar', { dias: 15 })), ['En 10', 'En 7', 'Hoy']);
  assert.deepEqual(nombres(h.llamar('servidor', 'optimizar', { dias: 30 })), ['En 10', 'En 7', 'Hoy']);
  // Si en la hoja le ponen DJ UNO al de hoy, el siguiente análisis ya no lo sugiere
  const hoy = h.llamar('obtenerDatos').eventos.find((e) => e.nombre === 'Hoy');
  h.llamar('guardarEvento', { fila: hoy.fila, huella: hoy.huella, campos: { ...nuevo().campos, fecha: iso(0), ciudad: 'leon', dj: 'DJ UNO', coordenadas: CENTRO, nombre: 'Hoy' } });
  assert.deepEqual(nombres(h.llamar('servidor', 'optimizar', { dias: 7 })), ['En 7']);
  assert.throws(() => h.llamar('servidor', 'optimizar', { dias: 10 }), /Elige un período: 7, 15, 30 días/);
});

test('OPTIMIZAR: con más eventos que DJs nadie queda con más eventos de los que tenía', () => {
  // DJ DOS tiene dos eventos el mismo día (tarde y noche) y hay 3 DJs en León para 4 eventos.
  const h = crearHoja({ eventos: [
    evOpt(2, 'DJ DOS', CENTRO, { 'INICIO DEL EVENTO': 0.5, 'NOMBRE CLIENTE': 'Tarde' }),
    evOpt(2, 'DJ DOS', CERCA_TRES, { 'NOMBRE CLIENTE': 'Noche' }),
    evOpt(2, 'DJ UNO', CERCA_DOS, { 'NOMBRE CLIENTE': 'Uno' }),
    evOpt(2, 'DJ TRES', '21.12, -101.69', { 'NOMBRE CLIENTE': 'Tres' }),
  ], djs: DJS_OPT });
  conMatriz(h);
  const r = h.llamar('servidor', 'optimizar', { dias: 7 });
  assert.equal(r.analizados, 4);
  const antes = { Tarde: 'DJ DOS', Noche: 'DJ DOS', Uno: 'DJ UNO', Tres: 'DJ TRES' };
  const despues = { ...antes };
  r.reacomodos.forEach((x) => x.movimientos.forEach((m) => { despues[m.nombre] = m.djPropuesto; }));
  const cuenta = (o) => Object.values(o).reduce((c, dj) => ({ ...c, [dj]: (c[dj] || 0) + 1 }), {});
  const a = cuenta(antes), d = cuenta(despues);
  for (const dj of Object.keys(d)) assert.ok(d[dj] <= Math.max(a[dj] || 0, 1), dj + ' no puede quedar con más eventos');
  // El relleno no desplaza a nadie: DOS deja la tarde y la noche, toma los dos del suroeste y el centro-oeste.
  assert.deepEqual(despues, { Tarde: 'DJ UNO', Noche: 'DJ TRES', Uno: 'DJ DOS', Tres: 'DJ DOS' });
  assert.equal(r.reacomodos.length, 1, 'todo depende entre sí: un solo reacomodo');
  assert.ok(r.ahorroKm > 30);
});

test('OPTIMIZAR: el algoritmo húngaro da el mínimo (también con matrices no cuadradas)', () => {
  let semilla = 7;
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };
  // Fuerza bruta: a cada fila una columna distinta (o ninguna si hay más filas que columnas).
  function minimo(c) {
    const filas = c.length, cols = c[0].length, usadas = new Array(cols).fill(false);
    const faltan = Math.min(filas, cols);
    let mejor = Infinity;
    (function ir(i, suma, puestas) {
      if (i === filas) { if (puestas === faltan) mejor = Math.min(mejor, suma); return; }
      if (filas - i > faltan - puestas) ir(i + 1, suma, puestas); // esta fila sin columna
      for (let j = 0; j < cols; j++) if (!usadas[j]) { usadas[j] = true; ir(i + 1, suma + c[i][j], puestas + 1); usadas[j] = false; }
    })(0, 0, 0);
    return mejor;
  }
  for (let caso = 0; caso < 300; caso++) {
    const filas = 1 + Math.floor(azar() * 5), cols = 1 + Math.floor(azar() * 5);
    const c = Array.from({ length: filas }, () => Array.from({ length: cols }, () => Math.round(azar() * 50) / 2));
    const a = h0.llamar('hungaro_', c);
    assert.equal(a.length, filas);
    const puestas = a.filter((j) => j >= 0);
    assert.equal(puestas.length, Math.min(filas, cols), 'todas las asignaciones reales posibles');
    assert.equal(new Set(puestas).size, puestas.length, 'columnas distintas');
    const total = a.reduce((s, j, i) => s + (j >= 0 ? c[i][j] : 0), 0);
    assert.ok(Math.abs(total - minimo(c)) < 1e-9, `caso ${caso}: ${total} vs ${minimo(c)} en ${JSON.stringify(c)}`);
  }
});
const h0 = crearHoja({ eventos: [] });

test('OPTIMIZAR: la página recibe los períodos y el umbral de la configuración', () => {
  const d = crearHoja({ eventos: BASE() }).llamar('obtenerDatos');
  assert.deepEqual(d.optimizar, { periodos: [7, 15, 30], periodo: 15, umbralKm: 3 });
});

/* ---------- LUGARES RECHAZADOS (lista Y:AC a un lado de la tabla) ---------- */

// La ubicación no se usa: si se llama al geocodificador, la prueba falla.
const sinGeocoder = (h) => { h.contexto.Maps = { newGeocoder() { throw new Error('no se debe usar el geocodificador'); } }; };
const filaRechazo = (h, r) => ['Y', 'Z', 'AA', 'AB', 'AC'].map((c) => h.celda(r, c));

test('rechazo: se anota al final de la lista con la fecha de hoy; solo estado y municipio escritos a mano', () => {
  const h = crearHoja({ eventos: BASE(), rechazos: 40 });
  sinGeocoder(h);
  const rango = JSON.stringify(h.tabla.range);
  const listaAntes = h.columnaY(13, 40);
  const r = h.llamar('servidor', 'rechazo', { estado: 'Jalisco', municipio: 'Tala', fecha: '' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.rechazo, { fila: 41, fecha: HOY, hoy: HOY, estado: 'JALISCO', municipio: 'TALA' });
  const [y, z, aa, ab, ac] = filaRechazo(h, 41);
  assert.equal(y.v, HOY);
  assert.equal(y.fmt, 'dd-mm', 'FECHA con formato de fecha');
  assert.deepEqual([z.v, aa.v, ab.v, ac.v], ['JALISCO', 'TALA', '', '']);
  assert.equal(ab.fmt, null, 'FECHA NEGADA no se toca');
  assert.equal(h.registro.formatos, 1, 'solo el formato de número de FECHA');
  assert.deepEqual(h.columnaY(13, 40), listaAntes, 'lo anterior no cambia');
  assert.equal(JSON.stringify(h.tabla.range), rango, 'la tabla de eventos no se toca');
  assert.equal(h.registro.sortRange, 0);
  // Aunque llegue una ubicación (página vieja), no se usa: COORDENADAS queda vacía
  const r2 = h.llamar('servidor', 'rechazo', { estado: 'nayarit', municipio: 'Compostela', ubicacion: '21.2, -104.9' });
  assert.equal(r2.rechazo.fila, 42);
  assert.deepEqual(filaRechazo(h, 42).map((c) => c.v), [HOY, 'NAYARIT', 'COMPOSTELA', '', '']);
});

test('rechazo: mayúsculas sin acentos (la Ñ se queda) y nombres de estado como en la lista', () => {
  const h = crearHoja({ eventos: BASE(), rechazos: 30 });
  sinGeocoder(h);
  const casos = [
    [{ estado: 'Michoacán de Ocampo', municipio: '  morelia ' }, ['MICHOACAN', 'MORELIA']],
    [{ estado: 'edomex', municipio: 'Ecatepec' }, ['ESTADO DE MEXICO', 'ECATEPEC']],
    [{ estado: 'CDMX', municipio: 'Tlalpan' }, ['CIUDAD DE MEXICO', 'TLALPAN']],
    [{ estado: 'Nayarit', municipio: 'La Peñita de Jaltemba' }, ['NAYARIT', 'LA PEÑITA DE JALTEMBA']],
    [{ estado: 'Guanajuato', municipio: 'León' }, ['GUANAJUATO', 'LEON']],
    [{ estado: 'Coahuila de Zaragoza', municipio: '' }, ['COAHUILA', '']],
    [{ estado: 'Baja California Sur', municipio: 'La Paz' }, ['BAJA CALIFORNIA SUR', 'LA PAZ']],
    [{ estado: 'Tamaulipas', municipio: '=1+1' }, ['TAMAULIPAS', '=1+1']],
    [{ estado: 'Tijuana', municipio: '' }, ['TIJUANA', '']],
  ];
  casos.forEach(([dato, [estado, municipio]], i) => {
    const r = h.llamar('servidor', 'rechazo', dato);
    assert.equal(r.rechazo.fila, 31 + i);
    assert.deepEqual(filaRechazo(h, 31 + i).map((c) => c.v), [HOY, estado, municipio, '', ''], JSON.stringify(dato));
  });
  assert.equal(h.celda(38, 'AA').v, '=1+1', 'se guarda como texto, no como fórmula');
  assert.equal(h.registro.formatos, casos.length, 'un formato (FECHA) por renglón');
});

test('rechazo: errores claros y sin escribir nada', () => {
  const h = crearHoja({ eventos: BASE(), rechazos: 20 });
  sinGeocoder(h);
  const antes = h.registro.escrituras;
  assert.throws(() => h.llamar('servidor', 'rechazo', { estado: '', municipio: 'Tala' }), /Falta el estado/);
  assert.throws(() => h.llamar('servidor', 'rechazo', { estado: '  ', ubicacion: '20.658, -103.70' }), /Falta el estado/, 'la ubicación no lo saca');
  assert.throws(() => h.llamar('servidor', 'rechazo', { estado: 'Jalisco', fecha: '2026-02-30' }), /fecha del registro no es válida/);
  assert.throws(() => h.llamar('servidor', 'rechazo', { estado: 'Jalisco', fecha: iso(1) }), /no puede ser después de hoy/);
  assert.throws(() => h.llamar('servidor', 'rechazo', null), /No llegaron/);
  assert.throws(() => h.llamar('servidor', 'lugar', { lat: 20.6, lng: -103.4 }), /no tiene la función «lugar»/);
  assert.equal(h.registro.escrituras, antes);
  assert.equal(h.registro.formatos, 0);
  const sin = crearHoja({ eventos: BASE(), sinListaRechazos: true });
  assert.throws(() => sin.llamar('servidor', 'rechazo', { estado: 'Jalisco' }), /No encontré la lista de lugares rechazados/);
});

test('rechazo: la fecha del registro se puede cambiar (por ejemplo, uno de ayer)', () => {
  const h = crearHoja({ eventos: BASE(), rechazos: 20 });
  const r = h.llamar('servidor', 'rechazo', { estado: 'Jalisco', municipio: 'Tala', fecha: iso(-1) });
  assert.equal(r.rechazo.fecha, HOY - 1);
  assert.equal(r.rechazo.hoy, HOY);
  assert.equal(h.celda(21, 'Y').v, HOY - 1);
  assert.equal(h.celda(21, 'Y').fmt, 'dd-mm');
  assert.equal(h.llamar('servidor', 'rechazo', { estado: 'Jalisco', fecha: HOY_ISO }).rechazo.fecha, HOY);
});

test('rechazo: va después del último renglón con algo escrito, aunque solo tenga una columna', () => {
  const h = crearHoja({ eventos: BASE(), rechazos: 25 });
  h.poner(28, 'AB', SERIAL('2026-12-19')); // como los renglones que solo tienen FECHA NEGADA
  h.poner(29, 'AA', 'leon');
  const r = h.llamar('servidor', 'rechazo', { estado: 'Guanajuato', municipio: 'Silao' });
  assert.equal(r.rechazo.fila, 30);
});

test('rechazo: si la hoja se acaba, se le agregan filas', () => {
  const h = crearHoja({ eventos: BASE(), rechazos: 60, maxFilas: 60 });
  const r = h.llamar('servidor', 'rechazo', { estado: 'Jalisco', municipio: 'Tala' });
  assert.equal(r.rechazo.fila, 61);
  assert.equal(h.maxFilas(), 260);
  assert.equal(h.celda(61, 'Z').v, 'JALISCO');
});

test('rechazo: DESHACER borra solo ese renglón y solo si sigue igual', () => {
  const h = crearHoja({ eventos: BASE(), rechazos: 20 });
  const r = h.llamar('servidor', 'rechazo', { estado: 'Jalisco', municipio: 'Tala', fecha: iso(-3) });
  const otro = h.llamar('servidor', 'rechazo', { estado: 'Colima', municipio: 'Manzanillo' });
  const lista = h.columnaY(13, 20);
  assert.deepEqual(h.llamar('servidor', 'deshacerRechazo', { fila: r.rechazo.fila, huella: r.huella }), { ok: true, fila: 21 });
  assert.deepEqual(filaRechazo(h, 21).map((c) => c.v), ['', '', '', '', '']);
  assert.equal(h.celda(22, 'AA').v, 'MANZANILLO', 'el otro sigue');
  assert.deepEqual(h.columnaY(13, 20), lista);
  assert.throws(() => h.llamar('servidor', 'deshacerRechazo', { fila: 21, huella: r.huella }), /ya cambió/);
  // Si alguien lo editó en la hoja, no se borra
  h.poner(22, 'AA', 'MANZANILLO CENTRO');
  assert.throws(() => h.llamar('servidor', 'deshacerRechazo', { fila: 22, huella: otro.huella }), /ya cambió/);
  assert.equal(h.celda(22, 'AA').v, 'MANZANILLO CENTRO');
  // Un encabezado nunca
  assert.throws(() => h.llamar('servidor', 'deshacerRechazo', { fila: 12, huella: '["FECHA","ESTADO","MUNICIPIO","FECHA NEGADA","COORDENADAS"]' }), /ya cambió/);
  assert.equal(h.celda(12, 'Y').v, 'FECHA');
  // El siguiente va después del último renglón con algo (MANZANILLO), no en el hueco
  assert.equal(h.llamar('servidor', 'rechazo', { estado: 'Jalisco', municipio: 'Tala' }).rechazo.fila, 23);
});

/* ---------- DJs (pestaña DATA, P:T) ---------- */

const DJS_LISTA = () => [
  ['GUADALAJARA', 'DJ DOS', '20.66, -103.35', 'MACKIE', '52 33 1111 2222'],
  ['GUADALAJARA', 'TONY', '20.70, -103.40', 'ALIEN18', '52 33 3333 4444'],
  ['LEON', 'DJ UNO', '21.13, -101.68', 'ALIEN18', '52 477 555 6666'],
  ['MONTERREY', 'DJ TRES', '25.74, -100.35', 'OMEGA', '52 81 7777 8888'],
];
const filasData = (h) => h.data.filas.filter((f) => f.some((v) => v !== '')).map((f) => f.slice(0, 2).join(' '));
const nuevoDj = (extra = {}) => ({ ciudad: 'guadalajara', nombre: 'Nuevo Ejemplo', ubicacion: '20.6801, -103.3901', sonido: 'mackie', telefono: '52 33 9999 0000', ...extra });

test('djs: la lista sale de DATA con su fila y si tiene ubicación', () => {
  const h = crearHoja({ eventos: BASE(), djs: DJS_LISTA().concat([['LEON', 'SIN UBIC', '', 'MACKIE', '']]) });
  const r = h.llamar('servidor', 'djs');
  assert.deepEqual(r.djs.map((d) => [d.fila, d.ciudad, d.nombre, d.sonido, d.telefono, d.conUbicacion]), [
    [3, 'GUADALAJARA', 'DJ DOS', 'MACKIE', '52 33 1111 2222', true],
    [4, 'GUADALAJARA', 'TONY', 'ALIEN18', '52 33 3333 4444', true],
    [5, 'LEON', 'DJ UNO', 'ALIEN18', '52 477 555 6666', true],
    [6, 'MONTERREY', 'DJ TRES', 'OMEGA', '52 81 7777 8888', true],
    [7, 'LEON', 'SIN UBIC', 'MACKIE', '', false],
  ]);
  assert.equal(h.registro.escriturasData, 0);
});

test('djs: agregar uno nuevo lo pone junto a su ciudad y lo agrega (sin color) a la lista de DJs de la agenda', () => {
  const h = crearHoja({ eventos: BASE(), djs: DJS_LISTA() });
  const coloresAntes = JSON.stringify(h.tabla.columnProperties.find((c) => c.columnName === 'DJ').dataValidationRule.condition.values);
  const r = h.llamar('servidor', 'guardarDj', nuevoDj());
  assert.equal(r.ok, true);
  assert.equal(r.mensaje, 'Se agregó a NUEVO EJEMPLO (GUADALAJARA). También quedó en la lista de DJs de la agenda.');
  assert.deepEqual(filasData(h), ['GUADALAJARA DJ DOS', 'GUADALAJARA TONY', 'GUADALAJARA NUEVO EJEMPLO', 'LEON DJ UNO', 'MONTERREY DJ TRES']);
  assert.deepEqual(h.data.filas[2], ['GUADALAJARA', 'NUEVO EJEMPLO', '20.6801, -103.3901', 'MACKIE', '52 33 9999 0000']);
  assert.equal(h.registro.listaDj, 1);
  const valores = h.tabla.columnProperties.find((c) => c.columnName === 'DJ').dataValidationRule.condition.values;
  assert.equal(JSON.stringify(valores.slice(0, -1)), coloresAntes, 'las demás opciones y colores igual');
  assert.deepEqual(valores[valores.length - 1], { userEnteredValue: 'NUEVO EJEMPLO' });
  assert.ok(r.datos.listas.dj.some((o) => o.valor === 'NUEVO EJEMPLO'), 'la página recibe la lista nueva');
  assert.deepEqual(r.djs.map((d) => d.nombre), ['DJ DOS', 'TONY', 'NUEVO EJEMPLO', 'DJ UNO', 'DJ TRES']);
  // Ya se le puede asignar un evento
  const ev = h.llamar('guardarEvento', nuevo({ ciudad: 'GUADALAJARA', dj: 'nuevo ejemplo' }));
  assert.equal(ev.ok, true);
  // Y DJ CERCANO / el mapa lo ven (lee P:R)
  const catalogo = JSON.parse(JSON.stringify(h.contexto.djsConUbicacion_(h.contexto.leer_())));
  assert.ok(catalogo.some((d) => d.nombre === 'NUEVO EJEMPLO' && d.lat === 20.6801 && d.lng === -103.3901));
  assert.equal(h.registro.updateTable + h.registro.sortRange >= 0, true);
});

test('djs: si ya está en la lista de la agenda no se toca; ciudad nueva va al final; link de Maps', () => {
  const h = crearHoja({ eventos: BASE(), djs: DJS_LISTA() });
  const r = h.llamar('servidor', 'guardarDj', nuevoDj({ nombre: 'dj tres', ciudad: 'TEPIC', sonido: '', telefono: '' }));
  assert.equal(r.mensaje, 'Se agregó a DJ TRES (TEPIC).');
  assert.equal(r.datos.djsPorCiudad.TEPIC['DJ TRES'], 0, 'ya sale con los de Tepic en la agenda');
  assert.equal(h.registro.listaDj, 0);
  assert.deepEqual(filasData(h).slice(-1), ['TEPIC DJ TRES'], 'otra ciudad con el mismo nombre sí se puede');
  h.contexto.UrlFetchApp = { fetch: () => ({ getHeaders: () => ({ Location: 'https://www.google.com/maps/place/Lugar/@21.5012,-104.8945,17z' }), getContentText: () => '' }) };
  h.llamar('servidor', 'guardarDj', nuevoDj({ nombre: 'Del Link', ciudad: 'TEPIC', ubicacion: 'Mira: https://maps.app.goo.gl/EjemploInventado1' }));
  assert.deepEqual(h.data.filas[5].slice(0, 3), ['TEPIC', 'DEL LINK', '21.5012, -104.8945']);
});

test('djs: errores claros y sin escribir nada', () => {
  const h = crearHoja({ eventos: BASE(), djs: DJS_LISTA() });
  const casos = [
    [nuevoDj({ nombre: '  ' }), /Falta el nombre/],
    [nuevoDj({ ubicacion: '' }), /Falta la ubicación/],
    [nuevoDj({ ubicacion: 'Calle 5, colonia centro' }), /No pude leer la ubicación/],
    [nuevoDj({ telefono: '33 1234' }), /al menos 10 dígitos/],
    [nuevoDj({ ciudad: 'CANCUN' }), /«CANCUN» no está en la lista de ciudades/],
    [nuevoDj({ ciudad: '' }), /Elige la ciudad/],
    [nuevoDj({ nombre: 'tony' }), /Ya está TONY en GUADALAJARA/],
    [null, /No llegaron/],
  ];
  casos.forEach(([dato, error]) => assert.throws(() => h.llamar('servidor', 'guardarDj', dato), error));
  assert.equal(h.registro.escriturasData, 0);
  assert.equal(h.registro.listaDj, 0);
  h.data.cab[2] = 'UBICACION';
  assert.throws(() => h.llamar('servidor', 'djs'), /deben decir CIUDAD, NOMBRE, COORDENADAS, SONIDO, TELEFONO/);
  assert.throws(() => h.llamar('servidor', 'guardarDj', nuevoDj()), /deben decir/);
  assert.equal(h.registro.escriturasData, 0);
});

test('djs: editar en su lugar, cambiar de ciudad lo mueve, y si cambió en la hoja no se pisa', () => {
  const h = crearHoja({ eventos: BASE(), djs: DJS_LISTA() });
  let lista = h.llamar('servidor', 'djs').djs;
  const tony = lista.find((d) => d.nombre === 'TONY');
  let r = h.llamar('servidor', 'guardarDj', { fila: tony.fila, huella: tony.huella, ciudad: 'GUADALAJARA', nombre: 'TONY', ubicacion: tony.coordenadas, sonido: 'MACKIE', telefono: '52 33 0000 1111' });
  assert.equal(r.mensaje, 'Se guardaron los cambios de TONY (GUADALAJARA).');
  assert.deepEqual(h.data.filas[1], ['GUADALAJARA', 'TONY', '20.7, -103.4', 'MACKIE', '52 33 0000 1111']);
  assert.throws(() => h.llamar('servidor', 'guardarDj', { fila: tony.fila, huella: tony.huella, ciudad: 'GUADALAJARA', nombre: 'TONY', ubicacion: tony.coordenadas }), /cambió en la hoja/);
  lista = r.djs;
  const dos = lista.find((d) => d.nombre === 'DJ DOS');
  r = h.llamar('servidor', 'guardarDj', { fila: dos.fila, huella: dos.huella, ciudad: 'LEON', nombre: 'DJ DOS', ubicacion: '21.1, -101.7', sonido: 'MACKIE', telefono: '' });
  assert.deepEqual(filasData(h), ['GUADALAJARA TONY', 'LEON DJ UNO', 'LEON DJ DOS', 'MONTERREY DJ TRES']);
  // Renombrar a uno que ya está en esa ciudad no
  const uno = r.djs.find((d) => d.nombre === 'DJ UNO');
  assert.throws(() => h.llamar('servidor', 'guardarDj', { fila: uno.fila, huella: uno.huella, ciudad: 'LEON', nombre: 'DJ DOS', ubicacion: '21.1, -101.7' }), /Ya está DJ DOS en LEON/);
});

test('djs: quitar uno sube los de abajo, deja vacía la última fila y no toca la lista de la agenda', () => {
  const h = crearHoja({ eventos: BASE(), djs: DJS_LISTA() });
  const lista = h.llamar('servidor', 'djs').djs;
  const tony = lista.find((d) => d.nombre === 'TONY');
  const opcionesAntes = JSON.stringify(h.tabla.columnProperties);
  const r = h.llamar('servidor', 'quitarDj', { fila: tony.fila, huella: tony.huella });
  assert.equal(r.mensaje, 'Se quitó a TONY (GUADALAJARA).');
  assert.deepEqual(filasData(h), ['GUADALAJARA DJ DOS', 'LEON DJ UNO', 'MONTERREY DJ TRES']);
  assert.deepEqual(h.data.filas[3], ['', '', '', '', ''], 'la última queda vacía');
  assert.deepEqual(r.djs.map((d) => [d.fila, d.nombre]), [[3, 'DJ DOS'], [4, 'DJ UNO'], [5, 'DJ TRES']]);
  assert.equal(JSON.stringify(h.tabla.columnProperties), opcionesAntes);
  assert.throws(() => h.llamar('servidor', 'quitarDj', { fila: tony.fila, huella: tony.huella }), /cambió en la hoja/);
  assert.throws(() => h.llamar('servidor', 'quitarDj', {}), /No llegó/);
});

/* ---------- POR REAGENDAR (pestaña propia): reservas abiertas ---------- */

const pasarAEspera = (h, nombre, nota = '') => {
  const ev = h.llamar('obtenerDatos').eventos.find((e) => e.nombre === nombre);
  return { ev, r: h.llamar('servidor', 'porReagendar', { fila: ev.fila, huella: ev.huella, nota }) };
};

test('por reagendar: la primera vez crea la pestaña; del evento solo guarda nombre, teléfono y apartado', () => {
  const h = crearHoja({ eventos: BASE().map((e) => (e['NOMBRE CLIENTE'] === 'Cliente Dos' ? { ...e, 'FECHA ANTICIPO': HOY - 9 } : e)) }); // filas 13 a 18
  const listaY = h.columnaY(13, 24);
  const antes = h.llamar('obtenerDatos');
  assert.deepEqual(antes.espera, { n: 0, viejos: 0, anticipos: 0 }, 'sin pestaña aún: nadie esperando');
  const { ev, r } = pasarAEspera(h, 'Cliente Dos', '  Cancelaron:   quieren otra fecha  ');
  assert.equal(r.ok, true);
  assert.equal(r.aviso, '');
  assert.equal(r.fila, 2);
  assert.equal(h.registro.esperaCreada, 1);
  const esp = h.espera();
  assert.deepEqual(esp.filas[0], ENCABEZADOS_ESPERA, 'encabezados');
  assert.equal(esp.congeladas, 1);
  assert.ok(esp.formatos.some((f) => f.formato.textFormat?.bold), 'encabezado en negritas');
  assert.ok(esp.formatos.some((f) => f.formato.numberFormat?.pattern === '$#,##0.00'), 'dinero con formato');
  assert.deepEqual(h.filaEspera(2), {
    ESTADO: 'EN ESPERA', DESDE: HOY, NOMBRE: 'Cliente Dos', TELEFONO: ev.telefono, ANTICIPO: 500, 'FECHA ANTICIPO': HOY - 9,
    NOTA: 'Cancelaron: quieren otra fecha', 'ANTICIPO FINAL': '', CIERRE: '',
  });
  // Salió de la agenda como con ELIMINAR: los de abajo suben, la tabla se acorta y Y:AC no se mueve
  assert.equal(h.tabla.range.endRowIndex, 17);
  assert.ok(!r.datos.eventos.some((e) => e.nombre === 'Cliente Dos'));
  assert.deepEqual(h.columnaY(13, 24), listaY);
  assert.deepEqual(r.datos.espera, { n: 1, viejos: 0, anticipos: 500 });
  // La lista
  const l = h.llamar('servidor', 'espera');
  assert.equal(l.diasAviso, 30);
  assert.equal(l.hoy, HOY);
  assert.deepEqual(l.lista.map((x) => [x.fila, x.estado, x.nombre, x.telefono, x.anticipo, x.nota]), [[2, 'EN ESPERA', 'Cliente Dos', ev.telefono, 500, 'Cancelaron: quieren otra fecha']]);
  // El segundo va abajo, sin crear otra pestaña
  const r2 = pasarAEspera(h, 'Cliente Hoy').r;
  assert.equal(r2.fila, 3);
  assert.equal(h.registro.esperaCreada, 1);
  assert.equal(r2.datos.espera.n, 2);
});

test('por reagendar: anotar directo una reserva abierta (nombre, teléfono y apartado)', () => {
  const h = crearHoja({ eventos: BASE() });
  assert.throws(() => h.llamar('servidor', 'agregarEspera', { nombre: ' ', telefono: '477 12', anticipo: 'mil' }),
    (e) => e.message === 'Falta el nombre.\nEl teléfono debe tener al menos 10 dígitos.\nEl apartado debe ser un número.');
  assert.throws(() => h.llamar('servidor', 'agregarEspera', { nombre: 'Ana' }), /Falta el teléfono/);
  assert.equal(h.espera(), null, 'con errores no se crea nada');
  const r = h.llamar('servidor', 'agregarEspera', { nombre: '  Ana   Inventada ', telefono: '+52 (477) 555-1234', anticipo: '$1,500', nota: 'Boda en 2027' });
  assert.equal(r.mensaje, 'Se anotó a Ana Inventada en POR REAGENDAR.');
  assert.equal(r.fila, 2);
  assert.deepEqual(h.filaEspera(2), {
    ESTADO: 'EN ESPERA', DESDE: HOY, NOMBRE: 'Ana Inventada', TELEFONO: 4775551234, ANTICIPO: 1500, 'FECHA ANTICIPO': HOY,
    NOTA: 'Boda en 2027', 'ANTICIPO FINAL': '', CIERRE: '',
  });
  assert.deepEqual(r.datos.espera, { n: 1, viejos: 0, anticipos: 1500 });
  assert.equal(r.lista.length, 1);
  assert.equal(h.tabla.range.endRowIndex, 18, 'la agenda no cambia');
  // Mismo teléfono en espera: no se repite
  assert.throws(() => h.llamar('servidor', 'agregarEspera', { nombre: 'Otra', telefono: '4775551234' }), /Ese teléfono ya está en la lista \(Ana Inventada\)/);
  // Sin apartado: sin fecha de anticipo
  h.llamar('servidor', 'agregarEspera', { nombre: 'Beto', telefono: '3311112222' });
  assert.deepEqual([h.filaEspera(3).ANTICIPO, h.filaEspera(3)['FECHA ANTICIPO']], ['', '']);
});

test('por reagendar: si el evento cambió en la hoja no se mueve nada; la pestaña debe tener sus encabezados', () => {
  const h = crearHoja({ eventos: BASE() });
  const ev = h.llamar('obtenerDatos').eventos.find((e) => e.nombre === 'Cliente Dos');
  assert.throws(() => h.llamar('servidor', 'porReagendar', { fila: ev.fila, huella: 'otra' }), /cambió en la hoja/);
  assert.equal(h.espera(), null);
  assert.equal(h.tabla.range.endRowIndex, 18);
  assert.throws(() => h.llamar('servidor', 'porReagendar', {}), /No llegó el evento/);
  const h2 = crearHoja({ eventos: BASE(), espera: [] });
  h2.espera().filas[0][2] = 'CLIENTE';
  const ev2 = h2.llamar('obtenerDatos').eventos.find((e) => e.nombre === 'Cliente Dos');
  assert.throws(() => h2.llamar('servidor', 'porReagendar', { fila: ev2.fila, huella: ev2.huella }), /la fila 1 debe decir: ESTADO, DESDE, NOMBRE, TELEFONO, ANTICIPO/);
  assert.throws(() => h2.llamar('servidor', 'agregarEspera', { nombre: 'Ana', telefono: '4775551234' }), /la fila 1 debe decir/);
  assert.equal(h2.tabla.range.endRowIndex, 18, 'no salió de la agenda');
  assert.equal(h2.llamar('obtenerDatos').espera, null, 'la agenda abre igual');
});

test('por reagendar: si no se puede quitar de la agenda, se borra lo anotado (no queda en los dos lados)', () => {
  const h = crearHoja({ eventos: BASE(), espera: [] });
  const ev = h.llamar('obtenerDatos').eventos.find((e) => e.nombre === 'Cliente Dos');
  const original = h.contexto.quitarDeTabla_;
  h.contexto.quitarDeTabla_ = () => { throw new Error('falla de prueba'); };
  assert.throws(() => h.llamar('servidor', 'porReagendar', { fila: ev.fila, huella: ev.huella }), /falla de prueba/);
  h.contexto.quitarDeTabla_ = original;
  assert.equal(h.llamar('servidor', 'espera').lista.length, 0);
  assert.equal(h.tabla.range.endRowIndex, 18);
});

test('por reagendar: cancelar definitivo (con qué pasó con el apartado) y regresar a espera', () => {
  const h = crearHoja({ eventos: BASE(), espera: [
    { ESTADO: 'EN ESPERA', DESDE: HOY - 40, NOMBRE: 'Cliente Viejo', TELEFONO: 4770009999, ANTICIPO: 800, 'FECHA ANTICIPO': HOY - 60, NOTA: 'Vieja' },
    { ESTADO: 'EN ESPERA', DESDE: HOY - 3, NOMBRE: 'Sin Anticipo', TELEFONO: 3311112222 },
  ] });
  const d = h.llamar('obtenerDatos');
  assert.deepEqual(d.espera, { n: 2, viejos: 1, anticipos: 800 }, 'uno lleva 30 días o más');
  const l = h.llamar('servidor', 'espera').lista;
  const viejo = l[0];
  assert.throws(() => h.llamar('servidor', 'estadoEspera', { fila: viejo.fila, huella: viejo.huella, estado: 'CANCELADO' }), /si el apartado se devolvió o se quedó/);
  assert.throws(() => h.llamar('servidor', 'estadoEspera', { fila: viejo.fila, huella: 'x', estado: 'CANCELADO', anticipo: 'DEVUELTO' }), /cambió en la lista/);
  assert.throws(() => h.llamar('servidor', 'estadoEspera', { fila: viejo.fila, huella: viejo.huella, estado: 'PERDIDO' }), /Estado no válido/);
  let r = h.llamar('servidor', 'estadoEspera', { fila: viejo.fila, huella: viejo.huella, estado: 'CANCELADO', anticipo: 'se quedó' });
  assert.equal(r.mensaje, 'Cancelado: Cliente Viejo (apartado se quedó).');
  assert.deepEqual(h.filaEspera(2), {
    ESTADO: 'CANCELADO', DESDE: HOY - 40, NOMBRE: 'Cliente Viejo', TELEFONO: 4770009999, ANTICIPO: 800, 'FECHA ANTICIPO': HOY - 60,
    NOTA: 'Vieja', 'ANTICIPO FINAL': 'SE QUEDÓ', CIERRE: HOY,
  });
  assert.deepEqual(r.datos.espera, { n: 1, viejos: 0, anticipos: 0 }, 'los cancelados ya no cuentan');
  // Sin apartado no se pregunta
  const sin = r.lista[1];
  r = h.llamar('servidor', 'estadoEspera', { fila: sin.fila, huella: sin.huella, estado: 'CANCELADO' });
  assert.equal(r.mensaje, 'Cancelado: Sin Anticipo.');
  // Regresar a espera (por si se canceló por error)
  const cancelado = r.lista[0];
  r = h.llamar('servidor', 'estadoEspera', { fila: cancelado.fila, huella: cancelado.huella, estado: 'EN ESPERA' });
  assert.equal(r.mensaje, 'Cliente Viejo regresó a la lista de espera.');
  assert.deepEqual([h.filaEspera(2).ESTADO, h.filaEspera(2)['ANTICIPO FINAL'], h.filaEspera(2).CIERRE, h.filaEspera(2).DESDE], ['EN ESPERA', '', '', HOY - 40]);
});

test('por reagendar: REAGENDAR lo agenda y lo quita de la lista', () => {
  const h = crearHoja({ eventos: BASE() });
  pasarAEspera(h, 'Cliente Dos', 'Quieren febrero');
  pasarAEspera(h, 'Cliente Hoy');
  const l = h.llamar('servidor', 'espera').lista;
  const x = l.find((f) => f.nombre === 'Cliente Dos');
  // Con sus datos fijos (nombre, teléfono, apartado) y lo demás nuevo
  const campos = nuevo({ nombre: x.nombre, telefono: String(x.telefono), anticipo: String(x.anticipo), fecha: iso(40), dj: 'DJ TRES' }).campos;
  // Si la lista cambió, no se agenda nada
  assert.throws(() => h.llamar('guardarEvento', { campos, reagendar: { fila: x.fila, huella: 'vieja' } }), /cambió en la lista POR REAGENDAR/);
  assert.equal(h.llamar('obtenerDatos').eventos.filter((ev) => ev.nombre === 'Cliente Dos').length, 0);
  const r = h.llamar('guardarEvento', { campos, reagendar: { fila: x.fila, huella: x.huella } });
  assert.equal(r.ok, true);
  assert.equal(r.aviso, '');
  const nuevoEv = r.datos.eventos.find((ev) => ev.nombre === 'Cliente Dos');
  assert.deepEqual([nuevoEv.fecha, nuevoEv.dj, nuevoEv.anticipo, nuevoEv.telefono], [HOY + 40, 'DJ TRES', 500, x.telefono]);
  assert.equal(h.registro.borradasEspera, 1);
  const quedan = h.llamar('servidor', 'espera').lista;
  assert.deepEqual(quedan.map((f) => [f.fila, f.nombre]), [[2, 'Cliente Hoy']], 'el de abajo subió');
  assert.equal(r.datos.espera.n, 1);
});

/* ---------- FINALIZADOS: horas extra (lista 1 a 5 de la hoja) ---------- */

test('horas extra: escribe solo esa celda, de la lista de la hoja; vacío las quita', () => {
  const h = crearHoja({ eventos: BASE() }); // fila 14: hace 3 días
  const ev = h.llamar('obtenerDatos').eventos.find((e) => e.fila === 14);
  const antes = h.fila(14);
  const esc0 = h.registro.escrituras;
  let r = h.llamar('servidor', 'horasExtra', { fila: ev.fila, huella: ev.huella, horas: '2' });
  assert.equal(r.ok, true);
  assert.equal(h.fila(14)['Horas Extra'], 2);
  assert.deepEqual({ ...h.fila(14), 'Horas Extra': '' }, { ...antes, 'Horas Extra': '' }, 'lo demás no cambia');
  assert.equal(h.registro.escrituras - esc0, 1, 'una sola celda');
  assert.equal(r.huella, ev.huella, 'la huella no cambia (se puede seguir editando)');
  assert.equal(r.datos.eventos.find((e) => e.fila === 14).horasExtra, 2);
  assert.match(r.mensaje, /^\+2 horas extra/);
  r = h.llamar('servidor', 'horasExtra', { fila: ev.fila, huella: ev.huella, horas: 5 });
  assert.equal(h.fila(14)['Horas Extra'], 5);
  assert.throws(() => h.llamar('servidor', 'horasExtra', { fila: ev.fila, huella: ev.huella, horas: '6' }), /elige de la lista \(1, 2, 3, 4, 5\)/);
  assert.throws(() => h.llamar('servidor', 'horasExtra', { fila: ev.fila, huella: 'otra', horas: '1' }), /cambió en la hoja/);
  assert.equal(h.fila(14)['Horas Extra'], 5, 'con error no cambia');
  r = h.llamar('servidor', 'horasExtra', { fila: ev.fila, huella: ev.huella, horas: '' });
  assert.equal(h.fila(14)['Horas Extra'], '');
  assert.match(r.mensaje, /^Sin horas extra/);
});
