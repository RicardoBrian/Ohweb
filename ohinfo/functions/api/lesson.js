/**
 * Cloudflare Pages Function — /api/lesson  (새 플랫폼 학생 화면 kakainfo.com/k/)
 *
 * courses · course_lessons · docs 는 선생님만 읽게 잠겨 있다(규칙). 학생 화면은 여기를 거쳐
 * "내 반에 공개된 차시"만 받는다. 시험(/api/exam)과 같은 방식: 로그인 토큰으로 본인 확인 →
 * 서비스 계정으로 읽어서 필요한 것만 내려보낸다.
 *   today — 내 과목들과 공개된 차시 목록, 지금 볼 차시(가장 최근에 공개된 것)
 *   doc   — 차시 하나의 문서. 발표자 메모 블록은 빼고 보낸다.
 *   work-open / work-save / work-version — 차시 안 도구 블록(지금은 파이썬)의 학생 작업.
 *     work/{학생ID_차시ID_블록ID} 에 마지막 코드, work_history 에 저장 이력(선생님이 본다).
 *   aia-open / aia-submit / aia-file — 앱 인벤터 도구 블록. .aia 를 scratch_assets 에 {MD5}.aia 로, 제출 기록은 work·work_history.
 *   quiz-check — 확인 문제 한 문제 채점(연습: 정답·해설 바로, 다시 풀기 됨). doc 에는 정답·해설을 빼고 이 학생 결과(quiz)를 붙인다.
 *   help — [도움 요청] ask·cancel·state. help_requests/{학생ID_차시ID} 하나(open), 선생님 현황판이 실시간으로 보고 해결한다.
 *   colab-open / colab-submit — 코랩 도구 블록. 학생이 만든 노트북 공유 링크를 제출(work·work_history 에 url). 링크가 공개·노트북인지 드라이브로 확인.
 *   write-save — 글쓰기 칸(work.text). submit — 수행평가 칸 [제출](§8.40).
 *   sheet-save — 학습지의 '답 쓰는 칸'(answer)·'체크리스트'(check) 저장. work/{학생_차시_블록}(tool:'answer'|'check', text | checked[]) — 세는 도구(TRACKED)가 아니라서 진행 표시·채점엔 안 섞인다. doc 이 sheet 로 돌려준다.
 *   scratch-open / scratch-load / scratch-save / scratch-asset — 스크래치 도구 블록. 작품은 Firestore
 *     scratch_projects(project.json) + scratch_assets(그림·소리, MD5 이름으로 한 벌만) — lib/scratch-store.js
 * 마스터 계정(isMaster)은 선생님 확인용이라 학교·반과 공개 여부를 따지지 않는다.
 * 설계: PLATFORM-DESIGN.md §8.3, §8.8
 */
import { runPython } from '../../lib/python-runner.js';
import { withCors, json, isSafeId, normGC, openDb, dbFor, verifyStudent } from '../../lib/student-api.js';
import { workState, lessonState, TRACKED, ASSESSABLE, SUBMIT_BTN } from '../../public/kaka/progress.js';
import { inspect, missingAssets, putAsset, loadProject, getAssets, b64ToBytes, ASSET_RE, MAX_JSON, MAX_ASSET } from '../../lib/scratch-store.js';

const SETUP_ERROR = { error: '수업 화면이 아직 준비되지 않았습니다. 선생님께 알려 주세요.' };

function inCourse(course, student) {
  if (student.isMaster) return course.status !== 'archived';
  return course.status !== 'archived' && course.schoolName === (student.schoolName || '')
    && normGC(course.grade) === normGC(student.grade) && (course.classes || []).includes(normGC(student.class));
}
// 깍두기(isTester, 반마다 30번 — 선생님 테스트용)는 그 반 학생과 똑같이 연 차시만 본다
// (2026-12-01 사용자: 깍두기에 보여서 준비됐다고 믿었는데 학생에겐 안 열린 경우가 있었다)
const isOpen = (lesson, student) => student.isMaster || (lesson.openTo || []).includes(normGC(student.class));
const pickCourse = c => ({ id: c.id, name: c.name, i18n: c.i18n || {}, grade: c.grade, units: (c.units || []).map(u => ({ id: u.id, name: u.name, i18n: u.i18n || {} })) });
const pickLesson = l => ({ id: l.id, no: l.no, unitId: l.unitId, name: l.name, i18n: l.i18n || {}, hasDoc: !!l.docId });

// ── 수행평가 칸(PLATFORM-DESIGN §8.40): 블록 data.assess = { areaId, scoreId, due:{ 반: 'YYYY-MM-DDTHH:mm'(한국 시각) } } ──
//   학생 work 에 submittedAt(마지막 낸 시각)·firstSubmittedAt·submitCount·late(마지막 낸 것이 마감 뒤) — 저장할 때도 지우지 않는다.
const dueFor = (due, student) => { const d = due || {}; return d[normGC(student.class)] || (student.isMaster ? Object.values(d).find(Boolean) : '') || ''; };
const dueMs = due => due ? Date.parse(`${due}:00+09:00`) : NaN;
const isLate = (due, at) => Number.isFinite(dueMs(due)) && Date.parse(at) > dueMs(due);
const SUB_KEYS = ['submittedAt', 'firstSubmittedAt', 'submitCount', 'late'];
const keepSub = w => Object.fromEntries(SUB_KEYS.filter(k => w?.[k] !== undefined).map(k => [k, w[k]]));
const submitted = (w, due, at) => ({ submittedAt: at, firstSubmittedAt: w?.firstSubmittedAt || at, submitCount: (Number(w?.submitCount) || 0) + 1, late: isLate(due, at) });
// 학생에게 보낼 평가 상태: 마감, 낸 시각·횟수·늦음, 낸 뒤 고쳤는지
const assessOut = (b, w, student) => ({ due: dueFor(b.data.assess.due, student), tool: b.data.tool, submittedAt: w?.submittedAt || '', submitCount: Number(w?.submitCount) || 0, late: !!w?.late,
  changed: !!(w?.submittedAt && w.updatedAt && String(w.updatedAt) > String(w.submittedAt)) });

// 단원 순서 → 단원 안 순서. 번호(no)는 '단원-차시'(예: 2-1, 닫힌 차시 포함)라 선생님 화면(ohweb/public/k/k.js orderLessons) 번호와 같다.
function ordered(course, lessons) {
  const u = Object.fromEntries((course.units || []).map((x, i) => [x.id, i]));
  const list = [...lessons].sort((a, b) => ((u[a.unitId] ?? 1e9) - (u[b.unitId] ?? 1e9)) || ((a.order || 0) - (b.order || 0)));
  const seen = {};
  list.forEach(l => { const k = u[l.unitId]; seen[k] = (seen[k] || 0) + 1; l.no = `${k == null ? '' : k + 1}-${seen[k]}`; });
  return list;
}
async function myCourses(db, student) {
  const courses = student.isMaster
    ? [...await db.queryEq('courses', { status: 'active' })]
    : await db.queryEq('courses', { schoolName: student.schoolName || '' });
  return courses.filter(c => inCourse(c, student));
}

