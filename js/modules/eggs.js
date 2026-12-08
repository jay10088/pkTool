// 蛋種清單：顯示使用者自己 Google 試算表裡的蛋種收藏（在試算表勾選，App 只讀）
import { renderPage } from '../core/layout.js';
import { spriteUrl } from '../core/pokeapi.js';
import { AppStorage } from '../core/storage.js';
import {
  BALLS, ballIcon, parseSheetUrl, getSheet, setSheet, clearSheet, sheetEditUrl,
  loadEggSheet, formSprite, templateCopyUrl, SheetFormatError,
  isScriptUrl, newToken, pingWrite, writeBall, WriteError,
} from '../core/egg-sheet.js';
import { EGG_SCRIPT } from '../core/egg-script.js';
import { esc } from './battle/ui.js';

const VIEW_KEY = 'eggs-view'; // { owned: 'all'|'yes'|'no', gen: '' }

export default function () {
  const sheet = getSheet();
  if (sheet) renderList(sheet);
  else renderSetup();
}

// ── 尚未連結：說明怎麼建立自己的試算表 ─────────────
function renderSetup(message = '') {
  const copyUrl = templateCopyUrl();
  const page = renderPage({
    title: '蛋種清單',
    back: true,
    content: `
      <section class="card egg-setup">
        <h2>連結你的蛋種試算表</h2>
        <p>蛋種收藏記錄在你自己的 Google 試算表，在試算表裡勾選，這裡就會顯示。試算表只有你自己能改。</p>
        <ol class="egg-steps">
          <li>${copyUrl
            ? `<a class="btn" href="${copyUrl}" target="_blank" rel="noopener">建立我的副本</a><br>用空白模板在你的 Google 雲端硬碟建立一份`
            : '向分享這個 App 的人索取空白模板，在 Google 試算表按「檔案 → 建立副本」'}</li>
          <li>在你的副本按右上角「共用」，一般存取權改成「知道連結的任何人」、權限「檢視者」</li>
          <li>複製網址，貼在下面</li>
        </ol>
        <form class="egg-link" data-ref="form">
          <input type="url" data-ref="url" placeholder="https://docs.google.com/spreadsheets/d/…" autocomplete="off" required>
          <button class="btn" type="submit">連結</button>
        </form>
        <p class="egg-error" data-ref="error" ${message ? '' : 'hidden'}>${esc(message)}</p>
        <p class="hint">網址只存在這台裝置，不會上傳到任何地方。</p>
      </section>
    `,
  });
  const $ = (ref) => page.querySelector(`[data-ref="${ref}"]`);
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const sheet = parseSheetUrl($('url').value);
    const error = $('error');
    if (!sheet) {
      error.textContent = '看不出是 Google 試算表的網址，請貼上瀏覽器網址列的完整網址';
      error.hidden = false;
      return;
    }
    error.hidden = true;
    const button = $('form').querySelector('button');
    button.disabled = true;
    button.textContent = '讀取中…';
    try {
      await loadEggSheet(sheet, { fresh: true });
      setSheet(sheet);
      renderList(sheet);
    } catch (err) {
      error.textContent = err instanceof SheetFormatError ? err.message : '讀取失敗，請確認網址和共用設定，或稍後再試';
      error.hidden = false;
      button.disabled = false;
      button.textContent = '連結';
    }
  });
}

