// 封神演義：封神戰棋 — 離線快取
const CACHE_NAME = 'hoshin-srpg-v83';
const NAV_TIMEOUT_MS = 2500;
// v31: with no cache at all, also cap the network wait; on timeout serve a waiting page
// (auto-retries) while the real download continues in the background into the cache.
const NAV_NOCACHE_TIMEOUT_MS = 20000;
const FALLBACK_HTML = '<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>fallback</title></head>'
  + '<body style="margin:0;background:#1E1B2E;color:#e8e2ff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center">'
  + '<div style="padding:24px;max-width:340px"><div style="font-size:56px">&#9876;&#65039;</div>'
  + '<h1 style="font-size:20px;color:#f0b429;margin:12px 0 8px">封神演義：封神戰棋</h1>'
  + '<p style="font-size:14px;line-height:1.7;color:#c9c2e8">網路連線較慢，遊戲還在下載中。<br>下載會在背景繼續，完成後將自動重新開啟；<br>也可以保持這個畫面，稍候點下方按鈕。</p>'
  + '<button onclick="location.reload()" style="margin-top:10px;background:#5b4bc4;color:#fff;border:0;border-radius:10px;padding:12px 22px;font-size:15px">重新載入</button>'
  + '<p style="font-size:12px;color:#9d94c4;margin-top:14px">若已連上穩定 Wi-Fi，請稍候片刻再試。</p></div>'
  + '<script>setTimeout(function(){location.reload();},45000);</' + 'script></body></html>';
const CORE_ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg'];
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting()));
  // v32: 圖片資產 assets.js 另外 best-effort 預快取（不併入 CORE addAll）：
  // 下載慢或失敗都不會讓核心安裝失敗；成功後離線開啟也有完整圖片。
  // 若此次沒快取到，頁面實際載入 assets.js 時 runtime handler 也會順手存入快取。
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => Promise.allSettled([cache.add('./assets.js'), cache.add('./maps.js'), cache.add('./objects.js'), cache.add('./frames1.js'), cache.add('./frames2.js'), cache.add('./music1.js'), cache.add('./music2.js'), cache.add('./music3.js'), cache.add('./music4.js')])).catch(() => {}));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cached = await caches.match('./index.html');
      // v31-fix: respond with the network response as soon as headers arrive (body streams
      // progressively to the page); write the cache copy in parallel via waitUntil.
      // The old chain awaited cache.put() inside .then(), so the navigate response was
      // held hostage until the full body had downloaded - the actual splash hang.
      const network = fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy)).catch(() => {}));
        }
        return response;
      });
      // 慢網路逾時先用快取開啟，網路在背景跑完後更新快取，下次開啟即新版
      event.waitUntil(network.catch(() => {}));
      if (!cached) {
        try {
          return await Promise.race([
            network,
            new Promise((resolve) => setTimeout(() => resolve(new Response(FALLBACK_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })), NAV_NOCACHE_TIMEOUT_MS))
          ]);
        } catch (e) {
          return new Response(FALLBACK_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }
      }
      try {
        return await Promise.race([
          network,
          new Promise((resolve) => setTimeout(() => resolve(cached), NAV_TIMEOUT_MS))
        ]);
      } catch (e) {
        return cached;
      }
    })());
    return;
  }
  event.respondWith(caches.match(request).then((cached) => {
    const network = fetch(request).then((response) => {
      if (response.ok || response.type === 'opaque') {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    }).catch(() => cached);
    return cached || network;
  }));
});
