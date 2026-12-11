// EBS AI교육 시범수업 "게임 리뷰로 배우는 텍스트 마이닝" 2차시 — 1학년 정보 과목에 테스트 차시 2개(닫힘)를 만든다.
//   node tools/kaka-migrate/ebs-textmining.mjs            만들 내용만 보여 줌
//   node tools/kaka-migrate/ebs-textmining.mjs --apply    운영 DB에 새 문서만 만듦(이미 있으면 실패 — 덮어쓰지 않음)
// openTo 는 비워 둔다(학생에게 안 보임). 공개는 선생님 화면 [공개]로.
import { commitRaw, commitUpdates, getDoc, toValue, DOCS_ROOT } from '../exam-grading/firestore.mjs';
import { fsEncode, fsDecode, textsOf, withTexts, needsTr, srcKey } from '../../ohinfo/public/kaka/render.js';
import { readFileSync } from 'node:fs';
// 번역(중·러·영)은 AI 번역 API 가 아니라 이 파일에 미리 써 둔 것을 그대로 넣는다(한국어 문장 → 언어별 번역).
const TRMAP = JSON.parse(readFileSync(new URL('./ebs-textmining-tr.json', import.meta.url), 'utf8'));
// 2단(cols)·접기(toggle) 안쪽 블록도 번역해야 한다(예전엔 맨 위 블록만 해서 안쪽이 한국어로 남았다)
const flat = bs => bs.flatMap(b => [b, ...flat((b.data?.cols || []).flat()), ...flat(b.data?.blocks || [])]);
const trOf = blocks => Object.fromEntries(['zh', 'ru', 'en'].map(lang => [lang, Object.fromEntries(flat(blocks).filter(needsTr).map(b => [b.id, { src: srcKey(b), data: withTexts(b, textsOf(b).map(t => TRMAP[t]?.[lang] ?? (String(t).trim() ? (console.log('번역 없음:', t), t) : t))) }]))]));

const APPLY = process.argv.includes('--apply');
// --only ebs-tm-2: 그 차시만 반영(블록 번호가 새로 생기므로, 학생 답이 있는 차시는 다시 넣지 않는다)
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
const COURSE = 'BWlWY7L3740zvSTOFYHB', UNIT = 'u-aimodel';
const ORANGE = 'https://org.ebssw.kr/?app';
let n = 0; const id = () => 'e' + Date.now().toString(36) + (n++).toString(36);
const H = (text, level = 2) => ({ id: id(), type: 'header', data: { text, level } });
const P = text => ({ id: id(), type: 'paragraph', data: { text } });
const L = (items, style = 'unordered') => ({ id: id(), type: 'list', data: { style, meta: {}, items: items.map(content => ({ content, meta: {}, items: [] })) } });
const C = (text, tone = '') => ({ id: id(), type: 'callout', data: { tone, text } });
const S = () => ({ id: id(), type: 'slide', data: {} });
const NOTE = text => ({ id: id(), type: 'note', data: { text } });
const T = (rows) => ({ id: id(), type: 'table', data: { withHeadings: true, content: rows } });
const BM = (url, title, desc = '', download = false) => ({ id: id(), type: 'bookmark', data: { url, title, desc, ...(download ? { download: true } : {}) } });
const FILE = f => `https://kakainfo.com/ebs/${encodeURIComponent(f)}`;
const TIMER = (minutes, label) => ({ id: id(), type: 'timer', data: { minutes, label } });
const SURVEY = (f, title, desc = '') => ({ id: id(), type: 'tool', data: { tool: 'survey', survey: f, title, desc, starter: '', starterId: '', starterName: '', boards: {}, labs: {}, questions: [] } }); // 수업 오른쪽 칸에 열리는 도구
const TOOL = (tool, title, desc = '') => ({ id: id(), type: 'tool', data: { tool, title, desc, starter: '', starterId: '', starterName: '', boards: {}, labs: {}, questions: [] } });
const IMG = (n, caption = '') => ({ id: id(), type: 'image', data: { url: `https://kakainfo.com/ebs/${n}.png`, caption } });
const COLS = (...cols) => ({ id: id(), type: 'columns', data: { cols } });
const BAR = (pill, title) => [H(pill, 3), H(title, 2)];            // 장 맨 위 = 단계 알약 + 제목(테마 ebs 가 위 막대로 뺌)
const CORE = t => C(`<b>핵심</b> ${t}`, 'tip');
// 실습 STEP 장: 왼쪽 3단계 번호 목록 + 오른쪽 화면 사진, 아래 핵심
const STEP = (n, title, steps, img, core, cap) => [S(), ...BAR(`STEP ${n}`, title), COLS([L(steps, 'ordered'), CORE(core)], [].concat(img).map((m, i) => IMG(m, i ? '' : cap)))];

