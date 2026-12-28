# Instrucciones para Claude en este repositorio

Este repositorio aloja **3 proyectos independientes** que no comparten protocolo,
rama de trabajo ni segundo cerebro entre sí:

- **`panel/`** (dashboard financiero personal) — ver su sección más abajo.
- **`tienda/`** (tienda PLACEX, estática) — sin segundo cerebro, sin protocolo especial.
- **Raíz del repo / `index.html`** (MAPA OPERATIVO NAYARSOUND) — ver la sección
  "MAPA (index.html)" al final de este archivo.

Si el cambio pedido toca `index.html`, sigue la sección "MAPA (index.html)", NO
la de `panel/` (aunque esté primero en este archivo). Si toca `panel/`, sigue
esa sección y no la de MAPA.

## Fuente de verdad: Google Sheets «SEGUNDO CEREBRO - DASHBOARD PERSONAL»

- ID: `1mc7_T64ZbbQMzqSRdBmVMnc8KeweA77WKhUr2-jg1Dg`
- URL: https://docs.google.com/spreadsheets/d/1mc7_T64ZbbQMzqSRdBmVMnc8KeweA77WKhUr2-jg1Dg/edit
- Pestañas: `CONTEXTO`, `FUNCIONALIDADES` (cada una con ID único: GLB, INI, NS, PF, ST, FIN, AJ, MAPA, API, DEL), `REGLAS`, `CONEXIONES`, `DISEÑO`, `HISTORIAL`, `PENDIENTES`, `CHECKLIST`.
- Se consulta con el conector de Google Sheets (`get_values`, p. ej. `CONTEXTO!A1:C60`, `FUNCIONALIDADES!A1:I200`).
- `SEGUNDO_CEREBRO.md` (raíz del repo) es solo una **copia de respaldo** al 3-dic-2026. Si difiere del Google Sheets, manda el Google Sheets.

## Protocolo permanente (obligatorio en cada cambio)

1. **Consulta el segundo cerebro** (Google Sheets) antes de actualizar el dashboard: como mínimo CONTEXTO, FUNCIONALIDADES, REGLAS, CONEXIONES y PENDIENTES; además las pestañas que toque el cambio.
2. **Identifica las funcionalidades afectadas** por su ID (y sus reglas, conexiones y pruebas).
3. **No elimines ni desactives** funcionalidades sin autorización explícita del usuario. No reintroduzcas las marcadas ELIMINADA.
4. **Verifica después de modificar**: pruebas en verde y los renglones del CHECKLIST de los IDs afectados.
5. **Actualiza el segundo cerebro** después de cada cambio aprobado (FUNCIONALIDADES, REGLAS, CONEXIONES, DISEÑO, PENDIENTES, CHECKLIST según aplique). Los IDs nunca se reutilizan; lo eliminado se marca ELIMINADA, no se borra.
6. **Registra el cambio en HISTORIAL** (fecha, tipo, cambio, IDs, commit, notas).
7. **Si no puedes acceder al segundo cerebro** (sin conector de Google Sheets, sin permiso o error de lectura): **detén la modificación y avisa al usuario**. No trabajes con la copia `.md` como sustituto.

## Reglas que nunca se rompen

- Modifica **solo lo que se pidió**. Anota el commit actual como punto de restauración antes de cambios importantes.
- **Nunca escribas en `AGENDA Y VENTAS!L` ni `!T`** (son fórmulas). Antes de escribir en cualquier hoja, verifica que la fila sigue siendo la misma y sigue el patrón de las filas vecinas.
- No inventes datos; distingue cero / sin dato / error. Español de México, MXN, fechas y «hoy» en hora de Ciudad de México.
- Tras editar CSS/JS del panel: `node panel/herramientas/version.mjs`.
- Pruebas obligatorias, todas en verde: `cd panel && node --test test/*.test.mjs && node test/ui.check.mjs`. Agrega una comprobación por cada función nueva.
- Trabaja en `claude/dreamy-faraday-hbf5cy`; publica empujando la misma historia a `claude/index-html-modifications-j7f7ic` (GitHub Pages). No uses `main`.

