// 수행평가 칸 e2e(PLATFORM-DESIGN §8.40): 편집기에서 칸을 수행평가로(영역·반 마감) → 학생 띠·[제출]·늦음·다시 내기·글쓰기, 첫 화면 해야 할 수행평가, 선생님 학생 작업·채점 화면 냄/안 냄.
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
const CK2 = 'S중__g1__c2', CK3 = 'S중__g1__c3';
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'students/StuA'), { name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3, registered: true });
  await setDoc(doc(db, 'students/StuB'), { name: '박학생', schoolName: 'S중', grade: '1', class: '3', number: 5, registered: true });
  await setDoc(doc(db, 'students/StuM'), { name: '마스터', schoolName: '관산중학교', grade: '2', class: '1', number: 25, registered: true, isMaster: true });
  await setDoc(doc(db, 'courses/C1'), { name: '정보', schoolName: 'S중', grade: '1', classes: ['2', '3'], units: [{ id: 'u1', name: '생각 나누기' }], status: 'active' });
  await setDoc(doc(db, 'assess_plans/C1'), { areas: [{ id: 'ar1', name: '보고서', max: 20, scoreId: 'SA1' }, { id: 'ar2', name: '프로그래밍', max: 30 }] });
  await setDoc(doc(db, 'score_assessments/SA1'), { title: '보고서 평가', subject: '정보', term: '2027-1', maxScore: 10, classKeys: [CK2, CK3], publishedClasses: [], plan: { courseId: 'C1', areaId: 'ar1' },
    criteria: [{ label: '내용', max: 10, levels: [{ score: 10, desc: '잘함' }, { score: 5, desc: '보통' }] }], sources: [] });
  await setDoc(doc(db, 'course_lessons/L1'), { courseId: 'C1', unitId: 'u1', order: 1, name: '보고서 쓰기', docId: 'D1', openTo: ['2', '3'], updatedAt: '2027-03-02' });
  await setDoc(doc(db, 'course_lessons/L0'), { courseId: 'C1', unitId: 'u1', order: 0, name: '최근에 고친 차시', docId: 'D0', openTo: ['2', '3'], updatedAt: '2027-12-01' });
  await setDoc(doc(db, 'docs/D0'), { kind: 'lesson', blocks: [{ id: 'q1', type: 'paragraph', data: { text: '다른 차시' } }], tr: {} });
  await setDoc(doc(db, 'docs/D1'), { kind: 'lesson', blocks: [
    { id: 'wr1', type: 'tool', data: { tool: 'write', title: 'AI 윤리 보고서', desc: '세 문단으로 쓰세요.' } },
    { id: 'py1', type: 'tool', data: { tool: 'python', title: '합 구하기', desc: '', starter: '', assess: { areaId: 'ar2', scoreId: '', due: { 2: '2026-01-01T09:00', 3: '2099-12-31T23:00' } } } },
    { id: 'cb1', type: 'tool', data: { tool: 'colab', title: '노트북 내기', desc: '', assess: { areaId: 'ar2', scoreId: '', due: {} } } },
    { id: 'py2', type: 'tool', data: { tool: 'python', title: '연습', desc: '', starter: '', optional: true } },
  ], tr: { en: { wr1: { src: 'x', data: { tool: 'write', title: 'AI ethics report', desc: 'Three paragraphs.' } } } } });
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
// 가짜 구글 드라이브 보기 화면: 아이디로 노트북·권한 없음·CSV·없음을 흉내
const drive = http.createServer((req, res) => {
  const id = (req.url.match(/\/file\/d\/([\w-]+)\/view/) || [])[1] || '';
  if (id.startsWith('private')) { res.writeHead(302, { location: 'https://accounts.google.com/ServiceLogin?continue=x' }); return res.end(); }
  if (id.startsWith('missing')) { res.writeHead(404); return res.end(); }
  // ja…: Cloudflare 에서 실제로 받은 모양 — 일본어 제목 + 로그인 링크가 들어 있는 공개 노트북
  if (id.startsWith('ja')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(`<html><head><title>Untitled8.ipynb - Google ドライブ</title><meta property="og:title" content="Untitled8.ipynb"></head><body><a href="https://accounts.google.com/ServiceLogin?x">ログイン</a></body></html>`); }
  res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<html><head><title>${id.startsWith('csv') ? 'data.csv' : '내 과제.ipynb'} - Google Drive</title></head></html>`);
}).listen(8096);
const apiEnv = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8181', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIREBASE_PROJECT_ID: 'ohweb-93062', PISTON_URL: 'http://127.0.0.1:8097', DRIVE_VIEW_BASE: 'http://127.0.0.1:8096' };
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
  // ── 선생님: 글쓰기 칸을 수행평가로(영역·반 마감) → 저장하면 course_lessons.assess + 채점 sources ──
  const tp = await ctx.newPage(); watchErr(tp, '선생님: ');
  await tp.goto('http://localhost:8098/k/lesson.html?id=L1');
  const wr = tp.locator('.kb-tool').nth(0);
  await wr.locator('.kb-assess input[type=checkbox]').waitFor({ timeout: 20000 });
  ok('편집기: 글쓰기 칸에 "수행평가로 내게 하기"(꺼짐), 연습 파이썬에도 칸만', !(await wr.locator('.kb-assess input[type=checkbox]').isChecked()) && await tp.locator('.kb-tool').nth(3).locator('.kb-assess input[type=checkbox]').isVisible());
  ok('편집기: 수행평가 파이썬 칸은 켜진 채로 열림(영역·반 마감)', await tp.locator('.kb-tool').nth(1).locator('.kb-assess input[type=checkbox]').isChecked()
    && (await tp.locator('.kb-tool').nth(1).locator('.kb-assess input[type=datetime-local][data-cls="2"]').inputValue()) === '2026-01-01T09:00');
  await wr.locator('.kb-assess input[type=checkbox]').check();
  await wr.locator('.kb-assess select').waitFor({ timeout: 10000 });
  const areaOpts = await wr.locator('.kb-assess select option').allTextContents();
  ok('편집기: 평가 계획 영역 목록(채점 안 이은 영역 표시)', JSON.stringify(areaOpts) === JSON.stringify(['고르세요', '보고서 (20점)', '프로그래밍 (30점) · 채점 연결 없음']), JSON.stringify(areaOpts));
  await wr.locator('.kb-assess select').selectOption('ar1');
  await wr.locator('.kb-assess input[data-cls="2"]').fill('2099-01-01T10:00');
  await wr.locator('.kb-assess input[data-cls="2"]').dispatchEvent('change');
  const cl = await until(async () => { const x = await read('course_lessons/L1'); return x?.assess?.find(a => a.blockId === 'wr1')?.due?.['2'] && x; }, 15000);
  ok('저장: course_lessons.assess = 수행평가 칸 셋(글쓰기·파이썬·코랩), 연습 칸 빼고', JSON.stringify(cl?.assess?.map(a => a.blockId)) === JSON.stringify(['wr1', 'py1', 'cb1']) && cl.assess[0].scoreId === 'SA1' && cl.assess[0].due['2'] === '2099-01-01T10:00', JSON.stringify(cl?.assess));
  const sa = await until(async () => { const x = await read('score_assessments/SA1'); return x?.sources?.length && x; }, 10000);
  ok('저장: 이어진 채점(SA1)에 이 칸이 작업 출처로 붙음', JSON.stringify(sa?.sources) === JSON.stringify([{ type: 'work', lessonId: 'L1', blockId: 'wr1', label: 'AI 윤리 보고서' }]), JSON.stringify(sa?.sources));
  ok('저장: 문서 블록에 data.assess', (await read('docs/D1')).blocks.find(b => b.id === 'wr1')?.data?.assess?.scoreId === 'SA1');

  // ── 서버 ──
  const d = await call('StuB', { action: 'doc', lessonId: 'L1' });
  ok('서버 doc: 블록·번역에 assess(반별 마감) 안 보냄', !JSON.stringify(d.doc.blocks).includes('"assess"') && !JSON.stringify(d.doc.tr).includes('"assess"'));
  ok('서버 doc: 이 학생 반 마감만(3반)', d.assess?.py1?.due === '2099-12-31T23:00' && d.assess.wr1?.due === '' && d.assess.cb1?.due === '' && !d.assess.py2, JSON.stringify(d.assess));
  const t0 = await call('StuB', { action: 'today' });
  ok('서버 today: 마감 남은 안 낸 수행평가 차시가 첫 화면(더 최근에 고친 차시보다 먼저)', t0.current === 'L1', t0.current);
  ok('서버 today: 해야 할 수행평가 3개, 마감 있는 것 먼저', JSON.stringify(t0.todo?.map(x => x.blockId)) === JSON.stringify(['py1', 'wr1', 'cb1']) && t0.todo[0].late === false, JSON.stringify(t0.todo));
  const e0 = await call('StuB', { action: 'submit', lessonId: 'L1', blockId: 'wr1' });
  ok('서버 submit: 아무것도 안 썼으면 거절(empty)', e0.empty === true);
  ok('서버 submit: 수행평가 아닌 칸은 거절', !!(await call('StuB', { action: 'work-save', lessonId: 'L1', blockId: 'py2', code: 'print(1)' })).updatedAt && /수행평가 칸이 아닙니다/.test((await call('StuB', { action: 'submit', lessonId: 'L1', blockId: 'py2' })).error || ''));
  await call('StuB', { action: 'work-save', lessonId: 'L1', blockId: 'py1', code: 'print(1+2)', reason: 'save' });
  const s1 = await call('StuB', { action: 'submit', lessonId: 'L1', blockId: 'py1' });
  const w1 = await read('work/StuB_L1_py1');
  ok('서버 submit: 파이썬 → 냄·1번째·마감 전(3반)', s1.assess?.submittedAt && s1.assess.submitCount === 1 && s1.assess.late === false && !s1.assess.changed && w1.submittedAt && w1.code === 'print(1+2)' && s1.state === 'done', JSON.stringify(s1));
  await call('StuB', { action: 'work-save', lessonId: 'L1', blockId: 'py1', code: 'print(1+2)', reason: 'run' });
  ok('서버: 같은 코드로 다시 저장(실행)하면 고친 것 아님', (await call('StuB', { action: 'doc', lessonId: 'L1' })).assess.py1.changed === false && (await read('work/StuB_L1_py1')).submittedAt === w1.submittedAt);
  await call('StuB', { action: 'work-save', lessonId: 'L1', blockId: 'py1', code: 'print(3)' });
  const d2 = await call('StuB', { action: 'doc', lessonId: 'L1' });
  ok('서버: 낸 뒤 고치면 changed, 낸 기록은 그대로', d2.assess.py1.changed === true && d2.assess.py1.submitCount === 1);
  const s2 = await call('StuB', { action: 'submit', lessonId: 'L1', blockId: 'py1' });
  const hs = await until(async () => { let v; await env.withSecurityRulesDisabled(async c => { const { getDocs, collection, query, where } = await import('firebase/firestore'); v = (await getDocs(query(collection(c.firestore(), 'work_history'), where('workId', '==', 'StuB_L1_py1')))).docs.map(x => x.data()); }); return v; });
  ok('서버: 다시 내기 → 2번째, 저장 기록에 제출 두 번(그때 코드)', s2.assess.submitCount === 2 && !s2.assess.changed && hs.filter(h => h.reason === 'submit').map(h => h.code).sort().join('|') === 'print(1+2)|print(3)', JSON.stringify(hs.map(h => [h.reason, h.code])));
  await call('StuA', { action: 'work-save', lessonId: 'L1', blockId: 'py1', code: 'print(2)' });
  const s3 = await call('StuA', { action: 'submit', lessonId: 'L1', blockId: 'py1' });
  ok('서버: 2반은 마감(2026-01-01) 지남 → 그래도 내지고 늦음', s3.assess?.late === true && (await read('work/StuA_L1_py1')).late === true);
  const cs = u => call('StuB', { action: 'colab-submit', lessonId: 'L1', blockId: 'cb1', url: u });
  const c1 = await cs('https://colab.research.google.com/drive/privatexxxx123');
  ok('코랩: 공유 권한 안 연 링크는 거절(일반 액세스 안내)', c1.noShare === true && /링크가 있는 모든 사용자/.test(c1.error) && !(await read('work/StuB_L1_cb1')), JSON.stringify(c1));
  const c2 = await cs('https://drive.google.com/file/d/csvfilexxxx123/view?usp=sharing');
  ok('코랩: 노트북 아닌 파일(CSV)은 거절, 파일 이름 알려 줌', c2.notNotebook === true && c2.name === 'data.csv', JSON.stringify(c2));
  ok('코랩: 없는 파일은 거절', (await cs('https://drive.google.com/file/d/missingxxxx123/view')).notFound === true);
  await cs('https://colab.research.google.com/drive/abcdefghijk123');
  const wc = await read('work/StuB_L1_cb1');
  ok('서버: 볼 수 있는 노트북만 받음 — 수행평가 코랩은 제출이 곧 냄', !!wc?.submittedAt && wc.submitCount === 1 && wc.late === false && wc.name === '내 과제.ipynb', JSON.stringify(wc));
  const cj = await cs('https://colab.research.google.com/drive/jaPublicxxx123?usp=sharing');
  const wj = await read('work/StuB_L1_cb1');
  ok('코랩: 구글이 일본어로 답해도(Cloudflare) 공개 노트북은 받음, 이름은 og:title', !cj.error && wj.name === 'Untitled8.ipynb', JSON.stringify([cj, wj?.name]));
  const ws = await call('StuB', { action: 'write-save', lessonId: 'L1', blockId: 'wr1', text: '인공지능은 편리하지만 책임이 필요하다.' });
  const ww = await read('work/StuB_L1_wr1');
  ok('서버 write-save: 글·글자 수 저장', ws.updatedAt && ww?.text === '인공지능은 편리하지만 책임이 필요하다.' && ww.chars === 18 && ww.tool === 'write', JSON.stringify(ww));
  ok('서버 doc: 글쓰기 칸에 쓴 글', (await call('StuB', { action: 'doc', lessonId: 'L1' })).texts?.wr1?.text === ww.text);
  ok('서버 write-save: 너무 긴 글 거절', /너무 깁니다/.test((await call('StuB', { action: 'write-save', lessonId: 'L1', blockId: 'wr1', text: 'x'.repeat(30001) })).error || ''));
  const t1 = await call('StuB', { action: 'today' });
  ok('서버 today: 2반 학생은 마감 남은 칸(글쓰기)이 있어 L1', (await call('StuA', { action: 'today' })).current === 'L1');
  ok('서버 today: 낸 것은 빠짐(글쓰기만 남음)', JSON.stringify(t1.todo?.map(x => x.blockId)) === JSON.stringify(['wr1']), JSON.stringify(t1.todo));
  ok('진행 표시: 낸 칸은 끝', t1.courses[0].lessons.find(l => l.id === 'L1').progress === 'doing');

  // ── 학생 화면(StuA, 2반) ──
  const sp = await ctx.newPage(); watchErr(sp, '학생: ');
  await sp.goto('http://localhost:8099/k/');
  await sp.waitForSelector('.todo li', { timeout: 20000 });
  const todo = await sp.locator('.todo li').allTextContents();
  ok('첫 화면: 해야 할 수행평가(안 낸 것 2개, 마감·마감 없음)', todo.length === 2 && /AI 윤리 보고서/.test(todo[0]) && /까지/.test(todo[0]) && /노트북 내기/.test(todo[1]) && /마감 없음/.test(todo[1]), JSON.stringify(todo));
  if (SHOT) await sp.locator('.todo').screenshot({ path: SHOT + '/assess-todo.png' });
  await sp.click('.todo a[data-go-block="wr1"]');
  await sp.waitForSelector('.kd-assess[data-assess="wr1"]', { timeout: 15000 });
  const band = () => sp.textContent('.kd-assess[data-assess="wr1"]');
  ok('차시: 글쓰기 카드에 평가 띠 "수행평가 · ○까지 · 안 냄" + [제출]', /수행평가/.test(await band()) && /까지/.test(await band()) && /안 냄/.test(await band()) && await sp.isVisible('[data-submit="wr1"]'), await band());
  ok('차시: 파이썬 띠 = 낸 것(늦음), 버튼 없음', /냄 .*늦음/.test(await sp.textContent('.kd-assess[data-assess="py1"]')) && !(await sp.$('[data-submit="py1"]')), await sp.textContent('.kd-assess[data-assess="py1"]'));
  ok('차시: 코랩 띠 = [열기]에서 제출 안내(버튼 없음)', /열기/.test(await sp.textContent('.kd-assess[data-assess="cb1"]')) && !(await sp.$('[data-submit="cb1"]')));
  ok('차시: 연습 칸엔 띠 없음', !(await sp.$('.kd-assess[data-assess="py2"]')));
  const railRows = await sp.$$eval('.rail__it', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  ok('차시: 오른쪽 "제출할 것" = 수행평가 칸 셋 + 연습 칸(진도 상태), 띠와 같은 상태', railRows.length === 4 && /AI 윤리 보고서.*안 냄/.test(railRows[0]) && /합 구하기.*냄 .*늦음/.test(railRows[1]) && /노트북 내기/.test(railRows[2]) && /연습.*선택.*안 함/.test(railRows[3]) && !/선택/.test(railRows.slice(0, 3).join()) && await sp.isVisible('.rail__it:nth-child(4) [data-rail-open]'), JSON.stringify(railRows));
  await sp.click('[data-submit="wr1"]');
  await sp.waitForSelector('.kd-assess__err', { timeout: 10000 });
  ok('빈 글 [제출] → "낼 것이 없습니다"', /낼 것이 없습니다/.test(await sp.textContent('.kd-assess__err')));
  await sp.fill('textarea[data-write="wr1"]', '첫 문단입니다. 인공지능 윤리는 중요합니다.');
  await until(async () => /저장됨/.test(await sp.textContent('.kd-write__st')), 10000);
  ok('글쓰기: 쓰면 자동 저장·글자 수', (await read('work/StuA_L1_wr1'))?.text === '첫 문단입니다. 인공지능 윤리는 중요합니다.' && /\d+자/.test(await sp.textContent('.kd-write__n')));
  await sp.click('[data-submit="wr1"]');
  await until(async () => /^수행평가.*냄 /.test(await band()), 10000);
  ok('[제출] → 띠가 "냄 ○시" (늦음 아님)', /냄 /.test(await band()) && !/늦음|안 냄/.test(await band()) && !!(await read('work/StuA_L1_wr1')).submittedAt, await band());
  if (SHOT) await sp.locator('.kd-tool[data-block="wr1"]').screenshot({ path: SHOT + '/assess-band.png' });
  await sp.type('textarea[data-write="wr1"]', ' 둘째 문단.');
  await until(async () => /고친 뒤 안 냄/.test(await band()), 10000);
  ok('낸 뒤 고치면 "고친 뒤 안 냄" + [다시 내기]', /다시 내기/.test(await sp.textContent('[data-submit="wr1"]')));
  await sp.click('[data-submit="wr1"]');
  await until(async () => /냄 /.test(await band()) && !/고친/.test(await band()), 10000);
  const aw = await read('work/StuA_L1_wr1');
  ok('[다시 내기] → 2번째, 지금 글로', aw.submitCount === 2 && /둘째 문단/.test(aw.text));
  await sp.reload(); await sp.waitForSelector('textarea[data-write="wr1"]', { timeout: 15000 });
  ok('다시 열어도 쓴 글·냄', /둘째 문단/.test(await sp.inputValue('textarea[data-write="wr1"]')) && /냄 /.test(await band()));
  await sp.evaluate(() => { localStorage.setItem('ohinfo_lang', 'en'); }); await sp.reload(); await sp.waitForSelector('.kd-assess[data-assess="wr1"]', { timeout: 15000 });
  ok('영어: Graded task · Submitted', /Graded task/.test(await band()) && /Submitted/.test(await band()), await band());
  await sp.evaluate(() => { localStorage.setItem('ohinfo_lang', 'ko'); });
  await sp.goto('http://localhost:8099/k/'); await sp.waitForSelector('.todo', { timeout: 15000 });
  ok('오늘 수업: 위에 해야 할 수행평가(코랩만 남음)', (await sp.locator('.todo li').count()) === 1 && /노트북 내기/.test(await sp.textContent('.todo')));

  // ── 선생님: 학생 작업·채점 화면 ──
  await tp.goto('http://localhost:8098/k/work.html?lesson=L1&block=wr1&stu=StuA');
  await tp.waitForSelector('.wtext', { timeout: 20000 });
  ok('학생 작업: 글쓰기 글·냄 2번째', /둘째 문단/.test(await tp.textContent('.wtext')) && /냄 .*2번째/.test(await tp.textContent('#view .sum')), await tp.textContent('#view .sum'));
  ok('학생 작업: 목록에 냄 / 안 냄', /냄/.test(await tp.textContent('[data-stu="StuA"]')) && /안 냄/.test(await tp.textContent('[data-stu="StuB"]')), (await tp.textContent('[data-stu="StuB"]')));
  await tp.waitForSelector('#hist button[data-ver]', { timeout: 10000 });
  ok('학생 작업: 저장 기록에 제출', /제출/.test(await tp.textContent('#hist')));
  await tp.goto(`http://localhost:8098/k/grade.html?a=SA1&c=${encodeURIComponent(CK2)}`);
  await tp.waitForSelector('#tb tr[data-sid="StuA"]', { timeout: 20000 });
  ok('채점 화면: 2반 학생 줄에 "냄"', /냄/.test(await tp.textContent('#tb tr[data-sid="StuA"]')), await tp.textContent('#tb tr[data-sid="StuA"]'));
  await tp.goto(`http://localhost:8098/k/grade.html?a=SA1&c=${encodeURIComponent(CK3)}`);
  await tp.waitForSelector('#tb tr[data-sid="StuB"]', { timeout: 20000 });
  ok('채점 화면: 안 낸 학생은 "안 냄"', /안 냄/.test(await tp.textContent('#tb tr[data-sid="StuB"]')));

  ok('화면 오류 없음', errors.length === 0, errors.join(' | '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message.split('\n')[0]); }

await browser.close(); sv1.close(); sv2.close(); piston.close(); drive.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);
