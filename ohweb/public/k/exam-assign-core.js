// 시험 배정의 순수 계산(DOM·전역 없음): 범위 판정·학생별 유형 나누기·시험 시간 검사. admin-assign.js(시험 관리)와 k/exam-manage.js(과목 화면)가 같이 쓴다.
export const normGC = v => String(v ?? '').replace(/학년|년급|학|반|班|кл\./g, '').trim();
export function inScope(a, st) {
  return (!a.grade || normGC(a.grade) === normGC(st.grade))
    && (!a.class || normGC(a.class) === normGC(st.class))
    && (!a.schoolName || a.schoolName === st.schoolName);
}
export const byClassNumber = (x, y) => String(x.schoolName).localeCompare(String(y.schoolName))
  || (parseInt(normGC(x.grade)) || 0) - (parseInt(normGC(y.grade)) || 0)
  || (parseInt(normGC(x.class)) || 0) - (parseInt(normGC(y.class)) || 0)
  || (parseInt(x.number) || 0) - (parseInt(y.number) || 0);
// 배정 범위(학교·학년·반)의 학생을 반별 번호순으로 A, B, C, A, B, C… 나눈다(반마다 A부터). students = [{id, schoolName, grade, class, number}]
export function autoFormMapOf(students, scope, forms) {
  const list = students.filter(st => inScope(scope, st)).sort(byClassNumber);
  const map = {}; let key = null, k = 0;
  for (const st of list) {
    const cls = `${st.schoolName}|${normGC(st.grade)}|${normGC(st.class)}`;
    if (cls !== key) { key = cls; k = 0; }
    map[st.id] = forms[k++ % forms.length];
  }
  return map;
}
// 시험 시간 칸 → {lockStart, lockEnd, status:'OFF'} | {} (모두 비움) ; 잘못이면 {error}. 끝 시각이 지났는지는 mustFuture 일 때만 본다.
export function lockWindow(day, s, e, { mustFuture = false } = {}) {
  if (!day && !s && !e) return {};
  const start = new Date(`${day}T${s}`), end = new Date(`${day}T${e}`);
  if (isNaN(start) || isNaN(end)) return { error: '시험 시간: 날짜·시작·끝을 모두 넣거나 모두 비우세요.' };
  if (end <= start) return { error: '시험 시간: 끝 시각이 시작보다 늦어야 합니다.' };
  if (mustFuture && end <= new Date()) return { error: '끝 시각이 이미 지났습니다.' };
  return { lockStart: start, lockEnd: end, status: 'OFF' };
}

// Firestore Timestamp · Date · ISO 글자 → 밀리초(admin-legacy.js tsOf 와 같은 값)
export const ms = v => v?.toMillis ? v.toMillis() : v instanceof Date ? v.getTime() : v?.seconds ? v.seconds * 1000 : (v ? Date.parse(v) || 0 : 0);
// 시험 시간이 아직 안 끝났으면 {s, e} (admin-legacy.js lockOf 와 같은 규칙)
export const lockOf = a => { const s = ms(a.lockStart), e = ms(a.lockEnd); return s && e && e > Date.now() ? { s, e } : null; };
