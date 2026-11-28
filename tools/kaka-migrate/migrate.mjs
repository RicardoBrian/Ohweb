#!/usr/bin/env node
// 노션 수업 페이지 → kaká 과목·단원·차시 뼈대 (PLATFORM-DESIGN §8.18). 계획은 plan.mjs.
// 운영 DB는 tools/exam-grading/firestore.mjs 방식(이 컴퓨터의 firebase CLI 로그인)으로 쓴다.
//
//   node tools/kaka-migrate/migrate.mjs                 모든 과목: 할 일만 보여 줌(바꾸지 않음)
//   node tools/kaka-migrate/migrate.mjs app --apply     중2 앱 과목만 실제로 만듦
//   node tools/kaka-migrate/migrate.mjs --redirect      본문을 가져온 차시의 노션 주소를 kaká로 돌림(note.kakainfo.com)
//   node tools/kaka-migrate/migrate.mjs --unredirect    노션 주소 돌리기를 모두 끔
//
// 다시 돌려도 안전하다: 과목·단원·차시 ID가 정해져 있어(차시 = nt-{노션 페이지 ID}) 있는 것은 건너뛰고,
// 선생님이 고친 이름·공개·순서·문서는 덮어쓰지 않는다. 본문(노션 블록)은 선생님 화면
// 과목 > 수업의 [노션에서 모두 가져오기]가 기존 note.kakainfo.com/api/import 로 넣는다(선생님 로그인).
import { getDoc, listAll, queryEq, commitRaw, toValue, DOCS_ROOT } from '../exam-grading/firestore.mjs';
import { COURSES } from './plan.mjs';

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const only = args.filter(a => !a.startsWith('--'));
const name = p => `${DOCS_ROOT}/${p}`;
const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toValue(v)]));
const now = () => ({ updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }] });
const create = (p, data) => ({ update: { name: name(p), fields: fields(data) }, currentDocument: { exists: false },
  updateTransforms: ['createdAt', 'updatedAt'].map(f => ({ fieldPath: f, setToServerValue: 'REQUEST_TIME' })) });
