// 과목 [평가] 탭 평가 계획(PLATFORM-DESIGN §4.2·§8.27) e2e — 계획서 옮기기 스크립트를 에뮬레이터에 돌리고, 보기·고치기·차시 주차 고르기·빈 계획 만들기
import { chromium } from 'playwright-core';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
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
const TXT = path.join(process.env.HOME, 'code/Ohweb-backups/plans/2026-2-정보과-평가운영계획.txt');
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'courses/BWlWY7L3740zvSTOFYHB'), { name: '정보', year: 2026, semester: 2, schoolName: 'S중', grade: '1', classes: ['1'], units: [{ id: 'u1', name: '프로그래밍' }], status: 'active' });
  await setDoc(doc(db, 'courses/mig-2026-2-app'), { name: '앱 프로그래밍', year: 2026, semester: 2, schoolName: 'S중', grade: '2', classes: ['1'], units: [{ id: 'u1', name: '앱' }], status: 'active' });
  await setDoc(doc(db, 'courses/C0'), { name: '빈 과목', year: 2026, semester: 2, schoolName: 'S중', grade: '3', classes: ['1'], units: [{ id: 'u1', name: '단원' }], status: 'active' });
  await setDoc(doc(db, 'students/S1'), { name: '김하늘', schoolName: 'S중', grade: '1', class: '1', number: 1, registered: true });
  await setDoc(doc(db, 'students/S2'), { name: '이도윤', schoolName: 'S중', grade: '1', class: '1', number: 2, registered: true });
  await setDoc(doc(db, 'students/S3'), { name: '박서준', schoolName: 'S중', grade: '1', class: '1', number: 3, registered: true });
  await setDoc(doc(db, 'score_results/SA1_S3'), { assessmentId: 'SA1', studentId: 'S3', classKey: 'S중__g1__c1', score: 12, status: 'normal', published: false }); // 안 냈지만 기본점수를 받음 = 미응시 아님
  await setDoc(doc(db, 'score_assessments/SA1'), { title: '스크래치 1차', subject: '정보', term: '2026-2', maxScore: 25, baseScore: 12, classKeys: ['S중__g1__c1'], publishedClasses: [], criteria: [{ label: '변수', max: 25 }], sources: [{ type: 'work', lessonId: 'L1', blockId: 'b1' }] });
  await setDoc(doc(db, 'work/S1_L1_b1'), { studentId: 'S1', lessonId: 'L1', blockId: 'b1', content: '' }); // 내기만 하고 빈 것 = 응시
  await setDoc(doc(db, 'score_assessments/SA0'), { title: '다른 학기', subject: '정보', term: '2026-1', maxScore: 10, classKeys: [], publishedClasses: [] });
  await setDoc(doc(db, 'score_results/SA1_S1'), { assessmentId: 'SA1', studentId: 'S1', classKey: 'S중__g1__c1', score: 20, status: 'normal', published: false });
  await setDoc(doc(db, 'course_lessons/L1'), { courseId: 'BWlWY7L3740zvSTOFYHB', unitId: 'u1', order: 1, name: '도형펜슬 수행평가', openTo: [], standards: [] });
  await setDoc(doc(db, 'course_lessons/L2'), { courseId: 'BWlWY7L3740zvSTOFYHB', unitId: 'u1', order: 2, name: '새 차시', openTo: [], standards: [] });
  await setDoc(doc(db, 'course_lessons/L3'), { courseId: 'mig-2026-2-app', unitId: 'u1', order: 1, name: '내 앱 만들기', openTo: [], standards: ['손으로 쓴 것'] });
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
}).listen(8097);

