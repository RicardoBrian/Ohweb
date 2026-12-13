// 도구를 평가에 얹기(PLATFORM-DESIGN §8.55) e2e — 과목 [평가]에서 AI 실험실 과제 → 평가(이어 쓰기·학기 성적·채점·공개)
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
  await S('schools/SCH1', { name: 'S중' });
  await S('students/S1', { name: '김하늘', schoolName: 'S중', grade: '1', class: '1', number: 1, registered: true });
  await S('students/S2', { name: '이도윤', schoolName: 'S중', grade: '1', class: '1', number: 2, registered: true });
  await S('students/S3', { name: '박새봄', schoolName: 'S중', grade: '1', class: '2', number: 1, registered: true });
  // 같은 제목을 반마다 따로 배정(1반·2반) + 다른 제목 + 다른 학교(과목 밖) — 모두 끝난 과제(OFF)
  await S('ai_assignments/A1', { title: '숫자 인식 모델', kind: 'image', schoolName: 'S중', grade: '1', class: '1', status: 'OFF' });
  await S('ai_assignments/A2', { title: '숫자 인식 모델', kind: 'image', schoolName: 'S중', grade: '1', class: '2', status: 'OFF' });
  await S('ai_assignments/A3', { title: '좋아요 싫어요', kind: 'text', schoolName: 'S중', grade: '1', class: '1', status: 'OFF' });
  await S('ai_assignments/A4', { title: '숫자 인식 모델', kind: 'image', schoolName: '다른중', grade: '1', class: '1', status: 'ON' });
  await S('ai_pairs/P3', { asId: 'A3', no: 2, members: ['S2'] });
  await S('ai_projects/PJ3', { asId: 'A3', pairId: 'P3', round: 1, topic: '감정', labels: [{ id: 'l1', name: '좋아요' }, { id: 'l2', name: '싫어요' }], counts: { train: { l1: 20, l2: 20 } }, published: true, evals: { r1: { n: 1, pct: 70, correct: 7, total: 10 } } });
  await S('ai_pairs/P1', { asId: 'A1', no: 1, members: ['S1', 'S2'] });
  await S('ai_projects/PJ1', { asId: 'A1', pairId: 'P1', round: 1, topic: '숫자', evals: { r1: { n: 1, pct: 80, correct: 8, total: 10 } } });
  await S('course_lessons/L1', { courseId: 'C1', unitId: 'u1', order: 1, name: '스크래치 게임 만들기', docId: 'D1', openTo: [], standards: [] });
  await S('docs/D1', { kind: 'lesson', blocks: [
    { id: 'sc1', type: 'tool', data: { tool: 'scratch', title: '게임 만들기', desc: '' } },
    { id: 'wr1', type: 'tool', data: { tool: 'write', title: '', desc: '' } },
    { id: 'p1', type: 'paragraph', data: { text: '안내' } } ], tr: {} });
  await S('work/S1_L1_sc1', { studentId: 'S1', lessonId: 'L1', blockId: 'sc1', tool: 'scratch', blocks: 12 });
  await S('assess_plans/C1', { courseId: 'C1', cut: [90, 80, 70, 60], standards: [], weeks: [], affective: [], areas: [{ id: 'ar1', name: '모델 만들기', max: 20, standards: [], items: [{ id: 'i1', name: '프로그램 정확도', points: 20, levels: [{ score: 20, text: '정확도 80% 이상' }, { score: 10, text: '정확도 80% 미만' }] }] }] });
  await S('score_assessments/OLD', { title: '지난 학기', subject: '정보', term: '2026-1', maxScore: 10, classKeys: [CK1], publishedClasses: [] });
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
const assessments = async () => { let out = []; await env.withSecurityRulesDisabled(async c => { out = (await getDocs(collection(c.firestore(), 'score_assessments'))).docs.map(d => ({ id: d.id, ...d.data() })); }); return out; };
try {
  await page.goto('http://localhost:8094/k/course.html?id=C1#list');
  await page.waitForSelector('#b-add', { timeout: 15000 });
  ok('목록: 단추 하나 [만들기] — 누르면 새 평가·시험·AI 실험실·수업 작품 메뉴', await page.isVisible('#b-add') && !(await page.isVisible('#b-exam')) && (await page.click('#b-add'), (await page.isVisible('#b-exam')) && await page.isVisible('#b-ailab') && await page.isVisible('#b-work') && await page.isVisible('#b-new')));
  await page.keyboard.press('Escape');
  ok('Esc 로 메뉴가 닫힘', !(await page.isVisible('#b-exam')));
  await page.click('#b-add');
  await page.click('#b-ailab');
  await page.waitForSelector('.g-modal #ti-ok');
  const opts = await page.$$eval('.g-modal #ti-c option', o => o.map(x => x.textContent));
  ok('후보: 반마다 따로 배정한 같은 제목은 하나로 묶고, 다른 학교·OFF 과제도 보임', opts.length === 2 && /숫자 인식 모델.*2개 반/.test(opts[0] + opts[1]) && opts.some(t => /좋아요 싫어요.*글.*1개 반/.test(t)) && !opts.some(t => /다른중/.test(t)), JSON.stringify(opts));
  await page.selectOption('.g-modal #ti-c', { label: opts.find(t => /숫자 인식/.test(t)) });
  ok('평가 이름 기본 = 과제 제목, 대상 반 안내', await page.inputValue('.g-modal #ti-t') === '숫자 인식 모델' && /1학년 1반, 1학년 2반|S중/.test(await page.textContent('.g-modal #ti-n')), await page.textContent('.g-modal #ti-n'));
  await page.fill('.g-modal #ti-t', '숫자 인식 모델 만들기'); await page.fill('.g-modal #ti-m', '20');
  ok('기본 평가 기준 체크 칸은 켜져 있음(AI 실험실)', await page.isChecked('.g-modal #ti-r'));
  await page.uncheck('.g-modal #ti-r'); // 이 평가는 요소 하나로 시작하는 길을 확인
  await page.click('.g-modal #ti-ok');
  await page.waitForSelector('#tb tr[data-sid="S1"]', { timeout: 15000 });
  let all = await assessments();
  const na = all.find(a => a.title === '숫자 인식 모델 만들기');
  ok('평가가 만들어짐: 과목 이름·학기·반·만점·요소 하나·출처 ailab', !!na && na.subject === '정보' && na.term === '2026-2' && na.maxScore === 20 && na.classKeys.slice().sort().join() === [CK1, CK2].join()
    && na.criteria.length === 1 && na.criteria[0].max === 20 && na.sources.length === 1 && na.sources[0].type === 'ailab' && na.sources[0].asIds.slice().sort().join() === 'A1,A2' && !na.source, JSON.stringify(na));
  ok('만든 뒤 같은 과목 안 채점 화면(#score=)', /course\.html\?id=C1#score=/.test(page.url()), page.url());
  // 채점: 요소 점수 입력 → 저장 → 공개
  await page.click('#tb tr[data-sid="S1"]');
  await page.waitForSelector('#side [data-sc="0"]');
  await page.waitForFunction(() => /ss-|모둠|정확도/.test(document.querySelector('#srcbody')?.textContent || ''));
  ok('옆 칸: AI 실험실 제출물(모둠·정확도)이 같이 보임', /1모둠/.test(await page.textContent('#srcbody')) && /80%/.test(await page.textContent('#srcbody')), (await page.textContent('#srcbody')).slice(0, 200));
  await page.fill('#side [data-sc="0"]', '17'); await page.fill('#side [data-rs="0"]', '정확도 80%, 설명 충분');
  await page.click('#b-save');
  const r1 = await waitDoc(`score_results/${na.id}_S1`, d => d.score === 17);
  ok('점수 저장 → score_results(요소·사유)', r1?.classKey === CK1 && r1.items?.[0]?.score === 17 && r1.items[0].reason === '정확도 80%, 설명 충분' && r1.published === false, JSON.stringify(r1)?.slice(0, 200));
  await page.click('#b-pub');
  const a1 = await waitDoc('score_assessments/' + na.id, d => (d.publishedClasses || []).includes(CK1));
  ok('이 반 공개 → 평가·결과(학생 점수 확인에 나감)', a1.publishedClasses.join() === CK1 && (await waitDoc(`score_results/${na.id}_S1`, d => d.published === true)).published === true);
  // 목록: 시험과 나란히 — 출처 표시
  await page.goto('http://localhost:8094/k/course.html?id=C1#list'); await page.reload();
  await page.waitForSelector(`#gs-body tr[data-aid="${na.id}"]`, { timeout: 15000 });
  ok('목록: 새 평가 줄에 [AI 실험실] 표시', /AI 실험실/.test(await page.textContent(`#gs-body tr[data-aid="${na.id}"]`)) && (await page.locator('#gs-body tr[data-aid]').count()) === 1);
  // 이어 쓰기: 같은 과제를 또 가져오면 새로 안 만들고 그 평가로
  await page.click('#b-add'); await page.click('#b-ailab'); await page.waitForSelector('.g-modal #ti-ok');
  const opts2 = await page.$$eval('.g-modal #ti-c option', o => o.map(x => x.textContent));
  ok('이미 만든 과제는 "(이미 있음)"', opts2.filter(t => /이미 있음/.test(t)).length === 1 && /숫자 인식/.test(opts2.find(t => /이미 있음/.test(t))), JSON.stringify(opts2));
  await page.selectOption('.g-modal #ti-c', { label: opts2.find(t => /이미 있음/.test(t)) });
  ok('이어 쓰기: 이름·만점 칸은 잠기고 단추는 [평가로 가기]', await page.isDisabled('.g-modal #ti-t') && /평가로 가기/.test(await page.textContent('.g-modal #ti-ok')));
  await page.click('.g-modal #ti-ok');
  await page.waitForSelector('#tb tr[data-sid="S1"]');
  ok('이어 쓰기: 평가가 늘지 않고 그 평가의 채점 화면', (await assessments()).length === 2 && page.url().includes(na.id));
  // 학기 성적: 이 과목(정보)에 합산
  await page.goto('http://localhost:8094/k/course.html?id=C1#sem'); await page.reload();
  await page.waitForSelector('.gs-sem, #gs-body table', { timeout: 15000 });
  await page.waitForFunction(() => /김하늘/.test(document.querySelector('#gs-body')?.textContent || ''), null, { timeout: 15000 });
  const semT = await page.textContent('#gs-body'), row = await page.textContent('#gs-body tr:has-text("김하늘")');
  ok('학기 성적: 이 평가가 정보 과목 합산에 들어옴(만점 20, 김하늘 17)', /숫자 인식 모델 만들기/.test(semT) && /17/.test(row), row);
  // 미응시: 모둠에 프로젝트가 없는 학생(박새봄)은 미응시로 잡힘
  // ── 기본 평가 기준(AI 실험실): 3요소 + 수준 → 자동 확인이 수준 제안 ──
  await page.goto('http://localhost:8094/k/course.html?id=C1#list'); await page.reload();
  await page.waitForSelector('#b-add'); await page.click('#b-add'); await page.click('#b-ailab'); await page.waitForSelector('.g-modal #ti-ok');
  const ropts = await page.$$eval('.g-modal #ti-c option', o => o.map(x => x.textContent));
  await page.selectOption('.g-modal #ti-c', { label: ropts.find(t => /좋아요 싫어요/.test(t)) });
  await page.fill('.g-modal #ti-m', '25'); await page.click('.g-modal #ti-ok');
  await page.waitForSelector('#tb tr[data-sid="S2"]', { timeout: 15000 });
  const ra = (await assessments()).find(a => a.title === '좋아요 싫어요');
  ok('기본 기준으로 만듦: 요소 3개(10·5·10) 합 = 만점 25, 수준 4·3·4개', ra?.criteria?.length === 3 && ra.criteria.map(c => c.max).join() === '10,5,10' && ra.maxScore === 25
    && ra.criteria.map(c => c.levels.length).join() === '4,3,4' && ra.criteria[0].levels[1].score === 8 && ra.criteria[2].levels[0].desc.includes('정확도 80% 이상'), JSON.stringify(ra?.criteria?.map(c => c.max)));
  await page.click('#b-auto');
  await page.click('#tb tr[data-sid="S2"]');
  await page.waitForSelector('#side .g-lv');
  const sugs = await page.$$eval('#side .g-lv button.sug', b => b.map(x => x.dataset.lv));
  ok('[자동 확인]: 정확도 70%·레이블 2개(기준 3개) → 데이터 수집 두 번째 수준, 프로그램 두 번째 수준', sugs.includes('0:1') && sugs.includes('2:1'), JSON.stringify(sugs));
  // ── 평가 계획 영역 [채점 시작] + 제출물 출처 고르기 ──
  await page.goto('http://localhost:8094/k/course.html?id=C1#assess'); await page.reload();
  await page.waitForSelector('[data-pstart="ar1"]', { timeout: 15000 });
  await page.click('[data-pstart="ar1"]');
  await page.waitForSelector('.k-dialog select[name="src"]');
  const sopts = await page.$$eval('.k-dialog select[name="src"] option', o => o.map(x => x.textContent));
  ok('채점 시작: 출처 목록 = 수업 작품 두 칸(AI 실험실 과제는 이미 평가가 있어 빠짐)', sopts.length === 3 && sopts.filter(t => /수업 작품/.test(t)).length === 2 && !sopts.some(t => /AI 실험실 ·/.test(t)), JSON.stringify(sopts));
  await page.selectOption('.k-dialog select[name="src"]', { label: sopts.find(t => /글쓰기\)/.test(t)) });
  await page.click('.k-dialog button.k-btn--primary');
  const pa = await (async () => { const t = Date.now(); while (Date.now() - t < 8000) { const x = (await assessments()).find(a => a.plan?.areaId === 'ar1'); if (x) return x; await new Promise(r => setTimeout(r, 200)); } })();
  ok('계획 영역에서 만든 평가: 계획 기준 + 고른 출처(work)', pa?.maxScore === 20 && pa.criteria?.[0]?.label === '프로그램 정확도' && pa.sources?.[0]?.type === 'work' && pa.sources[0].blockId === 'wr1', JSON.stringify(pa)?.slice(0, 300));
  ok('영역에 평가가 이어짐(scoreId)', (await readDoc('assess_plans/C1')).areas[0].scoreId === pa.id);
  // ── AI 실험실 배정 화면: 배정하면서 평가에도 올리기 ──
  await page.goto('http://localhost:8094/k/ailab.html'); 
  await page.waitForSelector('[data-ai="openForm"], #aiT_title', { timeout: 20000 });
  if (!(await page.$('#aiT_title'))) await page.click('[data-ai="openForm"]');
  await page.waitForSelector('#aiT_asmt');
  ok('배정 화면: [평가에도 올리기] 칸(기본 꺼짐)', !(await page.isChecked('#aiT_asmt')));
  const asgBefore = (await assessments()).length;
  await page.fill('#aiT_title', '숫자 인식 모델'); await page.selectOption('#aiT_school', 'S중'); await page.selectOption('#aiT_grade', '1'); await page.selectOption('#aiT_class', '3');
  await page.check('input[name="aiT_src"][value="draw"]');
  await page.click('#aiT_go');
  await page.waitForTimeout(1500);
  ok('평가에도 안 올림(꺼짐): 평가 수 그대로', (await assessments()).length === asgBefore);
  await page.check('#aiT_asmt'); await page.selectOption('#aiT_class', '4');
  await page.click('#aiT_go');
  const joined = await (async () => { const t = Date.now(); while (Date.now() - t < 10000) { const x = (await assessments()).find(a => a.id === na.id); if (x && x.classKeys.includes('S중__g1__c4')) return x; await new Promise(r => setTimeout(r, 300)); } })();
  ok('같은 제목 배정 → 기존 평가에 반(4반)·배정 id를 더함', !!joined && joined.sources[0].asIds.length === 3 && (await assessments()).length === asgBefore, JSON.stringify(joined?.sources));
  await page.fill('#aiT_title', '새 과제'); await page.selectOption('#aiT_class', '1'); await page.fill('#aiT_amax', '30');
  await page.click('#aiT_go');
  const made = await (async () => { const t = Date.now(); while (Date.now() - t < 10000) { const x = (await assessments()).find(a => a.title === '새 과제'); if (x) return x; await new Promise(r => setTimeout(r, 300)); } })();
  ok('새 제목 배정 → 과목(정보)의 새 평가: 만점 30·기본 기준 3요소·1반', made?.subject === '정보' && made.term === '2026-2' && made.maxScore === 30 && made.criteria.length === 3 && made.classKeys.join() === 'S중__g1__c1' && made.sources[0].type === 'ailab' && made.sources[0].asIds.length === 1, JSON.stringify(made)?.slice(0, 250));
  // ── 수업 작품(스크래치) 어댑터 + AI 실험실 관리 링크의 과목 머리 ──
  await page.goto('http://localhost:8094/k/course.html?id=C1#list'); await page.reload();
  await page.waitForSelector('#b-add', { timeout: 15000 });
  await page.click('#b-add'); await page.click('#b-work'); await page.waitForSelector('.g-modal #ti-ok');
  const wopts = await page.$$eval('.g-modal #ti-c option', o => o.map(x => x.textContent));
  ok('수업 작품 후보: 도구 칸만(스크래치·글쓰기), 안내 문단은 빠짐', wopts.length === 2 && wopts.some(t => /게임 만들기.*스크래치/.test(t)) && wopts.some(t => /글쓰기/.test(t)), JSON.stringify(wopts));
  await page.selectOption('.g-modal #ti-c', { label: wopts.find(t => /스크래치/.test(t)) });
  await page.fill('.g-modal #ti-m', '30'); await page.click('.g-modal #ti-ok');
  await page.waitForSelector('#tb tr[data-sid="S1"]', { timeout: 15000 });
  const wa = (await assessments()).find(a => a.sources?.[0]?.blockId === 'sc1');
  ok('수업 작품 → 평가: work 출처·과목·반', wa?.title === '게임 만들기' && wa.subject === '정보' && wa.maxScore === 30 && wa.classKeys.length === 2
    && JSON.stringify(wa.sources) === JSON.stringify([{ type: 'work', lessonId: 'L1', blockId: 'sc1', label: '게임 만들기' }]), JSON.stringify(wa));
  await page.click('#tb tr[data-sid="S1"]');
  await page.waitForSelector('#side .g-src, #srcbody');
  ok('스크래치 평가: 옆 칸 제출물 탭(스크래치)', /스크래치|게임 만들기/.test(await page.textContent('#side .g-src .k-tabs')));
  // AI 실험실 평가의 제출물 칸 [AI 실험실 관리] 링크에 ?course=
  await page.goto('http://localhost:8094/k/course.html?id=C1#score=' + na.id + '&c=' + encodeURIComponent(CK1)); await page.reload();
  await page.waitForSelector('#tb tr[data-sid="S1"]'); await page.click('#tb tr[data-sid="S1"]');
  await page.waitForSelector('#srcbody a.ss-btn', { timeout: 15000 });
  const lh = await page.getAttribute('#srcbody a.ss-btn', 'href');
  ok('[AI 실험실 관리] 링크에 ?course=C1', /\/k\/ailab\.html\?course=C1$/.test(lh), lh);
  await page.goto(lh.replace(/^https?:\/\/[^/]+/, 'http://localhost:8094'));
  await page.waitForSelector('.ch-tabs', { timeout: 20000 });
  ok('AI 실험실 관리: 과목 머리(평가 탭) + [평가] 링크가 같은 과목', /정보/.test(await page.textContent('h1')) && (await page.getAttribute('.ch-tabs [data-tab="assess"]', 'href')) === 'course.html?id=C1#assess');
  ok('오류 없음', !errors.length, errors.join(' / '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message.split('\n')[0] + ' / 오류: ' + errors.join(' / ').replace(/\n/g, ' ')); if (SHOT) await page.screenshot({ path: SHOT + '/k-assess-tools-error.png', fullPage: true }); }
await browser.close(); srv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);
