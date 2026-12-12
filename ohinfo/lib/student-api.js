// 새 플랫폼 학생 서버 함수(/api/lesson …)가 같이 쓰는 것: CORS, 서비스 계정 토큰, Firestore REST, 학생 본인 확인.
// functions/api/exam.js 에 같은 코드가 있다(시험은 학기 중이라 건드리지 않고 복사해 왔다). 한쪽을 고치면 다른 쪽도 본다.
// 테스트는 FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST 가 env 에 있을 때만 에뮬레이터에 붙는다.

const ALLOWED_ORIGINS = ['https://kakainfo.com', 'https://www.kakainfo.com', 'https://info.kakainfo.com', 'https://admin.kakainfo.com'];
export function withCors(res, request) {
  const origin = request.headers.get('Origin') || '';
  const ok = ALLOWED_ORIGINS.includes(origin) || /^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(origin);
  const out = new Response(res.body, res);
  out.headers.set('Access-Control-Allow-Origin', ok ? origin : ALLOWED_ORIGINS[0]);
  out.headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  out.headers.set('Access-Control-Allow-Headers', 'Content-Type');
  out.headers.set('Vary', 'Origin');
  return out;
}
// 5xx 는 Cloudflare 가 본문을 자기 오류 페이지로 바꿔서 원인이 사라진다 → 서버 쪽 실패도 200 + { error }.
export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const WEB_API_KEY = 'AIzaSyB1SuaWwJgUY6SrCnmN8dmhG2cnVnGcl2s'; // 클라이언트에 이미 공개된 웹 키. 토큰 확인에만 쓴다.
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
export const isSafeId = s => typeof s === 'string' && SAFE_ID.test(s);
export const normGC = v => String(v ?? '').replace(/학년|년급|학|반|班|кл\./g, '').trim();

