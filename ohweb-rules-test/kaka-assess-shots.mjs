// kaká 채점 화면(PLATFORM-DESIGN §4.5·§8.31) e2e — 수행평가(수준·AI 제안·저장·이력·미제출 기본점수·비고·공개) + 시험(답·번역·AI 적용·문항 채점·공개 → 점수 확인)
import { chromium } from 'playwright-core';
import { readFileSync, existsSync } from 'node:fs';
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


const CK1 = 'S중__g1__c1', CK2 = 'S중__g1__c2';
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore(), S = (p, d) => setDoc(doc(db, p), d);
  await S('courses/C1', { name: '정보', year: 2026, semester: 2, schoolName: 'S중', grade: '1', classes: ['1', '2'], units: [{ id: 'u1', name: '프로그래밍' }], status: 'active' });
  await S('course_lessons/L1', { courseId: 'C1', unitId: 'u1', order: 1, name: '반복문', i18n: {}, docId: null, openTo: ['1'], standards: ['9정04-02'] });
  await S('course_lessons/L2', { courseId: 'C1', unitId: 'u1', order: 2, name: '조건 고르기', i18n: {}, docId: null, openTo: [], standards: [] });
  await S('course_lessons/L3', { courseId: 'C1', unitId: 'u1', order: 3, name: '변수', i18n: {}, docId: null, openTo: ['1', '2'], standards: ['9정04-03'] });
  await S('students/S1', { name: '김하늘', schoolName: 'S중', grade: '1', class: '1', number: 1, registered: true });
  await S('students/S2', { name: '이도윤', schoolName: 'S중', grade: '1', class: '1', number: 2, registered: true });
  await S('students/S3', { name: '박새봄', schoolName: 'S중', grade: '1', class: '2', number: 1, registered: true });
  await S('assess_plans/C1', { courseId: 'C1', cut: [90, 80, 70, 60], standards: [], weeks: [], affective: [],
    areas: [{ id: 'a1', name: '프로그래밍', max: 20, standards: [], scoreId: 'SA1', items: [] }, { id: 'a2', name: '윤리', max: 10, standards: [], scoreId: 'SA2', items: [] }] });
  await S('score_assessments/SA1', { title: '스크래치 수행평가', subject: '정보', term: '2026-2', maxScore: 20, baseScore: 4, classKeys: [CK1, CK2], publishedClasses: [], plan: { courseId: 'C1', areaId: 'a1' },
    criteria: [{ label: '변수 사용', max: 10, levels: [{ score: 10, desc: '변수를 두 가지 이상 씀' }, { score: 6, desc: '변수를 한 가지 씀' }, { score: 2, desc: '변수를 쓰지 않음' }] }, { label: '설명', max: 10 }],
    sources: [{ type: 'work', lessonId: 'L1', blockId: 'b1', label: '스크래치' }] });
  await S('score_results/SA1_S1', { assessmentId: 'SA1', studentId: 'S1', classKey: CK1, title: '스크래치 수행평가', subject: '정보', term: '2026-2', maxScore: 20, score: 18, status: 'normal', deductions: [], memo: '', published: false, dispute: { text: '설명 점수가 왜 8점인지 궁금해요', at: new Date('2026-11-30T05:00:00Z'), checked: false },
    items: [{ label: '변수 사용', max: 10, score: 10, reason: '변수를 두 가지 이상 씀' }, { label: '설명', max: 10, score: 8, reason: '설명이 분명함' }] });
  await S('score_templates/T1', { subject: '정보', items: [{ code: 'A1', label: '분량 미달' }] });
  await S('score_ai/SA1', { sugs: { S2: { 0: { level: 1, reason: '점수 변수 하나만 만듦', flag: false } } } });
  // 시험에서 온 평가
  await S('exams/E1', { title: '윤리 시험' });
  await S('exam_questions/Q1', { examId: 'E1', order: 1, type: 'mc', points: 2, title: 'AI 윤리 원칙', options: ['공정', '빠름'] });
  await S('exam_questions/Q2', { examId: 'E1', order: 2, type: 'essay', points: 8, title: '윤리 문제 해결 방안' });
  await S('exam_assignments/AS1', { examId: 'E1', schoolName: 'S중', grade: '1', class: '1' });
  await S('exam_progress/AS1_S1', { asId: 'AS1', examId: 'E1', studentId: 'S1', status: 'submitted', needsManual: true, name: '김하늘', num: 1, grade: '1', class: '1', totalScore: 0, totalPoints: 10 });
  await S('exam_results/AS1_S1_0', { asId: 'AS1', examId: 'E1', studentId: 'S1', questionId: 'Q1', qIdx: 0, type: 'mc', title: 'AI 윤리 원칙', value: '0', score: 0, maxScore: 2, feedback: 'manual', check: 'correct' });
  await S('exam_results/AS1_S1_1', { asId: 'AS1', examId: 'E1', studentId: 'S1', questionId: 'Q2', qIdx: 1, type: 'essay', title: '윤리 문제 해결 방안', value: 'Нужно проверять данные на предвзятость.', lang: 'ru', score: 0, maxScore: 8, feedback: 'manual', aiScore: 6, aiReason: '방안이 구체적임', aiFlag: false });
  await S('score_assessments/SA2', { title: '윤리 시험', subject: '정보', term: '2026-2', maxScore: 10, classKeys: [CK1], publishedClasses: [], plan: { courseId: 'C1', areaId: 'a2' },
    criteria: [{ label: 'Q1. AI 윤리 원칙', max: 2 }, { label: 'Q2. 윤리 문제 해결 방안', max: 8 }], source: { type: 'exam', examId: 'E1', asIds: ['AS1'] } });
});
const signUp = async (email, password) => {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  if (!r.ok) throw new Error('signup ' + await r.text());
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
}).listen(8094);

