// 蛋種清單：讀使用者自己的 Google 試算表（由空白模板建立副本，共用設成「知道連結的任何人可檢視」）
// 每個人的試算表網址只存在自己的裝置（localStorage），程式裡不放任何個人試算表。
// 以 Google 試算表的 CSV 輸出讀取（允許跨網域）；Service Worker 會存一份，離線時讀上次的資料（見 sw.js）。
import { AppStorage } from './storage.js';
import { parseCsv } from './csv.js';
import { get } from './pokeapi.js';

// 空白模板（公開唯讀，只放空白表格）：使用者按「建立我的副本」複製到自己的雲端硬碟
// 尚未設定時，頁面不顯示建立副本的按鈕
export const TEMPLATE_SHEET_ID = '1uSCDKfPaB7H4IlLx1pOBGdytkf-jiauTo-la_zCkFqk';
export const templateCopyUrl = () => (TEMPLATE_SHEET_ID
  ? `https://docs.google.com/spreadsheets/d/${TEMPLATE_SHEET_ID}/copy`
  : '');

const STORAGE_KEY = 'eggs-sheet';
const ITEM_SPRITE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items';

// 試算表上的球種欄（依欄名對應，模板調整欄位順序也不影響）
export const BALLS = [
  { id: 'fast-ball', name: '速度', group: 'apricorn' },
  { id: 'friend-ball', name: '友友', group: 'apricorn' },
  { id: 'heavy-ball', name: '沉重', group: 'apricorn' },
  { id: 'level-ball', name: '等級', group: 'apricorn' },
  { id: 'love-ball', name: '甜蜜', group: 'apricorn' },
  { id: 'lure-ball', name: '誘餌', group: 'apricorn' },
  { id: 'moon-ball', name: '月亮', group: 'apricorn' },
  { id: 'dream-ball', name: '夢境', group: 'special' },
  { id: 'beast-ball', name: '究極', group: 'special' },
  { id: 'safari-ball', name: '狩獵', group: 'special' },
  { id: 'sport-ball', name: '競賽', group: 'special' },
  { id: 'poke-ball', name: '精靈', group: 'shop' },
  { id: 'premier-ball', name: '紀念', group: 'shop' },
  { id: 'luxury-ball', name: '豪華', group: 'shop' },
];
export const ballIcon = (id) => `${ITEM_SPRITE}/${id}.png`;

