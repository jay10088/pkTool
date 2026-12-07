const CACHE_NAME = 'pwa-cache-v15';
// PokeAPI 資料與圖片：內容幾乎不變，獨立快取，App 升版時不清除
const API_CACHE = 'pokeapi-cache';
const SPRITE_CACHE = 'pokeapi-sprites';
// HOME 精緻圖每張約 130 KB，獨立存放並限制張數，避免佔用過多空間
const HOME_SPRITE_CACHE = 'pokeapi-sprites-home';
const HOME_SPRITE_LIMIT = 300;
const KEEP_CACHES = [CACHE_NAME, API_CACHE, SPRITE_CACHE, HOME_SPRITE_CACHE];
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/core/router.js',
  './js/core/storage.js',
  './js/core/layout.js',
  './js/core/pokeapi.js',
  './js/core/poke-pager.js',
  './js/core/forms.js',
  './js/core/shiny-collection.js',
  './js/modules/registry.js',
  './js/modules/home.js',
  './js/modules/dex.js',
  './js/modules/shiny.js',
  './js/modules/shiny-lists.js',
  './js/modules/eggs.js',
  './js/modules/calc.js',
  './data/champions-versions.json',
  './manifest.json',
  './icons/icon.svg' // 若 icon.svg 放在根目錄，請改為 './icon.svg'
];

// 安裝階段：寫入新版靜態快取
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    })
  );
});

// 啟動階段：自動清除舊版快取（如 v1）
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => !KEEP_CACHES.includes(name))
          .map((name) => caches.delete(name))
      );
    }).then(() => self.clients.claim())
  );
});

// 請求攔截
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // PokeAPI 資料：快取優先，沒有再抓並存起來
  if (url.hostname === 'pokeapi.co') {
    event.respondWith(cacheFirst(request, API_CACHE));
    return;
  }

  // PokeAPI 圖片（託管在 GitHub）
  if (url.hostname === 'raw.githubusercontent.com' && url.pathname.startsWith('/PokeAPI/')) {
    const isHome = url.pathname.includes('/other/home/');
    event.respondWith(isHome
      ? cacheFirst(request, HOME_SPRITE_CACHE, HOME_SPRITE_LIMIT)
      : cacheFirst(request, SPRITE_CACHE));
    return;
  }

  // App 本身的檔案：網路優先（有網路時一律拿最新版），離線時才讀快取
  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(request, CACHE_NAME));
  }
});

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request, cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  // 只存成功的回應；<img> 跨網域請求會是 opaque（status 0），也存
  if (response.ok || response.type === 'opaque') {
    cache.put(request, response.clone())
      .then(() => maxEntries && trimCache(cache, maxEntries));
  }
  return response;
}

// 超過上限時，從最早存入的開始刪除
async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  const excess = keys.length - maxEntries;
  for (let i = 0; i < excess; i++) {
    await cache.delete(keys[i]);
  }
}
