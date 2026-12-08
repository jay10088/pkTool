// 冠軍（Pokémon Champions）天梯對戰數據：使用率排名、招式、道具、特性、性格、努力值、隊友。
//
// 來源：championsbattledata.com（第三方，非官方；整理自 Pokémon HOME 天梯每日快照）
// 文件：https://championsbattledata.com/api_guide　使用規則：https://championsbattledata.com/api-rules/
// 規則要求顯示「Battle data provided by Pokémon Champions Battle Data」並附連結（見 credits.js）。
// 招式、道具等名稱為英文，這裡透過 PokeAPI 轉成繁中；圖示（道具、屬性）也來自 PokeAPI。
import {
  get, listAll, getPokemon, getSpecies, getPokemonForm, getNature, getStat, getMove, getType,
  localName, idFromUrl, mapLimit,
} from './pokeapi.js';

export const BATTLE_API = 'https://championsbattledata.com/api';
export const BATTLE_SOURCE_URL = 'https://championsbattledata.com/';
export const BATTLE_SOURCE_NAME = 'Pokémon Champions Battle Data';
export const FORMATS = [
  { id: 'Doubles', label: '雙打' },
  { id: 'Singles', label: '單打' },
];
export const formatLabel = (id) => FORMATS.find((f) => f.id === id)?.label ?? id;

// 努力值欄位 → PokeAPI 的能力名稱（依遊戲中的顯示順序）
export const STAT_KEYS = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'];
const POINT_FIELDS = ['hp_points', 'attack_points', 'defense_points', 'sp_atk_points', 'sp_def_points', 'speed_points'];
// API 的性格升降欄位（英文縮寫）→ PokeAPI 的能力名稱
const STAT_ABBR = {
  HP: 'hp', Attack: 'attack', Defense: 'defense', 'Sp. Atk': 'special-attack', 'Sp. Def': 'special-defense', Speed: 'speed',
};

// ── 冠軍的能力值公式（等級 50）─────────────────────
// 冠軍沒有個體值、努力值，改為「能力點數」：每項最多 32、合計 66，1 點 = 能力值 +1（App 畫面上一律稱「努力值」）。
// 以 API 的 metadata 驗證：噴火龍 HP 78 → 153（+75）、速度 100 → 120（+20），即個體值固定 31。
export const MAX_POINTS = 32;
export function statValue(base, points = 0, nature = 1, isHp = false) {
  if (isHp) return base + 75 + points;
  return Math.floor((base + 20 + points) * nature);
}

/**
 * PokeAPI 的寶可夢 → Showdown 代號（API 路徑用）。
 * 一般樣子用物種名稱（'lycanroc-midday' → 'lycanroc'），
 * 形態依 Showdown 命名調整（'tauros-paldea-aqua-breed' → 'taurospaldeaaqua'、'basculegion-female' → 'basculegionf'）。
 */
export function toShowdownId(pokemon, species) {
  return showdownIdOf(pokemon.name, species.name, pokemon.id === species.id);
}

function showdownIdOf(pokemonName, speciesName, isDefault) {
  const name = isDefault
    ? speciesName
    : pokemonName
      .replace(/-(breed|mask|plumage|standard)$/, '')
      .replace(/-female$/, '-f');
  return toKey(name);
}

const toKey = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

// Showdown 代號 → PokeAPI pokemon id 的索引（全部寶可夢，建立一次）
let indexPromise = null;
function showdownIndex() {
  if (!indexPromise) {
    indexPromise = Promise.all([listAll('pokemon'), listAll('pokemon-species')]).then(([allPokemon, allSpecies]) => {
      const speciesName = new Map(allSpecies.map((s) => [idFromUrl(s.url), s.name]));
      const byKey = new Map();
      for (const p of allPokemon) {
        const id = idFromUrl(p.url);
        const key = showdownIdOf(p.name, speciesName.get(id) ?? p.name, id <= 10000);
        if (!byKey.has(key)) byKey.set(key, id);
        if (!byKey.has(toKey(p.name))) byKey.set(toKey(p.name), id); // 也接受 PokeAPI 原名
      }
      // 對不到的形態（例如 'greninjabond'）退回物種：取代號開頭最長的物種名稱
      const speciesKeys = [...speciesName].map(([id, name]) => [toKey(name), id])
        .sort((a, b) => b[0].length - a[0].length);
      return { byKey, speciesKeys };
    }).catch((err) => {
      indexPromise = null;
      throw err;
    });
  }
  return indexPromise;
}

/** 任何寫法的寶可夢名稱（Showdown 代號、'Rotom-Wash'、'indeedee-f'）→ PokeAPI pokemon id；找不到回傳 null */
export async function pokemonIdOf(name) {
  const { byKey, speciesKeys } = await showdownIndex();
  const key = toKey(name);
  return byKey.get(key) ?? speciesKeys.find(([k]) => key.startsWith(k))?.[1] ?? null;
}

