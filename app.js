/* Rendición de gastos — prototipo v20
   Todo funciona en el celular: datos en IndexedDB, PDF con pdf-lib, sin servidores. */
'use strict';

// ---------- Constantes ----------
const VERSION_APP = '20.c';
const GENERADO = `Generado con la aplicación de rendición de gastos de ACSA Mining, V${VERSION_APP}`; // se muestra en la portada y debajo del logo; cambiarla junto con VERSION de sw.js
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
    <div class="logo"><img src="logo-blanco.svg" alt="ACSA Mining"><span class="ver">v${VERSION_APP}</span></div></div>
    <h1>${esc(titulo)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</header>`;
}
function confirmar(mensaje, { titulo = 'Advertencia', ok = 'Sí, continuar', cancelar = 'Cancelar' } = {}) {
  return new Promise(res => {
    const f = document.createElement('div'); f.className = 'modal-fondo';
    f.innerHTML = `<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="m-t" aria-describedby="m-d"><h3 id="m-t">${esc(titulo)}</h3><p id="m-d">${esc(mensaje)}</p>
      <div class="grid2">${cancelar ? `<button class="btn sec chico" data-r="0">${esc(cancelar)}</button>` : ''}<button class="btn chico" data-r="1" ${cancelar ? '' : 'style="grid-column:1 / -1"'}>${esc(ok)}</button></div></div>`;
    document.body.appendChild(f);
    let si = false;
    abrirCapa(() => { f.remove(); res(si); });
    f.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => { si = b.dataset.r === '1'; cerrarCapa(); }));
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
// Huella (SHA-256) de un archivo: igual huella = mismo archivo.
async function huellaDe(blob) {
  try { const h = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }
  catch (e) { return null; }
}
async function prepararArchivo(file) {
  const a = await prepararArchivoSinHuella(file);
  a.huella = await huellaDe(file); // del archivo tal como llegó, antes de achicar la foto
  return a;
}
async function prepararArchivoSinHuella(file) {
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

// ---------- Calendario propio: la semana empieza el domingo ----------
// El calendario del celular sigue la configuración del teléfono; este es igual en todos.
const DIAS_CORTOS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const ICONO_CAL = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
const fLarga = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
function campoFecha(idCampo, valor) {
  return `<input type="hidden" id="${idCampo}" value="${esc(valor || '')}"><button type="button" class="fecha-btn" data-fecha="${idCampo}"><span>${valor ? fLarga(valor) : 'Elegir fecha'}</span>${ICONO_CAL}</button>`;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-fecha]'); if (b) { e.preventDefault(); abrirCalendario(b.dataset.fecha); } });
function abrirCalendario(idCampo) {
  const campo = document.getElementById(idCampo); if (!campo) return;
  const elegida = campo.value || '';
  let [a, m] = (elegida || hoy()).split('-').map(Number);
  const f = document.createElement('div'); f.className = 'modal-fondo';
  document.body.appendChild(f);
  abrirCapa(() => f.remove()); // Atrás cierra el calendario
  const elegir = iso => {
    campo.value = iso;
    const t = document.querySelector(`[data-fecha="${idCampo}"] span`); if (t) t.textContent = fLarga(iso);
    campo.dispatchEvent(new Event('input', { bubbles: true })); campo.dispatchEvent(new Event('change', { bubbles: true }));
    cerrarCapa();
  };
  const pintarCal = () => {
    const vacias = new Date(a, m - 1, 1).getDay(); // 0 = domingo
    const dias = new Date(a, m, 0).getDate(), h = hoy();
    const celdas = Array.from({ length: vacias }, () => '<span></span>');
    for (let d = 1; d <= dias; d++) {
      const iso = `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      celdas.push(`<button type="button" class="dia${iso === elegida ? ' si' : ''}${iso === h ? ' hoy' : ''}" data-dia="${iso}" aria-label="${d} de ${MESES[m - 1]} de ${a}"${iso === elegida ? ' aria-pressed="true"' : ''}>${d}</button>`);
    }
    f.innerHTML = `<div class="modal cal" role="dialog" aria-modal="true" aria-label="Elegir fecha">
      <div class="cal-top"><button type="button" class="cal-nav" data-mov="-1" aria-label="Mes anterior">‹</button><b>${MESES[m - 1]} ${a}</b><button type="button" class="cal-nav" data-mov="1" aria-label="Mes siguiente">›</button></div>
      <div class="cal-grid">${DIAS_CORTOS.map(d => `<span class="cal-dsem">${d}</span>`).join('')}${celdas.join('')}</div>
      <div class="grid2"><button type="button" class="btn sec chico" data-cal="cancelar">Cancelar</button><button type="button" class="btn sec chico" data-cal="hoy">Hoy</button></div></div>`;
    f.querySelectorAll('[data-mov]').forEach(b => b.addEventListener('click', () => { m += +b.dataset.mov; if (m < 1) { m = 12; a--; } if (m > 12) { m = 1; a++; } pintarCal(); }));
    f.querySelectorAll('[data-dia]').forEach(b => b.addEventListener('click', () => elegir(b.dataset.dia)));
    f.querySelector('[data-cal="hoy"]').addEventListener('click', () => elegir(hoy()));
    f.querySelector('[data-cal="cancelar"]').addEventListener('click', () => cerrarCapa());
  };
  pintarCal();
  f.addEventListener('click', e => { if (e.target === f) cerrarCapa(); });
}

// ---------- Estado y navegación ----------
let CONFIG = null;
let vista = { nombre: 'inicio' };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// Cada pantalla es una entrada del historial del navegador, así el botón Atrás del celular vuelve a la anterior.
// En el historial van solo datos simples; los archivos (extra) quedan en memoria.
const SESION = id();      // distingue entradas de esta apertura de las de una apertura anterior
const pila = [];          // nombre de la pantalla en cada nivel, para volver varios pasos
let capa = null;          // cierra el visor o aviso abierto
let alVolver = null;      // cambios para la pantalla a la que se vuelve
const estado = (n, datos, d) => ({ n, d, datos, s: SESION });
const nivel = () => (history.state && history.state.s === SESION ? history.state.d : -1);
let actualizacionLista = false; // hay una versión nueva esperando: se aplica al volver a Inicio
function mostrar(nombre, datos = {}, extra = {}) {
  if (actualizacionLista && nombre === 'inicio' && !capa) { actualizacionLista = false; location.reload(); return; }
  vista = { nombre, ...datos, ...extra }; window.scrollTo(0, 0); pintar();
}
// Abre una pantalla encima de la actual.
function ir(nombre, datos = {}, extra = {}) {
  const d = nivel() + 1; history.pushState(estado(nombre, datos, d), '');
  pila[d] = nombre; pila.length = d + 1; mostrar(nombre, datos, extra);
}
// Reemplaza la pantalla actual (no suma un paso para Atrás).
function cambiar(nombre, datos = {}, extra = {}) {
  const d = Math.max(nivel(), 0); history.replaceState(estado(nombre, datos, d), '');
  pila[d] = nombre; pila.length = d + 1; mostrar(nombre, datos, extra);
}
// Vuelve a la pantalla anterior, igual que el botón Atrás.
function volver(cambios = null) { alVolver = cambios; history.back(); }
// Vuelve hasta la última pantalla con ese nombre (por ejemplo, Mis rendiciones).
function volverA(nombre) {
  const d = nivel();
  for (let i = d - 1; i >= 0; i--) if (pila[i] === nombre) { history.go(i - d); return; }
  cambiar(nombre);
}
window.addEventListener('popstate', e => {
  if (capa) { const c = capa; capa = null; c(); return; }
  const st = e.state;
  if (!st || st.s !== SESION) { history.back(); return; } // entradas viejas: se saltean
  let datos = st.datos || {};
  if (alVolver) { datos = { ...datos, ...alVolver }; alVolver = null; history.replaceState(estado(st.n, datos, st.d), ''); }
  pila[st.d] = st.n; pila.length = st.d + 1;
  mostrar(st.n, datos);
});
// Visor y avisos: ocupan un paso del historial para que Atrás los cierre.
function abrirCapa(cerrar) { capa = cerrar; history.pushState({ ...history.state, capa: 1 }, ''); }
function cerrarCapa() { if (capa) history.back(); }

async function pintar() {
  const f = { inicio: vInicio, datos: vDatos, nueva: vNueva, editar: vNueva, instalar: vInstalar, resumen: vResumen, elegir: vElegir, asignar: vAsignar, rendicion: vRendicion, gasto: vGasto, cerrar: vCerrar, listo: vListo }[vista.nombre];
  await f();
}

// ---------- Recordatorio del resumen (día 5 de cada mes) ----------
// Sin un servidor, la app no puede mandar notificaciones con el celular cerrado. Por eso arma un evento que se repite el día 5
// en Google Calendar, que avisa aunque la app esté cerrada. Además, desde el día 5, Inicio muestra un aviso hasta que cargues el resumen del mes.
function enlaceRecordatorio() {
  const d = new Date(); let a = d.getFullYear(), m = d.getMonth() + 1;
  if (d.getDate() >= 5) { m++; if (m > 12) { m = 1; a++; } }
  const f = `${a}${String(m).padStart(2, '0')}05`;
  const q = new URLSearchParams({
    action: 'TEMPLATE', text: 'Pedir el resumen de la tarjeta a Administración',
    details: 'Recordatorio de Viajes ACSA: ya puede estar listo el resumen de la tarjeta. Pedíselo a Administración y cargalo en la app.',
    dates: `${f}T090000/${f}T091500`, ctz: 'America/Argentina/Buenos_Aires', recur: 'RRULE:FREQ=MONTHLY;BYMONTHDAY=5' });
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}

