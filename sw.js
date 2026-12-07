const CACHE_NAME = 'pwa-cache-v2';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/core/router.js',
  './js/core/storage.js',
  './js/modules/demo-module.js',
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
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    }).then(() => self.clients.claim())
  );
});

// 請求攔截：優先讀取快取，沒有再走網路
self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((response) => {
      return response || fetch(event.request);
    })
  );
});