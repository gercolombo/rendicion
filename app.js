/* Rendición de gastos — prototipo v5
   Todo funciona en el celular: datos en IndexedDB, PDF con pdf-lib, sin servidores. */
'use strict';

// ---------- Constantes ----------
const TIPOS_TOP = ['Combustible', 'Cena', 'Almuerzo', 'Hotel', 'Puesto sanitario', 'Remís o taxi'];
const TIPOS_RESTO = ['Desayuno', 'Almuerzo con cliente', 'Cena con cliente', 'Refrigerio', 'Pasaje',
  'Alquiler de vehículo', 'Peaje', 'Mantenimiento del vehículo', 'Propina', 'Regalo empresarial', 'Otros'];
const COMIDAS = ['Desayuno', 'Almuerzo', 'Cena', 'Almuerzo con cliente', 'Cena con cliente', 'Refrigerio'];
const ICONO_ATRAS = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
const ICONO_AJUSTES = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';

// ---------- Base de datos ----------
let DB;
function abrirDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('rendicion', 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('rendiciones')) db.createObjectStore('rendiciones', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('gastos')) db.createObjectStore('gastos', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function tx(store, modo, fn) {
  return new Promise((res, rej) => {
    const t = DB.transaction(store, modo);
    const s = t.objectStore(store);
    let salida;
    const r = fn(s);
    if (r) r.onsuccess = () => { salida = r.result; };
    t.oncomplete = () => res(salida);
    t.onerror = () => rej(t.error);
  });
}
const kvGet = k => tx('kv', 'readonly', s => s.get(k));
const kvSet = (k, v) => tx('kv', 'readwrite', s => s.put(v, k));
const kvDel = k => tx('kv', 'readwrite', s => s.delete(k));
const todos = store => tx(store, 'readonly', s => s.getAll());
const guardar = (store, obj) => tx(store, 'readwrite', s => s.put(obj));
const borrar = (store, id) => tx(store, 'readwrite', s => s.delete(id));
const uno = (store, id) => tx(store, 'readonly', s => s.get(id));

// ---------- Utilidades ----------
const $ = sel => document.querySelector(sel);
const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoy = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fCorta = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '';
const fPlanilla = iso => iso ? `${+iso.slice(8, 10)}/${+iso.slice(5, 7)}/${iso.slice(2, 4)}` : '';
function centavos(txt) {
  const limpio = String(txt).replace(/\./g, '').replace(',', '.').replace(/[^0-9.]/g, '');
  if (!limpio) return null;
  const n = Math.round(parseFloat(limpio) * 100);
  return isFinite(n) ? n : null;
}
const pesos = c => (c / 100).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function montoGrande(c) {
  const t = pesos(c); const i = t.lastIndexOf(',');
  return `<span class="monto-g"><span class="s">$</span><span class="e">${t.slice(0, i)}</span><span class="d">${t.slice(i)}</span></span>`;
}
function aviso(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; t.setAttribute('role', 'status');
  document.body.appendChild(t); setTimeout(() => t.remove(), 3200);
}
function encabezado({ titulo, sub = '', atras = null, ajustes = false, usuario = '' }) {
  const botonAjustes = usuario
    ? `<button class="usuario" id="ajustes" aria-label="Mis datos de ${esc(usuario)}">${ICONO_AJUSTES}<span>${esc(usuario)}</span></button>`
    : `<button class="icono" id="ajustes" aria-label="Mis datos">${ICONO_AJUSTES}</button>`;
  return `<header class="top"><div class="fila">
    ${atras ? `<button class="icono" id="atras" aria-label="Volver">${ICONO_ATRAS}</button>` : (ajustes ? botonAjustes : '<span></span>')}
    <div class="logo"><img src="logo-blanco.svg" alt="ACSA Mining"></div></div>
    <h1>${esc(titulo)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</header>`;
}
function confirmar(mensaje, { titulo = 'Advertencia', ok = 'Sí, continuar', cancelar = 'Cancelar' } = {}) {
  return new Promise(res => {
    const f = document.createElement('div'); f.className = 'modal-fondo';
    f.innerHTML = `<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="m-t" aria-describedby="m-d"><h3 id="m-t">${esc(titulo)}</h3><p id="m-d">${esc(mensaje)}</p>
      <div class="grid2">${cancelar ? `<button class="btn sec chico" data-r="0">${esc(cancelar)}</button>` : ''}<button class="btn chico" data-r="1" ${cancelar ? '' : 'style="grid-column:1 / -1"'}>${esc(ok)}</button></div></div>`;
    document.body.appendChild(f);
    f.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => { f.remove(); res(b.dataset.r === '1'); }));
    f.querySelector('[data-r="1"]').focus();
  });
}
const avisoModal = (mensaje, titulo = 'Aviso') => confirmar(mensaje, { titulo, ok: 'Entendido', cancelar: null });
function conectar(sel, ev, fn) { const el = $(sel); if (el) el.addEventListener(ev, fn); }

// Comprime una imagen a JPEG (máx. 1600 px) para que los PDF no pesen tanto.
async function comprimirImagen(file, max = 1600, calidad = 0.75) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(res, 'image/jpeg', calidad));
}
async function prepararArchivo(file) {
  const esPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
  if (esPdf) {
    const bytes = await file.arrayBuffer();
    let paginas = 1, copias = false;
    try {
      const d = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
      paginas = d.getPageCount(); copias = sonCopias(d);
    } catch (e) { /* se informa al generar */ }
    return { tipo: 'pdf', blob: new Blob([bytes], { type: 'application/pdf' }), nombre: file.name || 'comprobante.pdf', paginas, copias };
  }
  return { tipo: 'img', blob: await comprimirImagen(file), nombre: file.name || 'foto.jpg', paginas: 1 };
}

// Detecta facturas con original, duplicado y triplicado: páginas del mismo tamaño y contenido casi idéntico.
function sonCopias(d) {
  const ps = d.getPages(); if (ps.length < 2 || ps.length > 4) return false;
  const largo = p => { const c = p.node.Contents(); if (!c) return 0; const arr = c instanceof PDFLib.PDFArray ? c.asArray() : [c]; let n = 0; for (const r of arr) { const st = d.context.lookup(r); n += st && st.contents ? st.contents.length : 0; } return n; };
  const l0 = largo(ps[0]), s0 = ps[0].getSize(); if (!l0) return false;
  return ps.slice(1).every(p => { const sz = p.getSize(); return Math.abs(largo(p) - l0) / l0 < 0.03 && Math.abs(sz.width - s0.width) < 1 && Math.abs(sz.height - s0.height) < 1; });
}

// ---------- Estado ----------
let CONFIG = null;
let vista = { nombre: 'inicio' };

function ir(nombre, datos = {}) { vista = { nombre, ...datos }; window.scrollTo(0, 0); pintar(); }

async function pintar() {
  const f = { inicio: vInicio, datos: vDatos, nueva: vNueva, rendicion: vRendicion, gasto: vGasto, cerrar: vCerrar, listo: vListo }[vista.nombre];
  await f();
}

