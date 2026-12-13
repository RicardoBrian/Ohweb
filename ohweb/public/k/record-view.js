// 학생 기록장 화면 본체 — 과목 [기록] › 학생 기록장(course.html 안)과 따로 된 record.html 이 같이 쓴다.
import { header, markCourse, requireAdmin, esc, toast, chip, nv, db, collection, doc, getDoc, getDocs, query, where, loadCourses, loadLessons, courseLabel, termLabel, classLabel } from './k.js?v=1203';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1136';
import * as SC from '../score-core.js';
import { loadPlan } from './assess-view.js?v=1205';
import { buildEntries, groupByStandard, kindCounts, termRange, courseTerm, toMs } from './record-core.js?v=3';

const CSS = `.rc-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-5); }
  .rc-bar .k-select { height: var(--control); font-size: 14px; }
  .rc-cols { display: grid; grid-template-columns: minmax(0, 240px) minmax(0, 760px); gap: var(--space-6); align-items: start; }
  @media (max-width: 960px) { .rc-cols { grid-template-columns: minmax(0, 1fr); } }
  .rc-list { width: 100%; }
  .rc-list tbody tr { cursor: pointer; }
  .rc-list tr[aria-selected="true"] td { background: var(--accent-soft); }
  .rc-head h2 { font: 600 19px/28px var(--font-sans); margin: 0; display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  .rc-head .k-tabs { margin: var(--space-3) 0 var(--space-2); max-width: 760px; }
  .rc-sum { margin: 0 0 var(--space-4); font: 400 13px/20px var(--font-sans); color: var(--ink-2); }
  .rc-sum button { appearance: none; border: 0; background: none; padding: 0; font: inherit; color: inherit; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--line); }
  .rc-sum button[aria-pressed="true"] { color: var(--accent-ink); font-weight: 600; text-decoration-color: currentColor; }
  .rc-day { font: 600 13px/20px var(--font-sans); color: var(--ink-3); margin: var(--space-5) 0 var(--space-2); }
  .rc-std { margin: var(--space-6) 0 var(--space-2); font: 600 15px/22px var(--font-sans); }
  .rc-std small { display: block; font: 400 13px/20px var(--font-sans); color: var(--ink-2); margin-top: 2px; }
  .rc-e { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: var(--space-3); padding: 10px 0; border-top: 1px solid var(--line); }
  .rc-e > .when { font: 400 12px/22px var(--font-sans); color: var(--ink-3); font-variant-numeric: tabular-nums; }
  .rc-e .t { font: 600 14px/22px var(--font-sans); display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .rc-e .t a { color: inherit; text-decoration: none; } .rc-e .t a:hover { text-decoration: underline; text-underline-offset: 3px; }
  .rc-e .x { margin: 2px 0 0; font: 400 14px/22px var(--font-sans); white-space: pre-wrap; overflow-wrap: anywhere; }
  .rc-e .s { margin: 2px 0 0; font: 400 12px/18px var(--font-sans); color: var(--ink-2); }
  .rc-e .tr { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-3); }
  .rc-e .tr .ko { color: var(--ink-2); border-left: 2px solid var(--accent-soft); padding-left: var(--space-2); }
  .rc-e .tr .ko::before { content: '한국어 '; font: 600 11px/1 var(--font-sans); color: var(--ink-3); }
  .rc-e .code { font: 500 11px/1 var(--font-sans); color: var(--ink-3); }
  @media (max-width: 640px) { .rc-e { grid-template-columns: minmax(0, 1fr); gap: 2px; } .rc-e .tr { grid-template-columns: minmax(0, 1fr); } }`;
