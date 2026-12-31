// Pruebas de lectura y reglas con DATOS SINTÉTICOS (nombres y cifras inventados).
//   cd panel && npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { leerAgenda, leerDeuda, leerPrestamos, leerControl, estadoCelda } from '../js/parsers.js';
import { idxDesdeYMD, hoyCDMX, inferirFecha, ymdDesdeIdx, horaDesdeFraccion, leerEtiquetaMes } from '../js/fechas.js';
import { leerMontoTexto, dinero } from '../js/formato.js';
import { numeroCelda, textoBajoEncabezado, tablaPorEncabezados, letraColumna } from '../js/sheets.js';
import { planRenovacion, mesesParaPromedio, construirModelo, pagoInversorAnotado, urgenciaEvento, mensajeDeuda, minutosDeHora, numeroWhatsApp, nombreCategoria, inversionesActivas, eventoDelDj, creditosSinInteres, mensajeCobro, proyeccionCobros } from '../js/modelo.js';
import { fuentesDemo } from '../js/demo.js';
import { agendaDinero, fechasMensuales } from '../js/agenda.js';

const HOY = idxDesdeYMD(2026, 11, 7); // sábado

test('hoy se calcula en Ciudad de México, no en la zona del equipo', () => {
  // 05:30 UTC del 8 nov = 11:30 p.m. del 7 nov en CDMX
  assert.equal(hoyCDMX(new Date('2026-11-08T05:30:00Z')).d, 7);
  assert.equal(hoyCDMX(new Date('2026-11-08T06:30:00Z')).d, 8);
});

test('el año se infiere por cercanía y día de la semana', () => {
  const enero = inferirFecha(2, 1, idxDesdeYMD(2026, 12, 30));
  assert.deepEqual(ymdDesdeIdx(enero), { y: 2027, m: 1, d: 2 });
  const pasado = inferirFecha(30, 12, idxDesdeYMD(2027, 1, 3), { modo: 'pasado' });
  assert.equal(ymdDesdeIdx(pasado).y, 2026);
});

test('montos de los recordatorios con coma o punto de miles', () => {
  assert.equal(leerMontoTexto('$12.000'), 12000);
  assert.equal(leerMontoTexto('$2,900'), 2900);
  assert.equal(leerMontoTexto('$-7.494'), -7494);
  assert.equal(leerMontoTexto('sin monto'), null);
  assert.equal(dinero(4853.32), '$4,853.32');
});

test('recordatorio de eventos: días, ciudades, DJs y eventos sin DJ', () => {
  const texto = [
    '📅 *HOY SÁBADO 7 DE NOVIEMBRE*', '', '📌 4 EVENTOS',
    '🟣 GUADALAJARA: DJ UNO, DJ DOS (2)', '🟠 LEON: DJ TRES', '',
    '📅 *MAÑANA DOMINGO 8 DE NOVIEMBRE*', '', '📌 1 EVENTO', '🎧 Sin DJ asignado',
  ].join('\n');
  const a = leerAgenda(texto, HOY);
  assert.equal(a.estado, 'ok');
  assert.equal(a.dias.length, 2);
  assert.equal(a.dias[0].idx, HOY);
  assert.equal(a.dias[0].eventos, 4);
  assert.deepEqual(a.dias[0].ciudades[0].djs, [{ nombre: 'DJ UNO', eventos: 1 }, { nombre: 'DJ DOS', eventos: 2 }]);
  assert.equal(a.dias[0].eventosSinDj, 0);
  assert.equal(a.dias[1].eventosSinDj, 1);
  assert.equal(leerAgenda('😴 No hay eventos en los próximos días', HOY).estado, 'sin-eventos');
  assert.equal(leerAgenda('#REF!', HOY).estado, 'error');
  assert.equal(leerAgenda('', HOY).estado, 'vacia');
});

test('recordatorio de deuda: personas, fechas y total', () => {
  const texto = '💸 RECORDATORIO DE DEUDA\n\n🎧 DJ UNO | 📌 2 eventos | 💰 $3,100\n📅 30 octubre - viernes\n📅 31 octubre - sábado\n\n💰 TOTAL DE DEUDA: $3,100';
  const d = leerDeuda(texto, HOY);
  assert.equal(d.personas[0].eventos, 2);
  assert.equal(d.personas[0].monto, 3100);
  assert.deepEqual(d.personas[0].fechas.map((f) => ymdDesdeIdx(f.idx)), [{ y: 2026, m: 10, d: 30 }, { y: 2026, m: 10, d: 31 }]);
  assert.equal(d.cuadraTotal, true);
  assert.equal(leerDeuda('✅ SIN DEUDAS', HOY).estado, 'sin-deudas');
});

test('recordatorio de 5 días: COBRAR, PAGAR en USDT y capital por liquidar', () => {
  const texto = [
    '🟨 *RECORDATORIO 5 DÍAS*', '', '📅 *HOY SÁBADO 07 DE NOVIEMBRE*', '🟢 COBRAR | PERSONA A | $12.000',
    '', '📅 *EN 3 DÍAS MARTES 10 DE NOVIEMBRE*', '🟣 PAGAR | PERSONA B | $900 MXN (50 USDT)',
    '', '💰 *CAPITAL POR LIQUIDAR*', '', '🔴 *PERSONA C*', '💵 Capital: $50.000', '⏳ Faltan 3 días | 📅 10-nov',
  ].join('\n');
  const p = leerPrestamos(texto, HOY);
  assert.equal(p.dias[0].movimientos[0].accion, 'COBRAR');
  assert.equal(p.dias[0].movimientos[0].monto, 12000);
  assert.equal(p.dias[1].desfase, 3);
  assert.equal(p.dias[1].movimientos[0].usdt, 50);
  assert.equal(p.dias[1].movimientos[0].monto, 900);
  assert.equal(p.liquidaciones[0].capital, 50000);
  assert.equal(p.liquidaciones[0].idx, idxDesdeYMD(2026, 11, 10));
  assert.equal(leerPrestamos('', HOY).estado, 'sin-recordatorios');
});

test('controles de captura', () => {
  assert.deepEqual(leerControl('HAY 2 BUSCAR ❌'), { estado: 'falla', texto: 'HAY 2 BUSCAR ❌', cantidad: 2 });
  assert.equal(leerControl('EN ORDEN ✅').estado, 'ok');
  assert.equal(leerControl('texto cualquiera'), null);
  assert.equal(estadoCelda('Loading...'), 'cargando');
});

test('una celda vacía o con error nunca se vuelve cero', () => {
  assert.deepEqual(numeroCelda(''), { valor: null, estado: 'vacia' });
  assert.equal(numeroCelda('#N/A').estado, 'error');
  assert.equal(numeroCelda('abc').estado, 'texto');
  assert.deepEqual(numeroCelda(0), { valor: 0, estado: 'ok' });
});

test('busca textos y columnas por encabezado, sin depender de la posición', () => {
  const rejilla = [[], ['', 'RECORDATORIOS'], ['', ''], ['', 'texto del recordatorio']];
  assert.deepEqual(textoBajoEncabezado(rejilla, 'Recordatorios', { col: 0, fila: 1 }), { encontrado: true, texto: 'texto del recordatorio', a1: 'B4' });
  const tabla = tablaPorEncabezados([['DJ', 'FECHA', 'DJ '], ['A', 1, 100]], 0, { nombre: ['DJ', 1], pago: ['DJ', 2] }, { col: 0, fila: 12 });
  assert.deepEqual(tabla.registros, [{ fila: 13, nombre: 'A', pago: 100 }]);
  assert.equal(letraColumna(27), 'AB');
  assert.equal(horaDesdeFraccion(0.8333333), '8:00 p.m.');
  assert.deepEqual(leerEtiquetaMes('NOVIEMBRE 2026'), { y: 2026, m: 11 });
});

test('modelo con datos de ejemplo: pendientes únicos y separados de los eventos', () => {
  const hoy = { y: 2026, m: 11, d: 7, idx: HOY };
  const m = construirModelo(fuentesDemo(hoy), hoy);
  const ids = m.pendientes.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  // Hoy: DJ ALFA, DJ BETA (2 eventos = 1 pendiente), DJ GAMA, DJ DELTA y 1 evento sin DJ.
  assert.equal(m.eventos.hoy, 6);
  assert.equal(m.pendientes.filter((p) => p.tipo === 'agenda' && p.fechaIdx === HOY).length, 5);
  assert.equal(m.conteo.vencido, 0);
  assert.equal(m.conteo['sin-fecha'], 3); // deudas sin fecha límite (DJ SOL: realizado y sin fila en PAGOS DJ)
  assert.equal(m.nayarsound.deuda.total, 7600);
  assert.equal(m.nayarsound.deuda.cruce.coincide, true);
  // USDT convertido con la tasa del archivo (18) y totales separados
  assert.equal(m.prestamos.totales.pagarMXN, 3000 + 900);
  assert.equal(m.prestamos.totales.pagarUSDT, 50);
  assert.equal(m.prestamos.totales.cobrarMXN, 2500 + 1000);
  // Finanzas: mes actual y categorías que cuadran con la hoja
  assert.equal(m.mesActual.etiqueta, 'NOVIEMBRE 2026');
  assert.ok(m.finanzas.meses.every((x) => x.gastosCuadran !== false));
  // La hora de inicio la revisa tu equipo: ya no genera bandera.
  const gama = m.pendientes.find((p) => p.titulo === 'DJ GAMA' && p.tipo === 'agenda');
  assert.deepEqual(gama.banderas.map((b) => b.id), []);
  // Avisos de captura: solo «buscar» (y los que no se ocultan), con sus eventos en orden de fecha.
  const etiquetas = m.nayarsound.controles.map((c) => c.etiqueta);
  assert.ok(!etiquetas.some((e) => /sin DJ|Orden de fechas|hora de inicio/.test(e)));
  const buscar = m.nayarsound.controles.find((c) => /buscar/.test(c.etiqueta));
  assert.deepEqual(buscar.eventos.map((e) => e.ciudad), ['GUADALAJARA', 'TEPIC']);
  assert.ok(buscar.eventos[0].idx < buscar.eventos[1].idx);
});