/** 從貼上的網址（或直接貼 ID）取出試算表 ID 與分頁 gid */
export function parseSheetUrl(text = '') {
  const value = text.trim();
  const id = value.match(/\/spreadsheets\/d\/([\w-]{20,})/)?.[1]
    ?? (/^[\w-]{20,}$/.test(value) ? value : null);
  if (!id) return null;
  const gid = value.match(/[#?&]gid=(\d+)/)?.[1] ?? null;
  return { id, gid };
}

export const getSheet = () => AppStorage.get(STORAGE_KEY);
export const setSheet = (sheet) => AppStorage.set(STORAGE_KEY, sheet);
export const clearSheet = () => AppStorage.remove(STORAGE_KEY);
export const sheetEditUrl = ({ id, gid }) => `https://docs.google.com/spreadsheets/d/${id}/edit${gid ? `#gid=${gid}` : ''}`;

// 前 4 列是標題（分組、欄名、球名、統計），headers=4 讓 Google 把它們併成每欄的標籤
// 沒指定 gid 時讀第一個分頁（模板的第一頁就是清單）
const csvUrl = ({ id, gid }) => `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=4${gid ? `&gid=${gid}` : ''}`;

export class SheetFormatError extends Error {}

function toEntries(rows) {
  const labels = (rows[0] || []).map((l) => l.split(/\s+/).filter(Boolean));
  const col = (name) => labels.findIndex((tokens) => tokens.includes(name));
  const c = {
    gen: col('世代'),
    dex: col('編號'),
    name: col('寶可夢'),
    ha: col('隱藏特性'),
    female: col('雌性比例'),
    slug: col('PokeAPI'),
    moves: ['招式1', '招式2', '招式3', '招式4'].map(col),
  };
  const ballCols = BALLS.map((b) => col(b.name));
  if (c.name < 0 || c.slug < 0 || ballCols.some((i) => i < 0)) {
    throw new SheetFormatError('找不到需要的欄位（寶可夢、PokeAPI、球種），請確認是用蛋種模板建立的試算表');
  }
  let gen = '';
  return rows.slice(1)
    .map((r) => {
      // 世代是合併儲存格：只有每代第一列有值
      if (r[c.gen]) gen = r[c.gen].trim();
      const female = r[c.female]?.trim() ?? '';
      return {
        gen,
        dex: Number(r[c.dex]) || 0,
        name: r[c.name]?.trim() ?? '',
        hiddenAbility: r[c.ha]?.trim().replace(/^—$/, '') ?? '',
        female: female || '無性別', // 「無性別」是文字，Google 輸出數字欄時會變空白
        slug: r[c.slug]?.trim() ?? '',
        balls: BALLS.filter((_, i) => r[ballCols[i]] === 'TRUE').map((b) => b.id),
        moves: c.moves.map((i) => (i >= 0 ? r[i]?.trim() : '')).filter(Boolean),
      };
    })
    .filter((e) => e.name && e.slug);
}

const cache = new Map();
/**
 * 讀取試算表的蛋種清單。
 * @param {{id: string, gid?: string}} sheet
 * @param {{fresh?: boolean}} options fresh 為 true 時不用記憶體裡的資料（重新整理）
 */
export function loadEggSheet(sheet, { fresh = false } = {}) {
  const key = csvUrl(sheet);
  if (fresh) cache.delete(key);
  if (!cache.has(key)) {
    cache.set(key, fetch(key)
      .then((res) => {
        if (!res.ok) throw new Error(`Google 試算表 ${res.status}`);
        // 沒開共用時 Google 會轉到登入頁（HTML），不是 CSV
        if (!/text\/csv/.test(res.headers.get('content-type') || '')) {
          throw new SheetFormatError('讀不到試算表：請把共用設成「知道連結的任何人」可檢視');
        }
        return res.text();
      })
      .then((text) => toEntries(parseCsv(text)))
      .catch((err) => {
        cache.delete(key);
        throw err;
      }));
  }
  return cache.get(key);
}

/** 形態的圖片網址（PokeAPI 的 pokemon-form 資料，有快取）；同一編號只有一列的直接用全國編號的圖 */
export async function formSprite(slug) {
  const form = await get(`pokemon-form/${slug}`);
  return form.sprites?.front_default || null;
}

// ── 寫入（選用）：試算表裡的 Apps Script 部署成網頁應用程式（程式碼見 egg-script.js）──
// 設定存在 sheet.write = { url, token }，跟著這份試算表；更換試算表時一起清除

export const isScriptUrl = (url = '') => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url.trim());

/** 隨機寫入密碼（24 字元） */
export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
}

export class WriteError extends Error {}

const WRITE_ERRORS = {
  token: '寫入密碼不對：這份試算表已經記住別的密碼（可在試算表選單「pkTool → 重設 App 寫入密碼」清除）',
  'bad-token': '寫入密碼太短',
  format: '腳本找不到球種或 PokeAPI 欄，請確認是蛋種模板的格式',
  'not-found': '試算表裡找不到這隻寶可夢',
};

async function post(url, body) {
  let res;
  try {
    // text/plain：不觸發跨網域預檢（Apps Script 不回應 OPTIONS）
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
  } catch {
    throw new WriteError('連不到寫入網址，請確認網路，以及部署時存取權選「所有人」');
  }
  let data;
  try {
    data = await res.json();
  } catch {
    throw new WriteError('寫入網址的回應不對，請確認貼的是「網頁應用程式」的部署網址（…/exec）');
  }
  if (!data.ok) throw new WriteError(WRITE_ERRORS[data.error] || `寫入失敗：${data.error}`);
  return data;
}

/** 測試寫入設定（第一次會讓試算表記住這組密碼） */
export const pingWrite = ({ url, token }) => post(url.trim(), { action: 'ping', token });

// 依序送出，避免連點時多個請求搶同一個鎖
let queue = Promise.resolve();
/** 勾選或取消某隻寶可夢的某種球；ballName 是試算表上的球名（例如「月亮」） */
export function writeBall({ url, token }, slug, ballName, value) {
  const task = queue.then(() => post(url, { action: 'set', token, slug, ball: ballName, value }));
  queue = task.catch(() => {});
  return task;
}
