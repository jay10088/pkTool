// 寶可夢資訊卡：從畫面下方滑出的對話框。資料全部來自 PokeAPI，名稱以繁中顯示。
import {
  get, getPokemon, getSpecies, getType, getEggGroup, getStat, localName, spriteUrl,
} from './pokeapi.js';

const STAT_MAX = 255; // 種族值上限，長條以此為滿格

let dialog = null;
let openToken = 0;

function ensureDialog() {
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.className = 'poke-sheet';
  dialog.innerHTML = `
    <div class="poke-sheet-body">
      <button class="icon-btn poke-sheet-close" aria-label="關閉">✕</button>
      <div class="poke-sheet-content" data-ref="content"></div>
    </div>
  `;
  document.body.append(dialog);

  dialog.querySelector('.poke-sheet-close').addEventListener('click', () => dialog.close());
  // 點背景（對話框本身，不是內容）關閉
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  return dialog;
}

const localize = (resource) => localName(resource.names, resource.name);

// 取最新一筆繁中圖鑑說明；沒有就用簡中、英文
function flavorText(species) {
  for (const lang of ['zh-hant', 'zh-hans', 'en']) {
    const entries = species.flavor_text_entries.filter((e) => e.language.name === lang);
    if (entries.length) return entries[entries.length - 1].flavor_text.replace(/[\n\f­]+/g, '');
  }
  return '';
}

function genus(species) {
  for (const lang of ['zh-hant', 'zh-hans', 'en']) {
    const hit = species.genera.find((g) => g.language.name === lang);
    if (hit) return hit.genus;
  }
  return '';
}

/**
 * 開啟資訊卡。
 * @param {{id:number, speciesId?:number, formName?:string}} item id 為 pokemon id（形態 > 10000）
 */
export async function openPokeDetail(item) {
  const token = ++openToken;
  const el = ensureDialog();
  const content = el.querySelector('[data-ref="content"]');
  const speciesId = item.speciesId ?? item.id;

  content.innerHTML = `<p class="poke-sheet-loading">載入中…</p>`;
  if (!el.open) el.showModal();

  let pokemon, species, types, abilities, stats, eggGroups;
  try {
    [pokemon, species] = await Promise.all([getPokemon(item.id), getSpecies(speciesId)]);
    [types, abilities, stats, eggGroups] = await Promise.all([
      Promise.all(pokemon.types.map((t) => getType(t.type.name).then(localize))),
      Promise.all(pokemon.abilities.map(async (a) => ({
        name: localize(await get(a.ability.url)),
        hidden: a.is_hidden,
      }))),
      Promise.all(pokemon.stats.map(async (s) => ({
        name: localize(await getStat(s.stat.name)),
        value: s.base_stat,
      }))),
      Promise.all(species.egg_groups.map((g) => getEggGroup(g.name).then(localize))),
    ]);
  } catch (err) {
    console.error(err);
    if (token === openToken) content.innerHTML = `<p class="poke-sheet-loading">無法取得資料，請檢查網路後重試</p>`;
    return;
  }
  if (token !== openToken) return; // 期間又開了另一隻

  const total = stats.reduce((sum, s) => sum + s.value, 0);
  const name = localize(species);

  content.innerHTML = `
    <div class="poke-hero">
      <img data-ref="art" alt="${name}" width="160" height="160">
      <div class="segmented poke-art-toggle" role="radiogroup" aria-label="圖片">
        <button role="radio" data-shiny="false" aria-checked="true">一般</button>
        <button role="radio" data-shiny="true" aria-checked="false">色違</button>
      </div>
    </div>

    <header class="poke-title">
      <span class="poke-number">No.${String(speciesId).padStart(4, '0')}</span>
      <h2>${name}</h2>
      ${item.formName ? `<p class="poke-form">${item.formName}</p>` : ''}
      <p class="poke-genus">${genus(species)}</p>
      <div class="poke-types">${types.map((t) => `<span class="type-chip">${t}</span>`).join('')}</div>
    </header>

    <section class="poke-section">
      <h3>特性</h3>
      <ul class="poke-abilities">
        ${abilities.map((a) => `<li>${a.name}${a.hidden ? '<span class="tag">隱藏特性</span>' : ''}</li>`).join('')}
      </ul>
    </section>

    <section class="poke-section">
      <h3>種族值</h3>
      <dl class="stat-bars">
        ${stats.map((s) => `
          <div class="stat-row" title="${s.name} ${s.value}">
            <dt>${s.name}</dt>
            <dd>
              <span class="stat-track"><span class="stat-fill" style="width:${(s.value / STAT_MAX) * 100}%"></span></span>
              <span class="stat-value">${s.value}</span>
            </dd>
          </div>
        `).join('')}
        <div class="stat-row stat-total">
          <dt>合計</dt>
          <dd><span class="stat-value">${total}</span></dd>
        </div>
      </dl>
    </section>

    <section class="poke-section">
      <dl class="poke-facts">
        <div><dt>身高</dt><dd>${(pokemon.height / 10).toFixed(1)} m</dd></div>
        <div><dt>體重</dt><dd>${(pokemon.weight / 10).toFixed(1)} kg</dd></div>
        <div><dt>蛋群</dt><dd>${eggGroups.join('、') || '—'}</dd></div>
      </dl>
    </section>


    ${flavorText(species) ? `<section class="poke-section"><p class="poke-flavor">${flavorText(species)}</p></section>` : ''}
  `;

  // 大圖：HOME 圖，沒有就改用小圖
  const art = content.querySelector('[data-ref="art"]');
  const setArt = (shiny) => {
    art.dataset.fallback = '';
    art.src = spriteUrl(item.id, 'home', shiny);
    art.onerror = () => {
      if (art.dataset.fallback) return;
      art.dataset.fallback = '1';
      art.src = spriteUrl(item.id, 'default', shiny);
    };
  };
  setArt(false);

  content.querySelectorAll('[data-shiny]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const shiny = btn.dataset.shiny === 'true';
      content.querySelectorAll('[data-shiny]').forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
      setArt(shiny);
    });
  });
}