let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };
const readAll = async name => { let out = []; await env.withSecurityRulesDisabled(async c => { out = (await getDocs(collection(c.firestore(), name))).docs.map(d => d.data()); }); return out; };
const lessonsInDb = () => readAll('course_lessons');
const coursesInDb = () => readAll('courses');

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: process.env.MOBILE === '1' ? { width: 390, height: 800 } : { width: 1100, height: 700 }, deviceScaleFactor: 1 });
const gasCalls = [];
await ctx.route('**/*', route => {
  const u = route.request().url();
  const m = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
  if (m) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, m[1])) });
  const k = u.match(/^https:\/\/kakainfo\.com\/kaka\/([a-z-]+\.(css|svg|js))(?:\?v=\w+)?$/);
  if (k) return route.fulfill({ status: 200, contentType: type(k[1]), body: readFileSync(path.join(KAKA, k[1])) });
  if (u.startsWith('https://script.google.com/macros/')) { // 제출물 드라이브(Apps Script) 대신
    const body = JSON.parse(route.request().postData()); gasCalls.push(body.action);
    if (body.action === 'list') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ folders: [{ name: '스크래치 제출' }], truncated: false,
      files: [{ id: 'f1', name: '20261130_10102_이도윤.txt', mimeType: 'text/plain', size: 2048, path: '1반' }, { id: 'f2', name: '메모.txt', mimeType: 'text/plain', size: 10, path: '1반' }] }) });
    if (body.action === 'file') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ name: '20261130_10102_이도윤.txt', mimeType: 'text/plain', text: '변수로 점수를 셉니다' }) });
  }
  if (u.endsWith('/api/translate')) {
    const { texts, targetLang } = JSON.parse(route.request().postData());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ translations: texts.map(t => ({ text: `[${targetLang}] ${t}` })) }) });
  }
  if (u === 'https://note.kakainfo.com/api/import') { // 노션 대신(노션에서 모두 가져오기): 첫 요청은 "나눠 읽는 중"
    const body = JSON.parse(route.request().postData()); noteCalls.push(body.page);
    if (!body.partial) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ incomplete: true, partial: { kids: { a: [] } }, done: 1 }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '노션', blocks: [{ type: 'header', data: { text: '폭탄 돌리기', level: 1 } }, { type: 'paragraph', data: { text: '시작을 누르면' } }, { type: 'toggle', data: { text: '더 해 보기', blocks: [{ type: 'paragraph', data: { text: '안쪽 글' } }] } }], skipped: {} }) });
  }
  if (u.startsWith('https://classnote.gwansan.com/api/comci?')) { // 수업일지 시간표: 지금(10분 전 시작) 1교시 = 1학년 1반 정보(§8.26)
    const k = new Date(Date.now() + 9 * 3600000), s0 = Math.max(0, k.getUTCHours() * 60 + k.getUTCMinutes() - 10), hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    ttQs.push(new URL(u).search);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ times: [`1(${hm(s0)})`], lessons: [{ date: k.toISOString().slice(0, 10), period: 1, grade: 1, class: 1, subjectName: '정보' }] }) });
  }
  if (u.startsWith('http://localhost:') || u.startsWith('http://127.0.0.1')) return route.continue();
  return route.abort();
});



