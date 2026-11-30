// 평가 만들기·고치기·지우기 — k/grades.html(목록)과 k/grade.html(채점)이 같이 쓴다(PLATFORM-DESIGN §8.38).
// 옛 score.html assessForm 과 같은 규칙: 점수가 든 반은 못 뺌, 요소별 점수가 든 뒤엔 요소 수를 못 바꿈(이름·배점은 됨),
// 고치면 학생 화면용 복사본(평가명·과목·학기·만점·요소 이름/배점)도 맞추고, 기본점수가 바뀌면 미제출 학생에게 반영(이력).
import { db, collection, doc, getDocs, addDoc, updateDoc, serverTimestamp, writeBatch, esc, toast } from './k.js?v=1151';
import * as SC from '../score-core.js';

export const currentTerm = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1 >= 8 ? 2 : 1}`; };
export async function commitOps(ops) { for (let i = 0; i < ops.length; i += 400) { const b = writeBatch(db); ops.slice(i, i + 400).forEach(f => f(b)); await b.commit(); } }

// ── 파일 내려받기·읽기(CSV·엑셀) ──
export function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name.replace(/[\\/:*?"<>|]/g, '_'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
let xlsxLib = null;
async function loadXLSX() {
  if (xlsxLib) return xlsxLib;
  await new Promise((ok, fail) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; sc.onload = ok; sc.onerror = () => fail(new Error('엑셀 읽기 도구를 불러오지 못했습니다. CSV로 저장해서 올려 주세요.')); document.head.append(sc); });
  return (xlsxLib = window.XLSX);
}
export async function readRows(file) {
  const buf = await file.arrayBuffer();
  if (/\.xlsx?$/i.test(file.name)) {
    const X = await loadXLSX(), wb = X.read(buf, { type: 'array' });
    return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }).map(r => r.map(c => String(c ?? '').trim())).filter(r => r.some(c => c !== ''));
  }
  return SC.parseCSV(SC.decodeText(buf));
}

// 여러 단계 창
export function box(title, body, foot = '') {
  const w = document.createElement('div'); w.className = 'g-modal';
  w.innerHTML = `<div class="k-dialog g-dlg" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2 class="k-dialog__title">${esc(title)}</h2><div class="g-dlg__body">${body}</div>
    <div class="k-dialog__actions"><button type="button" class="k-btn k-btn--ghost" data-x>닫기</button>${foot}</div></div>`;
  const close = () => w.remove();
  w.addEventListener('click', e => { if (e.target === w || e.target.closest('[data-x]')) close(); });
  w.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  document.body.append(w);
  return { el: w, body: w.querySelector('.g-dlg__body'), foot: w.querySelector('.k-dialog__actions'), close, q: s => w.querySelector(s) };
}
export const BOX_CSS = `
  .g-modal { position: fixed; inset: 0; z-index: 40; display: grid; place-items: center; padding: 16px; background: rgba(20,24,22,.32); }
  .g-dlg { width: min(640px, 100%); max-height: 86vh; overflow: auto; }
  .g-dlg__body { display: grid; gap: var(--space-2); margin-bottom: var(--space-3); }
  .g-dlg__body .g-note, .g-dlg__body .g-sum { margin: 0; font: 400 14px/22px var(--font-sans); color: var(--ink-2); }
  .g-err { margin: 0; color: var(--danger, #b42318); font: 400 14px/22px var(--font-sans); }
  .g-more summary { cursor: pointer; font: 500 13px/20px var(--font-sans); color: var(--ink-2); }
  .af-grid { display: grid; grid-template-columns: 2fr 1fr 1fr 1fr; gap: var(--space-2); }
  .af-crit { display: grid; gap: 6px; }
  .af-crit .r { display: flex; gap: 6px; align-items: center; }
  .af-cls { display: flex; flex-wrap: wrap; gap: 4px 14px; }
  .af-cls label { display: inline-flex; gap: 6px; align-items: center; font: 400 14px/24px var(--font-sans); }
  .af-h { margin: 6px 0 0; font: 600 13px/20px var(--font-sans); color: var(--ink-2); }
  @media (max-width: 600px) { .af-grid { grid-template-columns: 1fr 1fr; } }`;

const numOf = v => Number(SC.nv(v)) || 0;
// 학생 목록 → 반 목록 [{key, label, school, grade, cls}]
export function classesOf(students) {
  const m = {};
  students.forEach(s => { if (!s.schoolName || !SC.nv(s.grade) || !SC.nv(s.class)) return; const k = SC.classKey(s.schoolName, s.grade, s.class); m[k] ||= { key: k, label: SC.classLabel(s.schoolName, s.grade, s.class), school: String(s.schoolName).trim(), grade: numOf(s.grade), cls: numOf(s.class) }; });
  return Object.values(m).sort((a, b) => a.school.localeCompare(b.school) || a.grade - b.grade || a.cls - b.cls);
}

// a: 고칠 평가(null = 새 평가), results: {학생ID: 결과} (고칠 때), classes: classesOf(...)
// 돌려줌: Promise<{ id, deleted? } | null>
export function assessForm(a, { classes, results = {}, subjects = [] }) {
  return new Promise(resolve => {
    const sel = new Set(a?.classKeys || []);
    const bySchool = {}; classes.forEach(c => (bySchool[c.school] ||= []).push(c));
    let crit = (a?.criteria || []).map(c => ({ ...c }));
    const isExam = a?.source?.type === 'exam';
    const nRes = Object.keys(results).length;
    const m = box(a ? '평가 고치기' : '새 평가', `
      <label class="k-field"><span class="k-label">평가 이름</span><input class="k-input" id="af-title" maxlength="80" value="${esc(a?.title || '')}" placeholder="예: 1차 수행평가 — 포트폴리오"></label>
      <div class="af-grid">
        <label class="k-field"><span class="k-label">과목</span><input class="k-input" id="af-subj" list="af-subjs" maxlength="40" value="${esc(a?.subject ?? subjects[0] ?? '')}"><datalist id="af-subjs">${subjects.map(s => `<option value="${esc(s)}">`).join('')}</datalist></label>
        <label class="k-field"><span class="k-label">학기</span><input class="k-input" id="af-term" maxlength="20" value="${esc(a?.term || currentTerm())}"></label>
        <label class="k-field"><span class="k-label">만점</span><input class="k-input" id="af-max" type="number" min="1" step="any" value="${esc(a?.maxScore ?? 100)}"></label>
        <label class="k-field"><span class="k-label">기본점수</span><input class="k-input" id="af-base" type="number" min="0" step="any" value="${esc(a?.baseScore ?? '')}" placeholder="없음"></label>
      </div>
      <p class="g-note">기본점수를 쓰면 <b>미제출</b> 학생은 점수를 따로 넣지 않아도 기본점수를 받습니다. 학기 성적은 같은 학기·과목 평가를 합칩니다.</p>
      <p class="af-h">채점 요소 <span class="k-muted" style="font-weight:400">— 요소별로 점수·사유를 매깁니다. 만점은 배점 합계. 수준(루브릭)은 과목 평가 계획에서.</span></p>
      <div class="af-crit" id="af-crit"></div>
      <div><button type="button" class="k-btn k-btn--ghost k-btn--sm" id="af-add" ${isExam ? 'disabled' : ''}>+ 요소</button>${isExam ? ' <span class="g-note">시험에서 온 평가는 요소가 문항입니다.</span>' : ''}</div>
      <p class="af-h">대상 반</p>
      ${classes.length ? Object.entries(bySchool).map(([s, cs]) => `<div><span class="g-note">${esc(s)}</span><div class="af-cls">${cs.map(c => `<label><input type="checkbox" value="${esc(c.key)}" ${sel.has(c.key) ? 'checked' : ''}>${c.grade}학년 ${c.cls}반</label>`).join('')}</div></div>`).join('') : '<p class="g-note">학생 명단이 없습니다.</p>'}
      ${a ? `<p class="af-h">지우기</p><div class="g-row"><button type="button" class="k-btn k-btn--danger k-btn--sm" id="af-del">평가 지우기</button><span class="g-note">점수 ${nRes}건·이력·비고까지 지웁니다. 학생 화면에서도 사라지고 되돌릴 수 없습니다.</span></div>` : ''}`,
      `<button type="button" class="k-btn k-btn--primary" id="af-ok">${a ? '저장' : '만들기'}</button>`);
    const q = m.q, done = v => { m.close(); resolve(v); };
    m.el.addEventListener('click', e => { if (e.target === m.el || e.target.closest('[data-x]')) resolve(null); });
    // 이름·배점만 고친다 — 요소의 다른 칸(수준 levels 등)은 그대로
    const readCrit = () => [...q('#af-crit').querySelectorAll('.r')].map((r, i) => ({ ...(crit[i] || {}), label: r.querySelector('[data-c=label]').value.trim(), max: Number(r.querySelector('[data-c=max]').value) }));
    const syncMax = () => { const c = readCrit().filter(x => x.label); q('#af-max').disabled = !!c.length; if (c.length) q('#af-max').value = SC.sumMax(c); };
    const draw = () => {
      q('#af-crit').innerHTML = crit.map((c, i) => `<div class="r"><span>${SC.circled(i)}</span><input class="k-input" style="flex:1" data-c="label" maxlength="60" value="${esc(c.label || '')}" placeholder="요소 이름" ${isExam ? 'readonly' : ''}>
        <input class="k-input" style="width:80px" data-c="max" type="number" min="0" step="any" value="${esc(c.max ?? '')}" placeholder="배점" aria-label="배점" ${isExam ? 'readonly' : ''}>
        ${isExam ? '' : `<button type="button" class="k-ibtn" data-cdel="${i}" data-tip="빼기" aria-label="빼기">×</button>`}</div>`).join('');
      syncMax();
    };
    q('#af-crit').addEventListener('input', syncMax);
    q('#af-crit').addEventListener('click', e => { const b = e.target.closest('[data-cdel]'); if (b) { crit = readCrit(); crit.splice(+b.dataset.cdel, 1); draw(); } });
    q('#af-add').onclick = () => { crit = readCrit(); crit.push({ label: '', max: '' }); draw(); q('#af-crit .r:last-child [data-c=label]').focus(); };
    draw(); q('#af-title').focus();
    if (a) q('#af-del').onclick = async () => {
      if (!confirm(`"${a.title}" 평가와 점수 ${nRes}건, 수정 이력을 모두 지웁니다. 학생 화면에서도 사라지고 되돌릴 수 없습니다. 지울까요?`)) return;
      try {
        const ops = [];
        for (const sid of Object.keys(results)) {
          const rref = doc(db, 'score_results', SC.resultId(a.id, sid));
          (await getDocs(collection(rref, 'history'))).docs.forEach(d => ops.push(b => b.delete(d.ref)));
          ops.push(b => b.delete(rref));
        }
        ops.push(b => b.delete(doc(db, 'score_notes', a.id)), b => b.delete(doc(db, 'score_ai', a.id)), b => b.delete(doc(db, 'score_assessments', a.id)));
        await commitOps(ops); toast('지웠습니다'); done({ id: a.id, deleted: true });
      } catch (e) { toast('지우지 못했습니다: ' + e.message); }
    };
    q('#af-ok').onclick = async () => {
      const ok = q('#af-ok'), fail = msg => { ok.disabled = false; toast(msg); };
      const title = q('#af-title').value.trim(), subject = q('#af-subj').value.trim(), term = q('#af-term').value.trim();
      const criteria = readCrit().filter(c => c.label);
      if (criteria.some(c => !(c.max > 0))) return toast('요소마다 배점(0보다 큰 수)을 써 주세요.');
      const maxScore = criteria.length ? SC.sumMax(criteria) : Number(q('#af-max').value);
      const baseRaw = q('#af-base').value.trim(), baseScore = baseRaw === '' ? null : Number(baseRaw);
      const classKeys = [...m.el.querySelectorAll('.af-cls input:checked')].map(i => i.value);
      if (!title) return toast('평가 이름을 써 주세요.');
      if (!(maxScore > 0)) return toast('만점은 0보다 커야 합니다.');
      if (baseScore != null && !(Number.isFinite(baseScore) && baseScore >= 0 && baseScore <= maxScore)) return toast(`기본점수는 0 ~ ${maxScore} 사이로 써 주세요.`);
      if (!classKeys.length) return toast('대상 반을 하나 이상 고르세요.');
      ok.disabled = true;
      try {
        if (!a) {
          const ref = await addDoc(collection(db, 'score_assessments'), { title, subject, term, maxScore, baseScore, criteria, classKeys, publishedClasses: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
          return done({ id: ref.id });
        }
        const R = Object.values(results);
        const stuck = (a.classKeys || []).filter(k => !classKeys.includes(k)).filter(k => R.some(r => r.classKey === k));
        if (stuck.length) return fail(`점수가 들어간 반은 뺄 수 없습니다: ${stuck.map(k => SC.classLabel(...k.split('__').map((x, i) => i ? x.slice(1) : x))).join(', ')}`);
        const withItems = R.filter(r => r.items?.length);
        if (withItems.length && criteria.length !== (a.criteria || []).length) return fail('요소별 점수가 들어간 뒤에는 요소 수를 바꿀 수 없습니다(이름·배점은 됨).');
        if (withItems.some(r => r.items.some((it, i) => it.score != null && it.score > criteria[i].max))) return fail('새 배점보다 높은 요소 점수가 있습니다. 점수를 먼저 고치세요.');
        if (maxScore < a.maxScore && R.some(r => r.score != null && r.score > maxScore)) return fail('새 만점보다 높은 점수가 있습니다. 점수를 먼저 고치세요.');
        const critChanged = JSON.stringify(criteria) !== JSON.stringify(a.criteria || []);
        const copyChanged = title !== a.title || subject !== (a.subject || '') || term !== (a.term || '') || maxScore !== a.maxScore || critChanged;
        const oldBase = SC.hasBase(a.baseScore) ? Number(a.baseScore) : null;
        const ops = [b => b.update(doc(db, 'score_assessments', a.id), { title, subject, term, maxScore, baseScore, criteria, classKeys, publishedClasses: (a.publishedClasses || []).filter(k => classKeys.includes(k)), updatedAt: serverTimestamp() })];
        if (copyChanged) R.forEach(r => ops.push(b => {
          const upd = { title, subject, term, maxScore };
          if (r.items?.length) upd.items = r.items.map((it, i) => ({ ...it, label: criteria[i].label, max: criteria[i].max }));
          b.update(doc(db, 'score_results', SC.resultId(a.id, r.studentId)), upd);
        }));
        let nBase = 0;
        if (baseScore !== oldBase) R.filter(r => r.status === 'missing' && !(r.items || []).some(i => i.score != null) && (r.score == null || r.score === oldBase)).forEach(r => {
          const ref = doc(db, 'score_results', SC.resultId(a.id, r.studentId)), before = SC.pickResult(r), after = { ...before, score: baseScore };
          ops.push(b => b.set(doc(collection(ref, 'history')), { at: serverTimestamp(), before, after, summary: SC.describeChange(before, after) + ' (기본점수)', wasPublished: !!r.published }), b => b.update(ref, { score: baseScore, updatedAt: serverTimestamp() }));
          nBase++;
        });
        await commitOps(ops);
        toast(`저장했습니다${nBase ? ` · 미제출 ${nBase}명에게 기본점수 반영` : ''}`);
        done({ id: a.id });
      } catch (e) { fail('저장 실패: ' + e.message); }
    };
  });
}