let styled = false;
export async function mountRecord(root, { params: P = new URLSearchParams(location.search), embedded = false, onUrl = null } = {}) {
  if (!styled) { document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`); styled = true; }
  const cleanups = [];
  const $ = sel => root.querySelector(sel) || document.createElement('div'); // 화면을 떠난 뒤 늦게 오는 그리기는 버린다
  const urlSync = o => { if (embedded) onUrl?.(o); else history.replaceState(null, '', '?' + new URLSearchParams({ ...(P.get('course') ? { course: P.get('course') } : {}), ...o })); };
  const hl = (sub, o) => embedded ? `course.html?id=${encodeURIComponent(P.get('course'))}#${sub}&${new URLSearchParams(o)}` : `${{ setuk: 'setuk', obs: 'obs', rec: 'record' }[sub]}.html?${new URLSearchParams(o)}`;
// 학생 기록장 — PLATFORM-DESIGN §5.4·§8.29. 학생 한 명 × 과목. 시간순 또는 성취기준별.
// 새로 저장하는 것 없음: 채점·비고·시험 서술 답·도구 작업·도움 요청·관찰·게시판·질문·AI 실험실을 그 자리에서 읽어 묶는다.
// 외국어 글은 한국어를 옆에(게시판은 저장된 번역, 나머지는 /api/translate — 저장하지 않음).

const courses = (await loadCourses()).filter(c => c.status !== 'deleted');
// 세특에서 올 때: ?term=&subject=&s= → 그 학기·이름의 과목(같은 이름이 여럿이면 학생 학년은 열고 나서 맞춘다)
const fromSetuk = P.get('subject') ? courses.filter(c => c.name === P.get('subject') && (!P.get('term') || `${c.year}-${c.semester}` === P.get('term'))) : [];
const S = { course: courses.find(c => c.id === P.get('course')) || fromSetuk[0] || courses.find(c => c.status !== 'archived') || courses[0] || null,
  cls: P.get('class') || '', sid: P.get('s') || '', view: P.get('v') === 'std' ? 'std' : 'time', kind: '' };
let students = [], lessons = [], plan = null, assessments = [], notesBy = {}, entries = null, trCache = new Map(), loadSeq = 0;

// 과목 안(?course=, 과목 [기록] › 학생 기록장 §8.51)이면 과목 머리를 달고 과목 고르기는 숨긴다
const inCourse = !!(P.get('course') && S.course?.id === P.get('course'));
root.innerHTML = `${inCourse ? '' : `<div class="k-page__head"><h1 class="t-display">학생 기록장</h1>
  <p class="k-muted" style="margin:0;max-width:640px">한 학생이 이 과목에서 남긴 것을 한곳에서 봅니다. 새로 저장하지 않고 채점·작업·관찰·게시판 등 원래 자리에서 읽어 옵니다.</p></div>`}
  <div class="rc-bar"><select class="k-select" id="course" aria-label="과목"${inCourse ? ' hidden' : ''}></select><select class="k-select" id="cls" aria-label="반"></select></div>
  <div class="rc-cols"><div><table class="k-table rc-list"><thead><tr><th class="num">번호</th><th>이름</th></tr></thead><tbody id="list"></tbody></table></div>
    <section id="ed"><p class="k-muted">학생을 고르세요.</p></section></div>`;

const opt = (vals, v) => vals.map(([k, n]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
const keyOf = s => SC.classKey(s.schoolName, s.grade, s.class);
function saveUrl() {
  const q = {}; if (!inCourse && S.course) q.course = S.course.id; if (S.cls) q.class = S.cls; if (S.sid) q.s = S.sid; if (S.view === 'std') q.v = 'std';
  urlSync(q);
}

async function openCourse() {
  const c = S.course; if (!c) { $('#ed').innerHTML = '<p class="k-muted">과목이 없습니다.</p>'; return; }
  $('#course').innerHTML = opt(courses.map(x => [x.id, `${courseLabel(x)} · ${termLabel(x)}${x.status === 'archived' ? ' (지난)' : ''}`]), c.id);
  const term = courseTerm(c);
  const [stSnap, ls, pl, aSnap] = await Promise.all([
    getDocs(query(collection(db, 'students'), where('schoolName', '==', c.schoolName))), loadLessons(c.id), loadPlan(c.id),
    getDocs(query(collection(db, 'score_assessments'), where('term', '==', term)))]);
  students = stSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => !s.isTester && nv(s.grade) === nv(c.grade) && (c.classes || []).includes(nv(s.class)))
    .sort((a, b) => nv(a.class).localeCompare(nv(b.class), 'ko', { numeric: true }) || (Number(a.number) - Number(b.number)));
  if (S.sid && !students.some(s => s.id === S.sid)) { // 세특에서 왔는데 이 학생이 없는 과목이면 같은 이름의 다음 과목
    const next = fromSetuk[fromSetuk.indexOf(c) + 1]; if (next) { S.course = next; return openCourse(); }
  }
  lessons = ls; plan = pl; notesBy = {};
  const linked = new Set((plan?.areas || []).map(a => a.scoreId).filter(Boolean));
  const keys = new Set(students.map(keyOf));
  // 이 과목 평가 = 계획에 이은 것 + 같은 학기·과목 이름·반이 겹치는 것(세특과 같은 기준)
  assessments = aSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(a => linked.has(a.id) || (a.subject === c.name && (a.classKeys || []).some(k => keys.has(k))));
  const classes = (c.classes || []).slice().sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  if (S.sid && !S.cls) S.cls = nv(students.find(s => s.id === S.sid)?.class);
  if (!classes.includes(S.cls)) S.cls = classes[0] || '';
  $('#cls').innerHTML = opt(classes.map(x => [x, classLabel(x)]), S.cls);
  paintList();
  if (S.sid && students.some(s => s.id === S.sid && nv(s.class) === S.cls)) openStudent(S.sid); else { S.sid = ''; $('#ed').innerHTML = '<p class="k-muted">학생을 고르세요.</p>'; }
  saveUrl();
}
function paintList() {
  const l = students.filter(s => nv(s.class) === S.cls);
  $('#list').innerHTML = l.map(s => `<tr data-sid="${esc(s.id)}" aria-selected="${s.id === S.sid}"><td class="num">${esc(s.number)}</td><td>${esc(s.name)}</td></tr>`).join('')
    || '<tr><td colspan="2" class="k-muted">학생이 없습니다.</td></tr>';
}

// 학생 한 명의 원천을 읽는다(선생님 권한, 읽기만)
async function gather(s) {
  const c = S.course, term = courseTerm(c), [t0, t1] = termRange(term), inTerm = v => { const t = toMs(v); return !t || (t >= t0 && t < t1); };
  const sid = s.id, eq = (col, f, v) => getDocs(query(collection(db, col), where(f, '==', v))).then(x => x.docs.map(d => ({ id: d.id, ...d.data() }))).catch(e => { console.warn(col, e.code); return []; });
  const mine = assessments.filter(a => (a.classKeys || []).includes(keyOf(s)) || (plan?.areas || []).some(x => x.scoreId === a.id));
  const results = {}, notes = {}, examAnswers = [];
  await Promise.all(mine.map(async a => {
    const r = await getDoc(doc(db, 'score_results', `${a.id}_${sid}`)).catch(() => null); if (r?.exists()) results[a.id] = r.data();
    if (!(a.id in notesBy)) notesBy[a.id] = await getDoc(doc(db, 'score_notes', a.id)).then(d => d.exists() ? d.data().notes || {} : {}).catch(() => ({}));
    if (notesBy[a.id][sid]) notes[a.id] = notesBy[a.id][sid];
    const asIds = [...(Array.isArray(a.sources) ? a.sources : []), ...(a.source?.type === 'exam' ? [a.source] : [])].filter(x => x.type === 'exam').flatMap(x => x.asIds || []);
    for (const asId of asIds) {
      const rows = (await getDocs(query(collection(db, 'exam_results'), where('asId', '==', asId), where('studentId', '==', sid))).then(x => x.docs.map(d => d.data())).catch(() => []))
        .filter(x => x.type !== 'mc' && typeof x.value === 'string' && (x.type === 'essay' || x.value.trim().length >= 40));
      rows.forEach(x => examAnswers.push({ asId: a.id, title: a.title, qTitle: x.title, qIdx: x.qIdx, value: x.value, score: x.score, maxScore: x.maxScore,
        feedback: /^(manual|correct|wrong)$/.test(x.feedback || '') ? '' : x.feedback, at: x.gradedAt || x.updatedAt || x.submittedAt }));
    }
  }));
  const [works, helps, obs, posts, qna, pairs] = await Promise.all([eq('work', 'studentId', sid), eq('help_requests', 'studentId', sid), eq('observations', 'studentId', sid),
    eq('posts', 'studentId', sid), getDocs(collection(db, 'qna_threads', sid, 'messages')).then(x => x.docs.map(d => ({ id: d.id, ...d.data() }))).catch(() => []),
    getDocs(query(collection(db, 'ai_pairs'), where('members', 'array-contains', sid))).then(x => x.docs.map(d => ({ id: d.id, ...d.data() }))).catch(() => [])]);
  const labs = [];
  await Promise.all(pairs.map(async pair => {
    const projs = (await eq('ai_projects', 'pairId', pair.id)).sort((x, y) => (y.round || 1) - (x.round || 1));
    const p = projs.find(x => x.id === pair.currentProjectId) || projs[0]; if (!p || !inTerm(p.updatedAt || p.createdAt)) return;
    const evals = Object.keys(p.evals || {}).filter(k => /^r\d+$/.test(k)).map(k => p.evals[k]).sort((x, y) => x.n - y.n);
    labs.push({ asId: pair.asId || pair.id, project: p, evals, members: (pair.members || []).length, stars: evals[evals.length - 1]?.stars?.[sid] || null });
  }));
  return buildEntries({ course: c, lessons, plan, assessments: mine, results, notes, examAnswers,
    works: works.filter(w => w.courseId === c.id), helps: helps.filter(h => h.courseId === c.id),
    // 관찰 학기는 남긴 날짜로 정해지므로, 과목이 적힌 관찰은 과목으로만 거른다(과목 학기와 달라도)
    obs: obs.filter(o => o.courseId ? o.courseId === c.id : (o.term === term && (!o.subject || o.subject === c.name))),
    posts: posts.filter(p => inTerm(p.createdAt)), qna: qna.filter(m => m.sender === 'student' && inTerm(m.createdAt)).map(m => ({ id: m.id, text: m.text, at: m.createdAt })), labs });
}

async function openStudent(sid) {
  S.sid = sid; S.kind = ''; paintList(); saveUrl();
  const s = students.find(x => x.id === sid); if (!s) return;
  const seq = ++loadSeq; entries = null; paintStudent();
  try { const e = await gather(s); if (seq !== loadSeq) return; entries = e; }
  catch (err) { if (seq !== loadSeq) return; entries = []; toast('기록을 불러오지 못했습니다: ' + (err.code || err.message)); }
  paintStudent(); translate(seq);
}
// 외국어 글 → 한국어(한 번에 보냄, 이 화면에서만 기억)
async function translate(seq) {
  const need = [...new Set((entries || []).filter(e => e.foreign && !trCache.has(e.text)).map(e => e.text))];
  if (!need.length) return;
  try {
    const r = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: need, targetLang: 'ko', sourceLang: 'auto' }) }).then(x => x.json());
    if (r.error) throw new Error(r.error);
    need.forEach((t, i) => trCache.set(t, r.translations?.[i]?.text || ''));
  } catch (err) { need.forEach(t => trCache.set(t, '')); console.warn('번역', err); }
  if (seq === loadSeq) paintStudent();
}

