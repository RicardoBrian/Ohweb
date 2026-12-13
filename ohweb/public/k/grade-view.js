// 반별 채점 화면(PLATFORM-DESIGN §8.31·§8.54 조각 10): grade.html 의 화면 전부를 "붙여 쓸 수 있게" 뺀 것.
// grade.html 은 이 모듈을 자기 페이지에 붙이고(머리만 직접), 과목 화면(course.html #score=평가ID&c=반&s=학생)도 같은 모듈을 [평가] 안에 붙인다 — 복붙 없음.
import { esc, toast, $, chip, db, collection, doc, getDoc, getDocs, setDoc, updateDoc, query, where, serverTimestamp, writeBatch } from './k.js?v=1203';
import { arrayUnion, arrayRemove } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1136';
import * as SC from '../score-core.js';
import { sourcesOf, sourceLabel, autoData, clearAutoCache, renderSource, setSourceCourse } from '../score-sources.js?v=20261213';
import { autoAll, ruleOf } from '../score-auto.js?v=20261129d';
import { examCriteria, syncExamToScore, examWarn } from '../exam-score-sync.js';
import * as G from './grade-core.js?v=1';
import { auth } from '../firebase-config.js';
import { SCORE_GAS_URL } from '../score-config.js';
import { openViewer, fileKind, objectUrl } from '../score-viewer.js';
import { box, commitOps, BOX_CSS, assessForm, classesOf, download, readRows } from './assess-form.js?v=2';

