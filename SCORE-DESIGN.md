# 수행평가 점수 확인 — 설계 (1단계 구현됨)

교사가 admin.kakainfo.com 에서 점수·감점사유를 입력하고 반별로 공개하면, 학생이 kakainfo.com 에 학번+비밀번호로 로그인해 본인 결과를 확인하고 이의신청을 보낸다. 2단계에 서명란을 붙인다.

## 결정한 것
| 항목 | 결정 |
|---|---|
| 학생 로그인 | 기존 kakainfo 학생 로그인 그대로(Firebase Auth `${id}@ohinfo.local`) |
| DB | Firebase `ohweb-93062` (학생 계정이 있는 곳) |
| 점수 | 교사가 입력한 점수를 그대로 보여준다. 감점사유는 계산에 쓰지 않고 이유만 보여준다 |
| 상태 | 점수와 따로: 정상·미제출·결시·인정점 |
| 감점사유 | 과목별 공통 템플릿, CSV/엑셀로 올림(`과목, 코드, 사유`) |
| 점수 파일 | `학교, 학년, 반, 번호, 이름(선택), 점수, 상태, 감점코드(; 구분), 메모` — 학교·학년·반·번호로 학생을 찾는다 |
| 공개 단위 | 평가 안에서 반별 스위치 + 전체 공개/비공개 |
| 학생 이름 | 결과 문서에 복사하지 않고 교사 화면에서 `students` 와 조인 |
| 이의신청 | 학생이 글로 보냄 → 교사는 "확인함" 표시만, 처리는 오프라인 |
| 수정 이력 | 이미 있던 결과를 바꾸면 이전 값·바뀐 내용을 `history` 에 남김(교사만 봄) |
| 홈 타일 | 관리자 → 앱 설정에서 반별로 `수행평가` 켜기(다른 앱과 같음) |

## 파일
- `ohweb/public/score.html` 교사 화면, `ohweb/public/score-core.js` 파일 읽기·학생 맞추기·이력 비교(순수 함수)
- `ohinfo/public/score.html` 학생 화면, `ohinfo/public/home.html` 타일
- `ohweb/public/admin-nav.js`·`admin.html` 메뉴와 앱 설정 목록
- 규칙 `ohweb-firestore.rules`, 테스트 `ohweb-rules-test/rules.test.mjs`(수행평가 블록)·`score-core.test.mjs`

## 데이터
```
score_templates/{id}      subject, items:[{code,label}]                      교사만
score_assessments/{id}    title, subject, term, maxScore,
                          classKeys:[...], publishedClasses:[...]            교사만
score_results/{평가ID}_{학생ID}
                          assessmentId, studentId, classKey,
                          title, subject, term, maxScore   ← 학생 화면용 복사본
                          score(null 가능), status, deductions:[{code,label}], memo,
                          published, publishedAt, createdAt, updatedAt,
                          dispute:{text, at, checked}                         학생: 본인·공개된 것 읽기, dispute 만 쓰기
score_results/{id}/history/{id}
                          at, before, after, summary, wasPublished            교사만
```
- 감점 문구는 저장할 때 결과 문서에 복사한다 → 템플릿을 나중에 고쳐도 이미 저장한 결과는 안 바뀐다.
- 학생 목록 조회는 `where studentId == 본인, published == true` 여야 규칙을 통과한다.
- `classKey` 는 `appSettings` 와 같은 정규화(`학교__g학년__c반`).

## 2단계 — 서명 (아직 안 함)
- 결과 화면 아래 서명란(canvas) + "확인했습니다". `ack:{signedAt, signature(png), scoreAtSign, deductionsAtSign}` 를 결과 문서에 추가.
- 규칙에 학생이 `ack` 만 쓸 수 있는 분기를 `scoreDisputeOnly` 처럼 추가.
- 공개 후 점수를 고치면 `ack` 를 지워 재서명을 받는다(교사 저장 시 함께 처리). 교사 화면에 서명 현황·인쇄.

## 추가 (2026-11-10) — 항목별 점수·비고·제출물
- 메뉴 이름은 **"시험 점수 확인"**(학생 홈 타일·학생 화면·관리자 메뉴).
- **평가 항목**: `score_assessments.criteria [{label,max}]`, 결과에 `items [{label,max,score,reason}]`(이름·배점 복사), 총점 = 항목 합.
  점수 파일에 `① 항목(배점)` / `① 감점 사유` 머리글이 있으면 그대로 읽는다 — 채점 시트 상세 탭을 CSV 로 받아 바로 올림. 항목이 없는 평가는 파일 머리글로 항목을 정한다.
