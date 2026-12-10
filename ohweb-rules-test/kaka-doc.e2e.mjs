// 차시 문서 편집기(ohweb/public/k/lesson.html, present.html) e2e — Firebase 만 에뮬레이터, 편집기는 실제 CDN 파일.
// 글 쓰기 → 자동 저장 → 우리 블록 넣기 → 번역 초안 → 번역 고치기 → 원문 바뀜 표시 → 미리 보기 → 발표(장 나눔·타이머·언어)
import { toKaka } from '../ohnotion/lib/to-kaka.js';
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, collection } from 'firebase/firestore';

const ADMIN_ROOT = new URL('../ohweb/public', import.meta.url).pathname;
const KAKA = new URL('../ohinfo/public/kaka', import.meta.url).pathname;
const FB = new URL('./.fbcdn', import.meta.url).pathname;
const ADMIN_EMAIL = 'qjatjr7575@gmail.com';
const SHOT = process.env.SHOT_DIR;
const rules = readFileSync(new URL('../ohweb-firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'ohweb-93062', firestore: { rules, host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await fetch('http://127.0.0.1:9099/emulator/v1/projects/ohweb-93062/accounts', { method: 'DELETE' });
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'courses/C1'), { name: '정보', year: 2027, semester: 1, schoolName: 'S중', grade: '1', classes: ['1'], units: [{ id: 'u1', name: '알고리즘' }], status: 'active' });
  await setDoc(doc(db, 'course_lessons/L1'), { courseId: 'C1', unitId: 'u1', order: 1, name: '반복문', docId: null, openTo: [], standards: [] });
  await setDoc(doc(db, 'course_lessons/L2'), { courseId: 'C1', unitId: 'u1', order: 2, name: '조건문', docId: null, openTo: [], standards: [] });
  await setDoc(doc(db, 'notion_pages/cond'), { title: '조건문 학습지', url: 'https://www.notion.so/x-0123456789abcdef0123456789abcdef', pageId: '0123456789abcdef0123456789abcdef', category: '1학년' });
});
const signUp = async (email, password) => {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  return (await r.json()).localId;
};
const adminUid = await signUp(ADMIN_EMAIL, 'adminpw1');
await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/ohweb-93062/accounts:update', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ localId: adminUid, emailVerified: true }) });

