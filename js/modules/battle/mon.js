// 寶可夢頁：上方是基本資料（圖、屬性、特性、形態切換、前後一隻），下方分兩個分頁
//   圖鑑資料：能力值計算（努力值＋性格）、特性說明、屬性相剋、身高體重
//   對戰統計：天梯的持有物、特性、招式、努力值、性格、常見隊友，以及大賽同隊率
import { renderPage } from '../../core/layout.js';
import { previousHash } from '../../core/router.js';
import {
  get, getPokemon, localName, spriteUrl,
} from '../../core/pokeapi.js';
import { loadDexSpecies } from '../../core/game-dexes.js';
import {
  pokemonInfo, loadBattleData, loadNatures, statName, statValue, formatLabel, displayName, shortFormName,
  STAT_KEYS, MAX_POINTS,
} from '../../core/battle-data.js';
import { championsMegaFilter } from '../../core/champions-versions.js';
import { teammateStats } from '../../core/tournaments.js';
import { defenseMatchups } from '../../core/type-chart.js';
import { battleCredit, limitlessCredit } from '../../core/credits.js';
import {
  getFormat, formatToggleHtml, bindFormatToggle, monHref, typeChip, typeIcon, usageBar,
  cardHtml, pctText, dateText, esc,
} from './ui.js';

const TOTAL_POINTS = 66;
const BAR_MAX = 350; // 能力值長條滿格（Lv.50 最高約 340）
// 不列入形態切換的樣子（極巨化、頭目、帽子皮卡丘等，與 forms.js 的排除規則一致）
const HIDDEN_VARIETY = /-(gmax|totem)(-|$)|-cap$|-starter$|-power-construct$|-(rock-star|belle|pop-star|phd|libre|cosplay)$/;

// 返回鍵回到進入寶可夢頁之前的頁面（排行、圖鑑、推薦隊伍、速度線…）；
// 在寶可夢頁之間切換分頁、形態、上下一隻都不算，重新整理後沿用 sessionStorage 記住的來源。
const ORIGIN_KEY = 'battle-mon-origin';
function backTarget() {
  const prev = previousHash();
  if (prev && !prev.startsWith('#/battle/mon/')) sessionStorage.setItem(ORIGIN_KEY, prev);
  return sessionStorage.getItem(ORIGIN_KEY) || '#/battle';
}

const TABS = [
  { id: 'dex', label: '圖鑑資料' },
  { id: 'stats', label: '對戰統計' },
];

