// 共用頁面框架：標題列（可選返回鍵）＋內容區
// back: true 返回首頁，或給字串指定返回的網址（例如 '#/shiny'）
// fill: true 時內容區撐滿標題列以下的整個螢幕高度（不捲動整頁）
// 有返回鍵的頁面（首頁以外）右上角另有回到首頁的房子
const HOME_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.5 9v11h5v-6h3v6h5V9" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';

export function renderPage({ title, back = false, content = '', fill = false }) {
  const backHref = typeof back === 'string' ? back : '#/home';
  const app = document.getElementById('app');
  app.classList.toggle('app-fill', fill);
  app.innerHTML = `
    <header class="app-header">
      ${back ? `<a class="back-btn" href="${backHref}" aria-label="返回">‹</a>` : ''}
      <h1>${title}</h1>
      ${back ? `<a class="home-btn" href="#/home" aria-label="回到首頁">${HOME_ICON}</a>` : ''}
    </header>
    <main class="page">${content}</main>
  `;
  return app.querySelector('.page');
}
