// 屬性相剋：全部由 PokeAPI 的屬性資料（damage_relations）計算，不寫死相剋表。
import { listAll, get } from './pokeapi.js';
import { typeInfo } from './battle-data.js';

let typesPromise = null;
/** 對戰中實際存在的屬性（排除星晶、未知、暗影等沒有寶可夢的屬性），依 PokeAPI 順序 */
export function battleTypes() {
  if (!typesPromise) {
    typesPromise = listAll('type')
      .then((refs) => Promise.all(refs.map((r) => get(r.url))))
      .then((types) => Promise.all(types
        .filter((t) => t.pokemon.length && t.id < 10000)
        .sort((a, b) => a.id - b.id)
        .map(async (t) => ({ ...(await typeInfo(t.name)), relations: t.damage_relations }))))
      .catch((err) => {
        typesPromise = null;
        throw err;
      });
  }
  return typesPromise;
}

/**
 * 防守相剋：每種攻擊屬性打在這組屬性上的倍率。
 * @param {string[]} defending 屬性代號，例如 ['fire', 'flying']
 * @returns {Promise<{ type: object, multiplier: number }[]>}
 */
export async function defenseMatchups(defending) {
  const types = await battleTypes();
  const byId = new Map(types.map((t) => [t.id, t]));
  return types.map((attack) => {
    let multiplier = 1;
    for (const id of defending) {
      const rel = byId.get(id)?.relations;
      if (!rel) continue;
      const has = (list) => list.some((x) => x.name === attack.id);
      if (has(rel.no_damage_from)) multiplier *= 0;
      else if (has(rel.double_damage_from)) multiplier *= 2;
      else if (has(rel.half_damage_from)) multiplier *= 0.5;
    }
    return { type: attack, multiplier };
  });
}
