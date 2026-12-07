// 我的隊伍：自建隊伍（存在本機），之後的計算機、速度線都會用到。
//   #/teams/mine        隊伍清單：新增、匯入（Showdown 文字、大賽隊伍）、複製、刪除
//   #/teams/mine/{id}   編輯隊伍：6 格，每格可選寶可夢、特性、道具、性格、招式、能力點數
import { renderPage } from '../../core/layout.js';
import { spriteUrl, getPokemon, getMove, localName, mapLimit } from '../../core/pokeapi.js';
import {
  pokemonInfo, displayName, abilityName, itemInfo, loadBattleData, loadNatures, statName, slugify,
  STAT_KEYS, MAX_POINTS, FORMATS, formatLabel,
} from '../../core/battle-data.js';
import { loadChampionsRoster } from '../../core/champions-roster.js';
import {
  loadTeams, getTeam, saveTeam, deleteTeam, newTeam, emptyMember, clampPoints, describeMember,
  parseShowdown, toShowdown, TOTAL_POINTS, teamFormat,
} from '../../core/my-teams.js';
import { AppStorage } from '../../core/storage.js';
import { esc, dateText, typeChip, typeIcon, getFormat } from '../battle/ui.js';
import { toast, copyText, memberDetailHtml } from './team-card.js';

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
    const team = newTeam('匯入的隊伍', members);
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
    <div class="slot-grid" data-ref="slots"></div>
    <section class="slot-editor" data-ref="editor"></section>
    <div class="mine-tools">
      <button class="chip" data-act="copy">複製 Showdown</button>
      <button class="chip" data-act="speed">在速度線比較</button>
      <button class="chip" data-act="preview">預覽整隊配置</button>
      <button class="chip is-danger" data-act="delete">刪除隊伍</button>
    </div>
    <div data-ref="preview"></div>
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
  // 隊伍賽制：影響「套用天梯常見配置」預設看哪一種天梯
  page.querySelectorAll('[data-team-format]').forEach((btn) => btn.addEventListener('click', () => {
    team.format = btn.dataset.teamFormat;
    page.querySelectorAll('[data-team-format]').forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
    save();
    renderSlotEditor();
  }));

  page.querySelector('.mine-tools').addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'copy') {
      const ok = await copyText(await toShowdown(team.members));
      toast(ok ? '已複製 Showdown 格式' : '無法複製');
    }
    if (act === 'speed') {
      AppStorage.set('speed-team', team.id);
      location.hash = '#/battle/speed';
    }
    if (act === 'preview') {
      $('preview').innerHTML = '<p class="placeholder">載入中…</p>';
      const html = (await Promise.all(team.members.map(memberDetailHtml))).join('');
      $('preview').innerHTML = html ? `<ul class="team-mon-grid">${html}</ul>` : '<p class="placeholder">隊伍是空的。</p>';
    }
    if (act === 'delete' && confirm(`刪除「${team.name}」？`)) {
      deleteTeam(team.id);
      location.hash = '#/teams/mine';
    }
  });

  // 編輯中的那一格
  let editorToken = 0;
  async function renderSlotEditor() {
    const token = ++editorToken;
    const m = team.members[current];
    const box = $('editor');
    const changed = () => { save(); renderSlots(); };

    if (!m.pokemonId) {
      box.innerHTML = pickerHtml(current);
      mountPicker(box, (pickedId) => {
        Object.assign(m, emptyMember(), { pokemonId: pickedId });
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
    box.innerHTML = `
      <header class="slot-head">
        <img src="${spriteUrl(m.pokemonId, 'home')}" alt="" width="88" height="88" onerror="this.onerror=null;this.src='${spriteUrl(m.pokemonId)}'">
        <div>
          <b>${esc(displayName(info))}</b>
          <div class="mon-types">${info.types.map(typeChip).join('')}</div>
          <div class="slot-head-actions">
            <button class="chip" data-act="change">更換寶可夢</button>
            <button class="chip" data-act="usage" aria-expanded="false">套用天梯常見配置</button>
            <button class="chip is-danger" data-act="remove">移除</button>
          </div>
        </div>
      </header>
      <div class="usage-panel" data-ref="usage" hidden></div>
      <div class="slot-fields">
        <label>特性
          <select data-field="ability">${abilities.map((a) => `<option value="${a.slug}" ${a.slug === m.ability ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
        </label>
        <label>道具
          <input data-field="item" list="dl-items" value="${esc(itemName)}" placeholder="輸入或選擇道具" autocomplete="off">
          <datalist id="dl-items"></datalist>
        </label>
        <label>性格
          <select data-field="nature">
            <option value="">未選擇</option>
            ${natures.map((n) => `<option value="${n.id}" ${n.id === m.nature ? 'selected' : ''}>${esc(n.name)}${n.up && n.up !== n.down ? `（${statLabel(n.up)}↑ ${statLabel(n.down)}↓）` : '（無加減）'}</option>`).join('')}
          </select>
        </label>
        <fieldset class="slot-moves">
          <legend>招式 <small data-ref="move-status"></small></legend>
          ${m.moves.map((mv, i) => `<input data-move="${i}" list="dl-moves" value="${esc(moveNames[i])}" placeholder="招式 ${i + 1}" autocomplete="off">`).join('')}
          <datalist id="dl-moves"></datalist>
        </fieldset>
        <fieldset class="slot-points">
          <legend>能力點數 <small data-ref="points-left"></small></legend>
          ${STAT_KEYS.map((key, i) => `
            <label><span>${esc(statLabel(key))}</span>
              <input type="number" inputmode="numeric" min="0" max="${MAX_POINTS}" data-point="${i}" value="${m.points[i]}">
              <b data-ref="stat-${i}"></b></label>`).join('')}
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
    loadBattleData(baseInfo.showdownId, 'Doubles').then((data) => {
      if (token !== editorToken || !data) return;
      data.items.forEach((x) => itemMap.set(x.name, x.slug));
      data.moves.forEach((x) => { if (!moveMap.has(x.name)) moveMap.set(x.name, x.slug); });
      fillDatalist('dl-items', itemMap);
      fillDatalist('dl-moves', moveMap);
    }).catch(() => {});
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

    box.querySelector('[data-field="ability"]').addEventListener('change', (e) => { m.ability = e.target.value; save(); });
    box.querySelector('[data-field="nature"]').addEventListener('change', (e) => { m.nature = e.target.value; save(); updateStats(); });
    box.querySelector('[data-field="item"]').addEventListener('change', (e) => {
      const v = e.target.value.trim();
      m.item = v ? (itemMap.get(v) ?? slugify(v)) : '';
      save();
    });
    box.querySelectorAll('[data-move]').forEach((input) => input.addEventListener('change', () => {
      const v = input.value.trim();
      m.moves[Number(input.dataset.move)] = v ? (moveMap.get(v) ?? slugify(v)) : '';
      save();
    }));
    box.querySelectorAll('[data-point]').forEach((input) => input.addEventListener('change', () => {
      const i = Number(input.dataset.point);
      const others = m.points.reduce((a, b, j) => (j === i ? a : a + b), 0);
      m.points[i] = Math.max(0, Math.min(MAX_POINTS, TOTAL_POINTS - others, Math.round(Number(input.value) || 0)));
      input.value = m.points[i];
      save();
      updateStats();
    }));
    box.querySelector('.slot-head-actions').addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'change') {
        box.innerHTML = pickerHtml(current);
        mountPicker(box, (pickedId) => {
          // 同物種（例如切換超級進化）保留配置，換別隻則清空
          pokemonInfo(pickedId).then((p) => {
            if (p.speciesId !== info.speciesId) Object.assign(m, emptyMember());
            m.pokemonId = pickedId;
            changed();
            renderSlotEditor();
          });
        });
      }
      if (act === 'remove') {
        team.members[current] = emptyMember();
        changed();
        renderSlotEditor();
      }
      if (act === 'usage') toggleUsage(e.target.closest('[data-act]'));
    });

    // 套用天梯常見配置：列出天梯數據，特性、道具、性格、能力點數、招式各自挑選（或不變更）後再套用
    let usageFormat = teamFormat(team); // 預設看這支隊伍賽制的天梯數據
    function toggleUsage(btn) {
      const panel = box.querySelector('[data-ref="usage"]');
      const open = panel.hidden;
      panel.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      if (open) renderUsage(panel);
    }

    async function renderUsage(panel) {
      panel.innerHTML = '<p class="placeholder">載入天梯數據…</p>';
      const format = usageFormat;
      const data = await loadBattleData(baseInfo.showdownId, format).catch(() => null);
      if (token !== editorToken || format !== usageFormat || panel.hidden) return;
      const formatBar = `<div class="segmented usage-format" role="radiogroup" aria-label="賽制">
        ${FORMATS.map((f) => `<button type="button" role="radio" data-format="${f.id}" aria-checked="${f.id === format}">${f.label}</button>`).join('')}
      </div>`;
      const bindFormat = () => panel.querySelectorAll('[data-format]').forEach((b) => b.addEventListener('click', () => {
        if (b.dataset.format === usageFormat) return;
        usageFormat = b.dataset.format;
        renderUsage(panel);
      }));
      if (!data) {
        panel.innerHTML = `<header class="usage-top"><b>${formatLabel(format)}天梯</b>${formatBar}</header>
          <p class="placeholder">${formatLabel(format)}天梯沒有這隻寶可夢的資料</p>`;
        bindFormat();
        return;
      }
      // 超級進化：特性、道具固定（超級進化的特性、進化石），天梯數據是一般樣子的，不列出
      const isMega = info.id !== baseInfo.id && /-mega/.test(info.enName);
      const sameArr = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
      const pct = (v) => `<small>${v.toFixed(1)}%</small>`;
      // 單選：目前的設定就是被選取的那個（不在天梯清單內就都不選）
      const radios = (name, list, isCurrent, label) => list.map((x, i) => `<label class="usage-opt">
        <input type="radio" name="u-${name}" value="${i}" ${isCurrent(x) ? 'checked' : ''}>${label(x)}${pct(x.pct)}</label>`).join('');
      const section = (title, body) => `<fieldset class="usage-sec"><legend>${title}</legend><div class="usage-opts">${body}</div></fieldset>`;
      const myAbilities = isMega ? [] : data.abilities.filter((x) => abilities.some((a) => a.slug === x.slug));
      const items = isMega ? [] : data.items;
      // 只列常見的：性格 >5%、能力點數 >2%（都不到門檻時至少留第一名）
      const atLeast = (list, min) => { const out = list.filter((x) => x.pct > min); return out.length ? out : list.slice(0, 1); };
      const natures = atLeast(data.natures, 5);
      const spreads = atLeast(data.spreads, 2);

      panel.innerHTML = `
        <header class="usage-top"><b>${formatLabel(format)}天梯常見配置</b>${formatBar}</header>
        <p class="hint">點一下就會套用，選取的是目前的設定。${isMega ? '超級進化的特性、道具固定，不列出。' : ''}</p>
        ${myAbilities.length ? section('特性', radios('ability', myAbilities, (x) => x.slug === m.ability, (x) => esc(x.name))) : ''}
        ${items.length ? section('道具', `<label class="usage-opt is-none"><input type="radio" name="u-item" value="none" ${m.item ? '' : 'checked'}>無</label>`
          + radios('item', items, (x) => x.slug === m.item, (x) => `${x.sprite ? `<img src="${x.sprite}" alt="" width="24" height="24" loading="lazy">` : ''}${esc(x.name)}`)) : ''}
        ${natures.length ? section('性格', radios('nature', natures, (x) => x.id === m.nature, (x) => `${esc(x.name)}${x.up && x.up.id !== x.down?.id ? `<span class="usage-sub">${esc(x.up.name)}↑ ${esc(x.down.name)}↓</span>` : ''}`)) : ''}
        ${spreads.length ? `<fieldset class="usage-sec"><legend>能力點數</legend>
          <table class="usage-spreads">
            <thead><tr><th></th>${STAT_KEYS.map((k) => `<th>${esc(statLabel(k))}</th>`).join('')}<th>使用率</th></tr></thead>
            <tbody>${spreads.map((x, i) => `<tr data-spread="${i}">
              <td><input type="radio" name="u-points" value="${i}" ${sameArr(clampPoints(x.points), m.points) ? 'checked' : ''} aria-label="套用第 ${i + 1} 組"></td>
              ${x.points.map((v) => `<td class="${v ? '' : 'is-zero'}">${v}</td>`).join('')}
              <td class="usage-spread-pct">${x.pct.toFixed(1)}%</td></tr>`).join('')}</tbody>
          </table></fieldset>` : ''}
        ${data.moves.length ? `<fieldset class="usage-sec"><legend>招式 <small data-ref="move-count"></small></legend><div class="usage-moves">
          ${data.moves.map((x, i) => `<label class="usage-opt">
            <input type="checkbox" name="u-moves" value="${i}" ${m.moves.includes(x.slug) ? 'checked' : ''}>${x.type ? typeIcon(x.type) : ''}<span class="usage-move-name">${esc(x.name)}</span>${pct(x.pct)}</label>`).join('')}
          </div></fieldset>` : ''}
        <div class="usage-actions"><button type="button" class="chip" data-ref="usage-close">收起</button></div>`;
      bindFormat();

      // 下方欄位跟著更新（不重畫整個編輯器，面板保持打開）
      async function syncFields() {
        save();
        box.querySelector('[data-field="ability"]').value = m.ability;
        box.querySelector('[data-field="nature"]').value = m.nature;
        box.querySelector('[data-field="item"]').value = m.item ? await itemInfo(m.item).then((x) => x.name).catch(() => m.item) : '';
        const names = await Promise.all(m.moves.map((mv) => (mv ? getMove(mv).then((x) => localName(x.names, mv)).catch(() => mv) : '')));
        box.querySelectorAll('[data-move]').forEach((input, i) => { input.value = names[i]; });
        box.querySelectorAll('[data-point]').forEach((input, i) => { input.value = m.points[i]; });
        updateStats();
      }

      const onPick = (name, list, apply) => panel.querySelectorAll(`[name="u-${name}"]`).forEach((input) => input.addEventListener('change', () => {
        apply(input.value === 'none' ? null : list[Number(input.value)]);
        syncFields();
      }));
      onPick('ability', myAbilities, (x) => { m.ability = x.slug; });
      onPick('item', items, (x) => { m.item = x?.slug ?? ''; }); // 「無」＝不帶道具
      onPick('nature', natures, (x) => { m.nature = x.id; });
      onPick('points', spreads, (x) => { m.points = clampPoints(x.points); });
      // 點表格整列就選取該組
      panel.querySelectorAll('[data-spread]').forEach((row) => row.addEventListener('click', (e) => {
        const input = row.querySelector('input');
        if (e.target === input || input.checked) return;
        input.checked = true;
        input.dispatchEvent(new Event('change'));
      }));

      // 招式：勾選＝加入空的招式欄（滿了就換掉不在天梯清單內的招式），取消勾選＝清空那一格
      const ladderSlugs = new Set(data.moves.map((x) => x.slug));
      const moveBoxes = [...panel.querySelectorAll('[name="u-moves"]')];
      const freeSlot = () => {
        const empty = m.moves.indexOf('');
        if (empty >= 0) return empty;
        for (let i = m.moves.length - 1; i >= 0; i--) if (!ladderSlugs.has(m.moves[i])) return i;
        return -1;
      };
      const syncMoves = () => {
        const full = freeSlot() < 0;
        moveBoxes.forEach((b) => { b.disabled = !b.checked && full; });
        const el = panel.querySelector('[data-ref="move-count"]');
        if (el) el.textContent = `${m.moves.filter(Boolean).length} / 4${full ? '・已滿，先取消一個再選' : ''}`;
      };
      moveBoxes.forEach((b) => b.addEventListener('change', () => {
        const slug = data.moves[Number(b.value)].slug;
        if (b.checked) {
          const slot = freeSlot();
          if (slot < 0) { b.checked = false; return; }
          m.moves[slot] = slug;
        } else {
          m.moves = m.moves.map((mv) => (mv === slug ? '' : mv));
        }
        syncMoves();
        syncFields();
      }));
      syncMoves();

      panel.querySelector('[data-ref="usage-close"]').addEventListener('click', () => toggleUsage(box.querySelector('[data-act="usage"]')));
    }

    updateStats();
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
