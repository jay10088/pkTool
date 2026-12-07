// 共用的寶可夢分頁格線：一頁 30 格（6 × 5），左右滑動換頁，含小圖／精緻切換與形態開關。
// 圖鑑、色違收集等板塊都用這個元件。
import { AppStorage } from './storage.js';
import { getSpecies, localName, spriteUrl, mapLimit } from './pokeapi.js';

const PER_PAGE = 30;
const STYLE_KEY = 'dex-sprite-style'; // 全站共用：'default'（小圖）或 'home'（精緻）

/**
 * 清單中的一項。id 是 pokemon id（一般樣子 = 全國圖鑑編號；形態 > 10000），
 * 圖片與收集紀錄都以它為準。
 * @typedef {{ id:number, name:string, speciesId?:number, formName?:string, note?:string }} PokeItem
 */

/**
 * @param {HTMLElement} root 放置元件的容器（renderPage 回傳的 .page，搭配 fill: true）
 * @param {object} options
 * @param {(ctx:{forms:boolean, setStatus:(text:string)=>void}) => Promise<PokeItem[]>} options.loadItems
 *   依顯示順序回傳清單；forms 為 true 時應包含地區型態／特殊形態
 * @param {string} options.pageKey 記住目前頁碼用的儲存鍵
 * @param {string} [options.formsKey] 記住形態開關用的儲存鍵；有給才顯示開關（每個板塊各自獨立）
 * @param {boolean} [options.shiny] 是否顯示色違圖
 * @param {(item:PokeItem) => string} [options.cellClass] 每格額外的 class
 * @param {(item:PokeItem, cell:HTMLElement) => void} [options.onCellClick] 點擊某格
 * @param {(items:PokeItem[]) => void} [options.onReady] 清單載入完成（每次重新載入都會呼叫）
 * @param {string} [options.footer] 格線下方的一行 HTML（資料來源標註等）
 */