export const GRADE_VIEW_CSS = `
  .k-page.wide { max-width: 1440px; }
  .g-crumb { font: 400 13px/20px var(--font-sans); color: var(--ink-2); margin: 0 0 4px; }
  .g-crumb a { color: inherit; }
  .k-page__head a { color: inherit; }
  input[type=checkbox] { accent-color: var(--accent); }
  .g-ded { display: flex; flex-wrap: wrap; gap: 6px; }
  .g-ded button { border: 1px solid var(--line, rgba(0,0,0,.12)); background: transparent; border-radius: 999px; padding: 4px 10px; font: 400 13px/18px var(--font-sans); color: var(--ink-2); cursor: pointer; }
  .g-ded button[aria-pressed="true"] { background: var(--warn-soft, #f5ecd3); border-color: transparent; color: var(--warn, #7c5a0c); }
  .g-title { display: flex; align-items: center; gap: var(--space-2); }
  .g-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin: var(--space-3) 0 var(--space-4); }
  .g-bar .sp { flex: 1; }
  .g-bar .k-tabs { border-bottom: 0; }
  .g-disp { display: inline-block; min-width: 18px; margin-left: 4px; padding: 0 5px; border-radius: 9px; background: var(--warn, #b45309); color: #fff; font: 600 11px/18px var(--font-sans); text-align: center; }
  .g-file { margin-bottom: var(--space-3); }
  .g-pre { white-space: pre-wrap; margin: 0; font: 400 13px/20px var(--font-mono, monospace); }
  .g-dispute { padding: var(--space-3) 0; border-bottom: 1px solid var(--line, rgba(0,0,0,.08)); }
  .g-dispute h3 { display: flex; justify-content: space-between; margin: 0 0 6px; font: 600 14px/20px var(--font-sans); }
  .g-dispute.open h3 { color: var(--warn, #b45309); }
  .g-dispute p { margin: 0 0 8px; white-space: pre-wrap; font: 400 14px/22px var(--font-sans); }
  .g-job { font: 400 13px/20px var(--font-sans); color: var(--ink-2); }
  .g-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 560px); gap: var(--space-5); align-items: start; }
  @media (max-width: 1100px) { .g-cols { grid-template-columns: minmax(0, 1fr); } }
  .g-tbl-wrap { overflow-x: auto; }
  .g-tbl td, .g-tbl th { white-space: nowrap; }
  .g-tbl th.c { text-align: center; font-variant-numeric: tabular-nums; }
  .g-tbl th.c small { display: block; font: 400 11px/14px var(--font-sans); color: var(--ink-3); max-width: 96px; overflow: hidden; text-overflow: ellipsis; margin: 0 auto; }
  .g-tbl td.c { text-align: center; font-variant-numeric: tabular-nums; }
  .g-tbl tbody tr { cursor: pointer; }
  .g-tbl tr[aria-selected="true"] td { background: var(--accent-soft); }
  .g-tbl td.c.sug { color: var(--ink-3); } .g-tbl td.c.sug span { border-bottom: 1px dashed currentColor; }
  .g-tbl td.c.todo { color: var(--warn-ink, #8a5a00); font-weight: 600; }
  .g-tbl td.c.draft { color: var(--accent-ink); font-weight: 600; }
  .g-tbl td.tot { font-weight: 600; font-variant-numeric: tabular-nums; }
  .g-side { position: sticky; top: 12px; max-height: calc(100vh - 24px); overflow: auto; border-left: 1px solid var(--line); padding-left: var(--space-4); }
  @media (max-width: 1100px) { .g-side { position: static; max-height: none; border-left: 0; padding-left: 0; } }
  .g-who { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-2); }
  .g-who h2 { font: 600 19px/28px var(--font-sans); margin: 0; flex: 1; }
  .g-src { margin: 0 0 var(--space-4); }
  .g-src .k-tabs { margin-bottom: var(--space-2); }
  .g-src .ss-body { height: 380px; border: 1px solid var(--line); border-radius: var(--radius, 8px); padding: 10px 12px; overflow: auto; }
  .g-src .ss-body.frame { padding: 0; overflow: hidden; }
  .g-it { padding: var(--space-3) 0; border-top: 1px solid var(--line); }
  .g-it h3 { font: 600 14px/22px var(--font-sans); margin: 0 0 4px; display: flex; gap: 6px; align-items: baseline; }
  .g-it h3 .pt { margin-left: auto; font-variant-numeric: tabular-nums; color: var(--ink-2); font-weight: 500; }
  .g-auto { list-style: none; margin: 0 0 6px; padding: 0; font: 400 13px/20px var(--font-sans); color: var(--ink-2); }
  .g-auto .y { color: var(--ok-ink, #1d6b3a); } .g-auto .n { color: var(--danger); } .g-auto .q { color: var(--warn-ink, #8a5a00); }
  .g-ai { font: 400 13px/20px var(--font-sans); color: var(--ink-2); margin: 0 0 6px; }
  .g-ai b { color: var(--ink); }
  .g-lv { display: grid; gap: 4px; margin: 0 0 6px; }
  .g-lv button { appearance: none; display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 8px; align-items: start; text-align: left; padding: 6px 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface, #fff); font: 400 13px/19px var(--font-sans); color: var(--ink); cursor: pointer; }
  .g-lv button b { font-variant-numeric: tabular-nums; }
  .g-lv button[aria-pressed="true"] { border-color: var(--accent); background: var(--accent-soft); }
  .g-lv button.sug { border-style: dashed; border-color: var(--ink-3); }
  .g-lv button .tag { font: 500 11px/19px var(--font-sans); color: var(--ink-3); }
  .g-row { display: flex; gap: 6px; align-items: center; }
  .g-row .k-input { height: 32px; font-size: 14px; }
  .g-row .sc { width: 72px; }
  .g-ans { white-space: pre-wrap; overflow-wrap: anywhere; font: 400 14px/22px var(--font-sans); background: var(--surface-2); border-radius: 8px; padding: 8px 10px; margin: 0 0 6px; }
  .g-ans .ko { display: block; margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--line); color: var(--ink-2); }
  .g-ans .ko::before { content: '한국어 '; font: 600 11px/1 var(--font-sans); color: var(--ink-3); }
  .g-foot { position: sticky; bottom: 0; background: var(--bg, #fff); padding: var(--space-3) 0; border-top: 1px solid var(--line); display: grid; gap: var(--space-2); }
  .g-foot .k-textarea { min-height: 52px; font-size: 13px; }
  .g-note { font: 400 12px/18px var(--font-sans); color: var(--ink-3); margin: 0; }
` + BOX_CSS;
let cssIn = false, ctl = null;
// 붙여 둔 것 걷어내기(키보드 단축키·떠나기 경고·AI 진행 확인)
export function unmountGrade() { ctl?.abort(); ctl = null; }
// embedded: 과목 화면 안. onUrl(cls, sel): 주소 맞추기, reload(): 다시 그리기, goList(): 평가 목록으로, listHref: 목록 링크, courseId: 과목(머리·링크용)
export async function mountGrade(root, { aid, cls: cls0 = '', sel: sel0 = '', courseId = '', embedded = false, listHref = 'grades.html', onUrl = () => {}, reload = () => location.reload(), goList = () => { location.href = 'grades.html'; } } = {}) {
  unmountGrade(); ctl = new AbortController(); const signal = ctl.signal;
  if (!cssIn) { document.head.insertAdjacentHTML('beforeend', `<style>${GRADE_VIEW_CSS}</style>`); cssIn = true; }
  const aSnap = aid ? await getDoc(doc(db, 'score_assessments', aid)) : null;
if (!aSnap?.exists()) { root.innerHTML = `<h1 class="t-display">채점</h1><p class="k-muted">평가를 찾지 못했습니다. 과목 [평가] 탭에서 여세요.</p>`; return; }
const A = { id: aid, ...aSnap.data() };
const crits = A.criteria || [];
const isExam = A.source?.type === 'exam' && !!A.source.examId;
const srcTypes = sourcesOf(A).map(s => s.type);
const viewSrcs = sourcesOf(A).filter(s => s.type !== 'exam'); // 시험 답은 채점 칸에 바로 보인다

// ── 불러오기 ──
const classKeys = (A.classKeys || []).slice();
const schools = [...new Set(classKeys.map(k => k.split('__')[0]))];
const stuAll = (await Promise.all(schools.map(s => getDocs(query(collection(db, 'students'), where('schoolName', '==', s))))))
  .flatMap(q => q.docs.map(d => ({ id: d.id, ...d.data() }))).filter(s => !s.isTester); // 깍두기(isTester, 반마다 30번 — 선생님 테스트용)는 평가·기록 명단에서 뺀다
const byClass = {};
stuAll.forEach(s => { const k = SC.classKey(s.schoolName, s.grade, s.class); if (classKeys.includes(k)) (byClass[k] ||= []).push(s); });
Object.values(byClass).forEach(l => l.sort((x, y) => (Number(x.number) || 0) - (Number(y.number) || 0)));
const studentById = Object.fromEntries(stuAll.map(s => [s.id, s]));
const results = {}, drafts = new Map(), noteDrafts = new Map(), auto = new Map();
let notes = {}, aiSugs = {}, course = null;
const [rSnap, nSnap, aiSnap] = await Promise.all([
  getDocs(query(collection(db, 'score_results'), where('assessmentId', '==', aid))),
  getDoc(doc(db, 'score_notes', aid)).catch(() => null), getDoc(doc(db, 'score_ai', aid)).catch(() => null)]);
rSnap.docs.forEach(d => { const r = d.data(); results[r.studentId] = r; });
notes = (nSnap?.exists() && nSnap.data().notes) || {};
aiSugs = (aiSnap?.exists() && aiSnap.data().sugs) || {};
const dedItems = isExam ? [] : await getDocs(query(collection(db, 'score_templates'), where('subject', '==', A.subject || ''))).then(q => q.docs[0]?.data().items || []).catch(() => []);
if (A.plan?.courseId || courseId) course = await getDoc(doc(db, 'courses', courseId || A.plan.courseId)).then(d => d.exists() ? { id: d.id, ...d.data() } : null).catch(() => null);
setSourceCourse(course?.id || '');

// 시험: 문항·진행·답
const EX = { exam: null, questions: [], spec: null, progs: {}, rows: {} };
async function loadExam() {
  const examId = A.source.examId, asIds = A.source.asIds || [];
  const [e, q] = await Promise.all([getDoc(doc(db, 'exams', examId)), getDocs(query(collection(db, 'exam_questions'), where('examId', '==', examId)))]);
  EX.exam = e.exists() ? e.data() : {}; EX.questions = q.docs.map(d => ({ id: d.id, ...d.data() }));
  EX.spec = examCriteria(EX.exam, EX.questions); EX.progs = {}; EX.rows = {};
  for (const asId of asIds) {
    const [ps, rs] = await Promise.all([getDocs(query(collection(db, 'exam_progress'), where('asId', '==', asId))), getDocs(query(collection(db, 'exam_results'), where('asId', '==', asId)))]);
    ps.docs.forEach(d => { const p = { id: d.id, ...d.data() }; if (p.status !== 'submitted') return; p._sid = p.studentId || d.id.split('_').slice(1).join('_'); EX.progs[p._sid] = p; });
    rs.docs.forEach(d => { const r = { docId: d.id, ...d.data() }; (EX.rows[r.studentId] ||= []).push(r); });
  }
}
if (isExam) await loadExam();
// 수행평가 칸 제출(§8.40): 작업 출처(work)마다 학생 work 의 낸 시각·늦음·횟수. 하나라도 냈으면 그 출처는 수행평가 칸으로 보고 '안 냄'도 표시한다.
const SUBS = [];
for (const s of sourcesOf(A).filter(x => x.type === 'work' && x.lessonId && x.blockId)) {
  const q = await getDocs(query(collection(db, 'work'), where('lessonId', '==', s.lessonId), where('blockId', '==', s.blockId))).catch(() => null);
  const by = {}; q?.docs.forEach(d => { const w = d.data(); by[w.studentId] = w; });
  if (Object.values(by).some(w => w.submittedAt)) SUBS.push({ label: sourceLabel(s), by });
}
const subChip = sid => SUBS.map(({ label, by }) => { const w = by[sid], pre = SUBS.length > 1 ? label + ' ' : '';
  if (!w?.submittedAt) return chip('', pre + '안 냄');
  const at = fmtAt(w.submittedAt), again = w.submitCount > 1 ? ` · ${w.submitCount}번째` : '';
  return `<span title="낸 시각 ${esc(at)}${esc(again)}${w.updatedAt > w.submittedAt ? ' · 낸 뒤 고침' : ''}">${w.late ? chip('warn', pre + '늦게 냄') : chip('ok', pre + '냄')}</span>`; }).join('');

let cls = classKeys.includes(cls0) ? cls0 : classKeys.find(k => (byClass[k] || []).length) || classKeys[0] || '';
let sel = sel0 || '', srcTab = 0;
const students = () => byClass[cls] || [];
let onlyDisp = false; // [이의신청만]
const shown = () => onlyDisp ? students().filter(s => results[s.id]?.dispute) : students();
const dispOpen = k => (byClass[k] || []).filter(s => results[s.id]?.dispute && !results[s.id].dispute.checked).length;
const tsMs = t => !t ? 0 : t.toMillis ? t.toMillis() : t.seconds ? t.seconds * 1000 : (Date.parse(t) || 0);
const fmtAt = t => { const ms = tsMs(t); return ms ? new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; };
const clsLabel = k => { const [s, g, c] = String(k).split('__'); return `${(g || '').replace('g', '')}학년 ${(c || '').replace('c', '')}반`; };

// ── 값 ──
const valueOf = sid => drafts.get(sid) || G.valueOf(results[sid], crits);
const examCellsOf = sid => isExam ? G.examCells(EX.rows[sid] || [], EX.spec.slotOf, crits.length) : [];
const examEdit = new Map(); // docId → {score, feedback, aiApplied}
function autoRes(sid) {
  const ai = aiSugs[sid] || {};
  return autoAll(A, srcTypes, auto.get(sid) || {})
    .map(r => (r.rule && r.rule !== 'checks' && !auto.has(sid)) ? { ...r, checks: [], suggest: null, pending: true } : r)
    .map((r, i) => { const g = ai[i]; if (!g) return r; const lv = g.level != null && crits[i]?.levels?.[g.level] ? g.level : null; return r.suggest == null && lv != null ? { ...r, suggest: lv, ai: g } : { ...r, ai: g }; });
}
function rowState(sid) {
  if (isExam) { const st = G.examStateOf(EX.progs[sid], EX.rows[sid] || []); return { state: st === 'published' || st === 'ready' ? 'done' : st === 'todo' ? 'part' : 'none', published: st === 'published', exam: st }; }
  return { state: G.progressOf(results[sid] ? valueOf(sid) : (drafts.get(sid) || null)), published: !!results[sid]?.published };
}

// ── 그리기 ──
root.innerHTML = `<div class="k-page__head">
  <p class="g-crumb">${embedded && course ? `<a href="course.html?id=${encodeURIComponent(course.id)}#assess" data-view="grade">채점</a> · <a href="${listHref}" data-gs="list">평가 목록</a>` : `<a href="${listHref}">채점</a>${course ? ` · <a href="course.html?id=${encodeURIComponent(course.id)}#assess">${esc(course.name)} · 평가</a>` : ''}`} · ${isExam ? '시험에서 온 평가' : '수행평가'}</p>
  <h1 class="t-display g-title">${esc(A.title)} <button class="k-ibtn" id="b-edit" data-tip="평가 고치기(이름·요소·기본점수·반)·지우기" aria-label="평가 고치기">${icon('pencil', 18)}</button></h1>
  <p class="k-muted" style="margin:0">만점 ${esc(A.maxScore ?? SC.sumMax(crits))}${SC.hasBase(A.baseScore) ? ` · 기본점수 ${esc(A.baseScore)}` : ''} · 요소 ${crits.length}개
${isExam ? ` · <a href="${course ? `course.html?id=${encodeURIComponent(course.id)}#grade=` : '../admin.html#grade='}${encodeURIComponent(A.source.examId)}">시험 채점</a>(채점 기준·문항)` : ''}</p></div>
  <div class="g-bar"><div class="k-tabs" role="tablist" id="cls"></div><span class="sp"></span><span class="g-job" id="job"></span>
    <span id="acts"></span></div>
  <div class="g-cols"><div class="g-tbl-wrap"><table class="k-table g-tbl"><thead id="th"></thead><tbody id="tb"></tbody></table></div>
    <aside class="g-side" id="side" aria-label="학생 채점"><p class="k-muted">학생을 고르세요. ←/→로 앞뒤 학생.</p></aside></div>`;

function paintBar() {
  $('#cls').innerHTML = classKeys.map(k => {
    const l = byClass[k] || [], sm = G.classSummary(l.map(s => rowState(s.id)));
    return `<button class="k-tab" role="tab" data-cls="${esc(k)}" aria-selected="${k === cls}">${esc(clsLabel(k))} <span class="k-count">${sm.done}/${sm.total}</span>${dispOpen(k) ? `<span class="g-disp" data-tip="확인 안 한 이의신청">${dispOpen(k)}</span>` : ''}</button>`;
  }).join('');
  const pub = isExam ? students().some(s => EX.progs[s.id]?.needsManual === false) : (A.publishedClasses || []).includes(cls);
  const ready = isExam ? students().filter(s => rowState(s.id).exam === 'ready').length : 0;
  const canAuto = !isExam && crits.some(c => { const r = ruleOf(c, srcTypes); return r && r !== 'checks'; });
  const canAiForm = !isExam && srcTypes.includes('form') && crits.some(c => c.levels?.length);
  const canAiExam = isExam && EX.questions.some(q => q.type === 'sa' || q.type === 'essay');
  const nDisp = students().filter(s => results[s.id]?.dispute).length;
  if (!nDisp) onlyDisp = false;
  $('#acts').innerHTML = [
    nDisp ? `<button class="k-btn ${onlyDisp ? 'k-btn--primary' : 'k-btn--ghost'}" id="b-disp" aria-pressed="${onlyDisp}">이의신청만 ${nDisp}</button>` : '',
    isExam ? `<button class="k-btn k-btn--ghost" id="b-resync" data-tip="공개한 학생의 시험 점수를 점수 확인과 다시 맞춥니다">다시 맞추기</button>` : `<button class="k-ibtn" id="b-drive" data-tip="제출물 연결 — 구글 드라이브 폴더의 제출 파일을 학번으로 학생에게 붙입니다" aria-label="제출물 연결">${icon('link', 18)}</button>`,
    !isExam ? `<button class="k-ibtn" id="b-file" data-tip="점수 파일 — CSV·엑셀로 내려받거나 한꺼번에 올립니다" aria-label="점수 파일">${icon('upload', 18)}</button>` : '',
    canAuto ? `<button class="k-btn" id="b-auto">${icon('check', 16)} 자동 확인</button>` : '',
    !isExam && crits.some(c => c.levels?.length) && (canAuto || canAiForm) ? '<button class="k-btn k-btn--ghost" id="b-fill">빈 칸에 제안 넣기</button>' : '',
    canAiForm || canAiExam ? `<button class="k-btn" id="b-ai">${icon('ai', 16)} AI 제안</button>` : '',
    isExam ? `<button class="k-btn k-btn--primary" id="b-pub" ${ready ? '' : 'disabled'}>공개 ${ready ? ready + '명' : ''}</button>`
      : `<button class="k-btn ${pub ? '' : 'k-btn--primary'}" id="b-pub">${pub ? '공개 취소' : '이 반 공개'}</button>`,
  ].join(' ');
}
function paintTable() {
  $('#th').innerHTML = `<tr><th class="num">번호</th><th>이름</th>${crits.map((c, i) => `<th class="c" title="${esc(c.label)} (${esc(c.max)}점)">${SC.circled(i)}<small>${esc(c.label)}</small></th>`).join('')}<th class="num">합계</th><th>상태</th></tr>`;
  $('#tb').innerHTML = shown().map(rowHtml).join('') || `<tr><td colspan="${crits.length + 4}" class="k-muted">${onlyDisp ? '이의신청이 없습니다.' : '이 반 학생이 없습니다.'}</td></tr>`;
}
function rowHtml(s) {
  const sid = s.id, rs = rowState(sid);
  let cells, total, st;
  if (isExam) {
    const cs = examCellsOf(sid), p = EX.progs[sid];
    cells = cs.map(r => { if (!r) return '<td class="c k-muted">–</td>'; const e = examEdit.get(r.docId); const done = G.examDone(r, p);
      return `<td class="c ${e ? 'draft' : done ? '' : 'todo'}">${e ? esc(e.score) : done ? esc(r.score ?? 0) : '채점'}</td>`; }).join('');
    total = p ? cs.reduce((n, r) => n + (r ? (examEdit.get(r.docId)?.score ?? G.examFinalScore(r)) : 0), 0) : '';
    st = !p ? chip('', '안 봄') : rs.exam === 'published' ? chip('done', '공개') : rs.exam === 'ready' ? chip('ok', '공개만 남음') : chip('warn', '채점 남음');
  } else {
    const v = valueOf(sid), ar = auto.has(sid) || aiSugs[sid] ? autoRes(sid) : [], dr = drafts.has(sid);
    cells = crits.map((c, i) => { const it = v.items?.[i];
      if (it?.score != null) return `<td class="c ${dr ? 'draft' : ''}">${esc(it.score)}</td>`;
      const g = ar[i]?.suggest; return g != null && c.levels?.[g] ? `<td class="c sug" title="제안"><span>${esc(c.levels[g].score)}</span></td>` : '<td class="c k-muted">·</td>'; }).join('');
    total = v.score ?? '';
    st = `${v.status !== 'normal' ? chip('warn', SC.statusLabel(v.status)) : ''}${v.deductions.length ? chip('', '감점 ' + v.deductions.map(d => d.code).join(' ')) : ''}${rs.published ? chip('done', '공개') : ''}${dr ? chip('accent', '저장 안 함') : ''}`;
  }
  const d = results[sid]?.dispute;
  if (d) st = (d.checked ? chip('', '이의 확인함') : chip('warn', '이의신청')) + st;
  if (SUBS.length) st = subChip(sid) + st;
  return `<tr data-sid="${esc(sid)}" aria-selected="${sid === sel}"><td class="num">${esc(s.number)}</td><td>${esc(s.name)}</td>${cells}<td class="num tot">${esc(total)}</td><td>${st}</td></tr>`;
}
const refreshRow = sid => { const tr = $(`#tb tr[data-sid="${CSS.escape(sid)}"]`), s = students().find(x => x.id === sid); if (tr && s) tr.outerHTML = rowHtml(s); };

// ── 오른쪽: 학생 하나 ──
function paintSide() {
  const s = shown().find(x => x.id === sel);
  if (!s) { $('#side').innerHTML = '<p class="k-muted">학생을 고르세요. ←/→로 앞뒤 학생.</p>'; return; }
  const i = shown().indexOf(s);
  const head = `<div class="g-who"><button class="k-ibtn" data-go="-1" ${i ? '' : 'disabled'} data-tip="앞 학생 (←)" aria-label="앞 학생">‹</button><h2>${esc(s.number)}번 ${esc(s.name)}</h2>
    <a class="k-ibtn" href="${course ? `course.html?id=${encodeURIComponent(course.id)}#rec&s=${encodeURIComponent(s.id)}` : `record.html?s=${encodeURIComponent(s.id)}`}" data-tip="학생 기록장" aria-label="학생 기록장">${icon('history', 18)}</a>
    <button class="k-ibtn" data-go="1" ${shown()[i + 1] ? '' : 'disabled'} data-tip="다음 학생 (→)" aria-label="다음 학생">›</button></div>`;
  const files = results[s.id]?.files || [], tabs = [...viewSrcs.map(sourceLabel), ...(files.length ? [`제출 파일 ${files.length}`] : [])];
  if (srcTab >= tabs.length) srcTab = 0;
  const src = tabs.length ? `<div class="g-src"><div class="k-tabs" role="tablist">${tabs.map((x, k) => `<button class="k-tab" role="tab" data-src="${k}" aria-selected="${k === srcTab}">${esc(x)}</button>`).join('')}</div><div class="ss-body" id="srcbody"></div></div>` : '';
  $('#side').innerHTML = head + dispHtml(s) + src + (isExam ? examItems(s) : items(s)) + foot(s);
  if (tabs.length) { const b = $('#srcbody'); b.innerHTML = '<p class="ss-msg">불러오는 중…</p>'; Promise.resolve().then(() => srcTab < viewSrcs.length ? renderSource(b, viewSrcs[srcTab], s) : renderFiles(b, s)).catch(e => { if (b.isConnected) b.innerHTML = `<p class="ss-msg">불러오지 못했습니다: ${esc(e.message)}</p>`; }); }
  if (isExam) translateAnswers(s.id);
}
// 이의신청 — 처리는 직접(오프라인). 여기서는 내용을 보고 '확인함'만 표시한다(옛 화면과 같은 dispute.checked).
function dispHtml(s) {
  const d = results[s.id]?.dispute; if (!d) return '';
  return `<section class="g-dispute ${d.checked ? '' : 'open'}"><h3>이의신청<span class="pt">${esc(fmtAt(d.at))}</span></h3><p>${esc(d.text || '')}</p>
    <div class="g-row"><button class="k-btn ${d.checked ? 'k-btn--ghost' : 'k-btn--primary'} k-btn--sm" id="b-dispok">${d.checked ? '확인 취소' : '확인함'}</button>
    <span class="g-note">처리는 직접 해 주세요. 점수를 고치면 학생에게 바로 보이고 이전 값은 이력에 남습니다.</span></div></section>`;
}
async function toggleDispute(sid) {
  const r = results[sid]; if (!r?.dispute) return;
  const v = !r.dispute.checked;
  await updateDoc(doc(db, 'score_results', SC.resultId(aid, sid)), { 'dispute.checked': v });
  r.dispute.checked = v; paintBar(); refreshRow(sid); paintSide();
}
function items(s) {
  const v = valueOf(s.id), ar = autoRes(s.id);
  return crits.map((c, i) => {
    const it = v.items?.[i] || {}, r = ar[i] || {}, on = G.chosenLevel(c, it), sug = r.suggest ?? -1;
    const checks = (r.checks || []).length ? `<ul class="g-auto">${r.checks.map(x => `<li class="${x.pass === true ? 'y' : x.pass === false ? 'n' : 'q'}">${x.pass === true ? '✓' : x.pass === false ? '✗' : '?'} ${esc(x.item)}${x.note ? ` — ${esc(x.note)}` : ''}</li>`).join('')}</ul>` : (r.pending ? '<p class="g-note">[자동 확인]을 누르면 제출물을 세어 수준을 제안합니다.</p>' : '');
    const ai = r.ai ? `<p class="g-ai"><b>AI${r.ai.flag ? ' (확인 필요)' : ''}</b> ${esc(r.ai.reason || '')}${r.ai.flagReason ? ` — ${esc(r.ai.flagReason)}` : ''}</p>` : '';
    const lv = c.levels?.length ? `<div class="g-lv">${c.levels.map((l, k) => `<button type="button" data-lv="${i}:${k}" aria-pressed="${k === on}" class="${k === sug ? 'sug' : ''}"><b>${esc(l.score)}점</b><span>${esc(l.desc)}</span><span class="tag">${k === sug ? (r.ai && sug === r.ai.level ? 'AI 제안' : '제안') : ''}</span></button>`).join('')}</div>` : '';
    return `<section class="g-it"><h3>${SC.circled(i)} ${esc(c.label)}<span class="pt">${it.score ?? '–'} / ${esc(c.max)}</span></h3>${checks}${ai}${lv}
      <div class="g-row"><input class="k-input sc" type="number" min="0" max="${esc(c.max)}" step="any" data-sc="${i}" value="${it.score ?? ''}" aria-label="${SC.circled(i)} 점수" placeholder="점수"><input class="k-input" style="flex:1" data-rs="${i}" value="${esc(it.reason || '')}" aria-label="${SC.circled(i)} 사유" placeholder="사유(학생에게 보임)"></div></section>`;
  }).join('');
}
function examItems(s) {
  const p = EX.progs[s.id];
  if (!p) return `<p class="k-muted">이 학생은 시험을 내지 않았습니다. 공개할 때 "미제출"로 들어갑니다(기본점수는 옛 화면에서).</p>`;
  const warn = examWarn(p);
  return (warn ? `<p class="g-ai"><b>${esc(warn)}</b></p>` : '') + examCellsOf(s.id).map((r, i) => {
    const c = crits[i];
    if (!r) return `<section class="g-it"><h3>${SC.circled(i)} ${esc(c.label)}<span class="pt">– / ${esc(c.max)}</span></h3><p class="g-note">답 없음</p></section>`;
    const q = EX.questions.find(x => x.id === r.questionId) || {}, max = Number(q.points) || Number(r.maxScore) || 0, e = examEdit.get(r.docId);
    const val = r.type === 'mc' ? (r.value === '' || r.value == null ? '(답 안 함)' : `${parseInt(r.value) + 1}번. ${q.options?.[parseInt(r.value)] ?? ''}`) : String(r.value ?? '');
    const editable = G.examNeeds(r) || !!r.teacherGradedAt;
    const score = e ? e.score : (G.examDone(r, p) ? r.score : '');
    const reason = e ? e.feedback : (G.examAutoFb(r.feedback) ? '' : r.feedback || '');
    const ai = r.aiScore != null ? `<p class="g-ai"><b>AI ${esc(r.aiScore)}점${r.aiFlag ? ' (확인 필요)' : ''}</b> ${esc(r.aiReason || '')} <button type="button" class="k-btn k-btn--ghost k-btn--sm" data-aiapply="${esc(r.docId)}">적용</button></p>` : '';
    const auto = !editable ? `<p class="g-note">자동 채점: ${r.type === 'mc' ? (r.check === 'correct' || r.feedback === 'correct' ? '맞음' : '틀림') : esc(String(r.feedback || '').replace(/^cases:/, '테스트 ') )}</p>` : '';
    return `<section class="g-it"><h3>${SC.circled(i)} ${esc(q.title || c.label)}<span class="pt">${G.examDone(r, p) || e ? esc(score ?? 0) : '채점'} / ${esc(max)}</span></h3>
      <div class="g-ans">${esc(val)}${r.valueKo ? `<span class="ko">${esc(r.valueKo)}</span>` : ''}</div>${auto}${editable ? ai + `<div class="g-row"><input class="k-input sc" type="number" min="0" max="${max}" data-esc="${esc(r.docId)}" value="${esc(score ?? '')}" aria-label="${SC.circled(i)} 점수" placeholder="점수"><input class="k-input" style="flex:1" data-ers="${esc(r.docId)}" value="${esc(reason)}" aria-label="${SC.circled(i)} 사유" placeholder="사유(학생에게 보임)"></div>` : ''}</section>`;
  }).join('');
}
function foot(s) {
  const v = valueOf(s.id), dirty = drafts.has(s.id) || noteDrafts.has(s.id) || examCellsOf(s.id).some(r => r && examEdit.has(r.docId));
  return `<div class="g-foot">${isExam ? '' : `<div class="g-row"><select class="k-select" id="status" aria-label="상태">${SC.STATUSES.map(x => `<option value="${x.id}" ${x.id === v.status ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>
      <span class="k-muted" style="font-size:13px">합계 <b id="sum">${v.score ?? '–'}</b> / ${esc(A.maxScore ?? SC.sumMax(crits))}</span></div>${dedHtml(v)}
    <input class="k-input" id="memo" maxlength="500" value="${esc(v.memo || '')}" placeholder="메모(학생에게 보임)" aria-label="메모(학생에게 보임)">`}
    <textarea class="k-textarea" id="note" placeholder="비고(선생님만 봄)" aria-label="비고">${esc(noteDrafts.get(s.id) ?? notes[s.id] ?? '')}</textarea>
    <div class="g-row"><button class="k-btn k-btn--primary" id="b-save" ${dirty ? '' : 'disabled'}>저장</button><button class="k-btn" id="b-next">저장하고 다음 →</button>
      <span class="g-note">${dirty ? '저장 안 함 · ⌘/Ctrl+Enter = 저장하고 다음' : results[s.id]?.published || EX.progs[s.id]?.needsManual === false ? '공개된 학생 — 고치면 바로 학생에게 보입니다(이력 남음)' : ''}</span></div></div>`;
}
// 감점 사유(과목 템플릿 — 채점 목록 [감점 사유]). 학생 점수 화면에 보인다. 점수는 그대로(사유 표시만).
function dedHtml(v) {
  const have = new Set(v.deductions.map(d => d.code)), extra = v.deductions.filter(d => !dedItems.some(i => i.code === d.code));
  const all = [...dedItems, ...extra]; if (!all.length) return '';
  return `<div class="g-ded" role="group" aria-label="감점 사유">${all.map(i => `<button type="button" data-ded="${esc(i.code)}" aria-pressed="${have.has(i.code)}" title="${esc(i.label)}"><b>${esc(i.code)}</b> ${esc(i.label)}</button>`).join('')}</div>`;
}
function setVal(patch) {
  const next = G.withTotal({ ...valueOf(sel), ...patch }, A.baseScore);
  if (G.sameValue(results[sel], next, crits)) drafts.delete(sel); else drafts.set(sel, next);
}
function setItem(sid, i, patch) {
  const v = valueOf(sid), items = v.items.map(x => ({ ...x })); Object.assign(items[i], patch);
  const next = G.withTotal({ ...v, items }, A.baseScore);
  if (G.sameValue(results[sid], next, crits)) drafts.delete(sid); else drafts.set(sid, next);
}

// 입력 칸을 고친 뒤: 칸을 다시 그리지 않고(바로 누른 [저장]이 먹히도록) 바뀐 곳만
function touch(i) {
  refreshRow(sel);
  const v = valueOf(sel), sb = $('#b-save'); if (sb) sb.disabled = false;
  if ($('#sum')) $('#sum').textContent = v.score ?? '–';
  if (i != null && !isExam) {
    const it = v.items[i], on = G.chosenLevel(crits[i], it);
    document.querySelectorAll(`[data-lv^="${i}:"]`).forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.lv.split(':')[1]) === on)));
    const pt = document.querySelectorAll('.g-it .pt')[i]; if (pt) pt.textContent = `${it.score ?? '–'} / ${crits[i].max}`;
  }
  const n = document.querySelector('.g-foot .g-note'); if (n) n.textContent = '저장 안 함 · ⌘/Ctrl+Enter = 저장하고 다음';
}

