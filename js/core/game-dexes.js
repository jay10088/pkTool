// 各遊戲的圖鑑清單，全部由 PokeAPI 的版本群組（version-group）自動產生。
// - 依推出順序（order）由新到舊
// - 沒有圖鑑的（圓形競技場、暗之旋風）略過
// - DLC（圖鑑是另一款遊戲的子集合，例如碧之假面 ⊂ 朱紫）併入本篇
// - 圖鑑完全相同的多款遊戲（紅藍／皮卡丘／火紅葉綠）合併為一項，以最新作為標題
import {
  listAll, get, getPokedex, idFromUrl, localName,
} from './pokeapi.js';

// PokeAPI 沒有繁中名稱的遊戲
const TITLE_FALLBACK = { champions: '冠軍' };

const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
const isSubset = (a, b) => [...a].every((x) => b.has(x));

let gamesPromise = null;

/**
 * @returns {Promise<{ id:string, title:string, desc:string, dexes:string[], versionGroups:string[],
 *   generation:number, order:number }[]>}
 *   id 為版本群組名稱（例如 'scarlet-violet'）；generation 為世代編號，order 為推出順序
 */
export function loadGames() {
  if (!gamesPromise) {
    gamesPromise = buildGames().catch((err) => {
      gamesPromise = null;
      throw err;
    });
  }
  return gamesPromise;
}

async function buildGames() {
  const refs = await listAll('version-group');
  const groups = (await Promise.all(refs.map((r) => get(r.url))))
    .filter((vg) => vg.pokedexes.length)
    .sort((a, b) => b.order - a.order);

  const games = [];
  for (const vg of groups) {
    const dexSet = new Set(vg.pokedexes.map((p) => p.name));

    // DLC：圖鑑是其他遊戲的真子集合 → 併入那款遊戲（形態篩選時一併納入它的版本群組）
    const parent = groups.find((other) => other !== vg
      && other.pokedexes.length > vg.pokedexes.length
      && isSubset(dexSet, new Set(other.pokedexes.map((p) => p.name))));
    if (parent) {
      const game = games.find((g) => g.groups.includes(parent));
      if (game) game.versionGroups.push(vg.name);
      else games.push({ main: parent, groups: [parent], also: [], versionGroups: [parent.name, vg.name], pending: true });
      continue;
    }

    // 圖鑑完全相同 → 合併到較新的那款
    const same = games.find((g) => sameSet(new Set(g.main.pokedexes.map((p) => p.name)), dexSet));
    if (same) {
      if (same.pending) {
        // 先因 DLC 建立的佔位項目，本篇出現時補上
        same.pending = false;
      } else {
        same.also.push(vg);
      }
      if (!same.versionGroups.includes(vg.name)) same.versionGroups.push(vg.name);
      continue;
    }

    games.push({ main: vg, groups: [vg], also: [], versionGroups: [vg.name], pending: false });
  }

  return Promise.all(games.map(async (g) => {
    const title = await gameTitle(g.main);
    const alsoTitles = (await Promise.all(g.also.map((vg) => gameTitle(vg, false)))).filter(Boolean);
    const regions = await Promise.all(g.main.regions.map((r) => get(r.url).then((x) => localName(x.names, x.name))));
    const place = regions.length
      ? regions.join('・')
      : await get(g.main.generation.url).then((x) => localName(x.names, x.name));
    return {
      id: g.main.name,
      title,
      desc: alsoTitles.length ? `${place}・同 ${alsoTitles.join('、')}` : place,
      dexes: g.main.pokedexes.map((p) => p.name),
      versionGroups: g.versionGroups,
      generation: idFromUrl(g.main.generation.url),
      order: g.main.order,
    };
  }));
}

// 遊戲名稱 = 各版本的繁中名稱，例如「朱／紫」。
// 沒有繁中名稱時：useFallback 為 true 用 TITLE_FALLBACK（或英文代號），否則回傳空字串
async function gameTitle(vg, useFallback = true) {
  const versions = await Promise.all(vg.versions.map((v) => get(v.url)));
  const names = versions.map((v) => localName(v.names, '', ['zh-hant']));
  if (names.every(Boolean)) return [...new Set(names)].join('／');
  return useFallback ? (TITLE_FALLBACK[vg.name] || vg.name) : '';
}

/**
 * 合併一個或多個 PokeAPI 圖鑑（依各圖鑑內編號排序、去除重複），回傳 [{ id, name }]。
 * @param {string[]} dexes pokedex 名稱，例如 ['paldea', 'kitakami', 'blueberry']
 */
export async function loadDexSpecies(dexes) {
  const data = await Promise.all(dexes.map(getPokedex));
  const seen = new Set();
  const items = [];
  for (const dex of data) {
    const entries = [...dex.pokemon_entries].sort((a, b) => a.entry_number - b.entry_number);
    for (const e of entries) {
      const id = idFromUrl(e.pokemon_species.url);
      if (seen.has(id)) continue;
      seen.add(id);
      items.push({ id, name: e.pokemon_species.name });
    }
  }
  return items;
}
