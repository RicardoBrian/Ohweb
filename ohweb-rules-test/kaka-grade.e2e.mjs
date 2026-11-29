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
  await S('students/S1', { name: '김하늘', schoolName: 'S중', grade: '1', class: '1', number: 1, registered: true });
  await S('students/S2', { name: '이도윤', schoolName: 'S중', grade: '1', class: '1', number: 2, registered: true });
  await S('students/S3', { name: '박새봄', schoolName: 'S중', grade: '1', class: '2', number: 1, registered: true });
  await S('assess_plans/C1', { courseId: 'C1', cut: [90, 80, 70, 60], standards: [], weeks: [], affective: [],
    areas: [{ id: 'a1', name: '프로그래밍', max: 20, standards: [], scoreId: 'SA1', items: [] }, { id: 'a2', name: '윤리', max: 10, standards: [], scoreId: 'SA2', items: [] }] });
  await S('score_assessments/SA1', { title: '스크래치 수행평가', subject: '정보', term: '2026-2', maxScore: 20, baseScore: 4, classKeys: [CK1, CK2], publishedClasses: [], plan: { courseId: 'C1', areaId: 'a1' },
    criteria: [{ label: '변수 사용', max: 10, levels: [{ score: 10, desc: '변수를 두 가지 이상 씀' }, { score: 6, desc: '변수를 한 가지 씀' }, { score: 2, desc: '변수를 쓰지 않음' }] }, { label: '설명', max: 10 }],
    sources: [{ type: 'work', lessonId: 'L1', blockId: 'b1', label: '스크래치' }] });
  await S('score_results/SA1_S1', { assessmentId: 'SA1', studentId: 'S1', classKey: CK1, title: '스크래치 수행평가', subject: '정보', term: '2026-2', maxScore: 20, score: 18, status: 'normal', deductions: [], memo: '', published: false,
    items: [{ label: '변수 사용', max: 10, score: 10, reason: '변수를 두 가지 이상 씀' }, { label: '설명', max: 10, score: 8, reason: '설명이 분명함' }] });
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
page.on('dialog', d => d.accept());
const readDoc = async p => { let out = null; await env.withSecurityRulesDisabled(async c => { const s = await getDoc(doc(c.firestore(), p)); out = s.exists() ? s.data() : null; }); return out; };
const waitDoc = async (p, f, ms = 8000) => { const t = Date.now(); let d; while (Date.now() - t < ms) { d = await readDoc(p); if (d && f(d)) return d; await new Promise(r => setTimeout(r, 200)); } return d; };
const cell = (sid, i) => page.textContent(`#tb tr[data-sid="${sid}"] td:nth-child(${3 + i})`);
try {
  // ① 과목 [평가] 탭 → 새 채점 화면
  await page.goto('http://localhost:8094/k/course.html?id=C1#assess');
  await page.waitForSelector('.pa h2', { timeout: 15000 });
  await page.click('details.pa-area[data-open-id="a1"] > summary');
  const href = await page.getAttribute('details[data-open-id="a1"] .pa-body a[href*="&c="]', 'href');
  ok('평가 탭: 반 이름 = 새 채점 화면', href === 'grade.html?a=SA1&c=' + encodeURIComponent(CK1), href);
  await page.goto('http://localhost:8094/k/' + href);
  await page.waitForSelector('#tb tr[data-sid="S1"]', { timeout: 15000 });
  ok('표: 이 반 학생·요소 칸', (await page.locator('#tb tr[data-sid]').count()) === 2 && (await cell('S1', 0)).trim() === '10' && (await cell('S1', 1)).trim() === '8');
  ok('표: 빈 칸에 AI 제안(점선)', await page.isVisible('#tb tr[data-sid="S2"] td.c.sug') && (await cell('S2', 0)).trim() === '6');
  ok('반 탭: 1반 채점 1/2', /1반\s*1\/2/.test(await page.textContent('#cls')), await page.textContent('#cls'));
  ok('옛 화면 링크', (await page.getAttribute('#old', 'href')) === '../score.html#a=SA1&c=' + encodeURIComponent(CK1));
  // ② S2: 제안 수준 고르기 + 점수·사유 → 저장
  await page.click('#tb tr[data-sid="S2"]');
  await page.waitForSelector('#side .g-lv');
  ok('채점 칸: 수준 목록·AI 근거·제안 표시', /점수 변수 하나만 만듦/.test(await page.textContent('#side')) && /AI 제안/.test(await page.textContent('#side .g-lv button.sug')));
  const src = await page.getAttribute('#srcbody iframe', 'src');
  ok('제출물: 작업 화면(주소가 /k/work.html)', /^http:\/\/localhost:8094\/k\/work\.html\?lesson=L1&block=b1&stu=S2&embed=1$/.test(src || ''), src);
  await page.click('#side [data-lv="0:1"]');
  await page.fill('#side [data-sc="1"]', '7');
  await page.fill('#side [data-rs="1"]', '순서도를 그려 설명함');
  await page.click('#b-save');
  const r2 = await waitDoc('score_results/SA1_S2', d => d.score === 13);
  ok('저장: 새 결과(수준 점수·설명이 사유, 합계)', r2?.items?.[0]?.score === 6 && r2.items[0].reason === '변수를 한 가지 씀' && r2.items[1].score === 7 && r2.items[1].reason === '순서도를 그려 설명함' && r2.status === 'normal' && r2.published === false && r2.classKey === CK1, JSON.stringify(r2));
  ok('저장 뒤 표', (await cell('S2', 0)).trim() === '6' && /1반\s*2\/2/.test(await page.textContent('#cls')));
  // ③ S1 고치기 → 이력, 학생을 바꾸면 저절로 저장
  await page.click('#tb tr[data-sid="S1"]');
  await page.waitForSelector('#side [data-sc="1"]');
  await page.fill('#side [data-sc="1"]', '9'); await page.press('#side [data-sc="1"]', 'Tab');
  await page.fill('#note', '친구를 도와줌'); await page.press('#note', 'Tab');
  ok('고치는 중: 표에 저장 안 함', /저장 안 함/.test(await page.textContent('#tb tr[data-sid="S1"]')));
  await page.click('#tb tr[data-sid="S2"]');
  const r1 = await waitDoc('score_results/SA1_S1', d => d.score === 19);
  let hist = []; await env.withSecurityRulesDisabled(async c => { hist = (await getDocs(collection(c.firestore(), 'score_results/SA1_S1/history'))).docs.map(d => d.data()); });
  ok('학생 바꾸면 저장 + 이력', r1?.items[1].score === 9 && hist.length === 1 && /② 8 → 9/.test(hist[0].summary), hist[0]?.summary);
  ok('비고(선생님만)', (await readDoc('score_notes/SA1'))?.notes?.S1 === '친구를 도와줌');
  // ④ 키보드: ← 로 앞 학생
  await page.click('#side h2'); await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => /김하늘/.test(document.querySelector('#side h2')?.textContent));
  ok('← 앞 학생', true);
  // ⑤ 2반: 미제출 → 기본점수
  await page.click('[data-cls="' + CK2 + '"]');
  await page.waitForSelector('#tb tr[data-sid="S3"]');
  await page.click('#tb tr[data-sid="S3"]');
  await page.waitForSelector('#status');
  await page.selectOption('#status', 'missing');
  ok('미제출 고르면 합계 = 기본점수', (await page.textContent('#sum')).trim() === '4');
  await page.click('#b-save');
  const r3 = await waitDoc('score_results/SA1_S3', d => d.status === 'missing');
  ok('미제출 저장(기본점수 4)', r3?.score === 4 && r3.classKey === CK2);
  // ⑥ 1반 공개
  await page.click('[data-cls="' + CK1 + '"]');
  await page.waitForSelector('#tb tr[data-sid="S1"]');
  await page.click('#b-pub');
  const a1 = await waitDoc('score_assessments/SA1', d => (d.publishedClasses || []).includes(CK1));
  const p1 = await waitDoc('score_results/SA1_S1', d => d.published === true);
  ok('이 반 공개 → 평가·결과', a1.publishedClasses.join() === CK1 && p1.published && (await readDoc('score_results/SA1_S3')).published === false);
  await page.waitForFunction(() => /공개 취소/.test(document.querySelector('#b-pub')?.textContent));
  ok('공개 뒤 단추 = 공개 취소', true);

  // ⑦ 시험에서 온 평가
  await page.goto(`http://localhost:8094/k/grade.html?a=SA2&c=${encodeURIComponent(CK1)}`);
  await page.waitForSelector('#tb tr[data-sid="S1"]', { timeout: 15000 });
  ok('시험: 채점할 칸·상태', (await cell('S1', 1)).trim() === '채점' && /채점 남음/.test(await page.textContent('#tb tr[data-sid="S1"]')) && /안 봄/.test(await page.textContent('#tb tr[data-sid="S2"]')));
  ok('시험: 공개 단추는 채점 끝나야', await page.isDisabled('#b-pub'));
  await page.click('#tb tr[data-sid="S1"]');
  await page.waitForFunction(() => /\[ko\] Нужно/.test(document.querySelector('#side')?.textContent || ''), null, { timeout: 8000 });
  ok('시험 답: 외국어 답 옆에 번역(저장)', (await readDoc('exam_results/AS1_S1_1')).valueKo === '[ko] Нужно проверять данные на предвзятость.');
  ok('시험 답: 객관식은 자동(맞음)', /자동 채점: 맞음/.test(await page.textContent('#side')));
  await page.click('#side [data-aiapply="AS1_S1_1"]');
  await page.click('#b-save');
  const er = await waitDoc('exam_results/AS1_S1_1', d => d.score === 6);
  ok('AI 제안 적용 → exam_results(점수·사유·적용 표시)', er.score === 6 && er.feedback === '방안이 구체적임' && er.aiApplied === true && !!er.teacherGradedAt);
  await page.waitForFunction(() => !document.querySelector('#b-pub')?.disabled);
  ok('채점 끝 → 공개만 남음', /공개만 남음/.test(await page.textContent('#tb tr[data-sid="S1"]')) && /공개 1명/.test(await page.textContent('#b-pub')));
  await page.click('#b-pub');
  const pg = await waitDoc('exam_progress/AS1_S1', d => d.needsManual === false);
  ok('시험 공개: 총점(객관식 맞음 2 + 6)', pg?.totalScore === 8 && pg.totalPoints === 10);
  const sr = await waitDoc('score_results/SA2_S1', d => d.published === true);
  ok('시험 공개 → 점수 확인 결과(문항별)', sr?.score === 8 && sr.items?.[1]?.score === 6 && sr.items[1].reason === '방안이 구체적임' && sr.published, JSON.stringify(sr)?.slice(0, 300));
  await page.waitForFunction(() => /공개/.test(document.querySelector('#tb tr[data-sid="S1"]')?.textContent));
  // ⑧ 공개 뒤 고치기 → 바로 점수 확인에
  await page.fill('#side [data-esc="AS1_S1_1"]', '7'); await page.press('#side [data-esc="AS1_S1_1"]', 'Tab');
  await page.click('#b-save');
  const sr2 = await waitDoc('score_results/SA2_S1', d => d.score === 9);
  ok('공개 뒤 고치면 점수 확인도', sr2?.items?.[1]?.score === 7 && (await readDoc('exam_progress/AS1_S1')).totalScore === 9);
  ok('오류 없음', !errors.length, errors.join(' / '));
  if (SHOT) await page.screenshot({ path: SHOT + '/k-grade.png', fullPage: true });
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message.split('\n')[0] + ' / 오류: ' + errors.join(' / ').replace(/\n/g, ' ')); if (SHOT) await page.screenshot({ path: SHOT + '/k-grade-error.png', fullPage: true }); }
await browser.close(); srv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);
