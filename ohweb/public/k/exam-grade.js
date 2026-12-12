// 과목 [평가] › 시험 › 채점(PLATFORM-DESIGN §8.54 조각 5): 문항별 채점을 과목 화면 안에서 — 문항 고르기 · 학생 답에 점수·사유 · AI 제안 [적용] · 반별 [공개].
// 저장·공개 계산은 admin.html 문항별 채점과 같은 k/exam-grade-core.js(exam_results 임시 저장 → 반 공개로 needsManual 해제). 점수는 [공개]해야 학생에게 보인다.
// AI 채점 요청·채점 기준 쓰기·학생 답 번역 만들기·학생별 채점 창은 아직 admin.html.
import { esc, chip, db, collection, getDocs, doc, getDoc, query, where, toast } from './k.js?v=1203';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1136';
import { examWarn } from '../exam-score-sync.js?v=20261127a';
import { qgAuto, qgNeeds, progOf, isDone, classKey, byClassNum, withStudentId, saveScoreDoc, publishTargets, publishStudents, attachAnswersFrom } from './exam-grade-core.js?v=1219';

const q = encodeURIComponent;
const TYPE = { mc: '객관식', sa: '단답형', essay: '서술형', code: '코딩' };
export async function loadGrade(course, examId, asId = '') {
  const [pSnap, rSnap, qSnap, eSnap] = await Promise.all([
    getDocs(query(collection(db, 'exam_progress'), where('examId', '==', examId))),
    getDocs(query(collection(db, 'exam_results'), where('examId', '==', examId))),
    getDocs(query(collection(db, 'exam_questions'), where('examId', '==', examId))),
    getDoc(doc(db, 'exams', examId)),
  ]);
  const progs = pSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.status === 'submitted' && (!asId || p.asId === asId)).map(withStudentId);
  const results = rSnap.docs.map(d => ({ docId: d.id, ...d.data() })).filter(r => !asId || r.asId === asId);
  const questions = await attachAnswersFrom(db, qSnap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order || 0) - (b.order || 0)));
  const first = questions.find(x => results.some(r => r.questionId === x.id && !isDone(r, progs))) || questions[0];
  return { examId, asId, title: eSnap.exists() ? eSnap.data().title || examId : examId, progs, results, questions, qId: first?.id || '', onlyTodo: false };
}
const done = (st, r) => isDone(r, st.progs);
const rowsOf = (st, qq) => st.results.filter(r => r.questionId === qq.id && progOf(st.progs, r)).sort(byClassNum);
function card(st, qq, r) {
  const max = Number(qq.points) || 0, p = progOf(st.progs, r), dn = done(st, r), published = p?.needsManual === false;
  const val = qq.type === 'mc' ? (r.value === '' || r.value == null ? '(미답)' : `${parseInt(r.value) + 1}번. ${qq.options?.[parseInt(r.value)] ?? ''}`) : String(r.value ?? '');
  const cur = r.teacherGradedAt || published || !qgNeeds(r) ? (r.type === 'mc' && r.feedback === 'manual' && !r.teacherGradedAt ? (r.check === 'correct' ? max : 0) : (r.score ?? 0)) : '';
  const reason = qgAuto(r.feedback) || r.feedback === 'manual' ? '' : (r.feedback || '');
  const warn = p && examWarn(p);
  const quick = max <= 10 ? Array.from({ length: max + 1 }, (_, s) => `<button type="button" class="k-btn k-btn--sm ${String(cur) === String(s) ? '' : 'k-btn--ghost'} eg-s" data-eg-score="${esc(r.docId)}" data-v="${s}" aria-pressed="${String(cur) === String(s)}">${s}</button>`).join('') : '';
  const aiSame = dn && Number(r.score) === Number(r.aiScore);
  const ai = r.aiScore == null && !r.aiFlag ? '' : `<div class="eg-ai${r.aiFlag ? ' is-flag' : ''}"><span><b>AI 제안 ${esc(r.aiScore ?? '-')}점</b>${r.aiReason ? ' · ' + esc(r.aiReason) : ''}${r.aiFlag ? ` ${chip('warn', '확인 필요' + (r.aiFlagReason ? ': ' + r.aiFlagReason : ''))}` : ''}</span>
      ${r.aiScore != null && !aiSame ? `<button type="button" class="k-btn k-btn--sm ${dn ? 'k-btn--ghost' : ''}" data-eg-ai="${esc(r.docId)}">적용</button>` : aiSame ? '<span class="k-muted t-small">적용함</span>' : ''}</div>`;
  return `<div class="eg-card" id="eg_${esc(r.docId)}">
    <div class="eg-who"><b>${esc(r.class || '-')}반 ${esc(r.num || '')}번 ${esc(r.name || '')}</b>${p?.form ? ` · ${esc(p.form)}형` : ''}${warn ? ` ${chip('warn', warn.split(' — ')[0].replace(/^⚠\s*/, ''))}` : ''}
      <span>${published ? chip('done', '공개됨') : dn ? '<span class="k-muted t-small">채점함</span>' : chip('warn', '채점 전')}</span></div>
    <div class="eg-ans">${val.trim() ? esc(val) : '<span class="k-muted">(빈 답)</span>'}</div>
    ${r.valueKo ? `<div class="eg-ko">${esc(r.valueKo)}</div>` : ''}
    ${(qq.type === 'essay' || qq.type === 'sa') ? `<div class="k-muted t-small">${val.replace(/\s/g, '').length}자 (공백 빼고)</div>` : ''}
    ${r.feedback && qgAuto(r.feedback) ? `<div class="k-muted t-small">자동 판정: ${esc(r.feedback)}</div>` : ''}${ai}
    <div class="eg-in"><span class="eg-quick">${quick}</span><input class="k-input eg-score" type="number" min="0" max="${max}" value="${esc(cur)}" data-eg-input="${esc(r.docId)}" aria-label="점수(0~${max})"> <span class="k-muted t-small">/ ${max}</span>
      <input class="k-input eg-reason" value="${esc(reason)}" placeholder="사유(학생에게 보임, 비워도 돼요)" data-eg-reason="${esc(r.docId)}" aria-label="사유"></div></div>`;
}
export function gradeView(st, course) {
  const head = `<div class="as-head"><button type="button" class="k-btn k-btn--sm k-btn--ghost" data-eg-back>← 시험 목록</button></div><h2 class="t-heading" style="margin:0 0 var(--space-3)">${esc(st.title)} — 채점</h2>`;
  if (!st.progs.length) return head + '<p class="k-muted">제출한 학생이 아직 없어요.</p>';
  const classes = [...new Map([...st.progs].sort(byClassNum).map(p => [classKey(p), []])).keys()];
  const pub = classes.map(k => {
    const items = st.progs.filter(p => classKey(p) === k), n = items.filter(p => p.needsManual === false).length, ready = publishTargets(st.progs, st.results, k).length;
    return `<div class="eg-pub"><b>${esc(k)}</b><span class="k-muted t-small">공개 ${n} · 공개 가능 ${ready}${items.length - n - ready ? ` · 채점 중 ${items.length - n - ready}` : ''} / ${items.length}명</span>
      <button type="button" class="k-btn k-btn--sm ${ready ? '' : 'k-btn--ghost'}" data-eg-pub="${esc(k)}"${ready ? '' : ' disabled'}>공개하기</button></div>`;
  }).join('');
  const chips = st.questions.map((x, i) => { const rs = rowsOf(st, x), dn = rs.filter(r => done(st, r)).length, ai = rs.filter(r => !done(st, r) && r.aiScore != null).length;
    return `<button type="button" class="k-chip er-chip" data-eg-q="${esc(x.id)}" aria-pressed="${x.id === st.qId}">${x.form ? esc(x.form) + '형 ' : ''}Q${i + 1} ${esc(TYPE[x.type] || x.type)} ${Number(x.points) || 0}점 <span class="k-muted">${dn}/${rs.length}</span>${ai ? ` <span title="AI 제안">${icon('ai', 12)}${ai}</span>` : ''}</button>`; }).join('');
  const qq = st.questions.find(x => x.id === st.qId);
  let body = '<p class="k-muted">문항을 고르세요.</p>';
  if (qq) {
    let rs = rowsOf(st, qq); const total = rs.length, todo = rs.filter(r => !done(st, r)).length;
    if (st.onlyTodo) rs = rs.filter(r => !done(st, r));
    const key = qq.type === 'mc' ? (Array.isArray(qq.options) && qq.answer !== undefined ? `${parseInt(qq.answer) + 1}번. ${qq.options[parseInt(qq.answer)] ?? ''}` : '') : (qq.answer || '');
    const sugg = rowsOf(st, qq).filter(r => !done(st, r) && r.aiScore != null), safe = sugg.filter(r => !r.aiFlag);
    body = `<div class="eg-q"><b>${esc(qq.title || '')}</b>${qq.content ? `<details><summary class="k-muted t-small">문항 내용 보기</summary><div class="eg-ans" style="margin-top:6px">${esc(qq.content)}</div></details>` : ''}${key ? `<div class="t-small" style="margin-top:6px"><b>정답·기준:</b> ${esc(key)}</div>` : ''}</div>
      ${sugg.length ? `<div class="eg-bar"><button type="button" class="k-btn k-btn--sm"${safe.length ? '' : ' disabled'} data-eg-aiall>AI 제안 모두 적용(${safe.length}명)</button><span class="k-muted t-small">'확인 필요' ${sugg.length - safe.length}명은 빼고 적용해요. [공개] 전까지 학생에게 안 보여요.</span></div>` : ''}
      <div class="eg-bar"><span><b>${total - todo}</b> / ${total}명 채점${todo ? ` · 남은 ${todo}명` : ' · 다 했어요'}</span><label class="t-small"><input type="checkbox" data-eg-todo${st.onlyTodo ? ' checked' : ''}> 채점 전만 보기</label></div>
      ${rs.length ? rs.map(r => card(st, qq, r)).join('') : '<p class="k-muted">보일 답이 없어요.</p>'}`;
  }
  return `${head}<p class="k-muted t-small" style="max-width:640px">점수·사유는 바로 저장되지만 학생에게는 [공개하기]를 누른 반만 보여요. 공개하면 '시험 점수 확인'에 이 시험 평가가 만들어집니다.</p>
    <div class="eg-pubs">${pub}</div><div class="er-cls">${chips}</div>${body}
    <p class="k-muted t-small" style="margin-top:var(--space-5)">AI 채점 요청·채점 기준 쓰기는 <a href="../admin.html?course=${q(course.id)}#grade=${q(st.examId)}">시험 관리 화면</a>에서 해요.</p>`;
}
export const GRADE_CSS = `.eg-pubs { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: 0 0 var(--space-4); }
  .eg-pub { display: flex; align-items: center; gap: var(--space-2); padding: 8px 12px; border: 1px solid var(--line); border-radius: var(--radius-sm); }
  .eg-q { padding: 10px 0 var(--space-3); border-top: 1px solid var(--line); }
  .eg-bar, .eg-q { max-width: 760px; }
  .eg-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); margin: 0 0 var(--space-2); }
  .eg-card { padding: 14px 2px; border-bottom: 1px solid var(--line); max-width: 760px; }
  .eg-who { display: flex; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap; font: 500 14px/20px var(--font-sans); margin-bottom: 6px; }
  .eg-ans { white-space: pre-wrap; word-break: break-word; padding: 10px 12px; border-radius: var(--radius-sm); background: var(--surface-2); font: 400 15px/1.55 var(--font-sans); }
  .eg-ko { white-space: pre-wrap; margin-top: 6px; padding: 6px 12px; border-left: 3px solid var(--line-strong); font: 400 14px/1.5 var(--font-sans); }
  .eg-ai { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-2); margin-top: 8px; padding: 8px 10px; border-left: 2px solid var(--line-strong); font: 400 14px/1.5 var(--font-sans); }
  .eg-ai.is-flag { background: var(--surface-2); }
  .eg-in { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin-top: 8px; }
  .eg-quick { display: inline-flex; flex-wrap: wrap; gap: 4px; } .eg-s { min-width: 34px; }
  .eg-score { width: 76px; } .eg-reason { flex: 1; min-width: 200px; }`;

