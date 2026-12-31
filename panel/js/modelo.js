// Convierte lo leído de las hojas en lo que muestra el panel:
// pendientes, agenda, deudas, préstamos y finanzas del mes.
//
// Regla general: el panel muestra lo que tus DASHBOARD ya calculan
// (recordatorios y tabla mensual). Las tablas de registros solo se usan para
// añadir hora y enlace a la fila, nunca para cambiar una cifra.

import {
  normalizar, idxDesdeSerial, idxDesdeYMD, ymdDesdeIdx, inferirFecha, etiquetaMes, leerEtiquetaMes, horaDesdeFraccion, fechaLarga,
} from './fechas.js?v=202612311945';
import { leerAgenda, leerDeuda, leerPrestamos, leerControl } from './parsers.js?v=202612311945';
import {
  textoBajoEncabezado, tablaPorEncabezados, buscarFilaEncabezado, inicioRango, urlHoja,
  numeroCelda, letraColumna,
} from './sheets.js?v=202612311945';
import { ARCHIVOS, TIPO_CAMBIO_USDT, CATEGORIAS_IGUALES } from './fuentes.js?v=202612311945';
import { leerDashboardPrestamos } from './dashprestamos.js?v=202612311945';
import { modeloST } from './st.js?v=202612311945';
import { modeloOperacion } from './nsops.js?v=202612311945';
import { dinero } from './formato.js?v=202612311945';

export const URGENCIAS = ['vencido', 'hoy', 'proximo', 'sin-fecha', 'aviso'];
const RANGO_URGENCIA = Object.fromEntries(URGENCIAS.map((u, i) => [u, i]));

function vacio(v) {
  return v === undefined || v === null || String(v).trim() === '';
}

function hacerOrigen(fuente, rangoClave, pestana, a1) {
  const gid = fuente?.meta?.pestanas?.[pestana];
  return {
    archivo: fuente?.meta?.titulo || '',
    pestana,
    a1,
    url: fuente && !fuente.demo ? urlHoja(fuente.id, gid, a1) : null,
    rango: fuente ? ARCHIVOS[fuente.clave]?.rangos?.[rangoClave] : null,
  };
}

function urlFila(fuente, pestana, fila) {
  const gid = fuente?.meta?.pestanas?.[pestana];
  return fuente && !fuente.demo ? urlHoja(fuente.id, gid, `A${fila}:Z${fila}`) : null;
}

/** Eventos de la agenda: los de hoy y los de mañana van en «Hoy» (cómo se mueve la empresa). */
export function urgenciaEvento(fechaIdx, hoyIdx) {
  if (fechaIdx === null || fechaIdx === undefined) return 'sin-fecha';
  return fechaIdx <= hoyIdx + 1 ? 'hoy' : 'proximo';
}

function urgenciaPorFecha(fechaIdx, hoyIdx) {
  if (fechaIdx === null || fechaIdx === undefined) return 'sin-fecha';
  return fechaIdx <= hoyIdx ? 'hoy' : 'proximo';
}

// ---------------------------------------------------------------- NayarSound

const REGLAS_EVENTO = [
  { id: 'buscar', texto: 'DJ por buscar', prueba: (e) => e.realizado === 'NO' && normalizar(e.dj) === 'BUSCAR' },
  { id: 'sin-dj', texto: 'Sin DJ', prueba: (e) => e.realizado === 'NO' && vacio(e.dj) },
  { id: 'sin-total', texto: 'Sin total del evento', prueba: (e) => vacio(e.total) },
];

function filasAgenda(fuente) {
  const filas = fuente?.rangos?.agenda;
  if (!filas) return { eventos: null, controles: [], encabezado: -1 };
  const inicio = inicioRango(ARCHIVOS.agenda.rangos.agenda);
  // La fila de encabezados se reconoce por CIUDAD, DJ, FECHA e INICIO DEL EVENTO (no por
  // REALIZADO): si renombran otra columna, el horario se sigue leyendo y se avisa lo que falte.
  const encabezado = buscarFilaEncabezado(filas, ['CIUDAD', 'DJ', 'FECHA', 'INICIO DEL EVENTO']);
  if (encabezado < 0) return { eventos: null, controles: [], encabezado, error: 'No encontré los encabezados de AGENDA.' };
  const { registros, faltan } = tablaPorEncabezados(filas, encabezado, {
    ciudad: 'CIUDAD', dj: 'DJ', fecha: 'FECHA', tipo: 'TIPO EVENTO', inicio: 'INICIO DEL EVENTO',
    horas: 'TOT.HORAS', total: 'TOTAL EVENTO', gas: 'GAS A COBRAR|GASOLINA', realizado: 'REALIZADO', op: 'OP',
  }, inicio);
  const eventos = registros
    .map((r) => ({ ...r, fila: filaPorOp(r, 12), idx: idxDesdeSerial(r.fecha), realizado: normalizar(r.realizado) }))
    .filter((r) => r.idx !== null);
  for (const e of eventos) {
    // Hora de término: inicio + TOT.HORAS (puede pasar de medianoche).
    e.inicioMin = minutosDeHora(e.inicio);
    e.hora = e.inicioMin !== null ? horaDesdeFraccion(e.inicioMin / 1440) : null;
    const horas = typeof e.horas === 'number' ? e.horas : Number(String(e.horas ?? '').replace(',', '.').trim() || NaN);
    e.finMin = e.inicioMin !== null && Number.isFinite(horas) && horas > 0 ? e.inicioMin + Math.round(horas * 60) : null;
    e.horaFin = e.finMin !== null ? horaDesdeFraccion((e.finMin % 1440) / 1440) : null;
    e.rango = e.hora ? (e.horaFin ? `${e.hora} a ${e.horaFin}` : e.hora) : null;
    e.banderas = REGLAS_EVENTO.filter((r) => r.prueba(e)).map((r) => ({ id: r.id, texto: r.texto }));
  }
  // Celdas de control (filas 9 a 11 de AGENDA) con su encabezado de la fila 12.
  const controles = [];
  const nombres = filas[encabezado] ?? [];
  for (let f = 0; f < encabezado; f++) {
    (filas[f] ?? []).forEach((valor, c) => {
      const control = leerControl(valor);
      if (!control) return;
      controles.push({
        ...control,
        a1: `${letraColumna(inicio.col + c)}${inicio.fila + f}`,
        columna: String(nombres[c] ?? '').trim(),
      });
    });
  }
  return { eventos, controles, faltan, encabezado };
}

// ---------------------------------------------------------------- Teléfonos de DJs

const ENC_TELEFONO = ['TELEFONO', 'TELEFONOS', 'TEL', 'CELULAR', 'CEL', 'WHATSAPP', 'NUMERO', 'NUMERO DE TELEFONO'];

/** Número para WhatsApp: solo dígitos; 10 dígitos se toman como de México (52). */
export function numeroWhatsApp(texto) {
  const d = String(texto ?? '').replace(/\D/g, '');
  if (d.length === 10) return `52${d}`;
  if (d.length >= 11 && d.length <= 15) return d;
  return null;
}

/**
 * Teléfonos de AMAL AGENDA › DATA: busca la fila con «NOMBRE» y una columna
 * de teléfono («TELEFONO», «CELULAR», «WHATSAPP»…) y los empareja por fila.
 * Devuelve { estado: 'ok'|'sin-columna'|'sin-datos', mapa, origen }.
 */
export function telefonosDjs(fuente) {
  const filas = fuente?.rangos?.djs;
  const vacio = (estado) => ({ estado, mapa: new Map(), url: fuente && !fuente.demo ? urlHoja(fuente.id, fuente.meta?.pestanas?.DATA) : null });
  if (!filas) return vacio('sin-datos');
  const inicio = inicioRango(ARCHIVOS.agenda.rangos.djs);
  for (let f = 0; f < filas.length; f++) {
    const enc = (filas[f] ?? []).map(normalizar);
    const cNombre = enc.indexOf('NOMBRE');
    if (cNombre < 0) continue;
    const cTel = enc.findIndex((e) => ENC_TELEFONO.includes(e));
    if (cTel < 0) return { ...vacio('sin-columna'), columna: letraColumna(inicio.col + cNombre + 1) };
    const mapa = new Map();
    for (let k = f + 1; k < filas.length; k++) {
      const nombre = normalizar(filas[k]?.[cNombre]);
      if (!nombre) continue;
      const texto = String(filas[k]?.[cTel] ?? '').trim();
      mapa.set(nombre, { numero: numeroWhatsApp(texto), texto, a1: `${letraColumna(inicio.col + cTel)}${inicio.fila + k}` });
    }
    return { ...vacio('ok'), mapa };
  }
  return vacio('sin-columna');
}

/** Minutos desde medianoche de una hora de la hoja: fracción de día o texto («16:30», «6:00 p.m.»). */
export function minutosDeHora(valor) {
  if (typeof valor === 'number' && Number.isFinite(valor)) return Math.round((valor - Math.floor(valor)) * 1440) % 1440;
  const m = String(valor ?? '').trim().toLowerCase().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?\s*m?\.?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (m[3] === 'p' && h < 12) h += 12;
  if (m[3] === 'a' && h === 12) h = 0;
  return h < 24 && min < 60 ? h * 60 + min : null;
}

// La columna OP de tus hojas es el número de fila menos un desfase
// (AGENDA: ROW()-12; REGISTRO PRESTAMOS: ROW()-8). Si está, es la fila exacta.
function filaPorOp(registro, desfase) {
  return typeof registro.op === 'number' && Number.isInteger(registro.op) && registro.op > 0
    ? registro.op + desfase : registro.fila;
}

const ETIQUETA_BUSCAR = 'Eventos con DJ «buscar»';
const CONTROLES_OCULTOS = ['Eventos sin DJ', 'Orden de fechas en la agenda', 'Eventos sin hora de inicio'];

function etiquetaControl(c) {
  const col = normalizar(c.columna);
  const t = normalizar(c.texto);
  if (col === 'DJ' && t.includes('BUSCAR')) return ETIQUETA_BUSCAR;
  if (col === 'DJ' && t.includes('VACIO')) return 'Eventos sin DJ';
  if (col === 'FECHA') return 'Orden de fechas en la agenda';
  if (col === 'INICIO DEL EVENTO') return 'Eventos sin hora de inicio';
  if (col === 'TOTAL EVENTO') return 'Eventos sin total';
  if (col === 'GAS A COBRAR') return 'Guadalajara sin gas a cobrar';
  if (col === 'DJ' && t.includes('ERROR')) return 'Eventos realizados sin pago de DJ';
  return c.columna || 'Control';
}

/**
 * Texto con el mismo formato que «RECORDATORIO DE DEUDA» del DASHBOARD, armado
 * con los eventos que deben (PAGOS DJ con PAGADO vacío): así el resto del panel
 * (tarjeta, pendientes, mensaje) funciona igual.
 */
function textoDeudaDesde(eventos) {
  if (!eventos.length) return '💸 RECORDATORIO DE DEUDA\n\n✅ Sin deudas';
  const miles = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const grupos = new Map();
  for (const r of eventos) {
    const k = normalizar(r.dj);
    if (!grupos.has(k)) grupos.set(k, { nombre: String(r.dj ?? '').trim(), lista: [] });
    grupos.get(k).lista.push(r);
  }
  const monto = (r) => Math.round(typeof r.entregar === 'number' ? r.entregar : 0);
  let total = 0;
  const bloques = [...grupos.values()].sort((a, z) => a.nombre.localeCompare(z.nombre)).map((g) => {
    const suma = g.lista.reduce((t, r) => t + monto(r), 0);
    total += suma;
    const fechas = [...g.lista].sort((a, z) => a.idx - z.idx).map((r) => {
      const { m, d } = ymdDesdeIdx(r.idx);
      return `📅 ${String(d).padStart(2, '0')} ${meses[m - 1]} - ${dias[new Date(r.idx * 86400000).getUTCDay()]}`;
    });
    return `🎧 ${g.nombre} | 📌 ${g.lista.length} ${g.lista.length === 1 ? 'evento' : 'eventos'} | 💰 $${miles.format(suma)}\n${fechas.join('\n')}`;
  });
  return `💸 RECORDATORIO DE DEUDA\n\n${bloques.join('\n\n')}\n\n💰 TOTAL DE DEUDA: $${miles.format(total)}`;
}

/**
 * Por cobrar en los próximos meses: por cada evento aún no realizado se estima
 * «ENTREGAR A OSVALDO» (misma fórmula de la hoja: total − anticipo − DJ + gas,
 * y en sonido de JORGE/PAUL menos su 50%) usando lo que en promedio le pagas a
 * ese DJ por evento (últimos 3 meses; si no, su histórico; si no, el de la ciudad).
 * Los eventos sin DJ (vacío o «BUSCAR») se estiman con el promedio de la ciudad.
 */
