/**
 * AGENDA NAYARSOUND · interfaz para Amal
 *
 * Se instala DENTRO de la hoja «AMAL AGENDA» (Extensiones > Apps Script).
 * La hoja sigue siendo la base de datos: esta app lee y escribe en la tabla
 * «TABLA AGENDA» de la pestaña AGENDA. No cambia colores. Solo quita un evento de la
 * tabla cuando se pide con «Eliminar» (lo que está fuera de la tabla no se mueve).
 *
 * Requiere el servicio avanzado «Google Sheets API» (en el editor:
 * Servicios > + > Google Sheets API > Agregar). Ver README.md.
 */

// Versión de este archivo. SÚBELA EN CADA CAMBIO: la copia instalada en Apps Script
// descarga este archivo de GitHub y lo usa solo si su versión es más nueva que la suya.
const VERSION_SERVIDOR = 20;

const CONFIG = {
  TABLA: 'TABLA AGENDA', // nombre de la tabla de eventos
  DIAS_ATRAS: 7,         // días ya pasados que la lista puede mostrar (Finalizados: todo el mes pasado y el actual)
  DIAS_DJ: 180,          // para saber qué DJs trabajan en cada ciudad: eventos desde hace estos días
  ID_HOJA: '',           // vacío = la hoja donde está instalado; en un proyecto aparte, el ID de AMAL AGENDA
  // La página se descarga de GitHub cada vez que se abre: así los cambios llegan solos,
  // sin pegar código ni publicar otra versión. Si GitHub no responde, se usa el archivo Index.
  // Vacío = usar siempre el archivo Index de este proyecto.
  URL_PAGINA: 'https://raw.githubusercontent.com/osvaldoh096-a11y/nayarsound---mapa-/claude/elegant-pascal-2veuyu/agenda-amal/Index.html',
  // El servidor también se actualiza solo: se descarga de aquí. Si GitHub no responde o el
  // código trae errores, se usa la copia instalada. Vacío = usar siempre la copia instalada.
  URL_SERVIDOR: 'https://raw.githubusercontent.com/osvaldoh096-a11y/nayarsound---mapa-/claude/elegant-pascal-2veuyu/agenda-amal/Codigo.gs',
  // Ícono de la pestaña del navegador (y del acceso directo). Vacío = el de Apps Script.
  URL_ICONO: 'https://raw.githubusercontent.com/osvaldoh096-a11y/nayarsound---mapa-/claude/elegant-pascal-2veuyu/agenda-amal/icono.png',
  MINUTOS_CACHE: 1,      // cuánto tiempo se reutiliza lo descargado (página y servidor)
  FILAS_ABAJO: 50,       // filas debajo de la tabla que se revisan por eventos que quedaron fuera de ella
};

// DJ CERCANO (como en el MAPA): qué DJ queda más cerca de un evento, por ruta real por calle,
// y si está libre a esa hora. Los DJs y sus ubicaciones salen de la pestaña DATA (P = CIUDAD,
// Q = NOMBRE, R = COORDENADAS, desde la fila 3). La ruta se calcula con OpenRouteService; su
// clave NO va en este archivo: se guarda en Apps Script > Configuración del proyecto >
// Propiedades de la secuencia de comandos, con el nombre ORS_KEY. Sin clave (o si falla) se usan
// OSRM y Google; solo si todos fallan se usa la distancia en línea recta y se avisa.
const DJ_CERCANO = {
  HOJA: 'DATA',
  FILA: 3, COL_CIUDAD: 16, COL_NOMBRE: 17, COL_COORD: 18, ULTIMA_FILA: 500,
  COL_TELEFONO: 20,       // P:T = CIUDAD, NOMBRE, COORDENADAS, SONIDO, TELEFONO (encabezados en la fila 2)
  TRASLADO_MIN: 60,       // colchón entre el fin de un evento y el inicio del siguiente
  MAX_DESTINOS: 50,       // cuántos DJs se mandan a calcular ruta (los más cercanos en línea recta)
  PROPIEDAD_CLAVE: 'ORS_KEY',
  URL_MATRIZ: 'https://api.openrouteservice.org/v2/matrix/driving-car',
  URL_RUTA: 'https://api.openrouteservice.org/v2/directions/driving-car',
  // Si OpenRouteService falla (o no hay clave): OSRM (calles de OpenStreetMap, sin clave) y luego
  // Google (el servicio Maps de Apps Script, uno por DJ). Solo si todos fallan se usa la línea recta.
  URL_OSRM: 'https://router.project-osrm.org',
  MAX_GOOGLE: 8,          // DJs que se calculan con Google (los más cercanos en línea recta)
  MAX_LINKS: 15,          // links cortos que se resuelven por día en el MAPA (lo resuelto se guarda 6 h)
};
// Zonas de cada ciudad (las mismas del MAPA): centro y medio ancho en km. Con ellas se detecta la
// ciudad de una ubicación cuando el formulario aún no la tiene.
const ZONAS_CIUDAD = {
  TEPIC: { lat: 21.5041, lng: -104.8946, km: 8 },
  GUADALAJARA: { lat: 20.6597, lng: -103.3496, km: 20 },
  LEON: { lat: 21.1250, lng: -101.6860, km: 15 },
  QUERETARO: { lat: 20.5888, lng: -100.3899, km: 15 },
  MONTERREY: { lat: 25.6866, lng: -100.3161, km: 20 },
};
// Cuando este código corre descargado de GitHub, la copia instalada le pasa el ID de la hoja.
if (typeof AJUSTES_INSTALADOS !== 'undefined' && AJUSTES_INSTALADOS) CONFIG.ID_HOJA = AJUSTES_INSTALADOS.ID_HOJA;

// Campos que la interfaz escribe: clave → nombre de la columna en la tabla.
const CAMPOS = {
  fechaAnticipo: 'FECHA ANTICIPO',
  sonidoDe: 'SONIDO DE',
  ciudad: 'CIUDAD',
  dj: 'DJ',
  tipoSonido: 'TIPO SONIDO',
  fecha: 'FECHA',
  tipoEvento: 'TIPO EVENTO',
  inicio: 'INICIO DEL EVENTO',
  horas: 'TOT.HORAS',
  telefono: 'CLIENTE',
  musica: 'TIPO MUSICA',
  domicilio: 'DOMICILIO',
  total: 'TOTAL EVENTO',
  anticipo: 'ANTICIPO',
  gasolina: 'GASOLINA',
  coordenadas: 'COORDENADAS',
  bloqueado: 'BLOQUEADO',
  horasExtra: 'Horas Extra',
  factura: 'FACTURA',
  nombre: 'NOMBRE CLIENTE',
};

// Columnas con fórmula: se leen, nunca se escriben.
const FORMULAS = {
  realizado: 'REALIZADO',
  op: 'OP',
};

const TIPO = {
  fechaAnticipo: 'fecha',
  fecha: 'fecha',
  inicio: 'hora',
  horas: 'numero',
  telefono: 'telefono',
  total: 'numero',
  anticipo: 'numero',
  gasolina: 'numero',
  horasExtra: 'numero',
  bloqueado: 'si',
  factura: 'si',
};

// Columnas con lista desplegable en la tabla.
const LISTAS = ['sonidoDe', 'ciudad', 'dj', 'tipoSonido', 'tipoEvento', 'horasExtra'];

// Lo mismo que la hoja revisa en sus avisos (DJ, hora, total) más lo básico.
const OBLIGATORIOS = {
  fecha: 'Fecha del evento',
  inicio: 'Hora de inicio',
  horas: 'Horas del evento',
  ciudad: 'Ciudad',
  sonidoDe: 'Sonido de',
  dj: 'DJ',
  telefono: 'Teléfono del cliente',
  total: 'Total del evento',
};

// Con esto se reconoce un evento aunque la hoja se haya reordenado.
const CAMPOS_HUELLA = ['fecha', 'ciudad', 'telefono', 'inicio', 'dj', 'total', 'sonidoDe'];

const MAX_TEXTO = 5000;

/* ------------------------------------------------------------------ */
/* Web app y menú                                                      */
/* ------------------------------------------------------------------ */

function doGet() {
  // La pestaña (título e ícono) la arma el servidor más nuevo: así esos cambios también llegan solos.
  try { return funcion_('salida')(); } catch (e) { /* servidor anterior: sin ícono */ }
  return HtmlService.createHtmlOutput(funcion_('pagina')())
    .setTitle('Agenda NayarSound')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** La página para el navegador: título, ícono de la pestaña y viewport. */
function salidaHtml_() {
  const out = HtmlService.createHtmlOutput(funcion_('pagina')())
    .setTitle('Agenda NayarSound')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  if (CONFIG.URL_ICONO) {
    try { out.setFaviconUrl(CONFIG.URL_ICONO); } catch (e) { /* sin ícono, la página abre igual */ }
  }
  return out;
}

/** HTML de la página: la versión más reciente de GitHub, o el archivo Index como respaldo. */
function paginaHtml_() {
  const respaldo = function () { return HtmlService.createHtmlOutputFromFile('Index').getContent(); };
  if (!CONFIG.URL_PAGINA) return respaldo();
  const cache = CacheService.getScriptCache();
  const guardada = leerEnPedazos_(cache, 'pagina');
  if (guardada) return guardada;
  try {
    const html = descargar_(CONFIG.URL_PAGINA);
    // Solo se usa si de verdad es esta página (no una página de error).
    if (html.indexOf('id="panelForm"') >= 0 && html.indexOf('google.script.run') >= 0) {
      guardarEnPedazos_(cache, 'pagina', html, CONFIG.MINUTOS_CACHE * 60);
      return html;
    }
  } catch (e) { /* sin conexión con GitHub: se usa el respaldo */ }
  return respaldo();
}

// La caché de Apps Script guarda hasta 100 KB por clave: la página (más grande) va en pedazos.
const PEDAZO_CACHE = 24000; // caracteres: aun con 4 bytes cada uno quedan menos de 100 KB

function guardarEnPedazos_(cache, clave, texto, segundos) {
  const valores = {};
  let n = 0;
  for (let i = 0; i < texto.length; n++) {
    let fin = Math.min(i + PEDAZO_CACHE, texto.length);
    const c = texto.charCodeAt(fin - 1);
    if (fin < texto.length && c >= 0xD800 && c <= 0xDBFF) fin--; // no partir un emoji en dos
    valores[clave + ':' + n] = texto.slice(i, fin);
    i = fin;
  }
  valores[clave + ':n'] = String(n);
  try { cache.putAll(valores, segundos); } catch (e) { /* sin caché: se descarga cada vez */ }
}

function leerEnPedazos_(cache, clave) {
  try {
    const n = Number(cache.get(clave + ':n'));
    if (!n) return null;
    const claves = [];
    for (let i = 0; i < n; i++) claves.push(clave + ':' + i);
    const pedazos = cache.getAll(claves);
    let texto = '';
    for (let i = 0; i < n; i++) {
      const p = pedazos[claves[i]];
      if (typeof p !== 'string') return null; // la caché soltó un pedazo: se vuelve a descargar
      texto += p;
    }
    return texto;
  } catch (e) {
    return null;
  }
}

/** Descarga un archivo de GitHub. «?v=minuto» evita la copia de 5 minutos que guarda GitHub. */
function descargar_(url) {
  const r = UrlFetchApp.fetch(url + (url.indexOf('?') < 0 ? '?' : '&') + 'v=' + Math.floor(Date.now() / 60000),
    { muteHttpExceptions: true, followRedirects: true });
  return r.getResponseCode() === 200 ? r.getContentText('UTF-8') : '';
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🎧 Agenda')
    .addItem('Abrir la interfaz de agenda', 'abrirInterfaz')
    .addToUi();
}

function abrirInterfaz() {
  const url = ScriptApp.getService().getUrl();
  const html = url
    ? '<p style="font-family:sans-serif"><a href="' + url + '" target="_blank">Abrir la agenda ↗</a></p>'
    : '<p style="font-family:sans-serif">Primero publica la app: Implementar &gt; Nueva implementación.</p>';
  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(html).setWidth(320).setHeight(110),
    'Agenda NayarSound'
  );
}

/* ------------------------------------------------------------------ */
/* Funciones que llama la interfaz                                     */
/* ------------------------------------------------------------------ */

// Lo que la página puede pedir. Cada entrada usa la versión más nueva del servidor (ver servidorRemoto_).
function obtenerDatos() { return funcion_('obtenerDatos')(); }
function guardarEvento(datos) { return funcion_('guardarEvento')(datos); }
/** Para funciones nuevas sin pegar código: la página puede llamar servidor('nombre', dato). */
function servidor(nombre, dato) { return funcion_(String(nombre))(dato); }

const API_PUBLICA = { obtenerDatos: obtenerDatos_, guardarEvento: guardarEvento_, eliminarEvento: eliminarEvento_, djCercano: djCercano_, optimizar: optimizar_, rechazo: anotarRechazo_, deshacerRechazo: deshacerRechazo_, djs: djs_, guardarDj: guardarDj_, quitarDj: quitarDj_, mapa: mapa_, rutaDj: rutaDj_, pagina: paginaHtml_, salida: salidaHtml_, porReagendar: porReagendar_, agregarEspera: agregarEspera_, espera: listaEspera_, estadoEspera: estadoEspera_, horasExtra: horasExtra_ };

function funcion_(nombre) {
  const api = servidorRemoto_() || API_PUBLICA;
  if (!Object.prototype.hasOwnProperty.call(api, nombre) || typeof api[nombre] !== 'function') {
    throw new Error('El servidor no tiene la función «' + nombre + '». Recarga la página.');
  }
  return api[nombre];
}

/**
 * El código de este archivo descargado de GitHub, si es una versión más nueva que la instalada.
 * Corre con los mismos permisos que la copia instalada (no puede pedir otros).
 */
