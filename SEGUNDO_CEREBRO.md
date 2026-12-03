# SEGUNDO CEREBRO — Dashboard personal de Osvaldo

> ⚠️ **COPIA DE RESPALDO (congelada al 3-dic-2026).** La fuente de verdad es el Google Sheets
> **«SEGUNDO CEREBRO - DASHBOARD PERSONAL»** (`1mc7_T64ZbbQMzqSRdBmVMnc8KeweA77WKhUr2-jg1Dg`,
> https://docs.google.com/spreadsheets/d/1mc7_T64ZbbQMzqSRdBmVMnc8KeweA77WKhUr2-jg1Dg/edit).
> Este archivo ya no se actualiza; si difiere del Sheets, manda el Sheets. Ver `CLAUDE.md`.

> Documento maestro del proyecto. Léelo **completo** antes de tocar cualquier archivo.
> Contrastado contra el código real en el commit `1382f5b` (rama `claude/dreamy-faraday-hbf5cy`, 3-dic-2026).
> Todo lo marcado ✅ está en el código y tiene prueba automática; ⚠️ = discrepancia o riesgo; 🕓 = solo se habló, **no está implementado**.

---

## 0. Resumen en 10 líneas

1. Es un **panel web estático** (HTML + JS en módulos, sin backend) publicado en **GitHub Pages**: `https://osvaldoh096-a11y.github.io/nayarsound---mapa-/panel/`.
2. **No tiene base de datos**: lee y escribe directamente las **Google Sheets** de Osvaldo con la API de Sheets y su sesión de Google (OAuth en el navegador).
3. Cubre 4 negocios/áreas: **NayarSound** (sonido/DJs para eventos), **Préstamos e inversores**, **ST** (Sistemas y Tecnología) y **Finanzas personales**, más **Tareas**, **Hábitos** y **Publicidad (Meta Ads)**.
4. Todo en **español de México**, montos en **MXN**, fechas y "hoy" en **hora de Ciudad de México**. USDT se convierte a **18 MXN**.
5. Regla de oro de datos: **no inventar cifras**; distinguir **cero / sin dato / error**; una celda vacía o con error **nunca** se muestra como $0.
6. El repositorio también contiene el **mapa de NayarSound** (`/index.html`, raíz) y la **tienda PLACEX** (`/tienda`, build estático). Son proyectos aparte del panel.
7. Publicación: se trabaja en `claude/dreamy-faraday-hbf5cy` y se publica empujando la misma historia a `claude/index-html-modifications-j7f7ic` (rama de GitHub Pages). `main` está desactualizada y **no** se usa.
8. Cada cambio de CSS/JS requiere correr `node panel/herramientas/version.mjs` (sella `?v=AAAAMMDDhhmm` para que el celular no use código viejo).
9. Pruebas: `cd panel && node --test test/*.test.mjs` (25 reglas) y `node test/ui.check.mjs` (≈150 comprobaciones en Chromium con un simulador de Google).
10. El usuario autorizó escribir en sus hojas y publicar; **nunca** se escriben las columnas L y T de AGENDA Y VENTAS (son fórmulas).

---

## 1. Contexto general

### 1.1 Objetivo del dashboard
Ver en un solo lugar, desde el celular o la computadora, **lo que requiere atención hoy** (eventos, cobros a DJs, cobros/pagos de préstamos, intereses atrasados, tareas, hábitos) y el **estado financiero** (ganancia, gastos, sobrante, capital, inversores, créditos institucionales), y **ejecutar acciones** que antes se hacían a mano en Sheets (anotar pago al DJ, marcar pagado, registrar pagos de interés, crear créditos, generar mensajes para WhatsApp).

### 1.2 Arquitectura

```
Navegador (GitHub Pages, estático)
 ├─ panel/index.html  → carga css/panel.css y js/app.js (módulos ES, ?v= versionados)
 ├─ Google Identity Services (token OAuth, ~1 h, guardado en el navegador)
 ├─ Google Sheets API v4  (values:batchGet / values PUT / :append / :clear / :batchUpdate)
 │     ├─ 🐯NAYARSOUND - PERSONAL        (lectura + escritura en PAGOS DJ)
 │     ├─ AMAL AGENDA                     (solo lectura)
 │     ├─ 💵REGISTRO DE PRESTAMOS          (lectura + escritura en registros de pagos U:W)
 │     ├─ 🚹GASTOS PERSONALES - OSVALDO    (solo lectura)
 │     ├─ 🖥️ST- SISTEMAS Y TECNOLOGIA      (solo lectura)
 │     └─ TO DO · Dashboard personal       (tareas, hábitos, créditos institucionales: lectura + escritura)
 └─ API propia en Vercel «gasto-meta» (Meta Ads: presupuesto diario y gasto de hoy)
```

Flujo interno: `carga.js` lee todos los rangos de `fuentes.js` → `modelo.js` (+ `nsops.js`, `dashprestamos.js`, `st.js`, `parsers.js`) construye un **modelo** puro (sin DOM) → `app.js` pinta vistas y maneja acciones → escrituras vía `api.js`, siempre **verificando antes** que la fila sigue siendo la misma.

### 1.3 Tecnologías y conexiones
| Pieza | Detalle |
|---|---|
| Frontend | HTML + CSS propio + JavaScript (ES modules), sin framework ni build |
| Fuente | Inter (Google Fonts) |
| Login | Google Identity Services, cliente OAuth `3490475474-…apps.googleusercontent.com` (proyecto Google Cloud «dashboard personal»), origen autorizado `https://osvaldoh096-a11y.github.io`, app en **modo de prueba** (solo cuentas agregadas) |
| Permiso | `spreadsheets` (lectura y edición) |
| Seguridad página | CSP en `panel/index.html`: `connect-src` solo Google + `https://*.vercel.app` |
| API de publicidad | Vercel, proyecto `gasto-meta` (equipo `os-814e`), endpoint `https://gasto-meta-os-814e.vercel.app/api/gasto?key=…&format=json` |
| Pruebas | Node (`node --test`), Playwright + Chromium (preinstalado en el entorno) |
| Publicación | GitHub Pages desde la rama `claude/index-html-modifications-j7f7ic` |

### 1.4 Fuentes de información (IDs reales en `panel/js/fuentes.js`)

| Clave | Archivo | ID | Rangos que lee |
|---|---|---|---|
| `nayarsound` | 🐯NAYARSOUND - PERSONAL | `1wMaqW1iCiL8Lv4u-6Txd_m662xSmjzqzcXB_NzYK0qg` | `DASHBOARD!A1:E200`, `AGENDA Y VENTAS!A11:Y`, `PAGOS DJ!A3:J` |
| `agenda` | AMAL AGENDA | `1FKaobilQ1HNHXntMxnFgoPld5In4dwSNsQgt-78yk4o` | `AGENDA!A9:V`, `DATA!A2:Z200` (teléfonos de DJs) |
| `prestamos` | 💵REGISTRO DE PRESTAMOS | `1JKqaM9sI3tVXeEccvbtQuiTQvhUSbpbUprq3Qcv9DqA` | `DASHBOARD!A1:R150`, `REGISTRO PRESTAMOS!A8:M`, `REGISTRO DE INVERSORES!A9:AA` |
| `gastos` | 🚹GASTOS PERSONALES - OSVALDO | `1NoUH0e52iilpAKEzt6LAYMe9yEGm_Pd5zfEDXf3AkK4` | `DASHBOARD BALANCE GENERAL!A1:N80`, `ANALISIS GASTOS PERSONALES!A3:H`, `ANALISIS BALANCE GENERAL!A1:Z2000` |
| `st` | 🖥️ST- SISTEMAS Y TECNOLOGIA - PERSONAL | `1fL0oow1VQZLS9sVqjdXSHQlwvQuBR5z5TW_UDd245BA` | `DASHBOARD!A1:F120`, `HOJA DE VENTAS!A8:Z`, `STOCK, OPERACION!K1:R80` |
| `TAREAS` | TO DO · Dashboard personal | `1A49h6L76bZUVkUaIzf_lYCwG2Hh-biPjbwGbYXpJrz4` | pestañas `TAREAS`, `HABITOS`, `CREDITOS`, `SINDICATO`, `MERCADOLIBRE`, `BBVA` (+ las que cree «Agregar crédito») |

**Columnas clave por hoja (lo que el panel asume):**
- **AGENDA Y VENTAS** (encabezados en fila 12, datos desde 13): A OP, B SONIDO DE, C CIUDAD, D DJ, E FECHA, F TIPO EVENTO, G TOT.HORAS, H CLIENTE, I TOTAL EVENTO, J ANTICIPO, K GAS A COBRAR, **L DJ (pago, fórmula)**, M GANANCIA, N GANANCIA 2, O ENTREGAR A OSVALDO, P REALIZADO, Q DIA, R MES, S ESTADO (DEUDOR/PAGADO), **T PAGO (fórmula)**, U Horas Extra, V FECHA ANTICIPO, **W LLAVE**. Filas 1–11: resumen, controles (`❌ FALTAN N DE PAGAR`, etc.), selectores N2/N4.
- **PAGOS DJ** (sheetId 515151, encabezados fila 3, datos desde 4): **A EVENTO (llave), B PAGO DJ, C PAGADO** (se escriben); D–H y J son fórmulas (H = ✅ LIGADO / ❌ NO ESTÁ EN LA AGENDA / ⚠️ REPETIDO; J = realizados sin pago registrado).
- **Llave del evento** (`AGENDA Y VENTAS!W`): `ddMMMyy-últimos4tel`, p. ej. `21NOV26-0739`; si se repite se agrega ` #1`, ` #2`. Se lee tal cual; **no se recalcula**.
- **AMAL AGENDA › AGENDA** (encabezados fila 12): B FECHA ANTICIPO, C SONIDO DE, D CIUDAD, E DJ, F TIPO SONIDO, G FECHA, H TIPO EVENTO, I INICIO DEL EVENTO, J TOT.HORAS, K CLIENTE, L TIPO MUSICA, M DOMICILIO, N TOTAL EVENTO, O ANTICIPO, P GAS A COBRAR, Q REALIZADO, R OP, S COORDENADAS, T BLOQUEADO, U Horas Extra, V FECHA ANTICIPO (duplicada ⚠️). Tabla de rechazos (DEMANDA) en X–AB. El panel y el mapa leen **por nombre de encabezado**.
- **REGISTRO PRESTAMOS** (encabezados fila 8; **OP = fila − 8**): A OP., B PAGO MENSUAL, C FECHA INICIO, D NOMBRE, E DIVISA, F CANTIDAD, G EQUIVALENCIA, H INT/MES, I FECHA COMPROMISO, J DIA FINAL (`=TODAY()` mientras ACTIVO), K ESTADO, L INT RESTANTE, M PAGO MES, N INT.GEN DIARIO, O TOT. DIAS (=J−C+1), P TOT. MESES, Q INT. TOTAL (=F·H·O/30), R FECHA DINAMICA, S AUXILIAR. Registro de pagos **U:AA** (U FECHA, V OP, W CANT; X–AA fórmulas). Bloque D1:F4 = «RESUMEN PARA CREDITO NUEVO / REESTRUCTURACION DE CREDITO».
- **REGISTRO DE INVERSORES** (encabezados fila 9; OP es un conteo en A): mismas ideas; **TOT. DIAS = J−C**; registro de pagos **U:AA** con orden **U OP, V FECHA, W CANTIDAD**.
- **TO DO › TAREAS**: TAREA, HECHA, CREADA (`AAAA-MM-DD hh:mm`), COMPLETADA, ORDEN.
- **TO DO › pestañas de crédito**: A:B datos (MONTO, TOTAL A PAGAR, PAGO MENSUAL…), D:F abonos (FECHA, ABONO, NOTA), H:J calendario opcional (N, VENCE, MONTO). `CREDITOS` lista los créditos (nombre, pestaña) y alimenta el panel.

### 1.5 Estructura de archivos

```
/index.html                  Mapa NayarSound (MAPA/PUNTOS/CUADRANTES, DJS con contraseña, TIPOS, DEMANDA, DJ CERCANO, OPTIMIZAR, CONVERTIR UBICACIÓN)
/tienda/                     Tienda PLACEX (build estático, no se edita aquí)
/SEGUNDO_CEREBRO.md          Este documento
/CLAUDE.md                   Claude Code lo carga solo en cada sesión: obliga a leer este documento y resume el protocolo
/panel/
  index.html                 Esqueleto, CSP, logo, nav, carga de app.js
  manifest.webmanifest       App instalable (íconos 180 y 512)
  logo-128.png icono-64.png icono-180.png icono-512.png   Logo OH (cubo rojo/blanco)
  icono.svg                  ⚠️ ícono viejo, ya no referenciado
  README.md                  ⚠️ desactualizado (ver §4.6)
  package.json               scripts test/ui (⚠️ descripción dice "solo lectura": falso)
  css/panel.css              Todos los estilos (tokens en :root)
  herramientas/version.mjs   Sella ?v= en imports/CSS
  js/
    app.js        (≈2450 l) vistas, acciones, diálogos, escrituras, estado E
    modelo.js     (≈1250 l) construye el modelo (NayarSound, Préstamos, Finanzas, pendientes)
    fuentes.js    IDs, rangos, TIPO_CAMBIO_USDT=18, TAREAS, categorías equivalentes
    api.js        leerRangos, escribirCelda, escribirRango, agregarFila, actualizarHoja, borrarRango
    auth.js       sesión Google
    carga.js      lee todos los archivos
    sheets.js     tablaPorEncabezados, buscarFilaEncabezado, numeroCelda, urlHoja…
    parsers.js    leerAgenda, leerDeuda, leerPrestamos, leerControl…
    nsops.js      operación NayarSound (eventos por mes, entrega semanal)
    dashprestamos.js  DASHBOARD de préstamos (KPIs, flujo, cashflow)
    agenda.js     agenda de dinero 30 días
    sindicato.js  créditos institucionales (SINDICATO, MERCADO PAGO, BBVA, nuevos)
    habitos.js    hábitos diarios
    tareas.js     tareas
    st.js         negocio ST
    publicidad.js API de Meta Ads (ENLACE_GASTO fijo)
    graficas.js   barras, líneas, tooltips
    formato.js    dinero, esc, plural, modo privado
    fechas.js     hoyCDMX, idxDesdeYMD, serial↔idx, fechaLarga…
    iconos.js, config.js (preferencias en localStorage), demo.js (datos de ejemplo)
  test/
    reglas.test.mjs   25 pruebas de reglas
    ui.check.mjs      ≈150 comprobaciones de interfaz
    simulador.mjs     simula Google/Sheets (incl. fórmulas L/T desde PAGOS DJ y la API de Vercel)
```

---

## 2. Inventario de funcionalidades (todo ✅ salvo que se indique)

### 2.0 Global
- **Navegación**: lateral en escritorio, barra inferior en celular. Rutas `#/inicio`, `#/nayarsound`, `#/prestamos` (título «Panel financiero»), `#/st`, `#/finanzas`, `#/fuentes`.
- **Encabezado**: estado «Conectado/Actualizado …», botón **ojo** (modo privado: importes → `$*****`, se recuerda al recargar), botón **Actualizar**.
- **Sesión Google**: sin sesión no se consulta nada; recarga con sesión vigente no pide cuenta; «Cerrar sesión» la borra; si expira, aviso y «Actualizar».
- **Actualización automática** configurable en Fuentes y ajustes: desactivada / 5 / 15 / 30 / 60 min.
- **Modo demo**: `…/panel/?demo` con banda «DATOS DE EJEMPLO».
- **Errores**: archivo sin permiso → aviso claro y sin cifras en cero; si falla una actualización, conserva y marca los datos anteriores; «actualización parcial» en cabecera.
- **Recordar posición**: al recargar se queda en la misma pestaña de Panel financiero y posición de scroll (sessionStorage); secciones abiertas/cerradas recordadas (localStorage `panel.preferencias.v1`).
- **Negativos en rojo** automáticamente.
- **Origen de cada dato**: los detalles muestran archivo › pestaña › celda con enlace.
- `html { overflow-anchor: none }` para que tarjetas que cargan tarde no cierren tooltips.

### 2.1 Inicio
Orden en pantalla:
1. **Alerta roja «🚨 N eventos por cobrar sin DJ»** — eventos de AGENDA Y VENTAS ya pasados (o REALIZADO) con DJ vacío o «BUSCAR» y no pagados; desplegable con fecha, ciudad, tipo, OP, total y botón «Anotar DJ ↗». Los próximos **no** entran.
2. **Tareas** (izquierda) — agregar (fila nueva, texto RAW sin fórmulas), marcar hecha (SI + fecha), borrar (vacía la fila), **arrastrar** para ordenar (columna ORDEN, también con el dedo), hechas agrupadas aparte, **«Pendiente hace N días»** desde CREADA (gris; ámbar ≥3; rojo ≥7). Verifica que la fila no cambió antes de escribir.
3. **Hábitos de hoy** (derecha) — Ir al gym, Caminar 30 minutos; semana con días tocables (marcar/desmarcar días pasados), navegar semanas, racha, «N de M este mes», total.
4. **Pendientes** — total y chips **Hoy / Próximos / Cobros de eventos** (con monto); tocar un chip filtra.
5. **Finanzas** — selector de mes/año, ganancia del mes, gastos personales, sobrante, **equivalente por día** debajo de cada cifra, **«Gastos registrados hasta el …» · hace N días** (verde ≤1, ámbar 2–3, rojo >3).
6. **Pagas al mes** — interés a inversores + cuota mensual de cada crédito institucional (SINDICATO, BBVA, MERCADO PAGO…), con total.
7. **Lo que requiere tu atención** — bloques por negocio:
   - **NayarSound**: «Eventos de hoy/mañana/…» por día (DJs, eventos, ciudades, «N ya realizados», «requieren acción»), **Cobros de eventos pendientes** (agrupados por ciudad, «Total de todas las ciudades», orden: sin evento hoy primero; dentro, falta pago al DJ primero y luego más días), **Avisos de captura** (contraídos).
   - **Préstamos e inversores**: COBRAR/PAGAR de los próximos días (del recordatorio de 5 días de la hoja) + pagos de créditos institucionales e intereses a inversores de los próximos 7 días/atrasados que la hoja no avisa; **«No ha pagado interés» abierto en línea** con una tarjeta por crédito (ver 2.3.4); «No les he pagado interés» (inversores) como renglón que abre ventana.

### 2.2 NayarSound (`#/nayarsound`)
1. Título + **alerta sin DJ** (igual que Inicio).
2. **Publicidad al día** (Meta Ads) — **presupuesto diario** total (lo que Meta tiene destinado al día) + **«Al mes (N días de [mes])»** = presupuesto × días del mes; «Gastado hoy»; por ciudad: presupuesto, «hoy $X» (si >0) y «$Y al mes». Cuentas con presupuesto 0 y gasto 0 **no se muestran**. Se actualiza en su lugar sin repintar la página.
3. **KPIs**: Eventos de [mes] (realizados/por realizar, % vs mes anterior), Tu ganancia del mes (por evento realizado), Agendados [mes siguiente].
4. **Entregar a Osvaldo** — lista simple de las **últimas 4 semanas** (lunes–domingo, la actual «en curso»), suma de la columna ENTREGAR A OSVALDO de eventos realizados; «N sin DJ» si falta pago.
5. **Por cobrar** — próximo mes y el siguiente (desplegables): por DJ, eventos, pago promedio al DJ (últimos 3 meses → histórico → promedio de la ciudad), **estimado = total − anticipo − pago promedio DJ (+ gas en sonido OSVALDO; en sonido JORGE/PAUL menos su 50%)**; eventos sin DJ aparte; total y anticipos ya cobrados.
6. **Eventos por mes** (12 atrás, 2 adelante, mes actual resaltado; tooltip al tocar).
7. **Por ciudad** y **Tipo de evento** del mes.
8. **Agenda de eventos** (recordatorio de la hoja) por día y ciudad; DJs tocables; hoy incluye **terminados («Realizado»)** y **en curso**.
9. **Recordatorio de deuda** — contraído (total); al abrir, tabla **agrupada por ciudad** con total por ciudad; persona, eventos, «debe hace», fechas, importe; total general.
10. **Pagos DJ** — ❌ cobros desligados con selector para **volver a ligar** (cambia solo `PAGOS DJ!A`), ⚠️ llaves repetidas (no escribe), realizados sin pago registrado con campo para anotar pago. «✅ Todo registrado y ligado» si no hay nada.
11. **Avisos de captura** (contraídos) y «Revisión de la lectura».

**Detalle de un deudor (ventana)**: eventos por liquidar con duración, «Enviar» por evento con **vista previa en vivo** al editar el pago al DJ, campo **Pago al DJ** por evento (guarda sin cerrar y pasa al siguiente), «Marcar pagado» por evento y para todos, mensaje **«PAGOS PENDIENTES»** con desglose (mismo total que `AGENDA Y VENTAS!I3`), **Copiar**, **WhatsApp** (número de DATA, 52 + 10 dígitos; si el teléfono está mal, no hay botón y se avisa; en iPhone abre la app), aviso **«espera a que termine»** si el DJ está en evento o tiene evento hoy, sección **Evento de hoy** (cobro anticipado / ya terminó / en curso) con casilla «Incluir el evento de hoy».

**Ventana de un día**: eventos agrupados por ciudad, ordenados por hora, con chip **Terminó / En curso**.

### 2.3 Panel financiero (`#/prestamos`), pestañas: Resumen · Agenda · Institucionales · Inversores · Historial
- **Resumen**: KPIs Capital prestado, Capital propio, Capital de inversores, **Pago mensual a inversores** (subtítulo «Inversores $X + institucionales $Y»); secciones de color como la hoja (Rendimiento ámbar, Pagos y pendientes rojo, Flujo de efectivo azul, resultado del año). Todas empiezan contraídas.
- **Agenda**: agenda de dinero de 30 días por semana (cobras/pagas/neto, semanas desplegables, semanas pesadas), **Préstamos activos** (movidos aquí desde Institucionales).
- **Institucionales**: botón **Agregar crédito** (arriba a la derecha del SINDICATO) → crea pestaña con datos y fórmulas + fila en CREDITOS y se suma solo al RESUMEN FINANCIERO vía HOJA DATA; secciones **SINDICATO** (48 quincenas, abonos se guardan/borran en la hoja, reparto capital/interés), **MERCADO PAGO** (12 pagos, CAT, siguiente pago), **BBVA** (48 quincenales, saldo, vencimiento). Se muestran como capital vs interés y pago por periodo.
- **Inversores**: un desplegable por inversión, **ordenados de mayor a menor % de interés** (empate: más interés en pesos), con %, capital (USDT y MXN), estado del pago del mes (Pagado/Pendiente/Atrasado/Sin pago este mes/Sin interés), alerta de liquidación ≤30 días, historial de pagos.
- **Historial**: resultado por año, flujo histórico, intereses por cobrar a clientes.

#### 2.3.4 Intereses y pagos de préstamos (reglas)
- **«No ha pagado interés» (clientes)** — `creditosSinInteres`: ACTIVO, sin J J H F, PAGO MES > 0; último vencimiento = mismo día que FECHA INICIO, estrictamente antes de hoy (el día de inicio no cuenta); si `INT RESTANTE − (PAGO MES/30 × días desde ese vencimiento) ≥ ½ PAGO MES` → atrasado. **Atraso** = días desde ese vencimiento. (Así aparece aunque este mes no haya llegado su día.)
- **Inversores («No les he pagado interés»)**: misma función con REGISTRO DE INVERSORES.
- **Tarjeta de interés** (Inicio en línea y ventana): nombre, «N días de atraso», OP, interés restante, pago del mes, día de inicio, **Cantidad pre-llenada con el pago del mes**, **Confirmar pago**, **Resumen para el cliente** + **Copiar**.
- **Resumen de renovación (clientes)** = misma fórmula que `REGISTRO PRESTAMOS!F2` en «REESTRUCTURACION DE CREDITO»: total = capital·(1+tasa); nuevo préstamo = total − abonado; interés = nuevo·tasa; a pagar = nuevo·(1+tasa). **Periodo = vencimiento más cercano a hoy** (no el primer mes). Si queda en 0: «Préstamo liquidado».
- **Pago a inversor** (ventana del PAGAR): cantidad pagada → «PAGO DE INTERESES»: **primero interés y luego capital**, nuevo capital y nuevo interés mensual; si paga de menos, «Interés pendiente». **Solo USDT** para inversores en USDT (sin pesos).
- **Confirmar pago**: escribe en el registro de pagos (`REGISTRO PRESTAMOS!U:W` FECHA, OP, CANT / `REGISTRO DE INVERSORES!U:W` OP, FECHA, CANTIDAD) en la primera fila vacía, verificando que la OP sigue siendo ese nombre y ACTIVO; aplica formato de fecha `d mmm`. **Clientes: la fecha es el vencimiento del mes que paga**; inversores: fecha del día.
- **Mensaje de cobro** «RECORDATORIO DE PAGO» para cada COBRAR, con préstamo e interés mensual.

### 2.4 ST (`#/st`)
KPIs Total de ventas, Utilidad del negocio, Ganancia personal, Caja disponible; secciones desplegables: Ganancia del negocio, Ganancia de socios y personal, Ventas por cobrar (sin liquidar), Caja y stock (aviso sin stock por ciudad), Rendimiento por ciudad.

### 2.5 Finanzas (`#/finanzas`)
Selector de mes y **años completos** («Todo 2025», «Todo 2026»…); tarjetas Ganancia/Gastos/Sobrante con enlace a la celda; **Ganancia por negocio** (NAYARSOUND, ST, PRESTAMOS, SALDOS, OTROS); **Gastos por categoría** de mayor a menor con % (categorías repetidas unificadas: CASETAS→AUTOPISTA, STREAM Y CINE→STREAMING, WIFI→INTERNET CASA, SUPERMERCADO→DESPENSA); **Evolución mensual** (líneas); avisos si las categorías no suman lo mismo que la hoja.

### 2.6 Fuentes y ajustes (`#/fuentes`)
Estado por archivo, «De dónde salen los datos», «Ajustes» (actualización automática), botón «Cerrar sesión de Google».

### 2.7 Escrituras que hace el panel (únicas permitidas)
| Acción | Dónde escribe | Verificación previa |
|---|---|---|
| Pago al DJ / Marcar pagado / Registrar pago de realizados | `PAGOS DJ!A:C` (fila de la llave o primera vacía; RAW) | La llave existe 1 vez en AGENDA Y VENTAS y es ese DJ y fecha; nunca 2 filas con la misma llave |
| Volver a ligar | `PAGOS DJ!A{fila}` | La fila aún tiene la llave vieja, la nueva no está usada y existe 1 vez |
| Confirmar pago de interés | `REGISTRO PRESTAMOS!U:W` / `REGISTRO DE INVERSORES!U:W` + formato fecha | OP = nombre y ACTIVO |
| Tareas | `TO DO › TAREAS` | La fila sigue siendo la misma tarea |
| Hábitos | `TO DO › HABITOS` | — |
| Abonos de créditos / Agregar crédito | `TO DO › [crédito]`, `CREDITOS`, nueva pestaña | — |
| **Prohibido** | `AGENDA Y VENTAS!L` y `!T` (fórmulas → `#REF!`) | — |

### 2.8 Reglas de negocio centrales (NayarSound)
- **ENTREGAR A OSVALDO**: sonido OSVALDO: total − anticipo − DJ (+ gas desde feb-2026); otro sonido: total − anticipo − DJ − ganancia del socio (50% si JORGE o PAUL).
- **Deudores** = eventos con llave en PAGOS DJ con PAGADO vacío o «NO» y REALIZADO, **más** eventos **terminados** (por hora de AMAL AGENDA, día pasado o REALIZADO) con DJ asignado y sin PAGADO=SI (aunque no tengan fila). Si no hay pago al DJ, el mensaje dice «⚠️ NO HAY REGISTRO DE PAGO DEL DJ». Si PAGOS DJ no se puede leer, se usa el RECORDATORIO DE DEUDA del DASHBOARD.
- **Evento terminado** = REALIZADO=SI, o día pasado, o hoy con inicio+TOT.HORAS ≤ ahora.
- **Por cobrar** y **Entregar semanal**: ver 2.2.

### 2.9 Fuera del panel pero del sistema
- **Mapa** (`/index.html`): páginas MAPA (PUNTOS/CUADRANTES, ciudad, periodo), DJS (con contraseña; estadísticas, generado/pagado/ganancia), TIPOS, DEMANDA (rechazos por estado); herramientas DJ CERCANO (choques de horario), OPTIMIZAR, CONVERTIR UBICACIÓN. Lee AMAL AGENDA por gviz público **por nombre de encabezado** (`A12:W5000`, demanda `W12:AH5000`) y AGENDA Y VENTAS `A1:P5000` **por posición** ⚠️.
- **API `gasto-meta` (Vercel)**: devuelve `{cuentas:[{nombre, presupuesto, gasto, moneda}], presupuesto, total, moneda, actualizado}`; presupuesto = daily_budget de campañas ACTIVAS con presupuesto de campaña + conjuntos ACTIVOS de campañas sin él (centavos/100; lifetime no cuenta). Variables en Vercel: `META_TOKEN` (varios separados por coma), `DASH_KEY`. Formatos json/html/text. ⚠️ Su código **no está en este repositorio** (solo en el deployment de Vercel; se redesplegó el 27-nov desde esta sesión).

---

## 3. Identidad visual

- **Logo**: cubo «OH» (O blanca, H roja, fondo negro) — `panel/logo-128.png` en el lateral (34 px, radio 10), `icono-64.png` favicon, `icono-180/512.png` app.
- **Tipografía**: **Inter** 400/500/600/700/800; cifras con `font-variant-numeric: tabular-nums` en montos.
- **Paleta (`:root` en panel.css)**:
  - Fondos: `--fondo #F5F7FA`, `--tarjeta #FFFFFF`, `--suave #F3F4F6`, `--borde #E5E7EB`.
  - Texto: `--tinta #111827`, `--tinta-2 #374151`, `--tenue #6B7280`, `--apagado #9CA3AF`.
  - Acento: `--azul #2563EB` (hover `#1D4ED8`, fondo `#EFF4FF`).
  - Estados: verde `#16A34A`/tinta `#15803D`/fondo `#ECFDF3` (cobrar, ganancia, ok); coral `#F0644B`/`#C2412D`/`#FEF1EE` (gastos, pagar); ámbar `#F59E0B`/`#B45309`/`#FFF7E6` (hoy, aviso medio); rojo `#DC2626`/`#B91C1C`/`#FEF2F2` (urgente, atraso, negativos).
  - Series de gráficas: `#2a78d6`, `#eb6834`, `#1baf7a`, negativo `#e34948`.
  - **Colores de ciudad** (como la hoja, `COLOR_HEX_CIUDAD` en app.js): Guadalajara `#6A0DAD` (violeta), Tepic `#1E5EFF` (azul), León `#FF9900` (naranja), Monterrey `#FF0000` (rojo) — chips rellenos con texto blanco (`chipCiudad` / `etiquetaCiudad`). En el mensaje de recordatorios de la hoja: 🟣 GDL, 🔵 Tepic, 🟠 León, 🟢 Monterrey.
- **Forma**: tarjetas blancas, radio 16 px (`--radio`), chico 10 px, sombra suave; transiciones 160 ms; lateral 256 px.
- **Componentes aprobados**: tarjeta, chip de urgencia (Hoy ámbar, Próximos azul, Cobros verde, aviso coral), fila de pendiente con ícono a la izquierda y monto+chip a la derecha, desplegables `<details>` con flecha, KPI con barra de color superior, tablas `.tabla` con `tabla-desliza`, diálogo `#detalle`, tarjetas de interés `.int-tarjeta`, bloque de resumen gris `.int-renov` con «Copiar», alerta roja `.alerta-sindj` con sirena animada (respeta reduced-motion), etiqueta de atraso roja tipo píldora, chips «Terminó» (verde) / «En curso» (azul).
- **Celular**: barra de navegación inferior, sin desplazamiento horizontal (probado a 390 px), tarjetas de finanzas en grid ícono/etiqueta/cifra con enlace de origen en renglón propio.
- **Criterios**: lo más sencillo posible, sin gráficas donde el usuario pidió lista; sin textos explicativos de más; mostrar solo lo que aporta (ocultar ceros donde se pidió).

---

## 4. Historial y decisiones

### 4.1 Hitos (panel, ver `git log -- panel`)
- **8-nov**: panel publicado, login Google, rediseño claro con lateral, ojo de privacidad, mensajes PAGOS PENDIENTES, marcar pagado, editar pago al DJ con vista previa, versión `?v=`.
- **9-nov**: tareas, WhatsApp, avisos de captura, finanzas por año y categorías, panel financiero de préstamos, ST, NayarSound operación, SINDICATO.
- **10–18-nov**: hábitos, colores de ciudad, MERCADO PAGO y BBVA, «No ha pagado interés».
- **21-nov**: créditos desde CREDITOS + «Agregar crédito», Agenda de dinero, Institucionales, inversores en tarjetas, confirmar pagos de interés, pendientes de pagos institucionales.
- **22–24-nov**: Pagas al mes, Entregar a Osvaldo semanal, limpieza de NayarSound, alerta sin DJ, último gasto, **PAGOS DJ por llave**, deudores desde PAGOS DJ.
- **25–27-nov**: resumen de renovación, días de atraso, Por cobrar, Publicidad (Meta) con presupuesto diario y mensual.
- **29-nov–2-dic**: pagos/cobros con cantidad y resumen, interés→capital en inversores, eventos terminados/en curso, terminados a cobros, días pendientes en tareas, logo OH, periodo correcto en renovaciones, fecha de vencimiento al registrar, inversores por %, «No ha pagado interés» en línea y nueva regla de atraso.

### 4.2 Errores detectados y soluciones
| Error | Causa | Solución |
|---|---|---|
| Pagos al DJ quedaban en el evento equivocado | L/T escritos a mano y Amal reordena; OP = ROW()−12 cambia | Hoja PAGOS DJ por **llave**; L/T fórmulas; el panel escribe solo PAGOS DJ |
| Pegado de valores dejaba blancos | Filtro básico en AGENDA Y VENTAS col. D | Quitar filtro, pegar, restaurar el mismo filtro |
| LET con nombres cortos → #ERROR! | Nombres reservados | Renombrar |
| Mapa no ubicaba eventos | Columnas insertadas (TIPO SONIDO, FECHA ANTICIPO) y lectura por letra | Mapa y panel leen AMAL AGENDA **por encabezado** |
| Finanzas cortadas en celular | Enlace de origen ensanchaba la columna del ícono | Área de grid propia para el enlace |
| «No ha pagado interés» vacío a inicio de mes | Regla «día de hoy > día de inicio» | Regla por vencimiento ya pasado y medio mes debido (2-dic) |
| Renovación mostraba el primer mes | Usaba FECHA INICIO | Vencimiento más cercano a hoy |
| Pago de PQ dejó interés −552 | Se registró el pago completo como interés | Registrar solo interés, cerrar OP (DIA FINAL, LIQUIDADO) y abrir OP nueva con el saldo |
| Publicidad: CSP bloqueaba la API | `connect-src` solo Google | Permitir `https://*.vercel.app` |
| Pruebas inestables (tooltips, secciones) | Scroll anchoring y carreras | `overflow-anchor: none`; esperas en pruebas |
| Escritura bloqueada por el clasificador en celdas sensibles | — | El usuario autorizó («hazlo tú») |

### 4.3 Decisiones y motivos
- **Leer la hoja, no recalcular**: el panel usa textos y fórmulas de la hoja; cuando replica una fórmula (Entregar, renovación) la copia exacta.
- **Pago al DJ manual** en PAGOS DJ (no automático), editable desde hoja o panel.
- **Cobrar a DJs al final**: aviso «espera a que termine» si tiene evento hoy.
- **Préstamos a clientes**: interés **diario** (INT.GEN DIARIO = F·H/30); renovaciones o abonos a capital crean **OP nueva**; los pagos repetidos en el registro son intereses mensuales (no se borran).
- **Créditos institucionales**: personas en REGISTRO DE INVERSORES; instituciones en la hoja TO DO; se muestran como capital vs interés; SINDICATO y BBVA quincenales.
- **Enlace de la API de Meta fijo en el código** (el usuario lo pidió, aunque el repo es público; ver riesgos).
- **Publicidad = presupuesto diario de Meta**, no lo gastado; mensual = diario × días del mes.
- **Inversores en USDT**: resúmenes solo en USDT.
- **Registrar pago de cliente con la fecha del vencimiento** del mes que paga.
- **Deudores = PAGADO vacío (o NO) + terminados sin pagar**.

### 4.4 Funcionalidades eliminadas intencionalmente (no restaurar sin permiso)
- Contraseña de acceso al panel (sustituida por Google).
- Chip «Vencido» en Inicio; tarjeta NayarSound en Inicio (la cubren los pendientes).
- Notas explicativas («los eventos se cuentan aparte…», «sobrante = ganancia…»).
- «Próximos movimientos» en préstamos; sección Capital del resumen.
- NayarSound: comparación «Mes anterior · este mes · próximo», «DJs con más eventos», «Operación mensual», «Resultado histórico», KPI «Generado del mes», gráfica «Próximos 7 días»; versión con gráfica de 12 semanas de Entregar (ahora lista de 4).
- Escritura en L/T de AGENDA Y VENTAS; columna/hoja «PAGOS DJ» vieja de primera versión; **Apps Script `pagos-dj.gs`** (añadido el 16-nov y borrado después).
- Conversión a MXN en resúmenes de inversores en USDT.
- Renglón «No ha pagado interés» (clientes) que abría ventana → ahora tarjetas en línea.
- Simplificación del SINDICATO (revertida a petición: «déjalo como estaba»).

### 4.5 Pendientes 🕓 (hablados, NO implementados)
1. **Cobrado real por semana con anticipos** por FECHA ANTICIPO (columna B de AMAL AGENDA; esperando que la empleada la llene).
2. **Renovación automática al confirmar pago con abono a capital** (cerrar OP, crear OP nueva). Hoy se hizo **a mano** para PQ (OP 196→204) y Oscar Arteaga (66→75).
3. **Publicidad de otros negocios**: requiere que el usuario dé acceso al token de Meta (o agregue otro token en `META_TOKEN`); luego separar por prefijo de cuenta.
4. **«No les he pagado interés» (inversores) en línea** como los clientes (ofrecido).
5. Línea de anticipos cobrados bajo la tarjeta semanal (ofrecido).
6. Borrar la columna V duplicada «FECHA ANTICIPO» en AMAL AGENDA (acción del usuario en su hoja).
7. Revisar EQUIVALENCIA de OP 75 (se puso 18 MXN/USDT; la fila anterior usaba ≈17.32).

### 4.6 Discrepancias y riesgos detectados (al 3-dic)
- ⚠️ **`panel/README.md` desactualizado**: dice que el panel solo escribe «SI» en la columna PAGO de AGENDA Y VENTAS y que la deuda sale del RECORDATORIO DE DEUDA; hoy escribe en PAGOS DJ y registros de préstamos, y la deuda sale de PAGOS DJ.
- ⚠️ `panel/package.json` dice «(solo lectura)»: falso.
- ⚠️ `panel/icono.svg` ya no se usa.
- ⚠️ El nombre de la prueba de inversores en `reglas.test.mjs` aún dice «INTERES RESTANTE > PAGO MES, ya pasó su día» aunque la regla cambió (la prueba sí pasa con la regla nueva).
- ⚠️ La clave `DASH_KEY` de la API de Meta está en `panel/js/publicidad.js` en un repositorio público (decisión del usuario). Cualquiera puede consultar su gasto publicitario.
- ⚠️ El código de la API `gasto-meta` vive solo en Vercel; si se pierde el deployment, no hay copia en este repositorio.
- ⚠️ El mapa lee AGENDA Y VENTAS por posición (`A1:P5000`); si se insertan columnas ahí, puede romperse.
- ⚠️ `main` está atrasada respecto a las ramas de trabajo y de Pages.
- **Funcionalidades aprobadas desaparecidas accidentalmente**: no se detectó ninguna; las 150 comprobaciones pasan. El único caso histórico fue la simplificación del SINDICATO, revertida.

---

## 5. Protocolo obligatorio para futuras actualizaciones

1. **Leer este documento** y el `git log --oneline -30`.
2. **Identificar** qué módulos, reglas (§2.3.4, §2.8), escrituras (§2.7) y pruebas se ven afectados; revisar §4.4 para no reintroducir lo eliminado.
3. **Punto de restauración** antes de cambios importantes: anotar el commit actual (`git rev-parse --short HEAD`) en la respuesta; opcional `git tag respaldo-AAAAMMDD` local. Para revertir: `git revert <commit>` (nunca reescribir historia publicada).
4. **Modificar solo lo solicitado**. No eliminar, reemplazar, ocultar ni desactivar nada existente sin autorización explícita.
5. **Nunca** escribir en `AGENDA Y VENTAS!L` ni `!T`; antes de escribir en cualquier hoja, verificar que la fila sigue siendo la misma; preferir lectura por encabezado.
6. Antes de escribir en hojas reales: leer la estructura y fórmulas de las filas vecinas y seguir el patrón existente (formato, fórmulas por fila vs. ARRAYFORMULA).
7. Tras editar CSS/JS: `node panel/herramientas/version.mjs`.
8. **Probar**: `cd panel && node --test test/*.test.mjs` y `node test/ui.check.mjs` (todas en verde; si una falla de forma intermitente, investigar, no ignorar). Añadir una comprobación nueva por cada función nueva. Revisar en ancho de celular (390 px) si hay cambios visuales.
9. **Publicar**: commit en `claude/dreamy-faraday-hbf5cy`, `git push origin claude/dreamy-faraday-hbf5cy`, luego `git fetch origin claude/index-html-modifications-j7f7ic && git merge-base --is-ancestor origin/claude/index-html-modifications-j7f7ic HEAD && git push origin HEAD:claude/index-html-modifications-j7f7ic`. No usar `main`.
10. **No inventar datos**; en mensajes al usuario: español, MXN, fechas CDMX, distinguir cero/sin dato/error.
11. **Actualizar este documento** (inventario, historial, checklist, discrepancias) después de cada cambio aprobado.

---

## 6. Checklist de verificación (regresiones)

Automatizado: `cd panel && node --test test/*.test.mjs && node test/ui.check.mjs` debe terminar en «Todas las comprobaciones pasaron». La lista manual siguiente refleja cada comprobación; úsala también al revisar con datos reales.

### Global
- [ ] Sin sesión no se consulta ni se muestra nada; «Entrar con Google» funciona; recargar con sesión vigente no pide cuenta; «Cerrar sesión» vuelve a pedirla.
- [ ] Muestra fecha y hora de actualización; indica actualización parcial; si falla, conserva datos marcados.
- [ ] Archivo sin permiso: aviso claro, sin cifras en cero; celda vacía = «Celda vacía», no $0.00.
- [ ] Ojo: importes → asteriscos, se revierte, se recuerda al recargar.
- [ ] Modo `?demo` con banda visible.
- [ ] Sin errores de JavaScript (escritorio y celular); celular con navegación inferior y sin scroll horizontal.
- [ ] Logo OH en lateral, favicon y app.

### Inicio
- [ ] Alerta «eventos por cobrar sin DJ» solo con eventos ya pasados; se despliega con la lista.
- [ ] Tareas: arriba; leer, agregar (fila al final, texto tal cual), vaciar cuadro, marcar hecha (SI + fecha), hechas agrupadas, borrar, arrastrar (mouse y dedo) guarda ORDEN y se conserva al recargar, si la fila cambió no escribe y avisa, «Pendiente hace N días».
- [ ] Hábitos: Ir al gym y Caminar 30 min; marcar guarda fecha y SI; día marcado verde; misma fila del día; desmarcar quita SI; días anteriores; semana anterior; racha.
- [ ] Pendientes: conteos Hoy / Próximos / Cobros (con monto); filtros.
- [ ] Finanzas del mes: tres cifras, equivalente por día, «Gastos registrados hasta…».
- [ ] Pagas al mes con inversores e institucionales.
- [ ] Sin tarjeta NayarSound; pendientes de pagos de créditos de los próximos días.
- [ ] Cobros: total de todas las ciudades; orden (sin evento hoy → falta pago DJ → más días).
- [ ] «No ha pagado interés» en línea: cada crédito con OP, casilla pre-llenada, resumen visible, días de atraso, no se corta a lo ancho.

### NayarSound
- [ ] Publicidad al día: presupuesto diario por ciudad, «Al mes (N días)», gastado hoy, sin cuentas en cero.
- [ ] Eventos por mes (14 columnas, actual resaltado); tooltip aparece al tocar y se oculta al deslizar.
- [ ] Desglose por ciudad y tipo; sin bloques eliminados (§4.4).
- [ ] Entregar a Osvaldo: 4 semanas.
- [ ] Por cobrar: próximo mes y siguiente.
- [ ] Agenda: DJs del primer día; día agrupado por ciudad y hora; terminados/en curso tocables.
- [ ] Recordatorio de deuda: empieza contraído, se despliega, agrupado por ciudad, total correcto.
- [ ] Detalle de deuda: mensaje PAGOS PENDIENTES, Copiar, WhatsApp (número correcto; iPhone; teléfono inválido sin botón), duración en horas, vista previa de «Enviar».
- [ ] Pago al DJ escribe en PAGOS DJ por llave, sin cerrar ventana, cursor al siguiente; Marcar pagado escribe SI en PAGADO; **solo se escribe en PAGOS DJ**.
- [ ] Evento de hoy: sección de cobro anticipado, guarda pago, resumen incluye hoy, casilla para excluirlo.
- [ ] Pagos DJ: cobros desligados con candidatos; «Ligar» cambia solo la columna A.
- [ ] Avisos de captura: contraídos, sin «vacío/fecha desordenada/hora de inicio»; DJ «buscar» por fecha.

### Panel financiero
- [ ] Pestañas Resumen, Agenda, Institucionales, Inversores, Historial; recargar se queda en la pestaña; secciones contraídas y recordadas.
- [ ] KPIs capital prestado/propio/inversores/pago mensual; grupos por color; flujo de efectivo; resultado del año.
- [ ] Agenda: 30 días por semana, semanas desplegables; préstamos activos con totales.
- [ ] Institucionales: Agregar crédito (botón, crea pestaña + CREDITOS, aparece con su capital); SINDICATO (48 quincenas, abono se guarda/borra, reparto capital/interés); MERCADO PAGO (3 de 12, siguiente pago, CAT); BBVA (48 quincenales, tasa, vencimiento); nombre desde CREDITOS.
- [ ] Inversores: un desplegable por inversión, estado del pago, moneda, alerta de liquidación, **orden por %**.
- [ ] Historial con flujo mensual.
- [ ] Cobro con mensaje para el cliente; pago a inversor con cantidad → resumen (completo, de menos, de más: interés→capital; solo USDT).
- [ ] Renovación: periodo del mes que se paga; Confirmar pago escribe U:W con **fecha de vencimiento**; queda el resumen para copiar.

### ST y Finanzas
- [ ] ST: ventas, utilidad, ganancia personal, caja; ventas sin liquidar; sin stock por ciudad; secciones desplegables.
- [ ] Finanzas: mes por defecto actual; Todo 2025 / Todo 2026; categorías ordenadas con % que suman lo mismo que la hoja; evolución mensual.

### Reglas (unit tests, `reglas.test.mjs`)
Hoy en CDMX; inferencia de año; montos con coma/punto; recordatorios (eventos, deuda, 5 días con USDT); controles; vacío/error ≠ 0; lectura por encabezado; pendientes únicos; eventos terminados/en curso hoy; teléfonos; finanzas por año; categorías; inversiones activas; hábitos; ESTADO vs PAGADO; mensaje I3; vista previa Enviar; aviso de evento hoy; sin interés (clientes e inversores); mensaje de cobro; agenda de dinero; por cobrar.

---

*Última actualización: 3-dic-2026 (generado contrastando conversación y código en `1382f5b`).*
