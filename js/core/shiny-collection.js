// 色違收集紀錄：全站共用一份，以全國圖鑑編號記錄。
// 在任何圖鑑（冠軍、朱紫…）標記的寶可夢，在其他圖鑑也會顯示為已收集。
import { AppStorage } from './storage.js';

const KEY = 'shiny-collected';

let collected = null;

function load() {
  if (!collected) {
    const saved = AppStorage.get(KEY);
    collected = new Set(Array.isArray(saved) ? saved : []);
  }
  return collected;
}

export function isCollected(id) {
  return load().has(id);
}

/** 切換收集狀態，回傳切換後是否為已收集 */
export function toggleCollected(id) {
  const set = load();
  if (set.has(id)) set.delete(id);
  else set.add(id);
  AppStorage.set(KEY, [...set].sort((a, b) => a - b));
  return set.has(id);
}

/** 某份清單中已收集的數量 */
export function countCollected(ids) {
  const set = load();
  return ids.reduce((n, id) => n + (set.has(id) ? 1 : 0), 0);
}
