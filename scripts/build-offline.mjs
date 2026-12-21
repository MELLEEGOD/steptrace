import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = 'dist';
const html = await readFile(join(root, 'index.html'), 'utf8');
await mkdir(join(root, 'teacher'), { recursive: true });
await writeFile(join(root, 'teacher.html'), html);
await writeFile(join(root, 'teacher', 'index.html'), html);
const assets = await readdir(join(root, 'assets'), { recursive: true, withFileTypes: true });
const files = assets.filter(file => file.isFile()).map(file => '/' + join(file.parentPath ?? file.path, file.name).slice(root.length + 1).replaceAll('\\', '/')).sort();
const version = 'steptrace-' + createHash('sha256').update(html + JSON.stringify(files)).digest('hex').slice(0, 16);
const serviceWorker = `
const CACHE = ${JSON.stringify(version)};
const FILES = ${JSON.stringify(['/', ...files])};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('steptrace-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && ['/', '/teacher', '/teacher/'].includes(url.pathname)) {
    event.respondWith(fetch(request).then(response => response.ok ? response : caches.match('/')).catch(() => caches.match('/')));
  } else if (FILES.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname)).then(response => response || fetch(request)));
  }
});
`;
await writeFile(join(root, 'sw.js'), serviceWorker);
