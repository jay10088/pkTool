// 對戰資料板塊的共用小元件
import { AppStorage } from '../../core/storage.js';
import { FORMATS } from '../../core/battle-data.js';

const FORMAT_KEY = 'battle-format';

/** 目前選擇的賽制（雙打／單打），各功能共用 */
export function getFormat() {
  const saved = AppStorage.get(FORMAT_KEY);
  return FORMATS.some((f) => f.id === saved) ? saved : FORMATS[0].id;
}

export const setFormat = (format) => AppStorage.set(FORMAT_KEY, format);

/** 賽制切換鈕；點選時呼叫 onChange(format) */
export function formatToggleHtml() {
  return `<div class="segmented" role="radiogroup" aria-label="賽制">
    ${FORMATS.map((f) => `<button role="radio" data-format="${f.id}">${f.label}</button>`).join('')}
  </div>`;
}

export function bindFormatToggle(root, onChange) {
  const buttons = [...root.querySelectorAll('[data-format]')];
  const sync = () => buttons.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.format === getFormat())));
  sync();
  buttons.forEach((btn) => btn.addEventListener('click', () => {
    if (btn.dataset.format === getFormat()) return;
    setFormat(btn.dataset.format);
    sync();
    onChange(btn.dataset.format);
  }));
}

/** 外部文字（玩家名稱、英文名稱等）放進 HTML 前先跳脫 */
export const esc = (text = '') => String(text).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

export const pctText = (v) => `${(Math.round(v * 10) / 10).toFixed(1)}%`;

export const monHref = (id, tab = 'dex') => `#/battle/mon/${id}/${tab}`;

export function typeChip(type) {
  if (!type) return '';
  return `<span class="type-chip">${type.icon ? `<img src="${type.icon}" alt="" width="16" height="16">` : ''}${esc(type.name)}</span>`;
}

export function typeIcon(type) {
  if (!type?.icon) return '<span class="type-icon is-empty"></span>';
  return `<img class="type-icon" src="${type.icon}" alt="${esc(type.name)}" title="${esc(type.name)}" width="18" height="18">`;
}

/** 使用率長條：單一色、0–100% */
export function usageBar(pct) {
  return `<span class="usage-track"><span class="usage-fill" style="width:${Math.min(pct, 100)}%"></span></span>`;
}

/** 資料卡：標題列（右側可放數量），內容 */
export function cardHtml(title, body, { count = '', className = '' } = {}) {
  return `<section class="bcard ${className}">
    <header class="bcard-head"><h3>${title}</h3>${count ? `<span>${count}</span>` : ''}</header>
    <div class="bcard-body">${body}</div>
  </section>`;
}

export const dateText = (d) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');
