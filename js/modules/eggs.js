import { renderPage } from '../core/layout.js';

export default function () {
  renderPage({
    title: '蛋種清單',
    back: true,
    content: `
      <section class="card">
        <p class="placeholder">此板塊建置中。</p>
      </section>
    `,
  });
}
