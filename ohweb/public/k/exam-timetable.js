// 교시로 시험 시간 넣기용 시간표(PLATFORM-DESIGN §8.37·§8.54 조각 12): 수업일지(classnote) 시간표 = 교시 시각 + 내 수업(날짜·교시·반).
// k.js loadNowClass 와 같은 캐시(localStorage kaka_tt, 2시간). 시간표가 없으면 null(직접 입력만). admin.html 시험 시간 창과 과목 화면 배정·시간 창이 같이 쓴다.
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { COMCI, periodTimes, hm } from './now-class.js?v=1';

export { hm };
let _tt = null;
export async function loadTimetable(db, auth) {
  if (_tt) return _tt;
  try {
    const uid = auth.currentUser?.uid; if (!uid) return null;
    const p = await getDoc(doc(db, 'classlog_users', uid));
    const { schoolCode, teacherId } = p.exists() ? p.data() : {};
    if (!schoolCode || !teacherId) return null;
    const KEY = 'kaka_tt', id = `${schoolCode}:${teacherId}`, now = Date.now(), today = new Date(now + 9 * 3600000).toISOString().slice(0, 10);
    let tt = null; try { tt = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
    if (!tt || tt.id !== id || now - tt.at > 2 * 3600000 || !tt.lessons.some(l => l.date >= today)) {
      const r = await fetch(`${COMCI}?code=${encodeURIComponent(schoolCode)}&teacher=${encodeURIComponent(teacherId)}`, { signal: AbortSignal.timeout(5000) });
      const d = await r.json();
      if (r.ok && d.lessons) {
        tt = { id, at: now, times: d.times || [], lessons: d.lessons.map(l => ({ date: l.date, period: l.period, grade: l.grade, class: l.class, subjectName: l.subjectName })) };
        try { localStorage.setItem(KEY, JSON.stringify(tt)); } catch {}
      }
    }
    if (!tt || tt.id !== id) return null;
    _tt = { periods: periodTimes(tt.times), lessons: tt.lessons };
    return _tt;
  } catch { return null; }
}
const nvGC = v => String(v ?? '').replace(/학년|반/g, '').trim();
// 그날 그 반 수업 교시(내 시간표). 여러 번이면 첫 교시.
export function ttSlot(tt, a, day) {
  const ls = tt.lessons.filter(l => l.date === day && nvGC(l.grade) === nvGC(a.grade) && nvGC(l.class) === nvGC(a.class)).sort((x, y) => x.period - y.period);
  const per = ls.length && tt.periods.find(p => p.p === ls[0].period);
  return per ? { p: per.p, start: per.start, end: per.end } : null;
}
export const periodLabel = p => `${p.p}교시 ${hm(p.start)}~${hm(p.end)}`;
