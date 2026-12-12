// 새 선생님 화면(ohweb/public/k/) e2e — 오늘·과목 화면을 띄우고 Firebase 만 에뮬레이터로 바꿔서 돌려 본다.
// 새 과목 → 단원 → 차시 2개 → 반별 공개 → 순서 바꾸기 → 학생 탭 → 오늘 화면에서 다음 차시 공개 → 지난 과목으로
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, deleteDoc, getDoc, getDocs, collection } from 'firebase/firestore';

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
  await setDoc(doc(db, 'schools/s1'), { name: 'S중' });
  await setDoc(doc(db, 'students/A1'), { name: '김하늘', schoolName: 'S중', grade: '1', class: '1', number: 1, registered: true });
  await setDoc(doc(db, 'students/A2'), { name: '이도윤', schoolName: 'S중', grade: '1', class: '2', number: 1, registered: false });
  await setDoc(doc(db, 'students/A3'), { name: '다른반', schoolName: 'S중', grade: '1', class: '3', number: 1, registered: true });
  await setDoc(doc(db, 'students/A4'), { name: '다른학년', schoolName: 'S중', grade: '2', class: '1', number: 1, registered: true });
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
}).listen(8098);

let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };
const readAll = async name => { let out = []; await env.withSecurityRulesDisabled(async c => { out = (await getDocs(collection(c.firestore(), name))).docs.map(d => ({ id: d.id, ...d.data() })); }); return out; };
const lessonsInDb = () => readAll('course_lessons');
const coursesInDb = () => readAll('courses');

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOT ? 2 : 1 });
await ctx.route('**/*', route => {
  const u = route.request().url();
  const m = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
  if (m) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, m[1])) });
  const k = u.match(/^https:\/\/kakainfo\.com\/kaka\/([a-z-]+\.(css|svg|js))(?:\?v=\w+)?$/);
  if (k) return route.fulfill({ status: 200, contentType: type(k[1]), body: readFileSync(path.join(KAKA, k[1])) });
  if (u.endsWith('/api/translate')) {
    const { texts, targetLang } = JSON.parse(route.request().postData());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ translations: texts.map(t => ({ text: `[${targetLang}] ${t}` })) }) });
  }
  if (u === 'https://note.kakainfo.com/api/import') { // 노션 대신(노션에서 모두 가져오기): 첫 요청은 "나눠 읽는 중"
    const body = JSON.parse(route.request().postData()); noteCalls.push(body.page);
    if (!body.partial) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ incomplete: true, partial: { kids: { a: [] } }, done: 1 }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '노션', blocks: [{ type: 'header', data: { text: '폭탄 돌리기', level: 1 } }, { type: 'paragraph', data: { text: '시작을 누르면' } }, { type: 'toggle', data: { text: '더 해 보기', blocks: [{ type: 'paragraph', data: { text: '안쪽 글' } }] } }], skipped: {} }) });
  }
  if (u.startsWith('https://classnote.gwansan.com/api/comci?')) { // 수업일지 시간표: 지금(10분 전 시작) 1교시 = 1학년 1반 정보(§8.26). 1교시(45분)가 자정을 넘지 않게 23:14 시작까지만 — 넘으면 "24:xx"가 되어 시험 시간 저장(§8.37)이 깨진다
    const k = new Date(Date.now() + 9 * 3600000), s0 = Math.min(23 * 60 + 14, Math.max(0, k.getUTCHours() * 60 + k.getUTCMinutes() - 10)), hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    ttQs.push(new URL(u).search);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ times: [`1(${hm(s0)})`, `2(${hm(s0 + 55)})`], lessons: [{ date: k.toISOString().slice(0, 10), period: 1, grade: 1, class: 1, subjectName: '정보' },
      { date: k.toISOString().slice(0, 10), period: 2, grade: 2, class: 3, subjectName: '과학' }] }) });
  }
  if (u.startsWith('http://localhost:') || u.startsWith('http://127.0.0.1')) return route.continue();
  return route.abort();
});
const noteCalls = [], ttQs = [];
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
const dlg = async (values, submit = true) => {
  await page.waitForSelector('.k-dialog');
  for (const [k, v] of Object.entries(values)) await page.fill(`.k-dialog [name="${k}"]`, v);
  if (submit) await page.click('.k-dialog .k-dialog__actions button:last-child');
  await page.waitForSelector('.k-dialog', { state: 'detached' });
};

