// PHYSICA CORE service worker: 앱 화면을 기기에 저장해 두고(오프라인 실행), 새 버전은 온라인일 때 먼저 받아 와요.
const VERSION = 'core-1.8.0';
const CACHE = 'physica-' + VERSION;
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-180.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('physica-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // AI(Gemini) 요청 등 외부 요청은 그대로 통과

  // 화면(HTML)은 온라인이면 항상 최신 버전, 오프라인이면 저장해 둔 버전
  if (req.mode === 'navigate' || url.pathname.endsWith('/index.html')) {
    e.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true }).then(r => r || caches.match('./', { ignoreSearch: true })))
    );
    return;
  }

  // 나머지(아이콘 등)는 저장해 둔 것을 먼저 사용
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
      return res;
    }))
  );
});
