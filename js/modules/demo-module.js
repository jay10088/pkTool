export default function() {
  document.getElementById('app').innerHTML = `
    <h1>歡迎使用 PWA</h1>
    <p>這是使用 Hash 路由的範例頁面</p>
    <button onclick="Storage.get('test')">取得儲存資料</button>
  `;
}