try {
  await page.goto('http://localhost:8098/k/index.html');
  await page.waitForSelector('text=아직 과목이 없습니다', { timeout: 15000 });
  ok('과목이 없으면 안내가 보인다', true);
  if (SHOT) await page.screenshot({ path: SHOT + '/k-today-empty.png' });

  // 새 과목은 머리글 톱니(관리) → [과목] 탭(2026-12-02 오늘 화면에서 옮김)
  ok('오늘 화면엔 과목 목록·새 과목 없음, 안내가 관리로', !(await page.$('#new-course')) && !(await page.$('#courses')) && !!(await page.$('main a[href="manage.html#courses"]')));
  await page.click('.k-header__end a[href="manage.html"]');
  await page.waitForSelector('[data-act="new-course"]', { timeout: 15000 });
  ok('관리: 첫 탭이 과목', await page.evaluate(() => document.querySelector('[data-tab="courses"]').getAttribute('aria-selected') === 'true'));
  await page.click('[data-act="new-course"]');
  await dlg({ name: '정보', grade: '1', classes: '2, 1', schoolName: 'S중', year: '2027', semester: '1' });
  await page.waitForURL(/course\.html\?id=/);
  await page.waitForSelector('text=단원부터 넣으세요');
  await page.waitForFunction(() => document.querySelector('.k-nav a[aria-current="page"]')?.textContent === '정보');
  ok('머리글: 오늘 · 과목 이름(학년 없이) 탭 · 도구, 지금 과목 탭에 불', (await page.$$eval('.k-nav a', e => e.map(x => x.textContent))).join() === '오늘,정보,도구');
  let cs = await coursesInDb();
  ok('과목 저장: 반 정렬·번역', cs.length === 1 && cs[0].classes.join() === '1,2' && cs[0].i18n.en === '[en] 정보' && cs[0].status === 'active', JSON.stringify(cs[0]));

  await page.click('#unit-add');
  await dlg({ name: '알고리즘' });
  await page.waitForSelector('text=1. 알고리즘');
  ok('단원이 생긴다', true);

  for (const name of ['순차', '반복']) {
    await page.click('[data-ladd]');
    await dlg({ name, standards: name === '반복' ? '9정04-02' : '' });
    await page.waitForSelector(`text=${name}`);
  }
  ok('차시 두 개, 번호 1·2', (await page.locator('.k-lesson__no').allTextContents()).join() === '1-1,1-2');

  await page.click('[data-cls="1"] >> nth=0');
  await page.waitForSelector('[data-cls="1"][aria-pressed="true"]');
  let ls = await lessonsInDb();
  ok('1차시 1반 공개 저장', ls.find(l => l.name === '순차').openTo.join() === '1');

  await page.click('[data-lmove][data-d="-1"] >> nth=1');
  await page.waitForFunction(() => document.querySelector('.k-lesson__title')?.textContent === '반복');
  ls = await lessonsInDb();
  ok('순서 바꾸기 저장', ls.find(l => l.name === '반복').order === 1 && ls.find(l => l.name === '순차').order === 2);
  if (SHOT) await page.screenshot({ path: SHOT + '/k-course-lessons.png' });

  await page.click('[data-edit] >> nth=0');
  await dlg({ name: '반복문', standards: '9정04-02, 9정04-03' });
  await page.waitForFunction(() => document.querySelector('.k-lesson__title')?.textContent === '반복문' && document.querySelector('.k-lesson__meta')?.textContent.includes('03'));
  ls = await lessonsInDb();
  ok('차시 고치기: 이름·성취기준·번역', (l => l.standards.length === 2 && l.i18n.ru === '[ru] 반복문')(ls.find(l => l.order === 1)), JSON.stringify(ls.map(l => [l.name, l.order, l.standards, l.i18n])));

  // 이름 앞에 손으로 적은 번호 → [번호 떼기](번호는 단원-차시로 저절로)
  await page.click('[data-ladd]');
  await dlg({ name: '3. 조건 고르기', standards: '' });
  await page.waitForSelector('#strip-no');
  await page.click('#strip-no');
  await dlg({});
  await page.waitForFunction(() => !document.querySelector('#strip-box') && [...document.querySelectorAll('.k-lesson__title')].some(e => e.textContent === '조건 고르기'));
  ls = await lessonsInDb();
  ok('이름 앞 번호 떼기: "3. 조건 고르기" → "조건 고르기", 번호는 1-1·1-2·1-3', ls.some(l => l.name === '조건 고르기') && (await page.locator('.k-lesson__no').allTextContents()).join() === '1-1,1-2,1-3', JSON.stringify(ls.map(l => l.name)));

  // 수업일지(같은 계정)에 1학년 1반 일지가 있으면 오늘 화면에 반마다 마지막 일지
  const myUid = await page.evaluate(async () => (await import('/firebase-config.js')).auth.currentUser?.uid);
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    await setDoc(doc(db, 'classlog_users/' + myUid), { email: ADMIN_EMAIL, status: 'approved', schoolName: 'S중', schoolCode: '99', teacherId: 7 });
    await setDoc(doc(db, `classlog_users/${myUid}/logs/2020-03-02_1_1-1`), { date: '2020-03-02', period: 1, grade: 1, cls: 1, subject: '정보', status: 'normal', unit: '1-1 반복문', content: '' });
    await setDoc(doc(db, `classlog_users/${myUid}/logs/2099-03-02_1_1-1`), { date: '2099-03-02', period: 1, grade: 1, cls: 1, subject: '정보', status: 'normal', unit: '미래 일지', content: '' });
  });

  // 학생 명단 탭은 없앰(§8.50) — 탭 수업 · 평가 · 기록 · 설정(§8.51), 기록 = 세특 · 관찰 기록 · 학생 기록장(같은 과목 머리)
  ok('과목 탭: 수업·평가·기록·설정', (await page.$$eval('.ch-tabs .k-tab', l => l.map(x => x.textContent.replace(/\d+/g, '').trim()))).join() === '수업,평가,기록,설정');
  const cid = new URL(page.url()).searchParams.get('id');
  await page.click('.ch-tabs [data-tab="record"]');
  await page.waitForURL(/setuk\.html\?course=/);
  await page.waitForSelector('.ch-sub [aria-current="page"]');
  ok('기록 탭 → 세특(과목 머리·기록 안쪽 탭)', (await page.textContent('.ch-sub [aria-current="page"]')) === '세특' && (await page.textContent('h1')).includes('정보') && (await page.$$eval('.ch-sub a', l => l.map(x => x.textContent))).join() === '세특,관찰 기록,학생 기록장');
  await page.click('.ch-sub a[data-sub="rec"]');
  await page.waitForURL(/record\.html\?course=/);
  await page.waitForSelector('.ch-sub [aria-current="page"]');
  ok('기록 › 학생 기록장도 같은 머리', (await page.textContent('.ch-sub [aria-current="page"]')) === '학생 기록장' && await page.isHidden('#course'));
  await page.goto(`http://localhost:8098/k/course.html?id=${cid}#lessons`);
  await page.waitForSelector('.k-lesson__title');
  if (SHOT) await page.screenshot({ path: SHOT + '/k-course-students.png' });

  const hl = ls.find(l => l.name === '반복문');
  // 확인할 것: 답 안 한 질문 · 열린 도움 요청 · 확인 안 한 이의신청(문장, 화면으로 가는 링크)
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    await setDoc(doc(db, 'qna_threads/q1'), { studentName: '김질문', unreadByAdmin: true });
    await setDoc(doc(db, 'qna_threads/q2'), { studentName: '이읽음', unreadByAdmin: false });
    await setDoc(doc(db, 'help_requests/h1'), { studentId: 's1', name: '박도움', lessonId: hl.id, open: true });
    await setDoc(doc(db, 'help_requests/h2'), { studentId: 's2', name: '최해결', lessonId: hl.id, open: false });
    await setDoc(doc(db, 'score_assessments/SA9'), { title: '조건문 수행평가' });
    await setDoc(doc(db, 'score_results/r1'), { assessmentId: 'SA9', dispute: { checked: false, text: '다시' } });
  });
  await page.click('.k-nav a:first-child');
  await page.waitForSelector('#today .td-row');
  const tRows = await page.locator('#today .td-row').allTextContents();
  ok('오늘: 시간표 교시 순으로 한 줄씩(1교시 kaká 과목, 2교시 다른 과목)', tRows.length === 2 && /1교시/.test(tRows[0]) && tRows[0].includes('1학년 1반 정보')
    && /2교시/.test(tRows[1]) && tRows[1].includes('2학년 3반 과학') && tRows[1].includes('kaká 과목 없음'), tRows.join(' | '));
  const nowTxt = await page.textContent('#now');
  ok('오늘: 지금 교시 줄에 띠 · 다음 공개 차시 · 그 반 마지막 일지(오늘까지) · 관찰 링크', (await page.getAttribute('#now', 'class')).includes('is-now') && nowTxt.includes('지금')
    && nowTxt.includes('다음 공개 1-1 반복문') && nowTxt.includes('일지 3/2 1-1 반복문') && !nowTxt.includes('미래 일지')
    && await page.locator('#now a[href^="obs.html?class=S%EC%A4%91__g1__c1"]').count() === 1 && ttQs[0] === '?code=99&teacher=7', nowTxt + ' ' + ttQs.join());
  ok('오늘: 아이콘 단추(공개·현황판·관찰) — 글자 단추 없음', await page.locator('#now .td-acts .k-ibtn').count() >= 3 && await page.locator('#today .k-btn').count() === 0);
  await page.waitForSelector('#checks');
  const ck = await page.textContent('#checks');
  ok('확인할 것: 답 안 한 질문 1개(이름) · 도움 요청 1명(차시) · 이의신청 1개(평가 이름), 해결한 것은 빠짐', ck.includes('답하지 않은 질문 1개') && ck.includes('김질문') && !ck.includes('이읽음')
    && ck.includes('도움 요청 1명') && ck.includes('박도움') && !ck.includes('최해결') && ck.includes('확인 안 한 이의신청 1개') && ck.includes('조건문 수행평가')
    && await page.locator(`#checks a[href="live.html?lesson=${hl.id}"]`).count() === 1 && await page.locator('#checks a[href="grade.html?a=SA9"]').count() === 1, ck);
  ok('겹침 없음: "지금 수업" 칸·과목 블록이 따로 없다', await page.locator('.k-columns').count() === 0 && !(await page.textContent('main')).includes('지금 수업'));
  if (SHOT) await page.screenshot({ path: SHOT + '/k-today.png' });
  await page.click('#now [data-cls="1"]');
  await page.waitForFunction(() => document.querySelector('#now')?.textContent.includes('다음 공개 1-3 조건 고르기'));
  await page.click('#now [data-cls="1"]');
  await page.waitForFunction(() => document.querySelector('#now')?.textContent.includes('모든 차시 공개함'));
  ls = await lessonsInDb();
  ok('오늘에서 공개 → 저장', ls.every(l => l.openTo.includes('1')));
  await env.withSecurityRulesDisabled(async c => { const db = c.firestore(); for (const p of ['qna_threads/q1', 'help_requests/h1', 'score_results/r1']) await deleteDoc(doc(db, p)); });
  await page.reload();
  await page.waitForSelector('text=답할 질문·도움 요청·이의신청이 없습니다');
  ok('확인할 것이 없으면 한 줄로', true);
  // 시간표가 없으면(수업일지 안 씀) 반마다 다음 차시
  await page.evaluate(() => localStorage.removeItem('kaka_tt'));
  let clu; await env.withSecurityRulesDisabled(async c => { clu = (await getDoc(doc(c.firestore(), 'classlog_users/' + myUid))).data(); });
  await env.withSecurityRulesDisabled(async c => { await deleteDoc(doc(c.firestore(), 'classlog_users/' + myUid)); });
  await page.reload();
  await page.waitForSelector('text=반마다 다음 차시');
  ok('시간표 없음: 반마다 한 줄(1반·2반)', (await page.locator('.td-list .td-row').count()) === 2);
  await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'classlog_users/' + myUid), clu); });

  await page.click('a[href^="course.html"] >> nth=0');
  await page.click('[data-tab="setup"]');
  await page.click('#archive');
  await page.waitForSelector('text=다시 쓰기');
  cs = await coursesInDb();
  ok('지난 과목으로 옮기기', cs[0].status === 'archived');
  await page.goto('http://localhost:8098/k/index.html');
  await page.waitForSelector('text=아직 과목이 없습니다');
  await page.waitForFunction(() => [...document.querySelectorAll('.k-nav a')].map(a => a.textContent).join() === '오늘,도구');
  ok('오늘 화면·머리글 과목 탭에서 빠진다', !(await page.textContent('main')).includes('다음 공개'));
  await page.goto('http://localhost:8098/k/manage.html#courses');
  await page.waitForSelector('text=지난 과목 1개');
  ok('관리 [과목]의 지난 과목에 보인다', (await page.textContent('#crs-old')).includes('1학년 정보'));

  // ── 노션에서 모두 가져오기(옛 tools/kaka-migrate 가 만든 차시) ──
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    await setDoc(doc(db, 'courses/mig'), { name: '앱 프로그래밍', i18n: {}, year: 2026, semester: 2, schoolName: 'S중', grade: '1', classes: ['1', '2'], units: [{ id: 'u1', name: '폭탄 앱', i18n: {} }], status: 'active' });
    await setDoc(doc(db, 'course_lessons/nt-p1'), { courseId: 'mig', unitId: 'u1', order: 1, name: '폭탄 돌리기', i18n: {}, docId: null, openTo: ['1', '2'], standards: [],
      notion: { slug: 'boom', pageId: 'p1', tools: [{ tool: 'board', title: '결과 나누기', boards: { 1: { name: 'B', school: 'S중', grade: '1', group: '1' } } }] } });
    await setDoc(doc(db, 'course_lessons/nt-p2'), { courseId: 'mig', unitId: 'u1', order: 2, name: '이미 옮김', i18n: {}, docId: 'keep', openTo: ['1'], standards: [], notion: { slug: 'x', pageId: 'p2', tools: [] } });
    await setDoc(doc(db, 'docs/keep'), { kind: 'lesson', blocks: [{ id: 'k1', type: 'paragraph', data: { text: '선생님이 고친 글' } }], tr: {} });
  });
  await page.goto('http://localhost:8098/k/course.html?id=mig');
  await page.waitForSelector('text=노션에서 옮길 차시 1개');
  await page.click('#nt-all');
  await page.waitForSelector('text=1개 차시를 옮겼습니다');
  const rd = async p => { let v; await env.withSecurityRulesDisabled(async c => { v = (await getDoc(doc(c.firestore(), p))).data(); }); return v; };
  const l1 = await rd('course_lessons/nt-p1'), d1 = await rd('docs/nt-p1'), c1 = await rd('courses/mig');
  ok('가져오기: 나눠 읽기까지 노션 페이지 ID로', noteCalls.length === 2 && noteCalls.every(p => p === 'p1'), JSON.stringify(noteCalls));
  ok('가져오기: 문서 ID = 차시 ID, 차시에 docId', l1.docId === 'nt-p1' && d1?.lessonId === 'nt-p1' && d1.courseId === 'mig');
  ok('가져오기: 노션 블록 + 계획의 게시판 블록, 블록마다 ID(안쪽 포함)', d1.blocks.length === 4 && d1.blocks.every(b => b.id) && d1.blocks[2].data.blocks[0].id && d1.blocks[3].type === 'tool' && d1.blocks[3].data.boards['1'].name === 'B', JSON.stringify(d1.blocks));
  ok('가져오기: 세 언어 번역 초안(안쪽 글까지)', ['zh', 'ru', 'en'].every(k => Object.keys(d1.tr[k] || {}).length === 4) && d1.tr.en[d1.blocks[2].id].data.blocks[0].data.text === '[en] 안쪽 글', JSON.stringify(d1.tr.en));
  ok('가져오기: 차시·단원·과목 이름 번역', l1.i18n.en === '[en] 폭탄 돌리기' && c1.units[0].i18n.en === '[en] 폭탄 앱' && c1.i18n.en === '[en] 앱 프로그래밍');
  ok('가져오기: 이미 옮긴 차시(문서 있음)는 건드리지 않음', (await rd('docs/keep')).blocks[0].data.text === '선생님이 고친 글');
  ok('가져오기: 다 옮기면 버튼이 없어짐', !(await page.$('#nt-all')));

  // 시험 시간을 교시로(§8.37): 시간표가 있으면 "시간표대로" — 1학년 1반은 그날 1교시, 수업 없는 1학년 2반은 뺌
  await env.withSecurityRulesDisabled(async c => { const db = c.firestore();
    await setDoc(doc(db, 'exams/EXP'), { title: '교시 시험', createdAt: new Date() });
    await setDoc(doc(db, 'exam_assignments/ASP1'), { examId: 'EXP', schoolName: 'S중', grade: '1', class: '1', status: 'OFF', createdAt: new Date() });
    await setDoc(doc(db, 'exam_assignments/ASP2'), { examId: 'EXP', schoolName: 'S중', grade: '1', class: '2', status: 'OFF', createdAt: new Date() });
  });
  await page.goto("http://localhost:8098/admin.html"); await page.waitForSelector('#section-exam.active #examTab-list:not(.hidden)');
  for (let i = 0; i < 30; i++) { await page.click('#examSubTab-assign'); await page.waitForTimeout(500); if (await page.evaluate(() => !!document.querySelector('.ag-h button[onclick^="openLockModal"]')?.offsetParent)) break; }
  await page.waitForTimeout(800);
  await page.click('.ag-h button[onclick^="openLockModal"]');
  await page.waitForFunction(() => document.getElementById('lk_perRow')?.style.display === '', null, { timeout: 15000 });
  ok('시험 시간 창: 교시 고르기(수업 없는 반이 있으면 "시간표대로"를 미리 고르지 않음)', await page.evaluate(() => document.getElementById('lk_per').value === '' && document.getElementById('lk_per').options.length === 4));
  await page.selectOption('#lk_per', 'tt');
  const prev = await page.textContent('#lk_prev');
  ok('"시간표대로": 반마다 그날 교시, 수업 없는 반은 뺀다고 표시', /1학년 1반 · 1교시/.test(prev) && /수업 없음/.test(prev), prev);
  await page.click('#lockModal .btn.accent');
  const asp = async id => (await rd('exam_assignments/' + id)) || {};
  await page.waitForTimeout(1500);
  const a1 = await asp('ASP1'), a2 = await asp('ASP2');
  ok('시간표대로 저장: 1반 = 1교시(45분), 수업 없는 2반은 안 걸림', a1.lockStart && a1.lockEnd && a1.lockEnd.toMillis() - a1.lockStart.toMillis() === 45 * 60000 && !a2.lockStart, JSON.stringify({ a1, a2 }));
  await page.click('.ag-r button[onclick^="openLockModal"]');
  await page.waitForFunction(() => document.getElementById('lk_perRow')?.style.display === '', null, { timeout: 15000 });
  await page.selectOption('#lk_per', '1');
  ok('교시 하나 고르면 시작·끝 시각이 채워짐', await page.evaluate(() => /^\d\d:\d\d$/.test(document.getElementById('lk_s').value) && document.getElementById('lk_s').value !== document.getElementById('lk_e').value && !document.getElementById('lk_s').disabled));
  await page.click('#lockModal button:has-text("닫기")');

  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("http://localhost:8098/k/course.html?id=mig"); await page.waitForTimeout(1500);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  ok('폰 너비에서 가로 스크롤 없음', !wide);
  ok('화면 오류 없음', errors.length === 0, errors.join(' / '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message + ' / 화면: ' + (await page.textContent('body').catch(() => '')).slice(0, 400) + ' / ' + errors.join(' / ')); if (SHOT) await page.screenshot({ path: SHOT + '/k-error.png' }); }

await browser.close(); srv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);
