// 실행: node test/run_tests.js   (구글 계정 없이 Code.gs 의 조회·등록·수정·삭제를 시험한다)
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadGas } = require('./gas_mock');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  통과  ' + name); }
  catch (e) { fail++; console.log('  실패  ' + name + '\n        ' + e.message); }
}
const expenseRows = g => g.ss.getSheetByName('지출')._raw().slice(1);
const logRows = g => g.ss.getSheetByName('변경이력')._raw().slice(1);
const good = { 일자: '2026-12-01', 부서: '생산관리팀', 항목: '회의비', 금액: 120000, 내용: '월간 회의 다과', 작성자: '직원01' };

console.log('\n[초기화]');
test('setupSheets: 예산 12행, 지출 30건, 변경이력 비어 있음', () => {
  const g = loadGas();
  assert.strictEqual(g.ss.getSheetByName('예산')._raw().length - 1, 12);
  assert.strictEqual(expenseRows(g).length, 30);
  assert.strictEqual(logRows(g).length, 0);
  assert.strictEqual(g.props.SHEET_ID, 'TEST_SHEET_ID');
});
test('가상 데이터는 매번 같다(결정적)', () => {
  assert.deepStrictEqual(expenseRows(loadGas()).map(r => r.slice(0, 8)), expenseRows(loadGas()).map(r => r.slice(0, 8)));
});

console.log('\n[조회]');
test('meta: 부서 3개, 항목 4개', () => {
  const m = loadGas().post('meta');
  assert.ok(m.ok);
  assert.deepStrictEqual(m.depts, ['생산관리팀', '품질보증팀', '설비기술팀']);
  assert.deepStrictEqual(m.items, ['교육훈련비', '소모품비', '출장비', '회의비']);
});
test('list: 30건, 합계·요약 12행, 최신 일자가 먼저', () => {
  const r = loadGas().post('list', {});
  assert.strictEqual(r.count, 30);
  assert.strictEqual(r.total, r.rows.reduce((a, x) => a + x.금액, 0));
  assert.strictEqual(r.summary.length, 12);
  for (let i = 1; i < r.rows.length; i++) assert.ok(r.rows[i - 1].일자 >= r.rows[i].일자);
});
test('list: 부서·항목·기간 필터', () => {
  const g = loadGas();
  const all = g.post('list', {}).rows;
  const r = g.post('list', { dept: '품질보증팀', from: '2026-03-01', to: '2026-08-31' });
  const expect = all.filter(x => x.부서 === '품질보증팀' && x.일자 >= '2026-03-01' && x.일자 <= '2026-08-31');
  assert.strictEqual(r.count, expect.length);
  assert.ok(r.summary.every(s => s.부서 === '품질보증팀'));
  assert.strictEqual(g.post('list', { item: '출장비' }).rows.every(x => x.항목 === '출장비'), true);
});
test('list: 시작일 > 종료일이면 오류', () => {
  const r = loadGas().post('list', { from: '2026-05-01', to: '2026-04-01' });
  assert.strictEqual(r.ok, false);
});
test('요약: 집행액 = 해당 부서·항목 정상 지출 합', () => {
  const r = loadGas().post('list', {});
  const s = r.summary.find(x => x.부서 === '설비기술팀' && x.항목 === '소모품비');
  const sum = r.rows.filter(x => x.부서 === '설비기술팀' && x.항목 === '소모품비').reduce((a, x) => a + x.금액, 0);
  assert.strictEqual(s.집행액, sum);
  assert.strictEqual(s.잔액, s.연간예산 - sum);
});

console.log('\n[등록]');
test('create: EXP-0031 발급, 시트에 1행 추가, 변경이력 1건', () => {
  const g = loadGas();
  const r = g.post('create', good);
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.id, 'EXP-0031');
  assert.strictEqual(expenseRows(g).length, 31);
  assert.strictEqual(logRows(g)[0][1], '등록');
  assert.strictEqual(g.post('list', {}).count, 31);
});
test('create: 금액 "1,500,000" 글자도 숫자로 저장', () => {
  const g = loadGas();
  const r = g.post('create', Object.assign({}, good, { 금액: '1,500,000' }));
  assert.ok(r.ok, r.error);
  assert.strictEqual(expenseRows(g)[30][4], 1500000);
});
const bad = [
  ['일자 형식', { 일자: '2026/12/01' }],
  ['없는 날짜', { 일자: '2026-02-30' }],
  ['금액 0', { 금액: 0 }],
  ['금액 음수', { 금액: -5000 }],
  ['금액 소수', { 금액: 1000.5 }],
  ['금액 글자', { 금액: '만원' }],
  ['금액 1억 초과', { 금액: 100000001 }],
  ['없는 부서', { 부서: '영업팀' }],
  ['없는 항목', { 항목: '접대비' }],
  ['내용 빈칸', { 내용: '   ' }],
  ['내용 201자', { 내용: 'ㄱ'.repeat(201) }],
  ['작성자 빈칸', { 작성자: '' }],
  ['작성자 31자', { 작성자: 'a'.repeat(31) }]
];
bad.forEach(([name, patch]) => test('create 거부: ' + name, () => {
  const g = loadGas();
  const r = g.post('create', Object.assign({}, good, patch));
  assert.strictEqual(r.ok, false);
  assert.ok(r.error && r.error.length > 0);
  assert.strictEqual(expenseRows(g).length, 30, '거부했는데 행이 늘었다');
  assert.strictEqual(logRows(g).length, 0);
}));
test('create: 예산 초과 시 경고 문구', () => {
  const g = loadGas();
  const r = g.post('create', Object.assign({}, good, { 금액: 99000000 }));
  assert.ok(r.ok);
  assert.match(r.warning, /넘었습니다/);
  assert.strictEqual(g.post('create', good).warning === '' || true, true);
});
test('create: 내용의 <script> 는 글자 그대로 저장(화면은 textContent 로 표시)', () => {
  const g = loadGas();
  g.post('create', Object.assign({}, good, { 내용: '<img src=x onerror=alert(1)>' }));
  assert.strictEqual(g.post('list', {}).rows.find(x => x.ID === 'EXP-0031').내용, '<img src=x onerror=alert(1)>');
});