// ---------- Mis datos ----------
async function vDatos() {
  const c = CONFIG || {};
  const primera = !CONFIG;
  $('#app').innerHTML = encabezado({ titulo: 'Mis datos', sub: primera ? 'Se cargan una sola vez' : 'Podés cambiarlos cuando quieras', atras: !primera }) + `
  <main>
    <div class="nota"><span class="req">*</span> Obligatorio</div>
    <section><h2>Responsable</h2>
      <label class="campo"><span>Nombre y apellido <span class="req">*</span></span><input id="d-nombre" value="${esc(c.nombre || '')}" autocomplete="name"></label>
      <label class="campo"><span>Últimos 4 números de tu tarjeta <span class="req">*</span></span><input id="d-tarjeta" inputmode="numeric" maxlength="4" value="${esc(c.tarjeta || '')}" style="width:120px;letter-spacing:.15em"></label>
    </section>
    <section><h2>Firma <span class="req">*</span></h2>
      <div class="nota">Guardá en el celular la imagen de tu firma (PNG o JPG) y elegila acá.</div>
      <div class="firma" id="d-firma-prev">${c.firma ? '<img id="d-firma-img" alt="Firma">' : 'Vista previa de la firma'}</div>
      <label class="btn sec chico" style="cursor:pointer">Elegir archivo de la firma<input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" id="d-firma-arch" class="oculto"></label>
    </section>
    ${primera ? `<section><h2>¿Ya usabas la app en otro celular?</h2>
      <div class="nota">Si tenés una copia de seguridad, recuperala acá y no hace falta cargar nada más.</div>
      <label class="btn sec chico" style="cursor:pointer">Recuperar copia de seguridad<input type="file" accept=".json,application/json" id="d-import" class="oculto"></label>
    </section>` : `<section><h2>Copia de seguridad</h2>
      <div class="nota">Tus rendiciones quedan solo en este celular. Si lo perdés o lo cambiás, se pierden.</div>
      <ol class="pasos">
        <li><b>Crear copia</b> guarda todo (datos, firma, rendiciones y comprobantes) en un archivo. No hace falta abrirlo.</li>
        <li>Guardá ese archivo fuera del celular: en OneDrive o mandátelo por correo.</li>
        <li>En un celular nuevo, instalá la app y tocá <b>Recuperar copia</b> con ese archivo.</li>
      </ol>
      <div class="grid2">
        <button class="btn sec chico" id="d-export">Crear copia</button>
        <label class="btn sec chico" style="cursor:pointer">Recuperar copia<input type="file" accept=".json,application/json" id="d-import" class="oculto"></label>
      </div>
    </section>`}
    <div class="err" id="d-err"></div>
    <button class="btn" id="d-guardar">Guardar</button>
  </main>`;
  let firma = c.firma || null;
  if (firma) $('#d-firma-img').src = URL.createObjectURL(firma);
  conectar('#d-tarjeta', 'input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
  const tomarFirma = async e => {
    const f = e.target.files[0]; if (!f) return;
    firma = await comprimirImagen(f, 900, 0.85);
    $('#d-firma-prev').innerHTML = '<img alt="Firma">'; $('#d-firma-prev img').src = URL.createObjectURL(firma);
  };
  conectar('#d-firma-arch', 'change', tomarFirma);
  conectar('#atras', 'click', () => ir('inicio'));
  conectar('#d-export', 'click', exportar);
  conectar('#d-import', 'change', importar);
  conectar('#d-guardar', 'click', async () => {
    // Saludo y correos ya no se cargan acá (van en la pantalla del correo), pero se conservan.
    const n = { ...c, nombre: $('#d-nombre').value.trim(), tarjeta: $('#d-tarjeta').value.trim(), firma };
    const faltan = [];
    if (!n.nombre) faltan.push('nombre'); if (!/^\d{4}$/.test(n.tarjeta)) faltan.push('4 números de la tarjeta');
    if (!n.firma) faltan.push('firma');
    if (faltan.length) { $('#d-err').textContent = 'Falta: ' + faltan.join(', ') + '.'; return; }
    await kvSet('config', n); CONFIG = n; aviso('Datos guardados'); ir('inicio');
  });
}

// ---------- Inicio: mis rendiciones ----------
async function vInicio() {
  if (!CONFIG) return ir('datos');
  const rs = (await todos('rendiciones')).sort((a, b) => (b.creada || 0) - (a.creada || 0));
  const gs = await todos('gastos');
  const bandeja = (await kvGet('bandeja')) || [];
  $('#app').innerHTML = encabezado({ titulo: 'Mis rendiciones', ajustes: true, usuario: CONFIG.nombre }) + `
  <main>
    ${bandeja.length ? `<div class="aviso">Recibiste ${bandeja.length} archivo(s) compartido(s). Abrí una rendición para cargarlos como gasto.</div>` : ''}
    <a class="btn" href="#" id="i-nueva">+ Nueva rendición</a>
    ${rs.length ? `<ul class="lista">${rs.map(r => {
      const g = gs.filter(x => x.rendicion === r.id);
      const tot = g.reduce((a, x) => a + x.importe, 0);
      return `<li><button data-r="${r.id}"><div class="txt"><b>${esc(r.destino)}</b><span>Vence ${fCorta(r.vencimiento)} · ${g.length} gastos${r.enviada ? ' · enviada' : ''}</span></div><div class="imp">$ ${pesos(tot)}</div></button></li>`;
    }).join('')}</ul>` : '<div class="vacio">Todavía no tenés rendiciones.</div>'}
  </main>`;
  conectar('#ajustes', 'click', () => ir('datos'));
  conectar('#i-nueva', 'click', e => { e.preventDefault(); ir('nueva'); });
  document.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => ir('rendicion', { rid: b.dataset.r, pago: 'Tarjeta' })));
}

// ---------- Nueva rendición ----------
async function vNueva() {
  $('#app').innerHTML = encabezado({ titulo: 'Nueva rendición', sub: CONFIG.nombre, atras: true }) + `
  <main>
    <div class="nota"><span class="req">*</span> Obligatorio</div>
    <label class="campo"><span>Destino <span class="req">*</span></span><textarea id="n-dest" rows="3" placeholder="Ej.: Visitas comerciales a Alumbrera y Mansfield"></textarea></label>
    <label class="campo"><span>Vencimiento de la tarjeta <span class="req">*</span></span><input id="n-vto" type="date"></label>
    <button class="btn" id="n-crear" disabled>Crear rendición</button>
    <div class="nota" id="n-falta" style="text-align:center">Completá el destino y el vencimiento para seguir.</div>
  </main>`;
  const val = () => { const ok = $('#n-dest').value.trim() && $('#n-vto').value; $('#n-crear').disabled = !ok; $('#n-falta').classList.toggle('oculto', !!ok); };
  conectar('#n-dest', 'input', val); conectar('#n-vto', 'input', val); conectar('#n-vto', 'change', val);
  conectar('#atras', 'click', () => ir('inicio'));
  conectar('#n-crear', 'click', async () => {
    const r = { id: id(), destino: $('#n-dest').value.trim(), vencimiento: $('#n-vto').value, creada: Date.now() };
    await guardar('rendiciones', r); await kvSet('ultima', r.id); ir('rendicion', { rid: r.id, pago: 'Tarjeta' });
  });
}

