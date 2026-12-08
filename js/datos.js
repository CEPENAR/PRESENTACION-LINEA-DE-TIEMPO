/* =========================================================================
   Capa de datos compartida (presentación + administrador)
   - Carga: borrador local (localStorage) > data/eventos.json > data/eventos.js
   - Validación y normalización del esquema
   - Utilidades seguras de DOM (sin innerHTML con datos)
   ========================================================================= */
(function () {
  'use strict';

  var CLAVE_BORRADOR = 'lta.borrador.v1';
  var RUTA_JSON = 'data/eventos.json';
  var FASES_BASE = [
    { id: 'activacion', nombre: 'Activación del componente administrativo' },
    { id: 'concepto', nombre: 'Concepto técnico de funcionalidad' },
    { id: 'poliza', nombre: 'Afectación de póliza' },
    { id: 'orden', nombre: 'Orden de trabajo de mantenimiento (recursos propios)' },
    { id: 'entidades', nombre: 'Solicitud a entidades territoriales' }
  ];
  /* Cuadros (indicadores) que se muestran debajo de la síntesis de cada atentado */
  var INDICADORES = [
    { id: 'diasUltima', nombre: 'Días hasta la última gestión' },
    { id: 'fases', nombre: 'Fases gestionadas' },
    { id: 'soportes', nombre: 'Soportes documentales' },
    { id: 'dependencias', nombre: 'Dependencias involucradas' },
    { id: 'elementos', nombre: 'Elementos afectados (si hay dato)' },
    { id: 'horas', nombre: 'Tiempo de restablecimiento (si hay dato)' },
    { id: 'personal', nombre: 'Personal TIC desplegado (si hay dato)' }
  ];
  function normIndicadores(o) {
    var r = {};
    // por defecto ocultos: al seleccionar un ataque solo se ve la síntesis
    INDICADORES.forEach(function (i) { r[i.id] = !!(o && o[i.id] === true); });
    return r;
  }
  var MOMENTOS = { registro: 'Registro del hecho', antes: 'Antes', despues: 'Después' };
  var LIM = { titulo: 140, texto: 1200, corto: 200, actividades: 40, evidencias: 12, soportes: 30 };

  /* ---------- almacenamiento local (puede fallar: modo privado, iframes) ---------- */
  function leerBorrador() {
    try {
      var raw = localStorage.getItem(CLAVE_BORRADOR);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function guardarBorrador(datos) {
    try {
      localStorage.setItem(CLAVE_BORRADOR, JSON.stringify(datos));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: (e && e.name === 'QuotaExceededError')
        ? 'El navegador no tiene espacio suficiente. Reduzca o elimine fotografías, o use rutas a la carpeta img/.'
        : 'No fue posible guardar en este navegador.' };
    }
  }
  function borrarBorrador() { try { localStorage.removeItem(CLAVE_BORRADOR); } catch (e) {} }

  /* ---------- carga ---------- */
  function cargarPublicado() {
    return fetch(RUTA_JSON + '?v=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function () {
        if (window.EVENTOS_DATA) return JSON.parse(JSON.stringify(window.EVENTOS_DATA));
        throw new Error('No se pudo leer ' + RUTA_JSON);
      });
  }

  /** opciones.ignorarBorrador: true para forzar la versión publicada */
  function cargar(opciones) {
    opciones = opciones || {};
    var borrador = opciones.ignorarBorrador ? null : leerBorrador();
    if (borrador) {
      var v = validar(borrador);
      if (v.ok) return Promise.resolve({ datos: v.datos, origen: 'borrador', avisos: v.avisos });
    }
    return cargarPublicado().then(function (d) {
      var v = validar(d);
      if (!v.ok) throw new Error('Datos inválidos: ' + v.errores.join(' · '));
      return { datos: v.datos, origen: 'publicado', avisos: v.avisos };
    });
  }

  /* ---------- validación ---------- */
  function txt(v, max) {
    if (v === undefined || v === null) return '';
    return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
  }
  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    return isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null;
  }
  function fechaValida(f) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f || '')) return false;
    var d = new Date(f + 'T00:00:00');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
  }
  /** Fecha de actividad: día completo (AAAA-MM-DD) o solo mes (AAAA-MM) */
  function fechaActValida(f) {
    if (/^\d{4}-\d{2}$/.test(f || '')) return +f.slice(5, 7) >= 1 && +f.slice(5, 7) <= 12;
    return fechaValida(f);
  }
  function srcSeguro(src) {
    src = String(src || '').trim();
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(src)) return src;
    if (/^https:\/\/[^\s"'<>]+$/i.test(src)) return src;
    if (/^(\.\/)?img\/[\w\-./ ]+\.(png|jpe?g|webp|gif|svg)$/i.test(src) && src.indexOf('..') === -1) return src;
    return '';
  }
  /* Documento adjunto a un soporte: ruta relativa dentro de docs/ (o img/) o dirección https */
  var EXT_DOC = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|txt|csv|jpe?g|png|webp|gif)$/i;
  function archivoSeguro(ruta) {
    ruta = String(ruta || '').trim();
    if (!ruta) return '';
    if (/^https:\/\/[^\s"'<>]+$/i.test(ruta)) return ruta;
    if (/^(\.\/)?(docs|img)\/[\p{L}\p{N}_\-.\/ ()]+$/u.test(ruta) && ruta.indexOf('..') === -1 && EXT_DOC.test(ruta)) return ruta.replace(/^\.\//, '');
    return '';
  }
  function tipoArchivo(ruta) {
    var m = /\.([a-z0-9]+)$/i.exec(ruta || '');
    return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : '';
  }
  /** URL utilizable en href/src (codifica espacios y tildes de rutas locales) */
  function urlArchivo(ruta) { return /^https:/i.test(ruta) ? ruta : encodeURI(ruta); }
  function colorSeguro(c, defecto) {
    return /^#[0-9a-f]{6}$/i.test(c || '') ? c : defecto;
  }
  function idSeguro(id, prefijo) {
    id = String(id || '').replace(/[^\w\-]/g, '').slice(0, 40);
    return id || (prefijo + '-' + Math.random().toString(36).slice(2, 9));
  }

  function validar(d) {
    var errores = [], avisos = [];
    if (!d || typeof d !== 'object' || !Array.isArray(d.eventos)) {
      return { ok: false, errores: ['El archivo no contiene la lista "eventos".'], avisos: avisos };
    }
    var municipios = {};
    (window.MAPA_CESAR ? window.MAPA_CESAR.municipios : []).forEach(function (m) { municipios[m.codigo] = m; });

    var m = d.meta || {};
    var meta = {
      titulo: txt(m.titulo, LIM.titulo) || 'Línea de tiempo de atentados terroristas',
      subtitulo: txt(m.subtitulo, LIM.corto),
      unidad: txt(m.unidad, 20) || 'DECES',
      dependencia: txt(m.dependencia, LIM.corto),
      periodo: txt(m.periodo, 40),
      ejemplo: m.ejemplo === true,
      actualizado: fechaValida(m.actualizado) ? m.actualizado : '',
      mensajeCierre: txt(m.mensajeCierre, 400)
    };

    var tipos = (Array.isArray(d.tipos) ? d.tipos : []).map(function (t) {
      return { id: idSeguro(t.id, 'tipo'), nombre: txt(t.nombre, 60) || 'Sin nombre', color: colorSeguro(t.color, '#5a6472') };
    });
    if (!tipos.length) tipos = [{ id: 'otro', nombre: 'Otro', color: '#5a6472' }];
    var idsTipo = {}; tipos.forEach(function (t) { idsTipo[t.id] = true; });

    var fases = (Array.isArray(d.fases) && d.fases.length ? d.fases : FASES_BASE).map(function (f) {
      return { id: idSeguro(f.id, 'fase'), nombre: txt(f.nombre, 80) || 'Fase' };
    });
    var idsFase = {}; fases.forEach(function (f) { idsFase[f.id] = true; });

    var vistos = {};
    var eventos = [];
    d.eventos.forEach(function (e, i) {
      var etiqueta = 'Evento ' + (i + 1);
      if (!e || typeof e !== 'object') { avisos.push(etiqueta + ': registro vacío omitido.'); return; }
      if (!fechaValida(e.fecha)) { errores.push(etiqueta + ': fecha inválida (AAAA-MM-DD).'); return; }
      var mun = String(e.municipio || '');
      if (!municipios[mun]) { errores.push(etiqueta + ': municipio "' + mun + '" no corresponde a una estación del Cesar.'); return; }
      var id = idSeguro(e.id, 'ev');
      if (vistos[id]) id = idSeguro('', 'ev');
      vistos[id] = true;
      var tipo = idsTipo[e.tipo] ? e.tipo : (idsTipo.otro ? 'otro' : tipos[0].id);
      var c = e.cifras || {};
      eventos.push({
        id: id,
        visible: e.visible !== false,
        fecha: e.fecha,
        hora: /^([01]\d|2[0-3]):[0-5]\d$/.test(e.hora || '') ? e.hora : '',
        municipio: mun,
        estacion: txt(e.estacion, LIM.corto) || ('Estación de Policía ' + municipios[mun].nombre),
        tipo: tipo,
        titulo: txt(e.titulo, LIM.titulo) || 'Atentado',
        descripcion: txt(e.descripcion, LIM.texto),
        sintesis: txt(e.sintesis, LIM.texto),
        indicadores: normIndicadores(e.indicadores),
        cifras: {
          elementosAfectados: num(c.elementosAfectados),
          horasRestablecimiento: num(c.horasRestablecimiento),
          personalDesplegado: num(c.personalDesplegado),
          danos: txt(c.danos, LIM.texto)
        },
        actividades: (Array.isArray(e.actividades) ? e.actividades : []).slice(0, LIM.actividades).map(function (a) {
          a = a || {};
          var f = fechaActValida(a.fecha) ? a.fecha : '';
          return {
            fecha: f,
            fechaFin: (f.length === 10 && fechaValida(a.fechaFin) && a.fechaFin > f) ? a.fechaFin : '',
            fase: idsFase[a.fase] ? a.fase : fases[0].id,
            titulo: txt(a.titulo, LIM.titulo) || 'Actividad',
            detalle: txt(a.detalle, LIM.texto),
            soportes: (Array.isArray(a.soportes) ? a.soportes : []).slice(0, LIM.soportes).map(function (x) {
              x = x || {};
              return { dependencia: txt(x.dependencia, 40), documento: txt(x.documento, LIM.corto), archivo: archivoSeguro(x.archivo) };
            }).filter(function (x) { return x.dependencia || x.documento || x.archivo; })
          };
        }).sort(function (a, b) { return (a.fecha || '9999').localeCompare(b.fecha || '9999'); }),
        evidencias: (Array.isArray(e.evidencias) ? e.evidencias : []).slice(0, LIM.evidencias).map(function (ev) {
          var s = srcSeguro(ev && ev.src);
          if (!s && ev && ev.src) avisos.push(etiqueta + ': se omitió una imagen con ruta no permitida.');
          var mom = ev && MOMENTOS[ev.momento] ? ev.momento : 'registro';
          return { src: s, momento: mom, pie: txt(ev && ev.pie, LIM.corto) };
        }).filter(function (ev) { return ev.src; })
      });
    });
    eventos.sort(function (a, b) { return (a.fecha + a.hora).localeCompare(b.fecha + b.hora); });
    return { ok: errores.length === 0, errores: errores, avisos: avisos,
      datos: { version: 2, meta: meta, tipos: tipos, fases: fases, eventos: eventos } };
  }

  /* ---------- utilidades ---------- */
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function partesFecha(f) {
    var p = (f || '').split('-');
    return { a: +p[0], m: +p[1] - 1, d: +p[2] };
  }
  function fechaCorta(f) { if (!f) return ''; var p = partesFecha(f); return (p.d ? p.d + ' ' : '') + MESES[p.m] + ' ' + p.a; }
  /** Días entre dos fechas AAAA-MM-DD (null si alguna es solo mes) */
  function diasEntre(a, b) {
    if (!a || !b || a.length !== 10 || b.length !== 10) return null;
    return Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);
  }
  function fechaLarga(f) { if (!f) return ''; var p = partesFecha(f); return (p.d ? p.d + ' de ' : '') + MESES_L[p.m] + ' de ' + p.a; }

  /** Crea elementos de forma segura: el('div', {class:'x', text:'...'}, [hijos]) */
  function el(tag, attrs, hijos) {
    var n = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach(function (s) { n.style.setProperty(s, v[s]); });
      else if (k.indexOf('on') === 0 && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    });
    (hijos || []).forEach(function (h) { if (h) n.appendChild(typeof h === 'string' ? document.createTextNode(h) : h); });
    return n;
  }
  function svgEl(tag, attrs) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function municipio(codigo) {
    var lista = window.MAPA_CESAR ? window.MAPA_CESAR.municipios : [];
    for (var i = 0; i < lista.length; i++) if (lista[i].codigo === codigo) return lista[i];
    return null;
  }
  function descargar(nombre, contenido, tipo) {
    var blob = new Blob([contenido], { type: tipo || 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  window.LTA = {
    FASES_BASE: FASES_BASE, MOMENTOS: MOMENTOS, INDICADORES: INDICADORES, normIndicadores: normIndicadores, LIM: LIM, fechaActValida: fechaActValida, diasEntre: diasEntre,
    cargar: cargar, cargarPublicado: cargarPublicado, validar: validar,
    leerBorrador: leerBorrador, guardarBorrador: guardarBorrador, borrarBorrador: borrarBorrador,
    srcSeguro: srcSeguro, archivoSeguro: archivoSeguro, tipoArchivo: tipoArchivo, urlArchivo: urlArchivo, fechaValida: fechaValida, fechaCorta: fechaCorta, fechaLarga: fechaLarga,
    partesFecha: partesFecha, MESES: MESES, el: el, svgEl: svgEl, municipio: municipio, descargar: descargar
  };
})();