let remoto_;
function servidorRemoto_() {
  if (remoto_ !== undefined) return remoto_;
  remoto_ = null;
  if (typeof AJUSTES_INSTALADOS !== 'undefined' || !CONFIG.URL_SERVIDOR) return null; // ya es la copia descargada
  try {
    const cache = CacheService.getScriptCache();
    let codigo = cache.get('servidor');
    if (codigo === null) {
      codigo = descargar_(CONFIG.URL_SERVIDOR) || '-';
      try { cache.put('servidor', codigo, CONFIG.MINUTOS_CACHE * 60); } catch (e) { /* demasiado grande para la caché */ }
    }
    const v = /const VERSION_SERVIDOR = (\d+);/.exec(codigo);
    if (!v || Number(v[1]) <= VERSION_SERVIDOR) return null;
    const api = new Function('AJUSTES_INSTALADOS', codigo + '\n;return API_PUBLICA;')({ ID_HOJA: CONFIG.ID_HOJA });
    if (api && typeof api.obtenerDatos === 'function' && typeof api.guardarEvento === 'function') remoto_ = api;
  } catch (e) {
    console.warn('Uso la copia instalada del servidor: ' + e.message);
  }
  return remoto_;
}

/** Lista de eventos (desde el día 1 del mes pasado, para Finalizados) y listas desplegables. */
function obtenerDatos_() {
  let t = leer_();
  if (t.abajo) {
    const candado = LockService.getDocumentLock() || LockService.getScriptLock();
    if (candado.tryLock(10000)) {
      try { t = absorberAbajo_(leer_()); } finally { candado.releaseLock(); }
    }
  }
  return respuesta_(t);
}

/**
 * Guarda un evento nuevo o editado.
 * datos = { fila?: número, huella?: texto, campos: { clave: valor } }
 */
function guardarEvento_(datos) {
  if (!datos || typeof datos !== 'object' || !datos.campos || typeof datos.campos !== 'object') {
    throw new Error('No llegaron los datos del evento.');
  }
  // En un proyecto aparte (no dentro de la hoja) no hay candado de documento: se usa el del proyecto.
  const candado = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!candado.tryLock(30000)) {
    throw new Error('Alguien más está guardando en la hoja. Espera unos segundos y vuelve a intentar.');
  }
  try {
    let t = leer_();
    const valores = convertir_(datos.campos, t.listas);
    const editar = !!datos.fila;
    // Reagendar: el evento sale de la lista POR REAGENDAR al quedar en la agenda.
    let espera = null;
    if (datos.reagendar && !editar) {
      espera = buscarEnEspera_(t, datos.reagendar);
    }
    t = absorberAbajo_(t);
    let fila;
    if (editar) {
      fila = localizar_(t, Number(datos.fila), String(datos.huella || ''));
    } else {
      fila = filaNueva_(t);
      t = leer_();
    }
    escribir_(t, fila, valores);
    if (!editar) copiarFormulas_(t, fila);
    SpreadsheetApp.flush();

    t = leer_();
    let aviso = '';
    try {
      if (ordenar_(t)) {
        SpreadsheetApp.flush();
        t = leer_();
      }
    } catch (e) {
      aviso = 'Se guardó, pero no pude ordenar la tabla por fecha. Ordénala desde la hoja.';
    }
    if (espera) {
      try {
        borrarDeEspera_(t, espera);
        SpreadsheetApp.flush();
        t = leer_();
      } catch (e) {
        aviso = 'Se agendó, pero no pude quitarlo de la lista POR REAGENDAR. Quítalo desde la hoja (fila ' + espera.fila + ').';
      }
    }
    return {
      ok: true,
      huella: huellaDeValores_(valores),
      aviso: aviso,
      datos: respuesta_(t),
    };
  } finally {
    candado.releaseLock();
  }
}

/**
 * Elimina un evento de la tabla, como si se borrara su renglón: los de abajo suben y la tabla
 * queda un renglón más corta, sin huecos. Solo se mueven celdas de la tabla (B:W); lo que hay
 * a un lado (Y:AC) no se toca. OP y REALIZADO son fórmulas por renglón y se recorren solas.
 * datos = { fila, huella } (la huella evita borrar otro evento si la hoja cambió).
 */
function eliminarEvento_(datos) {
  if (!datos || typeof datos !== 'object' || !datos.fila) throw new Error('No llegó el evento a eliminar.');
  const candado = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!candado.tryLock(30000)) {
    throw new Error('Alguien más está guardando en la hoja. Espera unos segundos y vuelve a intentar.');
  }
  try {
    const t = leer_();
    const fila = localizar_(t, Number(datos.fila), String(datos.huella || ''));
    const r = quitarDeTabla_(t, fila);
    return { ok: true, aviso: r.quedoVacio ? 'Se eliminó, pero quedó un renglón vacío en la tabla. Bórralo desde la hoja.' : '', datos: respuesta_(r.t) };
  } finally {
    candado.releaseLock();
  }
}

/**
 * FINALIZADOS: anota cuántas horas extra hubo (de la lista de la hoja: 1 a 5; vacío = ninguna).
 * Solo escribe esa celda. dato = { fila, huella, horas }.
 */
function horasExtra_(dato) {
  if (!dato || typeof dato !== 'object' || !dato.fila) throw new Error('No llegó el evento.');
  const texto = String(dato.horas === undefined || dato.horas === null ? '' : dato.horas).trim();
  const candado = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!candado.tryLock(30000)) {
    throw new Error('Alguien más está guardando en la hoja. Espera unos segundos y vuelve a intentar.');
  }
  try {
    let t = leer_();
    const fila = localizar_(t, Number(dato.fila), String(dato.huella || ''));
    let valor = '';
    if (texto !== '') {
      const lista = t.listas.horasExtra || [];
      const op = lista.find(function (o) { return normal_(o.valor) === normal_(texto); });
      if (!op) throw new Error('Horas extra: elige de la lista (' + lista.map(function (o) { return o.valor; }).join(', ') + ').');
      valor = isFinite(Number(op.valor)) && op.valor !== '' ? Number(op.valor) : texto_(op.valor);
    }
    const col = t.c0 + 1 + t.columnas.horasExtra;
    api_().Spreadsheets.Values.batchUpdate({
      valueInputOption: 'USER_ENTERED',
      data: [{ range: rangoA1_(t.hoja.title, fila, col, fila, col), values: [[valor]] }],
    }, t.id);
    SpreadsheetApp.flush();
    t = leer_();
    const ev = t.eventos.find(function (e) { return e.fila === fila; });
    const quien = ev && (ev.nombre || ev.telefono) ? ' · ' + (ev.nombre || ev.telefono) : '';
    return {
      ok: true,
      huella: ev ? huella_(ev) : '',
      mensaje: (valor === '' ? 'Sin horas extra' : '+' + valor + (Number(valor) === 1 ? ' hora extra' : ' horas extra')) + quien + ' ✅',
      datos: respuesta_(t),
    };
  } finally {
    candado.releaseLock();
  }
}

/** Saca de la tabla el evento de esa fila: los de abajo suben y la tabla queda un renglón más corta. */
function quitarDeTabla_(t, fila) {
  // 1) Vaciar sus datos (las fórmulas REALIZADO y OP se quedan).
  escribir_(t, fila, {});
  SpreadsheetApp.flush();
  t = leer_();

  // 2) Subir los de abajo: se ordena por FECHA desde ese renglón hasta el último lleno
  //    (ya estaban en orden, así que solo el renglón vacío baja al final).
  let ultimaLlena = 0;
  t.eventos.forEach(function (e) { if (!e.vacia) ultimaLlena = e.fila; });
  if (ultimaLlena > fila) {
    api_().Spreadsheets.batchUpdate({
      requests: [{
        sortRange: {
          range: {
            sheetId: t.hoja.sheetId,
            startRowIndex: fila - 1,
            endRowIndex: ultimaLlena,
            startColumnIndex: t.c0,
            endColumnIndex: t.c0 + t.nCols,
          },
          sortSpecs: [{ dimensionIndex: t.c0 + t.columnas.fecha, sortOrder: 'ASCENDING' }],
        },
      }],
    }, t.id);
    SpreadsheetApp.flush();
    t = leer_();
  }

  // 3) Quitar el último renglón de la tabla (ya vacío) y borrar sus fórmulas, para que quede
  //    libre como antes de agregar el evento. Si no quedó vacío, no se toca nada más.
  let quedoVacio = false;
  const ultimo = t.eventos[t.eventos.length - 1];
  if (ultimo && ultimo.vacia && t.filaFin > t.fila0) {
    const r = t.tabla.range;
    api_().Spreadsheets.batchUpdate({
      requests: [{
        updateTable: {
          table: {
            tableId: t.tabla.tableId,
            range: {
              sheetId: t.hoja.sheetId,
              startRowIndex: r.startRowIndex || 0,
              endRowIndex: t.filaFin - 1,
              startColumnIndex: t.c0,
              endColumnIndex: t.c0 + t.nCols,
            },
          },
          fields: 'range',
        },
      }],
    }, t.id);
    const vacios = [];
    for (let i = 0; i < t.nCols; i++) vacios.push('');
    api_().Spreadsheets.Values.batchUpdate({
      valueInputOption: 'USER_ENTERED',
      data: [{ range: rangoA1_(t.hoja.title, t.filaFin, t.c0 + 1, t.filaFin, t.c0 + t.nCols), values: [vacios] }],
    }, t.id);
    SpreadsheetApp.flush();
    t = leer_();
  } else {
    quedoVacio = true;
  }
  return { t: t, quedoVacio: quedoVacio };
}

/**
 * DJ CERCANO. dato = { fecha: serial, inicio: minutos desde las 0:00, horas, ubicacion: texto
 * (coordenadas o link de Google Maps, también corto), ciudad?, fila? (el evento que se edita,
 * para no compararlo consigo mismo) }.
 * Devuelve los DJs ordenados por tiempo de manejo (o por km si no hubo ruta real), cada uno con
 * DISPONIBLE / OCUPADO / 2º EVENTO para esa fecha y hora. El estado no cambia el orden.
 */
function djCercano_(dato) {
  if (!dato || typeof dato !== 'object') throw new Error('No llegaron los datos del evento.');
  const dia = Math.floor(Number(dato.fecha));
  const inicio = Number(dato.inicio);
  const horas = Number(dato.horas);
  const faltan = [];
  if (!isFinite(dia) || dia <= 0) faltan.push('fecha');
  if (dato.inicio === '' || dato.inicio === null || !isFinite(inicio) || inicio < 0 || inicio >= 1440) faltan.push('inicio');
  if (!isFinite(horas) || horas <= 0) faltan.push('horas');
  if (!String(dato.ubicacion || '').trim()) faltan.push('ubicación');
  if (faltan.length) throw new Error('Falta: ' + faltan.join(', ') + '.');

  const punto = ubicacion_(String(dato.ubicacion));
  if (!punto) throw new Error('No encontré la ubicación. Pega coordenadas (21.12, -101.64) o un link de Google Maps.');

  const t = leer_();
  const todos = djsConUbicacion_(t);
  if (!todos.length) throw new Error('No hay DJs con ubicación en la pestaña DATA (columnas P:R).');

  // Solo los DJs de la ciudad del evento (la elegida o, si no, la más cercana a la ubicación).
  // Nunca se ofrecen DJs de otra ciudad: si la ciudad no tiene DJs en DATA, la lista sale vacía.
  const detectada = !normal_(dato.ciudad);
  const ciudad = normal_(dato.ciudad) || ciudadDePunto_(punto);
  let pool = todos.filter(function (d) { return normal_(d.ciudad) === ciudad; });
  if (!pool.length) {
    return { punto: punto, ciudad: ciudad, detectada: detectada, sinDjs: true, ruta: '', fuente: '', aviso: '', djs: [] };
  }

  pool.forEach(function (d) { d.km = kmEntre_(punto, d); d.min = null; });
  pool.sort(function (a, b) { return a.km - b.km; });
  pool = pool.slice(0, DJ_CERCANO.MAX_DESTINOS);

  const fuente = tiemposPorCalle_(punto, pool);
  const ruta = fuente ? 'real' : 'recta';
  const aviso = fuente ? '' : 'No se pudo calcular la ruta por calle: distancia en línea recta.';
  if (fuente) {
    pool.sort(function (a, b) {
      return (a.min === null ? Infinity : a.min) - (b.min === null ? Infinity : b.min) || a.km - b.km;
    });
  }

  const delDia = t.eventos.filter(function (e) {
    return !e.vacia && typeof e.fecha === 'number' && Math.floor(e.fecha) === dia && e.fila !== Number(dato.fila);
  });
  const fin = inicio + horas * 60;
  const djs = pool.map(function (d) {
    const r = { nombre: d.nombre, ciudad: d.ciudad, km: Math.round(d.km * 10) / 10, min: d.min === null ? null : Math.round(d.min), lat: d.lat, lng: d.lng };
    const suyos = delDia.filter(function (e) { return normal_(e.dj) === normal_(d.nombre); });
    let choque = null;
    suyos.forEach(function (e) {
      if (choque) return;
      const ini = minutosDe_(e.inicio);
      const dur = Number(e.horas);
      if (ini === null || !isFinite(dur) || dur <= 0) { choque = 'Evento sin horario ese día'; return; }
      const finE = ini + dur * 60;
      if (inicio < finE + DJ_CERCANO.TRASLADO_MIN && ini < fin + DJ_CERCANO.TRASLADO_MIN) {
        choque = 'Evento ' + horaTexto_(ini) + '–' + horaTexto_(finE);
      }
    });
    if (choque) {
      r.estado = 'OCUPADO';
      r.detalle = choque;
    } else if (suyos.length) {
      r.estado = '2º EVENTO';
      let antes = null, despues = null;
      suyos.forEach(function (e) {
        const ini = minutosDe_(e.inicio);
        const finE = ini + Number(e.horas) * 60;
        if (finE <= inicio) { if (!antes || finE > antes) antes = finE; }
        else if (ini >= fin) { if (despues === null || ini < despues) despues = ini; }
      });
      r.detalle = antes !== null
        ? 'Termina otro a las ' + horaTexto_(antes) + ' · ' + tiempoTexto_(inicio - antes) + ' para llegar'
        : despues !== null ? 'Tiene otro a las ' + horaTexto_(despues) + ' · ' + tiempoTexto_(despues - fin) + ' después' : '';
    } else {
      r.estado = 'DISPONIBLE';
      r.detalle = '';
    }
    return r;
  });

  return {
    punto: punto, ciudad: ciudad, detectada: detectada, sinDjs: false,
    ruta: ruta, fuente: fuente, aviso: aviso, djs: djs,
  };
}

