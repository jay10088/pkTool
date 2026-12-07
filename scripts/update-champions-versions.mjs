// 從神奇寶貝百科「寶可夢列表（Champions）」抓取每隻寶可夢的「加入版」，
// 輸出 data/champions-versions.json，供色違收集的冠軍清單排序與標註，
// 以及對戰資料判斷哪些超級進化可用（mega: true 的項目）。
//
// 這是專案中唯一不是來自 PokeAPI 的資料（PokeAPI 沒有冠軍的加入版本），
// 且百科網頁不允許瀏覽器跨網域讀取，所以改由這支腳本產生檔案。
// 遊戲更新、百科加入新版本後，執行一次即可：
//
//   node scripts/update-champions-versions.mjs
//
import { writeFile, mkdir } from 'node:fs/promises';

const PAGE = 'https://wiki.52poke.com/zh-hant/' + encodeURIComponent('寶可夢列表（Champions）');
const OUT = new URL('../data/champions-versions.json', import.meta.url);

const stripTags = (html) => html
  .replace(/<br\s*\/?>/gi, ' ')
  .replace(/<[^>]+>/g, '')
  .replace(/&#160;|&nbsp;/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const res = await fetch(PAGE, { headers: { 'User-Agent': 'Mozilla/5.0 (pokeTool data updater)' } });
if (!res.ok) throw new Error(`下載失敗：HTTP ${res.status}`);
const html = await res.text();

const table = html.match(/<table class="eplist[\s\S]*?<\/table>/);
if (!table) throw new Error('找不到寶可夢列表的表格，百科頁面結構可能改了');

const entries = [];
let megaCount = 0;
for (const row of table[0].split(/<tr>/).slice(1)) {
  const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
  if (cells.length < 4) continue; // 表頭

  const dex = Number(stripTags(cells[0]).replace('#', ''));
  const nameCell = cells.find((c) => c.includes('<a') && !c.includes('mw:File')) ?? '';
  const small = nameCell.match(/<small>([\s\S]*?)<\/small>/);
  const form = small ? stripTags(small[1]) : '';
  const version = stripTags(cells[cells.length - 1]);

  if (!dex || !/^\d+(\.\d+)*$/.test(version)) continue;
  // 超級進化：只在戰鬥中出現，色違收集不列入，但對戰資料的形態切換要用，標記 mega
  if (form.startsWith('超級')) {
    megaCount++;
    entries.push({ dex, form, version, mega: true });
    continue;
  }

  entries.push({ dex, form, version });
}

await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(OUT, JSON.stringify({
  source: PAGE,
  // 百科內容採 CC BY-NC-SA 3.0：顯示時需署名並標示授權（見 js/core/credits.js）
  license: 'CC BY-NC-SA 3.0（https://creativecommons.org/licenses/by-nc-sa/3.0/）',
  attribution: '神奇寶貝百科（52poke Wiki）「寶可夢列表（Champions）」；本檔僅擷取其中的全國編號、形態與加入版本',
  updatedAt: new Date().toISOString().slice(0, 10),
  entries,
}, null, 2) + '\n');

const versions = [...new Set(entries.map((e) => e.version))];
console.log(`已寫入 ${entries.length} 筆（含超級進化 ${megaCount} 筆），版本：${versions.join('、')}`);
console.log(`有形態名稱的 ${entries.filter((e) => e.form).length} 筆`);