// ---------- Mis datos ----------
async function vDatos() {
  const c = CONFIG || {};
  const primera = !CONFIG;
  const conRecordatorio = await kvGet('recordatorio');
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
    ${primera ? '' : `<section><h2>Recordatorio del resumen</h2>
      <div class="nota">El día 5 de cada mes, el celular te avisa que pidas el resumen de la tarjeta a Administración, aunque la app esté cerrada. Se abre Google Calendar con el evento armado: solo tocá Guardar.</div>
      ${conRecordatorio ? '<div class="ok">✓ Ya lo agregaste. Si lo borraste del calendario, podés agregarlo de nuevo.</div>' : ''}
      <a class="btn sec chico" id="d-recordar" href="${esc(enlaceRecordatorio())}" target="_blank" rel="noopener" style="text-decoration:none">Agregar a Google Calendar</a>
    </section>`}
    <div class="err" id="d-err"></div>
    <button class="btn" id="d-guardar">Guardar</button>
  </main>`;
  conectar('#d-recordar', 'click', () => { kvSet('recordatorio', hoy()); });
  let firma = c.firma || null;
  if (firma) $('#d-firma-img').src = URL.createObjectURL(firma);
  conectar('#d-tarjeta', 'input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
  const tomarFirma = async e => {
    const f = e.target.files[0]; if (!f) return;
    firma = await comprimirImagen(f, 900, 0.85);
    $('#d-firma-prev').innerHTML = '<img alt="Firma">'; $('#d-firma-prev img').src = URL.createObjectURL(firma);
  };
  conectar('#d-firma-arch', 'change', tomarFirma);
  conectar('#atras', 'click', () => volver());
  conectar('#d-guardar', 'click', async () => {
    // Conserva datos de versiones anteriores (saludo, correos) aunque ya no se usen.
    const n = { ...c, nombre: $('#d-nombre').value.trim(), tarjeta: $('#d-tarjeta').value.trim(), firma };
    const faltan = [];
    if (!n.nombre) faltan.push('nombre'); if (!/^\d{4}$/.test(n.tarjeta)) faltan.push('4 números de la tarjeta');
    if (!n.firma) faltan.push('firma');
    if (faltan.length) { $('#d-err').textContent = 'Falta: ' + faltan.join(', ') + '.'; return; }
    await kvSet('config', n); aviso('Datos guardados'); if (primera) { CONFIG = n; cambiar('inicio'); } else { CONFIG = n; volver(); }
  });
}

// ---------- Inicio: gastos sin rendir y rendiciones ----------
function itemGasto(g, i = null) {
  const comp = g.archivo ? (g.archivo.tipo === 'pdf' ? `PDF${g.archivo.paginas > 1 ? `, ${g.archivo.paginas} págs.` : ''}` : 'foto') : 'sin comprobante';
  const pago = g.rendicion ? '' : ` · ${g.pago === 'Efectivo' ? 'efectivo' : 'tarjeta'}`;
  return `<li><button data-g="${g.id}">${i != null ? `<div class="num">${i + 1}</div>` : ''}<div class="txt"><b class="${g.revisar ? 'sug' : ''}">${esc(g.concepto || 'Gasto')}</b><span>${fCorta(g.fecha)} · ${comp}${pago}</span>${g.revisar || g.dudoso ? '<span class="revisar">Para revisar</span>' : ''}</div><div class="imp">$ ${pesos(g.importe)}</div></button></li>`;
}
async function vInicio() {
  if (!CONFIG) return cambiar('datos');
  const rs = (await todos('rendiciones')).sort((a, b) => (b.vencimiento || '').localeCompare(a.vencimiento || '') || (b.creada || 0) - (a.creada || 0));
  const gs = await todos('gastos');
  const sinRendir = ordenar(gs.filter(g => !g.rendicion));
  const bandeja = (await kvGet('bandeja')) || [];
  // Desde el día 5, si todavía no cargaste el resumen que vence este mes.
  const mes = hoy().slice(0, 7), avisoResumen = +hoy().slice(8, 10) >= 5 && !rs.some(r => r.deResumen && (r.vencimiento || '').slice(0, 7) === mes) && (await kvGet('avisoResumen')) !== mes;
  const conRecordatorio = await kvGet('recordatorio');
  $('#app').innerHTML = encabezado({ titulo: 'Mis rendiciones', ajustes: true, usuario: CONFIG.nombre }) + `
  <main>
    ${avisoResumen ? `<div class="aviso" style="display:flex;flex-direction:column;gap:10px">Ya puede estar listo el resumen de la tarjeta de este mes: pedíselo a Administración.
      <button class="btn sec chico" id="i-pedido">Ya lo pedí</button>
      ${conRecordatorio ? '' : `<a class="enlace" id="i-recordar" href="${esc(enlaceRecordatorio())}" target="_blank" rel="noopener" style="align-self:flex-start">Avisarme el día 5 de cada mes con Google Calendar</a>`}</div>` : ''}
    ${bandeja.length ? `<button class="btn sec" id="i-bandeja">${bandeja.length === 1 ? 'Cargar el archivo compartido' : `Cargar ${bandeja.length} archivos compartidos`}</button>` : ''}
    <div class="grid2">
      <button class="btn" id="i-gasto">+ Cargar gasto</button>
      <label class="btn sec" style="cursor:pointer">Cargar resumen<input type="file" accept="application/pdf,.pdf" id="i-resumen" class="oculto"></label>
    </div>
    <section><h2 class="h2-inicio">Rendiciones</h2>
      ${rs.length ? `<ul class="lista">${rs.map(r => {
        const g = gs.filter(x => x.rendicion === r.id);
        const tot = g.reduce((a, x) => a + x.importe, 0), rev = g.filter(x => x.revisar || x.dudoso).length;
        return `<li><button data-r="${r.id}"><div class="txt"><b>${esc(r.destino)}</b><span>Vence ${fCorta(r.vencimiento)} · ${g.length} gastos${r.enviada ? ' · enviada' : ''}</span>${rev ? `<span class="revisar">${rev} para revisar</span>` : ''}</div><div class="imp">$ ${pesos(tot)}</div></button></li>`;
      }).join('')}</ul>` : '<div class="vacio">Todavía no tenés rendiciones. Se crean al cargar el resumen de la tarjeta.</div>'}
      <button class="enlace" id="i-nueva" style="align-self:flex-start">Crear una rendición sin resumen</button>
    </section>
    <section class="abajo"><h2 class="h2-inicio">Gastos sin rendir${sinRendir.length ? ` (${sinRendir.length})` : ''}</h2>
      ${sinRendir.length ? `<ul class="lista">${sinRendir.map(g => itemGasto(g)).join('')}</ul>` : '<div class="vacio">No tenés gastos sin rendir.</div>'}
      <div class="nota">Los gastos con tarjeta esperan acá hasta que cargues el resumen. Los de efectivo pasan solos a la rendición del período.</div>
    </section>
  </main>`;
  // Las rendiciones arriba; los gastos sin rendir, más abajo, aprovechando el alto de la pantalla.
  const alto = $('header.top').offsetHeight; $('main').style.minHeight = `calc(100vh - ${alto}px)`;
  conectar('#ajustes', 'click', () => ir('datos'));
  conectar('#i-gasto', 'click', () => ir('gasto', { pagoInicial: 'Tarjeta' }));
  conectar('#i-resumen', 'change', cargarResumen);
  conectar('#i-nueva', 'click', () => ir('nueva'));
  conectar('#i-pedido', 'click', async () => { await kvSet('avisoResumen', mes); pintar(); });
  conectar('#i-recordar', 'click', () => { kvSet('recordatorio', hoy()); });
  conectar('#i-bandeja', 'click', () => ir('asignar'));
  document.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => ir('gasto', { gid: b.dataset.g })));
  document.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => ir('rendicion', { rid: b.dataset.r, pago: 'Tarjeta' })));
}

// ---------- Nueva rendición / editar rendición ----------
// Sugiere "Rendición <mes> <año>" con el mes anterior al vencimiento (el de los consumos del resumen).
function nombreSugerido(vto) {
  if (!vto) return '';
  const [a, m] = vto.split('-').map(Number);
  return `Rendición ${MESES[(m + 10) % 12]} ${m === 1 ? a - 1 : a}`;
}
async function vNueva() {
  const r = vista.nombre === 'editar' ? await uno('rendiciones', vista.rid) : null;
  if (vista.nombre === 'editar' && !r) return volverA('inicio');
  $('#app').innerHTML = encabezado({ titulo: r ? 'Editar rendición' : 'Nueva rendición', sub: CONFIG.nombre, atras: true }) + `
  <main>
    <div class="nota"><span class="req">*</span> Obligatorio</div>
    <label class="campo"><span>Vencimiento de la tarjeta <span class="req">*</span></span>${campoFecha('n-vto', r ? r.vencimiento : '')}</label>
    <label class="campo"><span>Nombre de la rendición <span class="req">*</span></span><input id="n-dest" value="${r ? esc(r.destino) : ''}" placeholder="Ej.: Rendición octubre 2026"></label>
    <div class="nota" id="n-sug">Va en "Destino" de la planilla y en el nombre de los PDF.</div>
    <button class="btn" id="n-crear" disabled>${r ? 'Guardar cambios' : 'Crear rendición'}</button>
    <div class="nota" id="n-falta" style="text-align:center">Completá el vencimiento y el nombre para seguir.</div>
  </main>`;
  // Mientras el nombre sea el sugerido y no lo hayas tocado, se muestra en gris y sigue al vencimiento.
  let sugerido = r ? null : '';
  const pintarSug = () => {
    const el = $('#n-dest'); const esSug = sugerido !== null && el.value === sugerido && sugerido !== '';
    el.classList.toggle('sugerido', esSug);
    $('#n-sug').textContent = esSug ? 'En gris, el nombre que sugiere la app según el vencimiento. Podés cambiarlo.' : 'Va en "Destino" de la planilla y en el nombre de los PDF.';
  };
  const val = () => { const ok = $('#n-dest').value.trim() && $('#n-vto').value; $('#n-crear').disabled = !ok; $('#n-falta').classList.toggle('oculto', !!ok); };
  const alCambiarVto = () => {
    if (sugerido !== null && $('#n-dest').value === sugerido) { sugerido = nombreSugerido($('#n-vto').value); $('#n-dest').value = sugerido; }
    pintarSug(); val();
  };
  conectar('#n-vto', 'input', alCambiarVto); conectar('#n-vto', 'change', alCambiarVto);
  conectar('#n-dest', 'input', () => { sugerido = null; pintarSug(); val(); });
  conectar('#atras', 'click', () => volver());
  val();
  conectar('#n-crear', 'click', async () => {
    const destino = $('#n-dest').value.trim(), vencimiento = $('#n-vto').value;
    if (r) { await guardar('rendiciones', { ...r, destino, vencimiento }); aviso('Cambios guardados'); return volver(); }
    const nueva = { id: id(), destino, vencimiento, creada: Date.now() };
    await guardar('rendiciones', nueva); await kvSet('ultima', nueva.id); cambiar('rendicion', { rid: nueva.id, pago: 'Tarjeta' });
  });
}

// ---------- Rendición ----------
// Orden cronológico; los consumos del resumen mantienen el orden del resumen.
function ordenar(lista) {
  const n = g => (g.resumen ? g.resumen.n : 1e9);
  return lista.slice().sort((a, b) => a.fecha.localeCompare(b.fecha) || n(a) - n(b) || (a.creado - b.creado));
}
function controlTotal(suma, total) {
  return suma === total
    ? `<div class="ok">✓ Los gastos con tarjeta suman $ ${pesos(suma)}, igual que el total de tu tarjeta en el resumen.</div>`
    : `<div class="aviso">Los gastos con tarjeta suman $ ${pesos(suma)} y el total de tu tarjeta en el resumen es $ ${pesos(total)}. Revisá la diferencia antes de enviar.</div>`;
}
// Saca de un gasto los datos del resumen y le devuelve fecha e importe propios (vuelve a Gastos sin rendir).
function aSinRendir(g, valores) { const { resumen, ticket, revisar, dudoso, ...resto } = g; return { ...resto, ...valores, rendicion: null }; }

async function vRendicion() {
  const r = await uno('rendiciones', vista.rid);
  if (!r) return volverA('inicio');
  await kvSet('ultima', r.id);
  const deRes = !!r.deResumen;
  const gs = (await todos('gastos')).filter(g => g.rendicion === r.id);
  const t = ordenar(gs.filter(g => g.pago === 'Tarjeta')), e = ordenar(gs.filter(g => g.pago === 'Efectivo'));
  const sum = l => l.reduce((a, x) => a + x.importe, 0);
  const pago = vista.pago || 'Tarjeta';
  const lista = pago === 'Tarjeta' ? t : e;
  const sinComp = l => l.filter(g => !g.archivo).length;
  const rev = gs.filter(g => g.revisar || g.dudoso).length;
  $('#app').innerHTML = encabezado({ titulo: r.destino, sub: `Vence ${fCorta(r.vencimiento)}${deRes ? ` · cierre ${fCorta(r.cierre)}` : ''}`, atras: true }) + `
  <main>
    ${deRes ? controlTotal(sum(t), r.totalResumen) : ''}
    ${rev ? `<div class="aviso">${rev === 1 ? 'Hay 1 gasto para revisar' : `Hay ${rev} gastos para revisar`}: en gris, lo que la app completó sola, y tickets que no coinciden exacto con el resumen. Tocá cada uno para confirmarlo.</div>` : ''}
    <div class="grid2">
      <button class="tarjeta resumen ${pago === 'Tarjeta' ? 'si' : ''}" data-p="Tarjeta"><span class="nota" style="font-weight:600;color:var(--sub)">Tarjeta</span>${montoGrande(sum(t))}<span class="nota">${t.length} gastos${sinComp(t) ? ` · ${sinComp(t)} sin comprobante` : ''}</span></button>
      <button class="tarjeta resumen ${pago === 'Efectivo' ? 'si' : ''}" data-p="Efectivo"><span class="nota" style="font-weight:600;color:var(--sub)">Efectivo</span>${montoGrande(sum(e))}<span class="nota">${e.length} gastos</span></button>
    </div>
    <section><h2>Gastos ${pago === 'Tarjeta' ? 'con tarjeta' : 'en efectivo'}, en orden cronológico</h2>
      ${lista.length ? `<ul class="lista">${lista.map((g, i) => itemGasto(g, i)).join('')}</ul>` : '<div class="vacio">Todavía no hay gastos.</div>'}
    </section>
    ${deRes && pago === 'Tarjeta'
      ? '<div class="nota">Los gastos con tarjeta salen del resumen. Tocá cada uno para agregar o cambiar el comprobante.</div>'
      : `<button class="btn" id="r-agregar">+ Agregar gasto${deRes ? ' en efectivo' : ''}</button>`}
    <button class="btn sec" id="r-cerrar" ${gs.length ? '' : 'disabled'}>Cerrar rendición</button>
    <button class="btn sec chico" id="r-editar">Editar nombre o vencimiento</button>
    <button class="btn peligro chico" id="r-borrar">Borrar esta rendición</button>
  </main>`;
  conectar('#atras', 'click', () => volver());
  conectar('#r-editar', 'click', () => ir('editar', { rid: r.id }));
  document.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => cambiar('rendicion', { rid: r.id, pago: b.dataset.p })));
  document.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => ir('gasto', { rid: r.id, gid: b.dataset.g })));
  conectar('#r-agregar', 'click', () => ir('gasto', { rid: r.id, pagoInicial: deRes ? 'Efectivo' : pago }));
  conectar('#r-cerrar', 'click', () => ir('cerrar', { rid: r.id }));
  conectar('#r-borrar', 'click', async () => {
    const msg = deRes
      ? '¿Borrar esta rendición? Los tickets y los gastos en efectivo vuelven a Gastos sin rendir, y podés cargar el resumen de nuevo.'
      : '¿Borrar esta rendición y todos sus gastos? No se puede deshacer.';
    if (!await confirmar(msg, { ok: 'Borrar' })) return;
    for (const g of gs) {
      if (!deRes) await borrar('gastos', g.id);
      else if (g.pago === 'Efectivo') await guardar('gastos', { ...g, rendicion: null });
      else if (g.ticket) await guardar('gastos', aSinRendir(g, g.ticket));
      else if (g.archivo) await guardar('gastos', aSinRendir(g, { fecha: g.fecha, importe: g.importe }));
      else await borrar('gastos', g.id);
    }
    await borrar('rendiciones', r.id); aviso('Rendición borrada'); volver();
  });
}

// ---------- Vista previa del comprobante ----------
// Para un PDF muestra la parte de arriba de la primera página; tocándola se abre entero.
const MINIATURAS = new WeakMap();
async function miniaturaPdf(blob, ancho = 700) {
  if (MINIATURAS.has(blob)) return MINIATURAS.get(blob);
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdfjs.worker.min.js';
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
  const pag = await pdf.getPage(1);
  const vp = pag.getViewport({ scale: ancho / pag.getViewport({ scale: 1 }).width });
  const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(Math.min(vp.height, vp.width * 0.6));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await pag.render({ canvasContext: g, viewport: vp }).promise;
  const url = c.toDataURL('image/jpeg', 0.85); MINIATURAS.set(blob, url); return url;
}
// La misma foto usa siempre la misma dirección: al redibujar el formulario no se recarga ni hace saltar la pantalla.
const URLS_FOTO = new WeakMap();
const urlFoto = blob => { if (!URLS_FOTO.has(blob)) URLS_FOTO.set(blob, URL.createObjectURL(blob)); return URLS_FOTO.get(blob); };
function vistaPrevia(archivo, textoVacio) {
  if (!archivo) return `<div class="preview" id="g-prev">${esc(textoVacio)}</div>`;
  if (archivo.tipo === 'img') return `<button class="preview foto" id="g-prev" aria-label="Ver la foto en pantalla completa"><img alt="Foto del comprobante" src="${urlFoto(archivo.blob)}"><span class="etq">Foto · tocá para ampliar</span></button>`;
  const mini = MINIATURAS.get(archivo.blob);
  return `<button class="preview pdf" id="g-prev" aria-label="Ver el PDF completo">${mini ? `<img class="mini" alt="Primera página del PDF" src="${mini}">` : '<span class="cargando">Armando la vista previa…</span>'}<span class="etq">PDF · ${archivo.paginas} ${archivo.paginas === 1 ? 'página' : 'páginas'} · tocá para verlo</span></button>`;
}
function mostrarPrevia(archivo) {
  const caja = $('#g-prev'); if (!caja || !archivo) return;
  if (archivo.tipo === 'img') return caja.addEventListener('click', () => verFoto({ nombre: archivo.nombre, blob: archivo.blob }));
  caja.addEventListener('click', () => verPdf({ nombre: archivo.nombre, blob: archivo.blob }));
  if (!caja.querySelector('.cargando')) return; // la miniatura ya estaba hecha
  miniaturaPdf(archivo.blob).then(url => {
    if (!caja.isConnected) return;
    const img = document.createElement('img'); img.className = 'mini'; img.alt = 'Primera página del PDF'; img.src = url;
    caja.querySelector('.cargando').replaceWith(img);
  }).catch(() => { const t = caja.querySelector('.cargando'); if (t) t.textContent = `PDF: ${archivo.nombre}`; });
}

// Tipos de archivo de cada botón del comprobante.
const ENTRADAS = { cam: 'accept="image/*" capture="environment"', img: 'accept="image/*"', pdf: 'accept="application/pdf,.pdf"' };
const TEXTO_REEMP = { cam: 'Sacar otra foto', img: 'Elegir otra imagen', pdf: 'Elegir otro PDF' };
function avisoReemplazo(tipo, tomar) {
  const f = document.createElement('div'); f.className = 'modal-fondo';
  f.innerHTML = `<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="mr-t">
    <h3 id="mr-t">Reemplazar comprobante</h3>
    <p>Este gasto ya tiene un comprobante. Si cargás otro, el actual se borra y no se puede recuperar. Si ya no tenés el original, no vas a poder volver a sacarle una foto.</p>
    <div class="grid2"><button class="btn sec chico" id="mr-no">Cancelar</button>
      <label class="btn chico" style="cursor:pointer">${TEXTO_REEMP[tipo]}<input type="file" ${ENTRADAS[tipo]} class="oculto" id="mr-arch"></label></div></div>`;
  document.body.appendChild(f);
  let elegido = null;
  abrirCapa(() => { f.remove(); if (elegido) tomar({ target: { files: [elegido] } }, tipo === 'cam'); });
  f.querySelector('#mr-no').addEventListener('click', () => cerrarCapa());
  f.querySelector('#mr-no').focus();
  f.querySelector('#mr-arch').addEventListener('change', e => { elegido = e.target.files[0] || null; cerrarCapa(); });
}

// ---------- Recortar la foto del ticket ----------
// Después de sacar la foto se marcan los 4 bordes del ticket y la app la endereza, como el modo escáner de la cámara.
// Las esquinas arrancan donde la app cree que está el ticket (papel claro sobre un fondo más oscuro); si no acierta, se mueven a mano.
// Devuelve { blob } (recortada o girada), { original: true } (usar la foto tal cual) o null (cancelada).
function esquinasCompletas(c) { return [{ x: 0, y: 0 }, { x: c.width, y: 0 }, { x: c.width, y: c.height }, { x: 0, y: c.height }]; }
// Ordena las esquinas: arriba a la izquierda, arriba a la derecha, abajo a la derecha, abajo a la izquierda.
function ordenarEsquinas(p) {
  const cx = p.reduce((a, q) => a + q.x, 0) / 4, cy = p.reduce((a, q) => a + q.y, 0) / 4;
  const o = [...p].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let i0 = 0; o.forEach((q, i) => { if (q.x + q.y < o[i0].x + o[i0].y) i0 = i; });
  return o.slice(i0).concat(o.slice(0, i0));
}
// Busca el papel: la zona clara más grande (umbral de Otsu sobre una copia chica de la foto).
function detectarTicket(src) {
  const k = 200 / Math.max(src.width, src.height), w = Math.max(8, Math.round(src.width * k)), h = Math.max(8, Math.round(src.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, n = w * h, gris = new Uint8Array(n), hist = new Array(256).fill(0);
  for (let i = 0; i < n; i++) { const v = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000 | 0; gris[i] = v; hist[v]++; }
  let suma = 0; for (let v = 0; v < 256; v++) suma += v * hist[v];
  let sB = 0, wB = 0, mejor = 0, umbral = 128;
  for (let v = 0; v < 256; v++) { wB += hist[v]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += v * hist[v]; const m = (sB / wB) - ((suma - sB) / wF), x = wB * wF * m * m; if (x > mejor) { mejor = x; umbral = v; } }
  const et = new Int32Array(n).fill(-1), cola = new Int32Array(n); let grande = null;
  for (let i0 = 0; i0 < n; i0++) {
    if (et[i0] !== -1 || gris[i0] <= umbral) continue;
    let ini = 0, fin = 0; cola[fin++] = i0; et[i0] = i0;
    const z = { n: 0, bordes: 0, tl: i0, br: i0, tr: i0, bl: i0 };
    while (ini < fin) {
      const i = cola[ini++], x = i % w, y = (i / w) | 0; z.n++;
      if (x === 0) z.bordes |= 1; if (x === w - 1) z.bordes |= 2; if (y === 0) z.bordes |= 4; if (y === h - 1) z.bordes |= 8;
      const px = j => [j % w, (j / w) | 0];
      const [tx, ty] = px(z.tl), [bx, by] = px(z.br), [rx, ry] = px(z.tr), [lx, ly] = px(z.bl);
      if (x + y < tx + ty) z.tl = i; if (x + y > bx + by) z.br = i; if (x - y > rx - ry) z.tr = i; if (x - y < lx - ly) z.bl = i;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && et[j] === -1 && gris[j] > umbral) { et[j] = i0; cola[fin++] = j; }
    }
    if (!grande || z.n > grande.n) grande = z;
  }
  // Muy chica o pegada a los 4 bordes (probablemente es el fondo o el ticket ocupa toda la foto): no hay recorte sugerido.
  if (!grande || grande.n < n * 0.06 || grande.bordes === 15) return null;
  const pts = [grande.tl, grande.tr, grande.br, grande.bl].map(i => ({ x: (i % w + 0.5) / k, y: (((i / w) | 0) + 0.5) / k }));
  const cx = pts.reduce((a, q) => a + q.x, 0) / 4, cy = pts.reduce((a, q) => a + q.y, 0) / 4;
  const area = Math.abs(pts.reduce((a, q, i) => { const r = pts[(i + 1) % 4]; return a + q.x * r.y - r.x * q.y; }, 0)) / 2;
  if (area < src.width * src.height * 0.05) return null;
  // Un poco hacia afuera, para no comerse el borde del papel.
  return pts.map(q => ({ x: Math.min(src.width, Math.max(0, cx + (q.x - cx) * 1.01)), y: Math.min(src.height, Math.max(0, cy + (q.y - cy) * 1.01)) }));
}
// Endereza el cuadrilátero marcado a un rectángulo (transformación de perspectiva).
function enderezar(src, esquinas, max = 1600) {
  const [a, b, c, d] = ordenarEsquinas(esquinas), dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const W = Math.max(dist(a, b), dist(d, c)), H = Math.max(dist(a, d), dist(b, c)), m = Math.min(1, max / Math.max(W, H));
  const w = Math.max(1, Math.round(W * m)), h = Math.max(1, Math.round(H * m));
  // Homografía del rectángulo de salida (w × h) a la foto.
  const de = [[0, 0], [w, 0], [w, h], [0, h]], a8 = [], b8 = [];
  [a, b, c, d].forEach((q, i) => { const [x, y] = de[i]; a8.push([x, y, 1, 0, 0, 0, -x * q.x, -y * q.x]); b8.push(q.x); a8.push([0, 0, 0, x, y, 1, -x * q.y, -y * q.y]); b8.push(q.y); });
  for (let i = 0; i < 8; i++) {
    let p = i; for (let r = i + 1; r < 8; r++) if (Math.abs(a8[r][i]) > Math.abs(a8[p][i])) p = r;
    [a8[i], a8[p]] = [a8[p], a8[i]]; [b8[i], b8[p]] = [b8[p], b8[i]];
    for (let r = 0; r < 8; r++) { if (r === i) continue; const f = a8[r][i] / a8[i][i]; for (let k = i; k < 8; k++) a8[r][k] -= f * a8[i][k]; b8[r] -= f * b8[i]; }
  }
  const H8 = b8.map((v, i) => v / a8[i][i]);
  const sw = src.width, sh = src.height, sd = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const og = out.getContext('2d'), img = og.createImageData(w, h), o = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x + 0.5, Y = y + 0.5, z = H8[6] * X + H8[7] * Y + 1;
    let u = (H8[0] * X + H8[1] * Y + H8[2]) / z - 0.5, v = (H8[3] * X + H8[4] * Y + H8[5]) / z - 0.5;
    u = Math.min(sw - 1, Math.max(0, u)); v = Math.min(sh - 1, Math.max(0, v));
    const x0 = u | 0, y0 = v | 0, x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1), fx = u - x0, fy = v - y0;
    const i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4, i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4, j = (y * w + x) * 4;
    for (let ch = 0; ch < 3; ch++) o[j + ch] = (sd[i00 + ch] * (1 - fx) + sd[i10 + ch] * fx) * (1 - fy) + (sd[i01 + ch] * (1 - fx) + sd[i11 + ch] * fx) * fy;
    o[j + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  return out;
}
async function recortarFoto(fuente) {
  const espera = mostrarEspera('Abriendo la foto…');
  let src;
  try {
    const bmp = await createImageBitmap(fuente), k = Math.min(1, 3000 / Math.max(bmp.width, bmp.height));
    src = document.createElement('canvas'); src.width = Math.round(bmp.width * k); src.height = Math.round(bmp.height * k);
    src.getContext('2d').drawImage(bmp, 0, 0, src.width, src.height); if (bmp.close) bmp.close();
  } catch (e) { espera(); return { original: true }; }
  let pts = detectarTicket(src) || esquinasCompletas(src), girada = false;
  espera();
  return new Promise(res => {
    let resultado = null;
    const f = document.createElement('div'); f.className = 'recorte'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true'); f.setAttribute('aria-label', 'Recortar la foto');
    f.innerHTML = `<div class="rc-top"><button class="enlace rc-cancelar" id="rc-cancelar">Cancelar</button><span>Mové las 4 esquinas a los bordes del ticket</span></div>
      <div class="rc-zona" id="rc-zona"><canvas id="rc-img"></canvas><svg id="rc-svg"></svg><canvas class="rc-lupa oculto" id="rc-lupa" width="240" height="240"></canvas></div>
      <div class="rc-bar"><button class="btn sec chico" id="rc-girar">Girar</button><button class="btn sec chico" id="rc-sin">Usar completa</button><button class="btn chico" id="rc-ok">Recortar</button></div>`;
    document.body.appendChild(f);
    const zona = f.querySelector('#rc-zona'), cv = f.querySelector('#rc-img'), svg = f.querySelector('#rc-svg'), lupa = f.querySelector('#rc-lupa');
    let s = 1, ox = 0, oy = 0, activo = null, ajuste = { x: 0, y: 0 };
    const PAD = 24, NS = 'http://www.w3.org/2000/svg';
    const ubicar = () => {
      const zr = zona.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      s = Math.min((zr.width - PAD * 2) / src.width, (zr.height - PAD * 2) / src.height);
      ox = (zr.width - src.width * s) / 2; oy = (zr.height - src.height * s) / 2;
      Object.assign(cv.style, { left: ox + 'px', top: oy + 'px', width: src.width * s + 'px', height: src.height * s + 'px' });
      cv.width = Math.round(src.width * s * dpr); cv.height = Math.round(src.height * s * dpr);
      const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, cv.width, cv.height);
      svg.setAttribute('viewBox', `0 0 ${zr.width} ${zr.height}`); marcar();
    };
    const enPantalla = q => ({ x: ox + q.x * s, y: oy + q.y * s });
    const marcar = () => {
      const p = ordenarEsquinas(pts).map(enPantalla), r = [enPantalla({ x: 0, y: 0 }), enPantalla({ x: src.width, y: src.height })];
      const poli = p.map((q, i) => `${i ? 'L' : 'M'}${q.x},${q.y}`).join('') + 'Z';
      svg.innerHTML = `<path d="M${r[0].x},${r[0].y}H${r[1].x}V${r[1].y}H${r[0].x}Z${poli}" fill="rgba(0,0,0,.5)" fill-rule="evenodd"/>
        <path d="${poli}" fill="none" stroke="#DF5929" stroke-width="2.5"/>
        ${pts.map(q => { const e = enPantalla(q); return `<circle cx="${e.x}" cy="${e.y}" r="12" fill="rgba(255,255,255,.9)" stroke="#DF5929" stroke-width="3"/>`; }).join('')}`;
    };
    const verLupa = q => {
      const e = enPantalla(q), zr = zona.getBoundingClientRect(), izq = !(e.x < 150 && e.y < 150);
      Object.assign(lupa.style, { left: izq ? '10px' : '', right: izq ? '' : '10px' }); lupa.classList.remove('oculto');
      const g = lupa.getContext('2d'), R = 60 / (s * 2.5);
      g.fillStyle = '#111'; g.fillRect(0, 0, 240, 240); g.imageSmoothingQuality = 'high';
      g.drawImage(src, q.x - R, q.y - R, R * 2, R * 2, 0, 0, 240, 240);
      g.strokeStyle = '#DF5929'; g.lineWidth = 3; g.beginPath(); g.moveTo(120, 90); g.lineTo(120, 150); g.moveTo(90, 120); g.lineTo(150, 120); g.stroke();
      void zr;
    };
    svg.addEventListener('pointerdown', e => {
      const zr = zona.getBoundingClientRect(), x = e.clientX - zr.left, y = e.clientY - zr.top;
      let i = -1, dm = 48; pts.forEach((q, j) => { const p = enPantalla(q), dd = Math.hypot(p.x - x, p.y - y); if (dd < dm) { dm = dd; i = j; } });
      if (i < 0) return;
      activo = i; const p = enPantalla(pts[i]); ajuste = { x: p.x - x, y: p.y - y };
      svg.setPointerCapture(e.pointerId); verLupa(pts[i]); e.preventDefault();
    });
    svg.addEventListener('pointermove', e => {
      if (activo == null) return;
      const zr = zona.getBoundingClientRect();
      pts[activo] = { x: Math.min(src.width, Math.max(0, (e.clientX - zr.left + ajuste.x - ox) / s)), y: Math.min(src.height, Math.max(0, (e.clientY - zr.top + ajuste.y - oy) / s)) };
      marcar(); verLupa(pts[activo]);
    });
    const soltar = () => { activo = null; lupa.classList.add('oculto'); };
    svg.addEventListener('pointerup', soltar); svg.addEventListener('pointercancel', soltar);
    window.addEventListener('resize', ubicar);
    abrirCapa(() => { window.removeEventListener('resize', ubicar); f.remove(); res(resultado); });
    f.querySelector('#rc-cancelar').addEventListener('click', () => cerrarCapa());
    f.querySelector('#rc-girar').addEventListener('click', () => {
      const r = document.createElement('canvas'); r.width = src.height; r.height = src.width;
      const g = r.getContext('2d'); g.translate(r.width, 0); g.rotate(Math.PI / 2); g.drawImage(src, 0, 0);
      pts = pts.map(q => ({ x: src.height - q.y, y: q.x })); src = r; girada = true; ubicar();
    });
    const entregar = async esquinas => {
      const listo = mostrarEspera('Recortando…'); await new Promise(r => setTimeout(r, 30));
      const c = enderezar(src, esquinas);
      resultado = { blob: await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8)) }; listo(); cerrarCapa();
    };
    f.querySelector('#rc-sin').addEventListener('click', () => { if (girada) return entregar(esquinasCompletas(src)); resultado = { original: true }; cerrarCapa(); });
    f.querySelector('#rc-ok').addEventListener('click', () => entregar(pts));
    ubicar();
  });
}

// ---------- Cargar / editar gasto ----------
async function vGasto() {
  const editando = vista.gid ? await uno('gastos', vista.gid) : null;
  if (vista.gid && !editando) return volver();
  const g = editando || { id: id(), rendicion: vista.rid || null, tipo: '', personas: 1, concepto: '', importe: null, fecha: '', pago: vista.pagoInicial || 'Tarjeta', nota: '', archivo: null, todasPaginas: true, creado: Date.now() };
  // Lo que la app completó sola (revisar) se puede rearmar al elegir el tipo; lo que escribiste vos, no.
  const st = { noches: null, ...g, conceptoManual: !!editando && !g.revisar, mas: false };
  // "Sin comprobante" no viene marcado: hay que elegirlo. Los gastos cargados a mano antes de la v15 sin comprobante ya lo habían elegido.
  st.sinComprobante = !!g.sinComprobante || (!!editando && !g.archivo && !g.resumen);
  // Gasto elegido de "Gastos sin rendir" para este consumo, todavía sin guardar.
  const elegido = vista.elegido && st.resumen ? await uno('gastos', vista.elegido) : null;
  if (elegido && !elegido.rendicion) {
    Object.assign(st, { tipo: elegido.tipo, personas: elegido.personas, noches: elegido.noches, concepto: elegido.concepto, nota: elegido.nota, archivo: elegido.archivo, todasPaginas: elegido.todasPaginas, ticket: { fecha: elegido.fecha, importe: elegido.importe }, sinComprobante: !elegido.archivo, conceptoManual: true, ticketElegido: elegido.id, revisar: false, dudoso: false });
  }
  if (vista.compartido) { st.archivo = await prepararArchivo(new File([vista.compartido.blob], vista.compartido.nombre, { type: vista.compartido.tipo })); st.todasPaginas = !st.archivo.copias; }
  const r = st.rendicion ? await uno('rendiciones', st.rendicion) : null;
  const linea = st.resumen || null; // consumo del resumen de la tarjeta: fecha e importe fijos
  const esPropina = linea && /PROPINA/i.test(linea.detalle);
  const enBolsa = linea ? (await todos('gastos')).filter(x => !x.rendicion && x.pago === 'Tarjeta').length : 0;
  if (editando) await kvSet('ultimoGasto', { gid: editando.id, t: Date.now() });
  // Por qué este gasto figura "para revisar" (según lo guardado).
  const problemas = [];
  if (editando && linea) {
    const tk = editando.ticket;
    if (editando.dudoso && tk) {
      if (tk.importe !== linea.importe) problemas.push(`El importe de tu ticket ($ ${pesos(tk.importe)}) no coincide con el del resumen ($ ${pesos(linea.importe)}).`);
      if (tk.fecha !== linea.fecha) problemas.push(`La fecha de tu ticket (${fCorta(tk.fecha)}) no coincide con la del resumen (${fCorta(linea.fecha)}).`);
    }
    if (editando.revisar) {
      if (esPropina) problemas.push(editando.tipo ? `Es una propina: la app la puso como ${editando.tipo.toLowerCase()}, igual que la comida del mismo comercio. Confirmalo.` : 'Es una propina y la app no encontró la comida del mismo comercio: elegí si fue almuerzo o cena.');
      else problemas.push(editando.tipo ? `La app eligió "${editando.tipo}" por el nombre del comercio (${linea.detalle}). Confirmalo o elegí otro tipo.` : `La app no reconoció el comercio (${linea.detalle}): elegí el tipo de gasto.`);
      if (!editando.archivo) problemas.push('No tiene comprobante: sacá una foto, adjuntá la imagen o el PDF, elegí uno de Gastos sin rendir, o dejalo sin comprobante.');
    }
  }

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
  if ((editando && !g.revisar) || st.ticketElegido) st.conceptoManual = !!(st.concepto || '').trim() && st.concepto.trim() !== armarConcepto();
  const notaPago = () => {
    if (linea) return '';
    if (st.pago === 'Efectivo') return 'Va sola a la rendición del período, según la fecha.';
    return r && !r.deResumen ? '' : 'Queda en Gastos sin rendir hasta que cargues el resumen de la tarjeta.';
  };

  const pintarForm = () => {
    const lista = st.mas ? TIPOS_TOP.concat(TIPOS_RESTO) : (st.tipo && !TIPOS_TOP.includes(st.tipo) ? TIPOS_TOP.concat([st.tipo]) : TIPOS_TOP);
    $('#app').innerHTML = encabezado({ titulo: !editando ? 'Nuevo gasto' : (linea ? 'Gasto del resumen' : 'Editar gasto'), sub: r ? r.destino : 'Gastos sin rendir', atras: true }) + `
    <main>
      ${linea ? `<div class="tarjeta" style="display:flex;flex-direction:column;gap:6px">
        <div class="nota" style="font-weight:600;color:var(--sub)">Del resumen de la tarjeta</div>
        <div class="fila-dato"><span>${fCorta(linea.fecha)} · ${esc(linea.detalle)}</span><b>$ ${pesos(linea.importe)}</b></div>
        ${st.ticketElegido ? `<div class="pendiente">Elegiste tu gasto del ${fCorta(st.ticket.fecha)} por $ ${pesos(st.ticket.importe)}. Se une al tocar <b>Guardar gasto</b>; si volvés atrás, no se une.</div>`
          : st.devolver ? `<div class="pendiente">Al tocar <b>Guardar gasto</b>, tu gasto del ${fCorta(st.devolver.fecha)} por $ ${pesos(st.devolver.importe)} vuelve a Gastos sin rendir. Si volvés atrás, sigue unido.</div>`
          : st.ticket ? `<div class="nota">Unido a tu gasto del ${fCorta(st.ticket.fecha)} por $ ${pesos(st.ticket.importe)}.</div>
        <button class="btn sec chico" id="g-separar">Desvincular: devolver a Gastos sin rendir</button>` : ''}
      </div>` : ''}
      ${problemas.length && !st.ticketElegido && !st.devolver ? `<div class="aviso caja-revisar"><b>Para revisar</b><ul>${problemas.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        ${editando.dudoso ? '<div>En la planilla van la fecha y el importe del resumen. Si cargaste mal tu ticket, corregilo en "3 · Datos". Si el ticket no es de este consumo, tocá "Desvincular".</div>' : ''}
        <div>Cuando esté bien, tocá <b>Guardar gasto</b> y deja de figurar para revisar.</div></div>` : ''}
      <section><h2>1 · Comprobante</h2>
        ${vistaPrevia(st.archivo, st.sinComprobante ? 'Sin comprobante' : 'Todavía no cargaste el comprobante')}
        ${st.archivo && st.archivo.tipo === 'img' ? '<div class="nota"><button class="enlace" id="g-rec">Recortar o girar la foto</button></div>' : ''}
        ${st.archivo && st.archivo.tipo === 'pdf' && st.archivo.paginas > 1 ? `<div class="nota">${st.archivo.copias ? `Las ${st.archivo.paginas} páginas parecen copias (original, duplicado…): se incluye solo la primera.` : `Se incluyen las ${st.archivo.paginas} páginas.`} <button class="enlace" id="g-pg">${st.todasPaginas ? 'Incluir solo la primera' : 'Incluir todas'}</button></div>` : ''}
        <div class="grid2">
          ${st.archivo
            ? '<button class="op" data-reemp="cam">Sacar foto</button><button class="op" data-reemp="img">Imagen o captura</button><button class="op" data-reemp="pdf">PDF</button>'
            : `<label class="op op-arch">Sacar foto<input type="file" ${ENTRADAS.cam} id="g-cam" class="oculto"></label>
          <label class="op op-arch">Imagen o captura<input type="file" ${ENTRADAS.img} id="g-img" class="oculto"></label>
          <label class="op op-arch">PDF<input type="file" ${ENTRADAS.pdf} id="g-pdf" class="oculto"></label>`}
          <button class="op ${!st.archivo && st.sinComprobante ? 'si' : ''}" id="g-sin" aria-pressed="${!st.archivo && !!st.sinComprobante}">Sin comprobante</button>
        </div>
        ${linea && !st.archivo && enBolsa ? `<button class="btn sec chico" id="g-elegir">Elegir de Gastos sin rendir (${enBolsa})</button>` : ''}
      </section>
      <section><h2>2 · Tipo de gasto</h2>
        ${esPropina ? '<div class="nota">Propina: elegí si fue almuerzo o cena.</div>' : ''}
        <div class="chips">${lista.map(t => `<button class="chip ${st.tipo === t ? 'si' : ''}" data-t="${esc(t)}">${esc(t)}</button>`).join('')}<button class="chip mas" id="g-mas" aria-expanded="${st.mas}">${st.mas ? 'Menos' : 'Más…'}</button></div>
      </section>
      <section><h2>3 · Datos</h2>
        <div style="display:flex;flex-direction:column;gap:6px"><span style="font-size:14px;font-weight:600;color:var(--sub)">Personas</span>
          <div class="grid4">${[1, 2, 3, 4].map(n => `<button class="op ${!st.conceptoManual && st.personas === n ? 'si' : ''}" data-n="${n}" aria-pressed="${!st.conceptoManual && st.personas === n}">${n}</button>`).join('')}</div></div>
        ${st.tipo === 'Hotel' ? `<div style="display:flex;flex-direction:column;gap:6px"><span style="font-size:14px;font-weight:600;color:var(--sub)">Noches</span>
          <div class="grid4">${[1, 2, 3, 4].map(n => `<button class="op ${!st.conceptoManual && st.noches === n ? 'si' : ''}" data-no="${n}" aria-pressed="${!st.conceptoManual && st.noches === n}">${n}</button>`).join('')}</div></div>` : ''}
        ${st.conceptoManual
          ? `<label class="campo">Concepto<input id="g-conc" value="${esc(st.concepto)}"></label>
             <div class="nota">Concepto escrito a mano. Si tocás un tipo de gasto, personas o noches, vuelve al concepto automático.</div>`
          : `<div style="display:flex;flex-direction:column;gap:6px"><span style="font-size:14px;font-weight:600;color:var(--sub)">Concepto</span>
             <div class="concepto">${partesConcepto().length ? partesConcepto().map(([t, sug]) => `<span class="${sug || st.revisar ? 'sug' : ''}">${esc(t)}</span>`).join('') : `<span class="sug">${esc(st.concepto || 'Elegí el tipo de gasto')}</span>`}
             <button class="enlace" id="g-editar">Editar</button></div>
             ${st.revisar || partesConcepto().some(x => x[1]) ? '<div class="nota">En gris, lo que la app supone y todavía no confirmaste.</div>' : ''}</div>`}
        ${linea ? (st.ticket ? `<div class="nota">En la planilla van la fecha y el importe del resumen. Estos son los de tu ticket, por si los cargaste mal:</div>
        <label class="campo">Importe de tu ticket ($)<input id="g-timp" class="monto" inputmode="decimal" value="${pesos(st.ticket.importe)}"></label>
        <label class="campo">Fecha de tu ticket${campoFecha('g-tfecha', st.ticket.fecha)}</label>` : '') : `<label class="campo"><span>Importe ($) <span class="req">*</span></span><input id="g-imp" class="monto" inputmode="decimal" value="${st.importe != null ? pesos(st.importe) : ''}" placeholder="0,00"></label>
        <label class="campo"><span>Fecha de pago <span class="req">*</span></span>${campoFecha('g-fecha', st.fecha)}</label>
        <div style="display:flex;flex-direction:column;gap:6px"><span style="font-size:14px;font-weight:600;color:var(--sub)">Forma de pago</span>
          <div class="segm"><button data-pago="Tarjeta" class="${st.pago === 'Tarjeta' ? 'si' : ''}">Tarjeta</button><button data-pago="Efectivo" class="${st.pago === 'Efectivo' ? 'si' : ''}">Efectivo</button></div>
          ${notaPago() ? `<div class="nota">${notaPago()}</div>` : ''}</div>`}
        <label class="campo">Nota (opcional)<input id="g-nota" value="${esc(st.nota)}" placeholder="Ej.: recargo tarjeta 10%"></label>
      </section>
      <div class="err" id="g-err"></div>
      <button class="btn" id="g-guardar">Guardar gasto</button>
      ${editando && !linea ? '<button class="btn peligro chico" id="g-borrar">Eliminar gasto</button>' : ''}
      <div class="nota" style="text-align:center">Funciona sin señal. Los datos quedan en tu celular.</div>
    </main>`;
    mostrarPrevia(st.archivo);
    const leer = () => {
      if ($('#g-conc')) st.concepto = $('#g-conc').value; st.nota = $('#g-nota').value;
      if (!linea) { st.fecha = $('#g-fecha').value; st.importe = centavos($('#g-imp').value); }
      if (linea && st.ticket && $('#g-timp')) { const c = centavos($('#g-timp').value); st.ticket = { importe: c != null && c > 0 ? c : st.ticket.importe, fecha: $('#g-tfecha').value || st.ticket.fecha }; }
    };
    const tomar = async (e, deCamara = e.target.id === 'g-cam') => {
      const f = e.target.files[0]; if (!f) return; leer();
      const esFoto = !(f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));
      if (deCamara && esFoto) {
        const rec = await recortarFoto(f); if (!rec) return;
        // La huella es la de la foto original, para seguir detectando el mismo archivo cargado dos veces.
        st.archivo = rec.blob ? { tipo: 'img', blob: rec.blob, nombre: f.name || 'foto.jpg', paginas: 1, huella: await huellaDe(f) } : await prepararArchivo(f);
      } else st.archivo = await prepararArchivo(f);
      st.sinComprobante = false; st.todasPaginas = !st.archivo.copias; pintarForm();
    };
    conectar('#g-cam', 'change', tomar); conectar('#g-img', 'change', tomar); conectar('#g-pdf', 'change', tomar);
    conectar('#g-sin', 'click', async () => {
      leer();
      if (st.archivo && !await confirmar('Se va a quitar el comprobante que ya cargaste. Si no tenés el original, no lo vas a poder recuperar.', { titulo: 'Quitar comprobante', ok: 'Quitar' })) return;
      st.archivo = null; st.ticket = null; st.sinComprobante = true; pintarForm();
    });
    // Si ya hay comprobante, primero avisa que se va a reemplazar. El botón del aviso abre directamente la cámara o los archivos.
    document.querySelectorAll('[data-reemp]').forEach(b => b.addEventListener('click', () => { leer(); avisoReemplazo(b.dataset.reemp, tomar); }));
    conectar('#g-pg', 'click', () => { leer(); st.todasPaginas = !st.todasPaginas; pintarForm(); });
    conectar('#g-rec', 'click', async () => { leer(); const rec = await recortarFoto(st.archivo.blob); if (!rec || !rec.blob) return; st.archivo = { ...st.archivo, blob: rec.blob }; pintarForm(); });
    document.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => {
      leer(); st.tipo = b.dataset.t; st.mas = false;
      if (st.conceptoManual) { st.conceptoManual = false; st.personas = 1; st.noches = null; }
      if (esPropina && COMIDAS.includes(st.tipo) && !st.nota.trim()) st.nota = 'propina';
      st.concepto = armarConcepto(); pintarForm();
    }));
    conectar('#g-mas', 'click', () => { leer(); st.mas = !st.mas; pintarForm(); });
    document.querySelectorAll('[data-n]').forEach(b => b.addEventListener('click', () => { leer(); if (st.conceptoManual) { st.conceptoManual = false; st.noches = null; } st.personas = +b.dataset.n; st.concepto = armarConcepto(); pintarForm(); }));
    document.querySelectorAll('[data-pago]').forEach(b => b.addEventListener('click', () => { leer(); st.pago = b.dataset.pago; pintarForm(); }));
    conectar('#g-conc', 'input', () => {
      st.conceptoManual = true;
      document.querySelectorAll('[data-n],[data-no]').forEach(b => { b.classList.remove('si'); b.setAttribute('aria-pressed', 'false'); });
    });
    conectar('#g-editar', 'click', () => { leer(); st.concepto = armarConcepto() || st.concepto; st.conceptoManual = true; pintarForm(); setTimeout(() => $('#g-conc') && $('#g-conc').focus(), 50); });
    document.querySelectorAll('[data-no]').forEach(b => b.addEventListener('click', () => { leer(); if (st.conceptoManual) { st.conceptoManual = false; st.personas = 1; } st.noches = +b.dataset.no; st.concepto = armarConcepto(); pintarForm(); }));
    conectar('#g-imp', 'input', e => { e.target.value = e.target.value.replace(/[^0-9,.]/g, ''); });
    conectar('#g-imp', 'blur', e => { const c = centavos(e.target.value); if (c != null) e.target.value = pesos(c); });
    conectar('#g-timp', 'input', e => { e.target.value = e.target.value.replace(/[^0-9,.]/g, ''); });
    conectar('#g-timp', 'blur', e => { const c = centavos(e.target.value); if (c != null) e.target.value = pesos(c); });
    conectar('#atras', 'click', () => volver());
    conectar('#g-elegir', 'click', () => ir('elegir', { gid: st.id }));
    // Desvincular queda pendiente: se aplica al tocar "Guardar gasto"; si volvés atrás, sigue unido.
    conectar('#g-separar', 'click', async () => {
      const actual = await uno('gastos', st.id);
      if (!actual || !actual.ticket) return;
      leer();
      st.devolver = { ...aSinRendir(actual, actual.ticket), id: id() };
      // El consumo vuelve a la sugerencia que sale del resumen.
      const sug = sugerirTipo({ detalle: actual.resumen.detalle, fecha: actual.fecha, n: actual.resumen.n }, [], new Map());
      Object.assign(st, { tipo: sug.tipo, personas: sug.personas || 1, noches: null, concepto: sug.concepto, nota: sug.nota || '', archivo: null, ticket: null, sinComprobante: false, conceptoManual: false });
      pintarForm();
    });
    conectar('#g-borrar', 'click', async () => { if (!await confirmar('¿Eliminar este gasto?', { ok: 'Eliminar' })) return; await borrar('gastos', st.id); aviso('Gasto eliminado'); volver({ pago: st.pago }); });
    conectar('#g-guardar', 'click', async () => {
      leer();
      const faltan = [];
      if (!st.devolver && !st.tipo && !(st.conceptoManual && st.concepto.trim())) faltan.push('tipo de gasto'); // al desvincular, el consumo vuelve a revisar
      if (!linea && (!st.importe || st.importe <= 0)) faltan.push('importe');
      if (!linea && !st.fecha) faltan.push('fecha de pago');
      if (!st.archivo && !st.sinComprobante && !st.devolver) faltan.push('comprobante (o marcá "Sin comprobante")');
      if (faltan.length) { $('#g-err').textContent = 'Falta: ' + faltan.join(', ') + '.'; return; }
      // Dónde queda: los consumos del resumen no se mueven; el efectivo va a la rendición del período; la tarjeta, a Gastos sin rendir.
      let destino = st.rendicion;
      if (!linea && (!r || r.deResumen)) destino = st.pago === 'Efectivo' ? ((await rendicionDelPeriodo(st.fecha)) || {}).id || null : null;
      const final = { id: st.id, rendicion: destino, tipo: st.tipo, personas: st.personas, noches: st.noches, concepto: (st.conceptoManual ? st.concepto : armarConcepto() || st.concepto).trim(), importe: st.importe, fecha: st.fecha, pago: st.pago, nota: st.nota.trim(), archivo: st.archivo, sinComprobante: !st.archivo && !!st.sinComprobante, todasPaginas: st.todasPaginas, creado: st.creado, resumen: st.resumen || null, ticket: st.ticket || null, revisar: false, dudoso: false };
      // ¿Este comprobante ya está cargado en otro gasto? Solo se revisa si cambió el comprobante, el importe o la fecha.
      const cambio = !editando || st.archivo !== editando.archivo || st.importe !== editando.importe || st.fecha !== editando.fecha || (st.ticket || {}).importe !== (editando.ticket || {}).importe;
      if (st.archivo && cambio) {
        const rep = await buscarRepetido(final, st.ticketElegido);
        if (rep && !await confirmar(`${rep.motivo}: ${rep.otro.concepto || 'Gasto'} · ${fCorta(rep.otro.fecha)} · $\u00A0${pesos(rep.otro.importe)}, en ${rep.donde}. Verificá cuál es el válido antes de seguir, para no rendirlo dos veces.`, { titulo: 'Comprobante repetido', ok: 'Guardar igual', cancelar: 'Revisar' })) return;
      }
      // Un gasto con tarjeta cargado después del resumen: si coincide con un consumo sin comprobante, ofrece unirlos.
      if (!linea && st.pago === 'Tarjeta' && !destino) {
        const c = await buscarConsumo(final);
        if (c && await confirmar(`Este gasto coincide con un consumo del resumen en "${c.r.destino}": ${fCorta(c.linea.fecha)} · ${c.linea.resumen.detalle} · $ ${pesos(c.linea.importe)}. ¿Es el mismo gasto? Si lo unís, en la planilla van la fecha y el importe del resumen.`, { titulo: 'Consumo del resumen', ok: 'Sí, unirlos', cancelar: 'No' })) {
          await guardar('gastos', { ...c.linea, tipo: final.tipo, personas: final.personas, noches: final.noches, concepto: final.concepto, nota: final.nota, archivo: final.archivo, sinComprobante: final.sinComprobante, todasPaginas: final.todasPaginas, ticket: { fecha: final.fecha, importe: final.importe }, revisar: false, dudoso: false });
          if (editando) await borrar('gastos', st.id);
          aviso(`Gasto unido al resumen en ${c.r.destino}`); return volver({ pago: 'Tarjeta' });
        }
      }
      // Pendientes de un consumo del resumen: desvincular (el gasto vuelve a Gastos sin rendir) o unir el gasto elegido.
      if (linea && st.devolver) { final.revisar = true; await guardar('gastos', st.devolver); }
      await guardar('gastos', final);
      if (linea && st.ticketElegido) await borrar('gastos', st.ticketElegido);
      const rDest = destino && destino !== vista.rid ? await uno('rendiciones', destino) : null;
      if (linea && (st.devolver || st.ticketElegido)) { aviso(st.devolver ? 'Gasto devuelto a Gastos sin rendir' : 'Gasto unido al consumo del resumen'); return volver({ pago: st.pago, elegido: null }); }
      aviso(linea ? 'Gasto guardado' : rDest ? `Gasto guardado en ${rDest.destino}` : !destino ? 'Gasto guardado en Gastos sin rendir' : 'Gasto guardado');
      volver({ pago: st.pago, elegido: null });
    });
  };
  pintarForm();
}

// ---------- Resumen de la tarjeta (ICBC Visa Business, PDF de texto) ----------
// Reconoce los dos diseños de resumen conocidos. Toma solo los consumos de la tarjeta del usuario.
const MES3 = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
const isoDe = (d, m, a) => `20${String(a).padStart(2, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const centavosResumen = s => Math.round(parseFloat(s.replace(/\./g, '').replace(',', '.')) * 100);

// Arma las líneas de texto del PDF agrupando los fragmentos que están a la misma altura.
async function lineasPdf(bytes) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdfjs.worker.min.js';
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
  const lineas = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const tc = await (await pdf.getPage(p)).getTextContent();
    const items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ x: i.transform[4], y: i.transform[5], s: i.str }));
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    let actual = null;
    for (const it of items) {
      if (actual && Math.abs(actual.y - it.y) <= 2.5) {
        // Algunos resúmenes dibujan el mismo texto dos veces en el mismo lugar: se toma una sola.
        if (!actual.items.some(o => o.s === it.s && Math.abs(o.x - it.x) < 1.5)) actual.items.push(it);
      } else { actual = { y: it.y, items: [it] }; lineas.push(actual); }
    }
  }
  return lineas.map(l => l.items.sort((a, b) => a.x - b.x).map(i => i.s).join(' ').replace(/\s+/g, ' ').trim());
}