let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };
const readAll = async name => { let out = []; await env.withSecurityRulesDisabled(async c => { out = (await getDocs(collection(c.firestore(), name))).docs.map(d => d.data()); }); return out; };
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
  if (u.startsWith('https://classnote.gwansan.com/api/comci?')) { // 수업일지 시간표: 지금(10분 전 시작) 1교시 = 1학년 1반 정보(§8.26)
    const k = new Date(Date.now() + 9 * 3600000), s0 = Math.max(0, k.getUTCHours() * 60 + k.getUTCMinutes() - 10), hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    ttQs.push(new URL(u).search);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ times: [`1(${hm(s0)})`], lessons: [{ date: k.toISOString().slice(0, 10), period: 1, grade: 1, class: 1, subjectName: '정보' }] }) });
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
const readDoc = async p => { let out = null; await env.withSecurityRulesDisabled(async c => { const s = await getDoc(doc(c.firestore(), p)); out = s.exists() ? s.data() : null; }); return out; };
const hasTxt = existsSync(TXT);
try {
  // ① 계획서 옮기기 스크립트(확인 → 쓰기)를 에뮬레이터에
  if (hasTxt) {
    const run = args => execFileSync('node', ['../tools/assess-plan/2026-2.mjs', ...args], { env: { ...process.env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8181' }, encoding: 'utf8' });
    const dry = run([]);
    ok('옮기기: 계획서 숫자와 같다(기본점수·조합·논술형)', /확인 끝/.test(dry) && !/❌/.test(dry), dry.slice(-300));
    run(['--apply']);
    const p1 = await readDoc('assess_plans/BWlWY7L3740zvSTOFYHB');
    ok('옮기기: 1학년 영역 4·주차 21·성취기준', p1?.areas?.length === 4 && p1.weeks.length === 21 && p1.standards.some(s => s.code === '9정03-05' && s.levels.E));
    const l1 = await readDoc('course_lessons/L1'), l3 = await readDoc('course_lessons/L3');
    ok('옮기기: 차시에 주차·성취기준', l1.weekId === 'w9-3' && l1.standards.join() === '9정03-05,9정03-06,9정03-07');
    ok('옮기기: 손으로 쓴 성취기준은 그대로', l3.weekId === 'w11-4' && l3.standards.join() === '손으로 쓴 것');
    const again = run(['--apply']);
    ok('옮기기: 다시 돌려도 계획을 덮어쓰지 않음', /건너뜀/.test(again));
  } else {
    console.log('(계획서 글자 파일 없음 — 옮기기 검사 건너뜀)');
    await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'assess_plans/BWlWY7L3740zvSTOFYHB'), { courseId: 'x', cut: [90, 80, 70, 60], areas: [{ id: 'a1', name: '문제를 해결하는 프로그래밍하기', max: 100, standards: ['9정03-05'], when: { month: 9, week: 3 }, task: 't', methods: ['포트폴리오'], ai: 'deny', items: [{ id: 'a1e1', name: '데이터를 순차적으로 저장하고 활용하기', points: 100, essay: false, levels: [{ score: 100, text: '다' }, { score: 10, text: '못함' }] }] }], weeks: [{ id: 'w9-3', month: 9, week: 3, unit: 'u', standards: ['9정03-05'], methods: [], focus: 'f', assess: true }], standards: [] }); });
  }

  // ② [평가] 탭: 처음은 채점(평가마다 반 줄) → [평가 계획]은 같은 탭 안 따로 보기(#plan, §8.50)
  await page.goto('http://localhost:8097/k/course.html?id=BWlWY7L3740zvSTOFYHB#assess');
  await page.waitForSelector('.as-head', { timeout: 15000 });
  await page.waitForSelector('[data-area="a1"]', { timeout: 15000 });
  ok('평가 탭: 처음은 채점 — 계획은 안 보임', !(await page.$('.pa')) && await page.isVisible('[data-view="plan"]'));
  await page.click('[data-view="plan"]');
  await page.waitForSelector('.pa h2');
  ok('[평가 계획] → 주소 #plan', page.url().endsWith('#plan'))
  const sum = await page.textContent('.pa-sum');
  ok('평가 탭: 계획 요약(100점·논술형)', /수행평가 100점/.test(sum) && (!hasTxt || /논술형 30%/.test(sum)), sum);
  ok('평가 탭: 앞뒤 안 맞는 곳 없음', !(await page.$('.pa .k-callout--warn')));
  await page.click('details.pa-area[data-open-id="a1"] > summary');
  ok('영역 펼치기: 기본점수·나올 수 있는 점수', /기본 10/.test(await page.textContent('details[data-open-id="a1"] summary')) || !hasTxt);
  // 요소 고치기: 수행 수준 한 줄 바꾸기 → 기본점수 다시 계산, 펼친 영역은 그대로 펼침
  await page.click('[data-pitem="a1e1"]');
  await page.waitForSelector('.k-dialog textarea[name="levels"]');
  const lv = await page.inputValue('.k-dialog textarea[name="levels"]');
  await page.fill('.k-dialog textarea[name="levels"]', lv.replace(/^\d+ (데이터를 순차적으로 저장하지 못함|못함)$/m, '1 $1'));
  await page.click('.k-dialog .k-dialog__actions button:last-child');
  await page.waitForSelector('.k-dialog', { state: 'detached' });
  await page.waitForFunction(h => new RegExp(h ? '기본 9 ' : '기본 1 ').test(document.querySelector('details[data-open-id="a1"] summary')?.textContent + ' '), hasTxt);
  ok('요소 고치기: 저장·기본점수 다시 계산', true);
  ok('요소 고치기: 펼친 영역이 그대로', await page.$eval('details[data-open-id="a1"]', d => d.open));
  const pdb = await readDoc('assess_plans/BWlWY7L3740zvSTOFYHB');
  ok('요소 고치기: DB에 수준 점수', pdb.areas[0].items[0].levels.at(-1).score === 1);
  // 점수로 시작하지 않는 줄은 막는다
  await page.click('[data-pitem="a1e1"]');
  await page.fill('.k-dialog textarea[name="levels"]', '점수 없는 줄');
  await page.click('.k-dialog .k-dialog__actions button:last-child');
  await page.waitForSelector('text=점수로 시작하지 않는 줄');
  ok('요소 고치기: 잘못된 줄은 저장 안 함', (await readDoc('assess_plans/BWlWY7L3740zvSTOFYHB')).areas[0].items[0].levels.length > 1);
  // 영역 고치기: AI 허용
  await page.click('[data-parea="a1"]');
  await page.waitForSelector('.k-dialog select[name="ai"]');
  await page.selectOption('.k-dialog select[name="ai"]', 'allow');
  await page.fill('.k-dialog [name="aiNote"]', '아이디어만');
  await page.click('.k-dialog .k-dialog__actions button:last-child');
  await page.waitForSelector('text=AI 허용 (아이디어만)');
  ok('영역 고치기: AI 허용·범위', (await readDoc('assess_plans/BWlWY7L3740zvSTOFYHB')).areas[0].ai === 'allow');
  if (SHOT) await page.screenshot({ path: SHOT + '/k-assess-plan.png', fullPage: true });

  // ②-2 채점 잇기(§8.28) — 채점 보기에서
  await page.click('[data-view="grade"]');
  await page.waitForSelector('[data-pstart="a1"]', { timeout: 15000 });
  ok('채점: 연결 없는 영역에 [채점 시작]·[잇기]', await page.isVisible('[data-plink="a1"]'));
  await page.click('[data-plink="a1"]');
  await page.waitForSelector('.k-dialog select[name="aid"]');
  const opts = await page.$$eval('.k-dialog select[name="aid"] option', os => os.map(o => o.value));
  ok('채점 잇기: 이 학기 평가만', opts.includes('SA1') && !opts.includes('SA0'), opts.join());
  await page.selectOption('.k-dialog select[name="aid"]', 'SA1');
  await page.click('.k-dialog .k-dialog__actions button:last-child');
  await page.waitForSelector('[data-area="a1"] a[href*="#score=SA1"]');
  const line = (await page.textContent('[data-area="a1"]')).replace(/\s+/g, ' ');
  ok('채점 현황: 반별 채점 수·남음', /1반\s*2\/3명 채점/.test(line) && /남음 1/.test(line), line.slice(0, 300));
  const side = (await page.textContent('aside.side')).replace(/\s+/g, ' ');
  ok('미응시: 낸 기록 없는 학생만(빈 제출은 응시)', /미응시 1/.test(line) && /1반 2 이도윤/.test(side) && !/김하늘/.test(side) && !/박서준/.test(side), side.slice(0, 400));
  ok('미응시 모아 보기 링크 = 같은 화면 안(#abs)', (await page.getAttribute('aside.side a[data-gs="abs"]', 'href')) === 'course.html?id=BWlWY7L3740zvSTOFYHB#abs');
  ok('채점 현황: 계획과 다른 기본점수 알림', /계획과 다름: 기본점수 12/.test(line));
  ok('채점 잇기: DB', (await readDoc('assess_plans/BWlWY7L3740zvSTOFYHB')).areas[0].scoreId === 'SA1');
  const href = await page.getAttribute('[data-area="a1"] a[href*="&c="]', 'href');
  ok('반 이름 = 같은 화면 안 그 반 채점(#score=)', href === 'course.html?id=BWlWY7L3740zvSTOFYHB#score=SA1&c=' + encodeURIComponent('S중__g1__c1'), href);
  if (hasTxt) {
    await page.click('[data-pstart="a2"]');
    await page.waitForSelector('.k-dialog [name="title"]');
    await page.click('.k-dialog .k-dialog__actions button:last-child');
    await page.waitForSelector('[data-area="a2"] a[href*="#score="]');
    const p2 = await readDoc('assess_plans/BWlWY7L3740zvSTOFYHB');
    const sa = await readDoc('score_assessments/' + p2.areas[1].scoreId);
    ok('채점 시작: 계획대로 평가 만듦', sa && sa.maxScore === 30 && sa.baseScore === 10 && sa.criteria.length === 3 && sa.criteria[0].levels.length === 5 && sa.criteria[0].levels[0].desc && sa.classKeys.join() === 'S중__g1__c1' && sa.plan.areaId === 'a2' && sa.term === '2026-2', JSON.stringify(sa).slice(0, 200));
  }
  // ③ 평가 안 화면(평가 목록·미응시·학기 성적)이 과목 화면 안에서 열림 — grades.html 로 가지 않음(§8.54 조각 9)
  await page.goto('http://localhost:8097/k/course.html?id=BWlWY7L3740zvSTOFYHB#assess');
  await page.waitForSelector('.as-head'); await page.evaluate(() => { window.__same = 1; });
  await page.click('.as-head a[data-gs="list"]:not([data-gs-new])');
  await page.waitForSelector('#gsRoot #gs-body tr[data-aid]', { timeout: 15000 });
  ok('[평가 목록]은 페이지 이동 없이 과목 화면 안(#list): 이 과목 평가만', await page.evaluate(() => window.__same === 1 && location.hash === '#list' && !!document.querySelector('.ch-sub') && document.querySelectorAll('#gsRoot #gs-body tr[data-aid]').length >= 1));
  await page.click('#gsRoot #tabs [data-tab="abs"]');
  await page.waitForSelector('#gsRoot .ab-a', { timeout: 15000 });
  ok('미응시 탭도 같은 자리(주소 #abs)', await page.evaluate(() => location.hash === '#abs' && window.__same === 1));
  await page.click('.ch-sub a[data-sub="sem"]');
  await page.waitForSelector('#gsRoot .gs-h', { timeout: 15000 });
  ok('[학기 성적]도 같은 자리(#sem), 머리의 현재 탭이 학기 성적', await page.evaluate(() => location.hash === '#sem' && window.__same === 1 && document.querySelector('.ch-sub a[data-sub="sem"]').getAttribute('aria-current') === 'page'));
  await page.click('.ch-sub a[data-sub="grade"]'); await page.waitForSelector('.as-head');
  await page.click('.as-head a[data-gs-new]');
  await page.waitForSelector('.g-modal', { timeout: 15000 });
  ok('[새 평가]는 평가 목록 위에서 바로 새 평가 창', await page.evaluate(() => location.hash === '#list' && !!document.querySelector('.g-modal')));
  await page.keyboard.press('Escape');
  // ④ 반별 채점 화면도 과목 화면 안에서(§8.54 조각 10): 반 이름 → #score= → 표·점수·돌아가기
  await page.goto('http://localhost:8097/k/course.html?id=BWlWY7L3740zvSTOFYHB#assess'); await page.reload();
  await page.waitForSelector('[data-area="a1"] a[href*="#score=SA1"]'); await page.evaluate(() => { window.__same = 1; });
  await page.click('[data-area="a1"] a[href*="&c="]');
  await page.waitForSelector('#gdRoot .g-tbl tbody tr[data-sid]', { timeout: 15000 });
  ok('반 이름 → 페이지 이동 없이 과목 화면 안 채점 표(#score=)', await page.evaluate(() => window.__same === 1 && location.hash.startsWith('#score=SA1') && !!document.querySelector('.ch-sub') && document.querySelectorAll('#gdRoot .g-tbl tbody tr[data-sid]').length === 3));
  await page.click('#gdRoot .g-tbl tbody tr[data-sid="S2"]');
  await page.waitForSelector('#side .g-save, #side #b-save', { timeout: 10000 });
  ok('학생을 고르면 오른쪽 채점 칸 + 주소에 학생(s=)', await page.evaluate(() => location.hash.includes('&s=S2') && !!document.querySelector('#side #b-save')));
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => location.hash.includes('&s=S1'), null, { timeout: 5000 });
  ok('← 키로 앞 학생(단축키 살아 있음)', true);
  await page.click('#gdRoot .g-crumb a[data-gs="list"]');
  await page.waitForSelector('#gsRoot #gs-body', { timeout: 15000 });
  await page.evaluate(() => { window.__k = 0; });
  await page.keyboard.press('ArrowRight');
  ok('돌아간 뒤에는 채점 단축키가 풀림(목록 화면 주소 #list 유지)', await page.evaluate(() => location.hash === '#list' && window.__same === 1));
  // 옛 score.html#a=…&c=… → kaká 채점 화면 그 반(§8.39)
  await page.goto('http://localhost:8097/score.html#a=SA1&c=' + encodeURIComponent('S중__g1__c1'));
  await page.waitForURL(/\/k\/grade\.html\?a=SA1&c=/, { timeout: 15000 });
  ok('옛 주소 → 채점 화면 그 반', new URL(page.url()).searchParams.get('c') === 'S중__g1__c1');
  await page.goto('http://localhost:8097/k/course.html?id=BWlWY7L3740zvSTOFYHB#plan');
  await page.waitForSelector('.pa h2');

  // ③ 수업 탭 차시 창에서 주차 고르기 → 성취기준이 채워짐
  await page.click('[data-tab="lessons"]');
  await page.click('[data-edit="L2"]');
  await page.waitForSelector('.k-dialog select[name="weekId"]');
  await page.selectOption('.k-dialog select[name="weekId"]', 'w9-3');
  ok('차시 창: 주차 고르면 성취기준이 채워짐', /9정03-05/.test(await page.inputValue('.k-dialog [name="standards"]')));
  await page.click('.k-dialog .k-dialog__actions button:last-child');
  await page.waitForSelector('.k-dialog', { state: 'detached' });
  for (let i = 0; i < 50 && (await readDoc('course_lessons/L2')).weekId !== 'w9-3'; i++) await new Promise(r => setTimeout(r, 100));
  ok('차시 창: 저장·차시 줄에 주차', (await readDoc('course_lessons/L2')).weekId === 'w9-3');

  // ④ 계획 없는 과목 → 빈 계획 만들기 → 영역 넣기
  await page.goto('http://localhost:8097/k/course.html?id=C0#assess');
  await page.waitForSelector('text=평가가 없습니다');
  ok('계획·평가 없는 과목: 채점 보기 안내', true);
  await page.click('[data-view="plan"]');
  await page.waitForSelector('#pa-new');
  ok('계획 없는 과목: 안내', true);
  await page.click('#pa-new');
  await page.waitForSelector('#pa-add-area');
  await page.click('#pa-add-area');
  await dlg({ name: '새 영역', max: '100', when: '10월 2주', standards: '9정01-01' });
  await page.waitForSelector('text=새 영역');
  const c0 = await readDoc('assess_plans/C0');
  ok('빈 계획: 영역 넣기', c0.areas[0].name === '새 영역' && c0.areas[0].when.month === 10 && c0.areas[0].standards[0] === '9정01-01');
  ok('빈 계획: 요소 없으면 경고', /앞뒤가 안 맞는 곳/.test(await page.textContent('.pa')));
  await page.setViewportSize({ width: 390, height: 800 });
  ok('폰 너비에서 가로 스크롤 없음', !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  ok('화면 오류 없음', errors.length === 0, errors.join(' / '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message + ' / 화면: ' + (await page.textContent('body').catch(() => '')).slice(0, 400) + ' / ' + errors.join(' / ')); if (SHOT) await page.screenshot({ path: SHOT + '/k-assess-error.png' }); }

await browser.close(); srv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);
