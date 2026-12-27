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
const VERSION_SERVIDOR = 5;

const CONFIG = {
  TABLA: 'TABLA AGENDA', // nombre de la tabla de eventos
  DIAS_ATRAS: 7,         // días ya pasados que la lista puede mostrar (además, todo el mes en curso: pestaña Finalizados)
  DIAS_DJ: 180,          // para saber qué DJs trabajan en cada ciudad: eventos desde hace estos días
  ID_HOJA: '',           // vacío = la hoja donde está instalado; en un proyecto aparte, el ID de AMAL AGENDA
  // La página se descarga de GitHub cada vez que se abre: así los cambios llegan solos,
  // sin pegar código ni publicar otra versión. Si GitHub no responde, se usa el archivo Index.
  // Vacío = usar siempre el archivo Index de este proyecto.
  URL_PAGINA: 'https://raw.githubusercontent.com/osvaldoh096-a11y/nayarsound---mapa-/claude/elegant-pascal-2veuyu/agenda-amal/Index.html',
  // El servidor también se actualiza solo: se descarga de aquí. Si GitHub no responde o el
  // código trae errores, se usa la copia instalada. Vacío = usar siempre la copia instalada.
  URL_SERVIDOR: 'https://raw.githubusercontent.com/osvaldoh096-a11y/nayarsound---mapa-/claude/elegant-pascal-2veuyu/agenda-amal/Codigo.gs',
  MINUTOS_CACHE: 1,      // cuánto tiempo se reutiliza lo descargado (página y servidor)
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
  return HtmlService.createHtmlOutput(funcion_('pagina')())
    .setTitle('Agenda NayarSound')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** HTML de la página: la versión más reciente de GitHub, o el archivo Index como respaldo. */
function paginaHtml_() {
  const respaldo = function () { return HtmlService.createHtmlOutputFromFile('Index').getContent(); };
  if (!CONFIG.URL_PAGINA) return respaldo();
  const cache = CacheService.getScriptCache();
  const guardada = cache.get('pagina');
  if (guardada) return guardada;
  try {
    const html = descargar_(CONFIG.URL_PAGINA);
    // Solo se usa si de verdad es esta página (no una página de error).
    if (html.indexOf('id="panelForm"') >= 0 && html.indexOf('google.script.run') >= 0) {
      try { cache.put('pagina', html, CONFIG.MINUTOS_CACHE * 60); } catch (e) { /* demasiado grande para la caché */ }
      return html;
    }
  } catch (e) { /* sin conexión con GitHub: se usa el respaldo */ }
  return respaldo();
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

const API_PUBLICA = { obtenerDatos: obtenerDatos_, guardarEvento: guardarEvento_, eliminarEvento: eliminarEvento_, pagina: paginaHtml_ };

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

/** Lista de eventos (desde el día 1 del mes o hace DIAS_ATRAS días, lo que sea antes) y listas desplegables. */
function obtenerDatos_() {
  return respuesta_(leer_());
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
    let t = leer_();
    const fila = localizar_(t, Number(datos.fila), String(datos.huella || ''));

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
    let aviso = '';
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
      aviso = 'Se eliminó, pero quedó un renglón vacío en la tabla. Bórralo desde la hoja.';
    }
    return { ok: true, aviso: aviso, datos: respuesta_(t) };
  } finally {
    candado.releaseLock();
  }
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
    fields: 'sheets(properties(sheetId,title),tables(tableId,name,range,columnProperties))',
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

  let filas = [];
  if (filaFin >= fila0) {
    const res = api.Spreadsheets.Values.get(id, rangoA1_(hoja.title, fila0, c0 + 1, filaFin, c0 + nCols), {
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    });
    filas = res.values || [];
  }

  const eventos = [];
  for (let i = 0; i <= filaFin - fila0; i++) {
    const fila = filas[i] || [];
    const ev = { fila: fila0 + i };
    Object.keys(columnas).forEach(function (k) {
      const v = fila[columnas[k]];
      ev[k] = v === undefined || v === null ? '' : v;
    });
    ev.vacia = Object.keys(CAMPOS).every(function (k) { return ev[k] === ''; });
    eventos.push(ev);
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
    columnas: columnas, eventos: eventos, listas: listas,
    tz: ss.getSpreadsheetTimeZone(),
  };
}

function respuesta_(t) {
  const hoy = hoySerial_(t.tz);
  const inicioMes = inicioMes_(hoy);
  const desde = Math.min(hoy - CONFIG.DIAS_ATRAS, inicioMes);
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
    url: t.ss.getUrl(),
    gid: t.hoja.sheetId,
    colPrimera: letra_(t.c0 + 1),
    colUltima: letra_(t.c0 + t.nCols),
    totalEventos: t.eventos.filter(function (e) { return !e.vacia; }).length,
    djsPorCiudad: djsPorCiudad_(t, hoy),
    versionServidor: VERSION_SERVIDOR,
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
  return out;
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
  if (!destino.isBlank()) {
    throw new Error('La fila ' + nueva + ', debajo de la tabla, tiene datos. No agrego el evento para no encimarlos.');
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
function copiarFormulas_(t, fila) {
  const sh = t.ss.getSheetByName(t.hoja.title);
  let modelo = 0;
  t.eventos.forEach(function (e) {
    if (!e.vacia && e.fila !== fila && (!modelo || Math.abs(e.fila - fila) < Math.abs(modelo - fila))) modelo = e.fila;
  });
  if (!modelo) return;
  Object.keys(FORMULAS).forEach(function (k) {
    const col = t.c0 + 1 + t.columnas[k];
    const origen = sh.getRange(modelo, col);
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
