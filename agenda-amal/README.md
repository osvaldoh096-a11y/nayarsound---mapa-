# Agenda NayarSound: la página de Amal

Es una página sencilla para agendar y editar eventos sin abrir la hoja completa. Los datos siguen guardándose en la hoja **AMAL AGENDA**, en la tabla `TABLA AGENDA`; la página no crea otra base de datos.

- **Arriba:** un formulario para agendar un evento con todos sus datos (fecha, hora, ciudad, cliente, DJ, sonido y pagos).
- **Abajo:** los eventos de hoy en adelante, agrupados por día. Hay un buscador, filtro por ciudad y la opción de ver los últimos 7 días. Cada evento tiene **Editar** y **Ver en hoja**.
- **Arriba a la derecha:** **Abrir hoja completa**, para entrar a la hoja cuando haga falta.

## Qué hace con la hoja

- **Evento nuevo:** la tabla crece una fila al final y luego se ordena por FECHA, igual que ahora. No se insertan filas completas, así que la lista de lugares rechazados (Y:AC) no se mueve.
- **Fórmulas y formato:** REALIZADO y OP se copian de la fila de al lado, y el formato y los colores se copian de la fila anterior. No cambia ningún color de la hoja.
- **Edición:** solo se reescribe la fila de ese evento. Si alguien la cambió en la hoja mientras tanto, la página pide **Actualizar** antes de guardar, para no encimar datos.
- **Validación:** valida obligatorios, números, horas y que ciudad, DJ, sonido y tipo de evento estén en las listas de la hoja.
- **Textos:** el texto libre (nombre, domicilio, música) se guarda tal cual, aunque empiece con `=` o `+`.
- **Hojas conectadas:** las filas quedan juntas desde la 13, así que NAYARSOUND PERSONAL (IMPORTRANGE) sigue leyendo igual.

## Instalación (una sola vez, unos 10 minutos)

1. Abre el proyecto donde va a vivir la página.
   - **Si la hoja ya tiene código propio** (por ejemplo, el proyecto PAGOS), no lo toques. Crea un proyecto aparte en [script.google.com](https://script.google.com) > **Nuevo proyecto** y llámalo "Agenda NayarSound".
   - Si la hoja no tiene código, puedes usar **Extensiones > Apps Script** dentro de AMAL AGENDA.
2. En `Código.gs`, borra lo que haya y pega todo el contenido de [`Codigo.gs`](Codigo.gs).
   - En un proyecto aparte, escribe el ID de AMAL AGENDA en `ID_HOJA`, al inicio. El ID es la parte de la dirección de la hoja que va entre `/d/` y `/edit`.
3. Crea el archivo de la página: **+ > HTML**, llamado exactamente `Index`. Pega el contenido de [`Index.html`](Index.html).
4. Activa la API: en la izquierda, **Servicios > +**, elige **Google Sheets API** y presiona **Agregar** (el identificador debe quedar como `Sheets`).
5. Guarda (💾) y publica: **Implementar > Nueva implementación**.
   - Tipo: **App web**.
   - **Ejecutar como:** *Usuario que accede a la app web*.
   - **Quién tiene acceso:** *Cualquier usuario con cuenta de Google*.
   - Presiona **Implementar** y autoriza con tu cuenta.
6. Copia la **URL de la app web** y mándasela a Amal. Que la guarde en favoritos o como acceso directo en el escritorio.
   - La primera vez Google le pedirá permiso. Si sale "Google no ha verificado esta app", es porque la app es tuya: **Configuración avanzada > Ir a… (no seguro) > Permitir**.

Si el código está dentro de la hoja, al recargarla aparece el menú **🎧 Agenda**, con el enlace a la página. En un proyecto aparte no hay menú; se usa la URL.

### Quién puede usarla

La página corre con la cuenta de quien la abre. Solo funciona para quien ya tenga permiso de **edición** en AMAL AGENDA. Cualquier otra persona con el enlace verá un error y no podrá leer nada.

### Cuando cambie el código

En Apps Script, pega el código nuevo y entra a **Implementar > Administrar implementaciones > ✏️ > Versión: Nueva versión > Implementar**. La URL no cambia.

## Ajustes

Al inicio de `Codigo.gs`:

| Ajuste | Para qué |
|---|---|
| `DIAS_ATRAS` | Cuántos días hacia atrás muestra "Ver últimos días" (7). |
| `ID_HOJA` | Vacío: usa la hoja donde está instalado. Se puede poner el ID de otra hoja. |
| `OBLIGATORIOS` | Qué campos son obligatorios y su nombre en los mensajes. |

Las listas (ciudades, DJs, sonido, tipo de evento, horas extra) y sus colores se leen de los desplegables de la tabla. Si agregas un DJ en la hoja, aparece solo en la página al **Actualizar**.

## Pruebas (con datos inventados, sin tocar la hoja real)

Requisitos: Node 20 o más reciente. La revisión de la interfaz necesita además Playwright con Chromium.

```bash
node --test agenda-amal/test/servidor.test.mjs
```

```bash
node agenda-amal/test/ui.check.mjs
```

- `test/simulador.mjs` imita la hoja con la tabla, las fórmulas, el ordenamiento y la lista Y:AC, y carga `Codigo.gs` tal cual.
- `servidor.test.mjs` prueba guardar, ordenar, editar, las validaciones y que Y:AC no se mueva.
- `ui.check.mjs` abre la página en Chromium, conectada al simulador, y agenda, edita y filtra como lo haría Amal, en escritorio y en celular.