---

# MAPA (index.html) — proyecto aparte, su propio segundo cerebro

Esta sección aplica **solo** a cambios en `index.html` (la app "MAPA OPERATIVO
NAYARSOUND", publicada en la raíz de GitHub Pages). NO aplica a `panel/` ni a
`tienda/`, y el protocolo de `panel/` de arriba NO aplica aquí.

## Fuente de verdad: Google Sheets «NAYARSOUND MAPA — Segundo Cerebro»

- ID: `1u8gSso7X7Sm5D020H-0mJ0fuH8qQRLDxqCjt4bCoPVU`
- URL: https://docs.google.com/spreadsheets/d/1u8gSso7X7Sm5D020H-0mJ0fuH8qQRLDxqCjt4bCoPVU/edit
- Pestañas: `CONTEXTO`, `FUNCIONALIDADES` (IDs: MAPA-xx, DJS-xx, DEM-xx, GEN-xx), `REGLAS`, `DATOS Y FUENTES`, `HISTORIAL`, `PENDIENTES`.
- Se consulta con el conector de Google Sheets (`get_values`, p. ej. `CONTEXTO!A1:C40`).
- `MAPA_SEGUNDO_CEREBRO.md` (raíz del repo) es solo una **copia de respaldo** al
  22-dic-2026. Si difiere del Google Sheets, manda el Google Sheets.

## Protocolo permanente (obligatorio en cada cambio a index.html)

1. **Consulta el segundo cerebro** antes de modificar `index.html`: como mínimo
   CONTEXTO, FUNCIONALIDADES, REGLAS y DATOS Y FUENTES; además las pestañas que
   toque el cambio.
2. **Identifica las funcionalidades afectadas** por su ID en FUNCIONALIDADES.
3. **No elimines ni desactives** una funcionalidad existente sin autorización
   explícita del usuario.
4. **Verifica después de modificar**: chequeo de sintaxis + pruebas de
   Playwright relevantes (ver pestaña REGLAS) ANTES de hacer commit.
5. **Actualiza el segundo cerebro** después de cada cambio con impacto real
   (FUNCIONALIDADES/REGLAS/DATOS Y FUENTES/PENDIENTES según aplique).
6. **Registra el cambio en HISTORIAL** (fecha, tipo, cambio, commit(s)).
7. **Si no puedes acceder al segundo cerebro**: avisa al usuario explícitamente
   antes de seguir — no asumas de memoria que el código sigue igual.

## Reglas que nunca se rompen (MAPA)

- **Nunca escribas en las Google Sheets del usuario** (`SHEET_ID` /
  `VENTAS_SHEET_ID`): `index.html` solo LEE, vía el endpoint público gviz.
- Sin backend ni API de pago. Archivo estático publicado por GitHub Pages.
- No inventes datos: el estado de una solicitud de DEMANDA se resuelve solo
  por coordenada o, en su falta, por municipio NO ambiguo — nunca se adivina.
- Las columnas de las hojas del usuario **cambian seguido** sin avisar —
  reverifica el layout real (vía Sheets API) antes de asumir un índice fijo.
  Ya pasó varias veces (ver HISTORIAL del segundo cerebro de MAPA).
- Un «Filtro» (no «Vista de filtro») activo en una hoja del usuario oculta
  filas para la app también — si los números se ven muy bajos, revisa primero
  si hay un `basicFilter` activo antes de asumir un bug de código.
- Trabaja y publica directo en `claude/index-html-modifications-j7f7ic` (a
  diferencia de `panel/`, que usa una rama de trabajo separada). `git fetch`
  y compara con `origin` antes de cada push — puede haber otra sesión de
  Claude trabajando en paralelo en este mismo repo.