const conf = `import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const app = initializeApp({ apiKey: 'fake', projectId: 'ohweb-93062', authDomain: 'localhost' });
export const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8181);
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
if (!auth.currentUser) await signInWithEmailAndPassword(auth, '${ADMIN_EMAIL}', 'adminpw1');`;
const type = p => p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.svg') ? 'image/svg+xml' : 'text/html; charset=utf-8';
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/firebase-config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(conf); }
  try { const body = readFileSync(path.join(ADMIN_ROOT, p)); res.writeHead(200, { 'content-type': type(p) }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(8099);

let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };
const read = async p => { let v; await env.withSecurityRulesDisabled(async c => { v = (await getDoc(doc(c.firestore(), p))).data(); }); return v; };
const docsAll = async () => { let v = []; await env.withSecurityRulesDisabled(async c => { v = (await getDocs(collection(c.firestore(), 'docs'))).docs.map(d => ({ id: d.id, ...d.data() })); }); return v; };
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 200)); } return null; };

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOT ? 2 : 1 });
let trCalls = [];
await ctx.route('**/*', route => {
  const u = route.request().url();
  const m = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
  if (m) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, m[1])) });
  const k = u.match(/^https:\/\/kakainfo\.com\/kaka\/([a-z-]+\.(css|svg|js))(?:\?v=\w+)?$/);
  if (k) return route.fulfill({ status: 200, contentType: type(k[1]), body: readFileSync(path.join(KAKA, k[1])) });
  if (u.endsWith('/api/translate')) {
    const body = JSON.parse(route.request().postData()); trCalls.push(body);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ translations: body.texts.map(t => ({ text: t ? `[${body.targetLang}] ${t}` : '' })) }) });
  }
  if (u === 'https://note.kakainfo.com/api/import') { // 노션 대신: 실제 바꾸기(to-kaka.js)로 답한다. 첫 요청은 "나눠 읽는 중"
    const body = JSON.parse(route.request().postData()); noteCalls.push(body);
    if (!body.partial) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ incomplete: true, partial: { kids: { a: [] } }, done: 1 }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '조건문 학습지', ...toKaka(String(body.page).includes('rich') ? RICH_TREE : NOTION_TREE) }) });
  }
  if (u.startsWith('https://cdn.jsdelivr.net/npm/katex@') || u.startsWith('https://cdnjs.cloudflare.com/ajax/libs/prism/')) return route.continue();
  if (u.startsWith('https://cdn.jsdelivr.net/npm/@editorjs/') || u.startsWith('http://localhost:') || u.startsWith('http://127.0.0.1')) return route.continue();
  return route.abort();
});
const noteCalls = [];
const rt = s => ({ type: 'text', plain_text: s, href: null, annotations: { bold: s.startsWith('!'), color: 'default' } });
const NOTION_TREE = [
  { id: 'n1', type: 'heading_1', heading_1: { rich_text: [rt('만약에')] } },
  { id: 'n2', type: 'paragraph', paragraph: { rich_text: [rt('!조건'), rt('이 맞으면 실행합니다.')] } },
  { id: 'n3', type: 'callout', callout: { rich_text: [rt('해 보기')], color: 'green_background' } },
  { id: 'aaaaaaaa-0000-0000-0000-000000000003', type: 'file', file: { type: 'file', file: { url: 'https://s3/flow.html' }, name: '순서도.html', caption: [] } },
  { id: 'n4', type: 'divider', divider: {} },
  { id: 'n5', type: 'child_database', child_database: { title: '제출' } },
];
const RICH_TREE = [
  { id: 'r1', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', plain_text: '빨간 글', annotations: { color: 'red' } }, { type: 'text', plain_text: ' 그리고 ', annotations: {} }, { type: 'equation', plain_text: 'x^2', equation: { expression: 'x^2' }, annotations: {} }] } },
  { id: 'r2', type: 'equation', equation: { expression: '\\frac{a}{b}' } },
  { id: 'r3', type: 'code', code: { rich_text: [{ type: 'text', plain_text: 'for i in range(3):\n    print(i)', annotations: {} }], language: 'python' } },
  { id: 'r4', type: 'bookmark', bookmark: { url: 'https://scratch.mit.edu/', caption: [] }, meta: { title: 'Scratch - Imagine, Program, Share', description: '스크래치 첫 화면' } },
];
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
const saved = () => page.waitForFunction(() => /^저장됨/.test(document.querySelector('#save')?.textContent || ''), null, { timeout: 10000 });

try {
  await page.goto('http://localhost:8099/k/lesson.html?id=L1');
  await page.waitForFunction(() => window.kEditor && document.querySelector('.ce-paragraph'), null, { timeout: 20000 });
  ok('편집기가 열린다(빈 차시)', (await page.textContent('h1')).includes('1-1 반복문'));
  ok('로고 커서가 계속 깜빡인다', await page.evaluate(() => getComputedStyle(document.querySelector('.k-logo .k-cursor')).animationIterationCount === 'infinite'));
  const raw = await (await fetch('http://localhost:8099/k/lesson.html')).text();
  ok('불러오는 동안 스켈레톤', raw.includes('class="sk ') && !raw.includes('불러오는 중입니다'));
  ok('블록 넣기 막대가 보인다(16가지)', await page.locator('#palette [data-ins]').count() === 16 && await page.isVisible('#palette'));

  await page.click('.ce-paragraph');
  await page.keyboard.type('반복은 같은 일을 여러 번 하는 것입니다.');
  await saved();
  const lesson = await read('course_lessons/L1');
  let d = await until(async () => (await docsAll())[0]);
  ok('처음 저장하면 문서가 생기고 차시에 이어진다', d && lesson.docId === d.id && d.blocks[0]?.data.text.includes('여러 번'), JSON.stringify(lesson));

  await page.evaluate(async () => {
    const e = window.kEditor;
    e.blocks.insert('header', { text: '별 그리기', level: 1 }, {}, e.blocks.getBlocksCount(), false);
    e.blocks.insert('tool', { tool: 'scratch', title: '별 그리기', desc: '반복 블록으로 별을 그리세요.' }, {}, e.blocks.getBlocksCount(), false);
    e.blocks.insert('slide', {}, {}, e.blocks.getBlocksCount(), false);
    e.blocks.insert('callout', { tone: 'tip', text: '<b>힌트</b>: 72도' }, {}, e.blocks.getBlocksCount(), false);
    e.blocks.insert('timer', { minutes: 3, label: '혼자 해 보기' }, {}, e.blocks.getBlocksCount(), false);
    e.blocks.insert('note', { text: '다 한 학생은 오각형도' }, {}, e.blocks.getBlocksCount(), false);
    e.blocks.insert('list', { style: 'ordered', meta: {}, items: [{ content: '깃발 클릭', meta: {}, items: [] }, { content: '10번 반복', meta: {}, items: [] }] }, {}, e.blocks.getBlocksCount(), false);
    e.blocks.insert('table', { withHeadings: true, content: [['명령', '뜻'], ['반복', '여러 번']] }, {}, e.blocks.getBlocksCount(), false);
  });
  // API로 넣은 블록은 편집기가 바뀜으로 안 센다 → 실제처럼 도구 이름 칸에 글을 쳐서 저장이 일어나는지 본다
  await page.fill('.kb-tool input.k-input', '별 그리기');
  await page.type('.kb-tool input.k-input', '!');
  await page.keyboard.press('Backspace');
  d = await until(async () => { const x = (await docsAll())[0]; return x.blocks.length === 9 && x; }, 10000);
  ok('블록 8개(표 포함)가 저장된다', !!d, d ? '' : JSON.stringify((await docsAll())[0].blocks.map(b => b.type)));
  await page.hover('#palette [data-ins="3"]'); await page.waitForTimeout(200);
  // 다듬기(2026-11-29): 도구 이름 칸이 [도구] 옆 한 줄, 블록 손잡이·/ 메뉴가 화면 안, 인라인 코드는 학생 화면과 같은 회색
  ok('도구 블록 머리 줄: [도구] 고르기 + 할 일 이름', await page.evaluate(() => { const h = document.querySelector('.kb-tool .k-tool__head'); return !!h.querySelector('select.kb-tool__sel') && h.querySelector('input.kb-tool__title')?.value === '별 그리기'; }));
  await page.click('.codex-editor .ce-paragraph');
  ok('블록 손잡이 [+]가 화면 안(x ≥ 0)', await page.evaluate(() => { const r = document.querySelector('.ce-toolbar__plus')?.getBoundingClientRect(); return !!r && r.width > 0 && r.left >= 0; }));
  ok('인라인 코드: 빨강 아님(학생 화면 회색과 같음)', await page.evaluate(() => { const c = document.createElement('code'); c.className = 'inline-code'; document.querySelector('.codex-editor .ce-paragraph').append(c); const col = getComputedStyle(c).color; c.remove(); return col !== 'rgb(180, 68, 55)' && !/^rgb\(2\d\d, \d{1,2}, /.test(col); }));
  if (SHOT) await page.screenshot({ path: SHOT + '/doc-edit.png', fullPage: true });

  ok('세 언어 번역 단추에 남은 블록 수', (await page.textContent('#tr-all')) === '세 언어 번역 (7개)', await page.textContent('#tr-all'));
  await page.click('#tr-all');
  d = await until(async () => { const x = (await docsAll())[0]; return ['zh', 'ru', 'en'].every(l => Object.keys(x.tr?.[l] || {}).length === 7) && x; });
  ok('세 언어 번역 한 번에: 언어마다 글 있는 블록 7개(메모·슬라이드 제외)', !!d, JSON.stringify(Object.fromEntries(Object.entries((await docsAll())[0].tr || {}).map(([k, v]) => [k, Object.keys(v).length]))));
  ok('번역은 서식을 지키는 html 형식, 세 언어', trCalls.length === 3 && trCalls.every(c => c.format === 'html') && trCalls.map(c => c.targetLang).sort().join() === 'en,ru,zh-cn');
  await page.waitForFunction(() => document.querySelector('#tr-all').textContent === '번역 다 됨');
  ok('번역이 끝나면 단추가 "번역 다 됨"', true);
  await page.click('[data-mode="tr"]');
  await page.click('[data-trlang="en"]');
  const callout = d && d.blocks.find(b => b.type === 'callout');
  ok('안내 상자 번역에 굵게가 남는다', callout && d.tr.en[callout.id].data.text === '[en] <b>힌트</b>: 72도' && d.tr.en[callout.id].data.tone === 'tip');
  const tbl = d && d.blocks.find(b => b.type === 'table');
  ok('표는 칸 구조를 지켜 저장·번역된다', tbl && tbl.data.content[1]._a[1] === '여러 번' && d.tr.en[tbl.id].data.content[0]._a[0] === '[en] 명령');
  const list = d && d.blocks.find(b => b.type === 'list');
  ok('목록 번역은 항목 구조가 같다', list && d.tr.en[list.id].data.items.map(i => i.content).join('|') === '[en] 깃발 클릭|[en] 10번 반복');

  const first = page.locator('.tr-ed').first();
  await first.fill('Repetition means doing the same thing many times.');
  await page.locator('.tr-ed').nth(1).click();
  const p1 = d.blocks[0].id;
  ok('번역 고치기가 저장된다', await until(async () => (await docsAll())[0].tr.en[p1].data.text === 'Repetition means doing the same thing many times.'));
  if (SHOT) await page.screenshot({ path: SHOT + '/doc-tr.png', fullPage: true });

  await page.click('[data-mode="edit"]');
  await page.click('.ce-paragraph >> nth=0');
  await page.keyboard.press('End');
  await page.keyboard.type(' 컴퓨터는 지치지 않습니다.');
  await saved();
  ok('원문을 바꾸면 번역 단추가 다시 켜진다', (await page.textContent('#tr-all')) === '세 언어 번역 (1개)', await page.textContent('#tr-all'));
  await page.click('[data-mode="tr"]');
  ok('원문을 바꾸면 "원문이 바뀜"이 뜬다', await page.locator('text=원문이 바뀜').count() === 1);

  await page.click('[data-mode="edit"]');
  await page.click('.ce-paragraph >> nth=0');
  await page.click('#palette [aria-label="안내 상자 넣기"]');
  await page.keyboard.type('막대로 넣은 안내');
  const inserted = await until(async () => { const x = (await docsAll())[0]; const i = x.blocks.findIndex(b => b.type === 'callout' && b.data.text.includes('막대로')); return i === 1 ? x : null; }, 10000);
  ok('막대로 블록 넣기: 지금 줄 바로 다음에 들어가고 저장된다', !!inserted, JSON.stringify((await docsAll())[0].blocks.map(b => b.type)));
  await page.click('[data-mode="view"]');
  await page.click('[data-viewlang="en"]');
  const art = await page.textContent('article');
  ok('미리 보기(영어): 고친 번역·번역 글', art.includes('Repetition') && art.includes('[en] 별 그리기'), art.slice(0, 200));
  ok('미리 보기: 바뀐 원문·새 블록은 표시, 메모·타이머는 안 보임', await page.locator('article .kd-mark').count() === 2 && !art.includes('오각형') && !art.includes('혼자 해 보기'));
  if (SHOT) await page.screenshot({ path: SHOT + '/doc-view.png', fullPage: true });

  await page.goto(`http://localhost:8099/k/present.html?doc=${d.id}&lang=ko`);
  await page.waitForSelector('.kdeck .kdeck__count');
  const cnt = () => page.textContent('.kdeck__count');
  ok('발표: 표지 + 2장(제목1이 하나뿐이면 슬라이드 나눔으로만)', (await cnt()) === '1 / 3' && await page.locator('.kdeck .kslide').count() === 3);
  ok('발표: 표지에 차시 이름·과목·단원·들어올 주소', (await page.textContent('.kslide--title h1')) === '반복문' && (await page.textContent('.kslide--title .kt-eyebrow')) === '정보 · 알고리즘' && (await page.textContent('.kt-url')) === 'kakainfo.com');
  await page.keyboard.press('ArrowRight');
  const geo = await page.evaluate(() => { const s = document.querySelector('.kslide.is-on'), i = s.querySelector('.kslide__in'); return { top: parseFloat(i.style.top), h: i.scrollHeight, canvas: getComputedStyle(document.querySelector('.kdeck__canvas')).width }; });
  ok('발표: 1280×720 판에 내용이 세로 가운데', geo.canvas === '1280px' && Math.abs(geo.top - (72 + Math.floor((720 - 144 - geo.h) / 2))) <= 1, JSON.stringify(geo));
  await page.mouse.click(1100, 400);
  ok('발표: 화면 오른쪽 클릭 = 다음', (await cnt()) === '3 / 3');
  await page.mouse.click(100, 400);
  ok('발표: 왼쪽 1/3 클릭 = 이전', (await cnt()) === '2 / 3');
  await page.keyboard.press('End');
  ok('발표: 키보드로 넘기기(End)', (await cnt()) === '3 / 3' && page.url().endsWith('#3'));
  await page.click('.kslide.is-on .kd-timer__btn');
  ok('발표: 타이머 블록은 발표에만, 누르면 3:00부터', /^(3:00|2:59)$/.test((await page.textContent('.kslide.is-on .kd-timer__btn')).trim()));
  await page.keyboard.press('b');
  ok('발표: B = 화면 가리기, 넘기면 풀림', await page.isVisible('.kdeck__blank') && (await page.keyboard.press('ArrowLeft'), !(await page.isVisible('.kdeck__blank'))));
  if (SHOT) { await page.waitForTimeout(400); await page.screenshot({ path: SHOT + '/doc-present.png', scale: 'css' }); }
  await page.mouse.move(640, 600); await page.click('[data-a="lang:en"]');
  ok('발표: 언어 바꾸기(같은 장에서)', (await page.textContent('.kslide.is-on')).includes('Repetition') && (await cnt()) === '2 / 3');

  await page.goto('http://localhost:8099/k/course.html?id=C1');
  await page.waitForSelector('a.k-lesson__title');
  ok('과목 화면: 문서 없음 표시가 사라지고(L2만 남음) 차시가 편집기로 이어진다', (await page.getAttribute('a.k-lesson__title', 'href')) === 'lesson.html?id=L1' && await page.locator('text=문서 없음').count() === 1);

  // 노션에서 가져오기(빈 차시 L2): 등록한 페이지 고르기 → 나눠 읽기 → 블록이 들어가고 저장
  await page.goto('http://localhost:8099/k/lesson.html?id=L2');
  await page.waitForFunction(() => window.kEditor && document.querySelector('.ce-paragraph'), null, { timeout: 20000 });
  await page.click('#notion');
  await page.waitForSelector('.k-dialog select[name="reg"]');
  ok('가져오기 창: 등록한 노션 페이지 목록', (await page.textContent('.k-dialog select')).includes('1학년 · 조건문 학습지') && await page.locator('.k-dialog [name="how"]').count() === 0);
  await page.selectOption('.k-dialog select', '0123456789abcdef0123456789abcdef');
  await page.click('.k-dialog .k-btn--primary');
  const got = await until(async () => { const x = (await docsAll()).find(v => v.lessonId === 'L2'); return x?.blocks?.length === 4 ? x : null; }, 10000);
  ok('가져온 블록이 저장된다(제목1·글·안내 상자·HTML 임베드, 끝 구분선·DB는 뺌)', got?.blocks.map(b => b.type).join() === 'header,paragraph,callout,embed', JSON.stringify((await docsAll()).find(v => v.lessonId === 'L2')?.blocks?.map(b => b.type)));
  ok('나눠 읽기: 받은 partial을 다시 보내고, 로그인 토큰을 같이 보낸다', noteCalls.length === 2 && !!noteCalls[1].partial?.kids && noteCalls.every(c => c.idToken && c.page === '0123456789abcdef0123456789abcdef'));
  ok('굵게·색 콜아웃이 남는다', got && got.blocks[1].data.text === '<b>!조건</b>이 맞으면 실행합니다.' && got.blocks[2].data.tone === 'tip');
  ok('올린 HTML 파일은 임베드: 편집기·미리 보기에 격리된 iframe', await page.locator('.kb-embed iframe[sandbox]').count() === 1 && await until(() => page.locator('#live iframe[sandbox][src="https://note.kakainfo.com/api/file?b=aaaaaaaa000000000000000000000003"]').count()));
  ok('알림: 몇 개 가져왔는지 · 빠진 것', (await page.textContent('.k-toast')).includes('블록 4개') && (await page.textContent('.k-toast')).includes('노션 데이터베이스 1'));
  // 글이 있으면 이어 붙이기/바꾸기를 묻는다 → 이어 붙이기
  await page.click('#notion');
  await page.waitForSelector('.k-dialog [name="how"]');
  ok('글이 있으면 이어 붙이기·바꾸기를 묻는다', await page.locator('.k-dialog [name="how"]').count() === 2);
  await page.fill('.k-dialog [name="url"]', 'https://www.notion.so/x-0123456789abcdef0123456789abcdef');
  await page.click('.k-dialog .k-btn--primary');
  ok('이어 붙이기: 뒤에 붙어 8개', !!await until(async () => (await docsAll()).find(v => v.lessonId === 'L2')?.blocks?.length === 8, 10000));
  await page.click('#notion'); await page.waitForSelector('.k-dialog [name="how"]');
  await page.check('.k-dialog [value="replace"]'); await page.fill('.k-dialog [name="url"]', '0123456789abcdef0123456789abcdef');
  await page.click('.k-dialog .k-btn--primary');
  ok('지우고 바꾸기: 다시 4개', !!await until(async () => (await docsAll()).find(v => v.lessonId === 'L2')?.blocks?.length === 4, 10000));
  // 접기·2단: 블록 안 편집기. 안쪽에서 Enter 는 안쪽 줄만 나눈다.
  const L2 = async () => (await docsAll()).find(v => v.lessonId === 'L2');
  await page.click('.ce-block:nth-child(2) .ce-paragraph');
  await page.click('#palette [data-ins="6"]');
  await page.waitForSelector('.kb-toggle .kb-toggle__body .ce-paragraph');
  await page.click('.kb-toggle__sum'); await page.keyboard.type('정답 보기'); await page.keyboard.press('Enter');
  await page.click('.kb-toggle__body .ce-paragraph'); await page.keyboard.type('숨은 정답'); await page.keyboard.press('Enter'); await page.keyboard.type('둘째 줄');
  await page.click('.kb-toggle__sum');
  await page.click('#palette [data-ins="7"]');
  await page.waitForSelector('.kb-cols .kb-col:nth-child(2) .ce-paragraph');
  await page.click('.kb-cols .kb-col:nth-child(1) .ce-paragraph'); await page.keyboard.type('왼쪽 칸');
  await page.click('.kb-cols .kb-col:nth-child(2) .ce-paragraph'); await page.keyboard.type('오른쪽 칸');
  const nest = await until(async () => { const x = await L2(); const t = x?.blocks.find(b => b.type === 'toggle'), c = x?.blocks.find(b => b.type === 'columns'); return t?.data.blocks?.length === 2 && c?.data.cols?.[1]?._a?.[0]?.data?.text === '오른쪽 칸' ? x : null; }, 12000);
  const tg = nest?.blocks.find(b => b.type === 'toggle'), cl = nest?.blocks.find(b => b.type === 'columns');
  ok('접기: 접힌 줄 + 안쪽 블록 2개(안쪽 Enter 는 안쪽 줄만 나눔)', tg?.data.text === '정답 보기' && tg.data.blocks.map(b => b.data.text).join('|') === '숨은 정답|둘째 줄' && nest.blocks.length === 6, JSON.stringify((await L2())?.blocks?.map(b => [b.type, b.data.text || ''])));
  ok('2단: 칸마다 블록이 저장된다', cl?.data.cols?.[0]?._a?.[0]?.data.text === '왼쪽 칸', JSON.stringify(cl?.data));
  await until(() => page.locator('#live details.kd-toggle').count());
  ok('미리 보기: 접기는 접혀 있고 누르면 펼쳐짐', !(await page.$eval('#live details.kd-toggle', d => d.open)) && (await page.textContent('#live details.kd-toggle summary')).includes('정답 보기'));
  await page.click('#live details.kd-toggle summary');
  ok('미리 보기: 펼치면 안쪽 글', await page.$eval('#live details.kd-toggle', d => d.open && d.textContent.includes('숨은 정답')));
  ok('미리 보기: 2단은 나란히', await page.$eval('#live .kd-cols', e => getComputedStyle(e).gridTemplateColumns.split(' ').length === 2 && e.textContent.includes('오른쪽 칸')));
  trCalls.length = 0;
  await page.click('#tr-all');
  await until(() => trCalls.length === 3);
  ok('번역: 접기 줄·안쪽 글·칸 글도 보낸다', ['정답 보기', '숨은 정답', '둘째 줄', '왼쪽 칸', '오른쪽 칸'].every(t => trCalls[0].texts.includes(t)), JSON.stringify(trCalls[0]?.texts));
  const trd = await until(async () => { const x = await L2(); return x?.tr?.en?.[tg.id] ? x : null; });
  ok('번역 저장: 접기 안쪽까지 같은 구조', trd?.tr.en[tg.id].data.blocks?.[0]?.data.text === '[en] 숨은 정답', JSON.stringify(trd?.tr?.en?.[tg?.id]));
  // 글자색·수식·코드 색·링크 카드: 노션에서 이어 붙이기 → 저장·편집기 다시 열어도 남음 → 미리 보기에 그려짐
  await page.click('#notion'); await page.waitForSelector('.k-dialog [name="how"]');
  await page.fill('.k-dialog [name="url"]', 'https://www.notion.so/rich-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  await page.click('.k-dialog .k-btn--primary');
  const rich = await until(async () => { const x = await L2(); return x?.blocks?.some(b => b.type === 'bookmark') ? x : null; }, 10000);
  ok('가져오기: 글자색·글 안 수식 span, 수식 블록, 코드 언어, 링크 카드', rich && rich.blocks.find(b => b.data?.text?.includes('kc-red'))?.data.text === '<span class="kc-red">빨간 글</span> 그리고 <span class="kd-eq">x^2</span>'
    && rich.blocks.find(b => b.type === 'math')?.data.tex === '\\frac{a}{b}' && rich.blocks.find(b => b.type === 'code' && b.data.lang === 'python') && rich.blocks.find(b => b.type === 'bookmark')?.data.title === 'Scratch - Imagine, Program, Share', JSON.stringify(rich?.blocks?.slice(-4)));
  await page.reload();
  await page.waitForFunction(() => window.kEditor && document.querySelector('.ce-paragraph .kc-red'), null, { timeout: 20000 }).catch(() => {});
  ok('편집기를 다시 열어도 글자색·수식 span 이 남는다(정리기가 안 지움)', await page.locator('.ce-paragraph .kc-red').count() === 1 && await page.locator('.ce-paragraph .kd-eq').count() === 1);
  ok('편집기: 코드 블록에 언어 고르기(python)', await page.$eval('.kb-code select', s => s.value) === 'python');
  await until(() => page.locator('#live .katex').count().then(n => n >= 2), 15000);
  ok('미리 보기: 수식은 KaTeX 로(글 안·블록)', await page.locator('#live .kd-eq .katex').count() === 2);
  ok('미리 보기: 글자색 · 코드 색(Prism) · 언어 이름', await page.$eval('#live .kc-red', e => getComputedStyle(e).color !== getComputedStyle(e.parentElement).color) && !!await until(() => page.locator('#live .kd-code .token.keyword').count()) && (await page.textContent('#live .kd-code__lang')) === 'Python');
  ok('미리 보기: 링크 카드(제목·설명·주소)', (await page.textContent('#live a.kd-bm')).includes('Scratch - Imagine') && (await page.textContent('#live a.kd-bm .kd-bm__u')) === 'scratch.mit.edu');
  // 글자색 도구: 글을 고르고 [글자색] → 파랑
  await page.click('.ce-block:nth-child(2) .ce-paragraph');
  await page.keyboard.press('End'); await page.keyboard.down('Shift'); for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft'); await page.keyboard.up('Shift');
  await page.waitForSelector('.ce-inline-toolbar [title="글자색"], .ce-popover [data-item-name="color"]', { timeout: 5000 }).catch(() => {});
  const cbtn = page.locator('.ce-inline-tool[title="글자색"]').first();
  if (await cbtn.count()) await cbtn.click(); else await page.locator('[data-item-name="color"]').first().click();
  await page.waitForSelector('.kb-colors');
  await page.click('.kb-colors [data-c="kc-blue"]');
  ok('글자색 도구: 고른 글이 파랑으로 저장', !!await until(async () => (await L2())?.blocks?.[1]?.data?.text?.includes('<span class="kc-blue">'), 10000), (await L2())?.blocks?.[1]?.data?.text);
  // "/" 블록 메뉴(§8.7): 빈 줄에서 "/" → 글자 없이 메뉴, 고른 블록이 그 줄을 바꿈. 글이 있는 줄의 "/" 는 글자
  {
    const n0 = (await page.evaluate(() => window.kEditor.save())).blocks.length;
    await page.evaluate(() => { const e = window.kEditor; e.blocks.insert('paragraph', {}, {}, e.blocks.getBlocksCount(), true); e.caret.setToLastBlock('end'); });
    await page.keyboard.type('/'); await page.waitForSelector('#editor > .codex-editor > .ce-toolbar .ce-popover--opened', { state: 'attached', timeout: 5000 });
    const mid = await page.evaluate(async () => { const b = (await window.kEditor.save()).blocks; return { n: b.length, last: b.at(-1), focus: document.activeElement.className }; });
    await page.keyboard.type('제목'); await page.click('#editor > .codex-editor > .ce-toolbar .ce-popover-item[data-item-name="header"]');
    await page.keyboard.type('a/b');
    const after = (await page.evaluate(() => window.kEditor.save())).blocks;
    ok('"/" 메뉴: 빈 줄에 "/" 가 안 남고, 고른 제목이 그 줄을 바꿈, 글 안의 "/" 는 글자', !JSON.stringify(after).includes('"text":"/"') && after.length === n0 + 1 && after.at(-1).type === 'header' && after.at(-1).data.text === 'a/b' && /search/.test(mid.focus),
      JSON.stringify({ mid, last: after.slice(-2) }));
  }
  // 문서판(rev): 연 뒤에 다른 곳(옮기기 스크립트·다른 탭)이 문서를 바꾸면 옛 화면은 덮어쓰지 않고 멈춘다(2026-12-10)
  {
    const id = (await read('course_lessons/L2')).docId;
    await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'docs/' + id), { rev: 'other' }, { merge: true }); });
    const before = JSON.stringify((await read('docs/' + id)).blocks);
    await page.locator('#editor .ce-paragraph').first().click(); await page.keyboard.type('X');
    const st = await page.waitForFunction(() => /저장을 멈췄/.test(document.querySelector('#save')?.textContent || ''), null, { timeout: 10000 }).then(() => true, () => false);
    ok('다른 곳에서 문서가 바뀌면 덮어쓰지 않고 저장을 멈춘다', st && JSON.stringify((await read('docs/' + id)).blocks) === before && await page.locator('.k-dialog').count() === 1, await page.textContent('#save'));
    await page.click('.k-dialog [data-x]');
  }
  if (SHOT) for (const [n, sel] of [['color', '#live p:has(.kc-red)'], ['math', '#live .kd-math'], ['code', '#live .kd-code'], ['bm', '#live a.kd-bm']]) await page.locator(sel).first().screenshot({ path: SHOT + '/rich-' + n + '.png' });
  if (SHOT) await page.screenshot({ path: SHOT + '/doc-notion.png', clip: { x: 0, y: 0, width: 1280, height: 560 } });
  ok('화면 오류 없음', errors.length === 0, errors.join(' / '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message); if (SHOT) await page.screenshot({ path: SHOT + '/doc-error.png' }); }

await browser.close(); srv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);