function leerResumen(lineas, tarjeta) {
  if (!lineas.length) throw new Error('El PDF no tiene texto. Usá el resumen que manda el banco, no una foto ni un escaneo.');
  const txt = lineas.join('\n');
  const F = '(\\d{1,2})\\s+([A-Za-z]{3})[A-Za-z]*\\.?\\s+(\\d{2})(?!\\d)';
  const fecha = re => { const m = txt.match(re); if (!m) return null; const mes = MES3[m[2].toLowerCase()]; return mes ? isoDe(+m[1], mes, +m[3]) : null; };
  const vencimiento = fecha(new RegExp('VENCIMIENTO(?: ACTUAL)?\\s+' + F));
  const cierre = fecha(new RegExp('CIERRE ACTUAL\\s+' + F)) || fecha(new RegExp('(?<!PROXIMO\\s*)\\bCIERRE\\s+' + F));
  const cierreAnterior = fecha(new RegExp('CIERRE ANTERIOR\\s+' + F)) || fecha(new RegExp('Cierre Ant\\.?:?\\s*' + F));
  // Diseño 1: "05.10.26 891835* DETALLE 62.400,00"   Diseño 2: "26 Octubre 31 146762 * DETALLE 190.002,06" (año y mes solo en la primera del mes)
  const re1 = /^(\d{2})\.(\d{2})\.(\d{2})\s+(\d{6})\s*([*K])\s+(.+?)\s+([\d.]+,\d{2})(-?)$/;
  const re2 = /^(?:(\d{2})\s+([A-Za-z]{3})[A-Za-z]*\.?\s+)?(\d{1,2})\s+(\d{6})\s*([*K])\s+(.+?)\s+([\d.]+,\d{2})(-?)$/;
  const reTotal = /tarjeta\s+(\d{4})\s+total consumos de\s+(.+?)\s+([\d.]+,\d{2})/i;
  const tarjetas = []; let bloque = [], mesAnio = null, m;
  for (const l of lineas) {
    if ((m = l.match(re1))) { bloque.push({ fecha: isoDe(+m[1], +m[2], +m[3]), comp: m[4], detalle: m[6].trim(), importe: centavosResumen(m[7]) * (m[8] ? -1 : 1) }); continue; }
    if ((m = l.match(re2))) {
      if (m[1]) mesAnio = [+m[1], MES3[m[2].toLowerCase()]];
      if (mesAnio && mesAnio[1]) bloque.push({ fecha: isoDe(+m[3], mesAnio[1], mesAnio[0]), comp: m[4], detalle: m[6].trim(), importe: centavosResumen(m[7]) * (m[8] ? -1 : 1) });
      continue;
    }
    // El total de cada tarjeta cierra el bloque de consumos que viene antes.
    if ((m = l.match(reTotal))) { tarjetas.push({ numero: m[1], titular: m[2].trim(), total: centavosResumen(m[3]), consumos: bloque }); bloque = []; }
  }
  if (!tarjetas.length || !vencimiento || !cierre) throw new Error('No reconozco este PDF como un resumen de la tarjeta ICBC Visa Business.');
  const t = tarjetas.find(x => x.numero === tarjeta);
  if (!t) throw new Error(`El resumen no tiene consumos de la tarjeta terminada en ${tarjeta}. Tarjetas que aparecen: ${tarjetas.map(x => x.numero).join(', ')}. Revisá los 4 números en Mis datos.`);
  const suma = t.consumos.reduce((a, c) => a + c.importe, 0);
  t.consumos.forEach((c, i) => { c.n = i; });
  return { vencimiento, cierre, cierreAnterior, tarjeta: t.numero, titular: t.titular, consumos: t.consumos, total: t.total, cuadra: suma === t.total };
}