/**
 * Tiempo y km de manejo del evento a cada DJ (llena d.min y d.km). Prueba OpenRouteService (si hay
 * clave), luego OSRM y luego Google. Devuelve cuál sirvió ('ors', 'osrm', 'google') o '' si ninguno.
 */
function tiemposPorCalle_(punto, djs) {
  if (!djs.length) return '';
  const clave = claveOrs_();
  const intentos = [];
  if (clave) intentos.push(['ors', function () { matrizOrs_(clave, punto, djs); }]);
  intentos.push(['osrm', function () { matrizOsrm_(punto, djs); }]);
  intentos.push(['google', function () { matrizGoogle_(punto, djs); }]);
  const km = djs.map(function (d) { return d.km; });
  for (let i = 0; i < intentos.length; i++) {
    try {
      intentos[i][1]();
      return intentos[i][0];
    } catch (e) {
      djs.forEach(function (d, j) { d.min = null; d.km = km[j]; });
    }
  }
  return '';
}

/** OSRM (servidor público de project-osrm.org): una sola llamada para todos los DJs. */
function matrizOsrm_(punto, djs) {
  const coords = [punto].concat(djs).map(function (p) { return Number(p.lng) + ',' + Number(p.lat); }).join(';');
  const r = UrlFetchApp.fetch(DJ_CERCANO.URL_OSRM + '/table/v1/driving/' + coords + '?sources=0&annotations=duration,distance',
    { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('OSRM respondió ' + r.getResponseCode());
  const d = JSON.parse(r.getContentText());
  const dur = d.code === 'Ok' && d.durations && d.durations[0];
  if (!dur) throw new Error('OSRM sin tiempos');
  const dist = d.distances && d.distances[0];
  let alguno = false;
  djs.forEach(function (dj, i) {
    const s = dur[i + 1];
    dj.min = s === null || s === undefined ? null : s / 60;
    if (dj.min !== null) alguno = true;
    if (dist && dist[i + 1] !== null && dist[i + 1] !== undefined) dj.km = dist[i + 1] / 1000;
  });
  if (!alguno) throw new Error('OSRM sin rutas');
}

/** Google (servicio Maps de Apps Script): una ruta por DJ, solo los más cercanos en línea recta. */
function matrizGoogle_(punto, djs) {
  let alguno = false;
  djs.slice(0, DJ_CERCANO.MAX_GOOGLE).forEach(function (dj) {
    try {
      const r = rutaGoogle_(punto, dj);
      dj.min = r.min;
      dj.km = r.km;
      alguno = true;
    } catch (e) { /* ese DJ queda sin tiempo */ }
  });
  if (!alguno) throw new Error('Google sin rutas');
}

function rutaGoogle_(a, b) {
  const d = Maps.newDirectionFinder()
    .setOrigin(Number(a.lat), Number(a.lng))
    .setDestination(Number(b.lat), Number(b.lng))
    .setMode(Maps.DirectionFinder.Mode.DRIVING)
    .getDirections();
  const ruta = d && d.routes && d.routes[0];
  const tramo = ruta && ruta.legs && ruta.legs[0];
  if (!tramo || !tramo.duration || !tramo.distance) throw new Error('Google sin ruta');
  const plano = ruta.overview_polyline ? Maps.decodePolyline(ruta.overview_polyline.points) : [];
  const puntos = [];
  for (let i = 0; i + 1 < plano.length; i += 2) puntos.push([plano[i], plano[i + 1]]);
  return { km: tramo.distance.value / 1000, min: tramo.duration.value / 60, puntos: puntos };
}

function rutaOrs_(clave, a, b) {
  const url = DJ_CERCANO.URL_RUTA + '?api_key=' + encodeURIComponent(clave) +
    '&start=' + Number(a.lng) + ',' + Number(a.lat) + '&end=' + Number(b.lng) + ',' + Number(b.lat);
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('OpenRouteService respondió ' + r.getResponseCode());
  const f = (JSON.parse(r.getContentText()).features || [])[0];
  const coords = f && f.geometry && f.geometry.coordinates;
  if (!coords || !coords.length) throw new Error('OpenRouteService sin ruta');
  const sum = (f.properties && f.properties.summary) || {};
  return {
    puntos: coords.map(function (c) { return [c[1], c[0]]; }),
    km: sum.distance === undefined ? null : sum.distance / 1000,
    min: sum.duration === undefined ? null : sum.duration / 60,
  };
}

function rutaOsrm_(a, b) {
  const url = DJ_CERCANO.URL_OSRM + '/route/v1/driving/' + Number(a.lng) + ',' + Number(a.lat) + ';' +
    Number(b.lng) + ',' + Number(b.lat) + '?overview=full&geometries=geojson';
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('OSRM respondió ' + r.getResponseCode());
  const d = JSON.parse(r.getContentText());
  const ruta = d.code === 'Ok' && d.routes && d.routes[0];
  const coords = ruta && ruta.geometry && ruta.geometry.coordinates;
  if (!coords || !coords.length) throw new Error('OSRM sin ruta');
  return { puntos: coords.map(function (c) { return [c[1], c[0]]; }), km: ruta.distance / 1000, min: ruta.duration / 60 };
}

/**
 * MAPA: los eventos de un día con su ubicación (COORDENADAS, o el link de Maps del domicilio) y los
 * DJs de la pestaña DATA. dato = { fecha: serial }.
 */
function mapa_(dato) {
  const dia = Math.floor(Number(dato && dato.fecha));
  if (!isFinite(dia) || dia <= 0) throw new Error('Falta la fecha.');
  const t = leer_();
  let links = 0;
  const eventos = t.eventos
    .filter(function (e) { return !e.vacia && typeof e.fecha === 'number' && Math.floor(e.fecha) === dia; })
    .map(function (e) {
      const u = puntoDeEvento_(e, links < DJ_CERCANO.MAX_LINKS);
      if (u.link) links++;
      const p = u.punto;
      return {
        fila: e.fila, huella: huella_(e), dj: e.dj, ciudad: e.ciudad, inicio: e.inicio, ini: minutosDe_(e.inicio), horas: e.horas,
        nombre: e.nombre, tipoEvento: e.tipoEvento, realizado: e.realizado, punto: p,
      };
    })
    .sort(function (a, b) { return (minutosDe_(a.inicio) || 0) - (minutosDe_(b.inicio) || 0) || a.fila - b.fila; });
  const ahora = ahoraMinutos_(t.tz);
  return {
    dia: dia, djs: djsConUbicacion_(t), eventos: eventos, zonas: ZONAS_CIUDAD, trasladoMin: DJ_CERCANO.TRASLADO_MIN,
    hoy: ahora.dia, ahora: ahora.min, enEventoAhora: enEventoAhora_(t, ahora),
  };
}

/** Día (serial) y minuto de ahora, en la zona horaria de la hoja. */
function ahoraMinutos_(tz) {
  const hm = Utilities.formatDate(new Date(), tz, 'HH:mm').split(':');
  return { dia: hoySerial_(tz), min: Number(hm[0]) * 60 + Number(hm[1]) };
}

/**
 * Tiempo real: los DJs que en este momento están en un evento (de hoy, o de ayer si pasa de la
 * medianoche). Nombres en mayúsculas, sin repetir.
 */
function enEventoAhora_(t, ahora) {
  const nombres = {};
  t.eventos.forEach(function (e) {
    if (e.vacia || typeof e.fecha !== 'number' || !normal_(e.dj)) return;
    const dia = Math.floor(e.fecha);
    if (dia !== ahora.dia && dia !== ahora.dia - 1) return;
    const ini = minutosDe_(e.inicio);
    const horas = Number(e.horas);
    if (ini === null || !isFinite(horas) || horas <= 0) return;
    const desde = (dia - ahora.dia) * 1440 + ini; // minutos desde la medianoche de hoy
    if (ahora.min >= desde && ahora.min < desde + horas * 60) nombres[normal_(e.dj)] = true;
  });
  return Object.keys(nombres).sort();
}

/** Ruta por calle entre dos puntos para dibujarla: { puntos: [[lat, lng]…], km, min }. */
function rutaDj_(dato) {
  const a = dato && dato.desde, b = dato && dato.hasta;
  const ok = function (p) { return p && isFinite(Number(p.lat)) && isFinite(Number(p.lng)); };
  if (!ok(a) || !ok(b)) throw new Error('Faltan los puntos de la ruta.');
  const clave = claveOrs_();
  const intentos = [];
  if (clave) intentos.push(['ors', function () { return rutaOrs_(clave, a, b); }]);
  intentos.push(['osrm', function () { return rutaOsrm_(a, b); }]);
  intentos.push(['google', function () { return rutaGoogle_(a, b); }]);
  for (let i = 0; i < intentos.length; i++) {
    try {
      const r = intentos[i][1]();
      if (!r.puntos || r.puntos.length < 2) continue;
      return {
        puntos: r.puntos, fuente: intentos[i][0],
        km: r.km === null || r.km === undefined ? null : Math.round(r.km * 10) / 10,
        min: r.min === null || r.min === undefined ? null : Math.round(r.min),
      };
    } catch (e) { /* se prueba el siguiente */ }
  }
  throw new Error('No se pudo calcular la ruta por calle.');
}

// ===================== OPTIMIZAR ASIGNACIONES =====================
// Revisa los eventos YA agendados de los próximos días y sugiere qué DJs convendría intercambiar
// (solo entre eventos de la misma fecha y ciudad) para que entre todos manejen menos km.
// Solo lee y sugiere: nunca escribe en la hoja. Cada análisis vuelve a leer la hoja y recalcula todo.
// Usa la misma clave (ORS_KEY) y el mismo servicio de OpenRouteService que DJ CERCANO.
const OPTIMIZAR = {
  PERIODOS: [7, 15, 30],  // días hacia adelante que se pueden elegir
  PERIODO_INICIAL: 15,
  UMBRAL_KM: 3,           // ahorro mínimo para sugerir un cambio (para no sugerir cambios triviales)
  MAX_LINKS: 30,          // links cortos de Google Maps que se resuelven por análisis (lo resuelto se guarda 6 h)
};

/**
 * dato = { dias }. Devuelve { dias, desde, hasta, umbralKm, analizados, kmActual, kmOptimizado,
 * ahorroKm, numReacomodos, reacomodos: [{ dia, ciudad, ahorroKm, movimientos: [...] }],
 * respaldo: [{ dia, ciudad }], sinClave, excluidos, datos }.
 * Un reacomodo puede ser un solo cambio (otro DJ más cerca) o un intercambio entre eventos: en un
 * intercambio, el DJ que se propone para un evento sale de otro, y por eso se sugieren juntos.
 */
function optimizar_(dato) {
  const dias = Number(dato && dato.dias);
  if (OPTIMIZAR.PERIODOS.indexOf(dias) < 0) throw new Error('Elige un período: ' + OPTIMIZAR.PERIODOS.join(', ') + ' días.');
  const t = leer_(); // datos frescos de la hoja, nunca los de una corrida anterior
  const hoy = hoySerial_(t.tz);
  const hasta = hoy + dias;
  const catalogo = djsConUbicacion_(t);

  // 1) Eventos futuros del período, agrupados por fecha + ciudad.
  const grupos = [];
  const porClave = {};
  t.eventos.forEach(function (e) {
    if (e.vacia || typeof e.fecha !== 'number') return;
    const dia = Math.floor(e.fecha);
    if (dia < hoy || dia > hasta || normal_(e.realizado) === 'SI') return;
    const clave = dia + '|' + normal_(e.ciudad);
    if (!porClave[clave]) grupos.push(porClave[clave] = { dia: dia, ciudad: normal_(e.ciudad), eventos: [] });
    porClave[clave].eventos.push(e);
  });
  // En qué ciudades tiene evento cada DJ cada día: al que ese día trabaja en otra ciudad no se le propone.
  const ciudadesDelDj = {};
  t.eventos.forEach(function (e) {
    if (e.vacia || typeof e.fecha !== 'number' || !normal_(e.dj)) return;
    const k = Math.floor(e.fecha) + '|' + normal_(e.dj);
    (ciudadesDelDj[k] = ciudadesDelDj[k] || {})[normal_(e.ciudad)] = true;
  });

  // 2) Preparar cada grupo: eventos elegibles y DJs candidatos.
  const excluidos = { bloqueados: 0, sinDj: 0, sinUbicacion: 0, sinDjsLibres: 0 };
  let links = 0;
  const listos = [];
  grupos.forEach(function (g) {
    const ocupados = {}; // DJs que no se pueden proponer en este grupo
    const elegibles = [];
    g.eventos.forEach(function (e) {
      const nombre = normal_(e.dj);
      if (normal_(e.bloqueado) === 'SI') { // se queda con su DJ y ese DJ sigue ocupado ese día
        excluidos.bloqueados++;
        if (nombre) ocupados[nombre] = true;
        return;
      }
      const suDj = djDelCatalogo_(catalogo, e.dj, g.ciudad);
      if (!suDj) { excluidos.sinDj++; return; } // sin su ubicación no se puede comparar
      const u = puntoDeEvento_(e, links < OPTIMIZAR.MAX_LINKS);
      if (u.link) links++;
      if (!u.punto) { excluidos.sinUbicacion++; ocupados[nombre] = true; return; }
      elegibles.push({ e: e, punto: u.punto, dj: suDj });
    });
    if (!elegibles.length) return;
    const pool = [];
    const vistos = {};
    catalogo.forEach(function (d) {
      const n = normal_(d.nombre);
      if (normal_(d.ciudad) !== g.ciudad || vistos[n] || ocupados[n]) return;
      const otras = Object.keys(ciudadesDelDj[g.dia + '|' + n] || {});
      if (otras.some(function (c) { return c !== g.ciudad; })) return;
      vistos[n] = true;
      pool.push(d);
    });
    if (!pool.length) { excluidos.sinDjsLibres += elegibles.length; return; }
    // Columnas de la matriz: los candidatos y, si no están entre ellos, los DJs actuales (para medir
    // la distancia de la asignación actual).
    const cols = pool.slice();
    elegibles.forEach(function (x) {
      const n = normal_(x.dj.nombre);
      let i = -1;
      cols.forEach(function (d, j) { if (i < 0 && normal_(d.nombre) === n) i = j; });
      if (i < 0) { cols.push(x.dj); i = cols.length - 1; }
      x.actual = i;
    });
    listos.push({ dia: g.dia, ciudad: g.ciudad, elegibles: elegibles, cols: cols });
  });

  // 3) Matriz de distancias: UNA llamada por grupo a OpenRouteService (todas a la vez). Si falla, ese
  //    grupo usa la línea recta (sin volver a intentar) y se avisa.
  const clave = claveOrs_();
  let respuestas = [];
  if (clave && listos.length) {
    try {
      respuestas = UrlFetchApp.fetchAll(listos.map(function (g) { return pedidoMatriz_(clave, g.elegibles, g.cols); }));
    } catch (err) {
      respuestas = [];
    }
  }
  const respaldo = [];
  listos.forEach(function (g, k) {
    g.km = kmDeMatriz_(respuestas[k], g.elegibles.length, g.cols.length);
    if (!g.km) {
      g.km = g.elegibles.map(function (x) { return g.cols.map(function (d) { return kmEntre_(x.punto, d); }); });
      respaldo.push({ dia: g.dia, ciudad: g.ciudad });
    }
  });

  // 4-6) Asignación óptima por grupo, comparación con la actual y suma de todo.
  let kmActual = 0, kmOptimizado = 0, analizados = 0;
  const reacomodos = [];
  listos.forEach(function (g) {
    const n = g.elegibles.length;
    const eventosDe = {}; // eventos actuales de cada DJ en el grupo
    g.elegibles.forEach(function (x) { eventosDe[x.actual] = (eventosDe[x.actual] || 0) + 1; });
    // Cada DJ entra con tantos lugares como eventos ya tiene ese día (uno si no tiene): así el que
    // hace tarde y noche puede seguir con los dos, nadie queda con más eventos que antes y el
    // relleno ficticio nunca desplaza a un evento real.
    const lugares = [];
    g.cols.forEach(function (_, j) { for (let k = Math.max(eventosDe[j] || 0, 1); k > 0; k--) lugares.push(j); });
    // Ante un empate se queda el DJ actual (una diferencia de 1 mm para desempatar).
    const costo = g.km.map(function (fila, i) {
      return lugares.map(function (j) { return j === g.elegibles[i].actual ? fila[j] - 1e-6 : fila[j]; });
    });
    const asignado = hungaro_(costo).map(function (l) { return l < 0 ? -1 : lugares[l]; });
    const cambia = g.elegibles.map(function (x, i) { return asignado[i] >= 0 && asignado[i] !== x.actual; });
    // Cambios que dependen entre sí (el DJ propuesto para uno sale de otro): se sugieren juntos o no.
    const padre = g.elegibles.map(function (_, i) { return i; });
    const raiz = function (i) { while (padre[i] !== i) { padre[i] = padre[padre[i]]; i = padre[i]; } return i; };
    for (let i = 0; i < n; i++) {
      if (!cambia[i]) continue;
      for (let j = 0; j < n; j++) {
        if (j !== i && cambia[j] && g.elegibles[j].actual === asignado[i]) padre[raiz(i)] = raiz(j);
      }
    }
    const juntos = {};
    for (let i = 0; i < n; i++) if (cambia[i]) (juntos[raiz(i)] = juntos[raiz(i)] || []).push(i);
    const final = g.elegibles.map(function (x) { return x.actual; });
    Object.keys(juntos).forEach(function (k) {
      const miembros = juntos[k];
      const neto = {};
      let ahorro = 0;
      miembros.forEach(function (i) {
        const x = g.elegibles[i];
        neto[asignado[i]] = (neto[asignado[i]] || 0) + 1;
        neto[x.actual] = (neto[x.actual] || 0) - 1;
        ahorro += g.km[i][x.actual] - g.km[i][asignado[i]];
      });
      // Revisión final: nadie queda con más eventos de los que ya tenía (un DJ libre puede tomar uno).
      const valido = Object.keys(neto).every(function (c) {
        const antes = eventosDe[c] || 0;
        return antes + neto[c] <= Math.max(antes, 1);
      });
      if (!valido || ahorro < OPTIMIZAR.UMBRAL_KM - 1e-9) return; // se queda la asignación actual
      miembros.forEach(function (i) { final[i] = asignado[i]; });
      reacomodos.push({
        dia: g.dia, ciudad: g.ciudad, ahorroKm: ahorro,
        movimientos: miembros.map(function (i) {
          const x = g.elegibles[i];
          const antes = g.km[i][x.actual], despues = g.km[i][asignado[i]];
          return {
            fila: x.e.fila, huella: huella_(x.e), nombre: x.e.nombre, tipoEvento: x.e.tipoEvento, inicio: x.e.inicio,
            djActual: g.cols[x.actual].nombre, djPropuesto: g.cols[asignado[i]].nombre,
            kmActual: redondo1_(antes), kmPropuesto: redondo1_(despues), ahorroKm: redondo1_(antes - despues),
          };
        }).sort(function (a, b) { return b.ahorroKm - a.ahorroKm; }),
      });
    });
    g.elegibles.forEach(function (x, i) {
      kmActual += g.km[i][x.actual];
      kmOptimizado += g.km[i][final[i]];
    });
    analizados += n;
  });
  reacomodos.sort(function (a, b) { return b.ahorroKm - a.ahorroKm || a.dia - b.dia; });
  reacomodos.forEach(function (r) { r.ahorroKm = redondo1_(r.ahorroKm); });

  return {
    dias: dias, desde: hoy, hasta: hasta, umbralKm: OPTIMIZAR.UMBRAL_KM,
    analizados: analizados,
    kmActual: redondo1_(kmActual), kmOptimizado: redondo1_(kmOptimizado), ahorroKm: redondo1_(kmActual - kmOptimizado),
    numReacomodos: reacomodos.reduce(function (s, r) { return s + r.movimientos.length; }, 0),
    reacomodos: reacomodos, respaldo: respaldo, sinClave: !clave, excluidos: excluidos,
    datos: respuesta_(t),
  };
}

/** El DJ en DATA (con su ubicación); si está en dos ciudades, el de la ciudad del evento. */
function djDelCatalogo_(catalogo, nombre, ciudad) {
  const n = normal_(nombre);
  if (!n) return null;
  const suyos = catalogo.filter(function (d) { return normal_(d.nombre) === n; });
  return suyos.filter(function (d) { return normal_(d.ciudad) === ciudad; })[0] || suyos[0] || null;
}

/** Ubicación de un evento: COORDENADAS o un link de Maps (en COORDENADAS o DOMICILIO). */
function puntoDeEvento_(e, conLink) {
  const p = coordenadas_(String(e.coordenadas || ''), false);
  if (p) return { punto: p, link: false };
  const link = /https?:\/\/\S+/.exec(String(e.coordenadas || '') + ' ' + String(e.domicilio || ''));
  if (!link || !conLink) return { punto: null, link: false };
  return { punto: ubicacionGuardada_(link[0]), link: true };
}

/** Petición a la matriz de OpenRouteService (driving-car): de cada evento a cada DJ. */
function pedidoMatriz_(clave, eventos, djs) {
  const lugares = eventos.map(function (x) { return [x.punto.lng, x.punto.lat]; })
    .concat(djs.map(function (d) { return [d.lng, d.lat]; }));
  return {
    url: DJ_CERCANO.URL_MATRIZ,
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: clave },
    payload: JSON.stringify({
      locations: lugares,
      sources: eventos.map(function (_, i) { return i; }),
      destinations: djs.map(function (_, j) { return eventos.length + j; }),
      metrics: ['distance'],
    }),
    muteHttpExceptions: true,
  };
}

/** km[evento][dj] de la respuesta de la matriz, o null si no sirve (y entonces se usa la línea recta). */
function kmDeMatriz_(r, filas, cols) {
  try {
    if (!r || r.getResponseCode() !== 200) return null;
    const d = JSON.parse(r.getContentText()).distances;
    if (!d || d.length !== filas) return null;
    const km = d.map(function (fila) {
      if (!fila || fila.length !== cols) throw new Error('fila incompleta');
      return fila.map(function (m) {
        if (typeof m !== 'number' || !isFinite(m)) throw new Error('sin ruta');
        return m / 1000;
      });
    });
    return km;
  } catch (e) {
    return null;
  }
}

/**
 * Algoritmo húngaro (Kuhn-Munkres): a cada fila (evento) una columna (DJ) distinta, con el menor costo
 * total. Si no es cuadrada se rellena con filas o columnas ficticias de costo 0. Devuelve, por fila,
 * la columna asignada, o -1 si le tocó una ficticia (hay más eventos que DJs).
 */
function hungaro_(costo) {
  const filas = costo.length;
  const cols = filas ? costo[0].length : 0;
  const n = Math.max(filas, cols);
  const asignado = [];
  for (let i = 0; i < filas; i++) asignado.push(-1);
  if (!n) return asignado;
  const c = function (i, j) { return i < filas && j < cols ? costo[i][j] : 0; };
  const u = [], v = [], p = [], camino = [];
  for (let k = 0; k <= n; k++) { u.push(0); v.push(0); p.push(0); camino.push(0); }
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = [], usado = [];
    for (let k = 0; k <= n; k++) { minv.push(Infinity); usado.push(false); }
    do {
      usado[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (usado[j]) continue;
        const actual = c(i0 - 1, j - 1) - u[i0] - v[j];
        if (actual < minv[j]) { minv[j] = actual; camino[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) {
        if (usado[j]) { u[p[j]] += delta; v[j] -= delta; } else { minv[j] -= delta; }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = camino[j0]; p[j0] = p[j1]; j0 = j1; } while (j0 !== 0);
  }
  for (let j = 1; j <= n; j++) {
    if (p[j] >= 1 && p[j] <= filas && j <= cols) asignado[p[j] - 1] = j - 1;
  }
  return asignado;
}

function redondo1_(x) { return Math.round(x * 10) / 10; }

/* ------------------------------------------------------------------ */
/* LUGARES RECHAZADOS: la lista «Lugares a los que se ha rechazado el  */
/* servicio» que está a un lado de la tabla (FECHA, ESTADO, MUNICIPIO, */
/* FECHA NEGADA, COORDENADAS). La agenda agrega renglones al final.    */
/* ------------------------------------------------------------------ */

const RECHAZOS = {
  ENCABEZADOS: ['FECHA', 'ESTADO', 'MUNICIPIO', 'FECHA NEGADA', 'COORDENADAS'],
  COLUMNAS: 15,               // se busca la lista en estas columnas a la derecha de la tabla
  FORMATO_FECHA: 'dd-mm',     // FECHA (el día del registro), como «28-12». FECHA NEGADA y COORDENADAS quedan vacías.
  FILAS_EXTRA: 200,           // si se acaba la hoja, se le agregan estas filas
};

const ESTADOS_MX = ['AGUASCALIENTES', 'BAJA CALIFORNIA', 'BAJA CALIFORNIA SUR', 'CAMPECHE', 'CHIAPAS', 'CHIHUAHUA',
  'CIUDAD DE MEXICO', 'COAHUILA', 'COLIMA', 'DURANGO', 'ESTADO DE MEXICO', 'GUANAJUATO', 'GUERRERO', 'HIDALGO', 'JALISCO',
  'MICHOACAN', 'MORELOS', 'NAYARIT', 'NUEVO LEON', 'OAXACA', 'PUEBLA', 'QUERETARO', 'QUINTANA ROO', 'SAN LUIS POTOSI',
  'SINALOA', 'SONORA', 'TABASCO', 'TAMAULIPAS', 'TLAXCALA', 'VERACRUZ', 'YUCATAN', 'ZACATECAS'];
const ALIAS_ESTADO = {
  'MEXICO': 'ESTADO DE MEXICO', 'EDOMEX': 'ESTADO DE MEXICO', 'EDO MEX': 'ESTADO DE MEXICO', 'EDO. MEX.': 'ESTADO DE MEXICO',
  'EDO DE MEXICO': 'ESTADO DE MEXICO', 'EDO. DE MEXICO': 'ESTADO DE MEXICO', 'CDMX': 'CIUDAD DE MEXICO', 'DF': 'CIUDAD DE MEXICO',
  'D.F.': 'CIUDAD DE MEXICO', 'DISTRITO FEDERAL': 'CIUDAD DE MEXICO', 'SLP': 'SAN LUIS POTOSI', 'NL': 'NUEVO LEON',
  'BC': 'BAJA CALIFORNIA', 'BCS': 'BAJA CALIFORNIA SUR', 'QROO': 'QUINTANA ROO', 'Q. ROO': 'QUINTANA ROO',
};

/**
 * Anota un lugar rechazado en el primer renglón libre al final de la lista.
 * dato = { estado, municipio?, fecha?: 'aaaa-mm-dd' (del registro; vacía = hoy) }. Se escriben a mano:
 * la ubicación del mapa no se usa y COORDENADAS queda vacía.
 */
function anotarRechazo_(dato) {
  if (!dato || typeof dato !== 'object') throw new Error('No llegaron los datos del lugar.');
  let fecha = null;
  const f = String(dato.fecha || '').trim();
  if (f) {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(f) ? new Date(f + 'T00:00:00Z') : null;
    if (!d || isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== f) throw new Error('La fecha del registro no es válida.');
    fecha = serialDeTexto_(f);
  }
  const estado = estadoMx_(dato.estado);
  const municipio = mayusculas_(dato.municipio).slice(0, 200);
  if (!estado) throw new Error('Falta el estado.');

  const candado = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!candado.tryLock(30000)) {
    throw new Error('Alguien más está guardando en la hoja. Espera unos segundos y vuelve a intentar.');
  }
  try {
    const t = leer_();
    const hoy = hoySerial_(t.tz);
    if (fecha === null) fecha = hoy;
    if (fecha > hoy) throw new Error('La fecha del registro no puede ser después de hoy.');
    const lista = listaRechazos_(t);
    const fila = lista.siguiente;
    const sh = t.ss.getSheetByName(t.hoja.title);
    if (sh.getMaxRows() < fila) sh.insertRowsAfter(sh.getMaxRows(), RECHAZOS.FILAS_EXTRA);
    const valores = [fecha, estado, municipio, '', ''];
    // Solo el formato de número de FECHA (para que se vea como fecha); colores y lo demás no se tocan.
    api_().Spreadsheets.batchUpdate({
      requests: [{
        repeatCell: {
          range: { sheetId: t.hoja.sheetId, startRowIndex: fila - 1, endRowIndex: fila, startColumnIndex: lista.col - 1, endColumnIndex: lista.col },
          cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: RECHAZOS.FORMATO_FECHA } } },
          fields: 'userEnteredFormat.numberFormat',
        },
      }],
    }, t.id);
    api_().Spreadsheets.Values.batchUpdate({
      valueInputOption: 'USER_ENTERED',
      data: [{
        range: rangoA1_(t.hoja.title, fila, lista.col, fila, lista.col + 4),
        values: [valores.map(function (v) { return typeof v === 'number' ? v : texto_(v); })],
      }],
    }, t.id);
    SpreadsheetApp.flush();
    return {
      ok: true,
      rechazo: { fila: fila, fecha: fecha, hoy: hoy, estado: estado, municipio: municipio },
      huella: JSON.stringify(valores),
    };
  } finally {
    candado.releaseLock();
  }
}

