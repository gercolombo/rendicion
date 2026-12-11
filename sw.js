// Service worker: guarda la app para usarla sin señal y recibe archivos compartidos (Android).
const VERSION = 'rendicion-v20b';
const ARCHIVOS = [
  './', './index.html', './app.js', './manifest.webmanifest',
  './pdf-lib.min.js', './pdfjs.min.js', './pdfjs.worker.min.js',
  './logo-blanco.svg', './logo-color.svg', './logo-planilla.png',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  './mandibula.webp', './mandibula-quieta.webp'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Bandeja de archivos compartidos, en IndexedDB (misma base que la app).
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

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/compartir')) {
    e.respondWith((async () => {
      const form = await e.request.formData();
      const files = form.getAll('archivos').filter(f => f && f.size);
      const lista = [];
      for (const f of files) lista.push({ nombre: f.name, tipo: f.type, blob: f });
      const db = await abrirDB();
      await new Promise((res, rej) => {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(lista, 'bandeja');
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
      });
      return Response.redirect('./?compartido=1', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))
  );
});
