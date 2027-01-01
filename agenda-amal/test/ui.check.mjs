// Revisa la interfaz en Chromium, conectada al servidor simulado (datos inventados).
// Ejecutar: node agenda-amal/test/ui.check.mjs [carpeta-capturas]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crearHoja, eventoEjemplo, HOY } from './simulador.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const INDEX = pathToFileURL(path.join(AQUI, '..', 'Index.html')).href;
const CAPTURAS = process.argv[2] || '';
// Como en doGet(): Apps Script agrega la etiqueta viewport con addMetaTag.
const TEMP = fs.mkdtempSync(path.join(os.tmpdir(), 'agenda-ui-'));
const INDEX_CON_VIEWPORT = pathToFileURL(path.join(TEMP, 'Index.html')).href;
fs.writeFileSync(path.join(TEMP, 'Index.html'), fs.readFileSync(fileURLToPath(INDEX), 'utf8')
  .replace('<head>', '<head><meta name="viewport" content="width=device-width, initial-scale=1">'));

const iso = (dias) => new Date(Date.UTC(1899, 11, 30) + (HOY + dias) * 864e5).toISOString().slice(0, 10);

const h = crearHoja({
  eventos: [
    eventoEjemplo(-20, { CIUDAD: 'TEPIC' }),
    eventoEjemplo(-3, { CIUDAD: 'TEPIC', DJ: 'DJ DOS', 'NOMBRE CLIENTE': 'Cliente Pasado' }),
    eventoEjemplo(0, { CIUDAD: 'GUADALAJARA', 'NOMBRE CLIENTE': 'Ana Ejemplo', GASOLINA: '', 'TIPO MUSICA': 'Cumpleaños 40.\nCumbias y rock en español, nada de reguetón.' }),
    eventoEjemplo(0, { CIUDAD: 'LEON', DJ: 'DJ TRES', 'INICIO DEL EVENTO': 0.625, 'NOMBRE CLIENTE': 'Luis Prueba', FACTURA: 'SI', 'Horas Extra': 1 }),
    eventoEjemplo(1, { CIUDAD: 'LEON', 'NOMBRE CLIENTE': 'Marta Demo', 'TIPO EVENTO': 'XV' }),
    eventoEjemplo(4, { CIUDAD: 'TEPIC', DJ: 'BUSCAR', 'SONIDO DE': 'JORGE', 'TIPO SONIDO': 'ALIEN', 'NOMBRE CLIENTE': 'Pedro Muestra', COORDENADAS: '21.48, -104.89' }),
    eventoEjemplo(12, { CIUDAD: 'GUADALAJARA', DJ: 'DJ DOS', 'NOMBRE CLIENTE': 'Sofía Ficticia', GASOLINA: 600, 'TIPO EVENTO': 'POSADA' }),
    eventoEjemplo(40, { 'NOMBRE CLIENTE': 'Evento Lejano', ANTICIPO: '', 'INICIO DEL EVENTO': 22 / 24, 'TOT.HORAS': 8 }),
    eventoEjemplo(70, { DJ: '', 'NOMBRE CLIENTE': 'Sin DJ Aún' }), // León, sin DJ
  ],
  // Pestaña DATA (DJ CERCANO): ubicaciones inventadas
  djs: [
    ['LEON', 'DJ UNO', '21.13, -101.68'],
    ['LEON', 'DJ DOS', '21.10, -101.70'],
    ['LEON', 'DJ TRES', '21.20, -101.60'],
    ['LEON', 'NUEVO DJ', '21.12, -101.69'],
    ['GUADALAJARA', 'DJ DOS', '20.66, -103.35'],
  ],
});
// OpenRouteService simulado (minutos inventados): DJ TRES llega antes aunque esté más lejos en línea recta
const MINUTOS_RUTA = { '21.2,-101.6': 6, '21.1,-101.7': 9, '21.13,-101.68': 14, '21.12,-101.69': 3 };
h.contexto.PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => (k === 'ORS_KEY' ? 'CLAVE_PRUEBA' : null) }) };
h.contexto.UrlFetchApp = {
  fetch(url, opts) {
    if (!url.includes('openrouteservice')) throw new Error('sin red');
    rutasPedidas.push(url);
    if (url.includes('/directions/')) {
      // Ruta por calle simulada: de inicio a fin con una vuelta en medio
      const [, a, b] = /start=([^&]+)&end=([^&]+)/.exec(url);
      const [x1, y1] = a.split(',').map(Number), [x2, y2] = b.split(',').map(Number);
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ features: [{
        geometry: { coordinates: [[x1, y1], [x1, y2], [x2, y2]] }, properties: { summary: { distance: 5000, duration: 600 } } }] }) };
    }
    const cuerpo = JSON.parse(opts.payload);
    if (!cuerpo.metrics.includes('duration')) { // OPTIMIZAR: matriz de varios eventos a varios DJs, solo km
      const km = (a, b) => { const [lng1, lat1] = cuerpo.locations[a], [lng2, lat2] = cuerpo.locations[b]; return Math.hypot((lat2 - lat1) * 111.32, (lng2 - lng1) * 104) * 1.25; };
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ distances: cuerpo.sources.map((s) => cuerpo.destinations.map((d) => km(s, d) * 1000)) }) };
    }
    const locs = cuerpo.locations.slice(1);
    const min = locs.map(([lng, lat]) => MINUTOS_RUTA[lat + ',' + lng]);
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ durations: [min.map((m) => m * 60)], distances: [min.map((m) => m * 700)] }) };
  },
  fetchAll(pedidos) { return pedidos.map((p) => this.fetch(p.url, p)); },
};

const rutasPedidas = [];
const errores = [];
// Leaflet y los mosaicos del mapa salen de aquí (sin internet): el mismo archivo que publica unpkg.
const LEAFLET_DIR = path.dirname(require.resolve('leaflet/dist/leaflet.js', { paths: [process.env.LEAFLET_DIR || '/tmp', AQUI] }));
const PNG_GRIS = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN89+7dfwAJSQPXrtk6TwAAAABJRU5ErkJggg==', 'base64');
const browser = await chromium.launch();
async function pagina(opciones) {
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  await page.route('https://unpkg.com/leaflet@1.9.4/dist/*', (r) => {
    const nombre = new URL(r.request().url()).pathname.split('/').pop();
    r.fulfill({ path: path.join(LEAFLET_DIR, nombre), headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': nombre.endsWith('.css') ? 'text/css' : 'application/javascript' } });
  });
  await page.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ body: PNG_GRIS, contentType: 'image/png' }));
  page.on('pageerror', (e) => errores.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
  await page.exposeFunction('__servidor', (fn, args) => {
    try { return { ok: h.llamar(fn, ...args) }; } catch (e) { return { error: e.message }; }
  });
  await page.addInitScript(() => {
    function corredor(ok, falla) {
      return new Proxy({}, {
        get(_, nombre) {
          if (nombre === 'withSuccessHandler') return (f) => corredor(f, falla);
          if (nombre === 'withFailureHandler') return (f) => corredor(ok, f);
          return (...args) => {
            setTimeout(async () => {
              const r = await window.__servidor(nombre, args);
              if (r.error) falla && falla(new Error(r.error)); else ok && ok(r.ok);
            }, 60);
          };
        },
      });
    }
    window.google = { script: { run: corredor(null, null) } };
  });
  // Como en doGet(): Apps Script agrega la etiqueta viewport con addMetaTag.
  await page.goto(INDEX_CON_VIEWPORT);
  await page.waitForSelector('.evento');
  return page;
}

const page = await pagina({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: CAPTURAS ? 2 : 1 });

// 0) Meses plegables: al abrir solo está abierto el mes actual; tocar el mes lo abre o lo cierra
assert.equal(await page.locator('#filtroMes').count(), 0, 'ya no hay selector de mes');
const cabMeses = () => page.locator('#lista .mes-btn').evaluateAll((bs) => bs.map((b) =>
  b.querySelector('.mes-nombre').textContent + ' ' + b.querySelector('.mes-n').textContent + (b.getAttribute('aria-expanded') === 'true' ? ' ▾' : ' ▸')));
assert.deepEqual(await cabMeses(), ['DICIEMBRE 4 ▾', 'ENERO 2027 1 ▸', 'FEBRERO 2027 1 ▸', 'MARZO 2027 1 ▸']);
assert.equal(await page.locator('tr.evento').count(), 4);
assert.equal(await page.locator('#conteo').textContent(), '7'); // el conteo es de todos
await page.click('.mes-btn[data-mes="2027-01"]');
assert.equal(await page.locator('tr.evento').count(), 5);
assert.equal(await page.locator('tr.evento', { hasText: 'Sofía Ficticia' }).count(), 1);
await page.click('.mes-btn[data-mes="2026-12"]');
assert.deepEqual(await cabMeses(), ['DICIEMBRE 4 ▸', 'ENERO 2027 1 ▾', 'FEBRERO 2027 1 ▸', 'MARZO 2027 1 ▸']);
assert.equal(await page.locator('tr.evento').count(), 1);
assert.equal(await page.locator('#tituloForm').textContent(), 'Agendar', 'tocar el mes no abre la edición');
if (CAPTURAS) await page.locator('#panelLista').screenshot({ path: path.join(CAPTURAS, 'agenda-meses.png') });
for (const k of ['2026-12', '2027-02', '2027-03']) await page.click('.mes-btn[data-mes="' + k + '"]');
assert.equal(await page.locator('tr.evento').count(), 7);

// 1) Tabla: desde hoy (6 eventos), con HOY/MAÑANA, avisos y colores de la hoja
assert.equal(await page.locator('tr.evento').count(), 7);
assert.equal(await page.locator('#conteo').textContent(), '7');
assert.match(await page.locator('#leido').textContent(), /^\d\d:\d\d · V\d+$/);
assert.equal(await page.locator('td.c-dia .etq', { hasText: 'HOY' }).count(), 1);
assert.equal(await page.locator('td.c-dia .etq', { hasText: 'MAÑANA' }).count(), 1);
// Horario en 12 horas
assert.match(await page.locator('tr.evento', { hasText: 'Luis Prueba' }).locator('td.c-hora').textContent(), /^3–8 pm \+1h$/);
assert.equal(await page.locator('tr.evento', { hasText: 'Ana Ejemplo' }).locator('td.c-hora').textContent(), '6–11 pm');
assert.equal(await page.locator('tr.evento', { hasText: 'Evento Lejano' }).locator('td.c-hora').textContent(), '10 pm–6 am');
// SONIDO: solo el tipo (MACKIE/ALIEN); «Sonido de» no se muestra en la tabla
assert.equal(await page.locator('tr.evento', { hasText: 'Pedro Muestra' }).locator('td.c-sonido').textContent(), 'ALIEN');
assert.equal(await page.locator('tr.evento', { hasText: 'Pedro Muestra' }).locator('.pill', { hasText: 'JORGE' }).count(), 0);
// TONY va en azul (solo en la app; en la hoja es lila)
await elegirDj(page, 'TONY');
assert.equal(await page.locator('select[name=dj]').evaluate((s) => s.style.background || getComputedStyle(s).backgroundColor), 'rgb(28, 69, 135)');
await elegirDj(page, '');

// Sin columna AVISOS: lo que falta se ve en su columna
assert.equal(await page.locator('.tabla thead th', { hasText: 'AVISOS' }).count(), 0);
const filaDe = (nombre) => page.locator('tr.evento', { hasText: nombre });
assert.equal(await filaDe('Sin DJ Aún').locator('td.c-dj').textContent(), 'BUSCAR'); // sin DJ → BUSCAR, con el color de la hoja
assert.equal(await filaDe('Sin DJ Aún').locator('td.c-dj .pill').evaluate((p) => getComputedStyle(p).backgroundColor),
  await filaDe('Pedro Muestra').locator('td.c-dj .pill').evaluate((p) => getComputedStyle(p).backgroundColor));
assert.equal(await filaDe('Ana Ejemplo').locator('td.c-num').nth(2).textContent(), 'falta'); // GDL sin gasolina
assert.equal(await filaDe('Luis Prueba').locator('td.c-num').nth(2).textContent(), ''); // León no necesita gas
assert.equal(await filaDe('Luis Prueba').locator('td.c-cliente .marca-si').textContent(), 'FACTURA');
// En 1366 px (PC vieja) la tabla cabe sin moverse de lado
await page.setViewportSize({ width: 1349, height: 768 }); // 1366 menos la barra de desplazamiento de Windows
const caja = await page.locator('.tabla-caja').evaluate((el) => [el.scrollWidth, el.clientWidth]);
assert.ok(caja[0] <= caja[1], 'la tabla cabe en una pantalla de 1366 px: ' + caja.join(' > '));
await page.setViewportSize({ width: 1280, height: 900 });
assert.match(await page.locator('#lnkHoja').getAttribute('href'), /#gid=0$/);
assert.match(await page.locator('tr.evento .pill', { hasText: 'LEON' }).first().getAttribute('style'), /background:#ffe84a/);
assert.equal(await page.locator('td.c-dia').first().getAttribute('rowspan'), '2'); // hoy hay 2 eventos
// El mes va en grande junto al día
assert.deepEqual((await page.locator('.tabla thead th').allTextContents()).slice(0, 5), ['FECHA', 'HORA', 'CIUDAD', 'DJ', 'SONIDO']);
assert.deepEqual(await page.locator('td.c-dia .dia-hoja').allTextContents(), ['25dic', '26dic', '29dic', '6ene', '3feb', '5mar']);
// Fechas con los colores de la hoja: hoy negro, este mes azul, mes siguiente morado, después franjas azules
const fondos = await page.locator('td.c-dia').evaluateAll((tds) => tds.map((td) => getComputedStyle(td).backgroundColor));
assert.deepEqual(fondos, ['rgb(0, 0, 0)', 'rgb(111, 168, 220)', 'rgb(111, 168, 220)', 'rgb(153, 0, 255)', 'rgb(201, 218, 248)', 'rgb(164, 194, 244)']);

// Listas en orden alfabético
assert.deepEqual(await page.locator('select[name=dj] option').allTextContents(), ['—', 'BUSCAR', 'DJ DOS', 'DJ TRES', 'DJ UNO', 'TONY']);
assert.deepEqual(await page.locator('select[name=tipoEvento] option').allTextContents(), ['—', 'BODA', 'CUMPLEAÑOS', 'POSADA', 'XV']);
// Monterrey está en pausa: no sale para agendar ni en el filtro (no tiene eventos)
assert.deepEqual(await page.locator('[data-chips=ciudad] .chip:visible').allTextContents(), ['GUADALAJARA', 'LEON', 'TEPIC']);
assert.equal(await page.locator('#filtroCiudad .chip', { hasText: 'MONTERREY' }).count(), 0);
// Horas extra no se piden al agendar (se anotan al terminar el evento)
assert.equal(await page.locator('[data-campo=horasExtra]').isVisible(), false);
assert.equal(await page.locator('#km').count(), 0);
// Al elegir ciudad, el DJ viene de los que trabajan ahí
const opcionesDj = () => page.locator('select[name=dj] option').allTextContents();
async function elegirDj(p, nombre) {
  const hay = await p.locator('select[name=dj] option', { hasText: nombre }).count();
  if (!hay) await p.selectOption('select[name=dj]', '__todos');
  await p.selectOption('select[name=dj]', nombre);
}

// Recordatorios: mismo texto que la fórmula de la hoja
// (se lee con el botón COPIAR; ya no hay botones de WhatsApp)
assert.equal(await page.locator('#lnkWhatsDj, #lnkWhatsRec, .bloque a[href*="wa.me"]').count(), 0);
await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true,
  value: { writeText: (texto) => { window.__copiado = texto; return Promise.resolve(); } } }));
