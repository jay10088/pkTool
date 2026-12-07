// 大賽隊伍：Limitless 對戰平台的公開 API（play.limitlesstcg.com，免金鑰、允許跨網域，每 5 分鐘 50 次請求）
// 文件：https://docs.limitlesstcg.com/developer.html
// 顯示處都要標註來源（見 credits.js 的 limitlessCredit）。
// 英文的招式、道具等透過 PokeAPI 轉繁中（battle-data.js 的共用函式）。
import { pokemonIdOf, pokemonInfo } from './battle-data.js';

export const LIMITLESS_API = 'https://play.limitlesstcg.com/api';
export const LIMITLESS_URL = 'https://play.limitlesstcg.com/';
export const tournamentUrl = (id) => `${LIMITLESS_URL}tournament/${id}/standings`;

// 同隊率等統計取樣：當前規則中最近的幾場大賽（每場 1 次請求，避免超過頻率限制）
const SAMPLE_TOURNAMENTS = 8;
export const MIN_PLAYERS = 32;
const PAGE_SIZE = 100;
const MAX_PAGES = 6;

// ── 請求：限制同時數量；已結束的賽事永久存在本機（不會再變，也省下請求次數）──
// 'limitless-final' 由這裡直接用 Cache Storage 管理（sw.js 的 KEEP_CACHES 也要保留它）
export const FINAL_CACHE = 'limitless-final';
const FINAL_AFTER = 2 * 24 * 3600e3; // 開始超過 2 天視為已結束
const CONCURRENCY = 3;
let active = 0;
const waiting = [];