export default async function ([idParam, tabParam] = []) {
  const id = Number(idParam);
  let tab = TABS.some((t) => t.id === tabParam) ? tabParam : 'dex';
  const page = renderPage({ title: '對戰資料', back: backTarget() });
  page.innerHTML = '<p class="placeholder">載入中…</p>';

  let info, pokemon, abilities, varieties, neighbors, megaStone;
  try {
    [info, pokemon] = await Promise.all([pokemonInfo(id), getPokemon(id)]);
    [abilities, varieties, megaStone] = await Promise.all([
      Promise.all(pokemon.abilities.map(async (a) => {
        const data = await get(a.ability.url);
        return { name: localName(data.names, data.name), hidden: a.is_hidden, text: abilityText(data) };
      })),
      visibleVarieties(info),
      findMegaStone(info),
    ]);
    neighbors = await findNeighbors(info, varieties).catch(() => ({}));
  } catch (err) {
    console.error(err);
    page.innerHTML = '<section class="card"><p class="placeholder">無法取得資料，請檢查網路後重試</p></section>';
    return;
  }
  if (!page.isConnected) return;
  const title = displayName(info);
  document.querySelector('.app-header h1').textContent = title;

  page.classList.add('page-mon');
  page.innerHTML = `
    <section class="mon-hero">
      <div class="mon-art"><img data-ref="art" alt="${esc(info.name)}" width="200" height="200"></div>
      <div class="mon-id">
        <span class="mon-number">#${String(info.speciesId).padStart(4, '0')}</span>
        <h2>${esc(info.formName?.includes(info.name) ? info.formName : info.name)}
          ${megaStone ? `<img class="mega-stone" src="${megaStone.sprite}" alt="${esc(megaStone.name)}" title="${esc(megaStone.name)}" width="30" height="30">` : ''}</h2>
        ${info.formName && !info.formName.includes(info.name) ? `<p class="mon-form">${esc(info.formName)}</p>` : ''}
        <div class="mon-types">${info.types.map(typeChip).join('')}</div>
        <p class="mon-abilities"><span>特性</span>${abilities.map((a) => `<b>${esc(a.name)}</b>${a.hidden ? '<small>隱藏</small>' : ''}`).join('<i>・</i>')}</p>
        ${varieties.length > 1 ? `
          <div class="mon-forms" data-ref="forms">
            <span>形態切換</span>
            ${varieties.map((v) => `<a class="form-chip" href="${monHref(v.id, tab)}" data-variety="${v.id}" aria-current="${v.id === id ? 'page' : 'false'}">${esc(v.label)}</a>`).join('')}
          </div>` : ''}
      </div>
    </section>
    ${neighbors.prev || neighbors.next ? `
      <nav class="mon-nav">
        ${neighbors.prev ? `<a href="${monHref(neighbors.prev.id, tab)}" data-nav><b>‹</b>${esc(neighbors.prev.name)}</a>` : '<span></span>'}
        ${neighbors.next ? `<a href="${monHref(neighbors.next.id, tab)}" data-nav>${esc(neighbors.next.name)}<b>›</b></a>` : '<span></span>'}
      </nav>` : ''}
    <div class="mon-tabs segmented" role="tablist">
      ${TABS.map((t) => `<button role="tab" data-tab="${t.id}">${t.label}</button>`).join('')}
    </div>
    <div data-ref="tab"></div>
  `;

  // 大圖：HOME 圖，沒有就用小圖
  const art = page.querySelector('[data-ref="art"]');
  art.src = spriteUrl(id, 'home');
  art.onerror = () => { art.onerror = null; art.src = spriteUrl(id); };

  const tabBox = page.querySelector('[data-ref="tab"]');
  const tabButtons = [...page.querySelectorAll('[data-tab]')];
  function showTab(next) {
    tab = next;
    tabButtons.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    // 換分頁不重新整頁：只改網址，並讓形態、前後連結停在同一分頁
    history.replaceState(null, '', monHref(id, tab));
    page.querySelectorAll('[data-variety]').forEach((a) => { a.href = monHref(Number(a.dataset.variety), tab); });
    page.querySelectorAll('[data-nav]').forEach((a) => { a.href = a.href.replace(/\/(dex|stats)$/, `/${tab}`); });
    if (tab === 'dex') renderDexTab(tabBox, { info, pokemon, abilities });
    else renderStatsTab(tabBox, { info });
  }
  tabButtons.forEach((b) => b.addEventListener('click', () => b.dataset.tab !== tab && showTab(b.dataset.tab)));
  showTab(tab);
}

// 形態切換：一般樣子、地區型態等，超級進化只列冠軍可用的
async function visibleVarieties(info) {
  const [isMega, infos] = await Promise.all([
    championsMegaFilter().catch(() => () => true),
    Promise.all(info.varieties
      .filter((v) => !HIDDEN_VARIETY.test(v.name))
      .map((v) => pokemonInfo(v.id).catch(() => null))),
  ]);
  return infos
    .filter((v) => v && (!/-mega(-|$)/.test(v.enName) || isMega(v.speciesId, v.formName || '')))
    .map((v) => ({ id: v.id, label: shortFormName(v), name: displayName(v) }));
}

// 超級進化的進化石圖示：'charizard-mega-x' → 道具 'charizardite-x'（名稱不規則的就不顯示）
async function findMegaStone(info) {
  const m = info.enName.match(/^(.+?)-mega(?:-([xyz]))?$/);
  if (!m) return null;
  try {
    const item = await get(`item/${m[1]}ite${m[2] ? `-${m[2]}` : ''}`);
    return item.sprites?.default ? { name: localName(item.names, item.name), sprite: item.sprites.default } : null;
  } catch {
    return null;
  }
}