await page.click('#btnCopiarRec');
const rec = await page.evaluate(() => window.__copiado);
assert.equal(rec, '📅 *HOY VIERNES 25 DE DICIEMBRE*\n\n📌 2 EVENTOS\n🟣 GUADALAJARA: DJ UNO\n🟠 LEON: DJ TRES\n\n' +
  '📅 *MAÑANA SÁBADO 26 DE DICIEMBRE*\n\n📌 1 EVENTO\n🟠 LEON: DJ UNO');

// Recordatorios en pantalla: sin la ciudad (se distingue por el color de cada DJ), un renglón por ciudad
assert.deepEqual(await page.locator('#recordatorios .rec-linea').allTextContents(), ['DJ UNO', 'DJ TRES', 'DJ UNO']);
assert.equal(await page.locator('#recordatorios .pill', { hasText: /GUADALAJARA|LEON/ }).count(), 0);

// Ya no hay cotizador de gas arriba
assert.equal(await page.locator('#gasKm, .b-gas').count(), 0);

// Datos para DJ: evento de hoy (con cierre de servicio) y evento futuro
// Datos para DJ: tres selectores como en la hoja (ciudad → DJ con eventos pendientes → fechas)
const opcionesDe = (id) => page.locator('#' + id + ' option').allTextContents();
assert.deepEqual(await opcionesDe('djCiudad'), ['GUADALAJARA', 'LEON', 'TEPIC']); // Tepic sin el evento ya pasado
assert.deepEqual(await opcionesDe('djNombre'), ['DJ DOS', 'DJ UNO']);
assert.deepEqual(await opcionesDe('djFecha'), ['mié 6 ene 2027']);
assert.match(await page.locator('#textoDj').textContent(), /^📌 \*RESUMEN DE EVENTO FUTURO\*\n\n1\. 🎧 \*DJ:\* DJ DOS/);
await page.selectOption('#djCiudad', 'LEON');
assert.deepEqual(await opcionesDe('djNombre'), ['DJ TRES', 'DJ UNO']);
assert.match(await page.locator('#textoDj').textContent(), /^🚨 \*EVENTO HOY\* 🚨/);
await page.selectOption('#djNombre', 'DJ UNO');
assert.deepEqual(await opcionesDe('djFecha'), ['sáb 26 dic', 'mié 3 feb 2027']);
assert.match(await page.locator('#textoDj').textContent(), /Marta Demo|XV/);
await page.selectOption('#djFecha', { label: 'mié 3 feb 2027' });
assert.match(await page.locator('#textoDj').textContent(), /mié.*3-feb|miércoles, 3-feb/);
await page.selectOption('#djCiudad', 'TEPIC');
assert.deepEqual(await opcionesDe('djNombre'), ['BUSCAR']);
await page.locator('tr.evento', { hasText: 'Luis Prueba' }).locator('[data-dj]').click();
assert.equal(await page.locator('#textoDj').textContent(),
  '🚨 *EVENTO HOY* 🚨\n\n1. 🎧 *DJ:* DJ TRES\n👤 *Cliente:* Luis Prueba\n📞 *Teléfono:* 4770000100\n' +
  '📅 *Fecha:* viernes, 25-dic\n🎉 *Tipo:* BODA\n⏰ *Inicio:* 03:00 p.m.\n⏳ *Duración:* 5 h\n🏁 *Finaliza:* 08:00 p.m.\n\n' +
  '📍 *Domicilio:*\nhttps://maps.example/x\n\n🎶 *Música:*\nMúsica variada\n\n━━━━━━━━━━━━━━━\n🧾 *CIERRE DE SERVICIO*\n\n' +
  '🔊 *Total evento:* $3,000\n🏛️ *IVA (factura 16%):* $480\n💵 *Anticipo:* -$500\n\n💰 *A COBRAR:* *$2,980*');
assert.equal(await page.locator('#tituloForm').textContent(), 'Agendar'); // el botón DJ no abre la edición
await page.locator('tr.evento', { hasText: 'Marta Demo' }).locator('[data-dj]').click();
assert.equal(await page.inputValue('#djCiudad'), 'LEON');
assert.equal(await page.inputValue('#djNombre'), 'DJ UNO');
assert.equal(await page.locator('#djFecha option:checked').textContent(), 'sáb 26 dic');
assert.equal(await page.locator('#textoDj').textContent(),
  '📌 *RESUMEN DE EVENTO FUTURO*\n\n1. 🎧 *DJ:* DJ UNO\n📅 *Fecha:* sábado, 26-dic\n⏰ *Inicio del evento:* 06:00 p.m.\n' +
  '⏳ *Total horas:* 5 h\n🎉 *Tipo:* XV\n📍 *Domicilio:*\nhttps://maps.example/x\n\n🎶 *Música:*\nMúsica variada');
await page.waitForSelector('#toast:not([hidden])');

// Clic en un DJ de Recordatorios: copia su resumen de ese día y ciudad (DJ UNO hoy en GDL ≠ DJ UNO mañana en LEON)
const djsRec = page.locator('#recordatorios .rec-dj');
assert.equal(await djsRec.count(), 3);
await page.evaluate(() => { window.__copiado = ''; });
await djsRec.nth(1).click(); // DJ TRES, hoy, LEON
await page.waitForFunction(() => window.__copiado);
assert.match(await page.evaluate(() => window.__copiado), /^🚨 \*EVENTO HOY\* 🚨\n\n1\. 🎧 \*DJ:\* DJ TRES\n👤 \*Cliente:\* Luis Prueba/);
assert.equal(await page.evaluate(() => window.__copiado), await page.locator('#textoDj').textContent());
await page.waitForFunction(() => /DJ TRES copiado/.test(document.querySelector('#toast').textContent));
await page.evaluate(() => { window.__copiado = ''; });
await djsRec.nth(0).click(); // DJ UNO, hoy, GDL
await page.waitForFunction(() => window.__copiado);
assert.match(await page.evaluate(() => window.__copiado), /Ana Ejemplo|3110000001/);
assert.equal(await page.inputValue('#djCiudad'), 'GUADALAJARA');
await page.evaluate(() => { window.__copiado = ''; });
await djsRec.nth(2).click(); // DJ UNO, mañana, LEON
await page.waitForFunction(() => window.__copiado);
assert.match(await page.evaluate(() => window.__copiado), /^📌 \*RESUMEN DE EVENTO FUTURO\*\n\n1\. 🎧 \*DJ:\* DJ UNO\n📅 \*Fecha:\* sábado, 26-dic/);
assert.equal(await page.locator('#tituloForm').textContent(), 'Agendar'); // no abre la edición
if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, 'agenda-escritorio.png'), fullPage: true });

// 2) Ver últimos 7 días agrega el de hace 3 días
await page.check('#verPasados');
assert.equal(await page.locator('td.c-dia').first().evaluate((td) => getComputedStyle(td).backgroundColor), 'rgb(153, 153, 153)'); // pasado: gris
assert.equal(await page.locator('tr.evento').count(), 8);
await page.uncheck('#verPasados');

// 2b) Meses con ciudad y búsqueda: solo salen los meses con eventos; al buscar se abren
await page.click('.mes-btn[data-mes="2027-01"]'); // cerrar enero
await page.click('#filtroCiudad .chip[data-valor="TEPIC"]');
assert.deepEqual(await cabMeses(), ['DICIEMBRE 1 ▾']);
await page.click('#filtroCiudad .chip[data-valor=""]');
await page.fill('#buscar', 'sofia');
assert.deepEqual(await cabMeses(), ['ENERO 2027 1 ▾'], 'al buscar se abre aunque estaba cerrado');
assert.equal(await page.locator('tr.evento').count(), 1);
await page.fill('#buscar', '');
assert.deepEqual(await cabMeses(), ['DICIEMBRE 4 ▾', 'ENERO 2027 1 ▸', 'FEBRERO 2027 1 ▾', 'MARZO 2027 1 ▾'], 'sin buscar vuelve como estaba');
await page.click('.mes-btn[data-mes="2027-01"]');
assert.equal(await page.locator('tr.evento').count(), 7);

// 3) Filtro por ciudad y búsqueda
await page.click('#filtroCiudad .chip[data-valor="LEON"]');
assert.equal(await page.locator('tr.evento').count(), 4);
await page.click('#filtroCiudad .chip[data-valor=""]');
await page.fill('#buscar', 'sofia');
assert.equal(await page.locator('tr.evento').count(), 1);
await page.fill('#buscar', '');
assert.equal(await page.locator('tr.evento').count(), 7);

