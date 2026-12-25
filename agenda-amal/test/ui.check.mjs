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
    eventoEjemplo(40, { 'NOMBRE CLIENTE': 'Evento Lejano', ANTICIPO: '' }),
  ],
});

const errores = [];
const browser = await chromium.launch();
async function pagina(opciones) {
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
  await page.exposeFunction('__servidor', (fn, arg) => {
    try { return { ok: h.llamar(fn, arg) }; } catch (e) { return { error: e.message }; }
  });
  await page.addInitScript(() => {
    function corredor(ok, falla) {
      return new Proxy({}, {
        get(_, nombre) {
          if (nombre === 'withSuccessHandler') return (f) => corredor(f, falla);
          if (nombre === 'withFailureHandler') return (f) => corredor(ok, f);
          return (arg) => {
            setTimeout(async () => {
              const r = await window.__servidor(nombre, arg);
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

// 1) Lista: desde hoy (6 eventos), agrupados por día, con avisos
assert.equal(await page.locator('.evento').count(), 6);
assert.match(await page.locator('#conteo').textContent(), /6 eventos/);
assert.equal(await page.locator('.dia .etq', { hasText: 'Hoy' }).count(), 1);
assert.equal(await page.locator('.dia .etq', { hasText: 'Mañana' }).count(), 1);
assert.ok(await page.locator('.aviso', { hasText: 'DJ por buscar' }).count() >= 1);
assert.ok(await page.locator('.aviso', { hasText: 'Sin gasolina' }).count() >= 1);
assert.match(await page.locator('#lnkHoja').getAttribute('href'), /#gid=0$/);
if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, 'agenda-escritorio.png'), fullPage: true });

// 2) Ver últimos 7 días agrega el de hace 3 días
await page.check('#verPasados');
assert.equal(await page.locator('.evento').count(), 7);
await page.uncheck('#verPasados');

// 3) Filtro por ciudad y búsqueda
await page.click('#filtroCiudad .chip[data-valor="LEON"]');
assert.equal(await page.locator('.evento').count(), 3);
await page.click('#filtroCiudad .chip[data-valor=""]');
await page.fill('#buscar', 'sofia');
assert.equal(await page.locator('.evento').count(), 1);
await page.fill('#buscar', '');
assert.equal(await page.locator('.evento').count(), 6);

// 4) Guardar vacío: errores, sin llamar al servidor
const escriturasAntes = h.registro.escrituras;
await page.click('#btnGuardar');
await page.waitForSelector('#errores:not([hidden])');
assert.match(await page.locator('#errores').textContent(), /Falta: Fecha del evento, Hora de inicio, Ciudad, Sonido de, DJ, Teléfono del cliente, Total del evento/);
assert.equal(await page.locator('.campo.error').count(), 7);
assert.equal(h.registro.escrituras, escriturasAntes);

// 5) Evento nuevo
await page.fill('input[name=fecha]', iso(1));
await page.click('[data-chips=ciudad] .chip[data-valor="LEON"]');
assert.match(await page.locator('#ocupados').textContent(), /Ese día en LEON: DJ UNO/);
await page.fill('input[name=inicio]', '20:00');
await page.fill('input[name=horas]', '5');
await page.selectOption('select[name=tipoEvento]', 'BODA');
await page.fill('input[name=nombre]', 'Nueva Clienta');
await page.fill('input[name=telefono]', '477 555 1234');
await page.fill('textarea[name=musica]', 'Banda, cumbias y pop');
await page.click('[data-chips=sonidoDe] .chip[data-valor="PAUL"]');
await page.click('[data-chips=tipoSonido] .chip[data-valor="ALIEN"]');
await page.selectOption('select[name=dj]', 'DJ DOS');
await page.fill('input[name=total]', '4000');
await page.fill('input[name=anticipo]', '1500');
assert.equal(await page.inputValue('input[name=fechaAnticipo]'), iso(0)); // se llena sola con hoy
assert.match(await page.locator('#resta').textContent(), /2,500/);
await page.fill('#km', '33');
assert.match(await page.locator('#gasCalc').textContent(), /350/);
await page.click('#btnUsarGas');
assert.equal(await page.inputValue('input[name=gasolina]'), '350');
if (CAPTURAS) await page.locator('#panelForm').screenshot({ path: path.join(CAPTURAS, 'agenda-formulario.png') });
await page.click('#btnGuardar');
await page.waitForSelector('#toast:not([hidden])');
assert.match(await page.locator('#toast').textContent(), /Evento guardado/);
assert.equal(await page.locator('.evento').count(), 7);
assert.equal(await page.locator('.evento.resaltado').count(), 1);
assert.match(await page.locator('.evento.resaltado').textContent(), /Nueva Clienta/);
// En la hoja simulada quedó en orden: después del de mañana (fila 17) → fila 18
const fila = h.fila(18);
assert.equal(fila.FECHA, HOY + 1);
assert.equal(fila['NOMBRE CLIENTE'], 'Nueva Clienta');
assert.equal(fila.CLIENTE, 4775551234);
assert.equal(fila['SONIDO DE'], 'PAUL');
assert.equal(fila.GASOLINA, 350);
assert.equal(fila['FECHA ANTICIPO'], HOY);
assert.equal(fila.ANTICIPO, 1500);
assert.equal(h.tabla.range.endRowIndex, 21);
// El formulario quedó limpio para el siguiente
assert.equal(await page.inputValue('input[name=nombre]'), '');
assert.equal(await page.locator('#tituloForm').textContent(), 'Agendar evento');

// 6) Editar
await page.locator('.evento', { hasText: 'Pedro Muestra' }).locator('[data-editar]').click();
assert.match(await page.locator('#tituloForm').textContent(), /Editar evento/);
assert.equal(await page.inputValue('input[name=nombre]'), 'Pedro Muestra');
assert.equal(await page.inputValue('select[name=dj]'), 'BUSCAR');
assert.equal(await page.inputValue('input[name=inicio]'), '18:00');
assert.equal(await page.inputValue('input[name=fecha]'), iso(4));
await page.selectOption('select[name=dj]', 'DJ UNO');
await page.fill('input[name=anticipo]', '2000');
if (CAPTURAS) await page.locator('#panelForm').screenshot({ path: path.join(CAPTURAS, 'agenda-editar.png') });
await page.click('#btnGuardar');
await page.waitForFunction(() => /Cambios guardados/.test(document.querySelector('#toast').textContent));
const pedro = [...Array(8).keys()].map((i) => h.fila(13 + i)).find((f) => f['NOMBRE CLIENTE'] === 'Pedro Muestra');
assert.equal(pedro.DJ, 'DJ UNO');
assert.equal(pedro.ANTICIPO, 2000);
assert.equal(h.tabla.range.endRowIndex, 21); // editar no agrega filas
assert.equal(await page.locator('.evento').count(), 7);

// 7) Error del servidor se muestra en el formulario
await page.click('#btnCancelar');
await page.fill('input[name=fecha]', iso(3));
await page.click('[data-chips=ciudad] .chip[data-valor="TEPIC"]');
await page.fill('input[name=inicio]', '17:00');
await page.click('[data-chips=sonidoDe] .chip[data-valor="OSVALDO"]');
await page.selectOption('select[name=dj]', 'DJ UNO');
await page.fill('input[name=telefono]', '3110000000');
await page.fill('input[name=total]', '2500');
const sheetsReal = h.contexto.Sheets;
h.contexto.Sheets = undefined; // simula que falta activar el servicio
await page.click('#btnGuardar');
await page.waitForSelector('#errores:not([hidden])');
assert.match(await page.locator('#errores').textContent(), /Google Sheets API/);
h.contexto.Sheets = sheetsReal;

// 8) Celular
const movil = await pagina({ viewport: { width: 390, height: 844 }, deviceScaleFactor: CAPTURAS ? 2 : 1, isMobile: true, hasTouch: true });
const anchoDoc = await movil.evaluate(() => document.documentElement.scrollWidth);
assert.ok(anchoDoc <= 390, 'sin desbordes horizontales en celular: ' + anchoDoc);
if (CAPTURAS) {
  await movil.evaluate(() => document.querySelector('#panelLista').scrollIntoView());
  await movil.screenshot({ path: path.join(CAPTURAS, 'agenda-celular.png') });
}

await browser.close();
fs.rmSync(TEMP, { recursive: true, force: true });
assert.deepEqual(errores, []);
console.log('UI OK');
