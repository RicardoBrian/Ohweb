// 평가 목록·새 평가·미응시 모아 보기·감점 사유·학기 성적(PLATFORM-DESIGN §8.54 조각 9): grades.html 의 화면 전부를 "붙여 쓸 수 있게" 뺀 것.
// grades.html 은 이 모듈을 자기 페이지에 붙이고(머리·제목만 직접), 과목 화면(course.html #sem · #list · #abs)도 같은 모듈을 [평가] 안에 붙인다 — 계산·화면 복붙 없음.
import { esc, toast, $, chip, db, collection, doc, getDoc, getDocs, addDoc, updateDoc, deleteDoc, query, where, serverTimestamp } from './k.js?v=1203';
import { arrayUnion, arrayRemove } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1136';
import * as SC from '../score-core.js';
import { syncExamToScore } from '../exam-score-sync.js';
import { submittedIds } from './assess-view.js?v=1203';
import { absentRows, groupBySubject, visibleRows, absentCount } from './absent-core.js?v=1';
import { ailab, work, importFromTool, toolNames } from './assess-tools.js?v=3';
import { box, BOX_CSS, assessForm, classesOf, currentTerm, download, readRows } from './assess-form.js?v=2';

export const GRADES_CSS = `
  .k-page.wide { max-width: 1200px; }
  .gs-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin: var(--space-3) 0 var(--space-4); }
  .gs-bar .sp { flex: 1; }
  .k-menu[hidden] { display: none; }
  .k-menu button svg { flex: none; margin-inline-end: 8px; vertical-align: -3px; }
  .k-page__head a { color: inherit; }
  input[type=checkbox] { accent-color: var(--accent); }
  .gs-bar .k-tabs { border-bottom: 0; }
  .gs-tbl td a { color: inherit; font-weight: 600; text-decoration: none; }
  .gs-tbl td a:hover { text-decoration: underline; }
  .gs-tbl .num { text-align: right; font-variant-numeric: tabular-nums; }
  .gs-tbl tbody tr:hover { background: var(--surface-2, rgba(0,0,0,.03)); }
  .gs-meta { color: var(--ink-3); font: 400 13px/20px var(--font-sans); }
  .gs-opts { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 0 0 var(--space-3); }
  .gs-opts label { display: inline-flex; gap: 6px; align-items: center; font: 400 14px/24px var(--font-sans); }
  .gs-cuts { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; margin: 0 0 var(--space-2); font: 400 14px/20px var(--font-sans); }
  .gs-cuts input { width: 64px; }
  .gs-h { margin: var(--space-4) 0 var(--space-2); font: 600 15px/22px var(--font-sans); }
  /* 학기 성적 표: 평가 이름이 길어도 칸이 넓어지지 않게 줄바꿈하고, 번호·이름·점수는 한 줄로 */
  .gs-scroll { overflow-x: auto; }
  .gs-sem th, .gs-sem td { white-space: nowrap; vertical-align: bottom; }
  .gs-sem th.as .t { display: inline-block; max-width: 10em; white-space: normal; word-break: keep-all; line-height: 18px; text-align: right; }
  .gs-sem td { vertical-align: middle; }
  .gs-sign { cursor: pointer; border: 0; }
  .gs-sigimg { display: block; width: 100%; max-width: 360px; background: #fff; border: 1px solid var(--line); border-radius: 8px; }
  .gs-note { color: var(--ink-2); font: 400 13px/20px var(--font-sans); margin: 0 0 var(--space-2); }
  /* 미응시 모아 보기 */
  .ab-subj { margin: var(--space-5) 0 var(--space-2); font: 600 17px/24px var(--font-sans); }
  .ab-a { margin: 0 0 var(--space-3); padding-left: var(--space-3); border-left: 2px solid var(--line); }
  .ab-a > p { margin: 0 0 2px; }
  .ab-t a { color: inherit; font-weight: 600; text-decoration: none; }
  .ab-t a:hover, .ab-row a:hover { text-decoration: underline; }
  .ab-row { display: flex; align-items: center; gap: 6px; font: 400 14px/26px var(--font-sans); }
  .ab-row > a { color: inherit; font-weight: 600; text-decoration: none; white-space: nowrap; }
  .ab-row .ab-n { color: var(--warn); white-space: nowrap; }
  .ab-row.on { color: var(--ink-3); }
  .ab-row.on .ab-n { color: inherit; }
  .ab-row .k-ibtn { width: 26px; height: 26px; }
  .ab-row .k-ibtn[aria-pressed="true"] { color: var(--accent); }
  .ab-a details > summary { cursor: pointer; color: var(--ink-3); font: 400 14px/26px var(--font-sans); }
  .ab-a details .ab-row { padding-left: var(--space-3); }
` + BOX_CSS;
let cssIn = false;
// root 안에 그린다. embedded: 과목 화면 안(머리·'모든 과목 보기' 줄은 호출한 쪽 몫). syncUrl(tab, term, course): 주소 맞추기(호출한 쪽이 정함)
export async function mountGrades(root, { courseId = '', tab: tab0 = 'list', term: term0 = '', embedded = false, syncUrl = () => {}, autoNew = false, scoreHref = (aid, key) => `grade.html?a=${encodeURIComponent(aid)}${key ? '&c=' + encodeURIComponent(key) : ''}`, goScore = aid => { location.href = scoreHref(aid); } } = {}) {
  // 과목 화면(course.html)에는 이미 #body 가 있어서 붙여 쓸 때만 다른 id 를 쓴다
  const BODY = embedded ? '#gs-body' : '#body';
  if (!cssIn) { document.head.insertAdjacentHTML('beforeend', `<style>${GRADES_CSS}</style>`); cssIn = true; }
const ms = t => !t ? 0 : t.toMillis ? t.toMillis() : t.seconds ? t.seconds * 1000 : (Date.parse(t) || 0);
const termLabel = t => { const m = String(t || '').match(/^(\d+)-(\d)$/); return m ? `${m[1]}년 ${m[2]}학기` : (t || '학기 없음'); };

const [stSnap, aSnap, dSnap, tSnap] = await Promise.all([
  getDocs(collection(db, 'students')), getDocs(collection(db, 'score_assessments')),
  getDocs(query(collection(db, 'score_results'), where('dispute.checked', '==', false))), getDocs(collection(db, 'score_templates')),
]);
let templates = tSnap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.subject).localeCompare(String(b.subject), 'ko'));
const students = stSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.schoolName && SC.nv(s.grade) && SC.nv(s.class) && !s.isMaster && !s.isTester);
const classes = classesOf(students);
const classByKey = Object.fromEntries(classes.map(c => [c.key, { ...c, students: [] }]));
students.forEach(s => classByKey[SC.classKey(s.schoolName, s.grade, s.class)]?.students.push(s));
Object.values(classByKey).forEach(c => c.students.sort((a, b) => (Number(SC.nv(a.number)) || 0) - (Number(SC.nv(b.number)) || 0)));
const assessments = aSnap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
const disputes = {}; dSnap.docs.forEach(d => { const a = d.data().assessmentId; disputes[a] = (disputes[a] || 0) + 1; });
const subjects = [...new Set([...assessments.map(a => a.subject), ...templates.map(t => t.subject)].filter(Boolean))].sort();
const terms = [...new Set([currentTerm(), ...assessments.map(a => a.term).filter(Boolean)])].sort().reverse();
// ?course=과목 → 과목 [평가] 탭에서 온 것: 머리글은 그 과목 탭, 목록은 그 과목 반에 배정한 평가만, 학기는 그 과목 학기(2026-12-02)
const course = courseId ? await getDoc(doc(db, 'courses', courseId)).then(d => d.exists() ? { id: d.id, ...d.data() } : null).catch(() => null) : null;
const courseKeys = course ? new Set((course.classes || []).map(c => SC.classKey(course.schoolName, course.grade, c))) : null;
const inCourse = a => !courseKeys || (a.classKeys || []).some(k => courseKeys.has(k));
let tab = ['sem', 'ded', 'abs'].includes(tab0) ? tab0 : 'list', term = terms.includes(term0) ? term0 : course ? `${course.year}-${course.semester}` : currentTerm();
const clsLabel = k => { const c = classByKey[k]; return c ? `${c.grade}학년 ${c.cls}반` : k; };