// ── 清單 ─────────────────────────────────
function renderList(sheet) {
  const page = renderPage({
    title: '蛋種清單',
    back: true,
    content: `
      <section class="card egg-summary">
        <p class="egg-total" data-ref="total">載入中…</p>
        <div class="egg-balls" data-ref="balls" role="group" aria-label="依球種篩選"></div>
      </section>
      <section class="card egg-card">
        <div class="egg-tools">
          <input type="search" data-ref="search" placeholder="搜尋名稱或隱藏特性" autocomplete="off">
          <select data-ref="gen" aria-label="世代"></select>
        </div>
        <div class="segmented" role="radiogroup" aria-label="收集狀態" data-ref="owned">
          <button role="radio" data-owned="all">全部</button>
          <button role="radio" data-owned="yes">已收集</button>
          <button role="radio" data-owned="no">未收集</button>
        </div>
        <p class="egg-status" data-ref="status"></p>
        <ul class="egg-list" data-ref="list"></ul>
      </section>
      <details class="card egg-write" data-ref="write">
        <summary><h2>在 App 勾選</h2><span class="egg-write-state" data-ref="write-state"></span></summary>
        <div class="egg-write-body">
          <p>設定好之後，展開寶可夢就能直接點亮球種，會寫回你的試算表。每份試算表只要設定一次。</p>
          <ol class="egg-steps">
            <li>在試算表選「擴充功能 → Apps Script」，刪掉原本的內容，貼上腳本後儲存
              <br><button class="chip" type="button" data-ref="copy-script">複製腳本</button>
              <small>用蛋種模板建立的副本已經有腳本，可以跳過這步</small></li>
            <li>右上角「部署 → 新增部署」，類型選「網頁應用程式」，執行身分「我」、存取權「所有人」，按「部署」並允許授權</li>
            <li>複製「網頁應用程式」的網址（…/exec），貼在下面</li>
          </ol>
          <label class="egg-field">寫入網址
            <input type="url" data-ref="write-url" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off">
          </label>
          <label class="egg-field">寫入密碼
            <span class="egg-token"><input type="text" data-ref="write-token" autocomplete="off" spellcheck="false"><button class="chip" type="button" data-ref="copy-token">複製</button></span>
            <small>自動產生；第一次連線時試算表會記住它。換手機時把網址和這組密碼一起貼過去。</small>
          </label>
          <p class="egg-actions">
            <button class="btn" type="button" data-ref="write-save">測試並儲存</button>
            <button class="chip" type="button" data-ref="write-off" hidden>停用</button>
          </p>
          <p class="egg-error" data-ref="write-error" hidden></p>
        </div>
      </details>
      <p class="egg-actions">
        <a class="chip" href="${sheetEditUrl(sheet)}" target="_blank" rel="noopener">在 Google 試算表編輯 ↗</a>
        <button class="chip" data-ref="reload">重新整理</button>
        <button class="chip" data-ref="unlink">更換試算表</button>
      </p>
      <div class="egg-fab">
        <button class="egg-refresh" type="button" data-ref="refresh" aria-label="重新整理" title="重新整理">⟳</button>
        <button class="egg-jump" type="button" data-ref="jump" aria-label="移到最下方" hidden>↓</button>
      </div>
    `,
  });
  const $ = (ref) => page.querySelector(`[data-ref="${ref}"]`);
  const view = { owned: 'all', gen: '', ...(AppStorage.get(VIEW_KEY) || {}) };
  let entries = [];
  let ball = ''; // 點球種篩選（不記住）
  const sprites = new Map(); // slug → 形態圖片

  const saveView = () => AppStorage.set(VIEW_KEY, view);
  const writable = () => Boolean(sheet.write?.url && sheet.write?.token);

  // 依試算表的球種順序排
  const ownedIconsHtml = (e) => (e.balls.length
    ? BALLS.filter((b) => e.balls.includes(b.id)).map((b) => `<img src="${ballIcon(b.id)}" alt="${b.name}球" width="22" height="22" loading="lazy">`).join('')
    : '<span class="egg-none">—</span>');

  function renderSummary() {
    const owned = entries.filter((e) => e.balls.length).length;
    const cells = entries.reduce((n, e) => n + e.balls.length, 0);
    $('total').innerHTML = `已收集 <b>${owned}</b> / ${entries.length} 種・共 <b>${cells}</b> 格`;
    $('balls').innerHTML = BALLS.map((b) => {
      const count = entries.filter((e) => e.balls.includes(b.id)).length;
      return `<button class="egg-ball" data-ball="${b.id}" aria-pressed="${ball === b.id}" title="${b.name}球">
        <img src="${ballIcon(b.id)}" alt="" width="30" height="30" loading="lazy">
        <span>${b.name}</span><b>${count}</b>
      </button>`;
    }).join('');
  }

  function matches(e, keyword) {
    if (view.gen && e.gen !== view.gen) return false;
    if (view.owned === 'yes' && !e.balls.length) return false;
    if (view.owned === 'no' && e.balls.length) return false;
    if (ball && !e.balls.includes(ball)) return false;
    return !keyword || e.name.includes(keyword) || e.hiddenAbility.includes(keyword);
  }

  function spriteOf(e) {
    const single = entries.filter((x) => x.dex === e.dex).length === 1;
    return single ? spriteUrl(e.dex) : sprites.get(e.slug) || spriteUrl(e.dex);
  }

  function rowHtml(e) {
    const tag = writable() ? 'button' : 'span';
    const grid = BALLS.map((b) => {
      const on = e.balls.includes(b.id);
      const attrs = writable() ? ` type="button" data-ball="${b.id}" aria-pressed="${on}" aria-label="${b.name}球"` : '';
      return `<${tag} class="egg-cell${on ? ' is-owned' : ''}"${attrs}>
        <img src="${ballIcon(b.id)}" alt="" width="26" height="26" loading="lazy"><span>${b.name}</span></${tag}>`;
    }).join('');
    return `<li><details class="egg-item${e.balls.length ? ' is-owned' : ''}">
      <summary data-slug="${esc(e.slug)}">
        <img class="egg-sprite" data-slug="${esc(e.slug)}" src="${spriteOf(e)}" alt="" width="56" height="56" loading="lazy">
        <span class="egg-name"><b>${esc(e.name)}</b><small>#${String(e.dex).padStart(4, '0')}${e.hiddenAbility ? `・夢特 ${esc(e.hiddenAbility)}` : ''}</small></span>
        <span class="egg-owned">${ownedIconsHtml(e)}</span>
      </summary>
      <div class="egg-detail">
        <div class="egg-grid${writable() ? ' is-writable' : ''}">${grid}</div>
        ${writable() ? '' : '<p class="egg-tip">要在這裡勾選，請到頁面最下方設定「在 App 勾選」</p>'}
        <dl>
          <dt>雌性比例</dt><dd>${esc(e.female || '—')}</dd>
          <dt>蛋招式</dt><dd>${e.moves.length ? e.moves.map(esc).join('、') : '未填寫'}</dd>
        </dl>
      </div>
    </details></li>`;
  }

  function renderRows() {
    const keyword = $('search').value.trim();
    const shown = entries.filter((e) => matches(e, keyword));
    $('status').classList.remove('is-error');
    $('status').textContent = shown.length === entries.length ? `共 ${shown.length} 種` : `符合 ${shown.length} 種`;
    $('list').innerHTML = shown.map(rowHtml).join('');
    page.querySelectorAll('[data-owned]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.owned === view.owned)));
  }

  // 有多個形態的編號：向 PokeAPI 查各形態的圖片，查到後換上
  function loadFormSprites() {
    const counts = new Map();
    entries.forEach((e) => counts.set(e.dex, (counts.get(e.dex) || 0) + 1));
    entries.filter((e) => counts.get(e.dex) > 1 && !sprites.has(e.slug)).forEach((e) => {
      formSprite(e.slug).then((url) => {
        if (!url) return;
        sprites.set(e.slug, url);
        page.querySelectorAll(`img[data-slug="${CSS.escape(e.slug)}"]`).forEach((img) => { img.src = url; });
      }).catch(() => { /* 查不到就留著物種的圖 */ });
    });
  }

  async function load(fresh = false) {
    $('status').textContent = '讀取試算表…';
    try {
      entries = await loadEggSheet(sheet, { fresh });
    } catch (err) {
      $('total').textContent = '讀取失敗';
      $('status').textContent = err instanceof SheetFormatError ? err.message : '讀不到試算表，請確認網路連線後按「重新整理」';
      return;
    }
    const gens = [...new Set(entries.map((e) => e.gen).filter(Boolean))];
    if (view.gen && !gens.includes(view.gen)) view.gen = '';
    $('gen').innerHTML = `<option value="">全部世代</option>${gens.map((g) => `<option${g === view.gen ? ' selected' : ''}>${esc(g)}</option>`).join('')}`;
    renderSummary();
    renderRows();
    loadFormSprites();
  }

  $('search').addEventListener('input', renderRows);
  $('gen').addEventListener('change', () => { view.gen = $('gen').value; saveView(); renderRows(); });
  $('owned').addEventListener('click', (e) => {
    const button = e.target.closest('[data-owned]');
    if (!button) return;
    view.owned = button.dataset.owned;
    saveView();
    renderRows();
  });
  $('balls').addEventListener('click', (e) => {
    const button = e.target.closest('[data-ball]');
    if (!button) return;
    ball = ball === button.dataset.ball ? '' : button.dataset.ball;
    $('balls').querySelectorAll('[data-ball]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ball === ball)));
    renderRows();
  });
  $('list').addEventListener('click', (ev) => {
    const cell = ev.target.closest('button.egg-cell[data-ball]');
    if (cell) toggleBall(cell);
  });

  // 先在畫面上點亮，背景寫回試算表；失敗就恢復並提示
  async function toggleBall(cell) {
    const item = cell.closest('.egg-item');
    const slug = item.querySelector('summary').dataset.slug;
    const entry = entries.find((x) => x.slug === slug);
    const ballDef = BALLS.find((b) => b.id === cell.dataset.ball);
    if (!entry || !ballDef || cell.classList.contains('is-saving')) return;
    const value = !entry.balls.includes(ballDef.id);
    const apply = (on) => {
      entry.balls = on ? [...entry.balls, ballDef.id] : entry.balls.filter((id) => id !== ballDef.id);
      cell.classList.toggle('is-owned', on);
      cell.setAttribute('aria-pressed', String(on));
      item.classList.toggle('is-owned', entry.balls.length > 0);
      item.querySelector('.egg-owned').innerHTML = ownedIconsHtml(entry);
      renderSummary();
    };
    apply(value);
    cell.classList.add('is-saving');
    try {
      await writeBall(sheet.write, slug, ballDef.name, value);
    } catch (err) {
      apply(!value);
      $('status').textContent = err instanceof WriteError ? err.message : '寫入失敗，請稍後再試';
      $('status').classList.add('is-error');
    } finally {
      cell.classList.remove('is-saving');
    }
  }

  // ── 寫入設定 ──
  function renderWrite() {
    $('write-state').textContent = writable() ? '已啟用' : '未設定';
    $('write-state').classList.toggle('is-on', writable());
    $('write-url').value = sheet.write?.url || '';
    $('write-token').value = sheet.write?.token || newToken();
    $('write-off').hidden = !writable();
  }
  const copy = async (text, button, label) => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = '已複製';
    } catch {
      button.textContent = '複製失敗';
    }
    setTimeout(() => { button.textContent = label; }, 1500);
  };
  $('copy-script').addEventListener('click', (ev) => copy(EGG_SCRIPT, ev.currentTarget, '複製腳本'));
  $('copy-token').addEventListener('click', (ev) => copy($('write-token').value, ev.currentTarget, '複製'));
  $('write-save').addEventListener('click', async (ev) => {
    const button = ev.currentTarget;
    const error = $('write-error');
    const url = $('write-url').value.trim();
    const token = $('write-token').value.trim();
    error.hidden = true;
    if (!isScriptUrl(url)) {
      error.textContent = '寫入網址應該長得像 https://script.google.com/macros/s/…/exec';
      error.hidden = false;
      return;
    }
    button.disabled = true;
    button.textContent = '測試中…';
    try {
      await pingWrite({ url, token });
      sheet.write = { url, token };
      setSheet(sheet);
      renderWrite();
      renderRows();
      $('write').open = false;
    } catch (err) {
      error.textContent = err instanceof WriteError ? err.message : '測試失敗，請稍後再試';
      error.hidden = false;
    } finally {
      button.disabled = false;
      button.textContent = '測試並儲存';
    }
  });
  $('write-off').addEventListener('click', () => {
    delete sheet.write;
    setSheet(sheet);
    renderWrite();
    renderRows();
  });

  $('reload').addEventListener('click', () => load(true));
  // 右下角浮動的重新整理（在移到最下方按鈕上面）：讀取時轉圈，重複點不會重複讀
  $('refresh').addEventListener('click', async () => {
    const btn = $('refresh');
    if (btn.classList.contains('is-loading')) return;
    btn.classList.add('is-loading');
    await load(true);
    btn.classList.remove('is-loading');
  });
  $('unlink').addEventListener('click', () => {
    if (!confirm('要取消連結這份試算表嗎？試算表本身不會被刪除。')) return;
    clearSheet();
    renderSetup();
  });

  // 右下角浮動鈕：平常移到最下方，接近底部時改成回到最上方
  const jump = $('jump');
  const nearBottom = () => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 200;
  function updateJump() {
    if (!jump.isConnected) { window.removeEventListener('scroll', updateJump); return; } // 已換頁
    const down = !nearBottom();
    jump.hidden = document.documentElement.scrollHeight <= window.innerHeight * 1.5;
    jump.textContent = down ? '↓' : '↑';
    jump.setAttribute('aria-label', down ? '移到最下方' : '回到最上方');
  }
  jump.addEventListener('click', () => {
    window.scrollTo({ top: nearBottom() ? 0 : document.documentElement.scrollHeight, behavior: 'smooth' });
  });
  window.addEventListener('scroll', updateJump, { passive: true });
  new MutationObserver(updateJump).observe($('list'), { childList: true });

  renderWrite();
  load();
}