// ── 서비스 계정 → 액세스 토큰 ──
const b64u = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
function pemToBuf(pem) {
  const bin = atob(pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
const DS_SCOPE = 'https://www.googleapis.com/auth/datastore', CLOUD_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const _toks = new Map();
async function accessToken(sa, scope = DS_SCOPE) {
  const nowMs = Date.now(), cached = _toks.get(sa.client_email + scope);
  if (cached && cached.exp - 300000 > nowMs) return cached.token;
  const enc = new TextEncoder(), now = Math.floor(nowMs / 1000);
  const unsigned = `${b64u(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })))}.${b64u(enc.encode(JSON.stringify({ iss: sa.client_email, scope, aud: 'https://oauth2.googleapis.com/token', exp: now + 3600, iat: now })))}`;
  const key = await crypto.subtle.importKey('pkcs8', pemToBuf(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(unsigned));
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64u(new Uint8Array(sig))}` }) });
  const d = await res.json();
  if (!res.ok) throw new Error('OAuth 토큰 발급 실패: ' + JSON.stringify(d));
  _toks.set(sa.client_email + scope, { token: d.access_token, exp: nowMs + (Number(d.expires_in) || 3600) * 1000 });
  return d.access_token;
}

// ── Firestore REST ──
function fromV(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromV);
  if ('mapValue' in v) return fromF(v.mapValue.fields);
  return null;
}
const fromF = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromV(v)]));
const toV = v => typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : Array.isArray(v) ? { arrayValue: { values: v.map(toV) } } : v && typeof v === 'object' ? { mapValue: { fields: toF(v) } } : { nullValue: null };

const toF = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toV(v)]));

function makeDb(projectId, token, emulatorHost) {
  const root = `projects/${projectId}/databases/(default)/documents`;
  const base = emulatorHost ? `http://${emulatorHost}/v1/${root}` : `https://firestore.googleapis.com/v1/${root}`;
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  return {
    async get(path) {
      const r = await fetch(`${base}/${path}`, { headers });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`Firestore 읽기 실패(${path}): ${(await r.text()).slice(0, 200)}`);
      return fromF((await r.json()).fields);
    },
    async queryEq(collectionId, conds) {
      const fs = Object.entries(conds).map(([f, v]) => ({ fieldFilter: { field: { fieldPath: f }, op: 'EQUAL', value: toV(v) } }));
      const where = fs.length === 1 ? fs[0] : { compositeFilter: { op: 'AND', filters: fs } };
      const r = await fetch(`${base}:runQuery`, { method: 'POST', headers, body: JSON.stringify({ structuredQuery: { from: [{ collectionId }], where } }) });
      if (!r.ok) throw new Error(`Firestore 쿼리 실패(${collectionId}): ${(await r.text()).slice(0, 200)}`);
      return (await r.json()).filter(x => x.document).map(x => ({ id: x.document.name.split('/').pop(), ...fromF(x.document.fields) }));
    },
    // 문서 통째로 쓰기(없으면 만든다). 값은 글자·숫자·참거짓만.
    async set(path, obj) {
      const r = await fetch(`${base}/${path}`, { method: 'PATCH', headers, body: JSON.stringify({ fields: toF(obj) }) });
      if (!r.ok) throw new Error(`Firestore 쓰기 실패(${path}): ${(await r.text()).slice(0, 200)}`);
    },
    // 여러 문서 한 번에(요청 1번). { 경로: 문서 또는 null }
    async getMany(paths) {
      const out = Object.fromEntries(paths.map(p => [p, null]));
      if (!paths.length) return out;
      const r = await fetch(`${base}:batchGet`, { method: 'POST', headers, body: JSON.stringify({ documents: paths.map(p => `${root}/${p}`) }) });
      if (!r.ok) throw new Error(`Firestore 여러 문서 읽기 실패: ${(await r.text()).slice(0, 200)}`);
      for (const x of await r.json()) if (x.found) out[x.found.name.slice(x.found.name.indexOf('/documents/') + 11)] = fromF(x.found.fields);
      return out;
    },
    // 컬렉션 문서 전부(많지 않은 것만: teachers 등). 100개까지.
    async list(collectionId) {
      const r = await fetch(`${base}/${collectionId}?pageSize=100`, { headers });
      if (!r.ok) throw new Error(`Firestore 목록 실패(${collectionId}): ${(await r.text()).slice(0, 200)}`);
      return ((await r.json()).documents || []).map(x => ({ id: x.name.split('/').pop(), ...fromF(x.fields) }));
    },
    async del(path) {
      const r = await fetch(`${base}/${path}`, { method: 'DELETE', headers });
      if (!r.ok && r.status !== 404) throw new Error(`Firestore 지우기 실패(${path}): ${(await r.text()).slice(0, 200)}`);
    },
    // 자동 ID로 새 문서. 만든 ID를 돌려준다.
    async add(collectionId, obj) {
      const r = await fetch(`${base}/${collectionId}`, { method: 'POST', headers, body: JSON.stringify({ fields: toF(obj) }) });
      if (!r.ok) throw new Error(`Firestore 추가 실패(${collectionId}): ${(await r.text()).slice(0, 200)}`);
      return (await r.json()).name.split('/').pop();
    },
  };
}

// 서비스 계정을 읽어 DB 클라이언트를 만든다. 설정이 잘못되면 null(원인은 Cloudflare 로그).
export async function openDb(env, tag) {
  if (env?.FIRESTORE_EMULATOR_HOST) return makeDb(env.FIREBASE_PROJECT_ID, 'owner', env.FIRESTORE_EMULATOR_HOST);
  let sa;
  try { sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_KEY || ''); } catch { sa = null; }
  if (!sa?.private_key || !sa?.client_email || !sa?.project_id) { console.error(tag + ': FIREBASE_SERVICE_ACCOUNT_KEY 가 없거나 올바르지 않습니다.'); return null; }
  return makeDb(sa.project_id, await accessToken(sa));
}

