// 共用頁面框架：標題列（可選返回鍵）＋內容區
// fill: true 時內容區撐滿標題列以下的整個螢幕高度（不捲動整頁）
export function renderPage({ title, back = false, content = '', fill = false }) {
  const app = document.getElementById('app');
  app.classList.toggle('app-fill', fill);
  app.innerHTML = `
    <header class="app-header">
      ${back ? '<a class="back-btn" href="#/home" aria-label="返回首頁">‹</a>' : ''}
      <h1>${title}</h1>
    </header>
    <main class="page">${content}</main>
  `;
  return app.querySelector('.page');
}
