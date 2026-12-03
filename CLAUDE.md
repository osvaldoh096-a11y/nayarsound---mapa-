# Instrucciones para Claude en este repositorio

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
