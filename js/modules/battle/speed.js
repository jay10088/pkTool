// 速度線：冠軍寶可夢在等級 50 的速度（含可用的超級進化），可套用順風、講究圍巾，或依戲法空間反向排序。
// 速度 = (種族值 + 20 + 能力點數) × 性格，見 battle-data.js 的 statValue。
import { renderPage } from '../../core/layout.js';
import { spriteUrl } from '../../core/pokeapi.js';
import { getRankings, statValue, displayName, MAX_POINTS } from '../../core/battle-data.js';
import { loadChampionsRoster } from '../../core/champions-roster.js';
import { battleCredit } from '../../core/credits.js';
import { AppStorage } from '../../core/storage.js';
import { loadTeams, getTeam, describeMember } from '../../core/my-teams.js';
import {
  getFormat, formatToggleHtml, bindFormatToggle, monHref, esc,
} from './ui.js';

const SCOPE_KEY = 'battle-speed-scope';
const TEAM_KEY = 'speed-team'; // 一起比較的我的隊伍
const TOP = 50;
const MODIFIERS = [
  { id: '1', label: '無', mult: 1 },
  { id: '2', label: '順風 ×2', mult: 2 },
  { id: '1.5', label: '講究圍巾 ×1.5', mult: 1.5 },
];

// 四種常見配置：最速（32 點、加速度性格）、準速（32 點、不加減）、無振（0 點）、最慢（0 點、減速度性格）
const TIERS = [
  { id: 'max', label: '最速', note: `${MAX_POINTS}點↑`, points: MAX_POINTS, nature: 1.1 },
  { id: 'full', label: '準速', note: `${MAX_POINTS}點`, points: MAX_POINTS, nature: 1 },
  { id: 'none', label: '無振', note: '0點', points: 0, nature: 1 },
  { id: 'min', label: '最慢', note: '0點↓', points: 0, nature: 0.9 },
];