const patch = (p, data) => ({ update: { name: name(p), fields: fields(data) }, updateMask: { fieldPaths: Object.keys(data).map(k => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : '`' + k.replace(/[`\\]/g, '\\$&') + '`') }, currentDocument: { exists: true }, ...now() });
const nv = v => String(v ?? '').replace(/학년|반/g, '').trim();
const lessonIdOf = pageId => 'nt-' + pageId;
// 노션 제목 앞 이모지·뒤 공백은 뺀다
const cleanTitle = t => String(t || '').replace(/^[\p{Extended_Pictographic}️‍\s]+/u, '').trim();

async function main() {
  if (args.includes('--redirect') || args.includes('--unredirect')) return redirect(args.includes('--unredirect'));
  const pages = Object.fromEntries((await listAll('notion_pages')).map(p => [p.id, p]));
  const site = await getDoc('appSettings/ohnotion_site');
  const closed = new Set(site?.closedSlugs || []);
  const [boards, labs] = await Promise.all([listAll('classes'), listAll('ai_assignments')]);
  const writes = [], log = [];
  for (const plan of COURSES) {
    if (only.length && !only.includes(plan.key)) continue;
    const cur = await getDoc(`courses/${plan.id}`);
    let course = cur;
    if (!cur) {
      if (plan.existing) throw new Error(`과목 ${plan.id}이(가) 없습니다.`);
      course = { name: plan.name, i18n: {}, year: plan.year, semester: plan.semester, schoolName: plan.schoolName, grade: plan.grade, classes: plan.classes, units: [], status: 'active' };
      log.push(`+ 과목 ${plan.name} (${plan.schoolName} ${plan.grade}학년 ${plan.classes.join('·')}반)`);
    } else log.push(`= 과목 ${course.name} (있음)`);
    // 단원: 없는 것만 뒤에 더한다. '*이름'은 과목에 이미 있는 같은 이름 단원.
    const units = [...(course.units || [])];
    const unitIdOf = {};
    for (const u of plan.units) {
      const have = u.id.startsWith('*') ? units.find(x => x.name === u.id.slice(1)) : units.find(x => x.id === u.id);
      if (have) unitIdOf[u.id] = have.id;
      else { units.push({ id: u.id, name: u.name, i18n: {} }); unitIdOf[u.id] = u.id; log.push(`  + 단원 ${u.name}`); }
    }
    if (!cur) writes.push(create(`courses/${plan.id}`, { ...course, units }));
    else if (units.length !== (course.units || []).length) writes.push(patch(`courses/${plan.id}`, { units }));

    const existing = cur ? await queryEq('course_lessons', { courseId: plan.id }) : [];
    for (const del of plan.deleteLessonNames || []) {
      for (const l of existing.filter(x => x.name === del && !x.notion)) {
        log.push(`  - 차시 ${l.name} 지움${l.docId ? ' (+ 문서)' : ''}`);
        writes.push({ delete: name(`course_lessons/${l.id}`) });
        if (l.docId) writes.push({ delete: name(`docs/${l.docId}`) });
      }
    }
    for (const u of plan.units) {
      const unitId = unitIdOf[u.id];
      const base = Math.max(0, ...existing.filter(l => l.unitId === unitId && !l.notion).map(l => l.order || 0));
      u.lessons.forEach((item, i) => {
        const { slug, tools = [] } = typeof item === 'string' ? { slug: item } : item;
        const p = pages[slug];
        if (!p?.pageId) { log.push(`  ! 노션 페이지 ${slug} 없음 — 건너뜀`); return; }
        const id = lessonIdOf(p.pageId);
        const have = existing.find(l => l.id === id);
        if (have) { log.push(`  = 차시 ${have.name}${have.docId ? ' (본문 있음)' : ' (본문 가져오기 전)'}`); return; }
        const openTo = closed.has(slug) ? [] : (course.classes || []).map(nv);
        const notes = [], blocks = tools.map(t => toolBlock(t, course, boards, labs, notes));
        writes.push(create(`course_lessons/${id}`, {
          courseId: plan.id, unitId, order: base + i + 1, name: cleanTitle(p.title) || slug, i18n: {}, docId: null, openTo, standards: [],
          notion: { slug, pageId: p.pageId, tools: blocks },
        }));
        log.push(`  + 차시 ${cleanTitle(p.title)} ← note.kakainfo.com/${slug} · 공개 ${openTo.length ? openTo.join('·') + '반' : '닫힘'}${blocks.length ? ' · 도구 ' + blocks.map(b => b.tool).join('·') : ''}`, ...notes);
      });
    }
  }
  console.log(log.join('\n'));
  if (!APPLY) return console.log(`\n바꾸지 않았습니다(쓰기 ${writes.length}건). 실제로 하려면 --apply`);
  await commitRaw(writes);
  console.log(`\n${writes.length}건 썼습니다. 본문은 admin.kakainfo.com/k/ 과목 > 수업 [노션에서 모두 가져오기].`);
}

// 반마다 같은 이름의 게시판·AI 실험실 수업을 고른다(켜진 것 → 최근 것 순). 없는 반은 비워 둔다(학생에게 안 보임).
function toolBlock(t, course, boards, labs, log) {
  const pick = {}, miss = [];
  for (const cls of (course.classes || []).map(nv)) {
    const fit = (t.tool === 'board'
      ? boards.filter(b => b.name === t.name && (b.schoolName || '관산중학교') === course.schoolName && (!b.grade || nv(b.grade) === nv(course.grade)) && (!b.group || nv(b.group) === cls))
      : labs.filter(a => a.title === t.title && a.schoolName === course.schoolName && (!a.grade || nv(a.grade) === nv(course.grade)) && (!a.class || nv(a.class) === cls)))
      .sort((a, b) => (b.status === 'ON') - (a.status === 'ON') || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const x = fit[0];
    if (!x) { miss.push(cls); continue; }
    pick[cls] = t.tool === 'board' ? { name: x.name || '', school: x.schoolName || '', grade: x.grade || '', group: x.group || '' } : { id: x.id, title: x.title || '' };
  }
  if (miss.length) log.push(`    · ${t.name || t.title}: ${miss.join('·')}반은 같은 이름이 없어 비움`);
  return t.tool === 'board' ? { tool: 'board', title: t.name, boards: pick } : { tool: 'ailab', title: t.title, labs: pick };
}

// note.kakainfo.com/{주소} → kakainfo.com/k/#lesson=차시 (본문을 가져온 차시만). appSettings/ohnotion_site.kaka
async function redirect(off) {
  const map = {};
  if (!off) for (const plan of COURSES) {
    for (const l of await queryEq('course_lessons', { courseId: plan.id })) if (l.notion?.slug && l.docId) map[l.notion.slug] = l.id;
  }
  const lines = Object.entries(map).map(([s, id]) => `  note.kakainfo.com/${s} → kakainfo.com/k/#lesson=${id}`);
  console.log(off ? '노션 주소 돌리기를 모두 끕니다.' : lines.join('\n') || '본문을 가져온 차시가 없습니다.');
  if (!APPLY) return console.log('\n바꾸지 않았습니다. 실제로 하려면 --apply');
  await commitRaw([patch('appSettings/ohnotion_site', { kaka: map })]);
  console.log(`\n${Object.keys(map).length}개 주소를 썼습니다(note.kakainfo.com 캐시 15초).`);
}

main().catch(e => { console.error('실패:', e.message); process.exit(1); });
