// 과목 [평가] › 시험 관리 안의 배정 다루기(PLATFORM-DESIGN §8.54 조각 3): 배정 만들기(반 고르기·시험 시간·제한 시간·코드·유형) · 시험 시간 고치기 · 배정 지우기.
// 저장 모양은 admin-assign.js saveAssignment·saveLockModal 과 같다(exam_assignments). 계산은 exam-assign-core.js 를 같이 쓴다.
// 시간표로 교시 고르기(exam-timetable.js)·시험지 유형 정하기·정답 공개·지금 열기도 여기서(조각 12).
import { esc, db, collection, getDocs, doc, updateDoc, deleteDoc, query, where, serverTimestamp, writeBatch, toast, dialog, nv } from './k.js?v=1203';
import { auth } from '../firebase-config.js';
import { loadTimetable, ttSlot, periodLabel, hm as hmMin } from './exam-timetable.js?v=1226';
import { deleteField } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { autoFormMapOf, lockWindow, lockOf, inScope, byClassNumber } from './exam-assign-core.js?v=1216';

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hhmm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const examForms = e => (Array.isArray(e?.forms) ? e.forms : []).filter(f => 'ABCD'.includes(f));
// 교시로 넣기(내 시간표가 있을 때만): 고르면 직접 쓴 시작·끝 대신 그 교시 시각, '시간표대로'는 반마다 그날 그 반 수업 교시
const perField = (tt, cur = '') => tt?.periods.length ? `<label class="k-field"><span class="k-label">교시로 넣기(선택)</span><select class="k-input" name="per"><option value="">직접 쓴 시각 사용</option><option value="tt"${cur === 'tt' ? ' selected' : ''}>시간표대로 — 반마다 그날 그 반 수업 교시</option>${tt.periods.map(p => `<option value="${p.p}"${String(cur) === String(p.p) ? ' selected' : ''}>${periodLabel(p)}</option>`).join('')}</select><span class="k-hint">고르면 위 시작·끝 대신 그 교시 시각이 들어가요. 날짜는 꼭 넣어 주세요.</span></label>` : '';
// 한 반의 시험 시간(교시를 골랐으면 그 시각으로). 잘못이면 {error}
function windowFor(v, scope, tt) {
  if (v.per === 'tt' && tt) { const t = ttSlot(tt, scope, v.day); return t ? lockWindow(v.day, hmMin(t.start), hmMin(t.end), { mustFuture: true }) : { error: `${nv(scope.class)}반은 이날 시간표에 수업이 없어요. 그 반은 빼고 저장하세요.` }; }
  const per = v.per && tt?.periods.find(p => String(p.p) === String(v.per));
  return per ? lockWindow(v.day, hmMin(per.start), hmMin(per.end), { mustFuture: true }) : lockWindow(v.day, v.s, v.e, { mustFuture: true });
}
const timeFields = (day, s, e) => [{ key: 'day', label: '시험 날짜', type: 'date', value: day }, { key: 's', label: '시작', type: 'time', value: s }, { key: 'e', label: '끝', type: 'time', value: e }];

