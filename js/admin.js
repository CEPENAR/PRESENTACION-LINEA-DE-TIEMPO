/* =========================================================================
   Administrador de contenidos — Línea de tiempo de atentados · DECES
   Edita una copia de trabajo, la guarda como borrador en este navegador
   y exporta data/eventos.json + data/eventos.js para publicar en GitHub.
   ========================================================================= */
(function () {
  'use strict';
  var L = window.LTA, el = L.el;

  /* Clave de acceso: SHA-256 de la clave. Clave inicial: DECES2026
     Para cambiarla, genere el hash (ver README) y reemplace este valor.
     IMPORTANTE: es un control disuasivo del lado del cliente; no reemplaza
     la autenticación de un servidor. No publique datos reservados. */
  var HASH_CLAVE = 'b1deba784cd8533958d250f26af7dfd1bee613627726c8509410d05a04b25805';
  var SESION = 'lta.adm.sesion';
  var IMG_MAX = 1600, IMG_CALIDAD = 0.72, ALERTA_MB = 4;

  var D = null;          // copia de trabajo (datos validados)
  var selId = null;      // evento seleccionado
  var filtroTexto = '';
  var tGuardar = null;
  var $ = function (id) { return document.getElementById(id); };

  /* ===================== acceso ===================== */
  function sha256(texto) {
    if (!(window.crypto && crypto.subtle)) return Promise.reject(new Error('Este navegador no permite verificar la clave en este contexto. Abra el administrador desde http://localhost o https.'));
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    });
  }
  var intentos = 0;
  $('formAcceso').addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (intentos >= 5) { mostrarErrorAcceso('Demasiados intentos. Recargue la página.'); return; }
    sha256($('clave').value).then(function (h) {
      if (h === HASH_CLAVE) {
        try { sessionStorage.setItem(SESION, '1'); } catch (e) {}
        iniciar();
      } else {
        intentos++;
        mostrarErrorAcceso('Clave incorrecta.');
        $('clave').select();
      }
    }).catch(function (e) { mostrarErrorAcceso(e.message); });
  });
  function mostrarErrorAcceso(t) { $('accesoError').textContent = t; $('accesoError').hidden = false; }
  var sesionActiva = false;
  try { sesionActiva = sessionStorage.getItem(SESION) === '1'; } catch (e) {}
  if (sesionActiva) iniciar();

  $('btnSalir').addEventListener('click', function () {
    try { sessionStorage.removeItem(SESION); } catch (e) {}
    location.reload();
  });

  /* ===================== inicio ===================== */
  function iniciar() {
    $('acceso').hidden = true;
    $('adm').hidden = false;
    L.cargar().then(function (r) {
      D = r.datos;
      marcarEstado(r.origen === 'borrador' ? 'Trabajando sobre el borrador guardado en este navegador' : 'Versión publicada cargada', r.origen === 'borrador');
      if (r.avisos.length) avisar(r.avisos.join(' · '), 'error');
      selId = D.eventos.length ? D.eventos[0].id : null;
      pintarLista(); pintarEditor(); pintarConfig();
    }).catch(function (e) {
      D = L.validar({ eventos: [] }).datos;
      avisar('No se pudo cargar la información publicada (' + e.message + '). Puede importar un JSON.', 'error');
      pintarLista(); pintarEditor(); pintarConfig();
    });
    enlazar();
  }

  function enlazar() {
    document.querySelectorAll('.pestana').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('.pestana').forEach(function (x) { x.classList.toggle('activa', x === b); });
        $('vistaEventos').hidden = b.dataset.pestana !== 'eventos';
        $('vistaConfig').hidden = b.dataset.pestana !== 'config';
        if (b.dataset.pestana === 'eventos') { pintarLista(); pintarEditor(); }
      });
    });
    $('buscar').addEventListener('input', function () { filtroTexto = this.value.trim().toLowerCase(); pintarLista(); });
    $('btnNuevo').addEventListener('click', nuevoEvento);
    $('btnImportar').addEventListener('click', function () { $('archivoImportar').click(); });
    $('archivoImportar').addEventListener('change', importar);
    $('btnExportar').addEventListener('click', exportar);
    $('btnDescartar').addEventListener('click', function () {
      if (!confirm('¿Descartar el borrador de este navegador y volver a la versión publicada? Los cambios no exportados se perderán.')) return;
      L.borrarBorrador();
      location.reload();
    });
    window.addEventListener('beforeunload', function (ev) { if (tGuardar) { guardarAhora(); } });
  }

  /* ===================== guardado ===================== */
  function marcarEstado(texto, pendiente) {
    var p = $('estadoGuardado');
    p.textContent = texto;
    p.classList.toggle('pendiente', !!pendiente);
  }
  function cambio() {
    marcarEstado('Guardando…', true);
    clearTimeout(tGuardar);
    tGuardar = setTimeout(guardarAhora, 500);
  }
  function guardarAhora() {
    clearTimeout(tGuardar); tGuardar = null;
    var v = L.validar(D);
    if (!v.ok) { marcarEstado('Hay errores por corregir: el borrador no se guardó', true); return false; }
    var r = L.guardarBorrador(D);
    if (!r.ok) { marcarEstado(r.error, true); avisar(r.error, 'error'); return false; }
    var mb = new Blob([JSON.stringify(D)]).size / 1048576;
    marcarEstado('Borrador guardado en este navegador · ' + new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) +
      ' · pendiente de exportar' + (mb > ALERTA_MB ? ' · tamaño ' + mb.toFixed(1) + ' MB (reduzca fotografías)' : ''), true);
    return true;
  }

  var tAviso = null;
  function avisar(texto, tipo) {
    var a = $('aviso');
    a.textContent = texto; a.className = 'aviso ' + (tipo || ''); a.hidden = false;
    clearTimeout(tAviso); tAviso = setTimeout(function () { a.hidden = true; }, tipo === 'error' ? 7000 : 3500);
  }

  /* ===================== lista ===================== */
  function tipoDe(id) { for (var i = 0; i < D.tipos.length; i++) if (D.tipos[i].id === id) return D.tipos[i]; return D.tipos[0]; }
  function erroresEvento(e) {
    var err = [];
    if (!L.fechaValida(e.fecha)) err.push('La fecha es obligatoria.');
    if (!L.municipio(e.municipio)) err.push('Seleccione el municipio.');
    if (!String(e.titulo || '').trim()) err.push('El título es obligatorio.');
    if (e.hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.hora)) err.push('Hora inválida.');
    return err;
  }
  function ordenar() { D.eventos.sort(function (a, b) { return (a.fecha + a.hora).localeCompare(b.fecha + b.hora); }); }

  function pintarLista() {
    var ul = $('listaEventos'); ul.textContent = '';
    var lista = D.eventos.filter(function (e) {
      if (!filtroTexto) return true;
      var m = L.municipio(e.municipio);
      return [e.titulo, e.estacion, m && m.nombre, e.fecha].join(' ').toLowerCase().indexOf(filtroTexto) >= 0;
    });
    if (!lista.length) { ul.appendChild(el('li', { class: 'lista-vacia', text: D.eventos.length ? 'Sin coincidencias.' : 'No hay eventos. Use «+ Nuevo».' })); return; }
    lista.forEach(function (e) {
      var m = L.municipio(e.municipio);
      var err = erroresEvento(e).length;
      ul.appendChild(el('li', {}, [el('button', {
        type: 'button', class: e.id === selId ? 'sel' : '',
        onclick: function () { selId = e.id; pintarLista(); pintarEditor(); }
      }, [
        el('i', { style: { background: tipoDe(e.tipo).color } }),
        el('span', {}, [el('strong', { text: e.titulo || '(sin título)' }), el('small', { text: L.fechaCorta(e.fecha) + ' · ' + (m ? m.nombre : '—') })]),
        err ? el('span', { class: 'err-tag', text: '⚠ ' + err }) : (!e.visible ? el('span', { class: 'oculto-tag', text: 'OCULTO' }) : null)
      ])]));
    });
  }

  function nuevoEvento() {
    var hoy = new Date();
    var f = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-' + String(hoy.getDate()).padStart(2, '0');
    var e = {
      id: 'ev-' + Date.now().toString(36), visible: true, fecha: f, hora: '', municipio: '001',
      estacion: 'Estación de Policía Valledupar', tipo: D.tipos[0].id, titulo: 'Nuevo evento', descripcion: '',
      cifras: { elementosAfectados: null, horasRestablecimiento: null, personalDesplegado: null, danos: '' },
      actividades: [], evidencias: []
    };
    D.eventos.push(e); ordenar();
    selId = e.id; filtroTexto = ''; $('buscar').value = '';
    pintarLista(); pintarEditor(); cambio();
    var t = document.querySelector('#editor input[name=titulo]'); if (t) { t.focus(); t.select(); }
  }

  /* ===================== editor ===================== */
  function campo(etq, input, clase, ayuda) {
    return el('label', { class: clase || 'c12' }, [etq, input, ayuda ? el('span', { class: 'ayuda', text: ayuda }) : null]);
  }
  function entrada(tipo, valor, alCambiar, extra) {
    var attrs = { type: tipo, value: valor === undefined || valor === null ? '' : valor };
    Object.keys(extra || {}).forEach(function (k) { attrs[k] = extra[k]; });
    var i = el('input', attrs);
    i.addEventListener('input', function () { alCambiar(tipo === 'number' ? (i.value === '' ? null : Number(i.value)) : i.value, i); });
    return i;
  }
  function area(valor, alCambiar, max) {
    var t = el('textarea', { maxlength: max || L.LIM.texto });
    t.value = valor || '';
    t.addEventListener('input', function () { alCambiar(t.value); });
    return t;
  }
  function selector(opciones, valor, alCambiar) {
    var s = el('select');
    opciones.forEach(function (o) { s.appendChild(el('option', { value: o[0], text: o[1], selected: o[0] === valor })); });
    s.addEventListener('change', function () { alCambiar(s.value); });
    return s;
  }

  function pintarEditor() {
    var ed = $('editor'); ed.textContent = '';
    var e = D.eventos.filter(function (x) { return x.id === selId; })[0];
    if (!e) { ed.appendChild(el('div', { class: 'vacio-editor', text: 'Seleccione un evento de la lista o cree uno nuevo.' })); return; }

    var cajaErr = el('ul', { class: 'errores', hidden: true });
    function revisar() {
      var err = erroresEvento(e);
      cajaErr.textContent = '';
      err.forEach(function (x) { cajaErr.appendChild(el('li', { text: x })); });
      cajaErr.hidden = !err.length;
    }
    function actualizar(fn, refrescarLista) {
      return function (v, input) {
        fn(v);
        if (input) input.classList.toggle('invalido', input.required && !String(v).trim());
        revisar();
        if (refrescarLista) pintarLista();
        cambio();
      };
    }

    var municipios = window.MAPA_CESAR.municipios.map(function (m) { return [m.codigo, m.nombre]; });
    var tipos = D.tipos.map(function (t) { return [t.id, t.nombre]; });

    ed.appendChild(el('div', { class: 'editor-cab' }, [
      el('h2', { text: 'Editar evento' }),
      el('div', { class: 'grupo' }, [
        el('label', { class: 'interruptor' }, [
          (function () {
            var c = el('input', { type: 'checkbox', checked: e.visible });
            c.addEventListener('change', function () { e.visible = c.checked; pintarLista(); cambio(); });
            return c;
          })(),
          'Visible en la presentación'
        ]),
        el('button', { class: 'btn btn-peq', type: 'button', text: 'Duplicar', onclick: function () {
          var copia = JSON.parse(JSON.stringify(e));
          copia.id = 'ev-' + Date.now().toString(36); copia.titulo = e.titulo + ' (copia)';
          D.eventos.push(copia); ordenar(); selId = copia.id; pintarLista(); pintarEditor(); cambio();
        } }),
        el('button', { class: 'btn btn-peq btn-peligro', type: 'button', text: 'Eliminar', onclick: function () {
          if (!confirm('¿Eliminar el evento «' + e.titulo + '»? Esta acción no se puede deshacer después de exportar.')) return;
          D.eventos = D.eventos.filter(function (x) { return x.id !== e.id; });
          selId = D.eventos.length ? D.eventos[0].id : null;
          pintarLista(); pintarEditor(); cambio();
        } })
      ])
    ]));
    ed.appendChild(cajaErr);

    var titulo = entrada('text', e.titulo, actualizar(function (v) { e.titulo = v; }, true), { name: 'titulo', maxlength: L.LIM.titulo, required: true });
    var estacion = entrada('text', e.estacion, actualizar(function (v) { e.estacion = v; }), { maxlength: L.LIM.corto });
    ed.appendChild(el('div', { class: 'rejilla' }, [
      campo('Fecha *', entrada('date', e.fecha, actualizar(function (v) { e.fecha = v; ordenar(); }, true), { required: true }), 'c3'),
      campo('Hora', entrada('time', e.hora, actualizar(function (v) { e.hora = v; ordenar(); }, true)), 'c3'),
      campo('Municipio / estación *', selector(municipios, e.municipio, function (v) {
        var anterior = L.municipio(e.municipio);
        if (!e.estacion || (anterior && e.estacion === 'Estación de Policía ' + anterior.nombre)) {
          e.estacion = 'Estación de Policía ' + L.municipio(v).nombre; estacion.value = e.estacion;
        }
        e.municipio = v; revisar(); pintarLista(); cambio();
      }), 'c6'),
      campo('Nombre de la estación', estacion, 'c6'),
      campo('Tipo de atentado', selector(tipos, e.tipo, function (v) { e.tipo = v; pintarLista(); cambio(); }), 'c6', 'Los tipos y colores se administran en «Configuración general».'),
      campo('Título *', titulo, 'c12'),
      campo('Síntesis del ataque', area(e.sintesis, actualizar(function (v) { e.sintesis = v; })), 'c12', 'Texto principal al seleccionar el ataque. Si se deja vacío se usa la descripción. La presentación añade automáticamente los datos del trámite.'),
      campo('Descripción del hecho', area(e.descripcion, actualizar(function (v) { e.descripcion = v; })), 'c12')
    ]));

    // cifras
    var c = e.cifras;
    ed.appendChild(el('div', { class: 'bloque' }, [
      el('div', { class: 'bloque-cab' }, [el('h3', { text: 'Cifras (opcionales: deje vacío si no hay dato)' })]),
      el('div', { class: 'rejilla' }, [
        campo('Elementos afectados (vacío = sin dato)', entrada('number', c.elementosAfectados, actualizar(function (v) { c.elementosAfectados = v === null ? null : Math.max(0, v); }), { min: 0, step: 1 }), 'c4'),
        campo('Tiempo de restablecimiento (horas)', entrada('number', c.horasRestablecimiento, actualizar(function (v) { c.horasRestablecimiento = v === null ? null : Math.max(0, v); }), { min: 0, step: 0.5 }), 'c4'),
        campo('Personal TIC desplegado', entrada('number', c.personalDesplegado, actualizar(function (v) { c.personalDesplegado = v === null ? null : Math.max(0, v); }), { min: 0, step: 1 }), 'c4'),
        campo('Daños (detalle)', area(c.danos, actualizar(function (v) { c.danos = v; })), 'c12')
      ])
    ]));

    ed.appendChild(bloqueIndicadores(e));
    ed.appendChild(bloqueActividades(e));
    ed.appendChild(bloqueEvidencias(e));
    revisar();
  }

  /* ---------- cuadros bajo la síntesis ---------- */
  function casillasIndicadores(obj, alCambiar) {
    var caja = el('div', { class: 'casillas' });
    L.INDICADORES.forEach(function (ind) {
      var c = el('input', { type: 'checkbox', checked: obj[ind.id] !== false });
      c.addEventListener('change', function () { obj[ind.id] = c.checked; alCambiar(); });
      caja.appendChild(el('label', { class: 'interruptor' }, [c, ind.nombre]));
    });
    return caja;
  }
  function bloqueIndicadores(e) {
    e.indicadores = L.normIndicadores(e.indicadores);
    var caja = el('div');
    function repintar() { caja.textContent = ''; caja.appendChild(casillasIndicadores(e.indicadores, cambio)); }
    repintar();
    function todos(v) { L.INDICADORES.forEach(function (i) { e.indicadores[i.id] = v; }); repintar(); cambio(); }
    return el('div', { class: 'bloque' }, [
      el('div', { class: 'bloque-cab' }, [
        el('h3', { text: 'Cuadros bajo la síntesis' }),
        el('div', { class: 'grupo-btn' }, [
          el('button', { class: 'btn btn-peq', type: 'button', text: 'Mostrar todos', onclick: function () { todos(true); } }),
          el('button', { class: 'btn btn-peq', type: 'button', text: 'Ocultar todos', onclick: function () { todos(false); } })
        ])
      ]),
      el('p', { class: 'ayuda', text: 'Por defecto están ocultos: al seleccionar el atentado solo se ve la síntesis. Marque los que quiera mostrar debajo de ella; los de cifras solo aparecen si tienen dato.' }),
      caja
    ]);
  }

  /* ---------- documento adjunto de un soporte ---------- */
  /** Convierte lo que escribe o elige el usuario en una ruta relativa docs/... */
  function normalizarRutaDoc(valor) {
    valor = String(valor || '').trim().replace(/^"|"$/g, '').replace(/\\/g, '/');
    if (!valor) return { ruta: '' };
    if (/^([a-z]:\/|file:\/\/|\/)/i.test(valor)) {
      var pos = Math.max(valor.toLowerCase().lastIndexOf('/docs/'), valor.toLowerCase().lastIndexOf('/img/'));
      if (pos < 0) return { error: 'El navegador no puede abrir rutas completas del disco. Copie el documento dentro de la carpeta docs/ del proyecto.' };
      valor = valor.slice(pos + 1);
    }
    if (!/^(docs|img)\//i.test(valor) && !/^https:/i.test(valor)) valor = 'docs/' + valor;
    var r = L.archivoSeguro(valor);
    if (!r) return { error: 'Ruta o tipo de archivo no permitido. Use docs/nombre.pdf (también .docx, .xlsx, .pptx, .jpg, .png), sin «..» ni símbolos especiales.' };
    return { ruta: r };
  }
  /** Comprueba que el archivo exista (solo es posible al usar un servidor http/https) */
  function verificarArchivo(ruta, estado) {
    estado.className = 'sop-estado'; estado.textContent = ''; estado.title = '';
    if (!ruta) return;
    if (!/^https?:/.test(location.protocol) || /^https:/i.test(ruta)) {
      estado.classList.add('sin-verificar'); estado.textContent = '•';
      estado.title = 'Archivo asignado. Verifique que exista en la carpeta del proyecto: ' + ruta;
      return;
    }
    fetch(L.urlArchivo(ruta), { method: 'HEAD', cache: 'no-store' }).then(function (r) {
      estado.classList.add(r.ok ? 'ok' : 'falta');
      estado.textContent = r.ok ? '✓' : '!';
      estado.title = r.ok ? 'Documento encontrado' : 'No se encontró ' + ruta + ' en el proyecto';
    }).catch(function () { estado.classList.add('sin-verificar'); estado.textContent = '•'; });
  }
  function campoArchivo(x) {
    var estado = el('span', { class: 'sop-estado', 'aria-live': 'polite' });
    var ruta = el('input', { type: 'text', value: x.archivo || '', placeholder: 'docs/pelaya/informe-novedad.pdf', maxlength: 240, 'aria-label': 'Archivo adjunto' });
    function aplicar(valor) {
      var n = normalizarRutaDoc(valor);
      if (n.error) { avisar(n.error, 'error'); ruta.classList.add('invalido'); return; }
      ruta.classList.remove('invalido');
      x.archivo = n.ruta; ruta.value = n.ruta;
      verificarArchivo(n.ruta, estado);
      cambio();
    }
    ruta.addEventListener('change', function () { aplicar(ruta.value); });
    var selector = el('input', { type: 'file', hidden: true, accept: '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.txt,.csv,.jpg,.jpeg,.png,.webp' });
    selector.addEventListener('change', function () {
      var f = selector.files[0]; selector.value = '';
      if (!f) return;
      // el navegador solo entrega el nombre del archivo: se asume que está (o se copiará) en docs/
      var sub = ruta.value.indexOf('/') > 0 ? ruta.value.replace(/[^/]*$/, '') : 'docs/';
      aplicar(sub + f.name);
      if (!/^https?:/.test(location.protocol)) avisar('Asignado «' + x.archivo + '». Asegúrese de que el archivo esté copiado en esa carpeta del proyecto.', 'ok');
    });
    verificarArchivo(x.archivo, estado);
    return el('div', { class: 'sop-archivo' }, [
      ruta,
      el('button', { type: 'button', class: 'btn btn-peq btn-icono', title: 'Elegir documento', 'aria-label': 'Elegir documento', text: '📎', onclick: function () { selector.click(); } }),
      x.archivo ? el('a', { class: 'btn btn-peq btn-icono', href: L.urlArchivo(x.archivo), target: '_blank', rel: 'noopener', title: 'Abrir documento', 'aria-label': 'Abrir documento', text: '↗' }) : null,
      estado, selector
    ]);
  }

  /* ---------- actividades ---------- */
  function mover(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
  function accionesItem(arr, i, repintar) {
    return el('div', { class: 'item-acciones' }, [
      el('button', { type: 'button', title: 'Subir', 'aria-label': 'Subir', text: '↑', disabled: i === 0, onclick: function () { mover(arr, i, -1); repintar(); cambio(); } }),
      el('button', { type: 'button', title: 'Bajar', 'aria-label': 'Bajar', text: '↓', disabled: i === arr.length - 1, onclick: function () { mover(arr, i, 1); repintar(); cambio(); } }),
      el('button', { type: 'button', class: 'quitar', title: 'Quitar', 'aria-label': 'Quitar', text: '✕', onclick: function () { arr.splice(i, 1); repintar(); cambio(); } })
    ]);
  }
  function bloqueActividades(e) {
    var bloque = el('div', { class: 'bloque' });
    var cont = el('div');
    function fasesOpc() { return D.fases.map(function (f) { return [f.id, f.nombre]; }); }
    function nombreFase(id) { for (var i = 0; i < D.fases.length; i++) if (D.fases[i].id === id) return D.fases[i].nombre; return ''; }

    function editorSoportes(a) {
      var caja = el('div', { class: 'soportes-ed' });
      function rep() {
        caja.textContent = '';
        if (a.soportes.length) caja.appendChild(el('div', { class: 'sop-fila sop-cabecera' }, [
          el('span', { text: 'Dependencia' }), el('span', { text: 'Documento' }), el('span', { text: 'Archivo adjunto (carpeta docs/)' }), el('span'), el('span')
        ]));
        a.soportes.forEach(function (x, j) {
          caja.appendChild(el('div', { class: 'sop-fila' }, [
            entrada('text', x.dependencia, function (v) { x.dependencia = v; cambio(); }, { maxlength: 40, placeholder: 'GUBIR', 'aria-label': 'Dependencia' }),
            entrada('text', x.documento, function (v) { x.documento = v; cambio(); }, { maxlength: L.LIM.corto, placeholder: 'Concepto técnico', 'aria-label': 'Documento' }),
            campoArchivo(x),
            el('span'),
            el('button', { type: 'button', class: 'quitar-sop', 'aria-label': 'Quitar soporte', text: '✕', onclick: function () { a.soportes.splice(j, 1); rep(); cambio(); } })
          ]));
        });
        caja.appendChild(el('button', { class: 'btn btn-peq', type: 'button', text: '+ Soporte', onclick: function () {
          if (a.soportes.length >= L.LIM.soportes) { avisar('Máximo ' + L.LIM.soportes + ' soportes por gestión.', 'error'); return; }
          a.soportes.push({ dependencia: '', documento: '', archivo: '' }); rep(); cambio();
          var ins = caja.querySelectorAll('.sop-fila input[type=text]'); if (ins.length) ins[ins.length - 3].focus();
        } }));
      }
      rep();
      return caja;
    }

    function repintar() {
      cont.textContent = '';
      if (!e.actividades.length) cont.appendChild(el('p', { class: 'ayuda', text: 'Aún no hay gestiones. Registre cada fase del trámite con su fecha, dependencias y soportes.' }));
      e.actividades.forEach(function (a, i) {
        if (!Array.isArray(a.soportes)) a.soportes = [];
        var soloMes = a.fecha && a.fecha.length === 7;
        var fecha = entrada(soloMes ? 'month' : 'date', a.fecha, function (v) { a.fecha = v; cambio(); });
        var fin = entrada('date', a.fechaFin, function (v) { a.fechaFin = v; cambio(); }, { disabled: soloMes });
        var chk = el('input', { type: 'checkbox', checked: soloMes });
        chk.addEventListener('change', function () {
          a.fecha = chk.checked ? (a.fecha || e.fecha).slice(0, 7) : ((a.fecha || e.fecha).slice(0, 7) + '-01');
          if (chk.checked) a.fechaFin = '';
          repintar(); cambio();
        });
        cont.appendChild(el('div', { class: 'item' }, [
          el('div', { class: 'rejilla' }, [
            campo('Fase', selector(fasesOpc(), a.fase, function (v) {
              if (!a.titulo || a.titulo === nombreFase(a.fase)) a.titulo = nombreFase(v);
              a.fase = v; repintar(); cambio();
            }), 'c6'),
            campo('Título', entrada('text', a.titulo, function (v) { a.titulo = v; cambio(); }, { maxlength: L.LIM.titulo }), 'c6'),
            campo('Fecha', fecha, 'c4'),
            campo('Hasta (opcional)', fin, 'c4', 'Para gestiones de varios días.'),
            el('label', { class: 'interruptor c4' }, [chk, 'Solo se conoce el mes']),
            campo('Detalle', area(a.detalle, function (v) { a.detalle = v; cambio(); }), 'c12'),
            el('div', { class: 'c12' }, [el('span', { class: 'etq-sop', text: 'Soportes y documentos adjuntos' }), editorSoportes(a)])
          ]),
          accionesItem(e.actividades, i, repintar)
        ]));
      });
    }
    bloque.appendChild(el('div', { class: 'bloque-cab' }, [
      el('h3', { text: 'Gestión administrativa por fases' }),
      el('div', { class: 'grupo-btn' }, [
      el('button', { class: 'btn btn-peq', type: 'button', text: '✎ Editar nombres de fases', onclick: irAFases }),
      el('button', { class: 'btn btn-peq', type: 'button', text: '+ Agregar gestión', onclick: function () {
        if (e.actividades.length >= L.LIM.actividades) { avisar('Máximo ' + L.LIM.actividades + ' gestiones por evento.', 'error'); return; }
        var usadas = e.actividades.map(function (a) { return a.fase; });
        var fase = D.fases.filter(function (f) { return usadas.indexOf(f.id) < 0; })[0] || D.fases[0];
        e.actividades.push({ fecha: e.fecha, fechaFin: '', fase: fase.id, titulo: fase.nombre, detalle: '', soportes: [] });
        repintar(); cambio();
      } })
      ])
    ]));
    bloque.appendChild(cont); repintar();
    return bloque;
  }

  /* ---------- evidencias ---------- */
  function comprimir(archivo) {
    return new Promise(function (ok, falla) {
      if (!/^image\/(png|jpe?g|webp|gif)$/i.test(archivo.type)) { falla(new Error(archivo.name + ': formato no permitido (use JPG, PNG o WEBP).')); return; }
      if (archivo.size > 25 * 1048576) { falla(new Error(archivo.name + ': supera 25 MB.')); return; }
      var url = URL.createObjectURL(archivo), img = new Image();
      img.onload = function () {
        var esc = Math.min(1, IMG_MAX / Math.max(img.naturalWidth, img.naturalHeight));
        var cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * esc); cv.height = Math.round(img.naturalHeight * esc);
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#0a1430'; ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        ok(cv.toDataURL('image/jpeg', IMG_CALIDAD));
      };
      img.onerror = function () { URL.revokeObjectURL(url); falla(new Error(archivo.name + ': no se pudo leer la imagen.')); };
      img.src = url;
    });
  }
  function bloqueEvidencias(e) {
    var bloque = el('div', { class: 'bloque' });
    var cont = el('div');
    function repintar() {
      cont.textContent = '';
      e.evidencias.forEach(function (x, i) {
        cont.appendChild(el('div', { class: 'item evid' }, [
          (function () {
            var im = el('img', { src: L.srcSeguro(x.src), alt: '' });
            im.addEventListener('error', function () {
              var aviso = el('div', { class: 'img-rota', text: 'No encontrada' });
              im.replaceWith(aviso);
            });
            return im;
          })(),
          el('div', { class: 'campos' }, [
            campo('Tipo de foto', selector(Object.keys(L.MOMENTOS).map(function (k) { return [k, L.MOMENTOS[k]]; }), x.momento, function (v) { x.momento = v; cambio(); })),
            campo('Pie de foto', entrada('text', x.pie, function (v) { x.pie = v; cambio(); }, { maxlength: L.LIM.corto }))
          ]),
          accionesItem(e.evidencias, i, repintar)
        ]));
      });
    }
    var archivo = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, hidden: true });
    function cargarArchivos(lista) {
      var arr = Array.prototype.slice.call(lista, 0, L.LIM.evidencias - e.evidencias.length);
      if (!arr.length) { avisar('Máximo ' + L.LIM.evidencias + ' evidencias por evento.', 'error'); return; }
      Promise.all(arr.map(function (f) {
        return comprimir(f).then(function (src) { return { src: src, pie: f.name.replace(/\.[^.]+$/, '').slice(0, 80) }; })
          .catch(function (err) { avisar(err.message, 'error'); return null; });
      })).then(function (res) {
        res.filter(Boolean).forEach(function (x) { x.momento = 'registro'; e.evidencias.push(x); });
        repintar(); cambio();
      });
    }
    archivo.addEventListener('change', function () { cargarArchivos(archivo.files); archivo.value = ''; });
    var zona = el('div', { class: 'zona-carga', tabindex: 0, role: 'button', onclick: function () { archivo.click(); },
      onkeydown: function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); archivo.click(); } } }, [
      el('strong', { text: 'Arrastre fotografías aquí o haga clic para seleccionarlas' }),
      el('span', { class: 'ayuda', text: 'Se reducen a ' + IMG_MAX + ' px y se incrustan en el JSON. Para muchas fotos, prefiera guardarlas en la carpeta img/ y usar la ruta.' })
    ]);
    zona.addEventListener('dragover', function (ev) { ev.preventDefault(); zona.classList.add('sobre'); });
    zona.addEventListener('dragleave', function () { zona.classList.remove('sobre'); });
    zona.addEventListener('drop', function (ev) { ev.preventDefault(); zona.classList.remove('sobre'); cargarArchivos(ev.dataTransfer.files); });

    var ruta = el('input', { type: 'text', placeholder: 'img/estacion-curumani-antes.jpg', maxlength: 200 });
    var agregarRuta = el('button', { class: 'btn btn-peq', type: 'button', text: 'Agregar por ruta', onclick: function () {
      var valor = ruta.value.trim().replace(/^"|"$/g, '').replace(/\\/g, '/');   // admite rutas copiadas de Windows
      // ruta completa del disco (C:/.../img/foto.jpg o file:///...): se convierte a relativa img/...
      if (/^([a-z]:\/|file:\/\/|\/)/i.test(valor)) {
        var pos = valor.toLowerCase().lastIndexOf('/img/');
        if (pos < 0) { avisar('El navegador no puede abrir rutas completas del disco (C:\\...). Copie la foto dentro de la carpeta img/ del proyecto y escriba img/nombre.jpg.', 'error'); return; }
        valor = valor.slice(pos + 1);
        ruta.value = valor;
      }
      if (/[^\x00-\x7F]/.test(valor)) { avisar('La ruta tiene tildes, ñ u otros caracteres especiales. Renombre el archivo solo con letras sin tilde, números y guiones.', 'error'); return; }
      if (/\.(heic|heif)$/i.test(valor)) { avisar('Formato HEIC (iPhone) no compatible con los navegadores. Conviértala a JPG.', 'error'); return; }
      var s = L.srcSeguro(valor);
      if (!s) { avisar('Ruta no válida. Debe empezar por img/ y terminar en .jpg, .png o .webp (ej. img/pelaya/foto1.jpg).', 'error'); return; }
      if (e.evidencias.length >= L.LIM.evidencias) { avisar('Máximo ' + L.LIM.evidencias + ' evidencias por evento.', 'error'); return; }
      // comprobar que la imagen realmente existe en esa ruta antes de agregarla
      agregarRuta.disabled = true;
      var prueba = new Image();
      prueba.onload = function () {
        agregarRuta.disabled = false;
        e.evidencias.push({ src: s, momento: 'registro', pie: '' });
        ruta.value = ''; repintar(); cambio();
        avisar('Foto agregada. Recuerde «Exportar para publicar» y copiar la carpeta img/ junto con data/.', 'ok');
      };
      prueba.onerror = function () {
        agregarRuta.disabled = false;
        avisar('No se encontró «' + s + '» dentro de la carpeta del proyecto (la misma donde está admin.html). Copie allí la carpeta img/ con sus fotos y revise que el nombre coincida exactamente, incluidas mayúsculas y extensión (.jpg ≠ .JPG ≠ .jpeg).', 'error');
      };
      prueba.src = s;
    } });

    bloque.appendChild(el('div', { class: 'bloque-cab' }, [el('h3', { text: 'Registro fotográfico (mosaico)' })]));
    bloque.appendChild(cont);
    bloque.appendChild(zona); bloque.appendChild(archivo);
    bloque.appendChild(el('div', { class: 'ruta-img' }, [ruta, agregarRuta]));
    bloque.appendChild(el('p', { class: 'ayuda', text: 'La primera foto se muestra en grande en el mosaico; use ↑ ↓ para ordenarlas. Marque «Antes» o «Después» si aplica; el pie de foto se ve al ampliarla.' }));
    repintar();
    return bloque;
  }

  /* ===================== configuración ===================== */
  function pintarConfig() {
    var v = $('vistaConfig'); v.textContent = '';
    var m = D.meta;
    function upd(fn) { return function (val) { fn(val); cambio(); }; }
    v.appendChild(el('section', { class: 'tarjeta' }, [
      el('h2', { text: 'Encabezado de la presentación' }),
      el('div', { class: 'rejilla' }, [
        campo('Título', entrada('text', m.titulo, upd(function (x) { m.titulo = x; }), { maxlength: L.LIM.titulo }), 'c8'),
        campo('Sigla de la unidad', entrada('text', m.unidad, upd(function (x) { m.unidad = x; }), { maxlength: 20 }), 'c4'),
        campo('Subtítulo', entrada('text', m.subtitulo, upd(function (x) { m.subtitulo = x; }), { maxlength: L.LIM.corto }), 'c12'),
        campo('Dependencia', entrada('text', m.dependencia, upd(function (x) { m.dependencia = x; }), { maxlength: L.LIM.corto }), 'c8'),
        campo('Periodo', entrada('text', m.periodo, upd(function (x) { m.periodo = x; }), { maxlength: 40 }), 'c4'),
        campo('Mensaje del balance de gestión (cierre)', area(m.mensajeCierre, upd(function (x) { m.mensajeCierre = x; }), 400), 'c12',
          'Frase que aparece al finalizar la línea de tiempo de cada unidad. Si se deja vacío se usa un mensaje predeterminado.'),
        el('label', { class: 'interruptor c12' }, [
          (function () { var c = el('input', { type: 'checkbox', checked: m.ejemplo }); c.addEventListener('change', function () { m.ejemplo = c.checked; cambio(); }); return c; })(),
          'Mostrar la insignia «Datos de ejemplo» (desmarque cuando cargue la información real)'
        ])
      ])
    ]));

    var filas = el('div');
    function pintarTipos() {
      filas.textContent = '';
      D.tipos.forEach(function (t, i) {
        var usados = D.eventos.filter(function (e) { return e.tipo === t.id; }).length;
        var color = el('input', { type: 'color', value: t.color, 'aria-label': 'Color' });
        color.addEventListener('input', function () { t.color = color.value; pintarLista(); cambio(); });
        filas.appendChild(el('div', { class: 'tipo-fila' }, [
          color,
          entrada('text', t.nombre, function (x) { t.nombre = x; pintarLista(); cambio(); }, { maxlength: 60, 'aria-label': 'Nombre del tipo' }),
          el('code', { text: t.id + ' · ' + usados + ' evento(s)' }),
          el('button', { class: 'btn btn-peq btn-peligro', type: 'button', text: 'Quitar', disabled: usados > 0 || D.tipos.length === 1,
            title: usados ? 'Está en uso por eventos' : '', onclick: function () { D.tipos.splice(i, 1); pintarTipos(); cambio(); } })
        ]));
      });
    }
    v.appendChild(el('section', { class: 'tarjeta' }, [
      el('div', { class: 'bloque-cab' }, [
        el('h2', { text: 'Tipos de atentado' }),
        el('button', { class: 'btn btn-peq', type: 'button', text: '+ Agregar tipo', onclick: function () {
          D.tipos.push({ id: 'tipo-' + Date.now().toString(36), nombre: 'Nuevo tipo', color: '#00a888' }); pintarTipos(); cambio();
        } })
      ]),
      el('p', { class: 'ayuda', text: 'Los colores iniciales están validados para distinguirse entre sí, incluso con daltonismo, sobre el fondo oscuro. Si agrega tipos, prefiera: #00a888, #e24d8b, #0aac23.' }),
      filas
    ]));
    pintarTipos();

    var global = L.normIndicadores(D.eventos[0] && D.eventos[0].indicadores);
    v.appendChild(el('section', { class: 'tarjeta' }, [
      el('div', { class: 'bloque-cab' }, [
        el('h2', { text: 'Cuadros bajo la síntesis · todos los atentados' }),
        el('button', { class: 'btn btn-peq btn-primario', type: 'button', text: 'Aplicar a todos los atentados', onclick: function () {
          if (!confirm('¿Aplicar esta selección de cuadros a los ' + D.eventos.length + ' atentados? Reemplaza la configuración individual.')) return;
          D.eventos.forEach(function (e) { e.indicadores = L.normIndicadores(global); });
          pintarEditor(); cambio(); avisar('Selección aplicada a todos los atentados.', 'ok');
        } })
      ]),
      el('p', { class: 'ayuda', text: 'Seleccione los cuadros y pulse «Aplicar a todos». Después puede ajustar cada atentado en su ficha de edición.' }),
      casillasIndicadores(global, function () {})
    ]));

    var filasF = el('div');
    function pintarFases() {
      filasF.textContent = '';
      D.fases.forEach(function (f, i) {
        var usados = D.eventos.reduce(function (n, e) { return n + e.actividades.filter(function (a) { return a.fase === f.id; }).length; }, 0);
        filasF.appendChild(el('div', { class: 'tipo-fila fase-fila' }, [
          el('span', { class: 'fase-n', text: String(i + 1) }),
          (function () {
            var nombre = entrada('text', f.nombre, function (x) { renombrarFase(f, x); }, { maxlength: 80, 'aria-label': 'Nombre de la fase ' + (i + 1) });
            nombre.addEventListener('blur', function () {
              if (!nombre.value.trim()) { renombrarFase(f, 'Fase ' + (i + 1)); nombre.value = f.nombre; }
            });
            return nombre;
          })(),
          el('code', { text: usados + ' gestión(es)' }),
          el('div', { class: 'grupo-btn' }, [
            el('button', { class: 'btn btn-peq', type: 'button', text: '↑', disabled: i === 0, 'aria-label': 'Subir', onclick: function () { mover(D.fases, i, -1); pintarFases(); cambio(); } }),
            el('button', { class: 'btn btn-peq', type: 'button', text: '↓', disabled: i === D.fases.length - 1, 'aria-label': 'Bajar', onclick: function () { mover(D.fases, i, 1); pintarFases(); cambio(); } }),
            el('button', { class: 'btn btn-peq btn-peligro', type: 'button', text: 'Quitar', disabled: usados > 0 || D.fases.length === 1,
              title: usados ? 'No se puede quitar: está asignada a ' + usados + ' gestión(es). Cámbielas de fase primero.' : '',
              onclick: function () {
                if (!confirm('¿Quitar la fase «' + f.nombre + '»?')) return;
                D.fases.splice(i, 1); pintarFases(); cambio();
              } })
          ])
        ]));
      });
    }
    // primera tarjeta de la configuración, para encontrarla fácil
    v.insertBefore(el('section', { class: 'tarjeta', id: 'tarjetaFases' }, [
      el('div', { class: 'bloque-cab' }, [
        el('h2', { text: 'Fases del trámite' }),
        el('button', { class: 'btn btn-peq btn-primario', type: 'button', text: '+ Agregar fase', onclick: function () {
          D.fases.push({ id: 'fase-' + Date.now().toString(36), nombre: 'Nueva fase' }); pintarFases(); cambio();
          var ins = filasF.querySelectorAll('input'); var u = ins[ins.length - 1]; u.focus(); u.select();
        } })
      ]),
      el('p', { class: 'ayuda', text: 'Escriba sobre el nombre para modificarlo: el cambio se aplica a todas las gestiones de esa fase. En la presentación las fases se numeran según el orden cronológico en que se realizaron en cada atentado (1, 2, 3… sin saltos); este orden solo se usa para la tabla comparativa. Solo se pueden quitar fases sin gestiones asignadas.' }),
      filasF
    ]), v.firstChild);
    pintarFases();
  }

  /** Cambia el nombre de una fase y actualiza los títulos de gestión que usaban el nombre anterior */
  function renombrarFase(f, nuevo) {
    var anterior = f.nombre;
    f.nombre = nuevo;
    D.eventos.forEach(function (e) {
      e.actividades.forEach(function (a) { if (a.fase === f.id && (!a.titulo || a.titulo === anterior)) a.titulo = nuevo; });
    });
    cambio();
  }
  function irAFases() {
    document.querySelector('.pestana[data-pestana="config"]').click();
    var t = $('tarjetaFases');
    if (t) { t.scrollIntoView({ behavior: 'smooth', block: 'start' }); var i = t.querySelector('input'); if (i) setTimeout(function () { i.focus(); }, 400); }
  }

  /* ===================== importar / exportar ===================== */
  function importar() {
    var f = this.files[0]; this.value = '';
    if (!f) return;
    if (f.size > 40 * 1048576) { avisar('El archivo supera 40 MB.', 'error'); return; }
    var lector = new FileReader();
    lector.onload = function () {
      var datos;
      try { datos = JSON.parse(lector.result); } catch (e) { avisar('El archivo no es un JSON válido.', 'error'); return; }
      var v = L.validar(datos);
      if (!v.ok) { avisar('No se importó: ' + v.errores.slice(0, 3).join(' · '), 'error'); return; }
      if (!confirm('Se reemplazarán los ' + D.eventos.length + ' eventos actuales por ' + v.datos.eventos.length + ' eventos del archivo. ¿Continuar?')) return;
      D = v.datos; selId = D.eventos.length ? D.eventos[0].id : null;
      pintarLista(); pintarEditor(); pintarConfig();
      guardarAhora();
      avisar('Importación correcta' + (v.avisos.length ? ' (con ' + v.avisos.length + ' aviso(s))' : '') + '.', 'ok');
    };
    lector.readAsText(f);
  }
  function exportar() {
    var v = L.validar(D);
    if (!v.ok) { avisar('Corrija antes de exportar: ' + v.errores.slice(0, 3).join(' · '), 'error'); return; }
    v.datos.meta.actualizado = new Date().toISOString().slice(0, 10);
    var json = JSON.stringify(v.datos, null, 2);
    L.descargar('eventos.json', json, 'application/json');
    setTimeout(function () {
      L.descargar('eventos.js', '/* Copia de data/eventos.json para abrir la presentación sin servidor. Generado por el administrador. */\nwindow.EVENTOS_DATA = ' + json + ';\n', 'text/javascript');
    }, 400);
    avisar('Se descargaron eventos.json y eventos.js: reemplácelos en la carpeta data/ y suba los cambios a GitHub.', 'ok');
  }
})();
