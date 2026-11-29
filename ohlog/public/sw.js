// 수업일지 서비스 워커 — 화면 파일(앱 틀)을 폰에 보관해 켤 때 인터넷을 기다리지 않고 바로 띄운다.
//   · 화면 파일: 보관본을 바로 주고, 뒤에서 새로 받아 비교 → 바뀌었으면 통째로 바꾸고 화면에 'updated' 를 알린다
//     (앱이 알림을 받으면 작성 중이 아닐 때 다시 열어 새 버전으로 바뀐다 — app.js 의 서비스 워커 부분).
//   · 그 밖의 것(/api/*, Firebase·구글 로그인, 아이콘 등)은 손대지 않는다(그대로 인터넷).
// 이 파일 자체는 _headers 에서 보관 금지라 브라우저가 늘 새로 받는다.
const CACHE = 'classlog-shell-v1';
const SHELL = ['/', '/app.js', '/firebase-config.js', '/theme.css', '/admin-sky.css', '/ohlog.css', '/kaka-skin.css'];
const keyOf = (url) => { const u = new URL(url); return u.pathname === '/index.html' ? '/' : u.pathname; };

async function fetchAll() {
  const res = await Promise.all(SHELL.map((p) => fetch(p, { cache: 'no-store' })));
  if (res.some((r) => !r.ok)) throw new Error('shell fetch failed');
  return Promise.all(res.map(async (r, i) => [SHELL[i], await r.text(), r.headers.get('content-type') || '']));
}
async function store(files) {
  const c = await caches.open(CACHE);
  await Promise.all(files.map(([p, body, type]) => c.put(p, new Response(body, { headers: { 'content-type': type } }))));
}

self.addEventListener('install', (e) => {
  e.waitUntil(fetchAll().then(store).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// 뒤에서 새 버전 확인. 먼저 작은 버전값(/api/version — 화면 파일 내용으로 만든 값)만 보고, 달라졌을 때만
// 화면 파일을 한꺼번에 받아 다 성공해야 바꾼다(옛 파일·새 파일이 섞이지 않게).
let running = null;
const VKEY = '/__shell-version';
async function serverVersion() {
  const r = await fetch('/api/version', { cache: 'no-store' });
  return r.ok ? (await r.json()).v : null;
}
function refresh(force = false) {
  // 강제(앱이 버전 차이를 알아챔)인데 켤 때의 일반 확인이 돌고 있으면, 그 결과('그대로')를 그대로 주지 말고 끝난 뒤 다시 받는다
  if (running) return force ? running.then(() => refresh(true)) : running;
  running = (async () => {
    try {
      const c = await caches.open(CACHE);
      const v = await serverVersion().catch(() => null);
      const had = await c.match(VKEY);
      if (!force && v && had && (await had.text()) === v) return false; // 그대로
      const files = await fetchAll();
      let changed = false;
      for (const [p, body] of files) {
        const old = await c.match(p);
        if (!old || (await old.text()) !== body) { changed = true; break; }
      }
      if (changed) await store(files);
      if (v) await c.put(VKEY, new Response(v));
      if (changed) for (const cl of await self.clients.matchAll({ type: 'window' })) cl.postMessage({ type: 'updated' });
      return changed;
    } catch { return false; } finally { running = null; }
  })();
  return running;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const key = req.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html') ? '/' : keyOf(req.url);
  if (!SHELL.includes(key)) return;
  e.respondWith((async () => {
    const hit = await caches.match(key);
    if (hit) {
      if (req.mode === 'navigate') e.waitUntil(refresh()); // 켤 때마다 뒤에서 새 버전 확인
      return hit;
    }
    return fetch(req);
  })());
});

// 앱이 새 버전을 알아챘을 때(/api/version) 보관본을 바로 새로 받게 한다 → 끝나면 답한다
self.addEventListener('message', (e) => {
  if (e.data?.type === 'check') { e.waitUntil(refresh()); return; } // 앱을 다시 볼 때(홈 화면 앱은 메모리에서 되살아나기만 함)
  if (e.data?.type !== 'refresh') return;
  e.waitUntil(refresh(true).then((changed) => e.ports[0]?.postMessage({ changed })));
});
