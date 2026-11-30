// 반마다 깍두기(테스트용) 30번 계정 — 선생님이 "그 반에서 잘 되는지" 직접 해 보는 계정 (PLATFORM-DESIGN §8.43)
//   node tools/class-tester/tester.mjs                    # 미리보기(쓰지 않음)
//   node tools/class-tester/tester.mjs --write            # 진행 중인 과목의 반마다 30번 '오범석'(비밀번호 6666) 만들기·되돌리기
//   node tools/class-tester/tester.mjs --write --discard id1,id2   # 옛 깍두기 계정 폐기(백업 뒤 학생 문서·명단·로그인·시험·점수 기록 지움)
// 깍두기 = students.isTester:true. 자기 반 안에서만 마스터처럼(안 연 차시·닫힌 시험·코드 없이), 평가·기록·자리 명단에서는 빠진다.
// 이미 있으면 이름·비밀번호·잠금을 처음대로 되돌린다(테스트하다 잠가도 다시 돌리면 됨).
import { homedir } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { accessToken, DOCS_ROOT, PROJECT, isEmulator } from '../exam-grading/firestore.mjs';

const WRITE = process.argv.includes('--write');
const DISCARD = (process.argv[process.argv.indexOf('--discard') + 1] || '').split(',').filter(x => process.argv.includes('--discard') && /^[A-Za-z0-9_-]+$/.test(x));
const NUMBER = '30', NAME = '오범석', PASSWORD = '6666';
const authPw = pw => pw.length >= 6 ? pw : pw.padEnd(6, '0'); // ohinfo/public/student-auth.js padPassword 와 같아야 한다
const BASE = isEmulator ? `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/${DOCS_ROOT}` : `https://firestore.googleapis.com/v1/${DOCS_ROOT}`;
const H = async () => ({ authorization: 'Bearer ' + await accessToken(), 'content-type': 'application/json', 'x-goog-user-project': PROJECT });
const call = async (url, method = 'GET', body) => { const r = await fetch(url, { method, headers: await H(), body: body && JSON.stringify(body) }); const t = await r.text(); if (!r.ok && r.status !== 404) throw new Error(`${r.status} ${t.slice(0, 300)}`); return r.status === 404 ? null : (t ? JSON.parse(t) : {}); };
const S = v => ({ stringValue: String(v) }), Bo = v => ({ booleanValue: v }), I = v => ({ integerValue: String(v) });
const str = f => f?.stringValue ?? f?.integerValue ?? '';
const nv = v => String(v ?? '').replace(/학년|년급|학|반|班|кл\./g, '').trim();
async function query(col, field, value) {
  const rows = await call(`${BASE}:runQuery`, 'POST', { structuredQuery: { from: [{ collectionId: col }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: S(value) } } } });
  return rows.filter(r => r.document).map(r => r.document);
}
const slug = s => ({ '관산중학교': 'gs', '2026인공지능일반': 'ai' }[s] || [...s].map(c => c.charCodeAt(0).toString(36)).join('').slice(0, 10));

// 대상 반: 진행 중인 과목(보관·테스트 과목 빼고)의 학교·학년·반
const courses = (await call(`${BASE}:runQuery`, 'POST', { structuredQuery: { from: [{ collectionId: 'courses' }] } })).filter(r => r.document).map(r => r.document)
  .filter(d => str(d.fields.status) !== 'archived' && !/kakaTest|테스트학교/.test(d.name + str(d.fields.schoolName)));
const classes = [];
for (const c of courses) for (const cl of (c.fields.classes?.arrayValue?.values || []).map(str)) {
  const k = { school: str(c.fields.schoolName), grade: nv(str(c.fields.grade)), cls: nv(cl) };
  if (!classes.some(x => x.school === k.school && x.grade === k.grade && x.cls === k.cls)) classes.push(k);
}
console.log(`대상 DB: ${PROJECT}${isEmulator ? ' (에뮬레이터)' : ''} · ${WRITE ? '쓰기' : '미리보기'}`);

