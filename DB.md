# DB 지도

어느 앱이 어느 DB의 무엇을 쓰는지. DB를 고치기 전에 이 표부터 본다.
(2026-11-08 코드 기준. 앱이나 컬렉션을 새로 만들면 여기도 고친다.)

## 이 레포(Ohweb)

### Firebase `ohweb-93062` — 학교 메인 DB
규칙: `ohweb-firestore.rules` (자동 배포 안 됨 — `ohweb-rules-test` 에서 `npm run test:rules` 통과 후 Firebase 콘솔에 붙여넣어 게시).

| 컬렉션 | 쓰는 앱 | 내용 |
|---|---|---|
| `schools`, `classes` | ohweb(관리 `k/manage.html`, 게시판 `k/boards.html`), ohinfo | 학교·반(`classes` = 반마다 정보 게시판 하나) |
| `students` | ohweb(관리 `k/manage.html`), ohinfo(로그인) | 학생 계정. 로그인은 Firebase Auth `${id}@ohinfo.local` |
| `student_directory` | ohweb, ohinfo | 공개용 학생 명단(이름만) |
| `appSettings` | ohweb, ohinfo, ohnotion | 반 × 앱 공개 설정 · `ohnotion_site` = 노션 페이지 숨기기(closedSlugs)·다국어 링크(langs) · `ohnotion_site.kaka` = kaká로 옮긴 노션 수업 페이지 → 차시 ID(note.kakainfo.com 302, `tools/kaka-migrate`) · `ohnotion_follow_{주소}` = 발표 따라가기 · `ohnotion_ink_{주소}` = 발표 필기·스크롤 · `aiGradingWorker` = 맥 AI 채점 워커 연결 표시(lastSeen) |
| `posts` | ohinfo `ohdlet.html`(게시판), ohweb | 게시판 글 |
| `qna_threads` | ohinfo `k/qna.html`, ohweb `k/qna.html` (옛 qna.html·messages.html 은 그리로 보냄) | 질문 게시판 |
| `score_templates`, `score_assessments`, `score_results`(+하위 `history`), `score_notes` | ohweb `k/grades.html`·`k/grade.html`(평가·감점 사유·입력·공개, 옛 `score.html`은 넘기기만), ohinfo `k/score.html`(학생 확인·이의신청), Apps Script `score-drive.gs`(제출물) | 수행평가 점수·항목별 점수·감점사유·제출물 목록(`files`, 파일은 선생님 드라이브). kaká 평가 계획에서 [채점 시작]으로 만든 평가는 `plan {courseId, areaId}`. `ongoingClasses`(채점 목록 [미응시]에서 '진행 중'으로 표시한 반 키 — §8.49). 시험에서 가져온 평가는 `source {type:'exam', examId, asIds}`. 도구(AI 실험실·스크래치) 제출물 평가는 `sources[]` 한 칸 `{type:'ailab', asIds, label}`(§8.55 — 과목 [평가] [AI 실험실에서 가져오기]가 만듦), 결과에 `fromExam`·`examSync.score`(마지막으로 시험에서 보낸 점수 — 다르면 선생님이 고친 것). 관리자 문항별 채점 [공개]가 자동으로 만들고 갱신(`ohweb/public/exam-score-sync.js`). 학생은 본인 결과 중 공개된 것만 읽는다. `score_notes` = 선생님만 보는 비고 |
| `score_ai` | ohweb `score.html`(읽기) · 맥 워커 `tools/ai-grading/score-job.mjs`(씀) | 평가 AI 수준 제안 `sugs[학생ID][요소] = {level, reason, flag, flagReason, model, at}`. 선생님만(학생 화면에 안 나감). 요청은 `score_assessments.aiJob` |
| `setuk` | ohweb `k/setuk.html`(읽기·씀) · 맥 워커 `tools/ai-grading/setuk-job.mjs`(초안 씀) | 세특 `{학기}_{과목}_{학생ID}` = `{term, subject, studentId, classKey, evidence:[{id,src,text}], sentences:[{text,ev}], draft, bytes, grade, model, draftAt, final, status('draft'/'final'), updatedAt}`. 워커는 `final`·`status` 안 건드림, `status:'final'`이면 다시 안 씀. 선생님만 |
| `observations`, `observation_settings` | ohweb `k/obs.html`(관찰 기록 — 폰·PC)·`k/setuk.html`(읽기) · 맥 워커 `tools/ai-grading/setuk-job.mjs`(세특 근거로 읽기) | 수업 중 관찰 `{studentId, classKey, term, day, at, tags, text, by(phone·pc), courseId, subject, lessonId, lessonNo, lessonName, standards, periodId, affective, createdAt, updatedAt}`. `observation_settings/main` = 빠른 문구 `tags`·관찰 기간 `periods[{id, name, start, end, classKeys}]`. 자리판은 `seat_plans` 를 읽기만. 선생님만. `PLATFORM-DESIGN.md` §8.21 |
| `setuk_jobs` | ohweb `k/setuk.html`(요청) · 맥 워커(처리) | 세특 AI 초안 요청 `{학기}_{과목}_{반}` = `{term, subject, classKey, banned, aiJob:{status, sids, redo, progress, message}}`. 선생님만. 금지어 목록은 `appSettings/setuk.banned`(공개 설정 — 금지어만) |
| `student_forms`, `student_form_responses` | ohweb `k/forms.html`, ohinfo `k/forms.html`·`k/form.html` (옛 forms·formlab·formfill 은 여기로 보냄) | 설문·제출 |
| `survey_relays` | ohinfo `k/survey.html`·`/api/survey`(서비스 계정)(선생님용 넘기기 화면은 2026-12-12 뺌 — 데이터는 남김) | EBS 시범수업 사전·사후·사용성 설문 `{학생ID}_{폼}` = 원문·번역·상태(saved·sent·failed). 서버만 읽고 씀 |
| `consents` | ohinfo `k/consent.html`·`/api/consent`(서비스 계정), ohweb `k/consent-admin.html`(현황·PDF) | EBS 연구 참여 동의서 `{학생ID}` = 학생·보호자 이름·서명 그림(PNG)·서명일·관계·거절·보호자 링크 토큰 `gToken`. 서버만 읽고 씀 |
| `exams`, `exam_questions`, `exam_assignments`, `exam_progress`, `exam_answers`, `exam_results` | ohweb `admin.html`(시험 관리), ohinfo `exam.html`, `ohinfo/functions/api/exam.js`, 채점 도구 `tools/exam-grading`(서비스 밖, 선생님 CLI 로그인), ohweb `score.html`(시험에서 가져오기, 읽기만), 맥 AI 채점 워커 `tools/ai-grading` | 시험. AI 채점: `exams.aiRubric`·`aiJob`, `exam_answers.rubric`, `exam_results.aiScore·aiReason·aiFlag…`(제안만). `exam_progress.scoreLinked` = 점수가 시험 점수 확인으로 넘어감(학생 시험 화면은 점수 대신 링크). `exam_assignments.lockStart·lockEnd` = 시험 시간(그 사이 열림 + 대상 학생은 시험 화면만, PLATFORM-DESIGN §8.32) |
| `ai_projects`(+하위 `images`, `feedback`), `ai_apps`, `ai_pairs`, `ai_assignments` | ohinfo `ailab*`, `aiapp.html`, ohweb `admin-ailab.js`(`k/ailab.html`에서 엶) | AI 실습실 |
| `seat_rooms`, `seat_plans` | ohweb `seats.html`(자리 배치) | 교실 모양(`cells` 글자열: `s`=자리 `.`=통로, 번호 순서 `order`)·저장한 자리 배치(그때의 교실 모양·`seats [{no, sid, number, name}]`·결석). 관리자만 |
| (읽기만) | ohweb `k/record.html`(학생 기록장, §8.29) | 새 컬렉션 없음. `score_results`·`score_notes`·`exam_results`·`work`·`help_requests`·`observations`·`posts`·`qna_threads/*/messages`·`ai_pairs`·`ai_projects`를 학생 한 명 기준으로 읽어 묶는다 |
| `courses`, `course_lessons` | ohweb `k/`(새 선생님 화면: 오늘·과목) | 과목(학년도·학기·학교·학년·듣는 반·단원 `units`)과 차시(과목·단원·순서·문서 `docId`·공개한 반 `openTo`·성취기준). 관리자만. 학생은 ohinfo `/api/lesson`(kakainfo.com/k/)으로 본인 반에 공개된 것만. 구조: `PLATFORM-DESIGN.md` §8 · `course_lessons.assess` = 수행평가 칸 목록 `[{blockId,title,tool,due{반},areaId,scoreId}]`(§8.40) |
| `assess_plans` | ohweb `k/course.html#assess`(보기·고치기) · `tools/assess-plan/2026-2.mjs`(계획서 옮겨 넣기) | 과목 평가 계획. 문서 ID = 과목 ID, `{courseId, source, cut:[90,80,70,60], areas:[{id, name, max, standards, when:{month,week}, task, methods, ai('allow'·'deny'), aiNote, items:[{id, name, points, essay, levels:[{score,text}] 또는 parts:[…]}] 또는 subs:[{id,name,max,items}]}], weeks:[{id:'w9-3', month, week, unit, standards, methods, focus, assess}], standards:[{code, text, levels:{A..E}}], affective:[…], updatedAt}`. 영역 `scoreId` = 채점하는 `score_assessments` 문서(§8.28). 기본점수·나올 수 있는 점수·논술형 비율은 저장하지 않고 `k/assess-plan.js`가 계산. 차시는 `course_lessons.weekId`로 주차와 잇는다. 선생님만. `PLATFORM-DESIGN.md` §8.27 |
| `docs` | ohweb `k/lesson.html`(편집)·`k/present.html`(발표) | 차시 문서(`kind: lesson`)·설명글(`kind: note`, 공개 화면 `ohinfo /api/note`·`k/note.html`, 목록 `k/notes.html`): Editor.js 블록(`blocks`)과 블록별 번역(`tr.{zh,ru,en}.{블록id}`). 관리자만(학생은 `/api/lesson`으로, 발표자 메모 뺀 것만). 표 칸은 `{_a:[...]}`로 감싸 저장. 구조: `PLATFORM-DESIGN.md` §8.5 |
| `note_secrets` | ohweb `k/lesson.html?note=`·`k/notes.html`, ohinfo `/api/note`(서비스 계정) | 설명글 비밀번호 `{password, updatedAt}`, 문서 ID = 설명글 문서 ID. 관리자만. `PLATFORM-DESIGN.md` §8.20 |
| `work`, `work_history` | ohinfo `/api/lesson`(학생 k/py.html·k/scratch.html이 저장) · ohweb `k/work.html`(선생님이 봄) | 차시 도구 블록의 학생 작업. `work/{학생ID_차시ID_블록ID}` = 마지막 코드·반·번호·저장/실행 횟수, `work_history` = 저장 기록(workId·code·at·reason). 스크래치는 code 대신 projectId(→ scratch_projects)·bytes·blocks·sprites. 글쓰기는 text·chars. 수행평가 칸이면 submittedAt·firstSubmittedAt·submitCount·late(§8.40), work_history reason 'submit'. 코랩은 name(드라이브 파일 이름). 관리자만, 학생은 서버 함수로만. 구조: `PLATFORM-DESIGN.md` §8.9·§8.10 |
| `ai2_codes` | ohinfo `/api/lesson`(aia-open·aicode-set) · ohweb `k/work.html` | 학생 앱 인벤터 재방문 코드(구글 로그인 없이 code.appinventor.mit.edu). 문서 ID = 학생 문서 ID, `{code, schoolName, grade, class, number, by(sheet·student·teacher), updatedAt}`. 학생 문서는 공개 읽기라 따로 둠. 관리자만. 처음 값은 구글 시트 '관산중 2학년 앱인벤터 코드'(2026-11-28, 91명) |
| `help_requests` | ohinfo `/api/lesson`(help, doc) · ohweb `k/live.html` | 도움 요청. 문서 ID = `{학생ID}_{차시ID}`, `{studentId, name, schoolName, grade, class, number, courseId, lessonId, open, at, resolvedAt, resolvedBy(teacher·student), asks}`. 학생은 서버로만(요청·취소), 선생님 현황판이 실시간으로 보고 `open:false`로 해결. 관리자만 |
| `scratch_projects`, `scratch_assets` | ohinfo `/api/lesson`(학생 저장) · ohweb `k/blocks.js`(시작 파일)·`k/work.html`(선생님이 봄) | 스크래치 작품. `scratch_projects` = project.json 글자·그림/소리 이름 목록·블록 수, `scratch_assets/{md5.확장자}` = 그림·소리 base64(600KB 조각 `_1`, `_2`…), 같은 파일은 한 벌을 같이 씀. 앱 인벤터 제출 `.aia`도 여기 `{md5}.aia`. 관리자만. 구조: `PLATFORM-DESIGN.md` §8.10 |
| `career_notes`, `career_notes_ko` | ohinfo `261223.html`(2학년 1반 학생이 씀), ohweb `k/career.html`(봄·엑셀), `tools/career/translate.mjs`(번역 넣기) | 장래희망 `{학생ID}` = `{lang, undecided, job, reason, effort, plan, updatedAt}`, 번역은 관리자만 `{job, reason, effort, plan, srcAt, at}`(srcAt = 번역한 글의 updatedAt) |
| `classlog_users`, `classlog_feedback` | ohlog(수업일지) | 수업일지 사용자·의견 |
| `notion_pages`, `notion_stats`, `notion_secrets` | ohnotion | 노션 공개 페이지 |
| `short_links` | ohshrt | 단축 URL |

