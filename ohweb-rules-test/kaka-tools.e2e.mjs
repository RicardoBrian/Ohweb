// 도구 블록 연결 e2e(파이썬·스크래치 말고 나머지) — 하나씩 늘어난다.
//   게시판: 선생님이 반마다 ohdlet 게시판을 고름 → 학생 차시 안에 우리 반 게시판(kaká, 실시간, 글·좋아요·댓글·고치기·지우기), 비운 반에는 블록이 안 보임. 옛 ohdlet 과 같은 글.
//   AI 실험실: 반마다 수업(ai_assignments)을 고름 → 학생은 그 수업으로 바로(다른 수업 모둠에 있어도).
//   앱 인벤터: .aia 를 올리면 사이트 안 실행기(kaka/aia/run.html)에서 바로 실행·통계 → 제출(scratch_assets 에 MD5.aia), 선생님도 실행해 봄.
//   확인 문제: 편집기에서 문제·정답·해설 → 학생 차시 화면에서 바로 풀고 [확인](서버 채점, 정답·해설은 미리 안 감) → 다시 열어도 결과, 선생님 학생 작업.
//   도움 요청: 학생 차시 [도움 요청] → 현황판 손 표시(실시간) → 선생님이 누르면 해결 → 학생 화면에 알림.
//   진행 표시·현황판: 편집기가 course_lessons.tools 를 적고, 학생 목록·도구 카드에 끝 표시, 선생님 현황판(live.html)이 실시간.
//   코랩: 학생이 [새 노트북 열기]로 자기 노트북을 만들고 공유 링크를 제출 → work·work_history, 선생님 학생 작업에서 봄.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { onRequest as lessonApi } from '../ohinfo/functions/api/lesson.js';

const STU_ROOT = new URL('../ohinfo/public', import.meta.url).pathname;
const ADMIN_ROOT = new URL('../ohweb/public', import.meta.url).pathname;
const FB = new URL('./.fbcdn', import.meta.url).pathname;
const ADMIN_EMAIL = 'qjatjr7575@gmail.com';
const SHOT = process.env.SHOT_DIR;
const rules = readFileSync(new URL('../ohweb-firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'ohweb-93062', firestore: { rules, host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await fetch('http://127.0.0.1:9099/emulator/v1/projects/ohweb-93062/accounts', { method: 'DELETE' });
const B = (name, grade, group, extra = {}) => ({ name, schoolName: 'S중', grade, group, status: 'ON', ...extra });
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'students/StuA'), { name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3, registered: true });
  await setDoc(doc(db, 'students/StuB'), { name: '박학생', schoolName: 'S중', grade: '1', class: '3', number: 5, registered: true });
  await setDoc(doc(db, 'students/StuM'), { name: '마스터', schoolName: '관산중학교', grade: '2', class: '1', number: 25, registered: true, isMaster: true });
  await setDoc(doc(db, 'courses/C1'), { name: '정보', schoolName: 'S중', grade: '1', classes: ['2', '3'], units: [{ id: 'u1', name: '생각 나누기' }], status: 'active' });
  await setDoc(doc(db, 'course_lessons/L1'), { courseId: 'C1', unitId: 'u1', order: 1, name: '내 생각 쓰기', docId: 'D1', openTo: ['2', '3'], updatedAt: '2027-03-02' });
  await setDoc(doc(db, 'docs/D1'), { kind: 'lesson', blocks: [
    { id: 'p1', type: 'paragraph', data: { text: '게시판에 내 생각을 씁니다.' } },
    { id: 'bd1', type: 'tool', data: { tool: 'board', title: '내 생각', desc: '한 줄로 쓰세요.' } },
  ], tr: { en: { bd1: { src: 'x', data: { tool: 'board', title: 'My idea', desc: 'One line.', boards: { 3: { name: '비밀' } } } } } } });
  // ohdlet 게시판(classes): 2반 것, 3반 것, 1학년 전체, 다른 학교 것, 꺼진 것, 다른 학년 것
  await setDoc(doc(db, 'classes/K2'), B('1-2 정보', '1', '2'));
  await setDoc(doc(db, 'classes/K3'), B('1-3 정보', '1', '3'));
  await setDoc(doc(db, 'classes/KG'), B('1학년 공지', '1', ''));
  await setDoc(doc(db, 'classes/KX'), { ...B('남의 학교', '1', '2'), schoolName: 'T중' });
  await setDoc(doc(db, 'classes/KO'), B('꺼진 게시판', '1', '2', { status: 'OFF' }));
  await setDoc(doc(db, 'classes/K9'), B('2학년 것', '2', '2'));
  // 옛 ohdlet 에서 쓴 글(1-2 정보)과 남의 반 게시판 글
  const P = (id, title, sub, extra = {}) => setDoc(doc(db, 'posts/' + id), { classTitle: title, boardKey: title === '1-2 정보' ? '1-2 정보__S중__g1__c2' : '1-3 정보__S중__g1__c3', grade: '1', group: title === '1-2 정보' ? '2' : '3',
    name: '옛학생', num: '7', studentId: 'StuX', subKo: sub, msgKo: 'ohdlet 에서 쓴 글', subEn: 'Old post', msgEn: 'from ohdlet', imgs: [], likes: 2, commentCount: 0, pinned: false, deleted: false, createdAt: new Date('2026-03-01'), updatedAt: new Date('2026-03-01'), ...extra });
  await P('PO1', '1-2 정보', '옛 글'); await P('PO3', '1-3 정보', '3반 글'); await P('PO2', '1-2 정보', '지운 글', { deleted: true });
  await setDoc(doc(db, 'course_lessons/L2'), { courseId: 'C1', unitId: 'u1', order: 2, name: 'AI 만들기', docId: 'D2', openTo: ['2', '3'], updatedAt: '2027-03-01' });
  await setDoc(doc(db, 'docs/D2'), { kind: 'lesson', blocks: [{ id: 'al1', type: 'tool', data: { tool: 'ailab', title: '가위바위보 AI', desc: '' } }], tr: {} });
  const A = (title, cls, extra = {}) => ({ title, schoolName: 'S중', grade: '1', class: cls, status: 'ON', ...extra });
  await setDoc(doc(db, 'ai_assignments/A2'), A('가위바위보 2반', '2'));
  await setDoc(doc(db, 'ai_assignments/A3'), A('가위바위보 3반', '3'));
  await setDoc(doc(db, 'ai_assignments/AG'), A('1학년 연습', ''));
  await setDoc(doc(db, 'ai_assignments/AX'), A('남의 학교', '2', { schoolName: 'T중' }));
  await setDoc(doc(db, 'ai_assignments/AO'), A('끝난 수업', '2', { status: 'OFF' }));
  await setDoc(doc(db, 'course_lessons/L3'), { courseId: 'C1', unitId: 'u1', order: 3, name: '코랩 써 보기', docId: 'D3', openTo: ['2', '3'], updatedAt: '2027-03-01' });
  await setDoc(doc(db, 'docs/D3'), { kind: 'lesson', blocks: [{ id: 'cb1', type: 'tool', data: { tool: 'colab', title: '첫 노트북', desc: 'print 로 이름을 출력하세요.' } },
    { id: 'rp3', type: 'tool', data: { tool: 'report', title: '보고서', desc: '', form: { id: 'RF3', title: '노트북 보고서' } } }], tr: {} });
  // 보고서 칸(설문 양식) — 학생 작업에서 응답을 본다. 익명 응답은 안 보인다
  await setDoc(doc(db, 'student_forms/RF3'), { title: '노트북 보고서', ownerId: 'T', status: 'open', questions: [{ id: 'q1', type: 'text', text: '데이터 링크' }, { id: 'q2', type: 'paragraph', text: '결과 해석' }] });
  await setDoc(doc(db, 'student_form_responses/RR1'), { formId: 'RF3', respondentId: 'StuA', respondentName: '김학생', answers: [{ question: '데이터 링크', answer: 'https://drive.google.com/file/d/CSV0000000000/view' }, { question: '결과 해석', answer: '정확도 0.89라서 잘 맞힌다' }], submittedAt: new Date('2027-03-02T10:00:00Z') });
  await setDoc(doc(db, 'student_form_responses/RR2'), { formId: 'RF3', respondentId: 'anonymous', answers: [{ answer: 'x' }, { answer: '익명 답' }], submittedAt: new Date('2027-03-02T11:00:00Z') });
  await setDoc(doc(db, 'course_lessons/L4'), { courseId: 'C1', unitId: 'u1', order: 4, name: '앱 만들기', docId: 'D4', openTo: ['2', '3'], updatedAt: '2027-03-01' });
  await setDoc(doc(db, 'docs/D4'), { kind: 'lesson', blocks: [{ id: 'ai1', type: 'tool', data: { tool: 'appinventor', title: '가위바위보 앱', desc: '버튼 세 개로 만드세요.' } }], tr: {} });
  await setDoc(doc(db, 'course_lessons/L5'), { courseId: 'C1', unitId: 'u1', order: 5, name: '복습', docId: 'D5', openTo: ['2', '3'], updatedAt: '2027-03-01' });
  await setDoc(doc(db, 'docs/D5'), { kind: 'lesson', blocks: [{ id: 'qb1', type: 'tool', data: { tool: 'quiz', title: '복습 문제', desc: '' } }], tr: {} });
  await setDoc(doc(db, 'ai_pairs/P1'), { asId: 'AG', members: ['StuA'], name: '연습 모둠' }); // 다른 수업 모둠에 들어 있어도 [열기]한 수업으로
});
const signUp = async (email, password) => {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  return r.json();
};
const tok = { StuA: (await signUp('stua@ohinfo.local', 'pass99')).idToken, StuB: (await signUp('stub@ohinfo.local', 'pass99')).idToken, StuM: (await signUp('stum@ohinfo.local', 'pass99')).idToken };
const adminUid = (await signUp(ADMIN_EMAIL, 'adminpw1')).localId;
await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/ohweb-93062/accounts:update', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ localId: adminUid, emailVerified: true }) });