// ---------- Comprobante compartido desde otra app (WhatsApp, Archivos…) ----------
// Pregunta a qué gasto va: uno nuevo o uno que todavía no tiene comprobante.
async function vAsignar() {
  const bandeja = (await kvGet('bandeja')) || []; const f = bandeja[0];
  if (!f) return volverA('inicio');
  const rs = await todos('rendiciones'); const abiertas = new Set(rs.filter(r => !r.enviada).map(r => r.id));
  let lista = (await todos('gastos')).filter(g => !g.archivo && (!g.rendicion || abiertas.has(g.rendicion))).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const ult = await kvGet('ultimoGasto');
  const reciente = ult && Date.now() - ult.t < 30 * 60e3 ? lista.find(g => g.id === ult.gid) : null;
  if (reciente) lista = [reciente, ...lista.filter(g => g !== reciente)];
  const dondeEsta = g => g.rendicion ? (rs.find(r => r.id === g.rendicion) || {}).destino || '' : 'Gastos sin rendir';
  const archivo = { tipo: f.tipo === 'application/pdf' || /\.pdf$/i.test(f.nombre || '') ? 'pdf' : 'img', blob: f.blob, nombre: f.nombre || 'comprobante', paginas: 1 };
  $('#app').innerHTML = encabezado({ titulo: 'Comprobante recibido', sub: f.nombre || '', atras: true }) + `
  <main>
    ${vistaPrevia(archivo, '')}
    ${bandeja.length > 1 ? `<div class="nota">Recibiste ${bandeja.length} archivos: este es el primero.</div>` : ''}
    <button class="btn" id="a-nuevo">+ Crear un gasto nuevo con este comprobante</button>
    <section><h2>O agregalo a un gasto sin comprobante</h2>
      ${lista.length ? `<ul class="lista">${lista.map(g => `<li><button data-g="${g.id}"><div class="txt"><b class="${g.revisar ? 'sug' : ''}">${esc(g.concepto || 'Gasto')}</b><span>${g === reciente ? '<span class="revisar">El último que abriste</span> · ' : ''}${fCorta(g.fecha)} · ${esc(dondeEsta(g))}</span></div><div class="imp">$ ${pesos(g.importe)}</div></button></li>`).join('')}</ul>`
        : '<div class="vacio">No hay gastos sin comprobante.</div>'}
    </section>
  </main>`;
  if (archivo.tipo === 'pdf') { const et = $('#g-prev .etq'); if (et) et.textContent = 'PDF · tocá para verlo'; }
  mostrarPrevia(archivo);
  conectar('#atras', 'click', () => volver());
  const tomar = async () => { const b = (await kvGet('bandeja')) || []; const x = b.shift(); await kvSet('bandeja', b); return x; };
  conectar('#a-nuevo', 'click', async () => cambiar('gasto', { pagoInicial: 'Tarjeta' }, { compartido: await tomar() }));
  document.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', async () => {
    const g = lista.find(x => x.id === b.dataset.g);
    cambiar('gasto', { rid: g.rendicion || undefined, gid: g.id }, { compartido: await tomar() });
  }));
}

