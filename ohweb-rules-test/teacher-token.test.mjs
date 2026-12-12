// 교사 Firebase 로 붙는 학생 커스텀 토큰 시험(PLATFORM-DESIGN §9.2·9.3). 에뮬레이터 전용:
// 확인되는 것 = 토큰 형식(iss·sub·aud·uid·claims)이 Auth 에 받아들여지는지, 받은 로그인 토큰으로 교사 규칙이 클레임대로 가르는지.
// 확인 안 되는 것 = 실제 Google 이 서명·IAM 권한을 받아 주는지(에뮬레이터는 서명을 안 본다) → 빈 프로젝트로 한 번 더(tools 아래 주석).
import { generateKeyPairSync, createSign } from 'node:crypto';
import assert from 'node:assert/strict';

const PROJECT = process.env.GCLOUD_PROJECT || 'teacher-spike';
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, FS = process.env.FIRESTORE_EMULATOR_HOST;
assert(AUTH && FS, '에뮬레이터 안에서 돌려야 합니다(emulators:exec)');
const SA = `kaka-signer@${PROJECT}.iam.gserviceaccount.com`;
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64u = b => Buffer.from(b).toString('base64url');

// 서버(Cloudflare 함수)가 만들 토큰과 같은 모양. 실제로는 서비스 계정 키/IAM signJwt 로 서명한다.
export function mintCustomToken(uid, claims) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const p = b64u(JSON.stringify({ iss: SA, sub: SA, aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit', iat: now, exp: now + 3600, uid, claims }));
  const s = createSign('RSA-SHA256').update(`${h}.${p}`).sign(privateKey);
  return `${h}.${p}.${b64u(s)}`;
}
const signIn = async token => {
  const r = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, returnSecureToken: true }) });
  return { ok: r.ok, body: await r.json() };
};
const doc = (idToken, method, path, body) => fetch(`http://${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { method, headers: { 'Content-Type': 'application/json', ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) }, body: body ? JSON.stringify(body) : undefined });

let pass = 0; const t = (n, ok) => { console.log((ok ? '✅ ' : '❌ ') + n); if (!ok) process.exitCode = 1; else pass++; };

const a = await signIn(mintCustomToken('stu-A', { role: 'student', sid: 'A', cls: '2-3' }));
const b = await signIn(mintCustomToken('stu-B', { role: 'student', sid: 'B', cls: '2-4' }));
t('커스텀 토큰으로 로그인된다', a.ok && !!a.body.idToken);
const payload = JSON.parse(Buffer.from(a.body.idToken.split('.')[1], 'base64url'));
t('로그인 토큰에 클레임이 실린다(sid·cls·role)', payload.sid === 'A' && payload.cls === '2-3' && payload.role === 'student');
t('로그인 토큰의 프로젝트가 교사 프로젝트다', payload.aud === PROJECT && payload.iss.endsWith(PROJECT));

const body = { fields: { text: { stringValue: '내 글' } } };
t('본인 문서 쓰기 허용', (await doc(a.body.idToken, 'PATCH', 'work/A', body)).ok);
t('본인 문서 읽기 허용', (await doc(a.body.idToken, 'GET', 'work/A')).ok);
t('남의 문서 읽기 거부', (await doc(a.body.idToken, 'GET', 'work/B')).status === 403);
t('남의 문서 쓰기 거부', (await doc(a.body.idToken, 'PATCH', 'work/B', body)).status === 403);
t('내 반 문서만 읽기', (await doc(a.body.idToken, 'GET', 'classes/2-3')).status !== 403 && (await doc(a.body.idToken, 'GET', 'classes/2-4')).status === 403);
t('로그인 없이는 거부', (await doc(null, 'GET', 'work/A')).status === 403);
t('B 는 B 문서만', (await doc(b.body.idToken, 'PATCH', 'work/B', body)).ok && (await doc(b.body.idToken, 'GET', 'work/A')).status === 403);
const forged = await signIn(mintCustomToken('stu-A', { role: 'student', sid: 'A', cls: '2-3' }).replace(/\.[^.]+$/, '.AAAA'));
console.log(forged.ok ? 'ℹ️ 에뮬레이터는 서명을 안 본다(예상대로) — 실제 서명 확인은 빈 프로젝트에서' : 'ℹ️ 서명 틀린 토큰 거부됨');
console.log(`\n${pass}/10 통과`);