// ---------- Rendición ----------
function ordenar(lista) {
  return lista.slice().sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.creado - b.creado));
}
async function vRendicion() {
  const r = await uno('rendiciones', vista.rid);
  if (!r) return ir('inicio');
  await kvSet('ultima', r.id);
  const gs = (await todos('gastos')).filter(g => g.rendicion === r.id);
  const t = ordenar(gs.filter(g => g.pago === 'Tarjeta')), e = ordenar(gs.filter(g => g.pago === 'Efectivo'));
  const sum = l => l.reduce((a, x) => a + x.importe, 0);
  const pago = vista.pago || 'Tarjeta';
  const lista = pago === 'Tarjeta' ? t : e;
  const bandeja = (await kvGet('bandeja')) || [];
  const sinComp = l => l.filter(g => !g.archivo).length;
  $('#app').innerHTML = encabezado({ titulo: r.destino, sub: 'Vence la tarjeta: ' + fCorta(r.vencimiento), atras: true }) + `
  <main>
    ${bandeja.length ? `<button class="btn sec" id="r-bandeja">Cargar ${bandeja.length} archivo(s) compartido(s)</button>` : ''}
    <div class="grid2">
      <button class="tarjeta resumen ${pago === 'Tarjeta' ? 'si' : ''}" data-p="Tarjeta"><span class="nota" style="font-weight:600;color:var(--sub)">Tarjeta</span>${montoGrande(sum(t))}<span class="nota">${t.length} gastos${sinComp(t) ? ` · ${sinComp(t)} sin comprobante` : ''}</span></button>
      <button class="tarjeta resumen ${pago === 'Efectivo' ? 'si' : ''}" data-p="Efectivo"><span class="nota" style="font-weight:600;color:var(--sub)">Efectivo</span>${montoGrande(sum(e))}<span class="nota">${e.length} gastos</span></button>
    </div>
    <section><h2>Gastos ${pago === 'Tarjeta' ? 'con tarjeta' : 'en efectivo'}, en orden cronológico</h2>
      ${lista.length ? `<ul class="lista">${lista.map((g, i) => `<li><button data-g="${g.id}"><div class="num">${i + 1}</div><div class="txt"><b>${esc(g.concepto)}</b><span>${fCorta(g.fecha)} · ${g.archivo ? (g.archivo.tipo === 'pdf' ? `PDF${g.archivo.paginas > 1 ? `, ${g.archivo.paginas} págs.` : ''}` : 'foto') : 'sin comprobante'}</span></div><div class="imp">$ ${pesos(g.importe)}</div></button></li>`).join('')}</ul>` : '<div class="vacio">Todavía no hay gastos.</div>'}
    </section>
    <button class="btn" id="r-agregar">+ Agregar gasto</button>
    <button class="btn sec" id="r-cerrar" ${gs.length ? '' : 'disabled'}>Cerrar rendición</button>
    <button class="btn peligro chico" id="r-borrar">Borrar esta rendición</button>
  </main>`;
  conectar('#atras', 'click', () => ir('inicio'));
  document.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => ir('rendicion', { rid: r.id, pago: b.dataset.p })));
  document.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => ir('gasto', { rid: r.id, gid: b.dataset.g })));
  conectar('#r-agregar', 'click', () => ir('gasto', { rid: r.id, pagoInicial: pago }));
  conectar('#r-bandeja', 'click', async () => {
    const b = (await kvGet('bandeja')) || []; const f = b.shift(); await kvSet('bandeja', b);
    ir('gasto', { rid: r.id, compartido: f });
  });
  conectar('#r-cerrar', 'click', () => ir('cerrar', { rid: r.id }));
  conectar('#r-borrar', 'click', async () => {
    if (!await confirmar('¿Borrar esta rendición y todos sus gastos? No se puede deshacer.', { ok: 'Borrar' })) return;
    for (const g of gs) await borrar('gastos', g.id);
    await borrar('rendiciones', r.id); aviso('Rendición borrada'); ir('inicio');
  });
}