// ── 저장 ──
function newResultDoc(sid, val) {
  const st = studentById[sid], ck = SC.classKey(st.schoolName, st.grade, st.class), published = (A.publishedClasses || []).includes(ck);
  return { assessmentId: aid, studentId: sid, classKey: ck, title: A.title, subject: A.subject || '', term: A.term || '', maxScore: A.maxScore,
    score: null, status: 'normal', deductions: [], memo: '', ...val, published, publishedAt: published ? serverTimestamp() : null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
}
async function saveStudent(sid) {
  const b = writeBatch(db); let n = 0;
  if (drafts.has(sid)) {
    const prev = results[sid], val = SC.pickResult(drafts.get(sid)), ref = doc(db, 'score_results', SC.resultId(aid, sid));
    if (prev) { b.set(doc(collection(ref, 'history')), { at: serverTimestamp(), before: SC.pickResult(prev), after: val, summary: SC.describeChange(prev, val), wasPublished: !!prev.published }); b.update(ref, { ...val, updatedAt: serverTimestamp() }); }
    else b.set(ref, newResultDoc(sid, val));
    n++;
  }
  if (noteDrafts.has(sid)) { b.set(doc(db, 'score_notes', aid), { notes: { [sid]: noteDrafts.get(sid) }, updatedAt: serverTimestamp() }, { merge: true }); n++; }
  const edits = isExam ? examCellsOf(sid).filter(r => r && examEdit.has(r.docId)) : [];
  edits.forEach(r => { b.update(doc(db, 'exam_results', r.docId), { ...examEdit.get(r.docId), teacherGradedAt: serverTimestamp() }); n++; });
  if (!n) return false;
  await b.commit();
  if (drafts.has(sid)) { const prev = results[sid]; results[sid] = { ...(prev || newResultDoc(sid, {})), ...SC.pickResult(drafts.get(sid)) }; drafts.delete(sid); }
  if (noteDrafts.has(sid)) { notes[sid] = noteDrafts.get(sid); noteDrafts.delete(sid); }
  edits.forEach(r => { Object.assign(r, examEdit.get(r.docId), { teacherGradedAt: new Date() }); examEdit.delete(r.docId); });
  // 이미 공개한 시험 학생이면 총점·점수 확인도 맞춘다(admin.html 문항별 채점과 같음)
  const p = EX.progs[sid];
  if (edits.length && p?.needsManual === false) {
    const total = (EX.rows[sid] || []).filter(r => r.asId === p.asId).reduce((t, r) => t + (Number(r.score) || 0), 0);
    await updateDoc(doc(db, 'exam_progress', p.id), { totalScore: total }); p.totalScore = total;
    const sr = await syncExamToScore(db, { examId: A.source.examId, studentIds: [sid] });
    if (sr.skipped.length) toast('점수 확인에서 직접 고친 학생이라 거기 점수는 그대로 둡니다');
  }
  return true;
}
async function saveAndGo(d = 0) {
  const sid = sel;
  try { if (await saveStudent(sid)) toast('저장했습니다'); } catch (e) { toast('저장 실패: ' + e.message); return; }
  refreshRow(sid); paintBar();
  const l = shown(), i = l.findIndex(s => s.id === sid);
  if (d && l[i + d]) pick(l[i + d].id, false); else paintSide();
}
async function pick(sid, autosave = true) {
  if (autosave && sel && sel !== sid && (drafts.has(sel) || noteDrafts.has(sel) || examCellsOf(sel).some(r => r && examEdit.has(r.docId)))) {
    try { await saveStudent(sel); toast('저장했습니다'); refreshRow(sel); paintBar(); } catch (e) { toast('저장 실패: ' + e.message); return; }
  }
  const old = sel; sel = sid; if (old) refreshRow(old); refreshRow(sid); paintSide(); saveUrl();
}
const saveUrl = () => onUrl(cls, sel);

// ── 공개 ──
async function publishPlain(on) {
  const ck = cls, ids = students().map(s => s.id).filter(id => results[id] && !!results[id].published !== on);
  if (on && !confirm(`${clsLabel(ck)} 학생에게 점수를 공개할까요? 점수가 있는 ${students().filter(s => results[s.id]).length}명이 봅니다.`)) return;
  const b = writeBatch(db);
  b.update(doc(db, 'score_assessments', aid), { publishedClasses: on ? arrayUnion(ck) : arrayRemove(ck), updatedAt: serverTimestamp() });
  ids.forEach(id => b.update(doc(db, 'score_results', SC.resultId(aid, id)), on ? { published: true, publishedAt: serverTimestamp() } : { published: false }));
  await b.commit();
  A.publishedClasses = on ? [...new Set([...(A.publishedClasses || []), ck])] : (A.publishedClasses || []).filter(k => k !== ck);
  ids.forEach(id => { results[id].published = on; });
  toast(on ? `${clsLabel(ck)}을 공개했습니다.` : `${clsLabel(ck)}을 비공개로 바꿨습니다.`);
}
// 시험: 채점이 다 끝난 학생만 총점 → needsManual 해제 → 점수 확인으로 보내고 그 반 공개(admin.html qgPublish 와 같음)
async function publishExam() {
  const targets = students().map(s => EX.progs[s.id]).filter(p => p && p.needsManual !== false && (EX.rows[p._sid] || []).filter(r => r.asId === p.asId).every(r => G.examDone(r, p)));
  if (!targets.length) return;
  const warns = targets.filter(p => examWarn(p));
  if (!confirm(`${clsLabel(cls)} 학생 ${targets.length}명의 점수를 공개할까요? 시험 점수 확인에 문항별 점수·사유가 올라가고 그 반이 공개됩니다.`
    + (warns.length ? `\n\n⚠ 이탈 2회 이상·제출 시간 초과 ${warns.length}명: ${warns.map(p => `${p.num || ''}번 ${p.name || ''}`).join(', ')} — 점수는 그대로 올리고 비고에 표시합니다.` : ''))) return;
  let b = writeBatch(db), n = 0;
  for (const p of targets) {
    const rs = (EX.rows[p._sid] || []).filter(r => r.asId === p.asId);
    let total = 0, totalPoints = 0;
    for (const r of rs) {
      const sc = G.examFinalScore(r);
      if (r.type === 'mc' && r.feedback === 'manual' && !r.teacherGradedAt) { b.update(doc(db, 'exam_results', r.docId), { score: sc }); n++; r.score = sc; }
      total += sc; totalPoints += Number(r.maxScore) || 0;
    }
    b.update(doc(db, 'exam_progress', p.id), { totalScore: total, totalPoints, needsManual: false, gradedAt: serverTimestamp() }); n++;
    if (n > 400) { await b.commit(); b = writeBatch(db); n = 0; }
    Object.assign(p, { totalScore: total, totalPoints, needsManual: false });
  }
  if (n) await b.commit();
  const sr = await syncExamToScore(db, { examId: A.source.examId, studentIds: targets.map(p => p._sid), publish: true });
  toast(`${clsLabel(cls)} ${targets.length}명 공개${sr.skipped.length ? ` · 점수 확인에서 직접 고친 ${sr.skipped.length}명은 그대로` : ''}`);
}

const dirtyAny = () => drafts.size || noteDrafts.size || examEdit.size;
async function reloadResults() {
  const s = await getDocs(query(collection(db, 'score_results'), where('assessmentId', '==', aid)));
  for (const k of Object.keys(results)) delete results[k];
  s.docs.forEach(d => { const r = d.data(); results[r.studentId] = r; });
}

// 시험 다시 맞추기 — 공개한 뒤 시험 관리에서 채점을 고쳤을 때. 바뀐 학생만 쓰고 이전 값은 이력에(옛 화면 [시험 결과 다시 가져오기]와 같은 일).
async function resyncExam() {
  if (dirtyAny()) return toast('저장 안 한 변경을 먼저 저장하세요.');
  await loadExam();
  const ids = Object.values(EX.progs).filter(p => p.needsManual === false).map(p => p._sid);
  if (!ids.length) return toast('공개한 학생이 없습니다. 채점을 끝내고 [공개]하면 점수 확인에 올라갑니다.');
  if (!confirm(`공개한 ${ids.length}명의 시험 점수를 점수 확인과 다시 맞출까요?\n바뀐 학생만 고치고 이전 값은 이력에 남습니다. 점수 확인에서 손으로 고친 학생은 그대로 둡니다.`)) return;
  const sr = await syncExamToScore(db, { examId: A.source.examId, studentIds: ids });
  await reloadResults(); paintBar(); paintTable(); paintSide();
  toast(sr.sent ? `${sr.sent}명 다시 맞췄습니다${sr.skipped.length ? ` · 손으로 고친 ${sr.skipped.length}명은 그대로` : ''}` : `모두 같습니다${sr.skipped.length ? ` · 손으로 고친 ${sr.skipped.length}명은 그대로` : ''}`);
}

// ── 제출물 (선생님 구글 드라이브 — Apps Script score-drive.gs, 옛 화면과 같음) ──
async function gas(action, payload) {
  if (!SCORE_GAS_URL) throw new Error('Apps Script 주소가 아직 설정되지 않았습니다(score-config.js).');
  const idToken = await auth.currentUser.getIdToken();
  const txt = await (await fetch(SCORE_GAS_URL, { method: 'POST', body: JSON.stringify({ action, idToken, ...payload }) })).text();
  let data; try { data = JSON.parse(txt); } catch { throw new Error('Apps Script 응답을 읽지 못했습니다: ' + txt.slice(0, 120)); }
  if (data.error) throw new Error(data.error);
  return data;
}
const fileSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB';
const stuLabel = s => `${clsLabel(SC.classKey(s.schoolName, s.grade, s.class))} ${s.number}번 ${s.name}`;
async function linkDrive() {
  if (dirtyAny()) return toast('저장 안 한 변경을 먼저 저장하세요.');
  const linked = Object.values(results).filter(r => r.files?.length).length;
  const m = box('제출물 연결', `<p class="g-note">제출물이 든 <b>구글 드라이브 폴더 주소</b>를 붙여 넣으세요(한 줄에 하나, 반 폴더가 안에 있어도 됨). 파일 이름 속 <b>학번</b>(예: 20260930_<b>10101</b>_이름.png)으로 학생을 찾습니다. 파일은 드라이브에 비공개로 두고, 학생은 자기 것만 봅니다.</p>
    <textarea class="k-textarea" id="drv" rows="3" placeholder="https://drive.google.com/drive/folders/...">${esc((A.driveFolders || []).join('\n'))}</textarea>
    <div id="drvRes">${linked ? `<p class="g-note">지금 ${linked}명에게 연결돼 있습니다. 다시 불러오면 새 목록으로 바뀝니다.</p>` : ''}</div>`, '<button class="k-btn k-btn--primary" id="drvGo">불러오기</button>');
  m.q('#drv').focus();
  m.q('#drvGo').onclick = async () => {
    const folders = m.q('#drv').value.split(/\s+/).map(x => x.trim()).filter(Boolean);
    if (!folders.length) return toast('폴더 주소를 붙여 넣으세요.');
    const go = m.q('#drvGo'); go.disabled = true; m.q('#drvRes').innerHTML = '<p class="g-note">드라이브 폴더를 읽는 중… (파일이 많으면 30초쯤)</p>';
    try {
      const data = await gas('list', { aid, folders });
      const pool = classKeys.flatMap(k => byClass[k] || []);
      const mt = SC.matchFiles(data.files, stuAll, pool.map(x => x.id));
      const sids = Object.keys(mt.byStudent), outside = sids.filter(sid => !pool.some(x => x.id === sid));
      const missing = pool.filter(x => !mt.byStudent[x.id]);
      const clear = Object.values(results).filter(r => r.files?.length && !mt.byStudent[r.studentId]);
      m.q('#drvRes').innerHTML = `<p class="g-sum">${chip('ok', `학생 ${sids.length}명 · 파일 ${data.files.length - mt.unmatched.length}개`)} ${mt.unmatched.length ? chip('warn', `못 붙인 파일 ${mt.unmatched.length}`) : ''} ${missing.length ? chip('', `제출물 없는 학생 ${missing.length}`) : ''}</p>
        <p class="g-note">폴더: ${data.folders.map(f => esc(f.name)).join(', ')}${data.truncated ? ' — 파일이 너무 많아 일부만 읽었습니다' : ''}</p>
        ${outside.length ? `<p class="g-note">대상 반이 아닌 학생 ${outside.length}명의 파일도 있습니다 — 그 반이 대상에 더해집니다.</p>` : ''}
        ${clear.length ? `<p class="g-note">이전에 연결됐지만 이번 폴더에 없는 학생 ${clear.length}명은 연결이 지워집니다.</p>` : ''}
        ${mt.unmatched.length ? `<details class="g-more"><summary>못 붙인 파일</summary><p class="g-note">${mt.unmatched.slice(0, 50).map(f => `${esc(f.path)}/${esc(f.name)} — ${esc(f.why)}`).join('<br>')}${mt.unmatched.length > 50 ? '<br>…' : ''}</p></details>` : ''}
        ${missing.length ? `<details class="g-more"><summary>제출물 없는 학생</summary><p class="g-note">${missing.map(x => esc(stuLabel(x))).join(', ')}</p></details>` : ''}`;
      go.textContent = `${sids.length}명에게 연결`; go.disabled = !sids.length && !clear.length;
      go.onclick = async () => {
        go.disabled = true;
        try {
          const newClasses = [...new Set(outside.map(sid => { const x = studentById[sid]; return SC.classKey(x.schoolName, x.grade, x.class); }))].filter(k => !classKeys.includes(k));
          await updateDoc(doc(db, 'score_assessments', aid), { driveFolders: folders, ...(newClasses.length ? { classKeys: arrayUnion(...newClasses) } : {}), updatedAt: serverTimestamp() });
          const pick = f => ({ id: f.id, name: f.name, mimeType: f.mimeType, size: f.size });
          const ops = sids.map(sid => { const files = mt.byStudent[sid].map(pick), ref = doc(db, 'score_results', SC.resultId(aid, sid)); return b => results[sid] ? b.update(ref, { files }) : b.set(ref, newResultDoc(sid, { files })); });
          clear.forEach(r => ops.push(b => b.update(doc(db, 'score_results', SC.resultId(aid, r.studentId)), { files: [] })));
          await commitOps(ops);
          if (newClasses.length) { reload(); return; }
          A.driveFolders = folders; await reloadResults(); m.close(); paintTable(); paintSide();
          toast(`${sids.length}명에게 제출물을 연결했습니다.`);
        } catch (e) { toast('저장 실패: ' + e.message); go.disabled = false; }
      };
    } catch (e) { m.q('#drvRes').innerHTML = `<p class="g-err">${esc(e.message)}</p>`; go.disabled = false; }
  };
}
// ── 점수 파일 (CSV·엑셀) — 옛 화면 [점수 양식 내려받기]·[점수 파일 올리기]와 같은 양식·규칙(score-core parseScoreRows) ──
const poolStudents = () => classKeys.flatMap(k => byClass[k] || []);
function scoreForm() {
  const rows = [SC.scoreHeader(crits)];
  poolStudents().forEach(st => {
    const r = results[st.id], v = G.valueOf(r, crits);
    const part = crits.length ? [...v.items.map(i => i.score ?? ''), ...v.items.map(i => i.reason)] : [v.score ?? ''];
    rows.push([st.schoolName, SC.nv(st.grade), SC.nv(st.class), st.number, st.name, ...part, r ? SC.statusLabel(r.status) : '', v.deductions.map(d => d.code).join(';'), v.memo, notes[st.id] || '']);
  });
  download(`${A.title}_점수.csv`, SC.toCSV(rows));
}
function scoreFile() {
  if (dirtyAny()) return toast('저장 안 한 변경을 먼저 저장하세요.');
  const m = box('점수 파일', `<p class="g-note">양식을 내려받아(대상 반 명단 + 지금 점수) 고친 뒤 그대로 올리면 됩니다. CSV·엑셀 모두 됩니다. 바뀐 학생만 저장하고 이전 값은 이력에 남습니다.</p>
    <div class="g-row"><button class="k-btn" id="f-form">${icon('download', 16)} 양식 내려받기</button><label class="k-btn k-btn--primary">${icon('upload', 16)} 파일 올리기<input type="file" id="f-up" accept=".csv,.xlsx,.xls,text/csv" hidden></label></div>
    <div id="f-res"></div>`);
  m.q('#f-form').onclick = scoreForm;
  m.q('#f-up').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const res = m.q('#f-res'); res.innerHTML = '<p class="g-note">읽는 중…</p>';
    m.foot.querySelector('#f-ok')?.remove();
    let p;
    try {
      const tq = await getDocs(query(collection(db, 'score_templates'), where('subject', '==', A.subject || ''))).catch(() => null);
      const items = tq?.docs[0]?.data().items || [];
      p = SC.parseScoreRows(await readRows(f), { students: stuAll, poolIds: poolStudents().map(x => x.id), items, maxScore: Number(A.maxScore), criteria: crits });
    } catch (err) { res.innerHTML = `<p class="g-err">파일을 읽지 못했습니다: ${esc(err.message)}</p>`; return; }
    p.rows = p.rows.map(r => SC.applyBase(r, A.baseScore));
    // 요소가 없는 평가에 요소 열이 있는 파일 → 머리글대로 요소를 정한다
    const setCrit = !crits.length && p.fileCriteria.length ? p.fileCriteria.map(c => ({ label: c.label, max: c.max })) : null;
    if (setCrit && setCrit.some(c => !(c.max > 0))) { res.innerHTML = '<p class="g-err">요소 머리글에 배점을 괄호로 써 주세요. 예: "① 변수 사용(5)"</p>'; return; }
    if (setCrit && Object.values(results).some(r => r.score != null)) { res.innerHTML = '<p class="g-err">이미 총점이 들어간 평가에는 요소를 저절로 넣지 않습니다. 평가 고치기에서 요소를 먼저 정하세요.</p>'; return; }
    const cmp = setCrit || crits;
    const fresh = p.rows.filter(r => !results[r.studentId]);
    const changed = p.rows.filter(r => results[r.studentId] && !G.sameValue(results[r.studentId], r, cmp));
    const noteOnly = p.rows.filter(r => !fresh.includes(r) && !changed.includes(r) && (r.note || '') !== (notes[r.studentId] || ''));
    const same = p.rows.length - fresh.length - changed.length - noteOnly.length;
    const newClasses = [...new Set(p.rows.map(r => { const x = studentById[r.studentId]; return SC.classKey(x.schoolName, x.grade, x.class); }))].filter(k => !classKeys.includes(k));
    const pubChanged = changed.filter(r => results[r.studentId].published).length;
    res.innerHTML = `<p class="g-sum">${chip('ok', `새로 ${fresh.length}`)} ${chip('accent', `바뀜 ${changed.length}`)} ${noteOnly.length ? chip('accent', `비고만 ${noteOnly.length}`) : ''} ${chip('', `같음 ${same}`)} ${p.errors.length ? chip('warn', `오류 ${p.errors.length}`) : ''}</p>
      ${setCrit ? `<p class="g-note">요소를 파일 머리글대로 정합니다: ${setCrit.map((c, i) => `${SC.circled(i)} ${esc(c.label)}(${esc(c.max)})`).join(' ')} — 만점 ${SC.sumMax(setCrit)}</p>` : ''}
      ${pubChanged ? `<p class="g-note">이미 공개된 점수 ${pubChanged}건이 바뀝니다(학생에게 바로 보임).</p>` : ''}
      ${newClasses.length ? `<p class="g-note">대상 반에 더해집니다: ${newClasses.map(clsLabel).map(esc).join(', ')}</p>` : ''}
      ${p.errors.length ? `<details class="g-more" open><summary>오류 — 이 줄들은 저장하지 않음</summary><p class="g-err">${p.errors.map(esc).join('<br>')}</p></details>` : ''}
      ${p.warnings.length ? `<details class="g-more"><summary>확인해 보세요 ${p.warnings.length}</summary><p class="g-note">${p.warnings.map(esc).join('<br>')}</p></details>` : ''}`;
    const n = fresh.length + changed.length + noteOnly.length;
    if (!n) return;
    m.foot.insertAdjacentHTML('beforeend', `<button class="k-btn k-btn--primary" id="f-ok">${n}명 저장</button>`);
    m.q('#f-ok').onclick = async ev => {
      ev.target.disabled = true;
      try {
        const upd = {};
        if (newClasses.length) upd.classKeys = arrayUnion(...newClasses);
        if (setCrit) { upd.criteria = setCrit; upd.maxScore = SC.sumMax(setCrit); }
        const ops = [];
        if (Object.keys(upd).length) ops.push(b => b.update(doc(db, 'score_assessments', aid), { ...upd, updatedAt: serverTimestamp() }));
        if (setCrit) Object.values(results).forEach(r => ops.push(b => b.update(doc(db, 'score_results', SC.resultId(aid, r.studentId)), { maxScore: upd.maxScore })));
        for (const r of [...fresh, ...changed]) {
          const sid = r.studentId, prev = results[sid], ref = doc(db, 'score_results', SC.resultId(aid, sid)), val = SC.pickResult(G.valueOf(r, cmp));
          if (prev) { ops.push(b => b.set(doc(collection(ref, 'history')), { at: serverTimestamp(), before: SC.pickResult(prev), after: val, summary: SC.describeChange(G.valueOf(prev, cmp), val) + ' (파일)', wasPublished: !!prev.published })); ops.push(b => b.update(ref, { ...val, updatedAt: serverTimestamp() })); }
          else ops.push(b => b.set(ref, { ...newResultDoc(sid, val), ...(setCrit ? { maxScore: upd.maxScore } : {}) }));
        }
        const nm = p.rows.filter(r => (r.note || '') !== (notes[r.studentId] || ''));
        if (nm.length) ops.push(b => b.set(doc(db, 'score_notes', aid), { notes: Object.fromEntries(nm.map(r => [r.studentId, r.note || ''])), updatedAt: serverTimestamp() }, { merge: true }));
        await commitOps(ops);
        if (setCrit || newClasses.length) { reload(); return; }
        nm.forEach(r => { notes[r.studentId] = r.note || ''; });
        await reloadResults(); m.close(); paintBar(); paintTable(); paintSide();
        toast(`${fresh.length + changed.length}명 저장했습니다${nm.length ? ` (비고 ${nm.length}건)` : ''}`);
      } catch (err) { toast('저장 실패: ' + err.message); ev.target.disabled = false; }
    };
  };
}
// 옆 칸 [제출 파일] 탭 — 그 자리에서 보기(그림·글·스크래치는 누르면 크게)
function renderFiles(body, s) {
  const r = results[s.id], files = r?.files || [];
  body.innerHTML = files.map((f, i) => `<div class="g-file" data-i="${i}"><p class="g-note">${esc(f.name)} · ${esc(fileSize(f.size || 0))}</p><div class="g-file__body"><p class="ss-msg">불러오는 중…</p></div></div>`).join('');
  files.forEach(async (f, i) => {
    const el = body.querySelector(`.g-file[data-i="${i}"] .g-file__body`);
    try {
      const d = await gas('file', { rid: SC.resultId(aid, s.id), fileId: f.id }); if (!el.isConnected) return;
      const kind = fileKind(d);
      if (kind === 'image') { el.innerHTML = `<img src="${objectUrl(d)}" alt="${esc(f.name)}" style="max-width:100%;cursor:zoom-in">`; el.querySelector('img').onclick = () => openViewer(d); }
      else if (kind === 'text') el.innerHTML = `<pre class="g-pre">${esc(d.text)}</pre>`;
      else if (kind === 'scratch') { el.innerHTML = '<button class="k-btn k-btn--sm">▶ 실행해 보기</button>'; el.querySelector('button').onclick = () => openViewer(d); }
      else if (kind === 'aia') { el.innerHTML = '<button class="k-btn k-btn--sm">▶ 앱 실행해 보기</button>'; el.querySelector('button').onclick = () => openViewer(d, { cantPlay: '이 앱을 실행하지 못했습니다.' }); }
      else el.innerHTML = '<p class="ss-msg">이 형식은 미리 볼 수 없습니다.</p>';
    } catch (e) { if (el.isConnected) el.innerHTML = `<p class="ss-msg">불러오지 못했습니다: ${esc(e.message)}</p>`; }
  });
}

