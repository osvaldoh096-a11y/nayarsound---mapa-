// Simulador mínimo de Google Sheets + Apps Script para probar Codigo.gs con datos inventados.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const CODIGO = fs.readFileSync(path.join(AQUI, '..', 'Codigo.gs'), 'utf8');

export const ENCABEZADOS = [
  'FECHA ANTICIPO', 'SONIDO DE', 'CIUDAD', 'DJ', 'TIPO SONIDO', 'FECHA', 'TIPO EVENTO',
  'INICIO DEL EVENTO', 'TOT.HORAS', 'CLIENTE', 'TIPO MUSICA', 'DOMICILIO', 'TOTAL EVENTO',
  'ANTICIPO', 'GASOLINA', 'REALIZADO', 'OP', 'COORDENADAS', 'BLOQUEADO', 'Horas Extra',
  'FACTURA', 'NOMBRE CLIENTE',
];

const COLOR = (r, g, b) => ({ rgbColor: { red: r, green: g, blue: b } });
const LISTAS = {
  'SONIDO DE': [['OSVALDO', COLOR(0.42, 0.05, 0.68)], ['JORGE', COLOR(0.12, 0.37, 1)], ['PAUL', COLOR(0.18, 0.45, 0.84)]],
  CIUDAD: [['TEPIC', COLOR(0.12, 0.37, 1)], ['GUADALAJARA', COLOR(0.42, 0.05, 0.68)], ['LEON', COLOR(1, 0.91, 0.29)], ['MONTERREY', COLOR(0.07, 0.45, 0.29)]],
  DJ: [['DJ UNO'], ['DJ DOS'], ['DJ TRES'], ['BUSCAR', COLOR(0.69, 0.01, 0.01)], ['TONY', COLOR(0.9, 0.81, 0.95)]],
  'TIPO SONIDO': [['ALIEN'], ['MACKIE']],
  'TIPO EVENTO': [['BODA'], ['XV'], ['CUMPLEAÑOS'], ['POSADA']],
  'Horas Extra': [['1'], ['2'], ['3']],
};

export const SERIAL = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 864e5 + 25569;
};
export const HOY_ISO = '2026-12-25';
export const HOY = SERIAL(HOY_ISO);
const AHORA = Date.parse('2026-12-25T18:00:00Z'); // mediodía en Ciudad de México

const letraACol = (l) => l.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
export const colALetra = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