// 3b) Pestaña FINALIZADOS: los del mes que ya pasaron, el más reciente arriba, y se pueden editar
assert.deepEqual(await page.locator('.pestana').allTextContents(), ['Eventos', 'Finalizados', 'Mapa', 'DJs', 'Por reagendarReagendar']);
assert.equal(await page.locator('#nEspera').isVisible(), false, 'nadie esperando: sin numerito');
await page.click('.pestana[data-vista="fin"]');
assert.equal(await page.locator('.pestana.activa').textContent(), 'Finalizados');
assert.equal(await page.locator('tr.evento').count(), 2); // 22 dic y 5 dic (el de hace 20 días ya viene: es de este mes)
assert.equal(await page.locator('#conteo').textContent(), '2');
assert.deepEqual(await page.locator('tr.evento td.c-dia .dia-hoja').allTextContents(), ['22dic', '5dic']);
// Sale todo el mes pasado (noviembre) además de lo que va del mes; lo de antes, no
h.poner(13, 'G', HOY - 35); // el del 5 dic pasa al 20 nov
await page.click('#btnActualizar');
await page.waitForFunction(() => [...document.querySelectorAll('tr.evento td.c-dia .dia-hoja')].some((x) => x.textContent === '20nov'));
assert.deepEqual(await page.locator('tr.evento td.c-dia .dia-hoja').allTextContents(), ['22dic', '20nov']);
assert.deepEqual(await cabMeses(), ['DICIEMBRE 1 ▾', 'NOVIEMBRE 1 ▾']);
h.poner(13, 'G', HOY - 60); // 26 oct: ya no
await page.click('#btnActualizar');
await page.waitForFunction(() => document.querySelectorAll('tr.evento').length === 1);
h.poner(13, 'G', HOY - 20);
await page.click('#btnActualizar');
await page.waitForFunction(() => document.querySelectorAll('tr.evento').length === 2);
assert.deepEqual(await page.locator('tr.evento td.c-dia .dia-hoja').allTextContents(), ['22dic', '5dic']);
// Cada finalizado tiene su identificador corto: el día y su número ese día por hora («22-1»), y se busca así
assert.deepEqual(await page.locator('tr.evento .id-ev').allTextContents(), ['22-1', '5-1']);
await page.fill('#buscar', '5-1');
await page.waitForFunction(() => document.querySelectorAll('tr.evento').length === 1);
assert.deepEqual(await page.locator('tr.evento .id-ev').allTextContents(), ['5-1']);
await page.fill('#buscar', '#22-1');
await page.waitForFunction(() => document.querySelectorAll('tr.evento .id-ev').length === 1 && document.querySelector('tr.evento .id-ev').textContent === '22-1');
await page.fill('#buscar', '22-2');
await page.waitForFunction(() => document.querySelectorAll('tr.evento').length === 0);
await page.fill('#buscar', '');
await page.waitForFunction(() => document.querySelectorAll('tr.evento').length === 2);
assert.deepEqual(await cabMeses(), ['DICIEMBRE 2 ▾']);
assert.equal(await page.locator('tr.evento.realizado').count(), 0, 'en Finalizados no se ven deslavados');
assert.equal(await page.locator('#verPasados').isVisible(), false);
await page.locator('tr.evento', { hasText: 'Cliente Pasado' }).locator('[data-editar]').click();
assert.match(await page.locator('#tituloForm').textContent(), /^Editar.*22 dic.*Cliente Pasado/i);
assert.equal(await page.locator('[data-campo=horasExtra]').isVisible(), true, 'ya pasó: se anotan horas extra');
await page.selectOption('select[name=horasExtra]', '2');
if (CAPTURAS) await page.locator('#panelLista').screenshot({ path: path.join(CAPTURAS, 'agenda-finalizados.png') });
await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
await page.click('#btnGuardar');
await page.waitForFunction(() => /Guardado/.test(document.querySelector('#toast').textContent));
assert.equal(h.fila(14)['NOMBRE CLIENTE'], 'Cliente Pasado');
assert.equal(h.fila(14)['Horas Extra'], 2);
assert.equal(await page.locator('.pestana.activa').textContent(), 'Finalizados', 'se queda en la pestaña');
assert.equal(await page.locator('tr.evento.resaltado', { hasText: 'Cliente Pasado' }).count(), 1);
const selPasado = page.locator('tr.evento', { hasText: 'Cliente Pasado' }).locator('select.sel-extra');
assert.equal(await selPasado.inputValue(), '2', 'el selector de la fila muestra las horas extra');
// En la fila misma: lista 1 a 5 (la de la hoja); se guarda al elegir, sin abrir el formulario
assert.deepEqual(await selPasado.locator('option').allTextContents(), ['Extra', '+1 h', '+2 h', '+3 h', '+4 h', '+5 h']);
assert.equal(await page.locator('tr.evento select.sel-extra').count(), 2, 'cada finalizado tiene su selector');
assert.equal(await page.locator('tr.evento select.sel-extra.con').count(), 1);
const escAntes = h.registro.escrituras;
await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
await selPasado.selectOption('3');
await page.waitForFunction(() => /^\+3 horas extra · Cliente Pasado/.test(document.querySelector('#toast').textContent));
assert.equal(h.fila(14)['Horas Extra'], 3);
assert.equal(h.registro.escrituras - escAntes, 1, 'solo esa celda');
assert.equal(await page.locator('#tituloForm').textContent(), 'Agendar', 'no abre el formulario');
assert.equal(await page.locator('tr.evento', { hasText: 'Cliente Pasado' }).locator('select.sel-extra').inputValue(), '3');
if (CAPTURAS) await page.locator('#panelLista').screenshot({ path: path.join(CAPTURAS, 'agenda-finalizados-extra.png') });
await page.locator('tr.evento', { hasText: 'Cliente Pasado' }).locator('select.sel-extra').selectOption('');
await page.waitForFunction(() => /^Sin horas extra/.test(document.querySelector('#toast').textContent));
assert.equal(h.fila(14)['Horas Extra'], '');
assert.equal(await page.locator('tr.evento select.sel-extra.con').count(), 0);
// Si el evento cambió en la hoja (columna N = TOTAL EVENTO), no se pisa: avisa, regresa el valor y vuelve a leer la hoja
const totalPasado = h.fila(14)['TOTAL EVENTO'];
h.poner(14, 'N', 9999);
await page.locator('tr.evento', { hasText: 'Cliente Pasado' }).locator('select.sel-extra').selectOption('1');
await page.waitForFunction(() => /cambió en la hoja/.test(document.querySelector('#toast').textContent));
assert.equal(h.fila(14)['Horas Extra'], '');
await page.waitForFunction(() => /9,999/.test([...document.querySelectorAll('tr.evento')].map((tr) => tr.textContent).join(' ')));
assert.equal(await page.locator('tr.evento', { hasText: 'Cliente Pasado' }).locator('select.sel-extra').inputValue(), '');
// Ya con la hoja al día, sí se guarda
await page.locator('tr.evento', { hasText: 'Cliente Pasado' }).locator('select.sel-extra').selectOption('1');
await page.waitForFunction(() => /^\+1 hora extra/.test(document.querySelector('#toast').textContent));
assert.equal(h.fila(14)['Horas Extra'], 1);
h.poner(14, 'N', totalPasado);
await page.click('#btnActualizar');
await page.waitForFunction(() => !/9,999/.test([...document.querySelectorAll('tr.evento')].map((tr) => tr.textContent).join(' ')));
// Copiar en FINALIZADOS: el resumen completo del evento, con el dinero y lo que hay que revisar
const copiarPasado = page.locator('tr.evento', { hasText: 'Cliente Pasado' }).locator('[data-dj]');
assert.equal(await copiarPasado.getAttribute('title'), 'Copiar resumen completo (para revisar)');
await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
await copiarPasado.click();
await page.waitForFunction(() => /^Resumen 22-1 copiado/.test(document.querySelector('#toast').textContent));
const RESUMEN_PASADO = [
  '✅ *EVENTO FINALIZADO · 22-1*', '',
  '📅 *Fecha:* martes, 22-dic',
  '⏰ *Horario:* 06:00 p.m. a 11:00 p.m. (5 h)',
  '➕ *Horas extra:* 1 h',
  '📍 *Ciudad:* TEPIC',
  '🎧 *DJ:* DJ DOS',
  '🔊 *Sonido:* MACKIE · de OSVALDO',
  '🎉 *Tipo:* BODA',
  '👤 *Cliente:* Cliente Pasado',
  '📞 *Teléfono:* 477 000 0097',
  '🏠 *Domicilio:* https://maps.example/x',
  '🎶 *Música:* Música variada',
  '', '━━━━━━━━━━━━━━━', '🧾 *DINERO*', '',
  '🔊 *Total evento:* $3,000',
  '💵 *Anticipo:* $500',
  '📉 *Resta:* $2,500',
  '',
  '⚠️ *REVISAR:*',
  '• Hay anticipo pero sin fecha de anticipo.',
].join('\n');
assert.equal(await page.evaluate(() => window.__copiado), RESUMEN_PASADO);
assert.equal(await page.locator('#tituloForm').textContent(), 'Agendar', 'copiar no abre la edición');
// Con todo en orden (fecha de anticipo, gasolina e IVA): sin pendientes y con lo que se cobra
h.poner(14, 'B', HOY - 10);
h.poner(14, 'P', 400);
h.poner(14, 'V', 'SI');
await page.click('#btnActualizar');
await page.waitForFunction(() => /400/.test([...document.querySelectorAll('tr.evento')].map((tr) => tr.textContent).join(' ')));
await page.locator('tr.evento', { hasText: 'Cliente Pasado' }).locator('[data-dj]').click();
await page.waitForFunction(() => /^Resumen 22-1 copiado/.test(document.querySelector('#toast').textContent));
const conTodo = await page.evaluate(() => window.__copiado);
assert.match(conTodo, /⛽ \*Gasolina:\* \$400\n🏛️ \*IVA \(factura 16%\):\* \$480\n💵 \*Anticipo:\* \$500 \(martes, 15-dic\)\n📉 \*Resta:\* \$2,500\n💰 \*A cobrar \(con gasolina e IVA\):\* \$3,380\n\n✔️ \*Sin pendientes en la captura\.\*$/);
h.poner(14, 'B', '');
h.poner(14, 'P', 0);
h.poner(14, 'V', '');
await page.click('#btnActualizar');
await page.waitForFunction(() => !/\$400/.test([...document.querySelectorAll('tr.evento')].map((tr) => tr.textContent).join(' ')));
await page.click('.pestana[data-vista="agenda"]');
assert.equal(await page.locator('select.sel-extra').count(), 0, 'solo en Finalizados');
assert.equal(await page.locator('tr.evento').count(), 7);
// En Eventos también se encuentra por identificador, aunque ya haya pasado (hoy: 3 pm es el 1, 6 pm el 2)
await page.fill('#buscar', '25-2');
await page.waitForFunction(() => document.querySelectorAll('tr.evento').length === 1);
assert.match(await page.locator('tr.evento').textContent(), /Ana Ejemplo/);
assert.equal(await page.locator('tr.evento .id-ev').count(), 0, 'el identificador solo se ve en Finalizados');
await page.fill('#buscar', '22-1');
await page.waitForFunction(() => /Cliente Pasado/.test(document.querySelector('#lista').textContent));
await page.fill('#buscar', '');
await page.waitForFunction(() => document.querySelectorAll('tr.evento').length === 7);
assert.equal(await page.locator('#verPasados').isVisible(), true);

// 3c) DJ CERCANO: junto al DJ; con fecha, hora y ubicación ordena por ruta real y dice quién está libre
await page.click('#btnCancelar');
await page.fill('input[name=horas]', '');
await page.click('#btnCercano');
await page.waitForSelector('#cercano:not([hidden])');
assert.equal(await page.locator('#cercano .cercano-aviso').textContent(), 'Falta: fecha, inicio, horas, ubicación (coordenadas o link de Maps en domicilio).');
await page.fill('input[name=fecha]', '26 diciembre'); // Marta Demo: DJ UNO en León 6–11 pm
await page.fill('input[name=inicio]', '20:00');
await page.fill('input[name=horas]', '4');
await page.click('[data-chips=ciudad] .chip[data-valor="LEON"]');
await page.fill('input[name=coordenadas]', '21.125, -101.686');
await page.click('#btnCercano');
await page.waitForSelector('#cercano .cercano-dj');
const filasCercano = () => page.locator('#cercano .cercano-dj').evaluateAll((fs) => fs.map((f) =>
  [f.querySelector('.pill') ? f.querySelector('.pill').textContent : '', f.querySelector('.cercano-dist').textContent, f.querySelector('.cercano-estado').textContent]));
assert.deepEqual(await filasCercano(), [
  ['NUEVO DJ', '3 min · 2.1 km', 'DISPONIBLE'],
  ['DJ TRES', '6 min · 4.2 km', 'DISPONIBLE'],
  ['DJ DOS', '9 min · 6.3 km', 'DISPONIBLE'],
  ['DJ UNO', '14 min · 9.8 km', 'OCUPADO'],
]);
assert.match(await page.locator('#cercano .cercano-msg').textContent(), /^LEON · ruta por calle$/);
assert.match(await page.locator('#cercano .cercano-dj').nth(3).textContent(), /Evento 6 pm–11 pm/);
// El que no está en la lista de DJs de la hoja no se puede elegir
assert.equal(await page.locator('#cercano .cercano-usar').first().isDisabled(), true);
assert.match(await page.locator('#cercano .cercano-dj').first().textContent(), /No está en la lista de DJs/);
assert.match(await page.locator('#cercano .cercano-ruta').nth(1).getAttribute('href'), /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&origin=21\.2,-101\.6&destination=21\.125,-101\.686/);
if (CAPTURAS) await page.locator('#panelForm').screenshot({ path: path.join(CAPTURAS, 'agenda-cercano.png') });
await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
await page.locator('#cercano .cercano-usar').nth(1).click(); // DJ TRES
assert.equal(await page.inputValue('select[name=dj]'), 'DJ TRES');
await page.waitForFunction(() => /DJ: DJ TRES/.test(document.querySelector('#toast').textContent));
assert.equal(await page.locator('#cercano .cercano-dj.elegido .pill').textContent(), 'DJ TRES');
// Con un link de Google Maps en domicilio (sin coordenadas) también busca
await page.fill('input[name=coordenadas]', '');
await page.fill('input[name=domicilio]', 'Salón X https://www.google.com/maps/search/?api=1&query=21.125,-101.686');
await page.click('#btnCercano');
await page.waitForFunction(() => document.querySelectorAll('#cercano .cercano-dj').length === 4);
await page.click('#cercano [data-cerrar]');
assert.equal(await page.locator('#cercano').isVisible(), false);
await page.click('#btnCancelar');

// 3d) Pestaña MAPA: eventos del día y DJs de DATA en el mapa; DJ cercano con su ruta; pasa todo a Agendar
await page.click('.pestana[data-vista="mapa"]');
await page.waitForSelector('#mapa.leaflet-container');
assert.equal(await page.locator('.tabla-caja').isVisible(), false);
assert.equal(await page.locator('#buscar').isVisible(), false);
assert.equal(await page.inputValue('#mFecha'), iso(0), 'empieza en hoy');
await page.waitForFunction(() => /activos cargados/.test(document.querySelector('#mDjsTxt').textContent));
assert.equal(await page.locator('#mEventos').count(), 0, 'sin la lista de eventos del día');
assert.equal(await page.locator('#mapa .leaflet-tooltip.mapa-etq-dj').count(), 5, 'los 5 DJs de DATA');
// Colores en tiempo real: sin hora, hoy es «ahora mismo» (12 pm en el simulador; nadie está en evento)
const leyenda = () => page.locator('#mapaLeyenda').evaluate((x) => [...x.children].map((c) => c.textContent));
// (sin las etiquetas que se están desvaneciendo: Leaflet las quita 200 ms después)
const djsEnRojo = () => page.locator('#mapa .leaflet-tooltip.mapa-etq-dj.ocupado').evaluateAll((es) =>
  es.filter((e) => e.style.opacity !== '0').map((e) => e.textContent));