async function actionToday(db, student, studentId = '') {
  const courses = await myCourses(db, student);
  // 진행 표시: 이 학생 작업 전부(한 번 읽기) × 차시마다 세는 도구 블록(course_lessons.tools — 편집기가 저장할 때 적음)
  const works = studentId ? Object.fromEntries((await db.queryEq('work', { studentId })).map(w => [`${w.lessonId}_${w.blockId}`, w])) : {};
  const progress = l => Array.isArray(l.tools) && l.tools.length ? lessonState(l.tools.map(b => workState(works[`${l.id}_${b}`]))) : null;
  let current = null, currentAt = '', logAt = '', logCurrent = null;
  const kstToday = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const out = [], todo = [];
  for (const c of courses) {
    const lessons = ordered(c, await db.queryEq('course_lessons', { courseId: c.id })).filter(l => isOpen(l, student));
    for (const l of lessons) if (String(l.updatedAt || '') >= currentAt) { currentAt = String(l.updatedAt || ''); current = l.id; }
    // 수업일지에서 이 반 진도로 적은 차시(§8.48, logAt.{반} = '날짜|교시|저장 시각'): 오늘까지 적은 것 중 가장 늦은 것이 첫 화면 — 미리 만든 차시·앞날 일지보다 먼저
    for (const l of lessons) { const v = String(l.logAt?.[normGC(student.class)] || ''); if (v && v.slice(0, 10) <= kstToday && v > logAt) { logAt = v; logCurrent = l.id; } }
    out.push({ ...pickCourse(c), lessons: lessons.map(l => ({ ...pickLesson(l), progress: progress(l) })) });
    // 해야 할 수행평가: 열린 차시의 수행평가 칸(course_lessons.assess — 편집기가 저장할 때 적음) 중 아직 안 낸 것
    for (const l of lessons) {
      const open = (Array.isArray(l.assess) ? l.assess : []).filter(a => isSafeId(a.blockId || '') && !works[`${l.id}_${a.blockId}`]?.submittedAt);
      if (!open.length) continue;
      // 칸 제목 번역(차시 문서 tr.{언어}.{블록}.data.title) — 안 낸 수행평가가 있는 차시만 문서를 읽는다
      const tr = open.some(a => a.title) && l.docId && isSafeId(l.docId) ? (await db.get(`docs/${l.docId}`))?.tr || {} : {};
      for (const a of open) {
        const due = dueFor(a.due, student);
        const titleI18n = Object.fromEntries(['zh', 'ru', 'en'].map(g => [g, tr[g]?.[a.blockId]?.data?.title]).filter(([, v]) => v));
        todo.push({ lessonId: l.id, no: l.no, lessonName: l.name, i18n: l.i18n || {}, course: c.name, blockId: a.blockId, title: a.title || '', titleI18n, tool: a.tool, due, late: isLate(due, new Date().toISOString()) });
      }
    }
  }
  todo.sort((a, b) => (a.due ? 0 : 1) - (b.due ? 0 : 1) || String(a.due).localeCompare(String(b.due)));
  if (logCurrent) current = logCurrent;
  // 첫 화면: 마감이 남은 안 낸 수행평가가 있으면 그 차시(마감 가까운 것)부터 — 다른 차시를 고쳐도 평가 차시가 먼저 보이게
  const urgent = todo.find(x => x.due && !x.late);
  if (urgent) current = urgent.lessonId;
  return json({ courses: out, current, todo });
}

const CLOSED = { error: '열 수 없는 차시입니다.', closed: true };
// 이 학생이 열 수 있는 차시면 { lesson, course, no }, 아니면 null
async function openLesson(db, student, lessonId) {
  if (!isSafeId(lessonId)) return null;
  const lesson = await db.get(`course_lessons/${lessonId}`);
  const course = lesson && isSafeId(lesson.courseId) ? await db.get(`courses/${lesson.courseId}`) : null;
  if (!lesson || !course || !inCourse(course, student) || !isOpen(lesson, student)) return null;
  course.id = lesson.courseId; lesson.id = lessonId;
  const all = ordered(course, await db.queryEq('course_lessons', { courseId: course.id }));
  return { lesson, course, no: all.find(l => l.id === lessonId)?.no };
}

// 반마다 고르는 도구(게시판·AI 실험실): 블록의 { 반: 고른 것 } 중 이 학생 반 것 하나만 보낸다. 없으면 null(블록째 뺌).
const PER_CLASS = { board: ['boards', 'board', x => x?.name ? { name: x.name, school: x.school || '', grade: x.grade || '', group: x.group || '' } : null],
  ailab: ['labs', 'lab', x => x?.id ? { id: x.id, title: x.title || '' } : null] };
