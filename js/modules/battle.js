// 對戰資料（冠軍）：上方是功能入口，下方是單打／雙打使用率排行。
//   #/battle                    功能入口＋排行
//   #/battle/dex                冠軍圖鑑（點進寶可夢頁）
//   #/battle/mon/{id}/{tab}     寶可夢頁：dex 圖鑑資料／stats 對戰統計
//   #/battle/events[/{id}]      大賽隊伍（與 #/teams/events 同一頁，返回留在對戰資料）
//   #/battle/speed              速度線
const VIEWS = {
  dex: () => import('./battle/dex.js'),
  mon: () => import('./battle/mon.js'),
  speed: () => import('./battle/speed.js'),
  events: () => import('./teams/events.js'),
};

export default async function ({ params = [] } = {}) {
  const [view, ...rest] = params;
  if (view === 'teams') { // 舊網址轉到隊伍板塊
    location.replace(`#/battle/events${rest[0] ? `/${rest[0]}` : ''}`);
    return;
  }
  const load = VIEWS[view] ?? (() => import('./battle/hub.js'));
  const hash = location.hash;
  const module = await load();
  if (location.hash !== hash) return; // 載入期間已切到別頁
  module.default(rest, { home: '#/battle' });
}
