// 구글 없이 Code.gs 를 돌리기 위한 가짜 Apps Script 환경.
// 시트는 메모리 속 2차원 배열이다. 실제 구글 동작과 100% 같지는 않다.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function makeSheet(name) {
  let data = []; // data[r][c], 0부터
  const sheet = {
    getName: () => name,
    clear() { data = []; return sheet; },
    setFrozenRows() { return sheet; },
    getLastRow() {
      for (let r = data.length - 1; r >= 0; r--) {
        if ((data[r] || []).some(v => v !== '' && v != null)) return r + 1;
      }
      return 0;
    },
    getRange(row, col, nr = 1, nc = 1) {
      const range = {
        setValues(values) {
          if (values.length !== nr || values.some(v => v.length !== nc)) throw new Error('범위 크기와 값 크기가 다릅니다');
          values.forEach((v, i) => {
            const r = row - 1 + i;
            while (data.length <= r) data.push([]);
            v.forEach((x, j) => { data[r][col - 1 + j] = x; });
          });
          return range;
        },
        setNumberFormat() { return range; },
        setFontWeight() { return range; }
      };
      return range;
    },
    getDataRange() {
      const rows = sheet.getLastRow();
      const cols = Math.max(0, ...data.slice(0, rows).map(r => r.length));
      return {
        getValues: () => data.slice(0, rows).map(r => Array.from({ length: cols }, (_, j) => (r[j] == null ? '' : r[j])))
      };
    },
    _raw: () => data
  };
  return sheet;
}

function makeSpreadsheet() {
  const sheets = {};
  return {
    getId: () => 'TEST_SHEET_ID',
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = makeSheet(n)),
    _sheets: sheets
  };
}

function formatDate(date, tz, fmt) {
  // Asia/Seoul 고정(UTC+9) 간이 구현
  const d = new Date(date.getTime() + 9 * 3600 * 1000);
  const p = n => String(n).padStart(2, '0');
  return fmt
    .replace('yyyy', d.getUTCFullYear()).replace('MM', p(d.getUTCMonth() + 1)).replace('dd', p(d.getUTCDate()))
    .replace('HH', p(d.getUTCHours())).replace('mm', p(d.getUTCMinutes())).replace('ss', p(d.getUTCSeconds()));
}

/** Code.gs 를 새 가짜 환경에 올리고 setupSheets() 까지 실행한 컨텍스트를 돌려준다. */
function loadGas(opts = {}) {
  const logs = [];
  const ss = makeSpreadsheet();
  const props = {};
  const lock = { locked: false, tryLock() { if (this.locked) return false; this.locked = true; return true; }, releaseLock() { this.locked = false; } };
  // 서버 쪽 console.error 는 실제로는 Apps Script 실행 기록에 남는다. 시험 중에는 모아두기만 한다.
  const quiet = { log: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push(String(a[0])) };
  const ctx = {
    console: opts.verbose ? console : quiet,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: id => { if (id !== ss.getId()) throw new Error('no sheet'); return ss; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => lock },
    Utilities: { formatDate },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: s => ({ _content: s, setMimeType() { return this; }, getContent() { return this._content; } })
    }
  };
  vm.createContext(ctx);
  const code = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');
  vm.runInContext(code, ctx, { filename: 'Code.gs' });
  const setupMsg = ctx.setupSheets();

  /** 웹앱에 POST 하듯 호출하고 JSON 결과를 돌려준다 */
  function post(action, payload) {
    const body = JSON.stringify({ action, payload });
    return JSON.parse(ctx.doPost({ postData: { contents: body } }).getContent());
  }
  function postRaw(contents) {
    return JSON.parse(ctx.doPost({ postData: { contents } }).getContent());
  }
  return { ctx, ss, lock, props, post, postRaw, setupMsg, logs };
}

module.exports = { loadGas };