// 과목 안(?course=)이면 과목 머리(course-head.js §8.51): [평가] › 학기 성적(tab=sem)이면 안쪽 탭은 숨기고, 그 밖(평가 목록·미응시·감점 사유)은 [평가] › 채점 아래.
root.innerHTML = `${course && !embedded && tab !== 'sem' ? `<p class="k-muted" style="margin:0 0 var(--space-4)">이 과목 반에 배정한 평가입니다. <a href="grades.html?term=${encodeURIComponent(term)}">모든 과목 보기</a></p>` : ''}
  <div class="gs-bar"><div class="k-tabs" role="tablist" id="tabs"${course && tab === 'sem' ? ' hidden' : ''}><button class="k-tab" role="tab" data-tab="list">평가</button><button class="k-tab" role="tab" data-tab="abs">미응시</button>${course ? '' : '<button class="k-tab" role="tab" data-tab="sem">학기 성적</button>'}<button class="k-tab" role="tab" data-tab="ded">감점 사유</button></div>
    <select class="k-select" id="term" aria-label="학기">${terms.map(t => `<option value="${esc(t)}">${esc(termLabel(t))}</option>`).join('')}</select>
    <span class="sp"></span><span id="acts"></span></div>
  <div id="${BODY.slice(1)}"></div>`;

