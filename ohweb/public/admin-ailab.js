// 관리자 — AI 실험실(ohinfo ailab.html) 관리: 배정 · 모둠 구성 · 현황판 · 결과 조회.
// kaká k/ailab.html(옛 admin.html#ailab은 그리로 감)이 window.AiAdmin.show()로 연다. 모양은 그 화면의 한 겹이 맡는다.
// 학생 사이트(kakainfo.com)와 주소가 달라 그쪽 모듈을 불러오지 않고 필요한 것만 여기 둔다.

import { db } from './firebase-config.js';
import {
  collection, addDoc, getDocs, getDoc, doc, query, where, updateDoc, deleteDoc, onSnapshot,
  serverTimestamp, writeBatch,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
// 표 데이터(CSV) 공용 로직 — ohinfo/public/ai-table-core.js와 똑같은 파일(tests/ai-table-core.test.mjs가 확인)
import * as SC from './score-core.js';
import { ailabRubric } from './k/assess-rubric.js?v=1';
import { makeDataset, validateDataset, CSV_MAX_BYTES } from './ai-table-core.js?v=20261018a';

const OHINFO = 'https://kakainfo.com';
const STEP = ['', '① 문제 정의', '② 데이터 수집', '③ 학습', '④ 평가', '⑤ 배포'];
const isTbl = a => !!(a && a.kind === 'table');
const stepOf = (a, n) => (isTbl(a) && n === 2 ? '② 데이터 살펴보기' : STEP[n]);
// 표 데이터 예시(연습용 가상 데이터) — ohinfo/tools/make-ai-samples.mjs로 만든다
const SAMPLES = [
  { f: 'penguin.csv', name: '펭귄 종류 맞히기', target: '펭귄 종류', help: '분류 · 125줄 · 부리·날개·몸무게·섬' },
  { f: 'fruit.csv', name: '과일 이름 맞히기', target: '과일', help: '분류 · 75줄 · 쉬운 예시' },
  { f: 'foot.csv', name: '키로 발 크기 예측하기', target: '발 크기(mm)', help: '예측 · 50줄 · 정보 1개(직선 보기)' },
  { f: 'icecream.csv', name: '아이스크림 판매량 예측하기', target: '판매량(개)', help: '예측 · 60줄 · 기온·습도·비' },
  { f: 'study.csv', name: '공부 습관으로 점수 예측하기', target: '점수', help: '예측 · 80줄 · 공부·잠·스마트폰' },
];
const DS_ERR = {
  tooBig: `파일이 너무 커요(최대 ${CSV_MAX_BYTES / 1000}KB).`, fewCols: '열이 2개 이상이어야 해요.', manyCols: '열은 12개까지만 쓸 수 있어요.',
  fewRows: '데이터가 10줄 이상이어야 해요.', manyRows: '데이터는 1000줄까지만 쓸 수 있어요.', noTarget: 'AI가 맞힐 열을 고르세요.',
  fewClasses: '맞힐 열에 서로 다른 값이 2개 이상 있어야 해요.', manyClasses: '맞힐 열의 서로 다른 값은 8개까지만 돼요(숫자 열이면 예측 문제가 돼요).',
  noNumFeature: '숫자를 예측하려면 숫자로 된 다른 열이 하나 이상 있어야 해요.',
};
const CAUSES = { few: '사진 수가 적어요', unbalanced: '레이블끼리 사진 수 차이가 커요', similarPhotos: '비슷한 사진만 모았어요', mixed: '다른 물건이 섞인 사진', similarLabels: '레이블끼리 너무 비슷해요', unknown: '잘 모르겠어요',
  sameWords: '비슷한 표현만 반복', negation: '뒤집는 말(안 좋아)을 잘 모름', fewData: '데이터가 적음', badData: '이상한 값이 남음', badFeature: '도움 안 되는 정보를 씀', missFeature: '중요한 정보를 뺌', tooDeep: '질문이 너무 많아 외움', notLine: '직선으로 나타내기 어려움' };
const THEME_NAMES = { minimal: '미니멀', bw: '블랙앤화이트', glass: '리퀴드글래스', neon: '네온', warm: '따뜻한 느낌', pastel: '파스텔', forest: '숲', ocean: '바다', space: '우주', retro: '레트로 게임', comic: '만화' };
const LANGS = ['ko', 'en', 'zh', 'ru'];

const E = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const nv = v => String(v || '').replace(/학년|년급|학|반|班|кл\./g, '').trim();
const emailOf = id => `${id}@ohinfo.local`.toLowerCase();
const $ = id => document.getElementById(id);

const S = {
  tab: 'assign', asgs: [], schools: [], boards: [], asId: sessionStorage.getItem('aiadm_as') || '',
  students: [], pairs: [], projects: [], apps: {}, sel: new Set(), editId: '', trEdit: '', draft: null,
  tbl: null,   // 배정 폼의 표 데이터 { name, csv, target }
};
let unsubPairs = null;
let watchedAs = null;

function toast(msg, kind = '') {
  let box = $('aiToast');
  if (!box) { box = document.createElement('div'); box.id = 'aiToast'; document.body.appendChild(box); }
  const el = document.createElement('div');
  el.className = 'ai-t ' + kind; el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}
async function guard(fn) {
  try { return await fn(); } catch (e) { console.error(e); toast('오류: ' + (e.code || e.message), 'err'); }
}

// ── 데이터 ──
async function loadBase() {
  const [a, s, c] = await Promise.all([
    getDocs(collection(db, 'ai_assignments')),
    getDocs(collection(db, 'schools')),
    getDocs(collection(db, 'classes')),
  ]);
  S.asgs = a.docs.map(d => ({ id: d.id, ...d.data() })).sort((x, y) => (y.createdAt?.toMillis?.() || 0) - (x.createdAt?.toMillis?.() || 0));
  S.schools = s.docs.map(d => d.data().name).filter(Boolean).sort();
  S.boards = c.docs.map(d => ({ id: d.id, ...d.data() })).filter(b => b.status === 'ON');
  if (S.asId && !S.asgs.find(x => x.id === S.asId)) S.asId = '';
  if (!S.asId && S.asgs[0]) S.asId = S.asgs[0].id;
}
const curAsg = () => S.asgs.find(a => a.id === S.asId);
// 모둠 인원(배정마다 선생님이 정함). 한 모둠 최대 인원은 그보다 1명 더(결석·전학 조정용).
const groupSize = () => Math.min(8, Math.max(1, Number((curAsg() || {}).groupSize) || 2));
const maxSize = () => Math.min(9, groupSize() + 1);

async function loadStudents() {
  const a = curAsg();
  if (!a) { S.students = []; return; }
  const snap = await getDocs(collection(db, 'students'));
  S.students = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    .filter(s => (s.schoolName || '') === a.schoolName && nv(s.grade) === nv(a.grade) && nv(s.class) === nv(a.class))
    .sort((x, y) => (Number(x.number) || 0) - (Number(y.number) || 0));
}

// 지금 고른 배정의 모둠 목록을 실시간으로 본다. 배정이 바뀌었을 때만 다시 연결한다
// (처음 배정을 만든 직후처럼 고른 배정이 생기는 순간도 포함).
function watchPairs() {
  if (watchedAs === S.asId && unsubPairs) return;
  if (unsubPairs) { unsubPairs(); unsubPairs = null; }
  watchedAs = S.asId;
  if (!S.asId) { S.pairs = []; return; }
  unsubPairs = onSnapshot(query(collection(db, 'ai_pairs'), where('asId', '==', S.asId)), snap => {
    S.pairs = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.no || 0) - (b.no || 0));
    if (S.tab === 'pairs' || S.tab === 'board') render();
  });
}

async function loadResults() {
  const snap = await getDocs(query(collection(db, 'ai_projects'), where('asId', '==', S.asId)));
  S.projects = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  const apps = await Promise.all(S.projects.map(p => getDoc(doc(db, 'ai_apps', p.id))));
  S.apps = {};
  apps.forEach((d, i) => { if (d.exists()) S.apps[S.projects[i].id] = d.data(); });
  // 친구 피드백 수(공개한 이미지·문장 앱)
  S.fbCount = {};
  await Promise.all(Object.keys(S.apps).filter(id => !S.apps[id].table).map(async id => {
    try {
      const fs = await getDocs(collection(db, 'ai_apps', id, 'feedback'));
      const list = fs.docs.map(d => d.data());
      S.fbCount[id] = { good: list.filter(f => f.ok).length, bad: list.filter(f => !f.ok).length, used: list.filter(f => f.status === 'train' || f.status === 'test').length };
    } catch { /* 피드백을 못 읽어도 결과는 보인다 */ }
  }));
}

// ── 그리기 ──
function render() {
  const pane = $('aiPane');
  if (!pane) return;
  document.querySelectorAll('[data-ai-tab]').forEach(b => {
    b.classList.toggle('accent', b.dataset.aiTab === S.tab);
    b.classList.toggle('ghost', b.dataset.aiTab !== S.tab);
  });
  const picker = S.tab === 'assign' ? '' : asgPicker();
  if (S.tab === 'assign') { pane.innerHTML = assignHtml(); refreshAssignForm(); }
  else if (!curAsg()) pane.innerHTML = picker + '<div class="empty-state">먼저 [배정 관리]에서 AI 수업을 배정하세요.</div>';
  else if (S.tab === 'pairs') pane.innerHTML = picker + pairsHtml();
  else if (S.tab === 'board') pane.innerHTML = picker + boardHtml();
  else pane.innerHTML = picker + resultsHtml();
}

