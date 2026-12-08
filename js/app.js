/* =========================================================================
   Línea de tiempo de atentados · DECES — lógica de la presentación
   ========================================================================= */
(function () {
  'use strict';
  var L = window.LTA, el = L.el, svgEl = L.svgEl;
  var DURACION = 8000;          // ms en el paso «atentado» (reproducción automática)
  var DURACION_GESTION = 6000;  // ms en cada gestión por fase
  var MIN_REITERADA = 2;        // atentados para considerar una estación con ataques reiterados

  var E = {
    datos: null, tipos: {}, lista: [], idx: -1, g: -1, renderId: null, ficha: null, zoomLibre: null,
    vb: null, vbCompleto: null, zoomMun: null, rafZoom: 0,
    filtroTipo: '', filtroMun: '',
    reproduciendo: false, temporizador: null, inicioPaso: 0, raf: 0
  };
  var $ = function (id) { return document.getElementById(id); };
  var nodos = { mun: {}, est: {} };

  /* ===================== arranque ===================== */
  var params = new URLSearchParams(location.search);
  L.cargar({ ignorarBorrador: params.get('fuente') === 'publicado' })
    .then(function (r) {
      E.datos = r.datos;
      E.datos.tipos.forEach(function (t) { E.tipos[t.id] = t; });
      E.fases = {}; E.datos.fases.forEach(function (f) { E.fases[f.id] = f; });
      $('insBorrador').hidden = r.origen !== 'borrador';
      pintarCabecera();
      construirMapa();
      construirFiltros();
      aplicarFiltros(true);
      enlazarEventos();
      var desdeHash = leerHash();
      var mEst = /estacion=(\d{3})/.exec(location.hash);
      if (desdeHash >= 0) irA(desdeHash, E.g);
      else if (mEst && eventosDe(mEst[1]).length) mostrarEstacion(mEst[1]);
      else mostrarResumen();
      $('estadoCarga').classList.add('oculto');
      setTimeout(function () { $('estadoCarga').hidden = true; }, 600);
    })
    .catch(function (err) {
      var c = $('estadoCarga');
      c.classList.add('error');
      $('estadoTexto').textContent = 'No fue posible cargar la información. ' + err.message +
        '. Si abrió el archivo directamente, verifique que exista data/eventos.js o publique la carpeta en un servidor web.';
    });

  /* ===================== cabecera ===================== */
  function pintarCabecera() {
    var m = E.datos.meta;
    $('titulo').textContent = m.titulo;
    $('subtitulo').textContent = [m.subtitulo, m.periodo].filter(Boolean).join(' · ');
    $('sigla').textContent = m.unidad;
    $('insEjemplo').hidden = !m.ejemplo;
    document.title = m.titulo + ' · ' + m.unidad;
  }

  /* ===================== mapa ===================== */
  function construirMapa() {
    var mapa = window.MAPA_CESAR, svg = $('mapa');
    E.vbCompleto = [-20, -20, mapa.ancho + 40, mapa.alto + 40];
    E.vb = E.vbCompleto.slice();
    svg.setAttribute('viewBox', E.vb.join(' '));
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

    var defs = svgEl('defs');
    var filtro = svgEl('filter', { id: 'brillo', x: '-50%', y: '-50%', width: '200%', height: '200%' });
    filtro.appendChild(svgEl('feGaussianBlur', { stdDeviation: '6', result: 'b' }));
    var merge = svgEl('feMerge');
    merge.appendChild(svgEl('feMergeNode', { in: 'b' }));
    merge.appendChild(svgEl('feMergeNode', { in: 'SourceGraphic' }));
    filtro.appendChild(merge); defs.appendChild(filtro);
    svg.appendChild(defs);

    var gMun = svgEl('g'), gRuta = svgEl('g'), gEst = svgEl('g');
    mapa.municipios.forEach(function (m) {
      var p = svgEl('path', { d: m.path, class: 'mun', 'data-mun': m.codigo });
      nodos.mun[m.codigo] = p;
      gMun.appendChild(p);
    });
    var ruta = svgEl('polyline', { class: 'ruta', points: '' });
    gRuta.appendChild(ruta); nodos.ruta = ruta;

    mapa.municipios.forEach(function (m) {
      var g = svgEl('g', { class: 'est', 'data-est': m.codigo, transform: 'translate(' + m.x + ' ' + m.y + ')' });
      g.appendChild(svgEl('circle', { class: 'est-base', r: 4 }));
      var anillo = svgEl('circle', { class: 'est-reiterada', r: 20 });
      g.appendChild(anillo);
      var p1 = svgEl('circle', { class: 'est-pulso', r: 6 }), p2 = svgEl('circle', { class: 'est-pulso p2', r: 6 });
      var punto = svgEl('circle', { class: 'est-evento', r: 0, 'data-mun': m.codigo });
      var num = svgEl('text', { class: 'est-num' });
      var ancla = m.x > mapa.ancho * 0.62 ? 'end' : (m.x < mapa.ancho * 0.38 ? 'start' : 'middle');
      var etq = svgEl('text', { class: 'est-etiqueta', x: ancla === 'end' ? 14 : (ancla === 'start' ? -14 : 0), y: -28, 'text-anchor': ancla });
      etq.textContent = m.nombre;
      g.appendChild(p1); g.appendChild(p2); g.appendChild(punto); g.appendChild(num); g.appendChild(etq);
      nodos.est[m.codigo] = { g: g, punto: punto, num: num, pulsos: [p1, p2], etq: etq, anillo: anillo, x: m.x, y: m.y };
      gEst.appendChild(g);
    });
    svg.appendChild(gMun); svg.appendChild(gRuta); svg.appendChild(gEst);

    // interacción (delegada)
    svg.addEventListener('mousemove', function (ev) {
      var cod = ev.target.getAttribute && ev.target.getAttribute('data-mun');
      if (!cod) { ocultarTooltip(); return; }
      mostrarTooltip(cod, ev);
    });
    svg.addEventListener('mouseleave', ocultarTooltip);
    svg.addEventListener('click', function (ev) {
      var cod = ev.target.getAttribute && ev.target.getAttribute('data-mun');
      if (!cod) return;
      seleccionarMunicipio(cod);
    });
  }

  function eventosDe(cod) {
    return E.datos.eventos.filter(function (e) { return e.visible && e.municipio === cod; });
  }

  function actualizarMapa() {
    var visibles = E.datos.eventos.filter(function (e) { return e.visible; });
    var conteo = {};
    visibles.forEach(function (e) { conteo[e.municipio] = (conteo[e.municipio] || 0) + 1; });
    var max = Math.max.apply(null, [1].concat(Object.keys(conteo).map(function (k) { return conteo[k]; })));
    var actual = E.idx >= 0 ? E.lista[E.idx] : null;
    var munActivo = actual ? actual.municipio : E.ficha;
    var enLista = {};
    E.lista.forEach(function (e) { enLista[e.municipio] = true; });

    Object.keys(nodos.mun).forEach(function (cod) {
      var n = conteo[cod] || 0, p = nodos.mun[cod];
      // escala secuencial de un solo tono (azul), según número de eventos
      p.style.fill = n ? 'rgba(51, 140, 237, ' + (0.18 + 0.42 * (n / max)).toFixed(2) + ')' : '';
      p.classList.toggle('con-eventos', n > 0);
      p.classList.toggle('filtrado', E.filtroMun === cod);
      p.classList.toggle('activo', munActivo === cod);
    });

    Object.keys(nodos.est).forEach(function (cod) {
      var s = nodos.est[cod], n = conteo[cod] || 0;
      var evs = visibles.filter(function (e) { return e.municipio === cod; });
      var activo = munActivo === cod;
      var color = actual && activo ? E.tipos[actual.tipo].color : (evs.length ? E.tipos[evs[evs.length - 1].tipo].color : '');
      s.anillo.classList.toggle('visible', n >= MIN_REITERADA);
      s.anillo.style.stroke = color || 'transparent';
      s.punto.setAttribute('r', n ? (activo ? 16 : 11) : 0);
      s.punto.style.fill = color;
      s.punto.style.opacity = (!n || enLista[cod]) ? 1 : 0.35;
      s.punto.setAttribute('filter', activo ? 'url(#brillo)' : '');
      s.num.textContent = n > 1 ? n : '';
      s.pulsos.forEach(function (p) { p.style.stroke = color || 'transparent'; });
      s.g.classList.toggle('activa', activo);
      if (activo) s.g.parentNode.appendChild(s.g); // al frente
    });

    // ruta cronológica hasta el evento actual
    var hasta = E.idx >= 0 ? E.lista.slice(0, E.idx + 1) : (E.ficha ? eventosDe(E.ficha) : []);
    nodos.ruta.setAttribute('points', hasta.map(function (e) {
      var s = nodos.est[e.municipio]; return s.x + ',' + s.y;
    }).join(' '));

    var nEst = Object.keys(conteo).length;
    var nRei = Object.keys(conteo).filter(function (k) { return conteo[k] >= MIN_REITERADA; }).length;
    $('contadorMapa').textContent = nRei
      ? nEst + (nEst === 1 ? ' afectada' : ' afectadas') + ' · ' + nRei + (nRei === 1 ? ' reiterada' : ' reiteradas')
      : nEst + (nEst === 1 ? ' estación afectada' : ' estaciones afectadas');
    aplicarZoom();
  }

  /* ===================== zoom a la jurisdicción ===================== */
  function seleccionarMunicipio(cod) {
    var n = eventosDe(cod).length;
    if (n >= MIN_REITERADA) { E.zoomLibre = null; mostrarEstacion(cod); }
    else if (n) { E.zoomLibre = null; E.filtroMun = cod; aplicarFiltros(true); ir(0); }
    else {
      // municipio sin registros: solo se enfoca su jurisdicción
      if (E.filtroMun || E.ficha) { E.filtroMun = ''; aplicarFiltros(true); }
      E.zoomLibre = cod;
      mostrarResumen();
    }
  }
  function verTodoElCesar() {
    E.zoomLibre = null;
    if (E.filtroMun) { E.filtroMun = ''; aplicarFiltros(true); }
    mostrarResumen();
  }
  function objetivoZoom() { return E.ficha || E.filtroMun || E.zoomLibre || null; }

  function aplicarZoom() {
    var cod = objetivoZoom();
    var svg = $('mapa');
    svg.classList.toggle('enfocado', !!cod);
    Object.keys(nodos.mun).forEach(function (c) {
      nodos.mun[c].classList.toggle('enfoque', c === cod);
      nodos.est[c].g.classList.toggle('enfoque', c === cod);
    });
    $('btnVolverMapa').hidden = !cod;
    $('tituloMapa').textContent = cod ? 'Jurisdicción · ' + L.municipio(cod).nombre : 'Estaciones · Cesar';
    if (cod === E.zoomMun) return;
    E.zoomMun = cod;
    var destino = E.vbCompleto.slice();
    if (cod) {
      var b = nodos.mun[cod].getBBox();
      var pad = Math.max(b.width, b.height) * 0.18 + 10;
      destino = [b.x - pad, b.y - pad, b.width + pad * 2, b.height + pad * 2];
      // mantener la proporción del contenedor para que el municipio quede centrado y grande
      var caja = svg.getBoundingClientRect(), rel = caja.width && caja.height ? caja.width / caja.height : 0.4;
      if (destino[2] / destino[3] < rel) { var w = destino[3] * rel; destino[0] -= (w - destino[2]) / 2; destino[2] = w; }
      else { var h = destino[2] / rel; destino[1] -= (h - destino[3]) / 2; destino[3] = h; }
    }
    animarVista(destino);
  }
  function animarVista(destino) {
    cancelAnimationFrame(E.rafZoom);
    var origen = E.vb.slice(), t0 = performance.now();
    var dur = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 750;
    (function paso(t) {
      var k = Math.min(1, (t - t0) / dur);
      var e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; // easeInOutCubic
      E.vb = origen.map(function (o, i) { return o + (destino[i] - o) * e; });
      $('mapa').setAttribute('viewBox', E.vb.join(' '));
      escalarSimbolos();
      if (k < 1) E.rafZoom = requestAnimationFrame(paso);
    })(t0);
  }
  /* los símbolos de estación conservan su tamaño en pantalla al hacer zoom */
  function escalarSimbolos() {
    var esc = E.vb[2] / E.vbCompleto[2];
    Object.keys(nodos.est).forEach(function (c) {
      var s = nodos.est[c];
      s.g.setAttribute('transform', 'translate(' + s.x + ' ' + s.y + ') scale(' + esc.toFixed(4) + ')');
    });
  }

  function mostrarTooltip(cod, ev) {
    var m = L.municipio(cod), t = $('tooltip');
    var evs = eventosDe(cod);
    t.textContent = '';
    t.appendChild(el('strong', { text: m.nombre }));
    t.appendChild(el('span', { text: !evs.length ? 'Sin registros · clic para ver su jurisdicción'
      : evs.length >= MIN_REITERADA ? evs.length + ' atentados · ataques reiterados · clic para ver la ficha'
      : '1 atentado registrado · clic para ver su jurisdicción' }));
    var caja = $('mapa').parentNode.getBoundingClientRect();
    t.style.left = (ev.clientX - caja.left) + 'px';
    t.style.top = (ev.clientY - caja.top) + 'px';
    t.hidden = false;
  }
  function ocultarTooltip() { $('tooltip').hidden = true; }

  function pintarLeyenda() {
    var usados = {};
    E.datos.eventos.forEach(function (e) { if (e.visible) usados[e.tipo] = true; });
    var c = $('leyenda'); c.textContent = '';
    E.datos.tipos.forEach(function (t) {
      if (!usados[t.id]) return;
      c.appendChild(el('span', {}, [el('i', { style: { background: t.color } }), t.nombre]));
    });
  }

  /* ===================== filtros ===================== */
  function construirFiltros() {
    var sel = $('filtroTipo');
    var usados = {};
    E.datos.eventos.forEach(function (e) { if (e.visible) usados[e.tipo] = true; });
    E.datos.tipos.forEach(function (t) {
      if (usados[t.id]) sel.appendChild(el('option', { value: t.id, text: t.nombre }));
    });
    sel.addEventListener('change', function () { E.filtroTipo = sel.value; aplicarFiltros(); });
    pintarLeyenda();
  }

  function alternarFiltroMun(cod) {
    E.filtroMun = E.filtroMun === cod ? '' : cod;
    aplicarFiltros();
    if (E.filtroMun && E.lista.length) ir(0);
  }

  function aplicarFiltros(inicial) {
    var actualId = E.idx >= 0 && E.lista[E.idx] ? E.lista[E.idx].id : null;
    E.lista = E.datos.eventos.filter(function (e) {
      return e.visible && (!E.filtroTipo || e.tipo === E.filtroTipo) && (!E.filtroMun || e.municipio === E.filtroMun);
    });
    var nuevo = -1;
    E.lista.forEach(function (e, i) { if (e.id === actualId) nuevo = i; });
    E.idx = nuevo;
    if (nuevo < 0) E.g = -1;

    var chip = $('chipEstacion');
    chip.textContent = '';
    if (E.filtroMun) {
      chip.appendChild(document.createTextNode('Estación: ' + L.municipio(E.filtroMun).nombre));
      chip.appendChild(el('button', { type: 'button', 'aria-label': 'Quitar filtro', text: '×', onclick: function () { alternarFiltroMun(E.filtroMun); } }));
    }
    chip.hidden = !E.filtroMun;
    construirPista();
    if (!inicial) { if (E.idx < 0) mostrarResumen(); else refrescar(); }
  }

  /* ===================== pista inferior ===================== */
  /* fecha usable en la escala: las de solo mes se ubican a mitad de mes */
  function fechaPos(f) { return f && f.length === 7 ? f + '-15' : f; }
  function rangoFechas() {
    var evs = E.lista.length ? E.lista : E.datos.eventos.filter(function (e) { return e.visible; });
    var fs = [];
    evs.forEach(function (e) {
      fs.push(e.fecha);
      e.actividades.forEach(function (a) { if (a.fecha) fs.push(fechaPos(a.fecha)); if (a.fechaFin) fs.push(a.fechaFin); });
    });
    if (!fs.length) { var a = new Date().getFullYear(); return { ini: new Date(a, 0, 1), fin: new Date(a, 11, 31) }; }
    fs.sort();
    var p0 = L.partesFecha(fs[0]), p1 = L.partesFecha(fs[fs.length - 1]);
    return { ini: new Date(p0.a, p0.m, 1), fin: new Date(p1.a, p1.m + 1, 1) };
  }
  function posicion(fecha, r) {
    var p = L.partesFecha(fechaPos(fecha)), d = new Date(p.a, p.m, p.d, 12);
    return Math.min(100, Math.max(0, (d - r.ini) / (r.fin - r.ini) * 100));
  }

  /* ---------- pasos: atentado, luego cada gestión por fase ---------- */
  function listaPasos() {
    var ps = [];
    E.lista.forEach(function (e, i) {
      ps.push({ ev: i, g: -1 });
      e.actividades.forEach(function (a, j) { ps.push({ ev: i, g: j }); });
    });
    return ps;
  }
  function pasoActual() {
    var ps = listaPasos();
    for (var k = 0; k < ps.length; k++) if (ps[k].ev === E.idx && ps[k].g === E.g) return k;
    return -1;
  }
  function nombreFase(id) { return (E.fases[id] || { nombre: '' }).nombre; }

  function construirPista() {
    var pista = $('pista'); pista.textContent = '';
    var r = rangoFechas();
    var ancho = pista.clientWidth || 1000;
    pista.appendChild(el('div', { class: 'pista-eje' }));

    // tramo de cada atentado: desde el hecho hasta su última gestión
    E.lista.forEach(function (e) {
      var fin = e.fecha;
      e.actividades.forEach(function (a) { var f = fechaPos(a.fechaFin || a.fecha); if (f && f > fin) fin = f; });
      var x0 = posicion(e.fecha, r), x1 = posicion(fin, r);
      if (x1 > x0) pista.appendChild(el('div', { class: 'tramo', style: { left: x0 + '%', width: (x1 - x0) + '%', background: E.tipos[e.tipo].color } }));
    });
    nodos.avance = el('div', { class: 'pista-avance', style: { width: '0%' } });
    pista.appendChild(nodos.avance);

    // intervalos entre atentados consecutivos: línea punteada con los días transcurridos
    for (var k = 1; k < E.lista.length; k++) {
      var a0 = E.lista[k - 1], a1 = E.lista[k];
      var xa = posicion(a0.fecha, r), xb = posicion(a1.fecha, r);
      var dias = L.diasEntre(a0.fecha, a1.fecha);
      var mismaEst = a0.municipio === a1.municipio;
      var anchoPx = (xb - xa) / 100 * ancho;
      pista.appendChild(el('div', {
        class: 'intervalo' + (anchoPx < 70 ? ' estrecho' : ''),
        style: { left: xa + '%', width: (xb - xa) + '%' },
        title: dias + ' días entre ' + a0.titulo.toLowerCase() + ' (' + L.municipio(a0.municipio).nombre + ') y ' + a1.titulo.toLowerCase() + ' (' + L.municipio(a1.municipio).nombre + ')'
      }, [el('span', { class: 'intervalo-chip', text: dias + (dias === 1 ? ' día' : ' días') + (mismaEst && anchoPx > 160 ? ' · misma estación' : '') })]));
    }

    // marcas de mes (adaptadas al ancho del rango)
    var meses = (r.fin.getFullYear() - r.ini.getFullYear()) * 12 + r.fin.getMonth() - r.ini.getMonth();
    var paso = Math.max(1, Math.ceil(meses * 46 / ancho));
    if (meses > 24) paso = Math.max(paso, 3);
    for (var i = 0; i < meses; i += paso) {
      var f = new Date(r.ini.getFullYear(), r.ini.getMonth() + i, 1);
      var x = (f - r.ini) / (r.fin - r.ini) * 100;
      var txt = L.MESES[f.getMonth()] + (f.getMonth() === 0 || i === 0 ? ' ' + f.getFullYear() : '');
      pista.appendChild(el('span', { class: 'marca-mes', style: { left: x + '%' }, text: txt }));
    }

    // hitos de gestión (carril superior), separados si caen muy cerca
    nodos.hitos = [];
    var SEP = 26, ultimoPx = -999;
    var todos = [];
    E.lista.forEach(function (e, i) {
      e.actividades.forEach(function (a, j) { if (a.fecha) todos.push({ e: e, i: i, a: a, j: j, x: posicion(a.fecha, r) }); });
    });
    todos.sort(function (u, v) { return u.x - v.x || u.i - v.i || u.j - v.j; });
    todos.forEach(function (h) {
      var px = h.x / 100 * ancho;
      var desplazado = px - ultimoPx < SEP;
      if (desplazado) px = ultimoPx + SEP;
      ultimoPx = px;
      var n = h.j + 1; // numeración consecutiva según el orden cronológico del trámite de ese atentado
      var etq = 'Fase ' + n + ' · ' + nombreFase(h.a.fase) + ' · ' + L.fechaCorta(h.a.fecha);
      var b = el('button', {
        class: 'hito' + (desplazado ? ' desplazado' : ''), type: 'button', role: 'option', 'aria-label': h.e.titulo + ', ' + etq,
        style: { left: px + 'px', '--c': E.tipos[h.e.tipo].color, '--dx': (px - h.x / 100 * ancho) + 'px' },
        onclick: function () { detener(); irA(h.i, h.j); }
      }, [String(n), el('span', { class: 'punto-etq', text: etq })]);
      nodos.hitos.push({ b: b, ev: h.i, g: h.j });
      pista.appendChild(b);
    });

    // atentados (sobre el eje)
    nodos.puntos = [];
    E.lista.forEach(function (e, i) {
      var b = el('button', {
        class: 'punto punto-ataque', type: 'button', role: 'option',
        'aria-label': e.titulo + ', ' + L.fechaLarga(e.fecha) + ', ' + L.municipio(e.municipio).nombre,
        style: { left: posicion(e.fecha, r) + '%', background: E.tipos[e.tipo].color, '--c': E.tipos[e.tipo].color },
        onclick: function () { detener(); irA(i, -1); }
      }, [
        el('span', { class: 'punto-halo' }),
        el('span', { class: 'punto-num', text: String(i + 1) }),
        el('span', { class: 'punto-fecha', text: L.fechaCorta(e.fecha).replace(/ \d{4}$/, '') }),
        el('span', { class: 'punto-etq', text: e.titulo + ' · ' + L.fechaCorta(e.fecha) + ' · ' + L.municipio(e.municipio).nombre })
      ]);
      nodos.puntos.push(b);
      pista.appendChild(b);
    });
  }

  function actualizarPista() {
    var r = rangoFechas(), ps = listaPasos(), k = pasoActual();
    var orden = {}; ps.forEach(function (p, n) { orden[p.ev + ':' + p.g] = n; });
    function estado(nodo, n) {
      nodo.classList.toggle('activo', n === k);
      nodo.classList.toggle('visto', k >= 0 && n < k);
      nodo.classList.toggle('pendiente', k >= 0 && n > k);
      nodo.setAttribute('aria-selected', n === k ? 'true' : 'false');
    }
    nodos.puntos.forEach(function (p, i) {
      estado(p, orden[i + ':-1']);
      p.classList.toggle('en-curso', i === E.idx && E.g >= 0);
    });
    nodos.hitos.forEach(function (h) { estado(h.b, orden[h.ev + ':' + h.g]); });

    var x = 0;
    if (E.idx >= 0) {
      var e = E.lista[E.idx];
      x = E.g >= 0 && e.actividades[E.g].fecha ? posicion(e.actividades[E.g].fecha, r) : posicion(e.fecha, r);
    }
    nodos.avance.style.width = x + '%';
    var c = $('contador');
    if (E.idx < 0) c.textContent = E.lista.length + (E.lista.length === 1 ? ' atentado' : ' atentados');
    else {
      var ev = E.lista[E.idx];
      c.textContent = 'Atentado ' + (E.idx + 1) + '/' + E.lista.length +
        (E.g >= 0 ? ' · Fase ' + (E.g + 1) + ' de ' + ev.actividades.length + ': ' + nombreFase(ev.actividades[E.g].fase) : ' · ' + L.fechaCorta(ev.fecha));
    }
  }

  /* ===================== navegación ===================== */
  function ir(i) { irA(i, -1); }
  function irA(i, g) {
    if (!E.lista.length) { mostrarResumen(); return; }
    E.idx = Math.max(0, Math.min(E.lista.length - 1, i));
    var n = E.lista[E.idx].actividades.length;
    E.g = (g >= 0 && g < n) ? g : -1;
    escribirHash(E.lista[E.idx].id, E.g);
    refrescar();
  }
  function refrescar() {
    if (E.idx < 0) { mostrarResumen(); return; }
    E.ficha = null; E.zoomLibre = null;
    $('btnResumen').classList.remove('activo');
    var e = E.lista[E.idx];
    var clave = e.id + ':' + E.g;
    if (E.renderId !== clave) { pintarEvento(e); E.renderId = clave; }
    marcarGestion();
    actualizarMapa();
    actualizarPista();
  }
  function siguiente() {
    var ps = listaPasos(), k = pasoActual();
    if (k >= ps.length - 1) { detener(); mostrarCierre(); return; }
    irA(ps[k + 1].ev, ps[k + 1].g);
  }
  function anterior() {
    var ps = listaPasos(), k = pasoActual();
    if (k > 0) irA(ps[k - 1].ev, ps[k - 1].g);
    else if (k === 0) mostrarResumen();
  }

  function leerHash() {
    var m = /evento=([\w\-]+)(?:&g=(\d+))?/.exec(location.hash);
    if (!m) return -1;
    E.g = m[2] ? +m[2] : -1;
    for (var i = 0; i < E.lista.length; i++) if (E.lista[i].id === m[1]) return i;
    return -1;
  }
  function escribirHash(id, g) {
    try { history.replaceState(null, '', id ? '#evento=' + id + (g >= 0 ? '&g=' + g : '') : location.pathname + location.search); } catch (e) {}
  }

  /* reproducción automática */
  function reproducir() {
    if (!E.lista.length) return;
    E.reproduciendo = true;
    document.body.classList.add('reproduciendo');
    $('btnPlay').setAttribute('aria-label', 'Pausar');
    var ps = listaPasos();
    if (E.idx < 0 || pasoActual() >= ps.length - 1) irA(0, -1);
    programar();
  }
  function programar() {
    clearTimeout(E.temporizador); cancelAnimationFrame(E.raf);
    var dur = E.g >= 0 ? DURACION_GESTION : DURACION;
    E.inicioPaso = performance.now();
    E.temporizador = setTimeout(function () { siguiente(); if (E.reproduciendo) programar(); }, dur);
    (function animar() {
      var p = Math.min(100, (performance.now() - E.inicioPaso) / dur * 100);
      $('playProgreso').style.setProperty('--p', p);
      if (E.reproduciendo) E.raf = requestAnimationFrame(animar);
    })();
  }
  function detener() {
    E.reproduciendo = false;
    clearTimeout(E.temporizador); cancelAnimationFrame(E.raf);
    document.body.classList.remove('reproduciendo');
    $('btnPlay').setAttribute('aria-label', 'Reproducir');
    $('playProgreso').style.setProperty('--p', 0);
  }

  /* resalta la gestión actual dentro del detalle del evento */
  function marcarGestion() {
    var cont = $('detalle');
    (E.nodosAct || []).forEach(function (li, j) {
      li.classList.toggle('actual', j === E.g);
      li.classList.toggle('atenuada', E.g >= 0 && j !== E.g);
    });
    (E.nodosProc || []).forEach(function (b, j) {
      var idx = j - 1; // 0 = atentado
      b.classList.toggle('actual', idx === E.g);
      b.classList.toggle('hecho', idx < E.g);
      b.setAttribute('aria-current', idx === E.g ? 'step' : 'false');
    });
    var paso = E.nodosProc && E.nodosProc[E.g + 1];
    if (paso && paso.parentNode) {
      var tira = paso.parentNode;
      tira.scrollTo({ left: Math.max(0, paso.offsetLeft - tira.clientWidth / 2 + paso.clientWidth / 2), behavior: 'smooth' });
    }
    if (E.g >= 0 && E.nodosAct && E.nodosAct[E.g]) {
      var li = E.nodosAct[E.g];
      var alto = (E.nodosProc[0] && E.nodosProc[0].closest('.proceso')) ? E.nodosProc[0].closest('.proceso').offsetHeight : 0;
      var top = li.getBoundingClientRect().top - cont.getBoundingClientRect().top + cont.scrollTop - alto - 24;
      cont.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    } else cont.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ===================== vista: evento ===================== */
  function icono(d) {
    var s = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    s.appendChild(svgEl('path', { d: d }));
    return s;
  }
  function kpi(valor, unidad, etiqueta) {
    return el('div', { class: 'kpi' }, [
      el('div', { class: 'kpi-valor' }, [String(valor), unidad ? el('small', { text: unidad }) : null]),
      el('div', { class: 'kpi-etq', text: etiqueta })
    ]);
  }

  function faseIndice(id) {
    for (var i = 0; i < E.datos.fases.length; i++) if (E.datos.fases[i].id === id) return i;
    return 0;
  }
  function metricas(e) {
    var fases = {}, deps = {}, soportes = 0, diasUltima = null;
    e.actividades.forEach(function (a) {
      fases[a.fase] = true;
      soportes += a.soportes.length;
      a.soportes.forEach(function (x) { if (x.dependencia) deps[x.dependencia.toUpperCase()] = true; });
      var d = L.diasEntre(e.fecha, a.fechaFin || a.fecha);
      if (d !== null && (diasUltima === null || d > diasUltima)) diasUltima = d;
    });
    return { fases: Object.keys(fases).length, dependencias: Object.keys(deps).length, soportes: soportes, diasUltima: diasUltima };
  }
  /** Días desde el atentado hasta la primera gestión de una fase (null si no existe o solo se conoce el mes) */
  function diasAFase(e, faseId) {
    var a = e.actividades.filter(function (x) { return x.fase === faseId; })[0];
    if (!a) return { existe: false };
    return { existe: true, dias: L.diasEntre(e.fecha, a.fecha), fecha: a.fecha };
  }

  /* franja de proceso: atentado → gestiones (navegable) */
  function franjaProceso(e) {
    E.nodosProc = [];
    var tira = el('ol', { class: 'proceso', 'aria-label': 'Línea de tiempo del trámite' });
    function pasoProc(i, titulo, fecha, extra, clase) {
      var b = el('button', { type: 'button', class: 'proc-paso ' + (clase || ''), onclick: function () { detener(); irA(E.idx, i); } }, [
        el('span', { class: 'proc-num', text: i < 0 ? '!' : String(i + 1) }),
        el('span', { class: 'proc-txt' }, [
          el('strong', { text: titulo }),
          el('small', { text: fecha + (extra ? ' · ' + extra : '') })
        ])
      ]);
      E.nodosProc.push(b);
      tira.appendChild(el('li', {}, [b]));
    }
    pasoProc(-1, 'Atentado', L.fechaCorta(e.fecha) + (e.hora ? ' ' + e.hora : ''), '', 'proc-atentado');
    e.actividades.forEach(function (a, j) {
      var d = L.diasEntre(e.fecha, a.fecha);
      pasoProc(j, nombreFase(a.fase) || a.titulo, a.fecha ? L.fechaCorta(a.fecha) : 'Sin fecha', d === null ? '' : (d === 0 ? 'mismo día' : '+' + d + ' d'));
    });
    return tira;
  }

  function pintarEvento(e) {
    E.nodosAct = [];
    if (E.g >= 0 && e.actividades[E.g]) { pintarFase(e, e.actividades[E.g]); return; }
    var cont = $('detalle'), t = E.tipos[e.tipo], mun = L.municipio(e.municipio), p = L.partesFecha(e.fecha);
    cont.textContent = '';
    var v = el('article', { class: 'entrada' });

    v.appendChild(el('div', { class: 'ev-cab' }, [
      el('div', {}, [
        el('div', { class: 'ev-fecha' }, [
          el('span', { class: 'ev-dia', text: String(p.d).padStart(2, '0') }),
          el('span', { class: 'ev-mes', text: L.MESES[p.m] + ' ' + p.a }),
          e.hora ? el('span', { class: 'ev-hora', text: e.hora + ' h' }) : null
        ]),
        el('span', { class: 'chip-tipo' }, [el('i', { style: { background: t.color } }), t.nombre])
      ]),
      el('div', { class: 'ev-indice' }, [el('b', { text: String(E.idx + 1).padStart(2, '0') }), ' / ' + String(E.lista.length).padStart(2, '0')])
    ]));

    v.appendChild(el('div', {}, [
      el('h2', { class: 'ev-titulo', text: e.titulo }),
      el('p', { class: 'ev-estacion' }, [icono('M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'), e.estacion + ' · ' + mun.nombre]),
      avisoReiterada(e)
    ]));

    // síntesis + mosaico de fotos
    var lead = e.sintesis || e.descripcion;
    var hechos = el('ul', { class: 'sintesis-hechos' });
    sintesisAuto(e).forEach(function (h) { hechos.appendChild(el('li', { text: h })); });
    v.appendChild(el('div', { class: 'sintesis-rejilla' }, [
      el('section', { class: 'sintesis' }, [
        el('h3', { class: 'seccion-tit', text: 'Síntesis del ataque' }),
        lead ? el('p', { class: 'sintesis-lead', text: lead }) : null,
        hechos
      ]),
      el('section', { class: 'mosaico-caja' }, [
        el('h3', { class: 'seccion-tit', text: 'Registro fotográfico' + (e.evidencias.length ? ' · ' + e.evidencias.length : '') }),
        mosaico(e)
      ])
    ]));

    // cuadros de indicadores: cada uno se habilita o deshabilita por atentado en el administrador
    var c = e.cifras, met = metricas(e), on = e.indicadores || L.normIndicadores();
    var tiles = [];
    if (on.diasUltima) tiles.push(kpi(met.diasUltima === null ? '—' : met.diasUltima, met.diasUltima === null ? '' : 'días', 'Hasta la última gestión'));
    if (on.fases) tiles.push(kpi(met.fases, '/ ' + E.datos.fases.length, 'Fases gestionadas'));
    if (on.soportes) tiles.push(kpi(met.soportes, '', 'Soportes documentales'));
    if (on.dependencias) tiles.push(kpi(met.dependencias, '', 'Dependencias involucradas'));
    if (on.elementos && c.elementosAfectados !== null) tiles.push(kpi(c.elementosAfectados, '', 'Elementos afectados'));
    if (on.horas && c.horasRestablecimiento !== null) tiles.push(kpi(c.horasRestablecimiento, 'h', 'Tiempo de restablecimiento'));
    if (on.personal && c.personalDesplegado !== null) tiles.push(kpi(c.personalDesplegado, '', 'Personal TIC desplegado'));
    if (tiles.length) v.appendChild(el('div', { class: 'kpis' }, tiles));

    if (e.actividades.length) v.appendChild(el('p', { class: 'pista-avanzar', text: 'Avance con ▶ o → para recorrer las ' + e.actividades.length + ' fases del trámite.' }));
    cont.appendChild(v);
    cont.scrollTop = 0;
  }

  /* Vista exclusiva de una fase: solo su información */
  function pintarFase(e, a) {
    var cont = $('detalle'), mun = L.municipio(e.municipio);
    var fase = E.fases[a.fase] || { nombre: a.titulo };
    var n = E.g + 1; // posición cronológica dentro del trámite del atentado
    var dias = L.diasEntre(e.fecha, a.fecha), diasFin = a.fechaFin ? L.diasEntre(e.fecha, a.fechaFin) : null;
    cont.textContent = '';

    // contexto mínimo del atentado (clic para volver a él)
    cont.appendChild(el('button', { type: 'button', class: 'fase-contexto', onclick: function () { detener(); irA(E.idx, -1); } }, [
      el('i', { style: { background: E.tipos[e.tipo].color } }),
      el('span', { text: e.titulo + ' · ' + e.estacion + ' · ' + L.fechaCorta(e.fecha) + (e.hora ? ' ' + e.hora : '') }),
      el('span', { class: 'fase-paso', text: 'Gestión ' + (E.g + 1) + ' de ' + e.actividades.length })
    ]));
    cont.appendChild(franjaProceso(e));

    var v = el('article', { class: 'entrada fase-vista' });
    var p = a.fecha ? L.partesFecha(a.fecha) : null;
    v.appendChild(el('div', { class: 'fase-cab' }, [
      el('div', { class: 'fase-num-grande', text: String(n) }),
      el('div', {}, [
        el('span', { class: 'fase-etq', text: 'Fase ' + n + ' de ' + e.actividades.length }),
        el('h2', { class: 'ev-titulo', text: fase.nombre }),
        a.titulo && a.titulo !== fase.nombre ? el('p', { class: 'ev-estacion', text: a.titulo }) : null
      ])
    ]));

    var fechaTxt = !a.fecha ? 'Fecha por definir'
      : a.fechaFin ? L.fechaCorta(a.fecha) + ' – ' + L.fechaCorta(a.fechaFin)
      : (a.fecha.length === 7 ? L.fechaLarga(a.fecha) + ' (día por confirmar)' : L.fechaLarga(a.fecha));
    var deps = {};
    a.soportes.forEach(function (x) { if (x.dependencia) deps[x.dependencia.toUpperCase()] = true; });
    v.appendChild(el('div', { class: 'kpis' }, [
      el('div', { class: 'kpi kpi-fecha' }, [
        el('div', { class: 'kpi-valor' }, [p && p.d ? String(p.d).padStart(2, '0') : '—', el('small', { text: p ? L.MESES[p.m] + ' ' + p.a : '' })]),
        el('div', { class: 'kpi-etq', text: fechaTxt })
      ]),
      kpi(dias === null ? '—' : dias, dias === null ? '' : (dias === 1 ? 'día' : 'días'),
        'Desde el atentado' + (diasFin !== null ? ' (hasta el día ' + diasFin + ')' : '')),
      kpi(a.soportes.length, '', (a.soportes.length === 1 ? 'Soporte documental' : 'Soportes documentales') +
        ' · ' + a.soportes.filter(function (x) { return x.archivo; }).length + ' adjunto(s)'),
      kpi(Object.keys(deps).length, '', Object.keys(deps).length === 1 ? 'Dependencia' : 'Dependencias')
    ]));

    if (a.detalle) v.appendChild(el('p', { class: 'ev-desc', text: a.detalle }));

    if (a.soportes.length) {
      var grid = el('ul', { class: 'soportes soportes-grandes' });
      var conArchivo = a.soportes.filter(function (x) { return x.archivo; });
      a.soportes.forEach(function (x, i) {
        var hijos = [
          el('span', { class: 'sop-dep', text: x.dependencia || '—' }),
          el('span', { class: 'sop-doc', text: x.documento || 'Documento' })
        ];
        var li;
        if (x.archivo) {
          hijos.push(el('span', { class: 'sop-adj tipo-' + L.tipoArchivo(x.archivo) }, [iconoDoc(), L.tipoArchivo(x.archivo).toUpperCase()]));
          li = el('li', { class: 'con-archivo', style: { 'animation-delay': (0.2 + i * 0.06) + 's' } }, [
            el('button', { type: 'button', class: 'sop-btn', title: 'Ver documento: ' + x.archivo,
              onclick: function () { abrirDocumento(conArchivo, conArchivo.indexOf(x)); } }, hijos)
          ]);
        } else {
          hijos.push(el('span', { class: 'sop-sin', text: 'Sin adjunto' }));
          li = el('li', { style: { 'animation-delay': (0.2 + i * 0.06) + 's' } }, hijos);
        }
        grid.appendChild(li);
      });
      v.appendChild(el('section', { style: { 'margin-top': '24px' } }, [
        el('h3', { class: 'seccion-tit', text: 'Soportes · ' + conArchivo.length + ' de ' + a.soportes.length + ' con documento adjunto' }),
        grid
      ]));
    } else {
      v.appendChild(el('p', { class: 'aviso-vacio', text: 'Sin soportes registrados para esta fase.' }));
    }
    cont.appendChild(v);
    cont.scrollTop = 0;
  }

  /* ===================== visor de documentos de soporte ===================== */
  function iconoDoc() {
    var s = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    s.appendChild(svgEl('path', { d: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6' }));
    return s;
  }
  function abrirDocumento(lista, i) {
    detener();
    E.docs = { lista: lista, i: Math.max(0, i) };
    mostrarDocumento();
    $('visorDoc').hidden = false;
    $('docCerrar').focus();
  }
  function mostrarDocumento() {
    var v = E.docs, x = v.lista[v.i], tipo = L.tipoArchivo(x.archivo), url = L.urlArchivo(x.archivo);
    $('docTitulo').textContent = x.documento || 'Documento';
    $('docDep').textContent = x.dependencia || '';
    $('docRuta').textContent = x.archivo;
    $('docContador').textContent = v.lista.length > 1 ? (v.i + 1) + ' / ' + v.lista.length : '';
    $('docAnt').hidden = $('docSig').hidden = v.lista.length < 2;
    var abrir = $('docAbrir');
    abrir.setAttribute('href', url);
    var cuerpo = $('docCuerpo'); cuerpo.textContent = '';
    if (tipo === 'pdf' || tipo === 'txt') {
      cuerpo.appendChild(el('iframe', { src: url, title: x.documento || 'Documento', class: 'doc-frame' }));
    } else if (/^(jpg|png|webp|gif)$/.test(tipo)) {
      var im = el('img', { src: url, alt: x.documento || '', class: 'doc-img' });
      im.addEventListener('error', function () { im.replaceWith(docNoEncontrado(x)); });
      cuerpo.appendChild(im);
    } else {
      cuerpo.appendChild(el('div', { class: 'doc-sinvista' }, [
        el('span', { class: 'doc-ext', text: tipo.toUpperCase() }),
        el('p', { text: 'Los archivos ' + tipo.toUpperCase() + ' no se pueden previsualizar en el navegador.' }),
        el('a', { class: 'btn btn-primario', href: url, target: '_blank', rel: 'noopener', text: 'Abrir / descargar el documento' })
      ]));
    }
  }
  function docNoEncontrado(x) {
    return el('div', { class: 'doc-sinvista' }, [
      el('b', { text: 'Documento no encontrado' }),
      el('p', { text: 'Verifique que «' + x.archivo + '» esté dentro de la carpeta del proyecto.' })
    ]);
  }
  function moverDoc(d) {
    if (!E.docs) return;
    E.docs.i = (E.docs.i + d + E.docs.lista.length) % E.docs.lista.length;
    mostrarDocumento();
  }
  function cerrarDocumento() { $('visorDoc').hidden = true; $('docCuerpo').textContent = ''; }

  /* Síntesis automática a partir de los datos registrados */
  function sintesisAuto(e) {
    var mun = L.municipio(e.municipio), out = [];
    out.push('Ocurrió el ' + L.fechaLarga(e.fecha) + (e.hora ? ' a las ' + e.hora + ' h' : '') + ' contra la ' + e.estacion + ' (' + mun.nombre + ').');
    var evs = eventosDe(e.municipio), k = evs.indexOf(e);
    if (evs.length >= MIN_REITERADA) {
      out.push('Es el ' + ordinal(k + 1) + ' de ' + evs.length + ' atentados contra esta estación' +
        (k > 0 ? ', ' + L.diasEntre(evs[k - 1].fecha, e.fecha) + ' días después del anterior.' : '.'));
    }
    if (e.actividades.length) {
      var m = metricas(e);
      out.push('Trámite administrativo: ' + m.fases + ' de ' + E.datos.fases.length + ' fases gestionadas' +
        (m.diasUltima !== null ? ' en ' + m.diasUltima + (m.diasUltima === 1 ? ' día' : ' días') : '') +
        ', con ' + m.soportes + ' soportes de ' + m.dependencias + ' dependencias.');
      var ult = e.actividades[e.actividades.length - 1];
      out.push('Última gestión: ' + nombreFase(ult.fase) + (ult.fecha ? ' (' + L.fechaCorta(ult.fecha) + ').' : '.'));
    } else out.push('Aún no hay gestiones administrativas registradas.');
    var c = e.cifras, cif = [];
    if (c.elementosAfectados !== null) cif.push(c.elementosAfectados + ' elementos afectados');
    if (c.horasRestablecimiento !== null) cif.push('restablecimiento en ' + c.horasRestablecimiento + ' h');
    if (c.personalDesplegado !== null) cif.push(c.personalDesplegado + ' funcionarios TIC desplegados');
    if (cif.length) out.push('Afectación: ' + cif.join(', ') + '.');
    if (c.danos) out.push('Daños: ' + c.danos);
    return out;
  }

  /* Mosaico de fotografías (la primera en grande); clic abre el visor con navegación */
  function mosaico(e) {
    var fotos = e.evidencias;
    if (!fotos.length) {
      return el('div', { class: 'mosaico mosaico-vacio' }, [
        el('div', { class: 'mos-vacio' }, [
          icono('M4 7h3l2-2h6l2 2h3v12H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'),
          el('span', { text: 'Sin fotografías cargadas. Agréguelas desde el administrador, en «Registro fotográfico».' })
        ]),
        el('div', { class: 'mos-vacio' }), el('div', { class: 'mos-vacio' })
      ]);
    }
    var MAX = 5, visibles = fotos.slice(0, MAX), resto = fotos.length - MAX;
    var caja = el('div', { class: 'mosaico n' + Math.min(visibles.length, 5) });
    visibles.forEach(function (x, i) {
      var ultimo = i === visibles.length - 1 && resto > 0;
      caja.appendChild(el('button', {
        type: 'button', class: 'mos-foto', style: { 'animation-delay': (0.1 + i * 0.07) + 's' },
        'aria-label': 'Ampliar fotografía ' + (i + 1) + (x.pie ? ': ' + x.pie : ''),
        onclick: function () { abrirVisor(fotos, i); }
      }, [
        (function () {
          var im = el('img', { src: x.src, alt: x.pie || '', loading: 'lazy' });
          // si la ruta no existe, se indica en lugar de dejar el cuadro vacío
          im.addEventListener('error', function () {
            im.replaceWith(el('span', { class: 'mos-rota' }, [el('b', { text: 'Imagen no encontrada' }), el('small', { text: x.src.slice(0, 5) === 'data:' ? '' : x.src })]));
          });
          return im;
        })(),
        x.momento !== 'registro' ? el('span', { class: 'mos-etq', text: L.MOMENTOS[x.momento] }) : null,
        x.pie ? el('span', { class: 'mos-pie', text: x.pie }) : null,
        ultimo ? el('span', { class: 'mos-mas', text: '+' + resto }) : null
      ]));
    });
    return caja;
  }

  function pintarEvidencias(e) {
    var caja = el('div');
    if (!e.evidencias.length) {
      caja.appendChild(el('div', { class: 'sin-evidencia' }, [
        icono('M4 7h3l2-2h6l2 2h3v12H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'),
        el('span', { text: 'Sin evidencias fotográficas cargadas para este evento.' })
      ]));
      return caja;
    }
    var antes = e.evidencias.filter(function (x) { return x.momento === 'antes'; });
    var despues = e.evidencias.filter(function (x) { return x.momento === 'despues'; });
    if (antes.length && despues.length) {
      var comp = el('div', { class: 'comparador' });
      var rango = el('input', { type: 'range', min: 0, max: 100, value: 50, 'aria-label': 'Comparar antes y después' });
      comp.appendChild(el('img', { src: antes[0].src, alt: antes[0].pie || 'Antes' }));
      comp.appendChild(el('img', { class: 'despues', src: despues[0].src, alt: despues[0].pie || 'Después' }));
      comp.appendChild(el('div', { class: 'divisor' }));
      comp.appendChild(el('span', { class: 'rot rot-a', text: 'Antes' }));
      comp.appendChild(el('span', { class: 'rot rot-d', text: 'Después' }));
      comp.appendChild(rango);
      rango.addEventListener('input', function () { comp.style.setProperty('--corte', rango.value + '%'); });
      caja.appendChild(comp);
    }
    var gal = el('div', { class: 'galeria' });
    e.evidencias.forEach(function (x) {
      gal.appendChild(el('button', { class: 'miniatura', type: 'button', 'aria-label': 'Ampliar: ' + (x.pie || x.momento), onclick: function () { abrirVisor(x); } }, [
        el('img', { src: x.src, alt: x.pie || '', loading: 'lazy' }),
        el('span', { text: x.momento === 'despues' ? 'Después' : 'Antes' })
      ]));
    });
    caja.appendChild(gal);
    return caja;
  }

  function abrirVisor(lista, i) {
    if (!Array.isArray(lista)) { lista = [lista]; i = 0; }
    E.visor = { lista: lista, i: i || 0 };
    mostrarFotoVisor();
    $('visor').hidden = false;
    $('visorCerrar').focus();
  }
  function mostrarFotoVisor() {
    var v = E.visor, x = v.lista[v.i];
    $('visorImg').src = x.src; $('visorImg').alt = x.pie || '';
    $('visorPie').textContent = (v.lista.length > 1 ? (v.i + 1) + ' / ' + v.lista.length + (x.pie || x.momento !== 'registro' ? ' · ' : '') : '') +
      (x.momento !== 'registro' ? L.MOMENTOS[x.momento] + (x.pie ? ' · ' : '') : '') + (x.pie || '');
    $('visorAnt').hidden = $('visorSig').hidden = v.lista.length < 2;
  }
  function moverVisor(d) {
    if (!E.visor) return;
    E.visor.i = (E.visor.i + d + E.visor.lista.length) % E.visor.lista.length;
    mostrarFotoVisor();
  }
  function cerrarVisor() { $('visor').hidden = true; $('visorImg').removeAttribute('src'); }

  /* ===================== vista: resumen ===================== */
  /* ===================== vista de inicio: panorama general ===================== */
  function mostrarResumen() {
    detener();
    E.idx = -1; E.g = -1; E.renderId = null; E.nodosAct = []; E.nodosProc = []; E.ficha = null;
    escribirHash('');
    $('btnResumen').classList.add('activo');
    var cont = $('detalle'); cont.textContent = '';
    var evs = E.lista, m = E.datos.meta;
    var v = el('article', { class: 'panorama' });

    v.appendChild(el('header', { class: 'pan-cab' }, [
      el('span', { class: 'pan-kicker', text: 'Panorama general' + (m.periodo ? ' · ' + m.periodo : '') + (E.filtroMun ? ' · ' + L.municipio(E.filtroMun).nombre : '') }),
      el('h2', { class: 'pan-titulo', text: '¿Qué pasó y cómo respondimos?' }),
      el('p', { class: 'pan-sub', text: 'Pase el cursor o toque los gráficos para ver el detalle. Presione ▶ para recorrer la línea de tiempo.' })
    ]));

    if (!evs.length) {
      v.appendChild(el('p', { class: 'aviso-vacio', text: 'No hay eventos visibles con los filtros actuales.' }));
      cont.appendChild(v); actualizarMapa(); actualizarPista(); return;
    }

    var b = balance(evs);
    var estaciones = {};
    evs.forEach(function (e) { estaciones[e.municipio] = (estaciones[e.municipio] || 0) + 1; });

    // cifras principales
    var heroes = [
      heroe(b.atentados, '', b.atentados === 1 ? 'Atentado registrado' : 'Atentados registrados', 'M12 3l9 16H3z M12 10v4 M12 17v.5'),
      heroe(Object.keys(estaciones).length, '', Object.keys(estaciones).length === 1 ? 'Estación afectada' : 'Estaciones afectadas', 'M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z'),
      heroe(b.gestiones, '', 'Gestiones adelantadas', 'M4 12l5 5L20 6'),
      heroe(b.soportes, '', 'Soportes documentales', 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5'),
      heroe(b.primeraRespuesta, b.primeraRespuesta === 1 ? 'día' : 'días', 'Primera respuesta (promedio)', 'M12 7v5l3 3 M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z')
    ];
    v.appendChild(el('div', { class: 'pan-heroes' }, heroes));

    var rejilla = el('div', { class: 'pan-rejilla' });
    rejilla.appendChild(tarjetaGraf('¿Cuándo ocurrieron los ataques?', 'Atentados por mes · toque una barra para ir al ataque', graficoMeses(evs), 'g7'));
    rejilla.appendChild(tarjetaGraf('¿Qué tipo de ataques?', 'Distribución por tipo · toque un tipo para filtrar', graficoTipos(evs), 'g5'));
    rejilla.appendChild(tarjetaGraf('¿Hasta dónde avanzó el trámite?', 'Atentados que cumplieron cada fase', graficoAvance(evs), 'g6'));
    rejilla.appendChild(tarjetaGraf('¿Qué tan rápido se respondió?', 'Días promedio desde el ataque hasta cada fase', graficoVelocidad(evs), 'g6'));
    rejilla.appendChild(tarjetaGraf('¿Qué dependencias respondieron?', 'Soportes documentales aportados por dependencia', graficoDependencias(evs), 'g6'));
    rejilla.appendChild(tarjetaGraf('¿Qué estaciones fueron afectadas?', 'Toque una estación para ver su línea de tiempo', graficoEstaciones(evs, estaciones), 'g6'));
    v.appendChild(rejilla);

    cont.appendChild(v);
    cont.scrollTop = 0;
    animarContadores(v, '.heroe-num');
    revelarAlDesplazar(v);
    actualizarMapa();
    actualizarPista();
  }

  /* ---------- piezas del panorama ---------- */
  function heroe(valor, sufijo, etiqueta, d) {
    return el('div', { class: 'heroe' }, [
      el('span', { class: 'heroe-ico' }, [icono(d)]),
      el('div', {}, [
        el('span', { class: 'heroe-num', text: '0', 'data-valor': valor === null || valor === undefined ? '' : valor }),
        sufijo ? el('small', { text: sufijo }) : null
      ]),
      el('span', { class: 'heroe-etq', text: etiqueta })
    ]);
  }
  function tarjetaGraf(titulo, sub, contenido, clase) {
    return el('section', { class: 'tg ' + (clase || '') }, [
      el('h3', { class: 'tg-tit', text: titulo }),
      el('p', { class: 'tg-sub', text: sub }),
      contenido
    ]);
  }
  /* las animaciones de cada tarjeta se activan cuando aparece en pantalla */
  function revelarAlDesplazar(raiz) {
    var tarjetas = raiz.querySelectorAll('.tg');
    if (!('IntersectionObserver' in window)) { Array.prototype.forEach.call(tarjetas, function (t) { t.classList.add('visible'); }); return; }
    var obs = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('visible'); obs.unobserve(en.target); } });
    }, { root: $('detalle'), threshold: 0.15 });
    Array.prototype.forEach.call(tarjetas, function (t, i) { t.style.setProperty('--i', i); obs.observe(t); });
  }

  /* tooltip flotante compartido por los gráficos */
  function tip(nodo, lineas) {
    nodo.addEventListener('mouseenter', function () { mostrarTip(lineas()); });
    nodo.addEventListener('mousemove', moverTip);
    nodo.addEventListener('mouseleave', ocultarTip);
    nodo.addEventListener('focus', function () { mostrarTip(lineas()); var r = nodo.getBoundingClientRect(); moverTip({ clientX: r.left + r.width / 2, clientY: r.top }); });
    nodo.addEventListener('blur', ocultarTip);
  }
  function mostrarTip(lineas) {
    var t = $('tipGraf'); t.textContent = '';
    lineas.forEach(function (l, i) { t.appendChild(el(i === 0 ? 'strong' : 'span', { text: l })); });
    t.hidden = false;
  }
  function moverTip(ev) {
    var t = $('tipGraf'), x = ev.clientX, y = ev.clientY;
    var w = t.offsetWidth, izq = Math.min(window.innerWidth - w - 8, Math.max(8, x - w / 2));
    t.style.left = izq + 'px'; t.style.top = Math.max(8, y - t.offsetHeight - 14) + 'px';
  }
  function ocultarTip() { $('tipGraf').hidden = true; }

  /* A · columnas por mes */
  function graficoMeses(evs) {
    var r = rangoFechas();
    var n = (r.fin.getFullYear() - r.ini.getFullYear()) * 12 + r.fin.getMonth() - r.ini.getMonth();
    var meses = [];
    for (var k = 0; k < n; k++) meses.push({ f: new Date(r.ini.getFullYear(), r.ini.getMonth() + k, 1), evs: [] });
    evs.forEach(function (e) {
      var p = L.partesFecha(e.fecha), k = (p.a - r.ini.getFullYear()) * 12 + p.m - r.ini.getMonth();
      if (meses[k]) meses[k].evs.push(e);
    });
    var max = Math.max.apply(null, meses.map(function (x) { return x.evs.length; }).concat([1]));
    var caja = el('div', { class: 'gm' });
    var cols = el('div', { class: 'gm-cols' });
    meses.forEach(function (mx, i) {
      var nEv = mx.evs.length;
      var col = el('button', { type: 'button', class: 'gm-col' + (nEv ? '' : ' vacio'), disabled: !nEv,
        'aria-label': L.MESES[mx.f.getMonth()] + ' ' + mx.f.getFullYear() + ': ' + nEv + ' atentados',
        onclick: function () { if (nEv) { ocultarTip(); irEvento(mx.evs[0], -1); } } }, [
        nEv ? el('span', { class: 'gm-val', text: String(nEv) }) : null,
        el('span', { class: 'gm-barra anim', style: { height: (nEv / max * 100) + '%', '--d': (i * 0.06) + 's' } })
      ]);
      if (nEv) tip(col, function () {
        return [L.MESES[mx.f.getMonth()].toUpperCase() + ' ' + mx.f.getFullYear() + ' · ' + nEv + (nEv === 1 ? ' atentado' : ' atentados')]
          .concat(mx.evs.map(function (e) { return L.fechaCorta(e.fecha) + ' · ' + L.municipio(e.municipio).nombre + ' · ' + E.tipos[e.tipo].nombre; }));
      });
      cols.appendChild(col);
    });
    var ejes = el('div', { class: 'gm-ejes' });
    var paso = n > 12 ? Math.ceil(n / 12) : 1;
    meses.forEach(function (mx, i) { ejes.appendChild(el('span', { text: i % paso === 0 ? L.MESES[mx.f.getMonth()] : '' })); });
    caja.appendChild(cols); caja.appendChild(ejes);
    return caja;
  }

  /* B · dona por tipo */
  function graficoTipos(evs) {
    var conteo = {};
    evs.forEach(function (e) { conteo[e.tipo] = (conteo[e.tipo] || 0) + 1; });
    var ids = E.datos.tipos.map(function (t) { return t.id; }).filter(function (id) { return conteo[id]; });
    var total = evs.length, R = 70, C = 2 * Math.PI * R, acum = 0, GAP = ids.length > 1 ? 3 : 0;
    var svg = svgEl('svg', { viewBox: '0 0 200 200', class: 'dona', role: 'img', 'aria-label': 'Distribución de atentados por tipo' });
    svg.appendChild(svgEl('circle', { cx: 100, cy: 100, r: R, class: 'dona-fondo' }));
    var centroN = svgEl('text', { x: 100, y: 98, class: 'dona-n', 'text-anchor': 'middle' }); centroN.textContent = String(total);
    var centroT = svgEl('text', { x: 100, y: 122, class: 'dona-t', 'text-anchor': 'middle' }); centroT.textContent = total === 1 ? 'atentado' : 'atentados';
    var leyenda = el('ul', { class: 'dona-ley' });
    var segs = [];
    function centro(n, t) { centroN.textContent = n; centroT.textContent = t; }
    ids.forEach(function (id, i) {
      var t = E.tipos[id], frac = conteo[id] / total, largo = Math.max(0, frac * C - GAP);
      var seg = svgEl('circle', { cx: 100, cy: 100, r: R, class: 'dona-seg anim',
        style: '--largo:' + largo.toFixed(2) + ';--c-total:' + C.toFixed(2) + ';--d:' + (0.2 + i * 0.15) + 's',
        'stroke-dasharray': largo.toFixed(2) + ' ' + (C - largo).toFixed(2), 'stroke-dashoffset': (-acum).toFixed(2), stroke: t.color, tabindex: 0 });
      acum += frac * C;
      var pct = Math.round(frac * 100);
      function activar() { segs.forEach(function (s) { s.classList.toggle('atenuado', s !== seg); }); centro(String(conteo[id]), pct + '% · ' + t.nombre.split(' ')[0]); }
      function desactivar() { segs.forEach(function (s) { s.classList.remove('atenuado'); }); centro(String(total), total === 1 ? 'atentado' : 'atentados'); }
      seg.addEventListener('mouseenter', activar); seg.addEventListener('mouseleave', desactivar);
      seg.addEventListener('focus', activar); seg.addEventListener('blur', desactivar);
      seg.addEventListener('click', function () { filtrarTipo(id); });
      segs.push(seg); svg.appendChild(seg);
      var li = el('li', {}, [el('button', { type: 'button', onclick: function () { filtrarTipo(id); } }, [
        el('i', { style: { background: t.color } }), el('span', { text: t.nombre }), el('b', { text: conteo[id] + ' · ' + pct + '%' })
      ])]);
      li.addEventListener('mouseenter', activar); li.addEventListener('mouseleave', desactivar);
      leyenda.appendChild(li);
    });
    svg.appendChild(centroN); svg.appendChild(centroT);
    return el('div', { class: 'dona-caja' }, [svg, leyenda]);
  }
  function filtrarTipo(id) {
    E.filtroTipo = E.filtroTipo === id ? '' : id;
    $('filtroTipo').value = E.filtroTipo;
    aplicarFiltros(true);
    mostrarResumen();
  }

  /* C · avance del trámite (cuántos atentados cumplieron cada fase) */
  function graficoAvance(evs) {
    var lista = el('div', { class: 'gb' });
    E.datos.fases.forEach(function (f, i) {
      var con = evs.filter(function (e) { return e.actividades.some(function (a) { return a.fase === f.id; }); });
      var pct = Math.round(con.length / evs.length * 100);
      var fila = el('div', { class: 'gb-fila', tabindex: 0 }, [
        el('span', { class: 'gb-etq', text: f.nombre }),
        el('span', { class: 'gb-pista' }, [el('span', { class: 'gb-barra anim' + (pct === 100 ? ' completa' : ''), style: { width: pct + '%', '--d': (i * 0.1) + 's' } })]),
        el('span', { class: 'gb-val' }, [el('b', { text: pct + '%' }), ' ' + con.length + '/' + evs.length])
      ]);
      tip(fila, function () {
        return [f.nombre, con.length + ' de ' + evs.length + ' atentados cumplieron esta fase']
          .concat(evs.filter(function (e) { return con.indexOf(e) < 0; }).map(function (e) { return 'Pendiente: ' + e.titulo + ' (' + L.municipio(e.municipio).nombre + ')'; }));
      });
      lista.appendChild(fila);
    });
    return lista;
  }

  /* D · velocidad de respuesta por fase */
  function graficoVelocidad(evs) {
    var filas = E.datos.fases.map(function (f) {
      var dias = [];
      evs.forEach(function (e) {
        var r = diasAFase(e, f.id);
        if (r.existe && r.dias !== null) dias.push({ e: e, d: r.dias });
      });
      var prom = dias.length ? dias.reduce(function (a, x) { return a + x.d; }, 0) / dias.length : null;
      return { f: f, dias: dias, prom: prom };
    }).filter(function (x) { return x.prom !== null; });
    if (!filas.length) return el('p', { class: 'tg-vacio', text: 'Aún no hay fechas suficientes para calcular los tiempos.' });
    var max = Math.max.apply(null, filas.map(function (x) { return x.prom; }).concat([1]));
    var lista = el('div', { class: 'gb' });
    filas.forEach(function (x, i) {
      var txt = (Math.round(x.prom * 10) / 10).toString().replace('.', ',');
      var fila = el('div', { class: 'gb-fila', tabindex: 0 }, [
        el('span', { class: 'gb-etq', text: x.f.nombre }),
        el('span', { class: 'gb-pista' }, [el('span', { class: 'gb-barra vel anim', style: { width: Math.max(3, x.prom / max * 100) + '%', '--d': (i * 0.1) + 's' } })]),
        el('span', { class: 'gb-val' }, [el('b', { text: x.prom === 0 ? 'mismo día' : txt + ' d' })])
      ]);
      tip(fila, function () {
        return [x.f.nombre + ' · promedio ' + txt + ' días'].concat(x.dias.map(function (y) { return y.e.titulo + ' (' + L.municipio(y.e.municipio).nombre + '): ' + (y.d === 0 ? 'mismo día' : '+' + y.d + ' días'); }));
      });
      lista.appendChild(fila);
    });
    return lista;
  }

  /* E · dependencias que aportaron soportes */
  function graficoDependencias(evs) {
    var cuenta = {}, docs = {}, nombre = {};
    evs.forEach(function (e) {
      e.actividades.forEach(function (a) {
        a.soportes.forEach(function (x) {
          if (!x.dependencia) return;
          var k = x.dependencia.toUpperCase();
          nombre[k] = x.dependencia; cuenta[k] = (cuenta[k] || 0) + 1;
          (docs[k] = docs[k] || []).push(x.documento);
        });
      });
    });
    var claves = Object.keys(cuenta).sort(function (a, b) { return cuenta[b] - cuenta[a] || a.localeCompare(b); });
    if (!claves.length) return el('p', { class: 'tg-vacio', text: 'Sin soportes registrados.' });
    var top = claves.slice(0, 8), max = cuenta[top[0]];
    var lista = el('div', { class: 'gb gb-dep' });
    top.forEach(function (k, i) {
      var fila = el('div', { class: 'gb-fila', tabindex: 0 }, [
        el('span', { class: 'gb-etq' }, [el('span', { class: 'sop-dep', text: nombre[k] })]),
        el('span', { class: 'gb-pista' }, [el('span', { class: 'gb-barra dep anim', style: { width: (cuenta[k] / max * 100) + '%', '--d': (i * 0.07) + 's' } })]),
        el('span', { class: 'gb-val' }, [el('b', { text: String(cuenta[k]) })])
      ]);
      tip(fila, function () {
        var u = {}; docs[k].forEach(function (d) { u[d] = (u[d] || 0) + 1; });
        return [nombre[k] + ' · ' + cuenta[k] + (cuenta[k] === 1 ? ' soporte' : ' soportes')].concat(Object.keys(u).map(function (d) { return d + (u[d] > 1 ? ' ×' + u[d] : ''); }));
      });
      lista.appendChild(fila);
    });
    if (claves.length > 8) lista.appendChild(el('p', { class: 'tg-nota', text: '+' + (claves.length - 8) + ' dependencias más' }));
    return lista;
  }

  /* F · estaciones afectadas */
  function graficoEstaciones(evs, estaciones) {
    var lista = el('div', { class: 'ge' });
    Object.keys(estaciones).sort(function (a, b) { return estaciones[b] - estaciones[a] || L.municipio(a).nombre.localeCompare(L.municipio(b).nombre); })
      .forEach(function (cod, i) {
        var suyos = evs.filter(function (e) { return e.municipio === cod; });
        var gest = suyos.reduce(function (n, e) { return n + e.actividades.length; }, 0);
        var reit = eventosDe(cod).length >= MIN_REITERADA;
        var puntos = el('span', { class: 'ge-puntos' });
        suyos.forEach(function (e) { puntos.appendChild(el('i', { style: { background: E.tipos[e.tipo].color }, title: L.fechaCorta(e.fecha) })); });
        lista.appendChild(el('button', { type: 'button', class: 'ge-fila anim' + (reit ? ' reit' : ''), style: { '--d': (i * 0.07) + 's' },
          onclick: function () { seleccionarMunicipio(cod); } }, [
          el('span', { class: 'ge-nombre' }, [el('strong', { text: L.municipio(cod).nombre }), reit ? el('span', { class: 'ge-tag', text: 'Ataques reiterados' }) : null]),
          puntos,
          el('span', { class: 'ge-dato', text: suyos.length + (suyos.length === 1 ? ' ataque' : ' ataques') + ' · ' + gest + ' gestiones' }),
          el('span', { class: 'ge-ir', text: '→' })
        ]));
      });
    return lista;
  }

  /* Tabla comparativa: días desde cada atentado hasta cada fase */
  function tablaTiempos(evs, opciones) {
    opciones = opciones || {};
    var fases = E.datos.fases.filter(function (f) { return evs.some(function (e) { return diasAFase(e, f.id).existe; }); });
    if (!fases.length) return null;
    var max = 1;
    evs.forEach(function (e) { fases.forEach(function (f) { var d = diasAFase(e, f.id).dias; if (d > max) max = d; }); });
    var tabla = el('table', { class: 'tiempos' });
    var cab = el('tr', {}, [el('th', { text: 'Fase' })]);
    evs.forEach(function (e) {
      cab.appendChild(el('th', {}, [
        el('button', { type: 'button', text: e.titulo, onclick: function () { irEvento(e, -1); } }),
        el('small', { text: L.fechaCorta(e.fecha) + ' · ' + L.municipio(e.municipio).nombre })
      ]));
    });
    var variar = opciones.variacion && evs.length >= 2;
    if (variar) cab.appendChild(el('th', {}, ['Variación', el('small', { text: 'último vs. primero' })]));
    tabla.appendChild(el('thead', {}, [cab]));
    var cuerpo = el('tbody');
    fases.forEach(function (f, i) {
      var fila = el('tr', {}, [el('th', { scope: 'row', text: f.nombre })]);
      evs.forEach(function (e) {
        var r = diasAFase(e, f.id), celda = el('td');
        if (!r.existe) celda.appendChild(el('span', { class: 't-vacio', text: 'No aplica / pendiente' }));
        else if (r.dias === null) celda.appendChild(el('span', { class: 't-mes', text: L.fechaCorta(r.fecha) + ' (día por confirmar)' }));
        else {
          celda.appendChild(el('div', { class: 't-barra' }, [
            el('span', { class: 't-relleno', style: { width: Math.max(2, r.dias / max * 70) + '%' } }),
            el('b', { text: r.dias === 0 ? 'mismo día' : '+' + r.dias + ' d' })
          ]));
          celda.appendChild(el('small', { text: L.fechaCorta(r.fecha) }));
        }
        fila.appendChild(celda);
      });
      if (variar) {
        var d0 = diasAFase(evs[0], f.id).dias, d1 = diasAFase(evs[evs.length - 1], f.id).dias, cv = el('td', { class: 't-var' });
        if (d0 === null || d0 === undefined || d1 === null || d1 === undefined) cv.appendChild(el('span', { class: 't-vacio', text: 'Sin comparación' }));
        else if (d1 === d0) cv.appendChild(el('span', { text: '= Igual' }));
        else cv.appendChild(el('span', { class: d1 > d0 ? 'mas-lento' : 'mas-rapido', text: (d1 > d0 ? '▲ ' : '▼ ') + Math.abs(d1 - d0) + ' d ' + (d1 > d0 ? 'más lento' : 'más rápido') }));
        fila.appendChild(cv);
      }
      cuerpo.appendChild(fila);
    });
    tabla.appendChild(cuerpo);
    return el('section', { style: { 'margin-top': '28px' } }, [
      el('h3', { class: 'seccion-tit', text: opciones.titulo || 'Tiempos de respuesta · días desde el atentado' }),
      el('div', { class: 'tabla-scroll' }, [tabla])
    ]);
  }

  /* ===================== estaciones con ataques reiterados ===================== */
  function ordinal(n) { return n + (n === 1 || n === 3 ? '.er' : '.º'); }

  /** Va a un evento aunque esté fuera de los filtros (los limpia si hace falta) */
  function irEvento(e, g) {
    var i = E.lista.indexOf(e);
    if (i < 0) {
      E.filtroTipo = ''; $('filtroTipo').value = ''; E.filtroMun = '';
      aplicarFiltros(true);
      i = E.lista.indexOf(e);
    }
    detener(); irA(i, g);
  }

  function avisoReiterada(e) {
    var evs = eventosDe(e.municipio);
    if (evs.length < MIN_REITERADA) return null;
    var n = evs.indexOf(e) + 1;
    return el('div', { class: 'aviso-reit' }, [
      el('span', { class: 'reit-n', text: String(evs.length) }),
      el('span', { text: ordinal(n) + ' de ' + evs.length + ' atentados contra esta estación' }),
      el('button', { type: 'button', class: 'btn btn-peq', text: 'Ver ficha de la estación', onclick: function () { mostrarEstacion(e.municipio); } })
    ]);
  }

  /* Carriles alineados en el día del atentado: una fila por atentado */
  function carriles(evs) {
    var max = 1, sinDia = [];
    evs.forEach(function (e) {
      e.actividades.forEach(function (a) {
        var d = L.diasEntre(e.fecha, a.fechaFin || a.fecha);
        if (d !== null && d > max) max = d;
      });
    });
    max = Math.ceil(max / 5) * 5;
    var caja = el('div', { class: 'carriles' });
    // eje de días
    var eje = el('div', { class: 'carril-eje' });
    var pasoEje = max <= 20 ? 5 : max <= 60 ? 10 : 30;
    for (var d = 0; d <= max; d += pasoEje) eje.appendChild(el('span', { style: { left: (d / max * 100) + '%' }, text: d === 0 ? 'Día 0' : '+' + d }));
    evs.forEach(function (e, i) {
      var pista = el('div', { class: 'carril-pista' });
      var ultimo = 0, usados = [];
      e.actividades.forEach(function (a, j) {
        var d = L.diasEntre(e.fecha, a.fecha);
        if (d === null) { sinDia.push({ e: e, a: a, i: i }); return; }
        var df = L.diasEntre(e.fecha, a.fechaFin || a.fecha);
        if (df > ultimo) ultimo = df;
        if (d > ultimo) ultimo = d;
        var nivel = 0;
        while (usados.some(function (u) { return u.n === nivel && Math.abs(u.d - d) / max < 0.035; })) nivel++;
        usados.push({ n: nivel, d: d });
        if (df > d) pista.appendChild(el('span', { class: 'carril-rango', style: { left: (d / max * 100) + '%', width: ((df - d) / max * 100) + '%' } }));
        pista.appendChild(el('button', {
          type: 'button', class: 'carril-hito', title: nombreFase(a.fase) + ' · ' + L.fechaCorta(a.fecha) + ' · +' + d + ' d',
          'aria-label': e.titulo + ': ' + nombreFase(a.fase) + ', ' + d + ' días',
          style: { left: (d / max * 100) + '%', '--nivel': nivel, '--c': E.tipos[e.tipo].color },
          onclick: function () { irEvento(e, j); }
        }, [String(j + 1)]));
      });
      pista.insertBefore(el('span', { class: 'carril-dur', style: { width: (ultimo / max * 100) + '%', background: E.tipos[e.tipo].color } }), pista.firstChild);
      pista.appendChild(el('span', { class: 'carril-cero', style: { background: E.tipos[e.tipo].color } }));
      caja.appendChild(el('div', { class: 'carril' }, [
        el('button', { type: 'button', class: 'carril-etq', onclick: function () { irEvento(e, -1); } }, [
          el('strong', { text: e.titulo }),
          el('small', { text: L.fechaCorta(e.fecha) + (e.hora ? ' · ' + e.hora : '') + ' · ' + ultimo + ' d de trámite' })
        ]),
        pista
      ]));
      // leyenda propia de cada atentado: su numeración sigue el orden en que se realizaron las fases
      var ley = el('ol', { class: 'carril-leyenda' });
      e.actividades.forEach(function (a, j) { ley.appendChild(el('li', {}, [el('span', { class: 'fase-n', text: String(j + 1) }), nombreFase(a.fase)])); });
      caja.appendChild(el('div', { class: 'carril carril-ley' }, [el('span'), ley]));
    });
    caja.appendChild(el('div', { class: 'carril' }, [el('span'), eje]));
    var leyenda = null;
    var notas = sinDia.map(function (x) { return x.e.titulo + ': ' + nombreFase(x.a.fase) + ' (' + L.fechaCorta(x.a.fecha) + ', día por confirmar)'; });
    return el('section', { style: { 'margin-top': '26px' } }, [
      el('h3', { class: 'seccion-tit', text: 'Trámites superpuestos · días desde cada atentado' }),
      caja, leyenda,
      notas.length ? el('p', { class: 'nota', text: 'No ubicadas en la escala: ' + notas.join(' · ') + '.' }) : null
    ]);
  }

  function mostrarEstacion(cod) {
    var evs = eventosDe(cod);
    if (!evs.length) { mostrarResumen(); return; }
    detener();
    E.idx = -1; E.g = -1; E.renderId = null; E.nodosAct = []; E.nodosProc = [];
    E.ficha = cod; E.zoomLibre = null;
    // la línea de tiempo inferior muestra solo los atentados de esta unidad
    if (E.filtroMun !== cod) { E.filtroMun = cod; aplicarFiltros(true); }
    try { history.replaceState(null, '', '#estacion=' + cod); } catch (x) {}
    $('btnResumen').classList.remove('activo');
    var mun = L.municipio(cod), cont = $('detalle');
    cont.textContent = '';
    var v = el('article', { class: 'entrada' });

    var nombre = evs[0].estacion || ('Estación de Policía ' + mun.nombre);
    v.appendChild(el('div', { class: 'ficha-cab' }, [
      el('div', {}, [
        el('span', { class: 'chip-tipo chip-reit' }, [el('i'), evs.length >= MIN_REITERADA ? 'Estación con ataques reiterados' : 'Ficha de estación']),
        el('h2', { class: 'ev-titulo', text: nombre }),
        el('p', { class: 'ev-estacion', text: mun.nombre + ', Cesar · ' + evs.length + (evs.length === 1 ? ' atentado registrado' : ' atentados registrados') })
      ]),
      el('button', { type: 'button', class: 'btn btn-primario', onclick: function () {
        E.filtroMun = cod; E.filtroTipo = ''; $('filtroTipo').value = '';
        aplicarFiltros(true); irA(0, -1); if (!E.reproduciendo) reproducir();
      } }, ['▶ Recorrer sus atentados']),
      el('button', { type: 'button', class: 'btn', onclick: function () { mostrarCierre(); } }, ['★ Balance de gestión'])
    ]));

    // indicadores de reincidencia
    var intervalos = [];
    for (var i = 1; i < evs.length; i++) intervalos.push(L.diasEntre(evs[i - 1].fecha, evs[i].fecha));
    var promInt = intervalos.length ? Math.round(intervalos.reduce(function (a, b) { return a + b; }, 0) / intervalos.length) : null;
    var hoy = new Date(), hoyTxt = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-' + String(hoy.getDate()).padStart(2, '0');
    var desdeUltimo = L.diasEntre(evs[evs.length - 1].fecha, hoyTxt);
    var gest = 0, sop = 0;
    evs.forEach(function (e) { var m = metricas(e); gest += e.actividades.length; sop += m.soportes; });
    var tiles = [kpi(evs.length, '', 'Atentados contra la estación')];
    if (promInt !== null) tiles.push(kpi(promInt, 'días', intervalos.length === 1 ? 'Entre el 1.er y el 2.º atentado' : 'Intervalo promedio entre atentados'));
    tiles.push(kpi(desdeUltimo !== null && desdeUltimo >= 0 ? desdeUltimo : '—', 'días', 'Desde el último atentado'));
    tiles.push(kpi(gest, '', 'Gestiones administrativas'));
    tiles.push(kpi(sop, '', 'Soportes documentales'));
    v.appendChild(el('div', { class: 'kpis kpis-res' }, tiles));

    // cronología de la estación
    var crono = el('ol', { class: 'crono-est' });
    evs.forEach(function (e, i) {
      if (i > 0) crono.appendChild(el('li', { class: 'crono-int', text: intervalos[i - 1] + ' días después' }));
      var m = metricas(e);
      crono.appendChild(el('li', {}, [el('button', { type: 'button', class: 'crono-ev', onclick: function () { irEvento(e, -1); } }, [
        el('span', { class: 'crono-ord', text: ordinal(i + 1) }),
        el('span', {}, [
          el('strong', { text: e.titulo }),
          el('small', { text: L.fechaCorta(e.fecha) + (e.hora ? ' · ' + e.hora : '') + ' · ' + E.tipos[e.tipo].nombre }),
          el('small', { text: e.actividades.length + ' gestiones · ' + m.fases + '/' + E.datos.fases.length + ' fases · ' + m.soportes + ' soportes' })
        ])
      ])]));
    });
    v.appendChild(el('section', { style: { 'margin-top': '26px' } }, [el('h3', { class: 'seccion-tit', text: 'Cronología de la estación' }), crono]));

    if (evs.length >= MIN_REITERADA) {
      v.appendChild(carriles(evs));
      v.appendChild(tablaTiempos(evs, { variacion: true, titulo: 'Comparativo por fase · días desde cada atentado' }));
    }
    cont.appendChild(v);
    cont.scrollTop = 0;
    actualizarMapa();
    actualizarPista();
    $('contador').textContent = 'Ficha · ' + mun.nombre;
  }

  /* ===================== cierre: balance de gestión ===================== */
  var MENSAJE_CIERRE = 'Ante cada ataque, el componente administrativo activó de inmediato la ruta de gestión para documentar las afectaciones y restablecer la capacidad operativa de la unidad.';

  function balance(evs) {
    var deps = {}, fases = {}, est = {}, gest = 0, sop = 0, adj = 0, primeras = [], tramites = [];
    evs.forEach(function (e) {
      est[e.municipio] = true;
      gest += e.actividades.length;
      var primera = null, ultima = null;
      e.actividades.forEach(function (a) {
        fases[a.fase] = (fases[a.fase] || 0) + 1;
        a.soportes.forEach(function (x) { sop++; if (x.archivo) adj++; if (x.dependencia) deps[x.dependencia.toUpperCase()] = x.dependencia; });
        var d = L.diasEntre(e.fecha, a.fecha), df = L.diasEntre(e.fecha, a.fechaFin || a.fecha);
        if (d !== null && (primera === null || d < primera)) primera = d;
        if (df !== null && (ultima === null || df > ultima)) ultima = df;
      });
      if (primera !== null) primeras.push(primera);
      if (ultima !== null) tramites.push(ultima);
    });
    var prom = function (l) { return l.length ? Math.round(l.reduce(function (a, b) { return a + b; }, 0) / l.length * 10) / 10 : null; };
    return {
      atentados: evs.length, estaciones: Object.keys(est).length, gestiones: gest, soportes: sop, adjuntos: adj,
      dependencias: Object.keys(deps).map(function (k) { return deps[k]; }),
      fases: fases, primeraRespuesta: prom(primeras), tramite: prom(tramites)
    };
  }

  function contador(valor, sufijo, etiqueta, retraso) {
    var num = el('span', { class: 'cierre-num', text: '0', 'data-valor': valor === null ? '' : valor });
    return el('div', { class: 'cierre-dato', style: { 'animation-delay': retraso + 's' } }, [
      el('div', {}, [num, sufijo ? el('small', { text: sufijo }) : null]),
      el('span', { class: 'cierre-etq', text: etiqueta })
    ]);
  }
  function animarContadores(raiz, selector) {
    var nodosNum = raiz.querySelectorAll(selector || '.cierre-num');
    var reducir = matchMedia('(prefers-reduced-motion: reduce)').matches;
    Array.prototype.forEach.call(nodosNum, function (n, i) {
      var fin = n.getAttribute('data-valor');
      if (fin === '') { n.textContent = '—'; return; }
      fin = +fin;
      var dec = fin % 1 !== 0, t0 = performance.now() + 500 + i * 140, dur = reducir ? 1 : 1500;
      (function paso(t) {
        var k = Math.max(0, Math.min(1, (t - t0) / dur)), e = 1 - Math.pow(1 - k, 4);
        n.textContent = dec ? (fin * e).toFixed(1).replace('.', ',') : String(Math.round(fin * e));
        if (k < 1) requestAnimationFrame(paso);
      })(performance.now());
    });
  }

  function mostrarCierre() {
    detener();
    var evs = E.lista.length ? E.lista : E.datos.eventos.filter(function (e) { return e.visible; });
    if (!evs.length) { mostrarResumen(); return; }
    var b = balance(evs);
    var unidad = E.filtroMun ? (evs[0].estacion || 'Estación de Policía ' + L.municipio(E.filtroMun).nombre)
      : 'Departamento de Policía ' + 'Cesar';
    var c = $('cierre'); c.textContent = '';
    var caja = el('div', { class: 'cierre-caja' });

    // emblema animado (anillos + marca de verificación)
    var emb = svgEl('svg', { viewBox: '0 0 120 120', class: 'cierre-emblema', 'aria-hidden': 'true' });
    emb.appendChild(svgEl('circle', { cx: 60, cy: 60, r: 54, class: 'emb-a1' }));
    emb.appendChild(svgEl('circle', { cx: 60, cy: 60, r: 44, class: 'emb-a2' }));
    emb.appendChild(svgEl('circle', { cx: 60, cy: 60, r: 34, class: 'emb-fondo' }));
    emb.appendChild(svgEl('path', { d: 'M44 61 l11 11 l22 -24', class: 'emb-check' }));

    caja.appendChild(el('div', { class: 'cierre-cab' }, [
      emb,
      el('span', { class: 'cierre-kicker', text: 'Balance de gestión · componente administrativo' }),
      el('h2', { class: 'cierre-titulo', text: unidad }),
      el('p', { class: 'cierre-mensaje', text: E.datos.meta.mensajeCierre || MENSAJE_CIERRE })
    ]));

    var datos = [
      contador(b.atentados, '', b.atentados === 1 ? 'Atentado atendido' : 'Atentados atendidos', .5),
      contador(b.gestiones, '', 'Gestiones adelantadas', .62),
      contador(b.soportes, '', 'Soportes documentales', .74),
      contador(b.dependencias.length, '', 'Dependencias articuladas', .86)
    ];
    if (b.primeraRespuesta !== null) datos.push(contador(b.primeraRespuesta, b.primeraRespuesta === 1 ? 'día' : 'días', 'Primera respuesta (promedio)', .98));
    if (!E.filtroMun && b.estaciones > 1) datos.push(contador(b.estaciones, '', 'Estaciones atendidas', 1.1));
    caja.appendChild(el('div', { class: 'cierre-datos' }, datos));

    // fases realizadas
    var fasesHechas = E.datos.fases.filter(function (f) { return b.fases[f.id]; });
    var lf = el('ol', { class: 'cierre-fases' });
    fasesHechas.forEach(function (f, i) {
      lf.appendChild(el('li', { style: { 'animation-delay': (1.3 + i * .12) + 's' } }, [
        el('span', { class: 'cierre-ok', text: '✓' }),
        el('span', { text: f.nombre }),
        b.fases[f.id] > 1 ? el('b', { text: '×' + b.fases[f.id] }) : null
      ]));
    });
    // dependencias
    var ld = el('div', { class: 'cierre-deps' });
    b.dependencias.forEach(function (d, i) { ld.appendChild(el('span', { class: 'sop-dep', style: { 'animation-delay': (1.6 + i * .06) + 's' }, text: d })); });
    caja.appendChild(el('div', { class: 'cierre-columnas' }, [
      el('section', {}, [el('h3', { class: 'seccion-tit', text: 'Fases del trámite cumplidas' }), lf]),
      el('section', {}, [el('h3', { class: 'seccion-tit', text: 'Dependencias que respondieron' }), ld])
    ]));

    var frase = 'En ' + b.atentados + (b.atentados === 1 ? ' atentado' : ' atentados') + ' se adelantaron ' + b.gestiones + ' gestiones respaldadas por ' +
      b.soportes + ' soportes de ' + b.dependencias.length + ' dependencias' + (b.tramite !== null ? ', con un trámite promedio de ' + String(b.tramite).replace('.', ',') + ' días.' : '.');
    caja.appendChild(el('p', { class: 'cierre-frase', text: frase }));

    caja.appendChild(el('div', { class: 'cierre-acciones' }, [
      el('button', { type: 'button', class: 'btn', onclick: function () { cerrarCierre(); irA(0, -1); reproducir(); } }, ['↺ Recorrer de nuevo']),
      E.filtroMun ? el('button', { type: 'button', class: 'btn', onclick: function () { var m = E.filtroMun; cerrarCierre(); mostrarEstacion(m); } }, ['Ver ficha de la estación']) : null,
      el('button', { type: 'button', class: 'btn btn-primario', onclick: function () { cerrarCierre(); verTodoElCesar(); } }, ['Finalizar'])
    ]));
    c.appendChild(caja);
    c.hidden = false;
    $('contador').textContent = 'Balance de gestión';
    animarContadores(c);
    setTimeout(function () { var bt = c.querySelector('.btn-primario'); if (bt) bt.focus({ preventScroll: true }); }, 50);
  }
  function cerrarCierre() { $('cierre').hidden = true; }

  /* ===================== eventos de interfaz ===================== */
  function avanzar() {
    detener();
    if (E.ficha) { irEvento(eventosDe(E.ficha)[0], -1); return; }
    if (E.idx < 0) ir(0); else siguiente();
  }
  function enlazarEventos() {
    $('btnSiguiente').addEventListener('click', avanzar);
    $('btnAnterior').addEventListener('click', function () { detener(); anterior(); });
    $('btnPlay').addEventListener('click', function () { if (E.reproduciendo) detener(); else reproducir(); });
    $('btnResumen').addEventListener('click', verTodoElCesar);
    $('btnVolverMapa').addEventListener('click', verTodoElCesar);
    $('btnPantalla').addEventListener('click', pantallaCompleta);
    $('visorCerrar').addEventListener('click', cerrarVisor);
    $('visorAnt').addEventListener('click', function () { moverVisor(-1); });
    $('docCerrar').addEventListener('click', cerrarDocumento);
    $('docAnt').addEventListener('click', function () { moverDoc(-1); });
    $('docSig').addEventListener('click', function () { moverDoc(1); });
    $('visorDoc').addEventListener('click', function (ev) { if (ev.target === this) cerrarDocumento(); });
    $('visorSig').addEventListener('click', function () { moverVisor(1); });
    $('visor').addEventListener('click', function (ev) { if (ev.target === this) cerrarVisor(); });

    document.addEventListener('keydown', function (ev) {
      if (/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName) && ev.target.type !== 'range') return;
      if (!$('cierre').hidden) {
        if (ev.key === 'Escape' || ev.key === 'ArrowLeft') { cerrarCierre(); var ps = listaPasos(); if (ps.length) { var u = ps[ps.length - 1]; irA(u.ev, u.g); } }
        else if (ev.key === 'Home') { cerrarCierre(); verTodoElCesar(); }
        ev.preventDefault();
        return;
      }
      if (!$('visorDoc').hidden) {
        if (ev.key === 'Escape') cerrarDocumento();
        else if (ev.key === 'ArrowRight') moverDoc(1);
        else if (ev.key === 'ArrowLeft') moverDoc(-1);
        return;
      }
      if (!$('visor').hidden) {
        if (ev.key === 'Escape') cerrarVisor();
        else if (ev.key === 'ArrowRight') moverVisor(1);
        else if (ev.key === 'ArrowLeft') moverVisor(-1);
        return;
      }
      switch (ev.key) {
        case 'ArrowRight': case 'PageDown': avanzar(); ev.preventDefault(); break;
        case 'ArrowLeft': case 'PageUp': detener(); anterior(); ev.preventDefault(); break;
        case ' ': if (ev.target.tagName !== 'BUTTON') { ev.preventDefault(); $('btnPlay').click(); } break;
        case 'Home': verTodoElCesar(); ev.preventDefault(); break;
        case 'End': detener(); ir(E.lista.length - 1); ev.preventDefault(); break;
        case 'f': case 'F': pantallaCompleta(); break;
        case 'Escape': detener(); break;
      }
    });
    // pausa al cambiar de pestaña
    var tRes = null;
    window.addEventListener('resize', function () { clearTimeout(tRes); tRes = setTimeout(function () { construirPista(); actualizarPista(); E.zoomMun = undefined; aplicarZoom(); }, 200); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) detener(); });
  }

  function pantallaCompleta() {
    var d = document;
    if (d.fullscreenElement) { d.exitFullscreen && d.exitFullscreen(); return; }
    var r = d.documentElement;
    (r.requestFullscreen || r.webkitRequestFullscreen || function () {}).call(r);
  }
})();
