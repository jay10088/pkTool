// 我的隊伍：自建隊伍（存在本機），之後的計算機、速度線都會用到。
//   #/teams/mine        隊伍清單：新增、匯入（Showdown 文字、大賽隊伍）、複製、刪除
//   #/teams/mine/{id}   編輯隊伍：6 格，每格可選寶可夢、特性、道具、性格、招式、努力值
import { renderPage } from '../../core/layout.js';
import { spriteUrl, getPokemon, getMove, localName, mapLimit } from '../../core/pokeapi.js';
import {
  pokemonInfo, displayName, abilityName, itemInfo, loadBattleData, loadNatures, statName, slugify,
  STAT_KEYS, MAX_POINTS, FORMATS, formatLabel,
} from '../../core/battle-data.js';
import { loadChampionsRoster } from '../../core/champions-roster.js';
import {
  loadTeams, getTeam, saveTeam, deleteTeam, newTeam, emptyMember, clampPoints, describeMember,
  parseShowdown, toShowdown, TOTAL_POINTS, teamFormat, fillFromLadder, fillTeamFromLadder,
} from '../../core/my-teams.js';
import { AppStorage } from '../../core/storage.js';
import { loadReferenceTeams } from '../../core/vgcpastes.js';
import { esc, dateText, typeChip, typeIcon, getFormat } from '../battle/ui.js';
import { openPokeDetail } from '../../core/poke-detail.js';
import { toast, copyText, memberPlateHtml } from './team-card.js';

// 性格表：列＝提升的能力、欄＝下降的能力；對角線是無加減的五種（遊戲固定的對應）
const NATURE_STATS = ['attack', 'defense', 'special-attack', 'special-defense', 'speed'];
const NEUTRAL_NATURES = { attack: 'hardy', defense: 'docile', 'special-attack': 'bashful', 'special-defense': 'quirky', speed: 'serious' };
function natureGridHtml(natures, statLabel) {
  const find = (up, down) => (up === down
    ? natures.find((n) => n.id === NEUTRAL_NATURES[up])
    : natures.find((n) => n.up === up && n.down === down));
  const short = (key) => statLabel(key).replace('攻擊', '攻').replace('防禦', '防');
  return `<table>
    <thead><tr><th></th>${NATURE_STATS.map((d) => `<th scope="col">${esc(short(d))}↓</th>`).join('')}</tr></thead>
    <tbody>${NATURE_STATS.map((up) => `<tr><th scope="row">${esc(short(up))}↑</th>${NATURE_STATS.map((down) => {
      const n = find(up, down);
      return n ? `<td><button type="button" class="${up === down ? 'is-neutral' : ''}" data-nature="${n.id}" aria-pressed="false">${esc(n.name)}</button></td>` : '<td></td>';
    }).join('')}</tr>`).join('')}</tbody>
  </table>`;
}

export default function ([id] = []) {
  if (id) renderEditor(id);
  else renderList();
}

// ── 清單 ─────────────────────────────────────

function renderList() {
  const page = renderPage({
    title: '我的隊伍',
    back: '#/teams',
    content: `
      <div class="mine-tools">
        <button class="btn-primary" data-act="new">＋ 新增隊伍</button>
        <button class="chip" data-act="import">貼上 Showdown 匯入</button>
        <a class="chip" href="#/teams/reference">從參考隊伍匯入</a>
        <a class="chip" href="#/teams/events">從大賽隊伍匯入</a>
        <a class="chip" href="#/teams/trends">從推薦隊伍匯入</a>
      </div>
      <form class="import-box" data-ref="import" hidden>
        <textarea data-ref="import-text" rows="8" placeholder="貼上 Showdown 格式的隊伍（Pokepaste、隊伍匯出文字）"></textarea>
        <div class="mine-tools"><button class="btn-primary" type="submit">匯入</button><button class="chip" type="button" data-act="import-cancel">取消</button></div>
      </form>
      <div class="mine-list" data-ref="list"></div>
    `,
  });
  const $ = (ref) => page.querySelector(`[data-ref="${ref}"]`);

  function render() {
    const teams = loadTeams();
    $('list').innerHTML = teams.length ? teams.map((t) => `
      <article class="mine-card" data-id="${t.id}">
        <a class="mine-card-main" href="#/teams/mine/${t.id}">
          <b>${esc(t.name)}<span class="format-badge" data-format="${teamFormat(t)}">${formatLabel(teamFormat(t))}</span></b>
          <small>${dateText(new Date(t.updatedAt))} 更新</small>
          <span class="mine-mons">${t.members.map((m) => (m.pokemonId
            ? `<img src="${spriteUrl(m.pokemonId)}" alt="" width="48" height="48" loading="lazy">`
            : '<span class="mine-empty"></span>')).join('')}</span>
        </a>
        <div class="tcard-actions">
          <a href="#/teams/mine/${t.id}">編輯</a>
          <button data-act="copy">複製 Showdown</button>
          <button data-act="delete">刪除</button>
        </div>
      </article>`).join('')
      : '<p class="placeholder">還沒有隊伍。可以新增，或從大賽、推薦隊伍按「加入我的隊伍」。</p>';
  }

  page.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const card = e.target.closest('.mine-card');
    if (act === 'new') {
      const team = newTeam('新隊伍', [], getFormat()); // 預設用對戰資料目前選的賽制
      saveTeam(team);
      location.hash = `#/teams/mine/${team.id}`;
    }
    if (act === 'import') { $('import').hidden = false; $('import-text').focus(); }
    if (act === 'import-cancel') $('import').hidden = true;
    if (act === 'copy' && card) {
      const ok = await copyText(await toShowdown(getTeam(card.dataset.id).members));
      toast(ok ? '已複製 Showdown 格式' : '無法複製');
    }
    if (act === 'delete' && card && confirm(`刪除「${getTeam(card.dataset.id)?.name}」？`)) {
      deleteTeam(card.dataset.id);
      render();
    }
  });

  $('import').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('import-text').value.trim();
    if (!text) return;
    const members = (await parseShowdown(text)).filter((m) => m.pokemonId);
    if (!members.length) {
      toast('看不懂這段文字，請確認是 Showdown 格式');
      return;
    }
    const team = await fillTeamFromLadder(newTeam('匯入的隊伍', members));
    saveTeam(team);
    location.hash = `#/teams/mine/${team.id}`;
  });

  render();
}