체험 계정(학교 `체험학교`, 학생 ID `trial-*`, 문서 ID `trial-*`)은 위 컬렉션 여러 곳에 들어 있다. 만들기·되돌리기: `tools/trial-account`.

### Firebase `ohsettle-10d43` — 정산(개인용)
| 컬렉션 | 쓰는 앱 |
|---|---|
| `settle_trips` (+ 하위 `expenses`, `transfers`) | ohsettle. 규칙 `ohsettle/firestore.rules`(목록 조회 막음 — 문서 ID = 초대 링크), 테스트 `npm run test:settle` |

### 그 밖
- 견본(`ohinfo/public/vibe/`)은 진짜 DB를 쓰지 않는다. `vibe/shared/fake-firebase/` 가 브라우저 안에만 저장한다.
- Cloudflare 비밀값: ohweb·ohinfo·ohnotion `FIREBASE_SERVICE_ACCOUNT_KEY`, ohweb·ohinfo `GOOGLE_TRANSLATE_KEY`, ohinfo `PISTON_URL`·`PISTON_TOKEN`, ohnotion `NOTION_TOKEN`, ohlog `GITHUB_TOKEN`.
- Google Apps Script: `ohinfo/apps-script/ailab-drive.gs` (AI 실습실 이미지 → 구글 드라이브), `ohinfo/apps-script/score-drive.gs` (수행평가 제출물: 드라이브 → 본인 학생에게만), ohweb 문항 이미지 업로드.

