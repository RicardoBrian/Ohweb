// 관찰 기록 e2e — admin k/obs.html (PLATFORM-DESIGN §5.3·§8.21)
//   PC: 자리판(저장한 자리 배치 모양, 배치에 없는 학생 따로) · 관찰 기간 띠·기록 없는 학생 · 학생 누르고 빠른 문구+한 줄 → observations(차시·성취기준·기간 저절로) · 고치기·지우기 · 관찰 설정
//   폰: 머리글 없이 자리판 → 아래 판에서 저장 · 연결이 끊겨도 이 기기에 두었다가 올림
//   세특: k/setuk.html 학생 근거에 관찰. 자리 배치(seat_plans)는 읽기만.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, collection, Timestamp } from 'firebase/firestore';
import { termOf, dayOf, seatLayout, periodNow, obsForSetuk } from '../ohweb/public/k/obs-core.js';
import { periodTimes, nowSlot, courseFor, hm } from '../ohweb/public/k/now-class.js';

const ADMIN_ROOT = new URL('../ohweb/public', import.meta.url).pathname;
const KAKA = new URL('../ohinfo/public/kaka', import.meta.url).pathname;
const FB = new URL('./.fbcdn', import.meta.url).pathname;
const ADMIN_EMAIL = 'qjatjr7575@gmail.com';
const SHOT = process.env.SHOT_DIR;
const rules = readFileSync(new URL('../ohweb-firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'ohweb-93062', firestore: { rules, host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await fetch('http://127.0.0.1:9099/emulator/v1/projects/ohweb-93062/accounts', { method: 'DELETE' });
let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };

// ── 공통 함수 ──
ok('학기: 11월 = 2학기, 1월 = 지난해 2학기, 3월 = 1학기', termOf(Date.UTC(2026, 10, 29)) === '2026-2' && termOf(Date.UTC(2027, 0, 10)) === '2026-2' && termOf(Date.UTC(2027, 2, 3)) === '2027-1');
const lay = seatLayout({ room: { rows: 2, cols: 2, cells: 'ss.s', order: 'snake' }, seats: [{ no: 1, sid: 'A' }, { no: 2, sid: 'B' }, { no: 3, sid: 'GONE' }] }, ['A', 'B', 'C']);
ok('자리판: 교실 모양·번호 순서(뱀) 그대로, 지금 반에 없는 학생은 빈자리, 자리 없는 학생은 따로', lay.cols === 2 && lay.cells[0].sid === 'A' && lay.cells[1].sid === 'B' && lay.cells[2] === null && lay.cells[3].no === 3 && lay.cells[3].sid === null && lay.rest.join() === 'C', JSON.stringify(lay));
ok('관찰 기간: 날짜·반', periodNow([{ id: 'p', start: '2026-11-01', end: '2026-11-30', classKeys: ['K'] }], 'K', Date.UTC(2026, 10, 29)) && !periodNow([{ id: 'p', start: '2026-11-01', end: '2026-11-30', classKeys: ['K'] }], 'X', Date.UTC(2026, 10, 29)));
ok('세특 근거: 학기·과목', obsForSetuk([{ term: 't', subject: '정보', at: 2 }, { term: 't', at: 1 }, { term: 'x' }, { term: 't', subject: '윤리' }], 't', '정보').map(o => o.at).join() === '1,2');

// 지금 수업(§8.26): 수업 길이(점심 간격은 빼고), 종 5분 전~끝, 쉬는 시간은 없음, 학교(…학교 생략)·학년·반·과목 이름으로 과목
{
  const T = ['1(09:10)', '2(10:05)', '3(11:00)', '4(11:55)', '5(13:35)'], L = [{ date: '2026-11-30', period: 4, grade: 1, class: 2, subjectName: '정보' }];
  const at = (h, m) => Date.UTC(2026, 10, 30, h - 9, m);
  ok('시간표: 45분 수업(점심 간격 무시), 4교시 11:55~12:40', periodTimes(T)[3].end === 12 * 60 + 40);
  ok('지금 교시: 종 5분 전·수업 중이면 그 반, 쉬는 시간·다른 날이면 없음', nowSlot(L, T, at(11, 50))?.class === 2 && nowSlot(L, T, at(12, 39))?.period === 4 && !nowSlot(L, T, at(12, 41)) && !nowSlot(L, T, at(11, 30)) && !nowSlot(L, T, at(11, 50) + 86400000));
  const cs = [{ id: 'a', name: '스포츠', schoolName: 'S중학교', grade: '1', classes: ['2'], year: 2026, semester: 2 }, { id: 'b', name: '정보', schoolName: 'S중학교', grade: '1', classes: ['2반'], year: 2026, semester: 2 }, { id: 'c', name: '정보', schoolName: 'S중학교', grade: '1', classes: ['2'], status: 'archived' }];
  const m = courseFor(cs, 'S중', nowSlot(L, T, at(12, 0)));
  ok('과목 잇기: 학교 이름(학교 생략)·학년·반, 여럿이면 과목 이름, 지난 과목 빼기', m?.course.id === 'b' && m.cls === '2반' && !courseFor(cs, '다른중', nowSlot(L, T, at(12, 0))));
}
const KEY = 'S중__g1__c2', TERM = termOf(), TODAY = dayOf();
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'students/StuA'), { name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3 });
  await setDoc(doc(db, 'students/StuC'), { name: '최학생', schoolName: 'S중', grade: '1', class: '2', number: 4 });
  await setDoc(doc(db, 'students/StuD'), { name: '나중에', schoolName: 'S중', grade: '1', class: '2', number: 5 });
  await setDoc(doc(db, 'students/StuB'), { name: '박학생', schoolName: 'S중', grade: '1', class: '3', number: 1 });
  await setDoc(doc(db, 'seat_plans/OLD'), { classKey: KEY, title: '옛 배치', room: { name: '교실', rows: 1, cols: 3, cells: 'sss', order: 'row' }, seats: [{ no: 1, sid: 'StuC' }], createdAt: Timestamp.fromMillis(1000) });
  await setDoc(doc(db, 'seat_plans/NEW'), { classKey: KEY, title: '새 배치', room: { name: '컴퓨터실', rows: 2, cols: 2, cells: 'ss.s', order: 'row' }, seats: [{ no: 1, sid: 'StuA', number: '3', name: '김학생' }, { no: 2, sid: 'StuC', number: '4', name: '최학생' }], absent: [], createdAt: Timestamp.fromMillis(2000) });
  await setDoc(doc(db, 'courses/C1'), { name: '정보', schoolName: 'S중', grade: '1', classes: ['2', '3'], units: [{ id: 'u1', name: '반복' }], status: 'active', year: 2026, semester: 2 });
  await setDoc(doc(db, 'course_lessons/L1'), { courseId: 'C1', unitId: 'u1', order: 1, name: '반복문', openTo: ['2'], standards: ['9정04-02'] });
  await setDoc(doc(db, 'course_lessons/L2'), { courseId: 'C1', unitId: 'u1', order: 2, name: '아직 안 연 차시', openTo: [] });
  await setDoc(doc(db, 'observation_settings/main'), { tags: ['협력', '좋은 질문'], periods: [{ id: 'P1', name: '인공지능 윤리', start: '2020-01-01', end: '2099-12-31', classKeys: [] }] });
  await setDoc(doc(db, 'score_assessments/SA1'), { title: '반복 평가', subject: '정보', term: TERM, classKeys: [KEY], maxScore: 10 });
});
const signUp = async (email, password) => (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json());
const adminUid = (await signUp(ADMIN_EMAIL, 'adminpw1')).localId;
await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/ohweb-93062/accounts:update', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ localId: adminUid, emailVerified: true }) });
const adminConf = `import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const app = initializeApp({ apiKey: 'fake', projectId: 'ohweb-93062', authDomain: 'localhost' });
export const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8181);
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
if (!auth.currentUser) await signInWithEmailAndPassword(auth, '${ADMIN_EMAIL}', 'adminpw1');`;
const type = p => p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.svg') ? 'image/svg+xml' : 'text/html; charset=utf-8';
const asrv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/firebase-config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(adminConf); }
  try { const body = readFileSync(path.join(ADMIN_ROOT, p)); res.writeHead(200, { 'content-type': type(p) }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(8098);
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const newCtx = async (opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOT ? 2 : 1, ...opts });
  await ctx.route('**/*', route => {
    const u = route.request().url();
    const g = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
    if (g) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, g[1])) });
    const k = u.match(/^https:\/\/kakainfo\.com\/kaka\/([a-z-]+\.(css|svg|js))(?:\?v=\w+)?$/);
    if (k) return route.fulfill({ status: 200, contentType: type(k[1]), body: readFileSync(path.join(KAKA, k[1])) });
    if (u.startsWith('http://localhost:8098') || u.startsWith('http://127.0.0.1')) return route.continue();
    return route.abort();
  });
  return ctx;
};
const errors = [];
const watch = page => {
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|ERR_INTERNET_DISCONNECTED|Could not reach Cloud Firestore|WebChannelConnection|net::/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept());
};
const obsDocs = async () => { let l; await env.withSecurityRulesDisabled(async c => { l = (await getDocs(collection(c.firestore(), 'observations'))).docs.map(d => ({ id: d.id, ...d.data() })); }); return l; };
const until = async (f, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await f(); if (v) return v; await new Promise(r => setTimeout(r, 250)); } return null; };
const URL_ = `http://localhost:8098/k/obs.html?class=${encodeURIComponent(KEY)}`;

