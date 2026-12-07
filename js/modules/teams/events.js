// 大賽隊伍：Limitless 線上賽事的公開隊伍。
//   #/teams/events        賽事清單（依規則篩選）
//   #/teams/events/{id}   某場賽事的名次與隊伍（可瀏覽配置、複製、加入我的隊伍）
// 對戰資料也從 #/battle/events 開啟同一頁；home 是所屬板塊，返回鍵與連結都留在該板塊內。
import { renderPage } from '../../core/layout.js';
import { loadTournaments, loadTournamentDetails, loadStandings, tournamentUrl } from '../../core/tournaments.js';
import { limitlessCredit } from '../../core/credits.js';
import { AppStorage } from '../../core/storage.js';
import { esc, dateText } from '../battle/ui.js';
import { teamCardHtml, fillSprites, bindTeamCards } from './team-card.js';

const REG_KEY = 'teams-events-regulation';
const STEP = 24;

export default function ([id] = [], { home = '#/teams' } = {}) {
  if (id) renderStandings(id, home);
  else renderList(home);
}

async function renderList(home) {
  const page = renderPage({
    title: '大賽隊伍',
    back: home,
    content: `
      <div class="reg-filter" data-ref="regs"></div>
      <p class="rank-status" data-ref="status">載入賽事…</p>
      <ul class="tour-list" data-ref="list"></ul>
      <p class="credit">${limitlessCredit()}<br>只列出已結束、有公開隊伍的線上賽事。</p>
    `,
  });
  const $ = (ref) => page.querySelector(`[data-ref="${ref}"]`);
  let data;
  try {
    data = await loadTournaments();
  } catch (err) {
    console.error(err);
    $('status').textContent = '無法取得賽事，請檢查網路後重試';
    return;
  }
  if (!page.isConnected) return;
  let reg = data.regulations.includes(AppStorage.get(REG_KEY)) ? AppStorage.get(REG_KEY) : data.regulations[0];

  function render() {
    $('regs').innerHTML = data.regulations.map((r) => `<button class="chip" data-reg="${r}" aria-pressed="${r === reg}">規則 ${r}</button>`).join('');
    const list = data.tournaments.filter((t) => t.regulation === reg);
    $('status').textContent = list.length ? `${list.length} 場` : '這個規則還沒有賽事';
    $('list').innerHTML = list.map((t) => `
      <li><a class="tour-row" href="${home}/events/${t.id}">
        <span class="tour-name">${esc(t.name)}</span>
        <span class="tour-meta">${dateText(t.date)}・${t.players} 人</span>
      </a></li>`).join('');
  }
  $('regs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-reg]');
    if (!btn) return;
    reg = btn.dataset.reg;
    AppStorage.set(REG_KEY, reg);
    render();
  });
  render();
}

async function renderStandings(id, home) {
  const page = renderPage({
    title: '大賽隊伍',
    back: `${home}/events`,
    content: `
      <header class="tour-head" data-ref="head"><p class="placeholder">載入中…</p></header>
      <div class="tcard-grid" data-ref="list"></div>
      <button class="btn-more" data-ref="more" hidden>顯示更多</button>
      <p class="credit">${limitlessCredit()}</p>
    `,
  });
  const $ = (ref) => page.querySelector(`[data-ref="${ref}"]`);
  let details, standings;
  try {
    [details, standings] = await Promise.all([loadTournamentDetails(id), loadStandings(id)]);
  } catch (err) {
    console.error(err);
    $('head').innerHTML = `<p class="placeholder">${esc(err.message.startsWith('Limitless 請求') ? err.message : '無法取得賽事資料，請檢查網路後重試')}</p>`;
    return;
  }
  if (!page.isConnected) return;

  $('head').innerHTML = `
    <h2>${esc(details.name)}</h2>
    <p class="tour-meta">${dateText(new Date(details.date))}・${details.players} 人・${esc(details.organizer?.name ?? '')}
      ・<a href="${tournamentUrl(id)}" target="_blank" rel="noopener">在 Limitless 查看</a></p>
  `;

  let shown = 0;
  function showMore() {
    const slice = standings.slice(shown, shown + STEP);
    $('list').insertAdjacentHTML('beforeend', slice.map((s) => teamCardHtml(s)).join(''));
    fillSprites($('list'));
    shown += slice.length;
    $('more').hidden = shown >= standings.length;
  }

  bindTeamCards($('list'));
  $('more').addEventListener('click', showMore);
  if (!standings.length) $('list').innerHTML = '<p class="placeholder">這場賽事沒有公開隊伍。</p>';
  else showMore();
}