const doc1 = [
  ...BAR('사전 설문', '수업 시작 전, 5분'), SURVEY('pre', '사전 설문', '답하고 나면 다음 장으로 넘어가요.'),
  NOTE('사전 설문 5분 → 끝나면 다음 장. 교실 서버가 약하니 도구 접속은 10명씩 순서로.'),
  S(), ...BAR('시작 전', '연구 참여 동의서'),
  TOOL('consent', '연구 참여 동의서', '학생과 보호자가 같이 서명해요. 보호자가 옆에 없으면 링크를 보내요.'),
  NOTE('동의서 3분: 학생 서명 → 보호자 서명(같은 화면 또는 링크). 참여 안 해도 수업은 같음. 현황·PDF는 [도구] → EBS 연구 참여 동의서.'),
  S(), ...BAR('수업 소개', '오늘, 무엇을 왜 배울까요?'),
  COLS([C('<b>무엇을 하나요</b> 게임 리뷰 200개를 컴퓨터로 분석해서, 사람들이 좋아하는 게임의 특징을 찾아요. 이렇게 글을 분석하는 것이 <b>텍스트 마이닝</b>이에요.', 'tip'), L(['<b>1차시</b> · 리뷰에서 특징 찾기', '<b>2차시</b> · 찾은 특징으로 게임 고르기'])], [C('<b>왜 하나요</b> 리뷰 200개를 사람이 다 읽으려면 한참 걸려요. 컴퓨터는 금방 읽고 <b>많이 나온 말</b>을 보여 줘요. 별점만 보지 말고, <b>근거</b>를 가지고 골라 봐요.', 'warn'), P('쇼핑몰 후기, 영화 평, 앱 리뷰도 이렇게 분석해요.')]),
  S(), ...BAR('문제 인식', '재미있는 게임을 고르는 방법은?'),
  COLS([L(['최근에 재미있게 했던 <b>게임</b>은? 어떤 점이 재미있었나요?', '순위나 평점만으로는 <b>알 수 없는 것</b>은 무엇일까요?']), C('<b>생각해 봅시다</b> 별점 4.9인데 해 보니 별로였던 적 있어?', 'warn')], [IMG('s02_1')]),
  S(), ...BAR('문제 인식', '오늘의 목표 정하기'),
  C('<b>오늘의 목표</b> 사람들이 좋아하는 게임의 특성 찾기', 'tip'),
  L(['리뷰 글을 분석하고', '게임 특성을 찾고', '게임 선택 가이드를 제안해요']), TIMER(8, '문제 인식'),
  S(), ...BAR('오늘의 실습', '한눈에 보기'),
  L(['<b>데이터 준비</b> · 리뷰 파일을 불러와서 준비해요 (STEP 1)', '<b>데이터 확인</b> · 속성을 확인해요 (STEP 2)', '<b>텍스트 전처리</b> · 분석하기 좋게 다듬어요 (STEP 3~5)', '<b>단어구름 분석</b> · 긍정·부정 리뷰를 비교해요 (STEP 6~8)']),
  S(), ...BAR('준비하기', '자료 받고 도구 열기'),
  BM(FILE('게임리뷰.csv'), '① 게임리뷰.csv 내려받기', '컴퓨터에 저장돼요. 다음 장에서 도구에 불러와요.', true),
  BM(ORANGE, '② AI교육 실습도구 열기', '새 창이 열려요. 이 화면은 작은 창으로 따라와요.'),
  C('도구는 <b>저장되지 않아요</b>. 끝나기 전에 꼭 캡처·기록!', 'warn'),
  S(), ...BAR('EBS AI 실습도구', '위젯, 이렇게 사용해요'),
  COLS([L(['<b>위젯 고르기</b> · 왼쪽 목록에서 분류([데이터], [텍스트 마이닝]…)를 열고 위젯을 <b>클릭</b>하면 캔버스에 놓여요', '<b>선으로 연결</b> · 위젯 오른쪽 끝(○)을 <b>끌어다</b> 다음 위젯에 놓기', '<b>더블클릭</b> · 위젯을 두 번 누르면 설정 창이 열려요'], 'ordered'), C('<b>먼저 놓을 위젯 4개</b> [데이터] → <b>파일</b>, <b>데이터 테이블</b> / [텍스트 마이닝] → <b>말뭉치</b>, <b>텍스트 전처리</b>. 클릭해서 놓고, 이 순서대로 선으로 이어요.', 'tip')], [IMG('t_flow', '선 위의 글자 = 넘어가는 데이터 종류')]),
  S(), ...BAR('실습 데이터', '게임리뷰.csv 살펴보기'),
  COLS([L(['<b>인스턴스 200개</b> · 표의 한 줄(행) = 리뷰 1개', '<b>리뷰 속성</b> · 오늘 분석할 주인공(글)', '나머지 3개 · 번호, 감성(긍정/부정), 라벨(1/0)']), CORE('긍정과 부정 리뷰는 각각 몇 개일까요?')], [IMG('s06_1')]),
  NOTE('게임리뷰.csv 는 학생 도구에서 불러오는 파일. 드라이브 링크가 필요하면 이 장에 링크 카드를 추가.'),
  ...STEP(1, '데이터 불러오기 (파일)', ['[데이터] 분류에서 <b>파일</b> 위젯을 클릭해 놓기', '파일 위젯을 <b>더블클릭</b> → 사진의 <b>폴더 모양 단추</b> 누르기', '<b>다운로드</b> 폴더에서 <b>게임리뷰.csv</b> 고르기', '역할: 감성·라벨·리뷰는 메타, 번호는 건너뛰기'], ['t_file', 's08_1'], '폴더 단추를 눌러 내려받은 게임리뷰.csv를 불러와요.'),
  ...STEP(2, '데이터 살펴보기 (데이터 테이블)', ['[데이터] 분류에서 <b>데이터 테이블</b> 위젯을 클릭해 놓기', '파일 위젯과 선으로 연결', '데이터 테이블을 <b>더블클릭</b>해야 CSV 내용이 표로 보여요'], 's09_2', '한 줄(행) = 리뷰 1개. 리뷰 200개, 속성 4개!'),
  S(), ...BAR('자료 발견', '데이터 살펴보기와 리뷰 읽기'),
  COLS([C('<b>① 표 보고 적기</b> 데이터 테이블 창을 보고 적어요. 열(세로 칸)은 몇 개? 열 이름은? 리뷰 글이 들어 있는 열은? 리뷰는 모두 몇 개?')], [C('<b>② 리뷰 읽고 적기</b> 리뷰 3개를 골라 읽어요. 리뷰 <b>번호</b>와 함께 좋은 점, 아쉬운 점을 한 줄씩 적어요. 예) 3번 · 좋은 점: 그림이 예뻐요 / 아쉬운 점: 로딩이 길어요')]),
  TOOL('write', '데이터 확인과 리뷰 세 편', '① 열 개수, 열 이름, 글이 있는 열, 리뷰 수 ② 리뷰 3개: 번호, 좋은 점, 아쉬운 점.'), TIMER(10, '자료 발견'),
  ...STEP(3, '리뷰 글을 분석 대상으로 지정', ['[텍스트 마이닝] 분류에서 <b>말뭉치</b> 위젯을 클릭해 놓고, 데이터 테이블과 연결', '말뭉치를 더블클릭', '리뷰가 분석할 텍스트, 언어가 한국어인지 확인'], 's11_2', '창 아래 숫자 200 → 200 확인!'),
  ...STEP(4, '텍스트 전처리', ['[텍스트 마이닝] 분류에서 <b>텍스트 전처리</b> 위젯을 클릭해 놓고, 말뭉치와 연결', '더블클릭 → <b>① 토큰화</b>에서 <b>② 단어와 문장 부호 단위</b> 고르기', '<b>① 필터링</b>에서 <b>② 정규식</b> 체크 (특수기호가 지워져요)'], ['t_token', 't_filter'], '토큰화와 필터링, 두 곳을 모두 설정해요.'),
  ...STEP(5, '전처리 결과 확인 (말뭉치 보기)', ['[말뭉치 보기] 추가', '텍스트 전처리 위젯과 연결', '더블클릭해서 처리 전·후 글 비교'], 's13_1', '불필요한 표현이 사라지고 단어 단위로 나뉘었는지 확인!'),
  S(), ...BAR('문제 발견', '전처리 결과 비교하기'),
  C('<b>말뭉치</b> 분석하려고 모은 글의 집합 · <b>전처리</b> 글을 분석하기 좋게 정리하는 일', 'tip'),
  L(['리뷰 원문 2편을 찾아 적기', '전처리 후 단어로 나뉜 모습 적기']),
  TOOL('write', '전처리 결과 비교', '리뷰 2편의 원문(일부)과 전처리 후 단어.'),
  ...STEP(6, '긍정·부정 리뷰 추출 (행 선택)', ['[변환] 분류에서 <b>행 선택</b>을 클릭해 놓고, 텍스트 전처리와 연결', '<b>① 행 선택</b>: 감성 – 같음 – <b>긍정</b>', '행 선택을 하나 더 놓고 <b>② 행 선택 (1)</b>: 감성 – 같음 – <b>부정</b>'], 't_rows', '창 아래 숫자 200 → 100. 긍정 100개, 부정 100개!'),
  ...STEP(7, '리뷰별 단어구름 (워드클라우드)', ['[텍스트 마이닝] 분류에서 <b>워드 클라우드</b>를 클릭해 놓기(2개)', '행 선택 위젯과 각각 연결', '더블클릭해서 긍정/부정 단어 비교'], 's16_2', '큰 단어만 보지 말고 의미 있는 주변 단어도 찾아봐요!'),
  S(), ...BAR('문제 발견', '긍정·부정 리뷰 비교하기'),
  COLS([C('<b>긍정 리뷰</b> 리뷰 수 · 특징 단어 1~2개 · 원문 일부', 'green')], [C('<b>부정 리뷰</b> 리뷰 수 · 특징 단어 1~2개 · 원문 일부', 'red')]),
  TOOL('write', '긍정·부정 특징 단어', '긍정·부정 각각: 리뷰 수, 특징 단어 1~2개, 그 단어가 나온 리뷰 번호·원문 일부. 워드클라우드는 캡처해 활동지에 붙여요.'), TIMER(12, '긍정·부정 비교'),
  ...STEP(8, '단어구름에서 원문 확인하기', ['[말뭉치 보기] 추가', '워드클라우드 위젯과 각각 연결', '단어 클릭 → 리뷰 원문 확인'], 's18_2', '단어를 클릭하면 그 단어가 쓰인 리뷰 원문을 볼 수 있어요!'),
  S(), ...BAR('완성된 분석 흐름', '선이 세 갈래로 나뉘어요'),
  COLS([L(['<b>위 갈래</b> · 처리 전·후 글 비교', '<b>가운데 갈래</b> · 긍정 리뷰 → 단어구름', '<b>아래 갈래</b> · 부정 리뷰 → 단어구름']), C('<b>다음 시간</b> 찾은 특성을 질문으로 바꿔 체크리스트를 만들어요.', 'tip')], [IMG('s19_1')])];

