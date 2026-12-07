// 色違收集的圖鑑選項。新增選項時在這裡加一筆即可。
// dexes：PokeAPI 的 pokedex 名稱（https://pokeapi.co/api/v2/pokedex），多個會依序合併、去除重複。
// versionGroups：開啟「形態」時，只納入出現在這些版本群組的形態；省略則納入全部形態。
// iconId：方框上顯示的色違寶可夢（全國圖鑑編號）。
// versionsFile：依「加入版本」排序並在每格下方標註版本（資料由 scripts/ 內的更新腳本產生）。
export const shinyLists = [
  { id: 'national',  title: '全國圖鑑', desc: '全部寶可夢',         iconId: 25,  dexes: ['national'] },
  { id: 'sv',        title: '朱紫',     desc: '帕底亞・北上・藍莓', iconId: 906, dexes: ['paldea', 'kitakami', 'blueberry'], versionGroups: ['scarlet-violet', 'the-teal-mask', 'the-indigo-disk'] },
  { id: 'za',        title: '傳說 Z-A', desc: '密阿雷市・異次元',   iconId: 152, dexes: ['lumiose-city', 'hyperspace'], versionGroups: ['legends-za', 'mega-dimension'] },
  { id: 'champions', title: '冠軍',     desc: 'Pokémon Champions',  iconId: 6,   dexes: ['champions'], versionGroups: ['champions'], versionsFile: 'data/champions-versions.json' },
];