/** Borra el renglón que se acaba de anotar, solo si sigue igual (huella). dato = { fila, huella }. */
function deshacerRechazo_(dato) {
  if (!dato || typeof dato !== 'object' || !dato.fila || !dato.huella) throw new Error('No llegó qué renglón quitar.');
  const candado = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!candado.tryLock(30000)) {
    throw new Error('Alguien más está guardando en la hoja. Espera unos segundos y vuelve a intentar.');
  }
  try {
    const t = leer_();
    const lista = listaRechazos_(t);
    const fila = Number(dato.fila);
    const res = api_().Spreadsheets.Values.get(t.id, rangoA1_(t.hoja.title, fila, lista.col, fila, lista.col + 4), {
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    });
    const actual = ((res.values || [])[0] || []).slice();
    while (actual.length < 5) actual.push('');
    if (fila <= lista.filaCab || JSON.stringify(actual) !== String(dato.huella)) {
      throw new Error('Ese renglón ya cambió en la hoja (fila ' + fila + '): no lo borro. Revísalo en la hoja.');
    }
    api_().Spreadsheets.Values.batchUpdate({
      valueInputOption: 'USER_ENTERED',
      data: [{ range: rangoA1_(t.hoja.title, fila, lista.col, fila, lista.col + 4), values: [['', '', '', '', '']] }],
    }, t.id);
    SpreadsheetApp.flush();
    return { ok: true, fila: fila };
  } finally {
    candado.releaseLock();
  }
}

