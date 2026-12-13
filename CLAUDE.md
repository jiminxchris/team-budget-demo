# CLAUDE.md · 작업 규칙 · 팀 예산관리

> Claude Code가 대화를 시작할 때마다 자동으로 읽는 규칙.

## 1. 작업 방식

- 작업을 시작하면 `prd.md`, `plan.md`, `status.md`를 먼저 읽는다
- 구현 전에 `plan.md`에 계획을 적고 사람의 확인을 받는다
- 단계를 마치면 `status.md`를 갱신한다. 범위가 바뀌면 `prd.md`부터 고친다
- 모르는 것은 추측하지 말고 묻는다
- clasp login, Apps Script API 켜기, 첫 권한 승인처럼 사람이 해야 하는 순간에는 멈추고 알린다

## 2. 폴더

- `apps-script/` 구글 쪽 코드(Code.gs, appsscript.json) · `docs/` GitHub Pages로 공개되는 화면 · `test/` 구글 없이 돌리는 시험 환경

## 3. 반드시 지킬 것

- 삭제는 상태값만 바꾼다. 시트 행을 지우지 않는다
- 모든 변경은 변경이력에 남긴다
- 화면에서 사용자 입력은 `textContent`로만 표시한다(`innerHTML` 금지)
- 코드를 고치면 `node test/run_tests.js`가 통과해야 한다

## 4. 보안

- 가상 데이터만 쓴다. 실제 부서 예산·이름을 넣지 않는다
- 웹앱 주소를 아는 누구나 읽고 쓸 수 있다는 한계를 숨기지 않는다
- 비밀번호·키를 어떤 파일에도 쓰지 않는다
