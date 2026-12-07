import { Router } from './core/router.js';
import { boards } from './modules/registry.js';

const router = new Router('#/home');
router.addRoute('#/home', 'home');
boards.forEach((b) => router.addRoute(`#/${b.id}`, b.file));
router.addRoute('#/about', 'about');
router.init();

// 註冊 Service Worker（離線快取 / 可安裝）
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.error('Service Worker 註冊失敗：', err);
    });
  });
}
