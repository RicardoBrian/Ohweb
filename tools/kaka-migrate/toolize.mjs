// 노션에서 옮긴 차시를 kaká 수업 도구 적용 버전으로 (PLATFORM-DESIGN §8.18, 2026-11-29 사용자 "수업 도구 적용 버전으로").
//   node tools/kaka-migrate/toolize.mjs            무엇이 바뀌는지만 보여 줌
//   node tools/kaka-migrate/toolize.mjs --apply    백업(~/code/Ohweb-backups) 뒤 운영 DB에 씀
// 하는 일
//   1) 본문: 옛 도구 링크 → 도구 블록(notion-tools.js 규칙) + 차시마다 손본 것(아래 EDITS: 제출 안내·끝에 붙어 있던 도구 자리 옮기기 등).
//      바뀐 블록만 세 언어 번역 초안(/api/translate)을 다시 단다.
//   2) 노션 하위 페이지 링크(학습지 묶음 등) → 같은 단원에 차시로 만들고(본문은 선생님 화면이 노션에서 가져옴), 링크는 그 차시(#lesson=)로.
//   학생 제출 옮기기(설문지 → 도구)는 따로: toolize-work.mjs
import { homedir } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDoc, listAll, commitUpdates, commitRaw, toValue, DOCS_ROOT } from '../exam-grading/firestore.mjs';
import { fsDecode, fsEncode, textsOf, withTexts, needsTr, srcKey } from '../../ohinfo/public/kaka/render.js';
import { toolize, toolData } from '../../ohweb/public/k/notion-tools.js';

const APPLY = process.argv.includes('--apply');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bid = () => Math.random().toString(36).slice(2, 12);
const P = text => ({ type: 'paragraph', data: { text } });
const H = (text, level = 1) => ({ type: 'header', data: { text, level } });
const T = (tool, title, desc = '') => ({ type: 'tool', data: toolData(tool, title, desc) });

