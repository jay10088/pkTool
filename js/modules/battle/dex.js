// 對戰資料・圖鑑：冠軍可用的寶可夢，點一下進寶可夢頁
import { renderPage } from '../../core/layout.js';
import { mountPokePager } from '../../core/poke-pager.js';
import { loadDexSpecies } from '../../core/game-dexes.js';
import { withForms } from '../../core/forms.js';
import { championsMegaFilter, loadChampionsEntries, normalizeForm } from '../../core/champions-versions.js';
import { monHref } from './ui.js';

export default function () {
  const page = renderPage({ title: '對戰資料・圖鑑', back: '#/battle', fill: true });
  const pager = mountPokePager(page, {
    pageKey: 'battle-dex-page',
    formsKey: 'battle-dex-forms',
    loadItems: async ({ forms, setStatus }) => {
      const species = await loadDexSpecies(['champions']);
      if (!forms) return species;
      const [includeMega, entries] = await Promise.all([championsMegaFilter(), loadChampionsEntries()]);
      return withForms(species, {
        versionGroups: ['champions'],
        includeMega, // 形態開啟時一併列出冠軍可用的超級進化
        alsoInclude: (speciesId, formName) => entries.some((e) => !e.mega && e.dex === speciesId
          && e.form && normalizeForm(e.form) === normalizeForm(formName)),
        onProgress: (done, total) => setStatus(`載入形態資料… ${done} / ${total}`),
      });
    },
    onReady: (items) => pager.setInfo(`冠軍・${items.length} 隻`),
    onCellClick: (item) => { location.hash = monHref(item.id, 'dex'); },
  });
}