assert.equal(await page.locator('#mapa .mk-dj.libre').count(), 5, 'los 5 en verde (disponibles)');
assert.deepEqual(await leyenda(), ['Disponible (5)', 'En evento (0)', 'ahora · 12 pm']);
assert.equal(await page.locator('#mapa .leaflet-interactive').count(), 0, 'en el mapa no se puede tocar nada');
// Con hora de inicio: a esa hora (DJ TRES tiene evento de 3 a 8 pm)
await page.fill('#mInicio', '16:00');
assert.deepEqual(await djsEnRojo(), ['DJ TRES']);
assert.deepEqual(await leyenda(), ['Disponible (4)', 'En evento (1)', 'vie 25 dic, 4 pm']);
await page.fill('#mInicio', '');
assert.deepEqual(await djsEnRojo(), []);
assert.equal(await page.locator('#mDjsTxt').textContent(), '5 DJs activos cargados.');
// Panel desplegable: tocar el título lo oculta (se ve el mapa) y lo vuelve a mostrar
assert.equal(await page.locator('#mPlegar').getAttribute('aria-expanded'), 'true');
const altoPanel = await page.locator('.mapa-panel').evaluate((x) => x.getBoundingClientRect().height);
await page.click('#mPlegar');
assert.equal(await page.locator('#mPlegar').getAttribute('aria-expanded'), 'false');
assert.equal(await page.locator('#mFecha').isVisible(), false);
assert.equal(await page.locator('#mBuscar').isVisible(), false);
const plegado = await page.locator('.mapa-panel').evaluate((x) => x.getBoundingClientRect());
assert.ok(plegado.height < 60 && plegado.height < altoPanel / 4, 'solo queda el título: ' + plegado.height);
if (CAPTURAS) await page.locator('#vistaMapa').screenshot({ path: path.join(CAPTURAS, 'agenda-mapa-plegado.png') });
await page.click('#mPlegar');
assert.equal(await page.locator('#mPlegar').getAttribute('aria-expanded'), 'true');
assert.equal(await page.locator('#mFecha').isVisible(), true);
// Día con un evento sin ubicación (su link no trae coordenadas)
await page.fill('#mFecha', iso(1));
await page.dispatchEvent('#mFecha', 'change');
await page.waitForFunction(() => /activos cargados/.test(document.querySelector('#mDjsTxt').textContent));
assert.equal(await page.locator('#mapa .mk-evento').count(), 0, 'Marta Demo no tiene ubicación: no sale en el mapa');
// Otro día sin hora: en rojo los que tienen evento ese día (DJ UNO, Marta Demo)
assert.deepEqual(await djsEnRojo(), ['DJ UNO']);
assert.deepEqual(await leyenda(), ['Disponible (4)', 'En evento (1)', 'sáb 26 dic · todo el día']);
await page.click('#mBuscar');
assert.equal(await page.locator('#mCercano .cercano-aviso').textContent(), 'Falta: inicio, horas, ubicación (pega coordenadas o link).');
// Tocar el mapa NO pone ubicación (a pedido: solo se escribe o se pega)
assert.equal(await page.getAttribute('#mUbic', 'placeholder'), 'Pega coordenadas o link de Google Maps');
await page.locator('#mapa').scrollIntoViewIfNeeded();
const cajaMapa = await page.locator('#mapa').boundingBox();
await page.mouse.click(cajaMapa.x + cajaMapa.width * 0.3, cajaMapa.y + cajaMapa.height * 0.8);
await page.waitForTimeout(300);
assert.equal(await page.locator('#mapa .pin-evento').count(), 0, 'no salió el punto amarillo');
assert.equal(await page.inputValue('#mUbic'), '');
// Ubicación escrita: el punto se mueve ahí; con hora y horas, busca y dibuja la ruta del #1
await page.fill('#mUbic', '21.125, -101.686');
await page.dispatchEvent('#mUbic', 'change');
assert.equal(await page.locator('#mCiudad').textContent(), 'Ciudad detectada: LEON', 'la ciudad sale al poner la ubicación');
await page.fill('#mInicio', '20:00');
await page.fill('#mHoras', '4');
rutasPedidas.length = 0;
await page.click('#mBuscar');
await page.waitForSelector('#mCercano .cercano-dj');
const filasMapa = () => page.locator('#mCercano .cercano-dj').evaluateAll((fs) => fs.map((f) =>
  [f.querySelector('.cercano-nombre').textContent, f.querySelector('.cercano-estado').textContent, f.classList.contains('elegido')]));
