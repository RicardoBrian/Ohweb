// 미응시 모아 보기(채점 목록 [미응시] 탭, PLATFORM-DESIGN §8.49) — 화면 없는 순수 계산. 테스트 ohweb-rules-test/kaka-absent.e2e.mjs
// 낸 기록(submitted: 학생 ID Set, 출처가 없으면 null)은 assess-view.js submittedIds 로 구한다. 규칙은 과목 [평가] 탭과 같다:
//  낸 기록이 있거나, 선생님이 점수를 준 학생(status 'missing' 이 아니고 score 가 숫자 — 기본점수 등)은 응시. 나머지가 미응시.
const byNum = (p, q) => (Number(p.number) || 0) - (Number(q.number) || 0);
// 평가 하나 → 대상 반마다 { key, total, taken, absent:[학생]|null, state, ongoing }
//  state: 'unknown'(출처 없음) · 'empty'(반에 학생 없음) · 'none'(응시 0명 = 아직 안 봄) · 'partial'(미응시 있음) · 'done'(모두 응시)
export function absentRows(a, studentsByKey, results, submitted) {
  const scored = new Set((results || []).filter(r => r.status !== 'missing' && typeof r.score === 'number').map(r => r.studentId));
  const ongoing = new Set(a.ongoingClasses || []);
  return [...new Set(a.classKeys || [])].sort((x, y) => x.localeCompare(y, 'ko', { numeric: true })).map(key => {
    const studs = studentsByKey[key] || [];
    const base = { key, total: studs.length, ongoing: ongoing.has(key) };
    if (!submitted) return { ...base, taken: null, absent: null, state: 'unknown' };
    const absent = studs.filter(s => !submitted.has(s.id) && !scored.has(s.id)).sort(byNum);
    const taken = studs.length - absent.length;
    return { ...base, taken, absent, state: !studs.length ? 'empty' : !taken ? 'none' : absent.length ? 'partial' : 'done' };
  });
}
// 과목마다 묶기: [{ subject, items:[{ a, rows, notTarget:[반 키] }] }]. notTarget = 같은 과목 다른 평가에는 있는데 이 평가 대상 반이 아닌 반.
export function groupBySubject(list) {
  const subs = {};
  list.forEach(x => (subs[x.a.subject || '과목 없음'] ||= []).push(x));
  return Object.keys(subs).sort((p, q) => p.localeCompare(q, 'ko')).map(subject => {
    const items = subs[subject], all = new Set(items.flatMap(x => x.a.classKeys || []));
    return { subject, items: items.map(x => ({ ...x, notTarget: [...all].filter(k => !(x.a.classKeys || []).includes(k)).sort((p, q) => p.localeCompare(q, 'ko', { numeric: true })) })) };
  });
}
// 보이는 칸: 끝난 것만 보기면 '진행 중' 반은 뺀다
export const visibleRows = (rows, doneOnly) => doneOnly ? rows.filter(r => !r.ongoing) : rows;
export const absentCount = rows => rows.reduce((t, r) => t + (r.state === 'partial' ? r.absent.length : 0), 0);