const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const OUT = process.env.SHOT_DIR || '/tmp/shots';
const MOB = process.env.MOBILE === '1';
const pages = [
  ['list', 'course.html?id=C1#list', '#gs-body table'],
  ['sem', 'course.html?id=C1#sem', '#gs-body table'],
  ['plan', 'course.html?id=C1#plan', '.as-item, .pa-meta, section'],
  ['assess', 'course.html?id=C1#assess', '.as-item'],
  ['score', 'course.html?id=C1#score=SA1&c=' + encodeURIComponent(CK1), '#tb tr[data-sid="S1"]'],
  ['exam', 'course.html?id=C1#exam', '#examMg, .em-row, section'],
  ['grade', 'course.html?id=C1#grade=E1', 'section, table'],
  ['examscore', 'course.html?id=C1#score=SA2&c=' + encodeURIComponent(CK1), '#tb tr[data-sid="S1"]'],
  ['lessons', 'course.html?id=C1#lessons', '.k-lesson__title'],
  ['setup', 'course.html?id=C1#setup', '.k-field, input'],
  ['today', 'index.html', 'main'],
  ['setuk', 'course.html?id=C1#setuk', '#list'],
  ['obs', 'course.html?id=C1#obs', '#board'],
  ['rec', 'course.html?id=C1#rec', '#list'],
];
const checks = `(() => { const out = { emoji: [], blue: [], bigBox: [], small: [] }; const W = innerWidth;
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const sel = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
  for (const el of document.querySelectorAll('body *')) { if (!vis(el)) continue;
    const t = el.childNodes.length && [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('');
    if (t && /\\p{Extended_Pictographic}/u.test(t)) out.emoji.push(t.trim().slice(0, 30) + ' ← ' + sel(el));
    const st = getComputedStyle(el), r = el.getBoundingClientRect();
    const blue = c => { const m = c.match(/rgba?\\((\\d+), (\\d+), (\\d+)/); if (!m) return false; const [R, G, B] = [+m[1], +m[2], +m[3]]; return B > 150 && B > R + 50 && B > G + 25; };
    if ([st.color, st.backgroundColor].some(blue) && !el.closest('iframe')) out.blue.push(sel(el));
    if (st.borderTopWidth !== '0px' && st.borderTopStyle !== 'none' && r.width > W * 0.85 && r.height > 60 && /^(DIV|SECTION|ARTICLE|FORM|UL|TABLE)$/.test(el.tagName) && st.borderLeftWidth !== '0px' && st.borderRightWidth !== '0px') out.bigBox.push(sel(el) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    if (/^(BUTTON|A)$/.test(el.tagName) && (r.height < 28 || r.width < 28) && !el.closest('p, li > span, td, .k-tabs, .gs-tbl') && (el.textContent.trim().length < 20)) out.small.push(sel(el) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); }
  out.overflow = document.documentElement.scrollWidth > innerWidth + 2; return out; })()`;
try {
  for (const [name, url, sel] of pages) {
    await page.goto('http://localhost:8094/k/' + url); await page.reload();
    await page.waitForSelector(sel, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(700);
    const r = await page.evaluate(checks);
    console.log(name, JSON.stringify({ emoji: [...new Set(r.emoji)].slice(0, 5), blue: [...new Set(r.blue)].slice(0, 5), bigBox: r.bigBox.slice(0, 4), small: [...new Set(r.small)].slice(0, 8), overflow: r.overflow }));
    if (name === 'list') console.log('DBG', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.k-page > *')].slice(0, 4).map(e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return [e.tagName + '.' + e.className, Math.round(r.top), Math.round(r.height), c.marginTop, c.marginBottom, c.paddingTop]; }))));
    await page.screenshot({ path: `${OUT}/${MOB ? 'm-' : ''}${name}.png`, fullPage: false });
  }
  console.log('errors', errors.join(' | ').slice(0, 300));
} catch (e) { console.log('ERR ' + e.message.split('\n')[0]); }
await browser.close(); srv.close(); await env.cleanup(); process.exit(0);
