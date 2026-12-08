// 對戰資料首頁：上方功能入口，下方排行榜（單打／雙打）
// 排行榜列出冠軍可用的全部寶可夢（含地區型態等形態；超級進化在寶可夢頁切換查看），可依名次、使用率、能力值排序，並以屬性篩選、搜尋。
import { renderPage } from '../../core/layout.js';
import { spriteUrl } from '../../core/pokeapi.js';
import {
  getRankings, statName, formatLabel, displayName, STAT_KEYS,
} from '../../core/battle-data.js';
import { loadChampionsRoster } from '../../core/champions-roster.js';
import { usageStats } from '../../core/tournaments.js';
import { battleTypes } from '../../core/type-chart.js';
import { battleCredit, limitlessCredit } from '../../core/credits.js';
import {
  getFormat, formatToggleHtml, bindFormatToggle, monHref, typeChip, dateText, esc, pctText,
} from './ui.js';

// 功能入口：新增功能時在這裡加一筆，並建立 js/modules/battle/{id}.js
const FEATURES = [
  { id: 'dex', title: '圖鑑', desc: '種族值・努力值計算・相剋', icon: '📖' },
  { id: 'teams', title: '大賽隊伍', desc: '線上賽事前段隊伍', icon: '🏆', href: '#/battle/events' },
  { id: 'speed', title: '速度線', desc: '速度排序・順風・戲法空間', icon: '⚡' },
];

