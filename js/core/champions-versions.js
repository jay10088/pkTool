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

/**
 * 拿掉冠軍沒有的預設樣子：百科只列出特定形態（例如花葉蒂只有「永恆之花」，沒有紅花），
 * 且清單裡有別的形態對得上時，預設樣子（id = 物種編號）不列入。
 * 形態譯名對不上的物種（例如南瓜精「小顆種」vs「小尺寸」）不受影響。
 * @param {{id:number, speciesId?:number, formName?:string}[]} items withForms 的結果
 * @param {{dex:number, form:string, mega?:boolean}[]} entries loadChampionsEntries 的結果
 */
export function dropMissingDefaults(items, entries) {
  const matches = (rows, item) => rows.some((e) => normalizeForm(e.form) === normalizeForm(item.formName));
  return items.filter((item) => {
    const speciesId = item.speciesId ?? item.id;
    if (item.id !== speciesId) return true;
    const rows = entries.filter((e) => !e.mega && e.dex === speciesId);
    if (!rows.length || rows.some((e) => !e.form) || matches(rows, item)) return true;
    return !items.some((other) => other !== item && other.speciesId === speciesId && matches(rows, other));
  });
}