function asgPicker() {
  // 같은 제목·학교끼리 묶어서(optgroup) 반 순서로 — 배정이 많아져도 찾기 쉽게
  const groups = new Map();
  for (const a of S.asgs) { const k = `${a.title} · ${a.schoolName}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); }
  const opts = [...groups].map(([k, list]) => `<optgroup label="${E(k)}">${list.slice().sort((x, y) => x.grade - y.grade || x.class - y.class).map(a =>
    `<option value="${E(a.id)}" ${a.id === S.asId ? 'selected' : ''}>${E(classLabel(a))}${a.status === 'ON' ? ' (열림)' : ''}</option>`).join('')}</optgroup>`).join('');
  return `<div class="card"><div class="select-controls"><label>AI 수업</label>
    <select class="inp" data-ai="pickAs">${opts}</select></div></div>`;
}

const SRC_NAMES = { search: '구글 이미지', draw: '그리기', camera: '카메라' };
// 결과물: 값이 없는 예전 배정은 둘 다(웹앱 + 코딩)
const OUT_NAMES = { app: '웹앱', code: '블록 코딩', both: '웹앱 + 블록 코딩' };
const outOf = a => (a && ['app', 'code', 'both'].includes(a.output) ? a.output : 'both');
const srcOf = a => (Array.isArray(a.sources) && a.sources.length ? a.sources : ['search']);
const boardKey = b => b ? `${b.name}|${b.schoolName || ''}|${nv(b.grade)}|${nv(b.group)}` : '';
const classLabel = a => `${nv(a.grade)}학년 ${nv(a.class)}반`;

// 게시판 목록: 고른 학교·학년·반에 맞는 게시판을 위에 따로 묶어 보여 준다.
function boardOptions(sel, school, grade, cls) {
  const fits = b => (b.schoolName || '') === school && (!b.grade || nv(b.grade) === nv(grade)) && (!b.group || nv(b.group) === nv(cls));
  const opt = b => `<option value="${E(b.id)}" ${boardKey(b) === sel ? 'selected' : ''}>${E(b.name)} · ${E(b.schoolName || '')} ${E(b.grade || '전체')}학년 ${E(b.group || '전체')}반</option>`;
  const mine = S.boards.filter(fits), rest = S.boards.filter(b => !fits(b));
  return `<option value="">게시판 없음 (학생이 주소를 직접 올림)</option>`
    + (mine.length ? `<optgroup label="이 반에서 쓸 수 있는 게시판">${mine.map(opt).join('')}</optgroup>` : '')
    + (rest.length ? `<optgroup label="다른 게시판">${rest.map(opt).join('')}</optgroup>` : '');
}

function assignHtml() {
  // 수정 중이면 그 배정, 아니면 방금 배정한 내용(반만 바꿔 다시 배정하기 쉽게). [초기화]로 비운다.
  const ed = S.editId ? (S.asgs.find(a => a.id === S.editId) || {}) : (S.draft || {});
  const sel = (id, opts) => `<select class="inp" id="${id}">${opts}</select>`;
  const schoolOpts = `<option value="">학교 선택</option>` + S.schools.map(n => `<option ${n === ed.schoolName ? 'selected' : ''}>${E(n)}</option>`).join('');
  const gradeOpts = [1, 2, 3].map(g => `<option value="${g}" ${String(g) === nv(ed.grade) ? 'selected' : ''}>${g}학년</option>`).join('');
  const classOpts = Array.from({ length: 15 }, (_, i) => i + 1).map(c => `<option value="${c}" ${String(c) === nv(ed.class) ? 'selected' : ''}>${c}반</option>`).join('');
  const num = (id, label, v, min, max, unit, help, cls = '') => `<label class="ai-field ${cls}"><span>${label}</span>
      <span class="ai-numwrap"><input class="inp" id="${id}" type="number" min="${min}" max="${max}" value="${v}"><em>${unit}</em></span>
      <small>${help}</small></label>`;
  const editing = S.editId && ed.id;
  const kind = editing ? (ed.kind === 'table' || ed.kind === 'text' ? ed.kind : 'image') : (S.kindDraft || 'image');
  if (S.tblFor !== (S.editId || 'new')) { S.tbl = ed.table ? { ...ed.table } : (S.draft && S.draft.table ? { ...S.draft.table } : null); S.tblFor = S.editId || 'new'; }
  const formOpen = editing || S.formOpen || !S.asgs.length;
  const listCard = `<div class="card"><div class="ai-h"><h2>배정 목록</h2>
      <span class="ai-sub" style="flex:1;">학생 메뉴에는 [관리 → 앱 공개]에서 "AI 실험실"을 켜야 보입니다.</span>
      ${formOpen ? '' : '<button class="btn sm accent" data-ai="openForm">＋ 새 AI 수업 배정</button>'}</div>
    <div id="aiAsgList">${asgListHtml()}</div></div>`;
  if (!formOpen) return listCard;
  return `<div class="ai-lay"><div class="card ai-assign" data-kind="${kind}">
    <div class="ai-h"><h2>${editing ? `설정 수정 · ${E(classLabel(ed))}` : 'AI 수업 배정'}</h2>
      <span class="ai-btns">${editing ? '' : '<button class="btn sm ghost" data-ai="resetForm" title="입력 칸을 처음 상태로 비웁니다">초기화</button>'}
      ${!editing && S.asgs.length ? '<button class="btn sm ghost" data-ai="closeForm">닫기</button>' : ''}</span></div>
    <div class="ai-sec"><div class="ai-sec-t">수업 제목</div>
      <input class="inp" id="aiT_title" placeholder="예: 개와 고양이 분류하기" value="${E(ed.title || '')}">
      <label class="ai-sub ai-camup"><input type="checkbox" id="aiT_lockTopic" ${ed.lockTopic ? 'checked' : ''}> 수업 제목을 모둠 주제로 정하기 — 켜면 학생은 주제를 직접 쓰지 않고, 이 제목(최대 40자)이 주제가 됩니다.</label></div>
    <div class="ai-sec"><div class="ai-sec-t">활동 종류${editing ? ' <span class="ai-sub">(배정한 뒤에는 바꿀 수 없어요)</span>' : ''}</div>
      <div class="ai-seg ai-seg3">
        ${[['image', '이미지 분류', '사진을 모아 분류하는 모델을 만들어요'], ['text', '문장 분류', '예시 문장을 직접 써서 감정·종류를 분류해요'], ['table', '표 데이터 (CSV)', '표를 보고 답을 고르거나(분류) 숫자를 맞혀요(예측)']].map(([v, l, h]) =>
          `<label class="ai-opt"><input type="radio" name="aiT_kind" data-ai="kind" value="${v}" ${kind === v ? 'checked' : ''} ${editing ? 'disabled' : ''}><span><b>${l}</b><small>${h}</small></span></label>`).join('')}
      </div></div>
    <div class="ai-sec ai-txtsec"><div class="ai-sec-t">문장 AI 방식</div>
      <div class="ai-seg">
        ${[['mean', '뜻 이해 AI (추천)', '미리 많은 글을 배운 다국어 모델 위에서 학습해요. 문장이 적어도 잘 맞히고, 한국어로 학습해도 중국어·러시아어 문장을 알아봐요. (Cloudflare Workers AI 사용)'], ['words', '단어 조각 AI', '학습 문장에 나온 단어 조각만 세요. 인터넷 서버 없이 돌지만 문장이 많아야 하고 같은 언어끼리만 통해요.']].map(([v, l, h]) =>
          `<label class="ai-opt"><input type="radio" name="aiT_tmodel" value="${v}" ${(editing ? (ed.textModel || 'words') : (ed.textModel || 'mean')) === v ? 'checked' : ''}><span><b>${l}</b><small>${h}</small></span></label>`).join('')}
      </div></div>
    <div class="ai-sec ai-tbl"><div class="ai-sec-t">표 데이터</div>
      ${editing ? '' : `<div class="ai-btns"><select class="inp ai-sample" data-ai="sample"><option value="">예시 데이터 고르기 (연습용 가상 데이터)</option>${SAMPLES.map(x => `<option value="${x.f}">${E(x.name)} — ${E(x.help)}</option>`).join('')}</select>
        <label class="btn sm">내 CSV 파일 올리기<input type="file" data-ai="csvFile" accept=".csv,text/csv,text/plain" hidden></label></div>`}
      <div id="aiT_tbl"></div></div>
    <div class="ai-sec"><div class="ai-sec-t">대상 반</div>
      <div class="ai-row3">${sel('aiT_school', schoolOpts)}${sel('aiT_grade', gradeOpts)}${sel('aiT_class', classOpts)}</div>
      <div class="ai-sub" id="aiT_done"></div></div>
    <div class="ai-sec"><div class="ai-sec-t">활동 설정</div>
      <div class="ai-nums">
        ${num('aiT_group', '모둠 인원', ed.groupSize || 2, 1, 8, '명', '1이면 혼자 활동')}
        ${num('aiT_max', '레이블 최대', ed.maxLabels || 5, 2, 8, '개', '학생이 만들 답의 수', 'ai-img')}
        ${num('aiT_min', '<i class="k-img">학습 사진</i><i class="k-txt">학습 문장</i>', ed.minPerLabel || (kind === 'text' ? 10 : 15), 3, 200, '<i class="k-img">장</i><i class="k-txt">개</i> 이상', '레이블마다', 'ai-img')}
        ${num('aiT_test', '<i class="k-img">테스트 사진</i><i class="k-txt">테스트 문장</i>', ed.minTestPerLabel || 3, 1, 50, '<i class="k-img">장</i><i class="k-txt">개</i> 권장', '레이블마다', 'ai-img')}
      </div></div>
    <div class="ai-sec ai-img ai-photo"><div class="ai-sec-t">사진 모으는 방법</div>
      <div class="ai-seg ai-seg3">
        ${[['search', '구글 이미지', 'PC: 검색 사진을 끌어다 놓기'], ['draw', '그리기', '태블릿·PC: 손글씨, 도형 그리기'], ['camera', '카메라', '태블릿: 표정, 손 모양, 물건 찍기']].map(([v, l, h]) =>
          `<label class="ai-opt"><input type="checkbox" name="aiT_src" value="${v}" ${srcOf(ed).includes(v) ? 'checked' : ''}><span><b>${l}</b><small>${h}</small></span></label>`).join('')}
      </div>
      <label class="ai-sub ai-camup"><input type="checkbox" id="aiT_camUp" ${ed.cameraUpload ? 'checked' : ''}> 카메라 사진도 드라이브에 저장하기 <b>(사람이 나오지 않는 물건·식물을 찍을 때만)</b> — 끄면 사진은 찍은 기기에만 남고, 모둠은 기기 한 대를 같이 써요.</label></div>
    <div class="ai-sec"><div class="ai-sec-t">결과물</div>
      <div class="ai-seg ai-seg3" role="radiogroup" aria-label="결과물">
        ${[['app', 'AI 웹앱', '디자인을 꾸며 웹앱으로 공개하고, 웹앱 주소를 게시판에 올려요'], ['code', '블록 코딩', '웹앱 꾸미기 없이, 내 AI로 블록 코딩 작품을 만들어 실행 화면을 게시판에 올려요'], ['both', '+둘 다', '웹앱도 공개하고, 모둠원마다 블록 코딩 작품도 만들어 올려요']].map(([v, l, h]) =>
          `<label class="ai-opt"><input type="radio" name="aiT_output" value="${v}" ${outOf(ed) === v ? 'checked' : ''}><span><b>${l}</b><small>${h}</small></span></label>`).join('')}
      </div></div>
    <div class="ai-sec"><div class="ai-sec-t">결과물 올릴 정보 게시판</div>
      ${sel('aiT_board', boardOptions(boardKey(ed.board), ed.schoolName || '', ed.grade || '1', ed.class || '1'))}
      <div class="ai-seg" role="radiogroup" aria-label="게시판 글 보기">
        ${[['class', '반별로 나누기', '같은 반 학생 글만 보입니다'], ['all', '모든 반 함께', '이 게시판을 쓰는 모든 반 글이 보입니다']].map(([v, l, h]) =>
          `<label class="ai-opt"><input type="radio" name="aiT_scope" value="${v}" ${(ed.boardScope || 'class') === v ? 'checked' : ''}><span><b>${l}</b><small>${h}</small></span></label>`).join('')}
      </div></div>
    ${editing ? '' : `<div class="ai-sec"><label class="ai-sub ai-camup"><input type="checkbox" id="aiT_asmt" ${S.asmt?.on ? 'checked' : ''}> 평가에도 올리기 — 점수 확인용 평가가 만들어지고(같은 제목이면 한 평가에 반을 더함), 채점은 과목 [평가]에서 합니다. 만점 <input class="inp" id="aiT_amax" type="number" min="1" max="1000" value="${E(S.asmt?.max || 20)}" style="width:72px"></label></div>`}
    <div class="ai-foot">
      <button class="btn accent" data-ai="saveAsg" id="aiT_go">${editing ? '저장' : '배정하기'}</button>
      ${editing ? '<button class="btn ghost" data-ai="cancelEdit">취소</button>' : ''}
      <span class="ai-sub">${editing ? '바꾼 설정은 학생 화면에 바로 반영됩니다.' : '배정한 뒤에도 입력 내용이 남습니다. 반만 바꿔 다시 배정하세요.'}</span>
    </div></div>
    ${listCard}</div>`;
}

// 같은 제목·학교끼리 묶어서, 반마다 한 줄. 열린 수업이 위로. 필터·접기는 admin-groups.js(AG).
const AGK = 'ai';
const asgGroupKey = a => `${a.title}|${a.schoolName}`;
function asgListHtml() {
  if (!S.asgs.length) return '<div class="empty-state">아직 배정한 AI 수업이 없습니다.</div>';
  const KIND = { image: '이미지', text: '문장', table: '표' };
  const bar = AG.bar(AGK, { schools: [...new Set(S.asgs.map(a => a.schoolName).filter(Boolean))].sort(), grades: AG.gradesOf(S.asgs.map(a => a.grade)), status: ['열림', '닫힘'], search: '수업 제목 검색…' });
  const shown = S.asgs.filter(a => AG.pass(AGK, { school: a.schoolName, grade: a.grade, on: a.status === 'ON', text: a.title }));
  if (!shown.length) return bar + AG.empty(AGK);
  const groups = AG.groupBy(shown, asgGroupKey).map(g => ({ ...g, live: g.items.some(a => a.status === 'ON') }));
  groups.sort((x, y) => y.live - x.live);   // 안에서는 최근 배정 순(S.asgs 순서) 유지
  return bar + `<div class="ag-sum">수업 ${groups.length}개 · 배정 ${shown.length}개 · 열림 ${shown.filter(a => a.status === 'ON').length}개</div><div class="ag-list wide">` + groups.map(({ key, items: list, live }) => {
    list = list.slice().sort((x, y) => x.grade - y.grade || x.class - y.class);
    const on = list.filter(a => a.status === 'ON').length;
    const rows = list.map(a => `<div class="ag-r">
      <div class="ag-rl"><div class="ag-rn">${E(classLabel(a))}</div>
        <div class="ag-rs">모둠 ${a.groupSize || 2}명 · ${a.lockTopic ? '주제 고정 · ' : ''}${isTbl(a) ? `${E((a.table || {}).name || '표 데이터')} → ${E((a.table || {}).target || '')} · ` : ''}${isTbl(a) ? '' : a.kind === 'text' ? `문장 분류(${a.textModel === 'mean' ? '뜻 이해' : '단어 조각'}) · 레이블 최대 ${a.maxLabels || 5}개 · 문장 ${a.minPerLabel || 10}개 · 테스트 ${a.minTestPerLabel || 3}개 · ` : `사진: ${srcOf(a).map(x => SRC_NAMES[x] || x).join('·')}${srcOf(a).includes('camera') && !a.cameraUpload ? '(기기에만)' : ''} · 레이블 최대 ${a.maxLabels || 5}개 · 사진 ${a.minPerLabel || 15}장 · 테스트 ${a.minTestPerLabel || 3}장 · `}결과물 ${OUT_NAMES[outOf(a)]} · 게시판 ${a.board ? `${E(a.board.name)}(${(a.boardScope || 'class') === 'all' ? '모든 반 함께' : '반별'})` : '없음'}</div></div>
      <div class="ag-ra">
        <label class="ios-switch" title="${a.status === 'ON' ? '학생 화면 열림 (누르면 닫기)' : '학생 화면 닫힘 (누르면 열기)'}"><input type="checkbox" data-ai="status" data-id="${E(a.id)}" ${a.status === 'ON' ? 'checked' : ''}><span></span></label>
        <button class="btn sm ghost" data-ai="goPairs" data-id="${E(a.id)}">모둠</button>
        <button class="btn sm ghost" data-ai="goBoard" data-id="${E(a.id)}">현황판</button>
        <button class="btn sm ghost" data-ai="goResults" data-id="${E(a.id)}">결과</button>
        <button class="btn sm ghost" data-ai="edit" data-id="${E(a.id)}">수정</button>
        <button class="icon-action danger" data-ai="delAsg" data-id="${E(a.id)}" title="삭제"><svg width="16" height="16"><use href="#ic-trash"/></svg></button>
      </div></div>`).join('');
    const k0 = list[0].kind === 'table' || list[0].kind === 'text' ? list[0].kind : 'image';
    return `<div class="ag-g${live ? ' live' : ''}${AG.isOpen(AGK, key) ? '' : ' closed'}" ${AG.gattr(AGK, key)}>
      <div class="ag-h"><span class="ag-caret">▾</span>
        <div class="ag-t"><div class="ag-name">${E(list[0].title)}</div>
          <div class="ag-meta"><span>${E(list[0].schoolName)}</span><span>${KIND[k0]}</span><span>${list.length}개 반</span>
            <span class="ag-pill${on ? ' on' : ''}">${on ? `열림 ${on}/${list.length}` : '모두 닫힘'}</span></div></div>
        <div class="ag-acts">
          ${list.length > 1 ? `<button class="btn ghost sm" data-ai="groupStatus" data-g="${E(key)}" data-on="${on === list.length ? '0' : '1'}">${on === list.length ? '모두 닫기' : '모두 열기'}</button>` : ''}
          <button class="btn ghost sm" data-ai="addClass" data-id="${E(list[0].id)}" title="같은 설정으로 다른 반에 배정합니다">＋ 반</button>
        </div></div>
      <div class="ag-b">${rows}</div></div>`;
  }).join('') + '</div>';
}
function renderAsgList() { const el = $('aiAsgList'); if (el) el.innerHTML = asgListHtml(); }
AG.on(AGK, renderAsgList);

// 입력이 바뀔 때 폼 일부만 고친다(다시 그리면 입력 중인 칸이 풀리므로).
function refreshAssignForm(changed) {
  const t = $('aiT_title'); if (!t) return;
  if (changed === 'aiT_tname' && S.tbl) { S.tbl.name = $('aiT_tname').value; return; }
  const school = $('aiT_school').value, grade = $('aiT_grade').value, cls = $('aiT_class').value;
  if (['aiT_school', 'aiT_grade', 'aiT_class'].includes(changed)) {
    // 반 게시판을 쓰고 있었다면 새 반의 같은 이름 게시판으로 바꿔 준다.
    const cur = S.boards.find(b => b.id === $('aiT_board').value);
    let key = boardKey(cur);
    if (cur && cur.group) {
      const same = S.boards.find(b => b.name === cur.name && (b.schoolName || '') === school && nv(b.grade) === nv(grade) && nv(b.group) === nv(cls));
      key = same ? boardKey(same) : '';
    }
    $('aiT_board').innerHTML = boardOptions(key, school, grade, cls);
  }
  const done = S.asgs.filter(a => a.title === t.value.trim() && a.schoolName === school && a.id !== S.editId);
  const here = done.some(a => nv(a.grade) === nv(grade) && nv(a.class) === nv(cls));
  $('aiT_done').innerHTML = done.length
    ? `이 제목으로 배정한 반: ${done.sort((x, y) => x.grade - y.grade || x.class - y.class).map(a => `<span class="ai-pill${nv(a.grade) === nv(grade) && nv(a.class) === nv(cls) ? ' warn' : ''}">${E(classLabel(a))}</span>`).join(' ')}${here ? ' <b class="ai-warn">← 이미 배정한 반이에요</b>' : ''}` : '';
  if (!S.editId) $('aiT_go').textContent = `${grade}학년 ${cls}반에 배정하기`;
  if (changed !== 'aiT_tname') refreshTable();
}

// 표 데이터 칸: 미리보기, 맞힐 열 고르기, 검사 결과
function refreshTable() {
  const box = $('aiT_tbl');
  if (!box) return;
  const tb = S.tbl;
  if (!tb || !tb.csv) { box.innerHTML = '<div class="ai-sub">예시 데이터를 고르거나 CSV 파일을 올리세요. 첫 줄은 열 이름이어야 해요. (엑셀: 다른 이름으로 저장 → CSV)</div>'; return; }
  const ds = makeDataset(tb.csv, tb.target);
  const errs = validateDataset(ds, new Blob([tb.csv]).size);
  const editing = !!S.editId;
  const kindTxt = ds.ti < 0 ? '' : ds.prob === 'class' ? `분류 문제 — 답 ${ds.classes.length}개: ${ds.classes.slice(0, 8).map(E).join(', ')}` : '예측(회귀) 문제 — 숫자를 맞혀요';
  box.innerHTML = `<div class="ai-row2">
      <label class="ai-field"><span>데이터 이름</span><input class="inp" id="aiT_tname" maxlength="40" value="${E(tb.name || '')}"></label>
      <label class="ai-field"><span>AI가 맞힐 열 </span><select class="inp" data-ai="target" ${editing ? 'disabled' : ''}><option value="">고르세요</option>${ds.cols.map((c, i) => `<option value="${E(c)}" ${c === tb.target ? 'selected' : ''}>${E(c)} (${ds.types[i] === 'num' ? '숫자' : '글자'})</option>`).join('')}</select></label></div>
    <div class="ai-sub">${ds.rows.length}줄 · 열 ${ds.cols.length}개${kindTxt ? ' · <b>' + kindTxt + '</b>' : ''}</div>
    ${errs.length ? `<div class="ai-warn">${errs.map(e => E(DS_ERR[e] || e)).join(' ')}</div>` : ''}
    <div class="table-wrap"><table class="ai-table"><thead><tr>${ds.cols.map((c, i) => `<th>${E(c)}${i === ds.ti ? ' <small>(맞힐 열)</small>' : ''}</th>`).join('')}</tr></thead>
      <tbody>${ds.rows.slice(0, 5).map(r => `<tr>${r.map(v => `<td>${E(v || '—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${editing ? '<div class="ai-sub">수업 중에는 데이터를 바꿀 수 없어요. 다른 데이터를 쓰려면 새로 배정하세요.</div>' : ''}`;
}

// CSV 파일 글자: UTF-8이 아니면 엑셀 한글 기본(EUC-KR)으로 읽는다.
async function readCsvFile(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('euc-kr').decode(buf); }
}

// 열 이름·글자 값을 4개 언어로 번역해 둔다(학생 화면·웹앱에서 씀). 실패하면 원문.
async function translateTable(ds) {
  const vals = [];
  ds.cols.forEach((_, c) => { if (ds.types[c] === 'cat') ds.rows.forEach(r => { if (r[c] !== '' && !vals.includes(r[c])) vals.push(r[c]); }); });
  const texts = [...ds.cols, ...vals.slice(0, 80)];
  const out = {};
  for (const lang of LANGS) {
    try {
      const r = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts, targetLang: lang, sourceLang: 'auto' }) });
      const d = await r.json();
      if (Array.isArray(d.translations)) out[lang] = d.translations.map(x => x.text);
    } catch { /* 원문으로 */ }
  }
  const pick = i => Object.fromEntries(LANGS.filter(l => out[l] && out[l][i]).map(l => [l, out[l][i]]));
  return { cols: ds.cols.map((_, i) => pick(i)), vals: vals.slice(0, 80).map((v, k) => ({ v, tr: pick(ds.cols.length + k) })) };
}

