// 板塊清單：新增板塊時，在這裡加一筆，並在 js/modules/ 建立同名檔案（file）
export const boards = [
  { id: 'dex',   title: '圖鑑',     desc: '全國圖鑑一覽',       icon: '📖', file: 'dex' },
  { id: 'shiny', title: '色違收集', desc: '記錄已收集的色違', icon: '✨', file: 'shiny' },
  { id: 'battle', title: '對戰資料', desc: '冠軍排行・大賽隊伍・速度線', icon: '⚔️', file: 'battle' },
  { id: 'teams', title: '隊伍', desc: '自建隊伍・推薦隊伍', icon: '👥', file: 'teams' },
  { id: 'eggs',  title: '蛋種清單', desc: '連結自己的試算表・球種收藏', icon: '🥚', file: 'eggs' },
  { id: 'calc',  title: '計算機',   desc: '各種數值計算',     icon: '🧮', file: 'calc' },
];
