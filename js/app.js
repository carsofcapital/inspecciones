// App de inspecciones de alcantarillado: lista de inspecciones, formulario, croquis, fotos, firma, PDF y Excel.
// Todo se guarda en el propio dispositivo (IndexedDB). No envía datos a ningún servidor.
(function () {
  'use strict';

  const S = window.SCHEMA;
  const F = S.fields;
  const CROQ = { W: 1000, H: Math.round(1000 * (S.croquis.r[3] - S.croquis.r[1]) / (S.croquis.r[2] - S.croquis.r[0])) };
  const FIRMA = { W: 1000, H: 320 };
  const $ = id => document.getElementById(id);

  const ICON = {
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    pen: '<path d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"/>',
    line: '<path d="M5 19L19 5"/>',
    arrow: '<path d="M5 19L19 5M10 5h9v9"/>',
    text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
    erase: '<path d="M8 20h12M5 15l9-9 5 5-9 9H8z"/>',
    undo: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3"/>',
    redo: '<path d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/><circle cx="15.5" cy="8.5" r="1.5"/>',
    noimage: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M4 4l16 16"/>',
    expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    gallery: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/>',
    stylus: '<path d="M14 4l6 6M4 20l3-8 9-9 5 5-9 9zM4 20l4-1"/>',
    clear: '<path d="M4 7h16M6 7l1 13h10l1-13"/>',
    map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14"/>',
  };
  const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
  const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4.5"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return e;
  }

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function hoyISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const fechaHora = t => t ? new Date(t).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function ls(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, v);
    } catch (_) { /* sin almacenamiento local */ }
    return null;
  }

  // ================================================================== almacenamiento
  const DB = (() => {
    let dbp = null;
    const mem = { insp: new Map(), blobs: new Map() };
    function open() {
      if (dbp) return dbp;
      dbp = new Promise(res => {
        try {
          const r = indexedDB.open('inspecciones-alcantarillado', 1);
          r.onupgradeneeded = () => {
            r.result.createObjectStore('insp', { keyPath: 'id' });
            r.result.createObjectStore('blobs');
          };
          r.onsuccess = () => res(r.result);
          r.onerror = () => res(null);
          r.onblocked = () => res(null);
        } catch (_) { res(null); }
      });
      return dbp;
    }
    const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    async function st(name, mode) {
      const d = await open();
      return d ? d.transaction(name, mode).objectStore(name) : null;
    }
    const range = id => IDBKeyRange.bound(id + '/', id + '/\uffff');
    return {
      async all() { const s = await st('insp', 'readonly'); return s ? req(s.getAll()) : [...mem.insp.values()]; },
      async get(id) { const s = await st('insp', 'readonly'); return s ? req(s.get(id)) : mem.insp.get(id); },
      async put(rec) { const s = await st('insp', 'readwrite'); if (s) return req(s.put(rec)); mem.insp.set(rec.id, JSON.parse(JSON.stringify(rec))); },
      async del(id) {
        const s = await st('insp', 'readwrite');
        if (s) { await req(s.delete(id)); const b = await st('blobs', 'readwrite'); return req(b.delete(range(id))); }
        mem.insp.delete(id);
        for (const k of [...mem.blobs.keys()]) if (k.startsWith(id + '/')) mem.blobs.delete(k);
      },
      async putBlob(k, b) { const s = await st('blobs', 'readwrite'); if (s) return req(s.put(b, k)); mem.blobs.set(k, b); },
      async getBlob(k) { const s = await st('blobs', 'readonly'); return s ? req(s.get(k)) : mem.blobs.get(k); },
      async delBlob(k) { const s = await st('blobs', 'readwrite'); if (s) return req(s.delete(k)); mem.blobs.delete(k); },
      async ok() { return !!(await open()); },
    };
  })();

  // ================================================================== utilidades de interfaz
  let toastT = null;
  function toast(msg, ms) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; }, ms || 3200);
  }

  function dialogo({ titulo, html, botones, input }) {
    return new Promise(res => {
      const d = $('dlg');
      let hecho = false;
      const fin = v => { if (hecho) return; hecho = true; if (d.open) d.close(); res(v); };
      $('dlgCuerpo').innerHTML = `<h2>${esc(titulo)}</h2>${html || ''}`;
      let inp = null;
      if (input) {
        inp = el('input', { type: 'text', placeholder: input.placeholder || '', value: input.value || '', enterkeyhint: 'done' });
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fin(inp.value); } });
        $('dlgCuerpo').append(inp);
      }
      const bts = $('dlgBotones');
      bts.textContent = '';
      for (const b of botones || []) {
        bts.append(el('button', { type: 'button', class: 'btn' + (b.pri ? ' pri' : ''), onclick: () => fin(inp && b.v === true ? inp.value : b.v) }, b.t));
      }
      d.oncancel = e => { e.preventDefault(); fin(null); };
      d.showModal();
      if (inp) setTimeout(() => inp.focus(), 60);
    });
  }

  function progreso(texto) {
    const d = $('dlg');
    $('dlgCuerpo').innerHTML = `<h2>${esc(texto)}</h2><p>No cierres la app.</p><div class="progreso"><i></i></div>`;
    $('dlgBotones').textContent = '';
    d.oncancel = e => e.preventDefault();
    d.showModal();
    return () => { if (d.open) d.close(); };
  }

  const confirmar = (titulo, texto, si) => dialogo({
    titulo, html: `<p>${esc(texto)}</p>`,
    botones: [{ t: 'Cancelar', v: false }, { t: si || 'Aceptar', v: true, pri: true }],
  });

  function descargar(blob, nombre) {
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: nombre });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function entregar(blob, nombre, texto) {
    const file = new File([blob], nombre, { type: blob.type });
    let puedeCompartir = false;
    try { puedeCompartir = !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch (_) { /* no */ }
    const esPdf = blob.type === 'application/pdf';
    const botones = [{ t: 'Cerrar', v: null }];
    if (esPdf && matchMedia('(pointer:fine)').matches) botones.push({ t: 'Ver', v: 'ver' });
    botones.push({ t: 'Descargar', v: 'bajar', pri: !puedeCompartir });
    if (puedeCompartir) botones.push({ t: 'Compartir / OneDrive', v: 'compartir', pri: true });
    const kb = Math.max(1, Math.round(blob.size / 1024));
    const tam = kb > 1024 ? (kb / 1024).toFixed(1).replace('.', ',') + ' MB' : kb + ' KB';
    const r = await dialogo({
      titulo: texto,
      html: `<p><b>${esc(nombre)}</b> · ${tam}</p><p>${puedeCompartir
        ? 'Con «Compartir» puedes guardarlo en OneDrive o Teams, o enviarlo por correo. «Descargar» lo deja en la carpeta Descargas.'
        : 'Se guardará en la carpeta de descargas del dispositivo.'}</p>`,
      botones,
    });
    if (r === 'bajar') descargar(blob, nombre);
    else if (r === 'ver') window.open(URL.createObjectURL(blob), '_blank');
    else if (r === 'compartir') {
      try { await navigator.share({ files: [file], title: nombre }); }
      catch (e) { if (e.name !== 'AbortError') { toast('No se pudo compartir; se descarga.'); descargar(blob, nombre); } }
    }
  }

  // ================================================================== estado y guardado
  let cur = null;          // inspección abierta
  let saveT = null;
  let pads = [];
  let fotoURLs = [];
  let persistPedido = false;

  function nuevoRegistro() {
    const hoy = hoyISO();
    return {
      id: uid(), creado: Date.now(), modificado: Date.now(), pdf: null,
      v: { fecha: hoy, fecha_inspeccion: hoy, municipio: ls('ultimoMunicipio') || '', operario: ls('ultimoOperario') || '' },
      croquis: { strokes: [], fondo: false },
      firma: { strokes: [] },
      fotos: [],
    };
  }

  function cambiado() {
    if (!cur) return;
    $('estado').textContent = 'Guardando…';
    clearTimeout(saveT);
    saveT = setTimeout(guardar, 450);
    marcarNav();
  }

  async function guardar() {
    clearTimeout(saveT);
    if (!cur) return;
    cur.modificado = Date.now();
    try {
      await DB.put(cur);
      $('estado').textContent = 'Guardado';
      if (!persistPedido && navigator.storage && navigator.storage.persist) {
        persistPedido = true;
        navigator.storage.persist().catch(() => {});
      }
    } catch (e) {
      console.error(e);
      $('estado').textContent = 'Error al guardar';
      toast('No se ha podido guardar en el dispositivo. ¿Hay espacio libre?');
    }
  }

  // ================================================================== lista (inicio)
  async function pintarLista() {
    const all = (await DB.all()).sort((a, b) => b.modificado - a.modificado);
    const q = norm($('q').value);
    const cont = $('lista');
    cont.textContent = '';
    const vis = all.filter(r => !q || norm([r.v.expediente, r.v.registro, r.v.direccion, r.v.contacto, r.v.municipio, r.v.catastro, r.v.operario].join(' ')).includes(q));
    if (!vis.length) {
      cont.append(el('p', { class: 'vacio' }, all.length ? 'Ninguna inspección coincide con la búsqueda.' : 'Todavía no hay inspecciones en este dispositivo. Pulsa «Nueva inspección» para empezar.'));
    }
    for (const r of vis) cont.append(tarjeta(r));
    $('btnRegistro').disabled = !all.length;
  }

  function tarjeta(r) {
    const t = r.v.expediente ? 'Exp. ' + r.v.expediente : 'Sin expediente';
    const dir = [r.v.direccion, r.v.municipio].filter(Boolean).join(', ') || 'Sin dirección';
    const f = window.fmtFecha(r.v.fecha_inspeccion || r.v.fecha || '');
    const det = [f, r.fotos.length ? `${r.fotos.length} foto${r.fotos.length > 1 ? 's' : ''}` : '', r.firma.strokes.length ? 'firmada' : ''].filter(Boolean).join(' · ');
    const abrirBtn = el('button', { class: 'abrir', type: 'button', onclick: () => abrir(r) },
      el('div', { class: 't' }, t, r.pdf ? el('span', { class: 'etq ok' }, 'PDF') : el('span', { class: 'etq' }, 'Borrador')),
      el('div', { class: 'd' }, dir),
      el('div', { class: 'd' }, det || 'Modificada ' + fechaHora(r.modificado)));
    return el('div', { class: 'tarjeta' }, abrirBtn,
      el('div', { class: 'acc' },
        el('button', { class: 'ib', type: 'button', title: 'Duplicar', 'aria-label': 'Duplicar inspección', html: icon('copy'), onclick: () => duplicar(r) }),
        el('button', { class: 'ib', type: 'button', title: 'Eliminar', 'aria-label': 'Eliminar inspección', html: icon('trash'), onclick: () => eliminar(r) })));
  }

  async function duplicar(r) {
    const n = nuevoRegistro();
    n.v = { ...r.v, fecha_inspeccion: hoyISO() };
    n.croquis = { strokes: JSON.parse(JSON.stringify(r.croquis.strokes)), fondo: false };
    await DB.put(n);
    toast('Copia creada (sin fotos ni firma).');
    pintarLista();
  }

  async function eliminar(r) {
    const ok = await confirmar('Eliminar inspección', `Se borrará del dispositivo «${r.v.expediente || 'Sin expediente'}» con sus fotos, croquis y firma. Esto no se puede deshacer.`, 'Eliminar');
    if (!ok) return;
    await DB.del(r.id);
    pintarLista();
  }

  function mostrarInicio() {
    cur = null;
    pads.forEach(p => p.destroy());
    pads = [];
    fotoURLs.forEach(u => URL.revokeObjectURL(u));
    fotoURLs = [];
    $('editor').hidden = true;
    $('inicio').hidden = false;
    document.body.style.overflow = '';
    pintarLista();
    window.scrollTo(0, 0);
  }

  // ================================================================== editor
  function abrir(rec, push) {
    cur = rec;
    if (push !== false) history.pushState({ v: 'ed', id: rec.id }, '', '#ed-' + rec.id);
    $('inicio').hidden = true;
    $('editor').hidden = false;
    construir();
    window.scrollTo(0, 0);
  }

  function titulo() {
    $('edTitulo').textContent = cur.v.expediente ? 'Exp. ' + cur.v.expediente : 'Nueva inspección';
  }

  function construir() {
    pads.forEach(p => p.destroy());
    pads = [];
    const form = $('form'), nav = $('secnav');
    form.textContent = '';
    nav.textContent = '';
    for (const sec of S.sections) {
      const card = el('section', { class: 'card', id: 's-' + sec.id }, el('h2', {}, sec.title));
      for (const it of sec.items) card.append(item(it));
      form.append(card);
      nav.append(el('a', {
        href: '#s-' + sec.id, 'data-s': sec.id,
        onclick: e => { e.preventDefault(); card.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
      }, el('i'), sec.title));
    }
    titulo();
    actualizarCatastro();
    marcarNav();
    $('estado').textContent = 'Guardado';
    $('dockInfo').textContent = 'Se guarda solo en este dispositivo';
    observarSecciones();
  }

  function item(it) {
    switch (it.k) {
      case 'row': return el('div', { class: 'fila' }, it.f.map(campo));
      case 'h': return el('h3', {}, it.text);
      case 'checks': return el('div', { class: 'chips', role: 'group', 'aria-label': it.label }, it.f.map(chip));
      case 'yn': return siNo(it);
      case 'multi': return el('div', { class: 'fila' }, campo(it.f[0]));
      case 'croquis': return croquis();
      case 'fotos': return fotos();
      case 'firma': return firma();
    }
    return document.createTextNode('');
  }

  function campo(n) {
    const f = F[n];
    const id = 'f-' + n;
    const val = cur.v[n] || '';
    let inp;
    if (f.t === 'multi') {
      inp = el('textarea', { id, rows: 8, placeholder: 'Escribe aquí las observaciones de la inspección…' });
      inp.value = val;
    } else {
      const a = { id, type: 'text', value: val, autocomplete: 'off' };
      if (f.t === 'date') a.type = 'date';
      if (f.t === 'tel') { a.type = 'tel'; a.inputmode = 'tel'; }
      if (f.t === 'num') { a.inputmode = 'numeric'; }
      if (f.t === 'upper') { a.autocapitalize = 'characters'; a.spellcheck = 'false'; a.placeholder = '20 caracteres (o 14 de la parcela)'; }
      if (n === 'expediente' || n === 'registro') a.autocapitalize = 'characters';
      inp = el('input', a);
    }
    inp.addEventListener('input', () => {
      if (f.t === 'upper') {
        const p = inp.selectionStart;
        inp.value = inp.value.toUpperCase();
        try { inp.setSelectionRange(p, p); } catch (_) { /* tipo sin selección */ }
      }
      cur.v[n] = inp.value;
      if (n === 'expediente') titulo();
      if (n === 'catastro' || n === 'municipio') actualizarCatastro();
      cambiado();
    });
    inp.addEventListener('change', () => {
      if (n === 'operario' && inp.value.trim()) ls('ultimoOperario', inp.value.trim());
      if (n === 'municipio' && inp.value.trim()) ls('ultimoMunicipio', inp.value.trim());
    });
    const lab = el('label', { for: id }, f.label);
    if (n === 'catastro') {
      return el('div', { class: 'campo', style: 'grid-column:1/-1' }, lab,
        el('div', { class: 'cat' }, inp,
          el('a', { class: 'btn peq nav', id: 'btnCatastro', target: '_blank', rel: 'noopener', html: icon('map') + 'Ver en Catastro' })),
        el('div', { class: 'nota', id: 'notaCatastro' }));
    }
    return el('div', { class: 'campo', style: f.t === 'multi' ? 'grid-column:1/-1' : null }, lab, inp);
  }

  function urlCatastro(rc, mun) {
    rc = (rc || '').replace(/[\s\-.]/g, '').toUpperCase();
    if (!/^[0-9A-Z]{14}([0-9A-Z]{6})?$/.test(rc)) return null;
    mun = norm(mun);
    return (!mun || mun.includes('mijas'))
      ? `https://www1.sedecatastro.gob.es/Cartografia/mapa.aspx?del=29&mun=70&refcat=${rc}&final=&ZV=NO&anyoZV=`
      : `https://www1.sedecatastro.gob.es/Cartografia/mapa.aspx?refcat=${rc}`;
  }

  function actualizarCatastro() {
    const b = $('btnCatastro');
    if (!b || !cur) return;
    const u = urlCatastro(cur.v.catastro, cur.v.municipio);
    const nota = $('notaCatastro');
    if (u) {
      b.href = u;
      b.removeAttribute('aria-disabled');
      nota.textContent = navigator.onLine ? 'Abre la parcela en la Sede Electrónica del Catastro (necesita conexión).' : 'Sin conexión: el enlace funcionará cuando vuelvas a tener datos.';
    } else {
      b.removeAttribute('href');
      b.setAttribute('aria-disabled', 'true');
      nota.textContent = cur.v.catastro ? 'La referencia catastral debe tener 20 caracteres (o los 14 de la parcela).' : '';
    }
  }

  function chip(n) {
    const b = el('button', { type: 'button', class: 'chip', 'aria-pressed': cur.v[n] ? 'true' : 'false', 'data-f': n, html: CHECK + esc(F[n].label) });
    b.addEventListener('click', () => {
      cur.v[n] = !cur.v[n];
      b.setAttribute('aria-pressed', cur.v[n] ? 'true' : 'false');
      cambiado();
    });
    return b;
  }

  function siNo(it) {
    const bs = [['Sí', it.si, it.no], ['No', it.no, it.si]].map(([t, a, o]) => {
      const b = el('button', { type: 'button', 'aria-pressed': cur.v[a] ? 'true' : 'false', 'data-f': a }, t);
      b.addEventListener('click', () => {
        const on = !cur.v[a];
        cur.v[a] = on;
        if (on) cur.v[o] = false;
        b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', cur.v[x.dataset.f] ? 'true' : 'false'));
        cambiado();
      });
      return b;
    });
    return el('div', { class: 'yn' }, el('span', {}, it.label), el('div', { class: 'seg', role: 'group', 'aria-label': it.label }, bs));
  }

  // ------------------------------------------------------------------ navegación entre secciones
  let io = null;
  function observarSecciones() {
    if (io) io.disconnect();
    io = new IntersectionObserver(ents => {
      for (const e of ents) {
        if (!e.isIntersecting) continue;
        const id = e.target.id.slice(2);
        $('secnav').querySelectorAll('a').forEach(a => {
          const act = a.dataset.s === id;
          a.classList.toggle('act', act);
          if (act && innerWidth < 960) {
            const nav = $('secnav');
            nav.scrollTo({ left: a.offsetLeft - nav.clientWidth / 2 + a.clientWidth / 2, behavior: 'smooth' });
          }
        });
      }
    }, { rootMargin: '-130px 0px -60% 0px' });
    document.querySelectorAll('#form .card').forEach(c => io.observe(c));
  }

  function tieneDatos(sec) {
    const v = cur.v;
    const nombres = [];
    for (const it of sec.items) {
      if (it.f) nombres.push(...it.f);
      if (it.k === 'yn') nombres.push(it.si, it.no);
      if (it.k === 'croquis' && (cur.croquis.strokes.length || cur.croquis.fondo)) return true;
      if (it.k === 'fotos' && cur.fotos.length) return true;
      if (it.k === 'firma' && cur.firma.strokes.length) return true;
    }
    return nombres.some(n => v[n] && String(v[n]).trim() !== '' && !(sec.id === 'datos' && n === 'fecha') && !(sec.id === 'cierre' && n === 'fecha_inspeccion'));
  }

  function marcarNav() {
    if (!cur) return;
    for (const sec of S.sections) {
      const a = $('secnav').querySelector(`a[data-s="${sec.id}"]`);
      if (a) a.classList.toggle('tiene', tieneDatos(sec));
    }
  }

  // ------------------------------------------------------------------ croquis
  let croqFull = null;

  function botonHerr(n, label, onclick, extra) {
    return el('button', { type: 'button', title: label, 'aria-label': label, html: icon(n) + (extra || ''), onclick });
  }

  function croquis() {
    const wrap = el('div', { class: 'croq' });
    const box = el('div', { class: 'pad' });
    const pad = new window.Pad({
      box, W: CROQ.W, H: CROQ.H, width: 4.5, textSize: 30,
      get: () => cur.croquis.strokes,
      set: v => { cur.croquis.strokes = v; },
      change: cambiado,
      askText: () => dialogo({
        titulo: 'Texto en el croquis', input: { placeholder: 'Ej.: Arqueta, Pozo, C/ Mayor…' },
        botones: [{ t: 'Cancelar', v: null }, { t: 'Añadir', v: true, pri: true }],
      }),
      onPen: () => {
        if (!pad.penOnly) {
          pad.setPenOnly(true);
          pintarHerr();
          toast('Lápiz detectado: el lápiz dibuja y el dedo desplaza la página.', 4500);
        }
      },
    });
    pads.push(pad);

    const herr = el('div', { class: 'herr' });
    const inFondo = el('input', { type: 'file', accept: 'image/*', hidden: true });
    inFondo.addEventListener('change', async () => {
      const file = inFondo.files[0];
      inFondo.value = '';
      if (!file) return;
      try {
        const { blob } = await reducirImagen(file, 2000, 0.85);
        await DB.putBlob(cur.id + '/fondo', blob);
        cur.croquis.fondo = true;
        pad.image = await createImageBitmap(blob);
        pad.redraw();
        cambiado();
        pintarHerr();
      } catch (e) { toast('No se pudo cargar la imagen.'); }
    });

    const TOOLS = [['pen', 'Lápiz'], ['line', 'Línea recta'], ['arrow', 'Flecha (sentido del agua)'], ['text', 'Texto'], ['erase', 'Borrar trazo']];
    const COLORS = [['#1F2D3D', 'Negro'], ['#C62828', 'Rojo (fecales)'], ['#1565C0', 'Azul (pluviales)'], ['#2E7D32', 'Verde']];
    const WIDTHS = [[2.5, 'Fino', 22], [4.5, 'Medio', 30], [8, 'Grueso', 42]];

    function pintarHerr() {
      herr.textContent = '';
      herr.append(
        el('div', { class: 'g' }, TOOLS.map(([t, l]) => {
          const b = botonHerr(t, l, () => { pad.tool = t; pintarHerr(); });
          b.setAttribute('aria-pressed', pad.tool === t ? 'true' : 'false');
          return b;
        })),
        el('div', { class: 'g' }, COLORS.map(([c, l]) => el('button', {
          type: 'button', title: l, 'aria-label': l, 'aria-pressed': pad.color === c ? 'true' : 'false',
          html: `<span class="sw" style="background:${c}"></span>`, onclick: () => { pad.color = c; pintarHerr(); },
        }))),
        el('div', { class: 'g' }, WIDTHS.map(([w, l, ts]) => el('button', {
          type: 'button', title: 'Grosor ' + l.toLowerCase(), 'aria-label': 'Grosor ' + l.toLowerCase(), 'aria-pressed': pad.width === w ? 'true' : 'false',
          html: `<span style="display:block;width:${6 + w * 2}px;height:${6 + w * 2}px;border-radius:50%;background:currentColor"></span>`,
          onclick: () => { pad.width = w; pad.textSize = ts; pintarHerr(); },
        }))),
        el('div', { class: 'g' },
          botonHerr('undo', 'Deshacer', () => pad.undo()),
          botonHerr('redo', 'Rehacer', () => pad.redo())),
        el('div', { class: 'g' },
          botonHerr('image', 'Poner imagen de fondo (captura del Catastro, plano…)', () => inFondo.click()),
          cur.croquis.fondo ? botonHerr('noimage', 'Quitar imagen de fondo', async () => {
            await DB.delBlob(cur.id + '/fondo');
            cur.croquis.fondo = false;
            pad.image = null;
            pad.redraw();
            cambiado();
            pintarHerr();
          }) : null,
          (() => {
            const b = botonHerr('stylus', 'Solo lápiz: el dedo desplaza la página', () => { pad.setPenOnly(!pad.penOnly); pintarHerr(); }, 'Solo lápiz');
            b.setAttribute('aria-pressed', pad.penOnly ? 'true' : 'false');
            return b;
          })()),
        el('div', { class: 'g' },
          wrap.classList.contains('full')
            ? botonHerr('close', 'Cerrar pantalla completa', () => history.back(), 'Cerrar')
            : botonHerr('expand', 'Pantalla completa', () => entrarFull(wrap, box, herr, pad), 'Ampliar'),
          botonHerr('clear', 'Borrar todo el croquis', async () => {
            if (!cur.croquis.strokes.length) return;
            if (await confirmar('Borrar croquis', 'Se borrarán todos los trazos (la imagen de fondo se mantiene). Puedes deshacerlo con «Deshacer».', 'Borrar')) pad.clear();
          })),
        inFondo);
    }
    pad.pintarHerr = pintarHerr;
    pintarHerr();

    if (cur.croquis.fondo) {
      DB.getBlob(cur.id + '/fondo').then(b => b && createImageBitmap(b)).then(bmp => { if (bmp) { pad.image = bmp; pad.redraw(); } }).catch(() => {});
    }
    wrap.append(herr, box,
      el('p', { class: 'nota' }, 'Sitúa la parcela, la arqueta de acometida, las redes generales y el sentido del agua. Con «Ampliar» dibujas a pantalla completa. Puedes poner de fondo una captura del Catastro o de un plano.'));
    return wrap;
  }

  function ajustarFull() {
    if (!croqFull) return;
    const { box, herr } = croqFull;
    const availW = innerWidth - 20;
    const availH = innerHeight - herr.offsetHeight - 40;
    box.style.width = Math.floor(Math.min(availW, availH * CROQ.W / CROQ.H)) + 'px';
    box.style.maxWidth = 'none';
  }

  function entrarFull(wrap, box, herr, pad) {
    croqFull = { wrap, box, herr, pad };
    wrap.classList.add('full');
    document.body.style.overflow = 'hidden';
    history.pushState({ v: 'full', id: cur.id }, '', location.hash);
    pad.pintarHerr();
    ajustarFull();
  }

  function salirFull() {
    if (!croqFull) return;
    const { wrap, box, pad } = croqFull;
    croqFull = null;
    wrap.classList.remove('full');
    box.style.width = '';
    box.style.maxWidth = '';
    document.body.style.overflow = '';
    pad.pintarHerr();
    wrap.scrollIntoView({ block: 'start' });
  }
  addEventListener('resize', ajustarFull);

  // ------------------------------------------------------------------ fotos
  async function reducirImagen(file, max, q) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (_) {
      bmp = await new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = rej;
        im.src = URL.createObjectURL(file);
      });
    }
    const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * sc), h = Math.round(bmp.height * sc);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    if (!blob) throw new Error('imagen');
    return { blob, w, h };
  }

  function fotos() {
    const inCam = el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
    const inGal = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
    for (const i of [inCam, inGal]) {
      i.addEventListener('change', async () => {
        const files = [...i.files];
        i.value = '';
        if (files.length) await añadirFotos(files);
      });
    }
    const grid = el('div', { class: 'fotos', id: 'gridFotos' });
    const w = el('div', {},
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        el('button', { type: 'button', class: 'btn nav', html: icon('camera') + 'Hacer foto', onclick: () => inCam.click() }),
        el('button', { type: 'button', class: 'btn', html: icon('gallery') + 'Añadir de la galería', onclick: () => inGal.click() })),
      el('p', { class: 'nota' }, 'Las fotos se reducen para que el PDF no pese demasiado y salen al final del PDF, dos por página, con su descripción.'),
      grid, inCam, inGal);
    setTimeout(pintarFotos, 0);
    return w;
  }

  async function añadirFotos(files) {
    const cerrar = files.length > 1 ? progreso('Añadiendo fotos…') : () => {};
    let fallos = 0;
    for (const f of files) {
      try {
        const { blob, w, h } = await reducirImagen(f, 1600, 0.82);
        const id = uid();
        await DB.putBlob(`${cur.id}/foto/${id}`, blob);
        cur.fotos.push({ id, nota: '', w, h });
      } catch (e) { fallos++; }
    }
    cerrar();
    if (fallos) toast(fallos === 1 ? 'Una imagen no se pudo leer.' : `${fallos} imágenes no se pudieron leer.`);
    cambiado();
    await pintarFotos();
    const g = $('gridFotos');
    if (g && g.lastElementChild) g.lastElementChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  async function pintarFotos() {
    const g = $('gridFotos');
    if (!g || !cur) return;
    fotoURLs.forEach(u => URL.revokeObjectURL(u));
    fotoURLs = [];
    g.textContent = '';
    const insp = cur;
    for (let i = 0; i < insp.fotos.length; i++) {
      const fo = insp.fotos[i];
      const blob = await DB.getBlob(`${insp.id}/foto/${fo.id}`);
      if (insp !== cur) return;
      const url = blob ? URL.createObjectURL(blob) : '';
      if (url) fotoURLs.push(url);
      const nota = el('input', { type: 'text', value: fo.nota || '', placeholder: 'Descripción (ej.: arqueta de acometida)', 'aria-label': `Descripción de la foto ${i + 1}` });
      nota.addEventListener('input', () => { fo.nota = nota.value; cambiado(); });
      g.append(el('div', { class: 'foto' },
        el('img', { src: url, alt: `Foto ${i + 1}`, loading: 'lazy' }),
        el('div', { class: 'pie' },
          el('b', {}, `Foto ${i + 1}`), nota,
          el('div', { class: 'acc' },
            el('div', {},
              el('button', { type: 'button', class: 'ib', title: 'Mover antes', 'aria-label': 'Mover antes', html: icon('up'), disabled: i === 0, onclick: () => moverFoto(i, -1) }),
              el('button', { type: 'button', class: 'ib', title: 'Mover después', 'aria-label': 'Mover después', html: icon('down'), disabled: i === insp.fotos.length - 1, onclick: () => moverFoto(i, 1) })),
            el('button', { type: 'button', class: 'ib', title: 'Eliminar foto', 'aria-label': 'Eliminar foto', html: icon('trash'), onclick: () => borrarFoto(i) })))));
    }
  }

  function moverFoto(i, d) {
    const a = cur.fotos;
    [a[i], a[i + d]] = [a[i + d], a[i]];
    cambiado();
    pintarFotos();
  }

  async function borrarFoto(i) {
    if (!(await confirmar('Eliminar foto', `Se eliminará la foto ${i + 1} de esta inspección.`, 'Eliminar'))) return;
    const [fo] = cur.fotos.splice(i, 1);
    await DB.delBlob(`${cur.id}/foto/${fo.id}`);
    cambiado();
    pintarFotos();
  }

  // ------------------------------------------------------------------ firma
  function firma() {
    const box = el('div', { class: 'pad' });
    const pad = new window.Pad({
      box, W: FIRMA.W, H: FIRMA.H, width: 7, color: '#10233B',
      get: () => cur.firma.strokes,
      set: v => { cur.firma.strokes = v; },
      change: cambiado,
    });
    pads.push(pad);
    return el('div', { class: 'firma' },
      el('label', { style: 'display:block;font-size:14px;color:var(--muted);font-weight:600;margin:12px 0 4px' }, 'Firma del operario'),
      box,
      el('div', { style: 'display:flex;gap:8px;margin-top:8px;flex-wrap:wrap' },
        el('button', { type: 'button', class: 'btn peq', html: icon('undo') + 'Deshacer', onclick: () => pad.undo() }),
        el('button', { type: 'button', class: 'btn peq', html: icon('clear') + 'Borrar firma', onclick: () => pad.clear() })),
      el('p', { class: 'nota' }, 'Firma con el lápiz o con el dedo dentro del recuadro. Es una firma manuscrita escaneada, no una firma con certificado.'));
  }

  // ================================================================== PDF
  function slug(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  }
  function nombreArchivo(ext) {
    return `Inspeccion_${slug(cur.v.expediente) || 'sin-expediente'}_${cur.v.fecha_inspeccion || hoyISO()}.${ext}`;
  }
  const canvasBlob = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
  const bytesDe = async b => new Uint8Array(await b.arrayBuffer());

  async function prepararImagenes(rec) {
    const out = { croquis: null, firma: null, fotos: [] };
    let fondo = null;
    if (rec.croquis.fondo) {
      const b = await DB.getBlob(rec.id + '/fondo');
      if (b) fondo = await createImageBitmap(b);
    }
    if (rec.croquis.strokes.length || fondo) {
      const c = window.PadRender({ W: CROQ.W, H: CROQ.H, pxW: 1800, strokes: rec.croquis.strokes, image: fondo, white: true });
      const b = await canvasBlob(c, fondo ? 'image/jpeg' : 'image/png', 0.9);
      out.croquis = { bytes: await bytesDe(b), type: fondo ? 'jpg' : 'png' };
    }
    if (rec.firma.strokes.length) {
      const c = window.PadRender({ W: FIRMA.W, H: FIRMA.H, pxW: 1000, strokes: rec.firma.strokes, white: false });
      out.firma = { bytes: await bytesDe(await canvasBlob(c, 'image/png')), type: 'png' };
    }
    for (const f of rec.fotos) {
      const b = await DB.getBlob(`${rec.id}/foto/${f.id}`);
      if (b) out.fotos.push({ bytes: await bytesDe(b), w: f.w, h: f.h, nota: f.nota });
    }
    return out;
  }

  async function generar() {
    await guardar();
    const faltan = [];
    if (!String(cur.v.expediente || '').trim()) faltan.push('Expediente');
    if (!cur.v.fecha_inspeccion) faltan.push('Fecha de inspección');
    if (!String(cur.v.operario || '').trim()) faltan.push('Operario');
    if (!cur.firma.strokes.length) faltan.push('Firma del operario');
    if (faltan.length) {
      const ok = await dialogo({
        titulo: 'Faltan datos',
        html: `<p>Antes de generar el PDF conviene rellenar:</p><ul>${faltan.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`,
        botones: [{ t: 'Volver', v: false }, { t: 'Generar igualmente', v: true, pri: true }],
      });
      if (!ok) return;
    }
    const cerrar = progreso('Generando el PDF…');
    try {
      const deps = await prepararImagenes(cur);
      const bytes = await window.generarPdf(cur, deps);
      cerrar();
      cur.pdf = Date.now();
      await guardar();
      await entregar(new Blob([bytes], { type: 'application/pdf' }), nombreArchivo('pdf'), 'PDF listo');
    } catch (e) {
      cerrar();
      console.error(e);
      await dialogo({ titulo: 'No se pudo generar el PDF', html: `<p>${esc(e && e.message || e)}</p>`, botones: [{ t: 'Cerrar', v: true, pri: true }] });
    }
  }

  // ================================================================== Excel
  function valorCampo(n, r) {
    const f = F[n], v = r.v[n];
    if (v === undefined || v === null || v === '') return '';
    if (f.t === 'date') return window.fmtFecha(v);
    if (f.t === 'upper') return String(v).toUpperCase();
    return String(v);
  }

  function columnas() {
    const cols = [];
    for (const sec of S.sections) {
      const pre = ['datos', 'obs', 'cierre'].includes(sec.id) ? '' : sec.title + ' · ';
      for (const it of sec.items) {
        if (it.k === 'row') for (const n of it.f) cols.push({ h: pre ? (F[n].tu || pre + F[n].label) : F[n].label, v: r => valorCampo(n, r) });
        else if (it.k === 'checks') cols.push({ h: pre + it.label, v: r => it.f.filter(n => r.v[n]).map(n => F[n].label).join('; ') });
        else if (it.k === 'yn') cols.push({ h: pre + it.label, v: r => r.v[it.si] ? 'Sí' : r.v[it.no] ? 'No' : '' });
        else if (it.k === 'multi') cols.push({ h: 'Observaciones', v: r => r.v.observaciones || '' });
        else if (it.k === 'croquis') cols.push({ h: 'Croquis', v: r => (r.croquis.strokes.length || r.croquis.fondo) ? 'Sí' : 'No' });
        else if (it.k === 'fotos') cols.push({ h: 'Nº de fotos', v: r => String(r.fotos.length) });
        else if (it.k === 'firma') cols.push({ h: 'Firmada', v: r => r.firma.strokes.length ? 'Sí' : 'No' });
      }
    }
    cols.push({ h: 'Creada', v: r => fechaHora(r.creado) },
      { h: 'Última modificación', v: r => fechaHora(r.modificado) },
      { h: 'PDF generado', v: r => r.pdf ? fechaHora(r.pdf) : '' });
    return cols;
  }

  async function excelInspeccion() {
    await guardar();
    const cols = columnas();
    const rows = [['Campo', 'Valor'], ...cols.map(c => [c.h, c.v(cur)])];
    await entregar(window.crearXlsx(rows, 'Inspección'), nombreArchivo('xlsx'), 'Excel listo');
  }

  async function excelRegistro() {
    const all = (await DB.all()).sort((a, b) => a.creado - b.creado);
    if (!all.length) return;
    const cols = columnas();
    const rows = [cols.map(c => c.h), ...all.map(r => cols.map(c => c.v(r)))];
    await entregar(window.crearXlsx(rows, 'Inspecciones'), `Registro_inspecciones_${hoyISO()}.xlsx`, `Registro de ${all.length} inspección${all.length > 1 ? 'es' : ''}`);
  }

  // ================================================================== arranque
  function conexion() {
    const off = !navigator.onLine;
    $('offline1').hidden = !off;
    $('offline2').hidden = !off;
    actualizarCatastro();
  }

  function pwa() {
    const segura = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
    if (location.protocol === 'file:') $('avisoArchivo').hidden = false;
    if (!('serviceWorker' in navigator) || !segura) return;
    navigator.serviceWorker.register('sw.js').then(reg => {
      const avisar = w => {
        w.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) {
            $('avisoUpdate').hidden = false;
            $('btnUpdate').onclick = () => w.postMessage('skipWaiting');
          }
        });
      };
      if (reg.waiting && navigator.serviceWorker.controller) {
        $('avisoUpdate').hidden = false;
        $('btnUpdate').onclick = () => reg.waiting.postMessage('skipWaiting');
      }
      reg.addEventListener('updatefound', () => reg.installing && avisar(reg.installing));
    }).catch(e => console.warn('SW', e));
    let recargando = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (recargando) return;
      recargando = true;
      location.reload();
    });
  }

  let instalar = null;
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    instalar = e;
    $('btnInstalar').hidden = false;
  });
  addEventListener('appinstalled', () => { $('btnInstalar').hidden = true; toast('App instalada.'); });

  addEventListener('popstate', async e => {
    if (croqFull) { salirFull(); return; }
    const st = e.state;
    if (st && st.v === 'ed') {
      if (cur && cur.id === st.id) return;
      const r = await DB.get(st.id);
      if (r) { abrir(r, false); return; }
    }
    if (cur) await guardar();
    mostrarInicio();
  });

  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && cur) guardar(); });
  addEventListener('pagehide', () => { if (cur) guardar(); });
  addEventListener('online', conexion);
  addEventListener('offline', conexion);

  $('btnNueva').addEventListener('click', async () => {
    const r = nuevoRegistro();
    await DB.put(r);
    abrir(r);
  });
  $('btnVolver').addEventListener('click', async () => {
    await guardar();
    if (history.state && history.state.v === 'ed') history.back();
    else mostrarInicio();
  });
  $('btnInstalar').addEventListener('click', async () => {
    if (!instalar) return;
    instalar.prompt();
    await instalar.userChoice.catch(() => {});
    instalar = null;
    $('btnInstalar').hidden = true;
  });
  $('q').addEventListener('input', pintarLista);
  $('btnRegistro').addEventListener('click', excelRegistro);
  $('btnPdf').addEventListener('click', generar);
  $('btnExcel').addEventListener('click', excelInspeccion);

  (async function inicio() {
    conexion();
    pwa();
    if (!(await DB.ok())) toast('Este navegador no permite guardar en el dispositivo: los datos se perderán al cerrar.', 6000);
    const m = /^#ed-(.+)$/.exec(location.hash);
    history.replaceState({ v: 'home' }, '', location.pathname + location.search);
    if (m) {
      const r = await DB.get(m[1]);
      if (r) { abrir(r); return; }
    }
    mostrarInicio();
  })();

  // acceso para pruebas automáticas
  window.__app = { DB, get cur() { return cur; }, guardar, columnas };
})();