// ── 자동 확인 · 제안 · AI ──
async function runAuto() {
  const b = $('#b-auto'), list = students().slice(); let done = 0;
  b.disabled = true; list.forEach(s => auto.delete(s.id)); clearAutoCache();
  for (let j = 0; j < list.length; j += 6) {
    await Promise.all(list.slice(j, j + 6).map(async s => { try { auto.set(s.id, await autoData(A, s.id)); } catch (e) { console.error(e); } b.lastChild.textContent = ` 자동 확인 ${++done}/${list.length}`; }));
  }
  b.disabled = false; b.lastChild.textContent = ' 자동 확인';
  paintTable(); paintSide();
  toast(`${list.filter(s => autoRes(s.id).some(r => r.suggest != null)).length}명에게 수준을 제안했습니다(점선). 확인하고 고르세요.`);
}
function fillSuggest() {
  let n = 0;
  for (const s of students()) {
    const v = valueOf(s.id); if (v.status !== 'normal') continue;
    autoRes(s.id).forEach((r, i) => {
      if (r.suggest == null || v.items[i].score != null || (r.ai && r.suggest === r.ai.level && r.ai.flag)) return;
      const lv = crits[i].levels[r.suggest]; setItem(s.id, i, { score: Number(lv.score), reason: lv.desc }); v.items[i].score = Number(lv.score); n++;
    });
  }
  paintTable(); paintSide(); paintBar();
  toast(n ? `${n}칸에 제안을 넣었습니다. 학생마다 확인하고 저장하세요.` : '넣을 빈 칸이 없습니다.');
}
async function askAi() {
  const ws = await getDoc(doc(db, 'appSettings', 'aiGradingWorker')).catch(() => null);
  const on = Date.now() - (ws?.data()?.lastSeen?.toMillis?.() || 0) < 90000;
  if (isExam) {
    const qs = EX.questions.filter(q => q.type === 'sa' || q.type === 'essay');
    if (!confirm(`${on ? '' : '맥 채점기가 꺼져 있습니다 — 켜지면 처리됩니다.\n'}단답·서술 ${qs.length}문항의 답에 AI 점수 제안을 받을까요? 이름은 보내지 않습니다. 채점 기준은 시험 관리에서 씁니다.`)) return;
    const job = { status: 'queued', sel: 'exam:' + A.source.examId, questionIds: qs.map(q => q.id), redo: false, requestedAt: new Date().toISOString(), progress: { done: 0, total: 0 }, message: '' };
    await updateDoc(doc(db, 'exams', A.source.examId), { aiJob: job });
  } else {
    const list = students().filter(s => valueOf(s.id).status === 'normal'), crit = crits.map((c, i) => c.levels?.length && !ruleOf(c, srcTypes) ? i : -1).filter(i => i >= 0);
    if (!crit.length) return toast('AI가 제안할 요소가 없습니다(자동 확인이 있는 요소는 빼고 수준이 있는 요소만).');
    if (!confirm(`${on ? '' : '맥 채점기가 꺼져 있습니다 — 켜지면 처리됩니다.\n'}${clsLabel(cls)} ${list.length}명의 설문 글로 ${crit.map(i => SC.circled(i)).join('')} 수준을 제안받을까요? 이름은 보내지 않습니다.`)) return;
    await updateDoc(doc(db, 'score_assessments', aid), { aiJob: { status: 'queued', crit, sids: list.map(s => s.id), redo: false, requestedAt: new Date().toISOString() } });
  }
  toast('AI 제안을 요청했습니다.'); watchAi();
}
let aiTimer = null;
function watchAi() {
  clearInterval(aiTimer);
  const tick = async () => {
    const j = (await getDoc(doc(db, isExam ? 'exams' : 'score_assessments', isExam ? A.source.examId : aid))).data()?.aiJob || {};
    if (j.status === 'queued') $('#job').textContent = 'AI 대기 중…';
    else if (j.status === 'running') $('#job').textContent = `AI ${j.progress?.done ?? 0}/${j.progress?.total ?? '?'}`;
    else {
      clearInterval(aiTimer); $('#job').textContent = j.status === 'error' ? `AI 실패: ${j.message || ''}` : '';
      if (isExam) await loadExam(); else { const a = await getDoc(doc(db, 'score_ai', aid)).catch(() => null); aiSugs = (a?.exists() && a.data().sugs) || {}; }
      paintTable(); paintSide(); paintBar();
    }
  };
  aiTimer = setInterval(() => tick().catch(console.warn), 4000); tick().catch(console.warn);
}
// 외국어로 본 학생 답 → 한국어(exam_results.valueKo 에 저장 — 시험 관리와 같음)
async function translateAnswers(sid) {
  const need = (EX.rows[sid] || []).filter(r => G.examNeedsKo(r) && !r.valueKo); if (!need.length) return;
  try {
    const out = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: need.map(r => String(r.value)), targetLang: 'ko', sourceLang: 'auto' }) }).then(x => x.json());
    if (out.error) throw new Error(out.error);
    await Promise.all(need.map(async (r, k) => { const t = out.translations?.[k]?.text; if (!t) return; r.valueKo = t; await updateDoc(doc(db, 'exam_results', r.docId), { valueKo: t }).catch(() => {}); }));
    if (sel === sid) paintSide();
  } catch (e) { console.warn('번역', e); }
}

