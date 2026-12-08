// 速度線：冠軍寶可夢在等級 50 的速度（含可用的超級進化），可套用順風、講究圍巾，或依戲法空間反向排序。
// 開啟「特性」後，擁有改變速度特性的寶可夢會多一列「條件成立時」的速度（例如葉綠素在晴天 ×2）。
// 速度 = (種族值 + 20 + 努力值) × 性格，見 battle-data.js 的 statValue。
import { renderPage } from '../../core/layout.js';
import { spriteUrl } from '../../core/pokeapi.js';
import { getRankings, statValue, displayName, MAX_POINTS, formatLabel } from '../../core/battle-data.js';
import { loadChampionsRoster } from '../../core/champions-roster.js';
import { battleCredit } from '../../core/credits.js';
import { AppStorage } from '../../core/storage.js';
import { loadTeams, getTeam, describeMember, teamFormat } from '../../core/my-teams.js';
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

// 會改變速度的特性（遊戲機制，PokeAPI 只有說明文字沒有倍率，所以寫在這裡；特性名稱仍來自 PokeAPI）。
// highest：只有在速度是最高能力時才提高速度（古代活性、夸克充能）。
const SPEED_ABILITIES = {
  chlorophyll: { mult: 2, when: '晴天' },
  'swift-swim': { mult: 2, when: '下雨' },
  'sand-rush': { mult: 2, when: '沙暴' },
  'slush-rush': { mult: 2, when: '下雪' },
  'surge-surfer': { mult: 2, when: '電氣場地' },
  unburden: { mult: 2, when: '消耗道具後' },
  'quick-feet': { mult: 1.5, when: '異常狀態' },
  'speed-boost': { mult: 1.5, when: '每回合結束 +1 級' },
  protosynthesis: { mult: 1.5, when: '晴天或驅勁能量', highest: true },
  'quark-drive': { mult: 1.5, when: '電氣場地或驅勁能量', highest: true },
  'slow-start': { mult: 0.5, when: '登場後 5 回合' },
};
const ABILITY_KEY = 'battle-speed-ability';
const VIEW_KEY = 'battle-speed-view'; // list 逐隻列表／group 同速度種族值分組
// 速度種族值是 HP 以外最高的一項（古代活性、夸克充能才會提高速度）
const speedIsHighest = (stats) => ['attack', 'defense', 'special-attack', 'special-defense'].every((k) => stats.speed >= stats[k]);
/** 這隻寶可夢的速度特性（可能不只一個） */
const speedAbilities = (mon) => mon.abilities
  .filter((a) => SPEED_ABILITIES[a.slug] && (!SPEED_ABILITIES[a.slug].highest || speedIsHighest(mon.stats)))
  .map((a) => ({ ...SPEED_ABILITIES[a.slug], name: a.name }));

