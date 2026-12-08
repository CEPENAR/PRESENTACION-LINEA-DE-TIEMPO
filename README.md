# Línea de tiempo de atentados · DECES

Presentación web interactiva que recorre, sobre el mapa del departamento del Cesar, los atentados terroristas contra las estaciones de policía y las actividades realizadas en cada caso (acciones TIC, recuperación y apoyo).

> Datos cargados: Estación de Policía Pelaya (dos atentados, 23 jul y 21 oct 2026), transcritos del tablero «Contratos – Línea de tiempo (Pelaya)». Las fases del trámite se administran en *Configuración general*; la vista Resumen compara los días transcurridos desde cada atentado hasta cada fase.

## Estructura

```
linea-tiempo-atentados-deces/
├── index.html          Presentación (mapa + detalle + línea de tiempo)
├── admin.html          Administrador de contenidos
├── css/
│   ├── estilos.css     Estilos de la presentación (y base del administrador)
│   └── admin.css       Estilos propios del administrador
├── js/
│   ├── mapa-cesar.js   Geometría de los 25 municipios (DANE MGN 2018) y ubicación de estaciones
│   ├── datos.js        Capa de datos: carga, validación, sanitización, utilidades
│   ├── app.js          Lógica de la presentación
│   └── admin.js        Lógica del administrador
├── data/
│   ├── eventos.json    Fuente de datos oficial
│   └── eventos.js      Copia del JSON para abrir sin servidor (doble clic)
├── img/                Fotografías de evidencias referenciadas por ruta (opcional)
└── docs/               Documentos adjuntos a los soportes (PDF, Word, Excel…)
```

Sin dependencias externas ni CDN: funciona sin internet.

## Ejecutar

- **Servidor local (recomendado):** en la carpeta, `python -m http.server 8000` y abra `http://localhost:8000`.
- **GitHub Pages:** suba la carpeta a un repositorio y active Pages en la rama `main`.
- **Doble clic en index.html:** funciona gracias a `data/eventos.js`. El administrador necesita `http://localhost` o `https` para verificar la clave.

## Vista de inicio: panorama general

Al abrir la presentación (o con «Resumen» / tecla Inicio) se muestra un tablero animado pensado para público general:

- **Cifras principales** con contador animado: atentados, estaciones afectadas, gestiones, soportes y primera respuesta promedio.
- **¿Cuándo ocurrieron los ataques?** Columnas por mes; al pasar el cursor lista los ataques del mes y al tocar una barra va a ese ataque.
- **¿Qué tipo de ataques?** Dona animada; al pasar el cursor resalta el tipo y muestra su porcentaje; al tocarlo filtra por ese tipo (tocar de nuevo quita el filtro).
- **¿Hasta dónde avanzó el trámite?** Porcentaje de atentados que cumplieron cada fase (verde = 100 %); el tooltip indica cuáles están pendientes.
- **¿Qué tan rápido se respondió?** Días promedio desde el ataque hasta cada fase, con el detalle por atentado.
- **¿Qué dependencias respondieron?** Soportes aportados por dependencia (top 8) y los documentos de cada una.
- **¿Qué estaciones fueron afectadas?** Al tocar una estación se filtra su línea de tiempo y el mapa hace zoom.

Las tarjetas aparecen y sus gráficos se dibujan al desplazarse; todo respeta la opción de reducir movimiento del sistema.

## Cómo se recorre

La línea de tiempo inferior muestra cada atentado como un marcador grande y numerado sobre el eje (con halo pulsante y su fecha debajo); entre atentados consecutivos aparece una línea punteada con los días transcurridos (y «misma estación» cuando aplica) y, en el carril superior, un hito numerado por cada gestión administrativa (el número es la fase), unido a su fecha real. Una barra del color del tipo de atentado marca la duración del trámite. En el paso «Atentado» se ve primero la **síntesis del ataque** (texto del campo «Síntesis», o la descripción si está vacío, más datos calculados: fecha, reincidencia, avance del trámite, última gestión y afectación) junto a un **mosaico de fotos** (la primera en grande; con más de 5 aparece «+N»; clic para ampliar y recorrer con ← →). No se muestra nada más: los cuadros de indicadores están ocultos por defecto (pueden activarse por atentado, ver abajo) y las fases se ven al avanzar. En cada paso de fase el panel muestra **solo esa fase**: número y nombre, fecha, días desde el atentado, número de soportes y dependencias, detalle y la lista de soportes. Arriba quedan una línea de contexto (clic para volver al atentado) y la franja «Atentado → Fase 1 → …» para saltar entre fases.

## Zoom a la jurisdicción

Al hacer clic en un municipio del mapa, este se acerca y muestra solo su jurisdicción (los demás se ocultan y el título del panel cambia a «Jurisdicción · Municipio»):

- Con 2 o más atentados: abre la ficha de la estación y la línea de tiempo muestra solo sus atentados.
- Con 1 atentado: filtra la línea de tiempo por esa estación y muestra el evento.
- Sin registros: solo enfoca el municipio.

