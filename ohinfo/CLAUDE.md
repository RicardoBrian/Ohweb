# 학생용 사이트(ohinfo) 작업 지침

학생용 사이트. 주소 `kakainfo.com`. DB는 Firebase `ohweb-93062` — 컬렉션은 루트 `DB.md`.

## 견본(`public/vibe/`) — 손으로 고치지 않는다
- `public/vibe/` 는 바이브 코딩 견본 모음(kakainfo.com/vibe)이다. 대부분 `tools/vibe/build.py` 가 실제 앱을 복사해 만든다:
  teacher←`ohweb/public`, student←`ohinfo/public`, classlog←`ohlog/public`, shortener←`ohshrt/public`, settle←`ohsettle/public`,
  attend←gwansanattend, broadcast←GWBS, volunteer←GWVS, travel←oHtravel, aia←appinventorcheck, roadmap←gwresearch (다른 레포).
- 복사하면서 Firebase 를 가짜(`vibe/shared/fake-firebase/`, 브라우저에만 저장)로 바꾸고 실제 이메일·키·이름을 지운다. 끝에 금지 값 검사를 하고, 남아 있으면 실패한다.
- **Actions `vibe-build` 가 main 에 원본이 바뀔 때와 매일 새벽에 자동으로 돌려 커밋한다.** 그러니 견본이 이상하면 원본이나 `build.py` 를 고친다.
- 손으로 쓴 견본 전용 파일(각 앱의 `firebase-config.js`, seed 데이터 등)은 `build.py` 의 keep 목록에 있고 덮어쓰지 않는다.
- 직접 돌리기: `python3 ohinfo/tools/vibe/build.py` (전부) / `python3 ohinfo/tools/vibe/build.py teacher` (일부).
- 코드를 검색할 때는 `vibe/` 를 빼고 본다. 같은 이름 파일이 두 벌 있어 헷갈린다.

## 파일 (public/)
| 파일 | 무엇 |
|---|---|
| `index.html`, `login.html`, `home.html`, `session.js`, `student-auth.js` | 첫 화면·학생 로그인(Firebase Auth `${id}@ohinfo.local`) |
| `ohdlet.html` | 반 게시판(`posts`) — 2200줄, 구역 이름 `// ── 댓글 ──` 등으로 검색 |
| `exam.html` + `exam-kaka.css` | 시험 보기(모양은 kaká 한 겹 `exam-kaka.css`, §8.19) — 1700줄, `// ── 제출 ──`, `// ── 문제 렌더링 ──` 등으로 검색. 서버는 `functions/api/exam.js` |
| `k/me.html` | kaká 학생 **내 정보**(사진·비밀번호, 옛 마이페이지) — 옛 기능 옮기기는 `PLATFORM-DESIGN.md` §8.19 |
| `qna.html` | 옛 질문 화면 — 들어오면 `k/qna.html`(kaká 질문하기, `qna_threads`)로 보낸다 |
| `k/forms.html`, `k/form.html` (+ `kaka/forms-core.js`) | kaká **내 설문지**(만들기·결과)·**응답**(로그인 없이도) — `student_forms`·`student_form_responses`, §8.19 |
| `261223.html` | 우리 반(2학년 1반) **장래희망 적기** `kakainfo.com/261223` — 언어 고르기 → 로그인 → 네 칸. `career_notes`, 선생님 화면은 `ohweb/public/k/career.html`, 테스트 `npm run test:career` |
| `k/note.html`, `functions/api/note.js`, `_redirects` | **설명글** 공개 화면 `kakainfo.com/n/{주소}`(로그인 없이, 비밀번호 선택, 네 언어) — `docs`(kind note)·`note_secrets`, §8.20 |
| `formfill.html`, `formlab.html` | 옛 설문 화면 — 들어오면 `k/form.html?id=`·`k/forms.html`로 보낸다 |
| `k/score.html` + `score-config.js` | kaká **내 점수**(옛 `score.html`은 여기로 보냄, §8.19): 수행평가 점수·항목별 점수·내 제출물 확인·이의신청(`score_results`, 본인·공개된 것만). 제출물은 Apps Script `score-drive.gs` 가 본인 확인 뒤 보내 줌. 홈 타일은 `appSettings` 의 `score` |
| `ailab.html`·`ailab.js`, `aiapp.html`, `aicode.*`, `ai-*.js` | AI 실습실. `ai-i18n.js`(135KB)는 번역 문장 모음 — 통째로 읽지 말 것 |
| `자리바꾸기.html` + `seats-themes.js` | 공개용 자리 바꾸기(kakainfo.com/자리바꾸기, 로그인·DB 없음). 관리자 `ohweb/public/seats.html` 에서 DB·로그인을 뺀 판 — 명렬표(번호 이름 붙여넣기/CSV/엑셀 — 머리줄에 "앞에서 줄·왼쪽에서 열"이 있으면 자리 고정, 엑셀은 SheetJS(cdnjs) 지연 로드)·교실 모양·지금 배치는 브라우저 localStorage, 결과는 PDF(html2canvas+jsPDF, cdnjs). 모양은 kaká(`kaka/kaka.css` + `seats-kaka.css`, 관리자 `ohweb/public/seats-kaka.css` 와 같은 파일 — 고치면 둘 다). `seats-themes.js` 는 ohweb 것과 **같은 파일**(테스트 `npm run test:seats-public` 이 확인) — 고치면 둘 다 |
| `활성함수.html`(견본 사이트가 가져다 씀), `견본/`, `프롬프트/`, `vcexample/` | 연수·수업용 단독 페이지 |

## 서버(functions/api/)
`exam.js`(시험, `FIREBASE_SERVICE_ACCOUNT_KEY`), `run-python.js`(코드 실행, `PISTON_URL`·`PISTON_TOKEN`), `translate.js`, `ai-model.js`, `embed.js`, `img-proxy.js`.

## 그 밖
- `apps-script/ailab-drive.gs`: AI 실습실 이미지를 구글 드라이브에 올리는 Apps Script (자동 배포 안 됨, Apps Script 편집기에 붙여넣기)
- `apps-script/score-drive.gs`: 수행평가 제출물(선생님 드라이브)을 본인 학생에게만 보내는 Apps Script. 프로젝트 "수행평가 제출물"로 배포됨, 주소는 `ohweb/public/score-config.js`·`ohinfo/public/score-config.js` (README 참고)
- `scripts/migrate-students-to-auth.mjs`: 한 번 쓰고 끝난 학생 계정 전환 스크립트
- 테스트: `ohweb-rules-test` 에서 `npm run test:login`, `npm run test:exam`, `npm run test:form`(설문 응답 수정)