export default function () {
  const page = renderPage({
    title: '速度線',
    back: '#/battle',
    content: `
      <section class="rank-card">
        <div class="speed-tools">
          <div class="rank-head">${formatToggleHtml()}
            <div class="segmented" role="radiogroup" aria-label="範圍">
              <button role="radio" data-scope="top">前 ${TOP} 名</button>
              <button role="radio" data-scope="all">全部</button>
            </div>
          </div>
          <div class="rank-head">
            <div class="segmented" role="radiogroup" aria-label="速度修正">
              ${MODIFIERS.map((m) => `<button role="radio" data-mod="${m.id}">${m.label}</button>`).join('')}
            </div>
            <button class="chip" data-ref="tr" aria-pressed="false">戲法空間</button>
          </div>
          <label class="speed-compare">比較速度 <input type="number" inputmode="numeric" min="1" data-ref="mine" placeholder="輸入數值"></label>
          <label class="speed-compare">我的隊伍
            <select data-ref="team">
              <option value="">不顯示</option>
              ${loadTeams().map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}
            </select>
          </label>
        </div>
        <p class="rank-status" data-ref="status">載入中…</p>
        <div class="rank-table-wrap">
          <table class="rank-table speed-table" data-ref="table" hidden>
            <thead><tr>
              <th>名次</th><th>名稱</th><th class="is-num">種族</th>
              ${TIERS.map((t) => `<th class="is-num" data-tier="${t.id}">${t.label}<small>${t.note}</small></th>`).join('')}
            </tr></thead>
            <tbody data-ref="body"></tbody>
          </table>
        </div>
        <p class="hint">Lv.50 的速度實際數值。最速 = 速度 ${MAX_POINTS} 點＋加速度性格（膽小、爽朗等）；準速 = ${MAX_POINTS} 點、性格不加減速度；無振 = 速度 0 點（沒投資）、性格不加減；最慢 = 0 點＋減速度性格（勇敢、冷靜等），戲法空間用。↑↓ 為性格加減。名次依天梯排行，超級進化併入一般樣子。</p>
        <p class="credit">${battleCredit()}</p>
      </section>
    `,
  });
  const $ = (ref) => page.querySelector(`[data-ref="${ref}"]`);
  const state = {
    scope: AppStorage.get(SCOPE_KEY) === 'all' ? 'all' : 'top',
    mod: '1',
    trickRoom: false,
    mine: null,
    team: [], // [{ id, name, speed }] 我的隊伍各隻的實際速度（未含順風等修正）
  };
  let roster = [];
  let ranks = new Map();

  const rankOf = (mon) => ranks.get(mon.showdownId) ?? ranks.get(roster.find((m) => m.id === mon.speciesId)?.showdownId);
  const speedOf = (mon, tier) => {
    const mult = MODIFIERS.find((m) => m.id === state.mod).mult;
    return Math.floor(statValue(mon.stats.speed, tier.points, tier.nature) * mult);
  };

  function render() {
    if (!roster.length) return;
    const key = state.trickRoom ? TIERS.at(-1) : TIERS[0];
    const rows = roster
      .filter((m) => (state.scope === 'all' ? true : (rankOf(m) ?? Infinity) <= TOP))
      .map((m) => ({ mon: m, sort: speedOf(m, key) }))
      .sort((a, b) => (state.trickRoom ? a.sort - b.sort : b.sort - a.sort) || a.mon.order - b.mon.order);

    // 「比較速度」的位置標記
    let markerAt = -1;
    if (state.mine) {
      markerAt = rows.findIndex((r) => (state.trickRoom ? r.sort > state.mine : r.sort < state.mine));
      if (markerAt < 0) markerAt = rows.length;
    }
    const marker = `<tr class="speed-marker"><td colspan="${3 + TIERS.length}">▶ 比較速度 ${state.mine}</td></tr>`;

    // 我的隊伍：依實際速度（套用修正後）插在對應位置
    const mult = MODIFIERS.find((m) => m.id === state.mod).mult;
    const mineRows = state.team.map((t) => ({ ...t, value: Math.floor(t.speed * mult) }));
    const before = (value, r) => (state.trickRoom ? value <= r.sort : value >= r.sort);
    const mineAt = (i) => mineRows
      .filter((t) => (i === rows.length || before(t.value, rows[i])) && (i === 0 || !before(t.value, rows[i - 1])))
      .map((t) => `<tr class="speed-mine"><td colspan="${3 + TIERS.length}">
        <img src="${spriteUrl(t.id)}" alt="" width="32" height="32">★ 我的 ${esc(t.name)}　<b>${t.value}</b></td></tr>`).join('');

    $('body').innerHTML = rows.map((r, i) => {
      const rank = rankOf(r.mon);
      return `${mineAt(i)}${i === markerAt ? marker : ''}<tr data-id="${r.mon.id}">
        <td class="col-rank">${rank ? `#${rank}` : '—'}</td>
        <td class="col-name"><a href="${monHref(r.mon.id, 'dex')}">
          <img src="${spriteUrl(r.mon.id)}" alt="" width="40" height="40" loading="lazy"><span>${esc(displayName(r.mon))}</span></a></td>
        <td class="is-num">${r.mon.stats.speed}</td>
        ${TIERS.map((t) => `<td class="is-num ${t === key ? 'is-key' : ''}">${speedOf(r.mon, t)}</td>`).join('')}
      </tr>`;
    }).join('') + mineAt(rows.length) + (markerAt === rows.length ? marker : '');
    $('table').hidden = false;
    $('status').textContent = `${rows.length} 隻・${state.trickRoom ? '戲法空間：慢的先動' : '快的先動'}`;
  }

  // 控制項
  const bindRadio = (attr, get, set) => {
    const buttons = [...page.querySelectorAll(`[data-${attr}]`)];
    const sync = () => buttons.forEach((b) => b.setAttribute('aria-checked', String(b.dataset[attr] === get())));
    buttons.forEach((b) => b.addEventListener('click', () => { set(b.dataset[attr]); sync(); render(); }));
    sync();
  };
  bindRadio('scope', () => state.scope, (v) => { state.scope = v; AppStorage.set(SCOPE_KEY, v); });
  bindRadio('mod', () => state.mod, (v) => { state.mod = v; });
  $('tr').addEventListener('click', () => {
    state.trickRoom = !state.trickRoom;
    $('tr').setAttribute('aria-pressed', String(state.trickRoom));
    render();
  });
  $('mine').addEventListener('input', (e) => { state.mine = Number(e.target.value) || null; render(); });

  async function loadTeam(id) {
    const team = id ? getTeam(id) : null;
    AppStorage.set(TEAM_KEY, team ? id : '');
    $('team').value = team ? id : '';
    const members = team ? await Promise.all(team.members.map((m) => describeMember(m).catch(() => null))) : [];
    state.team = members.filter(Boolean).map((d) => ({ id: d.info.id, name: displayName(d.info), speed: d.stats[5] }));
    render();
  }
  $('team').addEventListener('change', (e) => loadTeam(e.target.value));
  loadTeam(AppStorage.get(TEAM_KEY));

  async function loadRanks(format) {
    try {
      const raw = await getRankings(format);
      ranks = new Map(raw.rankings.map((r) => [r.showdownId, r.position]));
    } catch (err) {
      console.error(err);
      ranks = new Map();
    }
    render();
  }
  bindFormatToggle(page, loadRanks);

  loadChampionsRoster((done, total) => {
    if (page.isConnected && !roster.length) $('status').textContent = `載入寶可夢資料… ${done} / ${total}`;
  }).then((list) => {
    if (!page.isConnected) return;
    roster = list;
    loadRanks(getFormat());
  }).catch((err) => {
    console.error(err);
    $('status').textContent = '無法取得資料，請檢查網路後重試';
  });
}