function paint() {
  $('#tabs').querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
  $('#term').value = term; $('#term').hidden = tab === 'ded';
  $('#acts').innerHTML = tab === 'ded' ? `<button class="k-btn k-btn--ghost" id="b-tform">${icon('download', 16)} 양식 내려받기</button> <label class="k-btn k-btn--primary">${icon('upload', 16)} 파일 올리기<input type="file" id="b-tup" accept=".csv,.xlsx,.xls,text/csv" hidden></label>`
    : tab === 'abs' ? `<label class="gs-meta" style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="ab-done" ${ab.doneOnly ? 'checked' : ''}> 끝난 평가만</label>`
    : tab === 'list'
    ? `<span style="position:relative;display:inline-block"><button class="k-btn k-btn--primary" id="b-add" aria-haspopup="menu" aria-expanded="false">${icon('plus', 16)} 만들기</button>
        <div class="k-menu" id="imp-menu" role="menu" hidden style="position:absolute;right:0;top:calc(100% + 4px);z-index:20;white-space:nowrap"><button type="button" role="menuitem" id="b-new">${icon('plus', 16)} 새 평가</button><button type="button" role="menuitem" id="b-exam">${icon('import', 16)} 시험에서 가져오기</button><button type="button" role="menuitem" id="b-ailab">${icon('ai', 16)} AI 실험실 과제에서</button>${course ? `<button type="button" role="menuitem" id="b-work">${icon('code', 16)} 수업 작품(스크래치 등)에서</button>` : ''}</div></span>`
    : `<button class="k-btn" id="b-semcsv">${icon('download', 16)} 성적 내려받기</button>`;
  syncUrl(tab, term, course);
  if (tab === 'list') paintList(); else if (tab === 'ded') paintDed(); else if (tab === 'abs') paintAbs(); else paintSem();
}
function paintList() {
  const list = assessments.filter(a => (a.term || '') === term && inCourse(a));
  $(BODY).innerHTML = list.length ? `<table class="k-table gs-tbl"><thead><tr><th>평가</th><th>과목</th><th class="num">만점</th><th>반</th><th></th></tr></thead><tbody>${list.map(a => {
    const ks = a.classKeys || [], pub = (a.publishedClasses || []).filter(k => ks.includes(k)).length;
    return `<tr data-aid="${esc(a.id)}"><td><a href="${scoreHref(a.id)}">${esc(a.title)}</a>${a.source?.type === 'exam' ? ' <span class="gs-meta">시험</span>' : ''}${toolNames(a).map(n => ` <span class="gs-meta">${esc(n)}</span>`).join('')}</td>
      <td>${esc(a.subject || '—')}</td><td class="num">${esc(a.maxScore ?? '–')}</td><td class="gs-meta">${ks.map(clsLabel).map(esc).join(', ') || '없음'}</td>
      <td>${disputes[a.id] ? chip('warn', `이의신청 ${disputes[a.id]}`) : ''} ${pub ? chip(pub === ks.length ? 'done' : '', pub === ks.length ? '공개' : `공개 ${pub}/${ks.length}`) : ''}</td></tr>`;
  }).join('')}</tbody></table>` : `<p class="k-muted">${esc(termLabel(term))} 평가가 없습니다. [새 평가]로 만들거나 과목 평가 계획에서 잇습니다.</p>`;
}
$('#tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; paint(); } };
$('#term').onchange = e => { term = e.target.value; sem.subject = ''; sem.gk = ''; paint(); };
$(BODY).addEventListener('click', e => { const tr = e.target.closest('tr[data-aid]'); if (tr && !e.target.closest('a')) goScore(tr.dataset.aid); });
const impMenu = open => { const m = $('#imp-menu'); if (!m) return; m.hidden = !open; $('#b-add')?.setAttribute('aria-expanded', String(open)); };
document.addEventListener('click', e => { if (!e.target.closest('#imp-menu, #b-add')) impMenu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') impMenu(false); });
$('#acts').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'b-add') { impMenu($('#imp-menu')?.hidden !== false); return; }
  if (b.closest('#imp-menu')) impMenu(false);
  if (b.id === 'b-new') { const r = await assessForm(null, { classes, subjects }); if (r) goScore(r.id); }
  if (b.id === 'b-exam') fromExam();
  if (b.id === 'b-work') importFromTool(work, { course, assessments, term, clsLabel, onDone: id => goScore(id) });
  if (b.id === 'b-ailab') importFromTool(ailab, { course, assessments, term, clsLabel, onDone: id => goScore(id) });
  if (b.id === 'b-semcsv') semCsv();
  if (b.id === 'b-tform') download('감점사유_양식.csv', SC.toCSV([SC.TEMPLATE_HEADER, ['정보', 'A1', '분량 미달'], ['정보', 'A2', '제출 기한 초과'], ['정보', 'A3', '형식 미준수']]));
};
$('#acts').addEventListener('change', e => { if (e.target.id === 'ab-done') { ab.doneOnly = e.target.checked; try { localStorage.setItem('kakaAbsDoneOnly', ab.doneOnly ? '1' : ''); } catch {} paintAbs(); } if (e.target.id === 'b-tup' && e.target.files[0]) uploadTemplates(e.target.files[0]); });

// ── 감점 사유 — 과목마다 코드·사유 목록(score_templates). 채점 화면에서 학생마다 고른다(학생에게 보임) ──
function paintDed() {
  $(BODY).innerHTML = `<p class="gs-note">과목마다 감점 사유를 코드와 함께 둡니다. 평가의 <b>과목</b>이 같으면 채점 화면 오른쪽 칸에서 학생마다 고를 수 있고, 학생 점수 화면에 보입니다. 양식: <b>과목, 코드, 사유</b>(CSV·엑셀). 같은 과목을 다시 올리면 그 과목 목록이 새 파일로 바뀝니다. 이미 고른 사유 문구는 그대로 남습니다.</p>`
    + (templates.length ? templates.map(t => `<p class="gs-h">${esc(t.subject)} <span class="gs-meta">${(t.items || []).length}개</span> <button class="k-ibtn" data-tdel="${esc(t.id)}" data-tip="이 과목 감점 사유 지우기" aria-label="${esc(t.subject)} 감점 사유 지우기">${icon('trash', 16)}</button></p>
      <table class="k-table gs-tbl"><tbody>${(t.items || []).map(i => `<tr><td style="width:96px"><b>${esc(i.code)}</b></td><td>${esc(i.label)}</td></tr>`).join('')}</tbody></table>`).join('')
      : '<p class="k-muted">등록된 감점 사유가 없습니다. 양식을 내려받아 채운 뒤 올리세요.</p>');
}
$(BODY).addEventListener('click', async e => {
  const b = e.target.closest('[data-tdel]'); if (!b) return;
  const t = templates.find(x => x.id === b.dataset.tdel); if (!t) return;
  if (!confirm(`${t.subject} 과목의 감점 사유 ${(t.items || []).length}개를 지울까요? 이미 고른 사유 문구는 그대로 남습니다.`)) return;
  try { await deleteDoc(doc(db, 'score_templates', t.id)); templates = templates.filter(x => x.id !== t.id); paintDed(); toast('지웠습니다'); }
  catch (err) { toast('지우지 못했습니다: ' + err.message); }
});
async function uploadTemplates(f) {
  let parsed;
  try { parsed = SC.parseTemplateRows(await readRows(f)); } catch (err) { return toast('파일을 읽지 못했습니다: ' + err.message); }
  const subs = Object.entries(parsed.subjects);
  const m = box('감점 사유 미리보기', `${parsed.errors.length ? `<p class="g-err">${parsed.errors.map(esc).join('<br>')}</p>` : ''}
    ${subs.length ? subs.map(([s, items]) => { const old = templates.find(t => t.subject === s);
      return `<p class="g-sum"><b>${esc(s)}</b> ${items.length}개 ${old ? chip('accent', `있던 ${(old.items || []).length}개를 바꿈`) : chip('ok', '새 과목')}</p><p class="g-note">${items.map(i => `<b>${esc(i.code)}</b> ${esc(i.label)}`).join(' · ')}</p>`; }).join('') : '<p class="g-note">올릴 수 있는 줄이 없습니다.</p>'}`,
    subs.length ? `<button class="k-btn k-btn--primary" id="t-ok">${parsed.errors.length ? '오류 줄은 빼고 ' : ''}저장</button>` : '');
  $('#b-tup').value = '';
  if (!subs.length) return;
  m.q('#t-ok').onclick = async ev => {
    ev.target.disabled = true;
    try {
      for (const [subject, items] of subs) {
        const old = templates.find(t => t.subject === subject);
        if (old) { await updateDoc(doc(db, 'score_templates', old.id), { items, updatedAt: serverTimestamp() }); old.items = items; }
        else { const ref = await addDoc(collection(db, 'score_templates'), { subject, items, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }); templates.push({ id: ref.id, subject, items }); }
      }
      templates.sort((a, b) => String(a.subject).localeCompare(String(b.subject), 'ko'));
      m.close(); paintDed(); toast(`${subs.length}개 과목 감점 사유를 저장했습니다`);
    } catch (err) { toast('저장 실패: ' + err.message); ev.target.disabled = false; }
  };
}

// ── 시험에서 가져오기 — 시험 하나를 평가로(문항 = 요소). 채점·공개는 채점 화면에서 ──
async function fromExam() {
  const m = box('시험에서 가져오기', '<p class="g-note">불러오는 중…</p>');
  try {
    const [eSnap, asSnap] = await Promise.all([getDocs(collection(db, 'exams')), getDocs(collection(db, 'exam_assignments'))]);
    const asg = asSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const used = new Set(assessments.map(a => a.source?.examId).filter(Boolean));
    const exams = eSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(e => asg.some(a => a.examId === e.id)).sort((a, b) => String(a.title).localeCompare(String(b.title), 'ko'));
    m.body.innerHTML = `<p class="g-note">시험 문항이 채점 요소가 되고, 배정된 반이 대상 반이 됩니다. 이미 채점·공개한 학생 점수는 같이 들어옵니다. 남은 채점·공개는 채점 화면에서 합니다.</p>
      <label class="k-field"><span class="k-label">시험</span><select class="k-select" id="fe">${exams.map(e => `<option value="${esc(e.id)}" ${used.has(e.id) ? 'disabled' : ''}>${esc(e.title || e.id)}${used.has(e.id) ? ' (이미 있음)' : ''}</option>`).join('')}</select></label>`;
    if (!exams.length) { m.body.innerHTML = '<p class="g-note">배정한 시험이 없습니다.</p>'; return; }
    const sel = m.q('#fe'); sel.value = exams.find(e => !used.has(e.id))?.id || '';
    m.foot.insertAdjacentHTML('beforeend', '<button class="k-btn k-btn--primary" id="fe-ok">평가 만들기</button>');
    m.q('#fe-ok').onclick = async ev => {
      const examId = sel.value; if (!examId || used.has(examId)) return toast('시험을 고르세요.');
      ev.target.disabled = true;
      try {
        const pSnap = await getDocs(query(collection(db, 'exam_progress'), where('examId', '==', examId)));
        const graded = pSnap.docs.map(d => d.data()).filter(p => p.status === 'submitted' && p.needsManual === false).map(p => p.studentId).filter(Boolean);
        const r = await syncExamToScore(db, { examId, studentIds: graded });
        // 배정 → 대상 반(반까지 정한 배정은 그 반, 학년만 정한 배정은 그 학년 모든 반)
        const keys = new Set();
        asg.filter(a => a.examId === examId && a.schoolName).forEach(a => classes.filter(c => c.school === String(a.schoolName).trim() && (!a.grade || c.grade === Number(SC.nv(a.grade))) && (!a.class || c.cls === Number(SC.nv(a.class)))).forEach(c => keys.add(c.key)));
        if (keys.size) await updateDoc(doc(db, 'score_assessments', r.assessmentId), { classKeys: arrayUnion(...keys), ...(r.created ? { term } : {}), updatedAt: serverTimestamp() });
        goScore(r.assessmentId);
      } catch (err) { toast('실패: ' + err.message); ev.target.disabled = false; }
    };
  } catch (err) { m.body.innerHTML = `<p class="g-err">${esc(err.message)}</p>`; }
}

// ── 학기 성적 — 같은 학기·과목, 같은 학교·학년 평가를 합쳐 총점 → 등급(A~E). 옛 화면과 같은 계산(score-core semesterRows) ──
const sem = { subject: course?.name || '', gk: '', off: new Set(), cuts: [...SC.DEFAULT_CUTS], cache: {}, data: null };
try { const c = JSON.parse(localStorage.getItem('scoreSemCuts') || 'null'); if (Array.isArray(c) && c.length === 4) sem.cuts = c.map(Number); } catch {}
const gradeLabel = gk => { const c = classes.find(x => SC.gradeKeyOf(x.key) === gk); return c ? `${c.school} ${c.grade}학년` : gk; };
async function semResults(ids) {
  const need = ids.filter(id => !sem.cache[id]);
  for (let i = 0; i < need.length; i += 30) {
    const chunk = need.slice(i, i + 30);
    const snap = await getDocs(query(collection(db, 'score_results'), where('assessmentId', 'in', chunk)));
    chunk.forEach(id => { sem.cache[id] = {}; });
    snap.docs.forEach(d => { const r = d.data(); sem.cache[r.assessmentId][r.studentId] = r; });
  }
  return sem.cache;
}
// 학생 학기 점수 확인 서명(score_signs/{학기}_{학생}) — 서명 뒤 이 표의 점수가 바뀌었거나 새로 공개됐으면 '서명 뒤 바뀜'
async function semSigns(t) {
  if (!sem.signs?.[t]) { const s = await getDocs(query(collection(db, 'score_signs'), where('term', '==', t))); (sem.signs ||= {})[t] = Object.fromEntries(s.docs.map(d => [d.data().studentId, d.data()])); }
  return sem.signs[t];
}
const tsMsG = v => !v ? 0 : v.toMillis ? v.toMillis() : v.seconds ? v.seconds * 1000 : (Date.parse(v) || 0);
function signCell(sg, sid, use, cache) {
  if (!sg) return '<span class="gs-meta">—</span>';
  const ids = new Set((sg.items || []).map(x => x.id)), at = tsMsG(sg.at);
  const stale = use.some(a => { const r = cache[a.id]?.[sid]; return r?.published && (!ids.has(SC.resultId(a.id, sid)) || tsMsG(r.updatedAt) > at + 1000 || tsMsG(r.publishedAt) > at + 1000); });
  return `<button class="k-chip ${stale ? 'k-chip--warn' : 'k-chip--done'} gs-sign" data-sign="${esc(sid)}" title="${esc(new Date(at).toLocaleString('ko-KR'))}">${stale ? '서명 뒤 바뀜' : '서명'}</button>`;
}
async function paintSem() {
  const el = $(BODY);
  const inTerm = assessments.filter(a => a.term === term), subjOf = a => a.subject || '과목 없음';
  const subs = [...new Set(inTerm.map(subjOf))].sort();
  if (!subs.includes(sem.subject)) sem.subject = subs[0] || '';
  const inSubj = inTerm.filter(a => subjOf(a) === sem.subject);
  const gks = [...new Set(inSubj.flatMap(a => (a.classKeys || []).map(SC.gradeKeyOf)))].sort((a, b) => gradeLabel(a).localeCompare(gradeLabel(b), 'ko', { numeric: true }));
  if (!gks.includes(sem.gk)) sem.gk = gks[0] || '';
  const list = inSubj.filter(a => (a.classKeys || []).some(k => SC.gradeKeyOf(k) === sem.gk)).sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
  if (!list.length) { sem.data = null; el.innerHTML = `<p class="k-muted">${esc(termLabel(term))}에 과목이 있는 평가가 없습니다. 평가에 <b>과목</b>과 <b>학기</b>를 넣으면 여기서 합칩니다.</p>`; return; }
  const use = list.filter(a => !sem.off.has(a.id));
  const head = `<div class="gs-bar" style="margin-top:0"><select class="k-select" id="s-subj" aria-label="과목">${subs.map(x => `<option ${x === sem.subject ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
    <select class="k-select" id="s-gk" aria-label="학년">${gks.map(x => `<option value="${esc(x)}" ${x === sem.gk ? 'selected' : ''}>${esc(gradeLabel(x))}</option>`).join('')}</select></div>
    <p class="gs-h" style="margin-top:0">합칠 평가 ${use.length}/${list.length}</p>
    <div class="gs-opts">${list.map(a => `<label><input type="checkbox" data-a="${esc(a.id)}" ${sem.off.has(a.id) ? '' : 'checked'}>${esc(a.title)} <span class="gs-meta">/${esc(a.maxScore ?? '-')}</span></label>`).join('')}</div>
    <div class="gs-cuts">등급 기준(백분율 이상) ${['A', 'B', 'C', 'D'].map((L, i) => `<label>${L} <input class="k-input" data-cut="${i}" inputmode="decimal" value="${esc(sem.cuts[i])}"></label>`).join('')} <span class="gs-meta">E = 그 아래</span></div>`;
  el.innerHTML = head + '<p class="k-muted">불러오는 중…</p>';
  let cache; try { cache = await semResults(use.map(a => a.id)); } catch (e) { el.innerHTML = head + `<p class="g-err">점수를 불러오지 못했습니다: ${esc(e.message)}</p>`; return; }
  const cls = classes.filter(c => SC.gradeKeyOf(c.key) === sem.gk).map(c => classByKey[c.key]);
  const studs = cls.flatMap(c => c.students.map(s => ({ ...s, _ck: c.key })));
  const signs = await semSigns(term);
  const { maxTotal, rows } = SC.semesterRows(studs, use, cache, sem.cuts);
  sem.data = { use, rows, maxTotal };
  const dist = { A: 0, B: 0, C: 0, D: 0, E: 0 }; rows.forEach(r => { if (r.grade) dist[r.grade]++; });
  const blanks = rows.filter(r => r.blanks).length;
  el.innerHTML = head + `<p class="gs-note">만점 합계 <b>${esc(maxTotal)}</b>점${maxTotal !== 100 ? ' — 100점이 아니라서 총점 ÷ 만점 × 100으로 등급을 냅니다' : ''}. 미제출은 평가의 기본점수, 결과가 없는 칸은 0점으로 더하고 —로 보입니다.</p>
    <p class="gs-note">${Object.entries(dist).map(([g, n]) => `${g} ${n}명`).join(' · ')}${blanks ? ` · ${chip('warn', `빈 칸 있는 학생 ${blanks}명`)}` : ''}</p>
    ${use.length ? cls.map(c => { const rs = rows.filter(r => r.student._ck === c.key); return `<p class="gs-h">${c.grade}학년 ${c.cls}반 · ${rs.length}명</p>
      <div class="gs-scroll"><table class="k-table gs-tbl gs-sem"><thead><tr><th class="num">번호</th><th>이름</th>${use.map(a => `<th class="num as" title="${esc(a.title)}"><span class="t">${esc(a.title)} <span class="gs-meta">/${esc(a.maxScore ?? '-')}</span></span></th>`).join('')}<th class="num">총점 /${esc(maxTotal)}</th><th>등급</th><th>서명</th></tr></thead>
      <tbody>${rs.map(r => `<tr><td class="num">${esc(r.student.number)}</td><td>${esc(r.student.name)}</td>${r.scores.map(v => `<td class="num">${v == null ? '<span class="gs-meta">—</span>' : esc(v)}</td>`).join('')}<td class="num"><b>${esc(r.total ?? '—')}</b></td><td><b>${esc(r.grade)}</b></td><td>${signCell(signs[r.student.id], r.student.id, use, cache)}</td></tr>`).join('')}</tbody></table></div>`; }).join('') : '<p class="k-muted">합칠 평가를 하나 이상 고르세요.</p>'}`;
}
$(BODY).addEventListener('click', e => {
  const b = e.target.closest('[data-sign]'); if (!b) return;
  const sg = sem.signs?.[term]?.[b.dataset.sign]; if (!sg) return;
  const src = typeof sg.sig === 'string' && sg.sig.startsWith('data:image/png;base64,') ? sg.sig : '';
  box('학기 점수 확인 서명', `<p class="gs-note">${esc(new Date(tsMsG(sg.at)).toLocaleString('ko-KR'))} 서명 · 그때 본 점수</p>
    <table class="k-table gs-tbl"><tbody>${(sg.items || []).map(x => `<tr><td>${esc(x.title)}</td><td class="num">${esc(x.score ?? '-')} / ${esc(x.max ?? '-')}</td></tr>`).join('')}</tbody></table>
    ${src ? `<img class="gs-sigimg" src="${src}" alt="학생 서명">` : ''}`);
});
$(BODY).addEventListener('change', e => {
  const t = e.target;
  if (t.id === 's-subj') { sem.subject = t.value; sem.gk = ''; paintSem(); }
  if (t.id === 's-gk') { sem.gk = t.value; paintSem(); }
  if (t.dataset.a) { t.checked ? sem.off.delete(t.dataset.a) : sem.off.add(t.dataset.a); paintSem(); }
  if (t.dataset.cut != null) {
    const n = Number(t.value);
    if (t.value.trim() === '' || !Number.isFinite(n)) { t.value = sem.cuts[t.dataset.cut]; return; }
    sem.cuts[t.dataset.cut] = n; try { localStorage.setItem('scoreSemCuts', JSON.stringify(sem.cuts)); } catch {}
    paintSem();
  }
});
function semCsv() {
  if (!sem.data?.use.length) return toast('내려받을 성적이 없습니다.');
  const { use, rows, maxTotal } = sem.data;
  const out = [['학교', '학년', '반', '번호', '이름', ...use.map(a => `${a.title}(${a.maxScore ?? ''})`), `총점(${maxTotal})`, '등급']];
  rows.forEach(r => { const s = r.student; out.push([s.schoolName, SC.nv(s.grade), SC.nv(s.class), s.number, s.name, ...r.scores.map(v => v ?? ''), r.total ?? '', r.grade]); });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([SC.toCSV(out)], { type: 'text/csv;charset=utf-8' }));
  a.download = `학기성적_${term}_${sem.subject}_${gradeLabel(sem.gk)}.csv`.replace(/[\\/:*?"<>|]/g, '_'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
// ── 미응시 모아 보기 — 이 학기 모든 평가(평가 계획과 이어지지 않은 것도) × 대상 반. 판단은 과목 [평가] 탭과 같다(assess-view.js submittedIds) ──
//  반마다 [진행 중] 표시(score_assessments.ongoingClasses) — 켜면 흐리게, [끝난 평가만]이면 숨김. 응시 0명 반은 '아직 안 봄'으로 접는다.
const ab = { doneOnly: (() => { try { return localStorage.getItem('kakaAbsDoneOnly') === '1'; } catch { return false; } })(), sub: {} };
const abHref = scoreHref;
const studentsByKey = Object.fromEntries(Object.entries(classByKey).map(([k, c]) => [k, c.students]));
async function paintAbs() {
  const el = $(BODY);
  const list = assessments.filter(a => (a.term || '') === term && inCourse(a)).sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
  if (!list.length) { el.innerHTML = `<p class="k-muted">${esc(termLabel(term))} 평가가 없습니다.</p>`; return; }
  const t0 = term, open = new Set([...el.querySelectorAll('.ab-a details[open]')].map(d => d.closest('.ab-a').dataset.aid));
  if (!el.querySelector('.ab-a')) el.innerHTML = '<p class="k-muted">낸 기록을 모으는 중…</p>';
  let cache;
  try {
    [cache] = await Promise.all([semResults(list.map(a => a.id)),
      ...list.filter(a => !(a.id in ab.sub)).map(a => submittedIds(a).then(s => { ab.sub[a.id] = s; }, err => { console.warn('미응시 확인 실패', a.id, err); ab.sub[a.id] = null; }))]);
  } catch (err) { el.innerHTML = `<p class="g-err">불러오지 못했습니다: ${esc(err.message)}</p>`; return; }
  if (tab !== 'abs' || term !== t0) return;
  const groups = groupBySubject(list.map(a => ({ a, rows: absentRows(a, studentsByKey, Object.values(cache[a.id] || {}), ab.sub[a.id]) })));
  const total = groups.reduce((t, g) => t + g.items.reduce((u, x) => u + absentCount(visibleRows(x.rows, ab.doneOnly)), 0), 0);
  const names = r => r.absent.map(s => `${esc(s.number ?? '')} ${esc(s.name || '')}`.trim()).join(', ');
  const tog = (a, r) => `<button type="button" class="k-ibtn" data-ongo="${esc(a.id)}" data-key="${esc(r.key)}" aria-pressed="${r.ongoing}" data-tip="${r.ongoing ? '진행 중 표시 끄기(끝난 평가로)' : '진행 중으로 표시'}" aria-label="${esc(clsLabel(r.key))} ${r.ongoing ? '진행 중 표시 끄기' : '진행 중으로 표시'}">${icon('clock', 16)}</button>`;
  const row = (a, r, body) => `<div class="ab-row${r.ongoing ? ' on' : ''}" data-row="${esc(a.id)}|${esc(r.key)}"><a href="${abHref(a.id, r.key)}">${esc(clsLabel(r.key))}</a> ${body}${r.ongoing ? ' ' + chip('', '진행 중') : ''} ${tog(a, r)}</div>`;
  const links = (a, rs) => rs.map(r => `<a href="${abHref(a.id, r.key)}">${esc(clsLabel(r.key))}</a>`).join(', ');
  const item = ({ a, rows, notTarget }) => {
    const vis = visibleRows(rows, ab.doneOnly), hidden = rows.length - vis.length;
    const by = st => vis.filter(r => r.state === st);
    const none = by('none'), done = by('done'), unk = by('unknown');
    return `<div class="ab-a" data-aid="${esc(a.id)}"><p class="ab-t"><a href="${abHref(a.id)}">${esc(a.title)}</a>${a.source?.type === 'exam' ? ' <span class="gs-meta">시험</span>' : ''}</p>
      ${by('partial').map(r => row(a, r, `<span class="ab-n">미응시 ${r.absent.length}명:</span> <span>${names(r)}</span>`)).join('')}
      ${done.length ? `<p class="gs-meta">모두 응시: ${links(a, done)}</p>` : ''}
      ${unk.length ? `<p class="gs-meta">알 수 없음(제출물 출처가 없는 평가 — 채점 화면에서 확인): ${links(a, unk)}</p>` : ''}
      ${none.length ? `<details${open.has(a.id) ? ' open' : ''}><summary>아직 안 봄 ${none.length}반 (응시 0명)</summary>${none.map(r => row(a, r, `<span class="gs-meta">${r.total}명 모두 낸 기록 없음</span>`)).join('')}</details>` : ''}
      ${by('empty').length ? `<p class="gs-meta">학생 없음: ${links(a, by('empty'))}</p>` : ''}
      ${notTarget.length ? `<p class="gs-meta">대상 반 아님: ${notTarget.map(k => esc(clsLabel(k))).join(', ')}</p>` : ''}
      ${hidden ? `<p class="gs-meta">진행 중 ${hidden}반 숨김</p>` : ''}</div>`;
  };
  el.innerHTML = `<p class="gs-note">이 학기 평가마다 대상 반의 <b>미응시(낸 기록 없음)</b> 학생입니다. 내기만 하고 비어 있는 제출도 응시로 치고, 낸 기록이 없어도 선생님이 점수를 준 학생(기본점수 등)은 빠집니다. 깍두기·마스터 계정은 뺍니다.
    아직 받는 중인 반은 ${icon('clock', 14)}로 <b>진행 중</b> 표시를 켜면 [끝난 평가만]에서 숨겨집니다. 미응시 합계 <b>${total}명</b>.</p>`
    + groups.map(g => `<h2 class="ab-subj">${esc(g.subject)}</h2>${g.items.map(item).join('')}`).join('');
}
$(BODY).addEventListener('click', async e => {
  const b = e.target.closest('[data-ongo]'); if (!b) return;
  const a = assessments.find(x => x.id === b.dataset.ongo); if (!a) return;
  const key = b.dataset.key, on = !(a.ongoingClasses || []).includes(key);
  b.disabled = true;
  try {
    await updateDoc(doc(db, 'score_assessments', a.id), { ongoingClasses: on ? arrayUnion(key) : arrayRemove(key), updatedAt: serverTimestamp() });
    a.ongoingClasses = on ? [...new Set([...(a.ongoingClasses || []), key])] : (a.ongoingClasses || []).filter(k => k !== key);
    paintAbs(); toast(on ? `${clsLabel(key)} 진행 중으로 표시했습니다` : `${clsLabel(key)} 진행 중 표시를 껐습니다`);
  } catch (err) { b.disabled = false; toast('저장하지 못했습니다: ' + err.message); }
});
paint();
  if (autoNew && tab === 'list') $('#b-new')?.click();
}
