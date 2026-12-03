# Instrucciones para Claude en este repositorio

**Antes de cualquier cambio, lee completo `SEGUNDO_CEREBRO.md`** (raíz del repo). Es la memoria del proyecto: arquitectura, hojas de Google con sus columnas, funcionalidades aprobadas, reglas de negocio, lo eliminado a propósito, pendientes y el checklist de regresiones.

Reglas que nunca se rompen (detalle en el §5 del segundo cerebro):

- Modifica **solo lo que se pidió**. No elimines, reemplaces, ocultes ni desactives funcionalidades existentes sin autorización explícita del usuario. No reintroduzcas lo de «Funcionalidades eliminadas intencionalmente».
- Identifica antes qué módulos, reglas, escrituras y pruebas se ven afectados. Anota el commit actual como punto de restauración antes de cambios importantes.
- **Nunca escribas en `AGENDA Y VENTAS!L` ni `!T`** (son fórmulas). Antes de escribir en cualquier hoja, verifica que la fila sigue siendo la misma y sigue el patrón de las filas vecinas.
- No inventes datos; distingue cero / sin dato / error. Español de México, MXN, fechas y «hoy» en hora de Ciudad de México.
- Tras editar CSS/JS del panel: `node panel/herramientas/version.mjs`.
- Pruebas obligatorias, todas en verde: `cd panel && node --test test/*.test.mjs && node test/ui.check.mjs`. Agrega una comprobación por cada función nueva.
- Trabaja en `claude/dreamy-faraday-hbf5cy`; publica empujando la misma historia a `claude/index-html-modifications-j7f7ic` (GitHub Pages). No uses `main`.
- **Después de cada cambio aprobado, actualiza `SEGUNDO_CEREBRO.md`** (inventario, historial, pendientes, discrepancias y checklist).
