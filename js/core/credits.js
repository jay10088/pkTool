// 各資料來源的出處與授權標註。顯示位置：
// - PokeAPI、圖片版權：「關於」頁（js/modules/about.js）
// - 神奇寶貝百科（CC BY-NC-SA 3.0）：用到加入版本的清單下方，以及「關於」頁
// - championsbattledata.com：天梯數據出現處（規則要求的固定英文句子＋連結），以及「關於」頁
// - Limitless：大賽隊伍、同隊率出現處，以及「關於」頁
// - VGCPastes（＋pokepast.es）：參考隊伍出現處，以及「關於」頁
import { BATTLE_SOURCE_URL, BATTLE_SOURCE_NAME } from './battle-data.js';
import { LIMITLESS_URL } from './tournaments.js';
import { SHEET_URL, VGCPASTES_URL } from './vgcpastes.js';

export const WIKI_PAGE_URL = 'https://wiki.52poke.com/zh-hant/' + encodeURIComponent('寶可夢列表（Champions）');
export const WIKI_LICENSE_URL = 'https://creativecommons.org/licenses/by-nc-sa/3.0/deed.zh_TW';

const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

/** 冠軍「加入版本」資料的出處標註（CC BY-NC-SA 3.0 要求：署名、標示授權、註明有修改） */
export function wikiCredit() {
  return `加入版本整理自${link(WIKI_PAGE_URL, '神奇寶貝百科「寶可夢列表（Champions）」')}，
    依 ${link(WIKI_LICENSE_URL, 'CC BY-NC-SA 3.0')} 授權使用（僅擷取版本號）`;
}

/** championsbattledata.com 使用規則要求的標註（含連結） */
export function battleCredit() {
  return `Battle data provided by ${link(BATTLE_SOURCE_URL, BATTLE_SOURCE_NAME)}（非官方，整理自 Pokémon HOME 天梯，每日更新）`;
}

/** Limitless 大賽資料的出處 */
export function limitlessCredit() {
  return `大賽資料來源：${link(LIMITLESS_URL, 'Limitless')}（線上賽事公開隊伍）`;
}

/** VGCPastes 參考隊伍的出處 */
export function vgcpastesCredit() {
  return `參考隊伍來源：${link(SHEET_URL, 'VGCPastes Repository')}（${link(VGCPASTES_URL, '@VGCPastes')} 社群整理），配置取自 ${link('https://pokepast.es/', 'pokepast.es')}`;
}