assert.deepEqual(await filasMapa(), [
  ['NUEVO DJ', 'DISPONIBLE', true], ['DJ TRES', 'DISPONIBLE', false], ['DJ DOS', 'DISPONIBLE', false], ['DJ UNO', 'OCUPADO', false],
]);
// Los puntos dicen lo mismo que la lista: DJ UNO en rojo a esa hora
assert.deepEqual(await djsEnRojo(), ['4 · DJ UNO']);
assert.deepEqual(await leyenda(), ['Disponible (4)', 'En evento (1)', 'sáb 26 dic, 8 pm–12 am']);
assert.equal(await page.locator('#mapa .leaflet-interactive').count(), 0, 'tampoco después de buscar');
assert.equal(await page.inputValue('#mUbic'), '21.125000, -101.686000');
// El punto amarillo no se arrastra
await page.waitForSelector('#mapa .pin-evento');
const pin = await page.locator('#mapa .pin-evento').boundingBox();
await page.mouse.move(pin.x + 14, pin.y + 14);
await page.mouse.down();
await page.mouse.move(pin.x + 120, pin.y + 90, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(300);
assert.equal(await page.inputValue('#mUbic'), '21.125000, -101.686000', 'arrastrar no cambia la ubicación');
assert.equal(await page.locator('#mCercano .cercano-msg').textContent(), 'Ciudad detectada: LEON · ruta por calle');
const rutaDibujada = () => page.locator('#mapa .leaflet-overlay-pane path').evaluateAll((ps) =>
  ps.filter((p) => p.getAttribute('stroke') === '#3b82f6' && !p.getAttribute('stroke-dasharray')).length);
await page.waitForFunction(() => [...document.querySelectorAll('#mapa .leaflet-overlay-pane path')].some((p) => p.getAttribute('stroke') === '#3b82f6' && !p.getAttribute('stroke-dasharray')));
assert.equal(await rutaDibujada(), 1);
assert.ok(rutasPedidas.some((u) => /directions\/driving-car\?api_key=CLAVE_PRUEBA&start=-101\.69,21\.12&end=-101\.686,21\.125/.test(u)), 'ruta del #1 (NUEVO DJ)');
assert.match(await page.locator('#mapa .leaflet-tooltip.mapa-etq-dj.top').textContent(), /^1 · NUEVO DJ$/);
assert.equal(await page.locator('#mapaMsg').isVisible(), false);
// Tocar otro DJ de la lista: su ruta
await page.locator('#mCercano .cercano-usar').nth(1).click(); // DJ TRES (sí se puede: en el mapa es para ver)
await page.waitForFunction(() => /^2 · DJ TRES$/.test((document.querySelector('#mapa .mapa-etq-dj.top') || {}).textContent));
await page.waitForFunction(() => [...document.querySelectorAll('#mapa .leaflet-overlay-pane path')].some((p) => p.getAttribute('stroke') === '#3b82f6' && !p.getAttribute('stroke-dasharray')));
assert.ok(rutasPedidas.some((u) => /start=-101\.6,21\.2&end=/.test(u)), 'ruta de DJ TRES');
assert.deepEqual((await filasMapa()).map((f) => f[2]), [false, true, false, false]);
if (CAPTURAS) await page.locator('#vistaMapa').screenshot({ path: path.join(CAPTURAS, 'agenda-mapa.png') });
// Ya no hay botón AGENDAR AQUÍ (se quitó a pedido)
assert.equal(await page.locator('#mAgendar').count(), 0);
assert.deepEqual(await page.locator('.mapa-control .mp-btn').allTextContents(), ['BUSCAR DJ MÁS CERCANO', 'OPTIMIZAR', 'ANOTAR RECHAZO']);
// Si ningún servicio de rutas responde (sin clave y sin red): línea recta punteada con aviso rojo
const sinClave = h.contexto.PropertiesService;
h.contexto.PropertiesService = { getScriptProperties: () => ({ getProperty: () => null }) };
await page.click('#mBuscar');
await page.waitForFunction(() => !document.querySelector('#mapaMsg').hidden);
assert.equal(await page.locator('#mapaMsg').textContent(), 'No se pudo calcular la ruta por calle: distancia en línea recta.');
assert.equal(await page.locator('#mapa .leaflet-overlay-pane path[stroke="#3b82f6"][stroke-dasharray="6,6"]').count(), 1);
assert.equal(await page.locator('#mapaMsg').evaluate((m) => getComputedStyle(m).color), 'rgb(255, 107, 107)');
h.contexto.PropertiesService = sinClave;
// Un evento del día con ubicación se ve, pero tocarlo no hace nada: todo se hace desde el panel
await page.fill('#mFecha', iso(4));
await page.dispatchEvent('#mFecha', 'change');
await page.waitForSelector('#mapa .mk-evento');
assert.equal(await page.locator('#mCercano').isVisible(), false, 'otro día: se limpia lo buscado');
assert.match(await page.locator('#mapa .leaflet-tooltip.mapa-etq:not(.mapa-etq-dj)').textContent(), /^6 pm · BUSCAR$/);
await page.click('#mPlegar');
const cajaEv = await page.locator('#mapa .mk-evento').boundingBox();
await page.mouse.click(cajaEv.x + cajaEv.width / 2, cajaEv.y + cajaEv.height / 2);
await page.waitForTimeout(400);
assert.equal(await page.locator('#mPlegar').getAttribute('aria-expanded'), 'false', 'el panel sigue oculto');
assert.equal(await page.locator('#mCercano').isVisible(), false, 'no buscó nada');
assert.equal(await page.inputValue('#mInicio'), '20:00', 'no cambió la hora');
// Tampoco un DJ del mapa
const cajaDj = await page.locator('#mapa .mk-dj').first().boundingBox();
await page.mouse.click(cajaDj.x + cajaDj.width / 2, cajaDj.y + cajaDj.height / 2);
await page.waitForTimeout(300);
assert.equal(await page.locator('#mCercano').isVisible(), false);
await page.click('#mPlegar');
// La ciudad se detecta siempre por la ubicación, y nunca salen DJs de otra ciudad: Tepic no tiene en DATA
await page.fill('#mUbic', '21.48, -104.89');
await page.dispatchEvent('#mUbic', 'change');
assert.equal(await page.locator('#mCiudad').textContent(), 'Ciudad detectada: TEPIC · sin DJs en la pestaña DJs');
await page.fill('#mInicio', '18:00');
await page.fill('#mHoras', '5');
await page.click('#mBuscar');
await page.waitForSelector('#mCercano .cercano-aviso');
assert.equal(await page.locator('#mCercano .cercano-dj').count(), 0, 'sin DJs de León ni de Guadalajara');
assert.equal(await page.locator('#mCercano .cercano-msg').textContent(), 'Ciudad detectada: TEPIC');
assert.match(await page.locator('#mCercano .cercano-aviso').textContent(), /^TEPIC no tiene DJs con ubicación\. Agrégalos en la pestaña DJs/);
assert.equal(await page.locator('#mapa .mapa-etq-dj.top').count(), 0, 'ningún DJ marcado');
if (CAPTURAS) await page.locator('#vistaMapa').screenshot({ path: path.join(CAPTURAS, 'agenda-mapa-tepic.png') });
await page.click('.pestana[data-vista="agenda"]');
assert.equal(await page.locator('.tabla-caja').isVisible(), true);
assert.equal(await page.locator('#vistaMapa').isVisible(), false);

// 4) Guardar vacío: errores, sin llamar al servidor
const escriturasAntes = h.registro.escrituras;
const verSonido = () => page.locator('[data-campo=sonidoDe]').isVisible();
assert.equal(await verSonido(), false, '«Sonido de» solo aparece en Tepic');
await page.click('#btnGuardar');
await page.waitForSelector('#errores:not([hidden])');
assert.match(await page.locator('#errores').textContent(), /Falta: Fecha del evento, Hora de inicio, Ciudad, DJ, Teléfono del cliente, Total del evento\./);
assert.equal(await page.locator('.campo.error').count(), 6);
assert.equal(h.registro.escrituras, escriturasAntes);

// 5) Fecha escrita con palabras
const vista = () => page.locator('#vistaFecha').textContent();
await page.fill('input[name=fecha]', 'junio 5');
assert.match(await vista(), /sáb 5 jun 2027/); // junio ya pasó este año → el próximo
await page.fill('input[name=fecha]', '5 de junio de 2026');
assert.match(await vista(), /vie 5 jun 2026/);
await page.fill('input[name=fecha]', '5/6');
assert.match(await vista(), /5 jun 2027/);
await page.fill('input[name=fecha]', '31 junio');
assert.equal(await vista(), '¿?');
await page.fill('input[name=fecha]', 'mañana');
assert.equal(await vista(), '→ sáb 26 dic');
await page.fill('input[name=fecha]', '26 dic');
await page.press('input[name=fecha]', 'Tab');
assert.equal(await page.inputValue('input[name=fecha]'), '26 diciembre 2026');

// 6) Evento nuevo. En Tepic se pregunta de quién es el sonido; al cambiar a otra ciudad queda OSVALDO.
await page.click('[data-chips=ciudad] .chip[data-valor="TEPIC"]');
assert.equal(await verSonido(), true);
assert.equal(await page.inputValue('input[name=sonidoDe]'), '', 'en Tepic lo elige ella');
await page.click('[data-chips=sonidoDe] .chip[data-valor="PAUL"]');
await page.click('[data-chips=ciudad] .chip[data-valor="LEON"]');
// DJ DOS no tiene eventos en León, pero en DATA es de León: también sale
assert.deepEqual(await opcionesDj(), ['—', 'DJ DOS', 'DJ TRES', 'DJ UNO', 'BUSCAR', 'Todos…']);
assert.equal(await verSonido(), false);
assert.equal(await page.inputValue('input[name=sonidoDe]'), 'OSVALDO');
assert.match(await page.locator('#ocupados').textContent(), /^LEON: DJ UNO/);
await page.fill('input[name=inicio]', '20:00');
await page.fill('input[name=horas]', '5');
await page.selectOption('select[name=tipoEvento]', 'BODA');
await page.fill('input[name=nombre]', 'Nueva Clienta');
await page.fill('input[name=telefono]', '477 555 1234');
await page.fill('textarea[name=musica]', 'Banda, cumbias y pop');
await page.click('[data-chips=tipoSonido] .chip[data-valor="ALIEN"]');
await page.selectOption('select[name=dj]', 'DJ UNO');
await page.click('[data-chips=ciudad] .chip[data-valor="GUADALAJARA"]');
assert.equal(await page.inputValue('select[name=dj]'), 'DJ UNO', 'DJ UNO también trabaja en Guadalajara');
await page.click('[data-chips=ciudad] .chip[data-valor="LEON"]');
await page.selectOption('select[name=dj]', 'DJ TRES');
await page.click('[data-chips=ciudad] .chip[data-valor="GUADALAJARA"]');
assert.equal(await page.inputValue('select[name=dj]'), '', 'DJ TRES no trabaja en Guadalajara: se quita');
await page.click('[data-chips=ciudad] .chip[data-valor="LEON"]');
await page.selectOption('select[name=dj]', '__todos');
assert.deepEqual(await opcionesDj(), ['—', 'BUSCAR', 'DJ DOS', 'DJ TRES', 'DJ UNO', 'TONY']);
await page.selectOption('select[name=dj]', 'DJ DOS');
await page.fill('input[name=total]', '4000');
await page.fill('input[name=anticipo]', '1500');
assert.equal(await page.inputValue('input[name=fechaAnticipo]'), '25 diciembre 2026'); // se llena sola con hoy
assert.match(await page.locator('#resta').textContent(), /2,500/);
await page.fill('input[name=gasolina]', '350');
if (CAPTURAS) await page.locator('#panelForm').screenshot({ path: path.join(CAPTURAS, 'agenda-formulario.png') });
await page.evaluate(() => { document.querySelector('#toast').textContent = ''; }); // que no cuente el aviso anterior
await page.click('#btnGuardar');
await page.waitForFunction(() => /Guardado/.test(document.querySelector('#toast').textContent));
assert.equal(await page.locator('tr.evento').count(), 8);
assert.equal(await page.locator('tr.evento.resaltado').count(), 1);
assert.match(await page.locator('tr.evento.resaltado').textContent(), /Nueva Clienta/);
// En la hoja simulada quedó en orden: después del de mañana (fila 17) → fila 18
const fila = h.fila(18);
assert.equal(fila.FECHA, HOY + 1);
assert.equal(fila['NOMBRE CLIENTE'], 'Nueva Clienta');
assert.equal(fila.CLIENTE, 4775551234);
assert.equal(fila['SONIDO DE'], 'OSVALDO');
assert.equal(fila.GASOLINA, 350);
assert.equal(fila['FECHA ANTICIPO'], HOY);
assert.equal(fila.ANTICIPO, 1500);
assert.equal(h.tabla.range.endRowIndex, 22);
// El formulario quedó limpio para el siguiente
assert.equal(await page.inputValue('input[name=nombre]'), '');
assert.equal(await page.locator('#tituloForm').textContent(), 'Agendar');

// 7) Editar con el botón y con clic en la fila
await page.locator('tr.evento', { hasText: 'Sofía Ficticia' }).locator('td.c-cliente').first().click();
assert.match(await page.locator('#tituloForm').textContent(), /^Editar/);
assert.equal(await page.inputValue('input[name=nombre]'), 'Sofía Ficticia');
assert.equal(await verSonido(), false); // Guadalajara
assert.equal(await page.locator('[data-campo=horasExtra]').isVisible(), false, 'evento futuro: sin horas extra');
await page.locator('tr.evento', { hasText: 'Luis Prueba' }).locator('[data-editar]').click();
assert.equal(await page.locator('[data-campo=horasExtra]').isVisible(), true, 'evento de hoy: ya se anotan');
assert.equal(await page.inputValue('select[name=horasExtra]'), '1');
assert.equal(await page.inputValue('select[name=dj]'), 'DJ TRES');
await page.locator('tr.evento', { hasText: 'Pedro Muestra' }).locator('[data-editar]').click();
assert.equal(await page.inputValue('input[name=nombre]'), 'Pedro Muestra');
assert.equal(await verSonido(), true); // Tepic: se ve y conserva JORGE
assert.equal(await page.inputValue('input[name=sonidoDe]'), 'JORGE');
assert.equal(await page.locator('tr.en-edicion').count(), 1);
assert.equal(await page.inputValue('select[name=dj]'), 'BUSCAR');
assert.equal(await page.inputValue('input[name=inicio]'), '18:00');
assert.equal(await page.inputValue('input[name=fecha]'), '29 diciembre 2026');
assert.deepEqual(await opcionesDj(), ['—', 'DJ DOS', 'DJ UNO', 'BUSCAR', 'Todos…']); // Tepic
await elegirDj(page, 'DJ UNO');
await page.fill('input[name=anticipo]', '2000');
if (CAPTURAS) await page.locator('#panelForm').screenshot({ path: path.join(CAPTURAS, 'agenda-editar.png') });
await page.evaluate(() => { document.querySelector('#toast').textContent = ''; }); // que no cuente el aviso anterior
await page.click('#btnGuardar');
await page.waitForFunction(() => /Guardado/.test(document.querySelector('#toast').textContent));
const pedro = [...Array(8).keys()].map((i) => h.fila(13 + i)).find((f) => f['NOMBRE CLIENTE'] === 'Pedro Muestra');
assert.equal(pedro.DJ, 'DJ UNO');
assert.equal(pedro.ANTICIPO, 2000);
assert.equal(pedro.FECHA, HOY + 4);
assert.equal(h.tabla.range.endRowIndex, 22); // editar no agrega filas
assert.equal(await page.locator('tr.evento').count(), 8);

// 7b) Eliminar: solo al editar, pide confirmar y borra de la hoja (los de abajo suben)
await page.click('#btnCancelar');
assert.equal(await page.locator('#btnEliminar').isVisible(), false, 'sin editar no hay ELIMINAR');
await page.locator('tr.evento', { hasText: 'Nueva Clienta' }).locator('[data-editar]').click();
assert.equal(await page.locator('#btnEliminar').isVisible(), true);
let preguntas = [];
page.once('dialog', (d) => { preguntas.push(d.message()); d.dismiss(); });
await page.click('#btnEliminar');
await page.waitForTimeout(300);
assert.equal(preguntas.length, 1);
assert.match(preguntas[0], /¿Eliminar este evento\?\n.*Nueva Clienta · DJ DOS/);
assert.equal(h.tabla.range.endRowIndex, 22, 'si se cancela no borra nada');
if (CAPTURAS) await page.locator('#panelForm').screenshot({ path: path.join(CAPTURAS, 'agenda-eliminar.png') });
page.once('dialog', (d) => d.accept());
await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
await page.click('#btnEliminar');
await page.waitForFunction(() => /Eliminado/.test(document.querySelector('#toast').textContent));
assert.equal(h.tabla.range.endRowIndex, 21);
assert.ok(![...Array(9).keys()].some((i) => h.fila(13 + i)['NOMBRE CLIENTE'] === 'Nueva Clienta'));
assert.equal(h.fila(18)['NOMBRE CLIENTE'], 'Pedro Muestra', 'el siguiente subió a su lugar');
assert.equal(await page.locator('tr.evento').count(), 7);
assert.equal(await page.locator('tr.evento', { hasText: 'Nueva Clienta' }).count(), 0);
assert.equal(await page.locator('#tituloForm').textContent(), 'Agendar');
assert.equal(await page.locator('#btnEliminar').isVisible(), false);

// 8) Fecha que no se entiende y error del servidor
await page.click('#btnCancelar');
await page.fill('input[name=fecha]', '40 junio');
await page.click('[data-chips=ciudad] .chip[data-valor="TEPIC"]');
await page.fill('input[name=inicio]', '17:00');
await page.click('[data-chips=sonidoDe] .chip[data-valor="OSVALDO"]');
await elegirDj(page, 'DJ UNO');
await page.fill('input[name=telefono]', '3110000000');
await page.fill('input[name=total]', '2500');
await page.click('#btnGuardar');
await page.waitForSelector('#errores:not([hidden])');
assert.match(await page.locator('#errores').textContent(), /Fecha no válida/);
await page.fill('input[name=fecha]', '3 enero');
const sheetsReal = h.contexto.Sheets;
h.contexto.Sheets = undefined; // simula que falta activar el servicio
await page.click('#btnGuardar');
await page.waitForFunction(() => /Google Sheets API/.test(document.querySelector('#errores').textContent));
h.contexto.Sheets = sheetsReal;

// 8b) Se actualiza sola: alguien agrega un evento en la hoja y aparece sin tocar nada
const auto = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const pAuto = await auto.newPage();
pAuto.on('pageerror', (e) => errores.push('pageerror: ' + e.message));
let lecturas = 0;
await pAuto.exposeFunction('__servidor', (fn, arg) => {
  if (fn === 'obtenerDatos') lecturas++;
  try { return { ok: h.llamar(fn, arg) }; } catch (e) { return { error: e.message }; }
});
await pAuto.addInitScript(() => {
  function corredor(ok, falla) {
    return new Proxy({}, { get(_, n) {
      if (n === 'withSuccessHandler') return (f) => corredor(f, falla);
      if (n === 'withFailureHandler') return (f) => corredor(ok, f);
      return (arg) => { setTimeout(async () => { const r = await window.__servidor(n, arg); if (r.error) falla && falla(new Error(r.error)); else ok && ok(r.ok); }, 10); };
    } });
  }
  window.google = { script: { run: corredor(null, null) } };
});
await pAuto.clock.install();
await pAuto.goto(INDEX_CON_VIEWPORT);
await pAuto.waitForSelector('.evento');
const filasAntes = await pAuto.locator('tr.evento').count();
await pAuto.fill('input[name=nombre]', 'Escribiendo algo');
await pAuto.clock.fastForward('01:00');
await pAuto.waitForTimeout(150);
assert.equal(lecturas, 1, 'antes de 2 minutos no vuelve a leer');
h.llamar('guardarEvento', { campos: { fecha: new Date(Date.UTC(1899, 11, 30) + (HOY + 3) * 864e5).toISOString().slice(0, 10), inicio: '18:00', horas: '5', ciudad: 'TEPIC', sonidoDe: 'OSVALDO', dj: 'DJ DOS', telefono: '3110000099', total: '2000', nombre: 'Agregado Por Otra' } });
await pAuto.clock.fastForward('01:05');
await pAuto.waitForSelector('tr.evento:has-text("Agregado Por Otra")');
assert.equal(await pAuto.locator('tr.evento').count(), filasAntes + 1);
assert.equal(await pAuto.inputValue('input[name=nombre]'), 'Escribiendo algo', 'no borra lo que se está escribiendo');
await auto.close();

// 9) Celular
const movil = await pagina({ viewport: { width: 390, height: 844 }, deviceScaleFactor: CAPTURAS ? 2 : 1, isMobile: true, hasTouch: true });
const anchoDoc = await movil.evaluate(() => document.documentElement.scrollWidth);
// Celular: al recorrer la tabla de lado, FECHA, HORARIO, CIUDAD y DJ se quedan fijas (SONIDO no)
await movil.evaluate(() => document.fonts.ready);
await movil.waitForTimeout(300); // que termine de acomodarse con la letra ya cargada
assert.equal(await movil.locator('.tabla.fija').count(), 1);
assert.equal(await movil.locator('tr.evento', { hasText: 'Ana Ejemplo' }).locator('.t-corto').textContent(), 'GDL');
const filaAna = movil.locator('tr.evento', { hasText: 'Ana Ejemplo' });
const izquierda = (sel) => filaAna.locator(sel).evaluate((td) => Math.round(td.getBoundingClientRect().left));
const djAntes = await izquierda('td.c-dj');
const sonidoAntes = await izquierda('td.c-sonido');
assert.ok(djAntes < 260, 'las columnas fijas dejan lugar a la derecha: DJ empieza en ' + djAntes);
const mesIzq = () => movil.locator('.mes-btn').first().evaluate((b) => Math.round(b.getBoundingClientRect().left - b.closest('.tabla-caja').getBoundingClientRect().left));
const mesAntes = await mesIzq();
await movil.locator('.tabla-caja').evaluate((c) => { c.scrollLeft = c.scrollWidth; });
await movil.waitForTimeout(50);
assert.ok(Math.abs((await mesIzq()) - mesAntes) <= 2, 'el nombre del mes no se va al recorrer de lado');
await movil.waitForTimeout(100);
const djDespues = await izquierda('td.c-dj');
assert.ok(Math.abs(djDespues - djAntes) <= 2, 'DJ no se mueve al recorrer: ' + djAntes + ' → ' + djDespues);
assert.ok(await izquierda('td.c-sonido') < sonidoAntes - 50, 'SONIDO sí se recorre');
const btn = await filaAna.locator('[data-editar]').evaluate((b) => { const r = b.getBoundingClientRect(); return [r.left, r.right]; });
assert.ok(btn[0] > djAntes && btn[1] <= 390, 'el botón de editar se ve junto a su evento: ' + btn);
// Ninguna rendija entre columnas fijas: en cada orilla, lo que está encima es una celda fija
const rendijas = await movil.evaluate(() => {
  const malas = [];
  document.querySelectorAll('.tabla tr').forEach((tr) => {
    window.scrollTo(0, tr.getBoundingClientRect().top + window.scrollY - 300); // a la vista, o elementFromPoint no ve nada
    tr.querySelectorAll('.f2, .f3, .f4').forEach((c) => {
      const r = c.getBoundingClientRect();
      for (const dx of [-1.5, -0.5, 0, 0.5]) {
        const el = document.elementFromPoint(r.left + dx, r.top + r.height / 2);
        if (!el || !el.closest('.f1, .f2, .f3, .f4')) malas.push(c.className + ' ' + dx + ': ' + (el ? el.tagName + '.' + el.className : 'nada'));
      }
    });
  });
  return malas;
});
assert.deepEqual(rendijas, []);
// Aunque el celular deje una rendija de 2 px entre columnas fijas (como pasó en iPhone), no se asoma lo de atrás
const conRendija = await movil.evaluate(() => {
  const tabla = document.querySelector('.tabla');
  const antes = [2, 3, 4].map((i) => tabla.style.getPropertyValue('--l' + i));
  [2, 3, 4].forEach((i, k) => tabla.style.setProperty('--l' + i, (parseFloat(antes[k]) + 2 * (k + 1)) + 'px'));
  const malas = [];
  document.querySelectorAll('.tabla tr').forEach((tr) => {
    window.scrollTo(0, tr.getBoundingClientRect().top + window.scrollY - 300);
    tr.querySelectorAll('.f2, .f3, .f4').forEach((c) => {
      const r = c.getBoundingClientRect();
      for (const dx of [-2.5, -1.5, -0.5]) {
        const el = document.elementFromPoint(r.left + dx, r.top + r.height / 2);
        if (!el || !el.closest('.f1, .f2, .f3, .f4')) malas.push(c.className + ' ' + dx + ': ' + (el ? el.tagName + '.' + el.className : 'nada'));
      }
    });
  });
  [2, 3, 4].forEach((i, k) => tabla.style.setProperty('--l' + i, antes[k]));
  return malas;
});
assert.deepEqual(conRendija, []);
assert.ok(anchoDoc <= 390, 'sin desbordes horizontales en celular: ' + anchoDoc);
// DJ CERCANO en celular: cabe sin desbordar
await movil.click('#btnCancelar');
await movil.fill('input[name=fecha]', '26 diciembre');
await movil.fill('input[name=inicio]', '20:00');
await movil.click('[data-chips=ciudad] .chip[data-valor="LEON"]');
await movil.fill('input[name=coordenadas]', '21.125, -101.686');
await movil.click('#btnCercano');
await movil.waitForSelector('#cercano .cercano-dj');
assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth) <= 390, 'DJ CERCANO cabe en celular');
if (CAPTURAS) await movil.locator('#cercano').screenshot({ path: path.join(CAPTURAS, 'agenda-cercano-celular.png') });
await movil.click('#btnCancelar');
// MAPA en celular: campos, mapa y lista uno abajo del otro, sin desbordar
await movil.click('.pestana[data-vista="mapa"]');
await movil.waitForSelector('#mapa.leaflet-container');
await movil.fill('#mFecha', iso(1));
await movil.dispatchEvent('#mFecha', 'change');
await movil.waitForFunction(() => /activos cargados/.test(document.querySelector('#mDjsTxt').textContent));
await movil.fill('#mUbic', '21.125, -101.686');
await movil.dispatchEvent('#mUbic', 'change');
await movil.fill('#mInicio', '20:00');
await movil.fill('#mHoras', '4');
await movil.click('#mBuscar');
await movil.waitForSelector('#mCercano .cercano-dj');
await movil.waitForFunction(() => [...document.querySelectorAll('#mapa .leaflet-overlay-pane path')].some((p) => p.getAttribute('stroke') === '#3b82f6' && !p.getAttribute('stroke-dasharray')));
await movil.waitForTimeout(500); // que termine de acercarse
assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth) <= 390, 'el MAPA cabe en celular');
const orden = await movil.evaluate(() => ['.mapa-control', '.mapa-caja', '.mapa-info'].map((s) => document.querySelector(s).getBoundingClientRect().top));
assert.ok(orden[0] < orden[1] && orden[1] < orden[2], 'campos, mapa y lista en orden: ' + orden);
if (CAPTURAS) {
  await movil.evaluate(() => document.querySelector('#panelLista').scrollIntoView());
  await movil.screenshot({ path: path.join(CAPTURAS, 'agenda-mapa-celular.png'), fullPage: false });
}
// En celular también se oculta: el mapa sube y queda arriba casi completo
const altoControl = await movil.evaluate(() => document.querySelector('.mapa-control').getBoundingClientRect().height);
await movil.click('#mPlegar');
const altoPlegado = await movil.evaluate(() => document.querySelector('.mapa-control').getBoundingClientRect().height);
assert.ok(altoPlegado < 60 && altoControl > 300, 'arriba del mapa solo queda el título: ' + altoControl + ' → ' + altoPlegado);
assert.equal(await movil.locator('#mCercano').isVisible(), false);
if (CAPTURAS) {
  await movil.evaluate(() => document.querySelector('#vistaMapa').scrollIntoView());
  await movil.screenshot({ path: path.join(CAPTURAS, 'agenda-mapa-plegado-celular.png'), fullPage: false });
}
await movil.click('#mPlegar');
await movil.click('.pestana[data-vista="agenda"]');
if (CAPTURAS) {
  await movil.evaluate(() => document.querySelector('#panelLista').scrollIntoView());
  await movil.screenshot({ path: path.join(CAPTURAS, 'agenda-celular-derecha.png') });
  await movil.locator('.tabla-caja').evaluate((c) => { c.scrollLeft = 0; });
  await movil.screenshot({ path: path.join(CAPTURAS, 'agenda-celular.png') });
}