// 四種常見配置：極速（32 點、加速度性格）、滿速（32 點、不加減）、無速（0 點）、零速（0 點、減速度性格）
const TIERS = [
  { id: 'max', label: '極速', note: `${MAX_POINTS}點↑`, points: MAX_POINTS, nature: 1.1 },
  { id: 'full', label: '滿速', note: `${MAX_POINTS}點`, points: MAX_POINTS, nature: 1 },
  { id: 'none', label: '無速', note: '0點', points: 0, nature: 1 },
  { id: 'min', label: '零速', note: '0點↓', points: 0, nature: 0.9 },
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
            <div class="speed-chips">
              <button class="chip" data-ref="tr" aria-pressed="false">戲法空間</button>
              <button class="chip" data-ref="ab" aria-pressed="false">特性</button>
            </div>
          </div>
          <label class="speed-compare">比較速度 <input type="number" inputmode="numeric" min="1" data-ref="mine" placeholder="輸入數值"></label>
          <label class="speed-compare">我的隊伍
            <select data-ref="team">
              <option value="">不顯示</option>
              ${loadTeams().map((t) => `<option value="${t.id}">${esc(t.name)}（${formatLabel(teamFormat(t))}）</option>`).join('')}
            </select>
          </label>
        </div>
        <div class="speed-status">
          <p class="rank-status" data-ref="status">載入中…</p>
          <div class="segmented" role="radiogroup" aria-label="顯示方式">
            <button role="radio" data-view="list">列表</button>
            <button role="radio" data-view="group">同速分組</button>
          </div>
        </div>
        <div class="rank-table-wrap">
          <table class="rank-table speed-table" data-ref="table" hidden>
            <thead data-ref="head"></thead>
            <tbody data-ref="body"></tbody>
          </table>
        </div>
        <p class="hint">「種族值」是寶可夢本身的速度種族值（灰字），右邊四欄才是 Lv.50 的速度實際數值；排序看綠色粗體那一欄（平常是極速，戲法空間時是零速），我的寶可夢也是以實際速度插在這一欄。輸入「比較速度」或點一下我的寶可夢，比它先動的數值會標紅、同速標黃。極速 = 速度 ${MAX_POINTS} 點＋加速度性格（膽小、爽朗等）；滿速 = ${MAX_POINTS} 點、性格不加減速度；無速 = 速度 0 點（沒投資）、性格不加減；零速 = 0 點＋減速度性格（勇敢、冷靜等），戲法空間用。↑↓ 為性格加減。名次依天梯排行，超級進化併入一般樣子。開啟「特性」會為葉綠素、悠游自如、輕裝等特性多列一行條件成立時的速度（古代活性、夸克充能只列速度種族值最高的寶可夢）。</p>
        <p class="credit">${battleCredit()}</p>
      </section>
    `,
  });
  const $ = (ref) => page.querySelector(`[data-ref="${ref}"]`);
  const state = {
    scope: AppStorage.get(SCOPE_KEY) === 'all' ? 'all' : 'top',
    mod: '1',
    trickRoom: false,
    abilities: AppStorage.get(ABILITY_KEY) === true,
    view: AppStorage.get(VIEW_KEY) === 'group' ? 'group' : 'list',
    mine: null,
    team: [], // [{ id, name, speed, ability }] 我的隊伍各隻的實際速度（未含順風等修正）、速度特性
  };
  let roster = [];
  let ranks = new Map();

  const rankOf = (mon) => ranks.get(mon.showdownId) ?? ranks.get(roster.find((m) => m.id === mon.speciesId)?.showdownId);
  // ability：速度特性（條件成立時的倍率），沒有就是 1
  const speedOf = (mon, tier, ability) => {
    const mult = MODIFIERS.find((m) => m.id === state.mod).mult;
    return Math.floor(Math.floor(statValue(mon.stats.speed, tier.points, tier.nature) * mult) * (ability?.mult ?? 1));
  };

  function render() {
    if (!roster.length) return;
    const key = state.trickRoom ? TIERS.at(-1) : TIERS[0];
    const rows = roster
      .filter((m) => (state.scope === 'all' ? true : (rankOf(m) ?? Infinity) <= TOP))
      .flatMap((m) => [
        { mon: m, sort: speedOf(m, key) },
        ...(state.abilities ? speedAbilities(m).map((a) => ({ mon: m, ability: a, sort: speedOf(m, key, a) })) : []),
      ])
      .sort((a, b) => (state.trickRoom ? a.sort - b.sort : b.sort - a.sort) || a.mon.order - b.mon.order);
    const monCount = new Set(rows.map((r) => r.mon.id)).size;
    // 同速分組：速度種族值相同（特性列再依倍率分開）的放同一列
    const groups = [];
    if (state.view === 'group') {
      const byKey = new Map();
      rows.forEach((r) => {
        const k = `${r.mon.stats.speed}|${r.ability?.mult ?? 1}`;
        if (!byKey.has(k)) {
          byKey.set(k, { sort: r.sort, base: r.mon.stats.speed, mon: r.mon, ability: r.ability, members: [] });
          groups.push(byKey.get(k));
        }
        byKey.get(k).members.push(r);
      });
    }
    const list = state.view === 'group' ? groups : rows;
    const cols = state.view === 'group' ? 2 + TIERS.length : 3 + TIERS.length;

    // 「比較速度」的位置標記
    let markerAt = -1;
    if (state.mine) {
      markerAt = list.findIndex((r) => (state.trickRoom ? r.sort > state.mine : r.sort < state.mine));
      if (markerAt < 0) markerAt = list.length;
    }
    // 我的寶可夢／比較速度的列：名字佔前面幾欄，數值放在「排序用的那一欄」底下，跟對手同一欄比較
    const lead = state.view === 'group' ? 2 : 3;
    const keyIndex = TIERS.indexOf(key);
    const valueCells = (value) => TIERS.map((t, i) => `<td class="is-num${i === keyIndex ? ' is-key' : ''}">${i === keyIndex ? `<b>${value}</b>` : ''}</td>`).join('');
    const marker = `<tr class="speed-marker" data-target="${state.mine}"><td colspan="${lead}">▶ 比較速度</td>${valueCells(state.mine)}</tr>`;

    // 我的隊伍：依實際速度（套用修正後）插在對應位置
    const mult = MODIFIERS.find((m) => m.id === state.mod).mult;
    const mineRows = state.team.flatMap((t) => {
      const value = Math.floor(t.speed * mult);
      const a = state.abilities && t.ability;
      return [{ ...t, value }, ...(a ? [{ ...t, value: Math.floor(value * a.mult), tag: `${a.name}・${a.when} ×${a.mult}` }] : [])];
    });
    if (mineRows.some((t) => t.value === state.mine)) markerAt = -1; // 比較的就是我的寶可夢：那一列已標示，不再多一列
    const before = (value, r) => (state.trickRoom ? value <= r.sort : value >= r.sort);
    const mineAt = (i) => mineRows
      .filter((t) => (i === list.length || before(t.value, list[i])) && (i === 0 || !before(t.value, list[i - 1])))
      .map((t) => `<tr class="speed-mine${t.value === state.mine ? ' is-target' : ''}" data-target="${t.value}" title="點一下：以這個速度比較">
        <td colspan="${lead}"><img src="${spriteUrl(t.id)}" alt="" width="32" height="32">★ ${esc(t.name)}${t.tag ? `<small class="speed-ability">${esc(t.tag)}</small>` : ''}</td>${valueCells(t.value)}</tr>`).join('');

    // 有比較速度時：比我先動的格子標紅、同速標黃（戲法空間時慢的先動）
    const versus = (v) => {
      if (!state.mine) return '';
      if (v === state.mine) return ' is-tie';
      return (state.trickRoom ? v < state.mine : v > state.mine) ? ' is-ahead' : '';
    };
    const tierCells = (mon, ability) => TIERS.map((t) => {
      const v = speedOf(mon, t, ability);
      return `<td class="is-num${t === key ? ' is-key' : ''}${versus(v)}">${v}</td>`;
    }).join('');
    const tierHeads = TIERS.map((t) => `<th class="is-num" data-tier="${t.id}">${t.label}<small>${t.note}</small></th>`).join('');

    if (state.view === 'group') {
      $('head').innerHTML = `<tr><th class="is-num">種族值</th><th>寶可夢</th>${tierHeads}</tr>`;
      $('body').innerHTML = groups.map((g, i) => `${mineAt(i)}${i === markerAt ? marker : ''}<tr class="speed-group${g.ability ? ' is-ability' : ''}">
        <td class="is-num speed-base">${g.base}${g.ability ? `<small class="speed-ability">特性 ×${g.ability.mult}</small>` : ''}</td>
        <td><div class="speed-mons">${g.members.map((r) => {
          const title = displayName(r.mon) + (r.ability ? `・${r.ability.name}（${r.ability.when}）` : '');
          return `<a href="${monHref(r.mon.id, 'dex')}" title="${esc(title)}"><img src="${spriteUrl(r.mon.id)}" alt="${esc(title)}" width="40" height="40" loading="lazy"></a>`;
        }).join('')}</div></td>
        ${tierCells(g.mon, g.ability)}
      </tr>`).join('') + mineAt(groups.length) + (markerAt === groups.length ? marker : '');
      $('table').hidden = false;
      $('status').textContent = `${monCount} 隻・${groups.length} 組・${state.trickRoom ? '慢的先動' : '快的先動'}`;
      return;
    }

    $('head').innerHTML = `<tr><th>名次</th><th>名稱</th><th class="is-num">種族值</th>${tierHeads}</tr>`;
    $('body').innerHTML = rows.map((r, i) => {
      const rank = rankOf(r.mon);
      const tag = r.ability ? `<small class="speed-ability">${esc(r.ability.name)}・${esc(r.ability.when)} ×${r.ability.mult}</small>` : '';
      return `${mineAt(i)}${i === markerAt ? marker : ''}<tr data-id="${r.mon.id}"${r.ability ? ' class="is-ability"' : ''}>
        <td class="col-rank">${rank ? `#${rank}` : '—'}</td>
        <td class="col-name"><a href="${monHref(r.mon.id, 'dex')}">
          <img src="${spriteUrl(r.mon.id)}" alt="" width="40" height="40" loading="lazy"><span>${esc(displayName(r.mon))}${tag}</span></a></td>
        <td class="is-num speed-base">${r.mon.stats.speed}</td>
        ${tierCells(r.mon, r.ability)}
      </tr>`;
    }).join('') + mineAt(rows.length) + (markerAt === rows.length ? marker : '');
    $('table').hidden = false;
    $('status').textContent = `${monCount} 隻・${state.trickRoom ? '戲法空間：慢的先動' : '快的先動'}`;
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
  bindRadio('view', () => state.view, (v) => { state.view = v; AppStorage.set(VIEW_KEY, v); });
  $('tr').addEventListener('click', () => {
    state.trickRoom = !state.trickRoom;
    $('tr').setAttribute('aria-pressed', String(state.trickRoom));
    render();
  });
  $('ab').setAttribute('aria-pressed', String(state.abilities));
  $('ab').addEventListener('click', () => {
    state.abilities = !state.abilities;
    AppStorage.set(ABILITY_KEY, state.abilities);
    $('ab').setAttribute('aria-pressed', String(state.abilities));
    render();
  });
  $('mine').addEventListener('input', (e) => { state.mine = Number(e.target.value) || null; render(); });
  // 點「我的」那一列：用它的速度當比較速度（再點一次取消）
  $('body').addEventListener('click', (e) => {
    const row = e.target.closest('.speed-mine');
    if (!row) return;
    const v = Number(row.dataset.target);
    state.mine = state.mine === v ? null : v;
    $('mine').value = state.mine ?? '';
    render();
  });

  // 我的隊伍成員的速度特性：古代活性、夸克充能看實際能力值（HP 以外速度最高）
  const memberAbility = (rule, d) => {
    if (!rule || (rule.highest && d.stats.slice(1, 5).some((v) => v > d.stats[5]))) return null;
    return { ...rule, name: d.ability };
  };

  async function loadTeam(id) {
    const team = id ? getTeam(id) : null;
    AppStorage.set(TEAM_KEY, team ? id : '');
    $('team').value = team ? id : '';
    const members = team ? await Promise.all(team.members.map((m) => describeMember(m).catch(() => null))) : [];
    state.team = members.map((d, i) => d && {
      id: d.info.id,
      name: displayName(d.info),
      speed: d.stats[5],
      ability: memberAbility(SPEED_ABILITIES[team.members[i].ability], d),
    }).filter(Boolean);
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
