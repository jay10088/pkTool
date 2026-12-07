// 推薦隊伍（每週趨勢）：熱門寶可夢、崛起組合（附一支代表隊伍）、本期最大賽事前三名。
// 資料來自 Limitless 線上賽事的公開隊伍（js/core/trends.js 計算）。
import { renderPage } from '../../core/layout.js';
import { spriteUrl } from '../../core/pokeapi.js';
import { pokemonInfo, displayName } from '../../core/battle-data.js';
import { loadTrends, MAX_OFFSET } from '../../core/trends.js';
import { tournamentUrl } from '../../core/tournaments.js';
import { limitlessCredit } from '../../core/credits.js';
import { monHref, esc, cardHtml } from '../battle/ui.js';
import { teamCardHtml, bindTeamCards } from './team-card.js';

const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
const one = (v) => (Math.round(v * 10) / 10).toFixed(1);

export default function ([offsetParam] = []) {
  const offset = Math.max(0, Math.min(MAX_OFFSET, Number(offsetParam) || 0));
  const page = renderPage({
    title: '推薦隊伍',
    back: '#/teams',
    content: `
      <header class="trend-head">
        <div>
          <h2 data-ref="title">載入中…</h2>
          <p class="tour-meta" data-ref="meta"></p>
        </div>
        <nav class="trend-nav">
          ${offset < MAX_OFFSET ? `<a class="chip" href="#/teams/trends/${offset + 1}">‹ 上一期</a>` : ''}
          ${offset > 0 ? `<a class="chip" href="#/teams/trends/${offset - 1}">下一期 ›</a>` : ''}
        </nav>
      </header>
      <div data-ref="body"><p class="placeholder" data-ref="status">計算中…</p></div>
      <p class="credit">${limitlessCredit()}<br>每期取人數最多的 15 場線上賽事；與上一期同規則的賽事比較，樣本越多越可信。</p>
    `,
  });
  const $ = (ref) => page.querySelector(`[data-ref="${ref}"]`);
  bindTeamCards($('body'));
  render(page, $, offset);
}

async function render(page, $, offset) {
  let trends;
  try {
    trends = await loadTrends(offset, (text) => { if ($('status')) $('status').textContent = text; });
  } catch (err) {
    console.error(err);
    if (page.isConnected) $('body').innerHTML = `<p class="placeholder">${esc(err.message.startsWith('Limitless 請求') ? err.message : '無法取得賽事資料，請檢查網路後重試')}</p>`;
    return;
  }
  if (!page.isConnected) return;

  const { range } = trends;
  const last = new Date(range.end - 1);
  $('title').textContent = `${trends.regulation ?? '—'}・${md(range.start)}–${md(last)}`;
  $('meta').textContent = `${trends.tournamentCount} 場賽事・${trends.teamCount.toLocaleString()} 支隊伍${trends.hasPrevious ? '・與上一期比較' : '・上一期沒有同規則的資料'}`;
  if (!trends.teamCount) {
    $('body').innerHTML = '<p class="placeholder">這一期沒有足夠的賽事資料。</p>';
    return;
  }

  // 先取得所有會出現的寶可夢名稱
  const ids = new Set([
    ...trends.topMons.flatMap((m) => [m.id, ...m.mates.map((x) => x.id)]),
    ...trends.risingCores.flatMap((c) => [...c.ids, ...c.mates.map((x) => x.id)]),
  ]);
  const infos = new Map(await Promise.all([...ids].map(async (id) => [id, await pokemonInfo(id).catch(() => null)])));
  if (!page.isConnected) return;
  const name = (id) => esc(infos.get(id) ? displayName(infos.get(id)) : String(id));
  const sprite = (id, size = 48) => `<a href="${monHref(id, 'stats')}" title="${name(id)}"><img src="${spriteUrl(id)}" alt="" width="${size}" height="${size}" loading="lazy"></a>`;
  const delta = (cur, prev) => {
    if (prev == null) return `<span class="trend-delta">${one(cur)}%</span>`;
    const d = cur - prev;
    return `<span class="trend-delta ${d >= 0 ? 'is-up' : 'is-down'}">${d >= 0 ? '▲' : '▼'}${one(Math.abs(d))}</span>
      <small class="trend-change">${one(prev)}% → ${one(cur)}%</small>`;
  };
  const mates = (list) => (list.length ? `<div class="trend-mates"><span>常同隊</span>${list.map((m) => sprite(m.id, 36)).join('')}</div>` : '');

  const topMons = cardHtml('熱門寶可夢', `
    <ol class="trend-mons">${trends.topMons.map((m, i) => `
      <li>
        <span class="trend-no"><small>No.</small>${i + 1}</span>
        ${sprite(m.id, 56)}
        <div class="trend-info">
          <b>${name(m.id)}</b>
          <div>${delta(m.pct, m.prevPct)}</div>
          ${mates(m.mates)}
        </div>
      </li>`).join('')}
    </ol>`, { count: '採用率（變化為百分點）', className: 'is-wide' });

  const cores = trends.risingCores.length ? cardHtml(trends.hasPrevious ? '崛起組合' : '本期常見組合', `
    <div class="trend-cores">${trends.risingCores.map((c) => `
      <section class="trend-core">
        <header>
          <b>${c.ids.map(name).join(' ＋ ')}</b>
          <span class="trend-strength" data-level="${c.strength.level}" title="樣本強度">${c.count} 支<i></i><i></i><i></i>${c.strength.label}</span>
        </header>
        <div class="trend-core-main">
          <div class="trend-pair">${c.ids.map((id) => sprite(id, 56)).join('')}</div>
          <div class="trend-core-delta">${delta(c.pct, c.prevPct)}</div>
        </div>
        ${mates(c.mates)}
        ${c.team ? teamCardHtml(c.team, { showTournament: true }) : ''}
      </section>`).join('')}
    </div>`, { className: 'is-wide' }) : '';

  const biggest = trends.biggest?.teams.length ? cardHtml(`本期最大賽事・${esc(trends.biggest.tournament.name)}`, `
    <div class="tcard-grid">${trends.biggest.teams.map((t) => teamCardHtml(t)).join('')}</div>
    <p class="hint">${trends.biggest.tournament.players} 人・${md(trends.biggest.tournament.date)}・<a href="${tournamentUrl(trends.biggest.tournament.id)}" target="_blank" rel="noopener">在 Limitless 查看</a></p>`,
  { className: 'is-wide' }) : '';

  $('body').innerHTML = `<div class="bcard-grid">${topMons}${cores}${biggest}</div>`;
}
