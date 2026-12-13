# PLAN · 구현 계획

> 단계를 시작하기 전에 계획을 적고, 사람이 확인한 뒤 구현한다.

| 단계 | 만들 것 (파일) | 실행·확인 방법 | 완료 기준 | 사람이 할 일 | 상태 |
|---|---|---|---|---|---|
| 1 | `apps-script/Code.gs`의 `setupSheets()` | 시험 환경 `node test/run_tests.js` | 시트 3개, 예산 12행, 지출 30건 | | ☑ |
| 2 | 조회 API(`meta`, `list`) | 시험 환경 | 필터·집행률 계산이 손계산과 일치 | | ☑ |
| 3 | 조회 화면 `docs/index.html`, `app.js` | `node test/dev_server.js` → http://localhost:8787 | 필터·목록·집행률 표시 | 브라우저로 확인 | ☑ |
| 4 | 등록(`create`) | 시험 환경 + 화면 | 검증 실패 시 이유 표시, 성공 시 이력 기록 | | ☑ |
| 5 | 수정(`update`) | 시험 환경 + 화면 | 바뀐 칸만 이력에 기록 | | ☑ |
| 6 | 삭제(`remove`) | 시험 환경 + 화면 | 상태만 '삭제', 집행률에서 제외 | | ☑ |
| 7 | 변경이력·예산 초과 경고 | 시험 환경 | 이력 행 수 = 변경 횟수, 초과 경고 | | ☑ |
| 8 | Apps Script 배포 (clasp) | `clasp push` → `clasp deploy` | 웹앱 주소 발급 | clasp login, API 켜기, 첫 권한 승인 | ☑ |
| 9 | GitHub Pages 공개 | 웹앱 주소를 `docs/config.js`에 넣고 push | Pages 주소에서 조회·등록·수정·삭제 성공 | 저장소 만들기, Pages 켜기 | ☑ |

## 구조

```
브라우저(GitHub Pages: docs/)
   │  POST, Content-Type: text/plain, 본문 {"action": ..., "payload": ...}
   ▼
Apps Script 웹앱 doPost (apps-script/Code.gs)  ──  구글 시트(예산·지출·변경이력)
```

- `text/plain`으로 보내는 이유: `application/json`으로 보내면 브라우저가 사전 확인 요청(OPTIONS)을 보내는데 Apps Script가 응답하지 않아 막힌다
- 쓰기 작업은 `LockService`로 한 번에 하나씩 처리한다
- 일자는 시트에 글자(YYYY-MM-DD)로 저장한다. 날짜로 자동 변환되면 시간대 때문에 하루 밀릴 수 있다
