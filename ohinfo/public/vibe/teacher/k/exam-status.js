// 과목 [평가] 탭의 시험 채점 현황(읽기만). 판정은 시험 관리 문항별 채점(admin.html qgNeeds·qgDone)과 같다:
// 채점할 답 = 객관식이 아니고 feedback 'manual' 인데 선생님이 아직 안 매겼고(teacherGradedAt 없음) 그 학생이 공개 전(needsManual !== false).
import { db, collection, doc, getDoc, getDocs, query, where, nv } from './k.js?v=1203';

const sid = p => p.studentId || p.id.split('_').slice(1).join('_');
const needs = r => r.type !== 'mc' && r.feedback === 'manual';

// 배정 하나의 숫자. progs·results 는 그 배정(asId) 것만.
export function rowStats(progs, results) {
  const sub = progs.filter(p => p.status === 'submitted');
  const byStu = new Map(sub.map(p => [sid(p), p]));
  const open = results.filter(r => byStu.has(r.studentId) && needs(r) && !r.teacherGradedAt && byStu.get(r.studentId).needsManual !== false);
  return {
    submitted: sub.length,
    published: sub.filter(p => p.needsManual === false).length,
    left: open.length,
    ai: open.filter(r => r.aiScore != null).length,
    flag: open.filter(r => r.aiScore != null && r.aiFlag).length,
  };
}

// 이 과목의 시험 → [{examId, title, open, scoreId, rows:[{asId, cls, open, total, ...rowStats}]}] 최근 배정 순.
// 시험에 courseId 가 이 과목이면 배정이 없어도 포함, courseId 가 없으면 예전처럼 배정의 학교·학년·반이 과목과 맞을 때 포함(호환). 다른 과목 courseId 는 제외.
export async function examGradeRows(course) {
  const cls = (course.classes || []).map(nv);
  const [asSnap, mineSnap] = await Promise.all([
    getDocs(collection(db, 'exam_assignments')),
    getDocs(query(collection(db, 'exams'), where('courseId', '==', course.id))).catch(() => null),
  ]);
  const own = new Set((mineSnap?.docs || []).map(d => d.id));
  const asAll = asSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.examId);
  const matched = asAll.filter(a => (!a.schoolName || a.schoolName === course.schoolName) && nv(a.grade) === nv(course.grade) && cls.includes(nv(a.class)));
  const legacyIds = [...new Set(matched.map(a => a.examId))].filter(id => !own.has(id));
  const legacyDocs = await Promise.all(legacyIds.map(id => getDoc(doc(db, 'exams', id)).catch(() => null)));
  const skip = new Set(legacyIds.filter((id, i) => legacyDocs[i]?.exists() && legacyDocs[i].data().courseId && legacyDocs[i].data().courseId !== course.id));
  const examIds = [...own, ...legacyIds.filter(id => !skip.has(id))];
  if (!examIds.length) return [];
  const as = asAll.filter(a => examIds.includes(a.examId) && (own.has(a.examId) || matched.includes(a)));
  const ids = as.map(a => a.id), chunks = [];
  for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
  const all = async col => (await Promise.all(chunks.map(c => getDocs(query(collection(db, col), where('asId', 'in', c))))))
    .flatMap(s => s.docs.map(d => ({ id: d.id, ...d.data() })));
  const titleOf = {};
  (mineSnap?.docs || []).forEach(d => { titleOf[d.id] = d.data().title; });
  legacyIds.forEach((id, i) => { if (legacyDocs[i]?.exists()) titleOf[id] = legacyDocs[i].data().title; });
  const [progs, results, stuSnap, scoreSnaps] = await Promise.all([
    all('exam_progress'), all('exam_results'),
    getDocs(query(collection(db, 'students'), where('schoolName', '==', course.schoolName))).catch(() => null),
    Promise.all(examIds.map(id => getDocs(query(collection(db, 'score_assessments'), where('source.examId', '==', id))).catch(() => null))),
  ]);
  const total = {};
  (stuSnap?.docs || []).forEach(d => { const s = d.data(); if (!s.isTester && nv(s.grade) === nv(course.grade)) total[nv(s.class)] = (total[nv(s.class)] || 0) + 1; });
  const ms = v => v?.toMillis ? v.toMillis() : (v ? Date.parse(v) || 0 : 0);
  return examIds.map((id, i) => {
    const mine = as.filter(a => a.examId === id).sort((x, y) => nv(x.class).localeCompare(nv(y.class), 'ko', { numeric: true }));
    const rows = mine.map(a => ({ asId: a.id, cls: nv(a.class), open: a.status === 'ON', total: total[nv(a.class)] || 0,
      ...rowStats(progs.filter(p => p.asId === a.id), results.filter(r => r.asId === a.id)) }));
    return { examId: id, title: titleOf[id] || id, open: rows.some(r => r.open),
      scoreId: scoreSnaps[i]?.docs[0]?.id || '', last: Math.max(0, ...mine.map(a => ms(a.createdAt))), rows };
  }).sort((a, b) => b.last - a.last);
}