function pickForClass(b, student) {
  const [field, out, clean] = PER_CLASS[b.data.tool];
  const all = b.data[field] || {};
  const mine = clean(all[normGC(student.class)]) || (student.isMaster ? Object.values(all).map(clean).find(Boolean) : null);
  if (!mine) return null;
  const { [field]: _, ...data } = b.data;
  return { ...b, data: { ...data, [out]: mine } };
}
// 확인 문제: 학생에게는 정답·해설을 빼고 보낸다(번역본도). 이미 푼 문제는 결과·정답·해설을 같이.
const quizPublic = data => data?.questions ? { ...data, questions: data.questions.map(({ answer, explain, cases, ...x }) => ({ ...x, ...(cases ? { ncases: cases.length } : {}) })) } : data;
const qzNorm = s => String(s ?? '').normalize('NFC').toLowerCase().replace(/<[^>]+>/g, '').replace(/[\s.,!?'"`~·]/g, '');
function quizShow(block, tr, lang, qid) {
  const q = (block.data.questions || []).find(x => x.id === qid); if (!q) return null;
  const t = (lang !== 'ko' && tr?.[lang]?.questions?.find(x => x.id === qid)) || {};
  const answer = q.type === 'mc' ? Number(q.answer) : q.type === 'code' ? '' : String(q.answer || '').split('|')[0].trim();
  return { answer, explain: t.explain || q.explain || '' };
}
async function actionDoc(db, student, lessonId, studentId = '') {
  const o = await openLesson(db, student, lessonId);
  if (!o) return json(CLOSED);
  const { lesson, course } = o, me = { no: o.no };
  const d = lesson.docId && isSafeId(lesson.docId) ? await db.get(`docs/${lesson.docId}`) : null;
  // 발표자 메모는 학생에게 보내지 않는다(번역본도)
  // 게시판·AI 실험실 블록은 반마다 다른 것 → 이 학생 반 것 하나만 보내고, 그 반에 없으면 블록째 뺀다
  const blocks = (d?.blocks || []).filter(b => b.type !== 'note').map(b => b.type === 'tool' && PER_CLASS[b.data?.tool] ? pickForClass(b, student) : b).filter(Boolean);
  // 노션에서 옮기는 중인 차시(본문을 아직 안 가져옴): 노션 원본으로 이어 준다(PLATFORM-DESIGN §8.18)
  if (!d && lesson.notion?.slug) blocks.push({ id: 'nt-link', type: 'callout', data: { tone: 'tip', text: `<a href="https://note.kakainfo.com/${encodeURIComponent(lesson.notion.slug)}?notion">노션 수업 자료 열기 · Open the lesson page</a>` } });
  const keep = new Set(blocks.map(b => b.id));
  const strip = x => { if (x?.data?.boards || x?.data?.labs || x?.data?.assess) { const { boards, labs, assess, ...rest } = x.data; return { ...x, data: rest }; } return x; };
  const tr = Object.fromEntries(Object.entries(d?.tr || {}).map(([lang, m]) => [lang, Object.fromEntries(Object.entries(m || {}).filter(([id]) => keep.has(id)).map(([id, x]) => [id, strip(x)]))]));
  // 확인 문제: 이 학생이 푼 결과(work/{학생_차시_블록}.answers)
  const quizBlocks = blocks.filter(b => b.type === 'tool' && b.data?.tool === 'quiz');
  const quiz = {}, progress = {};
  const tracked = blocks.filter(b => b.type === 'tool' && TRACKED.includes(b.data?.tool));
  const ws = tracked.length && studentId ? await db.getMany(tracked.map(b => `work/${studentId}_${lessonId}_${b.id}`)) : {};
  const help = studentId ? helpOut(await db.get(`help_requests/${studentId}_${lessonId}`)) : null;
  // AI 실험실: 이 학생이 든 모둠과 그 모둠 프로젝트의 지금 단계(차시 카드에 "우리 모둠 · 3단계 학습")
  const labs = {};
  if (studentId) for (const b of blocks.filter(x => x.type === 'tool' && x.data?.tool === 'ailab' && isSafeId(x.data.lab?.id || ''))) {
    const pair = (await db.queryEq('ai_pairs', { asId: b.data.lab.id })).find(p => (p.members || []).includes(studentId));
    if (!pair) { labs[b.id] = { group: false }; continue; }
    const proj = isSafeId(pair.currentProjectId || '') ? await db.get(`ai_projects/${pair.currentProjectId}`) : null;
    const asg = await db.get(`ai_assignments/${b.data.lab.id}`);
    labs[b.id] = { group: true, no: pair.no || null, names: (pair.members || []).map(m => pair.memberNames?.[m] || '').filter(Boolean), step: Number(proj?.step) || 1, kind: asg?.kind || 'image' };
  }
  for (const b of tracked) progress[b.id] = workState(ws[`work/${studentId}_${lessonId}_${b.id}`]);
  // 수행평가 칸 상태(학생 반 마감만), 글쓰기 칸에 쓴 글
  const assess = {}, texts = {};
  for (const b of tracked) {
    const w = ws[`work/${studentId}_${lessonId}_${b.id}`];
    if (b.data.assess && ASSESSABLE.includes(b.data.tool)) assess[b.id] = assessOut(b, w, student);
    if (b.data.tool === 'write') texts[b.id] = { text: String(w?.text || ''), updatedAt: w?.updatedAt || '' };
  }
  if (quizBlocks.length && studentId) {
    for (const b of quizBlocks) {
      const a = ws[`work/${studentId}_${lessonId}_${b.id}`]?.answers || {}, bt = Object.fromEntries(Object.entries(d.tr || {}).map(([l, m]) => [l, m?.[b.id]?.data]));
      quiz[b.id] = Object.fromEntries(Object.entries(a).map(([qid, x]) => [qid, { value: x.value, correct: !!x.correct, tries: x.tries || 1, ...(x.total ? { passed: x.passed || 0, cases: x.total } : {}), show: Object.fromEntries(['ko', 'zh', 'ru', 'en'].map(l => [l, quizShow(b, bt, l, qid)])) }]));
    }
  }
  // 학습지 칸(답 쓰는 칸·체크리스트): 이 학생이 쓴 것
  const sheet = {}, sheetBlocks = blocks.filter(b => b.type === 'answer' || b.type === 'check');
  if (sheetBlocks.length && studentId) {
    const m = await db.getMany(sheetBlocks.map(b => `work/${studentId}_${lessonId}_${b.id}`));
    for (const b of sheetBlocks) {
      const w = m[`work/${studentId}_${lessonId}_${b.id}`]; if (!w) continue;
      sheet[b.id] = b.type === 'answer' ? { text: String(w.text || ''), updatedAt: w.updatedAt || '' } : { checked: Array.isArray(w.checked) ? w.checked.map(String) : [], updatedAt: w.updatedAt || '' };
    }
  }
  for (let i = 0; i < blocks.length; i++) if (blocks[i].data?.assess) blocks[i] = strip(blocks[i]);
  for (const b of quizBlocks) b.data = quizPublic(b.data);
  for (const m of Object.values(tr)) for (const b of quizBlocks) if (m[b.id]) m[b.id] = { ...m[b.id], data: quizPublic(m[b.id].data) };
  return json({ course: pickCourse(course), lesson: pickLesson({ ...lesson, id: lessonId, no: me?.no }), doc: { blocks, tr, theme: d?.theme || '' }, quiz, progress, help, labs, assess, texts, sheet });
}

// ── 학생 작업(파이썬) ──
const MAX_CODE = 20000;
const SNAP_GAP_MS = 3 * 60 * 1000; // 자동 저장은 3분에 한 번만 이력에 남긴다
const lines = c => (c ? String(c).split('\n').length : 0);
async function openTool(db, student, lessonId, blockId, tool = 'python') {
  if (!isSafeId(blockId)) return null;
  const o = await openLesson(db, student, lessonId);
  if (!o || !o.lesson.docId || !isSafeId(o.lesson.docId)) return null;
  const d = await db.get(`docs/${o.lesson.docId}`);
  const block = (d?.blocks || []).find(b => b.id === blockId && b.type === 'tool' && (Array.isArray(tool) ? tool.includes(b.data?.tool) : b.data?.tool === tool));
  if (!block) return null;
  const tr = Object.fromEntries(Object.entries(d.tr || {}).filter(([, m]) => m?.[blockId]).map(([l, m]) => [l, m[blockId].data]));
  return { ...o, block: { id: block.id, data: block.data, tr } };
}
async function historyOf(db, workId) {
  const h = await db.queryEq('work_history', { workId });
  return h.sort((a, b) => String(b.at).localeCompare(String(a.at))).map(x => ({ id: x.id, at: x.at, reason: x.reason, lines: lines(x.code) }));
}
async function actionWork(db, student, studentId, body) {
  const { action, lessonId, blockId } = body;
  const t = await openTool(db, student, lessonId, blockId);
  if (!t) return json(CLOSED);
  const workId = `${studentId}_${lessonId}_${blockId}`;
  if (action === 'work-open') {
    const w = await db.get(`work/${workId}`);
    return json({ course: pickCourse(t.course), lesson: pickLesson({ ...t.lesson, no: t.no }), block: t.block,
      work: w ? { code: w.code, updatedAt: w.updatedAt } : null, history: w ? await historyOf(db, workId) : [] });
  }
  if (action === 'work-version') {
    const v = isSafeId(body.versionId) ? await db.get(`work_history/${body.versionId}`) : null;
    if (!v || v.workId !== workId) return json({ error: '저장 기록을 찾을 수 없습니다.' }, 404);
    return json({ code: v.code, at: v.at });
  }
  // work-save
  const code = String(body.code ?? '');
  if (code.length > MAX_CODE) return json({ error: `코드가 너무 깁니다(${MAX_CODE}자까지).` }, 400);
  const reason = ['auto', 'save', 'run'].includes(body.reason) ? body.reason : 'auto';
  const now = new Date().toISOString();
  const prev = await db.get(`work/${workId}`);
  await db.set(`work/${workId}`, { studentId, schoolName: student.schoolName || '', grade: normGC(student.grade), class: normGC(student.class),
    number: Number(student.number) || 0, courseId: t.course.id, lessonId, blockId, tool: 'python', code, updatedAt: prev?.submittedAt && prev.code === code ? prev.updatedAt : now, ...keepSub(prev),
    createdAt: prev?.createdAt || now, saves: (Number(prev?.saves) || 0) + 1, runs: (Number(prev?.runs) || 0) + (reason === 'run' ? 1 : 0) });
  let history = prev ? await historyOf(db, workId) : [];
  const last = history[0];
  const lastCode = last ? (await db.get(`work_history/${last.id}`))?.code : null;
  const due = !last || reason === 'save' || Date.now() - Date.parse(last.at) >= SNAP_GAP_MS;
  if (due && code !== lastCode && code.trim()) {
    const id = await db.add('work_history', { workId, studentId, lessonId, blockId, code, at: now, reason });
    history = [{ id, at: now, reason, lines: lines(code) }, ...history];
  }
  return json({ updatedAt: now, history });
}

// ── 학생 작업(스크래치) ──
const SCRATCH_SNAP_MS = 10 * 60 * 1000; // 자동 저장은 10분에 한 번만 저장 기록에 남긴다
const REASON_KO = { auto: '자동', save: '저장', leave: '나갈 때' };
async function scratchHistory(db, workId) {
  const h = await db.queryEq('work_history', { workId });
  return h.sort((a, b) => String(b.at).localeCompare(String(a.at))).map(x => ({ id: x.id, at: x.at, reason: x.reason, bytes: x.bytes || 0, blocks: x.blocks || 0, sprites: x.sprites || 0 }));
}
// "우리 모둠 AI" 확장 블록: 선생님이 스크래치 블록에 반마다 AI 실험실 수업(labs)을 골라 두면,
// 이 학생이 든 모둠(ai_pairs)의 지금 프로젝트가 배포한 AI(ai_apps — 웹앱·AI 코딩과 같은 것)를 보낸다.
//   null = 이 반엔 AI 블록 없음 · {state:'nogroup'|'unpublished'} = 블록은 보이되 묻지 못함 · {state:'ok', pid, kind, app}
async function scratchAI(db, student, studentId, labs) {
  const all = labs || {};
  const lab = all[normGC(student.class)] || (student.isMaster ? Object.values(all).find(x => x?.id) : null);
  if (!lab?.id || !isSafeId(lab.id)) return null;
  const pair = (await db.queryEq('ai_pairs', { asId: lab.id })).find(p => (p.members || []).includes(studentId));
  const pid = pair?.currentProjectId;
  if (!pid || !isSafeId(pid)) return { state: 'nogroup' };
  const a = await db.get(`ai_apps/${pid}`);
  if (!a?.published) return { state: 'unpublished' };
  const app = { title: a.title || '', labels: (a.labels || []).map(({ id, name, tr, emoji }) => ({ id, name: name || '', tr: tr || {}, emoji: emoji || '' })),
    modelVersion: a.modelVersion || null, modelUrl: a.modelUrl || '', mapping: a.mapping || {},
    ...(a.table ? { table: a.table } : {}), ...(a.text ? { text: a.text } : {}) };
  return { state: 'ok', pid, kind: a.table ? 'table' : a.text ? 'text' : 'image', app };
}
async function actionScratch(db, student, studentId, body) {
  const { action, lessonId, blockId } = body;
  const t = await openTool(db, student, lessonId, blockId, 'scratch');
  if (!t) return json(CLOSED);
  const workId = `${studentId}_${lessonId}_${blockId}`;
  if (action === 'scratch-asset') {
    // 저장하기 전에, 서버에 없는 그림·소리를 하나씩 올린다(MD5 확인)
    const id = String(body.id || ''), b64 = String(body.b64 || '');
    if (!ASSET_RE.test(id) || !b64 || b64.length > Math.ceil(MAX_ASSET * 4 / 3) + 4 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return json({ error: '그림·소리 파일이 올바르지 않거나 너무 큽니다(10MB까지).' }, 400);
    if ((await missingAssets(db, [id])).length) {
      try { await putAsset(db, id, b64ToBytes(b64)); } catch (e) { return json({ error: e.message }, 400); }
    }
    return json({ ok: true });
  }
  const w = await db.get(`work/${workId}`);
  if (action === 'scratch-open') {
    const { labs, ...data } = t.block.data || {};
    return json({ course: pickCourse(t.course), lesson: pickLesson({ ...t.lesson, no: t.no }), block: { ...t.block, data },
      work: w ? { updatedAt: w.updatedAt, bytes: w.bytes || 0, blocks: w.blocks || 0, sprites: w.sprites || 0 } : null,
      history: w ? await scratchHistory(db, workId) : [], ai: await scratchAI(db, student, studentId, labs) });
  }
  if (action === 'scratch-load') {
    let pid = null;
    if (body.versionId) {
      const v = isSafeId(body.versionId) ? await db.get(`work_history/${body.versionId}`) : null;
      if (!v || v.workId !== workId) return json({ error: '저장 기록을 찾을 수 없습니다.' }, 404);
      pid = v.projectId;
    } else pid = (!body.starter && w?.projectId) || t.block.data?.starterId || null;
    const p = pid && isSafeId(pid) ? await loadProject(db, pid) : null;
    return json(p || { empty: true });
  }
  // scratch-save: project.json 만 보낸다. 서버에 없는 그림·소리가 있으면 {missing} → 화면이 scratch-asset 으로 올리고 다시 저장.
  const text = String(body.json || '');
  if (!text || text.length > MAX_JSON) return json({ error: text ? '프로젝트가 너무 큽니다. 스프라이트·블록을 줄여 주세요.' : '저장할 내용이 없습니다.' }, 400);
  let project; try { project = JSON.parse(text); } catch { return json({ error: '저장할 내용이 올바르지 않습니다.' }, 400); }
  const info = inspect(project);
  if (!info.assets.every(id => ASSET_RE.test(id)) || info.assets.length > 1000) return json({ error: '그림·소리 목록이 올바르지 않습니다.' }, 400);
  const missing = await missingAssets(db, info.assets);
  if (missing.length) return json({ missing });
  const reason = REASON_KO[body.reason] ? body.reason : 'auto';
  const at = new Date().toISOString();
  const hist = w ? await scratchHistory(db, workId) : [];
  const due = reason === 'save' || !hist.length || Date.now() - Date.parse(hist[0].at) >= SCRATCH_SNAP_MS;
  const { blocks, sprites } = info, bytes = text.length;
  // 낸 뒤 그대로 다시 저장(나갈 때 등)하면 새로 만들지 않는다 — '고친 뒤 안 냄'이 잘못 뜨지 않게
  if (w?.submittedAt && w.projectId && isSafeId(w.projectId) && (await db.get(`scratch_projects/${w.projectId}`))?.json === text) return json({ updatedAt: w.updatedAt, history: hist });
  const projectId = await db.add('scratch_projects', { json: text, assets: info.assets.join(','), bytes, blocks, sprites, workId, createdAt: at });
  let history = hist;
  if (due) {
    const id = await db.add('work_history', { workId, studentId, lessonId, blockId, tool: 'scratch', projectId, at, reason, bytes, blocks, sprites });
    history = [{ id, at, reason, bytes, blocks, sprites }, ...hist];
  }
  // 저장 기록에 안 남은 지난 자동 저장본은 지운다(쌓이지 않게)
  if (w?.projectId && !w.projectInHistory && w.projectId !== projectId) await db.del(`scratch_projects/${w.projectId}`).catch(e => console.error('scratch del:', e.message));
  await db.set(`work/${workId}`, { studentId, schoolName: student.schoolName || '', grade: normGC(student.grade), class: normGC(student.class),
    number: Number(student.number) || 0, courseId: t.course.id, lessonId, blockId, tool: 'scratch', projectId, projectInHistory: due,
    bytes, blocks, sprites, updatedAt: at, createdAt: w?.createdAt || at, saves: (Number(w?.saves) || 0) + 1, ...keepSub(w) });
  return json({ updatedAt: at, history });
}

// ── 학생 작업(코랩): 학생이 자기 구글 계정에서 만든 노트북의 공유 링크를 제출한다 ──
const COLAB_RE = /^https:\/\/(colab\.research\.google\.com\/drive\/[\w-]{10,}|drive\.google\.com\/file\/d\/[\w-]{10,})[^\s<>"']{0,300}$/;
// 낸 링크가 정말 볼 수 있는 노트북인지: 로그인 없이 드라이브 보기 화면을 열어 본다(2026-11-30 사용자: 권한 안 연 링크는 제출 안 되게).
//   찾을 수 없음 → 404 · 권한 없음 → 로그인 화면으로 넘김(401·403 포함) · 노트북 아님(.ipynb 아닌 파일 — 실제로 CSV 를 낸 학생이 있었음)
//   구글이 답을 안 주면(시간 초과 등) 막지 않는다. 에뮬레이터 테스트는 DRIVE_VIEW_BASE 를 줄 때만 확인한다.
const driveId = url => (url.match(/\/(?:drive|file\/d)\/([\w-]{10,})/) || [])[1] || '';
async function checkColab(env, url) {
  const base = env.DRIVE_VIEW_BASE || (env.FIRESTORE_EMULATOR_HOST ? '' : 'https://drive.google.com');
  const id = driveId(url);
  if (!base || !id) return { ok: true };
  let res;
  try { res = await fetch(`${base}/file/d/${id}/view`, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'Mozilla/5.0 kakainfo', 'accept-language': 'en' } }); }
  catch { return { ok: true, unknown: true }; }
  const loc = res.headers.get('location') || '';
  if (res.status === 404) return { error: '링크의 파일을 찾을 수 없습니다. 링크를 다시 복사해 붙여 넣으세요.', notFound: true };
  if (res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400 && /accounts\.google\.com|ServiceLogin/.test(loc))) return { error: SHARE_MSG, noShare: true };
  if (res.status !== 200) return { ok: true, unknown: true };
  // 구글은 accept-language 를 무시하고 서버 위치 언어로 답한다(2026-12-02 Cloudflare 에서 "… - Google ドライブ" — 영어 제목만 보다 공개 링크를 다 막았음).
  //   그래서 파일 이름은 언어와 상관없는 og:title 에서, 공개 여부는 og:title 이나 "… - Google <아무 말>" 제목으로 본다.
  const html = (await res.text()).slice(0, 200000), title = ((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '').trim();
  const og = ((html.match(/<meta property="og:title" content="([^"]*)"/) || [])[1] || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
  if (/accounts\.google\.com\/(ServiceLogin|v3\/signin)/.test(html) && !og && !/\s-\sGoogle\s\S+$/.test(title)) return { error: SHARE_MSG, noShare: true };
  const name = og || title.replace(/\s*-\s*Google\s\S+$/, '').trim();
  if (name && /\.[a-z0-9]{1,5}$/i.test(name) && !/\.ipynb$/i.test(name)) return { error: `코랩 노트북(.ipynb)이 아닙니다 — 낸 파일: ${name}. 코랩에서 [공유]를 눌러 노트북 링크를 복사하세요.`, notNotebook: true, name };
  return { ok: true, name };
}
const SHARE_MSG = '선생님이 열 수 없는 링크입니다. 코랩 [공유] → 일반 액세스를 "링크가 있는 모든 사용자"로 바꾼 뒤 링크를 다시 복사해 내세요.';
async function actionColab(db, student, studentId, body, env = {}) {
  const { action, lessonId, blockId } = body;
  const t = await openTool(db, student, lessonId, blockId, 'colab');
  if (!t) return json(CLOSED);
  const workId = `${studentId}_${lessonId}_${blockId}`;
  const hist = async () => (await db.queryEq('work_history', { workId })).sort((a, b) => String(b.at).localeCompare(String(a.at))).map(x => ({ id: x.id, at: x.at, url: x.url }));
  if (action === 'colab-open') {
    const w = await db.get(`work/${workId}`);
    return json({ course: pickCourse(t.course), lesson: pickLesson({ ...t.lesson, no: t.no }), block: t.block,
      work: w ? { url: w.url, submittedAt: w.updatedAt } : null, history: w ? await hist() : [] });
  }
  const url = String(body.url || '').trim();
  if (!COLAB_RE.test(url)) return json({ error: '코랩 노트북 공유 링크가 아닙니다.', badUrl: true }, 400);
  const chk = await checkColab(env, url);
  if (chk.error) return json({ ...chk, badUrl: true }, 400);
  const at = new Date().toISOString(), w = await db.get(`work/${workId}`);
  await db.add('work_history', { workId, studentId, lessonId, blockId, tool: 'colab', url, at, reason: 'submit' });
  await db.set(`work/${workId}`, { studentId, schoolName: student.schoolName || '', grade: normGC(student.grade), class: normGC(student.class),
    number: Number(student.number) || 0, courseId: t.course.id, lessonId, blockId, tool: 'colab', url, ...(chk.name ? { name: chk.name } : {}), updatedAt: at, createdAt: w?.createdAt || at, saves: (Number(w?.saves) || 0) + 1,
    ...(t.block.data.assess ? submitted(w, dueFor(t.block.data.assess.due, student), at) : keepSub(w)) });
  return json({ submittedAt: at, history: await hist() });
}

// ── 학생 작업(앱 인벤터): MIT 앱 인벤터에서 내보낸 .aia 를 올려 실행해 보고 제출한다 ──
// 파일은 scratch_assets 에 {MD5}.aia 로(같은 파일은 한 번만), 앱 통계(화면·컴포넌트·센서·블록 수)는 실행기가 세어 보낸다.
const AIA_RE = /^[a-f0-9]{32}\.aia$/;
// 앱 인벤터 재방문 코드(구글 로그인 없이 code.appinventor.mit.edu 로 들어감): 영어 단어 네 개, 예) LOSS-EAT-NON-FOIL
const normAiCode = c => String(c || '').trim().toUpperCase().replace(/\s*-\s*/g, '-').replace(/\s+/g, '-');
const AICODE_RE = /^[A-Z]{1,6}(-[A-Z]{1,6}){3}$/;
function cleanStats(s) {
  const n = v => Math.max(0, Math.min(100000, Math.floor(Number(v) || 0)));
  const name = v => String(v || '').replace(/[^\w]/g, '').slice(0, 40);
  const types = {};
  for (const [k, v] of Object.entries(s?.types || {}).slice(0, 80)) if (name(k)) types[name(k)] = n(v);
  return { app: String(s?.app || '').slice(0, 80), screens: n(s?.screens), components: n(s?.components), blocks: n(s?.blocks),
    sensors: (Array.isArray(s?.sensors) ? s.sensors : []).map(name).filter(Boolean).slice(0, 30), types };
}
async function actionAia(db, student, studentId, body) {
  const { action, lessonId, blockId } = body;
  const t = await openTool(db, student, lessonId, blockId, 'appinventor');
  if (!t) return json(CLOSED);
  const workId = `${studentId}_${lessonId}_${blockId}`;
  const hist = async () => (await db.queryEq('work_history', { workId })).sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .map(x => ({ id: x.id, at: x.at, file: x.file, name: x.name, bytes: x.bytes, stats: x.stats }));
  if (action === 'aia-open') {
    const w = await db.get(`work/${workId}`);
    return json({ course: pickCourse(t.course), lesson: pickLesson({ ...t.lesson, no: t.no }), block: t.block,
      work: w ? { file: w.file, name: w.name, bytes: w.bytes, stats: w.stats, submittedAt: w.updatedAt } : null, history: w ? await hist() : [],
      aiCode: (await db.get(`ai2_codes/${studentId}`))?.code || '' });
  }
  if (action === 'aicode-set') { // 코드가 없거나 바뀐 학생이 직접 등록
    const code = normAiCode(body.code);
    if (!AICODE_RE.test(code)) return json({ error: '코드 모양이 다릅니다. 예) LOSS-EAT-NON-FOIL', badCode: true }, 400);
    await db.set(`ai2_codes/${studentId}`, { code, schoolName: student.schoolName || '', grade: normGC(student.grade), class: normGC(student.class),
      number: Number(student.number) || 0, by: 'student', updatedAt: new Date().toISOString() });
    return json({ aiCode: code });
  }
  if (action === 'aia-file') { // 내가 낸 파일만 다시 받는다
    const id = String(body.file || '');
    if (!AIA_RE.test(id) || !(await hist()).some(h => h.file === id)) return json({ error: '파일을 찾을 수 없습니다.' }, 404);
    const b64 = (await getAssets(db, [id]))[id];
    return b64 ? json({ b64 }) : json({ error: '파일을 찾을 수 없습니다.' }, 404);
  }
  // aia-submit: {file: MD5.aia, name, stats, b64?} — 서버에 없는 파일이면 {missing} → b64 를 붙여 다시
  const id = String(body.file || ''), name = String(body.name || 'app.aia').replace(/[\\/<>"]/g, '').slice(0, 120) || 'app.aia';
  if (!AIA_RE.test(id)) return json({ error: '.aia 파일이 올바르지 않습니다.' }, 400);
  let bytes = 0;
  if ((await missingAssets(db, [id])).length) {
    const b64 = String(body.b64 || '');
    if (!b64) return json({ missing: true });
    if (b64.length > Math.ceil(MAX_ASSET * 4 / 3) + 4 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return json({ error: '.aia 파일이 너무 큽니다(10MB까지).' }, 400);
    const buf = b64ToBytes(b64); bytes = buf.length;
    try { await putAsset(db, id, buf); } catch (e) { return json({ error: e.message }, 400); }
  } else bytes = Number((await db.get(`scratch_assets/${id}`))?.bytes) || 0;
  const stats = cleanStats(body.stats), at = new Date().toISOString(), w = await db.get(`work/${workId}`);
  await db.add('work_history', { workId, studentId, lessonId, blockId, tool: 'appinventor', file: id, name, bytes, stats, at, reason: 'submit' });
  await db.set(`work/${workId}`, { studentId, schoolName: student.schoolName || '', grade: normGC(student.grade), class: normGC(student.class),
    number: Number(student.number) || 0, courseId: t.course.id, lessonId, blockId, tool: 'appinventor', file: id, name, bytes, stats,
    updatedAt: at, createdAt: w?.createdAt || at, saves: (Number(w?.saves) || 0) + 1, ...(t.block.data.assess ? submitted(w, dueFor(t.block.data.assess.due, student), at) : keepSub(w)) });
  return json({ submittedAt: at, history: await hist() });
}

// ── 글쓰기(보고서·소감): 차시 카드 안에서 바로 쓴다. work.text, 이력은 5분에 한 번(work_history.text) ──
const MAX_TEXT = 30000, WRITE_SNAP_MS = 5 * 60 * 1000;
async function actionWrite(db, student, studentId, body) {
  const { lessonId, blockId } = body;
  const t = await openTool(db, student, lessonId, blockId, 'write');
  if (!t) return json(CLOSED);
  const text = String(body.text ?? '');
  if (text.length > MAX_TEXT) return json({ error: `글이 너무 깁니다(${MAX_TEXT}자까지).` }, 400);
  const workId = `${studentId}_${lessonId}_${blockId}`, at = new Date().toISOString(), w = await db.get(`work/${workId}`);
  if (w && w.text === text) return json({ updatedAt: w.updatedAt });
  await db.set(`work/${workId}`, { studentId, schoolName: student.schoolName || '', grade: normGC(student.grade), class: normGC(student.class),
    number: Number(student.number) || 0, courseId: t.course.id, lessonId, blockId, tool: 'write', text, chars: text.replace(/\s/g, '').length,
    updatedAt: at, createdAt: w?.createdAt || at, saves: (Number(w?.saves) || 0) + 1, ...keepSub(w) });
  const last = (await db.queryEq('work_history', { workId })).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  if (text.trim() && (!last || Date.now() - Date.parse(last.at) >= WRITE_SNAP_MS)) await db.add('work_history', { workId, studentId, lessonId, blockId, tool: 'write', text, at, reason: 'auto' });
  return json({ updatedAt: at });
}

// ── 학습지 칸: 답 쓰는 칸(answer — 글) · 체크리스트(check — 체크한 항목 id). 차시 문서에 있는 그 블록만 받는다. ──
const MAX_ANSWER = 3000;
async function actionSheet(db, student, studentId, body) {
  const { lessonId, blockId } = body;
  const o = await openLesson(db, student, lessonId);
  if (!o || !o.lesson.docId || !isSafeId(o.lesson.docId) || !isSafeId(blockId)) return json(CLOSED);
  const d = await db.get(`docs/${o.lesson.docId}`);
  const block = (d?.blocks || []).find(b => b.id === blockId && (b.type === 'answer' || b.type === 'check'));
  if (!block) return json(CLOSED);
  let rec;
  if (block.type === 'answer') {
    const text = String(body.value ?? '');
    if (text.length > MAX_ANSWER) return json({ error: `답이 너무 깁니다(${MAX_ANSWER}자까지).` }, 400);
    rec = { text, chars: text.replace(/\s/g, '').length };
  } else {
    const ids = new Set((block.data?.items || []).map(it => String(it.id)));
    if (!Array.isArray(body.value)) return json({ error: '체크 목록이 아닙니다.' }, 400);
    rec = { checked: [...new Set(body.value.map(String))].filter(x => ids.has(x)) };
  }
  const workId = `${studentId}_${lessonId}_${blockId}`, at = new Date().toISOString(), w = await db.get(`work/${workId}`);
  if (w && JSON.stringify(block.type === 'answer' ? w.text : w.checked || []) === JSON.stringify(block.type === 'answer' ? rec.text : rec.checked)) return json({ updatedAt: w.updatedAt || at });
  await db.set(`work/${workId}`, { studentId, schoolName: student.schoolName || '', grade: normGC(student.grade), class: normGC(student.class),
    number: Number(student.number) || 0, courseId: o.course.id, lessonId, blockId, tool: block.type, ...rec,
    updatedAt: at, createdAt: w?.createdAt || at, saves: (Number(w?.saves) || 0) + 1 });
  return json({ updatedAt: at });
}

// ── 수행평가 [제출](파이썬·스크래치·글쓰기): 지금 것을 저장 기록에 '제출'로 남기고 work 에 낸 시각·늦음. 다시 내면 다시 남긴다. ──
async function actionSubmit(db, student, studentId, body) {
  const { lessonId, blockId } = body;
  const t = await openTool(db, student, lessonId, blockId, SUBMIT_BTN);
  if (!t) return json(CLOSED);
  if (!t.block.data.assess) return json({ error: '수행평가 칸이 아닙니다.' }, 400);
  const tool = t.block.data.tool, workId = `${studentId}_${lessonId}_${blockId}`, w = await db.get(`work/${workId}`);
  const empty = !w || (tool === 'python' ? !String(w.code || '').trim() : tool === 'write' ? !String(w.text || '').trim() : !w.projectId);
  if (empty) return json({ error: '낼 것이 없습니다. 먼저 만들고 저장하세요.', empty: true }, 400);
  const at = new Date().toISOString(), due = dueFor(t.block.data.assess.due, student);
  const snap = tool === 'python' ? { code: w.code } : tool === 'write' ? { text: w.text } : { projectId: w.projectId, bytes: w.bytes || 0, blocks: w.blocks || 0, sprites: w.sprites || 0 };
  await db.add('work_history', { workId, studentId, lessonId, blockId, tool, ...snap, at, reason: 'submit' });
  // 제출본은 저장 기록에 남았으니 다음 자동 저장이 지우지 않게(스크래치)
  const next = { ...w, ...(tool === 'scratch' ? { projectInHistory: true } : {}), ...submitted(w, due, at), updatedAt: at };
  await db.set(`work/${workId}`, next);
  return json({ assess: assessOut(t.block, next, student), state: workState(next) });
}

// ── 확인 문제(연습): 한 문제씩 [확인] → 맞았는지·정답·해설. 몇 번이든 다시. 결과는 work(tool:'quiz', answers{문제: 답·맞음·시도}) ──
// 코드 문제: 테스트마다 입력을 넣어 서버(python-runner)에서 실행 → 출력 비교(끝 공백·줄바꿈 무시, 시험 exam.js 와 같음). 실행 서버가 바쁘면 기록하지 않고 다시 하라고.
const outNorm = s => String(s ?? '').replace(/\r\n/g, '\n').trimEnd();
async function runCases(env, code, cases) {
  const rs = await Promise.all(cases.map(async c => { const r = await runPython(env, code, String(c.input || ''), { timeoutMs: 15000 }); return { ok: outNorm(r.stdout) === outNorm(c.expected), got: (r.stdout || r.stderr || '').slice(0, 500), timedOut: r.timedOut }; }));
  const i = rs.findIndex(r => !r.ok);
  return { passed: rs.filter(r => r.ok).length, fail: i < 0 ? null : { input: String(cases[i].input || ''), expected: String(cases[i].expected || ''), got: rs[i].got, timedOut: !!rs[i].timedOut } };
}
async function actionQuiz(db, student, studentId, body, env = {}) {
  const { lessonId, blockId } = body;
  const t = await openTool(db, student, lessonId, blockId, 'quiz');
  if (!t) return json(CLOSED);
  const qs = t.block.data.questions || [], qid = String(body.qid || ''), q = qs.find(x => x.id === qid);
  if (!q) return json({ error: '문제를 찾을 수 없습니다.' }, 404);
  const value = q.type === 'mc' ? Number(body.value) : String(body.value ?? '').slice(0, q.type === 'code' ? 20000 : 200);
  if (q.type === 'mc' ? !Number.isInteger(value) || value < 0 || value >= (q.options || []).length : !String(value).trim()) return json({ error: '답을 고르거나 쓰세요.' }, 400);
  let run = null;
  if (q.type === 'code') {
    const cases = (q.cases || []).slice(0, 10);
    if (!cases.length) return json({ error: '이 문제에는 테스트가 없습니다. 선생님께 알려 주세요.' }, 400);
    try { run = await runCases(env, value, cases); run.total = cases.length; } catch (e) { return json({ error: '실행 서버가 잠시 바쁩니다. 조금 뒤 다시 확인해 주세요.', busy: true }, 503); }
  }
  const correct = q.type === 'code' ? run.passed === run.total : q.type === 'mc' ? value === Number(q.answer) : String(q.answer || '').split('|').map(qzNorm).filter(Boolean).includes(qzNorm(value));
  const workId = `${studentId}_${lessonId}_${blockId}`, w = await db.get(`work/${workId}`), at = new Date().toISOString();
  const answers = { ...(w?.answers || {}) }, before = answers[qid];
  answers[qid] = { value, correct, tries: (Number(before?.tries) || 0) + 1, at, ...(run ? { passed: run.passed, total: run.total } : {}), ...(before?.firstCorrect !== undefined ? { firstCorrect: before.firstCorrect } : { firstCorrect: correct }) };
  for (const k of Object.keys(answers)) if (!qs.some(x => x.id === k)) delete answers[k]; // 지운 문제
  const right = qs.filter(x => answers[x.id]?.correct).length;
  await db.set(`work/${workId}`, { studentId, schoolName: student.schoolName || '', grade: normGC(student.grade), class: normGC(student.class),
    number: Number(student.number) || 0, courseId: t.course.id, lessonId, blockId, tool: 'quiz', answers, right, total: qs.length,
    done: Object.keys(answers).length, updatedAt: at, createdAt: w?.createdAt || at, saves: (Number(w?.saves) || 0) + 1 });
  const tr = Object.fromEntries(Object.entries(t.block.tr || {}));
  return json({ correct, tries: answers[qid].tries, right, total: qs.length, ...(run ? { passed: run.passed, cases: run.total, fail: run.fail } : {}), state: workState({ tool: 'quiz', right, total: qs.length }), ...quizShow(t.block, tr, ['zh', 'ru', 'en'].includes(body.lang) ? body.lang : 'ko', qid) });
}

// ── 도움 요청: 학생이 차시 화면에서 [도움 요청] → 선생님 현황판(live.html)에 손 표시, 선생님이 누르면 해결(open:false) ──
const helpOut = h => h ? { open: !!h.open, at: h.at || '', resolvedAt: h.resolvedAt || '' } : null;
async function actionHelp(db, student, studentId, body) {
  const { lessonId } = body, op = String(body.op || 'state');
  const o = await openLesson(db, student, lessonId);
  if (!o) return json(CLOSED);
  const path = `help_requests/${studentId}_${lessonId}`, h = await db.get(path);
  if (op === 'state') return json({ help: helpOut(h) });
  if (op !== 'ask' && op !== 'cancel') return json({ error: '알 수 없는 요청입니다.' }, 400);
  const now = new Date().toISOString();
  if (op === 'cancel' && !h?.open) return json({ help: helpOut(h) });
  if (op === 'ask' && h?.open) return json({ help: helpOut(h) }); // 이미 요청 중이면 처음 시각 그대로(순서 유지)
  const next = { studentId, name: student.name || '', schoolName: student.schoolName || '', grade: normGC(student.grade), class: normGC(student.class),
    number: Number(student.number) || 0, courseId: o.course.id, lessonId, open: op === 'ask', at: op === 'ask' ? now : (h?.at || now),
    resolvedAt: op === 'cancel' ? now : '', resolvedBy: op === 'cancel' ? 'student' : '', asks: (Number(h?.asks) || 0) + (op === 'ask' ? 1 : 0) };
  await db.set(path, next);
  return json({ help: helpOut(next) });
}

async function handle(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (request.method !== 'POST') return json({ error: 'Method Not Allowed' }, 405);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'invalid JSON body' }, 400); }
  const { action, idToken, studentDocId, lessonId } = body || {};
  if (!idToken || !isSafeId(studentDocId)) return json({ error: '요청 정보가 부족합니다.' }, 400);
  if (!['today', 'doc', 'work-open', 'work-save', 'work-version', 'scratch-open', 'scratch-load', 'scratch-save', 'scratch-asset', 'colab-open', 'colab-submit', 'aia-open', 'aia-submit', 'aia-file', 'aicode-set', 'quiz-check', 'help', 'write-save', 'sheet-save', 'submit'].includes(action)) return json({ error: '알 수 없는 요청입니다.' }, 400);
  try { await verifyStudent(idToken, studentDocId, env); } catch (e) { return json({ error: e.message, relogin: true }, 403); }
  try {
    const db = await dbFor(env, 'lesson');
    if (!db) return json(SETUP_ERROR, 200);
    const student = await db.get(`students/${studentDocId}`);
    if (!student) return json({ error: '학생 정보를 찾을 수 없습니다.' }, 404);
    if (action === 'today') return await actionToday(db, student, studentDocId);
    if (action === 'doc') return await actionDoc(db, student, lessonId, studentDocId);
    if (action.startsWith('scratch-')) return await actionScratch(db, student, studentDocId, body);
    if (action === 'help') return await actionHelp(db, student, studentDocId, body);
    if (action === 'write-save') return await actionWrite(db, student, studentDocId, body);
    if (action === 'sheet-save') return await actionSheet(db, student, studentDocId, body);
    if (action === 'submit') return await actionSubmit(db, student, studentDocId, body);
    if (action === 'quiz-check') return await actionQuiz(db, student, studentDocId, body, env);
    if (action.startsWith('colab-')) return await actionColab(db, student, studentDocId, body, env);
    if (action.startsWith('aia-') || action === 'aicode-set') return await actionAia(db, student, studentDocId, body);
    return await actionWork(db, student, studentDocId, body);
  } catch (e) {
    console.error('lesson:', action, e);
    return json({ error: '수업 서버 오류가 발생했습니다.', detail: String(e.message || e).slice(0, 300) }, 200);
  }
}

export async function onRequest({ request, env }) {
  try { return withCors(await handle(request, env), request); }
  catch (e) { console.error('lesson uncaught:', e); return withCors(json({ error: '수업 서버 오류가 발생했습니다.' }, 200), request); }
}