// 前一隻／後一隻：依冠軍圖鑑順序，形態也算一格（噴火龍 → 超級噴火龍Ｘ → 超級噴火龍Ｙ → 水箭龜）
async function findNeighbors(info, varieties) {
  const index = varieties.findIndex((v) => v.id === info.id);
  const list = await loadDexSpecies(['champions']);
  const speciesIndex = list.findIndex((s) => s.id === info.speciesId);
  let prev = index > 0 ? varieties[index - 1] : null;
  let next = index >= 0 && index < varieties.length - 1 ? varieties[index + 1] : null;
  if (speciesIndex >= 0) {
    if (!prev && list[speciesIndex - 1]) {
      // 前一個物種的最後一個形態
      const before = await pokemonInfo(list[speciesIndex - 1].id);
      prev = (await visibleVarieties(before)).at(-1) ?? { id: before.id, name: before.name };
    }
    if (!next && list[speciesIndex + 1]) {
      const after = await pokemonInfo(list[speciesIndex + 1].id);
      next = { id: after.id, name: after.name };
    }
  }
  return { prev, next };
}

// 特性說明：最新一筆繁中圖鑑文字，沒有就用簡中、英文
function abilityText(ability) {
  for (const lang of ['zh-hant', 'zh-hans', 'en']) {
    const entries = ability.flavor_text_entries.filter((e) => e.language.name === lang);
    if (entries.length) return entries[entries.length - 1].flavor_text.replace(/[\n\f]+/g, '');
  }
  return '';
}

// ── 圖鑑資料 ─────────────────────────────────

async function renderDexTab(box, { info, pokemon, abilities }) {
  box.innerHTML = '<p class="placeholder">載入中…</p>';
  let statLabels, natures, matchups;
  try {
    [statLabels, natures, matchups] = await Promise.all([
      Promise.all(STAT_KEYS.map(statName)),
      loadNatures(),
      defenseMatchups(info.types.map((t) => t.id)),
    ]);
  } catch (err) {
    console.error(err);
    box.innerHTML = '<p class="placeholder">無法取得資料，請檢查網路後重試</p>';
    return;
  }
  if (!box.isConnected) return;
  const statLabel = (key) => statLabels[STAT_KEYS.indexOf(key)];
  const natureOption = (n) => `<option value="${n.id}">${esc(n.name)}${n.up && n.up !== n.down ? `（${statLabel(n.up)}↑ ${statLabel(n.down)}↓）` : '（無加減）'}</option>`;
  const neutral = natures.filter((n) => !n.up || n.up === n.down);
  const others = natures.filter((n) => n.up && n.up !== n.down)
    .sort((a, b) => STAT_KEYS.indexOf(a.up) - STAT_KEYS.indexOf(b.up) || STAT_KEYS.indexOf(a.down) - STAT_KEYS.indexOf(b.down));

  const baseTotal = STAT_KEYS.reduce((sum, k) => sum + info.stats[k], 0);

  box.innerHTML = `
    ${cardHtml('能力值', `
      <div class="calc-tools">
        <span class="sp-badge" data-ref="sp"></span>
        <label class="calc-nature">性格
          <select data-ref="nature">
            <option value="">無加減</option>
            ${others.map(natureOption).join('')}
            ${neutral.length ? `<optgroup label="無加減">${neutral.map(natureOption).join('')}</optgroup>` : ''}
          </select>
        </label>
        <button class="chip" data-ref="reset">重設</button>
      </div>
      <div class="calc-rows">
        ${STAT_KEYS.map((key, i) => `
          <div class="calc-row" data-stat="${i}">
            <span class="calc-label">${esc(statLabel(key))}<i data-ref="mark"></i></span>
            <span class="calc-value" data-ref="value"></span>
            <span class="stat-track"><span class="stat-fill" data-ref="fill"></span></span>
            <span class="calc-base" title="種族值">${info.stats[key]}</span>
            <span class="calc-points">
              <button data-act="zero" aria-label="歸零">0</button>
              <button data-act="dec" aria-label="減少">−</button>
              <input type="number" inputmode="numeric" min="0" max="${MAX_POINTS}" value="0" aria-label="${esc(statLabel(key))}努力值">
              <button data-act="inc" aria-label="增加">＋</button>
              <button data-act="max" aria-label="加到最多">${MAX_POINTS}</button>
            </span>
          </div>`).join('')}
      </div>
      <p class="calc-foot"><span>種族值合計 <b>${baseTotal}</b></span><span>Lv.50・努力值每項最多 ${MAX_POINTS}、合計 ${TOTAL_POINTS}</span></p>
    `, { className: 'is-wide' })}

    ${cardHtml('特性', `
      <ul class="ability-list">
        ${abilities.map((a) => `<li><b>${esc(a.name)}</b>${a.hidden ? '<small class="tag">隱藏特性</small>' : ''}<p>${esc(a.text)}</p></li>`).join('')}
      </ul>`)}

    ${cardHtml('屬性相剋', matchupHtml(matchups), { className: 'is-wide' })}

    ${cardHtml('基本資料', `
      <dl class="poke-facts">
        <div><dt>身高</dt><dd>${(pokemon.height / 10).toFixed(1)} m</dd></div>
        <div><dt>體重</dt><dd>${(pokemon.weight / 10).toFixed(1)} kg</dd></div>
      </dl>
      <p class="hint">體重影響踢倒、打草結、重磅衝撞等招式的威力。</p>`)}
  `;
  mountCalculator(box, info, natures);
}