// ── 사건 ──
$('#cls').onclick = async e => {
  const t = e.target.closest('[data-cls]'); if (!t || t.dataset.cls === cls) return;
  if (sel) await pick(sel); // 고치던 학생 저장
  cls = t.dataset.cls; sel = ''; paintBar(); paintTable(); paintSide(); saveUrl();
};
$('#acts').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  try {
    if (b.id === 'b-disp') { onlyDisp = !onlyDisp; if (onlyDisp && sel && !shown().some(s => s.id === sel)) { await saveStudent(sel); sel = ''; saveUrl(); } paintBar(); paintTable(); paintSide(); return; }
    if (b.id === 'b-resync') await resyncExam();
    if (b.id === 'b-drive') await linkDrive();
    if (b.id === 'b-file') scoreFile();
    if (b.id === 'b-auto') await runAuto();
    if (b.id === 'b-fill') fillSuggest();
    if (b.id === 'b-ai') await askAi();
    if (b.id === 'b-pub') { if (sel) await pick(sel); if (isExam) await publishExam(); else await publishPlain(!(A.publishedClasses || []).includes(cls)); paintBar(); paintTable(); paintSide(); }
  } catch (err) { toast('실패: ' + err.message); }
};
$('#b-edit').onclick = async () => {
  if (dirtyAny()) return toast('저장 안 한 변경을 먼저 저장하세요.');
  const all = (await getDocs(collection(db, 'students'))).docs.map(d => ({ id: d.id, ...d.data() })).filter(s => !s.isTester);
  const r = await assessForm(A, { classes: classesOf(all), results });
  if (r?.deleted) goList(); else if (r) reload();
};
$('#tb').onclick = e => { const tr = e.target.closest('tr[data-sid]'); if (tr && tr.dataset.sid !== sel) pick(tr.dataset.sid); };
$('#side').addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) { const l = shown(), i = l.findIndex(s => s.id === sel) + Number(g.dataset.go); if (l[i]) pick(l[i].id); return; }
  const t = e.target.closest('[data-src]'); if (t) { srcTab = Number(t.dataset.src); paintSide(); return; }
  const lv = e.target.closest('[data-lv]'); if (lv) {
    const [i, k] = lv.dataset.lv.split(':').map(Number), c = crits[i], L = c.levels[k], it = valueOf(sel).items[i];
    const same = G.chosenLevel(c, it) === k && it.reason === L.desc;
    setItem(sel, i, same ? { score: null, reason: '' } : { score: Number(L.score), reason: L.desc });
    refreshRow(sel); paintSide(); return;
  }
  const ap = e.target.closest('[data-aiapply]'); if (ap) {
    const r = (EX.rows[sel] || []).find(x => x.docId === ap.dataset.aiapply); if (!r) return;
    examEdit.set(r.docId, { score: Number(r.aiScore), feedback: r.aiReason || '', aiApplied: true }); refreshRow(sel); paintSide(); return;
  }
  const dd = e.target.closest('[data-ded]'); if (dd) {
    const v = valueOf(sel), code = dd.dataset.ded, on = v.deductions.some(d => d.code === code);
    const it = dedItems.find(i => i.code === code) || v.deductions.find(d => d.code === code);
    setVal({ deductions: on ? v.deductions.filter(d => d.code !== code) : [...v.deductions, { code: it.code, label: it.label }] });
    dd.setAttribute('aria-pressed', !on); touch(); return;
  }
  if (e.target.id === 'b-dispok') { toggleDispute(sel).catch(err => toast('실패: ' + err.message)); return; }
  if (e.target.id === 'b-save') saveAndGo(0);
  if (e.target.id === 'b-next') saveAndGo(1);
});
$('#side').addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.sc != null) {
    const i = Number(t.dataset.sc), v = t.value === '' ? null : Number(t.value);
    if (G.badScore(v, crits[i].max)) { toast(`0 ~ ${crits[i].max} 사이로 넣으세요.`); t.value = valueOf(sel).items[i].score ?? ''; return; }
    setItem(sel, i, { score: v }); touch(i);
  } else if (t.dataset.rs != null) { setItem(sel, Number(t.dataset.rs), { reason: t.value.trim() }); touch(Number(t.dataset.rs)); }
  else if (t.id === 'status') { const v = valueOf(sel); const next = G.withTotal({ ...v, status: t.value }, A.baseScore); if (G.sameValue(results[sel], next, crits)) drafts.delete(sel); else drafts.set(sel, next); touch(); }
  else if (t.id === 'memo') { setVal({ memo: t.value.trim() }); touch(); }
  else if (t.id === 'note') { if (t.value.trim() === (notes[sel] || '')) noteDrafts.delete(sel); else noteDrafts.set(sel, t.value.trim()); touch(); }
  else if (t.dataset.esc != null || t.dataset.ers != null) {
    const id = t.dataset.esc ?? t.dataset.ers, r = (EX.rows[sel] || []).find(x => x.docId === id); if (!r) return;
    const q = EX.questions.find(x => x.id === r.questionId) || {}, max = Number(q.points) || Number(r.maxScore) || 0;
    const cur = examEdit.get(id) || { score: G.examDone(r, EX.progs[sel]) ? Number(r.score) || 0 : null, feedback: G.examAutoFb(r.feedback) ? '' : (r.feedback || ''), aiApplied: false };
    if (t.dataset.esc != null) { const v = t.value === '' ? null : Number(t.value); if (v == null || G.badScore(v, max)) { toast(`0 ~ ${max} 사이로 넣으세요.`); t.value = cur.score ?? ''; return; } cur.score = v; cur.aiApplied = false; }
    else cur.feedback = t.value.trim() || (G.examAutoFb(r.feedback) ? r.feedback : '');
    if (cur.score == null) { examEdit.delete(id); toast('점수를 먼저 넣으세요.'); return; }
    examEdit.set(id, cur); touch();
  }
});
document.addEventListener('keydown', e => {
  if (!sel) return;
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { document.activeElement?.blur?.(); setTimeout(() => saveAndGo(1)); e.preventDefault(); return; }
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const l = shown(), i = l.findIndex(s => s.id === sel) + (e.key === 'ArrowRight' ? 1 : -1); if (l[i]) pick(l[i].id); }
}, { signal });
addEventListener('beforeunload', e => { if (drafts.size || noteDrafts.size || examEdit.size) { e.preventDefault(); e.returnValue = ''; } }, { signal });
signal.addEventListener('abort', () => clearInterval(aiTimer));

paintBar(); paintTable();
if (sel && students().some(s => s.id === sel)) paintSide(); else sel = '';
const j = (isExam ? EX.exam : A).aiJob; if (/^(queued|running)$/.test(j?.status || '')) watchAi();

}