function stuName(id) {
  const s = S.students.find(x => x.id === id);
  return s ? `${s.number || ''} ${s.name || ''}`.trim() : ((S.pairs.find(p => p.members?.includes(id)) || {}).memberNames || {})[id] || id;
}

function pairsHtml() {
  const used = new Set(S.pairs.flatMap(p => p.members || []));
  const free = S.students.filter(s => !used.has(s.id));
  const freeChips = free.map(s => `<button class="ai-chip${S.sel.has(s.id) ? ' on' : ''}" data-ai="sel" data-id="${E(s.id)}">${E(s.number || '')} ${E(s.name || '')}</button>`).join('') || '<span class="ai-sub">모든 학생이 모둠에 들어가 있습니다.</span>';
  const cards = S.pairs.map(p => {
    const mem = (p.members || []).map(id => `<div class="ai-mem">
      <button class="ai-star${id === p.leaderId ? ' on' : ''}" data-ai="leader" data-pair="${E(p.id)}" data-id="${E(id)}" title="대표로 지정">★</button>
      <span>${E(stuName(id))}</span>
      <button class="ai-x" data-ai="removeMem" data-pair="${E(p.id)}" data-id="${E(id)}" title="모둠에서 빼기">×</button></div>`).join('');
    const add = (p.members || []).length < maxSize() && free.length
      ? `<select class="inp ai-add" data-ai="addMem" data-pair="${E(p.id)}"><option value="">+ 학생 추가</option>${free.map(s => `<option value="${E(s.id)}">${E(s.number || '')} ${E(s.name || '')}</option>`).join('')}</select>` : '';
    return `<div class="ai-pair"><div class="ai-pair-h"><b>${p.no}모둠</b> <span class="ai-sub">${(p.members || []).length}명</span>${(p.members || []).length === 1 ? '<span class="ai-sub">혼자 진행</span>' : ''}
      <button class="btn sm danger" data-ai="delPair" data-id="${E(p.id)}">삭제</button></div>${mem}${add}</div>`;
  }).join('');
  const gs = groupSize();
  return `<div class="ai-lay side"><div class="card ai-free"><h2>모둠 없는 학생 (${free.length}명)</h2>
    <div class="ai-chips">${freeChips}</div>
    <div class="ai-btns" style="margin-top:12px;">
      <button class="btn accent sm" data-ai="makePair" ${S.sel.size >= 1 && S.sel.size <= maxSize() ? '' : 'disabled'}>선택한 ${S.sel.size}명으로 모둠 만들기</button>
      <button class="btn sm" data-ai="autoPair" ${free.length ? '' : 'disabled'}>남은 학생 번호순으로 ${gs}명씩 모둠 짜기</button>
    </div>
    <p class="ai-sub">모둠 인원은 [배정 관리]의 "모둠 인원"(지금 ${gs}명)을 따릅니다. 나누어떨어지지 않으면 모둠 크기를 고르게 나눕니다(예: 25명·4명 → 4·4·4·4·3·3·3).
      ★ = 대표(문제 정의·학습 담당). 결석생은 ×로 빼고, 혼자 남은 학생은 1명 모둠으로 진행합니다. 한 모둠은 최대 ${maxSize()}명까지.</p></div>
    <div class="ai-pairs">${cards || '<div class="empty-state">아직 모둠이 없습니다.</div>'}</div></div>`;
}

