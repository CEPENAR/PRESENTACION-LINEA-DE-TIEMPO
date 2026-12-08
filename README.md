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
└── img/                Fotografías de evidencias referenciadas por ruta (opcional)
```

Sin dependencias externas ni CDN: funciona sin internet.

## Ejecutar

- **Servidor local (recomendado):** en la carpeta, `python -m http.server 8000` y abra `http://localhost:8000`.
- **GitHub Pages:** suba la carpeta a un repositorio y active Pages en la rama `main`.
- **Doble clic en index.html:** funciona gracias a `data/eventos.js`. El administrador necesita `http://localhost` o `https` para verificar la clave.

## Cómo se recorre

La línea de tiempo inferior muestra cada atentado como un marcador grande y numerado sobre el eje (con halo pulsante y su fecha debajo); entre atentados consecutivos aparece una línea punteada con los días transcurridos (y «misma estación» cuando aplica) y, en el carril superior, un hito numerado por cada gestión administrativa (el número es la fase), unido a su fecha real. Una barra del color del tipo de atentado marca la duración del trámite. En el paso «Atentado» se ve primero la **síntesis del ataque** (texto del campo «Síntesis», o la descripción si está vacío, más datos calculados: fecha, reincidencia, avance del trámite, última gestión y afectación) junto a un **mosaico de fotos** (la primera en grande; con más de 5 aparece «+N»; clic para ampliar y recorrer con ← →). No se muestra nada más: los cuadros de indicadores están ocultos por defecto (pueden activarse por atentado, ver abajo) y las fases se ven al avanzar. En cada paso de fase el panel muestra **solo esa fase**: número y nombre, fecha, días desde el atentado, número de soportes y dependencias, detalle y la lista de soportes. Arriba quedan una línea de contexto (clic para volver al atentado) y la franja «Atentado → Fase 1 → …» para saltar entre fases.

## Zoom a la jurisdicción

Al hacer clic en un municipio del mapa, este se acerca y muestra solo su jurisdicción (los demás se ocultan y el título del panel cambia a «Jurisdicción · Municipio»):

- Con 2 o más atentados: abre la ficha de la estación.
- Con 1 atentado: filtra la línea de tiempo por esa estación y muestra el evento.
- Sin registros: solo enfoca el municipio.

El zoom se mantiene mientras la estación esté seleccionada o filtrada. «← Todo el Cesar», el botón Resumen o la tecla Inicio regresan al mapa completo.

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
    "soportes": [ { "codigo": "1.1", "dependencia": "GUBIR", "documento": "Concepto de funcionalidad" } ]
  } ],
  "sintesis": "Texto corto que se muestra al seleccionar el ataque",
  "evidencias":  [ { "src": "img/foto.jpg | data:image/jpeg;base64,...", "momento": "registro|antes|despues", "pie": "..." } ]
}
```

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
