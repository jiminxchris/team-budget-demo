// 팀 예산관리 화면. 사용자 입력은 textContent 로만 화면에 넣는다(HTML 문자열로 넣지 않는다).
(function () {
  'use strict';

  var isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  var API = isLocal ? '/api' : ((window.APP_CONFIG && window.APP_CONFIG.API_URL) || '');

  var $ = function (sel) { return document.querySelector(sel); };
  var form = $('#form'), filter = $('#filter'), msg = $('#msg');
  var meta = { depts: [], items: [], budgets: [] };
  var won = function (n) { return Number(n).toLocaleString('ko-KR'); };

  // Apps Script 는 CORS 사전요청(OPTIONS)을 받지 못한다.
  // text/plain 으로 보내면 "단순 요청"이 되어 사전요청 없이 바로 POST 된다.
  function call(action, payload) {
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, payload: payload || {} })
    }).then(function (res) {
      if (!res.ok) throw new Error('서버 응답 오류 (' + res.status + ')');
      return res.json();
    }).then(function (data) {
      if (!data.ok) throw new Error(data.error || '알 수 없는 오류');
      return data;
    });
  }

  function say(text, kind) { msg.textContent = text; msg.className = kind || ''; }

  function el(tag, text, cls) {
    var e = document.createElement(tag);
    if (text != null) e.textContent = String(text);
    if (cls) e.className = cls;
    return e;
  }

  function fillSelect(select, values, keepFirst) {
    while (select.options.length > (keepFirst ? 1 : 0)) select.remove(select.options.length - 1);
    values.forEach(function (v) { var o = el('option', v); o.value = v; select.appendChild(o); });
  }

  function itemsOf(dept) {
    return meta.budgets.filter(function (b) { return b.부서 === dept; }).map(function (b) { return b.항목; });
  }

  function busy(on) {
    Array.prototype.forEach.call(document.querySelectorAll('button'), function (b) { b.disabled = on; });
  }

  /* ── 그리기 ── */

  function drawSummary(rows) {
    var tb = $('#summary tbody');
    tb.replaceChildren();
    rows.forEach(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', r.부서));
      tr.appendChild(el('td', r.항목));
      tr.appendChild(el('td', won(r.연간예산), 'num'));
      tr.appendChild(el('td', won(r.집행액), 'num'));
      tr.appendChild(el('td', won(r.잔액), 'num' + (r.잔액 < 0 ? ' over-text' : '')));
      tr.appendChild(el('td', r.집행률 + '%', 'num' + (r.집행률 > 100 ? ' over-text' : '')));
      var bar = el('div', null, 'bar'), fill = el('i');
      fill.style.width = Math.min(r.집행률, 100) + '%';
      if (r.집행률 > 100) fill.className = 'over'; else if (r.집행률 >= 80) fill.className = 'hi';
      bar.appendChild(fill);
      var td = el('td'); td.appendChild(bar); tr.appendChild(td);
      tb.appendChild(tr);
    });
  }

  function drawList(data) {
    var tb = $('#list tbody');
    tb.replaceChildren();
    data.rows.forEach(function (r) {
      var tr = el('tr');
      [r.ID, r.일자, r.부서, r.항목].forEach(function (v) { tr.appendChild(el('td', v)); });
      tr.appendChild(el('td', won(r.금액), 'num'));
      tr.appendChild(el('td', r.내용, 'wrap'));
      tr.appendChild(el('td', r.작성자));
      var td = el('td');
      var edit = el('button', '수정'); edit.type = 'button';
      edit.addEventListener('click', function () { startEdit(r); });
      var del = el('button', '삭제', 'danger'); del.type = 'button';
      del.addEventListener('click', function () { removeRow(r); });
      td.appendChild(edit); td.appendChild(document.createTextNode(' ')); td.appendChild(del);
      tr.appendChild(td);
      tb.appendChild(tr);
    });
    if (!data.rows.length) {
      var tr = el('tr'), td = el('td', '조건에 맞는 지출이 없습니다.', 'muted');
      td.colSpan = 8; tr.appendChild(td); tb.appendChild(tr);
    }
    $('#count').textContent = data.count + '건 · 합계 ' + won(data.total) + '원';
  }

  /* ── 동작 ── */

  function filterValues() {
    var f = new FormData(filter), p = {};
    ['dept', 'item', 'from', 'to'].forEach(function (k) { if (f.get(k)) p[k] = f.get(k); });
    return p;
  }

  function refresh() {
    return call('list', filterValues()).then(function (data) {
      drawSummary(data.summary);
      drawList(data);
    });
  }

  function resetForm() {
    form.reset();
    form.elements.namedItem('id').value = '';
    var t = new Date(); // 브라우저 현지 날짜(toISOString 은 UTC라 오전에 하루 밀린다)
    form.elements.일자.value = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    fillSelect(form.elements.항목, itemsOf(form.elements.부서.value));
    $('#form-title').textContent = '지출 등록';
    $('#save').textContent = '등록';
    $('#cancel').hidden = true;
  }

  function startEdit(r) {
    form.elements.namedItem('id').value = r.ID;
    form.elements.일자.value = r.일자;
    form.elements.부서.value = r.부서;
    fillSelect(form.elements.항목, itemsOf(r.부서));
    form.elements.항목.value = r.항목;
    form.elements.금액.value = r.금액;
    form.elements.내용.value = r.내용;
    form.elements.작성자.value = r.작성자;
    $('#form-title').textContent = '지출 수정 · ' + r.ID;
    $('#save').textContent = '수정 저장';
    $('#cancel').hidden = false;
    form.scrollIntoView({ behavior: 'smooth' });
  }

  function removeRow(r) {
    if (!confirm(r.ID + ' (' + r.내용 + ', ' + won(r.금액) + '원)을 삭제할까요?')) return;
    busy(true);
    call('remove', { id: r.ID })
      .then(function () { say(r.ID + ' 삭제했습니다.', 'ok'); return refresh(); })
      .catch(function (e) { say(e.message, 'err'); })
      .finally(function () { busy(false); });
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = new FormData(form), id = f.get('id');
    var p = { 일자: f.get('일자'), 부서: f.get('부서'), 항목: f.get('항목'), 금액: f.get('금액'), 내용: f.get('내용'), 작성자: f.get('작성자') };
    if (id) p.id = id;
    busy(true);
    call(id ? 'update' : 'create', p)
      .then(function (res) {
        var text = id ? (res.changed ? id + ' 수정했습니다.' : '바뀐 내용이 없습니다.') : res.id + ' 등록했습니다.';
        if (res.warning) say(text + ' ⚠ ' + res.warning, 'warn'); else say(text, 'ok');
        resetForm();
        return refresh();
      })
      .catch(function (e) { say(e.message, 'err'); })
      .finally(function () { busy(false); });
  });

  form.elements.부서.addEventListener('change', function () {
    fillSelect(form.elements.항목, itemsOf(form.elements.부서.value));
  });
  $('#cancel').addEventListener('click', resetForm);
  filter.addEventListener('submit', function (ev) {
    ev.preventDefault();
    busy(true);
    refresh().then(function () { say(''); }).catch(function (e) { say(e.message, 'err'); }).finally(function () { busy(false); });
  });
  $('#reset').addEventListener('click', function () {
    filter.reset();
    filter.dispatchEvent(new Event('submit', { cancelable: true }));
  });

  /* ── 시작 ── */

  if (!API) { $('#setup').style.display = 'block'; say('API 주소가 비어 있습니다.', 'err'); return; }
  say('불러오는 중…');
  busy(true);
  call('meta')
    .then(function (m) {
      meta = m;
      fillSelect(form.elements.부서, m.depts);
      fillSelect(filter.elements.dept, m.depts, true);
      fillSelect(filter.elements.namedItem('item'), m.items, true); // elements.item 은 내장 함수라 namedItem 으로 찾는다
      resetForm();
      return refresh();
    })
    .then(function () { say(''); })
    .catch(function (e) { say('불러오지 못했습니다: ' + e.message, 'err'); })
    .finally(function () { busy(false); });
})();