export default function () {
  const page = renderPage({
    title: '對戰資料',
    back: true,
    content: `
      <nav class="feature-grid">
        ${FEATURES.map((f) => `
          <a class="feature" href="${f.href ?? `#/battle/${f.id}`}">
            <span class="feature-icon" aria-hidden="true">${f.icon}</span>
            <span class="feature-title">${f.title}</span>
            <span class="feature-desc">${f.desc}</span>
          </a>`).join('')}
      </nav>

      <section class="rank-card">
        <header class="rank-head">
          <h2>排行榜</h2>
          ${formatToggleHtml()}
        </header>
        <p class="rank-meta" data-ref="meta"></p>
        <div class="rank-tools">
          <input type="search" data-ref="search" placeholder="搜尋名稱或特性" autocomplete="off">
          <button class="chip" data-ref="types-toggle" aria-expanded="false" aria-controls="type-filter">屬性 ▾</button>
        </div>
        <div class="type-filter" id="type-filter" data-ref="types" aria-label="屬性篩選" hidden></div>
        <p class="rank-status" data-ref="status">載入中…</p>
        <div class="rank-table-wrap">
          <table class="rank-table" data-ref="table" hidden>
            <thead><tr data-ref="head"></tr></thead>
            <tbody data-ref="body"></tbody>
          </table>
        </div>
        <p class="credit">${battleCredit()}<br>${limitlessCredit()}</p>
      </section>
    `,
  });

  const $ = (ref) => page.querySelector(`[data-ref="${ref}"]`);
  const state = {
    format: getFormat(),
    sort: { key: 'rank', dir: 1 },
    types: new Set(),
    query: '',
  };
  let roster = [];
  let ranks = new Map(); // showdownId → 名次
  let usage = null; // { usage: Map, … }
  let statLabels = STAT_KEYS;

  // ── 欄位 ──
  const columns = () => [
    { key: 'rank', label: '名次', sortable: true },
    ...(state.format === 'Doubles' ? [{ key: 'usage', label: '大賽使用率', sortable: true, desc: true }] : []),
    { key: 'name', label: '名稱' },
    { key: 'types', label: '屬性' },
    ...STAT_KEYS.map((k, i) => ({ key: k, label: statLabels[i], sortable: true, desc: true, num: true })),
    { key: 'total', label: '合計', sortable: true, desc: true, num: true },
    { key: 'abilities', label: '特性' },
  ];

  const statOf = (mon, key) => mon.stats[key]; // 種族值
  const totalOf = (mon) => STAT_KEYS.reduce((sum, k) => sum + statOf(mon, k), 0);
  // 超級進化在天梯上與一般樣子合併，排序時跟在一般樣子後面
  const rankOf = (mon) => ranks.get(mon.showdownId) ?? (mon.mega ? ranks.get(baseShowdown(mon)) : undefined);
  const baseShowdown = (mon) => roster.find((m) => m.id === mon.speciesId)?.showdownId;

  function sortValue(mon, key) {
    if (key === 'rank') return (rankOf(mon) ?? 1e6) + (mon.mega ? 0.5 : 0) + mon.order / 1e6;
    if (key === 'usage') return usage?.usage.get(mon.id) ?? 0;
    if (key === 'total') return totalOf(mon);
    return statOf(mon, key);
  }

  function renderHead() {
    $('head').innerHTML = columns().map((c) => {
      const active = state.sort.key === c.key;
      const arrow = active ? (state.sort.dir > 0 ? ' ▲' : ' ▼') : '';
      return `<th class="col-${c.key} ${c.num ? 'is-num' : ''}" ${active ? `aria-sort="${state.sort.dir > 0 ? 'ascending' : 'descending'}"` : ''}>
        ${c.sortable ? `<button data-sort="${c.key}">${esc(c.label)}${arrow}</button>` : esc(c.label)}</th>`;
    }).join('');
  }

  function matches(mon) {
    if (state.types.size && ![...state.types].every((t) => mon.types.some((x) => x.id === t))) return false;
    const q = state.query.trim().toLowerCase();
    if (!q) return true;
    return [mon.name, mon.formName, mon.enName, ...mon.abilities.map((a) => a.name)]
      .some((s) => s && s.toLowerCase().includes(q));
  }

  function renderBody() {
    const { key, dir } = state.sort;
    // 超級進化不在排行榜另列（天梯也與一般樣子合併），點進寶可夢頁再用形態切換查看
    const rows = roster.filter((mon) => !mon.mega && matches(mon))
      .sort((a, b) => (sortValue(a, key) - sortValue(b, key)) * dir || a.order - b.order);
    const doubles = state.format === 'Doubles';
    $('body').innerHTML = rows.map((mon) => {
      const rank = mon.mega ? null : rankOf(mon);
      const use = usage?.usage.get(mon.id);
      return `<tr data-id="${mon.id}" class="${rank && rank <= 3 ? 'is-top' : ''}">
        <td class="col-rank">${rank ? `#${rank}` : '—'}</td>
        ${doubles ? `<td class="col-usage">${use ? pctText(use) : (usage ? '—' : '…')}</td>` : ''}
        <td class="col-name"><a href="${monHref(mon.id, 'stats')}">
          <img src="${spriteUrl(mon.id)}" alt="" width="48" height="48" loading="lazy">
          <span>${esc(displayName(mon))}</span></a></td>
        <td class="col-types">${mon.types.map(typeChip).join('')}</td>
        ${STAT_KEYS.map((k) => `<td class="is-num">${statOf(mon, k)}</td>`).join('')}
        <td class="is-num col-total">${totalOf(mon)}</td>
        <td class="col-abilities">${mon.abilities.map((a) => `<span class="${a.hidden ? 'is-hidden' : ''}">${esc(a.name)}</span>`).join('')}</td>
      </tr>`;
    }).join('');
    $('status').textContent = rows.length ? `共 ${rows.length} 隻` : '找不到符合的寶可夢';
  }

  function renderMeta() {
    const parts = [`冠軍天梯・${formatLabel(state.format)}`];
    if (ranks.date) parts.push(`${dateText(ranks.date)} 更新`);
    if (state.format === 'Doubles' && usage) {
      parts.push(`大賽使用率：${usage.regulation}・近 ${usage.tournamentCount} 場 ${usage.teamCount} 隊`);
    }
    $('meta').textContent = parts.join('・');
  }

  const render = () => {
    if (!roster.length) return;
    $('table').hidden = false;
    renderHead();
    renderBody();
    renderMeta();
  };

  async function loadRanks(format) {
    try {
      const raw = await getRankings(format);
      if (format !== state.format) return;
      ranks = new Map(raw.rankings.map((r) => [r.showdownId, r.position]));
      ranks.date = raw.generatedAt ? new Date(raw.generatedAt) : null;
    } catch (err) {
      console.error(err);
      ranks = new Map();
    }
    render();
  }

  // ── 事件 ──
  page.addEventListener('click', (e) => {
    const sortBtn = e.target.closest('[data-sort]');
    if (sortBtn) {
      const col = columns().find((c) => c.key === sortBtn.dataset.sort);
      state.sort = state.sort.key === col.key
        ? { key: col.key, dir: -state.sort.dir }
        : { key: col.key, dir: col.desc ? -1 : 1 };
      render();
      return;
    }
    // 整列可點（連結以外的地方）
    const row = e.target.closest('tbody tr');
    if (row && !e.target.closest('a')) location.hash = monHref(Number(row.dataset.id), 'stats');
  });

  $('search').addEventListener('input', (e) => { state.query = e.target.value; renderBody(); });

  // 屬性篩選平常收起，點「屬性」展開；收起時按鈕上顯示已選的數量
  const typesToggle = $('types-toggle');
  const syncTypesToggle = () => {
    const open = !$('types').hidden;
    typesToggle.setAttribute('aria-expanded', String(open));
    typesToggle.setAttribute('aria-pressed', String(state.types.size > 0));
    typesToggle.textContent = `屬性${state.types.size ? ` ${state.types.size}` : ''} ${open ? '▴' : '▾'}`;
  };
  typesToggle.addEventListener('click', () => {
    $('types').hidden = !$('types').hidden;
    syncTypesToggle();
  });

  bindFormatToggle(page, (format) => {
    state.format = format;
    if (state.sort.key === 'usage') state.sort = { key: 'rank', dir: 1 };
    loadRanks(format);
  });

  // 屬性篩選
  battleTypes().then((types) => {
    if (!page.isConnected) return;
    $('types').innerHTML = types.map((t) => `<button class="type-toggle" data-type="${t.id}" aria-pressed="false">${typeChip(t)}</button>`).join('');
    $('types').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-type]');
      if (!btn) return;
      const on = !state.types.has(btn.dataset.type);
      if (on) state.types.add(btn.dataset.type); else state.types.delete(btn.dataset.type);
      btn.setAttribute('aria-pressed', String(on));
      syncTypesToggle();
      renderBody();
    });
  }).catch(() => {});

  // ── 載入 ──
  Promise.all(STAT_KEYS.map(statName)).then((labels) => { statLabels = labels; render(); }).catch(() => {});
  loadChampionsRoster((done, total) => {
    if (page.isConnected && !roster.length) $('status').textContent = `載入寶可夢資料… ${done} / ${total}`;
  }).then((list) => {
    if (!page.isConnected) return;
    roster = list;
    loadRanks(state.format);
  }).catch((err) => {
    console.error(err);
    $('status').textContent = '無法取得資料，請檢查網路後重試';
  });
  usageStats().then((u) => {
    usage = u;
    if (page.isConnected) render();
  }).catch((err) => {
    console.error(err);
    usage = { usage: new Map(), regulation: '—', tournamentCount: 0, teamCount: 0 };
    if (page.isConnected) render();
  });
}