El zoom se mantiene mientras la estación esté seleccionada o filtrada. «← Todo el Cesar», el botón Resumen o la tecla Inicio regresan al mapa completo.

## Fases del trámite (agregar, renombrar, ordenar)

Administrador → *Configuración general* → **Fases del trámite** (primera tarjeta), o el botón «✎ Editar nombres de fases» dentro de la gestión de cualquier atentado.

- **Renombrar:** escriba sobre el nombre; el cambio se aplica a todas las gestiones de esa fase en todos los atentados.
- **Agregar:** «+ Agregar fase» crea una al final y deja el cursor listo para escribir su nombre.
- **Ordenar:** ↑ ↓ (orden de referencia para la tabla comparativa).
- **Numeración en la presentación:** en cada atentado las fases se numeran 1, 2, 3… según el orden cronológico en que se realizaron, sin saltos, aunque alguna fase del catálogo no se haya realizado (ej.: Activación 1, Concepto 2, Póliza 3, Solicitud a entidades territoriales 4).
- **Quitar:** solo fases sin gestiones asignadas.

## Balance de gestión (cierre)

Al terminar el recorrido (avanzar después de la última fase, o al final de la reproducción automática) aparece a pantalla completa el **balance de gestión** de la unidad filtrada (o de todo el departamento si no hay filtro): emblema animado, nombre de la unidad, mensaje de cierre, contadores animados (atentados atendidos, gestiones adelantadas, soportes documentales, dependencias articuladas, primera respuesta promedio), fases cumplidas, dependencias que respondieron y una frase de síntesis. También se abre con «★ Balance de gestión» en la ficha de la estación. El mensaje se edita en *Configuración general → Mensaje del balance de gestión*. Teclas: ← o Esc vuelve a la última fase; Inicio va al resumen.

## Estaciones con ataques reiterados

Una estación con 2 o más atentados (constante `MIN_REITERADA` en `js/app.js`) se marca en el mapa con un anillo punteado. Al hacer clic en ella, en la tarjeta del Resumen o en «Ver ficha de la estación» dentro de un evento, se abre su **ficha**:

- Indicadores: número de atentados, días entre atentados (o intervalo promedio), días desde el último, gestiones y soportes.
- Cronología de la estación con el intervalo entre cada atentado.
- **Trámites superpuestos:** cada atentado en un carril, alineados en el día 0, para ver qué fases tardaron más.
- **Comparativo por fase** con columna de variación (último atentado frente al primero: más lento / más rápido).
- Botón «Recorrer sus atentados»: filtra la línea de tiempo por la estación y reproduce paso a paso.

Enlace directo: `index.html#estacion=550` (código DANE del municipio).

## Controles de la presentación

| Acción | Tecla / control |
|---|---|
| Siguiente / anterior paso (atentado → fase 1 → fase 2 …) | → / ← (o clic en los puntos y en los hitos numerados) |
| Reproducir / pausar (8 s por atentado, 6 s por gestión) | Espacio o ▶ |
| Resumen general | Inicio o botón «Resumen» |
| Último evento | Fin |
| Pantalla completa | F |
| Filtrar por estación | clic en el municipio del mapa o en la lista del resumen |
| Filtrar por tipo | selector «Tipo» |

## Flujo de actualización

1. Abra `admin.html` (clave inicial: **DECES2026**).
2. Cree o edite eventos: fecha, hora, municipio, estación, tipo, descripción, cifras, actividades y evidencias.
3. Los cambios se guardan como **borrador en ese navegador**; `index.html` en el mismo navegador los muestra con la insignia «Borrador local».
4. Pulse **Exportar para publicar**: descarga `eventos.json` y `eventos.js`.
5. Reemplace ambos en `data/` y haga commit/push.

### Documentos de los soportes
Cada soporte (dependencia · documento) puede tener su archivo adjunto:

1. Copie los documentos en la carpeta `docs/` del proyecto (puede usar subcarpetas, por ejemplo `docs/pelaya/atentado1/`).
2. En el administrador, en la fila del soporte, escriba la ruta (`docs/pelaya/atentado1/informe-novedad.pdf`), pegue la ruta completa de Windows (se convierte sola a `docs/...`) o use 📎 para elegir el archivo (se asigna `docs/<nombre>`; si ya escribió una subcarpeta, la conserva).
3. Al usar un servidor local, el administrador marca ✓ si el archivo existe o ! si no lo encuentra; abriendo con doble clic no puede verificarlo (•).
4. Exporte y suba la carpeta `docs/` junto con `data/`.