// ── 編輯 ─────────────────────────────────────

async function renderEditor(id) {
  const team = getTeam(id);
  const page = renderPage({ title: '編輯隊伍', back: '#/teams/mine' });
  if (!team) {
    page.innerHTML = '<p class="placeholder">找不到這支隊伍。</p>';
    return;
  }
  page.innerHTML = `
    <div class="team-head">
      <input class="team-name" data-ref="name" value="${esc(team.name)}" maxlength="40" aria-label="隊伍名稱">
      <div class="segmented" role="radiogroup" aria-label="這支隊伍的賽制">
        ${FORMATS.map((f) => `<button type="button" role="radio" data-team-format="${f.id}" aria-checked="${f.id === teamFormat(team)}">${f.label}</button>`).join('')}
      </div>
    </div>
    <label class="team-code">
      <span>隊伍碼</span>
      <input data-ref="code" value="${esc(team.code || '')}" maxlength="20" placeholder="遊戲內的租借隊伍碼（選填）" autocomplete="off" autocapitalize="characters" spellcheck="false">
    </label>
    <div class="mine-tools mine-tools-top">
      <button class="chip" data-act="speed">速度線比較</button>
      <button class="chip" data-act="preview">預覽整隊配置</button>
    </div>
    <div class="slot-grid" data-ref="slots"></div>
    <section class="slot-editor" data-ref="editor"></section>
    <div class="mine-tools">
      <button class="chip" data-act="copy">複製 Showdown</button>
      <button class="chip is-danger" data-act="delete">刪除隊伍</button>
    </div>
  `;
  const $ = (ref) => page.querySelector(`[data-ref="${ref}"]`);
  let current = 0;
  const save = () => saveTeam(team);

  async function renderSlots() {
    $('slots').innerHTML = team.members.map((m, i) => `
      <button class="slot ${i === current ? 'is-active' : ''}" data-slot="${i}">
        ${m.pokemonId ? `<img src="${spriteUrl(m.pokemonId)}" alt="" width="56" height="56">` : '<span class="slot-plus">＋</span>'}
        <span class="slot-name" data-ref="slot-name-${i}">${m.pokemonId ? '…' : `第 ${i + 1} 隻`}</span>
      </button>`).join('');
    team.members.forEach(async (m, i) => {
      if (!m.pokemonId) return;
      const info = await pokemonInfo(m.pokemonId).catch(() => null);
      const el = page.querySelector(`[data-ref="slot-name-${i}"]`);
      if (el && info) el.textContent = displayName(info);
    });
  }

  $('slots').addEventListener('click', (e) => {
    const slot = e.target.closest('[data-slot]');
    if (!slot) return;
    current = Number(slot.dataset.slot);
    renderSlots();
    renderSlotEditor();
  });
  $('name').addEventListener('change', () => { team.name = $('name').value.trim() || '新隊伍'; save(); });
  $('code').addEventListener('change', () => {
    const code = $('code').value.trim().toUpperCase();
    $('code').value = code;
    if (code) team.code = code; else delete team.code;
    team.codeChecked = true; // 使用者自己改過，不再從參考隊伍補
    save();
  });
  // 之前從參考隊伍加入、當時還沒帶隊伍碼的：依來源網址找回租借碼（只找一次）
  if (!team.code && !team.codeChecked && team.source) {
    loadReferenceTeams().then((sheets) => {
      const ref = sheets.flatMap((x) => x.teams).find((t) => t.rentalCode && (t.paste === team.source || t.source === team.source));
      team.codeChecked = true;
      if (ref && !team.code) {
        team.code = ref.rentalCode;
        if ($('code').isConnected && !$('code').value) $('code').value = ref.rentalCode;
      }
      save();
    }).catch(() => {});
  }
  // 隊伍賽制：影響「套用天梯常見配置」預設看哪一種天梯
  page.querySelectorAll('[data-team-format]').forEach((btn) => btn.addEventListener('click', () => {
    team.format = btn.dataset.teamFormat;
    page.querySelectorAll('[data-team-format]').forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
    save();
    renderSlotEditor();
  }));

  page.querySelectorAll('.mine-tools').forEach((bar) => bar.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'copy') {
      const ok = await copyText(await toShowdown(team.members));
      toast(ok ? '已複製 Showdown 格式' : '無法複製');
    }
    if (act === 'speed') {
      AppStorage.set('speed-team', team.id);
      location.hash = '#/battle/speed';
    }
    if (act === 'preview') openPreview(team);
    if (act === 'delete' && confirm(`刪除「${team.name}」？`)) {
      deleteTeam(team.id);
      location.hash = '#/teams/mine';
    }
  }));

  // 編輯中的那一格
  let editorToken = 0;
  async function renderSlotEditor() {
    const token = ++editorToken;
    const m = team.members[current];
    const box = $('editor');
    const changed = () => { save(); renderSlots(); };

    if (!m.pokemonId) {
      box.innerHTML = pickerHtml(current);
      mountPicker(box, async (pickedId) => {
        Object.assign(m, emptyMember(), { pokemonId: pickedId });
        box.innerHTML = '<p class="placeholder">帶入天梯常見配置…</p>';
        await fillFromLadder(m, teamFormat(team));
        changed();
        renderSlotEditor();
      });
      return;
    }

    box.innerHTML = '<p class="placeholder">載入中…</p>';
    const [info, natures, statLabels, pokemon] = await Promise.all([
      pokemonInfo(m.pokemonId),
      loadNatures(),
      Promise.all(STAT_KEYS.map(statName)),
      getPokemon(m.pokemonId),
    ]);
    if (token !== editorToken) return;
    const abilities = await Promise.all(pokemon.abilities.map(async (a) => ({ slug: a.ability.name, name: await abilityName(a.ability.name), hidden: a.is_hidden })));
    if (!m.ability && abilities[0]) { m.ability = abilities[0].slug; save(); }
    const [itemName, moveNames] = await Promise.all([
      m.item ? itemInfo(m.item).then((x) => x.name) : '',
      Promise.all(m.moves.map((mv) => (mv ? getMove(mv).then((x) => localName(x.names, mv)).catch(() => mv) : ''))),
    ]);
    if (token !== editorToken) return;

    const statLabel = (key) => statLabels[STAT_KEYS.indexOf(key)];
    // 超級進化：特性、道具固定（超級進化的特性、進化石），天梯數據是一般樣子的，不列特性、道具的常見選項
    const isMega = info.id !== info.speciesId && /-mega/.test(info.enName);
    box.innerHTML = `
      <header class="slot-head">
        <img src="${spriteUrl(m.pokemonId, 'home')}" alt="" width="88" height="88" onerror="this.onerror=null;this.src='${spriteUrl(m.pokemonId)}'">
        <div>
          <b>${esc(displayName(info))}</b>
          <div class="mon-types">${info.types.map(typeChip).join('')}</div>
          <div class="slot-head-actions">
            <button class="chip" data-act="change">更換寶可夢</button>
            <button class="chip" data-act="stats">種族值</button>
            <button class="chip is-danger" data-act="remove">移除</button>
          </div>
        </div>
      </header>
      <p class="slot-source" data-ref="source" hidden></p>
      <div class="slot-fields">
        <div class="slot-field">
          <span class="slot-label">特性 <span class="auto-tag" data-auto="ability" hidden>天梯第一・自動帶入</span></span>
          <div class="pick-row" data-ref="pick-ability"></div>
        </div>
        <div class="slot-field">
          <label class="slot-label" for="slot-item">道具 <span class="auto-tag" data-auto="item" hidden>天梯第一・自動帶入</span></label>
          <input id="slot-item" data-field="item" list="dl-items" value="${esc(itemName)}" placeholder="輸入或選擇道具" autocomplete="off">
          <datalist id="dl-items"></datalist>
          <div class="pick-row" data-ref="pick-item"></div>
        </div>
        <div class="slot-field slot-nature">
          <span class="slot-label">性格 <span class="auto-tag" data-auto="nature" hidden>天梯第一・自動帶入</span></span>
          <div class="pick-row" data-ref="pick-nature"></div>
          <button type="button" class="nature-btn" data-field="nature" aria-expanded="false"></button>
          <div class="nature-grid" data-ref="nature-grid" hidden>${natureGridHtml(natures, statLabel)}</div>
        </div>
        <fieldset class="slot-field">
          <legend>招式 <span class="auto-tag" data-auto="moves" hidden>天梯第一・自動帶入</span><small data-ref="move-status"></small></legend>
          <div class="slot-moves">
            ${m.moves.map((mv, i) => `<input data-move="${i}" list="dl-moves" value="${esc(moveNames[i])}" placeholder="招式 ${i + 1}" autocomplete="off">`).join('')}
          </div>
          <datalist id="dl-moves"></datalist>
          <div class="pick-row pick-moves" data-ref="pick-moves"></div>
        </fieldset>
        <fieldset class="slot-field">
          <legend>努力值 <span class="auto-tag" data-auto="points" hidden>天梯第一・自動帶入</span><small data-ref="points-left"></small></legend>
          <div class="slot-points">
            ${STAT_KEYS.map((key, i) => `
              <label><span>${esc(statLabel(key))}</span>
                <input type="number" inputmode="numeric" min="0" max="${MAX_POINTS}" data-point="${i}" value="${m.points[i]}">
                <b data-ref="stat-${i}"></b></label>`).join('')}
          </div>
          <div data-ref="pick-points"></div>
        </fieldset>
      </div>
    `;

    // 道具、招式的候選：天梯常見的排前面，招式另外列出這隻能學的全部招式
    const itemMap = new Map();
    const moveMap = new Map();
    const fillDatalist = (id, map) => {
      const dl = box.querySelector(`#${id}`);
      if (dl) dl.innerHTML = [...map.keys()].map((name) => `<option value="${esc(name)}"></option>`).join('');
    };
    const baseInfo = info.id === info.speciesId ? info : await pokemonInfo(info.speciesId).catch(() => info);
    loadLearnset(baseInfo.id, (done, total) => {
      const el = box.querySelector('[data-ref="move-status"]');
      if (el) el.textContent = done < total ? `載入可學招式… ${done}/${total}` : '';
    }).then((moves) => {
      if (token !== editorToken) return;
      moves.forEach((x) => { if (!moveMap.has(x.name)) moveMap.set(x.name, x.slug); });
      fillDatalist('dl-moves', moveMap);
    }).catch(() => {});

    async function updateStats() {
      const left = TOTAL_POINTS - m.points.reduce((a, b) => a + b, 0);
      box.querySelector('[data-ref="points-left"]').textContent = `剩 ${left} / ${TOTAL_POINTS}`;
      const d = await describeMember(m).catch(() => null);
      if (!d || token !== editorToken) return;
      d.stats.forEach((v, i) => {
        const el = box.querySelector(`[data-ref="stat-${i}"]`);
        if (el) el.textContent = v;
      });
    }

    // ── 天梯常見選項：直接列在各欄位下，點一下套用；選取的是目前的設定 ──
    let ladder = null; // 天梯數據（隊伍的賽制）；沒有資料時為 null
    const pctTag = (v) => `<small>${v.toFixed(1)}%</small>`;
    const pickBtn = (type, value, on, body, { disabled = false, extra = '' } = {}) => `<button type="button" class="pick${extra}" data-pick="${type}" data-value="${esc(value)}" aria-pressed="${on}"${disabled ? ' disabled' : ''}>${body}</button>`;
    // 只列常見的：性格 >5%、努力值 >2%（都不到門檻時至少留第一名）
    const atLeast = (list, min) => { const out = list.filter((x) => x.pct > min); return out.length ? out : list.slice(0, 1); };
    const sameArr = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    // 招式：加入空的招式欄（滿了就換掉不在天梯清單內的招式）
    const freeSlot = () => {
      const empty = m.moves.indexOf('');
      if (empty >= 0) return empty;
      const ladderSlugs = new Set((ladder?.moves || []).map((x) => x.slug));
      for (let i = m.moves.length - 1; i >= 0; i--) if (!ladderSlugs.has(m.moves[i])) return i;
      return -1;
    };

    let itemsOpen = false; // 道具的其他選項是否展開
    let movesOpen = false; // 招式的其他選項是否展開
    function renderPicks() {
      const set = (ref, html) => { box.querySelector(`[data-ref="${ref}"]`).innerHTML = html; };
      // 特性：這隻能有的特性都列出（取代下拉選單），有天梯數據時附使用率
      set('pick-ability', abilities.map((a) => {
        const u = !isMega && ladder?.abilities.find((x) => x.slug === a.slug);
        return pickBtn('ability', a.slug, a.slug === m.ability, `${esc(a.name)}${a.hidden ? '<em>夢特</em>' : ''}${u ? pctTag(u.pct) : ''}`);
      }).join(''));
      if (!ladder) { ['pick-item', 'pick-nature', 'pick-moves', 'pick-points'].forEach((r) => set(r, '')); return; }
      // 道具：先列前四名，其餘收在 ▾ 裡（目前選的就算在後面也照樣顯示）
      const itemBtn = (x) => pickBtn('item', x.slug, x.slug === m.item, `${x.sprite ? `<img src="${x.sprite}" alt="" width="22" height="22" loading="lazy">` : ''}${esc(x.name)}${pctTag(x.pct)}`);
      const shownItems = itemsOpen ? ladder.items : ladder.items.filter((x, i) => i < 4 || x.slug === m.item);
      const hiddenCount = ladder.items.length - shownItems.length;
      set('pick-item', isMega ? '' : [pickBtn('item', 'none', !m.item, '無', { extra: ' is-none' }),
        ...shownItems.map(itemBtn),
        ladder.items.length > 4 ? `<button type="button" class="pick pick-more" data-more="items" aria-expanded="${itemsOpen}">${itemsOpen ? '▴ 收起' : `▾ 其他 ${hiddenCount}`}</button>` : ''].join(''));
      set('pick-nature', atLeast(ladder.natures, 5).map((x) => pickBtn('nature', x.id, x.id === m.nature,
        `${esc(x.name)}${x.up && x.up.id !== x.down?.id ? `<em>${esc(x.up.name)}↑${esc(x.down.name)}↓</em>` : ''}${pctTag(x.pct)}`)).join(''));
      const full = freeSlot() < 0;
      // 招式：平常只顯示目前選上的，其餘收在 ▾ 裡
      const shownMoves = movesOpen ? ladder.moves : ladder.moves.filter((x) => m.moves.includes(x.slug));
      set('pick-moves', shownMoves.map((x) => {
        const on = m.moves.includes(x.slug);
        return pickBtn('move', x.slug, on, `${x.type ? typeIcon(x.type) : ''}<span>${esc(x.name)}</span>${pctTag(x.pct)}`, { disabled: !on && full });
      }).join('') + (ladder.moves.length > shownMoves.length || movesOpen
        ? `<button type="button" class="pick pick-more" data-more="moves" aria-expanded="${movesOpen}">${movesOpen ? '▴ 收起' : `▾ ${shownMoves.length ? '其他' : '常見招式'} ${ladder.moves.length - shownMoves.length}`}</button>`
        : ''));
      const spreads = atLeast(ladder.spreads, 2);
      set('pick-points', spreads.length ? `<table class="pick-spreads">
        <caption>常見組合（點一列套用）</caption>
        <thead><tr>${STAT_KEYS.map((k) => `<th>${esc(statLabel(k))}</th>`).join('')}<th>使用率</th></tr></thead>
        <tbody>${spreads.map((x, i) => `<tr data-pick="points" data-value="${i}" aria-selected="${sameArr(clampPoints(x.points), m.points)}" tabindex="0">
          ${x.points.map((v) => `<td class="${v ? '' : 'is-zero'}">${v}</td>`).join('')}<td>${x.pct.toFixed(1)}%</td></tr>`).join('')}</tbody>
      </table>` : '');
      box.querySelector('[data-ref="move-status"]').textContent ||= full ? '已滿，點亮著的招式可移除' : '';
    }

    // 自動帶入（天梯第一名）的欄位：標示出來，使用者改過就取消標示
    function showAuto() {
      const auto = m.auto || {};
      const autoMoves = auto.moves || [];
      box.querySelectorAll('[data-auto]').forEach((el) => {
        const k = el.dataset.auto;
        el.hidden = k === 'moves' ? !autoMoves.some((mv) => m.moves.includes(mv)) : !auto[k];
      });
      box.querySelector('[data-field="item"]').classList.toggle('is-auto', !!auto.item);
      natureBtn.classList.toggle('is-auto', !!auto.nature);
      box.querySelector('[data-ref="pick-ability"]').classList.toggle('is-auto', !!auto.ability);
      box.querySelectorAll('[data-move]').forEach((input, i) => input.classList.toggle('is-auto', !!m.moves[i] && autoMoves.includes(m.moves[i])));
      box.querySelectorAll('[data-point]').forEach((input) => input.classList.toggle('is-auto', !!auto.points));
    }
    function clearAuto(key, slug) {
      if (!m.auto) return;
      if (key === 'moves') m.auto.moves = (m.auto.moves || []).filter((mv) => mv !== slug);
      else delete m.auto[key];
      if (!m.auto.moves?.length) delete m.auto.moves;
      if (!Object.keys(m.auto).length) delete m.auto;
    }

    const setMoveInputs = async () => {
      const names = await Promise.all(m.moves.map((mv) => (mv
        ? ladder?.moves.find((x) => x.slug === mv)?.name ?? getMove(mv).then((x) => localName(x.names, mv)).catch(() => mv)
        : '')));
      box.querySelectorAll('[data-move]').forEach((input, i) => { input.value = names[i]; });
    };

    box.addEventListener('click', (e) => {
      const more = e.target.closest('[data-more]')?.dataset.more;
      if (more) {
        if (more === 'items') itemsOpen = !itemsOpen;
        else movesOpen = !movesOpen;
        renderPicks();
        return;
      }
      const el = e.target.closest('[data-pick]');
      if (!el || el.disabled) return;
      const { pick, value } = el.dataset;
      if (pick === 'move') { if (m.moves.includes(value)) clearAuto('moves', value); } else clearAuto(pick === 'points' ? 'points' : pick);
      if (pick === 'ability') m.ability = value;
      if (pick === 'item') {
        m.item = value === 'none' ? '' : value;
        box.querySelector('[data-field="item"]').value = value === 'none' ? '' : ladder.items.find((x) => x.slug === value)?.name ?? value;
      }
      if (pick === 'nature') { m.nature = value; showNature(); updateStats(); }
      if (pick === 'move') {
        if (m.moves.includes(value)) m.moves = m.moves.map((mv) => (mv === value ? '' : mv));
        else {
          const slot = freeSlot();
          if (slot < 0) return;
          m.moves[slot] = value;
        }
        setMoveInputs();
      }
      if (pick === 'points') {
        m.points = clampPoints(atLeast(ladder.spreads, 2)[Number(value)].points);
        box.querySelectorAll('[data-point]').forEach((input, i) => { input.value = m.points[i]; });
        updateStats();
      }
      save();
      renderPicks();
      showAuto();
    });

    // 性格：按鈕顯示目前選的，點開 5×5 表（列＝提升、欄＝下降）
    const natureBtn = box.querySelector('[data-field="nature"]');
    const natureGrid = box.querySelector('[data-ref="nature-grid"]');
    function showNature() {
      const n = natures.find((x) => x.id === m.nature);
      natureBtn.innerHTML = n
        ? `<b>${esc(n.name)}</b><small>${n.up ? `${esc(statLabel(n.up))}↑ ${esc(statLabel(n.down))}↓` : '無加減'}</small><span class="nature-more">全部性格</span>`
        : '<span class="nature-empty">未選擇</span><span class="nature-more">全部性格</span>';
      natureGrid.querySelectorAll('[data-nature]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.nature === m.nature)));
    }
    natureBtn.addEventListener('click', () => {
      natureGrid.hidden = !natureGrid.hidden;
      natureBtn.setAttribute('aria-expanded', String(!natureGrid.hidden));
    });
    natureGrid.addEventListener('click', (e) => {
      const cell = e.target.closest('[data-nature]');
      if (!cell) return;
      m.nature = cell.dataset.nature;
      clearAuto('nature');
      showAuto();
      save();
      updateStats();
      showNature();
      renderPicks();
      natureGrid.hidden = true;
      natureBtn.setAttribute('aria-expanded', 'false');
    });
    showNature();
    box.querySelector('[data-field="item"]').addEventListener('change', (e) => {
      const v = e.target.value.trim();
      m.item = v ? (itemMap.get(v) ?? slugify(v)) : '';
      clearAuto('item');
      showAuto();
      save();
      renderPicks();
    });
    box.querySelectorAll('[data-move]').forEach((input) => input.addEventListener('change', () => {
      const v = input.value.trim();
      clearAuto('moves', m.moves[Number(input.dataset.move)]);
      m.moves[Number(input.dataset.move)] = v ? (moveMap.get(v) ?? slugify(v)) : '';
      showAuto();
      save();
      renderPicks();
    }));
    box.querySelectorAll('[data-point]').forEach((input) => input.addEventListener('change', () => {
      const i = Number(input.dataset.point);
      const others = m.points.reduce((a, b, j) => (j === i ? a : a + b), 0);
      m.points[i] = Math.max(0, Math.min(MAX_POINTS, TOTAL_POINTS - others, Math.round(Number(input.value) || 0)));
      input.value = m.points[i];
      clearAuto('points');
      showAuto();
      save();
      updateStats();
      renderPicks();
    }));
    box.querySelector('.slot-head-actions').addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'change') {
        box.innerHTML = pickerHtml(current);
        mountPicker(box, (pickedId) => {
          // 同物種（例如切換超級進化）保留配置，換別隻則清空
          pokemonInfo(pickedId).then(async (p) => {
            if (p.speciesId !== info.speciesId) Object.assign(m, emptyMember());
            m.pokemonId = pickedId;
            box.innerHTML = '<p class="placeholder">帶入天梯常見配置…</p>';
            await fillFromLadder(m, teamFormat(team));
            changed();
            renderSlotEditor();
          });
        });
      }
      // 種族值：從下方滑出的資訊卡（跟圖鑑點寶可夢一樣）
      if (act === 'stats') openPokeDetail({ id: info.id, speciesId: info.speciesId, formName: info.formName });
      if (act === 'remove') {
        team.members[current] = emptyMember();
        changed();
        renderSlotEditor();
      }
    });

    renderPicks();
    showAuto();
    updateStats();
    // 賽制以隊伍為單位（隊伍名稱旁設定），常見選項跟著隊伍
    const format = teamFormat(team);
    loadBattleData(baseInfo.showdownId, format).then((data) => {
      if (token !== editorToken) return;
      const source = box.querySelector('[data-ref="source"]');
      // 只有沒資料時才提示
      if (!data) {
        source.textContent = `${formatLabel(format)}天梯沒有這隻寶可夢的資料，可以自己輸入`;
        source.hidden = false;
        return;
      }
      ladder = data;
      data.items.forEach((x) => itemMap.set(x.name, x.slug));
      data.moves.forEach((x) => { if (!moveMap.has(x.name)) moveMap.set(x.name, x.slug); });
      fillDatalist('dl-items', itemMap);
      fillDatalist('dl-moves', moveMap);
      renderPicks();
    }).catch(() => {
      if (token !== editorToken) return;
      const source = box.querySelector('[data-ref="source"]');
      source.textContent = '無法取得天梯數據，可以自己輸入';
      source.hidden = false;
    });
  }

  renderSlots();
  renderSlotEditor();
}

