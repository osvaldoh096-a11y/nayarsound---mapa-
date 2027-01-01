# Agenda NayarSound: la página de Amal

Es una página sencilla para agendar y editar eventos sin abrir la hoja completa. Los datos siguen guardándose en la hoja **AMAL AGENDA**, en la tabla `TABLA AGENDA`; la página no crea otra base de datos.

- **Arriba:** los bloques de la hoja: Datos para DJ y Recordatorios, con el mismo texto que arman sus fórmulas, listo para copiar.
- **En medio:** un formulario para agendar un evento con todos sus datos. La fecha se puede escribir con palabras ("5 junio", "mañana").
- **Abajo:** una tabla como la de la hoja, con los eventos de hoy en adelante y los colores de ciudades y DJs. Dos pestañas: **EVENTOS** (de hoy en adelante) y **FINALIZADOS** (los realizados de **todo el mes pasado** y de lo que va del mes actual, el más reciente arriba; clic para editarlos. Ej.: en enero se ve todo diciembre y lo de enero que ya terminó; en febrero, todo enero y lo de febrero). En FINALIZADOS, debajo de la hora de cada evento hay un selector de **horas extra** (la lista de la hoja: +1 a +5 h; «Extra» = ninguna): al elegir se guarda solo esa celda, sin abrir el formulario. Arriba de la hora, cada finalizado tiene su **identificador** corto: el día y su número ese día por hora (**22-3** = día 22, el 3º evento). Sirve para decir «revisa el 22-3»: escrito en Buscar (también «#22-3») muestra ese evento, en cualquier pestaña; si ese número existe en los dos meses (22 dic y 22 ene), salen los dos y la fecha dice cuál es cuál. No se escribe en la hoja: sale de la fecha y la hora, así que no cambia cuando la hoja se reordena (solo si se agrega, quita o cambia de hora un evento de ese mismo día). En FINALIZADOS, el botón de **copiar** (⧉) de cada evento copia su **resumen completo** para revisar la captura: identificador, fecha, horario, horas extra, ciudad, DJ, sonido, tipo, cliente, teléfono, domicilio y música; luego el dinero (total, gasolina, IVA si hay factura, anticipo con su fecha, resta y lo que se cobra con gasolina e IVA) y al final **⚠️ REVISAR** con lo que falta o no cuadra (obligatorios vacíos, DJ en BUSCAR o fuera de la lista, teléfono sin 10 dígitos, total en $0, anticipo mayor al total, anticipo sin fecha, gasolina de Guadalajara, etc.), o «Sin pendientes». En EVENTOS ese botón sigue copiando el resumen para el DJ. Los eventos van agrupados por mes: toca el mes para abrirlo o cerrarlo (al entrar solo está abierto el mes actual; al buscar se abren). Hay buscador, filtro por ciudad y la opción de ver los últimos 7 días. Clic en un evento para editarlo; al editar aparecen **ELIMINAR** (pide confirmar) y **POR REAGENDAR** (ver abajo).
- **Arriba a la derecha:** **Hoja completa**, para entrar a la hoja cuando haga falta.
- **Se actualiza sola:** vuelve a leer la hoja cada 2 minutos mientras está abierta (y al regresar a la pestaña), sin borrar lo que se esté escribiendo.

## DJ CERCANO (como en el MAPA)

Junto al DJ del formulario está **📍 CERCANO**. Con la fecha, el inicio, las horas y la ubicación del evento (Coordenadas, o un link de Google Maps en Domicilio, también corto), muestra los DJs de esa ciudad ordenados por **tiempo de manejo real** y si están **DISPONIBLE**, **OCUPADO** (choca de horario, con 60 min de traslado) o en su **2º EVENTO** del día (con el tiempo que le queda). Tocar uno lo pone como DJ del evento; ↗ abre la ruta en Google Maps.

- Los DJs y sus ubicaciones salen de la pestaña **DATA**, columnas P:R (CIUDAD, NOMBRE, COORDENADAS), desde la fila 3. Si una ciudad no tiene DJs ahí, se muestran todos y se avisa. Esa lista se arregla desde la pestaña **DJs** (abajo).
- La ruta real se calcula con OpenRouteService. Su clave **no va en el código**: en Apps Script, **Configuración del proyecto (⚙️) > Propiedades de la secuencia de comandos > Agregar propiedad**, nombre `ORS_KEY` y de valor la clave. Sin clave (o si falla) se usan OSRM y Google; solo si nada responde, la línea recta, y lo dice.

## MAPA (para planear antes de agendar)

Pestaña **Mapa**, junto a Eventos y Finalizados, con la misma estética del MAPA (oscuro, panel «Asignación de DJ» a la derecha). Se elige un día y salen en el mapa los **eventos de ese día** (puntos azules con su hora y DJ; los que no tienen ubicación no salen) y los **DJs de DATA**: **verde = disponible**, **rojo = en evento**. Un recuadro arriba del mapa dice cuántos hay de cada color y a qué momento se refiere:

- **Sin hora de inicio, hoy:** ahora mismo (tiempo real; cuenta también un evento de anoche que sigue). Se pone al día solo cada 2 minutos.
- **Con hora de inicio:** a esa hora del día elegido, igual que DJ CERCANO (con 1 h de traslado entre eventos).
- **Otro día sin hora:** en rojo los que tienen evento ese día.

**En el mapa no se toca nada:** los puntos y nombres solo se ven (se puede mover y acercar el mapa). Todo se hace desde el panel.

- La ubicación del evento que se planea se **pega en «Ubicación del evento»** (coordenadas o un link de Maps): sale el punto amarillo y la **ciudad detectada**. Tocar el mapa o arrastrar el punto no cambia la ubicación (así no se mueve por accidente).
- **📍 DJ CERCANO** ordena a los DJs por tiempo de manejo y dice si están libres, ocupados o en su 2º evento; dibuja la ruta del #1. Tocar otro DJ de la lista dibuja la suya.
- **Panel desplegable:** tocar el título «ASIGNACIÓN DE DJ» (o su flecha) oculta el panel para ver el mapa completo, y tocarlo otra vez lo muestra. Se abre solo al salir resultados.
- El mapa es de OpenStreetMap (Leaflet).

**Ruta por calle:** primero OpenRouteService (con la clave `ORS_KEY`); si falla o no hay clave, OSRM (calles de OpenStreetMap, sin clave) y luego Google (el servicio Maps de Apps Script). Solo si los tres fallan se usa la línea recta, con aviso en rojo.

**Ciudad:** siempre se detecta por la ubicación: la zona donde cae (Tepic, Guadalajara, León, Querétaro, Monterrey) o, si está afuera, la ciudad más cercana. DJ CERCANO **solo ofrece DJs de esa ciudad**, nunca de otra: si la ciudad no tiene DJs con ubicación en DATA, lo dice y no muestra lista (se agregan en la pestaña DJs). En el formulario, si aún no hay ciudad, DJ CERCANO la pone sola.

## LUGARES RECHAZADOS (en la pestaña Mapa)

Botón **ANOTAR RECHAZO**, debajo de «Optimizar». Sirve para los eventos que no se dieron: los anota en la lista **«Lugares a los que se ha rechazado el servicio»** de la hoja (columnas Y:AC), igual que se hacía a mano.

- Se escriben a mano el **estado** (sugiere los 32 estados) y el **municipio** (opcional). La ubicación del mapa no se usa.
- **Fecha del registro**: hoy, salvo que se cambie (por ejemplo, para anotar uno de ayer). No puede ser después de hoy.
- **ANOTAR EN LA HOJA** escribe un renglón al final de la lista: FECHA (la del registro), ESTADO y MUNICIPIO. FECHA NEGADA y COORDENADAS quedan vacías. Todo va en mayúsculas sin acentos, como en la hoja (la Ñ se queda). «Michoacán de Ocampo» queda como MICHOACAN y «CDMX» como CIUDAD DE MEXICO.
- Dice en qué fila quedó y tiene **DESHACER**, que borra ese renglón solo si nadie lo cambió en la hoja. Después de anotar se limpian los campos para el siguiente.
- **Qué toca en la hoja:** solo esas celdas, más el formato de número de FECHA (para que se vea como «28-12»). Colores, la tabla de eventos y el resto de la lista no se tocan. La lista se encuentra por sus encabezados (FECHA, ESTADO, MUNICIPIO, FECHA NEGADA, COORDENADAS), a la derecha de la tabla. Si se acaban las filas de la hoja, se agregan 200.

## DJs (pestaña DJs)

Pestaña **DJs**, junto a Mapa: la lista de la pestaña **DATA** (P:T = CIUDAD, NOMBRE, COORDENADAS, SONIDO, TELEFONO, encabezados en la fila 2), agrupada por ciudad, con filtro por ciudad. De esa lista salen DJ CERCANO, OPTIMIZAR y los DJs del mapa.

- **＋ AGREGAR DJ:** ciudad, nombre, ubicación de su casa (coordenadas «20.67, -103.35» o un link de Google Maps, también corto), sonido (MACKIE, ALIEN18, OMEGA o ninguno) y teléfono (opcional, mínimo 10 dígitos). Se anota junto a los DJs de su ciudad. Las ciudades en pausa no salen para agregar.
- **Si el nombre es nuevo**, también se agrega (sin color) a la lista desplegable de DJ de la tabla, para poder asignarle eventos. Las demás opciones y sus colores no se tocan. Desde que está en DATA, sale con los DJs de su ciudad al agendar.
- **EDITAR:** cambia cualquier dato. Si se cambia de ciudad, pasa con los de esa ciudad.
- **QUITAR:** pide confirmar. Sale de la lista de DATA y los de abajo suben. Sus eventos no cambian y sigue en la lista desplegable de la agenda (está en eventos pasados).
- **Qué toca:** solo los valores de DATA!P3:T500 (nada de formato ni de las otras columnas de DATA) y, si el DJ es nuevo, una opción más en la lista de DJ. Si la lista cambió en la hoja mientras tanto, no pisa nada: avisa y la vuelve a leer. No pone dos veces el mismo DJ en una ciudad.

## POR REAGENDAR (reservas abiertas)

Clientes que dieron apartado pero aún no tienen fecha, o que cancelaron y quieren otra. Así no se apartan fechas falsas en la agenda (como los eventos «BUSCAR» de fin de año). Solo se guarda lo que no cambia: **nombre, teléfono y apartado** (y una nota opcional). Fecha, lugar, DJ, horario y total se ponen al reagendar.

- **＋ AGREGAR** (en la pestaña): nombre, teléfono y apartado. Si hay apartado, su fecha es hoy. No deja repetir un teléfono que ya espera.
- **Desde un evento:** al editarlo, junto a ELIMINAR, está **POR REAGENDAR**. Pide una nota opcional. El evento sale de la agenda igual que con ELIMINAR (los de abajo suben y la tabla se acorta) y en la lista quedan su nombre, teléfono, apartado y la fecha en que se dio.
- **Pestaña «Por reagendar»** (en celular dice «Reagendar»), con un numerito de cuántos esperan (naranja si alguno lleva **30 días o más**). Cada cliente en un renglón: nombre, WhatsApp, apartado y días esperando. Arriba, el total de apartados.
- **REAGENDAR:** abre el formulario como evento nuevo con nombre, teléfono y apartado ya puestos. Se llena lo demás y se toca **AGENDAR**: queda en la agenda y sale de la lista.
- **CANCELAR:** si ya no se hace, pregunta qué pasó con el apartado (**SE DEVOLVIÓ** o **SE QUEDÓ**). No se borra: queda como CANCELADO en «Ver cancelados». **VOLVER** lo regresa por si fue un error.
- **Qué toca:** la pestaña POR REAGENDAR la crea sola la primera vez (fila 1: ESTADO, DESDE, NOMBRE, TELEFONO, ANTICIPO, FECHA ANTICIPO, NOTA, ANTICIPO FINAL, CIERRE). La tabla de la agenda, sus colores y la lista de rechazos no cambian. Lo que está en la lista no cuenta en las ventas de PERSONAL (no está en la tabla). Si la tabla o la lista cambiaron mientras tanto, no pisa nada: avisa.

## OPTIMIZAR ASIGNACIONES (en la pestaña Mapa)

Botón **OPTIMIZAR**, debajo de «Buscar DJ más cercano». Abre su propio panel (y cierra el de DJ CERCANO). Revisa los eventos **ya agendados** y sugiere qué DJs convendría intercambiar para manejar menos. **Solo sugiere: nunca escribe en la hoja.**

- Se elige el período (**7, 15 o 30 días**, de entrada 15) y se toca **ANALIZAR ASIGNACIONES**. Cada vez se vuelve a leer la hoja y se recalcula todo (la lista de eventos también se actualiza).
- Muestra el período, cuántos eventos se analizaron, los km de la asignación actual y de la optimizada, el ahorro y cuántos reacomodos. Debajo, los reacomodos de mayor a menor ahorro: ciudad, fecha, «DJ actual → DJ propuesto», km antes → después y el ahorro. Si ninguno ahorra al menos 3 km, lo dice.
- **Cómo decide:** compara solo eventos de la misma fecha y ciudad. Los candidatos son los DJs de DATA de esa ciudad. Calcula los km por calle de cada evento a cada DJ con OpenRouteService (la misma clave `ORS_KEY` de DJ CERCANO, una llamada por grupo) y busca la combinación con menos km en total (algoritmo húngaro).
- **No se analizan** (y se dice cuántos): los BLOQUEADO (se quedan con su DJ, y ese DJ no se propone para otro evento ese día), los que tienen un DJ que no está en DATA o BUSCAR, y los que no tienen ubicación (su DJ también sigue ocupado ese día). Un DJ que ese día trabaja en otra ciudad tampoco se propone.
- **Intercambios:** si el DJ propuesto para un evento sale de otro, los cambios se sugieren juntos («INTERCAMBIO») y el mínimo de 3 km se mide con el ahorro de todo el intercambio. Así nunca se sugiere un DJ que se quedaría en dos lugares.
- **DJ con dos eventos el mismo día** (tarde y noche): puede seguir con los dos. Nadie queda con más eventos de los que ya tenía, y un DJ libre puede tomar uno.
- **Si OpenRouteService falla** (cuota, red o sin clave), ese grupo usa la línea recta, sin reintentar, y se avisa en rojo cuáles.
- **Ajustes:** al inicio del bloque OPTIMIZAR en `Codigo.gs`: `PERIODOS` (7, 15, 30), `PERIODO_INICIAL` (15), `UMBRAL_KM` (3) y `MAX_LINKS` (links cortos de Maps que se resuelven por análisis).

## Qué hace con la hoja

- **Evento nuevo:** la tabla crece una fila al final y luego se ordena por FECHA, igual que ahora. No se insertan filas completas, así que la lista de lugares rechazados (Y:AC) no se mueve.
- **Eventos que quedaron debajo de la tabla** (por ejemplo, pegados a mano en la hoja): al abrir la agenda o al guardar, la tabla crece para incluirlos, así se ven y se puede seguir agregando. Sus datos y colores no se tocan; solo se les ponen REALIZADO y OP si les faltan. Si debajo hay algo sin FECHA, no se toca y el aviso dice qué fila revisar.
- **Eliminar:** el evento sale de la tabla, los de abajo suben y la tabla queda un renglón más corta. Solo se mueven las columnas de la tabla (B:W); Y:AC no se toca. OP se recorre solo (es `=ROW()-12`). Si el evento cambió en la hoja mientras se editaba, no borra nada y pide actualizar.
- **Por reagendar:** igual que Eliminar en la tabla, pero antes anota nombre, teléfono y apartado en la pestaña POR REAGENDAR (la única pestaña que la página agrega). Si no logra sacarlo de la tabla, borra lo que anotó: nunca queda en los dos lados.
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

Se actualiza solo: no hay que pegar nada ni publicar otra versión.

**Única excepción, el ícono de la pestaña** (el leopardo de NayarSound, [`icono.png`](icono.png)): lo pone `doGet`, que corre de la copia instalada. Para tenerlo, una sola vez:
1. En el proyecto de Apps Script, en `Código.gs`, cambia la función `doGet` completa por la de [`Codigo.gs`](Codigo.gs) (son 7 renglones; lo demás, incluido `ID_HOJA`, no se toca). Guarda (💾).
2. **Implementar > Administrar implementaciones > ✏️ (editar) > Versión: Nueva versión > Implementar.** La dirección de la página no cambia.

Desde ahí, el título y el ícono también se actualizan solos.

- **La página (`Index.html`)** se descarga de este repositorio cada vez que se abre (`URL_PAGINA`).
- **El servidor (`Codigo.gs`)** también (`URL_SERVIDOR`). La copia instalada en Apps Script usa la de GitHub solo si su `VERSION_SERVIDOR` es más nueva; si GitHub no responde o el código trae errores, sigue con la suya.
- Lo descargado se guarda 1 minuto (`MINUTOS_CACHE`), así que un cambio tarda uno o dos minutos en llegar.
- Arriba, junto a la hora en que se leyó la hoja, se ve la versión del servidor que está corriendo (por ejemplo `12:00 · V8`).
- El código descargado corre con los mismos permisos que la copia instalada; no puede pedir otros. Si un cambio necesitara un permiso nuevo, habría que pegar `Codigo.gs` otra vez y publicar una versión nueva.
- Quien pueda modificar este repositorio puede cambiar lo que corre en la agenda.

**Para quien cambie `Codigo.gs`:** sube `VERSION_SERVIDOR` y luego corre `node agenda-amal/test/version-servidor.mjs`. Las pruebas fallan si el código cambió y la versión no.

## Ajustes

Al inicio de `Codigo.gs`:

| Ajuste | Para qué |
|---|---|
| `DIAS_ATRAS` | Cuántos días hacia atrás muestra "Ver últimos días" (7). |
| `ID_HOJA` | Vacío: usa la hoja donde está instalado. Se puede poner el ID de otra hoja. |
| `URL_PAGINA` | De dónde se descarga la página. Vacío: usa siempre el archivo `Index` del proyecto. |
| `URL_SERVIDOR` | De dónde se descarga el servidor. Vacío: usa siempre la copia instalada. |
| `MINUTOS_CACHE` | Cuánto tiempo se reutiliza lo descargado, página y servidor (1). |
| `OBLIGATORIOS` | Qué campos son obligatorios y su nombre en los mensajes. |

Las listas (ciudades, DJs, sonido, tipo de evento, horas extra) y sus colores se leen de los desplegables de la tabla. Si agregas un DJ en la hoja, aparece solo en la página en unos 2 minutos.

## Pruebas (con datos inventados, sin tocar la hoja real)

Requisitos: Node 20 o más reciente. La revisión de la interfaz necesita además Playwright con Chromium y el paquete `leaflet@1.9.4` (instálalo en una carpeta con `npm i leaflet@1.9.4` y pásala en `LEAFLET_DIR`; el mapa se prueba sin internet).

```bash
node --test agenda-amal/test/servidor.test.mjs
```

```bash
node agenda-amal/test/ui.check.mjs
```

- `test/simulador.mjs` imita la hoja con la tabla, las fórmulas, el ordenamiento y la lista Y:AC, y carga `Codigo.gs` tal cual.
- `servidor.test.mjs` prueba guardar, ordenar, editar, las validaciones y que Y:AC no se mueva.
- `ui.check.mjs` abre la página en Chromium, conectada al simulador, y agenda, edita y filtra como lo haría Amal, en escritorio y en celular.
