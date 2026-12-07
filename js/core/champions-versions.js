// 冠軍各寶可夢的「加入版本」與可用的超級進化：data/champions-versions.json
// （由 scripts/update-champions-versions.mjs 從神奇寶貝百科產生，CC BY-NC-SA 3.0，見 credits.js）
// 每筆 { dex, form, version, mega? }，form 為百科上的繁中形態名稱。

const FILE = 'data/champions-versions.json';
let entriesPromise = null;

export function loadChampionsEntries() {
  if (!entriesPromise) {
    entriesPromise = fetch(FILE)
      .then((res) => {
        if (!res.ok) throw new Error(`無法讀取 ${FILE}`);
        return res.json();
      })
      .then((data) => data.entries)
      .catch((err) => {
        entriesPromise = null;
        throw err;
      });
  }
  return entriesPromise;
}

// 形態名稱比對時忽略空白、括號與全形半形差異：
// 百科「帕底亞的樣子 鬥戰種」= PokeAPI「帕底亞的樣子（鬥戰種）」、「Ｘ」= 「X」
export const normalizeForm = (name = '') => name.normalize('NFKC').replace(/[\s（）()・]/g, '');

/** 冠軍可用的超級進化判斷函式：(speciesId, 繁中形態名稱) → boolean */
export async function championsMegaFilter() {
  const megas = (await loadChampionsEntries()).filter((e) => e.mega);
  const set = new Set(megas.map((e) => `${e.dex}:${normalizeForm(e.form)}`));
  return (speciesId, formName) => set.has(`${speciesId}:${normalizeForm(formName)}`);
}
