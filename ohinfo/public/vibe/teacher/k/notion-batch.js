// 노션에서 모두 가져오기 (PLATFORM-DESIGN §8.18) — 과목 > 수업.
// 옛 tools/kaka-migrate/migrate.mjs(지움, git 기록)가 만든 차시(notion: {slug, pageId, tools})의 본문을
// 편집기 [노션에서 가져오기]와 같은 note.kakainfo.com/api/import 로 읽어 문서로 저장하고,
// 편집기 [세 언어 번역]과 같은 /api/translate 로 번역 초안·이름 번역을 채운다.
// 다시 눌러도 안전: 문서 ID = 차시 ID(setDoc), 본문이 있는 차시(docId)는 건너뛴다.
import { db, doc, setDoc, updateDoc, serverTimestamp, translateName } from './k.js?v=1203';
import { fsEncode, textsOf, withTexts, needsTr, srcKey } from 'https://kakainfo.com/kaka/render.js?v=1210';
import { trackedIds } from 'https://kakainfo.com/kaka/progress.js?v=1129';
import { auth } from '../firebase-config.js';
import { toolize } from './notion-tools.js?v=1131';

const NOTE_API = 'https://note.kakainfo.com/api/import';
const TR = [['zh', 'zh-cn'], ['ru', 'ru'], ['en', 'en']];
const bid = () => Math.random().toString(36).slice(2, 12);

export const pendingNotion = lessons => lessons.filter(l => l.notion?.pageId && !l.docId);

export async function readNotion(page, step) {
  const idToken = await auth.currentUser.getIdToken();
  let d, partial;
  for (let k = 0; k < 60; k++) { // 큰 페이지는 나눠 읽는다(요청 하나에 노션 호출 한도). 한꺼번에 옮길 때는 편집기(15번)보다 넉넉히
    d = await fetch(NOTE_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken, page, partial }) }).then(x => x.json());
    if (!d.incomplete) break;
    partial = d.partial; step(`노션에서 읽는 중 (묶음 ${d.done}개)`);
  }
  if (d.error || d.incomplete || !d.blocks) throw new Error(d.error || '페이지가 너무 큽니다');
  return d;
}

// Editor.js가 저장할 때처럼 블록마다 ID(번역·진행 표시가 이 ID로 붙는다). 접기·2단 안쪽도.
export function withIds(blocks) {
  return blocks.map(b => {
    const d = b.data || {};
    const data = b.type === 'toggle' ? { ...d, blocks: withIds(d.blocks || []) } : b.type === 'columns' ? { ...d, cols: (d.cols || []).map(withIds) } : d;
    return { id: b.id || bid(), type: b.type, data };
  });
}

// 세 언어 번역 초안: 블록 글을 100개씩 나눠 보낸다(구글 번역 한 번에 128개까지)
export async function translateBlocks(blocks) {
  const todo = blocks.filter(needsTr), tr = {}, failed = [];
  const texts = todo.flatMap(textsOf);
  await Promise.all(TR.map(async ([lang, code]) => {
    try {
      const out = [];
      for (let i = 0; i < texts.length; i += 100) {
        const res = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: texts.slice(i, i + 100), targetLang: code, sourceLang: 'ko', format: 'html' }) });
        const d = await res.json();
        if (!d.translations) throw new Error(d.error || res.status);
        out.push(...d.translations.map(t => t.text));
      }
      tr[lang] = {};
      for (const b of todo) tr[lang][b.id] = fsEncode({ src: srcKey(b), data: withTexts(b, out.splice(0, textsOf(b).length)) });
    } catch { failed.push(lang); }
  }));
  return { tr, failed };
}

// 차시 하나: 노션 본문 + (계획에 있으면) 게시판·AI 실험실 도구 블록 → docs/{차시ID}
async function importLesson(course, l, step) {
  step('노션에서 읽는 중');
  const d = await readNotion(l.notion.pageId, step);
  // 옛 도구 링크(앱인벤터 테스트 화면·코랩·스크래치·옛 설문 주소)는 kaká 도구 블록으로(notion-tools.js)
  const blocks = withIds(toolize([...d.blocks, ...(l.notion.tools || []).map(t => ({ type: 'tool', data: { desc: '', ...t } }))]).blocks);
  step('세 언어로 번역하는 중');
  const { tr, failed } = await translateBlocks(blocks);
  await setDoc(doc(db, 'docs', l.id), { kind: 'lesson', courseId: course.id, lessonId: l.id, blocks: fsEncode(blocks), tr, rev: 'nb' + Date.now().toString(36), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  const patch = { docId: l.id, tools: trackedIds(blocks), updatedAt: serverTimestamp() };
  if (!l.i18n?.en) patch.i18n = await translateName(l.name);
  await updateDoc(doc(db, 'course_lessons', l.id), patch);
  Object.assign(l, patch, { docId: l.id });
  // note.kakainfo.com/{주소} → 이 차시(ohnotion [[slug]].js, appSettings/ohnotion_site.kaka)
  if (l.notion.slug) await setDoc(doc(db, 'appSettings', 'ohnotion_site'), { kaka: { [l.notion.slug]: l.id } }, { merge: true });
  return { n: blocks.length, failed, skipped: d.skipped || {} };
}

// 과목·단원 이름 번역(없는 것만) → 차시 차례로. onStep(차시, 글)로 진행을 알린다.
export async function importAll(course, lessons, onStep) {
  const units = await Promise.all((course.units || []).map(async u => (u.i18n?.en ? u : { ...u, i18n: await translateName(u.name) })));
  const cPatch = {};
  if (units.some((u, i) => u !== course.units[i])) cPatch.units = units;
  if (!course.i18n?.en) cPatch.i18n = await translateName(course.name);
  if (Object.keys(cPatch).length) { await updateDoc(doc(db, 'courses', course.id), { ...cPatch, updatedAt: serverTimestamp() }); Object.assign(course, cPatch); }
  const done = [], errors = [];
  for (const l of pendingNotion(lessons)) {
    try { done.push({ l, ...(await importLesson(course, l, t => onStep(l, t))) }); }
    catch (e) { errors.push({ l, msg: e.message }); }
  }
  return { done, errors };
}