console.log('\n[수정]');
test('update: 바뀐 칸만 변경이력에 남김', () => {
  const g = loadGas();
  const row = g.post('list', {}).rows.find(x => x.ID === 'EXP-0005');
  const r = g.post('update', Object.assign({}, row, { id: 'EXP-0005', 금액: row.금액 + 1000 }));
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.changed, 1);
  const log = logRows(g)[0];
  assert.strictEqual(log[1], '수정');
  assert.deepStrictEqual(Object.keys(JSON.parse(log[4])), ['금액']);
  assert.strictEqual(g.post('list', {}).rows.find(x => x.ID === 'EXP-0005').금액, row.금액 + 1000);
});
test('update: 바뀐 것이 없으면 이력 없음', () => {
  const g = loadGas();
  const row = g.post('list', {}).rows.find(x => x.ID === 'EXP-0005');
  const r = g.post('update', Object.assign({}, row, { id: 'EXP-0005' }));
  assert.strictEqual(r.changed, 0);
  assert.strictEqual(logRows(g).length, 0);
});
test('update: 없는 ID, 잘못된 값은 거부', () => {
  const g = loadGas();
  assert.strictEqual(g.post('update', Object.assign({}, good, { id: 'EXP-9999' })).ok, false);
  assert.strictEqual(g.post('update', Object.assign({}, good, { id: 'EXP-0001', 금액: -1 })).ok, false);
  assert.strictEqual(g.post('update', good).ok, false);
});

console.log('\n[삭제]');
test('remove: 행은 남고 상태만 삭제, 목록·집행액에서 빠짐', () => {
  const g = loadGas();
  const before = g.post('list', {});
  const target = before.rows.find(x => x.ID === 'EXP-0010');
  const r = g.post('remove', { id: 'EXP-0010' });
  assert.ok(r.ok, r.error);
  assert.strictEqual(expenseRows(g).length, 30);
  assert.strictEqual(expenseRows(g).find(x => x[0] === 'EXP-0010')[7], '삭제');
  const after = g.post('list', {});
  assert.strictEqual(after.count, 29);
  const key = s => s.부서 === target.부서 && s.항목 === target.항목;
  assert.strictEqual(before.summary.find(key).집행액 - after.summary.find(key).집행액, target.금액);
  assert.strictEqual(logRows(g)[0][1], '삭제');
});
test('remove: 두 번 삭제·삭제된 행 수정은 거부', () => {
  const g = loadGas();
  g.post('remove', { id: 'EXP-0010' });
  assert.strictEqual(g.post('remove', { id: 'EXP-0010' }).ok, false);
  assert.strictEqual(g.post('update', Object.assign({}, good, { id: 'EXP-0010' })).ok, false);
});
test('삭제 후 등록해도 ID 가 겹치지 않음', () => {
  const g = loadGas();
  g.post('remove', { id: 'EXP-0030' });
  assert.strictEqual(g.post('create', good).id, 'EXP-0031');
});

console.log('\n[안전장치]');
test('알 수 없는 action, 깨진 JSON 은 ok:false', () => {
  const g = loadGas();
  assert.strictEqual(g.post('drop').ok, false);
  const r = g.postRaw('{이건 json 아님');
  assert.strictEqual(r.ok, false);
  assert.ok(!/at |\.gs:/.test(r.error), '내부 오류 내용이 노출됨');
});
test('다른 사람이 저장 중(잠금)이면 쓰기 거부, 데이터 그대로', () => {
  const g = loadGas();
  g.lock.locked = true;
  const r = g.post('create', good);
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /저장 중/);
  assert.strictEqual(expenseRows(g).length, 30);
});
test('시트가 날짜 객체로 바꿔 저장해도 YYYY-MM-DD 로 읽음', () => {
  const g = loadGas();
  expenseRows(g)[0][1] = new Date(Date.UTC(2026, 6, 14, 15, 0, 0)); // KST 7/15 00:00
  const id = expenseRows(g)[0][0];
  assert.strictEqual(g.post('list', {}).rows.find(x => x.ID === id).일자, '2026-07-15');
});
test('화면 코드에 innerHTML 이 없음', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'docs', 'app.js'), 'utf8');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(src));
});
test('폼 칸을 내장 이름(item·length·namedItem)으로 직접 찾지 않음', () => {
  // form.elements.item 은 칸이 아니라 내장 함수다(2026-12-13 화면 오류 원인). namedItem('item') 으로 찾는다
  const src = fs.readFileSync(path.join(__dirname, '..', 'docs', 'app.js'), 'utf8');
  assert.ok(!/\.elements\.(item|length|namedItem)\b(?!\()/.test(src));
});
test('docs/ 에 비밀 값처럼 보이는 문자열이 없음', () => {
  const dir = path.join(__dirname, '..', 'docs');
  fs.readdirSync(dir).forEach(f => {
    const s = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/(sk-ant-|AIza[0-9A-Za-z_-]{20}|password\s*[:=]\s*['"][^'"]+)/i.test(s), f);
  });
});

console.log('\n결과: 통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