test('hoy siguen los eventos que ya terminaron o están en curso (para anotar su pago)', () => {
  const hoy = { y: 2026, m: 11, d: 7, idx: HOY, minuto: 22 * 60 + 30 }; // 10:30 p.m.
  const m = construirModelo(fuentesDemo(hoy), hoy);
  const deHoy = m.pendientes.filter((p) => p.tipo === 'agenda' && p.fechaIdx === HOY);
  // DJ BETA de 6 a 10 p.m. ya terminó y su evento de 10 p.m. está en curso: se quedan los dos.
  assert.deepEqual(deHoy.map((p) => p.titulo).sort(), ['DJ ALFA', 'DJ BETA', 'DJ DELTA', 'DJ GAMA']);
  const beta = deHoy.find((p) => p.titulo === 'DJ BETA');
  assert.equal(beta.eventos, 2);
  assert.equal(beta.registros.filter((r) => r.terminado).length, 1);
  assert.equal(beta.registros.filter((r) => r.enCurso).length, 1);
  assert.equal(beta.enCurso, true);
  // Se siguen contando como realizados (el sin DJ de 5 a 10 p.m. sí sale de pendientes: no hay a quién anotarle).
  assert.equal(m.nayarsound.agenda.dias.find((d) => d.idx === HOY).realizados, 2);
  // Sin TOT.HORAS no se sabe cuándo termina: sigue pendiente (DJ GAMA).
  // Sin hora actual (pruebas antiguas) no se quita nada por horario.
  const sinHora = construirModelo(fuentesDemo(hoy), { ...hoy, minuto: undefined });
  assert.equal(sinHora.pendientes.filter((p) => p.tipo === 'agenda' && p.fechaIdx === HOY).length, 5);
  assert.equal(typeof hoyCDMX().minuto, 'number');
  assert.equal(minutosDeHora(14 / 24), 840);
  assert.equal(minutosDeHora('16:30'), 990);
  assert.equal(minutosDeHora('6:00 p.m.'), 1080);
  assert.equal(minutosDeHora('12:15 a.m.'), 15);
  assert.equal(minutosDeHora('sin hora'), null);
});

test('AMAL AGENDA: si renombran REALIZADO o GAS A COBRAR, el horario se sigue leyendo y se avisa', () => {
  const hoy = { y: 2026, m: 11, d: 7, idx: HOY };
  const fuentes = fuentesDemo(hoy);
  const filas = fuentes.agenda.rangos.agenda;
  const enc = filas.find((f) => (f ?? []).includes('INICIO DEL EVENTO'));
  enc[enc.indexOf('REALIZADO')] = 'LONGITUD';
  if (enc.includes('GAS A COBRAR')) enc[enc.indexOf('GAS A COBRAR')] = 'LATITUD';
  const m = construirModelo(fuentes, hoy);
  const registros = m.pendientes.filter((p) => p.tipo === 'agenda').flatMap((p) => p.registros ?? []);
  assert.ok(registros.length > 0);
  assert.ok(registros.some((r) => r.hora), 'los eventos conservan su hora');
  assert.ok(m.nayarsound.avisos.some((a) => /faltan las columnas: .*REALIZADO/.test(a.texto)));
  // La alerta «Sin gas a cobrar» se quitó a petición (DEL-17): no aparece aunque falte el gas.
  assert.ok(!registros.some((r) => (r.banderas ?? []).some((b) => b.id === 'sin-gas' || /gas a cobrar/i.test(b.texto))));
});

test('teléfonos de DJs desde AMAL AGENDA › DATA', () => {
  const hoy = { y: 2026, m: 11, d: 7, idx: HOY };
  const m = construirModelo(fuentesDemo(hoy), hoy);
  assert.equal(m.nayarsound.telefonos.estado, 'ok');
  assert.equal(m.nayarsound.telefonos.mapa.get('DJ ALFA').numero, '523312345678');
  assert.equal(m.nayarsound.telefonos.mapa.get('DJ GAMA').numero, null);
  assert.equal(numeroWhatsApp('+52 33 1750 4081'), '523317504081');
  assert.equal(numeroWhatsApp('#ERROR!'), null);
  const f = fuentesDemo(hoy);
  f.agenda.rangos.djs = [['', 'CIUDAD', 'NOMBRE', 'COORDENADAS', 'SONIDO'], ['', 'GDL', 'X', '1,2', 'M']];
  assert.equal(construirModelo(f, hoy).nayarsound.telefonos.estado, 'sin-columna');
});

test('finanzas por año: suma ANALISIS BALANCE GENERAL y gastos por AUX', () => {
  const hoy = { y: 2026, m: 11, d: 7, idx: HOY };
  const f = fuentesDemo(hoy);
  // Formatos reales de la hoja: texto con $ y comas, « $ -   » (cero), números sueltos, mes en minúsculas.
  f.gastos.rangos.analisis = [
    ['', 'GANANCIA MES NAYARSOUND', '', '', 'GANANCIA MES OTROS'], [], [],
    ['', 'MES', 'GAN', '', 'MES', 'GAN'],
    ['', ' JUNIO 2025 ', ' $ 18,696.68 ', '', 'febrero 2026', 17000],
    ['', 'ENERO 2026', ' $ -   ', '', 'agosto 2026', '1500'],
    ['', 'SEPTIEMBRE 2026', '-755.54', '', '', ''],
    ['', 'ENERO 2027', '', '', '', ''],
  ];
  const m = construirModelo(f, hoy);
  const [a25, a26] = m.finanzas.anios;
  assert.deepEqual(m.finanzas.anios.map((a) => a.y), [2025, 2026]); // 2027 sin importes: no aparece
  assert.equal(a25.ganancia.valor, 18696.68);
  assert.equal(a26.negocios.find((n) => n.nombre === 'NAYARSOUND').valor, -755.54);
  assert.equal(a26.negocios.find((n) => n.nombre === 'OTROS').valor, 18500);
  assert.equal(a26.sobrante.valor, Math.round((a26.ganancia.valor - a26.gastos.valor) * 100) / 100);
  assert.ok(a25.gastos.valor > 0 && a25.categorias.length === 3);
  // Con los datos de ejemplo completos, el año cuadra con el resumen anual de la hoja.
  const demo = construirModelo(fuentesDemo(hoy), hoy).finanzas.anios.find((a) => a.y === 2026);
  assert.equal(demo.cuadraHoja, true);
});

test('categorías repetidas se juntan', () => {
  assert.equal(nombreCategoria('hormiga'), 'HORMIGA');
  assert.equal(nombreCategoria(' Hormiga '), 'HORMIGA');
  assert.equal(nombreCategoria('CASETAS'), 'AUTOPISTA');
  assert.equal(nombreCategoria('Stream y cine'), 'STREAMING');
  assert.equal(nombreCategoria('WIFI'), 'INTERNET CASA');
  assert.equal(nombreCategoria('SUPERMERCADO'), 'DESPENSA');
  assert.equal(nombreCategoria(''), 'Sin motivo');
  const hoy = { y: 2026, m: 11, d: 7, idx: HOY };
  const f = fuentesDemo(hoy);
  const etq = 'ENERO 2026';
  f.gastos.rangos.gastos.push([900, '', 100, 'hormiga', 'YO', etq, ''], [901, '', 50, 'HORMIGA', 'YO', etq, ''], [902, '', 30, 'CASETAS', 'YO', etq, ''], [903, '', 20, 'AUTOPISTA', 'YO', etq, '']);
  const enero = construirModelo(f, hoy).finanzas.meses.find((x) => x.etiqueta === etq);
  assert.equal(enero.categorias.filter((c) => c.nombre === 'HORMIGA').length, 1);
  assert.equal(enero.categorias.find((c) => c.nombre === 'HORMIGA').total, 150);
  assert.equal(enero.categorias.find((c) => c.nombre === 'AUTOPISTA').total, 50);
  assert.ok(!enero.categorias.some((c) => c.nombre === 'CASETAS'));
});

