// 과목 [평가] › 시험 관리 안의 배정 다루기(PLATFORM-DESIGN §8.54 조각 3): 배정 만들기(반 고르기·시험 시간·제한 시간·코드·유형) · 시험 시간 고치기 · 배정 지우기.
// 저장 모양은 admin-assign.js saveAssignment·saveLockModal 과 같다(exam_assignments). 계산은 exam-assign-core.js 를 같이 쓴다.
// 시간표로 교시 고르기·반 유형 따로 정하기·정답 공개 스위치는 아직 admin.html(시험 관리 › 배정)에서.
import { esc, db, collection, getDocs, doc, updateDoc, deleteDoc, query, where, serverTimestamp, writeBatch, toast, dialog, nv } from './k.js?v=1203';
import { deleteField } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { autoFormMapOf, lockWindow, lockOf } from './exam-assign-core.js?v=1216';

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hhmm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const examForms = e => (Array.isArray(e?.forms) ? e.forms : []).filter(f => 'ABCD'.includes(f));
const timeFields = (day, s, e) => [{ key: 'day', label: '시험 날짜', type: 'date', value: day }, { key: 's', label: '시작', type: 'time', value: s }, { key: 'e', label: '끝', type: 'time', value: e }];

// 배정 만들기: 이 과목의 반 중 아직 이 시험에 배정 안 한 반을 고른다. 만들었으면 true.
export async function assignDialog(exam, course) {
  const done = new Set(exam.assigns.map(a => nv(a.class)));
  const free = (course.classes || []).map(nv).filter(c => !done.has(c));
  if (!free.length) { toast('이 과목의 모든 반에 이미 냈어요.'); return false; }
  const forms = examForms(exam);
  const now = new Date(), s0 = new Date(Math.ceil(now.getTime() / 300000) * 300000), e0 = new Date(s0.getTime() + 50 * 60000);
  let v = {}, picked, w;
  for (;;) { // 잘못 넣었으면 쓴 값을 그대로 둔 채 대화상자를 다시 연다
  const p = v; // 이전 값(처음엔 비어 있음)
  v = await dialog({ title: `반에 시험 내기 — ${exam.title}`, ok: '시험 내기',
    body: `${esc(course.schoolName || '')} ${esc(nv(course.grade))}학년. 시험 시간은 비워 두었다가 반 줄의 [시간 설정]으로 정해도 돼요.`,
    fields: [...timeFields(p.day || '', p.s || '', p.e || ''),
      { key: 'duration', label: '제한 시간(분)', type: 'number', value: p.duration ?? 45, hint: '0이면 무제한' },
      { key: 'entryMinutes', label: '입장 마감(분)', type: 'number', value: p.entryMinutes ?? 0, hint: '시작 후 이 시간이 지나면 새로 입장 불가. 0이면 제한 없음' },
      { key: 'code', label: '입장 코드(선택)', value: p.code || '', placeholder: '없음' }],
    extra: `<fieldset class="k-field" style="border:0;padding:0;margin:0"><legend class="k-label">반</legend><span class="chk-row">${free.map(c => `<label><input type="checkbox" name="c_${esc(c)}"${p.day === undefined || p['c_' + c] === 'on' ? ' checked' : ''}> ${esc(c)}반</label>`).join('')}</span></fieldset>
      ${forms.length ? `<label class="k-field"><span class="k-label">시험지 유형</span><select class="k-input" name="form"><option value="student">학생별(번호순 자동)</option>${forms.map(f => `<option value="${f}"${p.form === f ? ' selected' : ''}>반 전체 ${f}형</option>`).join('')}</select></label>` : ''}` });
  if (!v) return false;
  picked = free.filter(c => v['c_' + c] === 'on');
  if (!picked.length) { toast('반을 하나 이상 고르세요.'); continue; }
  w = lockWindow(v.day, v.s, v.e, { mustFuture: true });
  if (w.error) { toast(w.error); continue; }
  break; }
  const base = { examId: exam.id, code: (v.code || '').trim().toUpperCase(), duration: parseInt(v.duration) || 0, entryMinutes: Math.max(0, parseInt(v.entryMinutes) || 0), status: 'OFF', ...w };
  const formMode = !forms.length ? '' : (forms.includes(v.form) ? v.form : 'student');
  let students = [];
  if (formMode === 'student') students = (await getDocs(query(collection(db, 'students'), where('schoolName', '==', course.schoolName)))).docs.map(d => ({ id: d.id, ...d.data() }));
  const batch = writeBatch(db);
  for (const c of picked) {
    const scope = { schoolName: course.schoolName, grade: nv(course.grade), class: c };
    batch.set(doc(collection(db, 'exam_assignments')), { ...base, ...scope, createdAt: serverTimestamp(), formMode,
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
  let v = { day: ymd(s0), s: hhmm(s0), e: hhmm(e0) }, w;
  for (;;) { // 잘못 넣었으면 쓴 값을 그대로 둔 채 다시 연다
    v = await dialog({ title: `시험 시간 설정 — ${nv(a.class)}반`, body: '이 시간 동안 이 반 학생은 시험 화면만 열립니다. 날짜·시작·끝을 모두 비우고 저장하면 시간을 지웁니다.',
      fields: timeFields(v.day, v.s, v.e) });
    if (!v) return null;
    w = lockWindow(v.day, v.s, v.e, { mustFuture: true });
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