// ── 차시마다 손본 것. ops: 블록 ID → null(지움) | [새 블록…](바꿈) | fn(블록)→블록. move: 끝에 있던 도구(제목) → 이 블록 자리로 ──
const EDITS = {
  // O/X 퀴즈 앱 수행평가: 설문지 제출 → 앱 인벤터 실행기에서 제출
  'nt-3f105bf8c76d8142b3dcfb6852df89fe': { ops: {
    uys22l3591: [P('앱인벤터에서 내보낸 .aia 파일을 아래 실행기에 올려 실행해 보고 [제출]을 누른다. 다시 내면 마지막 파일이 제출된다.'), T('appinventor', 'O/X 퀴즈 앱 제출')],
    rh1j9db2ae: null } },
  // 폭탄 돌리기 앱 수행평가: 테스트 화면 → 실행기(여기서 제출), 설문지 제출 칸 지움
  'nt-40705bf8c76d81d080e9e22902c81e4e': { ops: {
    fm8m2m8w4l: b => ({ ...b, data: { ...b.data, text: '앱인벤터에서 Projects → Export selected project (.aia) to my computer 로 파일을 받고, 아래 실행기에 올려 확인한다.' } }),
    '89jx4xyiak': [T('appinventor', '폭탄 돌리기 앱 실행·제출')],
    k2ceshvcjc: null,
    '1ej0yjn9t3': [P('위 「테스트하기」의 실행기에 마지막으로 내보낸 .aia 파일을 올리고 [제출]을 누른다. 다시 내면 마지막 파일이 제출된다.')],
    '2yr6rckdah': null } },
  // 폭탄 돌리기 앱 만들기 · 내 앱 만들기: 테스트 화면 → 실행기
  'nt-40005bf8c76d81f69f0fe1746e0986dc': { ops: {
    yh648ziu8g: [P('앱인벤터에서 Projects → Export selected project (.aia) to my computer 로 파일을 받고, 아래 실행기에 올리면 바로 실행된다.')],
    '27u82rb6sb': [T('appinventor', '폭탄 돌리기 앱 실행해 보기')] } },
  'nt-41605bf8c76d81d1a4c0c5927b1f6c31': { ops: {
    kcoc0u78lr: [P('앱인벤터에서 Projects → Export selected project (.aia) to my computer 로 파일을 받고, 아래 실행기에 올리면 바로 실행된다. 다 만들면 [제출]을 누른다.')],
    mipdnlfkyr: [T('appinventor', '내 앱 실행·제출')] } },
  // 도형펜슬·반짝반짝 빗자루: 스크래치 사이트 로그인(반별 계정) → 사이트 안 스크래치
  'nt-40505bf8c76d81aca2c3c805e532070c': { ops: {
    '4adzm20vos': [H('스크래치에서 만들기')], ytvqbqbjq6: [T('scratch', '도형펜슬')], '5lfc1k3vjx': null, '4ws9zgsb0s': null, fv6594zgje: null } },
  'nt-40805bf8c76d811b88aff8a4d7637f88': { ops: {
    wv88m21xwk: [H('스크래치에서 만들기')], idck0p15oh: [T('scratch', '반짝반짝 빗자루')], dghhbu6m3y: null, yfz9ttu6xo: null, j0lidg6tlr: null } },
  // 도형펜슬 수행평가: 스크래치 사이트 + .sb3 설문지 제출 → 사이트 안 스크래치(마지막 저장본을 채점)
  'nt-40c05bf8c76d811796e1cc54bc07332b': { ops: {
    tnghll0gzf: b => ({ ...b, data: { ...b.data, items: b.data.items.map(i => /로그인 없이/.test(i.content) ? { ...i, content: '아래 「시작하기」의 스크래치 칸에서 작성' } : i) } }),
    '2zl861o6ra': [T('scratch', '도형펜슬 수행평가', '여기서 만들면 저절로 저장된다. 선생님은 마지막 저장본을 채점한다.')],
    yxvfd9vf3p: null,
    ynjjeldz6p: [H('제출하기')],
    hnf7g3k61o: [P('위 스크래치 칸에서 만든 작품은 저절로 저장된다. 다 만들면 오른쪽 위 [저장](Ctrl+S)을 한 번 더 누른다. 파일을 따로 내려받아 낼 필요가 없다.')],
    c8s2kyitet: null, w870vzud2q: null, '8egpcgxkn6': null, c98i5z9vsg: null, h4d7mljnk1: null, '4j74qv3ulo': null,
    kiv8r9w7bk: b => ({ ...b, data: { ...b.data, text: '제출 전 확인: 깃발을 눌러 「테스트하기」의 네 가지가 모두 되는가, [저장]을 눌러 저장 기록에 남았는가' } }) } },
  // 파이썬 학습지: 코랩 열기 → 코랩 도구
  'nt-3f905bf8c76d811c8b33e0d880214bf3': { ops: {} },
  // 나만의 인공지능 모델 수행평가: 코랩 열기 → 코랩 도구(공유 링크 제출), 보고서(설문지)는 그대로
  'nt-42305bf8c76d81b49be9ec8db629464a': { ops: {
    kl67xf6ewu: [T('colab', 'my_model.ipynb', '[새 노트북 열기]로 내 구글 드라이브에 새 노트북을 만들고 이름을 my_model.ipynb로 바꾼다. 4번까지 마친 뒤 공유 링크를 여기에 붙여 넣어 제출한다.')],
    jx5o6jqmcc: b => ({ ...b, data: { ...b.data, items: b.data.items.map(i => /보고서 16번/.test(i.content) ? { ...i, content: '[링크 복사]를 누른다. 이 링크를 2번의 코랩 칸에 붙여 넣어 제출하고, 보고서 16번에도 쓴다' } : i) } }) } },
  // ③·④ 출석 대체 과제: 노트북 링크 두 개 → 코랩 도구 두 개
  'nt-41d05bf8c76d812b9d16e54f93fc3962': { ops: {
    '48j6b3t7zy': [P('Colab 오른쪽 위 [공유]에서 링크가 있는 모든 사용자 - 뷰어로 설정하고, 링크를 아래 칸에 하나씩 제출한다.'),
      T('colab', 'linear_penguin.ipynb', '③ 선형 회귀 1~6단계 코드와 실행 결과'), T('colab', 'logistic_titanic.ipynb', '④ 로지스틱 회귀 1~6단계 코드와 실행 결과')] } },
  // 손글씨 숫자: kakainfo.com 들어가서 AI 실험실 → 이 차시의 AI 실험실 도구(끝에 있던 것)
  'nt-40105bf8c76d817aa8cafe27b1ca7e6e': { ops: {
    '7xzvu3y2jf': [H('💻 실습은 아래 AI 실험실에서 해요')], b33j5huf6h: null }, move: { h0ewomq7lf: 'ailab' } },
  // 표정 분류: AI 실험실 열기 → 도구(끝에 있던 것)
  'nt-41405bf8c76d81d791aef041cf178925': { move: { d8znlugc3v: 'ailab' } },
  // 인공지능 프로그램 만들기 수행평가 안내: 관산중 1학년 AI 실험실 수행평가(노션에서 인공지능 일반 아래 있었음) → 정보 과목으로(RELOCATE), AI 실험실 열기 → 반별 AI 실험실 도구
  'nt-41605bf8c76d816685d1d3cf7a6d3cf0': { ops: { jcabcbay0t: () => labTool('실생활 문제를 해결하는 AI 모델, 프로그램', 'BWlWY7L3740zvSTOFYHB') } },
  // AI 윤리 쟁점 사례 찾기: 바로 아래 게시판 도구가 있으니 정보게시판 열기 링크는 뺌
  'nt-41d05bf8c76d81acbdb2d6dc558a614c': { ops: { '192pocmcpf': null } },
  // 인공지능 윤리 문제 유형 연습 해설: 옛 정보 게시판 링크 → 게시판 도구(끝에 있던 것)
  'nt-42305bf8c76d81e28f7cd79d051d164e': { move: { l0lyjg5d6t: 'board' } },
};