test('inversiones activas: pago del mes y alerta de liquidación (como REGISTRO DE INVERSORES)', () => {
  const hoy = idxDesdeYMD(2026, 11, 9);
  const ser = (y, m, d) => idxDesdeYMD(y, m, d) + 25569;
  const enc = ['OP.', 'PAGO MENSUAL', 'FECHA INICIO', 'NOMBRE', 'DIVISA', 'CANTIDAD', 'EQUIVALENCIA', 'INT/MES', 'FECHA COMPROMISO', 'DIA FIN/ACT',
    'ESTADO', 'INTERES RESTANTE', 'PAGO MES', 'INT. GEN. DIA.', 'INT. TOTAL', 'TOT. DIAS ', 'TOT. MESES', 'FECHA DINAMICA', 'AUXILIAR', '', '', 'FECHA ', 'CANTIDAD', 'INVERTIDO', 'DIVISA', 'NOMBRE', 'AUXILIAR'];
  const inv = (op, ini, nombre, div, cant, tasa, comp, estado, pago) => [op, 'SI', ini, nombre, div, cant, '', tasa, comp, '', estado, 0, pago, '', '', '', '', '', ''];
  const filas = [enc,
    inv(61, ser(2026, 6, 15), 'JOSE BARBOSA', 'MXN', 50000, 0.03, ser(2027, 2, 15), 'ACTIVO', 1500),
    inv(66, ser(2026, 7, 28), 'OSCAR ARTEAGA', 'USDT', 2900, 0.03, ser(2027, 1, 28), 'ACTIVO', 87),
    inv(71, ser(2026, 10, 10), 'OSCAR ARTEAGA', 'MXN', 148000, 0.04, ser(2027, 2, 6), 'ACTIVO', 5920),
    inv(72, ser(2026, 11, 2), 'BBVA', 'MXN', 112000, 0, ser(2028, 11, 2), 'ACTIVO', 0),
    inv(73, ser(2026, 11, 5), 'LAUTARO MASSARI', 'USDT', 3553, 0.03, ser(2026, 11, 30), 'ACTIVO', 106.59),
    inv(70, ser(2026, 10, 5), 'LAUTARO MASSARI', 'USDT', 5392, 0.03, ser(2026, 11, 3), 'LIQUIDADO', 161.76),
    inv(80, ser(2026, 8, 1), 'ATRASADO', 'MXN', 10000, 0.05, ser(2026, 11, 1), 'ACTIVO', 500),
  ];
  const pago = (op, fecha, monto, div, aux) => ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', op, fecha, monto, '', div, '', aux];
  filas.push(
    pago(61, ser(2026, 7, 15), 1500, 'MXN', 'JULIO 2026'), pago(61, ser(2026, 8, 14), 1500, 'MXN', 'AGOSTO 2026'),
    pago(61, ser(2026, 9, 15), 1500, 'MXN', 'SEPTIEMBRE 2026'), pago(61, ser(2026, 10, 15), 1500, 'MXN', 'OCTUBRE 2026'),
    pago(66, ser(2026, 8, 30), 87, 'USDT', 'AGOSTO 2026'), pago(66, ser(2026, 9, 28), 87, 'USDT', 'SEPTIEMBRE 2026'), pago(66, '4-nov', 87, 'USDT', 'NOVIEMBRE 2026'),
    pago(80, ser(2026, 9, 1), 500, 'MXN', 'SEPTIEMBRE 2026'),
  );
  const r = inversionesActivas({ rangos: { inversores: filas } }, hoy);
  const de = (op) => r.find((x) => x.op === op);
  assert.equal(r.length, 6); // el LIQUIDADO no cuenta
  assert.deepEqual([de(61).pago.estado, de(61).pago.idx, de(61).pago.monto, de(61).pago.moneda], ['pendiente', idxDesdeYMD(2026, 11, 15), 1500, 'MXN']);
  assert.deepEqual([de(66).pago.estado, de(66).pago.idx, de(66).pago.moneda], ['pendiente', idxDesdeYMD(2026, 11, 28), 'USDT']);
  assert.equal(de(71).pago.estado, 'pendiente');
  assert.equal(de(72).pago.estado, 'sin-interes');
  assert.deepEqual([de(73).pago.estado, de(73).pago.idx], ['sin-pago', idxDesdeYMD(2026, 12, 5)]);
  assert.equal(de(80).pago.estado, 'atrasado');
  assert.equal(de(73).alertaLiquidar, true);
  assert.equal(de(73).diasLiquidar, 21);
  assert.equal(de(80).diasLiquidar, -8);
  assert.equal(de(61).alertaLiquidar, false);
  assert.equal(de(66).capitalMXN, 2900 * 18);
  // Si ya se registró el pago de este mes, se muestra pagado con su fecha, importe y moneda.
  filas.push(pago(61, ser(2026, 11, 8), 1500, 'MXN', 'NOVIEMBRE 2026'));
  const p61 = inversionesActivas({ rangos: { inversores: filas } }, hoy).find((x) => x.op === 61).pago;
  assert.deepEqual([p61.estado, p61.idx, p61.monto, p61.moneda], ['pagado', idxDesdeYMD(2026, 11, 8), 1500, 'MXN']);
});

test('hábitos: racha, días del mes y total', async () => {
  const { HB, leerHabitos, estadisticas } = await import('../js/habitos.js');
  const ser = (d) => idxDesdeYMD(2026, 11, d) + 25569;
  Object.assign(HB, leerHabitos([['FECHA', 'IR AL GYM', 'CAMINAR 30 MINUTOS'],
    [ser(3), 'SI', ''], [ser(4), 'SI', 'SI'], [ser(5), 'SI', 'SI'], [ser(6), '', 'SI'], [ser(8), 'SI', 'SI'], [ser(9), 'si', 'SI']]));
  const hoy = idxDesdeYMD(2026, 11, 10);
  const gym = estadisticas(1, hoy);
  assert.deepEqual([gym.hoy, gym.racha, gym.mes, gym.total, gym.mejor], [false, 2, 5, 5, 3]); // racha hasta ayer (8 y 9)
  const caminar = estadisticas(2, hoy);
  assert.deepEqual([caminar.racha, caminar.mes, caminar.mejor], [2, 5, 3]);
  assert.equal(gym.semana.length, 7);
});

test('AGENDA Y VENTAS con la columna ESTADO en lugar de PAGADO', () => {
  const hoy = { y: 2026, m: 11, d: 7, idx: HOY };
  const f = fuentesDemo(hoy);
  const enc = f.nayarsound.rangos.ventas.findIndex((r) => r.includes('PAGADO'));
  f.nayarsound.rangos.ventas[enc] = f.nayarsound.rangos.ventas[enc].map((v) => (v === 'PAGADO' ? 'ESTADO' : v));
  const m = construirModelo(f, hoy);
  assert.ok(m.nayarsound.operacion.actual.eventos > 0);
  const deuda = m.pendientes.find((p) => p.tipo === 'deuda');
  assert.ok(deuda.registros.length > 0);
});

test('mensaje de pagos pendientes con la fórmula de AGENDA Y VENTAS!I3', () => {
  const sabado = idxDesdeYMD(2026, 11, 7) + 25569;
  const jueves = idxDesdeYMD(2026, 11, 5) + 25569;
  const texto = mensajeDeuda('DJ PRUEBA', [
    { fecha: sabado, dia: 'sábado', horas: 6, total: 3500, anticipo: 100, gas: 200, pagoDj: 1500, entregar: 2100 },
    { fecha: jueves, dia: 'jueves', horas: '', total: 2000, anticipo: 0, gas: '', pagoDj: '', entregar: 900 },
  ]);
  assert.equal(texto, [
    '*PAGOS PENDIENTES - DJ PRUEBA*', '',
    '🎵 *07-nov (sábado, 6h)*', '💵 $3,600', '➖ DJ: $1,500', '✅ Enviar: *$2,100*', '',
    '🎵 *05-NOV (JUEVES)*', '⚠️ *NO HAY REGISTRO DE PAGO DEL DJ*', '',
    '━━━━━━━━━━━━━━', '💰 *TOTAL A ENVIAR: $2,100*',
  ].join('\n'));
});

test('vista previa de «Enviar» con la fórmula de AGENDA Y VENTAS', async () => {
  const { entregarCon } = await import('../js/modelo.js');
  const nov = idxDesdeYMD(2026, 11, 7) + 25569;
  const base = { realizado: 'SI', fecha: nov, total: 3500, anticipo: 100, gas: 200 };
  assert.equal(entregarCon({ ...base, sonido: 'OSVALDO' }, 1500), 2100); // 3500 − 100 − 1500 + 200
  assert.equal(entregarCon({ ...base, sonido: 'OSVALDO', fecha: idxDesdeYMD(2026, 1, 10) + 25569 }, 1500), 1900);
  assert.equal(entregarCon({ ...base, sonido: 'JORGE' }, 1000), 3500 - 100 - 1000 - 1250); // socio: (3500 − 1000) / 2
  assert.equal(entregarCon({ ...base, sonido: 'OSVALDO', realizado: 'NO' }, 1500), null);
});