// ---------- Cargar / editar gasto ----------
async function vGasto() {
  const editando = vista.gid ? await uno('gastos', vista.gid) : null;
  const g = editando || { id: id(), rendicion: vista.rid, tipo: '', personas: 1, concepto: '', importe: null, fecha: hoy(), pago: vista.pagoInicial || 'Tarjeta', nota: '', archivo: null, todasPaginas: true, creado: Date.now() };
  const st = { noches: null, ...g, conceptoManual: !!editando, mas: false };
  if (vista.compartido) { st.archivo = await prepararArchivo(new File([vista.compartido.blob], vista.compartido.nombre, { type: vista.compartido.tipo })); st.todasPaginas = !st.archivo.copias; }
  const r = await uno('rendiciones', vista.rid);

  // Devuelve partes del concepto: las confirmadas en negro y las sugeridas (no elegidas) en gris.
  const partesConcepto = () => {
    if (!st.tipo) return [];
    const p = st.personas + (st.personas === 1 ? ' persona' : ' personas');
    if (st.tipo === 'Hotel') {
      const n = st.noches || 1;
      return [[`Hotel, ${p}, `, false], [n + (n === 1 ? ' noche' : ' noches'), !st.noches]];
    }
    if (COMIDAS.includes(st.tipo)) return [[`${st.tipo} ${p}`, false]];
    return [[st.tipo, false]];
  };
  const armarConcepto = () => partesConcepto().map(x => x[0]).join('');

  const pintarForm = () => {
    const lista = st.mas ? TIPOS_TOP.concat(TIPOS_RESTO) : (st.tipo && !TIPOS_TOP.includes(st.tipo) ? TIPOS_TOP.concat([st.tipo]) : TIPOS_TOP);
    $('#app').innerHTML = encabezado({ titulo: editando ? 'Editar gasto' : 'Nuevo gasto', sub: r ? r.destino : '', atras: true }) + `
    <main>
      <section><h2>1 · Comprobante</h2>
        <div class="preview" id="g-prev">${st.archivo ? (st.archivo.tipo === 'pdf' ? `PDF cargado: ${esc(st.archivo.nombre)}<br>${st.archivo.paginas} página(s)` : '<img alt="Foto del comprobante">') : (st.sinComprobante || (editando && !st.archivo) ? 'Sin comprobante' : 'Todavía no cargaste el comprobante')}</div>
        ${st.archivo && st.archivo.tipo === 'pdf' && st.archivo.paginas > 1 ? `<div class="nota">${st.archivo.copias ? `Las ${st.archivo.paginas} páginas parecen copias (original, duplicado…): se incluye solo la primera.` : `Se incluyen las ${st.archivo.paginas} páginas.`} <button class="enlace" id="g-pg">${st.todasPaginas ? 'Incluir solo la primera' : 'Incluir todas'}</button></div>` : ''}
        <div class="grid3">
          <label class="op" style="display:flex;align-items:center;justify-content:center;text-align:center;cursor:pointer">Sacar foto<input type="file" accept="image/*" capture="environment" id="g-cam" class="oculto"></label>
          <label class="op" style="display:flex;align-items:center;justify-content:center;text-align:center;cursor:pointer">PDF o captura<input type="file" accept="image/*,application/pdf,.pdf" id="g-arch" class="oculto"></label>
          <button class="op" id="g-sin">Sin comprobante</button>
        </div>
      </section>
      <section><h2>2 · Tipo de gasto</h2>
        <div class="chips">${lista.map(t => `<button class="chip ${st.tipo === t ? 'si' : ''}" data-t="${esc(t)}">${esc(t)}</button>`).join('')}<button class="chip mas" id="g-mas" aria-expanded="${st.mas}">${st.mas ? 'Menos' : 'Más…'}</button></div>
      </section>
      <section><h2>3 · Datos</h2>
        <div style="display:flex;flex-direction:column;gap:6px"><span style="font-size:14px;font-weight:600;color:var(--sub)">Personas</span>
          <div class="grid4">${[1, 2, 3, 4].map(n => `<button class="op ${st.personas === n ? 'si' : ''}" data-n="${n}" aria-pressed="${st.personas === n}">${n}</button>`).join('')}</div></div>
        ${st.tipo === 'Hotel' ? `<div style="display:flex;flex-direction:column;gap:6px"><span style="font-size:14px;font-weight:600;color:var(--sub)">Noches</span>
          <div class="grid4">${[1, 2, 3, 4].map(n => `<button class="op ${st.noches === n ? 'si' : ''}" data-no="${n}" aria-pressed="${st.noches === n}">${n}</button>`).join('')}</div></div>` : ''}
        ${st.conceptoManual
          ? `<label class="campo">Concepto<input id="g-conc" value="${esc(st.concepto)}"></label>`
          : `<div style="display:flex;flex-direction:column;gap:6px"><span style="font-size:14px;font-weight:600;color:var(--sub)">Concepto</span>
             <div class="concepto">${partesConcepto().length ? partesConcepto().map(([t, sug]) => `<span class="${sug ? 'sug' : ''}">${esc(t)}</span>`).join('') : '<span class="sug">Elegí el tipo de gasto</span>'}
             <button class="enlace" id="g-editar">Editar</button></div>
             ${partesConcepto().some(x => x[1]) ? '<div class="nota">En gris, lo que la app supone y todavía no confirmaste.</div>' : ''}</div>`}
        <label class="campo"><span>Importe ($) <span class="req">*</span></span><input id="g-imp" class="monto" inputmode="decimal" value="${st.importe != null ? pesos(st.importe) : ''}" placeholder="0,00"></label>
        <label class="campo"><span>Fecha de pago <span class="req">*</span></span><input id="g-fecha" type="date" value="${st.fecha}"></label>
        <div style="display:flex;flex-direction:column;gap:6px"><span style="font-size:14px;font-weight:600;color:var(--sub)">Forma de pago</span>
          <div class="segm"><button data-pago="Tarjeta" class="${st.pago === 'Tarjeta' ? 'si' : ''}">Tarjeta</button><button data-pago="Efectivo" class="${st.pago === 'Efectivo' ? 'si' : ''}">Efectivo</button></div></div>
        <label class="campo">Nota (opcional)<input id="g-nota" value="${esc(st.nota)}" placeholder="Ej.: recargo tarjeta 10%"></label>
      </section>
      <div class="err" id="g-err"></div>
      <button class="btn" id="g-guardar">Guardar gasto</button>
      ${editando ? '<button class="btn peligro chico" id="g-borrar">Eliminar gasto</button>' : ''}
      <div class="nota" style="text-align:center">Funciona sin señal. Los datos quedan en tu celular.</div>
    </main>`;
    if (st.archivo && st.archivo.tipo === 'img') $('#g-prev img').src = URL.createObjectURL(st.archivo.blob);
    const leer = () => { if ($('#g-conc')) st.concepto = $('#g-conc').value; st.nota = $('#g-nota').value; st.fecha = $('#g-fecha').value; const c = centavos($('#g-imp').value); st.importe = c; };
    const tomar = async e => { const f = e.target.files[0]; if (!f) return; leer(); st.archivo = await prepararArchivo(f); st.sinComprobante = false; st.todasPaginas = !st.archivo.copias; pintarForm(); };
    conectar('#g-cam', 'change', tomar); conectar('#g-arch', 'change', tomar);
    conectar('#g-sin', 'click', () => { leer(); st.archivo = null; st.sinComprobante = true; pintarForm(); });
    conectar('#g-pg', 'click', () => { leer(); st.todasPaginas = !st.todasPaginas; pintarForm(); });
    document.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => { leer(); st.tipo = b.dataset.t; st.mas = false; if (!st.conceptoManual) st.concepto = armarConcepto(); pintarForm(); }));
    conectar('#g-mas', 'click', () => { leer(); st.mas = !st.mas; pintarForm(); });
    document.querySelectorAll('[data-n]').forEach(b => b.addEventListener('click', () => { leer(); st.personas = +b.dataset.n; if (!st.conceptoManual) st.concepto = armarConcepto(); pintarForm(); }));
    document.querySelectorAll('[data-pago]').forEach(b => b.addEventListener('click', () => { leer(); st.pago = b.dataset.pago; pintarForm(); }));
    conectar('#g-conc', 'input', () => { st.conceptoManual = true; });
    conectar('#g-editar', 'click', () => { leer(); st.concepto = armarConcepto(); st.conceptoManual = true; pintarForm(); setTimeout(() => $('#g-conc') && $('#g-conc').focus(), 50); });
    document.querySelectorAll('[data-no]').forEach(b => b.addEventListener('click', () => { leer(); st.noches = +b.dataset.no; pintarForm(); }));
    conectar('#g-imp', 'input', e => { e.target.value = e.target.value.replace(/[^0-9,.]/g, ''); });
    conectar('#g-imp', 'blur', e => { const c = centavos(e.target.value); if (c != null) e.target.value = pesos(c); });
    conectar('#atras', 'click', () => ir('rendicion', { rid: vista.rid, pago: st.pago }));
    conectar('#g-borrar', 'click', async () => { if (!await confirmar('¿Eliminar este gasto?', { ok: 'Eliminar' })) return; await borrar('gastos', st.id); aviso('Gasto eliminado'); ir('rendicion', { rid: vista.rid, pago: st.pago }); });
    conectar('#g-guardar', 'click', async () => {
      leer();
      const faltan = [];
      if (!st.tipo && !(st.conceptoManual && st.concepto.trim())) faltan.push('tipo de gasto');
      if (!st.importe || st.importe <= 0) faltan.push('importe');
      if (!st.fecha) faltan.push('fecha de pago');
      if (!st.archivo && !st.sinComprobante && !editando) faltan.push('comprobante (o marcá "Sin comprobante")');
      if (faltan.length) { $('#g-err').textContent = 'Falta: ' + faltan.join(', ') + '.'; return; }
      const final = { id: st.id, rendicion: st.rendicion, tipo: st.tipo, personas: st.personas, noches: st.noches, concepto: (st.conceptoManual ? st.concepto : armarConcepto()).trim(), importe: st.importe, fecha: st.fecha, pago: st.pago, nota: st.nota.trim(), archivo: st.archivo, todasPaginas: st.todasPaginas, creado: st.creado };
      await guardar('gastos', final); aviso('Gasto guardado'); ir('rendicion', { rid: vista.rid, pago: st.pago });
    });
  };
  pintarForm();
}