// 배정 만들기: 이 과목의 반 중 아직 이 시험에 배정 안 한 반을 고른다. 만들었으면 true.
export async function assignDialog(exam, course) {
  const done = new Set(exam.assigns.map(a => nv(a.class)));
  const free = (course.classes || []).map(nv).filter(c => !done.has(c));
  if (!free.length) { toast('이 과목의 모든 반에 이미 냈어요.'); return false; }
  const forms = examForms(exam);
  const now = new Date(), s0 = new Date(Math.ceil(now.getTime() / 300000) * 300000), e0 = new Date(s0.getTime() + 50 * 60000);
  const tt = await loadTimetable(db, auth);
  let v = {}, picked, wins;
  for (;;) { // 잘못 넣었으면 쓴 값을 그대로 둔 채 대화상자를 다시 연다
  const p = v; // 이전 값(처음엔 비어 있음)
  v = await dialog({ title: `반에 시험 내기 — ${exam.title}`, ok: '시험 내기',
    body: `${esc(course.schoolName || '')} ${esc(nv(course.grade))}학년. 시험 시간은 비워 두었다가 반 줄의 [시간 설정]으로 정해도 돼요.`,
    fields: [...timeFields(p.day || '', p.s || '', p.e || ''),
      { key: 'duration', label: '제한 시간(분)', type: 'number', value: p.duration ?? 45, hint: '0이면 무제한' },
      { key: 'entryMinutes', label: '입장 마감(분)', type: 'number', value: p.entryMinutes ?? 0, hint: '시작 후 이 시간이 지나면 새로 입장 불가. 0이면 제한 없음' },
      { key: 'code', label: '입장 코드(선택)', value: p.code || '', placeholder: '없음' }],
    extra: perField(tt, p.per) + `<fieldset class="k-field" style="border:0;padding:0;margin:0"><legend class="k-label">반</legend><span class="chk-row">${free.map(c => `<label><input type="checkbox" name="c_${esc(c)}"${p.day === undefined || p['c_' + c] === 'on' ? ' checked' : ''}> ${esc(c)}반</label>`).join('')}</span></fieldset>
      ${forms.length ? `<label class="k-field"><span class="k-label">시험지 유형</span><select class="k-input" name="form"><option value="student">학생별(번호순 자동)</option>${forms.map(f => `<option value="${f}"${p.form === f ? ' selected' : ''}>반 전체 ${f}형</option>`).join('')}</select></label>` : ''}` });
  if (!v) return false;
  picked = free.filter(c => v['c_' + c] === 'on');
  if (!picked.length) { toast('반을 하나 이상 고르세요.'); continue; }
  wins = {};
  for (const c of picked) wins[c] = windowFor(v, { grade: nv(course.grade), class: c }, tt);
  const bad = Object.values(wins).find(x => x.error);
  if (bad) { toast(bad.error); continue; }
  break; }
  const base = { examId: exam.id, code: (v.code || '').trim().toUpperCase(), duration: parseInt(v.duration) || 0, entryMinutes: Math.max(0, parseInt(v.entryMinutes) || 0), status: 'OFF' };
  const formMode = !forms.length ? '' : (forms.includes(v.form) ? v.form : 'student');
  let students = [];
  if (formMode === 'student') students = (await getDocs(query(collection(db, 'students'), where('schoolName', '==', course.schoolName)))).docs.map(d => ({ id: d.id, ...d.data() }));
  const batch = writeBatch(db);
  for (const c of picked) {
    const scope = { schoolName: course.schoolName, grade: nv(course.grade), class: c };
    batch.set(doc(collection(db, 'exam_assignments')), { ...base, ...wins[c], ...scope, createdAt: serverTimestamp(), formMode,
      ...(formMode === 'student' ? { formByStudent: autoFormMapOf(students, scope, forms) } : {}) });
  }
  await batch.commit();
  toast(`${picked.length}개 반에 시험을 냈어요.`);
  return true;
}

// 시험 시간 고치기(날짜·시작·끝). 모두 비우고 저장하면 시간을 지운다. 바뀐 값을 돌려주거나(저장) null.
export async function lockDialog(a) {
  const l = lockOf(a), now = new Date();
  const s0 = l ? new Date(l.s) : new Date(Math.ceil(now.getTime() / 300000) * 300000), e0 = l ? new Date(l.e) : new Date(s0.getTime() + 50 * 60000);
  const tt = await loadTimetable(db, auth);
  let v = { day: ymd(s0), s: hhmm(s0), e: hhmm(e0) }, w;
  for (;;) { // 잘못 넣었으면 쓴 값을 그대로 둔 채 다시 연다
    v = await dialog({ title: `시험 시간 설정 — ${nv(a.class)}반`, body: '이 시간 동안 이 반 학생은 시험 화면만 열립니다. 날짜·시작·끝을 모두 비우고 저장하면 시간을 지웁니다.',
      fields: timeFields(v.day, v.s, v.e), extra: perField(tt, v.per) });
    if (!v) return null;
    w = windowFor(v, a, tt);
    if (w.error) { toast(w.error); continue; }
    break;
  }
  const data = w.lockStart ? w : { lockStart: deleteField(), lockEnd: deleteField(), status: 'OFF' };
  await updateDoc(doc(db, 'exam_assignments', a.id), data);
  toast(w.lockStart ? `시험 시간 ${hhmm(w.lockStart)}~${hhmm(w.lockEnd)} 저장` : '시험 시간을 지웠습니다.');
  return w.lockStart ? { lockStart: w.lockStart, lockEnd: w.lockEnd, status: 'OFF' } : { clear: true, status: 'OFF' };
}