function boardHtml() {
  const a = curAsg();
  const min = a.minPerLabel || 15;
  const steps = [0, 0, 0, 0, 0, 0];
  S.pairs.forEach(p => { steps[(p.summary && p.summary.step) || 1]++; });
  const tbl = isTbl(a);
  const done = S.pairs.filter(p => p.summary && p.summary.published).length;
  const cards = S.pairs.map(p => {
    const s = p.summary || {};
    const step = s.step || 1;
    const labels = (s.labels || []).map(l => `<span class="${l.c < min ? 'low' : ''}">${E(l.emoji || '')}${E(l.name)} ${l.c}/${min}${l.t ? ` · 테스트 ${l.t}` : ''}</span>`).join('');
    const lead = (p.members || []).map(id => `<option value="${E(id)}" ${id === p.leaderId ? 'selected' : ''}>${E((p.memberNames || {})[id] || id)}</option>`).join('');
    const needHelp = !tbl && step === 2 && (s.labels || []).some(l => l.c < min / 2);
    return `<div class="ai-bcard${needHelp ? ' help' : ''}">
      <div class="ai-pair-h"><b>${p.no}모둠</b><span class="ai-step">${stepOf(a, step)}</span></div>
      <div class="ai-sub">${(p.members || []).map(id => E((p.memberNames || {})[id] || id) + (id === p.leaderId ? '★' : '')).join(' · ')}</div>
      ${s.topic ? `<div><b>${E(s.topic)}</b>${s.round > 1 ? ` <span class="ai-sub">${s.round}번째 모델</span>` : ''}</div>` : ''}
      <div class="ai-lc">${labels}</div>
      <div class="ai-sub">${tbl ? `살펴보기 ${(s.tb || {}).checked || 0}/${(p.members || []).length}명 · 실험 ${(s.tb || {}).trials || 0}개` : (s.model ? '모델 연결 ✓' : '')}${s.acc != null ? ` · 정확도 ${s.acc}%` : ''}${s.mae != null ? ` · 평균 오차 ${s.mae}` : ''}</div>
      ${s.published ? `<a href="${OHINFO}/aiapp.html?id=${encodeURIComponent(p.currentProjectId || '')}" target="_blank" rel="noopener">${E(s.title || '웹앱')} ↗</a>` : ''}
      <label class="ai-sub">대표 <select class="inp ai-lead" data-ai="leaderSel" data-pair="${E(p.id)}">${lead}</select></label>
    </div>`;
  }).join('');
  return `<div class="stats-grid">${[1, 2, 3, 4, 5].map(n => `<div class="stat-card"><div class="stat-num">${steps[n]}</div><div class="stat-label">${stepOf(a, n)}</div></div>`).join('')}
      <div class="stat-card"><div class="stat-num">${done}</div><div class="stat-label">공개 완료</div></div></div>
    <div class="ai-btns" style="margin-bottom:10px;"><button class="btn sm" data-ai="full">전체 화면</button>
      <span class="ai-sub">${tbl ? '표 데이터 수업: 살펴보기 = [다 봤어요]를 누른 모둠원 수' : `빨간 숫자 = 아직 ${min}장 미만 · 노란 카드 = 사진이 절반도 안 모인 모둠(도움 필요)`}</span></div>
    <div class="ai-board" id="aiBoard">${cards || '<div class="empty-state">모둠이 없습니다.</div>'}</div>`;
}

