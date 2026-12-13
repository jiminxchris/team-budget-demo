/**
 * 팀 예산관리 · 구글 시트 DB + Apps Script 웹앱
 *
 * 배포: 실행 = 나(USER_DEPLOYING), 액세스 = 모든 사용자(ANYONE_ANONYMOUS)
 * ⚠ 웹앱 주소를 아는 사람은 누구나 읽고 쓸 수 있다. 가상 데이터만 쓴다.
 *
 * 요청: POST, Content-Type: text/plain, 본문 {"action": "...", "payload": {...}}
 * 응답: {"ok": true, ...} 또는 {"ok": false, "error": "사람이 읽을 메시지"}
 */

var SHEET = { BUDGET: '예산', EXPENSE: '지출', LOG: '변경이력' };
var HEAD = {
  BUDGET: ['부서', '항목', '연간예산'],
  EXPENSE: ['ID', '일자', '부서', '항목', '금액', '내용', '작성자', '상태', '수정일시'],
  LOG: ['일시', '작업', '대상ID', '이전값', '새값']
};
var STATUS_ACTIVE = '정상';
var STATUS_DELETED = '삭제';
var EDITABLE = ['일자', '부서', '항목', '금액', '내용', '작성자'];

/* ───────────── 초기화 (편집기에서 한 번 실행) ───────────── */

function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());

  var depts = ['생산관리팀', '품질보증팀', '설비기술팀'];
  var items = ['교육훈련비', '소모품비', '출장비', '회의비'];
  var base = { '교육훈련비': 6000000, '소모품비': 4000000, '출장비': 5000000, '회의비': 2000000 };

  var budgetRows = [];
  depts.forEach(function (d, i) {
    items.forEach(function (it) { budgetRows.push([d, it, base[it] + i * 1000000]); });
  });

  // 결정적 가상 데이터 (매번 같은 30건)
  var seed = 20261213;
  function rand() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
  var memos = { '교육훈련비': '외부 교육 수강료', '소모품비': '사무·현장 소모품', '출장비': '협력사 방문 출장', '회의비': '부서 회의 다과' };
  var now = stamp_();
  var expRows = [];
  for (var n = 1; n <= 30; n++) {
    var d = depts[Math.floor(rand() * depts.length)];
    var it = items[Math.floor(rand() * items.length)];
    var month = 1 + Math.floor(rand() * 11);
    var day = 1 + Math.floor(rand() * 28);
    var amount = Math.round((50000 + rand() * 950000) / 1000) * 1000;
    expRows.push([id_(n), '2026-' + pad_(month) + '-' + pad_(day), d, it, amount, memos[it], '직원' + pad_(1 + Math.floor(rand() * 12)), STATUS_ACTIVE, now]);
  }

  resetSheet_(ss, SHEET.BUDGET, HEAD.BUDGET, budgetRows, []);
  resetSheet_(ss, SHEET.EXPENSE, HEAD.EXPENSE, expRows, [2, 9]);
  resetSheet_(ss, SHEET.LOG, HEAD.LOG, [], [1]);
  return '시트 3개를 만들었습니다: 예산 ' + budgetRows.length + '행, 지출 ' + expRows.length + '건';
}

function resetSheet_(ss, name, header, rows, textCols) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  // 날짜·일시 열은 글자 형식으로: 시트가 날짜로 자동 변환해 시간대가 밀리는 것을 막는다
  textCols.forEach(function (c) { sh.getRange(1, c, 1000, 1).setNumberFormat('@'); });
  sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
  if (rows.length) sh.getRange(2, 1, rows.length, header.length).setValues(rows);
  sh.setFrozenRows(1);
}

/* ───────────── 웹앱 진입점 ───────────── */

function doGet() {
  return json_({ ok: true, message: '팀 예산관리 API입니다. POST로 요청하세요.' });
}

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var p = req.payload || {};
    switch (req.action) {
      case 'meta': return json_(meta_());
      case 'list': return json_(list_(p));
      case 'create': return json_(withLock_(function () { return create_(p); }));
      case 'update': return json_(withLock_(function () { return update_(p); }));
      case 'remove': return json_(withLock_(function () { return remove_(p); }));
      default: throw new UserError('알 수 없는 요청입니다: ' + req.action);
    }
  } catch (err) {
    // 사용자 입력 오류만 그대로 전하고, 내부 오류는 일반 메시지로 숨긴다
    var msg = err instanceof UserError ? err.message : '서버 처리 중 오류가 발생했습니다.';
    if (!(err instanceof UserError)) console.error(err);
    return json_({ ok: false, error: msg });
  }
}

function UserError(message) { this.message = message; }

/* ───────────── 조회 ───────────── */

