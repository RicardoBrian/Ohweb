// 채점 목록 [미응시] 탭(PLATFORM-DESIGN §8.49) e2e — 이 학기 모든 평가 × 대상 반 미응시, 진행 중 표시, 끝난 평가만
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
const G1 = 'S중__g1__c1', G2 = 'S중__g1__c2', AI = 'AI학교__g1__c1';
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore(), put = (p, v) => setDoc(doc(db, p), v);
  await put('students/S1', { name: '김하늘', schoolName: 'S중', grade: '1', class: '1', number: 1, registered: true });
  await put('students/S2', { name: '이도윤', schoolName: 'S중', grade: '1', class: '1', number: 2, registered: true });
  await put('students/S3', { name: '박서준', schoolName: 'S중', grade: '1', class: '1', number: 3, registered: true });
  await put('students/T1', { name: '오범석', schoolName: 'S중', grade: '1', class: '1', number: 30, registered: true, isTester: true }); // 깍두기
  await put('students/M1', { name: '마스터', schoolName: 'S중', grade: '1', class: '1', number: 25, registered: true, isMaster: true }); // 마스터
  await put('students/S4', { name: '최유나', schoolName: 'S중', grade: '1', class: '2', number: 1, registered: true });
  await put('students/X1', { name: '한별', schoolName: 'AI학교', grade: '1', class: '1', number: 1, registered: true });
  await put('students/X2', { name: '윤슬', schoolName: 'AI학교', grade: '1', class: '1', number: 2, registered: true });
  const A = (id, v) => put('score_assessments/' + id, { term: '2026-2', maxScore: 10, publishedClasses: [], criteria: [], ...v });
  // A1 작품: 김하늘 빈 제출 = 응시, 박서준은 안 냈지만 기본점수 = 응시, 이도윤 미응시. 1-2 는 아무도 안 냄 = 아직 안 봄
  await A('A1', { title: '스크래치 1차', subject: '정보', classKeys: [G1, G2], sources: [{ type: 'work', lessonId: 'L1', blockId: 'b1' }], createdAt: new Date('2026-09-01') });
  await put('work/S1_L1_b1', { studentId: 'S1', lessonId: 'L1', blockId: 'b1', content: '' });
  await put('score_results/A1_S3', { assessmentId: 'A1', studentId: 'S3', classKey: G1, score: 5, status: 'missing_base', published: false });
  await put('score_results/A1_S2', { assessmentId: 'A1', studentId: 'S2', classKey: G1, score: 5, status: 'missing', published: false }); // 'missing' 점수는 응시 아님
  // A2 시험: 김하늘만 제출. 1-2 는 대상 반 아님
  await A('A2', { title: '윤리 서술', subject: '정보', classKeys: [G1], source: { type: 'exam', examId: 'E1', asIds: ['AS1'] }, createdAt: new Date('2026-10-01') });
  await put('exam_progress/p1', { asId: 'AS1', studentId: 'S1', status: 'submitted' });
  await put('exam_progress/p2', { asId: 'AS1', studentId: 'S2', status: 'in_progress' });
  // A6 AI 실험실: 김하늘·이도윤 모둠에 프로젝트 있음
  await A('A6', { title: 'AI 실험실', subject: '정보', classKeys: [G1], sources: [{ type: 'ailab', asIds: ['AX'] }], createdAt: new Date('2026-11-01') });
  await put('ai_pairs/P1', { asId: 'AX', members: ['S1', 'S2'] });
  await put('ai_pairs/P2', { asId: 'AX', members: ['S3'] });
  await put('ai_projects/R1', { asId: 'AX', pairId: 'P1' });
  // 평가 계획이 없는 과목(인공지능 일반): 설문 출처, 출처 없는 평가
  await A('A3', { title: '나만의 모델', subject: '인공지능 일반', classKeys: [AI], sources: [{ type: 'form', formId: 'F1' }], createdAt: new Date('2026-11-10') });
  await put('student_form_responses/r1', { formId: 'F1', respondentId: 'X1', answers: {} });
  await A('A4', { title: '인공지능 윤리', subject: '인공지능 일반', classKeys: [AI], createdAt: new Date('2026-11-11') });
  await A('A5', { title: '다른 학기', subject: '정보', term: '2026-1', classKeys: [G1], sources: [{ type: 'work', lessonId: 'L9', blockId: 'b9' }] });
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
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
const readDoc = async p => { let out = null; await env.withSecurityRulesDisabled(async c => { const s = await getDoc(doc(c.firestore(), p)); out = s.exists() ? s.data() : null; }); return out; };
const txt = sel => page.textContent(sel);
const rowOf = (aid, key) => `.ab-row[data-row="${aid}|${key}"]`;
try {
  await page.goto('http://localhost:8097/k/grades.html?term=2026-2');
  await page.waitForSelector('[data-tab="abs"]');
  await page.click('[data-tab="abs"]');
  await page.waitForSelector('.ab-a[data-aid="A1"]');
  ok('주소에 tab=abs', new URL(page.url()).searchParams.get('tab') === 'abs');
  const subs = await page.$$eval('.ab-subj', h => h.map(x => x.textContent));
  ok('과목 → 평가 (계획 없는 과목도)', subs.join() === '인공지능 일반,정보', subs.join());
  const r1 = await txt(rowOf('A1', G1));
  ok('작품: 미응시만(빈 제출·기본점수는 응시, missing 점수는 미응시)', /미응시 1명: 2 이도윤/.test(r1) && !/김하늘|박서준/.test(r1), r1);
  ok('깍두기·마스터는 빠짐', !/오범석|마스터/.test((await page.$$eval('.ab-row', r => r.map(x => x.textContent))).join()));
  const a1 = await txt('.ab-a[data-aid="A1"]');
  ok('응시 0명 반은 "아직 안 봄"으로 접힘', /아직 안 봄 1반/.test(a1) && !(await page.isVisible(rowOf('A1', G2))), a1);
  ok('반 이름 = 그 반 채점 화면', await page.getAttribute(rowOf('A1', G1) + ' a', 'href') === 'grade.html?a=A1&c=' + encodeURIComponent(G1));
  const a2 = await txt('.ab-a[data-aid="A2"]');
  ok('시험: 제출한 학생만 응시', /미응시 2명: 2 이도윤, 3 박서준/.test(a2), a2);
  ok('같은 과목 다른 평가에 있는 반 → 대상 반 아님', /대상 반 아님: 1학년 2반/.test(a2), a2);
  ok('AI 실험실: 프로젝트 있는 모둠만 응시', /미응시 1명: 3 박서준/.test(await txt('.ab-a[data-aid="A6"]')));
  ok('설문: 계획 없는 과목도', /미응시 1명: 2 윤슬/.test(await txt('.ab-a[data-aid="A3"]')));
  ok('출처 없는 평가 = 알 수 없음', /알 수 없음/.test(await txt('.ab-a[data-aid="A4"]')));
  ok('다른 학기 평가는 안 보임', !(await page.$('.ab-a[data-aid="A5"]')));
  ok('미응시 합계', /미응시 합계 5명/.test(await txt('.gs-note')), await txt('.gs-note'));

  // 진행 중 켜기 → DB · 흐리게 · [끝난 평가만]에서 숨김
  await page.click(rowOf('A1', G1) + ' [data-ongo]');
  await page.waitForSelector(rowOf('A1', G1) + '.on');
  ok('진행 중: DB 에 반 키', (await readDoc('score_assessments/A1')).ongoingClasses?.join() === G1);
  ok('진행 중: 칩', /진행 중/.test(await txt(rowOf('A1', G1))));
  await page.check('#ab-done');
  await page.waitForSelector(rowOf('A1', G1), { state: 'detached' });
  ok('끝난 평가만: 진행 중 반 숨김·합계에서 빠짐', /진행 중 1반 숨김/.test(await txt('.ab-a[data-aid="A1"]')) && /미응시 합계 4명/.test(await txt('.gs-note')));
  await page.reload(); await page.waitForSelector('.ab-a[data-aid="A1"]');
  ok('끝난 평가만: 다시 열어도 기억', await page.isChecked('#ab-done') && !(await page.$(rowOf('A1', G1))));
  await page.uncheck('#ab-done');
  await page.waitForSelector(rowOf('A1', G1));
  await page.click(rowOf('A1', G1) + ' [data-ongo]');
  await page.waitForSelector(rowOf('A1', G1) + ':not(.on)');
  ok('진행 중 끄기: DB', ((await readDoc('score_assessments/A1')).ongoingClasses || []).length === 0);
  // 아직 안 봄 반도 진행 중 표시 가능(펼친 채 유지)
  await page.click('.ab-a[data-aid="A1"] details summary');
  await page.click(rowOf('A1', G2) + ' [data-ongo]');
  await page.waitForSelector(rowOf('A1', G2) + '.on');
  ok('아직 안 봄 반: 진행 중 켜도 펼친 채', await page.isVisible(rowOf('A1', G2)));
  if (SHOT) await page.screenshot({ path: SHOT + '/k-absent.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 800 });
  ok('폰 너비에서 가로 스크롤 없음', !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  ok('화면 오류 없음', errors.length === 0, errors.join(' / '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message + ' / 화면: ' + (await page.textContent('body').catch(() => '')).slice(0, 400) + ' / ' + errors.join(' / ')); if (SHOT) await page.screenshot({ path: SHOT + '/k-absent-error.png' }); }

await browser.close(); srv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);