function resultsHtml() {
  if (!S.projects.length) return `<div class="ai-btns"><button class="btn sm" data-ai="reloadResults">새로고침</button></div><div class="empty-state">아직 진행한 프로젝트가 없습니다.</div>`;
  const pairOf = id => S.pairs.find(p => p.id === id) || {};
  const list = [...S.projects].sort((x, y) => (pairOf(x.pairId).no || 0) - (pairOf(y.pairId).no || 0) || (x.round || 0) - (y.round || 0));
  return `<div class="ai-btns" style="margin-bottom:10px;"><button class="btn sm" data-ai="reloadResults">새로고침</button><button class="btn sm accent" data-ai="csv">엑셀(CSV) 내려받기</button></div>` +
    `<div class="ai-projs">${list.map(p => projectHtml(p, pairOf(p.pairId))).join('')}</div>`;
}

function projectHtml(p, pair) {
  const names = pair.memberNames || {};
  const app = S.apps[p.id];
  const hidden = (app && app.hiddenPhrases) || {};
  const evals = Object.keys(p.evals || {}).filter(k => /^r\d+$/.test(k)).map(k => p.evals[k]).sort((a, b) => a.n - b.n);
  const cnt = (k, id) => (p.counts && p.counts[k] && p.counts[k][id]) || 0;
  const trEditing = S.trEdit === p.id;
  const labels = (p.labels || []).map(l => {
    const al = (p.appLabels || {})[l.id] || {};
    const custom = al.phrase === 4 && al.custom ? `<div class="ai-sub">직접 쓴 문구: <b>${E(l.name + al.custom)}</b>
      <button class="btn sm ${hidden[l.id] ? 'accent' : 'ghost'}" data-ai="hide" data-pid="${E(p.id)}" data-id="${E(l.id)}" ${app ? '' : 'disabled'}>${hidden[l.id] ? '숨김 해제' : '숨기기'}</button></div>` : '';
    const tr = trEditing
      ? LANGS.map(g => `<label class="ai-tr">${g}<input class="inp" data-tr="${E(l.id)}" data-lang="${g}" value="${E((l.tr || {})[g] || '')}"></label>`).join('')
      : LANGS.map(g => `<span class="ai-sub">${g}: ${E((l.tr || {})[g] || '-')}</span>`).join(' ');
    return `<tr><td><b>${E(l.emoji || al.emoji || '')} ${E(l.name)}</b>${custom}</td><td>${tr}</td><td>${cnt('train', l.id)}</td><td>${cnt('test', l.id)}</td><td>${E((l.owners && l.owners.length ? l.owners : [l.owner]).filter(Boolean).map(id => names[id] || id).join(', '))}</td></tr>`;
  }).join('');
  const evalHtml = evals.map(r => `<div class="ai-eval"><b>${r.n}회차 ${r.pct != null ? r.pct + '%' : '평균 오차 ' + (r.mae != null ? r.mae : '-')}</b>${r.total ? ` (${r.correct}/${r.total})` : ''}${r.modelVersion ? ` · ${r.modelVersion}번 모델` : ''}
      ${Object.entries(r.stars || {}).map(([sid, v]) => `<div>${E(names[sid] || sid)}: ${'★'.repeat(v.s || 0)}${'☆'.repeat(5 - (v.s || 0))} — ${E(v.reason || '')}</div>`).join('')}
      ${(r.cause || []).length ? `<div>원인: ${(r.cause || []).map(c => E(CAUSES[c] || c)).join(', ')}${r.causeText ? ` — ${E(r.causeText)}` : ''}</div>` : ''}
      ${r.fix ? `<div>고칠 점: ${E(r.fix)}</div>` : ''}</div>`).join('') || '<span class="ai-sub">평가 전</span>';
  if (isTbl(curAsg())) return tableProjectHtml(p, pair, names, app, hidden, evalHtml);
  const appLink = p.published ? `<a href="${OHINFO}/aiapp.html?id=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">${E((app && app.title) || '웹앱')} ↗</a> <span class="ai-sub">${E(THEME_NAMES[(app && app.theme)] || '')}</span>` : '<span class="ai-sub">공개 전</span>';
  return `<div class="card ai-proj">
 <h2>${pair.no || '?'}모둠 · ${(pair.members || []).map(id => E(names[id] || id)).join(', ')} <span class="ai-sub">${p.round || 1}번째 모델 · ${STEP[p.step || 1]}</span></h2>
    <div><b>분류 대상:</b> ${E(p.topic || '-')}</div>
    <div class="table-wrap"><table class="ai-table"><thead><tr><th>레이블</th><th>번역 ${trEditing
      ? `<button class="btn sm accent" data-ai="trSave" data-pid="${E(p.id)}">저장</button><button class="btn sm ghost" data-ai="trCancel">취소</button>`
      : `<button class="btn sm ghost" data-ai="trEdit" data-pid="${E(p.id)}">고치기</button>`}</th><th>학습</th><th>테스트</th><th>담당</th></tr></thead><tbody>${labels}</tbody></table></div>
    <div><b>모델:</b> ${p.modelVersion ? `${p.modelVersion}번 모델${(p.models && p.models['v' + p.modelVersion] && p.models['v' + p.modelVersion].valAcc != null) ? ` (학습 확인 점수 ${p.models['v' + p.modelVersion].valAcc}%)` : ''} · 지금까지 ${Object.keys(p.models || {}).length}번 학습` : (p.modelUrl ? `<a href="${E(p.modelUrl)}" target="_blank" rel="noopener">${E(p.modelId || p.modelUrl)}</a>` : '-')}</div>
    <div><b>평가:</b> ${evalHtml}</div>
    <div><b>웹앱:</b> ${appLink}</div>
    ${S.fbCount && S.fbCount[p.id] ? `<div><b>친구 피드백:</b> ${S.fbCount[p.id].good} · ${S.fbCount[p.id].bad} <span class="ai-sub">(데이터로 넣음 ${S.fbCount[p.id].used})</span></div>` : ''}
    ${app && (app.cover || app.desc) ? `<div class="ai-cover">${app.cover ? `<img src="${E(app.cover)}" alt="">` : ''}<div>
      ${app.desc ? `<div>${E(app.desc)}</div>` : ''}
      <div class="ai-btns">${app.cover ? `<button class="btn sm ${hidden._cover ? 'accent' : 'ghost'}" data-ai="hide" data-pid="${E(p.id)}" data-id="_cover">${hidden._cover ? '대문 사진 숨김 해제' : '대문 사진 숨기기'}</button>` : ''}
      ${app.desc ? `<button class="btn sm ${hidden._desc ? 'accent' : 'ghost'}" data-ai="hide" data-pid="${E(p.id)}" data-id="_desc">${hidden._desc ? '설명 숨김 해제' : '설명 숨기기'}</button>` : ''}</div></div></div>` : ''}</div>`;
}

// 표 데이터 프로젝트: 쓴 정보, 모둠원 실험, 고른 모델
function tableProjectHtml(p, pair, names, app, hidden, evalHtml) {
  const a = curAsg(), tb = a.table || {};
  const ds = makeDataset(tb.csv || '', tb.target || '');
  const col = c => ds.cols[c] || '?';
  const isC = ds.prob === 'class';
  const sc = v => (v == null ? '-' : isC ? v + '%' : '평균 오차 ' + v);
  const trials = Object.entries(p.tTrials || {}).map(([m, x]) => `<tr><td>${E(names[m] || m)}</td><td>${E((x.features || []).map(col).join(', '))}</td>${isC ? `<td>${x.depth || ''}</td>` : ''}<td>${E(sc(x.score))}</td><td>${x.v || ''}번째</td></tr>`).join('');
  const hyp = Object.entries(p.tHyp || {}).map(([m, h]) => `${E(names[m] || m)}: ${E(h.c != null ? col(h.c) : '-')}${h.why ? ` (${E(h.why)})` : ''}`).join(' · ');
  const appLink = p.published ? `<a href="${OHINFO}/aiapp.html?id=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">${E((app && app.title) || '웹앱')} ↗</a> <span class="ai-sub">${E(THEME_NAMES[(app && app.theme)] || '')}</span>` : '<span class="ai-sub">공개 전</span>';
  const m = p.tModel;
  return `<div class="card ai-proj">
    <h2>${pair.no || '?'}모둠 · ${(pair.members || []).map(id => E(names[id] || id)).join(', ')} <span class="ai-sub">${p.round || 1}번째 모델 · ${stepOf(a, p.step || 1)}</span></h2>
    <div><b>우리 AI가 하는 일:</b> ${E(p.topic || '-')}</div>
    <div><b>쓴 정보:</b> ${E((p.tFeat || []).map(col).join(', ') || '-')} · <b>맞힐 값:</b> ${E(ds.target)}</div>
    ${hyp ? `<div><b>예상:</b> ${hyp}</div>` : ''}
    <div><b>뺀 줄:</b> ${Object.values(p.tDrop || {}).filter(v => v === true).length}줄 · <b>살펴보기 완료:</b> ${Object.keys(p.tChecked || {}).map(id => E(names[id] || id)).join(', ') || '-'}</div>
    <div class="table-wrap"><table class="ai-table"><thead><tr><th>실험한 사람</th><th>쓴 정보</th>${isC ? '<th>깊이</th>' : ''}<th>공부 점수</th><th>회차</th></tr></thead><tbody>${trials || '<tr><td colspan="5" class="ai-sub">아직 실험 없음</td></tr>'}</tbody></table></div>
    <div><b>고른 모델:</b> ${m ? `${E(names[m.uid] || m.uid)}의 ${m.v}번째 실험 · 시험 ${E(sc(m.score))}` : '-'}</div>
    <div><b>평가:</b> ${evalHtml}</div>
    <div><b>웹앱:</b> ${appLink}</div>
    ${app && (app.cover || app.desc) ? `<div class="ai-cover">${app.cover ? `<img src="${E(app.cover)}" alt="">` : ''}<div>
      ${app.desc ? `<div>${E(app.desc)}</div>` : ''}
      <div class="ai-btns">${app.cover ? `<button class="btn sm ${hidden._cover ? 'accent' : 'ghost'}" data-ai="hide" data-pid="${E(p.id)}" data-id="_cover">${hidden._cover ? '대문 사진 숨김 해제' : '대문 사진 숨기기'}</button>` : ''}
      ${app.desc ? `<button class="btn sm ${hidden._desc ? 'accent' : 'ghost'}" data-ai="hide" data-pid="${E(p.id)}" data-id="_desc">${hidden._desc ? '설명 숨김 해제' : '설명 숨기기'}</button>` : ''}</div></div></div>` : ''}</div>`;
}