// ---------- Comprobante repetido ----------
// Otro gasto con comprobante que parece el mismo: mismo archivo, o mismo importe y misma fecha.
async function buscarRepetido(g, excluir = null) {
  const otros = (await todos('gastos')).filter(o => o.id !== g.id && o.id !== excluir && o.archivo);
  if (!otros.length) return null;
  const rs = await todos('rendiciones');
  const donde = o => o.rendicion ? `"${(rs.find(r => r.id === o.rendicion) || {}).destino || 'otra rendición'}"` : 'Gastos sin rendir';
  const mia = g.archivo.huella || null, miaGuardada = await huellaDe(g.archivo.blob);
  for (const o of otros) {
    if ((mia && o.archivo.huella === mia) || (miaGuardada && await huellaDe(o.archivo.blob) === miaGuardada)) return { otro: o, donde: donde(o), motivo: 'Este mismo archivo ya está cargado en otro gasto' };
  }
  const importes = x => [x.importe, x.ticket && x.ticket.importe].filter(v => v != null);
  const fechas = x => [x.fecha, x.ticket && x.ticket.fecha].filter(Boolean);
  // Dos consumos distintos del resumen con igual fecha e importe son dos cargos reales (por ejemplo, dos taxis el mismo día).
  // Por eso no se comparan entre sí. Y un gasto nuevo con tarjeta que coincide con un consumo todavía sin comprobante es de ese consumo.
  const hayConsumoLibre = !g.resumen && g.pago === 'Tarjeta' && !g.rendicion && !!(await buscarConsumo(g));
  for (const o of otros) {
    if (o.resumen && (g.resumen || hayConsumoLibre)) continue;
    const mismoImporte = importes(g).some(a => importes(o).includes(a));
    const fechaCerca = fechas(g).some(a => fechas(o).includes(a));
    if (mismoImporte && fechaCerca) return { otro: o, donde: donde(o), motivo: 'Ya hay un gasto con comprobante del mismo importe y fecha' };
  }
  return null;
}

