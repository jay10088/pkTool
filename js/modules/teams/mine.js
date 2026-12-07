// 我的隊伍：自建隊伍（存在本機），之後的計算機、速度線都會用到。
//   #/teams/mine        隊伍清單：新增、匯入（Showdown 文字、大賽隊伍）、複製、刪除
//   #/teams/mine/{id}   編輯隊伍：6 格，每格可選寶可夢、特性、道具、性格、招式、能力點數
import { renderPage } from '../../core/layout.js';
import { spriteUrl, getPokemon, getMove, localName, mapLimit } from '../../core/pokeapi.js';
import {
  pokemonInfo, displayName, abilityName, itemInfo, loadBattleData, loadNatures, statName, slugify,
  STAT_KEYS, MAX_POINTS,
} from '../../core/battle-data.js';
import { loadChampionsRoster } from '../../core/champions-roster.js';
import {
  loadTeams, getTeam, saveTeam, deleteTeam, newTeam, emptyMember, clampPoints, describeMember,
  parseShowdown, toShowdown, TOTAL_POINTS,
} from '../../core/my-teams.js';
import { AppStorage } from '../../core/storage.js';
import { esc, dateText, typeChip } from '../battle/ui.js';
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
          <b>${esc(t.name)}</b>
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
      const team = newTeam();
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
    <input class="team-name" data-ref="name" value="${esc(team.name)}" maxlength="40" aria-label="隊伍名稱">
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
            <button class="chip" data-act="usage">套用天梯常見配置</button>
            <button class="chip is-danger" data-act="remove">移除</button>
          </div>
        </div>
      </header>
      <div class="slot-fields">
        <label>特性
          <select data-field="ability">${abilities.map((a) => `<option value="${a.slug}" ${a.slug === m.ability ? 'selected' : ''}>${esc(a.name)}${a.hidden ? '（隱藏）' : ''}</option>`).join('')}</select>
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
      if (act === 'usage') {
        const data = await loadBattleData(baseInfo.showdownId, 'Doubles').catch(() => null);
        if (!data) { toast('天梯沒有這隻寶可夢的資料'); return; }
        const isMega = info.id !== baseInfo.id && /-mega/.test(info.enName);
        Object.assign(m, {
          ability: (isMega ? m.ability : data.abilities[0]?.slug) || m.ability,
          item: (isMega ? m.item : data.items[0]?.slug) || m.item,
          nature: data.natures[0]?.id || m.nature,
          moves: [...data.moves.slice(0, 4).map((x) => x.slug), '', '', '', ''].slice(0, 4),
          points: clampPoints(data.spreads[0]?.points ?? m.points),
        });
        save();
        toast('已套用天梯最常見的配置');
        renderSlotEditor();
      }
    });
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