test('Deuda: avisa si el DJ está en evento o tiene evento hoy (esperar para cobrar)', () => {
  const ev = [
    { dj: ' GAMMA ', idx: 100, inicioMin: 1200, finMin: 1500, rango: '8:00 pm a 1:00 am', realizado: '' },
    { dj: 'EDGAR', idx: 99, inicioMin: 1260, finMin: 1560, rango: '9:00 pm a 2:00 am', realizado: '' },
    { dj: 'LEE', idx: 100, inicioMin: 720, finMin: 1020, rango: '12:00 pm a 5:00 pm', realizado: 'SI' },
  ];
  assert.equal(eventoDelDj('GAMMA', ev, 100, 960).estado, 'hoy');
  assert.equal(eventoDelDj('GAMMA', ev, 100, 1260).estado, 'en-curso');
  assert.equal(eventoDelDj('EDGAR', ev, 100, 60).estado, 'en-curso'); // empezó ayer, pasa de medianoche
  assert.equal(eventoDelDj('EDGAR', ev, 100, 180), null);
  assert.equal(eventoDelDj('LEE', ev, 100, 1080), null); // ya terminó y está registrado
  assert.equal(eventoDelDj('LEE', ev.map((e) => ({ ...e, realizado: '' })), 100, 1080).estado, 'termino');
  assert.equal(eventoDelDj('AARON', ev, 100, 960), null);
});

test('Préstamos: «no ha pagado interés» por crédito: debe al menos medio mes ya vencido (sin contar lo generado desde su último vencimiento), sin J J H F', () => {
  const hoy = idxDesdeYMD(2026, 11, 18);
  const s = (y, m, d) => idxDesdeYMD(y, m, d) + 25569;
  const reg = [
    { op: 193, fila: 201, nombre: 'MIGUEL ZARATE', estado: 'ACTIVO', fechaInicio: s(2026, 10, 13), intRestante: 1200, pagoMes: 1000 },
    { op: 197, fila: 205, nombre: 'MIGUEL ZARATE', estado: 'ACTIVO', fechaInicio: s(2026, 10, 24), intRestante: 891, pagoMes: 1069.3 },
    // Su día (25) no ha llegado este mes, pero debe el vencimiento del 25-oct (900 − 400 generado desde entonces = 500).
    { op: 150, fila: 158, nombre: 'ANA', estado: 'ACTIVO', fechaInicio: s(2026, 9, 25), intRestante: 900, pagoMes: 500 },
    // Hoy es su día, pero debe el vencimiento del 18-oct (900 − 517 = 383 ≥ medio mes).
    { op: 151, fila: 159, nombre: 'PEPE', estado: 'ACTIVO', fechaInicio: s(2026, 9, 18), intRestante: 900, pagoMes: 500 },
    // Al corriente: solo trae lo generado desde su último vencimiento (13-nov, 5 días ≈ 83).
    { op: 154, fila: 162, nombre: 'RITA', estado: 'ACTIVO', fechaInicio: s(2026, 9, 13), intRestante: 90, pagoMes: 500 },
    { op: 152, fila: 160, nombre: 'LUIS', estado: 'LIQUIDADO', fechaInicio: s(2026, 9, 1), intRestante: 900, pagoMes: 500 },
    { op: 153, fila: 161, nombre: 'SEBAS', estado: 'ACTIVO', fechaInicio: '7 jul', intRestante: 900, pagoMes: 500 }, // fecha como texto
    { op: 10, fila: 18, nombre: ' J J H F ', estado: 'ACTIVO', fechaInicio: s(2025, 1, 2), intRestante: 250000, pagoMes: 61000 },
  ];
  const r = creditosSinInteres(reg, hoy);
  assert.deepEqual(r.map((x) => x.op).sort((a, b) => a - b), [150, 151, 153, 193]);
  // Atraso desde el último vencimiento: Miguel (13-nov) lleva 5 días; Ana (25-oct) 24.
  assert.equal(r.find((x) => x.op === 193).atraso, 5);
  assert.equal(r.find((x) => x.op === 150).atraso, 24);
  // Inicio día 24 y hoy día 2 de diciembre: debe el del 24-nov y sí aparece (antes no salía hasta el 25).
  const dic2 = idxDesdeYMD(2026, 12, 2);
  const miguel = creditosSinInteres([{ op: 197, nombre: 'MIGUEL ZARATE', estado: 'ACTIVO', fechaInicio: s(2026, 10, 24), intRestante: 1354, pagoMes: 1069.3 }], dic2);
  assert.equal(miguel.length, 1);
  assert.equal(miguel[0].atraso, 8);
});

test('Préstamos: mensaje de cobro para el cliente con monto, fecha y datos del crédito', () => {
  const h = idxDesdeYMD(2026, 11, 19);
  const msg = mensajeCobro('CESAR ROMERO', h, h, { montoMXN: 1129, credito: { capital: 11285, intMes: 0.1, divisa: 'MXN' } });
  assert.equal(msg, '*RECORDATORIO DE PAGO - CESAR ROMERO*\n\n📅 Jueves, 19 de noviembre (hoy)\n💰 Monto a pagar: *$1,129*\n\n🧾 Préstamo: $11,285\n📈 Interés mensual: 10%');
  assert.match(mensajeCobro('PQ', h + 1, h, { montoMXN: 267 }), /\(mañana\)\n💰 Monto a pagar: \*\$267\*$/);
});

test('Inversores: «no les he pagado interés» con la misma lógica (INTERES RESTANTE > PAGO MES, ya pasó su día)', () => {
  const hoy = idxDesdeYMD(2026, 11, 21);
  const inv = [
    { op: 61, nombre: 'JOSE BARBOSA', estado: 'ACTIVO', divisa: 'MXN', fechaInicio: '15 jun', interesRestante: 1900, pagoMes: 1500 },
    { op: 66, nombre: 'OSCAR ARTEAGA', estado: 'ACTIVO', divisa: 'USDT', fechaInicio: '28 jul', interesRestante: 72.5, pagoMes: 87 },
    { op: 69, nombre: 'SINDICATO', estado: 'ACTIVO', divisa: 'MXN', fechaInicio: '30 sep', interesRestante: 0, pagoMes: 0 },
    { op: 71, nombre: 'OSCAR ARTEAGA', estado: 'ACTIVO', divisa: 'MXN', fechaInicio: '10 oct', interesRestante: 8090.67, pagoMes: 5920 },
    { op: 65, nombre: 'LAUTARO MASSARI', estado: 'LIQUIDADO', divisa: 'USDT', fechaInicio: '24 jul', interesRestante: 206.5, pagoMes: 105 },
  ];
  const r = creditosSinInteres(inv, hoy);
  assert.deepEqual(r.map((x) => [x.op, x.divisa]), [[71, 'MXN'], [61, 'MXN']]);
});

test('Agenda de dinero: cobros, pagos y créditos por fecha, con lo atrasado hoy y semanas pesadas', () => {
  const hoy = idxDesdeYMD(2026, 11, 21); // sábado
  assert.deepEqual(fechasMensuales(13, hoy, hoy + 29), [idxDesdeYMD(2026, 12, 13)]);
  assert.deepEqual(fechasMensuales(31, hoy, hoy + 29), [idxDesdeYMD(2026, 11, 30)]); // último día del mes
  const propio = { titulo: 'Préstamo BBVA', resumen: () => ({ nPagos: 48, pagos: [
    { n: 1, vence: hoy - 3, monto: 1582.92, cubierto: 1582.92, estado: 'pagado' },
    { n: 2, vence: idxDesdeYMD(2026, 12, 1), monto: 3479.21, cubierto: 0, estado: 'en-curso' },
    { n: 3, vence: idxDesdeYMD(2026, 12, 16), monto: 3479.21, cubierto: 0, estado: 'pendiente' },
    { n: 4, vence: idxDesdeYMD(2027, 1, 1), monto: 3479.21, cubierto: 0, estado: 'pendiente' },
  ] }) };
  const ag = agendaDinero({
    clientes: [{ nombre: 'PQ', op: 196, pagoMes: 267.32, divisa: 'MXN', dia: 18, inicioIdx: idxDesdeYMD(2026, 10, 18) }],
    inversiones: [
      { nombre: 'JOSE BARBOSA', op: 61, pagoMes: 1500, divisa: 'MXN', inicioIdx: idxDesdeYMD(2026, 6, 15), pago: { estado: 'atrasado', idx: idxDesdeYMD(2026, 11, 15) } },
      { nombre: 'OSCAR ARTEAGA', op: 66, pagoMes: 87, divisa: 'USDT', inicioIdx: idxDesdeYMD(2026, 7, 28), pago: { estado: 'pendiente', idx: idxDesdeYMD(2026, 11, 28) } },
    ],
    propios: [propio],
  }, hoy, 30);
  const r = ag.items.map((i) => `${ymdDesdeIdx(i.idx).m}/${ymdDesdeIdx(i.idx).d} ${i.tipo} ${i.nombre} ${Math.round(i.montoMXN)}${i.vencido ? ' vencido' : ''}`);
  assert.deepEqual(r, [
    '11/21 pagar JOSE BARBOSA 1500 vencido',
    '11/28 pagar OSCAR ARTEAGA 1566',
    '12/1 pagar BBVA 3479',
    '12/15 pagar JOSE BARBOSA 1500',
    '12/16 pagar BBVA 3479',
    '12/18 cobrar PQ 267',
  ]);
  assert.equal(Math.round(ag.sale), Math.round(1500 + 87 * 18 + 3479.21 * 2 + 1500));
  assert.ok(ag.semanas.every((s) => s.pesada === s.sale > s.entra));
});

