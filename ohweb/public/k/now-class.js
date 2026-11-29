// 지금 수업하는 반(PLATFORM-DESIGN §8.26) — 시간표는 수업일지(classnote.gwansan.com, ohlog)의 /api/comci 가 준다.
// 화면·테스트가 같이 쓰는 계산만 여기(불러오기는 k.js loadNowClass). 시각은 모두 한국 시간.
export const COMCI = 'https://classnote.gwansan.com/api/comci';
const nv = v => String(v ?? '').replace(/학년|반/g, '').trim();
const kst = ms => new Date(ms + 9 * 3600000);

// 일과시간 ['1(09:10)', '2(10:05)', …] → [{ p, start, end }] (분). 수업 길이 = 교시 사이 가장 짧은 간격 − 쉬는 시간 10분
// (점심시간이 끼는 간격은 길어서 빠진다. 40~50분, 모르면 45분).
export function periodTimes(times) {
  const st = (times || []).map((t, i) => { const m = String(t).match(/(\d{1,2}):(\d{2})/); return m ? { p: i + 1, start: +m[1] * 60 + +m[2] } : null; }).filter(Boolean);
  const gaps = st.slice(1).map((x, i) => x.start - st[i].start - 10).filter(g => g > 0);
  const len = gaps.length ? Math.min(50, Math.max(40, Math.min(...gaps))) : 45;
  return st.map(x => ({ ...x, end: x.start + len }));
}
export const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// 지금(종 치기 5분 전 ~ 끝) 내 수업. 쉬는 시간·수업 없는 시간이면 null.
export function nowSlot(lessons, times, ms = Date.now(), early = 5) {
  const d = kst(ms), day = d.toISOString().slice(0, 10), min = d.getUTCHours() * 60 + d.getUTCMinutes();
  const t = periodTimes(times).find(t => min >= t.start - early && min < t.end);
  const l = t && (lessons || []).find(x => x.date === day && x.period === t.p);
  return l ? { grade: l.grade, class: l.class, period: t.p, subjectName: l.subjectName || '', start: t.start, end: t.end, date: day } : null;
}

const school = s => String(s || '').replace(/\s+/g, '').replace(/학교$/, '');
// 시간표 수업 → kaká 과목·반(§8.25와 같이: 학교·학년이 같은 진행 중 과목, 반 번호). 여럿이면 과목 이름이 맞는 것, 그다음 최근 학기.
export function courseFor(courses, schoolName, slot) {
  if (!slot) return null;
  const cs = (courses || []).filter(c => c.status !== 'archived' && school(c.schoolName) && school(c.schoolName) === school(schoolName)
    && nv(c.grade) === String(slot.grade) && (c.classes || []).some(x => nv(x) === String(slot.class)));
  if (!cs.length) return null;
  const sub = slot.subjectName || '';
  const c = cs.find(c => sub && (c.name.includes(sub) || sub.includes(c.name)))
    || [...cs].sort((a, b) => (b.year - a.year) || (b.semester - a.semester))[0];
  return { course: c, cls: c.classes.find(x => nv(x) === String(slot.class)) };
}
