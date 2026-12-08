// EBS AI교육 시범수업 "게임 리뷰로 배우는 텍스트 마이닝" 2차시 — 1학년 정보 과목에 테스트 차시 2개(닫힘)를 만든다.
//   node tools/kaka-migrate/ebs-textmining.mjs            만들 내용만 보여 줌
//   node tools/kaka-migrate/ebs-textmining.mjs --apply    운영 DB에 새 문서만 만듦(이미 있으면 실패 — 덮어쓰지 않음)
// openTo 는 비워 둔다(학생에게 안 보임). 공개는 선생님 화면 [공개]로.
import { commitRaw, toValue, DOCS_ROOT } from '../exam-grading/firestore.mjs';
import { fsEncode } from '../../ohinfo/public/kaka/render.js';

const APPLY = process.argv.includes('--apply');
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
const BM = (url, title, desc = '') => ({ id: id(), type: 'bookmark', data: { url, title, desc } });
const TIMER = (minutes, label) => ({ id: id(), type: 'timer', data: { minutes, label } });
const TOOL = (tool, title, desc = '') => ({ id: id(), type: 'tool', data: { tool, title, desc, starter: '', starterId: '', starterName: '', boards: {}, labs: {}, questions: [] } });
const STEPS = [['단계', '위젯(화면 이름)', '하는 일'],
  ['1', '파일', '게임리뷰.csv 불러오기'], ['2', '데이터 테이블', '리뷰 200개 · 열 4개 확인'],
  ['3', '말뭉치 (Corpus)', '"리뷰" 열을 글 자료로 지정(한국어)'], ['4', '텍스트 전처리', '단어로 나누기(토큰화), 불용어 걷어내기'],
  ['5', '행 선택 ×2', '감성이 긍정인 행 / 부정인 행 나누기'], ['6', '워드 클라우드 ×2', '긍정·부정 단어 그림 그리기'], ['7', '말뭉치 보기', '큰 단어가 든 리뷰 원문 읽기']];

const doc1 = [
  H('게임 리뷰로 배우는 텍스트 마이닝 ①'), C('<b>오늘의 물음</b> — 사람들은 게임의 어떤 점을 좋아하고 싫어할까?', 'tip'),
  T([['시간', '할 일'], ['0~5분', '사전 설문'], ['5~13분', '문제 상황: 별점만 믿어도 될까?'], ['13~23분', '도구 열고 자료 불러오기'], ['23~45분', '리뷰에서 긍정·부정 특성 찾기']]),
  BM('https://forms.gle/ZuuajcRd4aAbEQxx8', '사전 설문 (5분)', '수업 시작 전에 먼저 답해 주세요.'),
  NOTE('사전 설문 5분 → 끝나면 다음 장. 교실 서버가 약하니 도구 접속은 10명씩 순서로.'),
  S(),
  H('별점 4.9인데 해 보니 별로였던 적 있어?'), L(['게임을 고르다 평점은 높은데 후기가 갈렸던 경험', '배달 앱 별점과 후기, 영화 평점, 유튜브·쇼핑 후기']),
  T([['번호', '게임 리뷰(진짜 리뷰예요)'], ['3', '한글화를 생각한다면 안사는걸 추천함…'], ['2', '자꾸 팅겨서 게임을 못할정도'], ['7', '후반으로 갈수록 너무 지루해지는 느낌…'], ['5', '볼륨이 다소 짧은게 흠이지만 퍼즐류를 좋아한다면 추천.']]),
  NOTE('"이런 후기 본 적 있다" 반응 받기. 리뷰 문구는 게임리뷰.csv 에서 확인해 맞출 것.'),
  S(),
  H('30초 챌린지'), C('리뷰 10개를 읽고 <b>가장 많이 나온 불만</b>을 찾아보세요. (30초)', 'warn'),
  L(['어렵죠? 200개라면? 2,000개라면?', '사람 대신 컴퓨터가 글을 읽고 세어 주는 방법이 <b>텍스트 마이닝</b>이에요']),
  C('<b>오늘의 물음</b> — 사람들은 게임의 어떤 점을 좋아하고 싫어할까?', 'tip'), TIMER(8, '문제 상황'),
  S(),
  H('도구 열기'), BM(ORANGE, 'AI교육 실습도구 열기 (새 창)', '이 창은 닫지 말고 오가며 보세요. 접속이 느리면 잠시 기다려요.'),
  L(['왼쪽에서 <b>위젯 찾기</b>', '캔버스로 <b>끌어오기</b>', '위젯끼리 <b>선 잇기</b>', '<b>더블클릭</b>해서 열기'], 'ordered'),
  C('도구는 <b>저장되지 않아요</b>. 다음 시간에 같은 파일을 다시 불러와요. 끝나기 전에 꼭 캡처·기록하기!', 'warn'),
  S(),
  H('자료 발견 — 리뷰 200개 불러오기'), NOTE('게임리뷰.csv 를 드라이브에 올리고 아래 링크 카드(주소)를 채울 것. 39KB.'),
  L(['위젯 <b>파일</b> → <b>데이터 테이블</b>', '리뷰 몇 개? 열은 몇 개? (번호, 리뷰, 감성, 라벨)', '긍정과 부정은 각각 몇 개일까?']), TIMER(10, '자료 발견'),
  S(),
  H('문제 발견 — 위젯 순서 (STEP 3~7)'), T(STEPS),
  L(['큰 단어 = 자주 나온 단어', '큰 단어를 눌러 <b>원문</b>에서 어떻게 쓰였는지 확인해요', '"너무", "진짜" 같은 말은 특성일까요?']), TIMER(22, '긍정·부정 특성 찾기'),
  S(),
  H('기록하기 — 활동지 ⑤'), TOOL('write', '긍정·부정 특징 단어', '긍정 특징 단어 2개, 부정 특징 단어 2개와 그 단어가 나온 <b>리뷰 번호</b>·원문 일부를 써요. 워드 클라우드 화면은 캡처해서 활동지에 붙여요.'),
  C('다음 시간: 오늘 찾은 것으로 <b>친구가 신작 게임을 사기 전에 쓰는 체크리스트</b>를 만들어요.', 'tip')];

