// 推薦隊伍：以 Limitless 線上賽事的公開隊伍計算每週趨勢（熱門寶可夢、崛起組合、最大賽事前三）。
// 一期 = 7 天（今天往回推），與上一期比較使用率變化；只比較同一個規則（M-C、M-D…）的賽事。
import { pokemonIdOf } from './battle-data.js';
import {
  loadTournaments, loadStandings, megaIdOf, MIN_PLAYERS,
} from './tournaments.js';

const DAY = 24 * 3600e3;
const TOURNAMENTS_PER_PERIOD = 15; // 每期取人數最多的幾場（每場 1 次請求；已結束的會存在本機）
export const MAX_OFFSET = 3; // 最多往回看幾期

/** 第 offset 期的起訖（offset 0 = 最近 7 天） */
export function periodRange(offset) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = new Date(today.getTime() + DAY - offset * 7 * DAY);
  return { start: new Date(end - 7 * DAY), end };
}

// 一場賽事的隊伍：成員以「單位」表示（帶進化石的記為超級進化 id）
async function tournamentTeams(t) {
  const standings = await loadStandings(t.id).catch(() => []);
  return Promise.all(standings.map(async (s) => {
    const units = await Promise.all(s.team.map(async (p) => {
      const id = await pokemonIdOf(p.key).catch(() => null);
      if (!id) return null;
      return (p.item && await megaIdOf(id, p.item).catch(() => null)) || id;
    }));
    return { ...s, tournament: t, units: units.filter(Boolean) };
  }));
}

async function periodTeams(tournaments, { start, end }, regulation) {
  const picked = tournaments
    .filter((t) => t.date >= start && t.date < end && t.players >= MIN_PLAYERS && (!regulation || t.regulation === regulation))
    .sort((a, b) => b.players - a.players)
    .slice(0, TOURNAMENTS_PER_PERIOD);
  const teams = (await Promise.all(picked.map(tournamentTeams))).flat();
  return { tournaments: picked, teams };
}

function mostCommon(values) {
  const counts = new Map();
  values.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const countBy = (teams, pick) => {
  const counts = new Map();
  for (const team of teams) for (const key of pick(team)) counts.set(key, (counts.get(key) || 0) + 1);
  return counts;
};

const pairKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
function pairsOf(units) {
  const unique = [...new Set(units)];
  const out = [];
  for (let i = 0; i < unique.length; i++) for (let j = i + 1; j < unique.length; j++) out.push(pairKey(unique[i], unique[j]));
  return out;
}

// 樣本強度：隊伍數越多越可信
export const strengthOf = (count) => (count >= 100 ? { level: 3, label: '穩定' } : count >= 40 ? { level: 2, label: '中等' } : { level: 1, label: '微弱' });

// 名次較好的優先，同名次選人數較多的賽事
const betterTeam = (a, b) => (a.placing ?? 9999) - (b.placing ?? 9999) || b.tournament.players - a.tournament.players;

function topMates(teams, exclude, limit = 4) {
  const counts = countBy(teams, (t) => new Set(t.units.filter((u) => !exclude.includes(u))));
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit)
    .map(([id, n]) => ({ id, pct: (n / teams.length) * 100 }));
}

/**
 * 計算第 offset 期的趨勢。
 * @returns {Promise<{
 *   range, regulation, tournamentCount, teamCount, hasPrevious,
 *   topMons: { id, count, pct, prevPct, mates }[],
 *   risingCores: { ids:[number,number], count, pct, prevPct, mates, team, strength }[],
 *   biggest: { tournament, teams } | null,
 * }>}
 */
export async function loadTrends(offset = 0, onProgress) {
  const range = periodRange(offset);
  const prevRange = periodRange(offset + 1);
  onProgress?.('載入賽事清單…');
  const { tournaments } = await loadTournaments({ since: prevRange.start });

  const inRange = tournaments.filter((t) => t.date >= range.start && t.date < range.end && t.players >= MIN_PLAYERS);
  const regulation = mostCommon(inRange.map((t) => t.regulation));
  onProgress?.('載入本期隊伍…');
  const cur = await periodTeams(tournaments, range, regulation);
  onProgress?.('載入上期隊伍…');
  const prev = await periodTeams(tournaments, prevRange, regulation);

  const n = cur.teams.length;
  const pn = prev.teams.length;
  const hasPrevious = pn >= 30;
  const pct = (count, total) => (total ? (count / total) * 100 : 0);

  // 熱門寶可夢：一般樣子與超級進化分開計
  const monCount = countBy(cur.teams, (t) => new Set(t.units));
  const prevMonCount = countBy(prev.teams, (t) => new Set(t.units));
  const topMons = [...monCount].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, count]) => ({
    id,
    count,
    pct: pct(count, n),
    prevPct: hasPrevious ? pct(prevMonCount.get(id) || 0, pn) : null,
    mates: topMates(cur.teams.filter((t) => t.units.includes(id)), [id]),
  }));

  // 崛起組合：兩隻一起出現的比例上升最多者（樣本太少的不列）
  const minCount = Math.max(10, Math.round(n * 0.01));
  const pairCount = countBy(cur.teams, (t) => pairsOf(t.units));
  const prevPairCount = countBy(prev.teams, (t) => pairsOf(t.units));
  const risingCores = [...pairCount]
    .filter(([, count]) => count >= minCount)
    .map(([key, count]) => {
      const ids = key.split('-').map(Number);
      const prevPct = hasPrevious ? pct(prevPairCount.get(key) || 0, pn) : null;
      return { ids, count, pct: pct(count, n), prevPct, delta: pct(count, n) - (prevPct ?? 0) };
    })
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 6)
    .map((core) => {
      const teams = cur.teams.filter((t) => core.ids.every((id) => t.units.includes(id)));
      return {
        ...core,
        mates: topMates(teams, core.ids),
        team: [...teams].sort(betterTeam)[0],
        strength: strengthOf(core.count),
      };
    });

  // 本期人數最多的賽事：前三名
  const biggestT = [...cur.tournaments].sort((a, b) => b.players - a.players)[0];
  const biggest = biggestT ? {
    tournament: biggestT,
    teams: cur.teams.filter((t) => t.tournament === biggestT && t.placing).sort(betterTeam).slice(0, 3),
  } : null;

  return {
    range, regulation, tournamentCount: cur.tournaments.length, teamCount: n, hasPrevious,
    topMons, risingCores, biggest,
  };
}

