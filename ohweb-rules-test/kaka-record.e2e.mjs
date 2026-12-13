// 학생 기록장(PLATFORM-DESIGN §5.4·§8.29) e2e — 원천마다 한 줄씩 넣고 시간순·성취기준별·번역·종류 거르기·이어지는 링크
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

import { termOf } from '../ohweb/public/k/obs-core.js';
const TERM = termOf(), [Y, SEM] = TERM.split('-').map(Number), NOW = new Date(), NOWISO = NOW.toISOString();
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore(), S = (p, d) => setDoc(doc(db, p), d);
  await S('courses/C1', { name: '정보', year: Y, semester: SEM, schoolName: 'S중', grade: '1', classes: ['1'], units: [{ id: 'u1', name: '프로그래밍' }], status: 'active' });
  await S('courses/C2', { name: '다른 과목', year: Y, semester: SEM, schoolName: 'S중', grade: '1', classes: ['1'], units: [{ id: 'u1', name: '단원' }], status: 'active' });
  await S('students/S1', { name: '김하늘', schoolName: 'S중', grade: '1', class: '1', number: 1, registered: true });
  await S('students/S2', { name: '이도윤', schoolName: 'S중', grade: '1', class: '1', number: 2, registered: true });
  await S('students/S3', { name: '박새봄', schoolName: 'S중', grade: '1', class: '1', number: 3, registered: true });
  await S('course_lessons/L1', { courseId: 'C1', unitId: 'u1', order: 1, name: '반복문', openTo: ['1'], standards: ['9정03-05'] });
  await S('assess_plans/C1', { courseId: 'C1', cut: [90, 80, 70, 60], standards: [{ code: '9정03-05', text: '반복 구조를 이해한다', levels: {} }, { code: '9정04-02', text: '인공지능 모델', levels: {} }],
    areas: [{ id: 'a1', name: '프로그래밍', max: 25, standards: ['9정03-05'], scoreId: 'SA1', items: [] }], weeks: [], affective: [] });
  await S('score_assessments/SA1', { title: '스크래치 1차', subject: '정보', term: TERM, maxScore: 25, baseScore: 10, classKeys: ['S중__g1__c1'], publishedClasses: [], criteria: [{ label: '반복', max: 25 }],
    source: { type: 'exam', examId: 'E1', asIds: ['EX1'] } });
  await S('score_results/SA1_S1', { assessmentId: 'SA1', studentId: 'S1', classKey: 'S중__g1__c1', score: 22, status: 'normal', published: true, items: [{ label: '반복', score: 22, max: 25, reason: '반복 횟수를 변수로 조절함' }], updatedAt: NOW });
  await S('score_notes/SA1', { notes: { S1: '친구에게 반복문을 설명해 줌' } });
  await S('exam_results/X1', { asId: 'EX1', studentId: 'S1', type: 'essay', title: '반복문이 필요한 까닭', qIdx: 0, value: '같은 명령을 여러 번 써야 할 때 반복문을 쓰면 코드가 짧아지고 고치기 쉽다.', score: 4, maxScore: 5 });
  await S('work/S1_L1_b1', { studentId: 'S1', courseId: 'C1', lessonId: 'L1', blockId: 'b1', tool: 'python', code: 'for i in range(3):\n  print(i)\n', saves: 3, runs: 5, updatedAt: NOWISO });
  await S('work/S1_LX_b1', { studentId: 'S1', courseId: 'C2', lessonId: 'LX', blockId: 'b1', tool: 'python', code: 'x', saves: 9, updatedAt: NOWISO });
  await S('help_requests/S1_L1', { studentId: 'S1', courseId: 'C1', lessonId: 'L1', open: false, asks: 2, at: NOWISO, resolvedBy: 'teacher' });
  await S('observations/O1', { studentId: 'S1', classKey: 'S중__g1__c1', term: TERM, day: NOWISO.slice(0, 10), at: NOW.getTime(), tags: ['친구를 도움'], text: '짝에게 들여쓰기를 알려 줌', courseId: 'C1', subject: '정보', lessonId: 'L1', standards: ['9정03-05'] });
  await S('observations/O2', { studentId: 'S1', classKey: 'S중__g1__c1', term: '2020-1', day: '2020-04-01', at: Date.UTC(2020, 3, 1), tags: ['협력'], text: '옛 학기', subject: '정보' });
  await S('observations/O3', { studentId: 'S1', classKey: 'S중__g1__c1', term: '2019-2', day: '2019-09-01', at: Date.UTC(2019, 8, 1), tags: ['끝까지 고침'], text: '과목이 적힌 관찰', courseId: 'C1', subject: '정보' });
  await S('observations/O4', { studentId: 'S1', classKey: 'S중__g1__c1', term: TERM, day: NOWISO.slice(0, 10), at: NOW.getTime(), tags: ['협력'], text: '다른 과목 관찰', courseId: 'C2', subject: '다른 과목' });
  await S('posts/P1', { studentId: 'S1', classTitle: '1반 정보 게시판', srcLang: 'ru', subRu: 'Мой проект', msgRu: 'Я сделал игру с циклом', subKo: '내 프로젝트', msgKo: '반복문으로 게임을 만들었어요', createdAt: NOW, deleted: false });
  await S('posts/P0', { studentId: 'S1', classTitle: '1반', subKo: '지운 글', msgKo: '지움', createdAt: NOW, deleted: true });
  await S('qna_threads/S1', { studentName: '김하늘' });
  await S('qna_threads/S1/messages/M1', { sender: 'student', text: 'Как сделать цикл в Python?', createdAt: NOW });
  await S('qna_threads/S1/messages/M2', { sender: 'admin', text: '선생님 답', createdAt: NOW });
  await S('ai_pairs/PA1', { asId: 'AS1', members: ['S1', 'S2'], currentProjectId: 'PR1' });
  await S('ai_projects/PR1', { pairId: 'PA1', asId: 'AS1', topic: '분리수거 판별기', labels: [{ name: '캔' }, { name: '병' }], counts: { train: { a: 10, b: 12 } }, updatedAt: NOW,
    evals: { r1: { n: 1, pct: 80, cause: ['빛 반사'], fix: '사진을 더 찍기', stars: { S1: { s: 4, reason: '사진을 골고루 찍음' } } } } });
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
const rows = () => page.$$eval('#ed .rc-e', l => l.map(e => ({ kind: e.dataset.kind, t: e.textContent.replace(/\s+/g, ' ') })));
try {
  // ① 과목 [기록] › 학생 기록장(§8.51) — 옛 #students 주소는 수업 탭으로
  await page.goto('http://localhost:8094/k/course.html?id=C1#students');
  await page.waitForSelector('.ch-tabs [data-tab="record"]', { timeout: 15000 });
  ok('옛 #students → 수업 탭', (await page.getAttribute('.ch-tabs [aria-selected="true"]', 'data-tab')) === 'lessons');
  await page.goto('http://localhost:8094/k/record.html?course=C1&s=S1');
  await page.waitForFunction(() => document.querySelectorAll('#ed .rc-e').length >= 8, null, { timeout: 15000 });
  ok('기록장: 학생 고름(이름·반)', /1반 1번 김하늘/.test(await page.textContent('#ed h2')) && (await page.getAttribute('tr[data-sid="S1"]', 'aria-selected')) === 'true');
  const sum = await page.textContent('.rc-sum');
  ok('기록장: 원천별 줄 수', ['평가 1', '비고 1', '시험 답 1', '작업 1', '도움 요청 1', '관찰 2', '게시판 1', '질문 1', 'AI 실험실 2', '자기평가 1'].every(x => sum.includes(x)), sum);
  const r = await rows(), all = r.map(x => x.t).join(' | ');
  ok('평가: 점수·채점 사유·계획 영역', /스크래치 1차 · 22\/25점/.test(all) && /반복 횟수를 변수로 조절함/.test(all) && /계획: 프로그래밍/.test(all));
  ok('평가: 채점 화면 링크(반까지)', (await page.getAttribute('.rc-e[data-kind="평가"] .t a', 'href')) === 'grade.html?a=SA1&c=S%EC%A4%91__g1__c1&s=S1');
  ok('시험 서술 답·비고', /같은 명령을 여러 번/.test(all) && /4\/5점/.test(all) && /친구에게 반복문을 설명해 줌/.test(all));
  ok('도구 작업: 이 과목 것만(다른 과목 작업 뺌)', /파이썬 · 반복문/.test(all) && /저장 3번, 실행 5번, 2줄/.test(all) && !/저장 9번/.test(all));
  ok('도움 요청·관찰(이 과목만 — 과목 없는 옛 관찰은 학기로)', /2번 요청 · 해결/.test(all) && /짝에게 들여쓰기를 알려 줌/.test(all) && /과목이 적힌 관찰/.test(all) && !/옛 학기/.test(all) && !/다른 과목 관찰/.test(all));
  ok('AI 실험실: 요약·분석·자기평가', /분리수거 판별기/.test(all) && /학습 사진 22장, 정확도 80%/.test(all) && /빛 반사 \/ 사진을 더 찍기/.test(all) && /별 4개/.test(all));
  ok('게시판: 지운 글은 뺌', !/지운 글/.test(all));
  await page.waitForFunction(() => /\[ko\] Как сделать/.test(document.querySelector('#ed').textContent), null, { timeout: 8000 });
  const post = await page.textContent('.rc-e[data-kind="게시판"]');
  ok('외국어 게시판 글: 원문 옆에 저장된 한국어', /Я сделал игру/.test(post) && /반복문으로 게임을 만들었어요/.test(post) && await page.isVisible('.rc-e[data-kind="게시판"] .ko'));
  ok('외국어 질문: 번역해서 옆에(선생님 답은 뺌)', /\[ko\] Как сделать цикл/.test(await page.textContent('.rc-e[data-kind="질문"]')) && !/선생님 답/.test(all));
  ok('한국어 글은 번역 안 함', !(await page.$('.rc-e[data-kind="관찰"] .ko')));
  // ② 종류만 보기
  await page.click('.rc-sum button[data-kind="관찰"]');
  ok('종류 누르면 그것만', (await rows()).every(x => x.kind === '관찰') && (await rows()).length === 2);
  await page.click('.rc-sum button[data-kind=""]');
  // ③ 성취기준별
  await page.click('[data-view="std"]');
  await page.waitForSelector('.rc-std');
  const heads = await page.$$eval('.rc-std', l => l.map(h => h.textContent));
  ok('성취기준별: 계획 성취기준(설명 붙음) → 성취기준 없음', /^9정03-05반복 구조를 이해한다/.test(heads[0]) && heads.at(-1) === '성취기준 없음' && heads.length === 2, heads.join(' / '));
  const g1 = await page.evaluate(() => { const out = []; let h = document.querySelector('.rc-std'), n = h.nextElementSibling; while (n && !n.matches('.rc-std')) { out.push(n.dataset.kind); n = n.nextElementSibling; } return out; });
  ok('성취기준별: 평가·시험 답·작업·도움 요청·관찰이 9정03-05에', ['평가', '비고', '시험 답', '작업', '도움 요청', '관찰'].every(k => g1.includes(k)) && !g1.includes('게시판'), g1.join());
  ok('주소에 보기 방식', /v=std/.test(page.url()) && /s=S1/.test(page.url()));
  await page.reload();
  await page.waitForSelector('.rc-std', { timeout: 15000 });
  ok('다시 열어도 성취기준별·같은 학생', /김하늘/.test(await page.textContent('#ed h2')));
  // ④ 다른 학생: 모둠원은 AI 실험실만, 기록 없는 학생은 안내
  await page.click('tr[data-sid="S2"]');
  await page.waitForFunction(() => /이도윤/.test(document.querySelector('#ed h2')?.textContent) && document.querySelector('.rc-std, .k-muted'));
  await page.waitForFunction(() => !document.querySelector('#ed [aria-busy]'));
  ok('모둠원: AI 실험실 기록만(자기평가 없음)', /AI 실험실 2/.test(await page.textContent('.rc-sum')) && !/자기평가/.test(await page.textContent('.rc-sum')));
  await page.click('tr[data-sid="S3"]');
  await page.waitForFunction(() => /남은 기록이 없습니다/.test(document.querySelector('#ed').textContent));
  ok('기록 없는 학생: 안내', true);
  // ⑤ 세특에서 오는 주소(과목 ID 없이 학기·과목 이름)
  await page.goto(`http://localhost:8094/k/record.html?term=${TERM}&subject=${encodeURIComponent('정보')}&s=S1`);
  await page.waitForFunction(() => document.querySelectorAll('#ed .rc-e').length >= 8, null, { timeout: 15000 });
  ok('세특 주소로 열기', (await page.inputValue('#course')) === 'C1');
  if (SHOT) await page.screenshot({ path: SHOT + '/k-record.png', fullPage: true });
  // ⑥ 기록장·세특·관찰은 과목 [기록] 탭 안쪽 탭으로
  await page.goto('http://localhost:8094/k/record.html?course=C1');
  await page.waitForSelector('.ch-sub a[data-sub="setuk"]', { timeout: 15000 });
  ok('기록 안쪽 탭: 세특·관찰 기록·기록장 주소', (await page.getAttribute('.ch-sub a[data-sub="setuk"]', 'href')) === 'course.html?id=C1#setuk' && (await page.getAttribute('.ch-sub a[data-sub="obs"]', 'href')) === 'course.html?id=C1#obs');
  ok('오류 없음', !errors.length, errors.join(' / '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message + ' / 화면: ' + (await page.textContent('body').catch(() => '')).slice(0, 400) + ' / ' + errors.join(' / ')); if (SHOT) await page.screenshot({ path: SHOT + '/k-record-error.png' }); }
await browser.close(); srv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);