// ---------- Cerrar rendición y generar PDF ----------
async function vCerrar() {
  const r = await uno('rendiciones', vista.rid);
  const gs = (await todos('gastos')).filter(g => g.rendicion === r.id);
  const t = ordenar(gs.filter(g => g.pago === 'Tarjeta')), e = ordenar(gs.filter(g => g.pago === 'Efectivo'));
  const sum = l => l.reduce((a, x) => a + x.importe, 0);
  $('#app').innerHTML = encabezado({ titulo: 'Cerrar rendición', sub: r.destino, atras: true }) + `
  <main>
    <div class="aviso">En esta versión los importes son los que cargaste. La comparación automática con el resumen de la tarjeta llega en la próxima versión: antes de seguir, revisá que coincidan con el resumen.</div>
    <label class="campo"><span>Vencimiento de la tarjeta <span class="req">*</span></span><input id="c-vto" type="date" value="${r.vencimiento || ''}"></label>
    <div class="grid2">
      <div class="tarjeta"><div class="nota" style="font-weight:600">Tarjeta · ${t.length} gastos</div>${montoGrande(sum(t))}</div>
      <div class="tarjeta"><div class="nota" style="font-weight:600">Efectivo · ${e.length} gastos</div>${montoGrande(sum(e))}</div>
    </div>
    <div class="err" id="c-err"></div>
    <button class="btn" id="c-generar">Preparar el correo</button>
    <div class="nota" style="text-align:center">Arma los PDF de la planilla y de los comprobantes y te lleva al correo.</div>
  </main>`;
  conectar('#atras', 'click', () => ir('rendicion', { rid: r.id }));
  conectar('#c-generar', 'click', async () => {
    const vto = $('#c-vto').value;
    if (!vto) { $('#c-err').textContent = 'Completá el vencimiento de la tarjeta.'; return; }
    r.vencimiento = vto; await guardar('rendiciones', r);
    const b = $('#c-generar'); b.disabled = true; b.textContent = 'Armando los PDF…';
    try {
      const archivos = [];
      for (const [pago, lista] of [['TARJETA', t], ['EFECTIVO', e]]) {
        if (!lista.length) continue;
        archivos.push({ etiqueta: `Planilla ${pago === 'TARJETA' ? 'tarjeta' : 'efectivo'}`, nombre: `${pago} - Planilla - ${limpiarNombre(r.destino)}.pdf`, blob: await pdfPlanilla(r, lista) });
        const conArchivo = lista.some(g => g.archivo);
        if (conArchivo) archivos.push({ etiqueta: `Comprobantes ${pago === 'TARJETA' ? 'tarjeta' : 'efectivo'}`, nombre: `${pago} - Comprobantes - ${limpiarNombre(r.destino)}.pdf`, blob: await pdfComprobantes(lista) });
      }
      ir('listo', { rid: r.id, archivos, totT: sum(t), totE: sum(e) });
    } catch (err) {
      console.error(err); $('#c-err').textContent = 'No se pudieron armar los PDF: ' + err.message; b.disabled = false; b.textContent = 'Preparar el correo';
    }
  });
}
const limpiarNombre = s => s.replace(/[\\/:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

// Íconos de la pantalla de envío.
const ICONO_PDF = '<svg width="30" height="36" viewBox="0 0 30 36" aria-hidden="true"><path d="M3 1h17l8 8v24a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z" fill="#fff" stroke="#9AA1AC" stroke-width="1.5"/><path d="M20 1v6a2 2 0 0 0 2 2h6" fill="none" stroke="#9AA1AC" stroke-width="1.5"/><rect x="0" y="18" width="23" height="11" rx="2" fill="#DF5929"/><text x="11.5" y="26.3" text-anchor="middle" font-family="system-ui,sans-serif" font-size="8" font-weight="700" fill="#fff">PDF</text></svg>';
const ICONO_CERRAR = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const peso = b => b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' MB';
const correoValido = m => /^\S+@\S+\.\S+$/.test(m);

async function vListo() {
  const r = await uno('rendiciones', vista.rid);
  const a = vista.archivos;
  // Lo que se edita queda en la vista, para no perderlo si la pantalla se vuelve a pintar.
  if (vista.texto == null) {
    vista.texto = 'Estimados,\n\n' + (vista.totT
      ? `Envío rendición correspondiente al resumen con vencimiento ${fCorta(r.vencimiento)}, por un total de $ ${pesos(vista.totT)}.` + (vista.totE ? `\nGastos en efectivo: $ ${pesos(vista.totE)}.` : '')
      : `Envío rendición de gastos en efectivo por un total de $ ${pesos(vista.totE)}.`) + `\n\nSaludos,\n${CONFIG.nombre}`;
  }
  if (vista.asunto == null) vista.asunto = `Rendición de gastos - ${r.destino}`;
  if (!vista.para) { vista.para = (CONFIG.correos || (CONFIG.correo ? [CONFIG.correo] : [])).slice(); if (!vista.para.length) vista.para.push(''); }
  const para = vista.para;
  const adjuntos = a.map(f => new File([f.blob], f.nombre, { type: 'application/pdf' }));
  let compartir = false;
  try { compartir = !!(navigator.canShare && navigator.canShare({ files: adjuntos })); } catch (e) { compartir = false; }
  $('#app').innerHTML = encabezado({ titulo: 'Enviar rendición', sub: r.destino, atras: true }) + `
  <main>
    <section><h2>Revisá y mandá el correo</h2>
      <div class="compose">
        <div class="c-fila"><span class="c-et">Para</span><div class="c-val"><div id="l-mails" class="c-mails"></div><button class="c-mas" id="l-mas-mail">+ Agregar otro correo</button></div></div>
        <div class="c-adjuntos"><span class="c-et">Adjuntos (${a.length})</span>
          ${a.map((f, i) => `<button class="adj" data-ver="${i}">${ICONO_PDF}<span class="adj-txt"><b>${esc(f.nombre)}</b><span>${peso(f.blob.size)} · Tocá para ver</span></span></button>`).join('')}
        </div>
        <div class="c-fila"><span class="c-et">Asunto</span><input id="l-asunto" class="c-in" value="${esc(vista.asunto)}" aria-label="Asunto"></div>
        <textarea id="l-texto" class="c-texto" aria-label="Texto del correo">${esc(vista.texto)}</textarea>
      </div>
      <div class="nota">Podés cambiar cualquier parte del texto. Los correos de "Para" quedan guardados para la próxima rendición.</div>
      <div class="err" id="l-err"></div>
      <button class="btn" id="l-enviar">Enviar</button>
      <div class="nota">${compartir
        ? 'Se abre el menú Compartir del celular: elegí Outlook. Los PDF van adjuntos. Los correos de "Para" quedan copiados: en Outlook, mantené apretado el campo Para y tocá Pegar.'
        : 'Este celular no permite compartir archivos desde la app: los PDF se guardan en Descargas y se abre el correo armado. Adjuntalos a mano.'}</div>
    </section>
    <section><h2>Después de enviar</h2>
      <button class="btn sec chico" id="l-enviada">Marcar como enviada y borrar las fotos</button>
      <div class="nota">Borra las fotos y PDF de los comprobantes de esta rendición. Quedan los datos de cada gasto.</div>
    </section>
  </main>`;
  conectar('#atras', 'click', () => ir('rendicion', { rid: r.id }));
  document.querySelectorAll('[data-ver]').forEach(b => b.addEventListener('click', () => verPdf(a[+b.dataset.ver])));
  const validos = () => para.map(m => m.trim()).filter(Boolean);
  const pintarMails = () => {
    $('#l-mails').innerHTML = para.map((m, i) => `<div class="c-mail"><input type="email" inputmode="email" class="c-in" data-mail="${i}" value="${esc(m)}" placeholder="nombre@empresa.com" aria-label="Correo ${i + 1}">${para.length > 1 ? `<button class="c-quitar" data-quitar="${i}" aria-label="Quitar correo ${i + 1}">${ICONO_CERRAR}</button>` : ''}</div>`).join('');
    document.querySelectorAll('[data-mail]').forEach(el => el.addEventListener('input', () => { para[+el.dataset.mail] = el.value.trim(); }));
    document.querySelectorAll('[data-quitar]').forEach(b => b.addEventListener('click', () => { para.splice(+b.dataset.quitar, 1); pintarMails(); }));
  };
  pintarMails();
  conectar('#l-mas-mail', 'click', () => { para.push(''); pintarMails(); const l = document.querySelectorAll('[data-mail]'); l[l.length - 1].focus(); });
  conectar('#l-asunto', 'input', e => { vista.asunto = e.target.value; });
  conectar('#l-texto', 'input', e => { vista.texto = e.target.value; });
  conectar('#l-enviar', 'click', async () => {
    const lista = validos();
    if (!lista.length || !lista.every(correoValido)) { $('#l-err').textContent = 'Revisá los correos de "Para": falta alguno o no es válido.'; return; }
    $('#l-err').textContent = '';
    CONFIG = { ...CONFIG, correos: lista }; kvSet('config', CONFIG);
    if (compartir) {
      // Todo se llama en el mismo toque: los celulares solo permiten compartir como respuesta directa al usuario.
      try { if (navigator.clipboard) navigator.clipboard.writeText(lista.join('; ')).catch(() => { }); } catch (e) { }
      try { await navigator.share({ files: adjuntos, title: vista.asunto, text: vista.texto }); }
      catch (err) { if (err.name !== 'AbortError') $('#l-err').textContent = 'No se pudo compartir: ' + err.message; }
    } else {
      a.forEach(descargar);
      location.href = `mailto:${lista.join(',')}?subject=${encodeURIComponent(vista.asunto)}&body=${encodeURIComponent(vista.texto)}`;
    }
  });
  conectar('#l-enviada', 'click', async () => {
    if (!await confirmar('Se van a borrar las fotos y PDF de los comprobantes de esta rendición. Asegurate de haber enviado el correo.', { ok: 'Borrar fotos' })) return;
    const gs = (await todos('gastos')).filter(g => g.rendicion === r.id);
    for (const g of gs) { if (g.archivo) { g.archivo = null; g.archivoBorrado = true; await guardar('gastos', g); } }
    r.enviada = true; await guardar('rendiciones', r); aviso('Rendición marcada como enviada'); ir('inicio');
  });
}

// Visor de PDF dentro de la app (pdf.js). Dibuja cada página cuando se acerca a la pantalla.
async function verPdf(f) {
  const capa = document.createElement('div'); capa.className = 'visor';
  capa.setAttribute('role', 'dialog'); capa.setAttribute('aria-modal', 'true'); capa.setAttribute('aria-label', f.nombre);
  capa.innerHTML = `<div class="visor-barra"><button class="visor-cerrar" aria-label="Cerrar">${ICONO_CERRAR}</button><b>${esc(f.nombre)}</b></div><div class="visor-pags"><div class="visor-msg">Abriendo…</div></div>`;
  document.body.appendChild(capa); document.body.style.overflow = 'hidden';
  let abierto = true, obs = null;
  const cerrar = () => { if (!abierto) return; abierto = false; if (obs) obs.disconnect(); capa.remove(); document.body.style.overflow = ''; window.removeEventListener('popstate', cerrar); };
  // El botón "atrás" del celular cierra el visor en vez de salir de la app.
  history.pushState({ visor: 1 }, ''); window.addEventListener('popstate', cerrar);
  capa.querySelector('.visor-cerrar').addEventListener('click', () => history.back());
  capa.querySelector('.visor-cerrar').focus();
  const cont = capa.querySelector('.visor-pags');
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdfjs.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await f.blob.arrayBuffer()), isEvalSupported: false }).promise;
    if (!abierto) return;
    cont.innerHTML = '';
    const ancho = Math.min(cont.clientWidth - 24, 900), dpr = Math.min(window.devicePixelRatio || 1, 2);
    const dibujar = async hoja => {
      const pag = await pdf.getPage(+hoja.dataset.p);
      const vp = pag.getViewport({ scale: ancho / pag.getViewport({ scale: 1 }).width * dpr });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      await pag.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      hoja.appendChild(c);
    };
    obs = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { obs.unobserve(e.target); dibujar(e.target); } }), { root: cont, rootMargin: '800px 0px' });
    for (let i = 1; i <= pdf.numPages; i++) {
      const v = (await pdf.getPage(i)).getViewport({ scale: 1 });
      const hoja = document.createElement('div'); hoja.className = 'visor-hoja'; hoja.dataset.p = i;
      hoja.style.width = ancho + 'px'; hoja.style.aspectRatio = `${v.width} / ${v.height}`;
      cont.appendChild(hoja); obs.observe(hoja);
    }
    const pie = document.createElement('div'); pie.className = 'visor-msg'; pie.textContent = pdf.numPages === 1 ? '1 página' : `${pdf.numPages} páginas`; cont.appendChild(pie);
  } catch (err) { cont.innerHTML = `<div class="visor-msg">No se pudo abrir el PDF: ${esc(err.message)}</div>`; }
}
function descargar(f) {
  const url = URL.createObjectURL(f.blob);
  const a = document.createElement('a'); a.href = url; a.download = f.nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// ---------- PDF: planilla AF-RE-002 ----------
function seguro(font, s) {
  // Deja solo caracteres que la fuente puede dibujar.
  return Array.from(String(s ?? '')).map(ch => { try { font.encodeText(ch); return ch; } catch (e) { return '?'; } }).join('');
}
function recortar(font, s, size, ancho) {
  s = seguro(font, s);
  if (font.widthOfTextAtSize(s, size) <= ancho) return s;
  while (s.length && font.widthOfTextAtSize(s + '…', size) > ancho) s = s.slice(0, -1);
  return s + '…';
}
async function pdfPlanilla(r, lista) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold), fbi = await doc.embedFont(StandardFonts.HelveticaBoldOblique);
  const logo = await doc.embedPng(await (await fetch('logo-planilla.png')).arrayBuffer());
  const firma = CONFIG.firma ? await doc.embedJpg(await CONFIG.firma.arrayBuffer()) : null;
  const negro = rgb(0, 0, 0), gris = rgb(0.85, 0.85, 0.85);
  const W = 595.28, H = 841.89, X0 = 28, X1 = W - 28, AN = X1 - X0;
  // Anchos de columna proporcionales a la planilla original.
  const prop = [13.2, 8.55, 54.8, 8.9, 8.9, 8.9, 8.9, 15.3], tot = prop.reduce((a, b) => a + b, 0);
  const cw = prop.map(p => p / tot * AN); const cx = [X0]; cw.forEach(w => cx.push(cx[cx.length - 1] + w));
  const FILA = 13.5;
  const linea = (p, x1, y1, x2, y2, g = 0.6) => p.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: g, color: negro });
  const rect = (p, x, y, w, h, g = 0.6, fill) => p.drawRectangle({ x, y, width: w, height: h, borderColor: negro, borderWidth: g, color: fill });
  const txt = (p, s, x, y, size = 8, font = f) => p.drawText(seguro(font, s), { x, y, size, font, color: negro });
  const centro = (p, s, xa, xb, y, size = 8, font = f) => { s = seguro(font, s); p.drawText(s, { x: (xa + xb) / 2 - font.widthOfTextAtSize(s, size) / 2, y, size, font, color: negro }); };
  const der = (p, s, xb, y, size = 8, font = f) => { s = seguro(font, s); p.drawText(s, { x: xb - 3 - font.widthOfTextAtSize(s, size), y, size, font, color: negro }); };

  const cabecera = (p) => {
    let y = H - 40;
    rect(p, X0, y - 34, AN, 34, 1, rgb(0.85, 0.85, 0.85));
    const lw = 108, lh = lw * logo.height / logo.width;
    p.drawImage(logo, { x: X0 + 6, y: y - 17 - lh / 2, width: lw, height: lh });
    centro(p, 'RENDICIÓN DE GASTOS COMERCIAL', X0 + 120, X0 + 390, y - 21, 11, fb);
    txt(p, 'Cod: AF-RE-002 REV.00', X0 + 400, y - 14, 8.5); txt(p, 'Fecha: 22/01/2026', X0 + 400, y - 25, 8.5);
    y -= 34;
    rect(p, X0, y - 14, AN, 14); txt(p, 'RESPONSABLE:  ' + CONFIG.nombre, X0 + 2, y - 10, 7.5, fbi);
    linea(p, cx[6], y, cx[6], y - 14); linea(p, cx[7], y, cx[7], y - 14);
    centro(p, 'FECHA', cx[6], cx[7], y - 10, 7.5, fbi); centro(p, fPlanilla(hoy()), cx[7], X1, y - 10, 8, fb);
    y -= 14;
    rect(p, X0, y - 14, AN, 14); txt(p, 'DESTINO:', X0 + 2, y - 10, 7.5, fbi); txt(p, recortar(fbi, r.destino, 7.5, AN - (cx[1] - X0) - 6), cx[1] + 2, y - 10, 7.5, fbi);
    y -= 14;
    // Encabezado de la tabla
    rect(p, X0, y - 26, AN, 26, 0.6, gris);
    [1, 2, 3, 7].forEach(i => linea(p, cx[i], y, cx[i], y - 26));
    linea(p, cx[3], y - 13, cx[7], y - 13); [4, 5, 6].forEach(i => linea(p, cx[i], y - 13, cx[i], y - 26));
    centro(p, 'COMP.', cx[0], cx[1], y - 16, 6.5, fb); centro(p, 'FECHA', cx[1], cx[2], y - 16, 6.5, fb); centro(p, 'CONCEPTO', cx[2], cx[3], y - 16, 6.5, fb);
    centro(p, 'MONEDA EXTRANJERA', cx[3], cx[7], y - 9.5, 6.5, fb); centro(p, 'PESOS ARG.', cx[7], X1, y - 11, 6.5, fb);
    ['DOLARES', 'CHILENOS', 'SOLES', 'COTIZACION'].forEach((s, k) => centro(p, s, cx[3 + k], cx[4 + k], y - 22.5, 5.2, fb));
    return y - 26;
  };
  const filaVacia = (p, y) => { rect(p, X0, y - FILA, AN, FILA); for (let i = 1; i < 8; i++) linea(p, cx[i], y, cx[i], y - FILA); };

  const pie = 14 * 3 + 70; // total + CUIL + CBU + firmas
  let p = doc.addPage([W, H]); let y = cabecera(p);
  let total = 0;
  for (let i = 0; i < lista.length; i++) {
    const quedan = lista.length - i;
    if (y - FILA < 40 + (quedan === 1 ? pie : 0)) { p = doc.addPage([W, H]); y = cabecera(p); }
    const g = lista[i]; total += g.importe;
    filaVacia(p, y);
    centro(p, String(i + 1), cx[0], cx[1], y - 9.8, 7.5);
    centro(p, fCorta(g.fecha), cx[1], cx[2], y - 9.8, 7.5);
    txt(p, recortar(f, g.concepto + (g.nota ? ` (${g.nota})` : ''), 7.5, cw[2] - 5), cx[2] + 2.5, y - 9.8, 7.5);
    der(p, pesos(g.importe), X1, y - 9.8, 7.5);
    y -= FILA;
  }
  if (y - pie < 40) { p = doc.addPage([W, H]); y = cabecera(p); }
  // Total
  rect(p, X0, y - 14, AN, 14); for (let i = 1; i < 8; i++) linea(p, cx[i], y, cx[i], y - 14);
  centro(p, 'Total', cx[6], cx[7], y - 10, 7.5, fb); der(p, pesos(total), X1, y - 10, 7.5, fb); y -= 14;
  // CUIL / CBU (vacíos)
  for (const s of ['CUIL', 'CBU']) { rect(p, X0, y - 14, AN, 14); linea(p, cx[1], y, cx[1], y - 14); linea(p, cx[2], y, cx[2], y - 14); linea(p, cx[7], y, cx[7], y - 14); centro(p, s, cx[0], cx[1], y - 10, 7); y -= 14; }
  // Firmas
  rect(p, X0, y - 14, AN, 14); linea(p, cx[3], y, cx[3], y - 70); linea(p, cx[5], y, cx[5], y - 70);
  centro(p, 'FIRMA DEL RESPONSABLE', X0, cx[3], y - 10, 7.5, fbi); centro(p, 'CONTROL', cx[3], cx[5], y - 10, 7.5, fb); centro(p, 'AUTORIZO', cx[5], X1, y - 10, 7.5, fbi);
  rect(p, X0, y - 70, AN, 56, 1);
  if (firma) { const fh = 48, fw = Math.min(fh * firma.width / firma.height, cx[3] - X0 - 20); const fh2 = fw * firma.height / firma.width; p.drawImage(firma, { x: (X0 + cx[3]) / 2 - fw / 2, y: y - 14 - 4 - fh2, width: fw, height: fh2 }); }
  return new Blob([await doc.save()], { type: 'application/pdf' });
}