export function proyeccionCobros(registros, hoyIdx, meses = 2, desde = 1) {
  const pagado = (r) => normalizar(r.realizado) === 'SI' && typeof r.pagoDj === 'number' && r.pagoDj > 1 && r.idx !== null && r.idx <= hoyIdx;
  const prom = (lista) => (lista.length ? lista.reduce((t, x) => t + x, 0) / lista.length : null);
  const recientes = new Map(); const todos = new Map(); const ciudad = new Map();
  const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  for (const r of registros) {
    if (!pagado(r)) continue;
    const dj = normalizar(r.dj); const c = normalizar(r.ciudad);
    push(todos, dj, r.pagoDj);
    if (r.idx >= hoyIdx - 91) { push(recientes, dj, r.pagoDj); push(ciudad, c, r.pagoDj); }
  }
  const pagoDe = (r) => {
    const dj = normalizar(r.dj); const c = normalizar(r.ciudad);
    if (dj && dj !== 'BUSCAR' && recientes.has(dj)) return { valor: prom(recientes.get(dj)), base: `${recientes.get(dj).length} eventos (3 meses)` };
    if (dj && dj !== 'BUSCAR' && todos.has(dj)) return { valor: prom(todos.get(dj)), base: `${todos.get(dj).length} eventos (histórico)` };
    return { valor: prom(ciudad.get(c) ?? []) ?? 0, base: 'promedio de la ciudad' };
  };
  const { y, m } = ymdDesdeIdx(hoyIdx);
  const salida = [];
  for (let k = desde; k <= meses; k++) {
    const mm = m - 1 + k; const yy = y + Math.floor(mm / 12); const mes = (mm % 12) + 1;
    const ini = idxDesdeYMD(yy, mes, 1); const fin = idxDesdeYMD(mes === 12 ? yy + 1 : yy, mes === 12 ? 1 : mes + 1, 1) - 1;
    const eventos = registros.filter((r) => r.idx !== null && r.idx >= ini && r.idx <= fin && normalizar(r.realizado) !== 'SI' && typeof r.total === 'number');
    const djs = new Map(); const sinDj = [];
    for (const r of eventos) {
      const p = pagoDe(r);
      const est = entregarCon({ ...r, realizado: 'SI' }, p.valor) ?? 0;
      const anticipo = typeof r.anticipo === 'number' ? r.anticipo : 0;
      const dj = normalizar(r.dj);
      if (!dj || dj === 'BUSCAR') { sinDj.push({ idx: r.idx, ciudad: String(r.ciudad ?? '').trim(), total: r.total, anticipo, pago: p.valor, estimado: est }); continue; }
      const g = djs.get(dj) ?? { dj: String(r.dj).trim(), ciudad: String(r.ciudad ?? '').trim(), eventos: 0, total: 0, anticipo: 0, estimado: 0, pago: p.valor, base: p.base };
      g.eventos += 1; g.total += r.total; g.anticipo += anticipo; g.estimado += est;
      djs.set(dj, g);
    }
    const lista = [...djs.values()].sort((a, z) => z.estimado - a.estimado);
    const suma = (l, c) => l.reduce((t, x) => t + x[c], 0);
    salida.push({ y: yy, m: mes, djs: lista, sinDj, eventos: eventos.length,
      total: suma(lista, 'total') + suma(sinDj, 'total'), anticipo: suma(lista, 'anticipo') + suma(sinDj, 'anticipo'),
      estimado: suma(lista, 'estimado'), estimadoSinDj: suma(sinDj, 'estimado') });
  }
  return salida;
}

const MES_LLAVE = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

/** Fecha de una llave «21NOV26-0739» como índice de día (o null). */
export function fechaDeLlave(llave) {
  const m = String(llave ?? '').match(/^(\d{2})([A-Z]{3})(\d{2})/);
  if (!m) return null;
  const mes = MES_LLAVE.indexOf(m[2]);
  return mes < 0 ? null : idxDesdeYMD(2000 + Number(m[3]), mes + 1, Number(m[1]));
}

/**
 * Pestaña PAGOS DJ (encabezados en la fila 3): A EVENTO (llave), B PAGO DJ,
 * C PAGADO, H ESTADO (✅ LIGADO / ❌ NO ESTÁ EN LA AGENDA / ⚠️ REPETIDO) y
 * J «realizados sin pago registrado». Solo A, B y C se escriben.
 */