// 코드 실행 서버 대신: 이 컴퓨터의 python3 로 돌리는 가짜 Piston(서버 채점용)과 /api/run-python(학생 [실행]용)
const pyRun = (code, stdin) => { const r = spawnSync('python3', ['-c', code], { input: stdin || '', timeout: 5000, encoding: 'utf8' }); return { stdout: r.stdout || '', stderr: r.stderr || '', timedOut: r.signal === 'SIGTERM' }; };
const piston = http.createServer((req, res) => {
  let b = ''; req.on('data', c => b += c); req.on('end', () => {
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url.endsWith('/runtimes')) return res.end(JSON.stringify([{ language: 'python', version: '3' }]));
    const j = JSON.parse(b || '{}'), r = pyRun(j.files?.[0]?.content || '', j.stdin); res.end(JSON.stringify({ run: { stdout: r.stdout, stderr: r.stderr, code: 0 } }));
  });
}).listen(8097);
const apiEnv = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8181', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIREBASE_PROJECT_ID: 'ohweb-93062', PISTON_URL: 'http://127.0.0.1:8097' };
const call = async (who, body) => { const res = await lessonApi({ request: new Request('http://x/api/lesson', { method: 'POST', body: JSON.stringify({ idToken: tok[who], studentDocId: who, ...body }) }), env: apiEnv }); return res.json(); };
const read = async p => { let v; await env.withSecurityRulesDisabled(async c => { v = (await getDoc(doc(c.firestore(), p))).data(); }); return v; };
let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 200)); } return null; };

const conf = sign => `import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const app = initializeApp({ apiKey: 'fake', projectId: 'ohweb-93062', authDomain: 'localhost' });
export const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8181);
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
if (!auth.currentUser) await signInWithEmailAndPassword(auth, ${sign});`;
const type = p => p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.svg') ? 'image/svg+xml' : p.endsWith('.png') ? 'image/png' : p.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8';
const serve = (root, port, sign) => http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/firebase-config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(conf(sign)); }
  try { const body = readFileSync(path.join(root, p)); res.writeHead(200, { 'content-type': type(p) }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(port);
const sv1 = serve(STU_ROOT, 8099, "'stua@ohinfo.local', 'pass99'"), sv2 = serve(ADMIN_ROOT, 8098, `'${ADMIN_EMAIL}', 'adminpw1'`);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
await ctx.route('**/*', async route => {
  const u = route.request().url();
  const g = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
  if (g) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, g[1])) });
  const k = u.match(/^https:\/\/kakainfo\.com\/(kaka\/[^?#]+)(?:\?[^#]*)?$/);
  if (k) { try { return route.fulfill({ status: 200, contentType: type(k[1]), body: readFileSync(path.join(STU_ROOT, k[1])) }); } catch { return route.fulfill({ status: 404, body: '' }); } }
  if (u.endsWith('/api/translate')) { const b = JSON.parse(route.request().postData()); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ translations: b.texts.map(x => ({ text: x ? `[${b.targetLang}] ${x}` : '' })) }) }); }
  if (u.endsWith('/api/lesson')) {
    const res = await lessonApi({ request: new Request(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: route.request().postData() }), env: apiEnv });
    return route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
  }
  if (u.endsWith('/api/run-python')) { const b = JSON.parse(route.request().postData()); runs.push(b); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(pyRun(b.code, b.stdin)) }); }
  if (u.startsWith('https://cdn.jsdelivr.net/npm/@editorjs/') || u.startsWith('http://localhost:') || u.startsWith('http://127.0.0.1')) return route.continue();
  return route.abort();
});
const runs = [];
await ctx.addInitScript(() => {
  if (location.port === '8099' && !localStorage.getItem('ohinfo_student')) localStorage.setItem('ohinfo_student', JSON.stringify({ id: 'StuA', name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3, _loginAt: Date.now(), _exp: Date.now() + 3600000 }));
});
const errors = [];
const watchErr = (p, tag) => { p.on('pageerror', e => errors.push(tag + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|세션 확인 실패/.test(m.text())) errors.push(tag + m.text().slice(0, 200)); }); };