// 9) OPTIMIZAR ASIGNACIONES (pestaña MAPA). Dos eventos de León con los DJs cruzados se agregan a la
//    hoja sin que la página lo sepa: «ANALIZAR» debe leer la hoja de nuevo y sugerir el intercambio.
const eventoOpt = (nombre, coordenadas, dj) => ({ campos: {
  fecha: iso(2), inicio: '20:00', horas: '5', tipoEvento: 'BODA', ciudad: 'LEON', nombre, telefono: '477 765 4321',
  domicilio: '', coordenadas, musica: '', sonidoDe: 'OSVALDO', tipoSonido: 'MACKIE', dj, horasExtra: '', factura: false,
  bloqueado: false, total: '3000', anticipo: '', fechaAnticipo: '', gasolina: '',
} });
h.llamar('guardarEvento', eventoOpt('Opt Noreste', '21.19, -101.61', 'DJ DOS'));   // cerca de DJ TRES
h.llamar('guardarEvento', eventoOpt('Opt Suroeste', '21.09, -101.71', 'DJ TRES')); // cerca de DJ DOS
assert.equal(await page.locator('tr.evento', { hasText: 'Opt Noreste' }).count(), 0, 'la página aún no los conoce');
await page.click('.pestana[data-vista="mapa"]');
await page.waitForSelector('#mapa.leaflet-container');
assert.equal(await page.locator('#mOptimizar').textContent(), 'OPTIMIZAR');
assert.equal(await page.locator('#mOpt').isVisible(), false);
// Con DJ CERCANO abierto, OPTIMIZAR lo cierra (no quedan dos paneles encimados)
await page.fill('#mFecha', iso(2));
await page.dispatchEvent('#mFecha', 'change');
await page.fill('#mUbic', '21.125, -101.686');
await page.dispatchEvent('#mUbic', 'change');
await page.fill('#mInicio', '20:00');
await page.fill('#mHoras', '4');
await page.click('#mBuscar');
await page.waitForSelector('#mCercano .cercano-dj');
await page.click('#mOptimizar');
assert.equal(await page.locator('#mCercano').isVisible(), false, 'se cerró DJ CERCANO');
assert.equal(await page.locator('#mOpt').isVisible(), true);
assert.equal(await page.locator('#mOptimizar').getAttribute('aria-expanded'), 'true');
assert.deepEqual(await page.locator('#mPeriodos .opt-pill').allTextContents(), ['7 días', '15 días', '30 días']);
assert.equal(await page.locator('#mPeriodos input:checked').inputValue(), '15', '15 días de entrada');
const escriturasOpt = h.registro.escrituras;
const matricesAntes = rutasPedidas.filter((u) => u.includes('/matrix/')).length;
await page.click('#mAnalizar');
await page.waitForSelector('#mOptRes .opt-resumen');
assert.equal(h.registro.escrituras, escriturasOpt, 'analizar no escribe nada');
assert.equal(rutasPedidas.filter((u) => u.includes('/matrix/')).length - matricesAntes, 1, 'una matriz para el único grupo (León, en 2 días)');
const resumen = await page.locator('#mOptRes .opt-dato').evaluateAll((ds) => ds.map((d) => [d.querySelector('span').textContent, d.querySelector('b').textContent]));
assert.deepEqual(resumen.map((x) => x[0]), ['PERÍODO', 'EVENTOS ANALIZADOS', 'KM ACTUAL', 'KM OPTIMIZADO', 'AHORRO POTENCIAL', 'REACOMODOS']);
assert.equal(resumen[0][1], '15 días');
assert.equal(resumen[1][1], '2');
assert.equal(resumen[5][1], '2');
assert.match(await page.locator('#mOptRes .opt-dato i').textContent(), /^vie 25 dic – (sáb|sab) 9 ene 2027$/);
const [kmA, kmO, ahorro] = [2, 3, 4].map((i) => parseFloat(resumen[i][1]));
assert.ok(kmO < kmA && Math.abs(kmA - kmO - ahorro) < 0.11, `${kmA} → ${kmO}, ahorro ${ahorro}`);
assert.equal(await page.locator('#mOptRes .opt-cambio').count(), 1);
assert.match(await page.locator('#mOptRes .opt-int').textContent(), /^INTERCAMBIO · 2 cambios juntos · ahorra \d+\.\d km$/);
assert.deepEqual((await page.locator('#mOptRes .opt-djs').allTextContents()).sort(), ['DJ DOS → DJ TRES', 'DJ TRES → DJ DOS']);
assert.match(await page.locator('#mOptRes .opt-donde').first().textContent(), /^LEON · dom 27 dic · 8 pm · BODA · Opt (Noreste|Suroeste)$/);
assert.match(await page.locator('#mOptRes .opt-km').first().textContent(), /^\d+\.\d km → \d+\.\d km−\d+\.\d km$/);
assert.match(await page.locator('#mOptRes .opt-nota').last().textContent(), /^No se analizaron: .*sin ubicación/);
assert.equal(await page.locator('tr.evento', { hasText: 'Opt Noreste' }).count(), 1, 'la lista quedó con los datos recién leídos');
const enPanel = await page.evaluate(() => {
  const p = document.querySelector('.mapa-panel').getBoundingClientRect(), r = document.querySelector('#mOptRes .opt-cambio').getBoundingClientRect();
  return { arriba: r.top >= p.top, abajo: r.bottom <= p.bottom, paginaQuieta: window.scrollY };
});
assert.ok(enPanel.arriba && enPanel.abajo, 'el reacomodo se ve sin desplazar a mano: ' + JSON.stringify(enPanel));
if (CAPTURAS) await page.locator('#vistaMapa').screenshot({ path: path.join(CAPTURAS, 'agenda-optimizar.png') });
// Otro período borra el resultado anterior; si nada ahorra 3 km o más, lo dice (no una lista vacía)
await page.click('#mPeriodos .opt-pill:has-text("7 días")');
assert.equal(await page.locator('#mOptRes').innerHTML(), '');
const conRutasBuenas = h.contexto.UrlFetchApp;
h.contexto.UrlFetchApp = { fetchAll: (ps) => ps.map((p) => {
  const c = JSON.parse(p.payload);
  return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ distances: c.sources.map(() => c.destinations.map(() => 5000)) }) };
}), fetch: conRutasBuenas.fetch };
await page.click('#mAnalizar');
await page.waitForSelector('#mOptRes .opt-vacio');
assert.equal(await page.locator('#mOptRes .opt-vacio').textContent(), 'Ningún reacomodo ahorra al menos 3 km en los próximos 7 días: conviene dejar los DJs como están.');
assert.equal(await page.locator('#mOptRes .opt-cambio').count(), 0);
// Si OpenRouteService falla: línea recta y aviso con el grupo
h.contexto.UrlFetchApp = { fetchAll: (ps) => ps.map(() => ({ getResponseCode: () => 429, getContentText: () => '{}' })), fetch: conRutasBuenas.fetch };
await page.click('#mAnalizar');
await page.waitForSelector('#mOptRes .opt-aviso');
assert.equal(await page.locator('#mOptRes .opt-aviso').textContent(), 'No se pudo calcular la ruta por calle: distancia en línea recta en LEON dom 27 dic.');
h.contexto.UrlFetchApp = conRutasBuenas;
// DJ CERCANO cierra OPTIMIZAR; el botón lo vuelve a abrir y la × lo cierra
await page.click('#mBuscar');
await page.waitForSelector('#mCercano .cercano-dj');
assert.equal(await page.locator('#mOpt').isVisible(), false, 'se cerró OPTIMIZAR');
await page.click('#mOptimizar');
assert.equal(await page.locator('#mPeriodos input:checked').inputValue(), '7', 'recuerda el período elegido');
await page.click('#mOpt [data-cerrar-opt]');
assert.equal(await page.locator('#mOpt').isVisible(), false);
// En celular cabe
await movil.click('.pestana[data-vista="mapa"]');
await movil.click('#mOptimizar');
await movil.click('#mAnalizar');
await movil.waitForSelector('#mOptRes .opt-cambio');
assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth) <= 390, 'OPTIMIZAR cabe en celular');
if (CAPTURAS) await movil.locator('.mapa-info').screenshot({ path: path.join(CAPTURAS, 'agenda-optimizar-celular.png') });