// 차시를 다른 과목·단원으로(노션 분류가 잘못된 것). after: 이 차시 바로 뒤
const RELOCATE = { 'nt-41605bf8c76d816685d1d3cf7a6d3cf0': { courseId: 'BWlWY7L3740zvSTOFYHB', unitId: 'u-vision', after: 'nt-41405bf8c76d8128a925fef67a783b08' } };

// AI 실험실 도구: 과목 반마다 같은 이름의 수업(켜진 것 → 최근 것) — migrate.mjs toolBlock 과 같음
const labsAll = await listAll('ai_assignments'), coursesById = {};
const nv = v => String(v ?? '').replace(/[^0-9]/g, '');
function labTool(title, courseId) {
  const c = coursesById[courseId], labs = {};
  for (const cls of (c.classes || []).map(nv)) {
    const x = labsAll.filter(a => a.title === title && a.schoolName === c.schoolName && (!a.grade || nv(a.grade) === nv(c.grade)) && (!a.class || nv(a.class) === cls))
      .sort((a, b) => (b.status === 'ON') - (a.status === 'ON') || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
    if (x) labs[cls] = { id: x.id, title: x.title };
  }
  if (!Object.keys(labs).length) throw new Error('AI 실험실 수업 없음: ' + title);
  return { id: bid(), type: 'tool', data: { ...toolData('ailab', title), labs } };
}

// ── 노션 하위 페이지 → 차시 ──
const hex = u => (String(u).match(/([0-9a-f]{32})(?:[?#"]|$)/i) || [])[1]?.toLowerCase();
const SKIP_CHILD = /English|Shape Pencil|Sparkly Broom|Performance Assessment/; // 영어판(같은 내용 — kaká는 번역으로)
const LINK_RE = /<a [^>]*href="(https?:\/\/(?:www\.)?(?:notion\.so|app\.notion\.com)\/[^"]+)"[^>]*>(.*?)<\/a>/g;

const strip = s => String(s).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim();
async function translate(texts, code) {
  const out = [];
  for (let i = 0; i < texts.length; i += 100) {
    const r = await fetch('https://admin.kakainfo.com/api/translate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texts: texts.slice(i, i + 100), targetLang: code, sourceLang: 'ko', format: 'html' }) });
    const d = await r.json(); if (!d.translations) throw new Error('번역 실패 ' + (d.error || r.status));
    out.push(...d.translations.map(t => t.text));
  }
  return out;
}
const TR = [['zh', 'zh-cn'], ['ru', 'ru'], ['en', 'en']];

const lessons = await listAll('course_lessons');
for (const c of await listAll('courses')) coursesById[c.id] = c;
const byId = Object.fromEntries(lessons.map(l => [l.id, l]));
const nt = lessons.filter(l => l.notion?.pageId && l.docId);
const known = new Map(lessons.filter(l => l.notion?.pageId).map(l => [l.notion.pageId.replace(/-/g, ''), l.id]));
const backup = { at: new Date().toISOString(), docs: {}, lessons: {} };
const writesDocs = [], newLessons = [], log = [];

// 하위 페이지 차시 먼저 정한다(링크를 바꾸려면 ID가 있어야)
for (const l of nt) {
  const d = await getDoc('docs/' + l.docId);
  backup.docs[l.docId] = d; backup.lessons[l.id] = l;
  const blocks = fsDecode(d.blocks || []);
  for (const b of blocks) {
    if (b.type !== 'paragraph' && b.type !== 'list') continue;
    for (const m of JSON.stringify(b.data).replace(/\\"/g, '"').matchAll(LINK_RE)) {
      const id = hex(m[1]), name = strip(m[2]);
      if (!id || SKIP_CHILD.test(name) || known.has(id)) continue;
      const nl = { id: `nt-${id}`, courseId: l.courseId, unitId: l.unitId, name, i18n: {}, docId: null, openTo: l.openTo || [], standards: [], notion: { slug: '', pageId: id, tools: [] }, parent: l.id };
      known.set(id, nl.id); newLessons.push(nl);
    }
  }
}
const linkFix = html => String(html).replace(LINK_RE, (all, url, inner) => { const id = hex(url), to = id && known.get(id); return to && !SKIP_CHILD.test(strip(inner)) ? `<a href="#lesson=${to}">${inner}</a>` : all; });
const fixLinks = v => typeof v === 'string' ? linkFix(v) : Array.isArray(v) ? v.map(fixLinks) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fixLinks(x)])) : v;

for (const l of nt) {
  const d = backup.docs[l.docId], before = fsDecode(d.blocks || []), e = EDITS[l.id] || {};
  let blocks = before.map(b => ({ ...b }));
  const ref = k => /^\d+$/.test(k) ? before[+k]?.id : k; // 숫자는 원래 순서(번호)
  // 이미 고친 차시(고칠 블록이 없음)는 건너뜀 — 다시 돌려도 안전
  const refs = [...Object.keys(e.move || {}), ...Object.keys(e.ops || {})].map(ref);
  const did = refs.length && !refs.every(id => id && before.some(b => b.id === id)); // 손본 것은 했음 → 공통 규칙(도구 링크)만
  // 끝에 있던 도구를 안내 자리로
  if (!did) for (const [k, tool] of Object.entries(e.move || {})) {
    const at = ref(k), t = blocks.findLast(b => b.type === 'tool' && b.data?.tool === tool);
    if (!t || !blocks.some(b => b.id === at)) throw new Error(`${l.name}: move ${k} 못 찾음`);
    blocks = blocks.filter(b => b !== t).flatMap(b => b.id === at ? [t] : [b]);
  }
  if (!did) for (const [k, op] of Object.entries(e.ops || {})) {
    const at = ref(k);
    if (!blocks.some(b => b.id === at)) throw new Error(`${l.name}: ${k} 못 찾음`);
    blocks = blocks.flatMap(b => b.id !== at ? [b] : op === null ? [] : typeof op === 'function' ? [op(b)] : op.map(x => ({ id: bid(), ...x })));
  }
  const r = toolize(blocks);
  blocks = fixLinks(r.blocks).map(b => b.id ? b : { id: bid(), ...b });
  // 바뀐 블록
  const old = new Map(before.map(b => [b.id, JSON.stringify(b)]));
  const changed = blocks.filter(b => old.get(b.id) !== JSON.stringify(b));
  const removed = before.filter(b => !blocks.some(x => x.id === b.id));
  if (!changed.length && !removed.length) continue;
  const tr = d.tr || {}, todo = changed.filter(needsTr);
  if (APPLY && todo.length) {
    const texts = todo.flatMap(textsOf);
    for (const [lang, code] of TR) {
      const out = await translate(texts, code);
      tr[lang] ||= {};
      for (const b of todo) tr[lang][b.id] = fsEncode({ src: srcKey(b), data: withTexts(b, out.splice(0, textsOf(b).length)) });
    }
  }
  for (const b of removed) for (const lang of Object.keys(tr)) delete tr[lang]?.[b.id];
  writesDocs.push({ path: 'docs/' + l.docId, data: { blocks: fsEncode(blocks), tr, updatedAt: new Date().toISOString() } });
  const desc = b => b.type === 'tool' ? `도구 ${b.data.tool}「${b.data.title}」` : `${b.type} ${strip(b.data.text || JSON.stringify(b.data)).slice(0, 40)}`;
  log.push(`= ${l.name} (${before.length}→${blocks.length}블록)` + (r.changes.length ? ` · 링크→도구 ${r.changes.join(',')}` : ''),
    ...changed.map(b => `   ~ ${old.has(b.id) ? '고침' : '새로'} ${desc(b)}`), ...removed.map(b => `   - 지움 ${desc(b)}`));
}

// 과목 옮기기: 원래 단원은 순서를 당기고, 새 단원은 after 뒤에 끼움(공개 반 = 새 과목의 모든 반)
const orderWrites = [], moveWrites = [];
for (const [id, to] of Object.entries(RELOCATE)) {
  const l = byId[id];
  if (!l || l.courseId === to.courseId) continue;
  const c = coursesById[to.courseId];
  const all = [...lessons, ...newLessons];
  const old = all.filter(x => x.courseId === l.courseId && x.unitId === l.unitId && x.id !== id).sort((a, b) => a.order - b.order);
  old.forEach((x, i) => { if (x.order !== i + 1) { if (x.parent !== undefined) x.order = i + 1; else orderWrites.push({ path: 'course_lessons/' + x.id, data: { order: i + 1 } }); } });
  const tgt = all.filter(x => x.courseId === to.courseId && x.unitId === to.unitId).sort((a, b) => a.order - b.order);
  const k = tgt.findIndex(x => x.id === to.after); if (k < 0) throw new Error('after 없음 ' + to.after);
  const seq = [...tgt.slice(0, k + 1), l, ...tgt.slice(k + 1)];
  seq.forEach((x, i) => { if (x === l) return; if (x.order !== i + 1) orderWrites.push({ path: 'course_lessons/' + x.id, data: { order: i + 1 } }); });
  moveWrites.push({ path: 'course_lessons/' + id, data: { courseId: to.courseId, unitId: to.unitId, order: seq.indexOf(l) + 1, openTo: (c.classes || []).map(String) } },
    { path: 'docs/' + l.docId, data: { courseId: to.courseId } });
  log.push('', `차시 옮김: ${l.name} — ${l.courseId}/${l.unitId} → ${c.name}/${to.unitId} #${seq.indexOf(l) + 1}, 공개 ${(c.classes || []).join('·')}반`);
}

// 새 차시 순서: 부모 바로 뒤에 차례로, 같은 단원의 뒤 차시는 밀림
for (const unitKey of new Set(newLessons.map(n => n.courseId + '|' + n.unitId))) {
  const [cid, uid] = unitKey.split('|');
  const cur = lessons.filter(l => l.courseId === cid && l.unitId === uid).sort((a, b) => a.order - b.order);
  const seq = cur.flatMap(l => [l, ...newLessons.filter(n => n.parent === l.id)]);
  seq.forEach((l, i) => { if (l.parent) l.order = i + 1; else if (l.order !== i + 1) orderWrites.push({ path: 'course_lessons/' + l.id, data: { order: i + 1 } }); });
}
log.push('', `새 차시 ${newLessons.length}개(본문은 선생님 화면 오늘/과목에서 노션에서 가져옴):`, ...newLessons.map(n => `  + ${byId[n.parent].name} 뒤 #${n.order} ${n.name} (${n.id})`), `순서 바뀌는 차시 ${orderWrites.length}개: ${orderWrites.map(w => (byId[w.path.split('/')[1]]?.name || w.path) + '→' + w.data.order).join(', ')}`);
console.log(log.join('\n'));
if (!APPLY) { console.log(`\n바꾸지 않았습니다(본문 ${writesDocs.length}개). 실제로 하려면 --apply`); process.exit(0); }

const dir = path.join(homedir(), 'code/Ohweb-backups'); mkdirSync(dir, { recursive: true });
const file = path.join(dir, `notion-toolize-${backup.at.slice(0, 10)}-${Date.now()}.json`);
writeFileSync(file, JSON.stringify(backup)); console.log('\n백업:', file);
await commitUpdates(writesDocs);
await commitRaw(newLessons.map(({ parent, ...n }) => ({ update: { name: `${DOCS_ROOT}/course_lessons/${n.id}`, fields: Object.fromEntries(Object.entries(n).filter(([k]) => k !== 'id').map(([k, v]) => [k, toValue(v)])) }, currentDocument: { exists: false } })));
await commitUpdates(orderWrites);
await commitUpdates(moveWrites);
console.log(`썼습니다: 본문 ${writesDocs.length}개, 새 차시 ${newLessons.length}개, 순서 ${orderWrites.length}개, 과목 옮김 ${moveWrites.length / 2}개`);
