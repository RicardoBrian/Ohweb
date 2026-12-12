// 시험(exams)에 courseId 채우기 — 배정의 학교·학년·반이 과목 한 곳에만 맞는 시험만. 나머지(없음·여럿)는 건드리지 않는다.
// 사용: node tools/exam-course/backfill.mjs            → 대상만 표로 보여 줌(dry-run, 쓰지 않음)
//       node tools/exam-course/backfill.mjs --apply    → courseId 한 필드만 쓰고(updateMask) 다시 읽어 확인
// 운영 토큰은 tools/exam-grading/firestore.mjs 의 accessToken(firebase CLI 로그인)을 쓴다.
import { listAll, commitUpdates, getDoc } from '../exam-grading/firestore.mjs';

const apply = process.argv.includes('--apply');
const nv = v => String(v ?? '').trim();
const [exams, assigns, courses] = await Promise.all([listAll('exams'), listAll('exam_assignments'), listAll('courses')]);
const active = courses.filter(c => c.status === 'active');
const fits = (c, a) => (!a.schoolName || a.schoolName === c.schoolName) && nv(a.grade) === nv(c.grade) && (c.classes || []).map(nv).includes(nv(a.class));

const plan = [], skipped = [];
for (const e of exams) {
  if (e.courseId) { skipped.push([e, `이미 ${e.courseId}`]); continue; }
  const hit = new Set();
  for (const a of assigns.filter(a => a.examId === e.id)) for (const c of active) if (fits(c, a)) hit.add(c.id);
  if (hit.size === 1) plan.push([e, active.find(c => c.id === [...hit][0])]);
  else skipped.push([e, hit.size ? `과목 ${hit.size}곳에 걸림` : '맞는 배정 없음 → 미지정']);
}
console.log(`시험 ${exams.length}개 · 과목 ${active.length}개(active) · 배정 ${assigns.length}개\n\n지정할 시험 ${plan.length}개:`);
for (const [e, c] of plan) console.log(`  ${e.id}\t${e.title}\t→ ${c.id}\t${c.name} / ${c.schoolName} ${c.grade}학년 ${(c.classes || []).join(',')}반`);
console.log(`\n그대로 둘 시험 ${skipped.length}개:`);
for (const [e, why] of skipped) console.log(`  ${e.id}\t${e.title}\t(${why})`);
if (!apply) { console.log('\n(dry-run — 아무것도 쓰지 않았습니다. 진행하려면 --apply)'); process.exit(0); }

await commitUpdates(plan.map(([e, c]) => ({ path: `exams/${e.id}`, data: { courseId: c.id } })));
let bad = 0;
for (const [e, c] of plan) {
  const d = await getDoc(`exams/${e.id}`);
  const ok = d?.courseId === c.id && d.title === e.title;
  if (!ok) bad++;
  console.log(`${ok ? '✅' : '❌'} ${e.id} courseId=${d?.courseId}`);
}
console.log(bad ? `\n확인 실패 ${bad}건` : `\n${plan.length}개 모두 쓰고 다시 읽어 확인했습니다.`);
process.exit(bad ? 1 : 0);