- **학번**(10101) 열로 학생을 찾을 수 있다(평가 대상 반 학생 먼저).
- **비고**: 선생님만 — `score_notes/{평가ID}.notes{학생ID}`(결과 문서에 두면 학생이 읽을 수 있어서 분리).
- **제출물**: 선생님 드라이브에 그대로 둔다. 교사 화면 "제출물 연결"에 폴더 주소 → Apps Script `score-drive.gs`(list) 가 하위 폴더까지 훑고, 파일 이름의 학번으로 학생에 붙여 결과 문서 `files [{id,name,mimeType,size}]` 에 저장(선생님만 씀).
  학생은 `score-drive.gs`(file) 로 받는다 — 스크립트가 학생 토큰으로 결과 문서를 읽어(규칙: 본인·공개된 것만) `files` 에 있는 파일만 보낸다. 드라이브 공유 설정은 바꾸지 않는다.
- 보기: 내려받지 않고 팝업(`score-viewer.js`, 두 사이트에 같은 사본) — 그림 크게, 글 본문, `.sb3` 는 TurboWarp scaffolding 으로 바로 실행.

## 추가 (2026-11-10) — 시험 연계·세션 채점
- **시험에서 가져오기**(교사 화면): 시험 + 배정(여러 반 묶음) → 평가 하나. 문항 = 항목(Q1…), 사유는 학생에게 보여도 되는 말로(객관식 "오답", 코드 "테스트 3/5 통과", 직접 채점 피드백). 채점 중(needsManual) 학생은 빼고, 대상이 정해진 배정의 미응시 학생은 "미제출". A/B형 시험은 총점만. **다시 가져오기**는 바뀐 학생만(이력에 남음), 감점사유·메모·비고는 유지.
- **세션 채점**: `tools/exam-grading`(list → export → grades.csv 채우기 → apply 미리보기 → --write) + 스킬 `/exam-grading`. 반영은 관리자 채점 창 저장과 같은 형식, `gradedBy: 'claude-session'`.

## 추가 (2026-11-13) — 미제출 기본점수
- `score_assessments.baseScore`(선택, 0~만점). 있으면 **미제출** 학생은 점수를 따로 넣지 않아도 기본점수를 그대로 받는다(−1 같은 감점 없음). 결과 문서의 `score` 에 그 값이 들어간다(학생 화면은 그대로 보여 줌).
- 적용 지점: 평가 수정에서 기본점수를 바꿀 때(점수가 비었거나 예전 기본점수인 미제출 학생만, 이력에 남음), 표에서 상태를 미제출로 바꿀 때, 점수 파일(미제출·점수 빈칸), 시험에서 가져오기(가져올 때 기본점수 입력)·다시 가져오기. 점수를 직접 넣은 미제출 학생은 손대지 않는다. 규칙은 `score-core.js` 의 `applyBase`.

## 추가 (2026-11-29) — 제출물 출처(sources)·수행 수준
- 제출물은 **각 도구에 그대로** 둔다(옮기거나 지우지 않음). 평가 문서 `score_assessments.sources [...]` 가 가리키기만 한다. 평가 문서는 선생님만 읽으므로(규칙) 학생 화면에는 나가지 않는다 — `score_results` 복사본에도 넣지 않는다.
  - `{type:'work', lessonId, blockId, label}` → `work/{학생}_{차시}_{블록}`·`work_history`. 보기는 선생님 학생 작업 화면을 그 학생만 끼워서(`k/work.html?lesson=&block=&stu=&embed=1`) — 스크래치 실행, `.aia` 실행기, 코랩 링크, 저장 기록 그대로.
  - `{type:'form', formId, qs?, label}` → `student_form_responses`(formId·respondentId). 글·사진(드라이브 미리보기, 누르면 `score-viewer.js` 팝업)·파일. `qs` 는 보일 문항 번호(구역 뺀 0부터, 없으면 전부).
  - `{type:'ailab', asIds, label}` → 반별 `ai_assignments` 의 `ai_pairs`(학생이 든 모둠)·`ai_projects`: 주제·레이블별 사진 수·회차별 정확도·공개 웹앱.
  - 시험 연계 `source {type:'exam', examId, asIds}` 도 출처로 친다 → `exam_results` 문항별 답·점수.