const scoreOf = (st, docId) => { const r = st.results.find(x => x.docId === docId); return { r, qq: st.questions.find(x => x.id === r?.questionId) }; };
async function save(st, docId, data, render) {
  const r = st.results.find(x => x.docId === docId);
  return r ? saveScoreDoc(db, { r, data, progs: st.progs, results: st.results, examId: st.examId, notify: toast }) : false;
}
async function setScore(st, docId, v, { fromAi = false, render }) {
  const { r, qq } = scoreOf(st, docId); if (!r) return;
  const max = Number(qq?.points) || Number(r.maxScore) || 0;
  const score = Math.max(0, Math.min(max, parseInt(v, 10) || 0));
  const reasonInp = document.querySelector(`#eg_${CSS.escape(docId)} .eg-reason`);
  const reason = fromAi ? (r.aiReason || '') : reasonInp ? reasonInp.value.trim() : undefined;
  const data = { score, aiApplied: !!fromAi };
  if (reason !== undefined) data.feedback = reason || (qgAuto(r.feedback) ? r.feedback : '');
  if (!(await save(st, docId, data, render))) return;
  const list = rowsOf(st, qq), i = list.findIndex(x => x.docId === docId);
  const next = list.slice(i + 1).find(x => !done(st, x));
  render(); if (next) document.getElementById('eg_' + next.docId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
// 클릭: 처리했으면 true(비동기 처리도 true 로 먼저 알림)
export function onGradeClick(b, { st, render, back, course }) {
  const d = b.dataset;
  if ('egBack' in d) { back(); return true; }
  if (d.egQ) { st.qId = d.egQ; render(); scrollTo(0, 0); return true; }
  if (d.egScore) { setScore(st, d.egScore, d.v, { render }); return true; }
  if (d.egAi) { setScore(st, d.egAi, scoreOf(st, d.egAi).r?.aiScore, { fromAi: true, render }); return true; }
  if ('egAiall' in d) { (async () => {
    const qq = st.questions.find(x => x.id === st.qId);
    const list = rowsOf(st, qq).filter(r => !done(st, r) && r.aiScore != null && !r.aiFlag);
    if (!list.length || !confirm(`AI 제안 ${list.length}개를 그대로 점수로 저장할까요?\n('확인 필요' 답은 빼요. 적용해도 [공개] 전까지 학생에게 안 보여요.)`)) return;
    let n = 0; for (const r of list) if (await save(st, r.docId, { score: r.aiScore, feedback: r.aiReason || '', aiApplied: true }, render)) n++;
    toast(`${n}명 적용했어요.`); render();
  })(); return true; }
  if (d.egPub) { (async () => {
    const targets = publishTargets(st.progs, st.results, d.egPub); if (!targets.length) return;
    const warns = targets.filter(p => examWarn(p));
    if (!confirm(`${d.egPub} 학생 ${targets.length}명의 점수를 공개할까요?\n'시험 점수 확인'에 문항별 점수·사유가 올라가고 그 반이 공개돼요.`
      + (warns.length ? `\n\n※ 이탈 2회 이상·제출 시간 초과 ${warns.length}명: ${warns.map(p => `${p.num || ''}번 ${p.name || ''}`).join(', ')}\n점수는 그대로 올리고 점수 확인의 비고에 표시해요.` : ''))) return;
    try {
      const sr = await publishStudents(db, { targets, results: st.results, examId: st.examId });
      toast(`${d.egPub} ${targets.length}명 공개 — 시험 점수 확인 "${sr.title}"${sr.created ? '(새로 만듦)' : ''}${sr.skipped.length ? ` · 직접 고친 ${sr.skipped.length}명은 그대로 둠` : ''}`);
    } catch (e) { toast('공개하지 못했어요: ' + e.message); }
    render();
  })(); return true; }
  return false;
}
// 입력 칸 change: 점수 숫자 · 사유
export function onGradeChange(el, { st, render }) {
  const d = el.dataset;
  if (d.egInput) { setScore(st, d.egInput, el.value, { render }); return true; }
  if (d.egReason) { const r = st.results.find(x => x.docId === d.egReason); if (r && done(st, r)) save(st, d.egReason, { feedback: el.value.trim() || (qgAuto(r.feedback) ? r.feedback : '') }, render); return true; }
  if ('egTodo' in d) { st.onlyTodo = el.checked; render(); return true; }
  return false;
}