// 10) ANOTAR RECHAZO (pestaña MAPA): estado y municipio a mano; el mapa no se usa.
h.contexto.Maps = { newGeocoder() { throw new Error('no se debe usar el geocodificador'); } };
await page.fill('#mUbic', '19.7, -101.19'); // hay un punto en el mapa: no debe usarse
await page.dispatchEvent('#mUbic', 'change');
await page.click('#mOptimizar');
assert.equal(await page.locator('#mRechazo').textContent(), 'ANOTAR RECHAZO');
await page.click('#mRechazo');
assert.equal(await page.locator('#mOpt').isVisible(), false, 'se cerró OPTIMIZAR');
assert.equal(await page.locator('#mRech').isVisible(), true);
assert.equal(await page.locator('#mRech').textContent().then((x) => /📍|ubicaci/i.test(x)), false, 'nada de ubicación en el panel');
assert.equal(await page.inputValue('#mRechEstado'), '');
assert.equal(await page.inputValue('#mRechMunicipio'), '');
assert.equal(await page.inputValue('#mRechFecha'), iso(0), 'fecha del registro: hoy');
assert.equal(await page.getAttribute('#mRechFecha', 'max'), iso(0));
// Tocar el mapa con el panel abierto no lo llena
await page.locator('#mapa').click({ position: { x: 200, y: 200 } });
assert.equal(await page.inputValue('#mRechEstado'), '');
assert.equal(await page.locator('#mRech').isVisible(), true);
// Sin estado no se manda
const escriturasRech = h.registro.escrituras;
await page.click('#mRechAnotar');
assert.equal(await page.locator('#mRechRes .opt-aviso').textContent(), 'Falta el estado.');
assert.equal(h.registro.escrituras, escriturasRech);
await page.fill('#mRechEstado', 'michoacán');
await page.fill('#mRechMunicipio', 'Morelia');
if (CAPTURAS) await page.locator('#vistaMapa').screenshot({ path: path.join(CAPTURAS, 'agenda-rechazo.png') });
await page.click('#mRechAnotar');
await page.waitForSelector('#mRechRes .rech-ok');
const filaR = Number(/FILA (\d+)/.exec(await page.locator('#mRechRes .opt-int').textContent())[1]);
assert.deepEqual(['Y', 'Z', 'AA', 'AB', 'AC'].map((c) => h.celda(filaR, c).v), [HOY, 'MICHOACAN', 'MORELIA', '', '']);
assert.equal(h.registro.escrituras - escriturasRech, 5, 'solo ese renglón');
assert.equal(await page.locator('#mRechRes .opt-djs').textContent(), 'MICHOACAN · MORELIA');
assert.equal(await page.locator('#mRechRes .opt-donde').textContent(), 'registro hoy vie 25 dic');
const rechVisible = await page.evaluate(() => {
  const p = document.querySelector('.mapa-panel').getBoundingClientRect(), r = document.querySelector('#mRechRes .rech-ok').getBoundingClientRect();
  return r.top >= p.top && r.bottom <= p.bottom;
});
assert.ok(rechVisible, 'la confirmación se ve sin desplazar a mano');
if (CAPTURAS) await page.locator('#vistaMapa').screenshot({ path: path.join(CAPTURAS, 'agenda-rechazo-anotado.png') });
assert.equal(await page.inputValue('#mRechEstado'), '', 'listo para el siguiente');
assert.notEqual(await page.inputValue('#mUbic'), '', 'el mapa no se toca');
// DESHACER
await page.click('#mRechRes [data-deshacer]');
await page.waitForSelector('#mRechRes .opt-vacio');
assert.equal(await page.locator('#mRechRes .opt-vacio').textContent(), `Se quitó de la hoja (fila ${filaR}).`);
assert.deepEqual(['Y', 'Z', 'AA', 'AB', 'AC'].map((c) => h.celda(filaR, c).v), ['', '', '', '', '']);
// Uno de ayer
await page.fill('#mRechEstado', 'nayarit');
await page.fill('#mRechMunicipio', 'La Peñita');
await page.fill('#mRechFecha', iso(-1));
await page.click('#mRechAnotar');
await page.waitForSelector('#mRechRes .rech-ok');
assert.deepEqual(['Y', 'Z', 'AA', 'AB', 'AC'].map((c) => h.celda(filaR, c).v), [HOY - 1, 'NAYARIT', 'LA PEÑITA', '', '']);
assert.equal(await page.locator('#mRechRes .opt-donde').textContent(), 'registro jue 24 dic');
assert.equal(await page.inputValue('#mRechFecha'), iso(0), 'vuelve a hoy para el siguiente');
// BUSCAR DJ cierra el panel
await page.fill('#mUbic', '21.125, -101.686');
await page.dispatchEvent('#mUbic', 'change');
await page.click('#mBuscar');
await page.waitForSelector('#mCercano .cercano-dj');
assert.equal(await page.locator('#mRech').isVisible(), false, 'se cerró LUGAR RECHAZADO');
// En celular cabe
await movil.click('#mRechazo');
assert.equal(await movil.locator('#mOpt').isVisible(), false);
await movil.fill('#mRechEstado', 'Jalisco');
await movil.click('#mRechAnotar');
await movil.waitForSelector('#mRechRes .rech-ok');
assert.equal(await movil.locator('#mRechRes .opt-djs').textContent(), 'JALISCO');
assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth) <= 390, 'LUGAR RECHAZADO cabe en celular');
if (CAPTURAS) await movil.locator('.mapa-info').screenshot({ path: path.join(CAPTURAS, 'agenda-rechazo-celular.png') });

// 11) Pestaña DJs: la lista de DATA (P:T). Agregar, editar y quitar; el nuevo también queda en la lista de la agenda.
const filasDataUi = () => h.data.filas.filter((f) => f.some((v) => v !== '')).map((f) => f.slice(0, 2).join(' '));
await page.click('.pestana[data-vista="djs"]');
await page.waitForSelector('#djsLista .dj-item');
assert.equal(await page.locator('#vistaMapa').isVisible(), false);
assert.equal(await page.locator('.tabla-caja').isVisible(), false);
assert.equal(await page.locator('#buscar').isVisible(), false);
assert.deepEqual(await page.locator('#djsLista .djs-grupo-cab').allTextContents(), ['GUADALAJARA', 'LEON']);
assert.deepEqual(await page.locator('#djsLista .dj-nombre').allTextContents(), ['DJ DOS', 'DJ UNO', 'DJ DOS', 'DJ TRES', 'NUEVO DJ']);
assert.equal(await page.locator('#djsConteo').textContent(), '5 DJs');
const primero = page.locator('#djsLista .dj-item').first();
assert.equal(await primero.locator('.dj-ubic a').getAttribute('href'), 'https://www.google.com/maps/search/?api=1&query=20.66,-103.35');
assert.equal(await primero.locator('.dj-sonido').textContent(), 'Sin sonido');
assert.equal(await primero.locator('.dj-tel').textContent(), 'Sin teléfono');
await page.click('#djsCiudades [data-djs-ciudad="LEON"]');
assert.equal(await page.locator('#djsConteo').textContent(), '4 DJs');
assert.deepEqual(await page.locator('#djsLista .djs-grupo-cab').allTextContents(), ['LEON']);
// Agregar: vacío no se manda
const escData = h.registro.escriturasData;
await page.click('#djsAgregar');
assert.equal(await page.locator('#djsAgregar').isVisible(), false);
assert.equal(await page.locator('#djfTitulo').textContent(), 'Agregar DJ');
assert.equal(await page.locator('#djfCiudad .chip.activo').textContent(), 'LEON', 'toma la ciudad del filtro');
assert.deepEqual(await page.locator('#djfCiudad .chip').allTextContents(), ['GUADALAJARA', 'LEON', 'TEPIC'], 'Monterrey está en pausa');
await page.click('#djfGuardar');
assert.equal(await page.locator('#djfErrores').textContent(), 'Falta el nombre del DJ.\nFalta la ubicación: pega coordenadas o un link de Google Maps.');
assert.equal(await page.locator('[data-djcampo="nombre"].error').count(), 1);
await page.fill('#djfUbicacion', 'Calle 5 de mayo');
assert.equal(await page.locator('#djfUbicVista').textContent(), 'NO SON COORDENADAS');
await page.fill('#djfNombre', 'Ejemplo Nuevo');
await page.fill('#djfTelefono', '477 123');
await page.click('#djfGuardar');
assert.equal(await page.locator('#djfErrores').textContent(), 'La ubicación debe ser coordenadas («20.67, -103.35») o un link de Google Maps.\nEl teléfono debe tener al menos 10 dígitos.');
assert.equal(h.registro.escriturasData, escData, 'nada se escribió');
await page.fill('#djfUbicacion', '21.1500, -101.6500');
assert.equal(await page.locator('#djfErrores').isVisible(), false, 'al corregir se quita el aviso');
assert.equal(await page.locator('#djfUbicVista').textContent(), '✓ 21.1500, -101.6500');
await page.fill('#djfTelefono', '477 123 4567');
assert.deepEqual(await page.locator('#djfSonido .chip').allTextContents(), ['—', 'MACKIE', 'ALIEN18', 'OMEGA']);
await page.click('#djfSonido .chip[data-valor="ALIEN18"]');
if (CAPTURAS) await page.locator('#vistaDjs').screenshot({ path: path.join(CAPTURAS, 'agenda-djs-agregar.png') });
await page.click('#djfGuardar');
await page.waitForSelector('#djForm', { state: 'hidden' });
assert.equal(await page.locator('#toast').textContent(), 'Se agregó a EJEMPLO NUEVO (LEON). También quedó en la lista de DJs de la agenda.');
assert.deepEqual(h.data.filas[4], ['LEON', 'EJEMPLO NUEVO', '21.15, -101.65', 'ALIEN18', '477 123 4567'], 'junto a los de León');
assert.deepEqual(filasDataUi(), ['LEON DJ UNO', 'LEON DJ DOS', 'LEON DJ TRES', 'LEON NUEVO DJ', 'LEON EJEMPLO NUEVO', 'GUADALAJARA DJ DOS']);
assert.equal(await page.locator('.dj-item.dj-nuevo .dj-nombre').textContent(), 'EJEMPLO NUEVO');
assert.equal(await page.locator('.dj-item.dj-nuevo .dj-tel a').getAttribute('href'), 'https://wa.me/524771234567');
assert.equal(h.registro.listaDj, 1);
assert.deepEqual(h.tabla.columnProperties.find((c) => c.columnName === 'DJ').dataValidationRule.condition.values.slice(-1), [{ userEnteredValue: 'EJEMPLO NUEVO' }]);
// En el formulario de eventos ya sale con los de León
if (await page.locator('#btnMostrarForm').isVisible()) await page.click('#btnMostrarForm');
await page.click('[data-chips="ciudad"] .chip[data-valor="LEON"]');
const deLeon = await page.evaluate(() => [...document.querySelectorAll('select[name=dj] optgroup[label="LEON"] option')].map((o) => o.value));
assert.ok(deLeon.includes('EJEMPLO NUEVO'), 'el nuevo DJ se puede asignar en León: ' + deLeon);
if (CAPTURAS) await page.locator('#vistaDjs').screenshot({ path: path.join(CAPTURAS, 'agenda-djs.png') });
// El mapa lo usa
await page.click('.pestana[data-vista="mapa"]');
await page.waitForFunction(() => document.querySelector('#mDjsTxt').textContent === '6 DJs activos cargados.');
await page.click('.pestana[data-vista="djs"]');
await page.waitForSelector('#djsLista .dj-item');
// Editar: cambiarlo de ciudad lo mueve con los de esa ciudad
await page.click('#djsLista .dj-item:has(.dj-nombre:text-is("DJ TRES")) [data-dj-editar]');
assert.equal(await page.locator('#djfTitulo').textContent(), 'Editar a DJ TRES');
assert.equal(await page.inputValue('#djfUbicacion'), '21.20, -101.60');
assert.equal(await page.locator('#djfGuardar').textContent(), 'GUARDAR CAMBIOS');
assert.equal(await page.locator('.dj-item.en-edicion .dj-nombre').textContent(), 'DJ TRES');
await page.fill('#djfNombre', 'dj uno');
await page.click('#djfGuardar');
await page.waitForFunction(() => document.querySelector('#djfErrores').textContent !== '');
assert.equal(await page.locator('#djfErrores').textContent(), 'Ya está DJ UNO en LEON.', 'el error del servidor se ve');
await page.fill('#djfNombre', 'DJ TRES');
await page.click('#djfCiudad .chip[data-valor="GUADALAJARA"]');
await page.fill('#djfTelefono', '52 33 1111 2222');
await page.click('#djfGuardar');
await page.waitForSelector('#djForm', { state: 'hidden' });
assert.equal(await page.locator('#toast').textContent(), 'Se guardaron los cambios de DJ TRES (GUADALAJARA).');
assert.deepEqual(filasDataUi(), ['LEON DJ UNO', 'LEON DJ DOS', 'LEON NUEVO DJ', 'LEON EJEMPLO NUEVO', 'GUADALAJARA DJ DOS', 'GUADALAJARA DJ TRES']);
assert.deepEqual(h.data.filas[5], ['GUADALAJARA', 'DJ TRES', '21.2, -101.6', '', '52 33 1111 2222']);
assert.equal(await page.locator('#djsConteo').textContent(), '6 DJs', 'quita el filtro para que se vea');
assert.equal(h.registro.listaDj, 1, 'ya estaba en la lista de la agenda');
// Quitar: pide confirmar; NO no hace nada
await page.click('#djsLista .dj-item:has(.dj-nombre:text-is("NUEVO DJ")) [data-dj-quitar]');
assert.equal(await page.locator('.dj-confirma').textContent(), '¿Quitar a NUEVO DJ de la lista de DJs?SÍ, QUITARNO');
await page.click('[data-dj-no]');
assert.equal(await page.locator('.dj-confirma').count(), 0);
await page.click('#djsLista .dj-item:has(.dj-nombre:text-is("NUEVO DJ")) [data-dj-quitar]');
if (CAPTURAS) await page.locator('#vistaDjs').screenshot({ path: path.join(CAPTURAS, 'agenda-djs-quitar.png') });
await page.click('[data-dj-si]');
await page.waitForFunction(() => document.querySelector('#toast').textContent === 'Se quitó a NUEVO DJ (LEON).');
assert.deepEqual(filasDataUi(), ['LEON DJ UNO', 'LEON DJ DOS', 'LEON EJEMPLO NUEVO', 'GUADALAJARA DJ DOS', 'GUADALAJARA DJ TRES']);
assert.deepEqual(h.data.filas[5], ['', '', '', '', ''], 'la última quedó vacía');
assert.equal(await page.locator('#djsConteo').textContent(), '5 DJs');
assert.equal(h.registro.listaDj, 1, 'quitar no toca la lista de la agenda');
// Si alguien cambió la lista en la hoja, no se pisa: avisa y vuelve a leerla
h.data.filas[0][4] = '33 0000 0000';
await page.click('#djsLista .dj-item:has(.dj-nombre:text-is("DJ UNO")) [data-dj-quitar]');
await page.click('[data-dj-si]');
await page.waitForFunction(() => /cambió en la hoja/.test(document.querySelector('#toast').textContent));
await page.waitForFunction(() => [...document.querySelectorAll('.dj-tel')].some((x) => x.textContent.includes('33 0000 0000')));
assert.equal(h.data.filas[0][1], 'DJ UNO', 'no se quitó');
// En celular cabe
await movil.click('.pestana[data-vista="djs"]');
await movil.waitForSelector('#djsLista .dj-item');
assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth) <= 390, 'la lista de DJs cabe en celular');
if (CAPTURAS) await movil.locator('#vistaDjs').screenshot({ path: path.join(CAPTURAS, 'agenda-djs-celular.png') });
await movil.click('#djsLista .dj-item:has(.dj-nombre:text-is("EJEMPLO NUEVO")) [data-dj-editar]');
assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth) <= 390, 'el formulario cabe en celular');
assert.equal(await movil.locator('#djfSonido .chip.activo').textContent(), 'ALIEN18');
if (CAPTURAS) await movil.locator('#djForm').screenshot({ path: path.join(CAPTURAS, 'agenda-djs-editar-celular.png') });
await movil.click('#djForm .btn[data-dj-cancelar]');
assert.equal(await movil.locator('#djForm').isVisible(), false);

