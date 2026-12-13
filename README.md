# 프로젝트 2 완성 예시 · 팀 예산관리 (구글 시트 DB + Apps Script → GitHub Pages)

> 강사용 완성 예시. 교육생은 `../P2_팀예산_시작/`에서 프롬프트로 직접 만든다.
> 가상 데이터 연습용이다. 웹앱 주소를 아는 사람은 누구나 읽고 쓸 수 있다.

## 구조

```
브라우저(GitHub Pages: docs/)  ──POST text/plain──▶  Apps Script 웹앱(apps-script/Code.gs)  ──▶  구글 시트(예산·지출·변경이력)
```

| 폴더 | 내용 |
|---|---|
| `apps-script/` | `Code.gs`(API: meta·list·create·update·remove), `appsscript.json`(웹앱 설정) |
| `docs/` | 공개 화면 `index.html`·`app.js`·`config.js`(웹앱 주소만 넣는 곳) |
| `test/` | 구글 없이 돌리는 가짜 환경 `gas_mock.js`, 시험 `run_tests.js`, 로컬 서버 `dev_server.js` |

## 1. 구글 없이 먼저 확인 (5분)

```powershell
node test/run_tests.js        # 결과: 통과 36 / 실패 0
node test/dev_server.js       # 브라우저에서 http://localhost:8787  (끄기: Ctrl+C)
```

로컬 서버는 메모리 속 가짜 시트를 쓴다. 끄면 처음 상태(가상 30건)로 돌아간다.

> ⚠ Node **v22.11.0**은 한글이 들어간 경로의 스크립트를 실행하면 바로 종료된다(이 PC에서 한 줄짜리 스크립트로도 재현됨). `node --version`이 22.11이면 nodejs.org에서 최신 LTS로 올린다. v22.23.1에서는 정상 동작을 확인했다.

## 2. 구글에 배포 (clasp)

사람이 직접 해야 하는 일은 ①②③ 세 가지다. Claude는 이 순간에 멈추고 알린다.

```powershell
npm install -g @google/clasp
clasp login                         # ① 브라우저가 열리면 구글 계정으로 허용
```

② https://script.google.com/home/usersettings 에서 **Google Apps Script API**를 켠다.

```powershell
# 시트에 붙은 스크립트를 새로 만든다 (clasp 3.x 명령. 2.x는 create / deploy)
clasp create-script --type sheets --title "팀 예산관리" --rootDir apps-script
clasp push
clasp open-script                   # 편집기가 열린다
```

③ 편집기에서 함수 `setupSheets`를 골라 **실행** → 권한 승인 창에서 허용(“확인되지 않은 앱” 경고가 나오면 고급 → 이동). 시트에 예산 12행·지출 30건이 생긴다.

```powershell
clasp create-deployment --description "v1"     # 출력된 배포 ID로 주소가 정해진다
# 웹앱 주소: https://script.google.com/macros/s/<배포ID>/exec
```

주소를 브라우저로 열어 `{"ok":true,"message":"팀 예산관리 API입니다..."}`가 보이면 성공.
코드를 고친 뒤에는 `clasp push` 후 **같은 배포 ID로** 다시 배포해야 주소가 바뀌지 않는다(`clasp update-deployment <배포ID>`, 2.x는 `clasp deploy -i <배포ID>`).

## 3. GitHub Pages 공개

1. `docs/config.js`의 `API_URL`에 위 `/exec` 주소를 넣는다
2. 이 폴더를 GitHub 저장소로 올린다 (`.clasp.json`은 올려도 되지만, 홈 폴더의 `.clasprc.json`은 로그인 토큰이므로 절대 올리지 않는다)
3. 저장소 Settings → Pages → Branch `main`, 폴더 `/docs` → 저장
4. 몇 분 뒤 `https://<계정>.github.io/<저장소>/`에서 조회·등록·수정·삭제 확인

## 4. 알려진 한계 (숨기지 않는다)

- 로그인이 없다. Pages 화면과 `/exec` 주소를 아는 사람은 누구나 데이터를 바꿀 수 있다
- `config.js`의 주소는 공개 화면에 그대로 보인다. 숨길 방법이 없으므로 가상 데이터만 쓴다
- Apps Script는 요청마다 1~3초 걸리고, 하루 실행 시간 할당량이 있다. 팀 단위 연습용 규모다
- 회사 업무에 쓰려면 정보보안 승인과 사내 계정 정책 확인이 먼저다

## 5. 확인한 것 / 확인하지 못한 것 (2026-12-13)

- 확인함: 시험 36개 통과. 로컬 서버에서 HTTP로 meta → create → list → update(초과 경고) → remove(집행액에서 빠짐) 동작. 경로 우회 요청 차단
- 확인하지 못함: 실제 구글 배포(clasp login·API 켜기·권한 승인이 사람 몫), 브라우저 화면 클릭 확인
