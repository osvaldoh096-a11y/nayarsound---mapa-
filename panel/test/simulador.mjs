// Servidor local de la carpeta del repositorio y simulador de Google
// (inicio de sesión y API de Sheets) para probar el panel en Chromium.
// Con --snapshot usa una copia real guardada FUERA del repositorio.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCHIVOS, ORDEN_ARCHIVOS, TAREAS } from '../js/fuentes.js';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
};

export function servir() {
  return new Promise((resolve) => {
    const servidor = createServer(async (req, res) => {
      const ruta = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
      let archivo = join(RAIZ, ruta);
      if (archivo.endsWith('/')) archivo += 'index.html';
      try {
        const cuerpo = await readFile(archivo);
        res.writeHead(200, { 'Content-Type': TIPOS[extname(archivo)] ?? 'application/octet-stream' });
        res.end(cuerpo);
      } catch {
        res.writeHead(404); res.end('no encontrado');
      }
    });
    servidor.listen(0, '127.0.0.1', () => resolve({ servidor, url: `http://127.0.0.1:${servidor.address().port}` }));
  });
}

// IDs de los archivos que lee el panel (el simulador responde por ellos).
export const IDS = Object.fromEntries(ORDEN_ARCHIVOS.map((k) => [k, ARCHIVOS[k].id]));

/**
 * Simula el inicio de sesión de Google y la API de Sheets (values:batchGet).
 * datos: { [clave]: { meta: {titulo, zona, pestanas}, valores: [rango1, rango2, ...] } }
 * fallas: { [clave]: estadoHttp | () => estadoHttp } para simular errores.
 */