function mountCalculator(box, info, natures) {
  const points = STAT_KEYS.map(() => 0);
  const rows = [...box.querySelectorAll('.calc-row')];
  const natureSelect = box.querySelector('[data-ref="nature"]');

  function update() {
    const nature = natures.find((n) => n.id === natureSelect.value);
    const used = points.reduce((a, b) => a + b, 0);
    box.querySelector('[data-ref="sp"]').textContent = `努力值 ${used} / ${TOTAL_POINTS}`;
    rows.forEach((row, i) => {
      const key = STAT_KEYS[i];
      const mult = !nature || nature.up === nature.down ? 1 : nature.up === key ? 1.1 : nature.down === key ? 0.9 : 1;
      const value = statValue(info.stats[key], points[i], mult, key === 'hp');
      row.querySelector('[data-ref="value"]').textContent = value;
      row.querySelector('[data-ref="fill"]').style.width = `${Math.min(value / BAR_MAX, 1) * 100}%`;
      row.querySelector('[data-ref="mark"]').textContent = mult > 1 ? '↑' : mult < 1 ? '↓' : '';
      row.dataset.nature = mult > 1 ? 'up' : mult < 1 ? 'down' : '';
      const input = row.querySelector('input');
      if (Number(input.value) !== points[i]) input.value = points[i];
    });
  }

  // 設定某項點數：不超過單項上限，也不超過剩餘總點數
  function setPoints(i, value) {
    const others = points.reduce((a, b, j) => (j === i ? a : a + b), 0);
    points[i] = Math.max(0, Math.min(MAX_POINTS, TOTAL_POINTS - others, Math.round(value) || 0));
    update();
  }

  rows.forEach((row, i) => {
    row.querySelector('.calc-points').addEventListener('click', (e) => {
      const act = e.target.closest('button')?.dataset.act;
      if (act === 'zero') setPoints(i, 0);
      if (act === 'dec') setPoints(i, points[i] - 1);
      if (act === 'inc') setPoints(i, points[i] + 1);
      if (act === 'max') setPoints(i, MAX_POINTS);
    });
    row.querySelector('input').addEventListener('change', (e) => setPoints(i, Number(e.target.value)));
  });
  natureSelect.addEventListener('change', update);
  box.querySelector('[data-ref="reset"]').addEventListener('click', () => {
    points.fill(0);
    natureSelect.value = '';
    update();
  });
  update();
}

const MULT_TEXT = new Map([[4, '×4'], [2, '×2'], [1, '×1'], [0.5, '×½'], [0.25, '×¼'], [0, '×0']]);

function matchupHtml(matchups) {
  const group = (title, mults, cls) => {
    const rows = mults
      .map((m) => ({ m, types: matchups.filter((x) => x.multiplier === m).map((x) => x.type) }))
      .filter((r) => r.types.length);
    if (!rows.length) return '';
    return `<div class="matchup ${cls}">
      <h4>${title}</h4>
      ${rows.map((r) => `<div class="matchup-row"><span class="matchup-mult">${MULT_TEXT.get(r.m)}</span><div class="matchup-types">${r.types.map(typeChip).join('')}</div></div>`).join('')}
    </div>`;
  };
  return `<div class="matchup-grid">
    ${group('弱點', [4, 2], 'is-weak')}
    ${group('普通', [1], 'is-normal')}
    ${group('抵抗', [0.5, 0.25], 'is-resist')}
    ${group('無效', [0], 'is-immune')}
  </div>`;
}

