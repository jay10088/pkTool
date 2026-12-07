import { renderPage } from '../core/layout.js';
import { mountPokePager } from '../core/poke-pager.js';
import { withForms } from '../core/forms.js';
import { openPokeDetail } from '../core/poke-detail.js';
import { loadGames, loadDexSpecies } from '../core/game-dexes.js';
import { spriteUrl } from '../core/pokeapi.js';

// 全國圖鑑固定放第一格；其餘由 PokeAPI 的遊戲資料產生（最新作在前）
const NATIONAL = {
  id: 'national',
  title: '全國圖鑑',
  desc: '全部寶可夢',
  dexes: ['national'],
  versionGroups: null, // 形態不依遊戲篩選
};

// 緊接在全國圖鑑之後、固定位置的遊戲；其餘依世代由新到舊（同世代依推出順序由新到舊）
const PINNED = ['champions'];

function sortGames(games) {
  const pinned = PINNED.map((id) => games.find((g) => g.id === id)).filter(Boolean);
  const rest = games
    .filter((g) => !PINNED.includes(g.id))
    .sort((a, b) => b.generation - a.generation || b.order - a.order);
  return [...pinned, ...rest];
}

export default async function ({ params = [] } = {}) {
  const id = params[0];
  if (!id) {
    renderMenu();
    return;
  }
  if (id === NATIONAL.id) {
    renderList(NATIONAL);
    return;
  }

  const page = renderPage({ title: '圖鑑', back: '#/dex' });
  try {
    const game = (await loadGames()).find((g) => g.id === id);
    if (!page.isConnected) return;
    if (game) renderList(game);
    else page.innerHTML = '<section class="card"><p class="placeholder">找不到這個圖鑑。</p></section>';
  } catch (err) {
    console.error(err);
    page.innerHTML = '<section class="card"><p class="placeholder">無法取得資料，請檢查網路後重試</p></section>';
  }
}

// 選單：全國圖鑑 + 各遊戲（由新到舊）
async function renderMenu() {
  const page = renderPage({
    title: '圖鑑',
    back: true,
    content: `<nav class="tile-grid is-compact" data-ref="tiles">${tileHtml(NATIONAL)}</nav>
              <p class="placeholder dex-menu-status" data-ref="status">載入遊戲清單…</p>`,
  });
  const tiles = page.querySelector('[data-ref="tiles"]');
  const status = page.querySelector('[data-ref="status"]');

  let games;
  try {
    games = sortGames(await loadGames());
  } catch (err) {
    console.error(err);
    status.textContent = '無法取得遊戲清單，請檢查網路後重試';
    return;
  }
  if (!page.isConnected) return;
  status.remove();
  tiles.insertAdjacentHTML('beforeend', games.map(tileHtml).join(''));

  // 每格的圖示（該圖鑑的第一隻）與種數
  [NATIONAL, ...games].forEach((list) => {
    loadDexSpecies(list.dexes)
      .then((species) => {
        const tile = tiles.querySelector(`[data-list="${list.id}"]`);
        if (!tile || !species.length) return;
        tile.querySelector('.tile-icon').innerHTML = `<img src="${spriteUrl(species[0].id)}" alt="" width="96" height="96">`;
        tile.querySelector('.tile-progress').textContent = `${species.length} 種`;
      })
      .catch(() => { /* 離線且未快取時不顯示 */ });
  });
}

function tileHtml(list) {
  return `
    <a class="tile" href="#/dex/${list.id}" data-list="${list.id}">
      <span class="tile-icon" aria-hidden="true"></span>
      <span class="tile-title">${list.title}</span>
      <span class="tile-desc">${list.desc}</span>
      <span class="tile-progress"></span>
    </a>
  `;
}

// 某個圖鑑的格線：依該遊戲的圖鑑順序，點一下顯示資訊卡
function renderList(list) {
  const page = renderPage({ title: `圖鑑・${list.title}`, back: '#/dex', fill: true });

  mountPokePager(page, {
    pageKey: `dex-page:${list.id}`,
    formsKey: `dex-forms:${list.id}`,
    onCellClick: (item) => openPokeDetail(item),
    loadItems: async ({ forms, setStatus }) => {
      const species = await loadDexSpecies(list.dexes);
      if (!forms) return species;
      return withForms(species, {
        versionGroups: list.versionGroups || undefined,
        onProgress: (done, total) => setStatus(`載入形態資料… ${done} / ${total}`),
      });
    },
  });
}