- 교사 화면: 출처가 있는 평가는 학생 **이름을 누르면** 제출물 창(`score-sources.js`) — 출처마다 탭, ←/→ 로 앞·다음 학생.
- 평가 항목에 **수행 수준** `criteria[i].levels [{score, desc}]`(앱 과제는 확인 항목 `checks [...]` 도). 평가 수정 화면은 이름·배점만 고치고 이 칸은 그대로 둔다. 채점 화면에서 자동 확인으로 수준을 미리 고를 때 쓴다(PLATFORM-DESIGN §4.4).
- 운영 DB 등록은 `tools/exam-grading/firestore.mjs` 로(Claude 세션). 2026-2: 인공지능 일반 4 · 정보 4 · 앱 프로그래밍 3.
- **채점 화면(수행 수준 고르기 · 자동 확인)**: 수준이 있는 요소는 표 칸에 점수 단추(누르면 `items[i].score` = 수준 점수, `reason` = 수준 설명, 다시 누르면 비움). 저장은 기존 `saveResults`(이력 그대로), 공개는 건드리지 않는다.
  - 학생 이름 → 제출물 창 오른쪽에 **채점 칸**: 요소마다 자동 확인 결과(✓/✗/? 확인 필요)·수준 목록·사유, [제안대로 고르기]·[저장]. ←/→ 로 넘기면 그 학생으로 바뀐다.
  - [자동 확인](반 단위, 누를 때마다 새로 읽음)이 제출물을 세어 수준 하나를 **제안**(점선)만 한다. [빈 칸에 제안 넣기]는 점수가 빈 칸에만(상태가 미제출 등이면 건너뜀). 고르고 저장하는 건 선생님.
  - 규칙은 `ohweb/public/score-auto.js`(순수 함수, 테스트 `score-auto.test.mjs`). 결과 형식 `[{item, pass, note}]`(pass: true/false/null=확인 필요). 요소 이름·수준 설명으로 규칙을 고른다:
    앱 인벤터 `work.stats` — 이름에 "센서" → 센서 수(센서를 놓은 앱은 제출한 `.aia`(scratch_assets)를 열어 `.bky` 에서 **블록에서 쓰는 센서**만 셈. 놓기만 했으면 "놓기만" 수준. 못 열면 놓은 수로), "요소" → 컴포넌트 종류 수(배치 뺌) / AI 실험실 — "데이터 수집" → 레이블 수·레이블별 학습 사진 수(맨 위 수준 설명의 "레이블 N개", "M장"), 수준에 "정확도 …%" → 마지막 평가 pct / 스크래치 `scratch_projects.json` — "변수"·"연산"·"반복·조건"·"중첩"·"오브젝트·스프라이트" / `checks[]` 가 있는 요소는 선생님이 체크한 개수 → "N개 충족" 수준. 코랩·서술·시험은 자동 없음.
  - 수준 설명의 개수는 "N개 이상/이하/미만", "N개(충족)", "두 가지 이상" 을 읽는다. 맞는 수준이 없으면 제안 없음. 수준이 없는 요소(스크래치 1·2차 등)는 확인 결과만 보이고 점수는 직접 쓴다.
  - 체크 상태는 화면에서만(저장 안 함). AI 로 보내는 것 없음.
  - 스크래치 "중첩" 요소의 수준이 ⓐⓑ 식(도형펜슬)이면: ⓐ 함수(정의하기) 안의 반복, ⓑ 반복 안 돌기 블록 각도에 나누기 → 둘 다/하나/반복만/반복 없음.
- **AI 수준 제안(설문 글)**: [AI 제안] → 맥 워커(`tools/ai-grading/score-job.mjs`)가 이 반 학생의 출처 설문 글을 이름 없이 읽고 고른 요소마다 수준을 제안 → `score_ai/{평가}`(선생님만). 자동 확인 제안이 없는 요소에만 수준 제안으로 쓰고(점선, 확인 필요는 주황), 근거는 채점 칸에 "AI: …". 점수는 선생님이 골라 저장할 때만 바뀐다.
- **세특 초안**: kaká [도구] → 세특(`k/setuk.html`). 이 화면의 평가 결과·사유·비고·서술 답·설문 글을 근거로 맥 워커가 학생별 초안(`setuk`)을 쓴다. 자세히는 `tools/ai-grading/README.md`.


## 추가 (2026-11-30) — kaká 평가 계획과 잇기
- 과목 평가 계획(`assess_plans`, PLATFORM-DESIGN §8.27)의 영역마다 `scoreId` 로 이 화면의 평가 하나를 가리킨다. 채점·공개·이의신청·이력은 그대로 여기서.
- kaká [평가] 탭 [채점 시작]으로 만든 평가: 제목 = 영역 이름, `subject` = 과목 이름, `term` = `학년도-학기`, `maxScore` = 영역 만점, `baseScore` = 계획의 기본점수, `criteria` = 평가 요소(하위 요소는 "요소 · 하위 요소")와 수행 수준(`levels [{score, desc}]`) 그대로, `classKeys` = 과목의 반, `plan {courseId, areaId}`.
- 주소 `score.html#a=평가ID&c=반키` 는 그 반을 골라 연다.

## 추가 (2026-11-30) — kaká 채점 화면
- 같은 데이터를 쓰는 새 채점 화면 `ohweb/public/k/grade.html`(PLATFORM-DESIGN §8.31). 이 화면(score.html)은 그대로 두고, 파일 올리기·제출물 연결·이의신청·학기 성적은 계속 여기서.
- `score-sources.js`에 `renderSource(body, 출처, 학생)`(창 없이 그리기)를 더했고, 작업 화면·AI 실험실 주소를 모듈 위치 기준으로 바꿨다(/k/ 아래에서 열어도 맞게).