function leerPagosDj(fuente, ventas, hoyIdx) {
  const filas = fuente?.rangos?.pagosDj;
  if (!filas || !ventas) return { disponible: false };
  const enc = buscarFilaEncabezado(filas, ['PAGO DJ', 'PAGADO', 'ESTADO']);
  if (enc < 0) return { disponible: false, error: 'No encontré los encabezados de PAGOS DJ (PAGO DJ, PAGADO, ESTADO).' };
  const nombres = (filas[enc] ?? []).map(normalizar);
  const cB = nombres.indexOf('PAGO DJ'); const cA = cB - 1; const cC = nombres.indexOf('PAGADO'); const cH = nombres.indexOf('ESTADO');
  const cJ = nombres.findIndex((n) => n.startsWith('REALIZADOS SIN PAGO'));
  const inicio = inicioRango(ARCHIVOS.nayarsound.rangos.pagosDj);
  const registros = [];
  const pendientesLlave = [];
  for (let f = enc + 1; f < filas.length; f++) {
    const fila = filas[f] ?? [];
    const llave = String(fila[cA] ?? '').trim();
    if (llave) registros.push({ fila: inicio.fila + f, llave, pagoDj: fila[cB], pagado: normalizar(fila[cC]), estado: String(fila[cH] ?? '').trim() });
    const j = cJ >= 0 ? String(fila[cJ] ?? '').trim() : '';
    if (j && !j.startsWith('✅')) pendientesLlave.push(j);
  }
  const porLlave = new Map(ventas.registros.filter((r) => r.llave).map((r) => [r.llave, r]));
  const enHoja = new Set(registros.map((r) => r.llave));
  const datoEvento = (r) => ({ llave: r.llave, dj: String(r.dj ?? '').trim(), ciudad: String(r.ciudad ?? '').trim(), idx: r.idx, total: typeof r.total === 'number' ? r.total : null, fila: r.fila });
  const pendientes = pendientesLlave.map((l) => (porLlave.has(l) ? datoEvento(porLlave.get(l)) : { llave: l, dj: '', ciudad: '', idx: fechaDeLlave(l), total: null }));
  // ❌: Amal cambió la fecha o el teléfono. Candidatos: eventos sin cobro registrado, primero los de la misma fecha o mismo teléfono.
  const libres = ventas.registros.filter((r) => r.llave && !enHoja.has(r.llave) && r.idx !== null && r.idx <= hoyIdx + 60);
  const sinLigar = registros.filter((r) => r.estado.startsWith('❌')).map((r) => {
    const idx = fechaDeLlave(r.llave);
    const tel = r.llave.split('-')[1]?.replace(/\s*#\d+$/, '') ?? '';
    const candidatos = libres.map((x) => ({ x, puntos: (idx !== null && x.idx === idx ? 2 : 0) + (tel && x.llave.split('-')[1]?.startsWith(tel) ? 2 : 0), dist: idx === null ? 0 : Math.abs(x.idx - idx) }))
      .sort((a, z) => z.puntos - a.puntos || a.dist - z.dist).slice(0, 40).map((c) => datoEvento(c.x));
    return { ...r, idx, candidatos };
  });
  const repetidos = registros.filter((r) => r.estado.startsWith('⚠'));
  return { disponible: true, registros, pendientes, sinLigar, repetidos, url: urlHoja(fuente.id, fuente.meta?.pestanas?.['PAGOS DJ'] ?? ARCHIVOS.nayarsound.pestanas['PAGOS DJ']) };
}

function tablaVentas(fuente) {
  const filas = fuente?.rangos?.ventas;
  if (!filas) return null;
  const inicio = inicioRango(ARCHIVOS.nayarsound.rangos.ventas);
  // La columna del estado de pago se llama PAGADO o ESTADO (según la versión de tu hoja).
  let colPagado = 'PAGADO';
  let encabezado = buscarFilaEncabezado(filas, ['FECHA', 'PAGADO', 'ENTREGAR A OSVALDO']);
  if (encabezado < 0) { colPagado = 'ESTADO'; encabezado = buscarFilaEncabezado(filas, ['FECHA', 'ESTADO', 'ENTREGAR A OSVALDO']); }
  if (encabezado < 0) return null;
  const { registros, indices } = tablaPorEncabezados(filas, encabezado, {
    dj: ['DJ', 1], fecha: 'FECHA', ciudad: 'CIUDAD', entregar: 'ENTREGAR A OSVALDO',
    total: 'TOTAL EVENTO', anticipo: 'ANTICIPO', gas: 'GAS A COBRAR|GASOLINA', horas: 'TOT.HORAS', dia: 'DIA',
    pagado: colPagado, pago: 'PAGO', pagoDj: ['DJ', 2], realizado: 'REALIZADO', op: 'OP', sonido: 'SONIDO DE',
    tipo: 'TIPO EVENTO', ganancia: 'GANANCIA', ganancia2: 'GANANCIA 2', cliente: 'CLIENTE',
    llave: 'LLAVE', fechaAnticipo: 'FECHA ANTICIPO', factura: 'FACTURA', extra: 'HORAS EXTRA',
  }, inicio);
  const letra = (clave) => (indices[clave] >= 0 ? letraColumna(inicio.col + indices[clave]) : null);
  const columnas = { dj: letra('dj'), fecha: letra('fecha'), pagado: letra('pagado'), pago: letra('pago'), pagoDj: letra('pagoDj'), llave: letra('llave') };
  const controles = [];
  const nombres = filas[encabezado] ?? [];
  for (let f = 0; f < encabezado; f++) {
    (filas[f] ?? []).forEach((valor, c) => {
      const control = leerControl(valor);
      if (!control) return;
      controles.push({ ...control, a1: `${letraColumna(inicio.col + c)}${inicio.fila + f}`, columna: String(nombres[c] ?? '').trim() });
    });
  }
  return { registros: registros.map((r) => ({ ...r, llave: String(r.llave ?? '').trim(), fila: filaPorOp(r, 12), idx: idxDesdeSerial(r.fecha) })), controles, columnas };
}

const MESES_TEXTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const DIAS_TEXTO = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const miles = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * Mensaje «PAGOS PENDIENTES» con la misma fórmula de AGENDA Y VENTAS!I3:
 * filas DEUDOR del DJ; cobrado = TOTAL − ANTICIPO + GAS; total a enviar =
 * suma de ENTREGAR de los eventos con pago de DJ registrado. Los eventos de
 * lunes a jueves van en mayúsculas, como en la hoja.
 */
/**
 * «ENTREGAR A OSVALDO» con la fórmula de AGENDA Y VENTAS (columnas M, N y O)
 * para un pago al DJ dado. Sirve para la vista previa al editar el pago.
 *   Sonido de OSVALDO: total − anticipo − DJ (+ gas desde feb 2026).
 *   Otro sonido: total − anticipo − DJ − ganancia del socio, donde la
 *   ganancia es (total − DJ) y se divide entre 2 si el sonido es de JORGE o PAUL.
 */
/**
 * IVA de un evento con FACTURA = SI (AMAL AGENDA V → AGENDA Y VENTAS X): TOTAL EVENTO es
 * el precio sin IVA; al cliente se le cobra TOTAL × 1.16. El DJ cobra ese IVA en efectivo y
 * lo envía (es para el SAT): no es venta ni ganancia.
 */
export const TASA_IVA = 0.16;
export function ivaDelEvento(r) {
  if (normalizar(r?.factura) !== 'SI' || typeof r.total !== 'number') return 0;
  return Math.round(r.total * TASA_IVA * 100) / 100;
}

/**
 * DJs con pago automático, registrado solo en PAGOS DJ cuando el evento llega (hoy o ya
 * pasó) y no tiene pago. El monto se puede cambiar a mano.
 * La base es SIEMPRE lo que cobra el DJ: TOTAL EVENTO + GASOLINA (sin IVA, que es del SAT).
 * El resumen de AMAL les muestra «Total evento» = total + gasolina sin desglose — 20-dic-2026.
 *   LEE: siempre 50% de (total + gasolina) — 19-dic-2026.
 *   RAY: si (total + gasolina) es menor de $3,000, 50% de (total + gasolina); de $3,000
 *        en adelante, a mano — 20-dic-2026 (18-dic: 2,500 + 200 = 2,700 → 1,350).
 */
export const PAGO_DJ_AUTOMATICO = {
  LEE: { porcentaje: 0.5 },
  RAY: { porcentaje: 0.5, menorQue: 3000 },
};
export function pagoDjAutomatico(r) {
  const regla = PAGO_DJ_AUTOMATICO[normalizar(r?.dj)];
  if (!regla || typeof r.total !== 'number' || !(r.total > 0)) return null;
  const base = r.total + num(r.gas);
  if (regla.menorQue && !(base < regla.menorQue)) return null;
  const texto = `${Math.round(regla.porcentaje * 100)}% de total + gasolina`;
  return { valor: Math.round(base * regla.porcentaje), porcentaje: Math.round(regla.porcentaje * 100), texto };
}

/**
 * Eventos de DJs con pago automático que aún no tienen pago en PAGOS DJ: de los últimos
 * 60 días hasta hoy, con llave, sin ESTADO PAGADO en la hoja, sin PAGO DJ y sin PAGADO = SI.
 * Las llaves repetidas en PAGOS DJ no se tocan.
 */
export function pagosDjAutomaticos(ventasRegistros, pagosRegistros, hoyIdx) {
  const filasPorLlave = new Map();
  for (const x of pagosRegistros ?? []) filasPorLlave.set(x.llave, [...(filasPorLlave.get(x.llave) ?? []), x]);
  const salida = [];
  for (const r of ventasRegistros ?? []) {
    const auto = pagoDjAutomatico(r);
    if (!auto || !r.llave || r.idx === null || r.idx === undefined || r.idx > hoyIdx || r.idx < hoyIdx - 60) continue;
    if (typeof r.pagoDj === 'number' || normalizar(r.pagado) === 'PAGADO') continue;
    const filas = filasPorLlave.get(r.llave) ?? [];
    if (filas.length > 1) continue;
    if (filas.length === 1 && (typeof filas[0].pagoDj === 'number' || !vacio(filas[0].pagoDj) || filas[0].pagado === 'SI')) continue;
    salida.push({ llave: r.llave, idx: r.idx, dj: String(r.dj ?? '').trim(), total: r.total, ...auto });
  }
  return salida;
}

export function entregarCon(r, pagoDj) {
  if (normalizar(r.realizado) !== 'SI') return null;
  return entregarSinIva(r, pagoDj) + ivaDelEvento(r);
}

function entregarSinIva(r, pagoDj) {
  const sonido = normalizar(r.sonido);
  const desdeFebrero = typeof r.fecha === 'number' && r.fecha >= idxDesdeYMD(2026, 2, 1) + 25569;
  const I = num(r.total); const J = num(r.anticipo); const K = num(r.gas); const L = num(pagoDj);
  if (sonido === 'OSVALDO') return desdeFebrero ? I - J - L + K : I - J - L;
  const ganancia = I - L;
  const socio = ganancia / (sonido === 'JORGE' || sonido === 'PAUL' ? 2 : 1);
  return I - J - L - socio;
}

/**
 * Desglose que cuadra con «ENTREGAR A OSVALDO»:
 *   Sonido de OSVALDO: cobrado (total − anticipo, + gas desde feb 2026) − DJ = enviar.
 *   Otro sonido: cobrado (total − anticipo, sin gas) − DJ − ganancia del dueño
 *   del sonido (50% si es JORGE o PAUL) = enviar.
 */
/**
 * Lo que el DJ habría cobrado en efectivo (y que con TRANSFERENCIA cobró tu
 * cuenta): total − anticipo (+ gas en sonido OSVALDO desde feb 2026).
 */
export function cobradoDelEvento(r) {
  const sonido = normalizar(r.sonido);
  const conGas = (!sonido || sonido === 'OSVALDO') && typeof r.fecha === 'number' && r.fecha >= idxDesdeYMD(2026, 2, 1) + 25569;
  return num(r.total) - num(r.anticipo) + (conGas ? num(r.gas) : 0) + ivaDelEvento(r);
}

function desglose(r, pagoDj, nombre = 'el DJ') {
  const sonido = normalizar(r.sonido);
  if (r.regalo) {
    // Evento regalado por Osvaldo: no se cobró nada y él paga el 100% del DJ (sin ganancia que repartir).
    return `🎁 Evento regalado\n➖ DJ: $${miles.format(pagoDj)}\n↩️ Osvaldo le debe a ${nombre}: *$${miles.format(pagoDj)}*`;
  }
  if (r.transferencia) {
    // El cliente transfirió todo a tu cuenta: el DJ no cobró nada, se le debe su parte.
    const favor = -num(r.entregar);
    return `🏦 Pagado por transferencia: $${miles.format(cobradoDelEvento(r))}\n➖ DJ: $${miles.format(pagoDj)}\n${favor >= 0 ? `↩️ Osvaldo le debe a ${nombre}: *$${miles.format(favor)}*` : `✅ Enviar: *$${miles.format(-favor)}*`}`;
  }
  // Con factura, lo cobrado incluye el IVA (se envía completo: es para el SAT).
  const iva = ivaDelEvento(r);
  const conIva = iva ? ` (incluye IVA $${miles.format(iva)})` : '';
  // Si el cliente ya pagó de más (p. ej. anticipo = total en sonido de socio), ENTREGAR sale
  // negativo en la hoja: no se pide «Enviar $-X», se dice que Osvaldo le debe al DJ.
  const enviar = num(r.entregar) < 0
    ? `↩️ Osvaldo le debe a ${nombre}: *$${miles.format(-num(r.entregar))}*`
    : `✅ Enviar: *$${miles.format(num(r.entregar))}*`;
  if (!sonido || sonido === 'OSVALDO') {
    const conGas = typeof r.fecha === 'number' && r.fecha >= idxDesdeYMD(2026, 2, 1) + 25569;
    return `💵 $${miles.format(num(r.total) - num(r.anticipo) + (conGas ? num(r.gas) : 0) + iva)}${conIva}\n➖ DJ: $${miles.format(pagoDj)}\n${enviar}`;
  }
  const mitad = sonido === 'JORGE' || sonido === 'PAUL';
  const ganancia = (num(r.total) - pagoDj) / (mitad ? 2 : 1);
  return `💵 $${miles.format(num(r.total) - num(r.anticipo) + iva)}${conIva}\n➖ DJ: $${miles.format(pagoDj)}\n➖ Tu ganancia${mitad ? ' (50%)' : ''}: $${miles.format(ganancia)}\n${enviar}`;
}

export function mensajeDeuda(nombre, filas) {
  const bloques = filas.map((r) => {
    const idx = typeof r.fecha === 'number' ? Math.floor(r.fecha) - 25569 : null;
    const f = idx === null ? null : new Date(idx * 86400000);
    const fecha = f ? `${String(f.getUTCDate()).padStart(2, '0')}-${MESES_TEXTO[f.getUTCMonth()]}` : '';
    const dia = String(r.dia ?? '').trim() || (f ? DIAS_TEXTO[f.getUTCDay()] : '');
    const horas = vacio(r.horas) ? '' : `, ${r.horas}h`;
    const pagoDj = num(r.pagoDj);
    // Horas extra (AGENDA Y VENTAS › Horas Extra): «1HR EXTRA INCLUIDA» / «2HRS EXTRA INCLUIDAS».
    const nExtra = typeof r.extra === 'number' ? r.extra : Number(String(r.extra ?? '').replace(',', '.'));
    const extra = Number.isFinite(nExtra) && nExtra > 0
      ? ` ${String(nExtra)}${nExtra === 1 ? 'HR EXTRA INCLUIDA' : 'HRS EXTRA INCLUIDAS'}` : '';
    let bloque = `🎵 *${fecha} (${dia}${horas})${r.anticipado ? ' · HOY' : ''}*${extra}\n`;
    bloque += pagoDj <= 0 ? '⚠️ *NO HAY REGISTRO DE PAGO DEL DJ*'
      : desglose(r, pagoDj, nombre);
    const semana = f ? ((f.getUTCDay() + 6) % 7) + 1 : 7; // WEEKDAY(fecha, 2): lunes = 1
    return semana <= 4 ? bloque.toUpperCase() : bloque;
  });
  const total = filas.filter((r) => num(r.pagoDj) > 0).reduce((t, r) => t + num(r.entregar), 0);
  // Con eventos pagados por transferencia el total puede quedar a favor del DJ.
  const pie = total < 0 ? `💰 *Te debo $${miles.format(-total)}*` : `💰 *TOTAL A ENVIAR: $${miles.format(total)}*`;
  return `*PAGOS PENDIENTES - ${nombre}*\n\n${bloques.join('\n\n')}\n\n━━━━━━━━━━━━━━\n${pie}`;
}

/**
 * ¿El evento ya se realizó? REALIZADO = SI en AMAL AGENDA, o ya pasó su hora
 * de término (inicio + TOT.HORAS) en Ciudad de México. Sin TOT.HORAS no se
 * puede saber la hora de término y solo cuenta REALIZADO.
 */
export function eventoTerminado(e, hoyIdx, minuto) {
  if (e.realizado === 'SI') return true;
  if (e.idx < hoyIdx) return true;
  return e.idx === hoyIdx && typeof minuto === 'number' && e.finMin !== null && e.finMin <= minuto;
}

/**
 * ¿El DJ está en un evento ahora o tiene uno hoy? Para no cobrarle a medias:
 * mejor esperar a que termine y cobrar todo junto.
 *   en-curso: ya empezó y no ha terminado (incluye el que empezó ayer y pasa de medianoche).
 *   hoy: tiene evento hoy que aún no empieza (o sin hora de inicio).
 *   termino: su evento de hoy ya terminó pero aún no está registrado como REALIZADO.
 */
export function eventoDelDj(nombre, eventos, hoyIdx, minuto) {
  if (!eventos) return null;
  const n = normalizar(nombre);
  const suyos = eventos.filter((e) => normalizar(e.dj) === n && (e.idx === hoyIdx || e.idx === hoyIdx - 1));
  const ahora = typeof minuto === 'number' ? minuto : null;
  const lista = [];
  for (const e of suyos) {
    const ini = e.inicioMin === null || e.inicioMin === undefined ? null : e.inicioMin + (e.idx - hoyIdx) * 1440;
    const fin = e.finMin === null || e.finMin === undefined ? null : e.finMin + (e.idx - hoyIdx) * 1440;
    if (e.idx === hoyIdx - 1) {
      // Solo cuenta si pasa de medianoche y sigue en curso.
      if (ahora !== null && fin !== null && fin > 0 && ahora < fin) lista.push({ estado: 'en-curso', e });
      continue;
    }
    if (ahora !== null && ini !== null && ahora >= ini && (fin === null || ahora < fin)) lista.push({ estado: 'en-curso', e });
    else if (ahora !== null && fin !== null && ahora >= fin) {
      if (e.realizado !== 'SI') lista.push({ estado: 'termino', e });
    } else lista.push({ estado: 'hoy', e });
  }
  if (!lista.length) return null;
  const orden = { 'en-curso': 0, hoy: 1, termino: 2 };
  lista.sort((a, b) => orden[a.estado] - orden[b.estado] || (a.e.inicioMin ?? 9999) - (b.e.inicioMin ?? 9999));
  const x = lista[0];
  return { estado: x.estado, rango: x.e.rango ?? null, ciudad: String(x.e.ciudad ?? '').trim(), cuantos: lista.length };
}

export function modeloNayarsound({ nayarsound, agenda }, hoyIdx, minuto = null) {
  const avisos = [];
  const pendientes = [];
  const salida = { disponible: !!nayarsound?.rangos, avisos, pendientes, agenda: null, deuda: null, controles: [] };
  if (!nayarsound?.rangos) return salida;

  const dashboard = nayarsound.rangos.dashboard ?? [];
  const inicioDash = inicioRango(ARCHIVOS.nayarsound.rangos.dashboard);
  const datosAgenda = filasAgenda(agenda);
  if (agenda?.rangos && datosAgenda.error) avisos.push({ texto: datosAgenda.error, tipo: 'lectura' });
  if (datosAgenda.faltan?.length) {
    avisos.push({ texto: `En AMAL AGENDA faltan las columnas: ${datosAgenda.faltan.join(', ')}.`, tipo: 'lectura' });
  }

  // ---- Agenda (RECORDATORIOS)
  // Se lee de AMAL AGENDA (celda RECORDATORIOS, con HOY, MAÑANA…); si no está, del DASHBOARD de NAYARSOUND.
  const enAgenda = agenda?.rangos?.recordatorio
    ? textoBajoEncabezado(agenda.rangos.recordatorio, 'RECORDATORIOS', inicioRango(ARCHIVOS.agenda.rangos.recordatorio))
    : { encontrado: false };
  const usarAgenda = enAgenda.encontrado && enAgenda.texto.trim() !== '';
  const celdaAgenda = usarAgenda ? enAgenda : textoBajoEncabezado(dashboard, 'RECORDATORIOS', inicioDash);
  const origenAgenda = usarAgenda ? hacerOrigen(agenda, 'recordatorio', 'AGENDA', celdaAgenda.a1)
    : hacerOrigen(nayarsound, 'dashboard', 'DASHBOARD', celdaAgenda.a1);
  if (!celdaAgenda.encontrado) {
    salida.agenda = { estado: 'no-encontrado', dias: [], origen: origenAgenda };
    avisos.push({ texto: 'No encontré el encabezado «RECORDATORIOS» en AMAL AGENDA ni en el DASHBOARD de NAYARSOUND.', tipo: 'lectura' });
  } else {
    const agendaLeida = leerAgenda(celdaAgenda.texto, hoyIdx);
    for (const dia of agendaLeida.dias) {
      const delDia = datosAgenda.eventos?.filter((e) => e.idx === dia.idx) ?? null;
      dia.diferencia = dia.idx - hoyIdx;
      for (const grupo of dia.ciudades) {
        for (const dj of grupo.djs) {
          dj.registros = delDia
            ? delDia.filter((e) => normalizar(e.dj) === normalizar(dj.nombre)
              && (normalizar(e.ciudad) === normalizar(grupo.ciudad) || (vacio(e.ciudad) && normalizar(grupo.ciudad) === 'SIN CIUDAD')))
              .map((e) => ({ ...e, url: urlFila(agenda, 'AGENDA', e.fila) }))
            : null;
          for (const e of dj.registros ?? []) {
            e.terminado = eventoTerminado(e, hoyIdx, minuto);
            e.enCurso = !e.terminado && e.idx === hoyIdx && typeof minuto === 'number' && e.inicioMin !== null && e.inicioMin <= minuto;
          }
          dj.horas = dj.registros ? dj.registros.map((e) => e.rango).filter(Boolean) : [];
          dj.banderas = dj.registros ? [...new Map(dj.registros.flatMap((e) => e.banderas).map((b) => [b.id, b])).values()] : [];
          if (dj.registros && dj.registros.length !== dj.eventos) {
            avisos.push({ texto: `No ubiqué en AMAL AGENDA todos los eventos de ${dj.nombre} (${grupo.ciudad}, ${fechaLarga(dia.idx)}).`, tipo: 'enlace' });
          }
          // Los eventos que ya se realizaron dejan de ser pendientes.
          const activos = dj.registros && dj.registros.length === dj.eventos ? dj.registros.filter((e) => !e.terminado) : null;
          dj.realizados = activos ? dj.registros.length - activos.length : 0;
          dia.realizados = (dia.realizados ?? 0) + dj.realizados;
          // Hoy se quedan también los que ya terminaron o están en curso: ahí se anota su pago al DJ.
          const deHoy = dia.idx === hoyIdx;
          if (activos && !activos.length && !deHoy) continue;
          const lista = deHoy ? dj.registros : activos;
          pendientes.push({
            id: `agenda|${dia.idx}|${normalizar(grupo.ciudad)}|${normalizar(dj.nombre)}`,
            negocio: 'NayarSound', tipo: 'agenda', grupo: `agenda|${dia.idx}`,
            titulo: dj.nombre, subtitulo: grupo.ciudad, ciudad: grupo.ciudad, marca: grupo.marca,
            fechaIdx: dia.idx, urgencia: urgenciaEvento(dia.idx, hoyIdx), eventos: lista ? lista.length : dj.eventos,
            horas: lista ? lista.map((e) => e.rango).filter(Boolean) : dj.horas,
            banderas: activos ? [...new Map(activos.flatMap((e) => e.banderas).map((b) => [b.id, b])).values()] : dj.banderas,
            registros: lista ?? dj.registros, origen: origenAgenda,
            terminado: !!(activos && !activos.length), enCurso: !!lista?.some((e) => e.enCurso),
            linea: grupo.linea,
          });
        }
      }
      // Eventos del día sin DJ asignado: la hoja los cuenta pero no los lista.
      dia.sinDj = delDia ? delDia.filter((e) => vacio(e.dj)).map((e) => ({ ...e, url: urlFila(agenda, 'AGENDA', e.fila) })) : null;
      const cantidadSinDj = dia.eventosSinDj ?? 0;
      for (let i = 0; i < cantidadSinDj; i++) {
        const fila = dia.sinDj?.[i] ?? null;
        if (fila && eventoTerminado(fila, hoyIdx, minuto)) { dia.realizados = (dia.realizados ?? 0) + 1; continue; }
        pendientes.push({
          id: `agenda-sin-dj|${dia.idx}|${fila?.fila ?? i}`,
          negocio: 'NayarSound', tipo: 'agenda', grupo: `agenda|${dia.idx}`,
          titulo: 'Evento sin DJ asignado', subtitulo: fila?.ciudad ? String(fila.ciudad).trim() : 'Sin ciudad',
          ciudad: fila?.ciudad ?? '', fechaIdx: dia.idx, urgencia: urgenciaEvento(dia.idx, hoyIdx), eventos: 1,
          horas: fila?.rango ? [fila.rango] : [], banderas: fila?.banderas ?? [{ id: 'sin-dj', texto: 'Sin DJ' }],
          registros: fila ? [fila] : null, origen: origenAgenda, sinDj: true,
        });
      }
      if (!dia.cuadra) avisos.push({ texto: `El recordatorio de ${fechaLarga(dia.idx)} lista más DJs que eventos.`, tipo: 'formato' });
      if (dia.desfase !== null && dia.idx - dia.desfase !== hoyIdx) {
        avisos.push({ texto: `La hoja calcula «hoy» como ${fechaLarga(dia.idx - dia.desfase)}; en Ciudad de México hoy es ${fechaLarga(hoyIdx)}.`, tipo: 'zona' });
      }
    }
    for (const l of agendaLeida.noReconocidas) avisos.push({ texto: `Línea no reconocida en RECORDATORIOS: «${l}»`, tipo: 'formato' });
    salida.agenda = { ...agendaLeida, origen: origenAgenda, conRegistros: !!datosAgenda.eventos };
  }

  // ---- Recordatorio de deuda
  const celdaDeuda = textoBajoEncabezado(dashboard, 'RECORDATORIO DE DEUDA', inicioDash);
  const origenDeuda = hacerOrigen(nayarsound, 'dashboard', 'DASHBOARD', celdaDeuda.a1);
  const ventas = tablaVentas(nayarsound);
  salida.operacion = modeloOperacion(ventas?.registros ?? [], dashboard, hoyIdx);
  salida.pagosDj = leerPagosDj(nayarsound, ventas, hoyIdx);
  salida.proyeccion = ventas ? proyeccionCobros(ventas.registros, hoyIdx) : null;
  // Lo que falta recibir este mes de los eventos por realizar (misma regla REG-NS-06).
  salida.restanteMes = ventas ? proyeccionCobros(ventas.registros, hoyIdx, 0, 0)[0] : null;
  // Periodos 26→26 para repartir la publicidad de Tepic entre socios (GASTOS › % PUBLICIDAD TEPIC).
  salida.publicidadTepic = ventas ? { registros: ventas.registros, periodos: periodosPublicidad(hoyIdx), archivo: nayarsound.demo ? null : nayarsound.id } : null;
  const destinoPago = salida.pagosDj.disponible && ventas?.columnas?.llave && !nayarsound.demo
    ? { archivo: nayarsound.id, pestana: 'PAGOS DJ', columnas: ventas.columnas } : null;
  salida.pagosDj.destino = destinoPago;
  salida.pagosDj.automaticos = salida.pagosDj.disponible ? pagosDjAutomaticos(ventas?.registros, salida.pagosDj.registros, hoyIdx) : [];
  // Eventos por cobrar sin DJ en AGENDA Y VENTAS: ya pasaron (o están marcados
  // REALIZADO) y el DJ está vacío o «BUSCAR», así que no hay a quién cobrarle.
  // Los próximos no entran: solo lo que ya deberías estar cobrando.
  salida.eventosSinDj = (ventas?.registros ?? [])
    .filter((r) => r.idx !== null && r.idx !== undefined && (r.idx < hoyIdx || normalizar(r.realizado) === 'SI')
      && (vacio(r.dj) || normalizar(r.dj) === 'BUSCAR') && normalizar(r.pagado) !== 'PAGADO')
    .map((r) => ({ op: r.op, idx: r.idx, ciudad: String(r.ciudad ?? '').trim(), tipo: String(r.tipo ?? '').trim(), dj: normalizar(r.dj) === 'BUSCAR' ? 'BUSCAR' : '',
      total: typeof r.total === 'number' ? r.total : null, pasado: r.idx < hoyIdx, hoy: r.idx === hoyIdx, fila: r.fila,
      url: nayarsound && !nayarsound.demo ? urlFila(nayarsound, 'AGENDA Y VENTAS', r.fila) : null }))
    .sort((a, z) => a.idx - z.idx);
  // Deudores: los eventos realizados cuya fila en PAGOS DJ tiene PAGADO vacío (o NO).
  // Si PAGOS DJ no se pudo leer, se usa el RECORDATORIO DE DEUDA del DASHBOARD como antes.
  const desdePagos = salida.pagosDj.disponible && ventas?.columnas?.llave;
  const sinPagar = desdePagos ? new Set(salida.pagosDj.registros.filter((x) => x.pagado === '' || x.pagado === 'NO').map((x) => x.llave)) : null;
  // También cuentan los eventos que ya terminaron (por su hora en AMAL AGENDA o porque ya
  // pasó su día) aunque aún no estén marcados REALIZADO ni tengan fila en PAGOS DJ:
  // ya se le puede cobrar al DJ. Lo que no se sabe (sin pago al DJ) queda como aviso en el mensaje.
  const pagadasDj = desdePagos ? new Set(salida.pagosDj.registros.filter((x) => x.pagado === 'SI').map((x) => x.llave)) : null;
  // PAGADO = TRANSFERENCIA: el cliente pagó todo a tu cuenta. Sigue pendiente con el DJ
  // hasta marcarlo SI, pero al revés: lo que habría cobrado se descuenta (queda a su favor).
  const porTransferencia = desdePagos ? new Set(salida.pagosDj.registros.filter((x) => x.pagado === 'TRANSFERENCIA').map((x) => x.llave)) : new Set();
  const conTransferencia = (r) => {
    if (!porTransferencia.has(r.llave)) return r;
    // Con el pago al DJ de PAGOS DJ (lo mismo que hace la hoja); si no hay, ENTREGAR de la hoja.
    const base = typeof r.pagoDj === 'number' && !vacio(r.sonido) ? entregarCon({ ...r, realizado: 'SI' }, r.pagoDj)
      : typeof r.entregar === 'number' ? r.entregar : null;
    return { ...r, transferencia: true, entregar: base === null ? null : Math.round((base - cobradoDelEvento(r)) * 100) / 100 };
  };
  // PAGADO = REGALO: Osvaldo regaló el evento (no se cobró nada) y paga el 100% al DJ:
  // enviar = −PAGO DJ, sin ganancia del socio. Sigue pendiente con el DJ hasta marcarlo SI.
  const porRegalo = desdePagos ? new Set(salida.pagosDj.registros.filter((x) => x.pagado === 'REGALO').map((x) => x.llave)) : new Set();
  const conRegalo = (r) => {
    if (!porRegalo.has(r.llave)) return r;
    return { ...r, regalo: true, entregar: typeof r.pagoDj === 'number' ? -r.pagoDj : null };
  };
  const agendaPorOp = new Map((datosAgenda.eventos ?? []).map((e) => [String(e.op), e]));
  const terminadoVenta = (r) => {
    if (normalizar(r.realizado) === 'SI') return true;
    if (r.idx === null || r.idx === undefined || r.idx > hoyIdx) return false;
    const e = agendaPorOp.get(String(r.op));
    return e ? eventoTerminado(e, hoyIdx, minuto) : r.idx < hoyIdx;
  };
  const conDj = (r) => !vacio(r.dj) && normalizar(r.dj) !== 'BUSCAR';
  const deudoresLista = desdePagos
    ? ventas.registros.filter((r) => r.llave && conDj(r) && !pagadasDj.has(r.llave)
        && ((sinPagar.has(r.llave) && normalizar(r.realizado) === 'SI') || terminadoVenta(r)))
      .map((r) => (normalizar(r.realizado) === 'SI' || typeof r.entregar === 'number' ? r
        : { ...r, entregar: typeof r.pagoDj === 'number' ? entregarCon({ ...r, realizado: 'SI' }, r.pagoDj) : null, porConfirmar: true }))
      .map(conTransferencia)
      .map(conRegalo)
    : (ventas?.registros.filter((r) => normalizar(r.pagado) === 'DEUDOR') ?? null);
  if (desdePagos) {
    Object.assign(origenDeuda, { archivo: nayarsound.meta?.titulo ?? ARCHIVOS.nayarsound.nombre, pestana: 'PAGOS DJ', a1: 'C', url: salida.pagosDj.url });
    celdaDeuda.encontrado = true;
    celdaDeuda.texto = textoDeudaDesde(deudoresLista);
  }
  if (!celdaDeuda.encontrado) {
    salida.deuda = { estado: 'no-encontrado', personas: [], origen: origenDeuda };
    avisos.push({ texto: 'No encontré el encabezado «RECORDATORIO DE DEUDA» en DASHBOARD.', tipo: 'lectura' });
  } else {
    const deuda = leerDeuda(celdaDeuda.texto, hoyIdx);
    if (desdePagos) deuda.fuente = 'PAGOS DJ';
    const deudores = deudoresLista;
    for (const p of deuda.personas) {
      p.registros = deudores
        ? deudores.filter((r) => normalizar(r.dj) === normalizar(p.nombre))
          .map((r) => ({ ...r, url: urlFila(nayarsound, 'AGENDA Y VENTAS', r.fila), importe: numeroCelda(r.entregar) }))
        : null;
      // Eventos de HOY de este DJ que aún no se liquidan (no son DEUDOR ni PAGADO):
      // se puede anotar su pago al DJ desde ya y sacar el resumen anticipado.
      p.hoy = (ventas?.registros ?? [])
        .filter((r) => r.idx === hoyIdx && normalizar(r.dj) === normalizar(p.nombre) && !['DEUDOR', 'PAGADO'].includes(normalizar(r.pagado)))
        .map((r) => {
          const estimado = { ...r, realizado: 'SI', anticipado: true, url: urlFila(nayarsound, 'AGENDA Y VENTAS', r.fila) };
          estimado.entregar = typeof r.pagoDj === 'number' ? entregarCon(estimado, r.pagoDj) : null;
          estimado.importe = { valor: estimado.entregar };
          return estimado;
        });
      if (p.registros && p.registros.length !== p.eventos) {
        avisos.push({ texto: `No ubiqué en AGENDA Y VENTAS todos los eventos que debe ${p.nombre}.`, tipo: 'enlace' });
      }
      pendientes.push({
        id: `deuda|${normalizar(p.nombre)}`,
        negocio: 'NayarSound', tipo: 'deuda', accion: 'COBRAR',
        titulo: p.nombre, subtitulo: `${p.monto < 0 ? "Le debes · " : "Debe "}${p.eventos === 1 ? "1 evento" : `${p.eventos} eventos`}`,
        fechaIdx: null, urgencia: 'sin-fecha', eventos: p.eventos, monto: p.monto, moneda: 'MXN', decimales: 0,
        fechas: p.fechas, registros: p.registros, origen: origenDeuda, linea: p.lineas.join('\n'),
        mensaje: p.registros?.length ? mensajeDeuda(p.nombre, p.registros) : null,
        hoy: p.hoy,
        mensajeAnticipado: p.registros && p.hoy.length ? mensajeDeuda(p.nombre, [...p.registros, ...p.hoy]) : null,
        ciudades: [...new Set((p.registros ?? []).map((r) => String(r.ciudad ?? '').trim()).filter(Boolean))],
        esperar: eventoDelDj(p.nombre, datosAgenda.eventos, hoyIdx, minuto),
        pago: destinoPago,
      });
    }
    if (deuda.cuadraTotal === false) {
      avisos.push({ texto: `En el recordatorio de deuda, la suma por persona (${dinero(deuda.suma, 0)}) no coincide con el total (${dinero(deuda.total, 0)}).`, tipo: 'formato' });
    }
    if (!deuda.cuadraFechas) avisos.push({ texto: 'En el recordatorio de deuda, el número de fechas no coincide con el de eventos.', tipo: 'formato' });
    for (const l of deuda.noReconocidas) avisos.push({ texto: `Línea no reconocida en RECORDATORIO DE DEUDA: «${l}»`, tipo: 'formato' });
    // Comprobación cruzada con «❌ FALTAN N DE PAGAR» (AGENDA Y VENTAS, columna PAGADO).
    const faltan = ventas?.controles.find((c) => ['PAGADO', 'ESTADO'].includes(normalizar(c.columna)));
    if (faltan && faltan.cantidad !== null && deuda.estado === 'ok') {
      // Los de TRANSFERENCIA y REGALO la hoja ya los cuenta como PAGADO (no DEUDOR).
      const eventos = deuda.personas.reduce((s, p) => s + p.eventos, 0) - (deudoresLista ?? []).filter((r) => r.transferencia || r.regalo).length;
      deuda.cruce = { texto: faltan.texto, coincide: faltan.cantidad === eventos, eventos };
    }
    salida.deuda = { ...deuda, origen: origenDeuda };
  }
  // Eventos de HOY desde la agenda: también aquí se anota el pago al DJ y sale
  // la cuenta anticipada (con lo que ya debía, si debía), aunque no tenga deuda.
  {
    const deudoresHoy = deudoresLista ?? [];
    for (const p of pendientes) {
      if (p.tipo !== 'agenda' || p.sinDj || p.fechaIdx !== hoyIdx) continue;
      const pagadas = salida.pagosDj?.disponible ? new Set(salida.pagosDj.registros.filter((x) => x.pagado === 'SI').map((x) => x.llave)) : null;
      const enDeuda = new Set(deudoresHoy.map((r) => r.fila));
      const hoyRows = (ventas?.registros ?? [])
        .filter((r) => r.idx === hoyIdx && normalizar(r.dj) === normalizar(p.titulo) && !enDeuda.has(r.fila)
          && (pagadas ? !(r.llave && pagadas.has(r.llave)) : !['DEUDOR', 'PAGADO'].includes(normalizar(r.pagado))))
        .map((r) => {
          const estimado = { ...r, realizado: 'SI', anticipado: true, url: urlFila(nayarsound, 'AGENDA Y VENTAS', r.fila) };
          estimado.entregar = typeof r.pagoDj === 'number' ? entregarCon(estimado, r.pagoDj) : null;
          estimado.importe = { valor: estimado.entregar };
          return estimado;
        });
      if (!hoyRows.length) continue;
      const debe = deudoresHoy.filter((r) => normalizar(r.dj) === normalizar(p.titulo))
        .map((r) => ({ ...r, url: urlFila(nayarsound, 'AGENDA Y VENTAS', r.fila), importe: numeroCelda(r.entregar) }));
      p.hoy = hoyRows;
      p.deudaPrevia = debe.length;
      p.mensaje = mensajeDeuda(p.titulo, [...debe, ...hoyRows]);
      p.pago = destinoPago;
    }
  }

  // ---- Controles de captura (avisos, no pendientes)
  const controles = [
    ...datosAgenda.controles.map((c) => ({ ...c, fuente: agenda, pestana: 'AGENDA', rango: 'agenda' })),
    ...(ventas?.controles ?? [])
      .filter((c) => normalizar(c.columna) === 'DJ') // pago de DJ; PAGADO ya es el recordatorio de deuda
      .map((c) => ({ ...c, fuente: nayarsound, pestana: 'AGENDA Y VENTAS', rango: 'ventas' })),
  ];
  // Eventos con DJ «buscar» (misma regla que AGENDA!D9: REALIZADO = NO), de la fecha más cercana a la más lejana.
  const porBuscar = (datosAgenda.eventos ?? [])
    .filter((e) => e.banderas.some((b) => b.id === 'buscar'))
    .sort((a, b) => a.idx - b.idx || String(a.hora ?? '').localeCompare(String(b.hora ?? '')))
    .map((e) => ({
      idx: e.idx, ciudad: String(e.ciudad ?? '').trim(), hora: e.rango, tipo: String(e.tipo ?? '').trim(), fila: e.fila,
      origen: hacerOrigen(agenda, 'agenda', 'AGENDA', `D${e.fila}`),
    }));
  salida.controles = controles
    // Sin DJ, orden de fechas y hora de inicio los revisa tu equipo: no se muestran.
    .filter((c) => !CONTROLES_OCULTOS.includes(etiquetaControl(c)))
    .map((c) => {
      const etiqueta = etiquetaControl(c);
      return {
        estado: c.estado, texto: c.texto, cantidad: c.cantidad, etiqueta,
        origen: hacerOrigen(c.fuente, c.rango, c.pestana, c.a1),
        eventos: etiqueta === ETIQUETA_BUSCAR && datosAgenda.eventos ? porBuscar : null,
      };
    });
  return salida;
}

// ---------------------------------------------------------------- Préstamos

function tablaPrestamos(fuente, clave, encabezadosClave) {
  const filas = fuente?.rangos?.[clave];
  if (!filas) return null;
  const inicio = inicioRango(ARCHIVOS.prestamos.rangos[clave]);
  const encabezado = buscarFilaEncabezado(filas, encabezadosClave);
  if (encabezado < 0) return null;
  const { registros } = tablaPorEncabezados(filas, encabezado, {
    op: 'OP.', nombre: 'NOMBRE', divisa: 'DIVISA', capital: 'CANTIDAD', compromiso: 'FECHA COMPROMISO',
    estado: 'ESTADO', pagoMes: 'PAGO MES', dinamica: 'FECHA DINAMICA', fechaInicio: 'FECHA INICIO', intRestante: 'INT RESTANTE', interesRestante: 'INTERES RESTANTE', intMes: 'INT/MES',
  }, inicio);
  // En REGISTRO PRESTAMOS, OP = fila − 8. En inversores OP es un conteo, no una fila.
  return clave === 'registro' ? registros.map((r) => ({ ...r, fila: filaPorOp(r, 8) })) : registros;
}

function tomarFila(candidatos, usadas) {
  const fila = candidatos.find((r) => !usadas.has(r.fila));
  if (fila) usadas.add(fila.fila);
  return fila ?? null;
}

// ---------------------------------------------------------------- Inversiones activas

const MESES_TXT = { ENE: 1, FEB: 2, MAR: 3, ABR: 4, MAY: 5, JUN: 6, JUL: 7, AGO: 8, SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DIC: 12 };

/** Fecha de una celda: número de serie, o texto «27 jul» / «27-jul» (año del AUXILIAR o el más cercano). */
function fechaCelda(v, hoyIdx, anio = null) {
  if (typeof v === 'number' && Number.isFinite(v)) return idxDesdeSerial(v);
  const m = normalizar(v).match(/^(\d{1,2})[\s\-/]+([A-Z]{3,4})/);
  if (!m || !MESES_TXT[m[2]]) return null;
  return anio ? idxDesdeYMD(anio, MESES_TXT[m[2]], Number(m[1])) : inferirFecha(Number(m[1]), MESES_TXT[m[2]], hoyIdx);
}

/** Fecha de pago número k (mensual) a partir del inicio; el día se ajusta al último del mes si no existe. */
function vencimiento(inicioIdx, k) {
  const { y, m, d } = ymdDesdeIdx(inicioIdx);
  const total = (m - 1) + k;
  const ya = y + Math.floor(total / 12); const ma = (total % 12) + 1;
  const ultimo = ymdDesdeIdx(idxDesdeYMD(ma === 12 ? ya + 1 : ya, ma === 12 ? 1 : ma + 1, 1) - 1).d;
  return idxDesdeYMD(ya, ma, Math.min(d, ultimo));
}

/**
 * Cada inversión ACTIVO de REGISTRO DE INVERSORES con:
 *  - liquidar: fecha compromiso y días que faltan (alerta si son 30 o menos).
 *  - pagoMes: estado del pago de intereses de este mes, según el registro de
 *    pagos de la misma hoja (columnas U:AA): pagos hechos vs. vencimientos
 *    mensuales desde la fecha de inicio.
 */
export function inversionesActivas(fuente, hoyIdx) {
  const filas = fuente?.rangos?.inversores;
  if (!filas?.length) return null;
  const inicio = inicioRango(ARCHIVOS.prestamos.rangos.inversores);
  const enc = buscarFilaEncabezado(filas, ['NOMBRE', 'ESTADO', 'PAGO MES']);
  if (enc < 0) return null;
  const { registros } = tablaPorEncabezados(filas, enc, {
    op: 'OP.', inicio: 'FECHA INICIO', nombre: 'NOMBRE', divisa: 'DIVISA', cantidad: 'CANTIDAD', tasa: 'INT/MES',
    compromiso: 'FECHA COMPROMISO', estado: 'ESTADO', pagoMes: 'PAGO MES', interesRestante: 'INTERES RESTANTE',
  }, inicio);
  // Registro de pagos: segunda aparición de CANTIDAD / DIVISA / NOMBRE en la misma fila de encabezados.
  const h = (filas[enc] ?? []).map(normalizar);
  const cFecha = h.findIndex((x, i) => x === 'FECHA' && i > h.indexOf('ESTADO'));
  const pagos = [];
  if (cFecha > 0) {
    const cAux = h.indexOf('AUXILIAR', cFecha);
    for (let f = enc + 1; f < filas.length; f++) {
      const fila = filas[f] ?? [];
      const op = Number(fila[cFecha - 1]);
      const monto = typeof fila[cFecha + 1] === 'number' ? fila[cFecha + 1] : Number(String(fila[cFecha + 1] ?? '').replace(/[$,\s]/g, ''));
      if (!Number.isFinite(op) || op <= 0 || !Number.isFinite(monto)) continue;
      const aux = leerEtiquetaMes(String(fila[cAux] ?? '').trim());
      pagos.push({ op, idx: fechaCelda(fila[cFecha], hoyIdx, aux?.y ?? null), monto, divisa: normalizar(fila[cFecha + 3]) || 'MXN' });
    }
  }
  const hoy = ymdDesdeIdx(hoyIdx);
  const activos = registros.filter((r) => normalizar(r.estado) === 'ACTIVO' && !vacio(r.nombre));
  return activos.map((r) => {
    const op = Number(r.op);
    const divisa = normalizar(r.divisa) === 'USDT' ? 'USDT' : 'MXN';
    const cantidad = typeof r.cantidad === 'number' ? r.cantidad : null;
    const inicioIdx = fechaCelda(r.inicio, hoyIdx);
    const compromisoIdx = fechaCelda(r.compromiso, hoyIdx);
    const pagoMes = typeof r.pagoMes === 'number' ? r.pagoMes : null;
    const suyos = pagos.filter((p) => p.op === op).sort((a, b) => (a.idx ?? 0) - (b.idx ?? 0));
    const dias = compromisoIdx === null ? null : compromisoIdx - hoyIdx;
    const item = {
      op, fila: r.fila, nombre: String(r.nombre).trim(), divisa, cantidad,
      capitalMXN: cantidad === null ? null : (divisa === 'USDT' ? cantidad * TIPO_CAMBIO_USDT : cantidad),
      tasa: typeof r.tasa === 'number' ? r.tasa : null, inicioIdx, compromisoIdx, diasLiquidar: dias,
      alertaLiquidar: dias !== null && dias <= 30, pagoMes, pagosHechos: suyos.length, ultimoPago: suyos.at(-1) ?? null,
      historial: suyos, interesRestante: typeof r.interesRestante === 'number' ? r.interesRestante : null,
    };
    // Estado del pago de este mes
    let pago;
    if (pagoMes === null) pago = { estado: 'sin-dato' };
    else if (pagoMes === 0) pago = { estado: 'sin-interes' };
    else if (inicioIdx === null) pago = { estado: 'sin-dato' };
    else {
      let k = 1;
      while (vencimiento(inicioIdx, k) < idxDesdeYMD(hoy.y, hoy.m, 1)) k++;
      const vence = vencimiento(inicioIdx, k);
      const esteMes = ymdDesdeIdx(vence).m === hoy.m && ymdDesdeIdx(vence).y === hoy.y;
      if (!esteMes) pago = { estado: 'sin-pago', idx: vence, monto: pagoMes, moneda: divisa };
      else if (suyos.length >= k) {
        const p = suyos.at(-1);
        pago = { estado: 'pagado', idx: p.idx, monto: p.monto, moneda: p.divisa === 'USDT' ? 'USDT' : 'MXN', vence };
      } else if (suyos.length < k - 1 || vence < hoyIdx) {
        pago = { estado: 'atrasado', idx: vence, monto: pagoMes, moneda: divisa, faltan: k - suyos.length };
      } else pago = { estado: 'pendiente', idx: vence, monto: pagoMes, moneda: divisa, dias: vence - hoyIdx };
    }
    item.pago = pago;
    return item;
  }).sort((a, b) => (a.compromisoIdx ?? Infinity) - (b.compromisoIdx ?? Infinity));
}

/**
 * Mensaje para el cliente: cuánto y cuándo paga, con los datos de su
 * crédito (REGISTRO PRESTAMOS) si se ubicó la fila.
 */
export function mensajeCobro(nombre, idx, hoyIdx, item) {
  const fmt = (n) => miles.format(Math.round(n));
  const dif = idx - hoyIdx;
  const cuando = dif === 0 ? ' (hoy)' : dif === 1 ? ' (mañana)' : dif < 0 ? ' (vencido)' : '';
  const fecha = fechaLarga(idx);
  const c = item.credito;
  const usdt = item.moneda === 'USDT';
  const monto = usdt ? `${fmt(item.usdt)} USDT` : `$${fmt(item.montoMXN)}`;
  const lineas = [
    `*RECORDATORIO DE PAGO - ${String(nombre).trim()}*`, '',
    `📅 ${fecha.charAt(0).toUpperCase()}${fecha.slice(1)}${cuando}`,
    `💰 Monto a pagar: *${monto}*`,
  ];
  if (c && typeof c.capital === 'number') {
    lineas.push('', `🧾 Préstamo: ${usdt ? `${fmt(c.capital)} USDT` : `$${fmt(c.capital)}`}`);
    if (typeof c.intMes === 'number') lineas.push(`📈 Interés mensual: ${Math.round(c.intMes * 10000) / 100}%`);
  }
  return lineas.join('\n');
}

/**
 * Créditos que no han pagado su interés del mes (REGISTRO PRESTAMOS): ACTIVO,
 * INT RESTANTE mayor que PAGO MES y el día de hoy ya pasó el día de su FECHA
 * INICIO (si se registró el 7, cuenta desde el 8 de cada mes). J J H F no
 * cuenta: su préstamo se maneja distinto.
 */
/** FECHA INICIO como día: serie de Sheets o texto «18 oct» (la fecha pasada más reciente). */
function fechaInicioPasada(v, hoyIdx) {
  const i = fechaCelda(v, hoyIdx);
  if (i === null || typeof v === 'number' || i <= hoyIdx) return i;
  const { y, m, d } = ymdDesdeIdx(i);
  return idxDesdeYMD(y - 1, m, d);
}

/** Mismo día, k meses después (si el mes es más corto, su último día). */
function mesMasIdx(idx, k) {
  const { y, m, d } = ymdDesdeIdx(idx); const mm = m - 1 + k; const yy = y + Math.floor(mm / 12); const mes = ((mm % 12) + 12) % 12 + 1;
  const ult = ymdDesdeIdx(idxDesdeYMD(mes === 12 ? yy + 1 : yy, mes === 12 ? 1 : mes + 1, 1) - 1).d;
  return idxDesdeYMD(yy, mes, Math.min(d, ult));
}

/**
 * Quién no ha pagado su interés: ACTIVO (sin J J H F) y, quitando lo que se ha
 * generado desde su último vencimiento (el mismo día de FECHA INICIO, ya pasado),
 * todavía debe al menos medio mes. Así también salen los que deben el mes
 * anterior aunque este mes aún no llegue su día (p. ej. inicio día 24, hoy día 2).
 * Atraso: días desde ese último vencimiento.
 */
export function creditosSinInteres(registro, hoyIdx) {
  const salida = [];
  for (const r of registro ?? []) {
    if (normalizar(r.estado) !== 'ACTIVO' || normalizar(r.nombre).replace(/\s+/g, '') === 'JJHF') continue;
    const intRestante = typeof r.intRestante === 'number' ? r.intRestante : r.interesRestante;
    if (typeof intRestante !== 'number' || typeof r.pagoMes !== 'number' || !(r.pagoMes > 0)) continue;
    const inicioIdx = fechaInicioPasada(r.fechaInicio, hoyIdx);
    if (inicioIdx === null || inicioIdx === undefined) continue;
    // Último vencimiento antes de hoy (el día de inicio no cuenta: aún no termina ningún mes).
    let k = 0;
    while (mesMasIdx(inicioIdx, k + 1) < hoyIdx) k += 1;
    if (k < 1) continue;
    const vence = mesMasIdx(inicioIdx, k);
    const generadoDesde = (r.pagoMes / 30) * (hoyIdx - vence);
    if (intRestante - generadoDesde < r.pagoMes * 0.5) continue;
    salida.push({ nombre: String(r.nombre).trim(), op: r.op, fila: r.fila, interes: intRestante, pago: r.pagoMes, diaInicio: ymdDesdeIdx(inicioIdx).d,
      divisa: normalizar(r.divisa) === 'USDT' ? 'USDT' : 'MXN',
      // Para el resumen de renovación (misma fórmula que REGISTRO PRESTAMOS!F2).
      capital: typeof r.capital === 'number' ? r.capital : null, tasa: typeof r.intMes === 'number' ? r.intMes : null,
      inicioIdx, venceIdx: vence, atraso: hoyIdx - vence });
  }
  return salida.sort((a, b) => (b.interes - b.pago) - (a.interes - a.pago));
}

/**
 * ¿El pago al inversor de ese vencimiento ya está en el registro de pagos (U:W)?
 * Cuenta un pago de la misma op. con fecha desde 20 días antes del vencimiento
 * hasta hoy (los pagos mensuales anteriores quedan fuera de esa ventana).
 */
export function pagoInversorAnotado(inversiones, op, venceIdx, hoyIdx) {
  const inv = (inversiones ?? []).find((i) => i.op === Number(op));
  return inv?.historial?.find((p) => p.idx !== null && p.idx >= venceIdx - 20 && p.idx <= hoyIdx) ?? null;
}

export function modeloPrestamos({ prestamos }, hoyIdx) {
  const avisos = [];
  const pendientes = [];
  const salida = { disponible: !!prestamos?.rangos, avisos, pendientes, cobrar: [], pagar: [], liquidaciones: [] };
  if (!prestamos?.rangos) return salida;
  const dashboard = prestamos.rangos.dashboard ?? [];
  salida.dashboard = leerDashboardPrestamos(dashboard, inicioRango(ARCHIVOS.prestamos.rangos.dashboard));
  salida.dashboard.url = !prestamos.demo ? urlHoja(prestamos.id, prestamos.meta?.pestanas?.DASHBOARD) : null;
  salida.inversiones = inversionesActivas(prestamos, hoyIdx);
  salida.inversionesUrl = !prestamos.demo ? urlHoja(prestamos.id, prestamos.meta?.pestanas?.['REGISTRO DE INVERSORES']) : null;
  const celda = textoBajoEncabezado(dashboard, 'RESUMEN GENERAL', inicioRango(ARCHIVOS.prestamos.rangos.dashboard));
  const origen = hacerOrigen(prestamos, 'dashboard', 'DASHBOARD', celda.a1);
  salida.origen = origen;
  if (!celda.encontrado) {
    salida.estado = 'no-encontrado';
    avisos.push({ texto: 'No encontré el encabezado «RESUMEN GENERAL» en DASHBOARD de préstamos.', tipo: 'lectura' });
    return salida;
  }
  const leido = leerPrestamos(celda.texto, hoyIdx);
  salida.estado = leido.estado;
  const registro = tablaPrestamos(prestamos, 'registro', ['NOMBRE', 'ESTADO', 'PAGO MES', 'FECHA COMPROMISO']);
  const inversores = tablaPrestamos(prestamos, 'inversores', ['NOMBRE', 'ESTADO', 'PAGO MES', 'FECHA DINAMICA']);
  // Inversores a los que yo no les he pagado su interés (misma lógica).
  salida.sinInteresInversores = creditosSinInteres(inversores, hoyIdx);
  // Clientes activos para la agenda de dinero (J J H F no: se maneja distinto).
  salida.clientesActivos = (registro ?? [])
    .filter((r) => normalizar(r.estado) === 'ACTIVO' && normalizar(r.nombre).replace(/\s+/g, '') !== 'JJHF' && typeof r.pagoMes === 'number' && r.pagoMes > 0)
    .map((r) => ({
      nombre: String(r.nombre).trim(), op: r.op, pagoMes: r.pagoMes, divisa: normalizar(r.divisa) === 'USDT' ? 'USDT' : 'MXN',
      inicioIdx: typeof r.fechaInicio === 'number' ? idxDesdeSerial(r.fechaInicio) : null,
      dia: typeof r.fechaInicio === 'number' ? ymdDesdeIdx(idxDesdeSerial(r.fechaInicio)).d : Number(String(r.fechaInicio ?? '').trim().match(/^(\d{1,2})\b/)?.[1]) || null,
    }));
  salida.sinInteres = creditosSinInteres(registro, hoyIdx).map((r) => ({ ...r, url: !prestamos.demo ? urlFila(prestamos, 'REGISTRO PRESTAMOS', r.fila) : null }));
  const usadas = { registro: new Set(), inversores: new Set() };

  for (const dia of leido.dias) {
    if (dia.desfase !== null && dia.idx - dia.desfase !== hoyIdx) {
      avisos.push({ texto: `La hoja de préstamos calcula «hoy» como ${fechaLarga(dia.idx - dia.desfase)} (su zona horaria es ${prestamos.meta?.zona || 'otra'}); en Ciudad de México hoy es ${fechaLarga(hoyIdx)}.`, tipo: 'zona' });
    }
    for (const mov of dia.movimientos) {
      const item = {
        ...mov, fechaIdx: dia.idx, diferencia: dia.idx - hoyIdx, montoMXN: mov.monto, fila: null, url: null,
      };
      if (mov.accion === 'COBRAR' && registro) {
        const fila = tomarFila(registro.filter((r) => r.estado === 'ACTIVO'
          && idxDesdeSerial(r.compromiso) === dia.idx
          && normalizar(r.nombre) === normalizar(mov.nombre)
          && typeof r.pagoMes === 'number' && Math.round(r.pagoMes) === mov.monto), usadas.registro);
        if (fila) {
          Object.assign(item, { fila: fila.fila, op: fila.op, url: urlFila(prestamos, 'REGISTRO PRESTAMOS', fila.fila),
            credito: { capital: fila.capital, intMes: fila.intMes, divisa: String(fila.divisa ?? '').trim().toUpperCase(), inicioIdx: fechaInicioPasada(fila.fechaInicio, hoyIdx) } });
          if (normalizar(fila.divisa) === 'USDT') {
            // La hoja escribe el pago en USDT con signo $; se convierte con la tasa del archivo.
            Object.assign(item, { moneda: 'USDT', usdt: mov.monto, montoMXN: mov.monto * TIPO_CAMBIO_USDT });
            avisos.push({ texto: `El cobro de ${mov.nombre} (op. ${fila.op}) es en USDT, pero el recordatorio lo muestra como $${mov.monto}. Se convierte a MXN con ${TIPO_CAMBIO_USDT}.`, tipo: 'moneda' });
          }
        }
      }
      if (mov.accion === 'PAGAR' && inversores) {
        const fila = tomarFila(inversores.filter((r) => r.estado === 'ACTIVO'
          && idxDesdeSerial(r.dinamica) === dia.idx
          && normalizar(r.nombre) === normalizar(mov.nombre)
          && typeof r.pagoMes === 'number'
          && (mov.usdt !== null
            ? normalizar(r.divisa) === 'USDT' && Math.round(r.pagoMes) === mov.usdt
            : normalizar(r.divisa) === 'MXN' && Math.round(r.pagoMes) === mov.monto)), usadas.inversores);
        if (fila) Object.assign(item, { fila: fila.fila, op: fila.op, url: urlFila(prestamos, 'REGISTRO DE INVERSORES', fila.fila),
          credito: { capital: fila.capital, intMes: fila.intMes, pagoMes: fila.pagoMes, divisa: String(fila.divisa ?? '').trim().toUpperCase() } });
        if (mov.usdt !== null) item.moneda = 'USDT';
        // Ya anotado en el registro de pagos (U:W) de esa op.: el DASHBOARD de la hoja lo sigue
        // listando, pero no se muestra para no registrarlo dos veces.
        const pago = item.op !== undefined && item.op !== null ? pagoInversorAnotado(salida.inversiones, item.op, dia.idx, hoyIdx) : null;
        if (pago) {
          salida.pagadosOcultos = [...(salida.pagadosOcultos ?? []), { nombre: mov.nombre, op: item.op, fechaIdx: dia.idx, pagoIdx: pago.idx, monto: pago.monto }];
          continue;
        }
      }
      if (!item.fila && (registro || inversores)) {
        avisos.push({ texto: `No ubiqué la fila de ${mov.accion} · ${mov.nombre} (${fechaLarga(dia.idx)}).`, tipo: 'enlace' });
      }
      (mov.accion === 'COBRAR' ? salida.cobrar : salida.pagar).push(item);
      pendientes.push({
        id: `${mov.accion}|${normalizar(mov.nombre)}|${dia.idx}|${mov.monto}|${item.op ?? ''}`,
        negocio: 'Préstamos', tipo: mov.accion === 'COBRAR' ? 'cobrar' : 'pagar', accion: mov.accion,
        titulo: mov.nombre, subtitulo: mov.accion === 'COBRAR' ? 'Me debe pagar' : 'Debo pagar',
        fechaIdx: dia.idx, urgencia: urgenciaPorFecha(dia.idx, hoyIdx), monto: item.montoMXN, moneda: 'MXN',
        usdt: item.usdt, decimales: 0, op: item.op,
        registros: item.url ? [{ fila: item.fila, url: item.url }] : null, origen, linea: mov.linea,
        mensaje: mov.accion === 'COBRAR' ? mensajeCobro(mov.nombre, dia.idx, hoyIdx, item) : null,
        credito: item.credito ?? null,
      });
    }
  }
  for (const liq of leido.liquidaciones) {
    const item = { ...liq, fechaIdx: liq.idx, diferencia: liq.idx === null ? null : liq.idx - hoyIdx, fila: null, url: null };
    if (inversores) {
      const fila = tomarFila(inversores.filter((r) => r.estado === 'ACTIVO'
        && idxDesdeSerial(r.compromiso) === liq.idx && normalizar(r.nombre) === normalizar(liq.nombre)), new Set());
      if (fila) Object.assign(item, { fila: fila.fila, op: fila.op, url: urlFila(prestamos, 'REGISTRO DE INVERSORES', fila.fila) });
    }
    salida.liquidaciones.push(item);
    pendientes.push({
      id: `LIQUIDAR|${normalizar(liq.nombre)}|${liq.idx}|${liq.capital}`,
      negocio: 'Préstamos', tipo: 'liquidar', accion: 'PAGAR',
      titulo: liq.nombre, subtitulo: 'Liquidar capital a inversor',
      fechaIdx: liq.idx, urgencia: urgenciaPorFecha(liq.idx, hoyIdx), monto: liq.capital, moneda: 'MXN', decimales: 0,
      registros: item.url ? [{ fila: item.fila, url: item.url }] : null, origen, linea: liq.lineas.join('\n'),
    });
  }
  for (const l of leido.noReconocidas) avisos.push({ texto: `Línea no reconocida en RESUMEN GENERAL: «${l}»`, tipo: 'formato' });

  const suma = (lista, campo) => lista.reduce((s, x) => s + (x[campo] ?? 0), 0);
  salida.totales = {
    cobrarMXN: suma(salida.cobrar, 'montoMXN'),
    pagarMXN: suma(salida.pagar, 'montoMXN'),
    pagarUSDT: suma(salida.pagar.filter((p) => p.usdt !== null), 'usdt'),
    cobrarUSDT: suma(salida.cobrar.filter((p) => p.moneda === 'USDT'), 'usdt'),
    capitalMXN: suma(salida.liquidaciones, 'capital'),
  };
  return salida;
}

// ---------------------------------------------------------------- Finanzas

/** Importe de una celda: número, o texto como «$ 18,696.68», « $ -   » (cero) o «20730». */
function importe(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const t = String(v ?? '').trim();
  if (!t) return null;
  if (/^\$?\s*-\s*$/.test(t)) return 0;
  const limpio = t.replace(/[$\s,]/g, '');
  const n = Number(limpio);
  return limpio && Number.isFinite(n) ? n : NaN;
}

/**
 * Totales por año. Ganancia de cada negocio: tablas «GANANCIA MES …» de
 * ANALISIS BALANCE GENERAL (la misma fuente que suma tu tabla mensual).
 * Gastos y categorías: ANALISIS GASTOS PERSONALES por la columna AUX.
 */
/** Meses entre los que se divide un año para su promedio mensual: el año en curso hasta el mes actual; uno pasado, 12. */
export function mesesParaPromedio(y, hoy) {
  if (!hoy?.y || y < hoy.y) return 12;
  return y === hoy.y ? hoy.m : null;
}

function finanzasPorAnio(gastos, salida, hoy) {
  const filas = gastos.rangos.analisis;
  if (!filas?.length) return [];
  const fEnc = filas.findIndex((f) => (f ?? []).some((v) => normalizar(v) === 'MES'));
  if (fEnc < 0) return [];
  const tablas = [];
  (filas[fEnc] ?? []).forEach((v, c) => {
    if (normalizar(v) !== 'MES') return;
    let titulo = '';
    for (let k = fEnc - 1; k >= 0 && !titulo; k--) titulo = String(filas[k]?.[c] ?? '').trim();
    tablas.push({ c, nombre: normalizar(titulo).replace(/^GANANCIA (DEL )?MES\s*/, '') || `Columna ${letraColumna(c)}` });
  });
  // Mismo orden y nombres que la tabla mensual (NAYARSOUND, ST, …).
  const orden = salida.negocios.map(normalizar);
  tablas.sort((a, b) => (orden.indexOf(a.nombre) + 1 || 99) - (orden.indexOf(b.nombre) + 1 || 99));
  const anios = new Map();
  const delAnio = (y) => {
    if (!anios.has(y)) anios.set(y, { y, negocios: new Map(tablas.map((t) => [t.nombre, 0])), conDatos: false, sinNumero: 0, meses: new Set() });
    return anios.get(y);
  };
  for (let f = fEnc + 1; f < filas.length; f++) {
    for (const t of tablas) {
      const mes = leerEtiquetaMes(String(filas[f]?.[t.c] ?? '').trim());
      if (!mes) continue;
      const v = importe(filas[f]?.[t.c + 1]);
      if (v === null) continue;
      const a = delAnio(mes.y);
      if (Number.isNaN(v)) { a.sinNumero++; continue; }
      a.negocios.set(t.nombre, a.negocios.get(t.nombre) + v);
      a.conDatos = true;
      a.meses.add(mes.m);
    }
  }
  const registros = salida.gastosRegistros ?? [];
  const nombreDe = (n) => salida.negocios.find((x) => normalizar(x) === n) ?? capitalizarNombre(n);
  const resultado = [];
  for (const a of [...anios.values()].filter((x) => x.conDatos).sort((x, y) => x.y - y.y)) {
    const negocios = [...a.negocios].map(([n, valor]) => ({ nombre: nombreDe(n), valor: redondear(valor), estado: 'ok' }));
    const ganancia = redondear(negocios.reduce((t, n) => t + n.valor, 0));
    const delAnioG = registros.filter((r) => leerEtiquetaMes(String(r.mes).trim())?.y === a.y);
    const categorias = new Map();
    let totalGastos = 0;
    for (const r of delAnioG) {
      if (typeof r.cantidad !== 'number') continue;
      const nombre = nombreCategoria(r.motivo);
      const c = categorias.get(nombre) ?? { nombre, total: 0, registros: 0 };
      c.total += r.cantidad; c.registros += 1; totalGastos += r.cantidad;
      categorias.set(nombre, c);
    }
    const avisos = [];
    if (a.sinNumero) avisos.push(`${a.sinNumero} celda(s) de ganancia de ${a.y} en ANALISIS BALANCE GENERAL tienen texto y no se sumaron.`);
    const celda = (valor) => ({ valor, estado: 'ok', origen: null });
    const anio = {
      esAnio: true, y: a.y, etiqueta: String(a.y), negocios,
      ganancia: celda(ganancia), gastos: celda(redondear(totalGastos)), sobrante: celda(redondear(ganancia - totalGastos)),
      categorias: [...categorias.values()].sort((x, y) => y.total - x.total),
      registrosGastos: delAnioG.length, mesesConGanancia: a.meses.size, avisos,
      // Promedio mensual: año en curso ÷ mes actual (dic = 12); años pasados ÷ 12.
      mesesPromedio: mesesParaPromedio(a.y, hoy),
    };
    // Comprobación con el resumen anual de tu hoja (AÑO / TOTAL GANANCIA / TOTAL GASTOS), si lo trae.
    const r = salida.resumenAnual?.find((x) => x.y === a.y);
    if (r) {
      anio.cuadraHoja = (r.ganancia === null || Math.abs(r.ganancia - ganancia) < 0.01) && (r.gastos === null || Math.abs(r.gastos - totalGastos) < 0.01);
      if (!anio.cuadraHoja) avisos.push(`Tu hoja marca para ${a.y} ganancia ${dinero(r.ganancia)} y gastos ${dinero(r.gastos)}; el panel suma ${dinero(ganancia)} y ${dinero(totalGastos)}.`);
    }
    resultado.push(anio);
  }
  return resultado;
}

/** Nombre único de una categoría: sin distinguir mayúsculas/acentos/espacios y con los sinónimos de CATEGORIAS_IGUALES. */
export function nombreCategoria(motivo) {
  if (vacio(motivo)) return 'Sin motivo';
  const n = normalizar(motivo);
  const equivalencias = Object.fromEntries(Object.entries(CATEGORIAS_IGUALES).map(([a, b]) => [normalizar(a), normalizar(b)]));
  return equivalencias[n] ?? n;
}

/**
 * Pagos fijos de cada mes y el día máximo para anotarlos en GASTOS PERSONALES
 * (MOTIVO, con los sinónimos de CATEGORIAS_IGUALES: WIFI = INTERNET CASA) — 21-dic-2026.
 */
export const PAGOS_FIJOS = [
  { nombre: 'Renta de la casa', categoria: 'RENTA CASA', limite: 3, cuando: 'los primeros 3 días del mes' },
  { nombre: 'Internet', categoria: 'INTERNET CASA', limite: 15, cuando: 'a más tardar el 15' },
  { nombre: 'Plan celular', categoria: 'PLAN CELULAR', limite: 28, cuando: 'a más tardar el 28' },
];
const MESES_AUX = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
/**
 * Pagos fijos del mes en curso que ya pasaron su día límite y no tienen ningún gasto
 * anotado con su MOTIVO (por FECHA en el mes o por AUX «MES AAAA»). Sin registros de
 * gastos (null/undefined) no se avisa nada: sin dato no es «sin pagar».
 */
export function pagosFijosPendientes(registros, hoy) {
  if (!Array.isArray(registros) || !hoy?.y || !hoy?.m || !hoy?.d) return [];
  const aux = normalizar(`${MESES_AUX[hoy.m - 1]} ${hoy.y}`);
  const inicio = idxDesdeYMD(hoy.y, hoy.m, 1);
  const delMes = (r) => {
    if (normalizar(r.mes) === aux) return true;
    const i = typeof r.fecha === 'number' ? idxDesdeSerial(r.fecha) : null;
    return i !== null && i >= inicio && i <= hoy.idx;
  };
  return PAGOS_FIJOS.filter((p) => hoy.d > p.limite).filter((p) => !registros.some((r) =>
    typeof r.cantidad === 'number' && r.cantidad > 0 && nombreCategoria(r.motivo) === normalizar(p.categoria) && delMes(r)))
    .map((p) => ({ ...p, diasTarde: hoy.d - p.limite }));
}

const redondear = (v) => Math.round(v * 100) / 100;
const capitalizarNombre = (n) => n;

/** Tabla «AÑO | TOTAL … | TOTAL GANANCIA | TOTAL GASTOS» de DASHBOARD BALANCE GENERAL. */
function resumenAnual(filas) {
  const f = filas.findIndex((x) => (x ?? []).some((v) => normalizar(v) === 'ANO') && (x ?? []).some((v) => normalizar(v) === 'TOTAL GANANCIA'));
  if (f < 0) return [];
  const enc = filas[f].map(normalizar);
  const cA = enc.indexOf('ANO'); const cG = enc.indexOf('TOTAL GANANCIA'); const cS = enc.indexOf('TOTAL GASTOS');
  const salida = [];
  for (let k = f + 1; k < filas.length; k++) {
    const y = Number(filas[k]?.[cA]);
    if (!Number.isInteger(y) || y < 2000) break;
    const num = (c) => { const v = c >= 0 ? importe(filas[k]?.[c]) : null; return typeof v === 'number' && !Number.isNaN(v) ? v : null; };
    salida.push({ y, ganancia: num(cG), gastos: num(cS) });
  }
  return salida;
}

export function modeloFinanzas({ gastos }, hoy) {
  const avisos = [];
  const salida = { disponible: !!gastos?.rangos, avisos, meses: [], negocios: [] };
  if (!gastos?.rangos) return salida;
  const filas = gastos.rangos.balance ?? [];
  const inicio = inicioRango(ARCHIVOS.gastos.rangos.balance);
  const enc = buscarFilaEncabezado(filas, ['MES', 'GANANCIA MENSUAL', 'GASTOS PERSONALES', 'SOBRANTE MENSUAL']);
  if (enc < 0) {
    avisos.push({ texto: 'No encontré la tabla MES / GANANCIA MENSUAL / GASTOS PERSONALES / SOBRANTE MENSUAL en DASHBOARD BALANCE GENERAL.', tipo: 'lectura' });
    salida.estado = 'no-encontrado';
    return salida;
  }
  const encabezados = (filas[enc] ?? []).map(normalizar);
  const colMes = encabezados.indexOf('MES');
  const colGanancia = encabezados.indexOf('GANANCIA MENSUAL');
  const colGastos = encabezados.indexOf('GASTOS PERSONALES');
  const colSobrante = encabezados.indexOf('SOBRANTE MENSUAL');
  // Las columnas entre MES y GANANCIA MENSUAL son los negocios (NAYARSOUND, ST, ...).
  const negocios = [];
  for (let c = colMes + 1; c < colGanancia; c++) {
    if (!vacio(filas[enc][c])) negocios.push({ col: c, nombre: String(filas[enc][c]).trim() });
  }
  salida.negocios = negocios.map((n) => n.nombre);
  const pestana = 'DASHBOARD BALANCE GENERAL';
  const a1 = (fila, col) => `${letraColumna(inicio.col + col)}${fila}`;
  for (let f = enc + 1; f < filas.length; f++) {
    const fila = filas[f] ?? [];
    if (vacio(fila[colMes])) break;
    const filaHoja = inicio.fila + f;
    const mes = leerEtiquetaMes(fila[colMes]);
    const celda = (col) => ({ ...numeroCelda(fila[col]), origen: hacerOrigen(gastos, 'balance', pestana, a1(filaHoja, col)) });
    const registro = {
      etiqueta: String(fila[colMes]).trim(), y: mes?.y ?? null, m: mes?.m ?? null, fila: filaHoja,
      negocios: negocios.map((n) => ({ nombre: n.nombre, ...celda(n.col) })),
      ganancia: celda(colGanancia), gastos: celda(colGastos), sobrante: celda(colSobrante),
      avisos: [],
    };
    const { ganancia: g, gastos: s, sobrante: r } = registro;
    if (g.valor !== null && s.valor !== null && r.valor !== null && Math.abs(g.valor - s.valor - r.valor) > 0.005) {
      registro.avisos.push(`El sobrante (${dinero(r.valor)}) no es ganancia − gastos (${dinero(g.valor - s.valor)}).`);
    }
    const sumaNegocios = registro.negocios.reduce((t, n) => t + (n.valor ?? 0), 0);
    if (g.valor !== null && registro.negocios.every((n) => n.valor !== null) && Math.abs(sumaNegocios - g.valor) > 0.005) {
      registro.avisos.push(`La ganancia (${dinero(g.valor)}) no es la suma de los negocios (${dinero(sumaNegocios)}).`);
    }
    for (const [nombre, c] of [['Ganancia', g], ['Gastos', s], ['Sobrante', r], ...registro.negocios.map((n) => [n.nombre, n])]) {
      if (c.estado === 'error') registro.avisos.push(`${nombre}: la celda muestra ${c.texto}.`);
      if (c.estado === 'vacia') registro.avisos.push(`${nombre}: celda vacía (no se muestra como cero).`);
      if (c.estado === 'texto') registro.avisos.push(`${nombre}: la celda tiene texto («${c.texto}»), no un número.`);
    }
    salida.meses.push(registro);
  }
  const actual = etiquetaMes(hoy.y, hoy.m);
  salida.indiceActual = salida.meses.findIndex((m) => normalizar(m.etiqueta) === normalizar(actual));
  if (salida.indiceActual < 0 && salida.meses.length) {
    avisos.push({ texto: `La tabla mensual de tu hoja no incluye ${actual}. Se muestra el último mes disponible.`, tipo: 'mes' });
  }

  // Detalle de gastos por categoría (MOTIVO) — misma regla que la hoja:
  // SUMIF de CANTIDAD donde AUX = mes; los montos con texto no se suman.
  const filasGastos = gastos.rangos.gastos ?? [];
  const inicioG = inicioRango(ARCHIVOS.gastos.rangos.gastos);
  const encG = buscarFilaEncabezado(filasGastos, ['CANTIDAD', 'MOTIVO', 'AUX']);
  if (encG >= 0) {
    const { registros } = tablaPorEncabezados(filasGastos, encG, {
      fecha: 'FECHA', cantidad: 'CANTIDAD', motivo: 'MOTIVO', con: 'GASTADO CON', mes: 'AUX',
    }, inicioG);
    salida.gastosRegistros = registros;
    // Último gasto registrado (fecha más reciente con cantidad): para saber si la captura va al día.
    const fechas = registros.filter((r) => typeof r.cantidad === 'number' && typeof r.fecha === 'number').map((r) => idxDesdeSerial(r.fecha)).filter((i) => i !== null && i <= hoy.idx);
    salida.ultimoGasto = fechas.length ? Math.max(...fechas) : null;
    for (const mes of salida.meses) {
      const clave = mes.etiqueta.toUpperCase();
      const delMes = registros.filter((r) => String(r.mes).toUpperCase() === clave);
      const casi = registros.filter((r) => String(r.mes).toUpperCase() !== clave && normalizar(r.mes) === normalizar(mes.etiqueta));
      const sinNumero = delMes.filter((r) => typeof r.cantidad !== 'number');
      const categorias = new Map();
      for (const r of delMes) {
        if (typeof r.cantidad !== 'number') continue;
        const nombre = nombreCategoria(r.motivo);
        const c = categorias.get(nombre) ?? { nombre, total: 0, registros: 0 };
        c.total += r.cantidad; c.registros += 1;
        categorias.set(nombre, c);
      }
      mes.categorias = [...categorias.values()].sort((a, b) => b.total - a.total);
      mes.registrosGastos = delMes.length;
      const sumaCat = mes.categorias.reduce((t, c) => t + c.total, 0);
      mes.gastosCuadran = mes.gastos.valor === null ? null : Math.abs(sumaCat - mes.gastos.valor) < 0.005;
      if (mes.gastosCuadran === false) {
        mes.avisos.push(`Las categorías suman ${dinero(sumaCat)} y la hoja muestra ${dinero(mes.gastos.valor)} de gastos.`);
      }
      if (sinNumero.length) mes.avisos.push(`${sinNumero.length} gasto(s) de este mes tienen texto en CANTIDAD y tu hoja no los suma.`);
      if (casi.length) mes.avisos.push(`${casi.length} gasto(s) tienen el mes escrito con espacios o acentos distintos y tu hoja no los suma.`);
    }
  } else {
    avisos.push({ texto: 'No encontré los encabezados CANTIDAD / MOTIVO / AUX en ANALISIS GASTOS PERSONALES; no hay desglose por categoría.', tipo: 'lectura' });
  }
  salida.resumenAnual = resumenAnual(filas);
  salida.anios = finanzasPorAnio(gastos, salida, hoy);
  salida.pagosFijos = salida.gastosRegistros ? pagosFijosPendientes(salida.gastosRegistros, hoy) : [];
  return salida;
}

// ---------------------------------------------------------------- Inicio

export function ordenarPendientes(lista) {
  return [...lista].sort((a, b) => (RANGO_URGENCIA[a.urgencia] - RANGO_URGENCIA[b.urgencia])
    || ((a.fechaIdx ?? Infinity) - (b.fechaIdx ?? Infinity))
    || ((b.monto ?? 0) - (a.monto ?? 0))
    || String(a.titulo).localeCompare(String(b.titulo), 'es'));
}

export function construirModelo(fuentes, hoy) {
  const nayarsound = modeloNayarsound(fuentes, hoy.idx, hoy.minuto ?? null);
  nayarsound.telefonos = telefonosDjs(fuentes.agenda);
  const prestamos = modeloPrestamos(fuentes, hoy.idx);
  const finanzas = modeloFinanzas(fuentes, hoy);
  const st = modeloST(fuentes.st, hoy);
  if (st.disponible) st.url = fuentes.st.demo ? null : urlHoja(fuentes.st.id, fuentes.st.meta?.pestanas?.DASHBOARD);
  if (st.disponible) st.urlVentas = fuentes.st.demo ? null : urlHoja(fuentes.st.id, fuentes.st.meta?.pestanas?.['HOJA DE VENTAS']);

  // Un pendiente = una acción concreta; si se repite (misma clave), cuenta una vez.
  const unicos = new Map();
  let duplicados = 0;
  for (const p of [...nayarsound.pendientes, ...prestamos.pendientes]) {
    if (unicos.has(p.id)) { duplicados += 1; continue; }
    unicos.set(p.id, p);
  }
  const pendientes = ordenarPendientes([...unicos.values()]);
  const conteo = Object.fromEntries(URGENCIAS.map((u) => [u, 0]));
  for (const p of pendientes) conteo[p.urgencia] += 1;

  const dias = nayarsound.agenda?.dias ?? [];
  const eventosDe = (idx) => dias.find((d) => d.idx === idx)?.eventos ?? 0;
  const mesActual = finanzas.indiceActual >= 0 ? finanzas.meses[finanzas.indiceActual]
    : finanzas.meses[finanzas.meses.length - 1] ?? null;

  return {
    hoy,
    pendientes,
    conteo,
    duplicados,
    eventos: { hoy: eventosDe(hoy.idx), manana: eventosDe(hoy.idx + 1), agendaDisponible: !!nayarsound.agenda },
    mesActual,
    nayarsound,
    prestamos,
    finanzas,
    st,
  };
}

/**
 * DIA FINAL para marcar LIQUIDADO un préstamo de cliente: el día en que el
 * interés generado (CANTIDAD·INT/MES/30 por día, contando el día de inicio)
 * iguala lo que ya pagó, para que INT RESTANTE quede en 0. Sin pagos: hoy.
 */
export function diaFinalLiquidacion({ inicioIdx, capital, tasa, pagado, hoyIdx }) {
  const diario = capital * tasa / 30;
  if (!(diario > 0) || !(pagado > 0)) return { idx: hoyIdx, dias: hoyIdx - inicioIdx + 1, interes: Math.max(0, hoyIdx - inicioIdx + 1) * (diario || 0) };
  const dias = Math.max(1, Math.round(pagado / diario));
  return { idx: inicioIdx + dias - 1, dias, interes: dias * diario };
}

/**
 * Renovación de un préstamo de cliente, como la haces a mano (ops 187 → 196 → 204 de PQ):
 * del abono, primero el interés de los meses que no ha pagado (PAGO MES × meses, hasta
 * el vencimiento más cercano a hoy) y el resto a capital. La op. vieja queda LIQUIDADO con
 * DIA FINAL tal que el interés generado = lo pagado (INT RESTANTE 0) y se abre una op.
 * nueva por capital − abono a capital, desde ese vencimiento y con compromiso un mes después.
 * tipo: 'interes' (no alcanza a capital: pago normal), 'renovar' o 'liquidado' (cubre todo).
 */
export function planRenovacion({ inicioIdx, capital, tasa, pagoMes, pagadoPrevio = 0, abono, hoyIdx }) {
  const M = typeof pagoMes === 'number' && pagoMes > 0 ? pagoMes : capital * tasa;
  if (![inicioIdx, capital, tasa, abono, hoyIdx].every((v) => Number.isFinite(v)) || !(M > 0)) return null;
  let k = 1;
  while (mesMasIdx(inicioIdx, k + 1) <= hoyIdx || Math.abs(mesMasIdx(inicioIdx, k + 1) - hoyIdx) < Math.abs(mesMasIdx(inicioIdx, k) - hoyIdx)) k += 1;
  const cubiertos = Math.floor((pagadoPrevio + 0.5) / M);
  const meses = Math.max(1, k - cubiertos);
  const interes = Math.round(M * meses * 100) / 100;
  if (!(abono > interes + 0.5)) return { tipo: 'interes', interes, meses };
  const aCapital = Math.round((abono - interes) * 100) / 100;
  const nuevo = Math.round(capital - aCapital);
  const fin = diaFinalLiquidacion({ inicioIdx, capital, tasa, pagado: pagadoPrevio + interes, hoyIdx });
  const nuevoInicioIdx = mesMasIdx(inicioIdx, cubiertos + meses);
  const base = { interes, meses, aCapital, diaFinalIdx: fin.idx, dias: fin.dias, periodoIni: mesMasIdx(inicioIdx, cubiertos + meses - 1), periodoFin: nuevoInicioIdx };
  if (nuevo <= 0) return { tipo: 'liquidado', ...base, aCapital: Math.min(aCapital, capital), deMas: Math.max(0, -nuevo), nuevo: 0 };
  return { tipo: 'renovar', ...base, nuevo, nuevoInicioIdx, compromisoIdx: mesMasIdx(nuevoInicioIdx, 1) };
}

/**
 * Periodos de publicidad del 26 al 26 (como DATA!G de NAYARSOUND), desde el
 * 26-sep-2025 hasta el que ya empezó (inicio ≤ hoy), del más reciente al más viejo.
 * { inicioIdx, finIdx, etiqueta: «26 nov 2026 – 26 dic 2026» }
 */
export function periodosPublicidad(hoyIdx) {
  const cortos = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const salida = [];
  let y = 2025; let m = 9;
  while (idxDesdeYMD(y, m, 26) <= hoyIdx) {
    const y2 = m === 12 ? y + 1 : y; const m2 = m === 12 ? 1 : m + 1;
    salida.push({ inicioIdx: idxDesdeYMD(y, m, 26), finIdx: idxDesdeYMD(y2, m2, 26), etiqueta: `26 ${cortos[m - 1]} ${y} – 26 ${cortos[m2 - 1]} ${y2}` });
    y = y2; m = m2;
  }
  return salida.reverse();
}

/**
 * Reparto de la publicidad de Tepic (misma fórmula que GASTOS!D4:E4 y DATA!J:L de
 * NAYARSOUND): eventos REALIZADOS con fecha > inicio y ≤ fin.
 *  Peso JORGE / PAUL = GANANCIA 2 de los eventos con SONIDO DE ese socio × 2.
 *  Peso OTROS = GANANCIA 2 de eventos en TEPIC cuyo DJ no es JORGE ni PAUL.
 *  Publicidad de cada uno = total × peso / suma de pesos; al socio le toca el 50%.
 *  Venta generada: TOTAL EVENTO (socios) y GANANCIA (otros).
 */
export function repartoPublicidad(registros, { inicioIdx, finIdx }, total) {
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const acc = { JORGE: { venta: 0, peso: 0, eventos: 0 }, PAUL: { venta: 0, peso: 0, eventos: 0 }, OTROS: { venta: 0, peso: 0, eventos: 0 } };
  for (const r of registros ?? []) {
    if (typeof r.idx !== 'number' || !(r.idx > inicioIdx && r.idx <= finIdx) || normalizar(r.realizado) !== 'SI') continue;
    const sonido = normalizar(r.sonido);
    if (sonido === 'JORGE' || sonido === 'PAUL') {
      acc[sonido].venta += n(r.total); acc[sonido].peso += n(r.ganancia2) * 2; acc[sonido].eventos += 1;
    }
    const dj = normalizar(r.dj);
    if (normalizar(r.ciudad).includes('TEPIC') && dj !== 'JORGE' && dj !== 'PAUL') {
      acc.OTROS.venta += n(r.ganancia); acc.OTROS.peso += n(r.ganancia2); acc.OTROS.eventos += 1;
    }
  }
  const suma = Math.max(1, acc.JORGE.peso + acc.PAUL.peso + acc.OTROS.peso);
  const t = typeof total === 'number' && Number.isFinite(total) ? total : null;
  const parte = (k) => ({ ...acc[k], publicidad: t === null ? null : (t * acc[k].peso) / suma, corresponde: t === null ? null : (t * acc[k].peso) / suma / 2 });
  return { total: t, ventas: acc.JORGE.venta + acc.PAUL.venta + acc.OTROS.venta, JORGE: parte('JORGE'), PAUL: parte('PAUL'), OTROS: parte('OTROS') };
}

/**
 * Pago a Amal (atención al cliente), como GASTOS › PAGO AMAL (J4): el total del mes
 * se reparte por número de eventos del mes (todos, realizados o no) según SONIDO DE;
 * Jorge y Paul pagan la mitad de lo suyo. Meses del más reciente al más viejo.
 */
export function mesesAmal(registros, hoy) {
  const claves = new Set();
  for (const r of registros ?? []) {
    if (typeof r.idx !== 'number') continue;
    const { y, m } = ymdDesdeIdx(r.idx);
    if (y * 12 + m <= hoy.y * 12 + hoy.m) claves.add(y * 12 + (m - 1));
  }
  return [...claves].sort((a, b) => b - a).map((k) => ({ y: Math.floor(k / 12), m: (k % 12) + 1 }));
}

export function repartoAmal(registros, { y, m }, total) {
  const cuenta = { OSVALDO: 0, JORGE: 0, PAUL: 0 };
  let eventos = 0;
  for (const r of registros ?? []) {
    if (typeof r.idx !== 'number') continue;
    const f = ymdDesdeIdx(r.idx);
    if (f.y !== y || f.m !== m) continue;
    eventos += 1;
    const s = normalizar(r.sonido);
    if (s in cuenta) cuenta[s] += 1;
  }
  const t = typeof total === 'number' && Number.isFinite(total) ? total : null;
  const pago = (k) => (t === null ? null : (t * cuenta[k]) / Math.max(1, eventos));
  const de = (k) => ({ eventos: cuenta[k], pago: pago(k), mitad: pago(k) === null ? null : pago(k) / 2 });
  return { total: t, eventos, OSVALDO: de('OSVALDO'), JORGE: de('JORGE'), PAUL: de('PAUL') };
}

/** Mensaje para WhatsApp, igual al de GASTOS!J4. */
export function mensajeAmal({ y, m }, rep) {
  const meses = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
  const f = (v) => `$${Math.round(v ?? 0).toLocaleString('en-US')}`;
  return [
    `📅 *RESUMEN DE ATENCION AL CLIENTE — ${meses[m - 1]} ${y}*`, '',
    '👤 *OSVALDO*', `• Pago total: ${f(rep.OSVALDO.pago)}`, '',
    '👤 *JORGE*', `• Pago total: ${f(rep.JORGE.pago)}`, `• Pago/2: ${f(rep.JORGE.mitad)}`, '',
    '👤 *PAUL*', `• Pago total: ${f(rep.PAUL.pago)}`, `• Pago/2: ${f(rep.PAUL.mitad)}`,
  ].join('\n');
}

/** Mensaje para WhatsApp, igual al de GASTOS!D4 / E4. */
export function mensajePublicidad(socio, etiqueta, rep) {
  const f = (v) => `$${Math.round(v).toLocaleString('en-US')}`;
  const p = rep[socio];
  return [
    '📣 *RESUMEN DE PUBLICIDAD* 📣',
    `🗓️ *PERIODO:* ${etiqueta.toUpperCase()}`,
    `💰 *TOTAL DE PUBLICIDAD:* ${f(rep.total ?? 0)}`,
    `📊 *TOTAL DE VENTAS:* ${f(rep.ventas)}`,
    '',
    `👤 *${socio}*`,
    `💵 *VENTA GENERADA:* ${f(p.venta)}`,
    `💰 *PUBLICIDAD DE TUS EVENTOS:* ${f(p.publicidad ?? 0)}`,
    `🤝 *TE CORRESPONDE (50%):* ${f(p.corresponde ?? 0)}`,
  ].join('\n');
}

/**
 * Filas para NAYARSOUND › GASTOS (C FECHA, D DUEÑO, E CIUDAD, F TIPO, G CONCEPTO, H TOTAL)
 * del gasto en ads de Tepic de un periodo: Jorge y Paul con su publicidad COMPLETA
 * (la hoja ya asume que la mitad es de Osvaldo) y Osvaldo con el restante.
 * Fecha = fin del periodo (serial de Sheets). Centavos redondeados; las tres suman el total.
 * Un dueño con $0 no lleva fila.
 */
export function filasGastoPublicidad(rep, finIdx) {
  if (!rep || typeof rep.total !== 'number' || !(rep.total > 0)) return [];
  const c = (v) => Math.round((v ?? 0) * 100) / 100;
  const jorge = c(rep.JORGE?.publicidad); const paul = c(rep.PAUL?.publicidad);
  const osvaldo = c(rep.total - jorge - paul);
  const serial = finIdx + 25569;
  return [['JORGE', jorge], ['PAUL', paul], ['OSVALDO', osvaldo]]
    .filter(([, v]) => v > 0)
    .map(([d, v]) => [serial, d, 'TEPIC', 'PUBLICIDAD', 'ADS', v]);
}

/**
 * Dónde escribir en GASTOS. `cuadricula` = GASTOS!B10:I (fila 10 = encabezados).
 * Revisa que los encabezados sigan en su lugar, busca filas de PUBLICIDAD · TEPIC con la
 * misma fecha (para no anotar doble) y devuelve la primera fila después del último
 * renglón con datos en C:H. Lanza un Error con el motivo si algo no cuadra.
 */
export function ubicarEnGastos(cuadricula, filas) {
  const enc = (cuadricula?.[0] ?? []).map((x) => normalizar(x));
  const esperado = ['FECHA', 'DUENO', 'CIUDAD', 'TIPO', 'CONCEPTO', 'TOTAL'];
  if (esperado.some((e, i) => enc[i + 1] !== e)) throw new Error(`GASTOS cambió de columnas (esperaba ${esperado.join(', ')} en C:H). No se escribió nada.`);
  const serial = filas[0]?.[0];
  let ultima = 10;
  const repetidas = [];
  (cuadricula ?? []).slice(1).forEach((f, i) => {
    const fila = 11 + i;
    const datos = (f ?? []).slice(1, 7);
    if (datos.some((v) => v !== '' && v !== null && v !== undefined)) ultima = fila;
    if (Math.floor(Number(f?.[1])) === serial && normalizar(f?.[3]) === 'TEPIC' && normalizar(f?.[4]) === 'PUBLICIDAD') repetidas.push(fila);
  });
  if (repetidas.length) throw new Error(`Ya hay publicidad de Tepic anotada con esa fecha en GASTOS (fila ${repetidas.join(', ')}). No se escribió nada.`);
  return ultima + 1;
}
