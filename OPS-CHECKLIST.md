# 운영 점검·할 일 체크리스트 (2026-12-12 새로 씀)

> 예전(2026-09) 체크리스트는 보안 규칙을 콘솔에 손으로 붙여넣던 때 기준이라 지금과 맞지 않아 지웠다(기록은 git 이력).
> 지금 방식: **브랜치 → PR → 병합 → 자동 배포**, 규칙은 **스크립트로 올림**. 아래는 "무엇을 어떻게 확인하나" 한 장.

## 1. 평소 작업 흐름 (Claude가 하는 것)
- 깨끗한 작업 폴더: `tools/dev/wt.sh <브랜치>` → 일 → `tools/dev/ship.sh`(커밋·PR·병합) → `tools/dev/wait-deploy.sh`(배포 기다림).
- 배포 뒤 **라이브 확인**: 바꾼 파일이 `https://kakainfo.com/…`·`https://admin.kakainfo.com/…`에서 200이고 새 버전(`?v=`)인지. Cloudflare Pages는 `.html`을 308으로 보내니 확장자 없는 주소로 `-L`.
- 규칙(`ohweb-firestore.rules`·`teacher-firestore.rules`)은 **테스트 통과 → 운영 규칙과 diff → `tools/dev/deploy-rules.sh`**(교사 프로젝트는 `--teachers`). 콘솔에 붙여넣지 않는다.
- ~/code/Ohweb 에는 사용자의 미커밋 작업이 있을 수 있다 — `commit -a` 금지, 내 파일만 stage.

## 2. 테스트 (바뀐 것만, 배포 전 전체 한 번)
- 전체: `cd ohweb-rules-test && bash kaka-all.sh`. 하나씩: `npm run test:<이름>` (`ohdlet`·`admin`·`exam`·`kaka-ailab`·`kaka-tools` 등).
- **알려진 실패 2건**(main에서도 실패, 기존 문제): `kaka-move`의 "도구: 머리글 [도구]…", "학생 kaká 메뉴의 설문지 → /k/forms.html". 이 둘 말고 ❌가 나오면 내 변경 탓.
- 새 워크트리에서는 먼저 `node build-fbcdn.mjs`. 에뮬레이터 포트(8181·9099)는 한 번에 한 세션만.
- 화면 전수 점검: `ohweb-rules-test/kaka-audit.mjs`(운영 복사본 에뮬레이터에 붙임, 운영은 읽기만, 약 30분). **2026-12-12 마지막 결과(553쪽)**: 이모지 19(전부 `↗` 화살표 — 이모지 아님, 점검 오탐)·파랑 21(옛 `home.html` 한 곳)·전체 폭 상자 0·작은 단추 2쪽(`k/grades`·`k/scratch`)·가로 넘침 8(`/ebs/` 게임리뷰 한 곳)·오류 11(테스트 환경: 에뮬레이터 403·막힌 프레임 localStorage). 갈무리 전(556쪽)은 이모지 83·파랑 42·상자 12·작은 단추 121.

## 3. 시험·수업 날 전에 (사람 + 자동)
- [ ] 자동: `test:exam`(1·2단계 규칙 136개) 통과.
- [ ] 사람 한 번: 테스트 학생(반마다 30번 깍두기)으로 **시험 목록 → 입장 → 새로고침해도 답 남음 → 탭 이탈 경고 → 제출 → 선생님 결과에 보임 → 같은 시험 재제출 막힘**.
- [ ] 입장 코드·시간(`lockStart`~`lockEnd`)·배정 상태 ON 확인. 교실 PC로 실제 시험은 §3.9 계획대로 한 번.

## 4. 데이터·백업
- 운영 DB 전체 백업(2026-12-12): 내 구글 드라이브 `ohweb-backup-20261212.zip`(루트, 비공개). 하위 컬렉션 포함, `note_secrets`·`notion_secrets` 제외. **세특은 이 백업 데이터만 있으면 언제든 쓸 수 있다.**
- 새 백업이 필요하면 같은 방식(운영 읽기 전용 덤프 → zip → 드라이브)으로. 운영 DB에 시험용 데이터를 새로 만들지 않는다(필요하면 먼저 물어봄).

## 5. 사람만 할 수 있는 것 (열려 있음)
- 교사 토큰 길은 2026-12-13에 운영 서버로 끝까지 확인했다(§9, 시험 3). 다시 확인하려면 임시 `teachers` 문서를 쓰고 같은 날 바로 지우는 방식으로.
- [ ] **임시 서명 권한 회수** — 교사 토큰 시험 때 내 계정에 잠깐 준 권한. 터미널에서:
  `gcloud iam service-accounts remove-iam-policy-binding firebase-adminsdk-fbsvc@ohweb-93062.iam.gserviceaccount.com --member=user:<내 구글 계정> --role=roles/iam.serviceAccountTokenCreator --project ohweb-93062`
  (`iamcredentials` API는 켜 둔 채로 — 교사 토큰 발급에 필요.)
- [ ] 시험용 프로젝트 `kaka-teacher-spike-1212`(빈 Firebase)를 지울지 정하기. 지금은 둠.
- [ ] 다른 교사를 처음 붙일 때: 그 교사의 빈 Firebase 프로젝트 + 서비스 계정에 "서비스 계정 토큰 생성자" 부여 + 교사별 Apps Script 복사·배포(§9.2). 로그인이 필요한 부분은 사용자만.

## 6. 비용·사용량 지킴이
- 구글 번역 API는 **꺼 둠**(2026-12-02, 11월 ₩13,914). 번역이 403이면 이것부터 의심.
- Firestore 읽기량·예산 알림은 Firebase 콘솔 → 사용량 및 결제에서 가끔 확인.
- 접속자 부담(§10 7단계): 학생 화면 스크립트는 가볍다(시험 37KB·게시판 40KB·AI 실험실 116KB 압축). 게시판 엑셀 라이브러리(800KB)는 단추 누를 때만 받게 고침. 정적 파일 캐시는 `?v=` 없는 공용 파일이 많아 `no-cache` 유지(304 재확인이라 데이터량은 작음).
- Cloudflare JS 캐시 4시간 문제는 2026-11-28에 고침(브라우저 캐시 TTL → 헤더 따름). 옛 JS가 다시 보이면 이 설정부터.

## 7. 구조 규칙(깨지지 않게)
- 한 파일 1000줄 넘기지 않기(Ohweb 플랫폼 파일은 현재 0개; 다른 앱 `ohlog`·`ohsettle`은 별개). 고친 화면은 DOM id·`window` 노출(onclick)·데이터 모양을 그대로.
- kaká 디자인은 §7.2(이모지·파랑·전체 폭 테두리 상자 금지, 아이콘 우선).
- 파일 나누기로 모듈이 늘면 `?v=` 버전을 같이 올리고 `ohinfo/tools/vibe/build.py`가 새 파일을 복사하는지 본다.
