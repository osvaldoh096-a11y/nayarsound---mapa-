# NAYARSOUND MAPA — Segundo Cerebro (copia de respaldo)

> Copia de respaldo al **22-dic-2026**. La fuente de verdad real es el Google
> Sheets: https://docs.google.com/spreadsheets/d/1u8gSso7X7Sm5D020H-0mJ0fuH8qQRLDxqCjt4bCoPVU/edit
> Si este archivo difiere del Sheets, **manda el Sheets**.
>
> Esto es el segundo cerebro del proyecto **MAPA (`index.html`)**, independiente
> del de `panel/` (`SEGUNDO_CEREBRO.md`, otro Google Sheets) y de `tienda/`.

## CONTEXTO

- **Qué es:** "MAPA OPERATIVO NAYARSOUND", app de una sola página (`index.html`)
  para una empresa de sonido/DJs para eventos. Páginas: MAPA (vistas
  PUNTOS/CUADRANTES + herramientas DJ CERCANO/OPTIMIZAR ASIGNACIONES/CONVERTIR
  UBICACIÓN), DJS (con contraseña), TIPOS, DEMANDA.
- **Usuario:** Osvaldo (dueño del negocio), único usuario real. Español de
  México, montos en MXN, fechas en es-MX.
- **Arquitectura:** archivo HTML único (sin build, sin framework, JS estilo
  ES5), publicado por GitHub Pages. Sin backend ni base de datos propia. Lee
  Google Sheets por el endpoint público gviz/tq (JSONP), **solo lectura**.
  Mapas con Leaflet 1.9.4 + leaflet.markercluster 1.5.3 (CDN unpkg), tiles de
  OpenStreetMap. Rutas reales con OpenRouteService (API key embebida, nivel
  gratis).
- **Repositorio:** `github.com/osvaldoh096-a11y/nayarsound---mapa-` — mismo
  repo que `panel/` (dashboard financiero) y `tienda/` (tienda PLACEX), 3
  proyectos independientes.
- **Rama de trabajo y publicación:** `claude/index-html-modifications-j7f7ic`
  (se trabaja Y se publica directo ahí, a diferencia de `panel/`). GitHub
  Pages sirve el repo desde la raíz de esta rama. No usar `main` (atrasada).
- **Ojo:** otras sesiones de Claude trabajan en paralelo en este mismo repo.
  Siempre `git fetch` + revisar divergencia antes de `push`.

## FUNCIONALIDADES

