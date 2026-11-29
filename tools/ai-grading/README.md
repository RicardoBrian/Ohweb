# 맥 AI 채점 워커

관리자 화면 → 시험 → 결과 조회 → **문항별 채점** → 🤖 AI 채점 제안 에서 요청하면, 이 맥이 `claude -p` 로
단답형·서술형 답에 점수·사유를 **제안**한다. 선생님이 [적용]해야 점수(임시 저장)가 되고, [공개]해야 학생이 본다.

- 설치·갱신(로그인하면 자동 시작): `tools/dev/update-worker.sh` — 전용 사본 `~/code/Ohweb-worker`(origin/main)를 최신으로 맞추고 거기서 띄운다. 사용자 작업 폴더의 커밋 안 한 내용과 상관없이 늘 main 코드가 돈다. 워커를 고쳐 합친 뒤 꼭 실행. 제거: `bash tools/ai-grading/install.sh remove`
- 로그: `~/Library/Logs/kakainfo-ai-grading.log`
- 한 번만 돌리기: `node tools/ai-grading/worker.mjs --once`
- 필요: `firebase login`(운영 DB 접속, `tools/exam-grading/firestore.mjs`), `claude` 로그인
- 맥이 꺼져 있으면 요청은 대기했다가 켜지면 처리된다. 화면의 "맥 채점기 연결됨"은 `appSettings/aiGradingWorker.lastSeen`(15초마다).

## 데이터
| 어디 | 무엇 |
|---|---|
| `exams/{시험}.aiRubric` | 시험 공통 채점 기준 |
| `exam_answers/{문항}.rubric` | 문항 채점 기준(정답 `answer` 와 같이 보냄) |
| `exam_answers/{문항}.minScore` | 빈 답·의미 없는 답 점수(문항 폼·AI 패널에서 입력) |
| `exams/{시험}.aiJob` | 요청·진행 `{status: queued→running→done/error, sel, questionIds, redo, progress, message}` |
| `exam_results/*.aiScore·aiReason·aiFlag·aiFlagReason·aiModel·aiAt` | 제안(점수 `score` 는 안 건드림) |

- 보내는 것: 기준·문항·정답, "위 사례" 문항이면 같은 유형 앞 문항의 사례, 답마다 글자 수(직접 셈), 선생님이 이미 매긴 답(예시), 학생 답 원문(번역은 안 보냄 — 외국어 답도 원문 기준). **이름·학번은 안 보냄**(A1, A2…).
- 건너뛰는 것: 객관식·코딩, 미제출, 이미 공개한 학생, 선생님이 매긴 답·이미 제안 있는 답(“다시 채점” 체크 시 둘 다 다시 제안 — 점수는 [적용]해야 바뀜, 매긴 점수와 다르면 AI 제안 검토에 뜸).
- 화면 이탈·제출 시간 초과는 AI 에 보내지 않는다(점수가 아니라 경고 — 관리자 채점 카드·공개 확인·점수 확인 비고에 ⚠). 예시는 선생님이 직접 판단한 답만(AI 제안을 그대로 적용한 점수는 뺌).
- 빈 답·의미 없는 답("1."만, "모름", "я не знаю" 등)은 AI 에 안 보내고 문항의 `exam_answers.minScore`(빈 답 점수, 없으면 0)로 바로 제안, 확인 필요 없이. 애매하면 `aiFlag`(“확인 필요”) — [AI 제안 모두 적용]에서 빠진다.
- 관리자 화면: 위쪽 [🤖 시험 전체 AI 채점] → 끝나면 [AI 제안 검토]에 시험 전체 제안이 문항별로 모임(확인 필요 먼저, 한 번에 적용).
- 환경변수: `AI_GRADER_MODEL`(기본 claude 기본 모델), `AI_GRADER_BATCH`(한 번에 보낼 답 수, 12), `AI_GRADER_PARALLEL`(동시에 보낼 묶음 수, 3), `AI_GRADER_POLL_MS`(15000).
- 테스트: `ohweb-rules-test` 에서 `npm run test:ai-grading`(에뮬레이터 + 가짜 claude).

## 평가(시험 점수 확인) 수준 제안 — `score-job.mjs`
관리자 시험 점수 확인 → 평가 → **[AI 제안]**(설문 출처가 있고 수준이 있는 평가). 이 반 학생들의 설문 글 답을 읽고 요소마다 수행 수준 하나를 제안한다.

| 어디 | 무엇 |
|---|---|
| `score_assessments/{평가}.aiJob` | 요청·진행 `{status: queued→running→done/error, crit:[요소 번호], sids:[학생ID], redo, progress, message}` |
| `score_ai/{평가}.sugs[학생ID][요소]` | 제안 `{level(수준 번호), reason, flag, flagReason, model, at}` — 선생님만 읽음. 점수(score_results)는 안 건드림 |

- 보내는 것: 평가 이름, 고른 요소의 수행 수준 설명, 출처 설문(`sources type:'form'`, `qs` 있으면 그 문항만)의 글 답(문항 제목 포함, 원문). **이름·학번·사진·파일은 안 보냄**(A1, A2…).
- 건너뛰는 것: 미제출 등 상태가 있는 학생, 그 요소에 점수가 있거나 제안이 이미 있는 학생("다시" 체크 시 다시).
- 글이 없거나 의미 없는 답뿐이면 AI 없이 가장 낮은 수준(model `rule`). 글만으로 못 보는 요소(앱 동작 등)는 `flag`(확인 필요) — 화면에서 주황 점선, [빈 칸에 제안 넣기]에서 빠짐.
- 환경변수: `AI_SCORE_BATCH`(한 번에 보낼 학생 수, 4), `AI_GRADER_PARALLEL` 같이 씀.

## 세특 초안 — `setuk-job.mjs`
kaká [도구] → **세특**(`k/setuk.html`) → 학기·과목·반 → **[AI 초안 쓰기]**. 그 학기·과목·반의 평가(`score_assessments` term·subject·classKeys)에서 학생마다 근거를 모아 세특 초안을 쓴다(PLATFORM-DESIGN §5.5).

| 어디 | 무엇 |
|---|---|
| `setuk_jobs/{학기_과목_반}.aiJob` | 요청·진행 `{status: queued→running→done/error, sids, redo, progress, message}`, 금지어 `banned` |
| `setuk/{학기_과목_학생}` | 초안 `{evidence:[{id:'E1', src, text}], sentences:[{text, ev:['E1']}], draft, bytes, grade, model, draftAt}` — 선생님 글 `final`·`status` 는 안 건드림 |

- 근거: 평가 결과(요소 점수·사유·메모·감점), 선생님 비고(`score_notes`), 시험 서술형·긴 답, 출처 설문 글, AI 실험실 기록 요약, 앱 작품 통계. 성취도는 점수가 들어간 평가로만.
- 보내는 것: 과목, 금지어, 학생별 근거(A1, A2…). **이름·학번은 안 보냄**. 문장마다 근거 번호를 달게 하고, 없는 번호는 지운다.
- 건너뛰는 것: `status:'final'`(확정)은 절대, 초안이 이미 있으면 "다시 쓰기" 일 때만. 근거가 없으면 AI 없이 빈 초안(model `rule`).
- 환경변수: `AI_SETUK_BATCH`(한 번에 보낼 학생 수, 2).
- 검사(화면): NEIS 바이트(한글 3·ASCII 1·줄바꿈 2, 1500), 금지어, 같은 반 다른 학생과 겹치는 문장 — `ohweb/public/setuk-core.js`.
