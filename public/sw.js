// Service worker (2026-12-12): страница и код — сначала сеть (игра сама обновляется), картинки/шрифты/звуки —
// сначала кэш, а сеть проверяется не чаще раза за запуск на файл. Раньше КАЖДЫЙ запрос шёл в сеть с no-cache:
// анимация «Подопытных» (25 картинок × 8 раз/с) давала ~200 запросов/с → GitHub Pages ограничивал доступ
// («подождите пару минут»), картинки становились «?», игра зависала.
const CACHE = 'magic-apocalypse-v13';
const checked = new Set();

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const isAsset = (url) => /\.(webp|png|jpg|jpeg|gif|woff2?|ttf|mp3|ogg|wav|json)$/i.test(url.pathname);

function refresh(req) {
  return fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (!isAsset(url)) {
    // страница, js, css: сеть, без сети — кэш
    e.respondWith(refresh(req).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }
  // картинки и шрифты: кэш сразу; в фоне — одна проверка за запуск
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => {
    if (hit) {
      if (!checked.has(url.pathname)) { checked.add(url.pathname); refresh(req).catch(() => {}); }
      return hit;
    }
    checked.add(url.pathname);
    return refresh(req);
  }));
});
