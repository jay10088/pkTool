// 參考隊伍：VGCPastes Repository（社群整理的 VGC 隊伍表，Google 試算表公開唯讀）
//   https://docs.google.com/spreadsheets/d/1axlwmzPA49rYkqXh7zHvAtSP-TKbM0ijGYBPRflLSWw
// 以 Google 試算表的 CSV 輸出讀取（允許跨網域）；每支隊伍的完整配置在 pokepast.es（/json，允許跨網域）。
// 顯示處要標註來源（見 credits.js 的 vgcpastesCredit）。
import { parseShowdown } from './my-teams.js';
import { pokemonIdOf } from './battle-data.js';

export const SHEET_ID = '1axlwmzPA49rYkqXh7zHvAtSP-TKbM0ijGYBPRflLSWw';
export const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`;
export const VGCPASTES_URL = 'https://x.com/VGCPastes';
// 每個規則一個分頁：「Champions M-D」「Champions M-C」…
const REGULATIONS = ['M-D', 'M-C', 'M-B', 'M-A'];
const sheetUrl = (regulation) => `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(`Champions ${regulation}`)}`;

// RFC 4180 的 CSV（欄位可含引號、逗號、換行）
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; } else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; } else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/**
 * 依表頭找欄位（試算表調整欄位時不會整個壞掉）。
 * 寶可夢名稱在「Pokemon Text for Copypasta」起的 6 欄；道具在「1」～「6」欄往右 2 格。
 */
function toTeams(rows, regulation) {
  const headerIndex = rows.findIndex((r) => r[0] === 'Team ID');
  if (headerIndex < 0) return [];
  const header = rows[headerIndex].map((h) => h.split('\n')[0].trim());
  const col = (name) => header.indexOf(name);
  const c = {
    id: 0,
    desc: col('Team Description'),
    name: col('Full Name'),
    paste: col('Pokepaste'),
    evs: col('EVs'),
    code: col('Replica Code'),
    date: col('Date Shared'),
    event: col('Tournament / Event'),
    rank: col('Rank'),
    source: col('Link to Source'),
    report: col('Report / Video'),
    owner: col('Owner'),
    mons: col('Pokemon Text for Copypasta'),
  };
  const itemCols = ['1', '2', '3', '4', '5', '6'].map((n) => col(n) + 2);
  const clean = (v) => (v && v !== '-' && v !== 'None' ? v.trim() : '');
  return rows.slice(headerIndex + 1)
    .filter((r) => /^[A-Z]{1,3}\d+$/.test(r[c.id] || '') && c.mons >= 0 && r[c.mons])
    .map((r) => ({
      id: r[c.id],
      regulation,
      description: clean(r[c.desc]),
      player: clean(r[c.name]) || clean(r[c.owner]),
      paste: /^https:\/\/pokepast\.es\//.test(r[c.paste]) ? r[c.paste].trim() : '',
      hasPoints: /^yes$/i.test(r[c.evs]),
      rentalCode: /^[A-Z0-9]{6,12}$/.test(clean(r[c.code])) ? clean(r[c.code]) : '',
      date: clean(r[c.date]),
      event: clean(r[c.event]),
      rank: clean(r[c.rank]),
      source: clean(r[c.source]),
      report: /^https?:/.test(r[c.report]) ? r[c.report] : '',
      mons: r.slice(c.mons, c.mons + 6).map(clean).filter(Boolean),
      items: itemCols.map((i) => clean(r[i])),
    }));
}

const sheetCache = new Map();
function loadSheet(regulation) {
  if (!sheetCache.has(regulation)) {
    sheetCache.set(regulation, fetch(sheetUrl(regulation))
      .then((res) => {
        if (!res.ok) throw new Error(`VGCPastes ${res.status}`);
        return res.text();
      })
      .then((text) => toTeams(parseCsv(text), regulation))
      .catch((err) => {
        sheetCache.delete(regulation);
        throw err;
      }));
  }
  return sheetCache.get(regulation);
}

/**
 * 各規則的參考隊伍（新到舊，同試算表順序）。沒有資料的規則不列出。
 * @returns {Promise<{ regulation: string, teams: object[] }[]>}
 */
export async function loadReferenceTeams() {
  const results = await Promise.all(REGULATIONS.map((r) => loadSheet(r).then((teams) => ({ regulation: r, teams })).catch(() => null)));
  return results.filter((r) => r && r.teams.length);
}

/** 隊伍上 6 隻的 PokeAPI id（試算表用 Showdown 名稱，例如 'Raichu-Mega-Y'） */
export function teamIds(team) {
  return Promise.all(team.mons.map((name) => pokemonIdOf(name).catch(() => null)));
}

const pasteCache = new Map();
/**
 * 從 pokepast.es 取得完整配置，轉成我的隊伍的成員格式（含能力點數）。
 * @returns {Promise<{ members: object[], text: string }>}
 */
export function loadPaste(url) {
  if (!pasteCache.has(url)) {
    pasteCache.set(url, fetch(`${url.replace(/\/$/, '')}/json`)
      .then((res) => {
        if (!res.ok) throw new Error(`pokepast.es ${res.status}`);
        return res.json();
      })
      .then(async (data) => ({ text: data.paste.replace(/\r/g, '').replace(/[ \t]+$/gm, ''), members: await parseShowdown(data.paste) }))
      .catch((err) => {
        pasteCache.delete(url);
        throw err;
      }));
  }
  return pasteCache.get(url);
}
