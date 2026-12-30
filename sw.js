const NAME = 'lifeos-f7d11f650718';
const FILES = ["./","./app.webmanifest","./icon-180.png","./icon-512.png","./assets/index-BF0QI9ZO.js","./assets/barcode-Dk3mzwJd.js","./assets/jsQR-CyBDTiVT.js","./assets/plain-foods-D8VvdmUU.js","./assets/body3d-D6rnEk-Z.bin","./assets/index-C9-bomx7.css","./assets/manrope-cyrillic-wght-normal-CxyjsQmI.woff2","./assets/manrope-extra-wght-normal-3zZWPSWo.woff2","./assets/manrope-greek-wght-normal-v5EedjdI.woff2","./assets/manrope-latin-ext-wght-normal-pZew50i2.woff2","./assets/manrope-latin-wght-normal-DJf-PKTH.woff2","./assets/manrope-vietnamese-wght-normal-DbIfQeFN.woff2","./assets/oxanium-extra-wght-normal-MWp9w_vT.woff2","./assets/oxanium-latin-ext-wght-normal-Dx3HPkKR.woff2","./assets/oxanium-latin-wght-normal-Ba4NePdG.woff2","./assets/zxing_reader-xXr49bmf.wasm"];
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((n) => n.startsWith('lifeos-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request.mode === 'navigate' ? './' : e.request, { cacheName: NAME }).then((r) => r ?? fetch(e.request)));
});