| ID | Nombre | Descripción | Estado | Notas |
|---|---|---|---|---|
| MAPA-01 | MAPA / PUNTOS | Eventos de AGENDA como puntos en el mapa, clusterizados. | ACTIVA | |
| MAPA-02 | CUADRANTES | Divide la ciudad en 4 cuadrantes para ver distribución de eventos/DJs. | ACTIVA | |
| MAPA-03 | DJ CERCANO | Sugiere el DJ libre más cercano (ruta real por calle, OpenRouteService). Detecta choques de horario. | ACTIVA | |
| MAPA-04 | OPTIMIZAR ASIGNACIONES | Sugiere reasignar DJs para minimizar distancia total, respetando BLOQUEADO. | ACTIVA | |
| MAPA-05 | CONVERTIR UBICACIÓN | Convierte link de Apple/Google Maps o coordenadas a formato pegable en AGENDA. | ACTIVA | |
| DJS-01 | Página DJS | Por DJ: eventos, generado, pagado, ganancia (hoja "AGENDA Y VENTAS"). | ACTIVA | Pide contraseña `12345` (no es seguridad real). |
| DJS-02 | TIPOS | Igual que DJS pero agrupado por TIPO EVENTO. | ACTIVA | Comparte dropdowns CIUDAD/PERIODO con DJS. |
| DEM-01 | DEMANDA | Solicitudes rechazadas agregadas por estado: TOP 5 + mapa de burbujas. | ACTIVA | Excluye del TOP 5: JALISCO, GUANAJUATO, NAYARIT (ya con servicio). |
| DEM-02 | Fusión CDMX + Edomex | Cuentan como una sola entrada en TOP 5/mapa agregado. | ACTIVA | `DEMAND_STATE_MERGES`, extensible. |
| DEM-03 | Resolución de estado por coordenada | Solo por punto-en-polígono (GeoJSON 32 estados), nunca por texto. | ACTIVA | Decisión deliberada. |
| DEM-04 | Resolución de estado por MUNICIPIO (respaldo) | Si falta coordenada, catálogo de ~2,249 municipios no ambiguos. | ACTIVA | Los ~88 ambiguos no se resuelven (no se adivina). |
| DEM-05 | "Datos por revisar" | Badge/modal con desglose de solicitudes sin ubicar del todo. | ACTIVA | |
| DEM-06 | Filtro de periodo | GLOBAL/1/2/3/6 MESES/1 AÑO. | ACTIVA | |
| GEN-01 | Recordar página activa | Vuelve a TIPOS/DEMANDA tras refresh; DJS siempre repide contraseña. | ACTIVA | localStorage. |
| GEN-02 | Tema visual | Azul profesional (#3b82f6) en vez de cian neón. | ACTIVA | |
| GEN-03 | Scroll móvil DEMANDA | Scroll completo en celular (mapa + panel + TOP 5). | ACTIVA | |
| DEM-07 | CUADRANTES dentro de modo estado | Dentro de "modo estado" de DEMANDA, botón "◱ Cuadrantes" que alterna entre puntos y 4 zonas (NO/NE/SO/SE) con conteo de solicitudes. | ELIMINADA | Se intentó 2 veces (reencuadre al estado completo, luego dividir el viewport actual) y ninguna resolvió lo que el usuario necesitaba; retirada a su pedido explícito el 22-dic-2026. No reintroducir sin que el usuario vuelva a pedirlo y aclare exactamente qué zona/acción debe disparar el cuadrante. |

## REGLAS

- **Nunca escribir en Google Sheets.** `index.html` solo lee (gviz/tq de solo
  lectura). Nunca usar herramientas de escritura contra `SHEET_ID` o
  `VENTAS_SHEET_ID`.
- **Sin backend, sin API de pago.** Archivo estático. Únicas llamadas
  externas: gviz de Sheets (público), OpenRouteService (gratis), tiles OSM,
  CDN Leaflet.
- **No inventar datos.** Nunca adivinar estado/ciudad/DJ cuando el dato es
  ambiguo o falta. Distinguir cero / sin dato / error.
- **Centralizar configuración.** Evitar listas de excepciones gigantes; usar
  catálogos completos y centralizados cuando hacen falta.
- **Rangos de lectura sin límite de fila fijo.** Notación abierta (`'A12:W'`,
  sin número final), nunca `'...5000'`.
- **Las columnas de las hojas del usuario cambian seguido.** El usuario
  agrega columnas sin avisar (ya pasó 3+ veces). Siempre verificar el layout
  real (Sheets API) antes de asumir un índice de columna. Preferir resolver
  por NOMBRE de encabezado.
- **Un "Filtro" (no "Vista de filtro") de Sheets oculta filas para la app
  también.** Si "faltan datos", revisar primero `basicFilter` activo. La
  solución es que el usuario use "Vista de filtro", no un cambio de código.
- **Pruebas antes de cada commit.** Chequeo de sintaxis + Playwright headless
  (Chromium en `/opt/pw-browsers`, mockeando gviz) cubriendo las páginas
  tocadas.
- **`panel/` y `tienda/` son proyectos aparte** en el mismo repo, cada uno con
  su propio protocolo (o ninguno). No mezclar.
- **Commits y rama:** trabajar y publicar directo en
  `claude/index-html-modifications-j7f7ic`. `git fetch` + comparar con
  `origin` antes de cada push.
- **No tocar Horas Extra / GANANCIA sin confirmar con el usuario** — ya hubo
  un ciclo de ida y vuelta por no verificar con datos reales primero.

## DATOS Y FUENTES

| Hoja | ID / Rango | Qué contiene | Notas |
|---|---|---|---|
| AGENDA (principal) | `SHEET_ID = 1FKaobilQ1HNHXntMxnFgoPld5In4dwSNsQgt-78yk4o`, pestaña "AGENDA" | Eventos + tabla aparte de solicitudes rechazadas | Encabezados fila 12. Layout cambia seguido. |
| AGENDA | `DATA_RANGE = 'A12:W'` (por nombre de encabezado) | CIUDAD, DJ, FECHA, COORDENADAS, BLOQUEADO, etc. | Usado por `loadEvents()` y `AGENDA_STATS_RANGE`. |
| AGENDA | `DEMAND_RANGE = 'X12:AI'` (por nombre de encabezado) | Tabla "LUGARES A LOS QUE SE HA RECHAZADO EL SERVICIO": FECHA, ESTADO, MUNICIPIO, FECHA NEGADA, COORDENADAS | A dic-2026 vive aprox. en X-AB. Reverificar si falla. |
| AGENDA | Pestaña "DATA", `DJS_RANGE = 'P3:R'` | Roster de DJs: CIUDAD, NOMBRE, COORDENADAS | Sin columna de estado. |
| AGENDA Y VENTAS (aparte) | `VENTAS_SHEET_ID = 1wMaqW1iCiL8Lv4u-6Txd_m662xSmjzqzcXB_NzYK0qg`, pestaña "AGENDA Y VENTAS" | DJ, CIUDAD, FECHA, TIPO EVENTO, TOTAL EVENTO, pagado, GANANCIA 2, REALIZADO | Solo usada por DJS y TIPOS. |
| AGENDA Y VENTAS | `VENTAS_RANGE = 'A1:P'`, headers=0 | — | Solo REALIZADO=SI. GANANCIA = columna "GANANCIA 2" tal cual. |
| AGENDA Y VENTAS | Puede tener "Filtro" compartido activo | — | Ya ocultó la mayoría de las filas una vez. |
| Catálogo embebido | `var MUNICIPIO_TO_ESTADO` (~2,249 entradas) | Pares municipio→estado sin ambigüedad | De `mx-codigos-postales@2.0.0` (SEPOMEX/INEGI), extraído por parseo de texto sin ejecutar el paquete. |

## HISTORIAL (hitos principales)

Ver pestaña HISTORIAL del Google Sheets para el detalle completo con commits.
Resumen: DJ CERCANO y OPTIMIZAR ASIGNACIONES (sep-2026) → CONVERTIR UBICACIÓN
→ página DJS → página DEMANDA completa (oct-2026, resolución por coordenada,
TOP 5) → ajustes de zoom/diseño → "datos por revisar" clickeable → ida y
vuelta de la fórmula de GANANCIA (lección: verificar con datos reales) →
tema visual azul → filtros de periodo → recordar página activa → página
TIPOS → contraseña en DJS → varios fixes de columnas corridas (TIPO SONIDO,
FECHA ANTICIPO, FACTURA) → fixes de scroll móvil en DEMANDA → fusión CDMX +
Edomex → quita límite de fila 5000 → resolución de estado por municipio →
CUADRANTES dentro de "modo estado" de DEMANDA (agregada y luego eliminada por
completo a pedido del usuario, dic-2026).

## PENDIENTES

- Completar coordenadas de ~70 solicitudes de DEMANDA de diciembre 2026
  (hoy cuentan en el ranking vía municipio, pero no se grafican como punto).
- 88 municipios ambiguos (ej. "Benito Juárez") no se resuelven solos — no
  adivinar si se reportan más casos así.
- Revisar si el alcance de `panel/CLAUDE.md` cambia en el futuro.
- GANANCIA 2 puede volver a parecer "inconsistente" al usuario (en realidad
  incluye comisión de sonido subcontratada cuando aplica) — releer HISTORIAL
  antes de tocar la fórmula si se reporta de nuevo.
- Mantener este segundo cerebro al día con cada cambio real en `index.html`.