const doc2 = [
  H('게임 리뷰로 배우는 텍스트 마이닝 ②'), C('<b>오늘의 미션</b> — 어제 찾은 것을 친구가 신작 게임을 사기 전에 쓰게 해 보자.', 'tip'),
  T([['시간', '단계', '할 일'], ['0~10분', '문제 발견(이어서)', '도구 다시 열고 불용어로 재분석'], ['10~18분', '아이디어 발견', '게임 고르기 전 확인할 질문 만들기'], ['18~26분', '해결안 발견', '질문 3개 고르기'], ['26~36분', '수용안 발견', '체크리스트 완성·발표'], ['36~45분', '사후 설문', '설문 2건']]),
  S(),
  H('어제 결과 다시 보기'), NOTE('1차시 대표 워드 클라우드 캡처(학급)를 이 장에 그림 블록으로 넣을 것.'),
  P('어제 큰 단어는 <b>"너무", "진짜"</b> 같은 말이었어요. 걷어내면 무엇이 보일까?'),
  S(),
  H('재분석 — 불용어 걷어내기'), BM(ORANGE, 'AI교육 실습도구 열기 (새 창)', '파일을 다시 불러오는 것부터 시작해요.'),
  T(STEPS), L(['<b>불용어사전.txt</b>를 텍스트 전처리에서 불러오기', '워드 클라우드 다시 보기 — 어제와 무엇이 달라졌나?']),
  TOOL('write', '불용어를 걷어낸 뒤 달라진 것', '새로 크게 보이는 단어 2개와 이유를 써요.'), TIMER(10, '재분석'),
  S(),
  H('아이디어 발견 — 질문 만들기'), C('찾은 특성을 <b>"게임 고르기 전 확인할 질문"</b>으로 바꿔요. 예: "후반으로 갈수록 지루해지는 느낌" → <b>"엔딩까지 즐겁게 이어지는 게임인가?"</b>', 'tip'),
  L(['많이 쓰기가 먼저, <b>판단은 나중에</b>(판단 유보)', '남의 아이디어에 덧붙이기 환영', '모둠이 5개 이상 포스트잇에 쓰기']),
  TOOL('write', '우리 모둠 질문 아이디어', '질문 5개 이상'), TIMER(8, '아이디어'),
  S(),
  H('해결안 발견 — 질문 3개 고르기'), T([['기준', '묻기'], ['근거가 있는가', '리뷰 번호나 원문으로 말할 수 있나?'], ['고를 때 도움이 되는가', '이 질문으로 게임을 고를 수 있나?']]),
  TOOL('write', '고른 질문 3개와 근거', '질문마다 근거가 된 리뷰 번호를 써요.'), TIMER(8, '해결안'),
  S(),
  H('수용안 발견 — 체크리스트 완성'), L(['고른 질문 3개로 체크리스트를 완성해요', '모둠 대표가 발표해요 (3~4팀)', '<b>한계도 하나 써요</b> — 200개 리뷰, 긍정·부정 라벨만으로 알 수 있는 것과 없는 것']),
  TOOL('write', '우리 모둠 게임 고르기 체크리스트', '질문 3개 + 이 분석의 한계 한 가지'), TIMER(10, '수용안'),
  S(),
  H('사후 설문'), BM('https://forms.gle/WFkWFb8w5ZZfPHH26', '학생 사후 설문', ''), BM('https://forms.gle/19uJis4X3ttaS6na8', '학생 사용성 설문', '')];

const lessons = [
  { id: 'ebs-tm-1', order: 4, name: '게임 리뷰로 배우는 텍스트 마이닝 ①: 리뷰에서 특성 찾기', blocks: doc1 },
  { id: 'ebs-tm-2', order: 5, name: '게임 리뷰로 배우는 텍스트 마이닝 ②: 찾은 것을 쓸모 있게 바꾸기', blocks: doc2 }];
const now = new Date().toISOString();
const writes = [];
for (const l of lessons) {
  console.log(l.id, l.name, l.blocks.length + '블록');
  writes.push({ update: { name: `${DOCS_ROOT}/docs/${l.id}`, fields: Object.fromEntries(Object.entries({ kind: 'lesson', courseId: COURSE, lessonId: l.id, blocks: fsEncode(l.blocks), tr: {}, createdAt: now, updatedAt: now }).map(([k, v]) => [k, toValue(v)])) }, currentDocument: { exists: false } });
  writes.push({ update: { name: `${DOCS_ROOT}/course_lessons/${l.id}`, fields: Object.fromEntries(Object.entries({ courseId: COURSE, unitId: UNIT, order: l.order, name: l.name, docId: l.id, openTo: [], standards: ['9정04-04'], createdAt: now, updatedAt: now }).map(([k, v]) => [k, toValue(v)])) }, currentDocument: { exists: false } });
}
if (APPLY) { await commitRaw(writes); console.log('운영 DB에 만들었습니다(닫힘).'); } else console.log('--apply 로 쓰기');