test('Por cobrar: estima con el pago promedio de cada DJ y resta el anticipo', () => {
  const hoy = idxDesdeYMD(2026, 11, 27);
  const s = (idx) => idx + 25569;
  const ev = (dj, idx, total, anticipo, gas, pago, realizado, sonido = 'OSVALDO', ciudad = 'GUADALAJARA') =>
    ({ dj, ciudad, sonido, fecha: s(idx), idx, total, anticipo, gas, pagoDj: pago, realizado });
  const regs = [
    ev('GAMMA', hoy - 10, 3000, 100, 0, 1300, 'SI'), ev('GAMMA', hoy - 20, 3000, 100, 0, 1500, 'SI'), // promedio 1400
    ev('JORGE', hoy - 5, 2500, 100, 0, 600, 'SI', 'JORGE', 'TEPIC'),
    ev('GAMMA', idxDesdeYMD(2026, 12, 5), 3500, 200, 100, '', 'NO'),            // 3500 − 200 − 1400 + 100 = 2000
    ev('JORGE', idxDesdeYMD(2026, 12, 6), 2500, 100, 0, '', 'NO', 'JORGE', 'TEPIC'), // 2500 − 100 − 600 − 950 = 850
    ev('BUSCAR', idxDesdeYMD(2026, 12, 19), 3500, 100, 0, '', 'NO'),           // ciudad GDL: 1400 → 3500 − 100 − 1400 = 2000
    ev('GAMMA', idxDesdeYMD(2027, 1, 9), 3000, 0, 0, '', 'NO'),                // 3000 − 1400 = 1600
  ];
  const [dic, ene] = proyeccionCobros(regs, hoy);
  assert.equal(dic.m, 12); assert.equal(ene.m, 1); assert.equal(ene.y, 2027);
  assert.equal(dic.djs.find((g) => g.dj === 'GAMMA').estimado, 2000);
  assert.equal(dic.djs.find((g) => g.dj === 'JORGE').estimado, 850);
  assert.equal(dic.estimado, 2850);
  assert.equal(dic.estimadoSinDj, 2000);
  assert.equal(dic.anticipo, 400);
  assert.equal(ene.estimado, 1600);
});

test('Restante del mes: eventos por realizar de este mes con total + gasolina − anticipo − DJ promedio', () => {
  const hoy = idxDesdeYMD(2026, 12, 21);
  const ev = (dj, idx, total, anticipo, gas, pago, realizado) =>
    ({ dj, ciudad: 'GUADALAJARA', sonido: 'OSVALDO', fecha: idx + 25569, idx, total, anticipo, gas, pagoDj: pago, realizado });
  const regs = [
    ev('LEE', idxDesdeYMD(2026, 12, 5), 3000, 0, 200, 1600, 'SI'),            // realizado: no entra
    ev('LEE', idxDesdeYMD(2026, 12, 26), 3200, 500, 200, '', 'NO'),           // 3200 + 200 − 500 − 1600 = 1300
    ev('', idxDesdeYMD(2026, 12, 31), 2000, 0, 0, '', 'NO'),                  // sin DJ: ciudad 1600 → 400
    ev('LEE', idxDesdeYMD(2027, 1, 3), 9000, 0, 0, '', 'NO'),                 // enero: no entra
  ];
  const [dic] = proyeccionCobros(regs, hoy, 0, 0);
  assert.equal(dic.m, 12); assert.equal(dic.eventos, 2);
  assert.equal(dic.estimado, 1300); assert.equal(dic.estimadoSinDj, 400);
});

test('Créditos: el SALDO PENDIENTE del banco (capital) manda en el reparto capital / interés', async () => {
  const { crearPrestamo } = await import('../js/sindicato.js');
  const hoyIdx = idxDesdeYMD(2026, 12, 3);
  const P = crearPrestamo({ clave: 'x', pestana: 'X', gid: null, titulo: 'Préstamo X', demo: () => ({
    datos: { MONTO: 110600, 'SALDO PENDIENTE': 109048.98, 'FECHA SALDO': '2026-12-03', 'TOTAL A PAGAR': 165105.79, QUINCENAS: 48, 'TASA ANUAL': 0.3516 },
    abonos: [{ fila: 2, idx: idxDesdeYMD(2026, 11, 20), monto: 1582.92 }, { fila: 3, idx: idxDesdeYMD(2026, 11, 30), monto: 3479.21 }],
    vencimientos: [],
  }) });
  P.usarDemo(hoyIdx);
  const r = P.resumen(hoyIdx);
  assert.equal(r.segunBanco, true);
  assert.ok(Math.abs(r.capitalPendiente - 109048.98) < 0.01);
  assert.ok(Math.abs(r.capitalPagado - 1551.02) < 0.01);
  assert.ok(Math.abs(r.interesPagado - 3511.11) < 0.01);
  // Un saldo mayor al MONTO (incluye intereses) no se toma como capital.
  P.S.datos['SALDO PENDIENTE'] = 112411.05;
  assert.equal(P.resumen(hoyIdx).segunBanco, false);
});