const doc2 = [
  ...BAR('시작 전', '연구 참여 동의서'),
  TOOL('consent', '연구 참여 동의서', '학생과 보호자가 같이 서명해요. 보호자가 옆에 없으면 링크를 보내요.'),
  NOTE('동의서 3분: 학생 서명 → 보호자 서명(같은 화면 또는 링크). 참여 안 해도 수업은 같음. 현황·PDF는 [도구] → EBS 연구 참여 동의서.'),
  S(),   ...BAR('오늘의 미션', '어제 찾은 것을 쓸모 있게!'),
  C('<b>미션</b> 어제 찾은 특성으로 친구가 신작 게임을 사기 전에 쓰는 <b>체크리스트</b>를 만들어요.', 'tip'),
  L(['완성본 불러오고 <b>불용어</b>로 재분석 (10분)', '리뷰에서 근거 찾아 <b>질문</b> 만들기 → 3개 고르기 (16분)', '그 질문으로 게임 고르기 <b>체크리스트</b> 만들기·발표 (10분)', '사후 설문 (9분)'], 'ordered'),
  S(), ...BAR('문제 발견', '왜 불용어를 걷어낼까?'),
  NOTE('1차시 대표 워드 클라우드 캡처(학급)를 이 장에 그림 블록으로 넣을 것.'),
  COLS([P('어제 단어구름에서 크게 보인 건 <b>"너무", "진짜"</b> 같은 말이었어요.'), C('<b>불용어</b> 어느 리뷰에나 나오는 말이라 게임의 특징을 알려 주지 않는 단어예요. 걷어내면 진짜 특징이 크게 보여요.', 'tip'), C('걷어내면 어떤 단어가 보일까?', 'warn')], [IMG('s16_2', '어제 단어구름')]),
  S(), ...BAR('준비하기', '파일 3개 받고 도구 열기'),
  COLS([BM(FILE('게임리뷰분석.ows'), '① 완성본 게임리뷰분석.ows', '어제 만든 STEP 1~8 흐름이 다 들어 있어요.', true), BM(FILE('게임리뷰.csv'), '② 게임리뷰.csv', '완성본에는 데이터가 없어서 다시 골라요.', true)],
    [BM(FILE('불용어사전.txt'), '③ 불용어사전.txt', '걷어낼 단어 목록이에요.', true), BM(ORANGE, '④ AI교육 실습도구 열기', '새 창이 열려요. 이 화면은 작은 창으로 따라와요.')]),
  C('세 파일은 모두 <b>다운로드</b> 폴더에 저장돼요. 순서: <b>완성본 → csv → 불용어</b>', 'tip'),
  S(), ...BAR('재분석 ①', '완성본 불러오고 데이터 넣기'),
  COLS([L(['왼쪽 <b>파일</b> → <b>워크플로우 불러오기</b> → 게임리뷰분석.ows', '<b>파일</b> 위젯 더블클릭 → 폴더 단추 → <b>게임리뷰.csv</b> (어제와 같아요)', '어제 흐름이 그대로 다시 돌아가요'], 'ordered'), CORE('완성본에는 csv가 안 들어 있어요. 꼭 다시 골라요.')], [IMG('t2_open', '파일 → 워크플로우 불러오기'), IMG('t_file')]),
  S(), ...BAR('재분석 ②', '불용어 걷어내기'),
  COLS([L(['<b>텍스트 전처리</b> 위젯 더블클릭', '필터링에서 <b>불용어</b> 체크 (사진 1)', '폴더 단추(사진 2) → <b>불용어사전.txt</b>', '<b>워드 클라우드</b> 2개를 다시 열어 어제와 비교'], 'ordered'), CORE('불용어를 걷어내면 단어구름이 바로 바뀌어요.')], [IMG('t2_stop', '필터링 → 불용어 → 폴더 단추')]),
  S(), ...BAR('문제 발견', '불용어를 걷어낸 뒤 달라진 것'),
  TOOL('write', '불용어를 걷어낸 뒤 달라진 것', '새로 크게 보이는 단어 2개와 이유.'), TIMER(10, '재분석'),
  S(), ...BAR('아이디어 발견', '리뷰에서 근거 찾아 질문 만들기'),
  // 한 장에 다 넣으면 글자가 작아져서 두 단: 왼쪽 할 일·예, 오른쪽 체크리스트로 이어짐·규칙
  COLS([L(['단어구름에서 크게 보인 단어가 들어간 <b>리뷰</b>를 읽어요', '그 리뷰가 <b>근거</b>예요 (리뷰 번호나 문장)', '근거로 <b>게임이 좋은지 판단하는 질문</b>을 만들어요'], 'ordered'), C('<b>예</b> 리뷰 "후반으로 갈수록 지루해지는 느낌" → 질문 <b>"엔딩까지 즐겁게 이어지는 게임인가?"</b>', 'tip')], [C('이 질문들이 모여 다음 시간에 쓸 <b>게임 고르기 체크리스트</b>가 돼요.', 'blue'), L(['많이 쓰기가 먼저, <b>판단은 나중에</b>', '남의 아이디어에 덧붙이기 환영', '모둠이 5개 이상 쓰기'])]),
  TOOL('write', '우리 모둠 질문 아이디어', '질문 5개 이상, 질문마다 근거 리뷰'), TIMER(8, '아이디어'),
  S(), ...BAR('해결안 발견', '체크리스트에 넣을 질문 3개 고르기'),
  COLS([C('<b>근거가 있는가</b> 리뷰 번호나 원문으로 말할 수 있나?', 'blue')], [C('<b>도움이 되는가</b> 이 질문으로 게임을 고를 수 있나?', 'green')]),
  TOOL('write', '고른 질문 3개와 근거', '질문마다 근거가 된 리뷰 번호.'), TIMER(8, '해결안'),
  S(), ...BAR('수용안 발견', '게임 선택 체크리스트 만들기'),
  C('<b>체크리스트</b> 친구가 새 게임을 사기 전에 질문마다 □에 체크하며 확인하는 목록이에요.', 'tip'),
  COLS([L(['□ 엔딩까지 즐겁게 이어지는가? (근거: 지루, 후반)', '□ (2) 질문 · 근거 단어', '□ (3) 질문 · 근거 단어'])], [C('<b>다 만들고 스스로 확인</b> ① 기준이 분명해요 ② 다른 사람도 체크할 수 있어요 ③ 리뷰 데이터로 확인한 것만 써요', 'green')]),
  TOOL('write', '우리 모둠 게임 고르기 체크리스트', '질문 3개 + 근거가 된 단어'), TIMER(10, '수용안'),
  S(), ...BAR('수용안 발견', '발표하고 되돌아보기'),
  COLS([C('<b>새롭게 알게 된 것</b> 이번 분석에서 배운 점', 'green')], [C('<b>이 데이터로 말할 수 없는 것</b> 분석의 한계 (200개 리뷰, 긍정·부정 라벨만으로는?)', 'warn')]),
  S(), ...BAR('오늘 배운 것', '정리'),
  L(['게임 리뷰 데이터를 불러오고 표로 확인했어요', '리뷰 글을 전처리해서 단어로 나눴어요', '긍정·부정 리뷰를 나눠 단어구름으로 비교했어요', '찾은 특성을 질문으로 바꿔 체크리스트를 만들었어요']),
  S(), ...BAR('사후 설문', '마무리 설문 2건'),
  SURVEY('post', '사후 설문', ''), SURVEY('use', '학생 사용성 설문', '')];