// ---------- Cargar el resumen y armar la rendición ----------
// Consumo sin comprobante (de una rendición del resumen todavía no enviada) que coincide con un ticket nuevo.
// Mismo criterio que al cargar el resumen: misma fecha e importe hasta 15 % distinto.
async function buscarConsumo(t) {
  const rs = (await todos('rendiciones')).filter(r => r.deResumen && !r.enviada);
  if (!rs.length) return null;
  const gs = await todos('gastos'); let mejor = null;
  for (const r of rs) {
    if (dias(t.fecha) > dias(r.cierre) + 1 || (r.cierreAnterior && dias(t.fecha) <= dias(r.cierreAnterior) - 60)) continue;
    for (const l of gs) {
      if (l.rendicion !== r.id || !l.resumen || l.archivo || l.ticket || /PROPINA/i.test(l.resumen.detalle) || l.importe <= 0) continue;
      const dd = Math.abs(dias(l.fecha) - dias(t.fecha)), di = Math.abs(l.importe - t.importe) / l.importe;
      if (dd === 0 && di <= 0.15) { const p = di * 100; if (!mejor || p < mejor.p) mejor = { linea: l, r, p }; }
    }
  }
  return mejor;
}
const dias = iso => Math.round(Date.parse(iso + 'T12:00:00Z') / 864e5);
const diaSiguiente = iso => new Date(Date.parse(iso + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
const enPeriodo = (fecha, r) => fecha <= r.cierre && (!r.cierreAnterior || fecha > r.cierreAnterior);
const conceptoComida = (tipo, p) => `${tipo} ${p} ${p === 1 ? 'persona' : 'personas'}`;
async function rendicionDelPeriodo(fecha) { return (await todos('rendiciones')).find(r => r.deResumen && !r.enviada && enPeriodo(fecha, r)) || null; }
function mostrarEspera(msg) {
  const f = document.createElement('div'); f.className = 'modal-fondo';
  f.innerHTML = `<div class="modal" role="status"><p>${esc(msg)}</p></div>`; document.body.appendChild(f);
  return () => f.remove();
}

async function cargarResumen(e) {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const listo = mostrarEspera('Leyendo el resumen…');
  try {
    const res = leerResumen(await lineasPdf(await f.arrayBuffer()), CONFIG.tarjeta);
    const ya = (await todos('rendiciones')).find(r => r.deResumen && r.cierre === res.cierre && r.tarjeta === res.tarjeta);
    listo();
    if (ya) return avisoModal(`Este resumen ya está cargado en "${ya.destino}".`, 'Resumen ya cargado');
    ir('resumen', {}, { res });
  } catch (err) { listo(); console.error(err); avisoModal(err.message, 'No se pudo leer el resumen'); }
}

// Une cada consumo con un ticket de Gastos sin rendir: misma fecha e importe parecido (hasta 15 %).
// Primero los pares más parecidos. Las propinas no se unen: van como gasto aparte.
function emparejar(consumos, tickets) {
  const cand = [];
  for (const c of consumos) {
    if (c.importe <= 0 || /PROPINA/i.test(c.detalle)) continue;
    for (const t of tickets) {
      const dd = Math.abs(dias(c.fecha) - dias(t.fecha)), di = Math.abs(c.importe - t.importe) / c.importe;
      if (dd === 0 && di <= 0.15) cand.push({ c, t, p: di * 100 });
    }
  }
  cand.sort((a, b) => a.p - b.p);
  const pares = new Map(), usados = new Set();
  for (const x of cand) if (!pares.has(x.c.n) && !usados.has(x.t.id)) { pares.set(x.c.n, x.t); usados.add(x.t.id); }
  return pares;
}
async function planificar(res) {
  const gs = await todos('gastos');
  // Un ticket posterior al cierre no puede estar en este resumen; uno anterior al período sí (hay consumos que entran tarde).
  const desde = res.cierreAnterior ? dias(res.cierreAnterior) - 60 : -Infinity, hasta = dias(res.cierre) + 1;
  const tickets = gs.filter(g => !g.rendicion && g.pago === 'Tarjeta' && dias(g.fecha) > desde && dias(g.fecha) <= hasta);
  const pares = emparejar(res.consumos, tickets);
  const usados = new Set([...pares.values()].map(t => t.id));
  return {
    pares,
    quedan: gs.filter(g => !g.rendicion && g.pago === 'Tarjeta' && !usados.has(g.id)),
    efectivo: gs.filter(g => !g.rendicion && g.pago === 'Efectivo' && enPeriodo(g.fecha, res))
  };
}
// Tipo sugerido para un consumo sin ticket, por el nombre del comercio. Queda en gris para revisar.
function sugerirTipo(c, consumos, pares) {
  const d = c.detalle.toUpperCase();
  if (d.includes('PROPINA')) {
    // La propina va al mismo rubro que la comida del mismo comercio y día.
    const lugar = d.replace(/PROPINA\*?/g, '').replace(/MERPAGO\*?/g, '').trim().slice(0, 6);
    const comida = consumos.find(o => o !== c && o.fecha === c.fecha && !/PROPINA/i.test(o.detalle) && o.detalle.toUpperCase().replace(/MERPAGO\*?/g, '').trim().startsWith(lugar));
    const t = comida && pares.get(comida.n);
    if (t && COMIDAS.includes(t.tipo)) return { tipo: t.tipo, personas: t.personas || 1, concepto: conceptoComida(t.tipo, t.personas || 1), nota: 'propina' };
    return { tipo: '', concepto: 'Propina' };
  }
  if (d.includes('TIENDA')) return { tipo: '', concepto: c.detalle };
  const reglas = [[/YPF|COMBUST|SHELL|AXION|PUMA ENERG|GNC/, 'Combustible'], [/HOTEL|HOSTERIA|HOSTAL|POSADA|APART|HOSTEL/, 'Hotel'],
    [/AEROLINEAS|FLYBONDI|JETSMART|LATAM|AIRLINES/, 'Pasaje'], [/AVIS|BUDGET|HERTZ|LOCALIZA|EUROPCAR/, 'Alquiler de vehículo'],
    [/PEAJE|AUSOL|AUBASA/, 'Peaje'], [/TAXI|REMIS|CABIFY|UBER|DIDI/, 'Remís o taxi']];
  for (const [re, tipo] of reglas) if (re.test(d)) return { tipo, concepto: tipo === 'Hotel' ? 'Hotel, 1 persona, 1 noche' : tipo };
  return { tipo: '', concepto: c.detalle };
}
async function crearRendicion(res, plan, destino) {
  const r = { id: id(), destino, vencimiento: res.vencimiento, cierre: res.cierre, cierreAnterior: res.cierreAnterior, tarjeta: res.tarjeta, totalResumen: res.total, deResumen: true, creada: Date.now() };
  await guardar('rendiciones', r);
  const base = Date.now();
  for (const c of res.consumos) {
    const resumen = { fecha: c.fecha, importe: c.importe, detalle: c.detalle, comp: c.comp, n: c.n };
    const t = plan.pares.get(c.n);
    // Si el ticket no coincide exacto (fecha o importe), la unión queda para que la confirmes.
    if (t) await guardar('gastos', { ...t, rendicion: r.id, ticket: { fecha: t.fecha, importe: t.importe }, fecha: c.fecha, importe: c.importe, resumen, revisar: false, dudoso: t.fecha !== c.fecha || t.importe !== c.importe });
    else {
      const s = sugerirTipo(c, res.consumos, plan.pares);
      await guardar('gastos', { id: id(), rendicion: r.id, pago: 'Tarjeta', tipo: s.tipo, personas: s.personas || 1, noches: null, concepto: s.concepto, nota: s.nota || '', importe: c.importe, fecha: c.fecha, archivo: null, todasPaginas: true, creado: base + c.n, resumen, ticket: null, revisar: true });
    }
  }
  for (const g of plan.efectivo) await guardar('gastos', { ...g, rendicion: r.id });
  await kvSet('ultima', r.id);
  return r;
}

async function vResumen() {
  const res = vista.res; if (!res) return volver();
  const plan = await planificar(res);
  const suma = res.consumos.reduce((a, c) => a + c.importe, 0);
  const conTicket = plan.pares.size, sinTicket = res.consumos.length - conTicket;
  $('#app').innerHTML = encabezado({ titulo: 'Resumen de la tarjeta', sub: `Tarjeta terminada en ${res.tarjeta}`, atras: true }) + `
  <main>
    <div class="tarjeta" style="display:flex;flex-direction:column;gap:6px">
      <div class="fila-dato"><span>Vencimiento</span><b>${fCorta(res.vencimiento)}</b></div>
      <div class="fila-dato"><span>Cierre</span><b>${fCorta(res.cierre)}</b></div>
      ${res.cierreAnterior ? `<div class="fila-dato"><span>Período</span><b>${fCorta(diaSiguiente(res.cierreAnterior))} al ${fCorta(res.cierre)}</b></div>` : ''}
    </div>
    ${res.cuadra
      ? `<div class="ok">✓ Tus ${res.consumos.length} consumos suman $ ${pesos(suma)}, igual que el total de tu tarjeta en el resumen.</div>`
      : `<div class="aviso">Tus consumos suman $ ${pesos(suma)} y el total de tu tarjeta en el resumen es $ ${pesos(res.total)}. Puede faltar algún consumo: revisalo antes de enviar.</div>`}
    <section><h2>Qué va a pasar</h2>
      <ul class="plan">
        <li><b>${conTicket}</b> ${conTicket === 1 ? 'consumo se une' : 'consumos se unen'} con tickets que ya cargaste.</li>
        <li><b>${sinTicket}</b> ${sinTicket === 1 ? 'consumo queda' : 'consumos quedan'} sin comprobante, para que los completes.</li>
        ${plan.quedan.length ? `<li><b>${plan.quedan.length}</b> ${plan.quedan.length === 1 ? 'ticket con tarjeta no aparece' : 'tickets con tarjeta no aparecen'} en este resumen: ${plan.quedan.length === 1 ? 'sigue' : 'siguen'} en Gastos sin rendir.</li>` : ''}
        <li><b>${plan.efectivo.length}</b> ${plan.efectivo.length === 1 ? 'gasto en efectivo del período pasa' : 'gastos en efectivo del período pasan'} a esta rendición.</li>
      </ul>
    </section>
    <label class="campo"><span>Nombre de la rendición <span class="req">*</span></span><input id="rs-nombre" class="sugerido" value="${esc(nombreSugerido(res.vencimiento))}"></label>
    <div class="nota" id="rs-nota">En gris, el nombre que sugiere la app. Podés cambiarlo.</div>
    <div class="err" id="rs-err"></div>
    <button class="btn" id="rs-crear">Crear rendición</button>
  </main>`;
  conectar('#atras', 'click', () => volver());
  conectar('#rs-nombre', 'input', e => { e.target.classList.remove('sugerido'); $('#rs-nota').textContent = 'Va en "Destino" de la planilla y en el nombre de los PDF.'; });
  conectar('#rs-crear', 'click', async () => {
    const nombre = $('#rs-nombre').value.trim(); if (!nombre) { $('#rs-err').textContent = 'Falta el nombre de la rendición.'; return; }
    $('#rs-crear').disabled = true;
    const r = await crearRendicion(res, await planificar(res), nombre);
    aviso('Rendición creada'); cambiar('rendicion', { rid: r.id, pago: 'Tarjeta' });
  });
}

// Elegir, para un consumo del resumen, un ticket de Gastos sin rendir.
async function vElegir() {
  const linea = await uno('gastos', vista.gid); if (!linea || !linea.resumen) return volver();
  const cerca = t => Math.abs(dias(t.fecha) - dias(linea.fecha)) + Math.abs(t.importe - linea.importe) / Math.max(linea.importe, 1) * 20;
  const tickets = (await todos('gastos')).filter(g => !g.rendicion && g.pago === 'Tarjeta').sort((a, b) => cerca(a) - cerca(b));
  $('#app').innerHTML = encabezado({ titulo: 'Elegir comprobante', sub: `${fCorta(linea.fecha)} · ${linea.resumen.detalle} · $ ${pesos(linea.importe)}`, atras: true }) + `
  <main>
    <div class="nota">Gastos con tarjeta que todavía no están en ninguna rendición. Primero, los más parecidos a este consumo.</div>
    ${tickets.length ? `<ul class="lista">${tickets.map(g => itemGasto(g)).join('')}</ul>` : '<div class="vacio">No hay gastos con tarjeta sin rendir.</div>'}
  </main>`;
  conectar('#atras', 'click', () => volver());
  document.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', async () => {
    // Solo se elige: la unión se guarda recién al tocar "Guardar gasto". Si volvés atrás sin guardar, no cambia nada.
    volver({ elegido: b.dataset.g });
  }));
}

