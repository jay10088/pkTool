// 我的隊伍：自建隊伍存在本機（localStorage 'my-teams'），之後的計算機、速度線都讀這裡。
// 成員只存代號（PokeAPI 的 pokemon id 與英文代號），顯示時再透過 PokeAPI 轉繁中。
import { AppStorage } from './storage.js';
import { get, getSpecies, localName } from './pokeapi.js';
import {
  pokemonIdOf, pokemonInfo, itemInfo, abilityName, moveInfo, natureByName, statValue, slugify,
  STAT_KEYS, MAX_POINTS,
} from './battle-data.js';
import { megaIdOf } from './tournaments.js';

const KEY = 'my-teams';
export const TEAM_SIZE = 6;
export const TOTAL_POINTS = 66;

/**
 * @typedef {{ pokemonId:number|null, item:string, ability:string, nature:string, moves:string[], points:number[] }} Member
 *   item／ability／nature／moves 為英文代號（'charizardite-y'、'solar-power'、'timid'、'heat-wave'）；
 *   pokemonId 為超級進化時，代表帶著對應進化石；points 為 6 項能力點數（HP、攻擊、防禦、特攻、特防、速度）
 * @typedef {{ id:string, name:string, format:'Doubles'|'Singles', members:Member[], updatedAt:number, source?:string }} Team
 *   format：這支隊伍打雙打還是單打（舊資料沒有這欄，視為雙打）
 */

/** 隊伍的賽制（'Doubles' 或 'Singles'） */
export const teamFormat = (team) => (team?.format === 'Singles' ? 'Singles' : 'Doubles');

export const emptyMember = () => ({
  pokemonId: null, item: '', ability: '', nature: '', moves: ['', '', '', ''], points: [0, 0, 0, 0, 0, 0],
});

export function loadTeams() {
  const teams = AppStorage.get(KEY);
  return Array.isArray(teams) ? teams : [];
}

export const getTeam = (id) => loadTeams().find((t) => t.id === id) ?? null;

export function saveTeam(team) {
  const teams = loadTeams().filter((t) => t.id !== team.id);
  teams.unshift({ ...team, updatedAt: Date.now() });
  AppStorage.set(KEY, teams);
}

export function deleteTeam(id) {
  AppStorage.set(KEY, loadTeams().filter((t) => t.id !== id));
}

// 大賽、參考、推薦隊伍都是 VGC（雙打），所以預設雙打
export function newTeam(name = '新隊伍', members = [], format = 'Doubles') {
  const filled = [...members, ...Array.from({ length: TEAM_SIZE }, emptyMember)].slice(0, TEAM_SIZE);
  return {
    id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name,
    format: format === 'Singles' ? 'Singles' : 'Doubles',
    members: filled,
    updatedAt: Date.now(),
  };
}

/** 能力點數合法化：每項 0–32、合計不超過 66（超過時從後面扣） */
export function clampPoints(points) {
  const out = points.map((p) => Math.max(0, Math.min(MAX_POINTS, Math.round(Number(p) || 0))));
  let over = out.reduce((a, b) => a + b, 0) - TOTAL_POINTS;
  for (let i = out.length - 1; over > 0 && i >= 0; i--) {
    const cut = Math.min(out[i], over);
    out[i] -= cut;
    over -= cut;
  }
  return out;
}

// ── 顯示 ─────────────────────────────────────

/** 成員的繁中資料與 Lv.50 能力值（未選寶可夢回傳 null） */
export async function describeMember(m) {
  if (!m?.pokemonId) return null;
  const [info, item, ability, nature, moves] = await Promise.all([
    pokemonInfo(m.pokemonId),
    m.item ? itemInfo(m.item) : null,
    m.ability ? abilityName(m.ability) : '',
    m.nature ? natureByName(m.nature) : null,
    Promise.all(m.moves.filter(Boolean).map(moveInfo)),
  ]);
  const stats = STAT_KEYS.map((key, i) => {
    const mult = !nature?.up || nature.up.id === nature.down?.id ? 1
      : nature.up.id === key ? 1.1 : nature.down?.id === key ? 0.9 : 1;
    return statValue(info.stats[key], m.points[i] || 0, mult, key === 'hp');
  });
  return { info, item, ability, nature, moves, stats };
}

// ── 由大賽隊伍（Limitless）或 Showdown 文字建立 ──────────

