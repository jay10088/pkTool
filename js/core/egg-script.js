// 貼到蛋種試算表「擴充功能 → Apps Script」的程式碼（蛋種頁的「複製腳本」按鈕會複製這段）。
// 部署成網頁應用程式後，pkTool 把「哪一隻、哪種球、勾或取消」送過來，由這段腳本寫進試算表。
// 密碼：第一個連線的 App 帶來的密碼會被記住，之後只接受同一組；試算表選單「pkTool → 重設 App 寫入密碼」可清除。
// 密碼以試算表 ID 分開存，從模板建立的副本不會沿用別人的密碼。
export const EGG_SCRIPT = `// pkTool 蛋種同步：讓 pkTool 可以勾選這份試算表的球種
// 部署：右上角「部署 → 新增部署」→ 類型選「網頁應用程式」→ 執行身分「我」、存取權「所有人」

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const req = JSON.parse(e.postData.contents);
    const book = SpreadsheetApp.getActiveSpreadsheet();
    const props = PropertiesService.getScriptProperties();
    const key = 'TOKEN:' + book.getId();
    if (!req.token || String(req.token).length < 16) return reply({ ok: false, error: 'bad-token' });
    let token = props.getProperty(key);
    if (!token) { props.setProperty(key, req.token); token = req.token; }
    if (req.token !== token) return reply({ ok: false, error: 'token' });
    if (req.action === 'ping') return reply({ ok: true });

    const sheet = book.getSheets()[0];
    const lastCol = sheet.getLastColumn();
    const head = sheet.getRange(1, 1, 4, lastCol).getDisplayValues();
    const findCol = (name) => {
      for (const row of head) {
        const i = row.findIndex((v) => String(v).trim() === name);
        if (i >= 0) return i + 1;
      }
      return 0;
    };
    const slugCol = findCol('PokeAPI');
    const ballCol = findCol(String(req.ball));
    if (!slugCol || !ballCol) return reply({ ok: false, error: 'format' });
    const first = 5;
    const slugs = sheet.getRange(first, slugCol, sheet.getLastRow() - first + 1, 1).getValues();
    const index = slugs.findIndex((r) => r[0] === req.slug);
    if (index < 0) return reply({ ok: false, error: 'not-found' });
    sheet.getRange(first + index, ballCol).setValue(Boolean(req.value));
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('pkTool').addItem('重設 App 寫入密碼', 'resetToken').addToUi();
}

function resetToken() {
  PropertiesService.getScriptProperties().deleteProperty('TOKEN:' + SpreadsheetApp.getActiveSpreadsheet().getId());
  SpreadsheetApp.getUi().alert('已重設。下一個連線的 App 帶來的密碼會成為新的寫入密碼。');
}
`;