try {
  // ── 게시판 ──
  const tp = await ctx.newPage(); watchErr(tp, '선생님: ');
  await tp.goto('http://localhost:8098/k/lesson.html?id=L1');
  await tp.waitForSelector('.kb-tool__boards select', { timeout: 20000 });
  const opts = await tp.$$eval('.kb-tool__boards select', ss => ss.map(s => [s.dataset.cls, [...s.options].map(o => o.textContent)]));
  ok('편집기: 과목 반(2·3)마다 고르기, 그 반에 맞는 게시판만(반 것·학년 전체, 다른 학교·꺼진·다른 학년 빼고)',
    JSON.stringify(opts) === JSON.stringify([['2', ['비움(이 반에는 안 보임)', '1-2 정보', '1학년 공지 · 학년 전체']], ['3', ['비움(이 반에는 안 보임)', '1-3 정보', '1학년 공지 · 학년 전체']]]), JSON.stringify(opts));
  ok('편집기: 게시판 블록에는 스크래치 시작 파일·파이썬 처음 코드 칸이 안 보임', !(await tp.isVisible('.kb-tool__sb3')) && !(await tp.isVisible('.kb-tool__starter')));
  await tp.selectOption('.kb-tool__boards select[data-cls="2"]', { label: '1-2 정보' });
  const d1 = await until(async () => { const x = await read('docs/D1'); return x?.blocks?.find(b => b.id === 'bd1')?.data?.boards?.['2'] && x; }, 15000);
  const bd = d1?.blocks.find(b => b.id === 'bd1').data;
  ok('편집기: 2반에 1-2 정보 → 저장, 3반은 비움', bd?.boards?.['2']?.name === '1-2 정보' && bd.boards['2'].group === '2' && !bd.boards['3'], JSON.stringify(bd?.boards));
  if (SHOT) await tp.locator('.kb-tool').screenshot({ path: SHOT + '/board-block.png' });

  const a = await call('StuA', { action: 'doc', lessonId: 'L1' });
  const ab = a.doc?.blocks?.find(b => b.id === 'bd1');
  ok('서버: 2반 학생에게는 우리 반 게시판 하나(board)만, 반별 목록(boards)은 안 보냄', ab?.data?.board?.name === '1-2 정보' && !ab.data.boards && !JSON.stringify(a.doc.tr).includes('boards'), JSON.stringify(ab));
  const b = await call('StuB', { action: 'doc', lessonId: 'L1' });
  ok('서버: 비운 3반 학생에게는 블록이 안 보임(번역본도)', !b.doc.blocks.some(x => x.id === 'bd1') && !b.doc.tr.en?.bd1 && b.doc.blocks.some(x => x.id === 'p1'));
  const m = await call('StuM', { action: 'doc', lessonId: 'L1' });
  ok('서버: 마스터 계정은 고른 게시판 아무거나 하나로 확인', m.doc?.blocks?.find(x => x.id === 'bd1')?.data?.board?.name === '1-2 정보');

  const sp = await ctx.newPage(); watchErr(sp, '학생: ');
  await sp.goto('http://localhost:8099/k/#lesson=L1');
  // 게시판 = 결과물 벽: 차시 안 블록 바로 아래(kaká, k/board.js)
  await sp.waitForSelector('.kd-board .kb-tile', { timeout: 20000 });
  { const bw = await sp.evaluate(() => [document.querySelector('.kd-board').getBoundingClientRect().width, document.querySelector('.page').clientWidth]);
    ok('넓은 화면: 차시 안 게시판은 읽기 폭보다 넓게', bw[0] > bw[1] + 100, JSON.stringify(bw)); }
  const boardText = () => sp.textContent('.kd-board .kb-wall, .kd-board .kb-shelf');
  ok('학생 차시: 결과물 벽이 그 자리에 — 옛 ohdlet 글 보임, 남의 반·지운 글 안 보임', /옛 글/.test(await boardText()) && !/3반 글|지운 글/.test(await boardText()), await boardText());
  ok('학생 차시: [넓게 보기] → k/board.html', (await sp.getAttribute('.kd-tool__slot a', 'href')) === '/k/board.html?lesson=L1&block=bd1');
  await sp.click('.kd-board [data-add=""]');
  await sp.waitForSelector('#kb-compose[open]', { timeout: 5000 });
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await sp.setInputFiles('#kb-file', { name: 'work.png', mimeType: 'image/png', buffer: PNG });
  await sp.waitForSelector('#kb-prev img', { timeout: 5000 });
  await sp.fill('#kb-sub', '내 생각'); await sp.fill('#kb-text', '반복문이 좋아요');
  await sp.click('#kb-send');
  await sp.waitForFunction(() => [...document.querySelectorAll('.kb-tile__sub')].some(x => x.textContent.includes('내 생각')), null, { timeout: 15000 });
  const findMine = async () => { let m = null; await env.withSecurityRulesDisabled(async c => { const { getDocs, collection, query, where } = await import('firebase/firestore'); m = (await getDocs(query(collection(c.firestore(), 'posts'), where('studentId', '==', 'StuA')))).docs.map(d => ({ id: d.id, ...d.data() }))[0]; }); return m; };
  const mine = await until(findMine, 10000);
  ok('올리기 창: 사진+제목+설명 → ohdlet 과 같은 형식(boardKey·학년·반·번역 필드·이름·번호·사진 base64), 창 닫힘', mine?.boardKey === '1-2 정보__S중__g1__c2' && mine.grade === '1' && mine.group === '2' && mine.classTitle === '1-2 정보' && mine.subKo === '내 생각' && mine.subEn === '[en] 내 생각' && mine.msgZh === '[zh-cn] 반복문이 좋아요' && mine.name === '김학생' && mine.num === '3' && mine.deleted === false && mine.imgs?.length === 1 && mine.imgs[0].startsWith('data:image/jpeg') && !(await sp.$('#kb-compose[open]')), JSON.stringify({ ...mine, imgs: mine?.imgs?.map(x => x.slice(0, 30)) }));
  const myTile = `.kb-tile[data-post="${mine.id}"]`;
  ok('벽: 내 타일에 사진이 크게 · 내 것 표시', !!(await sp.$(`${myTile} .kb-tile__img img`)) && /내 것/.test(await sp.textContent(`${myTile} .kb-tile__meta`)));
  await sp.click(`${myTile} [data-like]`);
  await until(async () => (await read('posts/' + mine.id))?.likes === 1, 8000);
  ok('좋아요: 타일에서 바로 1, 눌린 상태', (await read('posts/' + mine.id)).likes === 1 && (await sp.getAttribute(`${myTile} [data-like]`, 'aria-pressed')) === 'true');
  await sp.click(`${myTile} .kb-tile__open`);
  await sp.waitForSelector('#kb-detail[open] h2', { timeout: 5000 });
  ok('타일 누르면 크게: 제목·사진·설명·고치기·지우기(내 글)', (await sp.textContent('#kb-detail h2')) === '내 생각' && !!(await sp.$('#kb-detail .kb-dlg__imgs img')) && !!(await sp.$('#kb-detail [data-edit]')));
  await sp.fill('#kb-detail [data-cform] input', '저도요!'); await sp.press('#kb-detail [data-cform] input', 'Enter');
  await sp.waitForFunction(() => document.querySelector('#kb-detail .kb-cm li')?.textContent.includes('저도요!'), null, { timeout: 10000 });
  await until(async () => (await read('posts/' + mine.id))?.commentCount === 1, 8000);
  await sp.waitForFunction(id => /1/.test(document.querySelector(`.kb-tile[data-post="${id}"] [data-open].kb-cnt`)?.textContent || ''), mine.id, { timeout: 8000 }).catch(() => {});
  ok('댓글: 크게 보기 창 안에서 · 쓰면 바로 보이고 칸은 비움 · 타일 댓글 수 1', (await read('posts/' + mine.id)).commentCount === 1 && (await sp.inputValue('#kb-detail [data-cform] input')) === '' && /1/.test(await sp.textContent(`${myTile} [data-open].kb-cnt`)));
  await sp.click('#kb-detail [data-close]');
  await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'posts/PN1'), { classTitle: '1-2 정보', boardKey: '1-2 정보__S중__g1__c2', grade: '1', group: '2', name: '친구', num: '9', studentId: 'StuY', subKo: '방금 쓴 글', msgKo: '', imgs: [], likes: 0, commentCount: 0, deleted: false, createdAt: new Date(), updatedAt: new Date() }); });
  await sp.waitForFunction(() => document.querySelector('.kd-board').textContent.includes('방금 쓴 글'), null, { timeout: 10000 });
  const firstRow = await sp.$$eval('.kb-wall__col', cs => cs.map(c => c.querySelector('.kb-tile__sub')?.textContent || '').filter(Boolean));
  ok('실시간: 친구 글이 새로고침 없이 · 새 글부터 가로로(첫 줄 방금 쓴 글 → 내 생각 → 옛 글) · 남의 글 크게 보기엔 고치기 없음', firstRow.length >= 2 && JSON.stringify(firstRow) === JSON.stringify(['방금 쓴 글', '내 생각', '옛 글'].slice(0, firstRow.length)), JSON.stringify(firstRow)); // 단 수는 폭 따라(왼쪽 차시 목록이 있으면 2단)
  if (SHOT) await sp.locator('.kd-board').screenshot({ path: SHOT + '/board-inline.png' });
  await sp.click('.kb-tile[data-post="PN1"] .kb-tile__open'); await sp.waitForSelector('#kb-detail[open] h2', { timeout: 5000 });
  ok('남의 글 크게 보기: 고치기·지우기 없음', !(await sp.$('#kb-detail [data-edit]')) && !(await sp.$('#kb-detail [data-del]')));
  await sp.click('#kb-detail [data-like]');
  await until(async () => (await read('posts/PN1'))?.likes === 1, 8000);
  ok('남의 글 좋아요(크게 보기 창에서, 규칙 통과)', (await read('posts/PN1')).likes === 1);
  await sp.click('#kb-detail [data-close]');
  await sp.click(`${myTile} .kb-tile__open`); await sp.waitForSelector('#kb-detail[open] [data-edit]', { timeout: 5000 });
  if (SHOT) await sp.locator('#kb-detail').screenshot({ path: SHOT + '/board-detail.png' });
  await sp.click('#kb-detail [data-edit]');
  await sp.waitForSelector('#kb-compose[open]', { timeout: 5000 });
  ok('고치기: 올리기 창에 원래 글·사진', (await sp.inputValue('#kb-sub')) === '내 생각' && await sp.locator('#kb-prev img').count() === 1);
  await sp.fill('#kb-text', '반복문이 제일 좋아요'); await sp.click('#kb-send');
  await until(async () => (await read('posts/' + mine.id))?.msgKo === '반복문이 제일 좋아요', 10000);
  ok('고치기: 같은 글이 바뀜(번역도 다시, 사진 그대로)', (await read('posts/' + mine.id)).msgEn === '[en] 반복문이 제일 좋아요' && (await read('posts/' + mine.id)).imgs.length === 1);
  await sp.click(`${myTile} .kb-tile__open`); await sp.waitForSelector('#kb-detail[open] [data-del]', { timeout: 5000 });
  sp.once('dialog', dlg => dlg.accept());
  await sp.click('#kb-detail [data-del]');
  await until(async () => (await read('posts/' + mine.id))?.deleted === true, 8000);
  await sp.waitForFunction(id => !document.querySelector(`.kb-tile[data-post="${id}"]`) && !document.querySelector('#kb-detail[open]'), mine.id, { timeout: 8000 });
  ok('지우기: ohdlet 과 같이 deleted 표시, 벽에서 사라지고 창 닫힘', true);
  await sp.evaluate(() => localStorage.setItem('ohinfo_lang', 'en'));
  await sp.goto('http://localhost:8099/k/board.html?lesson=L1&block=bd1');
  await sp.waitForSelector('.kb-tile', { timeout: 20000 });
  ok('넓게 보기(영어): 블록 제목·옛 글 영어', (await sp.textContent('h1')) === 'My idea' && /Old post/.test(await sp.textContent('#board')) && /Add/.test(await sp.textContent('[data-add=""]')), await sp.textContent('#board'));
  // 칸 색·칼럼형(사용자 2026-11-30: 해상도에 맞게 칸 수, 칸마다 색, 칼럼 구분)
  await env.withSecurityRulesDisabled(async c => { const db = c.firestore();
    const base = { classTitle: '1-2 정보', boardKey: '1-2 정보__S중__g1__c2', grade: '1', group: '2', num: '1', msgKo: '설명 글', imgs: [], likes: 0, commentCount: 0, pinned: false, deleted: false, createdAt: new Date(), updatedAt: new Date() };
    for (let i = 0; i < 9; i++) await setDoc(doc(db, 'posts/PC' + i), { ...base, name: '학생' + i, studentId: 'S' + i, subKo: '결과물 ' + i, subEn: 'Work ' + i, column: i % 3 === 0 ? '아이디어' : i % 3 === 1 ? '질문' : '느낀 점' });
  });
  await sp.setViewportSize({ width: 1600, height: 1000 });
  await sp.reload(); await sp.waitForSelector('.kb-tile', { timeout: 20000 });
  ok('넓게 보기: 큰 화면에선 칸이 늘어남(1600px → 5칸 이상)', await sp.evaluate(() => document.querySelectorAll('.kb-wall__col').length >= 5), await sp.evaluate(() => document.querySelectorAll('.kb-wall__col').length));
  ok('칸 색: 학생마다 다른 옅은 색', await sp.evaluate(() => new Set([...document.querySelectorAll('.kb-tile')].map(t => t.style.getPropertyValue('--t'))).size >= 4));
  if (SHOT) await sp.screenshot({ path: SHOT + '/board-wide.png' });
  await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'classes/K2'), { boardLayout: 'columns', columns: ['아이디어', '질문', '느낀 점'] }, { merge: true }); });
  await sp.reload(); await sp.waitForSelector('.kb-shelf__col', { timeout: 20000 });
  ok('칼럼형: 칼럼이 화면 폭을 나눠 채우고, 칼럼마다 색이 다름', await sp.evaluate(() => { const box = document.querySelector('.kb-shelf'), cs = [...box.querySelectorAll('.kb-shelf__col')];
    const sum = cs.reduce((a, c) => a + c.getBoundingClientRect().width, 0); return cs.length >= 3 && sum > box.clientWidth * 0.85 && box.scrollWidth <= box.clientWidth + 1 && new Set(cs.map(c => c.style.getPropertyValue('--ct'))).size === cs.length; }));
  if (SHOT) await sp.screenshot({ path: SHOT + '/board-columns.png' });
  await env.withSecurityRulesDisabled(async c => { const db = c.firestore(); await setDoc(doc(db, 'classes/K2'), { boardLayout: 'free' }, { merge: true });
    for (let i = 0; i < 9; i++) await setDoc(doc(db, 'posts/PC' + i), { deleted: true }, { merge: true }); });
  await sp.setViewportSize({ width: 1280, height: 800 });
  await sp.evaluate(() => localStorage.setItem('ohinfo_lang', 'ko'));
  // 옛 ohdlet 화면에서도 같은 게시판·글
  await sp.goto('http://localhost:8099/ohdlet.html?board=1-2+%EC%A0%95%EB%B3%B4&school=S%EC%A4%91&grade=1&group=2');
  // 테스트용 firebase-config 는 로그인을 기다리느라(top-level await) load 뒤에 window.onload 가 걸린다 — 운영처럼 한 번 불러 준다
  await sp.waitForFunction(() => typeof window.onload === 'function' && document.readyState === 'complete', null, { timeout: 20000 });
  await sp.evaluate(() => { if (document.getElementById('step2')?.classList.contains('hidden')) window.onload(); });
  await sp.waitForFunction(() => !document.getElementById('step2')?.classList.contains('hidden'), null, { timeout: 20000 });
  await sp.waitForFunction(() => document.getElementById('display')?.textContent.includes('방금 쓴 글'), null, { timeout: 15000 });
  ok('옛 ohdlet: 같은 게시판에 kaká 에서 쓴 글·옛 글이 같이 보임', (await sp.evaluate(() => document.getElementById('f_class')?.value)) === '1-2 정보' && /옛 글/.test(await sp.textContent('#display')));

  // ── AI 실험실 ──
  await tp.goto('http://localhost:8098/k/lesson.html?id=L2');
  await tp.waitForSelector('.kb-tool__boards select', { timeout: 20000 });
  const aopts = await tp.$$eval('.kb-tool__boards select', ss => ss.map(s => [s.dataset.cls, [...s.options].map(o => o.textContent)]));
  ok('편집기: AI 실험실도 반마다 그 반 수업만(학년 전체 포함, 다른 학교·끝난 수업 빼고)',
    JSON.stringify(aopts) === JSON.stringify([['2', ['비움(이 반에는 안 보임)', '1학년 연습 · 학년 전체', '가위바위보 2반']], ['3', ['비움(이 반에는 안 보임)', '1학년 연습 · 학년 전체', '가위바위보 3반']]]), JSON.stringify(aopts));
  await tp.selectOption('.kb-tool__boards select[data-cls="2"]', { label: '가위바위보 2반' });
  const d2 = await until(async () => { const x = await read('docs/D2'); return x?.blocks?.[0]?.data?.labs?.['2'] && x; }, 15000);
  ok('편집기: 2반에 가위바위보 2반 → labs 로 저장', d2?.blocks[0].data.labs['2'].id === 'A2' && !d2.blocks[0].data.boards, JSON.stringify(d2?.blocks?.[0]?.data));
  const a2 = await call('StuA', { action: 'doc', lessonId: 'L2' });
  ok('서버: 2반 학생은 lab 하나만(labs 없음), 3반은 블록 없음', a2.doc?.blocks?.[0]?.data?.lab?.id === 'A2' && !a2.doc.blocks[0].data.labs && !(await call('StuB', { action: 'doc', lessonId: 'L2' })).doc.blocks.length);
  await sp.goto('http://localhost:8099/k/#lesson=L2');
  await sp.waitForSelector('.kd-tool__slot a', { timeout: 15000 });
  ok('학생: [열기] → ailab.html?as=A2 (&from=차시)', (await sp.getAttribute('.kd-tool__slot a', 'href')) === '/ailab.html?as=A2&from=L2');
  await sp.goto(new URL(await sp.getAttribute('.kd-tool__slot a', 'href'), sp.url()).href); // [열기]는 노트 안에 펼침 — 도구 화면은 주소로 직접
  const chosen = await until(() => sp.evaluate(() => sessionStorage.getItem('ailab_as')), 20000);
  ok('AI 실험실: 모둠이 있는 다른 수업(1학년 연습)이 아니라 [열기]한 수업으로 들어감', chosen === 'A2', String(chosen));

  // ── 코랩 ──
  await tp.goto('http://localhost:8098/k/lesson.html?id=L3');
  await tp.waitForSelector('.kb-tool', { timeout: 20000 });
  ok('편집기: 코랩 블록 안내(학생이 자기 노트북 만들어 제출), 고르기·시작 파일 칸 없음', /공유 링크를 붙여 넣어 제출/.test(await tp.textContent('.kb-tool')) && !(await tp.isVisible('.kb-tool__boards')) && !(await tp.isVisible('.kb-tool__sb3')));
  await sp.goto('http://localhost:8099/k/#lesson=L3');
  await sp.waitForSelector('.kd-tool__slot a', { timeout: 15000 });
  ok('학생: [열기] → /k/colab.html', (await sp.getAttribute('.kd-tool__slot a', 'href')) === '/k/colab.html?lesson=L3&block=cb1', await sp.getAttribute('.kd-tool__slot a', 'href'));
  await sp.goto(new URL(await sp.getAttribute('.kd-tool__slot a', 'href'), sp.url()).href); // [열기]는 노트 안에 펼침 — 도구 화면은 주소로 직접
  await sp.waitForSelector('#open', { timeout: 15000 });
  ok('코랩: 새 노트북 열기는 새 탭 colab #create=true', (await sp.getAttribute('#open', 'href')) === 'https://colab.research.google.com/#create=true' && (await sp.getAttribute('#open', 'target')) === '_blank');
  await sp.fill('#url', 'https://example.com/notebook');
  await sp.click('#send');
  ok('코랩: 코랩 링크가 아니면 안 받음', /공유 링크가 아닙니다/.test(await sp.textContent('#msg')) && !(await read('work/StuA_L3_cb1')));
  const bad = await call('StuA', { action: 'colab-submit', lessonId: 'L3', blockId: 'cb1', url: 'https://colab.research.google.com.evil.com/drive/1234567890ab' });
  ok('서버: 비슷한 가짜 주소도 400', bad.badUrl === true, JSON.stringify(bad));
  const U1 = 'https://colab.research.google.com/drive/1AbCdEfGhIjKlMnOp?usp=sharing', U2 = 'https://colab.research.google.com/drive/1ZyXwVuTsRqPoNm';
  await sp.fill('#url', U1); await sp.click('#send');
  await sp.waitForFunction(() => /제출했습니다/.test(document.getElementById('msg').textContent), null, { timeout: 15000 });
  await sp.fill('#url', U2); await sp.click('#send');
  await sp.waitForFunction(u => document.querySelector('#mine a')?.href === u, U2, { timeout: 15000 });
  const cw = await read('work/StuA_L3_cb1');
  ok('코랩: 두 번 제출 → work 는 마지막 링크, 제출 2번, 기록 2개 보임', cw?.url === U2 && cw.tool === 'colab' && cw.saves === 2 && (await sp.$$('.hist li')).length === 2, JSON.stringify(cw));
  if (SHOT) await sp.locator('main').screenshot({ path: SHOT + '/colab-student.png' });
  await sp.reload(); await sp.waitForSelector('#mine a', { timeout: 15000 });
  ok('코랩: 다시 열면 낸 노트북이 보이고 버튼은 다시 제출', (await sp.getAttribute('#mine a', 'href')) === U2 && (await sp.textContent('#send')) === '다시 제출');
  await tp.goto('http://localhost:8098/k/work.html?lesson=L3');
  await tp.waitForSelector('[data-stu="StuA"]', { timeout: 20000 });
  await tp.waitForFunction(() => /제출함/.test(document.querySelector('[data-stu="StuA"]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {}); // 줄이 먼저 그려지고 작업은 나중에 채워진다
  ok('선생님 학생 작업: 코랩 제출함 표시', /제출함/.test(await tp.textContent('[data-stu="StuA"]')));
  await tp.click('[data-stu="StuA"]');
  await tp.waitForSelector('#view a.k-btn--primary', { timeout: 10000 });
  await until(async () => (await tp.$$('#hist a')).length === 2, 10000);
  ok('선생님 학생 작업: 노트북 열기 링크 + 제출 기록 2개', (await tp.getAttribute('#view a.k-btn--primary', 'href')) === U2 && (await tp.$$('#hist a')).length === 2);
  if (SHOT) await tp.locator('#view').screenshot({ path: SHOT + '/colab-teacher.png' });
  ok('선생님 학생 작업: 보고서는 탭으로 따로 없고(코랩 하나뿐), 줄에 "보고서 냄/없음", 익명 응답 줄 없음', !(await tp.$('.k-tab[data-tool="rp3"]')) && /보고서 냄/.test(await tp.textContent('[data-stu="StuA"]'))
    && /아직 없음 · 보고서 없음/.test(await tp.textContent('[data-stu="StuB"]')) && (await tp.$$('.who li')).length === 2 && /보고서 1명 냄/.test(await tp.textContent('.sum')), await tp.textContent('.who'));
  await tp.waitForSelector('#repsec .fc-ans', { timeout: 10000 });
  ok('선생님 학생 작업: 노트북 링크 아래에 보고서 답이 문항별로 같이 보임', await tp.evaluate(() => { const t = document.getElementById('repsec').textContent;
    return !!document.querySelector('#view a.k-btn--primary') && document.querySelectorAll('#repsec .fc-ans').length === 2 && t.includes('결과 해석') && t.includes('정확도 0.89라서 잘 맞힌다') && !!document.querySelector('#repsec .fc-ans a[href^="https://drive.google.com/"]'); }));
  await tp.click('[data-stu="StuB"]'); await tp.waitForSelector('#repsec');
  ok('선생님 학생 작업: 보고서 안 낸 학생은 "아직 낸 보고서가 없습니다"', /아직 낸 보고서가 없습니다/.test(await tp.textContent('#repsec')));
  if (SHOT) await tp.locator('#view').screenshot({ path: SHOT + '/report-teacher.png' });

  // ── 앱 인벤터 ──
  const AIA = new URL('../ohinfo/public/vibe/aia/samples/rock-paper-scissors.aia', import.meta.url).pathname;
  await tp.goto('http://localhost:8098/k/lesson.html?id=L4');
  await tp.waitForSelector('.kb-tool', { timeout: 20000 });
  ok('편집기: 앱 인벤터 블록 안내(.aia 올려 실행·제출)', /\.aia 로 내보내 올리면/.test(await tp.textContent('.kb-tool')));
  await sp.goto('http://localhost:8099/k/#lesson=L4');
  await sp.waitForSelector('.kd-tool__slot a', { timeout: 15000 });
  ok('학생: [열기] → /k/aia.html', (await sp.getAttribute('.kd-tool__slot a', 'href')) === '/k/aia.html?lesson=L4&block=ai1');
  await sp.goto(new URL(await sp.getAttribute('.kd-tool__slot a', 'href'), sp.url()).href); // [열기]는 노트 안에 펼침 — 도구 화면은 주소로 직접
  await sp.waitForSelector('#send', { timeout: 15000 });
  ok('앱 인벤터: 처음엔 제출 버튼이 꺼져 있음', await sp.isDisabled('#send'));
  ok('앱 인벤터 코드: 열기는 코드 로그인 화면, 코드가 없으면 등록 칸', (await sp.getAttribute('.acts a', 'href')) === 'https://code.appinventor.mit.edu/' && await sp.isVisible('#code-in'));
  await sp.fill('#code-in', 'loss eat - non-foil'); await sp.click('#code-form button');
  ok('앱 인벤터 코드: 대충 써도 LOSS-EAT-NON-FOIL 로 등록 → 네 조각 버튼', await until(async () => JSON.stringify(await sp.$$eval('.code__part', b => b.map(x => x.textContent))) === '["LOSS","EAT","NON","FOIL"]', 8000) && (await read('ai2_codes/StuA'))?.code === 'LOSS-EAT-NON-FOIL');
  const badc = await call('StuA', { action: 'aicode-set', lessonId: 'L4', blockId: 'ai1', code: 'abc' });
  ok('서버: 코드 모양이 다르면 400', badc.badCode === true);
  let denied = false; try { await getDoc(doc(env.authenticatedContext('x', { email: 'stua@ohinfo.local' }).firestore(), 'ai2_codes/StuA')); } catch { denied = true; }
  ok('규칙: 학생 브라우저는 ai2_codes 를 못 읽음(서버로 자기 것만)', denied);
  await sp.setInputFiles('#file', { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('nope') });
  ok('앱 인벤터: .aia 가 아니면 안 받음', /\.aia 파일만/.test(await sp.textContent('#msg')));
  await sp.setInputFiles('#file', AIA);
  await sp.waitForFunction(() => /컴포넌트/.test(document.getElementById('stat').textContent), null, { timeout: 20000 });
  const stat1 = await sp.textContent('#stat');
  const phone = await sp.frameLocator('#run').locator('#phone-screen button').count();
  ok('앱 인벤터: 올리면 실행기 안에서 바로 실행(버튼이 보임) + 화면·컴포넌트·블록 수', phone > 0 && /블록 [1-9]/.test(stat1), `${phone} ${stat1}`);
  if (SHOT) await sp.locator('main').screenshot({ path: SHOT + '/aia-student.png' });
  await sp.click('#send');
  await sp.waitForFunction(() => /제출했습니다/.test(document.getElementById('msg').textContent), null, { timeout: 20000 });
  const aw = await read('work/StuA_L4_ai1');
  const asset = aw && await read('scratch_assets/' + aw.file);
  ok('앱 인벤터: 제출 → work(file=MD5.aia, 통계) + 파일은 scratch_assets 에', /^[a-f0-9]{32}\.aia$/.test(aw?.file || '') && aw.tool === 'appinventor' && aw.stats.components > 0 && asset?.bytes === readFileSync(AIA).length, JSON.stringify(aw));
  const again = await call('StuA', { action: 'aia-submit', lessonId: 'L4', blockId: 'ai1', file: aw.file, name: 'again.aia', stats: { components: 'x', sensors: ['<b>', 'Clock'], types: { '<x>': 3 } } });
  const aw2 = await read('work/StuA_L4_ai1');
  ok('서버: 같은 파일은 다시 안 올려도 제출됨(중복 저장 없음), 통계는 정리됨', !again.missing && aw2.saves === 2 && aw2.stats.components === 0 && JSON.stringify(aw2.stats.sensors) === '["b","Clock"]', JSON.stringify(again) + JSON.stringify(aw2.stats));
  ok('서버: 새 파일인데 내용이 없으면 {missing}, 남의 파일은 못 받음',
    (await call('StuA', { action: 'aia-submit', lessonId: 'L4', blockId: 'ai1', file: '0'.repeat(32) + '.aia' })).missing === true
    && (await call('StuB', { action: 'aia-file', lessonId: 'L4', blockId: 'ai1', file: aw.file })).error);
  await sp.reload();
  await sp.waitForFunction(() => /실행하는 중/.test(document.getElementById('msg')?.textContent || ''), null, { timeout: 20000 });
  ok('앱 인벤터: 다시 열면 마지막 제출을 실행, 기록 2개, 버튼은 다시 제출', (await sp.$$('.hist li button')).length === 2 && (await sp.textContent('#send')) === '다시 제출' && (await sp.frameLocator('#run').locator('#phone-screen button').count()) > 0);
  { // 제출칸 안(embed): 칸 높이에 맞춤 — 페이지 스크롤 없음, 실행기는 남은 높이 전부, 설명은 따로 스크롤
    const vs = sp.viewportSize(); await sp.setViewportSize({ width: 1000, height: 760 });
    await sp.goto(sp.url() + '&embed=1'); await sp.waitForSelector('#run', { timeout: 15000 }); await sp.waitForTimeout(400);
    const eg = await sp.evaluate(() => ({ sh: document.scrollingElement.scrollHeight, ih: innerHeight, run: document.getElementById('run').getBoundingClientRect().height }));
    ok('앱 인벤터(제출칸 안): 페이지 스크롤 없이 실행기가 높이 가득', eg.sh <= eg.ih + 1 && eg.run > eg.ih - 110, JSON.stringify(eg));
    if (SHOT) await sp.screenshot({ path: SHOT + '/aia-stu-embed.png' });
    // 실행기 안에 .aia 를 끌어다 놓으면 → 페이지가 받아 실행하고 위 줄에 [다시 제출]이 바로 뜬다
    const b64 = (await import('node:fs')).readFileSync(AIA).toString('base64');
    await sp.frames().find(f => f.url().includes('/kaka/aia/run.html')).evaluate(b64 => {
      const u = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), dt = new DataTransfer(); dt.items.add(new File([u], 'dropped.aia'));
      document.querySelector('#phone-screen').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, b64);
    await sp.waitForFunction(() => !document.getElementById('send2').hidden, null, { timeout: 15000 }).catch(() => {});
    ok('앱 인벤터: 실행기에 끌어다 놓으면 실행 + 위 줄에서 바로 제출 가능', /dropped\.aia/.test(await sp.textContent('#runst')) && await sp.isVisible('#send2') && !(await sp.isDisabled('#send')), await sp.textContent('#runst'));
    if (SHOT) await sp.screenshot({ path: SHOT + '/aia-stu-drop.png' });
    await sp.setViewportSize(vs);
  }
  await tp.goto('http://localhost:8098/k/work.html?lesson=L4');
  await tp.waitForSelector('[data-stu="StuA"]', { timeout: 20000 });
  await tp.waitForFunction(() => /컴포넌트/.test(document.querySelector('[data-stu="StuA"]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
  ok('선생님 학생 작업: 컴포넌트·센서 수', /컴포넌트 0 · 센서 2/.test(await tp.textContent('[data-stu="StuA"]')), await tp.textContent('[data-stu="StuA"]'));
  await tp.click('[data-stu="StuA"]');
  await tp.waitForFunction(() => /실행 중/.test(document.getElementById('astate')?.textContent || ''), null, { timeout: 20000 });
  await until(async () => (await tp.inputValue('#aicode-in')) === 'LOSS-EAT-NON-FOIL', 8000);
  ok('선생님 학생 작업: 앱 인벤터 코드 보임', (await tp.inputValue('#aicode-in')) === 'LOSS-EAT-NON-FOIL');
  await tp.fill('#aicode-in', 'bane-cray-bohr-arab'); await tp.click('#aicode button');
  const tc = await until(async () => { const x = await read('ai2_codes/StuA'); return x?.code === 'BANE-CRAY-BOHR-ARAB' && x; }, 8000);
  ok('선생님 학생 작업: 코드 고쳐 저장(by teacher)', tc?.by === 'teacher', JSON.stringify(tc));
  ok('선생님 학생 작업: 학생 앱을 실행기에서 바로 실행', (await tp.frameLocator('#aed').locator('#phone-screen button').count()) > 0);
  if (SHOT) await tp.locator('#view').screenshot({ path: SHOT + '/aia-teacher.png' });
  // 시험 점수 확인의 제출물 창: 한 학생만 끼워 보기(머리·반·학생 목록 없이 바로 실행)
  await tp.goto('http://localhost:8098/k/work.html?lesson=L4&block=ai1&stu=StuA&embed=1');
  await tp.waitForFunction(() => /실행 중/.test(document.getElementById('astate')?.textContent || ''), null, { timeout: 20000 });
  ok('끼워 보기(embed): 머리·학생 목록 숨김, 그 학생 앱 바로 실행', !(await tp.isVisible('.k-header')) && !(await tp.isVisible('.who')) && (await tp.frameLocator('#aed').locator('#phone-screen button').count()) > 0);
  if (SHOT) await tp.screenshot({ path: SHOT + '/aia-embed.png' });

  // ── 확인 문제 ──
  await tp.goto('http://localhost:8098/k/lesson.html?id=L5');
  await tp.waitForSelector('.kb-quiz', { timeout: 20000 });
  await tp.click('.kb-quiz button:has-text("+ 문제")');
  const q1 = tp.locator('.kb-q').nth(0);
  await q1.locator('input[placeholder="문제"]').fill('2 + 3 < 6 은 참일까?');
  await q1.locator('input[placeholder="보기 1"]').fill('참'); await q1.locator('input[placeholder="보기 2"]').fill('거짓'); await q1.locator('input[placeholder="보기 3"]').fill('모름');
  await q1.locator('input[type=radio]').nth(0).check();
  await q1.locator('input[placeholder^="해설"]').fill('5 < 6 이므로 참');
  await tp.click('.kb-quiz button:has-text("+ 문제")');
  const q2 = tp.locator('.kb-q').nth(1);
  await q2.locator('select').selectOption('sa');
  await q2.locator('input[placeholder="문제"]').fill('우리나라 수도는?');
  await q2.locator('input[placeholder^="정답"]').fill('서울|서울시');
  await q2.locator('input[placeholder="문제"]').press('Enter'); // Editor.js 가 새 블록을 만들지 않아야
  const d5 = await until(async () => { const x = await read('docs/D5'); const qs = x?.blocks?.[0]?.data?.questions; return qs?.length === 2 && qs[1].answer === '서울|서울시' && x; }, 15000);
  const qs5 = d5?.blocks?.[0]?.data?.questions || [];
  ok('편집기: 객관식(보기 3·정답 1번·해설)·단답형(정답 둘) 저장, 글은 HTML로, 빈 보기 빠짐', qs5[0]?.q === '2 + 3 &lt; 6 은 참일까?' && JSON.stringify(qs5[0].options) === '["참","거짓","모름"]' && qs5[0].answer === 0 && qs5[1].type === 'sa' && d5.blocks.length === 1, JSON.stringify(d5?.blocks));
  if (SHOT) await tp.locator('.kb-tool').screenshot({ path: SHOT + '/quiz-editor.png' });
  const [Q1, Q2] = qs5.map(x => x.id);
  await env.withSecurityRulesDisabled(async c => { const { updateDoc } = await import('firebase/firestore'); await updateDoc(doc(c.firestore(), 'docs/D5'), { 'tr.en.qb1': { src: 'x', data: { tool: 'quiz', title: 'Review', desc: '', questions: [{ id: Q1, type: 'mc', q: 'Is 2 + 3 &lt; 6 true?', options: ['True', 'False', 'Not sure'], explain: 'Because 5 &lt; 6' }, { id: Q2, type: 'sa', q: 'Capital?', explain: '' }] } } }); });
  const qd = await call('StuA', { action: 'doc', lessonId: 'L5' });
  ok('서버: 학생 문서에는 정답·해설 없음(번역본도)', !JSON.stringify(qd.doc).includes('서울시') && !JSON.stringify(qd.doc).includes('answer') && !JSON.stringify(qd.doc).includes('5 &lt; 6 이므로') && !JSON.stringify(qd.doc.tr).includes('Because') && qd.doc.blocks[0].data.questions.length === 2, JSON.stringify(qd.doc));
  await sp.goto('http://localhost:8099/k/#lesson=L5');
  await sp.waitForSelector('.kd-q [data-check]', { timeout: 15000 });
  const li1 = sp.locator('.kd-q').nth(0), li2 = sp.locator('.kd-q').nth(1);
  await li1.locator('[data-check]').click();
  ok('학생: 고르지 않고 확인 → 고르라는 말', /답을 고르거나/.test(await li1.locator('.kd-q__res').textContent()));
  await li1.locator('input[value="1"]').check(); await li1.locator('[data-check]').click();
  await until(async () => /틀렸습니다/.test(await li1.locator('.kd-q__res').textContent()), 10000);
  ok('학생: 틀리면 틀렸습니다 · 정답 보기 · 해설', /틀렸습니다 · 1번째 · 정답: 참/.test(await li1.locator('.kd-q__res').textContent()) && /이므로 참/.test(await li1.locator('.kd-q__explain').textContent()), await li1.locator('.kd-q__res').textContent());
  await li1.locator('input[value="0"]').check(); await li1.locator('[data-check]').click();
  await until(async () => /맞았습니다/.test(await li1.locator('.kd-q__res').textContent()), 10000);
  ok('학생: 다시 풀어 맞으면 맞았습니다 · 2번째', /맞았습니다 · 2번째/.test(await li1.locator('.kd-q__res').textContent()));
  await li2.locator('input').fill(' 서울 시 '); await li2.locator('input').press('Enter');
  await until(async () => /맞았습니다/.test(await li2.locator('.kd-q__res').textContent()), 10000);
  ok('학생: 단답형은 띄어쓰기 무시하고 정답 여러 개 중 하나면 맞음(Enter 로 확인)', /맞았습니다/.test(await li2.locator('.kd-q__res').textContent()));
  if (SHOT) await sp.locator('.kd-tool').screenshot({ path: SHOT + '/quiz-student.png' });
  const qw = await read('work/StuA_L5_qb1');
  ok('서버: work 에 문제별 답·맞음·시도·처음 맞음, 2/2', qw?.tool === 'quiz' && qw.right === 2 && qw.total === 2 && qw.answers[Q1].tries === 2 && qw.answers[Q1].firstCorrect === false && qw.answers[Q2].correct === true, JSON.stringify(qw));
  await sp.reload(); await sp.waitForSelector('.kd-q__res.is-right', { timeout: 15000 });
  ok('학생: 다시 열어도 고른 답·결과·해설이 남음', (await sp.locator('.kd-q').nth(0).locator('input[value="0"]').isChecked()) && /맞았습니다 · 2번째/.test(await sp.locator('.kd-q__res').nth(0).textContent()) && /이므로 참/.test(await sp.locator('.kd-q__explain').nth(0).textContent()));
  const en = await call('StuB', { action: 'quiz-check', lessonId: 'L5', blockId: 'qb1', qid: Q1, value: 0, lang: 'en' });
  const badq = await call('StuB', { action: 'quiz-check', lessonId: 'L5', blockId: 'qb1', qid: Q1, value: 7 });
  ok('서버: 영어로 풀면 영어 해설, 없는 보기는 400', en.correct === true && en.explain === 'Because 5 &lt; 6' && en.answer === 0 && badq.error, JSON.stringify(en));
  await tp.goto('http://localhost:8098/k/work.html?lesson=L5');
  await tp.waitForSelector('[data-stu="StuA"]', { timeout: 20000 });
  ok('선생님 학생 작업: 2/2 맞음', /2\/2 맞음/.test(await tp.textContent('[data-stu="StuA"]')));
  await tp.click('[data-stu="StuA"]');
  await tp.waitForSelector('.qz-view', { timeout: 10000 });
  const qv = await tp.textContent('#view');
  ok('선생님 학생 작업: 문제마다 학생 답·맞음·시도·정답, 처음엔 틀림 표시', /처음에 맞힌 것 1개/.test(qv) && /맞음 · 1\. 참 · 2번 시도 \(처음엔 틀림\)/.test(qv) && /정답: 서울\|서울시/.test(qv), qv);
  if (SHOT) await tp.locator('#view').screenshot({ path: SHOT + '/quiz-teacher.png' });

  // ── 진행 표시·현황판 ──
  const l5 = await read('course_lessons/L5');
  ok('편집기: 저장하면 차시에 세는 도구 블록 목록(tools)', JSON.stringify(l5?.tools) === '["qb1"]', JSON.stringify(l5?.tools));
  await env.withSecurityRulesDisabled(async c => { const { updateDoc } = await import('firebase/firestore'); await updateDoc(doc(c.firestore(), 'course_lessons/L4'), { tools: ['ai1'] }); });
  const tdA = await call('StuA', { action: 'today' }), tdB = await call('StuB', { action: 'today' });
  const pr = (td, id) => td.courses[0].lessons.find(l => l.id === id)?.progress;
  ok('서버 today: 다 맞힌 확인 문제·제출한 앱 = 끝, 안 한 학생은 안 들어옴, 셀 블록 없는 차시는 표시 없음',
    pr(tdA, 'L5') === 'done' && pr(tdA, 'L4') === 'done' && pr(tdB, 'L5') === 'doing' && pr(tdB, 'L4') === 'none' && pr(tdA, 'L1') === null, JSON.stringify(tdA.courses[0].lessons.map(l => [l.id, l.progress])) + JSON.stringify(tdB.courses[0].lessons.map(l => [l.id, l.progress])));
  await sp.goto('http://localhost:8099/k/');
  await sp.waitForSelector('.side a[href="#lesson=L5"]', { state: 'attached', timeout: 15000 });
  ok('학생 왼쪽 차시 목록: 끝낸 차시에 끝 표시', await sp.locator('.side a[href="#lesson=L5"] .k-done').count() === 1 && await sp.locator('.side a[href="#lesson=L1"] .k-done').count() === 0);
  await sp.goto('http://localhost:8099/k/#lesson=L4');
  await sp.waitForSelector('.kd-tool .kd-state', { timeout: 15000 });
  ok('학생 차시: 도구 카드 머리에 끝', (await sp.textContent('.kd-tool .kd-state')) === '끝');
  await tp.goto('http://localhost:8098/k/live.html?lesson=L5');
  await tp.waitForSelector('.grid td.st', { timeout: 20000 });
  const stA = () => tp.getAttribute('tr[data-stu="StuA"] td.st', 'data-state');
  ok('현황판: 2반이 먼저, 김학생 끝, 머리에 끝 1 · 하는 중 0 · 안 들어옴 0', (await stA()) === 'done' && /끝 1 · 하는 중 0 · 안 들어옴 0/.test(await tp.textContent('thead')) && !(await tp.$('tr[data-stu="StuB"]')), await tp.textContent('thead'));
  if (SHOT) await tp.locator('main').screenshot({ path: SHOT + '/live.png' });
  await tp.click('[data-cls="all"]');
  ok('현황판: 모든 반 → 박학생(3반)은 하는 중(영어로 1문제 맞힘)', (await tp.getAttribute('tr[data-stu="StuB"] td.st', 'data-state')) === 'doing' && /2명 중 1명이 다 끝냄/.test(await tp.textContent('.sum')));
  const qB = (await read('docs/D5')).blocks[0].data.questions[1].id;
  await call('StuB', { action: 'quiz-check', lessonId: 'L5', blockId: 'qb1', qid: qB, value: '서울' });
  await until(async () => (await tp.getAttribute('tr[data-stu="StuB"] td.st', 'data-state')) === 'done', 10000);
  ok('현황판: 학생이 풀면 바로 끝으로 바뀜(실시간)', (await tp.getAttribute('tr[data-stu="StuB"] td.st', 'data-state')) === 'done' && /2명 중 2명이 다 끝냄/.test(await tp.textContent('.sum')));
  await tp.click('tr[data-stu="StuA"] td.st a');
  await tp.waitForSelector('.qz-view', { timeout: 15000 });
  ok('현황판 칸 → 학생 작업에서 그 학생 결과가 바로 열림', /김학생/.test(await tp.textContent('#view h2')));

  // ── 도움 요청 ──
  const h1 = await call('StuB', { action: 'help', lessonId: 'L5', op: 'ask' });
  const h2 = await call('StuB', { action: 'help', lessonId: 'L5', op: 'ask' });
  const h3 = await call('StuB', { action: 'help', lessonId: 'L5', op: 'cancel' });
  const hx = await call('StuB', { action: 'help', lessonId: 'NOPE', op: 'ask' });
  ok('서버 도움 요청: 요청 → 다시 눌러도 처음 시각 그대로 → 취소, 못 여는 차시는 닫힘',
    h1.help?.open && h2.help?.at === h1.help.at && h3.help?.open === false && hx.closed && (await read('help_requests/StuB_L5'))?.resolvedBy === 'student', JSON.stringify([h1, h2, h3, hx]));
  await sp.goto('http://localhost:8099/k/#lesson=L5');
  await sp.click('[data-help="ask"]', { timeout: 15000 });
  await sp.waitForSelector('.help__on', { timeout: 10000 });
  ok('학생 차시: [도움 요청] → 선생님께 알렸습니다 · 취소', /선생님께 알렸습니다/.test(await sp.textContent('#help')) && !!(await sp.$('[data-help="cancel"]')));
  if (SHOT) await sp.locator('.page__head').screenshot({ path: SHOT + '/help-student.png' });
  await tp.goto('http://localhost:8098/k/live.html?lesson=L5');
  await tp.waitForSelector('tr[data-stu="StuA"].has-help [data-resolve]', { timeout: 20000 });
  ok('현황판: 이름 옆 손 · 위에 도움 요청 1명 · 탭 제목 (1)', /도움 요청 1명.*203 김학생/.test(await tp.textContent('.help-sum')) && (await tp.title()).startsWith('(1)'), await tp.textContent('.help-sum'));
  if (SHOT) await tp.locator('main').screenshot({ path: SHOT + '/help-live.png' });
  await tp.click('[data-resolve="StuA"]');
  await until(async () => !(await tp.$('.help-sum')), 10000);
  const hr = await read('help_requests/StuA_L5');
  ok('현황판: 손을 누르면 해결(실시간으로 사라짐, open:false · 선생님)', !(await tp.$('.has-help')) && hr?.open === false && hr.resolvedBy === 'teacher' && !(await tp.title()).startsWith('('), JSON.stringify(hr));
  await sp.waitForSelector('.help__seen', { timeout: 25000 });
  ok('학생 차시: 선생님이 해결하면 "선생님이 확인했습니다" + 다시 요청 버튼', /선생님이 확인했습니다/.test(await sp.textContent('#help')) && !!(await sp.$('[data-help="ask"]')));

  // ── 확인 문제: 코드 문항 ──
  await env.withSecurityRulesDisabled(async c => {
    await setDoc(doc(c.firestore(), 'course_lessons/L6'), { courseId: 'C1', unitId: 'u1', order: 6, name: '코드 연습', docId: 'D6', openTo: ['2', '3'], updatedAt: '2027-01-01' });
    await setDoc(doc(c.firestore(), 'docs/D6'), { kind: 'lesson', blocks: [{ id: 'qc1', type: 'tool', data: { tool: 'quiz', title: '코드 문제', desc: '' } }], tr: {} });
  });
  await tp.goto('http://localhost:8098/k/lesson.html?id=L6');
  await tp.waitForSelector('.kb-quiz', { timeout: 20000 });
  await tp.click('.kb-quiz button:has-text("+ 문제")');
  const cq = tp.locator('.kb-q').nth(0);
  await cq.locator('select').selectOption('code');
  await cq.locator('input[placeholder="문제"]').fill('두 수를 입력받아 합을 출력하세요.');
  await cq.locator('textarea[placeholder^="처음 코드"]').fill('a = int(input())\nb = int(input())\n');
  await cq.locator('textarea[placeholder="입력 1 (없으면 비움)"]').fill('2\n3'); await cq.locator('textarea[placeholder="예상 출력 1"]').fill('5');
  await cq.locator('button:has-text("+ 테스트")').click();
  await cq.locator('textarea[placeholder="입력 2 (없으면 비움)"]').fill('10\n-4'); await cq.locator('textarea[placeholder="예상 출력 2"]').fill('6\n');
  await cq.locator('input[placeholder^="해설"]').fill('print(a + b)');
  const d6 = await until(async () => { const x = await read('docs/D6'); const q = x?.blocks?.[0]?.data?.questions?.[0]; return q?.type === 'code' && q.cases?.length === 2 && q.explain && x; }, 15000);
  const cq6 = d6?.blocks?.[0]?.data?.questions?.[0] || {};
  ok('편집기: 코드 문항(처음 코드·테스트 2개·해설) 저장', cq6.starter === 'a = int(input())\nb = int(input())\n' && cq6.cases?.[1]?.input === '10\n-4' && cq6.cases[1].expected === '6\n', JSON.stringify(cq6));
  const cd = await call('StuA', { action: 'doc', lessonId: 'L6' });
  const pubQ = cd.doc?.blocks?.[0]?.data?.questions?.[0] || {};
  ok('서버: 학생 문서에는 테스트(입력·예상 출력)·해설 없이 처음 코드와 테스트 수만', !pubQ.cases && !pubQ.explain && pubQ.ncases === 2 && pubQ.starter?.startsWith('a = int'), JSON.stringify(pubQ));
  await sp.goto('http://localhost:8099/k/#lesson=L6');
  await sp.waitForSelector('.kd-q[data-type="code"] .kd-q__code .cm-editor', { timeout: 20000 });
  const cli = sp.locator('.kd-q').nth(0);
  ok('학생: 코드 칸(CodeMirror)에 처음 코드', /a = int\(input\(\)\)/.test(await cli.locator('.cm-content').textContent()));
  await cli.locator('.cm-content').click(); await sp.keyboard.press('ControlOrMeta+End'); await sp.keyboard.type('print(a - b)');
  await cli.locator('.kd-q__stdin summary').click(); await cli.locator('.kd-q__stdin textarea').fill('7\n2');
  await cli.locator('[data-run]').click();
  await until(async () => /^5/.test((await cli.locator('.kd-q__out').textContent()).trim()), 10000);
  ok('학생: [실행] → 입력을 넣고 돌린 출력', (await cli.locator('.kd-q__out').textContent()).trim() === '5' && runs.at(-1)?.stdin === '7\n2', await cli.locator('.kd-q__out').textContent());
  await cli.locator('[data-check]').click();
  await until(async () => /틀렸습니다/.test(await cli.locator('.kd-q__res').textContent()), 15000);
  ok('학생: 틀리면 통과 수 + 처음 틀린 테스트(입력·예상·내 출력)', /테스트 0\/2 통과/.test(await cli.locator('.kd-q__res').textContent()) && /예상 출력: 5/.test(await cli.locator('.kd-q__out').textContent()) && /내 출력: -1/.test(await cli.locator('.kd-q__out').textContent()), (await cli.locator('.kd-q__res').textContent()) + ' | ' + await cli.locator('.kd-q__out').textContent());
  await sp.evaluate(() => { const b = document.querySelector('.kd-q__code'); b._cm.setValue('a = int(input())\nb = int(input())\nprint(a + b)\n'); });
  await cli.locator('[data-check]').click();
  await until(async () => /맞았습니다/.test(await cli.locator('.kd-q__res').textContent()), 15000);
  ok('학생: 맞으면 맞았습니다 · 테스트 2/2 통과 · 2번째 · 해설', /맞았습니다 · 테스트 2\/2 통과 · 2번째/.test(await cli.locator('.kd-q__res').textContent()) && /print\(a \+ b\)/.test(await cli.locator('.kd-q__explain').textContent()) && await cli.locator('.kd-q__out').isHidden(), await cli.locator('.kd-q__res').textContent());
  if (SHOT) await sp.locator('.kd-tool').screenshot({ path: SHOT + '/quiz-code-student.png' });
  const cwk = await read('work/StuA_L6_qc1');
  ok('서버: work 에 코드·통과 수·시도', cwk?.right === 1 && cwk.answers[cq6.id].passed === 2 && cwk.answers[cq6.id].total === 2 && cwk.answers[cq6.id].tries === 2 && /print\(a \+ b\)/.test(cwk.answers[cq6.id].value), JSON.stringify(cwk));
  await sp.reload(); await sp.waitForSelector('.kd-q__res.is-right', { timeout: 20000 }); await sp.waitForSelector('.kd-q__code .cm-editor', { timeout: 10000 });
  ok('학생: 다시 열어도 내 코드·결과가 남음', /print\(a \+ b\)/.test(await sp.locator('.kd-q__code .cm-content').textContent()) && /테스트 2\/2 통과/.test(await sp.locator('.kd-q__res').textContent()));
  await tp.goto('http://localhost:8098/k/work.html?lesson=L6');
  await tp.waitForSelector('[data-stu="StuA"]', { timeout: 20000 }); await tp.click('[data-stu="StuA"]'); await tp.waitForSelector('.qz-view', { timeout: 10000 });
  const cv = await tp.textContent('#view');
  ok('선생님 학생 작업: 코드 문항은 통과 수·학생 코드', /맞음 · 테스트 2\/2 통과 · 2번 시도 \(처음엔 틀림\)/.test(cv) && /print\(a \+ b\)/.test(cv), cv);

  ok('화면 오류 없음', errors.length === 0, errors.join(' | '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message.split('\n')[0]); }

await browser.close(); sv1.close(); sv2.close(); piston.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);
