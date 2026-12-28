import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const version = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version;
const google = process.env.VITE_GOOGLE ?? 'https://oauth2.googleapis.com https://www.googleapis.com';

/** Lets the phone version open without internet: every file is kept on the phone, and swapped all at once. */
const offline: Plugin = {
  name: 'offline',
  transformIndexHtml: (html) => html.replace('%GOOGLE%', google),
  generateBundle(_, bundle) {
    const files = ['./', ...readdirSync('phone/public').map((f) => `./${f}`), ...Object.keys(bundle).filter((f) => f !== 'index.html').map((f) => `./${f}`)];
    const mark = createHash('sha256');
    for (const f of Object.values(bundle)) mark.update(f.type === 'chunk' ? f.code : f.source);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const NAME = 'lifeos-${mark.digest('hex').slice(0, 12)}';
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((n) => n.startsWith('lifeos-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request.mode === 'navigate' ? './' : e.request, { cacheName: NAME }).then((r) => r ?? fetch(e.request)));
});
` });
  },
};

export default defineConfig({
  root: 'phone',
  base: './',
  plugins: [react(), offline],
  define: { __VERSION__: JSON.stringify(version) },
  build: { target: 'es2022', outDir: '../dist-phone', emptyOutDir: true },
});