// ---------- PDF: comprobantes numerados ----------
async function pdfComprobantes(lista) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  const fb = await doc.embedFont(StandardFonts.HelveticaBold);
  const etiqueta = (p, s) => {
    const { width: W, height: H } = p.getSize(); const w = fb.widthOfTextAtSize(s, 11) + 20;
    p.drawRectangle({ x: W - w - 18, y: H - 34, width: w, height: 22, color: rgb(1, 0.97, 0.8), borderColor: rgb(0.6, 0.55, 0.4), borderWidth: 1 });
    p.drawText(s, { x: W - w - 8, y: H - 27, size: 11, font: fb, color: rgb(0, 0, 0) });
  };
  for (let i = 0; i < lista.length; i++) {
    const g = lista[i], n = i + 1;
    if (!g.archivo) continue;
    if (g.archivo.tipo === 'img') {
      const img = await doc.embedJpg(await g.archivo.blob.arrayBuffer());
      const W = 595.28, H = 841.89, m = 36, k = Math.min((W - 2 * m) / img.width, (H - 2 * m - 30) / img.height);
      const p = doc.addPage([W, H]);
      p.drawImage(img, { x: (W - img.width * k) / 2, y: (H - 30 - img.height * k) / 2, width: img.width * k, height: img.height * k });
      etiqueta(p, `Comp. ${n}`);
    } else {
      const bytes = await g.archivo.blob.arrayBuffer();
      let src = null;
      try { src = await PDFDocument.load(bytes); } catch (e) { src = null; } // protegido: se dibuja como imagen
      if (src) {
        const idx = g.todasPaginas ? src.getPageIndices() : [0];
        const paginas = await doc.copyPages(src, idx);
        paginas.forEach((p, k) => { doc.addPage(p); etiqueta(p, `Comp. ${n}` + (paginas.length > 1 ? `  (${k + 1}/${paginas.length})` : '')); });
      } else {
        const imgs = await pdfAImagenes(bytes, g.todasPaginas);
        for (let k = 0; k < imgs.length; k++) {
          const img = await doc.embedJpg(await imgs[k].arrayBuffer());
          const W = 595.28, H = 841.89, m = 24, z = Math.min((W - 2 * m) / img.width, (H - 2 * m - 30) / img.height);
          const p = doc.addPage([W, H]);
          p.drawImage(img, { x: (W - img.width * z) / 2, y: (H - 30 - img.height * z) / 2, width: img.width * z, height: img.height * z });
          etiqueta(p, `Comp. ${n}` + (imgs.length > 1 ? `  (${k + 1}/${imgs.length})` : ''));
        }
      }
    }
  }
  return new Blob([await doc.save()], { type: 'application/pdf' });
}


