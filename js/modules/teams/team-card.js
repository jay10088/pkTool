// 隊伍卡片（大賽、推薦隊伍共用）：六隻縮圖、賽事與名次、瀏覽配置、複製 Showdown 格式、加入我的隊伍
import { spriteUrl } from '../../core/pokeapi.js';
import {
  pokemonIdOf, pokemonInfo, displayName, statName, STAT_KEYS,
} from '../../core/battle-data.js';
import { megaIdOf, tournamentUrl } from '../../core/tournaments.js';
import {
  memberFromLimitless, describeMember, toShowdown, newTeam, saveTeam,
} from '../../core/my-teams.js';
import { monHref, typeIcon, esc, pctText } from '../battle/ui.js';

const registry = [];

/** 隊伍上每隻的圖片 id（帶進化石顯示超級進化） */
export async function unitIds(team) {
  return Promise.all(team.map(async (p) => {
    const id = await pokemonIdOf(p.key).catch(() => null);
    return id && ((p.item && await megaIdOf(id, p.item).catch(() => null)) || id);
  }));
}

/**
 * @param {object} s Limitless 名次資料：{ player, placing, record, team, tournament?, units? }
 * @param {{ showTournament?: boolean, title?: string }} [opts]
 */
export function teamCardHtml(s, { showTournament = false, title = '' } = {}) {
  const index = registry.push(s) - 1;
  const record = s.record ? `${s.record.wins}-${s.record.losses}${s.record.ties ? `-${s.record.ties}` : ''}` : '';
  return `<article class="tcard" data-team="${index}">
    ${title ? `<h4 class="tcard-title">${title}</h4>` : ''}
    <header class="tcard-head">
      <span class="tcard-player">${esc(s.player)}${record ? `<small>${record}</small>` : ''}</span>
      ${s.placing ? `<span class="tcard-place"><small>No.</small>${s.placing}</span>` : ''}
    </header>
    ${showTournament && s.tournament ? `
      <a class="tcard-event" href="${tournamentUrl(s.tournament.id)}" target="_blank" rel="noopener">
        <span>${esc(s.tournament.name)}</span>${s.placing ? `<b>第 ${s.placing} 名</b>` : ''} ↗</a>` : ''}
    <div class="tcard-mons">${s.team.map((p, i) => {
      const id = s.units?.[i];
      return `<img ${id ? `src="${spriteUrl(id)}"` : ''} alt="${esc(p.name)}" title="${esc(p.name)}" width="56" height="56" loading="lazy">`;
    }).join('')}</div>
    <div class="tcard-actions">
      <button data-act="detail" aria-expanded="false">瀏覽配置</button>
      <button data-act="copy">複製 Showdown</button>
      <button data-act="save">加入我的隊伍</button>
    </div>
    <div class="tcard-detail" hidden></div>
  </article>`;
}

/** 卡片插入後補上圖片（沒有預先算好 units 的） */
export function fillSprites(root) {
  root.querySelectorAll('.tcard').forEach(async (card) => {
    const s = registry[Number(card.dataset.team)];
    if (s.units) return;
    s.units = await unitIds(s.team);
    card.querySelectorAll('.tcard-mons img').forEach((img, i) => { if (s.units[i]) img.src = spriteUrl(s.units[i]); });
  });
}

export function toast(text) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = text;
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 不支援剪貼簿（非 https 等）時退回選取文字
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

/** 單隻寶可夢的配置（道具、特性、性格、招式；有能力點數時一併顯示） */
export async function memberDetailHtml(member) {
  const d = await describeMember(member).catch(() => null);
  if (!d) return '';
  const labels = await Promise.all(STAT_KEYS.map(statName)).catch(() => STAT_KEYS);
  const points = member.points?.some(Boolean)
    ? member.points.map((p, i) => (p ? `${labels[i]} ${p}` : '')).filter(Boolean).join('・') : '';
  return `<li class="team-mon">
    <a class="team-mon-head" href="${monHref(d.info.id, 'stats')}">
      <img src="${spriteUrl(d.info.id)}" alt="" width="56" height="56" loading="lazy">
      <b>${esc(displayName(d.info))}</b>
    </a>
    <dl>
      ${d.item ? `<div><dt>道具</dt><dd>${d.item.sprite ? `<img class="item-icon" src="${d.item.sprite}" alt="" width="24" height="24">` : ''}${esc(d.item.name)}</dd></div>` : ''}
      ${d.ability ? `<div><dt>特性</dt><dd>${esc(d.ability)}</dd></div>` : ''}
      ${points ? `<div><dt>點數</dt><dd>${esc(points)}</dd></div>` : ''}
      ${d.nature ? `<div><dt>性格</dt><dd>${esc(d.nature.name)}${d.nature.up && d.nature.up.id !== d.nature.down?.id ? `<small class="nature-up">${esc(d.nature.up.name)}↑</small><small class="nature-down">${esc(d.nature.down.name)}↓</small>` : ''}</dd></div>` : ''}
    </dl>
    <ul class="team-moves">${d.moves.map((m) => `<li>${typeIcon(m.type)}${esc(m.name)}</li>`).join('')}</ul>
  </li>`;
}

/** 在 root 上處理所有隊伍卡片的按鈕 */
export function bindTeamCards(root) {
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('.tcard [data-act]');
    if (!btn) return;
    const card = btn.closest('.tcard');
    const s = registry[Number(card.dataset.team)];
    const act = btn.dataset.act;

    if (act === 'detail') {
      const box = card.querySelector('.tcard-detail');
      box.hidden = !box.hidden;
      btn.setAttribute('aria-expanded', String(!box.hidden));
      if (!box.hidden && !box.dataset.loaded) {
        box.dataset.loaded = '1';
        box.innerHTML = '<p class="placeholder">載入中…</p>';
        const members = await Promise.all(s.team.map(memberFromLimitless));
        box.innerHTML = `<ul class="team-mon-grid">${(await Promise.all(members.map(memberDetailHtml))).join('')}</ul>`;
      }
    }
    if (act === 'copy') {
      btn.disabled = true;
      const members = await Promise.all(s.team.map(memberFromLimitless));
      const ok = await copyText(await toShowdown(members));
      btn.disabled = false;
      toast(ok ? '已複製 Showdown 格式' : '無法複製，請改用瀏覽器的複製功能');
    }
    if (act === 'save') {
      btn.disabled = true;
      const members = await Promise.all(s.team.map(memberFromLimitless));
      const name = `${s.player}${s.tournament ? `・${s.tournament.name}` : ''}`.slice(0, 40);
      const team = newTeam(name, members);
      team.source = s.tournament ? tournamentUrl(s.tournament.id) : '';
      saveTeam(team);
      btn.disabled = false;
      toast(`已加入我的隊伍　<a href="#/teams/mine/${team.id}">編輯</a>`);
    }
  });
}

/** 寶可夢小圖（推薦頁常用） */
export async function monChip(id, extra = '') {
  const info = await pokemonInfo(id).catch(() => null);
  return `<a class="mon-chip" href="${monHref(id, 'stats')}" title="${esc(info ? displayName(info) : '')}">
    <img src="${spriteUrl(id)}" alt="" width="40" height="40" loading="lazy">${extra}</a>`;
}

export { pctText };