// ---------- Cerrar rendición y generar PDF ----------
async function vCerrar() {
  const r = await uno('rendiciones', vista.rid);
  const gs = (await todos('gastos')).filter(g => g.rendicion === r.id);
  const t = ordenar(gs.filter(g => g.pago === 'Tarjeta')), e = ordenar(gs.filter(g => g.pago === 'Efectivo'));
  const sum = l => l.reduce((a, x) => a + x.importe, 0);
  const deRes = !!r.deResumen, rev = gs.filter(g => g.revisar || g.dudoso).length;
  $('#app').innerHTML = encabezado({ titulo: 'Cerrar rendición', sub: r.destino, atras: true }) + `
  <main>
    ${deRes
      ? controlTotal(sum(t), r.totalResumen) + (rev ? `<div class="aviso"><b>${rev === 1 ? 'Hay 1 gasto para revisar' : `Hay ${rev} gastos para revisar`}</b> (en gris). Conviene revisarlos antes de enviar.</div>` : '')
        + `<div class="tarjeta"><div class="fila-dato"><span>Vencimiento de la tarjeta</span><b>${fCorta(r.vencimiento)}</b></div></div>`
      : `<div class="aviso">En esta rendición los importes son los que cargaste: revisá que coincidan con el resumen de la tarjeta.</div>
    <label class="campo"><span>Vencimiento de la tarjeta <span class="req">*</span></span>${campoFecha('c-vto', r.vencimiento || '')}</label>`}
    <div class="grid2">
      <div class="tarjeta"><div class="nota" style="font-weight:600">Tarjeta · ${t.length} gastos</div>${montoGrande(sum(t))}</div>
      <div class="tarjeta"><div class="nota" style="font-weight:600">Efectivo · ${e.length} gastos</div>${montoGrande(sum(e))}</div>
    </div>
    <div class="err" id="c-err"></div>
    <button class="btn" id="c-generar">Preparar el correo</button>
    <div class="nota" style="text-align:center">Arma los PDF de la planilla y de los comprobantes y te lleva al correo.</div>
  </main>`;
  conectar('#atras', 'click', () => volver());
  conectar('#c-generar', 'click', async () => {
    const vto = deRes ? r.vencimiento : $('#c-vto').value;
    if (!vto) { $('#c-err').textContent = 'Completá el vencimiento de la tarjeta.'; return; }
    r.vencimiento = vto; await guardar('rendiciones', r);
    const b = $('#c-generar'); b.disabled = true; b.textContent = 'Armando los PDF…';
    try {
      const archivos = [];
      for (const [pago, lista] of [['TARJETA', t], ['EFECTIVO', e]]) {
        if (!lista.length) continue;
        archivos.push({ etiqueta: `Planilla ${pago === 'TARJETA' ? 'tarjeta' : 'efectivo'}`, nombre: `${pago} - Planilla - ${limpiarNombre(r.destino)}.pdf`, blob: await pdfPlanilla(r, lista) });
        const conArchivo = lista.some(g => g.archivo);
        if (conArchivo) archivos.push({ etiqueta: `Comprobantes ${pago === 'TARJETA' ? 'tarjeta' : 'efectivo'}`, nombre: `${pago} - Comprobantes - ${limpiarNombre(r.destino)}.pdf`, blob: await pdfComprobantes(lista, r.destino) });
      }
      ir('listo', { rid: r.id }, { archivos, totT: sum(t), totE: sum(e) });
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

async function vListo() {
  const r = await uno('rendiciones', vista.rid);
  if (!r || !vista.archivos) return volver(); // los PDF viven en memoria: si no están, se vuelven a armar
  const a = vista.archivos;
  // Lo que se edita queda en la vista, para no perderlo si la pantalla se vuelve a pintar.
  if (vista.texto == null) {
    vista.texto = 'Estimados,\n\n' + (vista.totT
      ? `Envío para su revisión y aprobación la rendición correspondiente al resumen con vencimiento ${fCorta(r.vencimiento)}, por un total de $ ${pesos(vista.totT)}.` + (vista.totE ? `\nGastos en efectivo: $ ${pesos(vista.totE)}.` : '')
      : `Envío para su revisión y aprobación la rendición de gastos en efectivo por un total de $ ${pesos(vista.totE)}.`) + `\n\nSaludos,\n\n--\n${GENERADO}`;
  }
  if (vista.asunto == null) vista.asunto = `${r.destino}, ${CONFIG.nombre}`;
  const adjuntos = a.map(f => new File([f.blob], f.nombre, { type: 'application/pdf' }));
  let compartir = false;
  try { compartir = !!(navigator.canShare && navigator.canShare({ files: adjuntos })); } catch (e) { compartir = false; }
  $('#app').innerHTML = encabezado({ titulo: 'Enviar rendición', sub: r.destino, atras: true }) + `
  <main>
    <section><h2>Revisá y mandá el correo</h2>
      <div class="compose">
        <div class="c-adjuntos"><span class="c-et">Adjuntos (${a.length})</span>
          ${a.map((f, i) => `<button class="adj" data-ver="${i}">${ICONO_PDF}<span class="adj-txt"><b>${esc(f.nombre)}</b><span>${peso(f.blob.size)} · Tocá para ver</span></span></button>`).join('')}
        </div>
        <div class="c-fila"><span class="c-et">Asunto</span><input id="l-asunto" class="c-in" value="${esc(vista.asunto)}" aria-label="Asunto"></div>
        <textarea id="l-texto" class="c-texto" aria-label="Texto del correo">${esc(vista.texto)}</textarea>
      </div>
      <div class="nota">Podés cambiar el asunto y cualquier parte del texto.</div>
      <div class="err" id="l-err"></div>
      <button class="btn" id="l-enviar">Enviar</button>
      <div class="nota">${compartir
        ? 'Se abre el menú Compartir del celular: elegí Outlook. El asunto, el texto y los PDF ya van en el correo; los destinatarios los elegís en Outlook.'
        : 'Este celular no permite compartir archivos desde la app: los PDF se guardan en Descargas y se abre el correo armado. Elegí los destinatarios y adjuntá los PDF a mano.'}</div>
    </section>
    <section><h2>Después de enviar</h2>
      <button class="btn sec chico" id="l-enviada">Marcar como enviada y borrar las fotos</button>
      <div class="nota">Borra las fotos y PDF de los comprobantes de esta rendición. Quedan los datos de cada gasto.</div>
    </section>
  </main>`;
  conectar('#atras', 'click', () => volver());
  document.querySelectorAll('[data-ver]').forEach(b => b.addEventListener('click', () => verPdf(a[+b.dataset.ver])));
  conectar('#l-asunto', 'input', e => { vista.asunto = e.target.value; });
  conectar('#l-texto', 'input', e => { vista.texto = e.target.value; });
  conectar('#l-enviar', 'click', async () => {
    $('#l-err').textContent = '';
    if (compartir) {
      // Los celulares solo permiten compartir como respuesta directa al toque.
      try { await navigator.share({ files: adjuntos, title: vista.asunto, text: vista.texto }); await marcarEnviada(); }
      catch (err) { if (err.name !== 'AbortError') $('#l-err').textContent = 'No se pudo compartir: ' + err.message; }
    } else {
      a.forEach(descargar); await marcarEnviada();
      location.href = `mailto:?subject=${encodeURIComponent(vista.asunto)}&body=${encodeURIComponent(vista.texto)}`;
    }
  });
  // Queda "enviada" en Mis rendiciones. Los gastos en efectivo nuevos ya no se suman solos a esta rendición.
  const marcarEnviada = async () => { const x = await uno('rendiciones', r.id); if (x && !x.enviada) { x.enviada = true; await guardar('rendiciones', x); r.enviada = true; } };
  conectar('#l-enviada', 'click', async () => {
    if (!await confirmar('Se van a borrar las fotos y PDF de los comprobantes de esta rendición. Esta acción no se puede deshacer.\n\nAntes de seguir, verificá en Outlook que el correo salió (que no quedó en la Bandeja de salida) y que le llegó al destinatario.', { ok: 'Borrar fotos' })) return;
    const gs = (await todos('gastos')).filter(g => g.rendicion === r.id);
    for (const g of gs) { if (g.archivo) { g.archivo = null; g.archivoBorrado = true; await guardar('gastos', g); } }
    r.enviada = true; await guardar('rendiciones', r); aviso('Rendición marcada como enviada'); volverA('inicio');
  });
}

// Zoom con los dedos solo dentro del visor (no agranda toda la pantalla): pellizcar para acercar,
// arrastrar para mover y doble toque para acercar o volver al tamaño original.
function zoomable(area, cont, { maxS = 6 } = {}) {
  let s = 1, x = 0, y = 0, vx = 0, vy = 0, anim = 0, ultimo = null, pinza = null, movio = false, toque = { t: 0, x: 0, y: 0 };
  const ptrs = new Map();
  const limitar = () => {
    const aw = area.clientWidth, ah = area.clientHeight, W = cont.offsetWidth * s, H = cont.offsetHeight * s;
    x = W <= aw ? (aw - W) / 2 : Math.min(0, Math.max(aw - W, x));
    y = H <= ah ? (ah - H) / 2 : Math.min(0, Math.max(ah - H, y));
  };
  const aplicar = () => { limitar(); cont.style.transform = `translate(${x}px, ${y}px) scale(${s})`; };
  const zoomEn = (ns, px, py) => { ns = Math.min(maxS, Math.max(1, ns)); x = px - (px - x) * ns / s; y = py - (py - y) * ns / s; s = ns; aplicar(); };
  const rel = e => { const r = area.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const iniciarPinza = () => {
    const [a, b] = [...ptrs.values()];
    pinza = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, s, x, y };
  };
  area.addEventListener('pointerdown', e => {
    cancelAnimationFrame(anim); area.setPointerCapture(e.pointerId);
    const p = rel(e); ptrs.set(e.pointerId, p);
    if (ptrs.size === 1) { ultimo = { ...p, t: performance.now() }; movio = false; vx = vy = 0; }
    if (ptrs.size === 2) { iniciarPinza(); movio = true; }
    area.classList.add('tocado');
  });
  area.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    const p = rel(e); ptrs.set(e.pointerId, p);
    if (ptrs.size >= 2 && pinza) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const ns = Math.min(maxS, Math.max(1, pinza.s * d / pinza.d));
      s = ns; x = mx - (pinza.mx - pinza.x) * ns / pinza.s; y = my - (pinza.my - pinza.y) * ns / pinza.s; aplicar();
    } else if (ptrs.size === 1 && ultimo) {
      const dx = p.x - ultimo.x, dy = p.y - ultimo.y, t = performance.now(), dt = Math.max(1, t - ultimo.t);
      if (Math.abs(dx) + Math.abs(dy) > 3) movio = true;
      x += dx; y += dy; vx = dx / dt; vy = dy / dt; ultimo = { ...p, t }; aplicar();
    }
  });
  const soltar = e => {
    if (!ptrs.has(e.pointerId)) return;
    const p = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
    if (ptrs.size === 1) { const q = [...ptrs.values()][0]; ultimo = { ...q, t: performance.now() }; pinza = null; vx = vy = 0; return; }
    if (ptrs.size) return;
    pinza = null;
    const t = performance.now();
    if (!movio && e.type === 'pointerup') {
      // Doble toque: acerca donde tocaste, o vuelve al tamaño original.
      if (t - toque.t < 320 && Math.hypot(p.x - toque.x, p.y - toque.y) < 30) { zoomEn(s > 1.05 ? 1 : 2.5, p.x, p.y); toque.t = 0; return; }
      toque = { t, x: p.x, y: p.y };
    }
    if (t - (ultimo ? ultimo.t : 0) > 80) return;
    // Inercia al soltar después de arrastrar.
    let prev = t;
    const paso = ahora => {
      const dt = ahora - prev; prev = ahora; x += vx * dt; y += vy * dt; vx *= .94; vy *= .94; aplicar();
      if (Math.abs(vx) + Math.abs(vy) > .02) anim = requestAnimationFrame(paso);
    };
    anim = requestAnimationFrame(paso);
  };
  area.addEventListener('pointerup', soltar); area.addEventListener('pointercancel', soltar);
  area.addEventListener('wheel', e => {
    e.preventDefault(); const p = rel(e);
    if (e.ctrlKey) zoomEn(s * Math.exp(-e.deltaY / 200), p.x, p.y); else { x -= e.deltaX; y -= e.deltaY; aplicar(); }
  }, { passive: false });
  return { aplicar };
}
function abrirVisor(f) {
  const hoja = document.createElement('div'); hoja.className = 'visor';
  hoja.setAttribute('role', 'dialog'); hoja.setAttribute('aria-modal', 'true'); hoja.setAttribute('aria-label', f.nombre);
  hoja.innerHTML = `<div class="visor-barra"><button class="visor-cerrar" aria-label="Cerrar">${ICONO_CERRAR}</button><b>${esc(f.nombre)}</b></div>
    <div class="visor-zoom"><div class="visor-cont"><div class="visor-msg">Abriendo…</div></div><span class="visor-ayuda">Pellizcá para acercar · doble toque para ampliar</span></div>`;
  document.body.appendChild(hoja); document.body.style.overflow = 'hidden';
  const v = { hoja, area: hoja.querySelector('.visor-zoom'), cont: hoja.querySelector('.visor-cont'), abierto: true, alCerrar: [] };
  // El botón Atrás del celular cierra el visor en vez de cambiar de pantalla.
  abrirCapa(() => { v.abierto = false; v.alCerrar.forEach(fn => fn()); hoja.remove(); document.body.style.overflow = ''; });
  hoja.querySelector('.visor-cerrar').addEventListener('click', () => cerrarCapa());
  hoja.querySelector('.visor-cerrar').focus();
  v.zoom = zoomable(v.area, v.cont); v.zoom.aplicar();
  return v;
}
// Visor de fotos: la foto entra entera en la pantalla y se puede ampliar.
async function verFoto(f) {
  const v = abrirVisor(f), img = new Image(); img.alt = 'Foto del comprobante'; img.draggable = false;
  img.src = urlFoto(f.blob);
  try { await img.decode(); } catch (e) { v.cont.innerHTML = '<div class="visor-msg">No se pudo abrir la foto.</div>'; return; }
  if (!v.abierto) return;
  const encajar = () => {
    const aw = v.area.clientWidth - 16, ah = v.area.clientHeight - 16, k = Math.min(aw / img.naturalWidth, ah / img.naturalHeight);
    img.style.width = Math.round(img.naturalWidth * k) + 'px'; img.style.height = Math.round(img.naturalHeight * k) + 'px'; v.zoom.aplicar();
  };
  v.cont.innerHTML = ''; v.cont.appendChild(img); encajar();
  window.addEventListener('resize', encajar); v.alCerrar.push(() => window.removeEventListener('resize', encajar));
}
// Visor de PDF dentro de la app (pdf.js). Dibuja cada página cuando se acerca a la pantalla.
async function verPdf(f) {
  const v = abrirVisor(f), cont = v.cont;
  let obs = null; v.alCerrar.push(() => { if (obs) obs.disconnect(); });
  cont.classList.add('pags');
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdfjs.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await f.blob.arrayBuffer()), isEvalSupported: false }).promise;
    if (!v.abierto) return;
    cont.innerHTML = '';
    const ancho = Math.min(v.area.clientWidth - 24, 900), dpr = Math.min(window.devicePixelRatio || 1, 2);
    const dibujar = async hoja => {
      const pag = await pdf.getPage(+hoja.dataset.p);
      // Con más resolución que la pantalla, para que se lea bien al acercar.
      const base = pag.getViewport({ scale: 1 }).width, vp = pag.getViewport({ scale: Math.min(ancho * dpr * 2, 2400) / base });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      await pag.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      hoja.appendChild(c);
    };
    obs = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { obs.unobserve(e.target); dibujar(e.target); } }), { root: v.area, rootMargin: '800px 0px' });
    for (let i = 1; i <= pdf.numPages; i++) {
      const tam = (await pdf.getPage(i)).getViewport({ scale: 1 });
      const hoja = document.createElement('div'); hoja.className = 'visor-hoja'; hoja.dataset.p = i;
      hoja.style.width = ancho + 'px'; hoja.style.aspectRatio = `${tam.width} / ${tam.height}`;
      cont.appendChild(hoja); obs.observe(hoja);
    }
    const pie = document.createElement('div'); pie.className = 'visor-msg'; pie.textContent = pdf.numPages === 1 ? '1 página' : `${pdf.numPages} páginas`; cont.appendChild(pie);
    v.zoom.aplicar();
  } catch (err) { cont.innerHTML = `<div class="visor-msg">No se pudo abrir el PDF: ${esc(err.message)}</div>`; v.zoom.aplicar(); }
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
// Una página A4 por comprobante. Arriba de cada página: el nombre de la rendición y, a la derecha y más chico, la leyenda de la app.
async function pdfComprobantes(lista, titulo) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  const fb = await doc.embedFont(StandardFonts.HelveticaBold), fr = await doc.embedFont(StandardFonts.Helvetica);
  const W = 595.28, H = 841.89, M = 24, ARRIBA = 84; // ARRIBA: alto reservado para el encabezado y la etiqueta
  const nueva = numero => {
    const p = doc.addPage([W, H]);
    const tLeyenda = 7.5, anchoLeyenda = fr.widthOfTextAtSize(GENERADO, tLeyenda);
    let tTitulo = 13; while (tTitulo > 9 && fb.widthOfTextAtSize(titulo, tTitulo) > W - 2 * M - anchoLeyenda - 16) tTitulo -= 0.5;
    p.drawText(titulo, { x: M, y: H - 34, size: tTitulo, font: fb, color: rgb(0.106, 0.122, 0.141) });
    p.drawText(GENERADO, { x: W - M - anchoLeyenda, y: H - 33, size: tLeyenda, font: fr, color: rgb(0.42, 0.45, 0.5) });
    p.drawLine({ start: { x: M, y: H - 44 }, end: { x: W - M, y: H - 44 }, thickness: 1.2, color: rgb(0.875, 0.349, 0.161) }); // naranja ACSA
    const w = fb.widthOfTextAtSize(numero, 11) + 20;
    p.drawRectangle({ x: W - M - w, y: H - 74, width: w, height: 22, color: rgb(1, 0.97, 0.8), borderColor: rgb(0.6, 0.55, 0.4), borderWidth: 1 });
    p.drawText(numero, { x: W - M - w + 10, y: H - 67, size: 11, font: fb, color: rgb(0, 0, 0) });
    return p;
  };
  // Encaja un dibujo (imagen o página de PDF) debajo del encabezado.
  const ubicar = (ancho, alto) => {
    const z = Math.min((W - 2 * M) / ancho, (H - ARRIBA - M) / alto);
    return { x: (W - ancho * z) / 2, y: M + (H - ARRIBA - M - alto * z) / 2, width: ancho * z, height: alto * z };
  };
  for (let i = 0; i < lista.length; i++) {
    const g = lista[i], n = i + 1;
    if (!g.archivo) continue;
    if (g.archivo.tipo === 'img') {
      const img = await doc.embedJpg(await g.archivo.blob.arrayBuffer());
      nueva(`Comp. ${n}`).drawImage(img, ubicar(img.width, img.height));
      continue;
    }
    const bytes = await g.archivo.blob.arrayBuffer();
    let src = null;
    try { src = await PDFDocument.load(bytes); } catch (e) { src = null; } // protegido: se dibuja como imagen
    const idx = src ? (g.todasPaginas ? src.getPageIndices() : [0]) : [];
    // Las páginas giradas también se dibujan como imagen, para que no queden de costado.
    if (src && idx.every(k => (src.getPage(k).getRotation().angle || 0) % 360 === 0)) {
      const pags = await doc.embedPages(idx.map(k => src.getPage(k)));
      pags.forEach((e, k) => nueva(`Comp. ${n}` + (pags.length > 1 ? `  (${k + 1}/${pags.length})` : '')).drawPage(e, ubicar(e.width, e.height)));
    } else {
      const imgs = await pdfAImagenes(bytes, g.todasPaginas);
      for (let k = 0; k < imgs.length; k++) {
        const img = await doc.embedJpg(await imgs[k].arrayBuffer());
        nueva(`Comp. ${n}` + (imgs.length > 1 ? `  (${k + 1}/${imgs.length})` : '')).drawImage(img, ubicar(img.width, img.height));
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

// ---------- Instalar la app ----------
// Si la app se abre en el navegador (por ejemplo, desde el enlace del manual), ofrece instalarla.
// Android/Chrome avisa cuándo se puede instalar: se guarda ese aviso para usarlo con el botón. En iPhone no existe: se muestran los pasos.
let avisoInstalar = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); avisoInstalar = e; if (vista.nombre === 'instalar') { vista.esperando = false; pintar(); } });
window.addEventListener('appinstalled', () => { avisoInstalar = null; if (vista.nombre === 'instalar') { vista.instalada = true; pintar(); } });
const esApp = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esIphone = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ICONO_COMPARTIR_IOS = '<svg width="20" height="24" viewBox="0 0 20 24" fill="none" stroke="#0A84FF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Compartir" role="img"><path d="M10 2v13M5.5 6.5 10 2l4.5 4.5"/><path d="M6.5 10H4a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 4 22h12a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 16 10h-2.5"/></svg>';
async function vInstalar() {
  const listo = `<div class="ok">✓ Listo, la app quedó instalada. Abrila desde el ícono naranja <b>Viajes ACSA</b> en la pantalla de inicio de tu celular.</div>`;
  const iphone = `<p class="inst-txt">En iPhone se instala desde Safari, en 3 pasos:</p>
    <ol class="inst-pasos">
      <li>Tocá el botón <b>Compartir</b> ${ICONO_COMPARTIR_IOS} (abajo en el centro, o arriba a la derecha en iPad).</li>
      <li>Bajá un poco y elegí <b>Agregar a inicio</b>.</li>
      <li>Tocá <b>Agregar</b>. Después abrila desde el ícono naranja <b>Viajes ACSA</b>.</li>
    </ol>
    <div class="nota">Si no ves el botón Compartir, abrí este enlace en Safari.</div>`;
  const android = `<p class="inst-txt">Instalala desde el menú de Chrome:</p>
    <ol class="inst-pasos">
      <li>Si se abrió dentro de WhatsApp, tocá los tres puntos <b>⋮</b> y elegí <b>Abrir en Chrome</b>.</li>
      <li>En Chrome, tocá los tres puntos <b>⋮</b> arriba a la derecha.</li>
      <li>Elegí <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>, y confirmá con <b>Instalar</b>.</li>
    </ol>
    <div class="nota">Si el menú dice <b>Abrir app</b>, ya la tenés instalada: abrila desde el ícono naranja <b>Viajes ACSA</b>.</div>`;
  const boton = `<p class="inst-txt">Tocá el botón para instalarla en tu celular. Tarda unos segundos.</p><button class="btn" id="in-instalar">Instalar la app</button>`;
  $('#app').innerHTML = `<header class="top"><div class="fila"><span></span><div class="logo"><img src="logo-blanco.svg" alt="ACSA Mining"><span class="ver">v${VERSION_APP}</span></div></div><h1>Instalá la app</h1><div class="sub">Viajes ACSA · Rendición de gastos</div></header>
  <main>
    <div class="inst"><img src="icon-192.png" alt="Ícono de la app" class="inst-ico">
      ${vista.instalada ? listo : esIphone() ? iphone : avisoInstalar ? boton : vista.esperando ? '<p class="inst-txt">Preparando la instalación…</p>' : android}
    </div>
    <button class="enlace" id="in-seguir" style="align-self:center">Usarla sin instalar</button>
  </main>`;
  conectar('#in-instalar', 'click', async () => {
    const e = avisoInstalar; if (!e) return;
    e.prompt();
    const { outcome } = await e.userChoice;
    if (outcome === 'accepted') { avisoInstalar = null; vista.instalada = true; pintar(); }
  });
  conectar('#in-seguir', 'click', () => cambiar(CONFIG ? 'inicio' : 'datos'));
}

