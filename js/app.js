import { Router } from './core/router.js';
import { boards } from './modules/registry.js';

const router = new Router('#/home');
router.addRoute('#/home', 'home');
boards.forEach((b) => router.addRoute(`#/${b.id}`, b.file));
router.addRoute('#/about', 'about');
router.init();

// 註冊 Service Worker（離線快取 / 可安裝）
// App 一直開著（手機切到背景再回來）時，新版的 JS 會在換頁時載入、CSS 卻還是舊的，畫面會亂掉。
// 所以：回到前景或換頁時檢查有沒有新版 Service Worker；新版接手後自動重新整理，整頁換成同一版。
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    let registration;
    try {
      registration = await navigator.serviceWorker.register('./sw.js');
    } catch (err) {
      console.error('Service Worker 註冊失敗：', err);
      return;
    }
    // 第一次安裝（原本沒有 Service Worker 控制）時不用重新整理
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });
    let lastCheck = 0;
    const checkUpdate = () => {
      if (Date.now() - lastCheck < 30_000) return; // 30 秒內不重複檢查
      lastCheck = Date.now();
      registration.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
    window.addEventListener('hashchange', checkUpdate);
  });
}
