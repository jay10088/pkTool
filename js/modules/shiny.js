import { renderPage } from '../core/layout.js';
import { mountPokePager } from '../core/poke-pager.js';
import { spriteUrl } from '../core/pokeapi.js';
import { loadDexSpecies } from '../core/game-dexes.js';
import { withForms } from '../core/forms.js';
import { AppStorage } from '../core/storage.js';
import { isCollected, toggleCollected, countCollected } from '../core/shiny-collection.js';
import { shinyLists } from './shiny-lists.js';
import { wikiCredit } from '../core/credits.js';
import { loadChampionsEntries, normalizeForm, dropMissingDefaults } from '../core/champions-versions.js';

// 形態開關：每個圖鑑各自記住
const formsKey = (list) => `shiny-forms:${list.id}`;

// 色違收集只列一種的物種：南瓜精、南瓜怪人的各尺寸外觀相同（種族值不同，對戰名單仍分開）
const SINGLE_FORM_SPECIES = new Set([710, 711]);
const collapseSingleForm = (items) => items
  .filter((i) => !SINGLE_FORM_SPECIES.has(i.speciesId) || i.id === i.speciesId)
  .map((i) => (SINGLE_FORM_SPECIES.has(i.speciesId) ? { ...i, formName: undefined } : i));

// 依設定合併一個或多個 PokeAPI 圖鑑（依圖鑑內編號排序、去除重複）；forms 為 true 時加入形態
async function loadList(list, { forms = false, onProgress } = {}) {
  const species = await loadDexSpecies(list.dexes);
  const versions = list.versionsFile ? await loadVersions() : null;
  const items = forms
    ? await withForms(species, {
      versionGroups: list.versionGroups,
      // 版本資料有列出的形態也納入（PokeAPI 有時尚未更新新版本加入的形態）
      alsoInclude: versions && ((speciesId, formName) => versions.some(
        (e) => e.dex === speciesId && e.form && normalizeForm(e.form) === normalizeForm(formName),
      )),
      onProgress,
    })
    : species;
  const shown = forms ? collapseSingleForm(versions ? dropMissingDefaults(items, versions) : items) : items;
  return versions ? sortByVersion(shown, versions) : shown;
}

// ── 加入版本（冠軍）────────────────────────────
// 資料來自 data/champions-versions.json：[{ dex, form, version }]，form 為百科上的繁中形態名稱

// 超級進化只在戰鬥中出現，色違收集不列入
const loadVersions = () => loadChampionsEntries().then((entries) => entries.filter((e) => !e.mega));

function findVersion(item, entries) {
  const speciesId = item.speciesId ?? item.id;
  const rows = entries.filter((e) => e.dex === speciesId);
  const form = normalizeForm(item.formName);
  const exact = rows.find((e) => normalizeForm(e.form) === form);
  if (exact) return exact.version;
  // 對不到形態名稱時（百科沒寫，或譯名不同，例如「小顆種」vs「小尺寸」），以該物種的第一筆為準
  return rows[0]?.version;
}

// '1.0.2' < '1.10' < '1.20'：逐段比較數字
function compareVersions(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
}

// 依加入版本排序（同版本維持原本的圖鑑順序），並標註在每格下方；查不到版本的排在最後
function sortByVersion(items, entries) {
  return items
    .map((item, index) => ({ ...item, note: findVersion(item, entries), index }))
    .sort((a, b) => {
      if (a.note && b.note) return compareVersions(a.note, b.note) || a.index - b.index;
      if (a.note || b.note) return a.note ? -1 : 1;
      return a.index - b.index;
    })
    .map(({ index, ...item }) => item);
}


export default function ({ params = [] } = {}) {
  const list = shinyLists.find((l) => l.id === params[0]);
  if (list) renderList(list);
  else renderMenu();
}

// 選單：各圖鑑的方框按鈕，附收集進度
function renderMenu() {
  const tiles = shinyLists.map((l) => `
    <a class="tile" href="#/shiny/${l.id}">
      <span class="tile-icon" aria-hidden="true">
        <img src="${spriteUrl(l.iconId, 'default', true)}" alt="" width="96" height="96">
      </span>
      <span class="tile-title">${l.title}</span>
      <span class="tile-desc">${l.desc}</span>
      <span class="tile-progress" data-list="${l.id}"></span>
    </a>
  `).join('');

  const page = renderPage({
    title: '色違收集',
    back: true,
    content: `<nav class="tile-grid">${tiles}</nav>`,
  });

  shinyLists.forEach((l) => {
    loadList(l, { forms: AppStorage.get(formsKey(l)) !== false })
      .then((items) => {
        const el = page.querySelector(`[data-list="${l.id}"]`);
        if (el) el.textContent = `${countCollected(items.map((i) => i.id))} / ${items.length}`;
      })
      .catch(() => { /* 離線且未快取時不顯示進度 */ });
  });
}

// 某個圖鑑的收集格線：點一下切換已收集（變淡）
function renderList(list) {
  const page = renderPage({ title: `色違收集・${list.title}`, back: '#/shiny', fill: true });

  let ids = [];
  const updateInfo = () => pager.setInfo(`已收集 ${countCollected(ids)} / ${ids.length}`);

  const pager = mountPokePager(page, {
    pageKey: `shiny-page:${list.id}`,
    shiny: true,
    formsKey: formsKey(list),
    loadItems: ({ forms, setStatus }) => loadList(list, {
      forms,
      onProgress: (done, total) => setStatus(`載入形態資料… ${done} / ${total}`),
    }),
    footer: list.versionsFile ? wikiCredit() : '',
    cellClass: (item) => (isCollected(item.id) ? 'is-collected' : ''),
    onReady: (items) => {
      ids = items.map((i) => i.id);
      updateInfo();
    },
    onCellClick: (item, cell) => {
      cell.classList.toggle('is-collected', toggleCollected(item.id));
      updateInfo();
    },
  });
}