/** Dónde está la lista (por sus encabezados, a la derecha de la tabla) y su primer renglón libre al final. */
function listaRechazos_(t) {
  const api = api_();
  const desde = t.c0 + t.nCols + 1;
  const cab = api.Spreadsheets.Values.get(t.id, rangoA1_(t.hoja.title, 1, desde, t.fila0 - 1, desde + RECHAZOS.COLUMNAS - 1), {
    valueRenderOption: 'UNFORMATTED_VALUE',
    dateTimeRenderOption: 'SERIAL_NUMBER',
  }).values || [];
  let filaCab = 0, col = 0;
  for (let i = 0; i < cab.length && !filaCab; i++) {
    const fila = (cab[i] || []).map(normal_);
    for (let j = 0; j + RECHAZOS.ENCABEZADOS.length <= fila.length; j++) {
      if (RECHAZOS.ENCABEZADOS.every(function (h, k) { return fila[j + k] === h; })) {
        filaCab = i + 1;
        col = desde + j;
        break;
      }
    }
  }
  if (!filaCab) {
    throw new Error('No encontré la lista de lugares rechazados: a la derecha de la tabla deben estar, juntos, los encabezados ' +
      RECHAZOS.ENCABEZADOS.join(', ') + '.');
  }
  const maxFilas = (t.hoja.gridProperties && t.hoja.gridProperties.rowCount) || filaCab + 1;
  let ultima = filaCab;
  if (maxFilas > filaCab) {
    const filas = api.Spreadsheets.Values.get(t.id, rangoA1_(t.hoja.title, filaCab + 1, col, maxFilas, col + 4), {
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    }).values || [];
    filas.forEach(function (f, i) {
      if ((f || []).some(function (v) { return String(v === undefined || v === null ? '' : v).trim() !== ''; })) ultima = filaCab + 1 + i;
    });
  }
  return { filaCab: filaCab, col: col, siguiente: ultima + 1 };
}

/** Nombre de estado como en la lista: «Michoacán de Ocampo» → MICHOACAN, «CDMX» → CIUDAD DE MEXICO. */
function estadoMx_(nombre) {
  const n = mayusculas_(nombre).replace(/Ñ/g, 'N');
  if (!n) return '';
  if (ALIAS_ESTADO[n]) return ALIAS_ESTADO[n];
  let mejor = '';
  ESTADOS_MX.forEach(function (e) {
    if ((n === e || n.indexOf(e + ' ') === 0) && e.length > mejor.length) mejor = e;
  });
  return mejor || mayusculas_(nombre).slice(0, 100);
}

/** Mayúsculas sin acentos, como se escribe en la hoja (la Ñ se queda). */
function mayusculas_(s) {
  return String(s === undefined || s === null ? '' : s).normalize('NFC')
    .replace(/[ñÑ]/g, '\u0001')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0001/g, 'Ñ')
    .replace(/\s+/g, ' ').trim().toUpperCase();
}

/* ------------------------------------------------------------------ */
/* POR REAGENDAR: reservas abiertas. El cliente dio apartado pero aún  */
/* no tiene fecha (o canceló y quiere otra). Solo se guarda lo que no  */
/* cambia: nombre, teléfono y apartado; lo demás se pone al agendar.   */
/* Viven en su propia pestaña, no en la tabla: no apartan fechas.      */
/* ------------------------------------------------------------------ */

const ESPERA = {
  HOJA: 'POR REAGENDAR',
  ENCABEZADOS: ['ESTADO', 'DESDE', 'NOMBRE', 'TELEFONO', 'ANTICIPO', 'FECHA ANTICIPO', 'NOTA', 'ANTICIPO FINAL', 'CIERRE'],
  EN_ESPERA: 'EN ESPERA',
  CANCELADO: 'CANCELADO',
  ANTICIPO_FINAL: ['DEVUELTO', 'SE QUEDÓ'],
  DIAS_AVISO: 30,     // después de estos días esperando, se marca para darle seguimiento
  ULTIMA_FILA: 5000,
};

/** Un renglón de la lista como arreglo, en el orden de ESPERA.ENCABEZADOS. */
function filaEspera_(x) {
  return [x.estado, x.desde, x.nombre, x.telefono, x.anticipo, x.fechaAnticipo, x.nota, x.anticipoFinal, x.cierre];
}

function notaEspera_(v) {
  return String(v || '').replace(/\s+/g, ' ').trim().slice(0, 500);
}

/**
 * Pasa un evento de la agenda a la lista POR REAGENDAR (nombre, teléfono, apartado y la nota) y lo
 * quita de la tabla, como «Eliminar». La pestaña se crea la primera vez. dato = { fila, huella, nota? }.
 */
function porReagendar_(dato) {
  if (!dato || typeof dato !== 'object' || !dato.fila) throw new Error('No llegó el evento.');
  const candado = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!candado.tryLock(30000)) {
    throw new Error('Alguien más está guardando en la hoja. Espera unos segundos y vuelve a intentar.');
  }
  try {
    let t = leer_();
    const fila = localizar_(t, Number(dato.fila), String(dato.huella || ''));
    const ev = t.eventos.find(function (e) { return e.fila === fila; });
    const nuevo = {
      estado: ESPERA.EN_ESPERA, desde: hoySerial_(t.tz), nombre: ev.nombre, telefono: ev.telefono,
      anticipo: ev.anticipo, fechaAnticipo: ev.fechaAnticipo, nota: notaEspera_(dato.nota), anticipoFinal: '', cierre: '',
    };
    const a = anotarEnEspera_(t, nuevo);
    t = a.t;
    let r;
    try {
      r = quitarDeTabla_(t, fila);
    } catch (e) {
      // Si no salió de la agenda, se borra lo anotado: el evento no debe quedar en los dos lados.
      try { escribirEspera_(t, a.hoja, a.fila, ESPERA.ENCABEZADOS.map(function () { return ''; })); } catch (e2) { /* se avisa abajo */ }
      throw e;
    }
    return {
      ok: true,
      aviso: r.quedoVacio ? 'Pasó a POR REAGENDAR, pero quedó un renglón vacío en la tabla. Bórralo desde la hoja.' : '',
      fila: a.fila,
      datos: respuesta_(r.t),
    };
  } finally {
    candado.releaseLock();
  }
}

/**
 * Anota directo una reserva abierta (sin evento en la agenda). dato = { nombre, telefono, anticipo?, nota? }.
 * Si el anticipo es más de 0, su fecha es hoy.
 */
function agregarEspera_(dato) {
  if (!dato || typeof dato !== 'object') throw new Error('No llegaron los datos.');
  const nombre = String(dato.nombre || '').replace(/\s+/g, ' ').trim();
  const errores = [];
  if (!nombre) errores.push('Falta el nombre.');
  else if (nombre.length > 80) errores.push('El nombre es muy largo.');
  let tel = String(dato.telefono || '').replace(/\D/g, '');
  if (tel.length === 12 && tel.indexOf('52') === 0) tel = tel.slice(2);
  if (!tel) errores.push('Falta el teléfono.');
  else if (tel.length < 10 || tel.length > 15) errores.push('El teléfono debe tener al menos 10 dígitos.');
  const textoAnticipo = String(dato.anticipo === undefined || dato.anticipo === null ? '' : dato.anticipo).replace(/[$,\s]/g, '');
  const anticipo = textoAnticipo === '' ? 0 : Number(textoAnticipo);
  if (!isFinite(anticipo) || anticipo < 0) errores.push('El apartado debe ser un número.');
  if (errores.length) throw new Error(errores.join('\n'));
  const candado = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!candado.tryLock(30000)) {
    throw new Error('Alguien más está guardando en la hoja. Espera unos segundos y vuelve a intentar.');
  }
  try {
    let t = leer_();
    const repetido = leerEspera_(t).filas.find(function (x) {
      return x.estado === ESPERA.EN_ESPERA && String(x.telefono).replace(/\D/g, '').slice(-10) === tel.slice(-10);
    });
    if (repetido) throw new Error('Ese teléfono ya está en la lista' + (repetido.nombre ? ' (' + repetido.nombre + ')' : '') + '.');
    const hoy = hoySerial_(t.tz);
    const a = anotarEnEspera_(t, {
      estado: ESPERA.EN_ESPERA, desde: hoy, nombre: nombre, telefono: Number(tel),
      anticipo: anticipo || '', fechaAnticipo: anticipo ? hoy : '', nota: notaEspera_(dato.nota), anticipoFinal: '', cierre: '',
    });
    t = a.t;
    return { ok: true, mensaje: 'Se anotó a ' + nombre + ' en POR REAGENDAR.', fila: a.fila, lista: leerEspera_(t).filas, datos: respuesta_(t) };
  } finally {
    candado.releaseLock();
  }
}

/** Escribe un renglón al final de la lista (crea la pestaña la primera vez). Con el candado ya puesto. */
function anotarEnEspera_(t, x) {
  let lista = leerEspera_(t);
  if (!lista.hoja) {
    crearEspera_(t);
    t = leer_();
    lista = leerEspera_(t);
  }
  const destino = lista.siguiente;
  if (destino > ESPERA.ULTIMA_FILA) throw new Error('La lista POR REAGENDAR ya está llena (hasta la fila ' + ESPERA.ULTIMA_FILA + ').');
  const faltan = destino - ((lista.hoja.gridProperties && lista.hoja.gridProperties.rowCount) || 0);
  if (faltan > 0) {
    api_().Spreadsheets.batchUpdate({ requests: [{ appendDimension: { sheetId: lista.hoja.sheetId, dimension: 'ROWS', length: faltan + 100 } }] }, t.id);
  }
  escribirEspera_(t, lista.hoja, destino, filaEspera_(x));
  SpreadsheetApp.flush();
  return { t: t, hoja: lista.hoja, fila: destino };
}

/** La lista POR REAGENDAR (en espera y cancelados). */
function listaEspera_() {
  const t = leer_();
  return { lista: leerEspera_(t).filas, hoy: hoySerial_(t.tz), diasAviso: ESPERA.DIAS_AVISO };
}

/**
 * Cancela definitivamente (estado CANCELADO, con qué pasó con el anticipo) o lo regresa a EN ESPERA.
 * dato = { fila, huella, estado: 'CANCELADO' | 'EN ESPERA', anticipo?: 'DEVUELTO' | 'SE QUEDÓ' }.
 */
function estadoEspera_(dato) {
  if (!dato || typeof dato !== 'object' || !dato.fila) throw new Error('No llegó el cliente.');
  const cancelar = normal_(dato.estado) === ESPERA.CANCELADO;
  if (!cancelar && normal_(dato.estado) !== ESPERA.EN_ESPERA) throw new Error('Estado no válido.');
  const candado = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!candado.tryLock(30000)) {
    throw new Error('Alguien más está guardando en la hoja. Espera unos segundos y vuelve a intentar.');
  }
  try {
    const t = leer_();
    const x = buscarEnEspera_(t, dato);
    const conAnticipo = typeof x.anticipo === 'number' && x.anticipo > 0;
    let final = '';
    if (cancelar) {
      final = ESPERA.ANTICIPO_FINAL.find(function (a) { return normal_(a) === normal_(dato.anticipo); }) || '';
      if (conAnticipo && !final) throw new Error('Falta decir si el apartado se devolvió o se quedó.');
    }
    const y = Object.assign({}, x, cancelar
      ? { estado: ESPERA.CANCELADO, anticipoFinal: final, cierre: hoySerial_(t.tz) }
      : { estado: ESPERA.EN_ESPERA, anticipoFinal: '', cierre: '' });
    escribirEspera_(t, x.hoja, x.fila, filaEspera_(y));
    SpreadsheetApp.flush();
    const nombre = x.nombre || x.telefono || 'el cliente';
    return {
      ok: true,
      mensaje: cancelar ? 'Cancelado: ' + nombre + (final ? ' (apartado ' + final.toLowerCase() + ').' : '.') : nombre + ' regresó a la lista de espera.',
      lista: leerEspera_(t).filas,
      datos: respuesta_(t),
    };
  } finally {
    candado.releaseLock();
  }
}

