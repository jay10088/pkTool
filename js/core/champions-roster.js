// 冠軍可用的全部寶可夢（含地區型態等形態與可用的超級進化），附屬性、特性、種族值。
// 排行榜、速度線共用。資料全部來自 PokeAPI；哪些超級進化可用來自 champions-versions.js。
import { mapLimit } from './pokeapi.js';
import { loadDexSpecies } from './game-dexes.js';
import { withForms } from './forms.js';
import { pokemonInfo } from './battle-data.js';
import {
  championsMegaFilter, loadChampionsEntries, normalizeForm, dropMissingDefaults,
} from './champions-versions.js';

let rosterPromise = null;
let progressListeners = new Set();

/**
 * @param {(done:number, total:number) => void} [onProgress]
 * @returns {Promise<object[]>} pokemonInfo 的結果，依冠軍圖鑑順序（形態接在物種後面），另加 order、mega
 */
export function loadChampionsRoster(onProgress) {
  if (onProgress) progressListeners.add(onProgress);
  if (!rosterPromise) {
    const report = (done, total) => progressListeners.forEach((fn) => fn(done, total));
    rosterPromise = (async () => {
      const [species, includeMega, entries] = await Promise.all([
        loadDexSpecies(['champions']), championsMegaFilter(), loadChampionsEntries(),
      ]);
      const items = dropMissingDefaults(await withForms(species, {
        versionGroups: ['champions'],
        includeMega,
        // PokeAPI 尚未標上冠軍的形態（例如阿羅拉貓老大），以百科的清單補上
        alsoInclude: (speciesId, formName) => entries.some((e) => !e.mega && e.dex === speciesId
          && e.form && normalizeForm(e.form) === normalizeForm(formName)),
      }), entries);
      const infos = await mapLimit(items, 10, (item) => pokemonInfo(item.id).catch(() => null), report);
      return infos
        .map((info, order) => info && { ...info, order, mega: /-mega(-|$)/.test(info.enName) })
        .filter(Boolean);
    })().catch((err) => {
      rosterPromise = null;
      throw err;
    }).finally(() => { progressListeners = new Set(); });
  }
  return rosterPromise;
}
