// オフラインでも使えるように、ファイルを キャッシュする
const VERSION = 'kanji-v20';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'handwriting.js', 'helpers.js', 'common.js', 'profiles.js', 'ruby.js', 'more.js', 'drill/', 'drill/index.html', 'drill/drill.css', 'drill/app.js', 'drill/questions.js', 'drill/typing.js', 'drill/stats.js', 'drill/readings.js', 'drill/sentences.js', 'drill/questions-grade.js', 'data/kana-strokes.json', 'data/furigana.json', 'data/special.json', 'manifest.webmanifest',
  'data/kanji.json', 'data/strokes.json', 'data/extras.json',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
// 同じ サイトの ほかの アプリの キャッシュは けさない
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('kanji-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
});