export async function simularGoogle(contexto, datosOriginales, { fallas = {}, tareas = [['TAREA', 'HECHA', 'CREADA', 'COMPLETADA'], ['Llamar al banco', '', '2026-11-01 10:00', '']] } = {}) {
  // Cada escenario trabaja sobre su propia copia: lo que escribe uno no cambia al siguiente.
  const datos = structuredClone(datosOriginales);
  await contexto.addInitScript(() => {
    window.google = { accounts: { oauth2: {
      initTokenClient: (cfg) => ({
        requestAccessToken: () => setTimeout(() => cfg.callback({ access_token: 'token-de-prueba', expires_in: 3600, scope: cfg.scope }), 20),
      }),
      hasGrantedAllScopes: () => true,
      revoke: (_t, cb) => cb?.(),
    } } };
  });
  await contexto.route('https://accounts.google.com/**', (ruta) => ruta.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  // API de gasto en anuncios (Vercel): respuesta fija para las pruebas.
  await contexto.route('https://*.vercel.app/**', (ruta) => ruta.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify({ cuentas: [{ nombre: 'NS - GUADALAJARA', presupuesto: 245, gasto: 168.79, moneda: 'MXN' }, { nombre: 'NS - TEPIC', presupuesto: 215, gasto: 156.12, moneda: 'MXN' }, { nombre: 'NS - LEON', presupuesto: 140, gasto: 95.54, moneda: 'MXN' }, { nombre: 'NS - MONTERREY', presupuesto: 0, gasto: 0, moneda: 'MXN' }], presupuesto: 600, total: 420.45, moneda: 'MXN', actualizado: '2026-11-07T20:00:00Z' }) }));
  const porId = Object.fromEntries(Object.entries(IDS).map(([k, id]) => [id, k]));
  // Un archivo que no viene en los datos (copia anterior a ese negocio) se lee vacío.
  for (const k of Object.keys(IDS)) datos[k] ??= { meta: {}, valores: [] };
  const lecturas = [];
  // Pestañas que el panel no lee al cargar, pero sí al escribir (A1 = esquina).
  // NAYARSOUND › GASTOS: encabezados en la fila 10 (B:I) y dos gastos de ejemplo.
  const gastos = Array.from({ length: 9 }, () => []);
  gastos.push(['', 'OP.', 'FECHA', 'DUEÑO', 'CIUDAD', 'TIPO', 'CONCEPTO', 'TOTAL', 'AUX']);
  gastos.push(['', 1, 46356, 'OSVALDO', 'TEPIC', 'PUBLICIDAD', 'ADS', 6937, 'NOVIEMBRE 2026']);
  gastos.push(['', 2, 46356, 'OSVALDO', 'GUADALAJARA', 'AT. CLIENTE', 'AT. CLIENTE', 6345, 'NOVIEMBRE 2026']);
  const extras = { nayarsound: { GASTOS: { filas: gastos, base: { c1: 1, f1: 1 } } } };
  const num = (l) => [...l].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  const partir = (r) => {
    const m = r.match(/^'?(.+?)'?!([A-Z]+)(\d+)(?::([A-Z]+)(\d+)?)?$/);
    return { hoja: m[1], c1: num(m[2]), f1: Number(m[3]), c2: m[4] ? num(m[4]) : num(m[2]), f2: m[5] ? Number(m[5]) : (m[4] ? null : Number(m[3])) };
  };
  // Cuadrícula completa de una pestaña y su esquina superior izquierda.
  const cuadricula = (clave, hoja) => {
    const rangos = Object.values(ARCHIVOS[clave].rangos);
    const i = rangos.findIndex((r) => partir(r).hoja === hoja);
    if (i < 0) return extras[clave]?.[hoja] ?? null;
    const base = partir(rangos[i]);
    return { filas: datos[clave].valores[i] ?? (datos[clave].valores[i] = []), base };
  };
  const recorte = (clave, rango) => {
    const esperados = Object.values(ARCHIVOS[clave].rangos);
    const exacto = esperados.indexOf(rango);
    if (exacto >= 0) return datos[clave].valores[exacto] ?? [];
    const r = partir(rango);
    const g = cuadricula(clave, r.hoja);
    if (!g) return [];
    const salida = [];
    for (let f = r.f1; f <= (r.f2 ?? r.f1 + g.filas.length); f++) {
      const fila = g.filas[f - g.base.f1] ?? [];
      salida.push(Array.from({ length: r.c2 - r.c1 + 1 }, (_, k) => fila[r.c1 - g.base.c1 + k] ?? ''));
    }
    return salida;
  };
  // Como en la hoja: AGENDA Y VENTAS L (pago DJ) y T (PAGO) son fórmulas que buscan la
  // LLAVE en PAGOS DJ. (S no se recalcula: los datos se comparten entre escenarios de prueba.)
  const sincronizarPagosDj = (clave) => {
    const v = cuadricula(clave, 'AGENDA Y VENTAS'); const pg = cuadricula(clave, 'PAGOS DJ');
    if (!v || !pg) return;
    const enc = v.filas.findIndex((f) => (f ?? []).includes('LLAVE'));
    if (enc < 0) return;
    const h = v.filas[enc].map((x) => String(x).trim());
    const cLl = h.indexOf('LLAVE'); const cDj = h.indexOf('DJ', h.indexOf('DJ') + 1); const cPago = h.indexOf('PAGO');
    const mapa = new Map();
    for (const f of pg.filas.slice(1)) if (f?.[0]) mapa.set(String(f[0]).trim(), f);
    for (const f of v.filas.slice(enc + 1)) {
      const reg = mapa.get(String(f?.[cLl] ?? '').trim());
      if (!f || !f[cLl]) continue;
      f[cDj] = reg ? (reg[1] ?? '') : ''; f[cPago] = reg ? (reg[2] ?? '') : '';
    }
  };
  await contexto.route('https://sheets.googleapis.com/**', async (ruta) => {
    const url = new URL(ruta.request().url());
    const metodo = ruta.request().method();
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, POST' };
    if (metodo === 'OPTIONS') return ruta.fulfill({ status: 204, headers: cors });
    if (ruta.request().headers().authorization !== 'Bearer token-de-prueba') return ruta.fulfill({ status: 401, headers: cors, body: '{}' });
    if (url.pathname.includes(`/spreadsheets/${TAREAS.id}/`) || url.pathname.endsWith(`/spreadsheets/${TAREAS.id}:batchUpdate`)) return tareasSim(ruta, url, metodo, cors);
    if (metodo === 'POST' && url.pathname.endsWith(':batchUpdate')) {
      lecturas.push({ metodo, clave: 'formato', celda: ':batchUpdate', valor: JSON.parse(ruta.request().postData() ?? '{}').requests });
      return ruta.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ replies: [] }) });
    }
    const m = url.pathname.match(/\/v4\/spreadsheets\/([^/:]+)\/values(?::batchGet|\/(.+))$/);
    const clave = m && porId[decodeURIComponent(m[1])];
    if (ruta.request().headers().authorization !== 'Bearer token-de-prueba') return ruta.fulfill({ status: 401, headers: cors, body: '{}' });
    if (!clave) return ruta.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: '{"error":{"message":"no existe"}}' });
    if (metodo === 'PUT' && m[2]) {
      const celda = decodeURIComponent(m[2]);
      const valores = JSON.parse(ruta.request().postData() ?? '{}').values ?? [[]];
      const valor = valores[0]?.[0];
      lecturas.push({ metodo, clave, celda, valor, valores });
      const r = partir(celda);
      const g = cuadricula(clave, r.hoja);
      valores.forEach((vf, k) => {
        const fila = g.filas[r.f1 - g.base.f1 + k] ?? (g.filas[r.f1 - g.base.f1 + k] = []);
        vf.forEach((v, c) => { fila[r.c1 - g.base.c1 + c] = v; });
      });
      if (r.hoja === 'PAGOS DJ') sincronizarPagosDj(clave);
      return ruta.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ updatedCells: 1 }) });
    }
    lecturas.push({ metodo, clave });
    if (metodo !== 'GET') return ruta.fulfill({ status: 405, headers: cors, body: 'no permitido' });
    const falla = typeof fallas[clave] === 'function' ? fallas[clave]() : fallas[clave];
    if (falla) return ruta.fulfill({ status: falla, headers: cors, contentType: 'application/json', body: '{"error":{"message":"simulado"}}' });
    const valueRanges = url.searchParams.getAll('ranges').map((r) => ({ range: r, values: recorte(clave, r) }));
    return ruta.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ valueRanges }) });
  });
  // Hoja de tareas en memoria (A1 = encabezados).
  // Hoja propia del panel: pestañas TAREAS y SINDICATO en memoria (fila 1 = encabezados).
  const sindicato = [['DATO', 'VALOR', '', 'FECHA', 'ABONO', 'NOTA'], ['MONTO', 208738.08], ['TOTAL A PAGAR', 247476], ['PAGO MENSUAL', 10310],
    ['NUMERO DE PAGOS MENSUALES', 24], ['INICIO PRIMERA QUINCENA', 46311], ['FIN ULTIMA QUINCENA', 47041], ['TASA ANUAL', 0.13], ['QUINCENAS', 48], ['INTERES TOTAL', 38737.92]];
  const habitos = [['FECHA', 'IR AL GYM', 'CAMINAR 30 MINUTOS']];
  const venc = [46391, 46420, 46447, 46478, 46510, 46539, 46569, 46601, 46631]; // 4-ene-2027 … 1-sep-2027
  const mercadolibre = [['DATO', 'VALOR', '', 'FECHA', 'ABONO', 'NOTA', '', 'N', 'VENCE'],
    ['MONTO', 18000, '', 46344, 5613.57, 'Mensualidades 1 a 3', '', 1, ''], ['TOTAL A PAGAR', 22454.28, '', '', '', '', '', 2, ''], ['PAGO MENSUAL', 1871.19, '', '', '', '', '', 3, ''],
    ['NUMERO DE PAGOS MENSUALES', 12, '', '', '', '', '', 4, venc[0]], ['TASA ANUAL', 0.39, '', '', '', '', '', 5, venc[1]], ['CAT', 0.4678, '', '', '', '', '', 6, venc[2]],
    ['INTERES TOTAL', 4454.28, '', '', '', '', '', 7, venc[3]], ['', '', '', '', '', '', '', 8, venc[4]], ['', '', '', '', '', '', '', 9, venc[5]],
    ['', '', '', '', '', '', '', 10, venc[6]], ['', '', '', '', '', '', '', 11, venc[7]], ['', '', '', '', '', '', '', 12, venc[8]]];
  const bbva = [['DATO', 'VALOR', '', 'FECHA', 'ABONO', 'NOTA', '', 'N', 'VENCE', 'MONTO'],
    ['MONTO', 110600, '', '', '', '', '', 1, 46333, 1582.92], ['SALDO PENDIENTE', 112308.21], ['PAGO QUINCENAL', ''], ['TOTAL A PAGAR', ''],
    ['QUINCENAS', 48], ['TASA ANUAL', 0.3516], ['FECHA CONTRATACION', 46329], ['FECHA VENCIMIENTO', 47058]];
  const creditos = [['CRÉDITO', 'PESTAÑA'], ['SINDICATO', 'SINDICATO'], ['MERCADO PAGO', 'MERCADOLIBRE'], ['BBVA', 'BBVA'], ['COPPEL', 'COPPEL']];
  const coppel = [['DATO', 'VALOR', '', 'FECHA', 'ABONO', 'NOTA'], ['MONTO', 10000, '', 46340, 1000], ['TOTAL A PAGAR', 12000], ['NUMERO DE PAGOS MENSUALES', 12], ['TASA ANUAL', 0.3], ['FECHA CONTRATACION', 46330]];
  const hojas = { TAREAS: tareas, SINDICATO: sindicato, HABITOS: habitos, MERCADOLIBRE: mercadolibre, BBVA: bbva, CREDITOS: creditos, COPPEL: coppel };
  function tareasSim(ruta, url, metodo, cors) {
    const ok = (cuerpo) => ruta.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(cuerpo) });
    const sub = decodeURIComponent(url.pathname.split('/values')[1] ?? '');
    const celdas = (r) => partir(r.replace(/:(append|clear)$/, ''));
    if (metodo === 'GET') {
      lecturas.push({ metodo, clave: 'tareas' });
      return ok({ valueRanges: url.searchParams.getAll('ranges').map((r) => {
        const c = celdas(r);
        const hoja = hojas[c.hoja] ?? [];
        const salida = [];
        for (let f = c.f1; f <= (c.f2 ?? hoja.length); f++) salida.push(Array.from({ length: c.c2 - c.c1 + 1 }, (_, k) => hoja[f - 1]?.[c.c1 - 1 + k] ?? ''));
        while (salida.length && salida.at(-1).every((v) => v === '')) salida.pop();
        return { range: r, values: salida };
      }) });
    }
    const cuerpo = JSON.parse(ruta.request().postData() ?? '{}');
    if (url.pathname.endsWith(':batchUpdate')) {
      lecturas.push({ metodo, clave: 'tareas', celda: ':batchUpdate', valor: cuerpo.requests });
      for (const r of cuerpo.requests ?? []) if (r.addSheet) hojas[r.addSheet.properties.title] = [];
      return ok({ replies: (cuerpo.requests ?? []).map(() => ({})) });
    }
    const rango = sub.replace(/^\//, '');
    lecturas.push({ metodo, clave: 'tareas', celda: rango, valor: cuerpo.values?.[0], entrada: url.searchParams.get('valueInputOption') });
    const c = celdas(rango);
    const hoja = hojas[c.hoja];
    if (rango.endsWith(':append')) {
      // Primera fila vacía de esas columnas, debajo de los encabezados.
      let f = 2;
      while (hoja[f - 1] && hoja[f - 1].slice(c.c1 - 1, c.c2).some((v) => v !== '' && v !== undefined)) f++;
      const fila = hoja[f - 1] ?? (hoja[f - 1] = []);
      let valores = [...cuerpo.values[0]];
      // USER_ENTERED: «AAAA-MM-DD» se vuelve fecha (número de serie) y «'texto» queda como texto.
      if (url.searchParams.get('valueInputOption') === 'USER_ENTERED') {
        valores = valores.map((v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.UTC(...v.split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0))) / 864e5 + 25569
          : typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v));
      }
      valores.forEach((v, k) => { fila[c.c1 - 1 + k] = v; });
      return ok({ updates: { updatedRange: `${c.hoja}!A${f}:D${f}` } });
    }
    if (rango.endsWith(':clear')) {
      for (let k = c.c1; k <= c.c2; k++) if (hoja[c.f1 - 1]) hoja[c.f1 - 1][k - 1] = '';
      return ok({});
    }
    cuerpo.values.forEach((valores, k) => {
      const fila = hoja[c.f1 - 1 + k] ?? (hoja[c.f1 - 1 + k] = []);
      valores.forEach((v, j) => { fila[c.c1 - 1 + j] = v; });
    });
    return ok({});
  }
  lecturas.sindicato = sindicato;
  lecturas.hojasTodo = hojas;
  lecturas.mercadolibre = mercadolibre;
  lecturas.habitos = habitos;
  lecturas.tareas = tareas;
  return lecturas;
}

/** Convierte las fuentes de demo.js al formato del simulador. */
export function datosDesdeFuentes(fuentes) {
  return Object.fromEntries(Object.entries(fuentes).map(([k, f]) => [k, {
    meta: f.meta, valores: Object.keys(ARCHIVOS[k].rangos).map((r) => f.rangos[r]),
  }]));
}
