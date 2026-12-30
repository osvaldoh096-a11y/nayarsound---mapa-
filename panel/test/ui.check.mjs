// Prueba de la interfaz en Chromium con el simulador de Google (sesión y API de Sheets).
//   node panel/test/ui.check.mjs                      → datos de ejemplo (sintéticos)
//   node panel/test/ui.check.mjs --snapshot ruta.json --hoy 2026-11-07 --esperado ruta.json
// El snapshot real y las cifras esperadas se guardan FUERA del repositorio.

import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { servir, simularGoogle, datosDesdeFuentes, IDS } from './simulador.mjs';
import { fuentesDemo } from '../js/demo.js';
import { construirModelo } from '../js/modelo.js';
import { idxDesdeYMD } from '../js/fechas.js';
import { dinero } from '../js/formato.js';

// Playwright viene instalado de forma global; createRequire lo encuentra igual que require().
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2);
const opcion = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const rutaSnapshot = opcion('--snapshot');
const hoyTexto = opcion('--hoy') ?? '2026-11-07';
const capturas = opcion('--capturas');
const [y, m, d] = hoyTexto.split('-').map(Number);
const hoy = { y, m, d, idx: idxDesdeYMD(y, m, d) };
const relojFijo = new Date(Date.UTC(y, m - 1, d, 20, 30)); // 2:30 p.m. en CDMX

let fallos = 0;
function revisar(condicion, mensaje) {
  console.log(`${condicion ? '✓' : '✗'} ${mensaje}`);
  if (!condicion) fallos += 1;
}

const datos = rutaSnapshot
  ? JSON.parse(readFileSync(rutaSnapshot, 'utf8'))
  : datosDesdeFuentes(fuentesDemo(hoy));

// Modelo esperado calculado con los mismos datos, para comparar lo que se ve.
const { ARCHIVOS } = await import('../js/fuentes.js');
const fuentesDesdeDatos = (dat) => Object.fromEntries(Object.entries(dat).map(([k, v]) => [k, {
  clave: k, id: IDS[k], meta: v.meta,
  rangos: Object.fromEntries(Object.keys(ARCHIVOS[k].rangos).map((r, i) => [r, v.valores[i] ?? []])),
}]));
const esperado = construirModelo(fuentesDesdeDatos(datos), hoy);
const extra = opcion('--esperado') ? JSON.parse(readFileSync(opcion('--esperado'), 'utf8')) : null;

const { servidor, url } = await servir();
const navegador = await chromium.launch();

async function nuevaPagina({ ancho = 1280, alto = 900, fallas = {}, movil = false } = {}) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: alto }, locale: 'es-MX', isMobile: movil, hasTouch: movil });
  const lecturas = await simularGoogle(contexto, datos, { fallas });
  const pagina = await contexto.newPage();
  const errores = [];
  pagina.on('pageerror', (e) => errores.push(e.message));
  pagina.on('console', (msg) => { if (msg.type() === 'error') errores.push(msg.text()); });
  await pagina.clock.setFixedTime(relojFijo);
  return { contexto, pagina, errores, lecturas };
}

async function entrar(pagina) {
  await pagina.goto(`${url}/panel/`);
  await pagina.getByRole('button', { name: 'Entrar con Google' }).click();
  await pagina.waitForSelector('.inicio-rejilla');
}

// Escrituras en PAGOS DJ: A:C (fila nueva: llave, pago, pagado) o B:C (fila existente).
const enPagosDj = (e) => /^'PAGOS DJ'!(A\d+:C\d+|B\d+:C\d+|A\d+)$/.test(e.celda);
const pagoEscrito = (e) => (/!A/.test(e.celda) ? e.valores?.[0]?.[1] : e.valores?.[0]?.[0]);
const pagadoEscrito = (e) => (/!A/.test(e.celda) ? e.valores?.[0]?.[2] : e.valores?.[0]?.[1]);
const texto = async (pagina, sel) => (await pagina.locator(sel).first().innerText()).trim();