## 다른 레포

| 레포 | DB | 성격 |
|---|---|---|
| gwansanattend (출결) | **Firebase `gwansan-work`**(2026-11-09 전환) — `apps/attend/…`(반·출결 기록 `classes/{반}/entries`(기록 하나 = 신고서 한 장, 2026-12부터; 예전 `records`·`reports` 는 백업으로 남김)·보호자·함께 맡은 담임 `classes/{반}/coteachers`·허용·신청·접속 기록), 공용 명렬표 `years/{연도}/students`. 예전 `gwsattend` 는 백업으로 남김 | 학교 |
| GWBS (방송부) | **Firebase `gwansan-work`**(2026-11-09 전환) — `apps/broadcast/…`(일정·출결·매뉴얼·신청곡, 부원 `members` = 명렬표 학생 ID). 예전 `gwbs-3ec22` 는 백업으로 남김 | 학교 |
| Ohweb `ohweb/public/temp/{번호}/` (행사용 임시 페이지, gwansan.com/{번호}) | **Firebase `gwansan-work`** — `apps/temp/events/{번호}/responses`(참여 조사: 이름·선택·시각. 누구나 제출, 관리자 `admins` 만 읽기·삭제), `apps/temp/events/{번호}/assign/{이름}`(숙박 방 배정: 이름·짝·성별·시각. 두 문서를 한 번에 만들어 중복을 막고, 누구나 읽고 지울 수 있다. 시트 [방배정] 탭에 같이 씀). 규칙은 업무용 공용 규칙 파일(workapps-merge/GWVS `firestore.rules`) | 학교 |
| GWVS (봉사활동) | **Firebase `gwansan-work`**(업무용 통합, 2026-11-09 전환) — 공용 `staff`·`admins`·`years/{학년도}/students`, 봉사 `apps/volunteer/…`(봉사만 관리하는 관리자는 `apps/volunteer/admins/{이메일}`). 예전 `gwvs-77114` 는 백업으로 남김 | 학교 |
| snakeiogwansan | Firebase 실시간 DB (주소는 Cloudflare 비밀값 `FIREBASE_DATABASE_URL`) | 행사 |
| moral | Google Apps Script(시트) — Cloudflare 비밀값 `GAS_URL`·`GAS_KEY` | 수업 |
| gwresearch | Cloudflare KV `gwresearch-pdf`, Apps Script | 수업 |
| dapp (웨이트 기록) | Firebase `dapp-leanmassup` — `sessions`, `routines`, `logs`, `meals`, `plans`, `reports`, `pushSubs`, `aiRequests`, `timers` | 개인 |
| oHtravel | Firebase `ohtravel-3540c` — `trips` | 개인 |
| Olink | Firebase `olink-76ad8` — `links` | 개인 |
| OHktx, OHsplan, ohplayer, asdebate, appinventorcheck | 없음(기기 저장만) | – |

## 알려진 문제 (나중에 정리 — 3단계)
- `students` 가 여러 곳(ohweb-93062, gwsattend, gwbs, gwansan-work)에 따로 있다. 업무용 3개는 `gwansan-work` 의 `years/{학년도}/students` 하나로 모으는 중(봉사·출결·방송부 모두 전환 완료, 2026-11-09). 명렬표 관리: students.kakainfo.com(레포 gwstudents).
- 쓰지 않는 Cloudflare 자원: KV `LINKS`, KV `ohshrt-links`(옛 단축 URL 레포), Worker·D1 `ssoswitch`, Worker `ptvibecoding`.