export async function deleteAssign(a) {
  const v = await dialog({ title: '이 반에서 시험 빼기', danger: true, ok: '빼기', body: `${esc(nv(a.class))}반에서 이 시험을 뺍니다. 학생이 낸 답·점수 기록은 남아요. 되돌릴 수 없습니다.` });
  if (!v) return false;
  await deleteDoc(doc(db, 'exam_assignments', a.id));
  return true;
}

// 정답 공개 켜고 끄기(기본 비공개 — 늦게 내는 학생이 있어도 공개를 켜기 전에는 결과 화면에 정답이 안 나온다)
export async function toggleReveal(a) {
  const on = !a.revealAnswers;
  await updateDoc(doc(db, 'exam_assignments', a.id), { revealAnswers: on });
  a.revealAnswers = on;
  toast(on ? '정답을 공개했어요. 학생 결과 화면에 정답이 나와요.' : '정답을 다시 비공개로 바꿨어요.');
}
// 시간과 상관없이 지금 바로 열기(시험 시간이 없는 배정 등). 닫기는 [시험 종료]
export async function openNow(a) {
  const data = { status: 'ON', openedAt: serverTimestamp() };
  await updateDoc(doc(db, 'exam_assignments', a.id), data);
  a.status = 'ON';
  toast('시험을 열었어요. 이 반 학생은 지금 입장할 수 있어요.');
}

// 시험지 유형 정하기: 반 전체 한 유형이거나 학생마다. 이미 입장한 학생은 처음 받은 유형 그대로(서버가 진행 기록의 form 을 우선). 저장했으면 바뀐 값을 돌려준다.
export async function formDialog(a, exam) {
  const forms = examForms(exam); if (!forms.length) { toast('이 시험에는 시험지 유형이 없어요. 시험의 [이름·설명·유형 수정]에서 정하세요.'); return null; }
  const [stSnap, pSnap] = await Promise.all([getDocs(query(collection(db, 'students'), where('schoolName', '==', a.schoolName))), getDocs(query(collection(db, 'exam_progress'), where('asId', '==', a.id)))]);
  const students = stSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(st => !st.isMaster && !st.isTester && inScope(a, st)).sort(byClassNumber);
  const started = {}; pSnap.docs.forEach(d => { const p = d.data(); if (p.form && p.startTime) started[p.studentId || d.id.split('_').pop()] = p.form; });
  const map = a.formByStudent || {}, mode = forms.includes(a.formMode) ? a.formMode : 'student';
  const v = await dialog({ title: `시험지 유형 — ${nv(a.class)}반`, ok: '저장',
    body: '반 전체를 한 유형으로 하거나, 학생마다 정할 수 있어요. 이미 입장한 학생은 처음 받은 유형이 그대로예요.',
    extra: `<label class="k-field"><span class="k-label">나누는 방법</span><select class="k-input" name="mode"><option value="student"${mode === 'student' ? ' selected' : ''}>학생별</option>${forms.map(f => `<option value="${f}"${mode === f ? ' selected' : ''}>반 전체 ${f}형</option>`).join('')}</select></label>
      <label class="chk-row"><input type="checkbox" name="auto"> 학생별일 때 번호순(A, B, C…)으로 다시 나누기 — 아래에서 고른 값은 무시해요</label>
      <div class="k-field"><span class="k-label">학생별 유형(학생별일 때)</span>${students.map(st => `<div class="em-fs"><span>${esc(st.number ?? '')}번 ${esc(st.name)}</span>${started[st.id] ? `<span class="t-small k-muted">응시 시작 · ${esc(started[st.id])}형 고정</span>` : `<select class="k-input" name="f_${esc(st.id)}">${forms.map(f => `<option value="${f}"${(map[st.id] || '') === f ? ' selected' : ''}>${f}형</option>`).join('')}</select>`}</div>`).join('') || '<p class="k-muted t-small">범위에 학생이 없어요.</p>'}</div>` });
  if (!v) return null;
  const data = { formMode: v.mode };
  if (v.mode === 'student') {
    const auto = v.auto === 'on' ? autoFormMapOf(students, a, forms) : null, out = { ...map };
    students.forEach(st => { if (started[st.id]) return; const pick = auto ? auto[st.id] : v['f_' + st.id]; if (pick) out[st.id] = pick; });
    data.formByStudent = out;
  }
  await updateDoc(doc(db, 'exam_assignments', a.id), data);
  toast('유형을 저장했어요. 이미 입장한 학생은 처음 받은 유형 그대로예요.');
  return data;
}