// ── 옛 깍두기 폐기 ──
if (DISCARD.length) {
  const dir = path.join(homedir(), 'code/Ohweb-backups', `class-tester-discard-${new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 16).replace(/[-:T]/g, '')}`);
  const backup = {}, dels = [];
  for (const id of DISCARD) {
    for (const p of [`students/${id}`, `student_directory/${id}`]) { const d = await call(`${BASE}/${p}`); if (d) { backup[p] = d; dels.push(p); } }
    for (const [col, f] of [['exam_progress', 'studentId'], ['exam_results', 'studentId'], ['score_results', 'studentId']])
      for (const d of await query(col, f, id)) { const p = d.name.split('/documents/')[1]; backup[p] = d; dels.push(p); }
    const st = backup[`students/${id}`]?.fields;
    if (st && (st.isMaster?.booleanValue)) throw new Error(`${id} 는 마스터 계정 — 폐기하지 않음`);
    console.log(`폐기 ${id} ${st ? `${str(st.schoolName)} ${str(st.grade)}-${str(st.class)} ${str(st.number)}번 ${str(st.name)}` : '(학생 문서 없음)'} · 지울 문서 ${dels.filter(p => backup[p] && JSON.stringify(backup[p]).includes(id)).length}`);
  }
  if (WRITE) {
    mkdirSync(dir, { recursive: true }); writeFileSync(path.join(dir, 'backup.json'), JSON.stringify(backup));
    for (const p of dels) await call(`${BASE}/${p}`, 'DELETE');
    if (!isEmulator) {
      const base = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}`;
      for (const id of DISCARD) {
        const look = await call(`${base}/accounts:lookup`, 'POST', { email: [`${id}@ohinfo.local`] });
        for (const u of look?.users || []) await call(`${base}/accounts:delete`, 'POST', { localId: u.localId });
      }
    }
    console.log(`  백업 ${dir}/backup.json · 문서 ${dels.length}개 지움 · 로그인 계정 지움`);
  }
}

// ── 반마다 30번 깍두기 ──
for (const k of classes) {
  const id = `tester-${slug(k.school)}-${k.grade}-${k.cls}`;
  const same = (await query('students', 'schoolName', k.school)).map(d => ({ id: d.name.split('/').pop(), f: d.fields }))
    .filter(x => nv(str(x.f.grade)) === k.grade && nv(str(x.f.class)) === k.cls && str(x.f.number) === NUMBER && x.id !== id);
  if (same.length) { console.log(`⚠ ${k.school} ${k.grade}-${k.cls} 에 이미 30번(${same.map(x => x.id + ' ' + str(x.f.name)).join(', ')}) — 건너뜀`); continue; }
  const exists = !!(await call(`${BASE}/students/${id}`));
  console.log(`${exists ? '되돌림' : '만듦'} ${id} — ${k.school} ${k.grade}학년 ${k.cls}반 30번 ${NAME}`);
  if (!WRITE) continue;
  const base = { schoolName: S(k.school), grade: S(k.grade), class: S(k.cls), number: S(NUMBER), registered: Bo(true), locked: Bo(false), failedAttempts: I(0) };
  const stu = { ...base, name: S(NAME), mustChangePassword: Bo(false), isMaster: Bo(false), isTester: Bo(true) };
  const mask = o => Object.keys(o).map(x => 'updateMask.fieldPaths=' + x).join('&');
  await call(`${BASE}/students/${id}?${mask(stu)}`, 'PATCH', { fields: exists ? stu : { ...stu, createdAt: { timestampValue: new Date().toISOString() } } });
  await call(`${BASE}/student_directory/${id}?${mask(base)}`, 'PATCH', { fields: base });
  if (isEmulator) continue;
  const ab = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}`, email = `${id}@ohinfo.local`;
  const user = (await call(`${ab}/accounts:lookup`, 'POST', { email: [email] }))?.users?.[0];
  if (user) await call(`${ab}/accounts:update`, 'POST', { localId: user.localId, password: authPw(PASSWORD), disableUser: false });
  else await call(`${ab}/accounts`, 'POST', { email, password: authPw(PASSWORD) });
}