// 選寶可夢：從冠軍可用的寶可夢（含形態、超級進化）搜尋
function pickerHtml(index) {
  return `<div class="picker">
    <b>第 ${index + 1} 隻</b>
    <input type="search" data-ref="pick" placeholder="搜尋寶可夢名稱" autocomplete="off">
    <p class="rank-status" data-ref="pick-status">載入寶可夢清單…</p>
    <ul class="picker-list" data-ref="pick-list"></ul>
  </div>`;
}

function mountPicker(box, onPick) {
  const input = box.querySelector('[data-ref="pick"]');
  const list = box.querySelector('[data-ref="pick-list"]');
  const status = box.querySelector('[data-ref="pick-status"]');
  let roster = [];
  const render = () => {
    const q = input.value.trim().toLowerCase();
    const hits = roster.filter((m) => !q || [m.name, m.formName, m.enName].some((s) => s?.toLowerCase().includes(q))).slice(0, 30);
    list.innerHTML = hits.map((m) => `<li><button data-pick="${m.id}">
      <img src="${spriteUrl(m.id)}" alt="" width="40" height="40" loading="lazy"><span>${esc(displayName(m))}</span></button></li>`).join('');
    status.textContent = hits.length ? (q ? '' : '輸入名稱搜尋，或從常見的開始挑') : '找不到符合的寶可夢';
  };
  loadChampionsRoster((done, total) => { status.textContent = `載入寶可夢清單… ${done} / ${total}`; })
    .then((r) => { roster = r; render(); })
    .catch(() => { status.textContent = '無法取得寶可夢清單，請檢查網路後重試'; });
  input.addEventListener('input', render);
  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick]');
    if (btn) onPick(Number(btn.dataset.pick));
  });
  input.focus();
}

