// オフラインでも使えるように、ファイルを キャッシュする
const VERSION = 'yomi-v21';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'multi.js', '../handwriting.js', '../helpers.js', '../common.js', '../profiles.js', '../ruby.js', '../more.js', '../data/furigana.json', '../data/words.json', '../data/special.json', 'manifest.webmanifest',
  '../data/kanji.json', '../data/strokes.json', '../data/extras.json', '../data/kana-strokes.json',
  '../icons/icon-180.png', '../icons/icon-192.png', '../icons/icon-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
// 同じ サイトの ほかの アプリの キャッシュは けさない
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('yomi-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
});