// ── 동작 ──
// 배정하면서 평가에도 올리기(PLATFORM-DESIGN §8.55 조각 6): 같은 제목·학교의 배정이 이미 어떤 평가의 AI 실험실 출처면 그 평가에 이 반을 더하고,
// 없으면 이 반이 속한 과목(있으면)으로 새 평가를 만든다(기본 평가 기준). 점수·공개는 과목 [평가]에서. 실패해도 배정은 이미 됐다.
async function linkAssessment(asId, f, max) {
  const ck = SC.classKey(f.schoolName, f.grade, f.class);
  const sameIds = new Set(S.asgs.filter(a => a.title === f.title && a.schoolName === f.schoolName).map(a => a.id));
  const all = (await getDocs(collection(db, 'score_assessments'))).docs.map(d => ({ id: d.id, ...d.data() }));
  const ex = all.find(a => (a.sources || []).some(x => x.type === 'ailab' && (x.asIds || []).some(i => sameIds.has(i))));
  if (ex) {
    const sources = ex.sources.map(x => x.type === 'ailab' && (x.asIds || []).some(i => sameIds.has(i)) ? { ...x, asIds: [...new Set([...(x.asIds || []), asId])] } : x);
    await updateDoc(doc(db, 'score_assessments', ex.id), { sources, classKeys: [...new Set([...(ex.classKeys || []), ck])], updatedAt: serverTimestamp() });
    return `기존 평가 "${ex.title}"에 이 반을 더했습니다.`;
  }
  const cs = (await getDocs(query(collection(db, 'courses'), where('schoolName', '==', f.schoolName)))).docs.map(d => ({ id: d.id, ...d.data() }))
    .filter(c => nv(c.grade) === nv(f.grade) && (c.classes || []).map(nv).includes(nv(f.class)) && c.status !== 'archived');
  const c = cs.sort((a, b) => (b.year * 10 + b.semester) - (a.year * 10 + a.semester))[0];
  const d = new Date(), term = c ? `${c.year}-${c.semester}` : `${d.getFullYear()}-${d.getMonth() + 1 >= 8 ? 2 : 1}`;
  await addDoc(collection(db, 'score_assessments'), { title: f.title, subject: c?.name || '', term, maxScore: max, baseScore: null, criteria: ailabRubric(max), classKeys: [ck], publishedClasses: [],
    sources: [{ type: 'ailab', asIds: [asId], label: 'AI 실험실' }], createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return `평가 "${f.title}"도 만들었습니다${c ? ` (${c.name})` : ''}.`;
}

function readForm() {
  const v = id => $(id).value;
  const board = S.boards.find(b => b.id === v('aiT_board'));
  return {
    title: v('aiT_title').trim(), schoolName: v('aiT_school'), grade: v('aiT_grade'), class: v('aiT_class'),
    minPerLabel: Math.max(3, Number(v('aiT_min')) || 15), minTestPerLabel: Math.max(1, Number(v('aiT_test')) || 3),
    maxLabels: Math.min(8, Math.max(2, Number(v('aiT_max')) || 5)),
    groupSize: Math.min(8, Math.max(1, Number(v('aiT_group')) || 2)),
    board: board ? { name: board.name, schoolName: board.schoolName || '', grade: board.grade || '', group: board.group || '' } : null,
    boardScope: (document.querySelector('input[name="aiT_scope"]:checked') || {}).value === 'all' ? 'all' : 'class',
    sources: [...document.querySelectorAll('input[name="aiT_src"]:checked')].map(x => x.value),
    cameraUpload: !!($('aiT_camUp') && $('aiT_camUp').checked),
    lockTopic: !!($('aiT_lockTopic') && $('aiT_lockTopic').checked),
    output: outOf({ output: (document.querySelector('input[name="aiT_output"]:checked') || {}).value }),
    textModel: (document.querySelector('input[name="aiT_tmodel"]:checked') || {}).value === 'words' ? 'words' : 'mean',
    kind: (v => (v === 'table' || v === 'text' ? v : 'image'))((document.querySelector('input[name="aiT_kind"]:checked') || {}).value),
  };
}

async function setPairMembers(pair, ids) {
  const names = { ...(pair.memberNames || {}) };
  ids.forEach(id => { const s = S.students.find(x => x.id === id); if (s) names[id] = s.name || id; });
  Object.keys(names).forEach(k => { if (!ids.includes(k)) delete names[k]; });
  const data = { members: ids, memberEmails: ids.map(emailOf), memberNames: names, leaderId: ids.includes(pair.leaderId) ? pair.leaderId : (ids[0] || '') };
  const b = writeBatch(db);
  b.update(doc(db, 'ai_pairs', pair.id), data);
  // 진행 중인 프로젝트도 같은 구성원으로 — 새로 들어온 학생이 바로 함께 볼 수 있게.
  if (pair.currentProjectId) b.update(doc(db, 'ai_projects', pair.currentProjectId), { memberEmails: data.memberEmails });
  await b.commit();
}

async function createPair(ids, no) {
  const names = {};
  ids.forEach(id => { const s = S.students.find(x => x.id === id); names[id] = (s && s.name) || id; });
  await addDoc(collection(db, 'ai_pairs'), {
    asId: S.asId, no, members: ids, memberEmails: ids.map(emailOf), memberNames: names, leaderId: ids[0],
    round: 0, currentProjectId: '', createdAt: serverTimestamp(),
  });
}

// 정한 인원(gs)으로 번호순 모둠 짜기. 나누어떨어지지 않으면 크기를 고르게(차이 최대 1명).
// 기본은 한 명 적은 모둠을 두지만(25명·4명 → 4·4·4·4·3·3·3), 그러면 너무 작아질 때
// (2명 모둠에서 1명이 남는 경우 등)는 모둠 수를 줄여 한 명 많은 모둠을 둔다(5명·2명 → 3·2).
export function splitGroups(ids, gs) {
  const n = ids.length;
  if (!n) return [];
  const sizes = count => { const base = Math.floor(n / count), extra = n % count; return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0)); };
  let count = Math.ceil(n / gs);
  if (Math.min(...sizes(count)) < Math.max(2, gs - 1) && Math.floor(n / gs) >= 1) count = Math.floor(n / gs);
  const out = [];
  let k = 0;
  for (const size of sizes(count)) out.push(ids.slice(k, k += size));
  return out;
}

const classKey = c => `${nv(c.grade)}-${nv(c.class)}`;

const nextNo = () => S.pairs.reduce((m, p) => Math.max(m, p.no || 0), 0) + 1;

async function go(tab, asId) {
  if (asId && asId !== S.asId) { S.asId = asId; sessionStorage.setItem('aiadm_as', asId); S.sel.clear(); }
  watchPairs();
  S.tab = tab;
  render();
  if (tab === 'pairs') { await guard(loadStudents); render(); }
  if (tab === 'results') { $('aiPane').insertAdjacentHTML('beforeend', '<div class="empty-state">불러오는 중...</div>'); await guard(loadResults); render(); }
}

