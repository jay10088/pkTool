import { renderPage } from '../core/layout.js';
import { boards } from './registry.js';

export default function () {
  const tiles = boards.map((b) => `
    <a class="tile" href="#/${b.id}">
      <span class="tile-icon" aria-hidden="true">${b.icon}</span>
      <span class="tile-title">${b.title}</span>
      <span class="tile-desc">${b.desc}</span>
    </a>
  `).join('');

  renderPage({
    title: 'pkTool',
    content: `<nav class="tile-grid">${tiles}</nav>
              <p class="home-footer"><a href="#/about">關於・資料來源與授權</a></p>`,
  });
}