// ── 對戰統計 ─────────────────────────────────

async function renderStatsTab(box, { info }) {
  box.innerHTML = `
    <div class="stats-head">
      <p class="stats-rank" data-ref="rank"></p>
      ${formatToggleHtml()}
    </div>
    <div data-ref="body"><p class="placeholder">載入對戰數據…</p></div>
    <p class="credit">${battleCredit()}<br>${limitlessCredit()}</p>
  `;
  bindFormatToggle(box, (format) => loadStats(format));
  const body = box.querySelector('[data-ref="body"]');
  const rank = box.querySelector('[data-ref="rank"]');
  let token = 0;

  async function loadStats(format) {
    const myToken = ++token;
    body.innerHTML = '<p class="placeholder">載入對戰數據…</p>';
    rank.textContent = '';
    // 超級進化在天梯上與一般樣子合併計算
    const isMega = /-mega(-|$)/.test(info.enName);
    let data, statLabels;
    try {
      const showdownId = isMega ? (await pokemonInfo(info.speciesId)).showdownId : info.showdownId;
      [data, statLabels] = await Promise.all([
        loadBattleData(showdownId, format),
        Promise.all(STAT_KEYS.map(statName)),
      ]);
    } catch (err) {
      console.error(err);
      if (myToken === token) body.innerHTML = '<p class="placeholder">無法取得對戰數據，請檢查網路後重試</p>';
      return;
    }
    if (myToken !== token || !box.isConnected) return;

    if (!data) {
      // 超級進化等形態的數據併在一般樣子
      const base = info.id !== info.speciesId
        ? `<a href="${monHref(info.speciesId, 'stats')}">查看${esc(info.name)}（一般）的數據</a>` : '';
      body.innerHTML = `<p class="placeholder">${formatLabel(format)}天梯目前沒有這隻寶可夢的使用紀錄。${base}</p>`;
    } else {
      rank.innerHTML = `${formatLabel(format)}天梯排名 <b>#${data.rank ?? '—'}</b> / ${data.rankTotal ?? '—'}
        ${data.updatedAt ? `<small>${dateText(data.updatedAt)} 更新</small>` : ''}
        ${isMega ? `<small>天梯數據與${esc(info.name)}合併計算</small>` : ''}`;
      body.innerHTML = `<div class="bcard-grid">${statsCards(data, statLabels)}</div>
        <div data-ref="tournament"></div>`;
    }
    renderTournament(body.querySelector('[data-ref="tournament"]') || body.appendChild(document.createElement('div')), info);
  }

  loadStats(getFormat());
}

// 只列前幾名時，剩下的比例（不到 0.5% 視為 0，不顯示）
function restPct(rows) {
  const rest = 100 - rows.reduce((sum, r) => sum + r.pct, 0);
  return rest >= 0.5 ? rest : 0;
}

/** other：最後補一列「其他」（各項加總為 100% 的資料才用；招式每隻 4 招，不適用） */
function usageRows(rows, label, { other = false } = {}) {
  const rest = other ? restPct(rows) : 0;
  return `<ul class="usage-list">${rows.map((r) => `
    <li>
      <span class="usage-name">${label(r)}</span>
      ${usageBar(r.pct)}
      <span class="usage-value">${pctText(r.pct)}</span>
    </li>`).join('')}${rest ? `
    <li class="is-other">
      <span class="usage-name">其他</span>
      ${usageBar(rest)}
      <span class="usage-value">${pctText(rest)}</span>
    </li>` : ''}</ul>`;
}

