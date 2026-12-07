// 地區型態與特殊形態（例如阿羅拉雷丘、鬃岩狼人的黃昏／黑夜、米立龍的三種姿勢）。
// 資料全部來自 PokeAPI：
// - 形態 = 物種的非預設 pokemon（id > 10000），排除：
//   · 只在戰鬥中出現的（超級進化、超極巨化等）
//   · 沒有繁中形態名稱的（換裝皮卡丘、霸主寶可夢、Let's Go 的皮卡丘／伊布等特殊版本）
//   · 沒有圖片的（故勒頓／密勒頓的騎乘形態）
//   · EXCLUDED_NAME 列出的（帽子皮卡丘、與一般形態外觀相同的基格爾德群聚變形）
//   · 只有外觀不同的：種族值、屬性、招式都與同物種中排在前面的樣子相同（例如怒鸚哥的各色羽毛），
//     只保留第一個；KEEP_ALL_FORMS 列出的物種例外
// - 名稱 = pokemon-form 的繁中 form_names（例如「阿羅拉的樣子」）
// - 某形態是否在某遊戲中 = 該 pokemon 的招式資料是否包含該遊戲的版本群組
import {
  listAll, getPokemon, getPokemonForm, idFromUrl, localName, mapLimit,
} from './pokeapi.js';

const BATTLE_ONLY_NAME = /-(mega|gmax|primal)(-|$)/; // 名稱即可判定的戰鬥形態，省去請求
const EXCLUDED_NAME = /-cap$|-power-construct$/;
const MEGA_NAME = /-mega(-|$)/;
// 資料上完全相同、但仍要分開顯示的物種。
// 米立龍：在本傳雙打中與吃吼霸合體（特性「發號施令」）後，吃吼霸的招式「上菜」提升的能力
// 依姿勢而不同（上弓：攻擊、下垂：防禦、平挺：速度），PokeAPI 沒有這項資料。
const KEEP_ALL_FORMS = new Set(['tatsugiri']);

/**
 * 在清單中插入形態：每個物種後面接著它的形態。
 * @param {{id:number, name:string}[]} items 物種清單（id = 全國圖鑑編號 = 預設 pokemon id）
 * @param {object} [opts]
 * @param {string[]} [opts.versionGroups] 只納入出現在這些版本群組的形態；省略則不篩選
 * @param {(speciesId:number, formName:string) => boolean} [opts.alsoInclude]
 *   PokeAPI 資料尚未更新時的補充：版本群組不符，但這裡回傳 true 的形態仍納入
 * @param {(speciesId:number, formName:string) => boolean} [opts.includeMega]
 *   對戰資料用：超級進化（只在戰鬥中出現）也列入，這裡回傳 true 的才收（例如冠軍可用的超級進化）
 * @param {(done:number, total:number) => void} [opts.onProgress]
 * @returns 新清單，每項為 { id: pokemon id, speciesId, name, formName? }
 */