// Dibuja las páginas de un PDF protegido como imágenes (pdf.js sabe abrirlos).
async function pdfAImagenes(bytes, todas) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdfjs.worker.min.js';
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
  const total = todas ? pdf.numPages : 1, salida = [];
  for (let i = 1; i <= total; i++) {
    const pag = await pdf.getPage(i); const vp = pag.getViewport({ scale: 2 });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await pag.render({ canvasContext: g, viewport: vp }).promise;
    salida.push(await new Promise(res => c.toBlob(res, 'image/jpeg', 0.85)));
  }
  return salida;
}

// ---------- Respaldo ----------
const aBase64 = blob => new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
const deBase64 = async url => (await fetch(url)).blob();
async function exportar() {
  const gs = await todos('gastos');
  const copia = {
    app: 'rendicion', version: 1, fecha: new Date().toISOString(),
    config: CONFIG ? { ...CONFIG, firma: CONFIG.firma ? await aBase64(CONFIG.firma) : null } : null,
    rendiciones: await todos('rendiciones'),
    gastos: await Promise.all(gs.map(async g => ({ ...g, archivo: g.archivo ? { ...g.archivo, blob: await aBase64(g.archivo.blob) } : null })))
  };
  descargar({ nombre: `Rendicion - copia de seguridad - ${hoy()}.json`, blob: new Blob([JSON.stringify(copia)], { type: 'application/json' }) });
  await kvSet('ultimoRespaldo', Date.now());
  await avisoModal('Se creó el archivo "Rendicion - copia de seguridad". No hace falta abrirlo: guardalo en OneDrive o mandátelo por correo. Solo lo vas a usar si cambiás o perdés el celular.', 'Copia creada');
}
async function importar(e) {
  const f = e.target.files[0]; if (!f) return;
  try {
    const c = JSON.parse(await f.text());
    if (c.app !== 'rendicion') throw new Error('el archivo no es una copia de seguridad de esta app.');
    if (!await confirmar('Se van a agregar a este celular las rendiciones de la copia. Tus datos (nombre, tarjeta y firma) se reemplazan por los de la copia.', { ok: 'Recuperar' })) return;
    if (c.config) { c.config.firma = c.config.firma ? await deBase64(c.config.firma) : null; await kvSet('config', c.config); CONFIG = c.config; }
    for (const r of c.rendiciones || []) await guardar('rendiciones', r);
    for (const g of c.gastos || []) { if (g.archivo) g.archivo.blob = await deBase64(g.archivo.blob); await guardar('gastos', g); }
    aviso('Copia recuperada'); ir('inicio');
  } catch (err) { await avisoModal('No se pudo recuperar la copia: ' + err.message); }
}

