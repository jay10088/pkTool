// 關於：資料來源、授權與免責聲明（各來源的授權要求見 js/core/credits.js）
import { renderPage } from '../core/layout.js';
import { BATTLE_SOURCE_URL, BATTLE_SOURCE_NAME } from '../core/battle-data.js';
import { WIKI_PAGE_URL, WIKI_LICENSE_URL } from '../core/credits.js';
import { LIMITLESS_URL } from '../core/tournaments.js';
import { SHEET_URL, VGCPASTES_URL } from '../core/vgcpastes.js';

const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

// 強制更新：重新下載 App 的全部檔案（略過瀏覽器快取），清掉舊的 App 快取與 Service Worker，再重新載入。
// 寶可夢資料、圖片、對戰數據的快取與本機設定（我的隊伍等）都保留。
async function forceUpdate(status) {
  status.textContent = '下載最新版…';
  const swText = await fetch('./sw.js', { cache: 'reload' }).then((r) => r.text());
  const list = swText.match(/ASSETS_TO_CACHE = \[([\s\S]*?)\];/)?.[1] ?? '';
  const files = [...list.matchAll(/'(\.\/[^']*)'/g)].map((m) => m[1]);
  await Promise.all(files.map((f) => fetch(f, { cache: 'reload' }).catch(() => null)));
  const names = await caches.keys();
  await Promise.all(names.filter((n) => n.startsWith('pwa-cache')).map((n) => caches.delete(n)));
  const regs = await navigator.serviceWorker?.getRegistrations() ?? [];
  await Promise.all(regs.map((r) => r.unregister()));
  status.textContent = '重新載入…';
  location.reload();
}

async function currentVersion() {
  const find = async () => (await caches.keys().catch(() => [])).find((n) => n.startsWith('pwa-cache'))?.replace('pwa-cache-', '');
  // 剛強制更新完，新的 Service Worker 可能還在安裝，等它好了再讀一次
  return (await find()) ?? (await navigator.serviceWorker?.ready.then(find).catch(() => null)) ?? '—';
}

export default function () {
  const page = renderPage({
    title: '關於',
    back: true,
    content: `
      <section class="card about">
        <div class="about-version">
          <span>版本 <b data-ref="version">…</b></span>
          <button class="chip" data-ref="update">強制更新</button>
        </div>
        <p class="hint" data-ref="update-status">畫面看起來沒更新、樣式跑掉時，按「強制更新」重新下載最新版（不會清掉隊伍等資料）。</p>

        <h2>免責聲明</h2>
        <p>pkTool 是非官方的粉絲工具，與任天堂、Creatures、GAME FREAK 及 The Pokémon Company 沒有任何關聯，也未獲其認可或贊助。</p>
        <p>Pokémon 及寶可夢角色名稱、圖片為 © Nintendo / Creatures Inc. / GAME FREAK inc. / The Pokémon Company 之商標與著作。本工具僅供個人、非營利使用。</p>

        <h2>資料來源</h2>
        <dl class="about-sources">
          <div>
            <dt>${link('https://pokeapi.co/', 'PokeAPI')}</dt>
            <dd>寶可夢、招式、道具、特性、性格等資料與繁中名稱。資料於本機快取以減少對伺服器的請求（依 PokeAPI 合理使用政策）。</dd>
          </div>
          <div>
            <dt>${link('https://github.com/PokeAPI/sprites', 'PokeAPI/sprites')}</dt>
            <dd>寶可夢圖片。圖片版權屬 The Pokémon Company 等權利人。</dd>
          </div>
          <div>
            <dt>${link(WIKI_PAGE_URL, '神奇寶貝百科（52poke Wiki）')}</dt>
            <dd>冠軍各寶可夢的加入版本與可用的超級進化（色違收集・冠軍的排序與標註、對戰資料的形態）。依 ${link(WIKI_LICENSE_URL, 'CC BY-NC-SA 3.0')} 授權使用，僅擷取版本號；以此資料衍生的內容同樣採 CC BY-NC-SA 3.0，且不得作商業用途。</dd>
          </div>
          <div>
            <dt>${link(BATTLE_SOURCE_URL, BATTLE_SOURCE_NAME)}</dt>
            <dd>Battle data provided by ${link(BATTLE_SOURCE_URL, BATTLE_SOURCE_NAME)}. 對戰資料板塊的天梯排行與配置，非官方數據，整理自 Pokémon HOME 天梯，每日更新。</dd>
          </div>
          <div>
            <dt>${link(LIMITLESS_URL, 'Limitless')}</dt>
            <dd>大賽隊伍、推薦隊伍（每週趨勢）、大賽使用率與同隊率，取自 Limitless 公開 API 的線上賽事公開隊伍（不需金鑰，遵守其請求頻率限制並快取）。</dd>
          </div>
          <div>
            <dt>${link(SHEET_URL, 'VGCPastes Repository')}</dt>
            <dd>參考隊伍（隊伍說明、玩家、賽事名次、租借碼），由 ${link(VGCPASTES_URL, '@VGCPastes')} 社群整理的公開試算表。</dd>
          </div>
          <div>
            <dt>${link('https://pokepast.es/', 'pokepast.es')}</dt>
            <dd>參考隊伍的完整配置（道具、特性、性格、招式、能力點數）。</dd>
          </div>
        </dl>
      </section>
    `,
  });
  const $ = (ref) => page.querySelector(`[data-ref="${ref}"]`);
  currentVersion().then((v) => { $('version').textContent = v; });
  $('update').addEventListener('click', () => {
    $('update').disabled = true;
    forceUpdate($('update-status')).catch((err) => {
      console.error(err);
      $('update-status').textContent = '更新失敗，請檢查網路後再試';
      $('update').disabled = false;
    });
  });
}