const md = ms => { if (!ms) return '날짜 없음'; const d = new Date(ms + 9 * 3600000); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
const KIND_CLS = { 평가: 'accent', 비고: '', '시험 답': 'accent', 작업: '', '확인 문제': '', '도움 요청': 'warn', 관찰: 'ok', 게시판: '', 질문: '', 설문: '', 'AI 실험실': '', 자기평가: 'ok' };
function row(e, showStd) {
  const ko = e.ko || (e.foreign ? trCache.get(e.text) : '');
  const body = txt => e.foreign || e.ko ? `<div class="tr"><p class="x" lang="">${esc(txt)}</p><p class="x ko">${ko === undefined ? '번역 중…' : esc(ko || '번역하지 못했습니다')}</p></div>` : `<p class="x">${esc(txt)}</p>`;
  const title = e.href ? `<a href="${esc(e.href)}">${esc(e.title)}</a>` : esc(e.title);
  const stds = showStd && e.standards.length ? e.standards.map(c => `<span class="code">${esc(c)}</span>`).join('') : '';
  return `<div class="rc-e" data-kind="${esc(e.kind)}"><span class="when">${md(e.at)}</span><div><div class="t">${chip(KIND_CLS[e.kind] || '', e.kind)}<span>${title}</span>${stds}</div>
    ${e.text ? body(e.text) : ''}${e.sub ? `<p class="s">${esc(e.sub)}</p>` : ''}</div></div>`;
}
function paintStudent() {
  const s = students.find(x => x.id === S.sid); if (!s) return;
  const head = `<div class="rc-head"><h2>${esc(classLabel(s.class))} ${esc(s.number)}번 ${esc(s.name)}
      <a class="k-ibtn" href="${hl('obs', { class: keyOf(s), stu: s.id })}" data-tip="관찰 남기기" aria-label="관찰 남기기">${icon('eye', 18)}</a>
      <a class="k-ibtn" href="${hl('setuk', { term: courseTerm(S.course), subject: S.course.name, class: keyOf(s) })}" data-tip="세특" aria-label="세특">${icon('note', 18)}</a></h2>
    <div class="k-tabs" role="tablist"><button class="k-tab" role="tab" data-view="time" aria-selected="${S.view === 'time'}">시간순</button><button class="k-tab" role="tab" data-view="std" aria-selected="${S.view === 'std'}">성취기준별</button></div></div>`;
  if (!entries) { $('#ed').innerHTML = head + '<div class="sk-list" aria-busy="true"><div class="sk-item"><span class="sk" style="height:14px"></span><div><span class="sk" style="width:60%;height:16px"></span></div></div></div>'; return; }
  if (!entries.length) { $('#ed').innerHTML = head + `<p class="k-muted">${esc(termLabel(S.course))}에 이 과목에서 남은 기록이 없습니다.</p>`; return; }
  const cnt = kindCounts(entries);
  const sum = `<p class="rc-sum">${Object.entries(cnt).map(([k, n]) => `<button type="button" data-kind="${esc(k)}" aria-pressed="${S.kind === k}">${esc(k)} ${n}</button>`).join(' · ')}${S.kind ? ' · <button type="button" data-kind="">모두 보기</button>' : ''}</p>`;
  const list = S.kind ? entries.filter(e => e.kind === S.kind) : entries;
  let body = '';
  if (S.view === 'std') {
    body = groupByStandard(list, plan).map(g => `<h3 class="rc-std">${esc(g.code || g.text)}${g.code && g.text ? `<small>${esc(g.text)}</small>` : ''}</h3>${g.entries.map(e => row(e, false)).join('')}`).join('');
  } else {
    let last = '';
    body = list.map(e => { const m = e.at ? new Date(e.at + 9 * 3600000).getUTCMonth() + 1 + '월' : '날짜 없음'; const h = m !== last ? `<p class="rc-day">${m}</p>` : ''; last = m; return h + row(e, true); }).join('');
  }
  $('#ed').innerHTML = head + sum + body;
}

$('#course').onchange = e => { S.course = courses.find(c => c.id === e.target.value); markCourse(S.course?.id); S.sid = ''; S.cls = ''; openCourse(); };
$('#cls').onchange = e => { S.cls = e.target.value; S.sid = ''; paintList(); $('#ed').innerHTML = '<p class="k-muted">학생을 고르세요.</p>'; saveUrl(); };
$('#list').onclick = e => { const tr = e.target.closest('tr[data-sid]'); if (tr) openStudent(tr.dataset.sid); };
$('#ed').onclick = e => {
  const v = e.target.closest('[data-view]'); if (v) { S.view = v.dataset.view; saveUrl(); return paintStudent(); }
  const k = e.target.closest('button[data-kind]'); if (k) { S.kind = S.kind === k.dataset.kind ? '' : k.dataset.kind; return paintStudent(); }
};
await openCourse();
  return () => cleanups.forEach(f => f());
}