const actions = {
  async saveAsg() {
    const f = readForm();
    if (!f.title || !f.schoolName) return toast('제목과 학교를 입력하세요.', 'err');
    if (S.editId) f.kind = ['table', 'text'].includes(curEdit().kind) ? curEdit().kind : 'image';   // 배정한 뒤에는 종류를 바꾸지 않는다
    if (f.kind === 'image' && !f.sources.length) return toast('사진 모으는 방법을 하나 이상 고르세요.', 'err');
    if (f.kind === 'table') {
      const tb = S.tbl;
      if (!tb || !tb.csv) return toast('표 데이터를 고르거나 올리세요.', 'err');
      const ds = makeDataset(tb.csv, tb.target);
      const errs = validateDataset(ds, new Blob([tb.csv]).size);
      if (errs.length) return toast(DS_ERR[errs[0]] || errs[0], 'err');
      const name = ($('aiT_tname') && $('aiT_tname').value.trim()) || tb.name || '표 데이터';
      const old = S.editId && curEdit().table;
      // 같은 데이터면 번역을 다시 하지 않는다
      const trd = old && old.csv === tb.csv && old.tr ? old.tr : (toast('열 이름을 번역하는 중...'), await translateTable(ds));
      f.table = { name, csv: tb.csv, target: tb.target, tr: trd };
    }
    await guard(async () => {
      if (S.editId) {
        await updateDoc(doc(db, 'ai_assignments', S.editId), f);
        toast('저장했습니다.', 'ok');
      } else {
        if (S.asgs.some(a => a.title === f.title && a.schoolName === f.schoolName && classKey(a) === classKey(f))
          && !confirm(`${f.grade}학년 ${f.class}반에 같은 제목으로 이미 배정했습니다.\n그래도 새로 배정할까요?`)) return;
        const newRef = await addDoc(collection(db, 'ai_assignments'), { ...f, status: 'ON', createdAt: serverTimestamp() });
        toast(`${f.grade}학년 ${f.class}반에 배정했습니다.`, 'ok');
        S.asmt = { on: !!($('aiT_asmt') && $('aiT_asmt').checked), max: Math.max(1, Number($('aiT_amax')?.value) || 20) };
        if (S.asmt.on) { try { toast(await linkAssessment(newRef.id, f, S.asmt.max), 'ok'); } catch (e) { toast('배정은 됐지만 평가로 올리지 못했습니다: ' + e.message, 'err'); } }
        // 내용은 그대로 두고 반만 다음 반으로 넘겨 둔다(여러 반에 연달아 배정하기 쉽게).
        S.draft = { ...f, class: String(Math.min(15, Number(f.class) + 1)) };
        S.kindDraft = f.kind;
        S.formOpen = true;
      }
      S.editId = '';
      await loadBase(); render();
    });
  },
  edit(el) { S.editId = el.dataset.id; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  csvFile() { /* 파일 고르기는 change에서 */ },
  cancelEdit() { S.editId = ''; render(); },
  openForm() { S.formOpen = true; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  closeForm() { S.formOpen = false; render(); },
  // 같은 설정으로 다른 반에 배정 — 그 배정을 초안으로 채우고 폼을 연다(반만 바꾸면 됨)
  addClass(el) {
    const a = S.asgs.find(x => x.id === el.dataset.id); if (!a) return;
    const { id, createdAt, ...rest } = a;
    if (a.kind === 'text') rest.textModel = a.textModel || 'words';   // 예전 배정(값 없음)은 단어 조각
    // 이 수업이 아직 안 간 다음 반을 미리 골라 둔다
    const used = new Set(S.asgs.filter(x => asgGroupKey(x) === asgGroupKey(a) && nv(x.grade) === nv(a.grade)).map(x => Number(nv(x.class))));
    let c = 1; while (used.has(c) && c < 15) c++;
    rest.class = String(c);
    S.editId = ''; S.draft = rest; S.kindDraft = a.kind === 'table' || a.kind === 'text' ? a.kind : 'image';
    S.tbl = null; S.tblFor = ''; S.formOpen = true;
    render(); window.scrollTo({ top: 0, behavior: 'smooth' });
    toast('반을 바꾸고 [배정하기]를 누르세요.');
  },
  async groupStatus(el) {
    const open = el.dataset.on === '1';
    const list = S.asgs.filter(a => asgGroupKey(a) === el.dataset.g && (a.status === 'ON') !== open);
    await guard(async () => {
      await Promise.all(list.map(a => updateDoc(doc(db, 'ai_assignments', a.id), { status: open ? 'ON' : 'OFF' })));
      list.forEach(a => { a.status = open ? 'ON' : 'OFF'; });
      toast(`${list.length}개 반 ${open ? '열림' : '닫힘'}`, 'ok');
    });
    renderAsgList();
  },
  resetForm() { S.draft = null; S.tbl = null; S.tblFor = ''; S.kindDraft = ''; render(); },
  async delAsg(el) {
    const a = S.asgs.find(x => x.id === el.dataset.id);
    if (!a || !confirm(`"${a.title}" 배정을 지울까요?\n모둠 구성도 함께 지워집니다. 학생들이 만든 프로젝트와 공개 웹앱은 남습니다.`)) return;
    await guard(async () => {
      const pairs = await getDocs(query(collection(db, 'ai_pairs'), where('asId', '==', a.id)));
      const b = writeBatch(db);
      pairs.docs.forEach(d => b.delete(d.ref));
      b.delete(doc(db, 'ai_assignments', a.id));
      await b.commit();
      if (S.asId === a.id) S.asId = '';
      await loadBase(); watchPairs(); render();
    });
  },
  goPairs(el) { go('pairs', el.dataset.id); },
  goBoard(el) { go('board', el.dataset.id); },
  goResults(el) { go('results', el.dataset.id); },
  sel(el) { const id = el.dataset.id; if (S.sel.has(id)) S.sel.delete(id); else if (S.sel.size < maxSize()) S.sel.add(id); render(); },
  async makePair() {
    const ids = [...S.sel];
    if (!ids.length || ids.length > 3) return;
    await guard(async () => { await createPair(ids, nextNo()); S.sel.clear(); });
  },
  async autoPair() {
    const used = new Set(S.pairs.flatMap(p => p.members || []));
    const free = S.students.filter(s => !used.has(s.id)).map(s => s.id);
    if (!free.length) return;
    const groups = splitGroups(free, groupSize());
    if (!confirm(`${groups.length}개 모둠(${groups.map(g => g.length).join('·')}명)을 만들까요?`)) return;
    await guard(async () => { let no = nextNo(); for (const g of groups) await createPair(g, no++); S.sel.clear(); });
  },
  async leader(el) {
    await guard(() => updateDoc(doc(db, 'ai_pairs', el.dataset.pair), { leaderId: el.dataset.id }));
  },
  async removeMem(el) {
    const p = S.pairs.find(x => x.id === el.dataset.pair);
    const ids = (p.members || []).filter(x => x !== el.dataset.id);
    if (!ids.length) return actions.delPair({ dataset: { id: p.id } });
    await guard(() => setPairMembers(p, ids));
  },
  async delPair(el) {
    const p = S.pairs.find(x => x.id === el.dataset.id);
    if (!p || !confirm(`${p.no}모둠을 지울까요? 학생들이 만든 프로젝트는 남습니다.`)) return;
    await guard(() => deleteDoc(doc(db, 'ai_pairs', p.id)));
  },
  full() { const el = $('aiBoard'); if (el && el.requestFullscreen) el.requestFullscreen(); },
  async reloadResults() { await guard(loadResults); render(); },
  trEdit(el) { S.trEdit = el.dataset.pid; render(); },
  trCancel() { S.trEdit = ''; render(); },
  async trSave(el) {
    const p = S.projects.find(x => x.id === el.dataset.pid);
    const labels = (p.labels || []).map(l => {
      const tr = { ...(l.tr || {}) };
      document.querySelectorAll(`[data-tr="${CSS.escape(l.id)}"]`).forEach(inp => { tr[inp.dataset.lang] = inp.value.trim(); });
      return { ...l, tr };
    });
    await guard(async () => {
      await updateDoc(doc(db, 'ai_projects', p.id), { labels });
      const app = S.apps[p.id];
      if (app) await updateDoc(doc(db, 'ai_apps', p.id), { labels: (app.labels || []).map(al => ({ ...al, tr: (labels.find(l => l.id === al.id) || {}).tr || al.tr })) });
      p.labels = labels; S.trEdit = '';
      if (app) app.labels = (app.labels || []).map(al => ({ ...al, tr: (labels.find(l => l.id === al.id) || {}).tr || al.tr }));
      toast('번역을 고쳤습니다.', 'ok'); render();
    });
  },
  async hide(el) {
    const pid = el.dataset.pid, id = el.dataset.id;
    const app = S.apps[pid];
    if (!app) return;
    const hp = { ...(app.hiddenPhrases || {}) };
    if (hp[id]) delete hp[id]; else hp[id] = true;
    await guard(async () => { await updateDoc(doc(db, 'ai_apps', pid), { hiddenPhrases: hp }); app.hiddenPhrases = hp; render(); });
  },
  csv() {
    const rows = [['모둠', '이름', '대표', '모델', '분류 대상', '레이블(학습 사진 수)', '단계', '회차별 정확도', '별점', '이유', '원인', '고칠 점', '웹앱 주소']];
    const pairOf = id => S.pairs.find(p => p.id === id) || {};
    for (const p of S.projects) {
      const pair = pairOf(p.pairId);
      const evals = Object.keys(p.evals || {}).filter(k => /^r\d+$/.test(k)).map(k => p.evals[k]).sort((a, b) => a.n - b.n);
      const last = evals[evals.length - 1] || {};
      const labels = isTbl(curAsg()) ? `정보: ${(p.tFeat || []).length}개 · 실험 ${Object.keys(p.tTrials || {}).length}개` : (p.labels || []).map(l => `${l.name}(${(p.counts && p.counts.train && p.counts.train[l.id]) || 0})`).join(' / ');
      for (const id of (pair.members || [])) {
        const st = (last.stars || {})[id] || {};
        rows.push([pair.no || '', (pair.memberNames || {})[id] || id, id === pair.leaderId ? '대표' : '', p.round || 1, p.topic || '', labels,
          stepOf(curAsg(), p.step || 1), evals.map(r => `${r.n}회 ${r.pct != null ? r.pct + '%' : '오차 ' + r.mae}`).join(' → '), st.s || '', st.reason || '',
          (last.cause || []).map(c => CAUSES[c] || c).join(', ') + (last.causeText ? ` (${last.causeText})` : ''), last.fix || '',
          p.published ? `${OHINFO}/aiapp.html?id=${p.id}` : '']);
      }
    }
    const csv = '﻿' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `ai_results_${(curAsg() || {}).grade || ''}-${(curAsg() || {}).class || ''}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
  },
};

const curEdit = () => S.asgs.find(a => a.id === S.editId) || {};
const changeActions = {
  kind(el) {
    S.kindDraft = el.value;
    const box = document.querySelector('#section-ailab .ai-assign'); if (box) box.dataset.kind = el.value;
    // 문장은 사진보다 쓰는 데 오래 걸려서 기본 개수를 줄인다(선생님이 바꾼 값은 그대로)
    const mn = $('aiT_min');
    if (mn && el.value === 'text' && mn.value === '15') mn.value = '10';
    if (mn && el.value === 'image' && mn.value === '10') mn.value = '15';
    refreshTable();
  },
  async sample(el) {
    const x = SAMPLES.find(s => s.f === el.value);
    if (!x) return;
    await guard(async () => {
      const r = await fetch('ai-data/' + x.f, { cache: 'no-cache' });
      if (!r.ok) throw new Error('예시 데이터를 받지 못했어요 (' + r.status + ')');
      S.tbl = { name: x.name, csv: await r.text(), target: x.target };
      const t = $('aiT_title'); if (t && !t.value.trim()) t.value = x.name;
      refreshTable();
    });
  },
  async csvFile(el) {
    const file = el.files && el.files[0];
    el.value = '';
    if (!file) return;
    if (file.size > CSV_MAX_BYTES) return toast(DS_ERR.tooBig, 'err');
    const csv = await readCsvFile(file);
    S.tbl = { name: file.name.replace(/\.(csv|txt)$/i, '').slice(0, 40), csv, target: '' };
    refreshTable();
  },
  target(el) { if (S.tbl) { S.tbl.target = el.value; refreshTable(); } },
  async status(el) {
    const a = S.asgs.find(x => x.id === el.dataset.id);
    el.disabled = true;
    const ok = await guard(async () => { await updateDoc(doc(db, 'ai_assignments', el.dataset.id), { status: el.checked ? 'ON' : 'OFF' }); return true; });
    if (ok && a) a.status = el.checked ? 'ON' : 'OFF'; else el.checked = !el.checked;
    el.disabled = false;
    renderAsgList();
  },
  pickAs(el) { go(S.tab, el.value); },
  async addMem(el) {
    if (!el.value) return;
    const p = S.pairs.find(x => x.id === el.dataset.pair);
    await guard(() => setPairMembers(p, [...(p.members || []), el.value]));
  },
  async leaderSel(el) { await guard(() => updateDoc(doc(db, 'ai_pairs', el.dataset.pair), { leaderId: el.value })); },
};

function bind() {
  const sec = $('section-ailab');
  sec.addEventListener('click', e => {
    const tab = e.target.closest('[data-ai-tab]');
    if (tab) return go(tab.dataset.aiTab);
    const el = e.target.closest('[data-ai]');
    if (!el || el.tagName === 'SELECT' || el.type === 'checkbox') return;
    if (actions[el.dataset.ai]) actions[el.dataset.ai](el);
  });
  sec.addEventListener('input', e => { if (/^aiT_/.test(e.target.id || '')) refreshAssignForm(e.target.id); });
  sec.addEventListener('change', e => {
    if (/^aiT_(school|grade|class)$/.test(e.target.id || '')) refreshAssignForm(e.target.id);
    const el = e.target.closest('[data-ai]');
    if (el && changeActions[el.dataset.ai]) changeActions[el.dataset.ai](el);
  });
}

const STYLE = `
#section-ailab .ai-btns { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
#section-ailab .ai-sub { font-size: .8rem; color: var(--sub); }
#section-ailab p.ai-sub { max-width: 80ch; }
/* 넓은 화면: 끝없이 늘이지 않고 옆 칸으로 — 배정 폼|배정 목록, 모둠 없는 학생|모둠 카드, 결과 카드 여러 열 */
#section-ailab .ag-q { max-width: 26rem; }
#section-ailab .ai-projs { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 36rem), 1fr)); gap: 0 18px; align-items: start; }
@media (min-width: 1280px) {
  #section-ailab .ai-lay { display: grid; grid-template-columns: minmax(0, 52rem) minmax(0, 1fr); gap: 0 18px; align-items: start; }
  #section-ailab .ai-lay.side { grid-template-columns: minmax(18rem, 24rem) minmax(0, 1fr); }
  #section-ailab .ai-lay.side .ai-free { position: sticky; top: 26px; max-height: calc(100vh - 52px); overflow-y: auto; }
  #section-ailab .ai-lay.side .ai-pairs { margin-top: 0; }
}
#section-ailab .ai-asg { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 12px 0; border-top: 1px solid var(--border-card); }
#section-ailab .ai-asg:first-of-type { border-top: 0; }
#section-ailab .ai-chips { display: flex; flex-wrap: wrap; gap: 6px; }
#section-ailab .ai-chip { border: 1px solid var(--border-card); background: var(--glass); border-radius: 999px; padding: 6px 12px; cursor: pointer; font: inherit; font-size: .85rem; color: var(--text); }
#section-ailab .ai-chip.on { background: var(--accent); color: #fff; border-color: transparent; }
#section-ailab .ai-pairs, #section-ailab .ai-board { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
#section-ailab .ai-pair, #section-ailab .ai-bcard { background: var(--glass-strong); border: 1px solid var(--border-card); border-radius: 14px; padding: 12px; display: flex; flex-direction: column; gap: 6px; font-size: .88rem; }
#section-ailab .ai-bcard.help { background: rgba(255,193,7,.16); }
#section-ailab .ai-board:fullscreen { background: var(--bg); padding: 24px; overflow: auto; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); align-content: start; }
#section-ailab .ai-pair-h { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
#section-ailab .ai-step { font-size: .8rem; font-weight: 700; color: var(--accent); }
#section-ailab .ai-mem { display: flex; align-items: center; gap: 6px; }
#section-ailab .ai-mem span { flex: 1; }
#section-ailab .ai-star { border: 0; background: none; font-size: 18px; cursor: pointer; color: var(--border-card); -webkit-text-stroke: 1px var(--sub); }
#section-ailab .ai-star.on { color: #ffb800; -webkit-text-stroke: 0; }
#section-ailab .ai-x { border: 0; background: none; font-size: 18px; cursor: pointer; color: var(--sub); }
#section-ailab .ai-add, #section-ailab .ai-lead { padding: 4px 8px; font-size: .8rem; width: auto; }
#section-ailab .ai-lc { display: flex; flex-wrap: wrap; gap: 4px; }
#section-ailab .ai-lc span { background: var(--glass); border-radius: 999px; padding: 1px 8px; font-size: .78rem; }
#section-ailab .ai-lc span.low { color: #e53935; font-weight: 700; }
#section-ailab .ai-table { width: 100%; border-collapse: collapse; font-size: .85rem; margin: 8px 0; }
#section-ailab .ai-table th, #section-ailab .ai-table td { padding: 6px 8px; border-bottom: 1px solid var(--border-card); text-align: left; vertical-align: top; }
#section-ailab .ai-tr { display: inline-flex; align-items: center; gap: 4px; font-size: .75rem; margin: 2px 6px 2px 0; }
#section-ailab .ai-tr input { width: 110px; padding: 4px 6px; }
#section-ailab .ai-proj > div { margin: 6px 0; font-size: .9rem; }
#section-ailab .ai-eval { background: var(--glass); border-radius: 10px; padding: 8px 10px; margin: 6px 0; }
#section-ailab .ai-h { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 4px; }
#section-ailab .ai-h h2 { margin: 0; }
#section-ailab .ai-sec { padding: 14px 0; border-top: 1px solid var(--border-card); display: flex; flex-direction: column; gap: 8px; }
#section-ailab .ai-sec:first-of-type { border-top: 0; }
#section-ailab .ai-sec-t { font-size: .8rem; font-weight: 700; color: var(--sub); }
#section-ailab .ai-row3 { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 8px; }
#section-ailab .ai-nums { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
@media (max-width: 700px) { #section-ailab .ai-nums { grid-template-columns: repeat(2, 1fr); } #section-ailab .ai-row3 { grid-template-columns: 1fr 1fr; } #section-ailab .ai-row3 select:first-child { grid-column: 1 / -1; } }
#section-ailab .ai-field { display: flex; flex-direction: column; gap: 4px; background: var(--glass); border: 1px solid var(--border-card); border-radius: 12px; padding: 10px; }
#section-ailab .ai-field > span:first-child { font-size: .85rem; font-weight: 700; }
#section-ailab .ai-field small { font-size: .72rem; color: var(--sub); }
#section-ailab .ai-numwrap { display: flex; align-items: center; gap: 6px; }
#section-ailab .ai-numwrap input { width: 72px; padding: 6px 8px; text-align: right; }
#section-ailab .ai-numwrap em { font-style: normal; font-size: .85rem; color: var(--sub); white-space: nowrap; }
#section-ailab .ai-foot { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding-top: 14px; border-top: 1px solid var(--border-card); }
#section-ailab .ai-pill { display: inline-block; background: var(--glass); border: 1px solid var(--border-card); border-radius: 999px; padding: 1px 8px; margin: 2px 0; }
#section-ailab .ai-pill.warn, #section-ailab .ai-warn { color: #e65100; border-color: #e65100; }
#section-ailab .ai-group { padding: 10px 0; border-top: 1px solid var(--border-card); }
#section-ailab .ai-group:first-of-type { border-top: 0; }
#section-ailab .ai-group-h { margin-bottom: 4px; }
#section-ailab .ai-group .ai-asg { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 10px; padding: 8px 10px; border: 0; border-radius: 10px; }
#section-ailab .ai-group .ai-asg:hover { background: var(--glass); }
#section-ailab .ai-asg-c { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
#section-ailab .ai-seg { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
#section-ailab .ai-opt { display: flex; gap: 8px; align-items: flex-start; border: 1px solid var(--border-card); border-radius: 12px; padding: 10px; cursor: pointer; background: var(--glass); }
#section-ailab .ai-opt:has(input:checked) { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent) inset; }
#section-ailab .ai-opt span { display: flex; flex-direction: column; gap: 2px; font-size: .85rem; }
#section-ailab .ai-opt small { font-size: .74rem; color: var(--sub); }
#section-ailab .ai-cover { display: flex; gap: 12px; align-items: flex-start; flex-wrap: wrap; margin-top: 6px; }
#section-ailab .ai-cover img { max-width: 220px; max-height: 130px; border-radius: 10px; object-fit: cover; }
#section-ailab .ai-seg3 { grid-template-columns: repeat(3, 1fr); }
@media (max-width: 700px) { #section-ailab .ai-seg3 { grid-template-columns: 1fr; } }
#section-ailab .ai-camup { display: block; margin-top: 4px; line-height: 1.5; }
#section-ailab .ai-assign[data-kind="table"] .ai-img, #section-ailab .ai-assign:not([data-kind="table"]) .ai-tbl, #section-ailab .ai-assign[data-kind="text"] .ai-photo { display: none; }
#section-ailab .ai-assign i.k-img, #section-ailab .ai-assign i.k-txt { font-style: normal; }
#section-ailab .ai-assign:not([data-kind="text"]) .ai-txtsec { display: none; }
#section-ailab .ai-assign[data-kind="text"] i.k-img, #section-ailab .ai-assign:not([data-kind="text"]) i.k-txt { display: none; }
#section-ailab .ai-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
@media (max-width: 700px) { #section-ailab .ai-row2 { grid-template-columns: 1fr; } }
#section-ailab .ai-sample { flex: 1 1 280px; width: auto; }
#section-ailab .ai-tbl .table-wrap { max-height: 220px; overflow: auto; }
#section-ailab .ai-del:hover { color: #c62828; }
@media (max-width: 700px) { #section-ailab .ai-group .ai-asg { grid-template-columns: 1fr auto; } #section-ailab .ai-group .ai-asg .ai-btns { grid-column: 1 / -1; } }
#aiToast { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); z-index: 9999; display: flex; flex-direction: column; gap: 6px; align-items: center; }
#aiToast .ai-t { background: #222; color: #fff; padding: 9px 16px; border-radius: 999px; font-size: .88rem; }
#aiToast .ai-t.err { background: #c62828; } #aiToast .ai-t.ok { background: #2e7d32; }
`;

let _inited = false;
window.AiAdmin = {
  async show() {
    await window.AdminAuth.ready;
    if (!window.AdminAuth.isValid()) return;
    if (!_inited) {
      _inited = true;
      const st = document.createElement('style'); st.textContent = STYLE; document.head.appendChild(st);
      bind();
    }
    $('aiPane').innerHTML = '<div class="empty-state">불러오는 중...</div>';
    await guard(loadBase);
    watchPairs();
    render();
    if (S.tab === 'pairs') { await guard(loadStudents); render(); }
    if (S.tab === 'results') { await guard(loadResults); render(); }
  },
};