/**
 * pokemon id → 顯示用資訊：{ id, speciesId, name（繁中物種名）, formName?（繁中形態名）, enName, types,
 *   abilities, stats, showdownId, varieties }
 * types 為 [{ id, name, icon }]；abilities 為 [{ slug, name, hidden }]；stats 為 { hp, attack, … } 種族值
 */
const pokemonInfoCache = new Map();
export function pokemonInfo(id) {
  if (!pokemonInfoCache.has(id)) {
    pokemonInfoCache.set(id, (async () => {
      const pokemon = await getPokemon(id);
      const speciesId = idFromUrl(pokemon.species.url);
      const [species, form, types, abilities] = await Promise.all([
        getSpecies(speciesId),
        pokemon.id !== speciesId ? getPokemonForm(idFromUrl(pokemon.forms[0].url)) : null,
        Promise.all(pokemon.types.map((t) => typeInfo(t.type.name))),
        Promise.all(pokemon.abilities.map(async (a) => ({
          slug: a.ability.name,
          name: localName((await get(a.ability.url)).names, a.ability.name),
          hidden: a.is_hidden,
        }))),
      ]);
      return {
        id: pokemon.id,
        speciesId,
        name: localName(species.names, pokemon.name),
        formName: (form && localName(form.form_names, '', ['zh-hant'])) || undefined,
        enName: pokemon.name,
        types,
        abilities,
        stats: Object.fromEntries(pokemon.stats.map((s) => [s.stat.name, s.base_stat])),
        showdownId: toShowdownId(pokemon, species),
        // 同物種的其他樣子（超級進化、地區型態…），形態切換與速度線用
        varieties: species.varieties.map((v) => ({ id: idFromUrl(v.pokemon.url), name: v.pokemon.name })),
      };
    })().catch((err) => {
      pokemonInfoCache.delete(id);
      throw err;
    }));
  }
  return pokemonInfoCache.get(id);
}

/** 顯示名稱：超級進化等形態名稱已含物種名時直接用（「超級噴火龍Ｘ」），否則「九尾（阿羅拉的樣子）」 */
export function displayName(info) {
  if (!info.formName) return info.name;
  return info.formName.includes(info.name) ? info.formName : `${info.name}（${info.formName}）`;
}

/** 形態切換鈕上的短名稱：「超級噴火龍Ｘ」→「超級Ｘ」，其餘用形態名稱 */
export function shortFormName(info) {
  if (!info.formName) return '一般';
  return info.formName.replace(info.name, '') || info.formName;
}

// 屬性：繁中名稱與圖示（PokeAPI 的屬性圓形圖示，取最新一代有提供的）
const typeCache = new Map();
export function typeInfo(name) {
  if (!typeCache.has(name)) {
    typeCache.set(name, getType(name).then((t) => {
      let icon = null;
      for (const games of Object.values(t.sprites || {})) {
        for (const s of Object.values(games)) if (s?.symbol_icon) icon = s.symbol_icon;
      }
      return { id: name, name: localName(t.names, name), icon };
    }));
  }
  return typeCache.get(name);
}

// ── 排行 ─────────────────────────────────────

const rankingsCache = new Map();
/** 某賽制的天梯排行原始資料：{ generatedAt, total, rankings: [{ position, name, showdownId }] } */
export function getRankings(format) {
  if (!rankingsCache.has(format)) {
    rankingsCache.set(format, get(`${BATTLE_API}/rankings?format=${format}`).catch((err) => {
      rankingsCache.delete(format);
      throw err;
    }));
  }
  return rankingsCache.get(format);
}

/**
 * 某賽制的使用率排行，對應到 PokeAPI 的寶可夢（依名次排序）。
 * 每項為 { id, speciesId, name（英文）, formName?, rank, showdownId }，可直接交給 mountPokePager。
 */
export async function loadRankingItems(format) {
  const rankings = await getRankings(format);
  const items = await Promise.all(rankings.rankings.map(async (r) => {
    const id = await pokemonIdOf(r.showdownId);
    if (!id) return null;
    const item = { id, speciesId: id, name: r.name, rank: r.position, showdownId: r.showdownId };
    if (id > 10000) {
      const info = await pokemonInfo(id);
      item.speciesId = info.speciesId;
      item.formName = info.formName;
    }
    return item;
  }));
  // 同一隻寶可夢只列一次（退回物種時可能重複），保留名次較高者
  const seen = new Set();
  return items.filter((item) => item && !seen.has(item.id) && seen.add(item.id));
}

// ── 單一寶可夢的對戰數據 ─────────────────────────