// ---------- Arranque ----------
(async function iniciar() {
  DB = await abrirDB();
  CONFIG = (await kvGet('config')) || null;
  if (navigator.storage && navigator.storage.persist) { try { await navigator.storage.persist(); } catch (e) { } }
  if ('serviceWorker' in navigator) {
    let reg = null;
    try { reg = await navigator.serviceWorker.register('sw.js'); } catch (e) { console.warn(e); }
    // Busca una versión nueva al abrir y cada vez que volvés a la app: Android suele dejarla abierta en segundo plano
    // y, al volver, no la carga de nuevo, así que sin esto la versión nueva podía tardar mucho en llegar.
    let ultimaBusqueda = 0;
    const buscarVersion = () => { if (!reg || Date.now() - ultimaBusqueda < 60000) return; ultimaBusqueda = Date.now(); reg.update().catch(() => { }); };
    buscarVersion();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') buscarVersion(); });
    // Al llegar una versión nueva, recarga una vez para usarla. Si estás cargando algo, espera a que vuelvas a Inicio para no perderlo.
    let recargada = false;
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (recargada) return;
      if (vista.nombre === 'inicio' && !capa) { recargada = true; location.reload(); } else actualizacionLista = true;
    });
  }
  const params = new URLSearchParams(location.search);
  if (params.get('compartido')) {
    history.replaceState(null, '', location.pathname);
    if (CONFIG) {
      const f = ((await kvGet('bandeja')) || [])[0];
      if (f) {
        // Arma el camino Inicio > Comprobante recibido, para que Atrás vuelva a Inicio.
        history.replaceState(estado('inicio', {}, 0), ''); pila[0] = 'inicio';
        return ir('asignar');
      }
    }
  }
  // Abierta en el navegador (no instalada): primero, la pantalla para instalarla.
  if (!esApp()) {
    cambiar('instalar', { esperando: !avisoInstalar && !esIphone() });
    if (!avisoInstalar) setTimeout(() => { if (vista.nombre === 'instalar' && vista.esperando) { vista.esperando = false; pintar(); } }, 3000);
    return;
  }
  $('#app').innerHTML = `<div class="portada"><img src="logo-color.svg" alt="ACSA Mining"><p>Aplicación para rendición de gastos de ACSA Mining</p><picture class="mandibula" aria-hidden="true"><source srcset="mandibula-quieta.webp" media="(prefers-reduced-motion: reduce)"><img src="mandibula.webp" alt="" width="160" height="138"></picture><span class="portada-ver">Versión ${VERSION_APP}</span></div>`;
  setTimeout(() => cambiar(CONFIG ? 'inicio' : 'datos'), 4000);
})();