try {
  // ── PC ──
  const ctx = await newCtx(), page = await ctx.newPage(); watch(page);
  await page.goto(URL_);
  await page.waitForSelector('.k-seat[data-sid="StuA"]', { timeout: 15000 });
  ok('PC: 머리글·반 고르기, 오늘 차시(마지막으로 연 차시)', await page.locator('.k-header').count() === 1 && (await page.textContent('#sub')).includes('1-1 반복문'));
  ok('PC: 마지막 자리 배치 모양(2×2, 통로 하나), 배치에 없는 학생은 따로', await page.evaluate(() => {
    const g = document.querySelector('.k-seats'); return g.style.getPropertyValue('--cols') === '2' && g.querySelectorAll('.k-seat.is-empty').length === 1 && g.querySelector('.k-seat[data-sid="StuA"]') && !g.querySelector('[data-sid="StuD"]')
      && document.querySelector('.ob-rest') && document.querySelectorAll('.k-seats')[1].querySelector('[data-sid="StuD"]');
  }));
  ok('관찰 기간 띠: 이름·아직 기록 없는 학생 3명, 자리마다 "기록 없음"', /인공지능 윤리 관찰 기간.*아직 기록 없는 학생 3명/.test(await page.textContent('#band')) && await page.locator('.k-seat.ob-none').count() === 3);
  if (SHOT) await page.screenshot({ path: `${SHOT}/obs-pc.png`, fullPage: true });
  await page.click('.k-seat[data-sid="StuA"]');
  ok('학생 누르면 빠른 문구·한 줄·저절로 붙는 차시와 성취기준', await page.locator('#tags [data-tag]').count() === 2 && /1-1 반복문 · \[9정04-02\]/.test(await page.textContent('.ob-auto')) && await page.isChecked('#aff'));
  await page.click('#tags [data-tag="협력"]'); await page.fill('#txt', '친구에게 반복 블록 설명');
  await page.click('[data-act="save"]');
  const o1 = await until(async () => (await obsDocs()).find(o => o.studentId === 'StuA'));
  ok('저장 → observations(반·학기·날·문구·글·과목·차시·성취기준·기간)', o1 && o1.classKey === KEY && o1.term === TERM && o1.day === TODAY && o1.tags.join() === '협력' && o1.text === '친구에게 반복 블록 설명' && o1.subject === '정보' && o1.lessonId === 'L1' && o1.standards.join() === '9정04-02' && o1.periodId === 'P1' && o1.affective === '인공지능 윤리' && o1.by === 'pc' && o1.createdAt, JSON.stringify(o1));
  await until(() => page.evaluate(() => !(JSON.parse(localStorage.getItem('obs_queue') || '[]')).length));
  ok('띠: 기록 없는 학생 2명, 그 학생 자리는 "오늘 1"', /아직 기록 없는 학생 2명/.test(await page.textContent('#band')) && (await page.textContent('.k-seat[data-sid="StuA"] .k-seat__note')) === '오늘 1');
  ok('학생 기록 목록에 바로 보임', (await page.textContent('#panel .ob-list')).includes('친구에게 반복 블록 설명'));
  // 다음 학생 → 빈 채로 누르면 저장 없이 넘어감
  await page.click('[data-act="next"]');
  ok('[다음 학생 →] 번호 순 다음 학생', (await page.textContent('#panel h2')).includes('4번 최학생'));
  await page.click('#tags [data-tag="좋은 질문"]'); await page.uncheck('#aff'); await page.click('[data-act="save"]');
  // 저장은 기기 대기열(obs_queue)을 거쳐 올라간다 — 대기열이 빌 때까지 넉넉히 기다린다(가끔 8초를 넘겼다)
  await until(() => page.evaluate(() => !(JSON.parse(localStorage.getItem('obs_queue') || '[]')).length), 20000);
  const o2 = await until(async () => (await obsDocs()).find(o => o.studentId === 'StuC'), 20000);
  ok('빠른 문구만, 기간으로 안 묶기', o2 && o2.text === '' && o2.tags.join() === '좋은 질문' && o2.periodId === null);
  // 반 전체 목록(학생 고르기 풀기) → 고치기·지우기
  await page.click('[data-act="close"]');
  ok('반 전체 기록: 오늘 묶음에 두 개, 이름 붙음', /오늘/.test(await page.textContent('#panel .ob-day')) && await page.locator('#panel .ob-list li').count() === 2 && (await page.textContent('#panel')).includes('3번 김학생'));
  await page.locator(`#panel li[data-id="${o1.id}"] [data-act="edit"]`).click();
  await page.fill(`#panel li[data-id="${o1.id}"] [data-edit]`, '고친 글'); await page.locator(`#panel li[data-id="${o1.id}"] [data-act="esave"]`).click();
  ok('고치기 → DB', await until(async () => (await obsDocs()).find(o => o.id === o1.id)?.text === '고친 글'));
  await page.locator(`#panel li[data-id="${o2.id}"] [data-act="del"]`).click();
  ok('지우기 → DB', await until(async () => !(await obsDocs()).some(o => o.id === o2.id)));
  // 관찰 설정: 빠른 문구
  await page.click('#cfg'); await page.fill('textarea[name=tags]', '협력\n끈기\n창의적'); await page.click('.k-dialog .k-btn--primary');
  let cfg; await until(async () => { await env.withSecurityRulesDisabled(async c => { cfg = (await getDoc(doc(c.firestore(), 'observation_settings/main'))).data(); }); return cfg.tags.length === 3; });
  ok('관찰 설정: 빠른 문구 저장, 기간은 그대로', cfg.tags.join() === '협력,끈기,창의적' && cfg.periods[0].id === 'P1');
  // 세특 화면에 관찰 근거
  await page.goto(`http://localhost:8098/k/setuk.html?term=${TERM}&subject=정보&class=${encodeURIComponent(KEY)}`);
  await page.waitForSelector('#list tr[data-sid="StuA"]', { timeout: 15000 }); await page.click('#list tr[data-sid="StuA"]');
  ok('세특: 학생 근거에 수업 관찰(기간 표시)과 관찰 화면 링크', /수업 관찰 1개/.test(await page.textContent('#obs summary')) && /\[인공지능 윤리\] 협력 — 고친 글/.test(await page.textContent('#obs')) && (await page.getAttribute('#obs a', 'href')).includes('stu=StuA'));
  await ctx.close();

  // ── 폰 ──
  const pctx = await newCtx({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }), pp = await pctx.newPage(); watch(pp);
  await pp.goto('http://localhost:8098/k/obs.html');   // 주소에 반이 없어도 이 기기에서 마지막 반(첫 방문이면 수업하는 반 첫째)
  await pp.waitForSelector('.k-seat[data-sid]', { timeout: 15000 });
  ok('폰: 머리글 없음, 자리판이 바로, 수업하는 반', await pp.locator('.k-header').count() === 0 && (await pp.inputValue('#cls')) === KEY && await pp.locator('#panel').isHidden());
  if (SHOT) await pp.screenshot({ path: `${SHOT}/obs-phone.png` });
  await pp.tap('.k-seat[data-sid="StuD"]');
  ok('폰: 학생 누르면 아래 판, 바뀐 빠른 문구', await pp.locator('#panel').isVisible() && (await pp.textContent('#tags')).includes('끈기'));
  if (SHOT) await pp.screenshot({ path: `${SHOT}/obs-phone-sheet.png` });
  // 연결 끊김: 이 기기에 두었다가 연결되면 올림
  await pctx.setOffline(true);
  await pp.tap('#tags [data-tag="끈기"]'); await pp.tap('[data-act="save"]');
  ok('끊겼을 때: 판이 닫히고 "보낼 기록 1", 이 기기 줄에 있음', await pp.locator('#panel').isHidden() && /보낼 기록 1/.test(await pp.textContent('#q')) && await pp.evaluate(() => JSON.parse(localStorage.getItem('obs_queue')).length === 1));
  await pctx.setOffline(false); await pp.evaluate(() => dispatchEvent(new Event('online')));
  const o3 = await until(async () => (await obsDocs()).find(o => o.studentId === 'StuD'), 40000);
  ok('연결되면 올라감(by phone)', o3 && o3.by === 'phone' && o3.tags.join() === '끈기');
  ok('올라가면 줄이 비고 칩이 사라짐', await until(() => pp.evaluate(() => !JSON.parse(localStorage.getItem('obs_queue') || '[]').length && !document.querySelector('#q').textContent), 15000));
  await pp.tap('#list');
  ok('폰: 이 반 기록 목록', await pp.locator('#panel').isVisible() && await pp.locator('#panel .ob-list li').count() === 2);
  await pctx.close();

  // ── 시간표로 지금 반(§8.26): 수업일지 계정이 있으면 지금 교시 반으로 연다. 이 교시에 손으로 고른 반은 다시 열어도 그대로 ──
  await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'classlog_users', adminUid), { status: 'approved', schoolCode: '99', teacherId: 5, schoolName: 'S중학교' }); });
  const k = new Date(Date.now() + 9 * 3600000), nowMin = k.getUTCHours() * 60 + k.getUTCMinutes(), s0 = Math.max(0, nowMin - 10);
  const tctx = await newCtx(); let ttCalls = 0;
  await tctx.route('https://classnote.gwansan.com/api/comci**', route => { ttCalls++; route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ times: [`1(${hm(s0)})`, `2(${hm(s0 + 55)})`], lessons: [{ date: TODAY, period: 1, grade: 1, class: 3, subjectName: '정보' }] }) }); });
  const tp = await tctx.newPage(); watch(tp);
  await tp.goto('http://localhost:8098/k/obs.html');
  await tp.waitForSelector('.k-seat[data-sid]', { timeout: 15000 });
  ok('시간표: 주소에 반이 없으면 지금 교시 반(1학년 3반)·교시 시각', (await tp.inputValue('#cls')) === 'S중__g1__c3' && (await tp.textContent('#sub')).startsWith(`1교시 ${hm(s0)}~`), await tp.textContent('#sub'));
  await tp.selectOption('#cls', KEY); await tp.waitForSelector('.k-seat[data-sid="StuA"]');
  await tp.reload(); await tp.waitForSelector('.k-seat[data-sid]', { timeout: 15000 });
  ok('이 교시에 손으로 고른 반은 다시 열어도 그대로, 시간표는 이 기기에 둠(한 번만 받음)', (await tp.inputValue('#cls')) === KEY && ttCalls === 1 && !/교시/.test(await tp.textContent('#sub')), `calls ${ttCalls}`);
  await tctx.close();

  let plans; await env.withSecurityRulesDisabled(async c => { plans = (await getDocs(collection(c.firestore(), 'seat_plans'))).docs.map(d => d.data()); });
  ok('자리 배치는 그대로(읽기만)', plans.length === 2 && plans.every(p => !p.updatedAt));
  ok('화면 오류 없음', !errors.length, errors.join(' | '));
} catch (e) { fails++; console.log('❌ 실패: ' + e.message); }
await browser.close(); asrv.close(); await env.cleanup();
console.log(fails ? `\n${fails}개 실패` : '\n모두 통과');
process.exit(fails ? 1 : 0);