/** La pestaña POR REAGENDAR, si existe. */
function hojaEspera_(t) {
  return (t.hojas || []).find(function (h) { return normal_(h.title) === normal_(ESPERA.HOJA); }) || null;
}

/** Lee la lista (revisa los encabezados). filas = las que tienen algo; siguiente = la primera libre al final. */
function leerEspera_(t) {
  const hoja = hojaEspera_(t);
  if (!hoja) return { hoja: null, filas: [], siguiente: 2 };
  const enc = ESPERA.ENCABEZADOS;
  const res = api_().Spreadsheets.Values.get(t.id, rangoA1_(hoja.title, 1, 1, ESPERA.ULTIMA_FILA, enc.length), {
    valueRenderOption: 'UNFORMATTED_VALUE',
    dateTimeRenderOption: 'SERIAL_NUMBER',
  });
  const vals = res.values || [];
  const cab = (vals[0] || []).map(normal_);
  if (enc.some(function (h, i) { return cab[i] !== normal_(h); })) {
    throw new Error('En la pestaña ' + ESPERA.HOJA + ', la fila 1 debe decir: ' + enc.join(', ') + '. No toco nada para no encimar datos.');
  }
  const filas = [];
  let ultima = 1;
  vals.slice(1).forEach(function (f, i) {
    const v = enc.map(function (_, j) { return f[j] === undefined || f[j] === null ? '' : f[j]; });
    if (!v.some(function (x) { return x !== ''; })) return;
    ultima = i + 2;
    filas.push({
      fila: i + 2,
      estado: normal_(v[0]) === ESPERA.CANCELADO ? ESPERA.CANCELADO : ESPERA.EN_ESPERA,
      desde: v[1], nombre: String(v[2]), telefono: v[3], anticipo: v[4], fechaAnticipo: v[5],
      nota: String(v[6]), anticipoFinal: String(v[7]), cierre: v[8],
      huella: JSON.stringify(v),
    });
  });
  return { hoja: hoja, filas: filas, siguiente: ultima + 1 };
}

/** El renglón de la lista que se pide, si no cambió (fila + huella). */
function buscarEnEspera_(t, ref) {
  const lista = leerEspera_(t);
  const x = lista.filas.find(function (f) { return f.fila === Number(ref.fila) && f.huella === String(ref.huella || ''); });
  if (!x) throw new Error('Ese cliente cambió en la lista POR REAGENDAR. Vuelve a abrir la lista y repite.');
  return Object.assign({ hoja: lista.hoja }, x);
}

function borrarDeEspera_(t, x) {
  // Antes de borrar el renglón, se revisa que siga igual (pudo moverse mientras se guardaba).
  const y = buscarEnEspera_(t, x);
  api_().Spreadsheets.batchUpdate({
    requests: [{ deleteDimension: { range: { sheetId: y.hoja.sheetId, dimension: 'ROWS', startIndex: y.fila - 1, endIndex: y.fila } } }],
  }, t.id);
}

/** Cuántos esperan, cuántos llevan mucho y cuánto suman sus apartados (para la pestaña de la agenda). */
function resumenEspera_(t, hoy) {
  try {
    const filas = leerEspera_(t).filas.filter(function (x) { return x.estado === ESPERA.EN_ESPERA; });
    return {
      n: filas.length,
      viejos: filas.filter(function (x) { return typeof x.desde === 'number' && hoy - x.desde >= ESPERA.DIAS_AVISO; }).length,
      anticipos: filas.reduce(function (s, x) { return s + (typeof x.anticipo === 'number' ? x.anticipo : 0); }, 0),
    };
  } catch (e) {
    return null;
  }
}

/** Crea la pestaña con sus encabezados y formatos de número (fechas y dinero). */
function crearEspera_(t) {
  const enc = ESPERA.ENCABEZADOS;
  const res = api_().Spreadsheets.batchUpdate({
    requests: [{
      addSheet: { properties: { title: ESPERA.HOJA, gridProperties: { rowCount: 500, columnCount: enc.length, frozenRowCount: 1 } } },
    }],
  }, t.id);
  const id = res.replies[0].addSheet.properties.sheetId;
  const formato = function (nombre, patron, tipo) {
    const c = enc.indexOf(nombre);
    return {
      repeatCell: {
        range: { sheetId: id, startRowIndex: 1, endRowIndex: 500, startColumnIndex: c, endColumnIndex: c + 1 },
        cell: { userEnteredFormat: { numberFormat: { type: tipo, pattern: patron } } },
        fields: 'userEnteredFormat.numberFormat',
      },
    };
  };
  api_().Spreadsheets.batchUpdate({
    requests: [
      {
        repeatCell: {
          range: { sheetId: id, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: enc.length },
          cell: { userEnteredFormat: { textFormat: { bold: true } } },
          fields: 'userEnteredFormat.textFormat.bold',
        },
      },
      formato('DESDE', 'dd/mm/yyyy', 'DATE'),
      formato('FECHA ANTICIPO', 'dd/mm/yyyy', 'DATE'),
      formato('CIERRE', 'dd/mm/yyyy', 'DATE'),
      formato('ANTICIPO', '$#,##0.00', 'CURRENCY'),
    ],
  }, t.id);
  api_().Spreadsheets.Values.batchUpdate({
    valueInputOption: 'USER_ENTERED',
    data: [{ range: rangoA1_(ESPERA.HOJA, 1, 1, 1, enc.length), values: [enc.map(valorCelda_)] }],
  }, t.id);
  SpreadsheetApp.flush();
}

function escribirEspera_(t, hoja, fila, valores) {
  api_().Spreadsheets.Values.batchUpdate({
    valueInputOption: 'USER_ENTERED',
    data: [{ range: rangoA1_(hoja.title, fila, 1, fila, valores.length), values: [valores.map(valorCelda_)] }],
  }, t.id);
}

/** Un valor tal cual para USER_ENTERED: números y sí/no igual; el texto, como texto. */
function valorCelda_(v) {
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  return v === undefined || v === null ? '' : texto_(v);
}

/* ------------------------------------------------------------------ */
/* DJs: la lista de la pestaña DATA (P:T = CIUDAD, NOMBRE, COORDENADAS, */
/* SONIDO, TELEFONO). De ahí salen DJ CERCANO, OPTIMIZAR y el mapa.     */
/* ------------------------------------------------------------------ */

const ENCABEZADOS_DJS = ['CIUDAD', 'NOMBRE', 'COORDENADAS', 'SONIDO', 'TELEFONO'];

/** La lista de DJs para la pestaña DJs. */
function djs_() {
  return { djs: leerDjs_(libro_().getId()).djs };
}

/**
 * Agrega un DJ o cambia uno (dato.fila + dato.huella). Queda junto a los de su ciudad.
 * dato = { fila?, huella?, ciudad, nombre, ubicacion (coordenadas o link de Maps), sonido?, telefono? }.
 * Si el nombre no está en la lista desplegable de DJ de la tabla, se agrega ahí (sin color), para poder
 * asignarlo a eventos. Las demás opciones y sus colores no se tocan.
 */
function guardarDj_(dato) {
  if (!dato || typeof dato !== 'object') throw new Error('No llegaron los datos del DJ.');
  const nombre = mayusculas_(dato.nombre);
  if (!nombre) throw new Error('Falta el nombre del DJ.');
  if (nombre.length > 40) throw new Error('El nombre del DJ es muy largo.');
  const ubic = String(dato.ubicacion || '').trim().slice(0, 2000);
  if (!ubic) throw new Error('Falta la ubicación del DJ: coordenadas («20.67, -103.35») o un link de Google Maps.');
  const link = /https?:\/\/\S+/.exec(ubic);
  const p = link ? ubicacionGuardada_(link[0]) : coordenadas_(ubic, false);
  if (!p) throw new Error('No pude leer la ubicación: pega coordenadas («20.67, -103.35») o un link de Google Maps.');
  const sonido = mayusculas_(dato.sonido).slice(0, 30);
  const telefono = String(dato.telefono || '').replace(/\s+/g, ' ').trim().slice(0, 30);
  if (telefono && telefono.replace(/\D/g, '').length < 10) throw new Error('El teléfono debe tener al menos 10 dígitos.');

  const candado = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!candado.tryLock(30000)) {
    throw new Error('Alguien más está guardando en la hoja. Espera unos segundos y vuelve a intentar.');
  }
  try {
    let t = leer_();
    const op = (t.listas.ciudad || []).find(function (o) { return normal_(o.valor) === normal_(dato.ciudad); });
    if (!op) throw new Error(dato.ciudad ? '«' + dato.ciudad + '» no está en la lista de ciudades.' : 'Elige la ciudad del DJ.');
    const ciudad = op.valor;
    const actual = leerDjs_(t.id);
    const lista = actual.djs.map(function (d) { return [d.ciudad, d.nombre, d.coordenadas, d.sonido, d.telefono]; });
    let pos = -1;
    if (dato.fila) {
      pos = actual.djs.findIndex(function (d) { return d.fila === Number(dato.fila) && d.huella === String(dato.huella || ''); });
      if (pos < 0) throw new Error('Ese DJ cambió en la hoja mientras lo editabas. Actualiza la lista y vuelve a intentar.');
    }
    const repetido = actual.djs.some(function (d, i) { return i !== pos && normal_(d.nombre) === normal_(nombre) && normal_(d.ciudad) === normal_(ciudad); });
    if (repetido) throw new Error('Ya está ' + nombre + ' en ' + ciudad + '.');

    const fila = [ciudad, nombre, p.lat + ', ' + p.lng, sonido, telefono];
    if (pos >= 0 && normal_(lista[pos][0]) === normal_(ciudad)) {
      lista[pos] = fila; // misma ciudad: se queda en su lugar
    } else {
      if (pos >= 0) lista.splice(pos, 1);
      let despues = -1;
      lista.forEach(function (f, i) { if (normal_(f[0]) === normal_(ciudad)) despues = i; });
      lista.splice(despues >= 0 ? despues + 1 : lista.length, 0, fila);
    }
    escribirDjs_(t.id, lista, actual.ocupadas);

    let enLista = false;
    if (!(t.listas.dj || []).some(function (o) { return normal_(o.valor) === normal_(nombre); })) {
      enLista = agregarAListaDj_(t, nombre);
      if (enLista) t = leer_();
    }
    SpreadsheetApp.flush();
    const editado = pos >= 0;
    return {
      ok: true,
      djs: leerDjs_(t.id).djs,
      mensaje: (editado ? 'Se guardaron los cambios de ' : 'Se agregó a ') + nombre + ' (' + ciudad + ').' +
        (enLista ? ' También quedó en la lista de DJs de la agenda.' : ''),
      datos: respuesta_(t), // la agenda pone al DJ con los de su ciudad (y en la lista, si era nuevo)
    };
  } finally {
    candado.releaseLock();
  }
}

/**
 * Quita un DJ de la lista de DATA (los de abajo suben). Sus eventos no cambian y sigue en la lista
 * desplegable de la agenda (ahí está en eventos pasados). dato = { fila, huella }.
 */
function quitarDj_(dato) {
  if (!dato || typeof dato !== 'object' || !dato.fila) throw new Error('No llegó qué DJ quitar.');
  const candado = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!candado.tryLock(30000)) {
    throw new Error('Alguien más está guardando en la hoja. Espera unos segundos y vuelve a intentar.');
  }
  try {
    const id = libro_().getId();
    const actual = leerDjs_(id);
    const pos = actual.djs.findIndex(function (d) { return d.fila === Number(dato.fila) && d.huella === String(dato.huella || ''); });
    if (pos < 0) throw new Error('Ese DJ cambió en la hoja. Actualiza la lista y vuelve a intentar.');
    const quitado = actual.djs[pos];
    const lista = actual.djs.map(function (d) { return [d.ciudad, d.nombre, d.coordenadas, d.sonido, d.telefono]; });
    lista.splice(pos, 1);
    escribirDjs_(id, lista, actual.ocupadas);
    SpreadsheetApp.flush();
    return { ok: true, djs: leerDjs_(id).djs, mensaje: 'Se quitó a ' + quitado.nombre + ' (' + quitado.ciudad + ').' };
  } finally {
    candado.releaseLock();
  }
}

/** Lee P:T de DATA (revisa los encabezados). ocupadas = hasta qué fila hay algo escrito. */
function leerDjs_(id) {
  const c = DJ_CERCANO;
  const res = api_().Spreadsheets.Values.get(id, rangoA1_(c.HOJA, c.FILA - 1, c.COL_CIUDAD, c.ULTIMA_FILA, c.COL_TELEFONO), {
    valueRenderOption: 'UNFORMATTED_VALUE',
    dateTimeRenderOption: 'SERIAL_NUMBER',
  });
  const filas = res.values || [];
  const cab = (filas[0] || []).map(normal_);
  if (ENCABEZADOS_DJS.some(function (h, i) { return cab[i] !== h; })) {
    throw new Error('En la pestaña ' + c.HOJA + ', las columnas ' + letra_(c.COL_CIUDAD) + ':' + letra_(c.COL_TELEFONO) + ' de la fila ' + (c.FILA - 1) +
      ' deben decir ' + ENCABEZADOS_DJS.join(', ') + '. No toco nada para no encimar datos.');
  }
  const djs = [];
  let ocupadas = 0;
  filas.slice(1).forEach(function (f, i) {
    const v = [0, 1, 2, 3, 4].map(function (j) { return String(f[j] === undefined || f[j] === null ? '' : f[j]).trim(); });
    if (!v.some(Boolean)) return;
    ocupadas = i + 1;
    djs.push({
      fila: c.FILA + i, ciudad: v[0], nombre: v[1], coordenadas: v[2], sonido: v[3], telefono: v[4],
      conUbicacion: !!coordenadas_(v[2], false),
      huella: JSON.stringify(v),
    });
  });
  return { djs: djs, ocupadas: ocupadas };
}