function parseA1(a1) {
  const m = /^'?(.+?)'?!([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(a1);
  if (!m) throw new Error('A1 no válido en simulador: ' + a1);
  return { hoja: m[1].replace(/''/g, "'"), c1: letraACol(m[2]), r1: +m[3], c2: letraACol(m[4]), r2: +m[5] };
}

function moverFormula(f, delta) {
  if (!f) return f;
  return f.replace(/(\$?)([A-Z]{1,2})(\$?)(\d+)/g, (todo, d1, col, d2, fila) => (d2 ? todo : d1 + col + (Number(fila) + delta)));
}

/**
 * Crea una hoja simulada.
 * eventos: arreglo de objetos { 'CIUDAD': 'LEON', ... } con nombres de columna.
 */
// Pestaña POR REAGENDAR: ESTADO, DESDE, NOTA, ANTICIPO FINAL, CIERRE y luego las columnas del evento (sin fórmulas).
export const ENCABEZADOS_ESPERA = ['ESTADO', 'DESDE', 'NOTA', 'ANTICIPO FINAL', 'CIERRE']
  .concat(ENCABEZADOS.filter((h) => h !== 'REALIZADO' && h !== 'OP'));

export function crearHoja({ eventos = [], filasVaciasEnTabla = 0, ocupadoDebajo = false, debajo = [], djs = [], rechazos = null, sinListaRechazos = false, maxFilas: filasHoja = 2892, espera = null } = {}) {
  const celdas = new Map(); // "fila:col" → { v, f, fmt }
  const clave = (r, c) => r + ':' + c;
  const leerCelda = (r, c) => celdas.get(clave(r, c)) || { v: '', f: null, fmt: null };
  const ponerCelda = (r, c, cel) => celdas.set(clave(r, c), { v: cel.v ?? '', f: cel.f ?? null, fmt: cel.fmt ?? null });

  const C0 = 2; // columna B
  ENCABEZADOS.forEach((h, i) => ponerCelda(12, C0 + i, { v: h }));
  // ev = evento con nombres de columna; 'formulas' = fila con solo REALIZADO y OP; ev.sinFormulas = sin ellas.
  const ponerEvento = (r, ev) => {
    ENCABEZADOS.forEach((h, i) => {
      const formulas = ev === 'formulas' || !ev.sinFormulas;
      if (h === 'REALIZADO') { if (formulas) ponerCelda(r, C0 + i, { f: `=IF(G${r}< TODAY(),"SI",IF(G${r} > TODAY(),"NO",IF((G${r} + VALUE(I${r}) + 5/24) <= NOW(),"SI","NO")))`, fmt: 'txt' }); }
      else if (h === 'OP') { if (formulas) ponerCelda(r, C0 + i, { f: '=ROW()-12', fmt: 'num' }); }
      else if (ev !== 'formulas') ponerCelda(r, C0 + i, { v: ev[h] ?? '', fmt: h.includes('FECHA') ? 'fecha' : h.startsWith('INICIO') ? 'hora' : 'gen' });
    });
  };
  eventos.forEach((ev, n) => ponerEvento(13 + n, ev));
  const ultimaFila = 12 + eventos.length + filasVaciasEnTabla;
  // Filas pegadas debajo de la tabla (fuera de ella), como si alguien las hubiera escrito a mano.
  debajo.forEach((ev, n) => ponerEvento(ultimaFila + 1 + n, ev));
  // Lista de lugares rechazados (columnas Y:AC = FECHA, ESTADO, MUNICIPIO, FECHA NEGADA, COORDENADAS),
  // fuera de la tabla, hasta bastante abajo (o hasta la fila «rechazos»). Lugares inventados.
  if (!sinListaRechazos) {
    ponerCelda(11, 25, { v: 'LUGARES A LOS QUE SE HA RECHAZADO EL SERVICIO' });
    ['FECHA', 'ESTADO', 'MUNICIPIO', 'FECHA NEGADA', 'COORDENADAS'].forEach((h, i) => ponerCelda(12, 25 + i, { v: h }));
  }
  const finRechazos = rechazos ?? ultimaFila + debajo.length + 6;
  for (let r = 13; r <= finRechazos; r++) {
    ponerCelda(r, 25, { v: SERIAL('2026-07-31'), fmt: 'dd-mm' });
    ponerCelda(r, 26, { v: 'ESTADO ' + r });
    ponerCelda(r, 27, { v: 'MUNICIPIO ' + r });
  }
  if (ocupadoDebajo) ponerCelda(ultimaFila + 1, 10, { v: 'algo escrito abajo' });

  const tabla = {
    tableId: '1415008404',
    name: 'TABLA AGENDA',
    range: { sheetId: 0, startRowIndex: 11, endRowIndex: ultimaFila, startColumnIndex: 1, endColumnIndex: 23 },
    columnProperties: ENCABEZADOS.map((h, i) => {
      const p = { columnName: h };
      if (i) p.columnIndex = i; // la API omite columnIndex 0
      if (LISTAS[h]) {
        p.columnType = 'DROPDOWN';
        p.dataValidationRule = { condition: { type: 'ONE_OF_LIST', values: LISTAS[h].map(([v, fondo]) => {
          const o = { userEnteredValue: v };
          if (fondo) o.dropdownStyle = { backgroundColorStyle: fondo, foregroundColorStyle: { rgbColor: {} } };
          return o;
        }) } };
      }
      return p;
    }),
  };

  const registro = { updateTable: 0, sortRange: 0, escrituras: 0, formatos: 0, listaDj: 0, escriturasData: 0, esperaCreada: 0, escriturasEspera: 0, borradasEspera: 0 };
  // POR REAGENDAR: null = no existe; si no, filas[0] = encabezados (fila 1 de la pestaña).
  // espera: arreglo de renglones (objetos con nombres de columna) para empezar con la pestaña ya creada.
  let esp = null;
  const filaEspera = (o) => ENCABEZADOS_ESPERA.map((h) => o[h] ?? '');
  if (espera) esp = { sheetId: 4242, filas: [ENCABEZADOS_ESPERA.slice()].concat(espera.map(filaEspera)), rowCount: 500, formatos: [] };
  // Pestaña DATA: encabezados en P2:T2 y DJs desde la fila 3 (CIUDAD, NOMBRE, COORDENADAS, SONIDO, TELEFONO).
  const data = { cab: ['CIUDAD', 'NOMBRE', 'COORDENADAS', 'SONIDO', 'TELEFONO'], filas: djs.map((f) => f.slice()) };
  let maxFilas = filasHoja;

  function valorCalculado(r, c) {
    const cel = leerCelda(r, c);
    if (!cel.f) return cel.v;
    if (/^=ROW\(\)-12$/.test(cel.f)) return r - 12;
    const g = /G(\d+)/.exec(cel.f);
    if (g) {
      const fecha = leerCelda(Number(g[1]), 7).v;
      return typeof fecha === 'number' && Math.floor(fecha) < HOY ? 'SI' : 'NO';
    }
    return '#FORMULA';
  }

  const Sheets = {
    Spreadsheets: {
      get(id, opts) {
        return JSON.parse(JSON.stringify({
          sheets: [
            { properties: { sheetId: 0, title: 'AGENDA', gridProperties: { rowCount: maxFilas } }, tables: [tabla] },
            { properties: { sheetId: 1286754118, title: 'DATA' } },
          ].concat(esp ? [{ properties: { sheetId: esp.sheetId, title: 'POR REAGENDAR', gridProperties: { rowCount: esp.rowCount } } }] : []),
        }));
      },
      batchUpdate(body) {
        const replies = [];
        body.requests.forEach((req) => {
          const enEspera = (sid) => { if (!esp || sid !== esp.sheetId) throw new Error('sheetId de POR REAGENDAR desconocido: ' + sid); };
          if (req.addSheet) {
            const p = req.addSheet.properties;
            if (p.title !== 'POR REAGENDAR' || esp) throw new Error('addSheet inesperado: ' + p.title);
            esp = { sheetId: 4242, filas: [], rowCount: p.gridProperties.rowCount, congeladas: p.gridProperties.frozenRowCount, formatos: [] };
            registro.esperaCreada++;
            replies.push({ addSheet: { properties: { sheetId: esp.sheetId, title: p.title } } });
            return;
          }
          if (req.appendDimension) {
            enEspera(req.appendDimension.sheetId);
            esp.rowCount += req.appendDimension.length;
            replies.push({});
            return;
          }
          if (req.deleteDimension) {
            const r = req.deleteDimension.range;
            enEspera(r.sheetId);
            if (r.dimension !== 'ROWS' || r.startIndex < 1) throw new Error('deleteDimension inesperado');
            esp.filas.splice(r.startIndex, r.endIndex - r.startIndex);
            esp.rowCount -= r.endIndex - r.startIndex;
            registro.borradasEspera++;
            replies.push({});
            return;
          }
          if (req.repeatCell && esp && req.repeatCell.range.sheetId === esp.sheetId) {
            // En su propia pestaña: negritas del encabezado y formatos de número.
            if (!['userEnteredFormat.numberFormat', 'userEnteredFormat.textFormat.bold'].includes(req.repeatCell.fields)) throw new Error('repeatCell no permitido en POR REAGENDAR');
            esp.formatos.push({ rango: req.repeatCell.range, formato: req.repeatCell.cell.userEnteredFormat });
            replies.push({});
            return;
          }
          replies.push({});
          if (req.updateTable) {
            if (req.updateTable.table.tableId !== tabla.tableId) throw new Error('tableId desconocido');
            if (req.updateTable.fields === 'columnProperties') {
              // Se manda la lista completa de columnas: debe venir igual, salvo opciones nuevas al final de DJ.
              const nuevas = req.updateTable.table.columnProperties;
              if (nuevas.length !== tabla.columnProperties.length) throw new Error('columnProperties incompletas');
              nuevas.forEach((c, i) => {
                const antes = JSON.parse(JSON.stringify(tabla.columnProperties[i]));
                const ahora = JSON.parse(JSON.stringify(c));
                if (antes.columnName === 'DJ') {
                  const va = antes.dataValidationRule.condition.values, vn = ahora.dataValidationRule.condition.values;
                  if (JSON.stringify(vn.slice(0, va.length)) !== JSON.stringify(va)) throw new Error('cambiaron opciones o colores de DJ');
                  vn.slice(va.length).forEach((o) => { if (Object.keys(o).join() !== 'userEnteredValue') throw new Error('opción nueva con algo más que el valor'); });
                  ahora.dataValidationRule.condition.values = va;
                }
                if (JSON.stringify(ahora) !== JSON.stringify(antes)) throw new Error('cambió la columna ' + antes.columnName);
              });
              tabla.columnProperties = JSON.parse(JSON.stringify(nuevas));
              registro.listaDj++;
              return;
            }
            if (req.updateTable.fields !== 'range') throw new Error('updateTable con campos inesperados');
            Object.assign(tabla.range, req.updateTable.table.range);
            registro.updateTable++;
          } else if (req.sortRange) {
            registro.sortRange++;
            const rg = req.sortRange.range;
            const col = req.sortRange.sortSpecs[0].dimensionIndex + 1;
            const filas = [];
            for (let r = rg.startRowIndex + 1; r <= rg.endRowIndex; r++) {
              const fila = [];
              for (let c = rg.startColumnIndex + 1; c <= rg.endColumnIndex; c++) fila.push({ ...leerCelda(r, c) });
              filas.push({ desde: r, fila, llave: leerCelda(r, col).v });
            }
            const orden = filas.map((x, i) => ({ ...x, i })).sort((a, b) => {
              const va = typeof a.llave === 'number' ? a.llave : Infinity;
              const vb = typeof b.llave === 'number' ? b.llave : Infinity;
              return va - vb || a.i - b.i;
            });
            orden.forEach((x, k) => {
              const r = rg.startRowIndex + 1 + k;
              x.fila.forEach((cel, j) => ponerCelda(r, rg.startColumnIndex + 1 + j, { ...cel, f: moverFormula(cel.f, r - x.desde) }));
            });
          } else if (req.repeatCell) {
            // Solo se permite cambiar el formato de número (nunca colores ni bordes).
            if (req.repeatCell.fields !== 'userEnteredFormat.numberFormat') throw new Error('repeatCell con campos no permitidos: ' + req.repeatCell.fields);
            const rg = req.repeatCell.range;
            if (rg.sheetId !== 0) throw new Error('sheetId desconocido');
            for (let r = rg.startRowIndex + 1; r <= rg.endRowIndex; r++) for (let c = rg.startColumnIndex + 1; c <= rg.endColumnIndex; c++) {
              ponerCelda(r, c, { ...leerCelda(r, c), fmt: req.repeatCell.cell.userEnteredFormat.numberFormat.pattern });
              registro.formatos++;
            }
          } else {
            throw new Error('Petición no simulada: ' + Object.keys(req)[0]);
          }
        });
        return { replies };
      },
      Values: {
        get(id, a1, opts) {
          if (opts.valueRenderOption !== 'UNFORMATTED_VALUE' || opts.dateTimeRenderOption !== 'SERIAL_NUMBER') throw new Error('opciones inesperadas');
          const { hoja: nombreHoja, c1, r1, c2, r2 } = parseA1(a1);
          if (nombreHoja === 'POR REAGENDAR') {
            if (!esp) throw new Error('Unable to parse range: ' + a1);
            if (c1 !== 1 || r1 !== 1 || c2 !== ENCABEZADOS_ESPERA.length) throw new Error('rango de POR REAGENDAR inesperado: ' + a1);
            const filas = esp.filas.slice(0, r2).map((f) => {
              const x = f.slice(0, c2);
              while (x.length && x[x.length - 1] === '') x.pop();
              return x;
            });
            while (filas.length && !filas[filas.length - 1].length) filas.pop();
            return filas.length ? { values: filas } : {};
          }
          if (nombreHoja === 'DATA') {
            // Pestaña DATA: solo P:T, desde la fila 2 (encabezados) o 3 (DJs).
            if (c1 !== 16 || c2 > 20 || (r1 !== 2 && r1 !== 3)) throw new Error('rango de DATA inesperado: ' + a1);
            const filas = (r1 === 2 ? [data.cab] : []).concat(data.filas).slice(0, r2 - r1 + 1).map((f) => {
              const x = f.slice(0, c2 - c1 + 1);
              while (x.length && (x[x.length - 1] === '' || x[x.length - 1] === undefined)) x.pop();
              return x;
            });
            while (filas.length && !filas[filas.length - 1].length) filas.pop();
            return filas.length ? { values: filas } : {};
          }
          const values = [];
          for (let r = r1; r <= r2; r++) {
            const fila = [];
            for (let c = c1; c <= c2; c++) fila.push(valorCalculado(r, c));
            while (fila.length && fila[fila.length - 1] === '') fila.pop();
            values.push(fila);
          }
          while (values.length && values[values.length - 1].length === 0) values.pop();
          return values.length ? { values } : {};
        },
        batchUpdate(body) {
          if (body.valueInputOption !== 'USER_ENTERED') throw new Error('se esperaba USER_ENTERED');
          body.data.forEach(({ range, values }) => {
            const { hoja: nombreHoja, r1, c1, c2, r2 } = parseA1(range);
            if (nombreHoja === 'POR REAGENDAR') {
              if (!esp || c1 !== 1 || r1 !== r2 || values.length !== 1 || values[0].length !== c2) throw new Error('escritura en POR REAGENDAR inesperada: ' + range);
              if (r1 > esp.rowCount) throw new Error('POR REAGENDAR no tiene la fila ' + r1);
              while (esp.filas.length < r1) esp.filas.push(ENCABEZADOS_ESPERA.map(() => ''));
              const fila = esp.filas[r1 - 1];
              Array.from(values[0]).forEach((v, j) => {
                if (typeof v === 'string' && v.startsWith('=')) throw new Error('fórmula en POR REAGENDAR');
                fila[j] = typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v;
              });
              registro.escriturasEspera++;
              return;
            }
            if (nombreHoja === 'DATA') {
              if (c1 !== 16 || c2 !== 20 || r1 !== 3 || values.length !== r2 - r1 + 1) throw new Error('escritura en DATA inesperada: ' + range);
              values.forEach((fila, i) => {
                if (fila.length !== 5) throw new Error('fila de DATA sin 5 columnas');
                data.filas[i] = Array.from(fila, (v) => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v));
              });
              registro.escriturasData++;
              return;
            }
            if (nombreHoja !== 'AGENDA') throw new Error('hoja inesperada: ' + nombreHoja);
            if (values[0].length !== c2 - c1 + 1) throw new Error('ancho de valores no coincide con ' + range);
            values[0].forEach((v, j) => {
              const c = c1 + j;
              const prev = leerCelda(r1, c);
              let cel;
              if (typeof v === 'number') cel = { v, f: null };
              else if (v === '') cel = { v: '', f: null };
              else if (v.startsWith("'")) cel = { v: v.slice(1), f: null };
              else if (v.startsWith('=')) cel = { v: '', f: v };
              else if (/^-?\d+(\.\d+)?$/.test(v)) cel = { v: Number(v), f: null };
              else cel = { v, f: null };
              ponerCelda(r1, c, { ...cel, fmt: prev.fmt });
              registro.escrituras++;
            });
          });
          return {};
        },
      },
    },
  };

  function rango(r, c, nr = 1, nc = 1) {
    return {
      r, c, nr, nc,
      isBlank() {
        for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
          const cel = leerCelda(r + i, c + j);
          if (cel.v !== '' || cel.f) return false;
        }
        return true;
      },
      getFormula() { return leerCelda(r, c).f || ''; },
      copyTo(dest, tipo) {
        for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
          const src = leerCelda(r + i, c + j);
          const dr = dest.r + i, dc = dest.c + j;
          const dst = leerCelda(dr, dc);
          if (tipo === 'PASTE_FORMAT') ponerCelda(dr, dc, { ...dst, fmt: src.fmt });
          else if (tipo === 'PASTE_FORMULA') ponerCelda(dr, dc, { ...dst, f: moverFormula(src.f, dr - (r + i)), v: src.f ? '' : src.v });
          else throw new Error('copyTo no simulado: ' + tipo);
        }
      },
    };
  }

  const hoja = {
    getMaxRows: () => maxFilas,
    // (el rowCount de Spreadsheets.get también cambia)
    insertRowsAfter: (_, n) => { maxFilas += n; },
    getRange: (r, c, nr, nc) => rango(r, c, nr, nc),
  };

  class FechaFija extends Date {
    constructor(...a) { if (a.length) super(...a); else super(AHORA); }
    static now() { return AHORA; }
  }

  const contexto = {
    Date: FechaFija,
    Sheets,
    console,
    SpreadsheetApp: {
      CopyPasteType: { PASTE_FORMAT: 'PASTE_FORMAT', PASTE_FORMULA: 'PASTE_FORMULA' },
      flush() {},
      getActiveSpreadsheet: () => ({
        getId: () => 'ID_DE_PRUEBA',
        getUrl: () => 'https://docs.google.com/spreadsheets/d/ID_DE_PRUEBA/edit',
        getSpreadsheetTimeZone: () => 'America/Mexico_City',
        getSheetByName: (n) => (n === 'AGENDA' ? hoja : null),
      }),
    },
    LockService: { getDocumentLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: {
      formatDate(fecha, tz, fmt) {
        const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
          timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
        }).formatToParts(fecha).map((x) => [x.type, x.value]));
        if (fmt === 'yyyy-MM-dd') return `${p.year}-${p.month}-${p.day}`;
        if (fmt === 'HH:mm') return `${p.hour}:${p.minute}`;
        throw new Error('formato no simulado ' + fmt);
      },
    },
  };
  vm.createContext(contexto);
  vm.runInContext(CODIGO, contexto, { filename: 'Codigo.gs' });

  const llamar = (fn, ...args) => JSON.parse(JSON.stringify(contexto[fn](...args)));

  return {
    llamar,
    contexto,
    tabla,
    registro,
    celda: (r, c) => leerCelda(r, typeof c === 'string' ? letraACol(c) : c),
    fila: (r) => {
      const o = {};
      ENCABEZADOS.forEach((h, i) => { o[h] = valorCalculado(r, C0 + i); });
      return o;
    },
    // La lista de lugares rechazados (Y:AC), renglón por renglón, para ver que no se mueva.
    columnaY: (r1, r2) => { const out = []; for (let r = r1; r <= r2; r++) out.push([25, 26, 27, 28, 29].map((c) => leerCelda(r, c).v).join('|')); return out; },
    poner: (r, c, v) => ponerCelda(r, typeof c === 'string' ? letraACol(c) : c, { v }),
    data,
    espera: () => esp,
    // Renglón de POR REAGENDAR como objeto con nombres de columna (r = fila de la pestaña).
    filaEspera: (r) => Object.fromEntries(ENCABEZADOS_ESPERA.map((h, j) => [h, esp.filas[r - 1]?.[j] ?? ''])),
    maxFilas: () => maxFilas,
  };
}

/** Evento de ejemplo (datos inventados) con nombres de columna. */
export function eventoEjemplo(dias, extra = {}) {
  return {
    'SONIDO DE': 'OSVALDO', CIUDAD: 'LEON', DJ: 'DJ UNO', 'TIPO SONIDO': 'MACKIE',
    FECHA: HOY + dias, 'TIPO EVENTO': 'BODA', 'INICIO DEL EVENTO': 0.75, 'TOT.HORAS': 5,
    CLIENTE: 4770000000 + dias + 100, 'TIPO MUSICA': 'Música variada', DOMICILIO: 'https://maps.example/x',
    'TOTAL EVENTO': 3000, ANTICIPO: 500, GASOLINA: 0, ...extra,
  };
}
