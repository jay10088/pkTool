// 隊伍板塊：
//   #/teams                   功能入口
//   #/teams/mine[/{id}]       我的隊伍（自建、匯入；之後的計算機、速度線會用到）
//   #/teams/reference         參考隊伍（VGCPastes：租借碼、Pokepaste、能力點數）
//   #/teams/trends[/{期}]     推薦隊伍（每週趨勢：熱門寶可夢、崛起組合、最大賽事）
//   #/teams/events[/{id}]     大賽隊伍（Limitless 線上賽事）
import { renderPage } from '../core/layout.js';
import { loadTeams } from '../core/my-teams.js';

const VIEWS = {
  mine: () => import('./teams/mine.js'),
  reference: () => import('./teams/reference.js'),
  trends: () => import('./teams/trends.js'),
  events: () => import('./teams/events.js'),
};

const FEATURES = [
  { id: 'mine', title: '我的隊伍', icon: '🛠️', desc: () => `${loadTeams().length} 支・自建與匯入` },
  { id: 'reference', title: '參考隊伍', icon: '📋', desc: () => '租借碼・完整配置' },
  { id: 'trends', title: '推薦隊伍', icon: '📈', desc: () => '每週趨勢・崛起組合' },
  { id: 'events', title: '大賽隊伍', icon: '🏆', desc: () => '線上賽事的公開隊伍' },
];

export default async function ({ params = [] } = {}) {
  const [view, ...rest] = params;
  if (!VIEWS[view]) {
    renderPage({
      title: '隊伍',
      back: true,
      content: `<nav class="feature-grid">${FEATURES.map((f) => `
        <a class="feature" href="#/teams/${f.id}">
          <span class="feature-icon" aria-hidden="true">${f.icon}</span>
          <span class="feature-title">${f.title}</span>
          <span class="feature-desc">${f.desc()}</span>
        </a>`).join('')}</nav>`,
    });
    return;
  }
  const hash = location.hash;
  const module = await VIEWS[view]();
  if (location.hash !== hash) return;
  module.default(rest);
}
