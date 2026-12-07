// PokeAPI 資料層：本專案所有寶可夢相關資料一律經由這裡取得
// 文件：https://pokeapi.co/docs/v2
//
// 快取分兩層：
// 1. 記憶體：同一次開啟頁面內，相同請求只發一次（連進行中的請求也共用）
// 2. Service Worker：API 回應存進 'pokeapi-cache'，之後離線也能用（見 sw.js）

export const API_BASE = 'https://pokeapi.co/api/v2';

// 顯示名稱的語言優先順序
export const LANG_PRIORITY = ['zh-hant', 'zh-hans', 'en'];

const memory = new Map();

/**
 * 取得任一 API 資源。
 * @param {string} pathOrUrl 例如 'pokemon/25'，或 API 回傳的完整 url
 */
export function get(pathOrUrl) {
  const url = pathOrUrl.startsWith('http')
    ? pathOrUrl
    : `${API_BASE}/${pathOrUrl.replace(/^\/+/, '')}`;

  if (!memory.has(url)) {
    const request = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`PokeAPI ${res.status}：${url}`);
        return res.json();
      })
      .catch((err) => {
        memory.delete(url); // 失敗不留在快取，之後可重試
        throw err;
      });
    memory.set(url, request);
  }
  return memory.get(url);
}

/** 取得某類資源的完整清單（name + url），例如 listAll('pokemon-species') */
export async function listAll(resource) {
  const data = await get(`${resource}?limit=100000`);
  return data.results;
}

/** 依 API 回傳的 { name, url } 參照取得完整資料 */
export function resolve(ref) {
  return get(ref.url);
}

/** 從 PokeAPI 的 names 陣列挑出顯示名稱（預設繁中 → 簡中 → 英文） */
export function localName(names, fallback = '', langs = LANG_PRIORITY) {
  for (const lang of langs) {
    const hit = names?.find((n) => n.language.name === lang);
    if (hit) return hit.name;
  }
  return fallback;
}

/** 從 API url 取出數字 id，例如 '.../pokemon-species/25/' → 25 */
export function idFromUrl(url) {
  const match = url.match(/\/(\d+)\/?$/);
  return match ? Number(match[1]) : null;
}

// ── 圖片 ─────────────────────────────────────
// 與 pokemon.sprites.front_default 指向同一份檔案；直接組網址，省去逐隻查 pokemon 資料

export const SPRITE_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';

/**
 * 寶可夢圖片網址，id 為全國圖鑑編號。
 * - 'default'：96×96 小圖（每張約 1 KB），對應 sprites.front_default
 * - 'home'：512×512 HOME 圖（每張約 130 KB），對應 sprites.other.home.front_default
 * shiny 為 true 時改用色違圖（front_shiny）。
 */
export function spriteUrl(id, style = 'default', shiny = false) {
  const base = style === 'home' ? `${SPRITE_BASE}/other/home` : SPRITE_BASE;
  return shiny ? `${base}/shiny/${id}.png` : `${base}/${id}.png`;
}

// ── 常用資源的捷徑 ─────────────────────────────

export const getPokemon = (idOrName) => get(`pokemon/${idOrName}`);
export const getSpecies = (idOrName) => get(`pokemon-species/${idOrName}`);
export const getPokedex = (idOrName) => get(`pokedex/${idOrName}`);
export const getPokemonForm = (idOrName) => get(`pokemon-form/${idOrName}`);
export const getEggGroup = (idOrName) => get(`egg-group/${idOrName}`);
export const getType = (idOrName) => get(`type/${idOrName}`);
export const getMove = (idOrName) => get(`move/${idOrName}`);
export const getNature = (idOrName) => get(`nature/${idOrName}`);
export const getStat = (idOrName) => get(`stat/${idOrName}`);

/**
 * 以有限的同時請求數處理大量項目（避免一次對 PokeAPI 發出上百個請求）。
 * 個別失敗的項目結果為 undefined，不會中斷整批。
 */
export async function mapLimit(items, limit, fn, onProgress) {
  const results = new Array(items.length);
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = await fn(items[i], i);
      } catch (err) {
        console.warn('PokeAPI 請求失敗', items[i], err);
      }
      onProgress?.(++done, items.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