async function limited(task) {
  if (active >= CONCURRENCY) await new Promise((resolve) => waiting.push(resolve));
  active++;
  try {
    return await task();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

const memory = new Map();
function limitlessGet(path, { final = false } = {}) {
  const url = `${LIMITLESS_API}/${path}`;
  if (!memory.has(url)) {
    memory.set(url, (async () => {
      const cache = final && 'caches' in self ? await caches.open(FINAL_CACHE) : null;
      const hit = await cache?.match(url);
      if (hit) return hit.json();
      const res = await limited(() => fetch(url));
      if (res.status === 429) throw new Error('Limitless 請求太頻繁，請過幾分鐘再試');
      if (!res.ok) throw new Error(`Limitless ${res.status}：${url}`);
      if (cache) await cache.put(url, res.clone());
      return res.json();
    })().catch((err) => {
      memory.delete(url);
      throw err;
    }));
  }
  return memory.get(url);
}

/**
 * 規則（M-A、M-B…）：Limitless 的 format 欄位常不準（很多 M-D 比賽標成 CUSTOM 或 M-C），
 * 先從賽事名稱判斷（'Reg M-D'、'REG. M-D'、'Champions-MD'），再退回 format 欄位。
 */
function regulationOf(t) {
  const fromName = t.name.match(/M-?([A-Z])/i);
  if (fromName) return `M-${fromName[1].toUpperCase()}`;
  return /^M-[A-Z]$/.test(t.format) ? t.format : null;
}

// 賽事清單分頁載入（新到舊），需要更早的資料時再往下抓
const pages = [];
let pagesDone = false;
const tournamentDates = new Map(); // 賽事 id → 日期（判斷是否已結束）

async function loadPage(index) {
  if (!pages[index]) {
    pages[index] = limitlessGet(`tournaments?game=VGC&limit=${PAGE_SIZE}&page=${index + 1}`).catch((err) => {
      pages[index] = null;
      throw err;
    });
  }
  const list = await pages[index];
  if (list.length < PAGE_SIZE) pagesDone = true;
  return list;
}

/**
 * 冠軍的線上賽事（已結束、有公開隊伍），新到舊。
 * @param {{ since?: Date }} [opts] 至少載入到這個日期（預設只載第一頁，約最近 10 天）
 * @returns {Promise<{ regulations: string[], tournaments: { id, name, date: Date, players, regulation }[] }>}
 *   regulations 為新到舊的規則清單
 */
export async function loadTournaments({ since } = {}) {
  const lists = [await loadPage(0)];
  while (since && !pagesDone && lists.length < MAX_PAGES && new Date(lists.at(-1).at(-1)?.date) > since) {
    lists.push(await loadPage(lists.length));
  }
  const now = Date.now();
  const tournaments = lists.flat()
    .map((t) => ({ id: t.id, name: t.name, date: new Date(t.date), players: t.players, regulation: regulationOf(t) }))
    // 冠軍的規則才收；開始不到 12 小時的可能還在進行
    .filter((t) => t.regulation && now - t.date > 12 * 3600e3)
    .sort((a, b) => b.date - a.date);
  tournaments.forEach((t) => tournamentDates.set(t.id, t.date));
  const regulations = [...new Set(tournaments.map((t) => t.regulation))]
    .sort((a, b) => b.localeCompare(a));
  return { regulations, tournaments };
}

const isFinal = (id) => Date.now() - (tournamentDates.get(id) ?? Date.now()) > FINAL_AFTER;

export function loadTournamentDetails(id) {
  return limitlessGet(`tournaments/${id}/details`, { final: isFinal(id) });
}

/**
 * 某場大賽的名次與隊伍（有公開隊伍的玩家，依名次排序）。
 * 每位：{ player, country, placing, record: {wins,losses,ties}, team: [{ key, name, item, ability, moves, nature }] }
 * key 為 Showdown 式代號（'indeedee-f' → 'indeedeef'），可交給 pokemonIdOf 對應 PokeAPI。
 */
export async function loadStandings(id) {
  const rows = await limitlessGet(`tournaments/${id}/standings`, { final: isFinal(id) });
  return rows
    .filter((r) => Array.isArray(r.decklist) && r.decklist.length)
    .map((r) => ({
      player: r.name,
      country: r.country,
      placing: r.placing,
      record: r.record,
      team: r.decklist.map((p) => ({
        key: p.id.toLowerCase().replace(/[^a-z0-9]/g, ''),
        name: p.name,
        item: p.item || '',
        ability: p.ability || '',
        moves: p.attacks || [],
        nature: p.nature || '',
      })),
    }))
    .sort((a, b) => (a.placing ?? Infinity) - (b.placing ?? Infinity));
}

/**
 * 持有超級進化石時，對應的超級進化 pokemon id；否則 null。
 * 進化石名稱以物種名稱開頭並以 ite 結尾：'Charizardite Y' → charizard-mega-y、'Blastoisinite' → blastoise-mega
 */
export async function megaIdOf(id, item) {
  const m = item.toLowerCase().match(/^([a-z]+)ite(?: ([xyz]))?$/);
  if (!m) return null;
  const info = await pokemonInfo(id).catch(() => null);
  if (!info || !m[1].startsWith(info.enName.slice(0, 4))) return null;
  const megas = info.varieties.filter((v) => /-mega(-|$)/.test(v.name));
  return (m[2] ? megas.find((v) => v.name.endsWith(`-mega-${m[2]}`)) : megas[0])?.id ?? null;
}

let samplePromise = null;
/**
 * 當前規則最近幾場大賽的所有隊伍（使用率、同隊率等統計用）。
 * @returns {Promise<{ regulation, tournaments: object[], teams: { ids: Set<number>, megaIds: Set<number> }[] }>}
 *   ids 為隊上寶可夢的 PokeAPI pokemon id（一般樣子）；megaIds 為帶進化石對應的超級進化
 */
export function loadTeamSample() {
  if (!samplePromise) {
    samplePromise = (async () => {
      const { regulations, tournaments } = await loadTournaments();
      const regulation = regulations[0];
      const picked = tournaments
        .filter((t) => t.regulation === regulation && t.players >= MIN_PLAYERS)
        .slice(0, SAMPLE_TOURNAMENTS);
      const standings = await Promise.all(picked.map((t) => loadStandings(t.id).catch(() => [])));
      const teams = await Promise.all(standings.flat().map(async (s) => {
        const members = await Promise.all(s.team.map(async (p) => {
          const id = await pokemonIdOf(p.key).catch(() => null);
          return id && { id, megaId: await megaIdOf(id, p.item) };
        }));
        const valid = members.filter(Boolean);
        return {
          ids: new Set(valid.map((m) => m.id)),
          megaIds: new Set(valid.map((m) => m.megaId).filter(Boolean)),
        };
      }));
      return { regulation, tournaments: picked, teams };
    })().catch((err) => {
      samplePromise = null;
      throw err;
    });
  }
  return samplePromise;
}

/**
 * 大賽使用率：pokemon id → 採用隊伍比例（%）。超級進化依進化石另計（也算進一般樣子）。
 * @returns {Promise<{ regulation, tournamentCount, teamCount, usage: Map<number, number> }>}
 */
export async function usageStats() {
  const sample = await loadTeamSample();
  const counts = new Map();
  for (const t of sample.teams) {
    for (const id of [...t.ids, ...t.megaIds]) counts.set(id, (counts.get(id) || 0) + 1);
  }
  const total = sample.teams.length || 1;
  return {
    regulation: sample.regulation,
    tournamentCount: sample.tournaments.length,
    teamCount: sample.teams.length,
    usage: new Map([...counts].map(([id, n]) => [id, (n / total) * 100])),
  };
}

/**
 * 某隻寶可夢在大賽隊伍中的採用率與同隊率。
 * 超級進化只算帶對應進化石的隊伍；同隊的隊友以一般樣子計。
 * @param {number} id PokeAPI pokemon id
 * @returns {Promise<{ regulation, tournamentCount, teamCount, usedCount, teammates: {id, pct}[] } | null>}
 */
export async function teammateStats(id) {
  const sample = await loadTeamSample();
  const withMon = sample.teams.filter((t) => t.ids.has(id) || t.megaIds.has(id));
  const self = new Set([id, (await pokemonInfo(id).catch(() => null))?.speciesId]); // 超級進化不把自己的一般樣子算成隊友
  const counts = new Map();
  for (const t of withMon) {
    for (const other of t.ids) if (!self.has(other)) counts.set(other, (counts.get(other) || 0) + 1);
  }
  return {
    regulation: sample.regulation,
    tournamentCount: sample.tournaments.length,
    teamCount: sample.teams.length,
    usedCount: withMon.length,
    teammates: [...counts]
      .map(([other, n]) => ({ id: other, pct: (n / withMon.length) * 100 }))
      .sort((a, b) => b.pct - a.pct),
  };
}