/** Escribe la lista desde la fila FILA, sin huecos; lo que sobra abajo (hasta donde había) queda vacío. Solo valores. */
function escribirDjs_(id, lista, ocupadas) {
  const c = DJ_CERCANO;
  const n = Math.max(lista.length, ocupadas, 1);
  if (c.FILA + n - 1 > c.ULTIMA_FILA) throw new Error('La lista de DJs ya está llena (hasta la fila ' + c.ULTIMA_FILA + ').');
  const valores = [];
  for (let i = 0; i < n; i++) valores.push((lista[i] || ['', '', '', '', '']).map(function (v) { return texto_(v); }));
  api_().Spreadsheets.Values.batchUpdate({
    valueInputOption: 'USER_ENTERED',
    data: [{ range: rangoA1_(c.HOJA, c.FILA, c.COL_CIUDAD, c.FILA + n - 1, c.COL_TELEFONO), values: valores }],
  }, id);
}

/**
 * Agrega una opción (sin color) a la lista desplegable de la columna DJ de la tabla. Se mandan las
 * propiedades de columna tal como las da la hoja, con una opción más: lo demás (colores) queda igual.
 */
function agregarAListaDj_(t, nombre) {
  const props = JSON.parse(JSON.stringify(t.tabla.columnProperties || []));
  const col = props.find(function (x) { return (x.columnIndex || 0) === t.columnas.dj; });
  const cond = col && col.dataValidationRule && col.dataValidationRule.condition;
  if (!cond || cond.type !== 'ONE_OF_LIST' || !cond.values) return false;
  cond.values.push({ userEnteredValue: nombre });
  api_().Spreadsheets.batchUpdate({
    requests: [{ updateTable: { table: { tableId: t.tabla.tableId, columnProperties: props }, fields: 'columnProperties' } }],
  }, t.id);
  return true;
}

/** Como ubicacion_, pero recuerda 6 horas lo que ya resolvió (los links cortos tardan). */
function ubicacionGuardada_(url) {
  let cache = null, clave = '';
  try {
    cache = CacheService.getScriptCache();
    clave = 'ubic:' + Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, url));
    const guardado = cache.get(clave);
    if (guardado) return JSON.parse(guardado);
  } catch (e) {
    cache = null;
  }
  const p = ubicacion_(url);
  if (cache) { try { cache.put(clave, JSON.stringify(p), p ? 21600 : 1800); } catch (e) { /* sin caché */ } }
  return p;
}

/** DJs de la pestaña DATA con coordenadas válidas: [{ nombre, ciudad, lat, lng }]. */
function djsConUbicacion_(t) {
  const c = DJ_CERCANO;
  const res = api_().Spreadsheets.Values.get(t.id, rangoA1_(c.HOJA, c.FILA, c.COL_CIUDAD, c.ULTIMA_FILA, c.COL_COORD), {
    valueRenderOption: 'UNFORMATTED_VALUE',
    dateTimeRenderOption: 'SERIAL_NUMBER',
  });
  const out = [];
  (res.values || []).forEach(function (f) {
    const nombre = String(f[1] === undefined || f[1] === null ? '' : f[1]).trim();
    const p = coordenadas_(String(f[2] === undefined || f[2] === null ? '' : f[2]), false);
    if (nombre && p) out.push({ nombre: nombre, ciudad: String(f[0] || '').trim(), lat: p.lat, lng: p.lng });
  });
  return out;
}

/** Coordenadas en un texto. En links se piden decimales (para no confundir otros números). */
function coordenadas_(texto, esLink) {
  let s = String(texto || '');
  try { s = decodeURIComponent(s); } catch (e) { /* se usa tal cual */ }
  // Texto suelto: solo «lat, lng» (así «Calle 5, 23» no se toma como coordenadas).
  const m = esLink
    ? /(-?\d{1,3}\.\d+)[\s+]*,[\s+]*(-?\d{1,3}\.\d+)/.exec(s) || /!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(s)
    : /^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(s);
  if (!m) return null;
  const lat = parseFloat(m[1]), lng = parseFloat(m[2]);
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat: lat, lng: lng };
}

/** Ubicación del evento: coordenadas o un link de Google Maps (los cortos se siguen hasta el largo). */
function ubicacion_(texto) {
  const link = /https?:\/\/\S+/.exec(texto);
  if (!link) return coordenadas_(texto, false);
  let url = link[0];
  let p = coordenadas_(url, true);
  for (let i = 0; !p && i < 5; i++) {
    let r;
    try {
      r = UrlFetchApp.fetch(url, { followRedirects: false, muteHttpExceptions: true });
    } catch (e) {
      return null;
    }
    const enc = r.getHeaders ? r.getHeaders() : {};
    const destino = enc.Location || enc.location;
    if (destino) {
      url = destino;
      p = coordenadas_(url, true);
      continue;
    }
    // Sin más redirecciones: a veces las coordenadas vienen dentro de la página.
    const html = String(r.getContentText ? r.getContentText() : '');
    const m = /!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(html) || /@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/.exec(html);
    if (m) p = { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
    break;
  }
  return p;
}

/** Ciudad de un punto: la zona donde cae o, si no, la ciudad más cercana (siempre hay una). */
function ciudadDePunto_(p) {
  const claves = Object.keys(ZONAS_CIUDAD);
  let cerca = '', menor = Infinity;
  for (let i = 0; i < claves.length; i++) {
    const z = ZONAS_CIUDAD[claves[i]];
    const dLat = z.km / 111.32;
    const dLng = z.km / (111.32 * Math.cos(z.lat * Math.PI / 180));
    if (Math.abs(p.lat - z.lat) <= dLat && Math.abs(p.lng - z.lng) <= dLng) return claves[i];
    const km = kmEntre_(p, z);
    if (km < menor) { menor = km; cerca = claves[i]; }
  }
  return cerca;
}

function kmEntre_(a, b) {
  const rad = function (x) { return x * Math.PI / 180; };
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function claveOrs_() {
  try {
    return String(PropertiesService.getScriptProperties().getProperty(DJ_CERCANO.PROPIEDAD_CLAVE) || '').trim();
  } catch (e) {
    return '';
  }
}

/** Tiempo y distancia de manejo del evento a cada DJ, en una sola llamada. */
function matrizOrs_(clave, punto, djs) {
  const r = UrlFetchApp.fetch(DJ_CERCANO.URL_MATRIZ, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: clave },
    payload: JSON.stringify({
      locations: [[punto.lng, punto.lat]].concat(djs.map(function (d) { return [d.lng, d.lat]; })),
      sources: [0],
      destinations: djs.map(function (_, i) { return i + 1; }),
      metrics: ['distance', 'duration'],
    }),
    muteHttpExceptions: true,
  });
  if (r.getResponseCode() !== 200) throw new Error('OpenRouteService respondió ' + r.getResponseCode());
  const d = JSON.parse(r.getContentText());
  const dist = d.distances && d.distances[0];
  const dur = d.durations && d.durations[0];
  if (!dist || !dur) throw new Error('OpenRouteService sin distancias');
  djs.forEach(function (dj, i) {
    if (dist[i] !== null && dist[i] !== undefined) dj.km = dist[i] / 1000;
    dj.min = dur[i] === null || dur[i] === undefined ? null : dur[i] / 60;
  });
}

/** Minutos desde las 0:00 de una celda de hora (número de la hoja o texto como «6 pm», «18:30»). */
function minutosDe_(v) {
  if (typeof v === 'number') {
    if (!isFinite(v)) return null;
    return Math.round((v - Math.floor(v)) * 1440) % 1440;
  }
  const m = /(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)?/i.exec(String(v || ''));
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  const ampm = (m[3] || '').toLowerCase().charAt(0);
  if (ampm === 'p' && h < 12) h += 12;
  if (ampm === 'a' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

function horaTexto_(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return (h % 12 || 12) + (m % 60 ? ':' + ('0' + (m % 60)).slice(-2) : '') + (h < 12 ? ' am' : ' pm');
}

function tiempoTexto_(min) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min';
}

/* ------------------------------------------------------------------ */
/* Lectura                                                             */
/* ------------------------------------------------------------------ */

function libro_() {
  const libro = CONFIG.ID_HOJA ? SpreadsheetApp.openById(CONFIG.ID_HOJA) : SpreadsheetApp.getActiveSpreadsheet();
  if (!libro) {
    throw new Error('Este proyecto no está dentro de la hoja: escribe el ID de AMAL AGENDA en CONFIG.ID_HOJA (al inicio de Codigo.gs).');
  }
  return libro;
}

function api_() {
  if (typeof Sheets === 'undefined' || !Sheets || !Sheets.Spreadsheets) {
    throw new Error('Falta activar el servicio «Google Sheets API» en Apps Script (Servicios > + > Google Sheets API).');
  }
  return Sheets;
}

function leer_() {
  const ss = libro_();
  const id = ss.getId();
  const api = api_();
  const info = api.Spreadsheets.get(id, {
    fields: 'sheets(properties(sheetId,title,gridProperties(rowCount)),tables(tableId,name,range,columnProperties))',
  });

  let tabla = null;
  let hoja = null;
  (info.sheets || []).forEach(function (sh) {
    (sh.tables || []).forEach(function (tb) {
      if (!tabla && normal_(tb.name) === normal_(CONFIG.TABLA)) {
        tabla = tb;
        hoja = sh.properties;
      }
    });
  });
  if (!tabla) throw new Error('No encontré la tabla «' + CONFIG.TABLA + '» en la hoja.');

  const r = tabla.range;
  const c0 = r.startColumnIndex || 0;
  const nCols = r.endColumnIndex - c0;
  const fila0 = (r.startRowIndex || 0) + 2; // primera fila de datos (la de arriba es el encabezado)
  const filaFin = r.endRowIndex;            // última fila de la tabla

  const props = tabla.columnProperties || [];
  const porNombre = {};
  props.forEach(function (p) { porNombre[normal_(p.columnName)] = p; });

  const columnas = {};
  const faltan = [];
  const todas = Object.assign({}, CAMPOS, FORMULAS);
  Object.keys(todas).forEach(function (k) {
    const p = porNombre[normal_(todas[k])];
    if (p) columnas[k] = p.columnIndex || 0;
    else faltan.push(todas[k]);
  });
  if (faltan.length) throw new Error('No encontré estas columnas en la tabla: ' + faltan.join(', ') + '.');

  // Se leen también unas filas de abajo, para encontrar eventos que quedaron fuera de la tabla.
  const maxFilas = (hoja.gridProperties && hoja.gridProperties.rowCount) || filaFin + CONFIG.FILAS_ABAJO;
  const hasta = Math.min(filaFin + CONFIG.FILAS_ABAJO, maxFilas);
  let filas = [];
  if (hasta >= fila0) {
    const res = api.Spreadsheets.Values.get(id, rangoA1_(hoja.title, fila0, c0 + 1, hasta, c0 + nCols), {
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    });
    filas = res.values || [];
  }
  const evento = function (i) {
    const fila = filas[i] || [];
    const ev = { fila: fila0 + i };
    Object.keys(columnas).forEach(function (k) {
      const v = fila[columnas[k]];
      ev[k] = v === undefined || v === null ? '' : v;
    });
    ev.vacia = Object.keys(CAMPOS).every(function (k) { return ev[k] === ''; });
    ev.enBlanco = !fila.some(function (v) { return v !== '' && v !== undefined && v !== null; });
    return ev;
  };

  const eventos = [];
  for (let i = 0; i <= filaFin - fila0; i++) {
    const ev = evento(i);
    delete ev.enBlanco;
    eventos.push(ev);
  }

  // Filas pegadas debajo de la tabla, hasta la primera en blanco: eventos (con FECHA), filas que
  // solo tienen fórmulas, o algo que no parece evento (ahí se para y no se toca).
  const debajo = [];
  let abajo = 0;
  for (let i = Math.max(filaFin - fila0 + 1, 0); fila0 + i <= hasta; i++) {
    const ev = evento(i);
    if (ev.enBlanco) break;
    ev.raro = !ev.vacia && typeof ev.fecha !== 'number';
    debajo.push(ev);
    if (ev.raro) break;
    if (!ev.vacia) abajo = debajo.length;
  }

  const listas = {};
  LISTAS.forEach(function (k) {
    const p = props.find(function (x) { return (x.columnIndex || 0) === columnas[k]; });
    const vals = p && p.dataValidationRule && p.dataValidationRule.condition && p.dataValidationRule.condition.values;
    if (vals && vals.length) {
      listas[k] = vals.map(function (v) {
        const est = v.dropdownStyle || {};
        return {
          valor: String(v.userEnteredValue),
          fondo: color_(est.backgroundColorStyle),
          texto: color_(est.foregroundColorStyle),
        };
      });
    } else {
      const vistos = {};
      eventos.forEach(function (e) { if (e[k] !== '') vistos[String(e[k])] = true; });
      listas[k] = Object.keys(vistos).sort().map(function (v) { return { valor: v, fondo: '', texto: '' }; });
    }
  });

  return {
    ss: ss, id: id, hoja: hoja, tabla: tabla,
    c0: c0, nCols: nCols, fila0: fila0, filaFin: filaFin,
    columnas: columnas, eventos: eventos, listas: listas, debajo: debajo, abajo: abajo,
    hojas: (info.sheets || []).map(function (sh) { return sh.properties; }),
    tz: ss.getSpreadsheetTimeZone(),
  };
}

function respuesta_(t) {
  const hoy = hoySerial_(t.tz);
  const inicioMes = inicioMes_(hoy);
  const inicioMesAnterior = inicioMes_(inicioMes - 1); // Finalizados: todo el mes pasado y lo que va del actual
  const desde = Math.min(hoy - CONFIG.DIAS_ATRAS, inicioMesAnterior);
  const claves = Object.keys(CAMPOS).concat(Object.keys(FORMULAS));
  const eventos = t.eventos
    .filter(function (e) { return !e.vacia && typeof e.fecha === 'number' && Math.floor(e.fecha) >= desde; })
    .map(function (e) {
      const o = { fila: e.fila, huella: huella_(e) };
      claves.forEach(function (k) { o[k] = e[k]; });
      return o;
    });
  return {
    eventos: eventos,
    listas: t.listas,
    obligatorios: OBLIGATORIOS,
    hoy: hoy,
    diasAtras: CONFIG.DIAS_ATRAS,
    inicioMes: inicioMes,
    inicioMesAnterior: inicioMesAnterior,
    url: t.ss.getUrl(),
    gid: t.hoja.sheetId,
    colPrimera: letra_(t.c0 + 1),
    colUltima: letra_(t.c0 + t.nCols),
    totalEventos: t.eventos.filter(function (e) { return !e.vacia; }).length,
    djsPorCiudad: djsPorCiudad_(t, hoy),
    espera: resumenEspera_(t, hoy),
    versionServidor: VERSION_SERVIDOR,
    optimizar: { periodos: OPTIMIZAR.PERIODOS, periodo: OPTIMIZAR.PERIODO_INICIAL, umbralKm: OPTIMIZAR.UMBRAL_KM },
    leido: Utilities.formatDate(new Date(), t.tz, 'HH:mm'),
  };
}

/** Qué DJs trabajan en cada ciudad (por sus eventos recientes y futuros): { CIUDAD: { DJ: eventos } }. */
function djsPorCiudad_(t, hoy) {
  const desde = hoy - CONFIG.DIAS_DJ;
  const canonico = function (clave, v) {
    const op = (t.listas[clave] || []).find(function (o) { return normal_(o.valor) === normal_(v); });
    return op ? op.valor : '';
  };
  const out = {};
  t.eventos.forEach(function (e) {
    if (e.vacia || typeof e.fecha !== 'number' || e.fecha < desde) return;
    const ciudad = canonico('ciudad', e.ciudad);
    const dj = canonico('dj', e.dj);
    if (!ciudad || !dj) return;
    out[ciudad] = out[ciudad] || {};
    out[ciudad][dj] = (out[ciudad][dj] || 0) + 1;
  });
  // Los DJs de la lista de DATA también son de su ciudad (aunque aún no tengan eventos): cuentan 0.
  djsDeData_(t.id).forEach(function (d) {
    const ciudad = canonico('ciudad', d.ciudad);
    const dj = canonico('dj', d.nombre);
    if (!ciudad || !dj) return;
    out[ciudad] = out[ciudad] || {};
    out[ciudad][dj] = out[ciudad][dj] || 0;
  });
  return out;
}

/** CIUDAD y NOMBRE de la lista de DJs de DATA; si no se puede leer, ninguno (no estorba a la agenda). */
function djsDeData_(id) {
  const c = DJ_CERCANO;
  try {
    const res = api_().Spreadsheets.Values.get(id, rangoA1_(c.HOJA, c.FILA, c.COL_CIUDAD, c.ULTIMA_FILA, c.COL_NOMBRE), {
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    });
    return (res.values || []).map(function (f) { return { ciudad: String(f[0] || ''), nombre: String(f[1] || '') }; })
      .filter(function (d) { return d.ciudad && d.nombre; });
  } catch (e) {
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* Escritura                                                           */
/* ------------------------------------------------------------------ */

/** Convierte lo capturado a valores de celda y revisa lo obligatorio. */
function convertir_(campos, listas) {
  const out = {};
  const errores = [];
  Object.keys(CAMPOS).forEach(function (k) {
    let v = campos[k];
    if (v === undefined || v === null || v === false) v = '';
    if (typeof v === 'string') v = v.trim();
    const tipo = TIPO[k] || 'texto';
    let r = '';

    if (v === '') {
      r = '';
    } else if (LISTAS.indexOf(k) >= 0) {
      const op = (listas[k] || []).find(function (o) { return normal_(o.valor) === normal_(v); });
      if (!op) errores.push('«' + v + '» no está en la lista de ' + CAMPOS[k] + '.');
      else r = tipo === 'numero' ? Number(op.valor) : texto_(op.valor);
    } else if (tipo === 'fecha') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) errores.push(CAMPOS[k] + ': fecha no válida.');
      else r = serialDeTexto_(String(v));
    } else if (tipo === 'hora') {
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(v));
      if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) errores.push(CAMPOS[k] + ': hora no válida.');
      else r = (Number(m[1]) * 60 + Number(m[2])) / 1440;
    } else if (tipo === 'numero') {
      const n = Number(String(v).replace(/[$,\s]/g, ''));
      if (!isFinite(n) || n < 0) errores.push(CAMPOS[k] + ': escribe un número.');
      else r = n;
    } else if (tipo === 'telefono') {
      const s = String(v);
      if (/^[\d\s()+.\-]+$/.test(s)) {
        let d = s.replace(/\D/g, '');
        if (d.length === 12 && d.indexOf('52') === 0) d = d.slice(2);
        if (d.length < 7 || d.length > 15) errores.push('Teléfono: revisa que esté completo.');
        else r = Number(d);
      } else {
        r = texto_(s);
      }
    } else if (tipo === 'si') {
      r = v === true || normal_(v) === 'SI' ? 'SI' : '';
    } else {
      r = texto_(String(v));
    }

    if (OBLIGATORIOS[k] && r === '' && !errores.some(function (e) { return e.indexOf(CAMPOS[k]) >= 0; })) {
      errores.push('Falta: ' + OBLIGATORIOS[k] + '.');
    }
    out[k] = r;
  });
  if (errores.length) throw new Error(errores.join('\n'));
  return out;
}