const lessons = [
  { id: 'ebs-tm-1', order: 4, name: '게임 리뷰로 배우는 텍스트 마이닝 ①: 리뷰에서 특성 찾기', i18n: { zh: '用游戏评论学文本挖掘①：从评论中找特点', ru: 'Текстовый майнинг на отзывах об играх ①: ищем особенности', en: 'Text Mining with Game Reviews ①: Finding Features' }, blocks: doc1 },
  { id: 'ebs-tm-2', order: 5, name: '게임 리뷰로 배우는 텍스트 마이닝 ②: 찾은 것을 쓸모 있게 바꾸기', i18n: { zh: '用游戏评论学文本挖掘②：让发现派上用场', ru: 'Текстовый майнинг на отзывах об играх ②: применяем найденное', en: 'Text Mining with Game Reviews ②: Putting Findings to Use' }, blocks: doc2 }];
const now = new Date().toISOString();
const dump = process.argv.indexOf('--dump');
if (dump > 0) { (await import('node:fs')).writeFileSync(process.argv[dump + 1], JSON.stringify(lessons.map(l => ({ id: l.id, blocks: l.blocks })))); process.exit(0); }
// 이미 만들어진 두 차시 문서는 blocks·theme 만 갈아 끼운다(없으면 새로 만든다)
const upd = [], writes = [];
for (const l of lessons) {
  if (ONLY && l.id !== ONLY) continue;
  console.log(l.id, l.name, l.blocks.length + '블록');
  const exists = APPLY && await getDoc(`docs/${l.id}`).catch(() => null);
  // 이미 있는 문서면 도구 칸(글쓰기 등)의 id 를 그대로 둔다 — 학생 답(work/{학생}_{차시}_{블록})과 열려 있는 학생 화면이 그 id 로 저장하기 때문(2026-12-10 수업 중 저장 실패)
  if (exists) {
    const old = new Map(); (fsDecode(exists.blocks) || []).forEach(b => { if (b.type === 'tool') old.set(`${b.data?.tool}|${b.data?.title}`, b.id); });
    let kept = 0; for (const b of l.blocks) { const k = `${b.data?.tool}|${b.data?.title}`; if (b.type === 'tool' && old.has(k)) { b.id = old.get(k); kept++; } }
    console.log(`  도구 칸 id 유지 ${kept}개`);
  }
  if (exists) upd.push({ path: `course_lessons/${l.id}`, data: { i18n: l.i18n, updatedAt: now } });
  if (exists) upd.push({ path: `docs/${l.id}`, data: { blocks: fsEncode(l.blocks), tr: fsEncode(trOf(l.blocks)), theme: 'ebs', rev: 'mig' + Date.now().toString(36), updatedAt: now } });
  else {
    writes.push({ update: { name: `${DOCS_ROOT}/docs/${l.id}`, fields: Object.fromEntries(Object.entries({ kind: 'lesson', courseId: COURSE, lessonId: l.id, blocks: fsEncode(l.blocks), theme: 'ebs', tr: fsEncode(trOf(l.blocks)), createdAt: now, updatedAt: now }).map(([k, v]) => [k, toValue(v)])) }, currentDocument: { exists: false } });
    writes.push({ update: { name: `${DOCS_ROOT}/course_lessons/${l.id}`, fields: Object.fromEntries(Object.entries({ courseId: COURSE, unitId: UNIT, order: l.order, name: l.name, i18n: l.i18n, docId: l.id, openTo: [], standards: ['9정04-04'], createdAt: now, updatedAt: now }).map(([k, v]) => [k, toValue(v)])) }, currentDocument: { exists: false } });
  }
}
if (APPLY) { if (upd.length) await commitUpdates(upd); if (writes.length) await commitRaw(writes); console.log(`운영 DB 반영: 갱신 ${upd.length}, 새로 ${writes.length / 2}`); } else console.log('--apply 로 쓰기');