// ---------- Arranque ----------
(async function iniciar() {
  DB = await abrirDB();
  CONFIG = (await kvGet('config')) || null;
  if (navigator.storage && navigator.storage.persist) { try { await navigator.storage.persist(); } catch (e) { } }
  if ('serviceWorker' in navigator) {
    try { await navigator.serviceWorker.register('sw.js'); } catch (e) { console.warn(e); }
    // Al llegar una versión nueva, recarga una vez para usarla.
    let recargada = false;
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!recargada) { recargada = true; location.reload(); } });
  }
  const params = new URLSearchParams(location.search);
  if (params.get('compartido')) {
    history.replaceState(null, '', location.pathname);
    const ultima = await kvGet('ultima');
    if (ultima && CONFIG && await uno('rendiciones', ultima)) {
      const b = (await kvGet('bandeja')) || []; const f = b.shift(); await kvSet('bandeja', b);
      if (f) return ir('gasto', { rid: ultima, compartido: f });
    }
  }
  // Recordatorio de respaldo si hay gastos y pasaron más de 14 días.
  const ult = await kvGet('ultimoRespaldo'); const hay = (await todos('gastos')).length;
  if (hay && (!ult || Date.now() - ult > 14 * 864e5)) setTimeout(() => aviso('Hace tiempo que no creás una copia de seguridad (en Mis datos).'), 800);
  $('#app').innerHTML = `<div class="portada"><img src="logo-color.svg" alt="ACSA Mining"><p>Aplicación para rendición de gastos de ACSA Mining</p></div>`;
  setTimeout(() => ir(CONFIG ? 'inicio' : 'datos'), 3000);
})();