export async function withForms(items, {
  versionGroups, alsoInclude, includeMega, onProgress,
} = {}) {
  const speciesIds = new Set(items.map((i) => i.id));
  const [allPokemon, allSpecies] = await Promise.all([listAll('pokemon'), listAll('pokemon-species')]);

  // 先用名稱找出候選：形態名稱以物種名稱開頭，例如 'raichu-alola' → 'raichu'
  const speciesByName = new Map(allSpecies.map((s) => [s.name, idFromUrl(s.url)]));
  const candidates = allPokemon
    .map((p) => ({ id: idFromUrl(p.url), name: p.name }))
    .filter((p) => p.id > 10000 && !EXCLUDED_NAME.test(p.name)
      && (!BATTLE_ONLY_NAME.test(p.name) || (includeMega && MEGA_NAME.test(p.name))))
    .filter((p) => speciesIds.has(guessSpecies(p.name, speciesByName)));

  // 逐一確認：所屬物種、是否在指定遊戲、是否只在戰鬥中出現，並取得繁中形態名稱
  const forms = await mapLimit(candidates, 8, async (c) => {
    const pokemon = await getPokemon(c.id);
    const speciesId = idFromUrl(pokemon.species.url);
    if (!speciesIds.has(speciesId)) return null;
    if (MEGA_NAME.test(c.name)) {
      // 超級進化：PokeAPI 沒有它的招式資料，改用 includeMega 判斷是否可用
      const form = await getPokemonForm(idFromUrl(pokemon.forms[0].url));
      const formName = localName(form.form_names, '', ['zh-hant']);
      return formName && includeMega(speciesId, formName) ? { id: c.id, speciesId, formName, pokemon, mega: true } : null;
    }
    const inGame = !versionGroups || inVersionGroups(pokemon, versionGroups);
    if (!inGame && !alsoInclude) return null;
    if (!pokemon.sprites.front_default || !pokemon.sprites.front_shiny) return null;

    const form = await getPokemonForm(idFromUrl(pokemon.forms[0].url));
    if (form.is_battle_only) return null;
    const formName = localName(form.form_names, '', ['zh-hant']);
    if (!formName) return null;
    if (!inGame && !alsoInclude(speciesId, formName)) return null;
    return { id: c.id, speciesId, formName, pokemon };
  }, onProgress);

  const formsBySpecies = new Map();
  for (const f of forms) {
    if (!f) continue;
    if (!formsBySpecies.has(f.speciesId)) formsBySpecies.set(f.speciesId, []);
    formsBySpecies.get(f.speciesId).push(f);
  }

  // 只有外觀不同的形態合併為一個：與一般樣子或前面已保留的形態資料相同者略過
  await mapLimit([...formsBySpecies.keys()], 8, async (speciesId) => {
    const list = formsBySpecies.get(speciesId).sort((a, b) => a.id - b.id);
    const base = await getPokemon(speciesId);
    if (KEEP_ALL_FORMS.has(base.species.name)) return;
    const kept = [base];
    const distinct = list.filter((f) => {
      if (f.mega) return true;
      if (kept.some((k) => sameInBattle(f.pokemon, k))) return false;
      kept.push(f.pokemon);
      return true;
    });
    if (distinct.length) formsBySpecies.set(speciesId, distinct);
    else formsBySpecies.delete(speciesId);
  });

  // 有形態的物種，預設樣子也標上名稱（例如鬃岩狼人「白晝的樣子」）；沒有名稱的（如雷丘）就不標
  const defaultNames = new Map();
  await mapLimit([...formsBySpecies.keys()], 8, async (speciesId) => {
    const form = await getPokemonForm(speciesId);
    const name = localName(form.form_names, '');
    if (name) defaultNames.set(speciesId, name);
  });

  const result = [];
  for (const item of items) {
    result.push({ ...item, speciesId: item.id, formName: defaultNames.get(item.id) });
    for (const f of (formsBySpecies.get(item.id) || []).sort((a, b) => a.id - b.id)) {
      result.push({ id: f.id, speciesId: item.id, name: item.name, formName: f.formName });
    }
  }
  return result;
}

// 'tauros-paldea-combat-breed' → 依序試 'tauros-paldea-combat'、'tauros-paldea'、'tauros'
function guessSpecies(pokemonName, speciesByName) {
  const parts = pokemonName.split('-');
  for (let k = parts.length - 1; k >= 1; k--) {
    const id = speciesByName.get(parts.slice(0, k).join('-'));
    if (id) return id;
  }
  return null;
}

// 種族值、屬性、招式都相同 → 對戰上沒有差別
function sameInBattle(a, b) {
  const stats = (p) => p.stats.map((s) => `${s.stat.name}:${s.base_stat}`).join(',');
  const types = (p) => p.types.map((t) => t.type.name).join('/');
  return stats(a) === stats(b) && types(a) === types(b) && sameMoves(a, b);
}

// 只比較兩者都有資料的版本群組（形態推出時間不同，舊作的招式資料自然不會有）
function sameMoves(a, b) {
  const byGroup = (p) => {
    const map = new Map();
    for (const m of p.moves) {
      for (const d of m.version_group_details) {
        const group = d.version_group.name;
        if (!map.has(group)) map.set(group, new Set());
        map.get(group).add(m.move.name);
      }
    }
    return map;
  };
  const ma = byGroup(a);
  const mb = byGroup(b);
  const common = [...ma.keys()].filter((g) => mb.has(g));
  const groups = common.length ? common : null;
  const flatten = (map) => new Set(groups
    ? groups.flatMap((g) => [...map.get(g)].map((name) => `${g}:${name}`))
    : [...map.values()].flatMap((set) => [...set]));
  const sa = flatten(ma);
  const sb = flatten(mb);
  return sa.size === sb.size && [...sa].every((x) => sb.has(x));
}

function inVersionGroups(pokemon, versionGroups) {
  return pokemon.moves.some((m) =>
    m.version_group_details.some((d) => versionGroups.includes(d.version_group.name))
  );
}
