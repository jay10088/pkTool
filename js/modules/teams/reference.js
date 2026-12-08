// 參考隊伍：VGCPastes Repository 的隊伍（依規則分頁），可搜尋、以寶可夢篩選，
// 瀏覽配置（含努力值）、複製租借碼／Showdown 格式、加入我的隊伍。
import { renderPage } from '../../core/layout.js';
import { spriteUrl, mapLimit } from '../../core/pokeapi.js';
import { pokemonInfo, displayName, itemInfo } from '../../core/battle-data.js';
import { loadReferenceTeams, teamIds, loadPaste } from '../../core/vgcpastes.js';
import { newTeam, saveTeam, memberFromLimitless, fillTeamFromLadder } from '../../core/my-teams.js';
import { vgcpastesCredit } from '../../core/credits.js';
import { AppStorage } from '../../core/storage.js';
import { esc } from '../battle/ui.js';
import { toast, copyText, memberDetailHtml } from './team-card.js';

const REG_KEY = 'teams-reference-regulation';
const STEP = 20;
const COMMON = 20; // 常見寶可夢篩選鈕數量

export default function () {
  const page = renderPage({
    title: '參考隊伍',
    back: '#/teams',
    content: `
      <div class="reg-filter" data-ref="regs"></div>
      <div class="rank-tools">
        <input type="search" data-ref="search" placeholder="搜尋玩家、賽事、寶可夢" autocomplete="off">
      </div>
      <div class="ref-filters">
        <button class="chip" data-flag="rental" aria-pressed="false">有租借碼</button>
        <button class="chip" data-flag="points" aria-pressed="false">有努力值</button>
      </div>
      <div class="ref-common" data-ref="common"></div>
      <p class="rank-status" data-ref="status">載入參考隊伍…</p>
      <div class="tcard-grid" data-ref="list"></div>
      <button class="btn-more" data-ref="more" hidden>顯示更多</button>
      <p class="credit">${vgcpastesCredit()}</p>
    `,
  });
  const $ = (ref) => page.querySelector(`[data-ref="${ref}"]`);
  const state = { regulation: null, query: '', rental: false, points: false, mons: new Set() };
  let sheets = [];
  let teams = [];
  let filtered = [];
  let shown = 0;
  const names = new Map(); // pokemon id → 繁中名稱（搜尋用）

  const idsOf = new Map(); // 隊伍 → PokeAPI id
  async function resolveIds(list) {
    await mapLimit(list.filter((t) => !idsOf.has(t)), 20, async (t) => idsOf.set(t, await teamIds(t)));
  }

  function matches(t) {
    if (state.rental && !t.rentalCode) return false;
    if (state.points && !t.hasPoints) return false;
    const ids = idsOf.get(t) || [];
    if (state.mons.size && ![...state.mons].every((id) => ids.includes(id))) return false;
    const q = state.query.trim().toLowerCase();
    if (!q) return true;
    return [t.player, t.description, t.event, t.id, ...t.mons, ...ids.map((id) => names.get(id))]
      .some((s) => s && s.toLowerCase().includes(q));
  }

  function cardHtml(t, index) {
    const ids = idsOf.get(t) || [];
    return `<article class="tcard rcard" data-index="${index}">
      <header class="rcard-head">
        <b>${esc(t.description || t.id)}</b>
        <small>${[t.player, t.date, t.event, t.rank].filter(Boolean).map(esc).join('・')}</small>
      </header>
      <div class="tcard-mons">${t.mons.map((name, i) => `
        <span class="rcard-mon" title="${esc(name)}">
          ${ids[i] ? `<img src="${spriteUrl(ids[i])}" alt="" width="56" height="56" loading="lazy">` : `<span>${esc(name)}</span>`}
          ${t.items[i] ? `<img class="item-icon" data-item="${esc(t.items[i])}" alt="${esc(t.items[i])}" title="${esc(t.items[i])}" width="24" height="24">` : ''}
        </span>`).join('')}</div>
      <div class="rcard-meta">
        ${t.rentalCode ? `<button class="rental" data-act="rental">租借碼 <b>${t.rentalCode}</b></button>` : '<span class="rental is-none">無租借碼</span>'}
        ${t.hasPoints ? '<span class="tag">有努力值</span>' : ''}
        <span class="rcard-links">
          ${t.paste ? `<a href="${t.paste}" target="_blank" rel="noopener">Pokepaste ↗</a>` : ''}
          ${t.source ? `<a href="${esc(t.source)}" target="_blank" rel="noopener">來源 ↗</a>` : ''}
          ${t.report ? `<a href="${esc(t.report)}" target="_blank" rel="noopener">報告 ↗</a>` : ''}
        </span>
      </div>
      <div class="tcard-actions">
        <button data-act="detail" aria-expanded="false" ${t.paste ? '' : 'disabled'}>瀏覽配置</button>
        <button data-act="copy" ${t.paste ? '' : 'disabled'}>複製 Showdown</button>
        <button data-act="save">加入我的隊伍</button>
      </div>
      <div class="tcard-detail" hidden></div>
    </article>`;
  }

  // 道具圖示（英文名稱 → PokeAPI）
  function fillItems(root) {
    root.querySelectorAll('img[data-item]:not([src])').forEach((img) => {
      itemInfo(img.dataset.item).then((x) => {
        if (x.sprite) { img.src = x.sprite; img.title = x.name; } else img.remove();
      });
    });
  }

  function showMore() {
    const slice = filtered.slice(shown, shown + STEP);
    $('list').insertAdjacentHTML('beforeend', slice.map((t, i) => cardHtml(t, shown + i)).join(''));
    fillItems($('list'));
    shown += slice.length;
    $('more').hidden = shown >= filtered.length;
  }

  function renderList() {
    filtered = teams.filter(matches);
    shown = 0;
    $('list').innerHTML = '';
    $('status').textContent = filtered.length ? `共 ${filtered.length} 隊` : '找不到符合的隊伍';
    showMore();
  }

  // 常見寶可夢篩選鈕（出現次數最多的）
  async function renderCommon() {
    const counts = new Map();
    teams.forEach((t) => (idsOf.get(t) || []).forEach((id) => id && counts.set(id, (counts.get(id) || 0) + 1)));
    const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, COMMON).map(([id]) => id);
    const infos = await Promise.all(top.map((id) => pokemonInfo(id).catch(() => null)));
    infos.forEach((info) => info && names.set(info.id, displayName(info)));
    $('common').innerHTML = `<span>常見</span>${top.map((id, i) => `
      <button class="mon-filter" data-mon="${id}" aria-pressed="${state.mons.has(id)}">
        <img src="${spriteUrl(id)}" alt="" width="32" height="32">${esc(infos[i] ? displayName(infos[i]) : id)}</button>`).join('')}`;
  }

  async function selectRegulation(reg) {
    state.regulation = reg;
    state.mons.clear();
    AppStorage.set(REG_KEY, reg);
    $('regs').innerHTML = sheets.map((s) => `<button class="chip" data-reg="${s.regulation}" aria-pressed="${s.regulation === reg}">規則 ${s.regulation}（${s.teams.length}）</button>`).join('');
    teams = sheets.find((s) => s.regulation === reg).teams;
    $('status').textContent = '整理寶可夢資料…';
    await resolveIds(teams);
    if (!page.isConnected || state.regulation !== reg) return;
    renderList();
    renderCommon();
    // 繁中名稱索引（讓中文搜尋找得到）
    const ids = [...new Set(teams.flatMap((t) => idsOf.get(t) || []).filter(Boolean))].filter((id) => !names.has(id));
    mapLimit(ids, 10, async (id) => {
      const info = await pokemonInfo(id).catch(() => null);
      if (info) names.set(id, displayName(info));
    }).then(() => { if (state.query) renderList(); });
  }

  // ── 事件 ──
  $('regs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-reg]');
    if (btn && btn.dataset.reg !== state.regulation) selectRegulation(btn.dataset.reg);
  });
  $('search').addEventListener('input', (e) => { state.query = e.target.value; renderList(); });
  page.querySelectorAll('[data-flag]').forEach((btn) => btn.addEventListener('click', () => {
    state[btn.dataset.flag] = !state[btn.dataset.flag];
    btn.setAttribute('aria-pressed', String(state[btn.dataset.flag]));
    renderList();
  }));
  $('common').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mon]');
    if (!btn) return;
    const id = Number(btn.dataset.mon);
    if (state.mons.has(id)) state.mons.delete(id); else state.mons.add(id);
    btn.setAttribute('aria-pressed', String(state.mons.has(id)));
    renderList();
  });
  $('more').addEventListener('click', showMore);

  $('list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const card = btn.closest('.rcard');
    const t = filtered[Number(card.dataset.index)];
    const act = btn.dataset.act;
    try {
      if (act === 'rental') {
        toast(await copyText(t.rentalCode) ? `已複製租借碼 ${t.rentalCode}` : '無法複製');
      }
      if (act === 'detail') {
        const box = card.querySelector('.tcard-detail');
        box.hidden = !box.hidden;
        btn.setAttribute('aria-expanded', String(!box.hidden));
        if (!box.hidden && !box.dataset.loaded) {
          box.dataset.loaded = '1';
          box.innerHTML = '<p class="placeholder">載入配置…</p>';
          const { members } = await loadPaste(t.paste);
          box.innerHTML = `<ul class="team-mon-grid">${(await Promise.all(members.map(memberDetailHtml))).join('')}</ul>`;
        }
      }
      if (act === 'copy') {
        const { text } = await loadPaste(t.paste);
        toast(await copyText(text) ? '已複製 Showdown 格式' : '無法複製');
      }
      if (act === 'save') {
        btn.disabled = true;
        // 有 Pokepaste 用完整配置（含努力值），沒有就只用寶可夢與道具
        const members = t.paste
          ? (await loadPaste(t.paste)).members
          : await Promise.all(t.mons.map((name, i) => memberFromLimitless({ name, item: t.items[i] })));
        const team = await fillTeamFromLadder(newTeam((t.description || t.id).slice(0, 40), members));
        team.source = t.paste || t.source;
        if (t.rentalCode) team.code = t.rentalCode; // 租借碼一起帶過去（我的隊伍裡叫隊伍碼）
        saveTeam(team);
        btn.disabled = false;
        toast(`已加入我的隊伍　<a href="#/teams/mine/${team.id}">編輯</a>`);
      }
    } catch (err) {
      console.error(err);
      btn.disabled = false;
      toast('無法取得配置，請稍後再試');
    }
  });

  loadReferenceTeams().then((list) => {
    if (!page.isConnected) return;
    sheets = list;
    if (!sheets.length) {
      $('status').textContent = '無法取得參考隊伍，請檢查網路後重試';
      return;
    }
    const saved = AppStorage.get(REG_KEY);
    selectRegulation(sheets.some((s) => s.regulation === saved) ? saved : sheets[0].regulation);
  }).catch((err) => {
    console.error(err);
    $('status').textContent = '無法取得參考隊伍，請檢查網路後重試';
  });
}