// 英文名稱 → PokeAPI 的資源代號：'Life Orb' → 'life-orb'、"King's Shield" → 'kings-shield'
export const slugify = (name) => name.toLowerCase().replace(/['’.:]/g, '').trim().replace(/[\s_]+/g, '-');

export async function itemInfo(english) {
  try {
    const item = await get(`item/${slugify(english)}`);
    return { slug: item.name, name: localName(item.names, english), sprite: item.sprites?.default || null };
  } catch {
    return { slug: slugify(english), name: english, sprite: null }; // PokeAPI 沒有的（例如冠軍的新道具）就顯示原文
  }
}

export async function abilityName(english) {
  try {
    const ability = await get(`ability/${slugify(english)}`);
    return localName(ability.names, english);
  } catch {
    return english;
  }
}

export async function moveInfo(english) {
  try {
    const move = await getMove(slugify(english));
    return { slug: move.name, name: localName(move.names, english), type: await typeInfo(move.type.name) };
  } catch {
    return { slug: slugify(english), name: english, type: null };
  }
}

const statNameCache = new Map();
export function statName(slug) {
  if (!statNameCache.has(slug)) statNameCache.set(slug, getStat(slug).then((s) => localName(s.names, slug)));
  return statNameCache.get(slug);
}

// 性格：繁中名稱與升降的能力（無加減性格 up/down 為 null）
async function natureInfo(row) {
  const up = STAT_ABBR[row.stat_up] ?? null;
  const down = STAT_ABBR[row.stat_down] ?? null;
  let name = row.name;
  try {
    name = localName((await getNature(slugify(row.name))).names, row.name);
  } catch { /* 保留原文 */ }
  return {
    id: slugify(row.name),
    name,
    up: up && { id: up, name: await statName(up) },
    down: down && { id: down, name: await statName(down) },
  };
}

let naturesPromise = null;
/** 全部 25 種性格：[{ id, name, up, down }]（up／down 為能力代號，無加減為 null） */
export function loadNatures() {
  if (!naturesPromise) {
    naturesPromise = listAll('nature')
      .then((refs) => Promise.all(refs.map((r) => getNature(r.name))))
      .then((list) => list.map((n) => ({
        id: n.name,
        name: localName(n.names, n.name),
        up: n.increased_stat?.name ?? null,
        down: n.decreased_stat?.name ?? null,
      })))
      .catch((err) => {
        naturesPromise = null;
        throw err;
      });
  }
  return naturesPromise;
}

/** 性格英文名稱（'Jolly'）→ { name, up, down }（大賽隊伍用） */
export async function natureByName(english) {
  try {
    const nature = await getNature(slugify(english));
    const [up, down] = nature.increased_stat
      ? await Promise.all([nature.increased_stat.name, nature.decreased_stat.name]
        .map(async (id) => ({ id, name: await statName(id) })))
      : [null, null];
    return { id: nature.name, name: localName(nature.names, english), up, down };
  } catch {
    return { id: slugify(english), name: english, up: null, down: null };
  }
}

// 隊友名稱（Showdown 格式，例如 'Rotom-Wash'）→ 繁中名稱與圖片
async function teammateInfo(name) {
  const id = await pokemonIdOf(name).catch(() => null);
  if (!id) return { name, id: null, showdownId: toKey(name) };
  const info = await pokemonInfo(id).catch(() => null);
  return {
    id,
    name: info?.name ?? name,
    formName: info?.formName,
    showdownId: info?.showdownId ?? toKey(name),
  };
}

/**
 * 某隻寶可夢在某賽制的天梯對戰數據（已轉成繁中、附圖示）。沒有資料（未被使用）時回傳 null。
 * 各類別最多 10 筆（API 提供的範圍）；pct 為使用率（%）。
 * 隊友只有順序，API 不提供百分比。
 */
export async function loadBattleData(showdownId, format) {
  let data;
  try {
    data = await get(`${BATTLE_API}/battle/${format}/${showdownId}`);
  } catch (err) {
    if (/ 404：/.test(err.message)) return null;
    throw err;
  }

  const rows = (category) => data.rows
    .filter((r) => r.category === category)
    .sort((a, b) => a.rank - b.rank);
  const pct = (r) => r.percentage_value ?? (parseFloat(r.percentage) || 0);

  const [rankings, moves, items, abilities, natures, spreads, teammates] = await Promise.all([
    getRankings(format).catch(() => null),
    Promise.all(rows('move').map(async (r) => ({ ...(await moveInfo(r.name)), pct: pct(r) }))),
    Promise.all(rows('held_item').map(async (r) => ({ ...(await itemInfo(r.name)), pct: pct(r) }))),
    Promise.all(rows('ability').map(async (r) => ({ slug: slugify(r.name), name: await abilityName(r.name), pct: pct(r) }))),
    Promise.all(rows('stat_alignment').map(async (r) => ({ ...(await natureInfo(r)), pct: pct(r) }))),
    Promise.all(rows('stat_points').map(async (r) => ({
      points: POINT_FIELDS.map((f) => Number(r[f]) || 0),
      pct: pct(r),
    }))),
    mapLimit(rows('teammate'), 5, (r) => teammateInfo(r.name)),
  ]);

  return {
    format,
    rank: rankings?.rankings.find((p) => p.showdownId === showdownId)?.position,
    rankTotal: rankings?.total,
    updatedAt: rankings?.generatedAt ? new Date(rankings.generatedAt) : null,
    moves, items, abilities, natures, spreads, teammates,
  };
}