function meta_() {
  var budgets = readBudgets_();
  var depts = [], items = [];
  budgets.forEach(function (b) {
    if (depts.indexOf(b.부서) < 0) depts.push(b.부서);
    if (items.indexOf(b.항목) < 0) items.push(b.항목);
  });
  return { ok: true, depts: depts, items: items, budgets: budgets };
}

function list_(p) {
  var from = p.from ? checkDate_(p.from, '시작일') : '';
  var to = p.to ? checkDate_(p.to, '종료일') : '';
  if (from && to && from > to) throw new UserError('시작일이 종료일보다 늦습니다.');

  var rows = readExpenses_().filter(function (r) {
    return r.상태 === STATUS_ACTIVE &&
      (!p.dept || r.부서 === p.dept) && (!p.item || r.항목 === p.item) &&
      (!from || r.일자 >= from) && (!to || r.일자 <= to);
  });
  rows.sort(function (a, b) { return a.일자 < b.일자 ? 1 : a.일자 > b.일자 ? -1 : (a.ID < b.ID ? 1 : -1); });

  // 집행률은 기간 필터와 무관하게 연간 기준(정상 지출 전체)으로 계산한다
  var spent = spentMap_(readExpenses_());
  var summary = readBudgets_().filter(function (b) {
    return (!p.dept || b.부서 === p.dept) && (!p.item || b.항목 === p.item);
  }).map(function (b) {
    var s = spent[b.부서 + '|' + b.항목] || 0;
    return { 부서: b.부서, 항목: b.항목, 연간예산: b.연간예산, 집행액: s, 잔액: b.연간예산 - s,
             집행률: b.연간예산 ? Math.round(s / b.연간예산 * 1000) / 10 : 0 };
  });
  var total = rows.reduce(function (a, r) { return a + r.금액; }, 0);
  return { ok: true, rows: rows, count: rows.length, total: total, summary: summary };
}

/* ───────────── 등록·수정·삭제 ───────────── */

function create_(p) {
  var rec = validate_(p);
  var sh = sheet_(SHEET.EXPENSE);
  var all = readExpenses_();
  var next = all.reduce(function (m, r) { var k = parseInt(String(r.ID).replace(/\D/g, ''), 10) || 0; return Math.max(m, k); }, 0) + 1;
  var row = [id_(next), rec.일자, rec.부서, rec.항목, rec.금액, rec.내용, rec.작성자, STATUS_ACTIVE, stamp_()];
  sh.getRange(sh.getLastRow() + 1, 1, 1, row.length).setValues([row]);
  log_('등록', row[0], '', JSON.stringify(rec));
  return { ok: true, id: row[0], warning: overrunWarning_(rec.부서, rec.항목) };
}

function update_(p) {
  if (!p.id) throw new UserError('수정할 지출 ID가 없습니다.');
  var found = findRow_(p.id);
  if (found.rec.상태 !== STATUS_ACTIVE) throw new UserError('삭제된 지출은 수정할 수 없습니다.');
  var rec = validate_(p);
  var before = {}, after = {};
  EDITABLE.forEach(function (k) {
    if (String(found.rec[k]) !== String(rec[k])) { before[k] = found.rec[k]; after[k] = rec[k]; }
  });
  if (!Object.keys(after).length) return { ok: true, id: p.id, changed: 0, warning: '' };
  var row = [p.id, rec.일자, rec.부서, rec.항목, rec.금액, rec.내용, rec.작성자, STATUS_ACTIVE, stamp_()];
  sheet_(SHEET.EXPENSE).getRange(found.rowNumber, 1, 1, row.length).setValues([row]);
  log_('수정', p.id, JSON.stringify(before), JSON.stringify(after));
  return { ok: true, id: p.id, changed: Object.keys(after).length, warning: overrunWarning_(rec.부서, rec.항목) };
}

function remove_(p) {
  if (!p.id) throw new UserError('삭제할 지출 ID가 없습니다.');
  var found = findRow_(p.id);
  if (found.rec.상태 === STATUS_DELETED) throw new UserError('이미 삭제된 지출입니다.');
  var sh = sheet_(SHEET.EXPENSE);
  sh.getRange(found.rowNumber, 8, 1, 2).setValues([[STATUS_DELETED, stamp_()]]);
  log_('삭제', p.id, JSON.stringify({ 상태: STATUS_ACTIVE }), JSON.stringify({ 상태: STATUS_DELETED }));
  return { ok: true, id: p.id };
}

/* ───────────── 검증 ───────────── */