/** Texto libre: el apóstrofo hace que la hoja lo guarde tal cual (no como fecha, número o fórmula). */
function texto_(s) {
  const t = String(s).slice(0, MAX_TEXTO);
  return t === '' ? '' : "'" + t;
}

/** Fila para un evento nuevo: una fila vacía al final de la tabla, o la tabla crece una fila. */
function filaNueva_(t) {
  let ultimaLlena = t.fila0 - 1;
  t.eventos.forEach(function (e) { if (!e.vacia) ultimaLlena = e.fila; });
  if (ultimaLlena < t.filaFin) return ultimaLlena + 1;

  const sh = t.ss.getSheetByName(t.hoja.title);
  const nueva = t.filaFin + 1;
  if (sh.getMaxRows() < nueva) sh.insertRowsAfter(sh.getMaxRows(), 1);
  const destino = sh.getRange(nueva, t.c0 + 1, 1, t.nCols);
  const siguiente = t.debajo[0];
  const soloFormulas = siguiente && siguiente.fila === nueva && siguiente.vacia;
  if (!soloFormulas && !destino.isBlank()) {
    throw new Error('La fila ' + nueva + ', debajo de la tabla, tiene datos que no parecen un evento (no tiene FECHA). ' +
      'No agrego el evento para no encimarlos: en la hoja, ponle fecha a esa fila o bórrala, y vuelve a guardar.');
  }
  const r = t.tabla.range;
  api_().Spreadsheets.batchUpdate({
    requests: [{
      updateTable: {
        table: {
          tableId: t.tabla.tableId,
          range: {
            sheetId: t.hoja.sheetId,
            startRowIndex: r.startRowIndex || 0,
            endRowIndex: nueva,
            startColumnIndex: t.c0,
            endColumnIndex: t.c0 + t.nCols,
          },
        },
        fields: 'range',
      },
    }],
  }, t.id);
  if (ultimaLlena >= t.fila0) {
    sh.getRange(ultimaLlena, t.c0 + 1, 1, t.nCols)
      .copyTo(destino, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  }
  SpreadsheetApp.flush();
  return nueva;
}

/** Escribe los campos en la fila, en bloques de columnas seguidas (sin tocar REALIZADO ni OP). */
function escribir_(t, fila, valores) {
  const cols = Object.keys(CAMPOS)
    .map(function (k) { return { k: k, i: t.columnas[k] }; })
    .sort(function (a, b) { return a.i - b.i; });
  const bloques = [];
  cols.forEach(function (c) {
    const ult = bloques[bloques.length - 1];
    if (ult && c.i === ult.fin + 1) {
      ult.fin = c.i;
      ult.claves.push(c.k);
    } else {
      bloques.push({ ini: c.i, fin: c.i, claves: [c.k] });
    }
  });
  api_().Spreadsheets.Values.batchUpdate({
    valueInputOption: 'USER_ENTERED',
    data: bloques.map(function (b) {
      return {
        range: rangoA1_(t.hoja.title, fila, t.c0 + 1 + b.ini, fila, t.c0 + 1 + b.fin),
        values: [b.claves.map(function (k) { return valores[k] === undefined ? '' : valores[k]; })],
      };
    }),
  }, t.id);
}

/** Copia las fórmulas (REALIZADO, OP) de la fila llena más cercana a la fila nueva. */
/**
 * Mete en la tabla los eventos que quedaron escritos justo debajo de ella (por ejemplo, pegados a
 * mano en la hoja): fuera de la tabla la agenda no los ve y no puede agregar eventos nuevos.
 * Solo crece el rango de la tabla; los datos y el formato de esas filas no se tocan, salvo poner
 * REALIZADO y OP donde estén vacíos. Devuelve la tabla leída de nuevo.
 */
function absorberAbajo_(t) {
  if (!t.abajo) return t;
  const r = t.tabla.range;
  api_().Spreadsheets.batchUpdate({
    requests: [{
      updateTable: {
        table: {
          tableId: t.tabla.tableId,
          range: {
            sheetId: t.hoja.sheetId,
            startRowIndex: r.startRowIndex || 0,
            endRowIndex: t.filaFin + t.abajo,
            startColumnIndex: t.c0,
            endColumnIndex: t.c0 + t.nCols,
          },
        },
        fields: 'range',
      },
    }],
  }, t.id);
  SpreadsheetApp.flush();
  const nuevas = t.debajo.slice(0, t.abajo).map(function (e) { return e.fila; });
  t = leer_();
  nuevas.forEach(function (fila) { copiarFormulas_(t, fila, true); });
  SpreadsheetApp.flush();
  return leer_();
}

function copiarFormulas_(t, fila, soloVacias) {
  const sh = t.ss.getSheetByName(t.hoja.title);
  let modelo = 0;
  t.eventos.forEach(function (e) {
    if (!e.vacia && e.fila !== fila && (!modelo || Math.abs(e.fila - fila) < Math.abs(modelo - fila))) modelo = e.fila;
  });
  if (!modelo) return;
  Object.keys(FORMULAS).forEach(function (k) {
    const col = t.c0 + 1 + t.columnas[k];
    const origen = sh.getRange(modelo, col);
    if (soloVacias && !sh.getRange(fila, col).isBlank()) return;
    if (origen.getFormula()) {
      origen.copyTo(sh.getRange(fila, col), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
    }
  });
}

/** Si alguna fecha quedó fuera de orden, ordena la tabla por FECHA (la hoja lo revisa en G11). */
function ordenar_(t) {
  const llenas = t.eventos.filter(function (e) { return !e.vacia; });
  let desordenada = false;
  for (let i = 1; i < llenas.length && !desordenada; i++) {
    const a = llenas[i - 1].fecha;
    const b = llenas[i].fecha;
    if (typeof a === 'number' && typeof b === 'number' && b < a) desordenada = true;
  }
  if (!desordenada) return false;
  const ultima = llenas[llenas.length - 1].fila;
  api_().Spreadsheets.batchUpdate({
    requests: [{
      sortRange: {
        range: {
          sheetId: t.hoja.sheetId,
          startRowIndex: t.fila0 - 1,
          endRowIndex: ultima,
          startColumnIndex: t.c0,
          endColumnIndex: t.c0 + t.nCols,
        },
        sortSpecs: [{ dimensionIndex: t.c0 + t.columnas.fecha, sortOrder: 'ASCENDING' }],
      },
    }],
  }, t.id);
  return true;
}

/** Encuentra la fila del evento que se edita, aunque la hoja se haya reordenado. */
function localizar_(t, fila, huella) {
  const ev = t.eventos.find(function (e) { return e.fila === fila; });
  if (ev && !ev.vacia && huella_(ev) === huella) return fila;
  const iguales = t.eventos.filter(function (e) { return !e.vacia && huella_(e) === huella; });
  if (iguales.length === 1) return iguales[0].fila;
  throw new Error(iguales.length
    ? 'Hay ' + iguales.length + ' eventos idénticos y no sé cuál editar. Edítalo desde la hoja.'
    : 'Este evento cambió en la hoja mientras lo editabas. Toca «Actualizar» y vuelve a intentarlo.');
}

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function huella_(e) {
  return JSON.stringify(CAMPOS_HUELLA.map(function (k) {
    const v = e[k];
    if (typeof v === 'number') return Math.round(v * 1e6) / 1e6;
    return String(v === undefined || v === null ? '' : v).trim();
  }));
}

function huellaDeValores_(valores) {
  const e = {};
  CAMPOS_HUELLA.forEach(function (k) {
    const v = valores[k];
    e[k] = typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : v;
  });
  return huella_(e);
}

function hoySerial_(tz) {
  return serialDeTexto_(Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'));
}

/** Serial del día 1 del mes de ese serial. */
function inicioMes_(serial) {
  const d = new Date((serial - 25569) * 86400000);
  return serial - (d.getUTCDate() - 1);
}

function serialDeTexto_(s) {
  const p = s.split('-').map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2]) / 86400000 + 25569;
}

function normal_(s) {
  return String(s === undefined || s === null ? '' : s)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().toUpperCase();
}

function color_(estilo) {
  const c = estilo && estilo.rgbColor;
  if (!c) return '';
  const h = function (x) { return ('0' + Math.round((x || 0) * 255).toString(16)).slice(-2); };
  return '#' + h(c.red) + h(c.green) + h(c.blue);
}

function letra_(n) {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function rangoA1_(hoja, f1, c1, f2, c2) {
  return "'" + String(hoja).replace(/'/g, "''") + "'!" + letra_(c1) + f1 + ':' + letra_(c2) + f2;
}