try {
  // ---------------------------------------------------------------- flujo completo
  {
    const { pagina, errores, lecturas, contexto } = await nuevaPagina();
    await pagina.goto(`${url}/panel/`);
    await pagina.waitForSelector('[data-accion="entrar"]');
    revisar(await pagina.locator('.inicio-rejilla').count() === 0 && lecturas.length === 0, 'Sin iniciar sesión no se consulta ni se muestra nada');
    await entrar(pagina);
    await pagina.waitForSelector('.bloque-finanzas');
    revisar(await pagina.locator('.protagonista').count() === 0 && !/Pendientes/.test(await texto(pagina, '.inicio-rejilla')), 'Inicio: sin la tarjeta «Pendientes» (total y chips Hoy / Próximos / Cobros; INI-06 eliminada)');
    revisar(await pagina.locator('.inicio-rejilla .eventos').count() === 0, 'Inicio: sin la tarjeta de NayarSound (lo cubren los pendientes)');
    revisar(/Gastos registrados hasta el/.test(await texto(pagina, '.bloque-finanzas .ultimo-gasto')), 'Finanzas: dice hasta qué día están registrados los gastos');
    {
      const al = pagina.locator('#alerta-sindj');
      revisar(/2 eventos por cobrar sin DJ/.test(await al.locator('summary').innerText()) && /\$6,500/.test(await al.locator('summary').innerText()), 'Alerta urgente: solo eventos ya pasados sin DJ (no los próximos)');
      await al.locator('summary').click();
      revisar(await al.locator('.as-lista li').count() === 2, 'Alerta urgente: al tocarla lista cada evento sin DJ');
      if (capturas) await al.screenshot({ path: `${capturas}/alerta-sindj.png` });
      await al.locator('summary').click();
    }
    {
      const pm = await pagina.locator('.bloque-pagos-mes').innerText();
      revisar(/Pagas al mes/i.test(pm) && /Interés a inversores/.test(pm) && /SINDICATO/.test(pm) && /BBVA/.test(pm), 'Inicio: «Pagas al mes» con inversores e institucionales');
    }
    {
      const textoPr = await pagina.locator('.bloque-alertas', { hasText: 'Préstamos e inversores' }).innerText();
      revisar(/Pago de crédito/.test(textoPr) && /(SINDICATO|BBVA)/.test(textoPr), 'Pendientes: avisa los pagos de tus créditos (SINDICATO, BBVA…) de los próximos días');
    }

    const tiles = await pagina.locator('.fin-fila .cifra').allInnerTexts();
    const mes = esperado.mesActual;
    const esperadoTiles = [mes.ganancia, mes.gastos, mes.sobrante].map((c) => dinero(c.valor));
    revisar(JSON.stringify(tiles) === JSON.stringify(esperadoTiles), `Finanzas del mes en Inicio: ${tiles.join(' · ')} (esperado ${esperadoTiles.join(' · ')})`);
    if (extra?.inicio) revisar(JSON.stringify(tiles) === JSON.stringify(extra.inicio), `  coincide con la hoja: ${extra.inicio.join(' · ')}`);
    revisar(/Actualizado/.test(await texto(pagina, '#estado-lectura')), 'Muestra fecha y hora de la última actualización');
    revisar(lecturas.length > 0 && lecturas.every((l) => l.metodo === 'GET'), `Todas las consultas a Sheets son de lectura (${lecturas.length} GET)`);
    {
      // Evento de hoy desde la agenda: se anota el pago al DJ y sale la cuenta anticipada.
      await pagina.locator(`[data-dia="${hoy.idx}"]`).first().click();
      await pagina.waitForSelector('#detalle[open] .det-horario');
      await pagina.locator('#detalle [data-pendiente$="|DJ ALFA"]').first().click();
      await pagina.waitForSelector('#detalle[open] .det-hoy');
      const campo = pagina.locator('#detalle .det-hoy input[data-fila-pagodj]').first();
      await campo.fill('950');
      const antesHoyAg = lecturas.length;
      await pagina.locator('#detalle .det-hoy [data-accion="guardar-pagodj"]').first().click();
      for (let i = 0; i < 40 && !lecturas.slice(antesHoyAg).some((l) => l.metodo === 'PUT'); i++) await pagina.waitForTimeout(100);
      const put = lecturas.slice(antesHoyAg).filter((l) => l.metodo === 'PUT');
      for (let i = 0; i < 60 && !/DJ: \$950/.test(await pagina.locator('#detalle .det-mensaje pre').innerText().catch(() => '')); i++) await pagina.waitForTimeout(100);
      const msg = await pagina.locator('#detalle .det-mensaje pre').innerText().catch(() => '');
      revisar(put.length === 1 && enPagosDj(put[0]) && pagoEscrito(put[0]) === 950 && /· HOY\*/.test(msg) && /DJ: \$950/.test(msg),
        'Eventos de hoy: desde la agenda se anota el pago al DJ y sale la cuenta anticipada para mandar');
      await pagina.locator('#detalle [data-cerrar]').first().click();
    }
    await pagina.reload();
    await pagina.waitForSelector('.inicio-rejilla');
    revisar(await pagina.locator('[data-accion="entrar"]').count() === 0, 'Al recargar con la sesión vigente no pide la cuenta otra vez');

    // modo privado: el ojo oculta todos los importes y se recuerda al recargar
    await pagina.locator('#btn-privado').click();
    const oculto = await pagina.locator('#vista').innerText();
    revisar(!/\$\s?\d/.test(oculto) && oculto.includes('$*****'), 'Ojo: los importes se vuelven asteriscos');
    await pagina.reload();
    await pagina.waitForSelector('.inicio-rejilla');
    revisar(!/\$\s?\d/.test(await pagina.locator('#vista').innerText()), 'Ojo: el modo privado se recuerda al recargar');
    await pagina.locator('#btn-privado').click();
    revisar(/\$\d/.test(await pagina.locator('#vista').innerText()), 'Ojo: al tocarlo otra vez vuelven las cifras');

    // detalle con origen
    await pagina.locator('.bloque-alertas .fila-pend').first().click();
    await pagina.waitForSelector('#detalle[open]');
    revisar(/Origen/i.test(await texto(pagina, '#detalle')), 'El detalle muestra el origen de la información');
    await pagina.locator('[data-cerrar]').click();

    // NayarSound
    await pagina.goto(`${url}/panel/#/nayarsound`);
    await pagina.waitForSelector('.ns-entrega');
    {
      // Publicidad hoy: lee el gasto de hoy de la API fija (Vercel) por cuenta.
      for (let i = 0; i < 50 && !(await pagina.locator('.gasto-ads .gasto-total').count()); i++) await pagina.waitForTimeout(100);
      const tt = await pagina.locator('.gasto-ads').innerText();
      revisar(/\$600\.00/.test(tt) && /presupuesto diario/.test(tt) && /\$245\.00/.test(tt) && /Gastado hoy: \$420\.45/.test(tt) && /Al mes \(30 días de noviembre\)\s*\$18,000/.test(tt) && /\$7,350 al mes/.test(tt) && !/MONTERREY/i.test(tt), `Publicidad al día: muestra el presupuesto diario de Meta por ciudad (y lo gastado hoy aparte) (${tt.replace(/\s+/g, ' ').slice(0, 80)})`);
    }
    {
      const pc = pagina.locator('.ns-porcobrar');
      revisar(await pc.locator('details.pc-mes').count() === 2 && /Por cobrar/.test(await pc.innerText()), 'NayarSound: «Por cobrar» del próximo mes y el siguiente');
      if (capturas) await pc.screenshot({ path: `${capturas}/por-cobrar.png` });
    }
    {
      // PAGOS DJ: realizados sin pago registrado y cobros desligados (❌) para volver a ligar.
      const pdj = pagina.locator('.pagos-dj');
      const t = await pdj.innerText();
      revisar(/Cobros desligados/.test(t) && /01ENE20-9999/.test(t) && /Realizados sin pago registrado/.test(t) && await pdj.locator('[data-registrar-llave]').count() === 1, 'PAGOS DJ: muestra cobros desligados (❌) y realizados sin pago');
      if (capturas) await pdj.screenshot({ path: `${capturas}/pagos-dj.png` });
      const sel = pdj.locator('select[data-religar-de]').first();
      const opciones = await sel.locator('option').count();
      revisar(opciones > 1, `PAGOS DJ: ofrece eventos para volver a ligar (${opciones - 1})`);
      const nueva = await sel.locator('option').nth(1).getAttribute('value');
      await sel.selectOption(nueva);
      const antesLigar = lecturas.length;
      pagina.once('dialog', (d) => d.accept());
      await pdj.locator('[data-accion="religar-pagodj"]').first().click();
      for (let i = 0; i < 40 && !lecturas.slice(antesLigar).some((l) => l.metodo === 'PUT'); i++) await pagina.waitForTimeout(100);
      const lig = lecturas.slice(antesLigar).filter((l) => l.metodo === 'PUT');
      revisar(lig.length === 1 && /^'PAGOS DJ'!A\d+$/.test(lig[0].celda) && lig[0].valor === nueva, `PAGOS DJ: «Ligar» cambia solo la columna A por la llave nueva (${lig.map((e) => `${e.celda}=${e.valor}`).join(', ')})`);
      await pagina.waitForSelector('.ns-entrega');
    }
    if (capturas) await pagina.locator(".ns-entrega").screenshot({ path: `${capturas}/ns-entrega.png` });
    revisar(/Entregar a Osvaldo/.test(await texto(pagina, '.ns-entrega')) && await pagina.locator('.ns-entrega .pm-fila').count() === 4, 'NayarSound: «Entregar a Osvaldo» de las últimas 4 semanas');
    {
      // % Publicidad Tepic: periodo 26→26 y lo gastado en ads → reparto y botón para copiar el mensaje de cada socio.
      const pub = pagina.locator('.pub-tepic');
      const hay = await pub.count() === 1;
      const opciones = hay ? await pub.locator('select[data-pub-periodo] option').count() : 0;
      const cerrada = hay && !(await pub.evaluate((d) => d.open));
      if (hay) await pub.locator('summary').click();
      if (hay) await pub.locator('input[data-pub-total]').fill('1000');
      const txt = hay ? await pub.innerText() : '';
      revisar(hay && opciones === 3 && /Total de ventas del periodo/.test(txt) && /Jorge/.test(txt) && /Paul/.test(txt) && /Otros DJs en Tepic/.test(txt)
        && await pub.locator('[data-accion="copiar-pub"]').count() === 2 && cerrada,
        `NayarSound: «% Publicidad Tepic» con periodo, gasto en ads y reparto por socio (${opciones} periodos)`);
      // «Anotar en GASTOS»: Jorge y Paul con su publicidad completa, Osvaldo con el restante, en C:H de las filas libres.
      if (hay && await pub.locator('[data-accion="anotar-pub"]').count() === 1) {
        const antes = lecturas.length;
        pagina.once('dialog', (d) => d.accept());
        await pub.locator('[data-accion="anotar-pub"]').click();
        await pub.locator('[data-accion="deshacer-pub"]').waitFor({ timeout: 5000 }).catch(() => {});
        const esc = lecturas.slice(antes).filter((e) => e.metodo === 'PUT');
        const v = esc[0]?.valores ?? [];
        const suma = Math.round(v.reduce((a, f) => a + f[5], 0) * 100) / 100;
        revisar(esc.length === 1 && /^GASTOS!C13:H1[3-5]$/.test(esc[0].celda) && v.every((f) => f[2] === 'TEPIC' && f[3] === 'PUBLICIDAD' && f[4] === 'ADS') && v.at(-1)?.[1] === 'OSVALDO' && suma === 1000,
          `% Publicidad Tepic: «Anotar en GASTOS» escribe C:H en la primera fila libre y suma lo gastado (${esc.map((e) => `${e.celda}=${JSON.stringify(e.valores)}`).join(', ')})`);
        // Otra vez el mismo periodo: avisa que ya está anotado y no escribe.
        const antes2 = lecturas.length;
        pagina.once('dialog', (d) => d.accept());
        await pub.locator('[data-accion="deshacer-pub"]').click();
        await pub.locator('[data-accion="anotar-pub"]').waitFor({ timeout: 5000 }).catch(() => {});
        const borr = lecturas.slice(antes2).filter((e) => e.metodo === 'PUT');
        revisar(borr.length === 1 && borr[0].celda === esc[0]?.celda && borr[0].valores.flat().every((x) => x === ''),
          `% Publicidad Tepic: «Deshacer» vacía solo esas filas de GASTOS (${borr.map((e) => e.celda).join(', ')})`);
      } else revisar(false, '% Publicidad Tepic: falta el botón «Anotar en GASTOS»');
      if (hay) await pub.locator('input[data-pub-total]').fill('');
    }
    {
      // Pago Amal: mes + total → reparto por eventos (Osvaldo, Jorge, Paul) y botón para copiar el resumen.
      const amal = pagina.locator('.pago-amal');
      const hay = await amal.count() === 1;
      const cerrada = hay && !(await amal.evaluate((d) => d.open));
      if (hay) await amal.locator('summary').click();
      if (hay) await amal.locator('input[data-amal-total]').fill('3000');
      const txt = hay ? await amal.innerText() : '';
      const mesesAmal = hay ? await amal.locator('select[data-amal-mes] option').count() : 0;
      revisar(hay && mesesAmal >= 1 && mesesAmal <= 3 && /Eventos del mes/.test(txt) && /Osvaldo/.test(txt) && /Jorge/.test(txt) && /Pago\/2/.test(txt) && await amal.locator('[data-accion="copiar-amal"]').count() === 1 && cerrada,
        `NayarSound: «Pago Amal» con mes (${mesesAmal} de máx. 3), total y reparto por eventos`);
      if (hay) await amal.locator('input[data-amal-total]').fill('');
    }
    {
      // Orden: primero los KPIs y «Entregar a Osvaldo», luego publicidad; % Publicidad Tepic y Pago Amal lado a lado.
      const orden = await pagina.evaluate(() => {
        const y = (sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r ? r.top + window.scrollY : null; };
        const a = document.querySelector('.pub-tepic')?.getBoundingClientRect(); const b = document.querySelector('.pago-amal')?.getBoundingClientRect();
        const e = document.querySelector('.ns-entrega')?.getBoundingClientRect(); const g = document.querySelector('.gasto-ads')?.getBoundingClientRect();
        return { conEntrega: !!e && !!g && Math.abs(e.top - g.top) < 2 && g.left > e.left, kpi: y('.pf-c-verde'), gasto: y('.gasto-ads'), tepic: y('.pub-tepic'), ladoALado: !!a && !!b && Math.abs(a.top - b.top) < 2 && b.left > a.left };
      });
      revisar(orden.conEntrega && orden.kpi !== null && orden.kpi < orden.gasto && orden.gasto < orden.tepic && orden.ladoALado,
        `NayarSound: KPIs primero; Publicidad al día a un lado de Entregar a Osvaldo; Tepic y Amal lado a lado (${JSON.stringify(orden)})`);
    }
    revisar(/Falta por recibir\s*≈ \$[\d,]+\s*\d+ eventos? por realizar[\s\S]*Total del mes\s*≈ \$[\d,]+/.test(await texto(pagina, '.pf-c-verde .ns-restante')), 'NayarSound: «Tu ganancia del mes» muestra «Falta por recibir» y «Total del mes»');
    revisar(/\d+ eventos?\s*\$/.test(await texto(pagina, '.ns-entrega .pm-fila')) && await pagina.locator('.ns-entrega .pm-fila .ns-entrega-n').count() === 4, 'NayarSound: «Entregar a Osvaldo» muestra los eventos realizados de cada semana junto al monto');
    if (!rutaSnapshot) {
      // Cobros de eventos: primero a quien le falta anotar el pago al DJ, luego más días.
      await pagina.goto(`${url}/panel/#/inicio`);
      await pagina.locator('.fila-pend[data-filtro="sin-fecha"]').click();
      await pagina.waitForSelector('.grupo-ciudad');
      const deudores = await pagina.locator('.fila-pend .fp-titulo').allInnerTexts();
      // DJ SOL no tiene evento hoy (va primero); DJ GAMA y DJ ALFA esperan a que termine su evento:
      // entre ellos, primero a quien le falta el pago al DJ (GAMA).
      const pos = (n) => deudores.findIndex((t) => t.includes(n));
      // (DJ SOL tampoco tiene fila en PAGOS DJ, así que también le falta el pago al DJ: 2 avisos.)
      revisar(pos('DJ SOL') === 0 && pos('DJ GAMA') < pos('DJ ALFA') && await pagina.locator('.fp-falta').count() === 2,
        `Cobros: primero falta pago al DJ, después los que más días deben (${deudores.map((t) => t.split('\n')[0]).join(', ')})`);
      // «Quitar filtro» (junto a «Lo que requiere tu atención») regresa a la lista completa.
      await pagina.locator('.seccion-cab [data-filtro="sin-fecha"]').click();
      revisar(await pagina.locator('.grupo-ciudad').count() === 0 && await pagina.locator('.fila-pend[data-filtro="sin-fecha"]').count() === 1, 'Inicio: «Quitar filtro» vuelve a la lista completa');
      // Detalle del día: por ciudad y por hora de inicio (sin DJ dentro de su ciudad).
      await pagina.goto(`${url}/panel/#/inicio`);
      await pagina.locator('[data-dia]').first().click();
      await pagina.waitForSelector('#detalle[open] .det-horario');
      const gdl = await pagina.locator('#detalle .det-horario').first().locator('li').allInnerTexts();
      const horas = await pagina.locator('#detalle .det-horario').first().locator('.det-hora').allInnerTexts();
      revisar(/guadalajara/i.test(await pagina.locator('#detalle section h3').first().innerText())
        && JSON.stringify(horas.map((h) => h.split(' a ')[0])) === JSON.stringify(['5:00 p.m.', '6:00 p.m.', '8:00 p.m.', '10:00 p.m.'])
        && /Sin DJ asignado/.test(gdl[0]), `Día: agrupado por ciudad y de la hora más temprana a la más tarde (${horas.join(' | ')} · ${JSON.stringify(gdl[0])} · ${await pagina.locator('#detalle section h3').first().innerText()})`);
      await pagina.locator('#detalle [data-cerrar]').first().click();
      await pagina.goto(`${url}/panel/#/nayarsound`);
      await pagina.waitForSelector('.ns-cols');
      await pagina.waitForSelector('.gasto-ads .gasto-total');
      const op = esperado.nayarsound.operacion;
      revisar(await pagina.locator('.ns-col').count() === 14 && await pagina.locator('.ns-col.actual').count() === 1, 'NayarSound: eventos por mes (12 atrás, 2 adelante) con el mes actual resaltado');
      revisar(await pagina.locator('.ns-comp').count() === 0 && !/DJs con más eventos/.test(await pagina.locator('#vista').innerText()), 'NayarSound: sin «Mes anterior · este mes · próximo» ni «DJs con más eventos»');
      revisar(await pagina.locator('.ns-dia').count() === 0, 'NayarSound: sin «Próximos 7 días»');
      // Primero se lleva la barra a la vista (ese desplazamiento cierra las etiquetas) y luego se toca.
      await pagina.locator('.ns-col').nth(5).scrollIntoViewIfNeeded();
      await pagina.waitForTimeout(250);
      await pagina.locator('.ns-col').nth(5).focus();
      for (let i = 0; i < 10 && !(await pagina.locator('.tip').isVisible()); i++) await pagina.waitForTimeout(50);
      revisar(await pagina.locator('.tip').isVisible(), 'Gráfica: al tocar una barra aparece su información');
      await pagina.mouse.wheel(0, 400);
      await pagina.waitForTimeout(200);
      revisar(!(await pagina.locator('.tip').isVisible()), 'Gráfica: la información se oculta al deslizar');
      revisar(await pagina.locator('.ns-fila-2 .graf-fila').count() > 0, 'NayarSound: desglose por ciudad y tipo');
      // Barras «Por ciudad» con el color de cada ciudad (DIS-13..16).
      const coloresCiudad = await pagina.$$eval('.ns-fila-2 .tarjeta:first-child .graf-fila', (fs) => fs.map((f) => [f.querySelector('.graf-nombre').textContent.trim(), getComputedStyle(f.querySelector('.graf-relleno')).backgroundColor]));
      const colorEsperado = { Guadalajara: 'rgb(106, 13, 173)', Tepic: 'rgb(30, 94, 255)', 'León': 'rgb(255, 153, 0)', Monterrey: 'rgb(255, 0, 0)' };
      const conocidas = coloresCiudad.filter(([n]) => colorEsperado[n]);
      revisar(conocidas.length > 0 && conocidas.every(([n, c]) => colorEsperado[n] === c), `NayarSound: barras por ciudad con su color (${coloresCiudad.map(([n, c]) => `${n} ${c}`).join(', ')})`);
      revisar(await pagina.locator('[data-pf="ns-operacion"], [data-pf="ns-historico"]').count() === 0, 'NayarSound: sin «Operación mensual» ni «Resultado histórico»');
    }
    {
      await pagina.waitForSelector('#controles-desplegable');
      revisar(!(await pagina.locator('.lista-controles').isVisible()) && /aviso/.test(await pagina.locator('#controles-desplegable summary').innerText()),
        'Avisos de captura: empieza contraído, mostrando cuántos hay');
      await pagina.locator('#controles-desplegable summary').click();
      await pagina.waitForSelector('.lista-controles', { state: 'visible' });
      const avisos = await pagina.locator('.lista-controles').innerText();
      revisar(!/sin DJ|Orden de fechas|hora de inicio/i.test(avisos), 'Avisos de captura: sin «vacío», «fecha desordenada» ni «hora de inicio»');
      const buscar = await pagina.locator('.lista-buscar li').allInnerTexts();
      if (!rutaSnapshot) revisar(buscar.length === 2 && /guadalajara/i.test(buscar[0]) && /mañana/.test(buscar[0]) && /tepic/i.test(buscar[1]) && /en 5 días/.test(buscar[1]),
        `DJ «buscar»: fecha y ciudad, de la más cercana a la más lejana (${buscar.map((b) => b.replace(/\s+/g, ' ')).join(' | ')})`);
    }
    await pagina.waitForSelector('.dia');
    const deuda = esperado.nayarsound.deuda;
    if (deuda?.estado === 'ok') {
      revisar(!(await pagina.locator('#deuda-desplegable .tabla').isVisible()) && /total por cobrar/.test(await pagina.locator('#deuda-desplegable summary').innerText()),
        'Recordatorio de deuda: empieza contraído, mostrando solo el total');
      await pagina.locator('#deuda-desplegable summary').click();
      revisar(await pagina.locator('#deuda-desplegable .tabla').isVisible(), 'Recordatorio de deuda: al tocarlo se despliega la tabla');
      revisar(await pagina.locator('#deuda-desplegable tr.fila-ciudad').count() > 0, 'Recordatorio de deuda: agrupado por ciudad con su total');
      if (capturas) await pagina.locator('#deuda-desplegable').screenshot({ path: `${capturas}/deuda-ciudad.png` });
      const totalDeuda = await texto(pagina, '.tabla tfoot .num');
      revisar(totalDeuda === dinero(deuda.total, 0), `Total de deuda: ${totalDeuda} (esperado ${dinero(deuda.total, 0)})`);
      if (extra?.deuda) revisar(totalDeuda === extra.deuda, `  coincide con la hoja: ${extra.deuda}`);
    }
    if (deuda?.estado === 'ok') {
      await pagina.locator('.tabla tbody tr[data-pendiente]').first().click();
      await pagina.waitForSelector('#detalle[open]');
      const msg = await pagina.locator('.det-mensaje pre').innerText();
      revisar(msg.startsWith('*PAGOS PENDIENTES - ') && msg.includes('TOTAL A ENVIAR'), 'Deuda: mensaje «PAGOS PENDIENTES» listo para copiar');
      await pagina.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await pagina.locator('[data-accion="copiar-mensaje"]').click();
      await pagina.waitForTimeout(150);
      const copiado = await pagina.evaluate(() => navigator.clipboard.readText());
      revisar(copiado === msg, 'Deuda: «Copiar» pone el mensaje completo en el portapapeles');
      await pagina.locator('[data-cerrar]').click();
      // Pago al DJ: se edita en el detalle y se escribe en la columna DJ (L).
      await pagina.locator('.tabla tbody tr[data-pendiente]').first().click();
      await pagina.waitForSelector('#detalle[open]');
      const campo = pagina.locator('input[data-fila-pagodj]').first();
      const filaCampo = await campo.getAttribute('data-fila-pagodj');
      const vista = pagina.locator(`[data-enviar-fila="${filaCampo}"]`);
      if (await vista.count()) {
        const antesVista = await vista.innerText();
        const pagoActual = Number(await campo.inputValue() || 0);
        await campo.fill(String(pagoActual + 100));
        const despues = await vista.innerText();
        const num = (t) => Number(t.replace(/[$,]/g, ''));
        revisar(Math.abs(num(antesVista) - num(despues) - 100) < 0.01, `Vista previa: subir 100 el pago al DJ baja «Enviar» de ${antesVista} a ${despues}`);
      }
      await campo.fill('1234');
      const previo = lecturas.length;
      await pagina.locator('[data-accion="guardar-pagodj"]').first().click();
      await pagina.waitForSelector('.pagodj-estado.ok, .pagodj-estado.mal');
      const pagoDj = lecturas.slice(previo).filter((l) => l.metodo === 'PUT');
      revisar(pagoDj.length === 1 && enPagosDj(pagoDj[0]) && pagoEscrito(pagoDj[0]) === 1234,
        `Pago al DJ: escribe 1234 en PAGOS DJ por llave (${pagoDj.map((e) => `${e.celda}=${JSON.stringify(e.valores)}`).join(', ')})`);
      // Se queda en la ventana, avisa «Guardado» y pasa al siguiente evento.
      await pagina.waitForSelector('.pagodj-estado.ok');
      revisar(await pagina.locator('#detalle[open]').count() === 1 && /Guardado/.test(await pagina.locator('.pagodj-estado.ok').first().innerText()), 'Pago al DJ: guarda sin cerrar la ventana');
      const entradasDj = pagina.locator('#detalle input[data-fila-pagodj]');
      if (await entradasDj.count() > 1) revisar(await entradasDj.nth(1).evaluate((el) => el === document.activeElement), 'Pago al DJ: el cursor pasa al siguiente evento');
      if (!rutaSnapshot) revisar(/\d+ horas?/.test(await pagina.locator('#detalle .det-lista').first().innerText()), 'Deuda: muestra la duración del evento en horas');
      await pagina.locator('#detalle [data-cerrar]').first().click();
      await pagina.waitForSelector('#detalle', { state: 'hidden' });
      await pagina.waitForTimeout(1600);
      await pagina.waitForSelector('.dia');

      {
        // «Pagó por transferencia»: PAGADO = TRANSFERENCIA en PAGOS DJ y el evento queda a favor del DJ en el mensaje.
        await pagina.locator('.tabla tbody tr[data-pendiente]').first().click();
        await pagina.waitForSelector('#detalle[open]');
        const btnT = pagina.locator('#detalle [data-accion="transferencia-dj"]').first();
        const hay = await btnT.count() > 0;
        const antesT = lecturas.length;
        pagina.once('dialog', (d) => d.accept());
        if (hay) await btnT.click();
        for (let i = 0; i < 50 && !lecturas.slice(antesT).some((l) => l.metodo === 'PUT'); i++) await pagina.waitForTimeout(100);
        const escT = lecturas.slice(antesT).filter((l) => l.metodo === 'PUT');
        revisar(hay && escT.length === 1 && enPagosDj(escT[0]) && pagadoEscrito(escT[0]) === 'TRANSFERENCIA',
          `Deuda: «Pagó por transferencia» escribe TRANSFERENCIA en PAGADO de PAGOS DJ (${escT.map((e) => `${e.celda}=${JSON.stringify(e.valores)}`).join(', ')})`);
        await pagina.locator('#detalle [data-accion="quitar-transferencia-dj"]').first().waitFor({ timeout: 5000 }).catch(() => {});
        const msgT = await pagina.locator('#detalle .det-mensaje pre').innerText().catch(() => '');
        revisar(/Pagado por transferencia/.test(msgT) && /Osvaldo le debe a /.test(msgT) && !/A tu favor/.test(msgT) && await pagina.locator('#detalle .chip-transf').count() === 1,
          `Deuda: el evento por transferencia sale «Osvaldo le debe a [DJ]» en el mensaje (${msgT.replace(/\n/g, ' | ')})`);
        const antesQ = lecturas.length;
        pagina.once('dialog', (d) => d.accept());
        await pagina.locator('#detalle [data-accion="quitar-transferencia-dj"]').first().click().catch(() => {});
        for (let i = 0; i < 50 && !lecturas.slice(antesQ).some((l) => l.metodo === 'PUT'); i++) await pagina.waitForTimeout(100);
        const escQ = lecturas.slice(antesQ).filter((l) => l.metodo === 'PUT');
        revisar(escQ.length === 1 && enPagosDj(escQ[0]) && pagadoEscrito(escQ[0]) === 'NO', 'Deuda: «Quitar transferencia» regresa PAGADO a NO');
        await pagina.locator('#detalle [data-accion="transferencia-dj"]').first().waitFor({ timeout: 5000 }).catch(() => {});
        await pagina.locator('#detalle [data-cerrar]').first().click();
        await pagina.waitForSelector('#detalle', { state: 'hidden' });
      }

      {
        // «Marcar pagado» de UN evento: escribe SI y se queda en el detalle del DJ para marcar más.
        const filasDeuda = pagina.locator('.tabla tbody tr[data-pendiente]');
        let hecho = null;
        for (let i = 0; i < await filasDeuda.count() && !hecho; i++) {
          await filasDeuda.nth(i).click();
          await pagina.waitForSelector('#detalle[open]');
          const uno = pagina.locator('#detalle [data-accion="marcar-pagado"][data-fila]');
          if (await uno.count() >= 1) {
            const titulo = await pagina.locator('#detalle h2, #detalle .det-titulo').first().innerText().catch(() => '');
            const antesU = lecturas.length;
            pagina.once('dialog', (d) => d.accept());
            await uno.first().click();
            for (let k = 0; k < 50 && !lecturas.slice(antesU).some((l) => l.metodo === 'PUT'); k++) await pagina.waitForTimeout(100);
            await pagina.waitForTimeout(1200);
            const escU = lecturas.slice(antesU).filter((l) => l.metodo === 'PUT');
            const sigue = await pagina.locator('#detalle[open]').count() === 1;
            const mismo = titulo ? (await pagina.locator('#detalle h2, #detalle .det-titulo').first().innerText().catch(() => '')) === titulo : true;
            hecho = { escU, sigue, mismo };
          }
          if (await pagina.locator('#detalle[open]').count()) { await pagina.locator('#detalle [data-cerrar]').first().click(); await pagina.waitForSelector('#detalle', { state: 'hidden' }); }
        }
        revisar(!!hecho && hecho.escU.length === 1 && enPagosDj(hecho.escU[0]) && pagadoEscrito(hecho.escU[0]) === 'SI' && hecho.sigue && hecho.mismo,
          `Marcar pagado (un evento): escribe SI y se queda en el detalle del mismo DJ (${hecho ? `${hecho.escU.length} escritura, abierto: ${hecho.sigue}` : 'sin DJ con varios eventos'})`);
      }
      // Marcar como pagado: confirma, verifica la fila y escribe SI en PAGO.
      await pagina.locator('.tabla tbody tr[data-pendiente]').first().click();
      await pagina.waitForSelector('#detalle[open]');
      pagina.once('dialog', (d) => d.accept());
      const antes = lecturas.length;
      const txtTodos = await pagina.locator('button.boton-exito[data-accion="marcar-pagado"]').innerText();
      const nTodos = Number(txtTodos.match(/los (\d+) eventos/)?.[1] ?? 1);
      await pagina.locator('button.boton-exito[data-accion="marcar-pagado"]').click();
      await pagina.waitForSelector('#detalle:not([open])', { state: 'hidden' });
      await pagina.waitForSelector('.fila-1, .inicio-rejilla, .dia');
      const primera = { eventos: nTodos };
      for (let i = 0; i < 50 && lecturas.slice(antes).filter((l) => l.metodo === 'PUT').length < primera.eventos; i++) await pagina.waitForTimeout(100);
      await pagina.waitForTimeout(200);
      const escrituras = lecturas.slice(antes).filter((l) => l.metodo === 'PUT');
      revisar(escrituras.length === primera.eventos && escrituras.every((e) => enPagosDj(e) && pagadoEscrito(e) === 'SI'),
        `Marcar pagado: escribe «SI» en PAGADO de PAGOS DJ para ${primera.eventos} evento(s) (${escrituras.map((e) => e.celda).join(', ')})`);
      revisar(lecturas.filter((l) => l.clave !== 'tareas').every((l) => l.metodo === 'GET' || l.metodo === 'PUT') && lecturas.filter((l) => l.metodo === 'PUT' && l.clave !== 'tareas').every((e) => enPagosDj(e) || /^GASTOS!C\d+:H\d+$/.test(e.celda)), 'Solo se escribe en PAGOS DJ (A, B, C) y GASTOS (C:H); nunca en L ni T de AGENDA Y VENTAS');
    }
    const djs = await pagina.locator('.dia').first().locator('.dj').count();
    const primerDia = esperado.nayarsound.agenda.dias[0];
    const esperadosDj = primerDia.ciudades.reduce((s, c) => s + c.djs.length, 0) + (primerDia.eventosSinDj ?? 0);
    revisar(djs === esperadosDj, `DJs del primer día en pantalla: ${djs} (esperado ${esperadosDj})`);
    {
      // Agenda: fechas en orden y, en cada ciudad, DJs de la hora más temprana a la más tarde.
      const ordenAg = await pagina.$$eval('.dia', (ds) => {
        const min = (t) => { const m = String(t).trim().toLowerCase().match(/^(\d{1,2}):(\d{2})\s*([ap])?/); if (!m) return Infinity; let h = +m[1]; if (m[3] === 'p' && h < 12) h += 12; if (m[3] === 'a' && h === 12) h = 0; return h * 60 + +m[2]; };
        return ds.map((d) => ({ fecha: d.querySelector('h3')?.textContent, grupos: [...d.querySelectorAll('.djs')].map((g) => [...g.querySelectorAll('.dj')].map((b) => { const hs = (b.querySelector('.dj-hora')?.textContent ?? '').split(' · ').map((h) => min(h.split(' a ')[0])); return Math.min(...hs); })) }));
      });
      const gruposOk = ordenAg.every((d) => d.grupos.every((g) => g.every((t, i) => i === 0 || g[i - 1] <= t)));
      revisar(ordenAg.length > 0 && gruposOk, `Agenda: DJs de cada ciudad de menor a mayor hora de inicio (${ordenAg.map((d) => d.grupos.map((g) => g.join('<')).join(' | ')).join(' ; ')})`);
      // DJ «BUSCAR» en la agenda: tarjeta roja de alerta «Necesitas DJ».
      const r = await pagina.$$eval('.dia .dj', (bs) => bs.filter((b) => b.querySelector('b')?.textContent.trim().toUpperCase() === 'BUSCAR')
        .map((b) => ({ roja: b.classList.contains('dj-buscar'), texto: b.innerText, hecho: b.classList.contains('realizado') })));
      const pendientesB = r.filter((x) => !x.hecho);
      revisar(pendientesB.length > 0 && pendientesB.every((x) => x.roja && /Necesitas DJ/.test(x.texto)), `Agenda: DJ «BUSCAR» sale en rojo como alerta (${pendientesB.filter((x) => x.roja).length} de ${pendientesB.length})`);
    }

    if (!rutaSnapshot) {
      await pagina.goto(`${url}/panel/#/inicio`);
      await pagina.waitForSelector('.bloque-finanzas');
      const diario = await pagina.locator('.bloque-finanzas .fin-diario').allInnerTexts();
      revisar(diario.length === 3 && diario.every((x) => /^-?\$[\d,]+ al día$/.test(x.trim())), `Finanzas: equivalente por día debajo de cada cifra (${diario.join(' | ')})`);
    }
    // Préstamos
    await pagina.goto(`${url}/panel/#/prestamos`);
    {
      // Cobro de préstamo: el detalle trae el mensaje para el cliente.
      await pagina.goto(`${url}/panel/#/inicio`);
      await pagina.locator('[data-pendiente^="COBRAR|"]').first().click();
      await pagina.waitForSelector('#detalle[open]');
      const msgCobro = await pagina.locator('#detalle .det-mensaje pre').innerText().catch(() => '');
      revisar(/^\*RECORDATORIO DE PAGO - /.test(msgCobro) && /Monto a pagar: \*\$/.test(msgCobro) && await pagina.locator('#detalle [data-accion="copiar-mensaje"]').count() === 1,
        'Préstamos: el cobro trae un mensaje para copiar al cliente');
      revisar(!/lista de DJs/.test(await pagina.locator('#detalle').innerText()), 'Préstamos: sin aviso de teléfono de DJs en un cobro');
      await pagina.locator('#detalle [data-cerrar]').first().click();
      if (!rutaSnapshot) {
        {
          // Pago a inversor desde su pendiente: cantidad pagada → comprobante para copiar.
          await pagina.locator('[data-pendiente^="PAGAR|INVERSOR DEMO DOS"]').first().click();
          await pagina.waitForSelector('#detalle[open] .det-pago-int');
          await pagina.locator('#detalle .det-pago-int input[data-pago-int]').fill('50');
          const comp = await pagina.locator('#detalle .det-pago-int [data-renov] pre').innerText();
          revisar(/PAGO DE INTERESES/.test(comp) && /Pagado:\* 50 USDT$/m.test(comp) && !/MXN/.test(comp) && /Interés del mes cubierto/.test(comp),
            `Préstamos: en el pago a un inversor se escribe la cantidad y sale el resumen (${comp.replace(/\n/g, ' | ')})`);
          await pagina.locator('#detalle .det-pago-int input[data-pago-int]').fill('30');
          revisar(/Interés pendiente:\* 20 USDT/.test(await pagina.locator('#detalle .det-pago-int [data-renov] pre').innerText()), 'Préstamos: si paga de menos, dice cuánto queda pendiente');
          // 350 USDT: 50 al interés y 300 a capital → nuevo capital 1,700 USDT; interés 2.5% = 42.5 USDT.
          await pagina.locator('#detalle .det-pago-int input[data-pago-int]').fill('350');
          const cap = await pagina.locator('#detalle .det-pago-int [data-renov] pre').innerText();
          revisar(/Abono a capital:\* 300 USDT/.test(cap) && /Nuevo capital:\* 1,700 USDT$/m.test(cap) && !/MXN/.test(cap) && /Nuevo interés mensual \(2\.5%\):\* 42\.5 USDT/.test(cap),
            `Préstamos: si paga de más, abona primero a interés y luego a capital (${cap.replace(/\n/g, ' | ')})`);
          await pagina.locator('#detalle [data-cerrar]').first().click();
        }
        // «No ha pagado interés» en Inicio: plegable, cerrado por defecto; al abrirlo, cada crédito con su casilla y su resumen.
        const caja = pagina.locator('.int-inicio');
        await caja.waitFor();
        revisar(await caja.evaluate((d) => d.tagName === 'DETAILS' && !d.open) && /No ha pagado interés/.test(await caja.locator('summary').innerText())
          && !(await caja.locator('.int-lista').isVisible()), 'Préstamos: «No ha pagado interés» es plegable y empieza cerrado (con personas y total a la vista)');
        await caja.locator('summary').click();
        await caja.locator('.int-lista').waitFor({ state: 'visible' });
        const txtInt = await caja.innerText();
        revisar(/CLIENTE DEMO DOS/.test(txtInt) && /op\. 2/.test(txtInt) && /\$1,500/.test(txtInt) && await caja.locator('input[data-pago-int]').count() >= 1,
          'Préstamos: «No ha pagado interés» se ve en Inicio con cada crédito, su OP y su casilla de pago');
        revisar(/RENOVACIÓN DE PRÉSTAMO/.test(await caja.locator('[data-renov="2"] pre').innerText()) && await caja.locator('input[data-pago-int="2"]').inputValue() === '1000',
          'Préstamos: el resumen ya se ve, con el pago del mes como cantidad sugerida');
        revisar(/6 días de atraso/.test(txtInt), 'Préstamos: muestra los días de atraso (día 7 − día 1 = 6)');
        // Confirmar pago: se anota en el registro de intereses (U:W) de REGISTRO PRESTAMOS.
        if (capturas) await caja.screenshot({ path: `${capturas}/pago-interes.png` });
        await caja.locator('input[data-pago-int="2"]').fill('1500');
        {
          // Resumen de renovación con la fórmula de la hoja: 20,000 al 5% → total 21,000 − 1,500 = 19,500; interés 975; a pagar 20,475.
          const renov = await caja.locator('[data-renov="2"] pre').innerText();
          revisar(/RENOVACIÓN DE PRÉSTAMO/.test(renov) && /Total a pagar:\* \$21,000/.test(renov) && /Nuevo préstamo:\* \$19,500/.test(renov) && /Interés \(5%\):\* \$975/.test(renov) && /A pagar:\* \$20,475/.test(renov)
            // Inicio 1-ene y hoy 7-nov: se está pagando el último mes (1-oct a 1-nov), no el primero.
            && /Periodo anterior:\* 01-oct a 01-nov/.test(renov) && /Nuevo periodo:\* 01-nov a 01-dic/.test(renov),
            `Préstamos: al escribir lo abonado sale el resumen de renovación (${renov.replace(/\n/g, ' | ')})`);
          const ancho = await pagina.evaluate(() => { const d = document.querySelector('.int-inicio'); return d.scrollWidth - d.clientWidth; });
          revisar(ancho <= 1, `Préstamos: las tarjetas de interés no se cortan a lo ancho (${ancho}px)`);
        }
        const antesPago = lecturas.length;
        pagina.once('dialog', (dlg) => dlg.accept());
        await caja.locator('[data-accion="confirmar-pago-int"][data-op="2"]').click();
        for (let i = 0; i < 40 && !lecturas.slice(antesPago).some((l) => l.metodo === 'PUT'); i++) await pagina.waitForTimeout(100);
        const pagoInt = lecturas.slice(antesPago).filter((l) => l.metodo === 'PUT');
        // Fecha = vencimiento del mes que paga (inicio 1-ene, hoy 7-nov → 1-nov), no el día en que se anota.
        revisar(pagoInt.length === 1 && /^'REGISTRO PRESTAMOS'!U\d+:W\d+$/.test(pagoInt[0].celda) && pagoInt[0].valor === '2026-11-01',
          `Confirmar pago: anota fecha, OP y cantidad en REGISTRO PRESTAMOS (${pagoInt.map((e) => e.celda).join(', ')})`);
        for (let i = 0; i < 50 && !/Renovación de préstamo/.test(await pagina.locator('#detalle[open]').innerText().catch(() => '')); i++) await pagina.waitForTimeout(100);
        revisar(/Nuevo préstamo:\* \$19,500/.test(await pagina.locator('#detalle[open]').innerText().catch(() => '')), 'Préstamos: al confirmar el pago queda el resumen de renovación para copiar');
        {
          // «Marcar préstamo como liquidado»: escribe J (DIA FINAL) y K = LIQUIDADO de la fila de la op.; «Deshacer» vuelve a =TODAY() y ACTIVO.
          const btnLiq = pagina.locator('#detalle [data-accion="liquidar-prestamo"][data-op="2"]');
          const hayBoton = await btnLiq.count() === 1;
          const antesLiq = lecturas.length;
          pagina.once('dialog', (dlg) => dlg.accept());
          await btnLiq.click();
          for (let i = 0; i < 40 && !lecturas.slice(antesLiq).some((l) => l.metodo === 'PUT'); i++) await pagina.waitForTimeout(100);
          const liq = lecturas.slice(antesLiq).filter((l) => l.metodo === 'PUT');
          revisar(hayBoton && liq.length === 1 && liq[0].celda === "'REGISTRO PRESTAMOS'!J10:K10" && /^\d{4}-\d{2}-\d{2}$/.test(liq[0].valores[0][0]) && liq[0].valores[0][1] === 'LIQUIDADO',
            `Préstamos: «Marcar préstamo como liquidado» escribe DIA FINAL y LIQUIDADO en la fila de la op. (${liq.map((l) => `${l.celda}=${JSON.stringify(l.valores)}`).join(', ')})`);
          const btnDes = pagina.locator('#detalle [data-accion="desliquidar-prestamo"][data-op="2"]');
          await btnDes.waitFor({ timeout: 4000 }).catch(() => {});
          const antesDes = lecturas.length;
          pagina.once('dialog', (dlg) => dlg.accept());
          await btnDes.click();
          for (let i = 0; i < 40 && !lecturas.slice(antesDes).some((l) => l.metodo === 'PUT'); i++) await pagina.waitForTimeout(100);
          const des = lecturas.slice(antesDes).filter((l) => l.metodo === 'PUT');
          revisar(des.length === 1 && des[0].celda === "'REGISTRO PRESTAMOS'!J10:K10" && des[0].valores[0][0] === '=TODAY()' && des[0].valores[0][1] === 'ACTIVO',
            `Préstamos: «Deshacer» devuelve la op. a ACTIVO con DIA FINAL =TODAY() (${des.map((l) => `${l.celda}=${JSON.stringify(l.valores)}`).join(', ')})`);
        }
        if (await pagina.locator('#detalle[open]').count()) await pagina.locator('#detalle [data-cerrar]').first().click();
        {
          // Renovación: CLIENTE DEMO UNO (50,000 al 5%, pago del mes 2,500) paga 3,000 → 2,500 de interés y 500 a capital.
          await pagina.goto(`${url}/panel/#/inicio`);
          await pagina.locator('[data-pendiente^="COBRAR|CLIENTE DEMO UNO"]').first().click();
          await pagina.waitForSelector('#detalle[open] .det-pago-int');
          await pagina.locator('#detalle .det-pago-int input[data-pago-int]').fill('3000');
          const antes = lecturas.length;
          let textoConfirm = '';
          pagina.once('dialog', (dlg) => { textoConfirm = dlg.message(); dlg.accept(); });
          await pagina.locator('#detalle [data-accion="confirmar-pago-int"]').first().click();
          for (let i = 0; i < 60 && lecturas.slice(antes).filter((l) => l.metodo === 'PUT').length < 4; i++) await pagina.waitForTimeout(100);
          const puts = lecturas.slice(antes).filter((l) => l.metodo === 'PUT');
          const de = (re) => puts.find((l) => re.test(l.celda));
          const pago = de(/!U\d+:W\d+$/); const nueva = de(/!B12:K12$/); const formulas = de(/!M12:R12$/); const vieja = de(/!J9:K9$/);
          revisar(/Renovar el préstamo/.test(textoConfirm) && pago?.valores[0][1] === 1 && pago?.valores[0][2] === 2500
            && nueva?.valores[0][2] === 'CLIENTE DEMO UNO' && nueva?.valores[0][4] === 49500 && nueva?.valores[0][6] === 0.05 && nueva?.valores[0][8] === '=TODAY()' && nueva?.valores[0][9] === 'ACTIVO'
            && /\$F12\*.*\$H12$/.test(formulas?.valores[0][0] ?? '') && vieja?.valores[0][1] === 'LIQUIDADO' && /^\d{4}-\d{2}-\d{2}$/.test(vieja?.valores[0][0] ?? ''),
            `Renovación: interés al registro, op. nueva por el saldo y op. vieja LIQUIDADO (${puts.map((l) => `${l.celda}=${JSON.stringify(l.valores)}`).join(' · ')})`);
          for (let i = 0; i < 40 && lecturas.slice(antes).filter((l) => l.clave === 'formato').length < 3; i++) await pagina.waitForTimeout(100);
          const fmtReq = lecturas.slice(antes).filter((l) => l.clave === 'formato').flatMap((l) => l.valor ?? []);
          const copia = fmtReq.find((r) => r.copyPaste)?.copyPaste;
          revisar(copia?.pasteType === 'PASTE_FORMAT' && copia.source.startRowIndex === 10 && copia.destination.startRowIndex === 11 && copia.destination.endColumnIndex === 19
            && fmtReq.some((r) => r.repeatCell?.range.startColumnIndex === 20) && fmtReq.some((r) => r.repeatCell?.range.startColumnIndex === 9),
            `Renovación: copia el formato de la fila de arriba (A:S) a la op. nueva y da formato a las fechas (${fmtReq.length} pasos)`);
          for (let i = 0; i < 50 && !/Nuevo préstamo:\* \$49,500/.test(await pagina.locator('#detalle[open]').innerText().catch(() => '')); i++) await pagina.waitForTimeout(100);
          revisar(/Nuevo préstamo:\* \$49,500/.test(await pagina.locator('#detalle[open]').innerText().catch(() => '')), 'Renovación: queda el resumen para el cliente con el préstamo nuevo');
          const antesDes = lecturas.length;
          pagina.once('dialog', (dlg) => dlg.accept());
          await pagina.locator('#detalle [data-accion="deshacer-renovacion"]').click();
          for (let i = 0; i < 60 && lecturas.slice(antesDes).filter((l) => l.metodo === 'PUT').length < 3; i++) await pagina.waitForTimeout(100);
          const des = lecturas.slice(antesDes).filter((l) => l.metodo === 'PUT');
          revisar(des.some((l) => /!B12:R12$/.test(l.celda) && l.valores[0].every((v) => v === '')) && des.some((l) => /!U\d+:W\d+$/.test(l.celda) && l.valores[0].every((v) => v === ''))
            && des.some((l) => /!J9:K9$/.test(l.celda) && l.valores[0][0] === '=TODAY()' && l.valores[0][1] === 'ACTIVO'),
            `Renovación: «Deshacer» borra la op. nueva y el pago y regresa la vieja a ACTIVO (${des.map((l) => l.celda).join(', ')})`);
          if (await pagina.locator('#detalle[open]').count()) await pagina.locator('#detalle [data-cerrar]').first().click();
        }
      }
      await pagina.goto(`${url}/panel/#/prestamos`);
    }
    await pagina.waitForSelector('[data-pf="flujo"]');
    revisar(await pagina.locator('[data-pf="movimientos"]').count() === 0, 'Préstamos: sin la sección «Próximos movimientos»');
    revisar((await pagina.locator('.pf-tabs .pf-tab').allInnerTexts()).join() === 'Resumen,Agenda,Institucionales,Inversores,Historial', 'Panel financiero: pestañas Resumen, Agenda, Institucionales, Inversores, Historial');
    {
      await pagina.locator('.pf-tab', { hasText: 'Agenda' }).click();
      await pagina.waitForSelector('.ag-resumen');
      const ag = await pagina.locator('.pf').innerText();
      revisar(await pagina.locator('.ag-item.cobrar').count() > 0 && await pagina.locator('.ag-item.pagar').count() > 0 && /Entra en 30 días/.test(ag) && await pagina.locator('.ag-semana').count() >= 3,
        `Agenda: cobros y pagos de 30 días por semana (${await pagina.locator('.ag-item').count()} movimientos)`);
      {
        const sem = pagina.locator('details.ag-semana').nth(1);
        const cerrada = await sem.getAttribute('open') === null && await pagina.locator('details.ag-semana').first().getAttribute('open') !== null;
        await sem.locator('summary').click();
        revisar(cerrada && await sem.getAttribute('open') !== null, 'Agenda: cada semana se abre y se cierra con un clic (la primera abierta)');
      }
      if (capturas) await pagina.screenshot({ path: `${capturas}/agenda.png`, fullPage: true });
      await pagina.locator('.pf-tab', { hasText: 'Resumen' }).click();
    }
    revisar(await pagina.locator('.pf details.pf-sec').count() > 0 && await pagina.locator('.pf details.pf-sec[open]').count() === 0, 'Panel financiero: todas las secciones empiezan contraídas');
    if (!rutaSnapshot) {
      const kpis = await pagina.locator('.pf-kpi .pf-kpi-valor .solo-escritorio').allInnerTexts();
      revisar(JSON.stringify(kpis) === JSON.stringify(['$500,000.00', '$300,000.00', '$200,000.00', '$3,000.00']), `Panel financiero: capital prestado, propio, inversores y pago mensual (${kpis.join(' · ')})`);
      const interesTxt = await texto(pagina, '.pf-kpi .pf-kpi-interes');
      const nums = [...interesTxt.matchAll(/\$([\d,]+)/g)].map((x) => Number(x[1].replace(/,/g, '')));
      revisar(/De interés/.test(interesTxt) && nums.length === 3 && Math.abs(nums[0] - nums[1] - nums[2]) <= 1, `Panel financiero: «Pago mensual a inversores» dice cuánto es de interés (${interesTxt})`);
      const colores = await pagina.locator('[data-pf="rendimiento"], [data-pf="pendientes"]').evaluateAll((els) => els.map((e) => [...e.classList].find((c) => c.startsWith('pf-c-'))));
      revisar(colores.join() === 'pf-c-ambar,pf-c-rojo', `Panel financiero: grupos por color como la hoja (${colores.join(', ')})`);
      await pagina.locator('[data-pf="flujo"] > summary').click();
      const flujo = await pagina.locator('.pf-tabla-flujo').innerText();
      revisar(/-\$3,500/.test(flujo) && /\$9,000/.test(flujo) && /\$12,000/.test(flujo), 'Panel financiero: flujo de efectivo este mes y próximo');
      revisar(/Resultado 2026/.test(await pagina.locator('[data-pf="resultado"]').innerText()) && /\$2,500\.00/.test(await pagina.locator('[data-pf="resultado"] > summary').innerText()), 'Panel financiero: resultado del año');
      for (let i = 0; i < 30 && !(await pagina.evaluate(() => (JSON.parse(localStorage.getItem('panel.preferencias.v1') ?? '{}').pfAbiertos ?? []).includes('flujo'))); i++) await pagina.waitForTimeout(100);
      await pagina.reload();
      await pagina.waitForSelector('[data-pf="flujo"]');
      for (let i = 0; i < 30 && !(await pagina.locator('[data-pf="flujo"][open]').count()); i++) await pagina.waitForTimeout(100);
      { const abiertos = await pagina.locator('details[data-pf][open]').evaluateAll((els) => els.map((e) => e.dataset.pf)); const hayCap = await pagina.locator('[data-pf="capital"]').count(); revisar(abiertos.includes('flujo') && hayCap === 0, `Panel financiero: recuerda las secciones abiertas (abiertas: ${abiertos.join(', ')}; capital: ${hayCap}; ruta: ${await pagina.evaluate(() => location.hash)})`); }
      await pagina.locator('.pf-tab', { hasText: 'Institucionales' }).click();
      {
        const tasas = await pagina.locator('.pf-tasa').allInnerTexts();
        const valores = tasas.map((t) => Number(t.replace(/[^\d.]/g, '')));
        const primero = await pagina.locator('.pf-tasa-primero').count();
        revisar(valores.length >= 2 && valores.every((v, i) => i === 0 || valores[i - 1] >= v) && primero === 1 && /Liquida este primero/.test(await pagina.locator('.pf').innerText()),
          `Institucionales: cada crédito con su % anual, de mayor a menor, y «Liquida este primero» en el de arriba (${tasas.join(' · ')})`);
      }
      // Préstamo SINDICATO: abierto por defecto, con su avance y el registro de abonos.
      const sec = pagina.locator('[data-pf="sindicato"]');
      revisar(await sec.getAttribute('open') !== null && /Por pagar \$[\d,]+ de \$[\d,]+ · interés pagado \$0/.test(await sec.locator('summary').innerText()), 'SINDICATO: sección con capital pendiente e interés pagado');
      revisar(await sec.locator('.sd-cal-fila').count() === 48 && /Pago quincenal/.test(await sec.innerText()), 'SINDICATO: calendario de 48 pagos quincenales');
      {
        const ml = pagina.locator('[data-pf="mercadolibre"]');
        const txt = await ml.innerText();
        revisar(/Por pagar \$16,841 de \$22,454 · interés pagado \$1,114/.test(await ml.locator('summary').innerText()) && /3 de 12 pagos/.test(txt) && /Pago 4 de 12/.test(txt) && /4 ene 2027/.test(txt) && /CAT 46\.78%/.test(txt),
          'MERCADOLIBRE: sección con 3 de 12 pagos, siguiente pago 4 ene 2027 y CAT');
        if (capturas) await ml.screenshot({ path: `${capturas}/mercadolibre.png` });
      }
      {
        const bb = pagina.locator('[data-pf="bbva"]');
        const txt = await bb.innerText();
        revisar(/Por pagar \$[\d,]+ de \$[\d,]+ \(estimado\)/.test(await bb.locator('summary').innerText()) && /Pago 1 de 48/.test(txt) && /\$3,224/.test(txt) && /estimado/.test(txt) && /48 quincenas/.test(txt) && /35\.16%|35%/.test(txt) && /1 nov 2028/.test(txt) && !/NaN/.test(txt),
          'BBVA: capital pendiente, 48 pagos quincenales estimados con su tasa, y vencimiento');
        if (capturas) await bb.screenshot({ path: `${capturas}/bbva.png` });
      }
      {
        // Crédito nuevo: basta su fila en CREDITOS para que aparezca y cuente.
        const nuevo = pagina.locator('[data-pf="coppel"]');
        revisar(await nuevo.count() === 1 && /Préstamo COPPEL/.test(await nuevo.locator('summary').innerText()) && /Por pagar \$[\d,]+ de \$[\d,]+/.test(await nuevo.locator('summary').innerText()),
          'Préstamos: un crédito nuevo en CREDITOS aparece solo con su capital pendiente');
        revisar(/Préstamo MERCADO PAGO/.test(await pagina.locator('[data-pf="mercadolibre"] summary').innerText()), 'Préstamos: el nombre sale de la pestaña CREDITOS');
      }
      {
        // Recargar la página deja la misma pestaña de Préstamos.
        await pagina.locator('.pf-tab', { hasText: 'Inversores' }).click();
        await pagina.reload();
        await pagina.waitForSelector('.pf-tab.activo');
        revisar((await pagina.locator('.pf-tab.activo').innerText()).trim() === 'Inversores', 'Recargar: se queda en la misma pestaña (Inversores)');
        await pagina.locator('.pf-tab', { hasText: 'Institucionales' }).click();
        await pagina.waitForSelector('[data-accion="nuevo-credito"]');
      }
      {
        // Agregar crédito desde el panel: crea su pestaña y su fila en CREDITOS.
        const btn = pagina.locator('[data-accion="nuevo-credito"]');
        if (capturas) { await btn.scrollIntoViewIfNeeded(); await pagina.screenshot({ path: `${capturas}/boton-credito.png` }); }
        const bb0 = await btn.boundingBox(); const sec0 = await pagina.locator('[data-pf="sindicato"]').boundingBox();
        revisar(bb0 && sec0 && bb0.y < sec0.y && bb0.x + bb0.width > sec0.x + sec0.width - 40, 'Agregar crédito: botón arriba del SINDICATO, a la derecha');
        await btn.click();
        await pagina.waitForSelector('#detalle[open] form[data-form="credito"]');
        const f = pagina.locator('#detalle form[data-form="credito"]');
        if (capturas) { await pagina.screenshot({ path: `${capturas}/nuevo-credito.png` }); }
        await f.locator('input[name="nombre"]').fill('Nu');
        await f.locator('input[name="monto"]').fill('20000');
        await f.locator('input[name="meses"]').fill('10');
        await f.locator('input[name="pago"]').fill('2500');
        pagina.once('dialog', (dlg) => dlg.accept());
        await f.locator('button[type="submit"]').click();
        await pagina.waitForSelector('[data-pf="nu"]', { timeout: 10000 }).catch(() => {});
        const h = lecturas.hojasTodo;
        const fila = (h.CREDITOS ?? []).find((x) => x?.[0] === 'Nu');
        revisar(!!h.NU && fila?.[1] === 'NU' && h.NU.some((x) => x?.[0] === 'MONTO' && x?.[1] === 20000) && h.NU.some((x) => x?.[0] === 'TOTAL A PAGAR' && x?.[1] === 25000) && String(h.NU[1]?.[18] ?? '').startsWith('=LET('),
          'Agregar crédito: crea la pestaña NU con datos y fórmulas, y su fila en CREDITOS');
        revisar(await pagina.locator('[data-pf="nu"]').count() === 1 && /Por pagar \$25,000 de \$25,000/.test(await pagina.locator('[data-pf="nu"] summary').innerText()),
          'Agregar crédito: aparece en el panel con su capital');
      }
      await sec.locator('input[name="monto"]').fill('10310');
      await sec.locator('input[name="nota"]').fill('=PRUEBA transferencia');
      pagina.once('dialog', (dlg) => dlg.accept());
      await sec.locator('form[data-form="abono"] button[type="submit"]').click();
      for (let i = 0; i < 40 && !lecturas.sindicato.some((f) => f[4] === 10310); i++) await pagina.waitForTimeout(100);
      const filaAbono = lecturas.sindicato.find((f) => f[4] === 10310);
      revisar(!!filaAbono && typeof filaAbono[3] === 'number' && filaAbono[5] === '=PRUEBA transferencia', 'SINDICATO: el abono se guarda en la hoja (fecha, monto y nota como texto)');
      await pagina.waitForFunction(() => /interés pagado \$1,614/.test(document.querySelector('[data-pf="sindicato"] summary')?.innerText ?? ''));
      revisar(/interés pagado \$1,614/.test(await pagina.locator('[data-pf="sindicato"] summary').innerText()), 'SINDICATO: el abono se reparte en capital e interés');
      {
        // «Resta por pagar» = total a pagar − pagado, con su desglose y los pagos que faltan.
        const valor = async (etq) => Number((await pagina.locator('[data-pf="sindicato"] .pf-dato', { hasText: etq }).first().locator('b').evaluate((b) => b.firstChild.textContent)).replace(/[^\d.]/g, ''));
        const total = await valor('Total a pagar');
        const pagado = await valor('Pagado');
        const resta = await valor('Resta por pagar');
        const texto = await pagina.locator('[data-pf="sindicato"] .pf-resta').innerText();
        revisar(Math.abs(total - pagado - resta) < 0.02 && /capital .* \+ interés .*faltan \d+ de \d+ pagos/.test(texto), `Créditos: «Resta por pagar» = total − pagado (${resta})`);
      }
      pagina.once('dialog', (dlg) => dlg.accept());
      await pagina.locator('[data-pf="sindicato"] [data-accion="borrar-abono"]').first().click();
      await pagina.waitForFunction(() => /interés pagado \$0/.test(document.querySelector('[data-pf="sindicato"] summary')?.innerText ?? ''));
      revisar(!lecturas.sindicato.some((f) => f[4] === 10310), 'SINDICATO: borrar abono lo quita de la hoja');
      {
        // Pago de crédito en Pendientes: «Marcar como pagado» lo anota como abono y «Deshacer» lo quita.
        await pagina.goto(`${url}/panel/#/inicio`);
        await pagina.waitForSelector('.bloque-alertas');
        const fila = pagina.locator('.bloque-alertas [data-pendiente]', { hasText: 'Pago de crédito' }).first();
        await fila.click();
        const caja = pagina.locator('#detalle [data-pago-credito]');
        await caja.waitFor({ timeout: 5000 });
        const pest = (await pagina.locator('#detalle').innerText()).match(/pestaña (\w+)/)?.[1];
        const abonosDe = () => (lecturas.hojasTodo[pest] ?? []).filter((f) => typeof f?.[4] === 'number').length;
        const antes = abonosDe();
        pagina.once('dialog', (dlg) => dlg.accept());
        await caja.locator('[data-accion="pagar-credito"]').click();
        await pagina.waitForSelector('#detalle [data-accion="despagar-credito"]', { timeout: 5000 }).catch(() => {});
        revisar(abonosDe() === antes + 1 && /Pagado/.test(await caja.innerText()) && await pagina.locator('#detalle').evaluate((d) => d.open),
          `Pago de crédito: «Marcar como pagado» anota el abono en ${pest} y la ventana lo muestra pagado`);
        pagina.once('dialog', (dlg) => dlg.accept());
        await pagina.locator('#detalle [data-accion="despagar-credito"]').click();
        await pagina.waitForSelector('#detalle [data-accion="pagar-credito"]', { timeout: 5000 }).catch(() => {});
        revisar(abonosDe() === antes, 'Pago de crédito: «Deshacer» borra ese abono de la hoja');
        await pagina.locator('#detalle [data-cerrar]').click();
        await pagina.goto(`${url}/panel/#/prestamos`); await pagina.waitForSelector(".pf-tab");
      }
      await pagina.locator('.pf-tab', { hasText: 'Resumen' }).click();
      if (await pagina.locator('[data-pf="activos"]').getAttribute('open') === null) await pagina.locator('[data-pf="activos"] > summary').click();
      await pagina.locator('[data-pf="activos"] .pf-ver').click();
      await pagina.locator('[data-pf="t-prestamos"] > summary').click();
      revisar(await pagina.locator('.pf-tab.activo').innerText() === 'Agenda' && /100%/.test(await pagina.locator('[data-pf="t-prestamos"] tfoot').innerText()), 'Panel financiero: «Ver los…» abre la Agenda con los préstamos activos y totales');
      await pagina.locator('.pf-tab', { hasText: 'Inversores' }).click();
      const secInv = await pagina.locator('.pf details.pf-sec').evaluateAll((els) => els.map((e) => e.dataset.pf));
      revisar(secInv.length === 4 && secInv.every((x) => /^inv-\d+$/.test(x)), `Inversores: un desplegable por inversión (${secInv.join(', ')})`);
      const filasInv = await pagina.locator('details.pf-invsec > summary').allInnerTexts();
      revisar(filasInv.length === 4 && filasInv.every((t) => /Pagado|Pendiente|Atrasado|Sin pago este mes|Sin interés/.test(t)), 'Inversores: cada inversión muestra el estado del pago del mes');
      {
        // De mayor a menor tasa: TRES 4%, UNO 3%, DOS 2.5%, CUATRO 0%.
        const orden = filasInv.map((t) => (t.match(/INVERSOR DEMO (\w+)/) ?? [])[1]).join(',');
        revisar(orden === 'TRES,UNO,DOS,CUATRO' && /4%/.test(filasInv[0]), `Inversores: ordenados de mayor a menor % de interés (${orden})`);
      }
      const alerta = await pagina.locator('details.pf-invsec.con-alerta').allInnerTexts();
      await pagina.locator('details.pf-invsec.con-alerta > summary').first().click();
      const abierta = await pagina.locator('details.pf-invsec.con-alerta').first().innerText();
      revisar(alerta.length === 1 && /INVERSOR DEMO UNO/.test(alerta[0]) && /faltan 10 días/.test(abierta) && /Tasa/.test(abierta) && /Pagos registrados/i.test(abierta), 'Inversores: al abrir se ven sus datos y la alerta de liquidación');
      {
        const ir = pagina.locator('details.pf-invsec.con-alerta').first().locator('a.pf-ir-fila');
        const href = (await ir.count()) ? await ir.getAttribute('href') : '';
        const fila = (await ir.count()) ? (await ir.innerText()).match(/fila (\d+)/)?.[1] : null;
        revisar(!!fila && href.includes('#gid=') && href.includes(`range=A${fila}%3AAA${fila}`) && await ir.getAttribute('target') === '_blank',
          `Inversores: botón directo a su fila en Sheets (${href.slice(-30)})`);
      }
      revisar(/USDT/.test(filasInv.join(' ')) && /MXN/.test(filasInv.join(' ')), 'Inversores: importe con moneda (MXN o USDT)');
      if (capturas) await pagina.screenshot({ path: `${capturas}/inversores.png`, fullPage: true });
      // ST
      await pagina.goto(`${url}/panel/#/st`);
      await pagina.waitForSelector('.pf-kpis');
      const kst = await pagina.locator('.pf-kpi .pf-kpi-valor .solo-escritorio').allInnerTexts();
      revisar(JSON.stringify(kst) === JSON.stringify(['$200,000.00', '$71,000.00', '$38,000.00', '$5,000.00']), `ST: ventas, utilidad, ganancia personal y caja (${kst.join(' · ')})`);
      const secST = await pagina.locator('.pf details.pf-sec').evaluateAll((els) => els.map((e) => e.dataset.pf));
      revisar(secST.includes('st-cobrar') && secST.includes('st-negocio') && secST.includes('st-stock') && await pagina.locator('.pf details.pf-sec[open]').count() === 0, `ST: secciones desplegables (${secST.join(', ')})`);
      revisar(/1 venta/.test(await pagina.locator('[data-pf="st-cobrar"] > summary').innerText()), 'ST: ventas sin liquidar');
      revisar(/sin stock en Guadalajara/.test(await pagina.locator('[data-pf="st-stock"] > summary').innerText()), 'ST: avisa sin stock por ciudad');
      await pagina.goto(`${url}/panel/#/prestamos`);
      await pagina.waitForSelector('.pf-tabs');
      await pagina.locator('.pf-tab', { hasText: 'Historial' }).click();
      await pagina.locator('[data-pf="h-flujo"] > summary').click();
      revisar(await pagina.locator('.df-cols .df-col').count() === 3, 'Panel financiero: historial con flujo mensual');
      await pagina.locator('.pf-tab', { hasText: 'Resumen' }).click();
    }

    // Finanzas: mes actual y otro mes
    await pagina.goto(`${url}/panel/#/finanzas`);
    await pagina.waitForSelector('#sel-mes');
    const seleccion = await pagina.locator('#sel-mes option:checked').innerText();
    revisar(/actual/.test(seleccion), `Mes seleccionado por defecto: ${seleccion}`);
    const otro = extra?.otroMes ?? esperado.finanzas.meses[0]?.etiqueta;
    const indice = esperado.finanzas.meses.findIndex((x) => x.etiqueta === otro);
    if (indice >= 0) {
      await pagina.selectOption('#sel-mes', String(indice));
      const cifras = await pagina.locator('.rejilla-tiles .cifra').allInnerTexts();
      const x = esperado.finanzas.meses[indice];
      const esp = [x.ganancia, x.gastos, x.sobrante].map((c) => dinero(c.valor));
      revisar(JSON.stringify(cifras) === JSON.stringify(esp), `${otro}: ${cifras.join(' · ')} (esperado ${esp.join(' · ')})`);
      if (extra?.otroMesCifras) revisar(JSON.stringify(cifras) === JSON.stringify(extra.otroMesCifras), `  coincide con la hoja: ${extra.otroMesCifras.join(' · ')}`);
      if (x.gastosCuadran) revisar(await pagina.locator('.nota.ok').count() > 0, '  las categorías suman lo mismo que la hoja');
      if (x.categorias?.length) {
        const filas = await pagina.locator('.rejilla-finanzas, main').locator('.graf-pct').allInnerTexts();
        const valores = x.categorias.map((c) => c.total).sort((a, b) => b - a);
        const total = valores.reduce((t, v) => t + v, 0);
        const esperados = valores.map((v) => `${((v / total) * 100).toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
        const suma = filas.reduce((t, f) => t + Number(f.replace('%', '').replace(',', '')), 0);
        revisar(JSON.stringify(filas) === JSON.stringify(esperados) && Math.abs(suma - 100) < 0.5,
          `  categorías de mayor a menor con su % (${filas.slice(0, 4).join(', ')}…, suman ${suma.toFixed(1)}%)`);
      }
    }
    revisar(await pagina.locator('#grafica-mensual svg').count() === 1, 'Gráfica de evolución mensual dibujada');
    // Vista por año
    for (const anio of esperado.finanzas.anios ?? []) {
      await pagina.selectOption('#sel-mes', `a${anio.y}`);
      const cifras = await pagina.locator('.rejilla-tiles .cifra').allInnerTexts();
      const esp = [anio.ganancia, anio.gastos, anio.sobrante].map((c) => dinero(c.valor));
      revisar(JSON.stringify(cifras) === JSON.stringify(esp) && /del año/.test(await pagina.locator('.rejilla-tiles').innerText()),
        `Todo ${anio.y}: ${cifras.join(' · ')} (esperado ${esp.join(' · ')})`);
      if (anio.mesesPromedio) {
        const proms = await pagina.locator('.rejilla-tiles .tile-promedio b').allInnerTexts();
        const espP = [anio.ganancia, anio.gastos, anio.sobrante].map((c) => dinero(c.valor / anio.mesesPromedio));
        revisar(JSON.stringify(proms) === JSON.stringify(espP) && /÷ \d+ mes/.test(await texto(pagina, '.rejilla-tiles .tile-promedio')),
          `Todo ${anio.y}: promedio mensual ÷ ${anio.mesesPromedio} meses (${proms.join(' · ')})`);
      }
    }
    if (capturas) {
      mkdirSync(capturas, { recursive: true });
      for (const r of ['inicio', 'nayarsound', 'prestamos', 'st', 'finanzas']) {
        await pagina.goto(`${url}/panel/#/${r}`);
        await pagina.waitForTimeout(150);
        await pagina.screenshot({ path: `${capturas}/escritorio-${r}.png`, fullPage: true });
      }
    }
    revisar(errores.length === 0, `Sin errores de JavaScript${errores.length ? `: ${errores.join(' | ')}` : ''}`);
    await pagina.goto(`${url}/panel/#/fuentes`);
    await pagina.getByRole('button', { name: /Cerrar sesión/ }).click();
    await pagina.waitForSelector('[data-accion="entrar"]');
    revisar(true, '«Cerrar sesión» vuelve a pedir la cuenta de Google');
    await contexto.close();
  }

  // ---------------------------------------------------------------- celular
  {
    const { pagina, contexto, errores } = await nuevaPagina({ ancho: 390, alto: 844, movil: true });
    await entrar(pagina);
    for (const r of ['inicio', 'nayarsound', 'prestamos', 'st', 'finanzas', 'fuentes']) {
      await pagina.goto(`${url}/panel/#/${r}`);
      await pagina.waitForTimeout(150);
      const desborde = await pagina.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      revisar(desborde <= 0, `Celular (${r}): sin desplazamiento horizontal (${desborde}px)`);
      if (capturas) await pagina.screenshot({ path: `${capturas}/celular-${r}.png`, fullPage: true });
    }
    revisar(await pagina.locator('.pestanas-movil').isVisible(), 'Celular: navegación inferior visible');
    revisar(errores.length === 0, 'Celular: sin errores de JavaScript');
    await contexto.close();
  }

  // ---------------------------------------------------------------- errores de conexión
  {
    const { pagina, contexto } = await nuevaPagina({ fallas: { gastos: 403 } });
    await entrar(pagina);
    revisar(/No se pudo leer 🚹GASTOS PERSONALES/.test(await texto(pagina, '#vista')), 'Archivo sin permiso: aviso claro');
    revisar(!/\$0\.00/.test(await texto(pagina, '.bloque-finanzas')), 'Archivo sin permiso: no muestra cifras en cero');
    revisar(/parcial/i.test(await texto(pagina, '#estado-lectura')), 'Cabecera indica actualización parcial');
    await contexto.close();
  }
  {
    let veces = 0;
    // La primera lectura funciona; en la siguiente, préstamos falla.
    const { pagina, contexto } = await nuevaPagina({ fallas: { prestamos: () => (veces++ >= 1 ? 500 : 0) } });
    await entrar(pagina);
    await pagina.getByRole('button', { name: /Actualizar/ }).click();
    await pagina.waitForSelector('.banda-alerta');
    revisar(/datos anteriores/.test(await texto(pagina, '.banda-alerta')), 'Falla al actualizar: conserva y marca los datos anteriores');
    await contexto.close();
  }

  // ---------------------------------------------------------------- celda vacía
  {
    const copia = JSON.parse(JSON.stringify(datos));
    const balance = copia.gastos.valores[0];
    const enc = balance.findIndex((f) => (f ?? []).includes('GASTOS PERSONALES'));
    const col = balance[enc].indexOf('GASTOS PERSONALES');
    const ultima = enc + esperado.finanzas.meses.length;
    balance[ultima][col] = '';
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
    await simularGoogle(contexto, copia);
    const pagina = await contexto.newPage();
    await pagina.clock.setFixedTime(relojFijo);
    await entrar(pagina);
    await pagina.goto(`${url}/panel/#/finanzas`);
    await pagina.waitForSelector('#sel-mes');
    await pagina.selectOption('#sel-mes', String(esperado.finanzas.meses.length - 1));
    const gastos = await pagina.locator('.rejilla-tiles .tile').nth(1).innerText();
    revisar(/Celda vacía/.test(gastos) && !/\$0\.00/.test(gastos), 'Celda vacía se muestra como «Celda vacía», no como $0.00');
    await contexto.close();
  }

  // ---------------------------------------------------------------- evento regalado
  if (!rutaSnapshot) {
    // DJ ALFA: su evento más reciente sin cobrar nada (anticipo = total) → aparece «Evento regalado».
    const copia = JSON.parse(JSON.stringify(datos));
    const ventasV = copia.nayarsound.valores[Object.keys(ARCHIVOS.nayarsound.rangos).indexOf('ventas')];
    const filaAlfa = ventasV.find((f) => f[3] === 'DJ ALFA' && f[18] === 'DEUDOR');
    filaAlfa[9] = filaAlfa[8];
    const pagoAlfa = filaAlfa[11];
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
    const lecturas = await simularGoogle(contexto, copia);
    const pagina = await contexto.newPage();
    await pagina.clock.setFixedTime(relojFijo);
    await entrar(pagina);
    await pagina.goto(`${url}/panel/#/nayarsound`);
    await pagina.waitForSelector('.dia');
    await pagina.locator('#deuda-desplegable summary').click();
    await pagina.locator('.tabla tbody tr[data-pendiente]').filter({ hasText: 'DJ ALFA' }).first().click();
    await pagina.waitForSelector('#detalle[open]');
    const btnR = pagina.locator('#detalle [data-accion="regalo-dj"]');
    revisar(await btnR.count() === 1, `Regalo: «Evento regalado» solo en el evento que no cobró nada (${await btnR.count()})`);
    const antesR = lecturas.length;
    pagina.once('dialog', (d) => d.accept());
    await btnR.first().click().catch(() => {});
    for (let i = 0; i < 50 && !lecturas.slice(antesR).some((l) => l.metodo === 'PUT'); i++) await pagina.waitForTimeout(100);
    const escR = lecturas.slice(antesR).filter((l) => l.metodo === 'PUT');
    revisar(escR.length === 1 && enPagosDj(escR[0]) && pagadoEscrito(escR[0]) === 'REGALO',
      `Regalo: escribe REGALO en PAGADO de PAGOS DJ (${escR.map((e) => `${e.celda}=${JSON.stringify(e.valores)}`).join(', ')})`);
    await pagina.locator('#detalle [data-accion="quitar-regalo-dj"]').first().waitFor({ timeout: 5000 }).catch(() => {});
    const msgR = await pagina.locator('#detalle .det-mensaje pre').innerText().catch(() => '');
    const debe = `Osvaldo le debe a DJ ALFA: *${dinero(pagoAlfa, 0)}*`;
    revisar(/Evento regalado/i.test(msgR) && msgR.toUpperCase().includes(debe.toUpperCase()) && !/\$-/.test(msgR),
      `Regalo: el mensaje dice «🎁 Evento regalado» y «${debe}» (100% del DJ) (${msgR.replace(/\n/g, ' | ')})`);
    const antesQ = lecturas.length;
    pagina.once('dialog', (d) => d.accept());
    await pagina.locator('#detalle [data-accion="quitar-regalo-dj"]').first().click().catch(() => {});
    for (let i = 0; i < 50 && !lecturas.slice(antesQ).some((l) => l.metodo === 'PUT'); i++) await pagina.waitForTimeout(100);
    const escQ = lecturas.slice(antesQ).filter((l) => l.metodo === 'PUT');
    revisar(escQ.length === 1 && enPagosDj(escQ[0]) && pagadoEscrito(escQ[0]) === 'NO', 'Regalo: «Quitar regalado» regresa PAGADO a NO');
    await contexto.close();
  }

  // ---------------------------------------------------------------- pago automático LEE (50%)
  if (!rutaSnapshot) {
    // Un evento deudor de DJ ALFA pasa a ser de LEE y se le quita el pago: al actualizar, el
    // panel lo registra solo en PAGOS DJ con el 50% del TOTAL EVENTO y deja «Cambiar monto».
    const copia = JSON.parse(JSON.stringify(datos));
    const claves = Object.keys(ARCHIVOS.nayarsound.rangos);
    const ventasV = copia.nayarsound.valores[claves.indexOf('ventas')];
    const pagosV = copia.nayarsound.valores[claves.indexOf('pagosDj')];
    const filaLee = ventasV.find((f) => f[3] === 'DJ ALFA' && f[18] === 'DEUDOR');
    const llaveLee = String(filaLee[22] ?? '').trim();
    filaLee[3] = 'LEE'; filaLee[11] = '';
    for (const f of pagosV) if (String(f?.[0] ?? '').trim() === llaveLee) { f[1] = ''; }
    const esperado = Math.round((Number(filaLee[8]) + (Number(filaLee[10]) || 0)) * 0.5);
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
    const lecturas = await simularGoogle(contexto, copia);
    const pagina = await contexto.newPage();
    await pagina.clock.setFixedTime(relojFijo);
    await entrar(pagina);
    for (let i = 0; i < 50 && !lecturas.some((l) => l.metodo === 'PUT' && enPagosDj(l)); i++) await pagina.waitForTimeout(100);
    const escA = lecturas.filter((l) => l.metodo === 'PUT' && enPagosDj(l));
    revisar(llaveLee && escA.length === 1 && Number(pagoEscrito(escA[0])) === esperado,
      `LEE: al actualizar registra solo su pago automático (50% = ${esperado}) en PAGOS DJ (${escA.map((e) => `${e.celda}=${JSON.stringify(e.valores)}`).join(', ')})`);
    await pagina.goto(`${url}/panel/#/nayarsound`);
    await pagina.waitForSelector('.dia');
    await pagina.locator('#deuda-desplegable summary').click();
    await pagina.locator('.tabla tbody tr[data-pendiente]').filter({ hasText: 'LEE' }).first().click();
    await pagina.waitForSelector('#detalle[open]');
    const auto = pagina.locator('#detalle .pago-auto').first();
    revisar(await auto.isVisible().catch(() => false) && /50% de total \+ gasolina automático/.test(await auto.innerText().catch(() => '')),
      `LEE: el detalle muestra el pago fijo «50% de total + gasolina automático» (${await auto.innerText().catch(() => 'sin pago-auto')})`);
    revisar(!(await pagina.locator('#detalle [data-editor-pagodj] input').first().isVisible().catch(() => true)), 'LEE: el campo para cambiar el monto empieza oculto');
    await pagina.locator('#detalle [data-accion="cambiar-pagodj"]').first().click();
    const campoLee = pagina.locator('#detalle [data-editor-pagodj] input').first();
    revisar(await campoLee.isVisible().catch(() => false) && Number(await campoLee.inputValue()) === esperado, 'LEE: «Cambiar monto» abre el campo con el pago actual');
    const antesC = lecturas.length;
    await campoLee.fill(String(esperado - 40));
    await pagina.locator('#detalle [data-editor-pagodj] [data-accion="guardar-pagodj"]').first().click();
    for (let i = 0; i < 50 && !lecturas.slice(antesC).some((l) => l.metodo === 'PUT'); i++) await pagina.waitForTimeout(100);
    const escC = lecturas.slice(antesC).filter((l) => l.metodo === 'PUT');
    revisar(escC.length === 1 && enPagosDj(escC[0]) && Number(pagoEscrito(escC[0])) === esperado - 40, 'LEE: el monto cambiado a mano se guarda en PAGOS DJ');
    const antesR = lecturas.length;
    await pagina.locator('[data-accion="actualizar"]').first().click().catch(() => {});
    await pagina.waitForTimeout(800);
    revisar(!lecturas.slice(antesR).some((l) => l.metodo === 'PUT'), 'LEE: un pago cambiado a mano no se vuelve a pisar con el 50%');
    await contexto.close();
  }

  // ---------------------------------------------------------------- pagos fijos sin anotar
  if (!rutaSnapshot) {
    // Ejemplo al 7 del mes sin RENTA CASA: avisa la renta (venció el 3) pero aún no internet (15) ni celular (28).
    const ver = async (datosX) => {
      const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
      await simularGoogle(contexto, datosX);
      const pagina = await contexto.newPage();
      await pagina.clock.setFixedTime(relojFijo);
      await entrar(pagina);
      await pagina.waitForSelector('#tareas-caja');
      const txt = await pagina.locator('#alerta-fijos').innerText().catch(() => '');
      await contexto.close();
      return txt;
    };
    const sin = await ver(datos);
    revisar(d > 3 ? /Renta de la casa/.test(sin) && !/Internet|Plan celular/.test(sin) : sin === '',
      `Pagos fijos: el 7 del mes sin renta anotada avisa «Renta de la casa» y todavía no internet ni celular (${sin.replace(/\s+/g, ' ').slice(0, 120)})`);
    const copia = JSON.parse(JSON.stringify(datos));
    const clavesG = Object.keys(ARCHIVOS.gastos.rangos);
    const gastosV = copia.gastos.valores[clavesG.indexOf('gastos')];
    const inicioMes = idxDesdeYMD(y, m, 1) + 25569;
    const filaEj = gastosV.find((f) => f.includes('RENTA') && typeof f[1] === 'number' && f[1] >= inicioMes);
    const nueva = [...filaEj]; nueva[nueva.indexOf('RENTA')] = 'renta casa';
    gastosV.push(nueva);
    const con = await ver(copia);
    revisar(con === '', `Pagos fijos: con «renta casa» anotada este mes ya no avisa (${con.replace(/\s+/g, ' ').slice(0, 80)})`);
  }

  // ---------------------------------------------------------------- tareas
  for (const movil of [false, true]) {
    const { pagina, errores, lecturas, contexto } = await nuevaPagina(movil ? { ancho: 390, alto: 844, movil: true } : {});
    await entrar(pagina);
    await pagina.waitForSelector('#tareas-caja .tarea');
    const caja = pagina.locator('#tareas-caja');
    const yTareas = (await caja.boundingBox()).y;
    const yPend = (await pagina.locator('.bloque-finanzas').boundingBox()).y;
    revisar(yTareas < yPend, `Tareas arriba del Inicio${movil ? ' (celular)' : ''}`);
    // Hábitos: marcar hoy escribe una fila con la fecha y SI; desmarcar lo borra.
    await pagina.waitForSelector('#habitos-caja .hb-fila');
    revisar((await pagina.locator('.hb-nombre').allInnerTexts()).join() === 'Ir al gym,Caminar 30 minutos', 'Hábitos: ir al gym y caminar 30 minutos');
    await pagina.locator('.hb-check').first().click();
    for (let i = 0; i < 30 && lecturas.habitos.length < 2; i++) await pagina.waitForTimeout(100);
    const filaHb = lecturas.habitos[1] ?? [];
    revisar(typeof filaHb[0] === 'number' && filaHb[1] === 'SI' && filaHb[2] === '', `Hábitos: marcar «Ir al gym» guarda la fecha y SI (${JSON.stringify(filaHb)})`);
    revisar(/1\s*día seguido/.test(await pagina.locator('.hb-fila').first().innerText()), 'Hábitos: cuenta la racha de días');
    await pagina.waitForFunction(() => !/Guardando/.test(document.querySelector('#habitos-caja .tareas-estado')?.textContent ?? ''));
    await pagina.locator('.hb-check').nth(1).click();
    for (let i = 0; i < 30 && lecturas.habitos[1]?.[2] !== 'SI'; i++) await pagina.waitForTimeout(100);
    revisar(lecturas.habitos[1]?.[2] === 'SI' && lecturas.habitos.length === 2, 'Hábitos: el segundo hábito usa la misma fila del día');
    await pagina.waitForFunction(() => !/Guardando/.test(document.querySelector('#habitos-caja .tareas-estado')?.textContent ?? ''));
    await pagina.locator('.hb-check').first().click();
    for (let i = 0; i < 30 && lecturas.habitos[1]?.[1] !== ''; i++) await pagina.waitForTimeout(100);
    revisar(lecturas.habitos[1]?.[1] === '', 'Hábitos: desmarcar quita el SI');
    // Día olvidado: tocar un día anterior de la semana lo marca en su propia fila.
    await pagina.waitForFunction(() => !/Guardando/.test(document.querySelector('#habitos-caja .tareas-estado')?.textContent ?? ''));
    const diaAtras = pagina.locator('.hb-fila').first().locator('.hb-dia').nth(3);
    const idxAtras = Number(await diaAtras.getAttribute('data-hb-dia'));
    const filasAntes = lecturas.habitos.length;
    await diaAtras.click();
    for (let i = 0; i < 30 && lecturas.habitos.length === filasAntes; i++) await pagina.waitForTimeout(100);
    const nuevaHb = lecturas.habitos.at(-1) ?? [];
    revisar(lecturas.habitos.length === filasAntes + 1 && Math.round(nuevaHb[0]) - 25569 === idxAtras && nuevaHb[1] === 'SI',
      `Hábitos: tocar un día anterior lo marca con su fecha (${JSON.stringify(nuevaHb)})`);
    revisar(await diaAtras.evaluate((el) => el.classList.contains('si')), 'Hábitos: el día marcado se ve en verde');
    await pagina.waitForFunction(() => !/Guardando/.test(document.querySelector('#habitos-caja .tareas-estado')?.textContent ?? ''));
    const textoAntes = await pagina.locator('.hb-nav span').innerText();
    await pagina.locator('[data-accion="habitos-semana"][data-mover="1"]').click();
    revisar(await pagina.locator('.hb-nav span').innerText() !== textoAntes && await pagina.locator('.hb-dia:disabled').count() === 0, 'Hábitos: «Anterior» muestra la semana pasada');
    await pagina.locator('[data-accion="habitos-semana"][data-mover="-1"]').click();
    revisar(/Llamar al banco/.test(await caja.innerText()), 'Lee las tareas de la hoja TAREAS');
    revisar(/Pendiente hace 6 días/.test(await caja.locator('.tarea', { hasText: 'Llamar al banco' }).innerText()), 'Tareas: dice hace cuántos días está pendiente (creada 1 nov, hoy 7 nov)');
    await caja.locator('input[name="tarea"]').fill('=HYPERLINK("x")  Comprar   cables');
    await caja.locator('input[name="tarea"]').press('Enter');
    for (let i = 0; i < 30 && !lecturas.tareas.some((f) => /cables/.test(f[0])); i++) await pagina.waitForTimeout(100);
    const agregada = lecturas.tareas.find((f) => /cables/.test(f[0]));
    revisar(agregada?.[0] === '=HYPERLINK("x") Comprar cables' && lecturas.some((l) => l.clave === 'tareas' && /:append$/.test(l.celda)), 'Agregar: añade una fila al final (texto tal cual, sin fórmula: RAW)');
    revisar(await caja.locator('input[name="tarea"]').inputValue() === '', 'El cuadro se vacía al agregar');
    await pagina.waitForFunction(() => !document.querySelector('#tareas-caja input[type=checkbox][disabled]'));
    await caja.locator('.tarea', { hasText: 'Llamar al banco' }).locator('input[type=checkbox]').check();
    for (let i = 0; i < 30 && lecturas.tareas[1][1] !== 'SI'; i++) await pagina.waitForTimeout(100);
    revisar(lecturas.tareas[1][1] === 'SI' && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(lecturas.tareas[1][3]), 'Marcar hecha: escribe SI y la fecha en la fila correcta');
    revisar(/1 hecha/.test(await caja.innerText()), 'Las hechas se agrupan aparte');
    pagina.once('dialog', (d) => d.accept());
    await caja.locator('.tarea', { hasText: 'cables' }).locator('[data-accion="borrar-tarea"]').click();
    for (let i = 0; i < 30 && lecturas.tareas.some((f) => /cables/.test(f[0] ?? '')); i++) await pagina.waitForTimeout(100);
    revisar(!lecturas.tareas.some((f) => /cables/.test(f[0] ?? '')) && !/cables/.test(await caja.innerText()), 'Borrar: vacía la fila en la hoja y la quita de la lista');
    revisar(lecturas.filter((l) => l.clave === 'tareas' && l.metodo !== 'GET').every((l) => /^'(TAREAS|HABITOS)'!/.test(l.celda)), 'Tareas y hábitos solo escriben en sus pestañas (TAREAS, HABITOS) de su propio archivo');
    // La fila cambió en la hoja: no se toca.
    lecturas.tareas[1][0] = 'Otra cosa';
    await caja.locator('details.tareas-hechas summary').click();
    await caja.locator('.tarea', { hasText: 'Llamar al banco' }).locator('input[type=checkbox]').click();
    await pagina.waitForSelector('#tareas-caja .tareas-error');
    revisar(lecturas.tareas[1][1] === 'SI', 'Si la fila cambió en la hoja, no escribe y avisa');
    if (capturas && movil) await pagina.screenshot({ path: `${capturas}/tareas-movil.png`, fullPage: false });
    if (capturas && !movil) await pagina.screenshot({ path: `${capturas}/tareas.png`, fullPage: false });
    // WhatsApp: enlace con el número (52 + 10 dígitos) y el mensaje de pagos pendientes.
    if (!rutaSnapshot && !movil) {
      await pagina.locator('[data-filtro="sin-fecha"]').first().click();
      {
        const totalTxt = await pagina.locator('.grupo-total').innerText();
        const sumaCiudades = (await pagina.locator('.grupo-ciudad:not(.grupo-total) b').allInnerTexts()).reduce((t, x) => t + Number(x.replace(/[$,]/g, '')), 0);
        revisar(/Total de todas las ciudades/i.test(totalTxt) && totalTxt.includes(dinero(sumaCiudades, 0)), `Cobros: suma de todas las ciudades ${dinero(sumaCiudades, 0)} (${totalTxt.replace(/\s+/g, ' ')})`);
        if (capturas) await pagina.locator('.grupo-total').locator('xpath=..').screenshot({ path: `${capturas}/cobros-total.png` });
      }
      await pagina.locator('[data-pendiente*="DJ ALFA"]').first().click();
      const href = await pagina.locator('#detalle a.boton-whatsapp').getAttribute('href');
      const u = new URL(href);
      revisar(u.origin + u.pathname === 'https://wa.me/523312345678' && /PAGOS PENDIENTES/.test(u.searchParams.get('text')),
        'WhatsApp: enlace al número del DJ con el mensaje listo');
      // Evento de hoy: anotar el pago al DJ desde ya y sacar el resumen anticipado.
      revisar(await pagina.locator('#detalle .det-hoy').count() === 1, 'Evento de hoy: aparece la sección de cobro anticipado');
      const campoHoy = pagina.locator('#detalle .det-hoy input[data-fila-pagodj]').first();
      await campoHoy.fill('900');
      const antesHoy = lecturas.length;
      await pagina.locator('#detalle .det-hoy [data-accion="guardar-pagodj"]').first().click();
      await pagina.waitForSelector('#detalle .det-hoy .pagodj-estado.ok, #detalle .det-hoy .pagodj-estado.mal');
      const escHoy = lecturas.slice(antesHoy).filter((l) => l.metodo === 'PUT');
      revisar(escHoy.length === 1 && enPagosDj(escHoy[0]) && pagoEscrito(escHoy[0]) === 900, `Evento de hoy: guarda el pago al DJ en PAGOS DJ (${escHoy.map((e) => `${e.celda}=${JSON.stringify(e.valores)}`).join(', ')})`);
      for (let i = 0; i < 60 && !/DJ: \$900/.test(await pagina.locator('.det-mensaje pre').innerText()); i++) await pagina.waitForTimeout(100);
      const msgHoy = await pagina.locator('.det-mensaje pre').innerText();
      revisar(/· HOY\*/.test(msgHoy) && /DJ: \$900/.test(msgHoy), 'Evento de hoy: el resumen anticipado incluye el evento de hoy con su pago al DJ');
      await pagina.locator('[data-accion="incluir-hoy"]').uncheck();
      revisar(!/· HOY/.test(await pagina.locator('.det-mensaje pre').innerText()), 'Evento de hoy: al quitar la casilla, el resumen queda solo con lo realizado');
      await pagina.locator('[data-accion="incluir-hoy"]').check();
      {
        const tel = await navegador.newContext({ ...devices['iPhone 13'] });
        await simularGoogle(tel, datos);
        const pg = await tel.newPage();
        await pg.clock.setFixedTime(relojFijo);
        await entrar(pg);
        await pg.locator('[data-filtro="sin-fecha"]').first().click();
        await pg.locator('[data-pendiente*="DJ ALFA"]').first().click();
        const enlace = await pg.locator('#detalle a.boton-whatsapp');
        revisar(/^whatsapp:\/\/send\?phone=523312345678&text=/.test(await enlace.getAttribute('href')) && !(await enlace.getAttribute('target')),
          'WhatsApp en iPhone: abre directo la app personal (whatsapp://), sin pasar por el navegador');
        await tel.close();
      }
      await pagina.locator('#detalle [data-cerrar]').first().click();
      await pagina.locator('[data-pendiente*="DJ GAMA"]').first().click();
      revisar(await pagina.locator('#detalle a.boton-whatsapp').count() === 0 && /no es válido/.test(await pagina.locator('#detalle').innerText()),
        'WhatsApp: si el teléfono está mal escrito no hay botón y se avisa');
      await pagina.locator('#detalle [data-cerrar]').first().click();
    }
    revisar(!errores.length, `Sin errores de consola en tareas: ${errores.join(' | ')}`);
    await contexto.close();
  }

  // ---------------------------------------------------------------- ordenar tareas arrastrando
  for (const movil of [false, true]) {
    const contexto = await navegador.newContext(movil ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 900 } });
    const tareas = [['TAREA', 'HECHA', 'CREADA', 'COMPLETADA', 'ORDEN'], ['Uno', '', '', '', ''], ['Dos', '', '', '', ''], ['Tres', '', '', '', '']];
    const lecturas = await simularGoogle(contexto, datos, { tareas });
    const pagina = await contexto.newPage();
    await pagina.clock.setFixedTime(relojFijo);
    await entrar(pagina);
    await pagina.waitForSelector('#tareas-caja [data-asa]');
    const textos = () => pagina.locator('#tareas-caja .lista-ordenable .tarea-texto').allInnerTexts();
    const asa = pagina.locator('#tareas-caja .tarea', { hasText: 'Tres' }).locator('[data-asa]');
    // Si arriba hay avisos (p. ej. pagos fijos sin anotar), la lista puede quedar fuera de la pantalla.
    await pagina.locator('#tareas-caja .lista-ordenable').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await pagina.waitForTimeout(100);
    const caja = await asa.boundingBox();
    const destino = await pagina.locator('#tareas-caja .tarea', { hasText: 'Uno' }).boundingBox();
    const x = caja.x + caja.width / 2;
    if (movil) {
      // Toque: eventos de puntero táctiles.
      const cdp = await contexto.newCDPSession(pagina);
      const toque = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      await toque('touchStart', caja.y + caja.height / 2);
      for (let y = caja.y + caja.height / 2; y >= destino.y + 4; y -= 8) await toque('touchMove', y);
      await toque('touchEnd');
    } else {
      await pagina.mouse.move(x, caja.y + caja.height / 2);
      await pagina.mouse.down();
      for (let y = caja.y + caja.height / 2; y >= destino.y + 4; y -= 8) await pagina.mouse.move(x, y);
      await pagina.mouse.up();
    }
    revisar((await textos()).join() === 'Tres,Uno,Dos', `Arrastrar${movil ? ' con el dedo' : ''}: «Tres» queda primero (${(await textos()).join(', ')})`);
    for (let i = 0; i < 30 && tareas[3][4] !== 1; i++) await pagina.waitForTimeout(100);
    revisar(tareas[3][4] === 1 && tareas[1][4] === 2 && tareas[2][4] === 3, `Arrastrar${movil ? ' con el dedo' : ''}: guarda el orden en la columna ORDEN (${tareas.slice(1).map((f) => `${f[0]}=${f[4]}`).join(', ')})`);
    // Al volver a leer la hoja se respeta el orden.
    await pagina.reload();
    await pagina.waitForSelector('#tareas-caja .lista-ordenable');
    revisar((await textos()).join() === 'Tres,Uno,Dos', 'El orden se conserva al recargar');
    revisar(lecturas.filter((l) => l.clave === 'tareas' && l.metodo !== 'GET').every((l) => /^'TAREAS'!E2:E\d+$/.test(l.celda)), 'Ordenar solo escribe la columna ORDEN');
    await contexto.close();
  }

  // ---------------------------------------------------------------- demo
  {
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
    const pagina = await contexto.newPage();
    await pagina.goto(`${url}/panel/?demo#/inicio`);
    await pagina.waitForSelector('.inicio-rejilla');
    revisar(/DATOS DE EJEMPLO/.test(await texto(pagina, '#aviso-global')), 'Modo de ejemplo identificado con una banda visible');
    await contexto.close();
  }
} finally {
  await navegador.close();
  servidor.close();
}

console.log(fallos ? `\n${fallos} comprobación(es) fallaron.` : '\nTodas las comprobaciones pasaron.');
process.exit(fallos ? 1 : 0);