export function mountPokePager(root, options) {
  const {
    loadItems, pageKey, formsKey, shiny = false,
    cellClass = () => '', onCellClick, onReady, footer = '',
  } = options;
  let style = AppStorage.get(STYLE_KEY) === 'home' ? 'home' : 'default';
  // 形態預設開啟，使用者關掉後才記住關閉
  let forms = formsKey ? AppStorage.get(formsKey) !== false : false;

  root.classList.add('page-dex');
  root.insertAdjacentHTML('beforeend', `
    <div class="dex-options">
      <span class="dex-info" data-ref="info"></span>
      <button class="icon-btn" data-ref="search-open" aria-label="搜尋">🔍</button>
      ${formsKey ? '<button class="chip" data-ref="forms" aria-pressed="false">形態</button>' : ''}
      <div class="segmented" role="radiogroup" aria-label="圖片樣式">
        <button role="radio" data-style="default">小圖</button>
        <button role="radio" data-style="home">精緻</button>
      </div>
    </div>
    <div class="dex-search" data-ref="search" hidden>
      <div class="dex-search-bar">
        <input type="search" data-ref="search-input" placeholder="輸入名稱或編號" enterkeyhint="search" autocomplete="off">
        <button class="icon-btn" data-ref="search-close" aria-label="關閉搜尋">✕</button>
      </div>
      <div class="dex-search-status" data-ref="search-status"></div>
      <ul class="dex-search-results" data-ref="search-results"></ul>
    </div>
    <div class="dex-toolbar">
      <button class="dex-nav" data-ref="prev" aria-label="上一頁">‹</button>
      <button class="dex-indicator" data-ref="indicator" aria-label="輸入頁碼跳頁">載入中…</button>
      <form class="dex-jump" data-ref="jump" hidden>
        <input type="number" inputmode="numeric" min="1" data-ref="jump-input" aria-label="頁碼">
        <span data-ref="jump-total"></span>
      </form>
      <button class="dex-nav" data-ref="next" aria-label="下一頁">›</button>
    </div>
    <div class="dex-pager" data-ref="pager"></div>
    ${footer ? `<footer class="dex-credit">${footer}</footer>` : ''}
  `);

  const $ = (ref) => root.querySelector(`[data-ref="${ref}"]`);
  const pager = $('pager');
  const indicator = $('indicator');
  const formsButton = $('forms');
  const styleButtons = [...root.querySelectorAll('[data-style]')];

  let items = [];
  let itemById = new Map();
  let pages = [];
  let totalPages = 0;
  let current = -1;
  let filled = new Set();
  let loadToken = 0;
  const names = new Map(); // speciesId → 繁中名稱（搜尋用；翻頁時順便收集）

  function syncStyleUI() {
    styleButtons.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.style === style)));
    pager.classList.toggle('is-pixel', style === 'default');
    formsButton?.setAttribute('aria-pressed', String(forms));
  }

  // 建立某頁的格子；名稱先顯示編號，繁中名稱抓到後再替換。
  // 圖片網址由 loadImages 決定何時真正載入。
  function fillPage(index) {
    if (index < 0 || index >= totalPages || filled.has(index)) return;
    filled.add(index);

    const slice = items.slice(index * PER_PAGE, (index + 1) * PER_PAGE);
    pages[index].innerHTML = slice.map((s) => {
      const speciesId = s.speciesId ?? s.id;
      return `
        <div class="dex-cell ${cellClass(s)}" data-id="${s.id}">
          <img alt="" width="96" height="96" decoding="async">
          <span class="dex-name" data-species="${speciesId}">#${String(speciesId).padStart(4, '0')}</span>
          ${s.formName ? `<span class="dex-sub">${s.formName}</span>` : ''}
          ${s.note ? `<span class="dex-note">${s.note}</span>` : ''}
        </div>
      `;
    }).join('');

    const speciesIds = [...new Set(slice.map((s) => s.speciesId ?? s.id))];
    speciesIds.forEach((speciesId) => {
      getSpecies(speciesId)
        .then((data) => {
          const fallback = slice.find((s) => (s.speciesId ?? s.id) === speciesId)?.name;
          const name = localName(data.names, fallback);
          names.set(speciesId, name);
          pages[index]?.querySelectorAll(`.dex-name[data-species="${speciesId}"]`)
            .forEach((el) => { el.textContent = name; });
        })
        .catch(() => { /* 保留編號，下次進入頁面會重試 */ });
    });
  }

  function loadImages(index) {
    if (!filled.has(index)) return;
    pages[index].querySelectorAll('.dex-cell').forEach((cell) => {
      const img = cell.querySelector('img');
      const url = spriteUrl(Number(cell.dataset.id), style, shiny);
      if (img.dataset.failed === url) return; // 這個網址載入失敗過，維持目前的替代圖
      if (img.getAttribute('src') !== url) {
        img.classList.remove('is-missing');
        img.src = url;
      }
    });
  }

  function setCurrent(index, force = false) {
    if (!totalPages || (index === current && !force)) return;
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
    const to = Math.min(from + PER_PAGE, items.length);
    indicator.textContent = `${index + 1} / ${totalPages}　·　${from + 1}–${to}`;
    $('prev').disabled = index === 0;
    $('next').disabled = index === totalPages - 1;
    AppStorage.set(pageKey, index);
  }

  function goTo(index, smooth = true) {
    const target = Math.max(0, Math.min(totalPages - 1, index));
    pager.scrollTo({ left: target * pager.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
    setCurrent(target);
  }

  // 載入（或重新載入）清單並重建所有頁面
  async function load() {
    const token = ++loadToken;
    const setStatus = (text) => { if (token === loadToken) indicator.textContent = text; };
    setStatus('載入中…');
    $('prev').disabled = true;
    $('next').disabled = true;

    let result;
    try {
      result = await loadItems({ forms, setStatus });
    } catch (err) {
      setStatus('無法取得資料，請檢查網路後重試');
      console.error(err);
      return;
    }
    // 頁面已離開，或期間又切換了形態，就丟棄這次結果
    if (!pager.isConnected || token !== loadToken) return;

    items = result;
    itemById = new Map(items.map((i) => [i.id, i]));
    totalPages = Math.ceil(items.length / PER_PAGE);
    filled = new Set();
    current = -1;
    pager.innerHTML = Array.from({ length: totalPages }, (_, i) =>
      `<section class="dex-page" data-page="${i}"></section>`
    ).join('');
    pages = [...pager.children];

    onReady?.(items);
    goTo(Number(AppStorage.get(pageKey)) || 0, false);
    if (!search.hidden) {
      buildNameIndex();
      runSearch();
    }
  }

  syncStyleUI();

  styleButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.style === style) return;
      style = btn.dataset.style;
      AppStorage.set(STYLE_KEY, style);
      syncStyleUI();
      if (current < 0) return;
      // 其他已建立頁面的舊圖清掉，滑過去時再依新樣式載入
      filled.forEach((i) => {
        if (i !== current) pages[i].querySelectorAll('img').forEach((img) => img.removeAttribute('src'));
      });
      setCurrent(current, true);
    });
  });

  formsButton?.addEventListener('click', () => {
    forms = !forms;
    AppStorage.set(formsKey, forms);
    syncStyleUI();
    load();
  });

  // 左右滑動（scroll-snap）時更新目前頁碼
  let ticking = false;
  pager.addEventListener('scroll', () => {
    if (ticking || !totalPages) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      setCurrent(Math.round(pager.scrollLeft / pager.clientWidth));
    });
  }, { passive: true });

  // 圖片載入失敗：精緻圖改用小圖；小圖也沒有就隱藏，不顯示破圖
  pager.addEventListener('error', (e) => {
    const img = e.target;
    if (img.tagName !== 'IMG') return;
    const id = Number(img.closest('.dex-cell')?.dataset.id);
    const fallback = spriteUrl(id, 'default', shiny);
    img.dataset.failed = img.getAttribute('src');
    if (img.getAttribute('src') !== fallback) img.src = fallback;
    else img.classList.add('is-missing');
  }, true); // error 事件不會冒泡，需在捕獲階段處理

  // ── 跳頁：點頁碼「X / N」後輸入頁碼 ─────────────────
  const jump = $('jump');
  const jumpInput = $('jump-input');

  function openJump() {
    if (!totalPages) return;
    jumpInput.max = totalPages;
    jumpInput.value = current + 1;
    $('jump-total').textContent = `/ ${totalPages}`;
    indicator.hidden = true;
    jump.hidden = false;
    jumpInput.focus();
    jumpInput.select();
  }

  function closeJump(apply) {
    if (jump.hidden) return;
    jump.hidden = true;
    indicator.hidden = false;
    const page = parseInt(jumpInput.value, 10);
    if (apply && page >= 1 && page <= totalPages) goTo(page - 1, Math.abs(page - 1 - current) <= 1);
  }

  indicator.addEventListener('click', openJump);
  jump.addEventListener('submit', (e) => { e.preventDefault(); closeJump(true); });
  jumpInput.addEventListener('blur', () => closeJump(true));
  jumpInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeJump(false); });

  // ── 搜尋：名稱（繁中／英文）、形態名稱或編號 ───────────
  const search = $('search');
  const searchInput = $('search-input');
  const searchStatus = $('search-status');
  const searchResults = $('search-results');
  let indexing = null;

  // 第一次搜尋時，背景抓取整份清單的繁中名稱（之後走快取）
  function buildNameIndex() {
    if (indexing) return indexing;
    const missing = [...new Set(items.map((i) => i.speciesId ?? i.id))].filter((id) => !names.has(id));
    if (!missing.length) return Promise.resolve();
    indexing = mapLimit(missing, 10, async (speciesId) => {
      const data = await getSpecies(speciesId);
      names.set(speciesId, localName(data.names, ''));
    }, (done, total) => {
      searchStatus.textContent = done < total ? `正在準備中文名稱… ${done} / ${total}（編號、英文名可直接搜尋）` : '';
      if (searchInput.value) runSearch();
    }).finally(() => { indexing = null; });
    return indexing;
  }

  function findMatches(query) {
    const q = query.trim().toLowerCase().replace(/^#/, '');
    if (!q) return [];
    const num = /^\d+$/.test(q) ? Number(q) : null;
    const matches = [];
    items.forEach((item, index) => {
      const speciesId = item.speciesId ?? item.id;
      const hit = num !== null
        ? speciesId === num
        : (names.get(speciesId) || '').includes(q)
          || item.name.toLowerCase().includes(q)
          || (item.formName || '').includes(q);
      if (hit) matches.push({ item, index });
    });
    return matches;
  }

  function runSearch() {
    const matches = findMatches(searchInput.value);
    const shown = matches.slice(0, 30);
    searchResults.innerHTML = shown.map(({ item, index }) => {
      const speciesId = item.speciesId ?? item.id;
      const page = Math.floor(index / PER_PAGE) + 1;
      const pos = (index % PER_PAGE) + 1;
      return `
        <li><button type="button" data-index="${index}">
          <img src="${spriteUrl(item.id, 'default', shiny)}" alt="" width="40" height="40" loading="lazy">
          <span class="dex-search-name">
            ${names.get(speciesId) || item.name}
            ${item.formName ? `<small>${item.formName}</small>` : ''}
          </span>
          <span class="dex-search-pos">#${speciesId}<br>第 ${page} 頁・第 ${pos} 格</span>
        </button></li>
      `;
    }).join('');
    if (searchInput.value.trim() && !matches.length && !indexing) searchStatus.textContent = '找不到符合的寶可夢';
    else if (!indexing) searchStatus.textContent = matches.length > shown.length ? `共 ${matches.length} 筆，只顯示前 ${shown.length} 筆` : '';
  }

  // 跳到清單中第 index 項所在的頁，並讓該格閃爍提示
  function revealItem(index) {
    const page = Math.floor(index / PER_PAGE);
    goTo(page, Math.abs(page - current) <= 1);
    const id = items[index].id;
    const cell = pages[page]?.querySelector(`.dex-cell[data-id="${id}"]`);
    if (!cell) return;
    cell.classList.remove('is-highlight');
    void cell.offsetWidth; // 重新觸發動畫
    cell.classList.add('is-highlight');
    setTimeout(() => cell.classList.remove('is-highlight'), 2400);
  }

  function openSearch() {
    search.hidden = false;
    searchInput.focus();
    if (items.length) buildNameIndex();
  }

  function closeSearch() {
    search.hidden = true;
    searchInput.value = '';
    searchResults.innerHTML = '';
    searchStatus.textContent = '';
  }

  $('search-open').addEventListener('click', () => (search.hidden ? openSearch() : closeSearch()));
  $('search-close').addEventListener('click', closeSearch);
  searchInput.addEventListener('input', runSearch);
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSearch();
    if (e.key === 'Enter') {
      const first = findMatches(searchInput.value)[0];
      if (first) { closeSearch(); revealItem(first.index); }
    }
  });
  searchResults.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-index]');
    if (!btn) return;
    const index = Number(btn.dataset.index);
    closeSearch();
    revealItem(index);
  });

  $('prev').addEventListener('click', () => goTo(current - 1));
  $('next').addEventListener('click', () => goTo(current + 1));

  if (onCellClick) {
    pager.classList.add('is-clickable');
    pager.addEventListener('click', (e) => {
      const cell = e.target.closest('.dex-cell');
      const item = cell && itemById.get(Number(cell.dataset.id));
      if (item) onCellClick(item, cell);
    });
  }

  load();

  return {
    /** 左上角的說明文字（例如收集進度） */
    setInfo(text) { $('info').textContent = text; },
    /** 重新呼叫 loadItems 並重建格線（例如切換賽制後） */
    reload: load,
  };
}