// 12) POR REAGENDAR: reservas abiertas. Solo nombre, teléfono y apartado; lo demás se pone al reagendar.
await page.click('.pestana[data-vista="agenda"]');
await page.click('#btnCancelar');
assert.equal(await page.locator('#btnEspera').isVisible(), false, 'solo al editar');
const enTabla = () => h.tabla.range.endRowIndex;
const finAntes = enTabla();
await page.locator('tr.evento', { hasText: 'Sofía Ficticia' }).locator('td.c-cliente').first().click();
assert.equal(await page.locator('#btnEspera').isVisible(), true);
// Cancelar el aviso no mueve nada
let avisoEspera = [];
page.once('dialog', (d) => { avisoEspera.push(d.message()); d.dismiss(); });
await page.click('#btnEspera');
await page.waitForTimeout(300);
assert.match(avisoEspera[0], /^POR REAGENDAR\nSofía Ficticia · 477 000 0112 · apartado \$500\n\nSale de la agenda/);
assert.equal(enTabla(), finAntes);
assert.equal(h.espera(), null);
if (CAPTURAS) await page.locator('#panelForm').screenshot({ path: path.join(CAPTURAS, 'agenda-espera-boton.png') });
page.once('dialog', (d) => d.accept('Se enfermó la festejada, quiere enero'));
await page.click('#btnEspera');
await page.waitForFunction(() => /Pasó a POR REAGENDAR/.test(document.querySelector('#toast').textContent));
assert.equal(enTabla(), finAntes - 1, 'salió de la tabla');
assert.equal(await page.locator('tr.evento', { hasText: 'Sofía Ficticia' }).count(), 0);
assert.deepEqual([h.filaEspera(2).NOMBRE, h.filaEspera(2).TELEFONO, h.filaEspera(2).ANTICIPO, h.filaEspera(2).NOTA],
  ['Sofía Ficticia', 4770000112, 500, 'Se enfermó la festejada, quiere enero']);
assert.equal(await page.locator('#tituloForm').textContent(), 'Agendar');
assert.equal(await page.locator('#nEspera').textContent(), '1');
// Uno viejo (más de 30 días esperando) puesto desde la hoja
h.espera().filas.push(['EN ESPERA', HOY - 45, 'Cliente Olvidado', 4770001234, 1000, HOY - 50, '', '', '']);
await page.click('#btnActualizar');
await page.waitForFunction(() => document.querySelector('#nEspera').textContent === '2');
assert.equal(await page.locator('#nEspera.viejo').count(), 1, 'se marca si alguien lleva 30 días o más');
await page.click('.pestana[data-vista="espera"]');
await page.waitForSelector('#espLista .esp-item');
assert.equal(await page.locator('.tabla-caja').isVisible(), false);
assert.equal(await page.locator('#vistaDjs').isVisible(), false);
assert.equal(await page.locator('#espResumen').textContent(), '2 clientes · $1,500 apartados · 1 con 30+ días');
assert.deepEqual(await page.locator('.esp-info').allTextContents(), [
  'Cliente Olvidado💬 477 000 1234Apartado $1,000',
  'Sofía Ficticia💬 477 000 0112Apartado $500',
], 'solo nombre, teléfono y apartado; el que lleva más, arriba');
assert.deepEqual(await page.locator('.esp-dias').allTextContents(), ['⚠ 45 días', '0 días']);
const olvidado = page.locator('.esp-item', { hasText: 'Cliente Olvidado' });
assert.equal(await olvidado.evaluate((x) => x.classList.contains('viejo')), true);
const sofia = page.locator('.esp-item', { hasText: 'Sofía Ficticia' });
assert.equal(await sofia.locator('.esp-nota').textContent(), '«Se enfermó la festejada, quiere enero»');
assert.equal(await sofia.locator('.esp-tel a').getAttribute('href'), 'https://wa.me/524770000112');
// ＋ AGREGAR: reserva abierta directa, con tres datos
await page.click('#espAgregar');
assert.equal(await page.locator('#espAgregar').isVisible(), false);
await page.click('#espGuardar');
assert.equal(await page.locator('#espErrores').textContent(), 'Falta el nombre.\nFalta el teléfono.');
assert.equal(await page.locator('[data-espcampo].error').count(), 2);
await page.fill('#espNombre', 'Rosa Inventada');
assert.equal(await page.locator('#espErrores').isVisible(), false, 'al corregir se quita el aviso');
await page.fill('#espTelefono', '311 555 12');
await page.fill('#espAnticipo', 'mil');
await page.click('#espGuardar');
assert.equal(await page.locator('#espErrores').textContent(), 'El teléfono debe tener al menos 10 dígitos.\nEl apartado debe ser un número.');
await page.fill('#espTelefono', '311 555 1234');
await page.fill('#espAnticipo', '$1,200');
await page.fill('#espNota', 'XV en 2027, aún sin fecha');
if (CAPTURAS) await page.locator('#vistaEspera').screenshot({ path: path.join(CAPTURAS, 'agenda-espera-agregar.png') });
await page.click('#espGuardar');
await page.waitForSelector('#espForm', { state: 'hidden' });
assert.equal(await page.locator('#toast').textContent(), 'Se anotó a Rosa Inventada en POR REAGENDAR.');
assert.deepEqual(h.filaEspera(4), { ESTADO: 'EN ESPERA', DESDE: HOY, NOMBRE: 'Rosa Inventada', TELEFONO: 3115551234, ANTICIPO: 1200, 'FECHA ANTICIPO': HOY, NOTA: 'XV en 2027, aún sin fecha', 'ANTICIPO FINAL': '', CIERRE: '' });
assert.equal(await page.locator('#nEspera').textContent(), '3');
assert.equal(await page.locator('#espResumen').textContent(), '3 clientes · $2,700 apartados · 1 con 30+ días');
assert.equal(enTabla(), finAntes - 1, 'la agenda no cambia');
// El mismo teléfono no se repite (error del servidor)
await page.click('#espAgregar');
await page.fill('#espNombre', 'Rosa Otra Vez');
await page.fill('#espTelefono', '3115551234');
await page.click('#espGuardar');
await page.waitForFunction(() => document.querySelector('#espErrores').textContent !== '');
assert.equal(await page.locator('#espErrores').textContent(), 'Ese teléfono ya está en la lista (Rosa Inventada).');
await page.click('#espForm .btn[data-esp-cerrar]');
assert.equal(await page.locator('#espForm').isVisible(), false);
if (CAPTURAS) await page.locator('#vistaEspera').screenshot({ path: path.join(CAPTURAS, 'agenda-espera.png') });
// CANCELAR: pregunta qué pasó con el apartado; «sigue esperando» no cambia nada
await olvidado.locator('[data-esp-cancelar]').click();
assert.equal(await page.locator('.dj-confirma').textContent(), '¿Ya no se hace? El apartado de $1,000:SE DEVOLVIÓSE QUEDÓNO, SIGUE ESPERANDO');
await page.click('[data-esp-no]');
assert.equal(await page.locator('.dj-confirma').count(), 0);
await olvidado.locator('[data-esp-cancelar]').click();
await page.click('[data-esp-final="SE QUEDÓ"]');
await page.waitForFunction(() => document.querySelector('#toast').textContent === 'Cancelado: Cliente Olvidado (apartado se quedó).');
assert.deepEqual([h.filaEspera(3).ESTADO, h.filaEspera(3)['ANTICIPO FINAL'], h.filaEspera(3).CIERRE], ['CANCELADO', 'SE QUEDÓ', HOY]);
assert.equal(await page.locator('#nEspera').textContent(), '2');
assert.equal(await page.locator('#nEspera.viejo').count(), 0);
assert.equal(await page.locator('.esp-item').count(), 2, 'los cancelados no se ven si no se piden');
assert.equal(await page.locator('#espTxtCancelados').textContent(), 'Ver cancelados (1)');
await page.check('#espCancelados');
assert.equal(await page.locator('.esp-item.cancelado .esp-estado').textContent(), 'CANCELADO · se quedó');
// Por si se canceló por error, regresa a la espera
await page.click('.esp-item.cancelado [data-esp-volver]');
await page.waitForFunction(() => /regresó a la lista de espera/.test(document.querySelector('#toast').textContent));
assert.equal(h.filaEspera(3).ESTADO, 'EN ESPERA');
assert.equal(await page.locator('#nEspera').textContent(), '3');
// REAGENDAR: formulario nuevo con nombre, teléfono y apartado; lo demás vacío
await sofia.locator('[data-esp-reagendar]').click();
assert.match(await page.locator('#tituloForm').textContent(), /^ReagendarSofía Ficticia · apartado \$500/);
assert.equal(await page.inputValue('input[name=fecha]'), '');
assert.equal(await page.inputValue('input[name=nombre]'), 'Sofía Ficticia');
assert.equal(await page.inputValue('input[name=telefono]'), '4770000112');
assert.equal(await page.inputValue('input[name=anticipo]'), '500');
assert.equal(await page.inputValue('input[name=domicilio]'), '', 'el lugar se pone de nuevo');
assert.equal(await page.inputValue('input[name=total]'), '');
assert.equal(await page.locator('[data-chips="ciudad"] .chip.activo').count(), 0, 'la ciudad se elige de nuevo');
assert.equal(await page.locator('#btnGuardar').textContent(), 'AGENDAR');
assert.equal(await page.locator('#btnEliminar').isVisible(), false);
assert.equal(await page.locator('#btnEspera').isVisible(), false);
if (CAPTURAS) await page.locator('#panelForm').screenshot({ path: path.join(CAPTURAS, 'agenda-reagendar.png') });
await page.fill('input[name=fecha]', iso(30));
await page.click('[data-chips=ciudad] .chip[data-valor="GUADALAJARA"]');
await page.fill('input[name=inicio]', '19:00');
await elegirDj(page, 'DJ DOS');
await page.fill('input[name=total]', '3500');
await page.click('#btnGuardar');
await page.waitForFunction(() => /Reagendado/.test(document.querySelector('#toast').textContent));
assert.equal(await page.locator('.pestana[data-vista="agenda"]').getAttribute('aria-selected'), 'true', 'regresa a la agenda');
assert.equal(await page.locator('tr.evento', { hasText: 'Sofía Ficticia' }).count(), 1);
assert.equal(enTabla(), finAntes, 'volvió a la tabla');
const reagendado = [...Array(12).keys()].map((i) => h.fila(13 + i)).find((f) => f['NOMBRE CLIENTE'] === 'Sofía Ficticia');
assert.deepEqual([reagendado.FECHA, reagendado.ANTICIPO, reagendado['TOTAL EVENTO'], reagendado.CLIENTE], [HOY + 30, 500, 3500, 4770000112]);
assert.equal(h.espera().filas.length, 3, 'ya no está en la lista');
assert.deepEqual([h.filaEspera(2).NOMBRE, h.filaEspera(3).NOMBRE], ['Cliente Olvidado', 'Rosa Inventada']);
assert.equal(await page.locator('#nEspera').textContent(), '2');
assert.equal(await page.locator('#tituloForm').textContent(), 'Agendar');
// En celular cabe (pestañas incluidas)
await movil.click('#btnActualizar');
await movil.waitForFunction(() => document.querySelector('#nEspera').textContent === '2');
await movil.click('.pestana[data-vista="espera"]');
await movil.waitForSelector('#espLista .esp-item');
assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth) <= 390, 'la lista por reagendar cabe en celular');
const pestanasMovil = await movil.evaluate(() => document.querySelector('.pestana[data-vista="espera"]').getBoundingClientRect().right);
assert.ok(pestanasMovil <= 390, 'las pestañas caben en celular: ' + pestanasMovil);
const altoItem = await movil.evaluate(() => document.querySelector('.esp-item').getBoundingClientRect().height);
assert.ok(altoItem <= 80, 'cada cliente ocupa dos renglones en celular: ' + altoItem);
if (CAPTURAS) await movil.locator('#vistaEspera').screenshot({ path: path.join(CAPTURAS, 'agenda-espera-celular.png') });
await movil.click('#espAgregar');
assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth) <= 390, 'el formulario chico cabe en celular');
if (CAPTURAS) await movil.locator('#vistaEspera').screenshot({ path: path.join(CAPTURAS, 'agenda-espera-agregar-celular.png') });
await movil.click('#espForm .btn[data-esp-cerrar]');
// FINALIZADOS en celular: el selector de horas extra se ve en la columna fija de la hora
await movil.click('.pestana[data-vista="fin"]');
await movil.waitForSelector('tr.evento select.sel-extra');
const anchoSel = await movil.evaluate(() => { const s = document.querySelector('select.sel-extra').getBoundingClientRect(); return s.right; });
assert.ok(anchoSel <= 390, 'el selector se ve sin recorrer la tabla: ' + anchoSel);
if (CAPTURAS) await movil.locator('#panelLista').screenshot({ path: path.join(CAPTURAS, 'agenda-finalizados-extra-celular.png') });
// iPhone: la hora no se encima con HORAS
await movil.click('.pestana[data-vista="agenda"]');
if (await movil.locator('#btnMostrarForm').isVisible()) await movil.click('#btnMostrarForm');
const encima = await movil.evaluate(() => {
  const a = document.querySelector('input[name=inicio]').getBoundingClientRect();
  const b = document.querySelector('input[name=horas]').getBoundingClientRect();
  return a.top === b.top ? a.right - b.left : -1;
});
assert.ok(encima <= 0, 'INICIO no se encima con HORAS: ' + encima);

await browser.close();
fs.rmSync(TEMP, { recursive: true, force: true });
assert.deepEqual(errores, []);
console.log('UI OK');