function statsCards(d, statLabels) {
  const shortLabel = (i) => esc(statLabels[i]);
  const cards = [];
  if (d.items.length) {
    cards.push(cardHtml('持有物', usageRows(d.items, (r) => `${r.sprite ? `<img class="item-icon" src="${r.sprite}" alt="" width="24" height="24" loading="lazy">` : ''}${esc(r.name)}`, { other: true }), { count: `前 ${d.items.length} 種` }));
  }
  if (d.abilities.length) cards.push(cardHtml('特性', usageRows(d.abilities, (r) => esc(r.name), { other: true }), { count: `${d.abilities.length} 種` }));
  if (d.moves.length) cards.push(cardHtml('招式', usageRows(d.moves, (r) => `${typeIcon(r.type)}${esc(r.name)}`), { count: `前 ${d.moves.length} 招` }));
  if (d.spreads.length) {
    cards.push(cardHtml('努力值', `
      <table class="spread-table">
        <thead><tr>${STAT_KEYS.map((_, i) => `<th>${shortLabel(i)}</th>`).join('')}<th colspan="2">使用率</th></tr></thead>
        <tbody>${d.spreads.map((s) => `
          <tr>${s.points.map((p) => `<td class="${p ? '' : 'is-zero'}">${p}</td>`).join('')}
            <td class="spread-bar">${usageBar(s.pct)}</td><td class="usage-value">${pctText(s.pct)}</td></tr>`).join('')}
        ${restPct(d.spreads) ? `<tr class="is-other"><td colspan="${STAT_KEYS.length}">其他組合</td>
            <td class="spread-bar">${usageBar(restPct(d.spreads))}</td><td class="usage-value">${pctText(restPct(d.spreads))}</td></tr>` : ''}
        </tbody>
      </table>`, { count: `前 ${d.spreads.length} 組`, className: 'is-wide' }));
  }
  if (d.natures.length) {
    cards.push(cardHtml('性格', usageRows(d.natures, (r) => `${esc(r.name)}${r.up && r.up.id !== r.down?.id
      ? `<small class="nature-up">${esc(r.up.name)}↑</small><small class="nature-down">${esc(r.down.name)}↓</small>` : ''}`, { other: true }), { count: `前 ${d.natures.length} 種` }));
  }
  if (d.teammates.length) {
    cards.push(cardHtml('常見隊友（天梯）', `
      <ol class="mate-grid">${d.teammates.map((t, i) => `
        <li>${t.id ? `<a href="${monHref(t.id, 'stats')}">` : '<span>'}
          <img src="${spriteUrl(t.id)}" alt="" width="64" height="64" loading="lazy">
          <span class="mate-name">${esc(t.name)}${t.formName ? `<small>${esc(t.formName)}</small>` : ''}</span>
          <span class="mate-rank">#${i + 1}</span>
        ${t.id ? '</a>' : '</span>'}</li>`).join('')}
      </ol>
      <p class="hint">天梯數據只提供順序，沒有百分比。</p>`));
  }
  return cards.join('');
}

// 大賽（Limitless）：採用率與同隊率
async function renderTournament(box, info) {
  box.innerHTML = cardHtml('大賽同隊率', '<p class="placeholder">載入大賽隊伍…</p>', { className: 'is-wide' });
  let stats;
  try {
    stats = await teammateStats(info.id);
  } catch (err) {
    console.error(err);
    if (box.isConnected) box.innerHTML = cardHtml('大賽同隊率', '<p class="placeholder">無法取得大賽資料</p>', { className: 'is-wide' });
    return;
  }
  if (!box.isConnected) return;
  const summary = `${stats.regulation}・近 ${stats.tournamentCount} 場・${stats.teamCount} 隊中採用 ${stats.usedCount} 隊`;
  if (!stats.usedCount) {
    box.innerHTML = cardHtml('大賽同隊率', `<p class="placeholder">${summary}，樣本不足。</p>`, { className: 'is-wide' });
    return;
  }
  const top = stats.teammates.slice(0, 10);
  const infos = await Promise.all(top.map((t) => pokemonInfo(t.id).catch(() => null)));
  if (!box.isConnected) return;
  box.innerHTML = cardHtml('大賽同隊率', `
    <p class="hint">${summary}（採用率 ${pctText((stats.usedCount / stats.teamCount) * 100)}）</p>
    <ol class="mate-grid is-pct">${top.map((t, i) => `
      <li><a href="${monHref(t.id, 'stats')}">
        <img src="${spriteUrl(t.id)}" alt="" width="64" height="64" loading="lazy">
        <span class="mate-name">${esc(infos[i]?.name ?? t.id)}${infos[i]?.formName ? `<small>${esc(infos[i].formName)}</small>` : ''}</span>
        <span class="mate-pct">${Math.round(t.pct)}<small>%</small></span>
      </a></li>`).join('')}
    </ol>`, { count: '同隊比例', className: 'is-wide' });
}
