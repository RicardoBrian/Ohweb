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
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOT ? 2 : 1 });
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
page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
page.on('dialog', d => d.accept());
const readDoc = async p => { let out = null; await env.withSecurityRulesDisabled(async c => { const s = await getDoc(doc(c.firestore(), p)); out = s.exists() ? s.data() : null; }); return out; };
const waitDoc = async (p, f, ms = 8000) => { const t = Date.now(); let d; while (Date.now() - t < ms) { d = await readDoc(p); if (d && f(d)) return d; await new Promise(r => setTimeout(r, 200)); } return d; };
const cell = (sid, i) => page.textContent(`#tb tr[data-sid="${sid}"] td:nth-child(${3 + i})`);
try {
  // ① 과목 [평가] 탭 → 새 채점 화면
  await page.goto('http://localhost:8094/k/course.html?id=C1#assess');
  await page.waitForSelector('[data-area="a1"] a[href*="&c="]', { timeout: 15000 });
  const href = await page.getAttribute('[data-area="a1"] a[href*="&c="]', 'href');
  ok('평가 탭: 반 이름 = 같은 화면 안 채점(#score=)', href === 'course.html?id=C1#score=SA1&c=' + encodeURIComponent(CK1), href);
  await page.goto('http://localhost:8094/k/' + href); await page.reload();
  await page.waitForSelector('#tb tr[data-sid="S1"]', { timeout: 15000 });
  ok('표: 이 반 학생·요소 칸', (await page.locator('#tb tr[data-sid]').count()) === 2 && (await cell('S1', 0)).trim() === '10' && (await cell('S1', 1)).trim() === '8');
  ok('표: 빈 칸에 AI 제안(점선)', await page.isVisible('#tb tr[data-sid="S2"] td.c.sug') && (await cell('S2', 0)).trim() === '6');
  ok('반 탭: 1반 채점 1/2', /1반\s*1\/2/.test(await page.textContent('#cls')), await page.textContent('#cls'));
  // ①-2 이의신청: 반 탭 수, 표 표시, [이의신청만], 옆 칸 [확인함]
  ok('이의신청: 반 탭에 확인 안 한 수·표에 표시', (await page.textContent('[data-cls="' + CK1 + '"] .g-disp')).trim() === '1' && /이의신청/.test(await page.textContent('#tb tr[data-sid="S1"]')));
  await page.click('#b-disp');
  await page.waitForFunction(() => document.querySelectorAll('#tb tr[data-sid]').length === 1);
  ok('이의신청만: 그 학생만', (await page.locator('#tb tr[data-sid="S1"]').count()) === 1);
  await page.click('#tb tr[data-sid="S1"]');
  await page.waitForSelector('#side .g-dispute.open');
  if (SHOT) await page.screenshot({ path: SHOT + '/k-grade-disp.png', clip: { x: 0, y: 0, width: 1280, height: 620 } });
  ok('옆 칸: 이의 내용', /설명 점수가 왜 8점인지/.test(await page.textContent('#side .g-dispute')));
  await page.click('#b-dispok');
  const dd = await waitDoc('score_results/SA1_S1', d => d.dispute?.checked === true);
  ok('확인함 → dispute.checked(내용은 그대로)', dd?.dispute?.text === '설명 점수가 왜 8점인지 궁금해요' && dd.score === 18);
  await page.waitForFunction(() => !document.querySelector('[data-cls] .g-disp') && /이의 확인함/.test(document.querySelector('#tb tr[data-sid="S1"]')?.textContent));
  ok('확인 뒤: 탭 수 사라지고 표 = 이의 확인함', true);
  await page.click('#b-disp');
  await page.waitForFunction(() => document.querySelectorAll('#tb tr[data-sid]').length === 2);
  // ①-3 제출물 연결(드라이브 폴더 → 학번으로)
  await page.click('#b-drive');
  await page.fill('.g-modal #drv', 'https://drive.google.com/drive/folders/abc');
  await page.click('.g-modal #drvGo');
  await page.waitForFunction(() => /1명에게 연결/.test(document.querySelector('.g-modal #drvGo')?.textContent || ''));
  ok('제출물: 미리보기(붙인 학생·못 붙인 파일)', /학생 1명 · 파일 1개/.test(await page.textContent('.g-modal')) && /못 붙인 파일 1/.test(await page.textContent('.g-modal')));
  await page.click('.g-modal #drvGo');
  const fr = await waitDoc('score_results/SA1_S2', d => d.files?.length === 1);
  ok('제출물 연결 → 결과에 파일·평가에 폴더', fr.files[0].id === 'f1' && fr.score == null && (await readDoc('score_assessments/SA1')).driveFolders?.[0] === 'https://drive.google.com/drive/folders/abc');
  await page.waitForSelector('.g-modal', { state: 'detached' });
  await page.click('#tb tr[data-sid="S2"]');
  await page.click('#side [data-src="1"]');
  await page.waitForFunction(() => /변수로 점수를 셉니다/.test(document.querySelector('#srcbody')?.textContent || ''));
  ok('옆 칸 [제출 파일] 탭: 그 자리에서 보기', true);
  await page.click('#side [data-src="0"]');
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
  // ④-2 감점 사유(과목 템플릿)·메모(학생에게 보임)
  await page.click('#side [data-ded="A1"]');
  await page.fill('#memo', '다음엔 설명을 더 길게'); await page.press('#memo', 'Tab');
  await page.click('#b-save');
  const rd = await waitDoc('score_results/SA1_S1', d => d.memo === '다음엔 설명을 더 길게');
  ok('감점 사유·메모 저장(점수 그대로)', rd.deductions?.[0]?.code === 'A1' && rd.deductions[0].label === '분량 미달' && rd.score === 19 && /감점 A1/.test(await page.textContent('#tb tr[data-sid="S1"]')));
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
  // ⑥-2 점수 파일: 양식 내려받기 → 고쳐 올리기(미리보기·오류 줄·이력)
  await page.click('#b-file');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.g-modal #f-form')]);
  const form = readFileSync(await dl.path(), 'utf8');
  ok('양식: 대상 반 명단 + 지금 점수', /① 변수 사용\(10\)/.test(form) && /김하늘,10,9/.test(form) && /박새봄/.test(form), form.split('\n').slice(0, 3).join(' | '));
  const csv = '학교,학년,반,번호,이름,① 변수 사용(10),② 설명(10),① 감점 사유,② 감점 사유,상태,감점코드,메모,비고\n'
    + 'S중,1,2,1,박새봄,8,9,변수를 두 가지 씀,잘 설명함,,,,파일 비고\nS중,1,1,9,없는학생,5,5,,,,,,\n';
  await page.setInputFiles('.g-modal #f-up', { name: '점수.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.waitForSelector('.g-modal #f-ok');
  const pv = await page.textContent('.g-modal');
  ok('올리기 미리보기: 바뀜 1·오류 1', /바뀜 1/.test(pv) && /오류 1/.test(pv) && /학생을 찾을 수 없습니다/.test(pv), pv.slice(0, 200));
  await page.click('.g-modal #f-ok');
  const up = await waitDoc('score_results/SA1_S3', d => d.score === 17);
  let h3 = []; await env.withSecurityRulesDisabled(async c => { h3 = (await getDocs(collection(c.firestore(), 'score_results/SA1_S3/history'))).docs.map(d => d.data()); });
  ok('파일 저장: 점수·사유·상태·비고·이력', up.status === 'normal' && up.items[1].reason === '잘 설명함' && (await readDoc('score_notes/SA1')).notes.S3 === '파일 비고' && h3.some(h => /파일/.test(h.summary)));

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
  // ⑨ 시험 관리에서 다시 채점 → [다시 맞추기]
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'exam_results/AS1_S1_1'), { score: 5, feedback: '근거가 부족함' }, { merge: true }));
  await page.click('#b-resync');
  const sr3 = await waitDoc('score_results/SA2_S1', d => d.score === 7);
  let h2 = []; await env.withSecurityRulesDisabled(async c => { h2 = (await getDocs(collection(c.firestore(), 'score_results/SA2_S1/history'))).docs.map(d => d.data()); });
  ok('다시 맞추기: 시험 값 → 점수 확인(이력)', sr3?.items?.[1]?.score === 5 && sr3.items[1].reason === '근거가 부족함' && h2.some(h => /시험에서/.test(h.summary)), JSON.stringify(h2.map(h => h.summary)));
  // ⑨-2 옛 주소 → 채점 화면
  await page.goto('http://localhost:8094/score.html#a=SA1&c=' + encodeURIComponent(CK1));
  await page.waitForURL(/\/k\/grade\.html\?a=SA1&c=/);
  await page.waitForSelector('#tb tr[data-sid="S1"]');
  ok('옛 score.html#a= → 채점 화면', true);
  // ⑩ 채점 목록(grades.html): 목록 → 학기 성적 → 새 평가·고치기·지우기 → 시험에서 가져오기
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'score_signs/2026-2_S1'), { studentId: 'S1', term: '2026-2', sig: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', at: new Date('2030-01-01T00:00:00Z'), items: [{ id: 'SA1_S1', title: '스크래치 수행평가', score: 19, max: 20 }] }));
  await page.goto('http://localhost:8094/k/grades.html?term=2026-2');
  await page.waitForSelector('#body tr[data-aid="SA1"]', { timeout: 15000 });
  ok('목록: 이 학기 평가(시험 표시)', (await page.locator('#body tr[data-aid]').count()) === 2 && /시험/.test(await page.textContent('#body tr[data-aid="SA2"]')));
  ok('목록 → 채점 화면 링크', (await page.getAttribute('#body tr[data-aid="SA1"] a', 'href')) === 'grade.html?a=SA1');
  await page.click('[data-tab="sem"]');
  await page.waitForSelector('#body table');
  const semT = await page.textContent('#body');
  const s1row = await page.textContent('#body tr:has-text("김하늘")');
  ok('학기 성적: 두 평가 합계·등급', /만점 합계 30/.test(semT) && /19\s*7\s*26\s*B/.test(s1row), s1row);
  ok('학기 성적: 서명 칸 — 서명한 학생 "서명", 안 한 학생 —', /서명/.test(await page.textContent('#body tr:has-text("김하늘") .gs-sign')) && !(await page.$('#body tr:has-text("이도윤") .gs-sign')));
  await page.click('#body tr:has-text("김하늘") .gs-sign');
  ok('서명 누르면 서명 그림과 그때 본 점수', await page.isVisible('.gs-sigimg') && /스크래치 수행평가/.test(await page.textContent('.k-dialog')));
  await page.click('.g-modal [data-x]');
  // 평가 이름이 길어도 이름 칸이 한 글자씩 꺾이지 않는다(2026-12-01 사용자: 칸 크기 배치가 이상함)
  ok('학기 성적: 긴 평가 이름은 머리칸에서 줄바꿈, 이름은 한 줄', await page.evaluate(() => {
    document.querySelectorAll('.gs-sem th.as .t').forEach(t => { t.firstChild.textContent = '다양한 학문 분야의 문제를 해결하는 프로그래밍하기 '; });
    const name = document.querySelector('.gs-sem tbody td:nth-child(2)'), th = document.querySelector('.gs-sem th.as');
    const r = [name.getBoundingClientRect().height, th.getBoundingClientRect().width, name.getBoundingClientRect().width]; return r[0] < 60 && r[1] < 220 && r[2] > 40; }));
  if (SHOT) await page.locator('.gs-sem').first().screenshot({ path: SHOT + '/k-grades-semtbl.png' });
  if (SHOT) await page.screenshot({ path: SHOT + '/k-grades-sem.png', clip: { x: 0, y: 0, width: 1280, height: 560 } });
  const [sdl] = await Promise.all([page.waitForEvent('download'), page.click('#b-semcsv')]);
  ok('학기 성적 CSV', /김하늘,19,7,26,B/.test(readFileSync(await sdl.path(), 'utf8')));
  // 감점 사유 탭: 보기 → 파일로 바꾸기
  await page.click('[data-tab="ded"]');
  await page.waitForSelector('[data-tdel="T1"]');
  ok('감점 사유 탭: 과목·코드', /정보/.test(await page.textContent('#body')) && /분량 미달/.test(await page.textContent('#body')));
  await page.setInputFiles('#b-tup', { name: '감점.csv', mimeType: 'text/csv', buffer: Buffer.from('과목,코드,사유\n정보,A1,분량 미달\n정보,A2,기한 초과\n') });
  await page.waitForSelector('.g-modal #t-ok');
  ok('감점 사유 미리보기: 있던 것 바꿈', /있던 1개를 바꿈/.test(await page.textContent('.g-modal')));
  await page.click('.g-modal #t-ok');
  const tt = await waitDoc('score_templates/T1', d => d.items?.length === 2);
  ok('감점 사유 저장', tt.items[1].code === 'A2' && /기한 초과/.test(await page.textContent('#body')));
  await page.click('[data-tab="list"]');
  await page.click('#b-add'); await page.click('#b-new');
  await page.fill('.g-modal #af-title', '포트폴리오');
  await page.click('.g-modal #af-add'); await page.fill('.g-modal .r [data-c=label]', '완성도'); await page.fill('.g-modal .r [data-c=max]', '5');
  await page.check(`.g-modal .af-cls input[value="${CK1}"]`);
  await page.click('.g-modal #af-ok');
  await page.waitForURL(/grade\.html\?a=/);
  const nid = new URL(page.url()).searchParams.get('a'), na = await readDoc('score_assessments/' + nid);
  ok('새 평가 → 채점 화면', na?.title === '포트폴리오' && na.maxScore === 5 && na.classKeys.join() === CK1 && na.criteria[0].label === '완성도');
  await page.waitForSelector('#tb tr[data-sid="S1"]');
  await page.click('#b-edit');
  await page.fill('.g-modal #af-title', '포트폴리오 1차'); await page.fill('.g-modal #af-base', '1');
  await page.click('.g-modal #af-ok');
  await waitDoc('score_assessments/' + nid, d => d.title === '포트폴리오 1차' && d.baseScore === 1);
  await page.waitForSelector('#tb tr[data-sid="S1"]');
  ok('평가 고치기 → 다시 그림', /포트폴리오 1차/.test(await page.textContent('h1')));
  await page.click('#b-edit'); await page.click('.g-modal #af-del');
  await page.waitForURL(/grades\.html/);
  ok('평가 지우기 → 목록', !(await readDoc('score_assessments/' + nid)));
  await env.withSecurityRulesDisabled(async c => { const db = c.firestore();
    await setDoc(doc(db, 'exams/E2'), { title: '2반 퀴즈' });
    await setDoc(doc(db, 'exam_questions/Q3'), { examId: 'E2', order: 1, type: 'mc', points: 5, title: '정보란', options: ['가', '나'] });
    await setDoc(doc(db, 'exam_assignments/AS2'), { examId: 'E2', schoolName: 'S중', grade: '1', class: '2' }); });
  await page.reload(); await page.waitForSelector('#b-add');
  await page.click('#b-add'); await page.click('#b-exam');
  await page.waitForSelector('.g-modal #fe-ok');
  ok('시험에서 가져오기: 이미 있는 시험은 못 고름', (await page.getAttribute('.g-modal #fe option[value="E1"]', 'disabled')) !== null);
  await page.selectOption('.g-modal #fe', 'E2'); await page.click('.g-modal #fe-ok');
  await page.waitForURL(/grade\.html\?a=/);
  const ea = await readDoc('score_assessments/' + new URL(page.url()).searchParams.get('a'));
  ok('시험 → 평가(문항 = 요소, 배정 반)', ea?.source?.examId === 'E2' && ea.classKeys.join() === CK2 && ea.criteria.length === 1 && ea.maxScore === 5, JSON.stringify(ea)?.slice(0, 300));
  ok('오류 없음', !errors.length, errors.join(' / '));
  if (SHOT) await page.screenshot({ path: SHOT + '/k-grade.png', fullPage: true });
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message.split('\n')[0] + ' / 오류: ' + errors.join(' / ').replace(/\n/g, ' ')); if (SHOT) await page.screenshot({ path: SHOT + '/k-grade-error.png', fullPage: true }); }
await browser.close(); srv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);
