import { renderPage } from '../core/layout.js';
import { AppStorage } from '../core/storage.js';
import { listAll, getSpecies, localName, idFromUrl, spriteUrl } from '../core/pokeapi.js';

const PER_PAGE = 30; // 6 欄 × 5 列
const PAGE_KEY = 'dex-page';
const STYLE_KEY = 'dex-sprite-style'; // 'default'（小圖）或 'home'（精緻）

export default async function () {
  let style = AppStorage.get(STYLE_KEY) === 'home' ? 'home' : 'default';

  const page = renderPage({
    title: '圖鑑',
    back: true,
    fill: true,
    content: `
      <div class="dex-options">
        <span class="dex-options-label">圖片</span>
        <div class="segmented" role="radiogroup" aria-label="圖片樣式">
          <button role="radio" data-style="default">小圖</button>
          <button role="radio" data-style="home">精緻</button>
        </div>
      </div>
      <div class="dex-toolbar">
        <button class="dex-nav" id="dex-prev" aria-label="上一頁">‹</button>
        <span class="dex-indicator" id="dex-indicator">載入中…</span>
        <button class="dex-nav" id="dex-next" aria-label="下一頁">›</button>
      </div>
      <div class="dex-pager" id="dex-pager"></div>
    `,
  });
  page.classList.add('page-dex');

  const pager = page.querySelector('#dex-pager');
  const indicator = page.querySelector('#dex-indicator');
  const styleButtons = [...page.querySelectorAll('[data-style]')];

  function syncStyleUI() {
    styleButtons.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.style === style)));
    pager.classList.toggle('is-pixel', style === 'default');
  }
  syncStyleUI();

  let species;
  try {
    // 全國圖鑑順序 = 物種 id 順序；不含地區型態等其他樣子
    species = (await listAll('pokemon-species'))
      .map((s) => ({ id: idFromUrl(s.url), name: s.name }))
      .sort((a, b) => a.id - b.id);
  } catch (err) {
    indicator.textContent = '無法取得圖鑑資料，請檢查網路後重試';
    console.error(err);
    return;
  }

  // 頁面已離開（使用者在載入時按了返回）就不再繼續
  if (!pager.isConnected) return;

  const totalPages = Math.ceil(species.length / PER_PAGE);
  const filled = new Set();

  pager.innerHTML = Array.from({ length: totalPages }, (_, i) =>
    `<section class="dex-page" data-page="${i}"></section>`
  ).join('');
  const pages = [...pager.children];

  // 建立某頁的格子；名稱先顯示編號，繁中名稱抓到後再替換。
  // 圖片網址先放在 data-src，由 loadImages 決定何時真正載入。
  function fillPage(index) {
    if (index < 0 || index >= totalPages || filled.has(index)) return;
    filled.add(index);

    const items = species.slice(index * PER_PAGE, (index + 1) * PER_PAGE);
    pages[index].innerHTML = items.map((s) => `
      <div class="dex-cell" data-id="${s.id}">
        <img alt="" width="96" height="96" decoding="async">
        <span class="dex-name">#${String(s.id).padStart(4, '0')}</span>
      </div>
    `).join('');

    items.forEach((s) => {
      getSpecies(s.id)
        .then((data) => {
          const el = pages[index].querySelector(`[data-id="${s.id}"] .dex-name`);
          if (el) el.textContent = localName(data.names, s.name);
        })
        .catch(() => { /* 保留編號，下次進入頁面會重試 */ });
    });
  }

  // 載入某頁的圖片（依目前樣式）；已是正確網址就不重抓
  function loadImages(index) {
    if (!filled.has(index)) return;
    pages[index].querySelectorAll('.dex-cell').forEach((cell) => {
      const img = cell.querySelector('img');
      const url = spriteUrl(Number(cell.dataset.id), style);
      if (img.getAttribute('src') !== url) img.src = url;
    });
  }

  let current = -1;
  function setCurrent(index, force = false) {
    if (index === current && !force) return;
    current = index;

    // 左右兩頁先建好格子與名稱，滑動時不會看到空白
    [index, index - 1, index + 1].forEach(fillPage);
    loadImages(index);
    // 小圖很輕，相鄰頁一併載入；精緻圖每頁約 4 MB，只載目前這頁
    if (style === 'default') {
      loadImages(index - 1);
      loadImages(index + 1);
    }

    const from = index * PER_PAGE;
    const to = Math.min(from + PER_PAGE, species.length);
    indicator.textContent = `${index + 1} / ${totalPages}　·　No.${species[from].id}–${species[to - 1].id}`;
    page.querySelector('#dex-prev').disabled = index === 0;
    page.querySelector('#dex-next').disabled = index === totalPages - 1;
    AppStorage.set(PAGE_KEY, index);
  }

  function goTo(index, smooth = true) {
    const target = Math.max(0, Math.min(totalPages - 1, index));
    pager.scrollTo({ left: target * pager.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
    setCurrent(target);
  }

  // 左右滑動（scroll-snap）時更新目前頁碼
  let ticking = false;
  pager.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      setCurrent(Math.round(pager.scrollLeft / pager.clientWidth));
    });
  }, { passive: true });

  page.querySelector('#dex-prev').addEventListener('click', () => goTo(current - 1));
  page.querySelector('#dex-next').addEventListener('click', () => goTo(current + 1));

  styleButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.style === style) return;
      style = btn.dataset.style;
      AppStorage.set(STYLE_KEY, style);
      syncStyleUI();
      // 其他已建立頁面的舊圖清掉，滑過去時再依新樣式載入
      filled.forEach((i) => {
        if (i !== current) pages[i].querySelectorAll('img').forEach((img) => img.removeAttribute('src'));
      });
      setCurrent(current, true);
    });
  });

  // 回到上次看的頁
  const saved = Number(AppStorage.get(PAGE_KEY)) || 0;
  goTo(saved, false);
}