// 요청한 학생의 수업 데이터가 든 DB(PLATFORM-DESIGN §9.3). teacher = teachers/{이메일} 문서(projectId 가 있는 것).
// teacher 가 없으면 내 DB(지금은 모든 교사가 내 DB). 교사 프로젝트는 그 교사가 우리 서비스 계정에 '데이터 사용자' 역할을 줘야 읽고 쓴다.
export async function dbFor(env, tag, teacher = null) {
  if (!teacher?.projectId) return openDb(env, tag);
  if (env?.FIRESTORE_EMULATOR_HOST) return makeDb(teacher.projectId, 'owner', env.FIRESTORE_EMULATOR_HOST);
  const sa = loadSa(env, tag); if (!sa) return null;
  return makeDb(teacher.projectId, await accessToken(sa));
}
function loadSa(env, tag) {
  let sa; try { sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_KEY || ''); } catch { sa = null; }
  if (!sa?.private_key || !sa?.client_email) { console.error(tag + ': FIREBASE_SERVICE_ACCOUNT_KEY 가 없거나 올바르지 않습니다.'); return null; }
  return sa;
}

// 학생이 어느 교사 반인지: teachers 문서의 classKeys(['학교|학년|반', …]) 에 들어 있는 교사. 없으면 null(= 내 DB).
export const classKey = st => `${st.schoolName || ''}|${normGC(st.grade)}|${normGC(st.class)}`;
export async function teacherFor(roster, student) {
  if (!roster || student?.isMaster) return null;
  const key = classKey(student);
  return (await roster.list('teachers')).find(t => t.projectId && t.serviceAccount && (t.classKeys || []).includes(key)) || null;
}

// 교사 프로젝트용 학생 커스텀 토큰. 그 프로젝트 자기 서비스 계정(teacher.serviceAccount) 이름으로 서명해야 받아 준다(시험 2) →
// 우리 서비스 계정이 IAM Credentials signJwt 로 빌려 서명(교사가 우리 계정에 '서비스 계정 토큰 생성자'를 줘야 한다).
export async function mintStudentToken(env, teacher, studentId, student) {
  const now = Math.floor(Date.now() / 1000), sa = teacher.serviceAccount;
  const payload = { iss: sa, sub: sa, aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit', iat: now, exp: now + 3000,
    uid: `stu-${studentId}`, claims: { role: 'student', sid: studentId, cls: `${normGC(student.grade)}-${normGC(student.class)}`, school: student.schoolName || '' } };
  if (env?.FIREBASE_AUTH_EMULATOR_HOST) { const e = o => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); return `${e({ alg: 'none', typ: 'JWT' })}.${e(payload)}.`; }
  const own = loadSa(env, 'teacher-token'); if (!own) throw new Error('서버 설정 오류');
  const r = await fetch(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(sa)}:signJwt`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await accessToken(own, CLOUD_SCOPE)}` }, body: JSON.stringify({ payload: JSON.stringify(payload) }) });
  const d = await r.json();
  if (!r.ok) throw new Error('교사 프로젝트 서명 실패: ' + (d.error?.message || r.status));
  return d.signedJwt;
}

// 학생 본인 확인: Auth 이메일은 소문자라 문서 ID를 역산할 수 없다 → 보낸 ID로 만든 이메일과 토큰 이메일을 대조.
export async function verifyStudent(idToken, studentDocId, env) {
  const host = env?.FIREBASE_AUTH_EMULATOR_HOST;
  const url = `${host ? `http://${host}` : 'https://identitytoolkit.googleapis.com'}${host ? '/identitytoolkit.googleapis.com' : ''}/v1/accounts:lookup?key=${WEB_API_KEY}`;
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }) });
  if (!r.ok) throw new Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
  const email = (await r.json()).users?.[0]?.email || '';
  if (email.toLowerCase() !== `${studentDocId}@ohinfo.local`.toLowerCase()) throw new Error('본인 확인에 실패했습니다.');
}
