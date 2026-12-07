import { renderPage } from '../core/layout.js';
import { mountPokePager } from '../core/poke-pager.js';
import { withForms } from '../core/forms.js';
import { listAll, idFromUrl } from '../core/pokeapi.js';

export default function () {
  const page = renderPage({ title: '圖鑑', back: true, fill: true });

  mountPokePager(page, {
    pageKey: 'dex-page',
    formsKey: 'dex-forms',
    loadItems: async ({ forms, setStatus }) => {
      // 全國圖鑑順序 = 物種 id 順序
      const species = (await listAll('pokemon-species'))
        .map((s) => ({ id: idFromUrl(s.url), name: s.name }))
        .sort((a, b) => a.id - b.id);
      if (!forms) return species;
      return withForms(species, {
        onProgress: (done, total) => setStatus(`載入形態資料… ${done} / ${total}`),
      });
    },
  });
}