function validate_(p) {
  var budgets = readBudgets_();
  var 일자 = checkDate_(p.일자, '일자');
  var 부서 = String(p.부서 || '').trim();
  var 항목 = String(p.항목 || '').trim();
  if (!budgets.some(function (b) { return b.부서 === 부서; })) throw new UserError('등록되지 않은 부서입니다: ' + (부서 || '(빈칸)'));
  if (!budgets.some(function (b) { return b.부서 === 부서 && b.항목 === 항목; })) throw new UserError('이 부서에 등록되지 않은 항목입니다: ' + (항목 || '(빈칸)'));
  var 금액 = Number(String(p.금액 == null ? '' : p.금액).replace(/,/g, ''));
  if (!isFinite(금액) || 금액 <= 0 || Math.floor(금액) !== 금액) throw new UserError('금액은 0보다 큰 정수(원)여야 합니다.');
  if (금액 > 100000000) throw new UserError('금액이 1억 원을 넘습니다. 입력을 확인하세요.');
  var 내용 = String(p.내용 || '').trim();
  if (!내용) throw new UserError('내용을 입력하세요.');
  if (내용.length > 200) throw new UserError('내용은 200자 이하로 입력하세요.');
  var 작성자 = String(p.작성자 || '').trim();
  if (!작성자) throw new UserError('작성자를 입력하세요.');
  if (작성자.length > 30) throw new UserError('작성자는 30자 이하로 입력하세요.');
  return { 일자: 일자, 부서: 부서, 항목: 항목, 금액: 금액, 내용: 내용, 작성자: 작성자 };
}

function checkDate_(v, label) {
  var s = String(v || '').trim();
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new UserError(label + '은(는) YYYY-MM-DD 형식이어야 합니다.');
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw new UserError(label + '이(가) 없는 날짜입니다: ' + s);
  return s;
}

function overrunWarning_(dept, item) {
  var b = readBudgets_().filter(function (x) { return x.부서 === dept && x.항목 === item; })[0];
  var s = spentMap_(readExpenses_())[dept + '|' + item] || 0;
  if (b && s > b.연간예산) {
    return dept + ' ' + item + ' 집행액 ' + s.toLocaleString('ko-KR') + '원이 연간예산 ' +
      b.연간예산.toLocaleString('ko-KR') + '원을 ' + (s - b.연간예산).toLocaleString('ko-KR') + '원 넘었습니다.';
  }
  return '';
}

/* ───────────── 시트 읽기·쓰기 도우미 ───────────── */

function ss_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw new UserError('"' + name + '" 시트가 없습니다. 편집기에서 setupSheets를 먼저 실행하세요.');
  return sh;
}

function readTable_(name, header) {
  var values = sheet_(name).getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    if (values[i].every(function (v) { return v === '' || v === null; })) continue;
    var o = { _row: i + 1 };
    header.forEach(function (h, j) { o[h] = values[i][j]; });
    out.push(o);
  }
  return out;
}

function readBudgets_() {
  return readTable_(SHEET.BUDGET, HEAD.BUDGET).map(function (r) {
    return { 부서: String(r.부서), 항목: String(r.항목), 연간예산: Number(r.연간예산) || 0 };
  });
}

function readExpenses_() {
  return readTable_(SHEET.EXPENSE, HEAD.EXPENSE).map(function (r) {
    return { _row: r._row, ID: String(r.ID), 일자: dateText_(r.일자), 부서: String(r.부서), 항목: String(r.항목),
             금액: Number(r.금액) || 0, 내용: String(r.내용), 작성자: String(r.작성자), 상태: String(r.상태), 수정일시: String(r.수정일시) };
  });
}

function findRow_(id) {
  var rec = readExpenses_().filter(function (r) { return r.ID === String(id); })[0];
  if (!rec) throw new UserError('지출을 찾을 수 없습니다: ' + id);
  return { rowNumber: rec._row, rec: rec };
}

function spentMap_(expenses) {
  var m = {};
  expenses.forEach(function (r) {
    if (r.상태 !== STATUS_ACTIVE) return;
    var k = r.부서 + '|' + r.항목;
    m[k] = (m[k] || 0) + r.금액;
  });
  return m;
}

function log_(action, id, before, after) {
  var sh = sheet_(SHEET.LOG);
  sh.getRange(sh.getLastRow() + 1, 1, 1, 5).setValues([[stamp_(), action, id, before, after]]);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new UserError('다른 사람이 저장 중입니다. 잠시 후 다시 시도하세요.');
  try { return fn(); } finally { lock.releaseLock(); }
}

function dateText_(v) {
  // 혹시 시트가 날짜로 바꿔 저장한 경우에도 YYYY-MM-DD 글자로 맞춘다
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  return String(v);
}

function stamp_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function pad_(n) { return (n < 10 ? '0' : '') + n; }
function id_(n) { return 'EXP-' + ('0000' + n).slice(-4); }
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