/** Limitless 的隊伍成員 → Member（帶進化石的記為超級進化） */
export async function memberFromLimitless(p) {
  const id = await pokemonIdOf(p.key ?? p.name).catch(() => null);
  const megaId = id && p.item ? await megaIdOf(id, p.item).catch(() => null) : null;
  return {
    pokemonId: megaId ?? id,
    item: p.item ? slugify(p.item) : '',
    ability: p.ability ? slugify(p.ability) : '',
    nature: p.nature ? slugify(p.nature) : '',
    moves: [...(p.moves || []).map(slugify), '', '', '', ''].slice(0, 4),
    points: [0, 0, 0, 0, 0, 0],
  };
}

/**
 * 解析 Showdown 的隊伍文字（每隻以空行分隔）：
 *   Charizard @ Charizardite Y / Ability: Solar Power / Timid Nature / - Heat Wave …
 * 能力點數讀「EVs:」這一行的數字（冠軍的點數直接寫在這裡）。
 */
export async function parseShowdown(text) {
  const blocks = text.replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const statKeys = { hp: 0, atk: 1, def: 2, spa: 3, spd: 4, spe: 5 };
  return Promise.all(blocks.slice(0, TEAM_SIZE).map(async (block) => {
    const lines = block.split('\n').map((l) => l.trim());
    const [head, item = ''] = lines[0].split(' @ ');
    // 「暱稱 (Species) (M)」→ Species
    const species = (head.match(/\(([^()]{2,})\)\s*(\([MF]\))?$/)?.[1] ?? head.replace(/\s*\([MF]\)$/, '')).trim();
    const points = [0, 0, 0, 0, 0, 0];
    const evs = lines.find((l) => /^EVs:/i.test(l));
    if (evs) {
      for (const part of evs.slice(4).split('/')) {
        const [n, stat] = part.trim().split(/\s+/);
        if (stat && statKeys[stat.toLowerCase()] !== undefined) points[statKeys[stat.toLowerCase()]] = Number(n) || 0;
      }
    }
    const member = await memberFromLimitless({
      name: species,
      item: item.trim(),
      ability: lines.find((l) => /^Ability:/i.test(l))?.slice(8).trim() ?? '',
      nature: lines.find((l) => /Nature$/i.test(l))?.replace(/\s*Nature$/i, '').trim() ?? '',
      moves: lines.filter((l) => l.startsWith('-')).map((l) => l.slice(1).trim()),
    });
    return { ...member, points: clampPoints(points) };
  }));
}

// ── 匯出 Showdown 文字 ──────────────────────────

const enName = (names, fallback) => localName(names, fallback, ['en']);
const titleCase = (slug) => slug.split('-').map((w) => w[0]?.toUpperCase() + w.slice(1)).join('-');

async function englishOf(resource, slug) {
  if (!slug) return '';
  try {
    const data = await get(`${resource}/${slug}`);
    return enName(data.names, titleCase(slug));
  } catch {
    return titleCase(slug).replace(/-/g, ' ');
  }
}

async function showdownSpecies(pokemonId) {
  const info = await pokemonInfo(pokemonId);
  // 超級進化以一般樣子＋進化石表示；一般樣子用物種英文名，其他形態用 PokeAPI 名稱（'Ninetales-Alola'）
  const isMega = /-mega(-|$)/.test(info.enName);
  if (isMega || info.id === info.speciesId) return enName((await getSpecies(info.speciesId)).names, info.enName);
  return titleCase(info.enName);
}

/** 單隻或整隊 → Showdown 文字（能力點數寫在 EVs 行） */
export async function toShowdown(members) {
  const labels = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
  const blocks = await Promise.all(members.filter((m) => m?.pokemonId).map(async (m) => {
    const [species, item, ability, nature, moves] = await Promise.all([
      showdownSpecies(m.pokemonId),
      englishOf('item', m.item),
      englishOf('ability', m.ability),
      englishOf('nature', m.nature),
      Promise.all(m.moves.filter(Boolean).map((mv) => englishOf('move', mv))),
    ]);
    const evs = m.points.map((p, i) => (p ? `${p} ${labels[i]}` : '')).filter(Boolean).join(' / ');
    return [
      `${species}${item ? ` @ ${item}` : ''}`,
      ability && `Ability: ${ability}`,
      'Level: 50',
      evs && `EVs: ${evs}`,
      nature && `${nature} Nature`,
      ...moves.map((mv) => `- ${mv}`),
    ].filter(Boolean).join('\n');
  }));
  return blocks.join('\n\n');
}