// 可學招式（冠軍有資料就只列冠軍的）：[{ slug, name }]
const learnsets = new Map();
function loadLearnset(pokemonId, onProgress) {
  if (!learnsets.has(pokemonId)) {
    learnsets.set(pokemonId, (async () => {
      const pokemon = await getPokemon(pokemonId);
      const inChampions = pokemon.moves.filter((x) => x.version_group_details.some((d) => d.version_group.name === 'champions'));
      const refs = inChampions.length ? inChampions : pokemon.moves;
      const moves = await mapLimit(refs, 10, async (x) => {
        const move = await getMove(x.move.name).catch(() => null);
        return { slug: x.move.name, name: move ? localName(move.names, x.move.name) : x.move.name };
      }, onProgress);
      return moves.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
    })().catch((err) => {
      learnsets.delete(pokemonId);
      throw err;
    }));
  }
  return learnsets.get(pokemonId);
}

// ── 整隊預覽：蓋滿整個畫面（不是瀏覽器全螢幕），上方是隊伍名稱與隊伍碼，下面六張橫向名牌 ──
async function openPreview(team) {
  const overlay = document.createElement('div');
  overlay.className = 'plate-overlay';
  overlay.dataset.view = AppStorage.get('plate-view') === 'stats' ? 'stats' : 'ability';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', '整隊預覽');
  overlay.innerHTML = `
    <header class="plate-bar">
      <b class="plate-team">${esc(team.name)}<span class="format-badge" data-format="${teamFormat(team)}">${formatLabel(teamFormat(team))}</span></b>
      <div class="plate-tabs segmented" role="radiogroup" aria-label="顯示內容">
        <button type="button" role="radio" data-view="ability" aria-checked="${overlay.dataset.view === 'ability'}">能力</button>
        <button type="button" role="radio" data-view="stats" aria-checked="${overlay.dataset.view === 'stats'}">狀態</button>
      </div>
      ${team.code ? `<button type="button" class="plate-code" data-act="copy-code" title="複製隊伍碼"><small>隊伍碼</small>${esc(team.code)}</button>` : ''}
      <button type="button" class="plate-rotate" data-act="rotate" hidden></button>
      <button type="button" class="plate-close" data-act="close" aria-label="關閉預覽">✕</button>
    </header>
    <div class="plate-body"><p class="placeholder">載入中…</p></div>`;
  document.body.append(overlay);
  document.body.classList.add('has-overlay');
  document.documentElement.classList.add('has-overlay'); // 旋轉後的版面比畫面寬，避免整頁出現捲軸

  // 手機直拿時預設把畫面轉成橫式（橫拿手機看）；瀏覽器沒辦法自己轉向，所以用 CSS 旋轉。
  // 右上 ⟳ 可切回直式（記住選擇）；手機本身轉橫時就不需要旋轉。
  let rotatePref = AppStorage.get('plate-rotate') !== false;
  const layout = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const portrait = h > w;
    const rotated = portrait && rotatePref;
    const [vw, vh] = rotated ? [h, w] : [w, h]; // 實際呈現的寬高
    overlay.style.setProperty('--plate-w', `${w}px`);
    overlay.style.setProperty('--plate-h', `${h}px`);
    overlay.classList.toggle('is-rotated', rotated);
    overlay.classList.toggle('is-wide', vw >= 560);
    overlay.classList.toggle('is-compact', vh <= 500);
    // 直拿手機時才顯示切換鈕；按鈕寫的是「切換後」的樣式
    const btn = overlay.querySelector('.plate-rotate');
    btn.hidden = !portrait;
    btn.textContent = rotated ? '直式' : '橫式';
    btn.setAttribute('aria-label', rotated ? '改成直式顯示' : '改成橫式顯示');
    fit();
  };
  // 一個畫面看完：內容比可用空間大時整體縮小（zoom），不用捲動；量的是排版尺寸，不受旋轉影響
  function fit() {
    const body = overlay.querySelector('.plate-body');
    const grid = body.querySelector('.plate-grid');
    if (!grid) return;
    grid.style.zoom = '';
    const cs = getComputedStyle(body);
    const availH = body.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const availW = body.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const scale = Math.min(1, availH / grid.offsetHeight, availW / grid.scrollWidth);
    if (scale < 1) grid.style.zoom = String(Math.max(0.5, scale * 0.98)); // 留一點餘裕，避免四捨五入後多出捲軸
  }
  layout();
  window.addEventListener('resize', layout);

  // 手機返回鍵關閉預覽：開啟時多推一筆歷史（網址不變），返回時只關預覽、不離開頁面
  history.pushState({ platePreview: true }, '');
  let closed = false;
  const close = ({ fromBack = false } = {}) => {
    if (closed) return;
    closed = true;
    overlay.remove();
    document.body.classList.remove('has-overlay');
    document.documentElement.classList.remove('has-overlay');
    window.removeEventListener('hashchange', onHash);
    window.removeEventListener('popstate', onBack);
    window.removeEventListener('resize', layout);
    document.removeEventListener('keydown', onKey);
    if (!fromBack && history.state?.platePreview) history.back(); // 用 ✕／Esc 關的，把多推的那筆退掉
  };
  const onBack = () => close({ fromBack: true });
  const onHash = () => close({ fromBack: true });
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  window.addEventListener('popstate', onBack);
  window.addEventListener('hashchange', onHash);
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', async (e) => {
    const tab = e.target.closest('.plate-tabs [data-view]'); // overlay 本身也有 data-view，要限定在切換鈕
    if (tab) {
      overlay.dataset.view = tab.dataset.view;
      AppStorage.set('plate-view', tab.dataset.view); // 記住上次看的分頁
      overlay.querySelectorAll('.plate-tabs [data-view]').forEach((b) => b.setAttribute('aria-checked', String(b === tab)));
      fit();
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') close();
    if (act === 'rotate') {
      rotatePref = !rotatePref;
      AppStorage.set('plate-rotate', rotatePref);
      layout();
    }
    if (act === 'copy-code') {
      // 全螢幕時看不到頁面上的提示，直接在按鈕上顯示
      const btn = e.target.closest('[data-act]');
      const ok = await copyText(team.code);
      btn.querySelector('small').textContent = ok ? '已複製' : '無法複製';
      setTimeout(() => { btn.querySelector('small').textContent = '隊伍碼'; }, 1500);
    }
  });

  const html = (await Promise.all(team.members.map((m, i) => memberPlateHtml(m, i + 1)))).join('');
  if (closed) return;
  overlay.querySelector('.plate-body').innerHTML = html ? `<ul class="plate-grid">${html}</ul>` : '<p class="placeholder">隊伍是空的。</p>';
  fit();
}