En la presentación, cada soporte con documento muestra su tipo (PDF, DOCX, XLSX…) y se abre en un visor con navegación entre los documentos de la fase (← → , Esc). Los PDF, TXT e imágenes se previsualizan; Word, Excel y PowerPoint se abren o descargan con el botón del visor. Formatos admitidos: pdf, doc, docx, xls, xlsx, ppt, pptx, odt, ods, txt, csv, jpg, png, webp, gif. Los nombres pueden tener tildes y espacios, pero no `..`, comillas ni símbolos como `#`, `%` o `&`.

### Cuadros bajo la síntesis
En la edición de cada atentado, el bloque «Cuadros bajo la síntesis» (todos desmarcados por defecto) permite activar: días hasta la última gestión, fases gestionadas, soportes, dependencias, elementos afectados, tiempo de restablecimiento y personal TIC (estos tres solo aparecen si tienen dato). «Mostrar todos» / «Ocultar todos» agilizan la selección. En *Configuración general* puede aplicarse una misma selección a todos los atentados. Se guarda en el campo `indicadores` de cada evento.

### Fotografías
- Se muestran en el mosaico del ataque en el orden del administrador (la primera, en grande). Cada foto puede marcarse como «Registro del hecho», «Antes» o «Después».
- **Subidas:** se reducen a 1600 px (JPEG 72 %) y quedan dentro del JSON. Práctico para pocas fotos.
- **Por ruta:** copie la foto a `img/` y use «Agregar por ruta» (`img/archivo.jpg`). Recomendado para muchas fotos.

## Esquema de un evento

```json
{
  "id": "ev-003", "visible": true,
  "fecha": "2026-04-09", "hora": "21:05",
  "municipio": "228",                     // código DANE del municipio (sin el 20 del departamento)
  "estacion": "Estación de Policía Curumaní",
  "tipo": "dron",                          // id de un elemento de "tipos"
  "titulo": "...", "descripcion": "...",
  "cifras": { "elementosAfectados": null, "horasRestablecimiento": null, "personalDesplegado": null, "danos": "" },  // null = sin dato (no se muestra)
  "actividades": [ {
    "fecha": "2026-07-24",                 // o "2026-08" si solo se conoce el mes
    "fechaFin": "2026-07-26",              // opcional
    "fase": "activacion",                  // id de un elemento de "fases"
    "titulo": "...", "detalle": "...",
    "soportes": [ { "dependencia": "GUBIR", "documento": "Concepto de funcionalidad", "archivo": "docs/pelaya/concepto-funcionalidad.pdf" } ]
  } ],
  "sintesis": "Texto corto que se muestra al seleccionar el ataque",
  "evidencias":  [ { "src": "img/foto.jpg | data:image/jpeg;base64,...", "momento": "registro|antes|despues", "pie": "..." } ]
}
```

## Solución de problemas: las fotos no aparecen

- El administrador ahora verifica la ruta antes de agregarla y la presentación muestra «Imagen no encontrada» con la ruta cuando el archivo no existe.
- La ruta es relativa a la carpeta donde está `index.html`: `img/pelaya/foto1.jpg` debe existir como `<carpeta del proyecto>/img/pelaya/foto1.jpg`.
- El nombre debe coincidir exactamente: mayúsculas y extensión (`.jpg`, `.JPG` y `.jpeg` son distintos). Las fotos de WhatsApp suelen ser `.jpeg`.
- En Windows active «Ver → Extensiones de nombre de archivo» para ver la extensión real.
- Para ver los nombres exactos, abra en Chrome `file:///C:/ruta/del/proyecto/img/` (muestra el listado de la carpeta).
- Formatos admitidos: JPG, PNG, WEBP, GIF, SVG. HEIC (iPhone) no es compatible: conviértalo a JPG.

## Seguridad

- Todo el contenido se inserta con `textContent` (sin `innerHTML` con datos) y pasa por validación: fechas, municipios, límites de longitud, números no negativos, colores hex y rutas de imagen en lista blanca (`img/…`, `https://…`, `data:image/…`).
- Política CSP en ambas páginas: solo scripts propios, sin recursos externos.
- **La clave del administrador es un control disuasivo del lado del cliente**, no una autenticación real: cualquiera con acceso a los archivos puede leer el código. No publique `admin.html` en un sitio público si la información es reservada; restrinja el repositorio o el servidor.
- Cambiar la clave: genere el SHA-256 y reemplace `HASH_CLAVE` en `js/admin.js`:
  - Linux/macOS: `printf 'NuevaClave' | sha256sum`
  - PowerShell: `[BitConverter]::ToString((New-Object Security.Cryptography.SHA256Managed).ComputeHash([Text.Encoding]::UTF8.GetBytes('NuevaClave'))).Replace('-','').ToLower()`

## Notas técnicas

- El mapa es SVG propio generado desde el Marco Geoestadístico Nacional del DANE (2018), simplificado. Las estaciones se ubican en las cabeceras municipales (aproximadas).
- Colores de los tipos validados para distinguirse con daltonismo sobre el fondo oscuro; el tipo siempre va acompañado de su nombre.
- Respeta `prefers-reduced-motion`; responsive para computador, tableta y celular.