test('Crédito nuevo: INTERES DIARIO = interés total ÷ días del crédito (no ÷ 30)', async () => {
  const { FORMULAS_CREDITO } = await import('../js/sindicato.js');
  const f = FORMULAS_CREDITO.interesDiario;
  assert.match(f, /^=LET\(/);
  assert.match(f, /VLOOKUP\("INTERES TOTAL"/);
  assert.match(f, /FECHA CONTRATACION/);
  assert.match(f, /FECHA VENCIMIENTO/);
  assert.match(f, /it\/dias\)$/);
  assert.doesNotMatch(f, /\/30\b/);
  assert.equal((f.match(/\(/g) || []).length, (f.match(/\)/g) || []).length);
});

test('Liquidar préstamo: DIA FINAL deja el interés generado igual a lo pagado', async () => {
  const { diaFinalLiquidacion } = await import('../js/modelo.js');
  // Op. 199 DANIEL ROMERO: inicio 3-nov-2026, $70,000 al 8%, pagó $5,600 → 30 días → DIA FINAL 2-dic.
  const ini = idxDesdeYMD(2026, 11, 3);
  const r = diaFinalLiquidacion({ inicioIdx: ini, capital: 70000, tasa: 0.08, pagado: 5600, hoyIdx: idxDesdeYMD(2026, 12, 4) });
  assert.equal(r.dias, 30);
  assert.deepEqual(ymdDesdeIdx(r.idx), { y: 2026, m: 12, d: 2 });
  assert.ok(Math.abs(r.interes - 5600) < 0.01);
  // Sin pagos: hoy, con el interés pendiente que queda.
  const s = diaFinalLiquidacion({ inicioIdx: ini, capital: 70000, tasa: 0.08, pagado: 0, hoyIdx: idxDesdeYMD(2026, 12, 4) });
  assert.deepEqual(ymdDesdeIdx(s.idx), { y: 2026, m: 12, d: 4 });
  assert.equal(s.dias, 32);
});

test('Evento pagado por transferencia: queda a favor del DJ y el total se compensa', async () => {
  const { cobradoDelEvento } = await import('../js/modelo.js');
  const viernes = idxDesdeYMD(2026, 12, 4) + 25569;
  const sabado = idxDesdeYMD(2026, 12, 5) + 25569;
  const transf = { fecha: viernes, dia: 'viernes', horas: 7, sonido: 'OSVALDO', total: 4400, anticipo: 0, gas: 0, pagoDj: 2000, realizado: 'SI' };
  assert.equal(cobradoDelEvento(transf), 4400);
  const texto = mensajeDeuda('JOSE', [
    { ...transf, transferencia: true, entregar: 2400 - cobradoDelEvento(transf) },
    { fecha: sabado, dia: 'sábado', horas: 5, sonido: 'OSVALDO', total: 3300, anticipo: 0, gas: 0, pagoDj: 1400, entregar: 1900 },
  ]);
  assert.equal(texto, [
    '*PAGOS PENDIENTES - JOSE*', '',
    '🎵 *04-dic (viernes, 7h)*', '🏦 Pagado por transferencia: $4,400', '➖ DJ: $2,000', '↩️ Osvaldo le debe a JOSE: *$2,000*', '',
    '🎵 *05-dic (sábado, 5h)*', '💵 $3,300', '➖ DJ: $1,400', '✅ Enviar: *$1,900*', '',
    '━━━━━━━━━━━━━━', '💰 *Te debo $100*',
  ].join('\n'));
});

test('«Hoy» incluye los eventos de hoy y de mañana; el recordatorio se lee de AMAL AGENDA', () => {
  assert.equal(urgenciaEvento(HOY, HOY), 'hoy');
  assert.equal(urgenciaEvento(HOY + 1, HOY), 'hoy');
  assert.equal(urgenciaEvento(HOY + 2, HOY), 'proximo');
  assert.equal(urgenciaEvento(null, HOY), 'sin-fecha');
  const hoy = { y: 2026, m: 11, d: 7, idx: HOY };
  const f = fuentesDemo(hoy);
  // El DASHBOARD de NAYARSOUND ya no trae RECORDATORIOS: se mueve a AMAL AGENDA (L1 encabezado, L2 texto).
  const dash = f.nayarsound.rangos.dashboard;
  const fila = dash.findIndex((r) => r.includes('RECORDATORIOS'));
  const col = dash[fila].indexOf('RECORDATORIOS');
  const texto = dash[fila + 1][col];
  f.nayarsound.rangos.dashboard = dash.map((r, i) => (i === fila || i === fila + 1 ? [] : r));
  const fila1 = Array(23).fill(''); fila1[11] = 'RECORDATORIOS';
  const fila2 = Array(23).fill(''); fila2[11] = texto;
  f.agenda.rangos.recordatorio = [fila1, fila2];
  const m = construirModelo(f, hoy);
  assert.equal(m.nayarsound.agenda.estado, construirModelo(fuentesDemo(hoy), hoy).nayarsound.agenda.estado);
  const agenda = m.pendientes.filter((p) => p.tipo === 'agenda');
  assert.ok(agenda.some((p) => p.fechaIdx === HOY + 1));
  for (const p of agenda) assert.equal(p.urgencia, p.fechaIdx <= HOY + 1 ? 'hoy' : 'proximo');
});

test('ENTREGAR negativo sin transferencia (anticipo = total): «Osvaldo le debe», nunca «Enviar $-X»', () => {
  // AGENDA Y VENTAS: JORGE, 11-dic, total 4,000, anticipo 4,000, DJ 600 → ENTREGAR −2,300.
  const viernes = idxDesdeYMD(2026, 12, 11) + 25569;
  const sabado = idxDesdeYMD(2026, 12, 12) + 25569;
  const texto = mensajeDeuda('JORGE', [
    { fecha: viernes, dia: 'viernes', horas: 5, sonido: 'JORGE', total: 4000, anticipo: 4000, gas: 0, pagoDj: 600, entregar: -2300 },
    { fecha: sabado, dia: 'sábado', horas: 5, sonido: 'JORGE', total: 3000, anticipo: 0, gas: 0, pagoDj: 600, entregar: 1200 },
  ]);
  assert.ok(!texto.includes('$-'));
  assert.equal(texto, [
    '*PAGOS PENDIENTES - JORGE*', '',
    '🎵 *11-dic (viernes, 5h)*', '💵 $0', '➖ DJ: $600', '➖ Tu ganancia (50%): $1,700', '↩️ Osvaldo le debe a JORGE: *$2,300*', '',
    '🎵 *12-dic (sábado, 5h)*', '💵 $3,000', '➖ DJ: $600', '➖ Tu ganancia (50%): $1,200', '✅ Enviar: *$1,200*', '',
    '━━━━━━━━━━━━━━', '💰 *Te debo $1,100*',
  ].join('\n'));
});

test('Evento regalado (PAGOS DJ!C = REGALO): Osvaldo paga el 100% del DJ, sin ganancia del socio', () => {
  // JORGE 11-dic: total 0, anticipo 0, DJ 2,000. La hoja da ENTREGAR −1,000 (reparte −2,000 al 50%); regalado = −2,000.
  const viernes = idxDesdeYMD(2026, 12, 11) + 25569;
  const texto = mensajeDeuda('JORGE', [
    { fecha: viernes, dia: 'viernes', horas: 5, sonido: 'JORGE', total: 0, anticipo: 0, gas: 0, pagoDj: 2000, entregar: -2000, regalo: true },
  ]);
  assert.equal(texto, [
    '*PAGOS PENDIENTES - JORGE*', '',
    '🎵 *11-dic (viernes, 5h)*', '🎁 Evento regalado', '➖ DJ: $2,000', '↩️ Osvaldo le debe a JORGE: *$2,000*', '',
    '━━━━━━━━━━━━━━', '💰 *Te debo $2,000*',
  ].join('\n'));
  // En el modelo: el deudor con REGALO toma enviar = −PAGO DJ y no cuenta en «FALTAN N DE PAGAR».
  const hoy = { y: 2026, m: 11, d: 7, idx: HOY };
  const f = fuentesDemo(hoy);
  const pagos = f.nayarsound.rangos.pagosDj;
  const ventas = f.nayarsound.rangos.ventas;
  const alfa = ventas.find((r) => r[3] === 'DJ ALFA' && r[18] === 'DEUDOR');
  const filaPago = pagos.find((r) => r[0] === alfa[22]);
  filaPago[2] = 'REGALO';
  const m = construirModelo(f, hoy);
  const base = construirModelo(fuentesDemo(hoy), hoy);
  assert.equal(m.nayarsound.deuda.total, base.nayarsound.deuda.total - alfa[14] - alfa[11]);
  assert.equal(m.nayarsound.deuda.cruce.eventos, base.nayarsound.deuda.cruce.eventos - 1);
});

test('Pago a inversor ya anotado en el registro (U:W): no aparece en pendientes aunque el DASHBOARD lo liste', () => {
  const hoy = { y: 2026, m: 11, d: 7, idx: HOY };
  const antes = construirModelo(fuentesDemo(hoy), hoy);
  const esUno = (p) => p.tipo === 'pagar' && p.titulo === 'INVERSOR DEMO UNO';
  assert.equal(antes.pendientes.filter(esUno).length, 1);
  // JOSE BARBOSA op. 61: «61 · 15 dic · $1,500» ya en el registro; el DASHBOARD lo seguía listando.
  const f = fuentesDemo(hoy);
  const filaLibre = f.prestamos.rangos.inversores[3];
  while (filaLibre.length < 20) filaLibre.push('');
  filaLibre.push(1, HOY + 25569, 3000, 100000, 'MXN', 'INVERSOR DEMO UNO', 'NOVIEMBRE 2026');
  const m = construirModelo(f, hoy);
  assert.equal(m.pendientes.filter(esUno).length, 0);
  assert.equal(m.prestamos.pagadosOcultos?.[0]?.op, 1);
  // Un pago del mes anterior (más de 20 días antes del vencimiento) no lo oculta.
  assert.equal(pagoInversorAnotado([{ op: 61, historial: [{ idx: HOY - 28, monto: 1500 }] }], 61, HOY, HOY), null);
  assert.ok(pagoInversorAnotado([{ op: 61, historial: [{ idx: HOY, monto: 1500 }] }], 61, HOY, HOY));
});

test('Evento con FACTURA = SI: el DJ cobra el IVA (16% del total) y lo envía; no es ganancia', async () => {
  const { ivaDelEvento, entregarCon, cobradoDelEvento } = await import('../js/modelo.js');
  // DAVID 14-dic (op. 858): total $2,500 sin IVA, anticipo $100, DJ $1,500. Cliente pagó $2,900; el DJ cobró $2,800.
  const lunes = idxDesdeYMD(2026, 12, 14) + 25569;
  const r = { fecha: lunes, dia: 'lunes', horas: 4, sonido: 'OSVALDO', total: 2500, anticipo: 100, gas: '', pagoDj: 1500, realizado: 'SI', factura: 'SI' };
  assert.equal(ivaDelEvento(r), 400);
  assert.equal(cobradoDelEvento(r), 2800);
  assert.equal(entregarCon(r, 1500), 1300); // igual que AGENDA Y VENTAS!O con X = SI
  assert.equal(entregarCon({ ...r, factura: '' }, 1500), 900); // sin factura, como antes
  assert.equal(ivaDelEvento({ ...r, factura: 'NO' }), 0);
  const texto = mensajeDeuda('DAVID', [{ ...r, entregar: 1300 }]);
  assert.equal(texto, [
    '*PAGOS PENDIENTES - DAVID*', '',
    '🎵 *14-DIC (LUNES, 4H)*', '💵 $2,800 (INCLUYE IVA $400)', '➖ DJ: $1,500', '✅ ENVIAR: *$1,300*', '',
    '━━━━━━━━━━━━━━', '💰 *TOTAL A ENVIAR: $1,300*',
  ].join('\n'));
  // Sonido de socio: la ganancia del socio no incluye el IVA.
  const socio = { ...r, sonido: 'JORGE', pagoDj: 600 };
  assert.equal(entregarCon(socio, 600), 2500 - 100 - 600 - (2500 - 600) / 2 + 400);
});

test('Pago automático del DJ LEE: 50% del TOTAL EVENTO, solo en eventos de hoy o pasados sin pago', async () => {
  const { pagoDjAutomatico, pagosDjAutomaticos } = await import('../js/modelo.js');
  const hoy = idxDesdeYMD(2026, 12, 19);
  assert.deepEqual(pagoDjAutomatico({ dj: ' LEE ', total: 3480, gas: 200 }), { valor: 1840, porcentaje: 50, texto: '50% de total + gasolina' }); // base = total + gasolina
  assert.equal(pagoDjAutomatico({ dj: 'LEE', total: 3480, gas: '' }).valor, 1740); // sin gasolina capturada
  assert.equal(pagoDjAutomatico({ dj: 'LEE', total: 3000, factura: 'SI', gas: 0 }).valor, 1500); // el IVA no entra
  assert.equal(pagoDjAutomatico({ dj: 'LEE', total: 3499 }).valor, 1750);
  assert.equal(pagoDjAutomatico({ dj: 'MOCTEZUMA', total: 3000 }), null); // otros DJs: a mano
  assert.equal(pagoDjAutomatico({ dj: 'LEE', total: 0 }), null); // sin total no se inventa
  assert.equal(pagoDjAutomatico({ dj: 'LEE', total: '' }), null);
  const ev = (llave, idx, extra = {}) => ({ llave, idx, dj: ' LEE ', total: 3000, pagoDj: '', pagado: 'DEUDOR', ...extra });
  const ventas = [
    ev('18DIC26-2413', hoy - 1),                       // sin fila en PAGOS DJ → sí
    ev('19DIC26-0001', hoy),                           // hoy, fila con B vacío → sí
    ev('20DIC26-0002', hoy + 1),                       // futuro → no
    ev('16DIC26-1266', hoy - 3, { pagoDj: 1500 }),     // ya tiene pago → no
    ev('15DIC26-0773', hoy - 4, { pagado: 'PAGADO' }), // ya pagado → no
    ev('14DIC26-0003', hoy - 5),                       // llave repetida en PAGOS DJ → no
    ev('', hoy - 2),                                   // sin llave → no
    ev('01SEP26-0004', hoy - 100),                     // más de 60 días → no
    { ...ev('17DIC26-0005', hoy - 2), dj: 'GAMMA' },   // otro DJ → no
  ];
  const pagos = [
    { llave: '19DIC26-0001', pagoDj: '', pagado: 'NO' },
    { llave: '14DIC26-0003', pagoDj: '', pagado: 'NO' }, { llave: '14DIC26-0003', pagoDj: '', pagado: 'NO' },
  ];
  const lista = pagosDjAutomaticos(ventas, pagos, hoy);
  assert.deepEqual(lista.map((a) => [a.llave, a.valor]), [['18DIC26-2413', 1500], ['19DIC26-0001', 1500]]);
  // Fila con PAGADO = SI pero sin monto: no se toca.
  assert.equal(pagosDjAutomaticos([ev('19DIC26-0001', hoy)], [{ llave: '19DIC26-0001', pagoDj: '', pagado: 'SI' }], hoy).length, 0);
});

test('Pago automático del DJ RAY: menos de $3,000 → 50% de total + gasolina; desde $3,000, a mano', async () => {
  const { pagoDjAutomatico } = await import('../js/modelo.js');
  // 18-dic (op. 868): total 2,500 + gasolina 200 = 2,700 → Ray 1,350.
  assert.deepEqual(pagoDjAutomatico({ dj: 'RAY', total: 2500, gas: 200 }), { valor: 1350, porcentaje: 50, texto: '50% de total + gasolina' });
  assert.equal(pagoDjAutomatico({ dj: ' RAY ', total: 2500, gas: '' }).valor, 1250);
  assert.equal(pagoDjAutomatico({ dj: 'RAY', total: 2800, gas: 200 }), null); // 2,800 + 200 = 3,000: a mano
  assert.equal(pagoDjAutomatico({ dj: 'RAY', total: 2700, gas: 200 }).valor, 1450); // 2,900 < 3,000
  assert.equal(pagoDjAutomatico({ dj: 'RAY', total: 3500, gas: 0 }), null);
});

test('La gasolina se lee aunque la columna se llame GASOLINA (antes GAS A COBRAR)', () => {
  const filas = [['OP', 'TOTAL EVENTO', 'GASOLINA'], [1, 2500, 200]];
  const { registros, faltan } = tablaPorEncabezados(filas, 0, { op: 'OP', total: 'TOTAL EVENTO', gas: 'GAS A COBRAR|GASOLINA' }, { fila: 1, col: 1 });
  assert.equal(registros[0].gas, 200);
  assert.deepEqual(faltan, []);
  const viejo = tablaPorEncabezados([['GAS A COBRAR'], [150]], 0, { gas: 'GAS A COBRAR|GASOLINA' }, { fila: 1, col: 1 });
  assert.equal(viejo.registros[0].gas, 150);
  assert.deepEqual(tablaPorEncabezados([['X'], [1]], 0, { gas: 'GAS A COBRAR|GASOLINA' }, { fila: 1, col: 1 }).faltan, ['GAS A COBRAR']);
});

test('Pagos fijos: renta (día 3), internet (15) y celular (28) avisan si pasó su día y no están anotados', async () => {
  const { pagosFijosPendientes } = await import('../js/modelo.js');
  const dia = (d) => ({ y: 2026, m: 12, d, idx: idxDesdeYMD(2026, 12, d) });
  const serialDe = (d) => idxDesdeYMD(2026, 12, d) + 25569;
  const g = (motivo, d, extra = {}) => ({ fecha: serialDe(d), cantidad: 500, motivo, mes: 'DICIEMBRE 2026', ...extra });
  const nombres = (l) => l.map((p) => p.nombre);
  assert.deepEqual(pagosFijosPendientes([], dia(3)), []); // el día 3 aún está a tiempo
  assert.deepEqual(nombres(pagosFijosPendientes([], dia(4))), ['Renta de la casa']);
  assert.equal(pagosFijosPendientes([], dia(4))[0].diasTarde, 1);
  assert.deepEqual(nombres(pagosFijosPendientes([], dia(16))), ['Renta de la casa', 'Internet']);
  assert.deepEqual(nombres(pagosFijosPendientes([], dia(29))), ['Renta de la casa', 'Internet', 'Plan celular']);
  // Anotados (WIFI cuenta como INTERNET CASA; mayúsculas y espacios no importan)
  assert.deepEqual(pagosFijosPendientes([g('RENTA CASA', 21), g('wifi', 21), g(' plan celular ', 21)], dia(29)), []);
  // Un gasto del mes pasado no cuenta para este
  assert.deepEqual(nombres(pagosFijosPendientes([g('RENTA CASA', 1, { fecha: idxDesdeYMD(2026, 11, 2) + 25569, mes: 'NOVIEMBRE 2026' })], dia(5))), ['Renta de la casa']);
  // Cantidad con texto o en 0 no cuenta como pagado
  assert.deepEqual(nombres(pagosFijosPendientes([g('RENTA CASA', 2, { cantidad: 'pendiente' })], dia(5))), ['Renta de la casa']);
  // Sin datos de gastos no se inventa el aviso
  assert.deepEqual(pagosFijosPendientes(null, dia(29)), []);
});

test('Promedio mensual del año: año en curso ÷ mes actual; año pasado ÷ 12', () => {
  assert.equal(mesesParaPromedio(2026, { y: 2026, m: 8, d: 1 }), 8);
  assert.equal(mesesParaPromedio(2026, { y: 2026, m: 12, d: 21 }), 12);
  assert.equal(mesesParaPromedio(2025, { y: 2026, m: 3, d: 1 }), 12);
  assert.equal(mesesParaPromedio(2027, { y: 2026, m: 3, d: 1 }), null);
});

test('Renovación de préstamo: interés del mes primero, resto a capital, op. nueva (caso PQ op. 204)', () => {
  const ymd = (i) => { const x = ymdDesdeIdx(i); return `${x.y}-${x.m}-${x.d}`; };
  const base = { inicioIdx: idxDesdeYMD(2026, 11, 18), capital: 6050, tasa: 0.04, pagoMes: 242, hoyIdx: idxDesdeYMD(2026, 12, 28) };
  const p = planRenovacion({ ...base, abono: 900 });
  assert.equal(p.tipo, 'renovar'); assert.equal(p.interes, 242); assert.equal(p.aCapital, 658); assert.equal(p.nuevo, 5392);
  assert.equal(ymd(p.diaFinalIdx), '2026-12-17'); assert.equal(p.dias, 30);           // 30 días × 8.07 = 242 → INT RESTANTE 0
  assert.equal(ymd(p.nuevoInicioIdx), '2026-12-18'); assert.equal(ymd(p.compromisoIdx), '2027-1-18');
  // Solo el interés (o menos): pago normal, sin renovar.
  assert.equal(planRenovacion({ ...base, abono: 242 }).tipo, 'interes');
  // Ya pagó noviembre (op. de 2 meses): el interés de este pago es solo un mes.
  const dos = planRenovacion({ ...base, inicioIdx: idxDesdeYMD(2026, 10, 18), pagadoPrevio: 242, abono: 1242 });
  assert.equal(dos.meses, 1); assert.equal(dos.interes, 242); assert.equal(dos.nuevo, 5050); assert.equal(ymd(dos.nuevoInicioIdx), '2026-12-18');
  // Paga todo: se liquida sin op. nueva.
  const todo = planRenovacion({ ...base, abono: 6400 });
  assert.equal(todo.tipo, 'liquidado'); assert.equal(todo.deMas, 108);
});

test('Publicidad Tepic: reparto igual que GASTOS › % PUBLICIDAD TEPIC (26 oct – 26 nov 2026, $6,920)', async () => {
  const { repartoPublicidad, mensajePublicidad, periodosPublicidad } = await import('../js/modelo.js');
  const d = (m, dia) => idxDesdeYMD(2026, m, dia);
  const ev = (sonido, ciudad, dj, idx, total, ganancia, ganancia2, realizado = 'SI') => ({ sonido, ciudad, dj, idx, total, ganancia, ganancia2, realizado });
  const reg = [
    // Socios (venta = TOTAL EVENTO; peso = GANANCIA 2 × 2)
    ...[[10, 31, 2500, 950], [11, 7, 2500, 950], [11, 13, 1750, 450], [11, 14, 2500, 950], [11, 20, 2500, 950], [11, 21, 2500, 950]].map(([m, x, t, g2]) => ev(' JORGE ', ' TEPIC ', ' JORGE ', d(m, x), t, t - 600, g2)),
    ...[[10, 31, 2500, 950], [11, 7, 2500, 950], [11, 8, 2500, 950], [11, 13, 1750, 450], [11, 14, 2500, 950], [11, 21, 2500, 950]].map(([m, x, t, g2]) => ev(' PAUL ', ' TEPIC ', ' PAUL ', d(m, x), t, t - 600, g2)),
    // Otros DJs en Tepic (venta = GANANCIA; peso = GANANCIA 2): suman 9,700
    ...[900, 1300, 500, 900, 1300, 500, 1000, 1100, 1700, 500].map((g) => ev(' OSVALDO ', ' TEPIC ', ' CE ', d(11, 10), 2500, g, g)),
    // Fuera del periodo o del filtro: el 26-oct no entra (inicio exclusivo), Guadalajara no cuenta, no realizado no cuenta
    ev(' JORGE ', ' TEPIC ', ' JORGE ', d(10, 26), 9999, 9999, 9999),
    ev(' OSVALDO ', ' GUADALAJARA ', ' LEE ', d(11, 10), 3000, 1500, 1500),
    ev(' PAUL ', ' TEPIC ', ' PAUL ', d(11, 22), 2500, 1900, 950, 'NO'),
  ];
  const r = repartoPublicidad(reg, { inicioIdx: d(10, 26), finIdx: d(11, 26) }, 6920);
  assert.equal(r.JORGE.venta, 14250); assert.equal(r.PAUL.venta, 14250); assert.equal(r.OTROS.venta, 9700); assert.equal(r.ventas, 38200);
  assert.equal(Math.round(r.JORGE.publicidad), 2360); assert.equal(Math.round(r.JORGE.corresponde), 1180);
  assert.equal(Math.round(r.JORGE.publicidad + r.PAUL.publicidad + r.OTROS.publicidad), 6920);
  const msg = mensajePublicidad('JORGE', '26 oct 2026 – 26 nov 2026', r);
  assert.match(msg, /PERIODO:\* 26 OCT 2026 – 26 NOV 2026/); assert.match(msg, /TOTAL DE VENTAS:\* \$38,200/); assert.match(msg, /TE CORRESPONDE \(50%\):\* \$1,180$/);
  // Sin total: cifras de venta sí, publicidad null (sin inventar)
  assert.equal(repartoPublicidad(reg, { inicioIdx: d(10, 26), finIdx: d(11, 26) }, null).JORGE.publicidad, null);
  const p = periodosPublicidad(idxDesdeYMD(2026, 12, 28));
  assert.equal(p[0].etiqueta, '26 dic 2026 – 26 ene 2027'); assert.equal(p[1].etiqueta, '26 nov 2026 – 26 dic 2026'); assert.equal(p.at(-1).etiqueta, '26 sep 2025 – 26 oct 2025');
});

test('Pago Amal: reparto por número de eventos del mes según SONIDO DE (noviembre 2026, $3,000)', async () => {
  const { repartoAmal, mensajeAmal, mesesAmal } = await import('../js/modelo.js');
  const d = idxDesdeYMD(2026, 11, 10);
  const reg = [
    ...Array.from({ length: 84 }, () => ({ sonido: ' OSVALDO ', idx: d, realizado: 'SI' })),
    ...Array.from({ length: 7 }, () => ({ sonido: ' JORGE ', idx: d, realizado: 'NO' })),
    ...Array.from({ length: 7 }, () => ({ sonido: ' PAUL ', idx: d, realizado: 'SI' })),
    { sonido: ' OSVALDO ', idx: idxDesdeYMD(2026, 12, 1), realizado: 'SI' },
  ];
  const r = repartoAmal(reg, { y: 2026, m: 11 }, 3000);
  assert.equal(r.eventos, 98);
  assert.equal(Math.round(r.OSVALDO.pago), 2571); assert.equal(Math.round(r.JORGE.pago), 214); assert.equal(Math.round(r.JORGE.mitad), 107); assert.equal(Math.round(r.PAUL.pago), 214);
  const msg = mensajeAmal({ y: 2026, m: 11 }, r);
  assert.match(msg, /^📅 \*RESUMEN DE ATENCION AL CLIENTE — NOVIEMBRE 2026\*/); assert.match(msg, /Pago total: \$2,571/); assert.match(msg, /Pago\/2: \$107$/);
  assert.equal(repartoAmal(reg, { y: 2026, m: 11 }, null).OSVALDO.pago, null);
  assert.deepEqual(mesesAmal(reg, { y: 2026, m: 12 }).map((x) => `${x.y}-${x.m}`), ['2026-12', '2026-11']);
});

test('Publicidad Tepic → GASTOS: Jorge y Paul con su publicidad completa, Osvaldo el restante (26 nov–26 dic, $6,518)', async () => {
  const { filasGastoPublicidad, ubicarEnGastos } = await import('../js/modelo.js');
  const rep = { total: 6518, JORGE: { publicidad: 3496.2 }, PAUL: { publicidad: 2063.6 }, OTROS: { publicidad: 958.2 } };
  const fin = idxDesdeYMD(2026, 12, 26);
  const filas = filasGastoPublicidad(rep, fin);
  assert.deepEqual(filas, [
    [46382, 'JORGE', 'TEPIC', 'PUBLICIDAD', 'ADS', 3496.2],
    [46382, 'PAUL', 'TEPIC', 'PUBLICIDAD', 'ADS', 2063.6],
    [46382, 'OSVALDO', 'TEPIC', 'PUBLICIDAD', 'ADS', 958.2],
  ]);
  assert.equal(filasGastoPublicidad({ ...rep, total: null }, fin).length, 0);
  assert.deepEqual(filasGastoPublicidad({ total: 500, JORGE: { publicidad: 0 }, PAUL: { publicidad: 0 } }, fin).map((f) => f[1]), ['OSVALDO']);
  const enc = ['OP.', 'FECHA', 'DUEÑO', 'CIUDAD', 'TIPO', 'CONCEPTO', 'TOTAL', 'AUX'];
  const g = [enc, [1, 46356, 'OSVALDO', 'TEPIC', 'PUBLICIDAD', 'ADS', 6937, 'NOVIEMBRE 2026'], [2, 46356, 'PAUL', 'TEPIC', 'AT. CLIENTE', 'AT. CLIENTE', 1600, 'x'], [3, '', '', '', '', '', '', '']];
  assert.equal(ubicarEnGastos(g, filas), 13);
  assert.throws(() => ubicarEnGastos([...g.slice(0, 2), [2, 46382, 'JORGE', 'TEPIC', 'PUBLICIDAD', 'ADS', 1, 'x']], filas), /Ya hay publicidad de Tepic anotada/);
  assert.throws(() => ubicarEnGastos([['OP.', 'FECHA', 'CIUDAD', 'DUEÑO']], filas), /GASTOS cambió de columnas/);
});

test('mensaje de pagos pendientes: horas extra junto al día (Alberto 28-dic, 1 hora extra)', () => {
  const lunes = idxDesdeYMD(2026, 12, 28) + 25569;
  const martes = idxDesdeYMD(2026, 12, 29) + 25569;
  const texto = mensajeDeuda('ALBERTO', [
    { fecha: lunes, dia: 'lunes', horas: 6, extra: 1, total: 3500, anticipo: 1000, gas: 0, pagoDj: 1800, entregar: 700, sonido: 'OSVALDO' },
    { fecha: martes, dia: 'martes', horas: 5, extra: 2, total: 3000, anticipo: 100, gas: 0, pagoDj: 1500, entregar: 1400, sonido: 'OSVALDO' },
  ]);
  const lineas = texto.split('\n');
  assert.equal(lineas[2], '🎵 *28-DIC (LUNES, 6H)* 1HR EXTRA INCLUIDA');
  assert.equal(lineas[3], '💵 $2,500');
  assert.equal(lineas[5], '✅ ENVIAR: *$700*');
  assert.ok(texto.includes('🎵 *29-DIC (MARTES, 5H)* 2HRS EXTRA INCLUIDAS'));
  // Sin horas extra (vacío o 0), el renglón no cambia.
  assert.ok(mensajeDeuda('ALBERTO', [{ fecha: lunes, dia: 'lunes', horas: 6, extra: '', total: 3500, anticipo: 1000, pagoDj: 1800, entregar: 700 }]).includes('🎵 *28-DIC (LUNES, 6H)*\n'));
});
