// /api/survey 흐름 시험(네트워크 없이 가짜 fetch): 학생 저장 → 선생님 목록 → 선생님만 넘기기 → 구글 폼 호출 확인.
import assert from 'node:assert/strict';
import { onRequest } from '../../ohinfo/functions/api/survey.js';
import { SURVEYS } from '../../ohinfo/public/kaka/ebs-surveys.js';
const store = new Map(), forms = [];
const unV = v => 'booleanValue' in v ? v.booleanValue : 'mapValue' in v ? unF(v.mapValue.fields || {}) : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'arrayValue' in v ? (v.arrayValue.values || []).map(unV) : null;
const unF = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, 'booleanValue' in v || 'mapValue' in v ? unV(v) : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(x => unF({ x }).x) : 'mapValue' in v ? unF(v.mapValue.fields || {}) : null]));
store.set('students/s1', { name: '가나', schoolName: '관산중학교', grade: '1', class: '3', number: 5 });
globalThis.fetch = async (url, o = {}) => {
  url = String(url); const body = o.body && typeof o.body === 'string' && o.headers?.['Content-Type']?.includes('json') ? JSON.parse(o.body) : null;
  const R = (obj, status = 200) => new Response(typeof obj === 'string' ? obj : JSON.stringify(obj), { status });
  if (url.includes('accounts:lookup')) return R({ users: [{ email: body.idToken === 'admin' ? 'qjatjr7575@gmail.com' : body.idToken === 't' ? 't1@ohinfo.local' : 's1@ohinfo.local', emailVerified: true }] });
  if (url.includes('docs.google.com')) { forms.push(new URLSearchParams(o.body)); return R('<title>[학생] 사전 검사 | EBS</title><div>응답해 주셔서 감사합니다.</div><a href="https://docs.google.com/forms/d/e/x/viewform?usp=form_confirm">다른 응답 제출</a>'); } // EBS 폼처럼 확인 문구를 바꾼 화면
  if (url.includes(':runQuery')) { const f = body.structuredQuery.where.fieldFilter.value.stringValue; return R([...store].filter(([k, v]) => k.startsWith('survey_relays/') && v.form === f).map(([k, v]) => ({ document: { name: 'x/' + k, fields: toF(v) } }))); }
  const path = url.split('/documents/')[1];
  if (o.method === 'PATCH') { store.set(path, unF(JSON.parse(o.body).fields)); return R({}); }
  return store.has(path) ? R({ fields: toF(store.get(path)) }) : R({}, 404);
};
const toV = v => typeof v === 'boolean' ? { booleanValue: v } : v && typeof v === 'object' && !Array.isArray(v) ? { mapValue: { fields: toF(v) } } : typeof v === 'string' ? { stringValue: v } : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(toV) } } : { nullValue: null };
const toF = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toV(v)]));
const env = { FIRESTORE_EMULATOR_HOST: 'x', FIREBASE_AUTH_EMULATOR_HOST: 'y', FIREBASE_PROJECT_ID: 'p' };
const call = async b => (await onRequest({ request: new Request('https://kakainfo.com/api/survey', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), env })).json();
const spec = SURVEYS.pre, ans = { rows: spec.rows.map(() => 4), longs: spec.longs.map(() => '좋았어요') };

assert.equal((await call({ action: 'state', form: 'pre', idToken: 's', studentDocId: 's1' })).sent, false);
assert.equal((await call({ action: 'send', form: 'pre', lang: 'ko', idToken: 's', studentDocId: 's1', ...ans })).sent, true);
assert.equal(forms.length, 1, '학생이 내면 바로 구글 폼으로 간다');
assert.equal(store.get('survey_relays/s1_pre').status, 'sent');
assert.equal((await call({ action: 'state', form: 'pre', idToken: 's', studentDocId: 's1' })).sent, true);
assert.ok((await call({ action: 'list', form: 'pre', idToken: 's' })).error, '학생 토큰으로 목록 불가');
assert.equal((await call({ action: 'list', form: 'pre', idToken: 'admin' })).items.length, 1);
const r = await call({ action: 'relay', form: 'pre', idToken: 'admin', ids: ['s1'] });
assert.equal(r.results.s1.ok, true); assert.equal(forms.length, 1);
assert.equal(store.get('survey_relays/s1_pre').status, 'sent');
await call({ action: 'relay', form: 'pre', idToken: 'admin', ids: ['s1'] });
assert.equal(forms.length, 1, '두 번 넘기지 않는다');
// 사용성 설문(갈래): 길마다 쪽·칸이 폼과 같은지
import('../../ohinfo/public/kaka/ebs-usability.js').then(async ({ usePath }) => {
  const P = u => usePath(u).pages.join(',');
  assert.equal(P({ any: false }), '0,1,2,3,4,16');
  assert.equal(P({ any: true, block: true, text: true, nocode: true }), '0,1,2,3,4,5,6,7,9,10,11,14');
  assert.equal(P({ any: true, block: true, text: false, nocode: false }), '0,1,2,3,4,5,6,7,10,14');
  assert.equal(P({ any: true, block: false, text: true, nocode: false }), '0,1,2,3,4,5,8,9,10,14');
  assert.equal(P({ any: true, block: false, text: false, nocode: true }), '0,1,2,3,4,5,8,12,13,15');
  assert.equal(P({ any: true, block: false, text: false, nocode: false }), '0,1,2,3,4,5,8,12,15');
  assert.ok(usePath({ any: true, block: true }).open, '다 안 고르면 열린 채');
  const sus = Array(10).fill(3), U = { idToken: 's', studentDocId: 's1', form: 'use' };
  assert.ok((await call({ action: 'send', lang: 'ko', ...U, sus, u: { any: true, block: true, text: false, nocode: false }, longs: { 1: 'a', 2: 'b', 4: 'c', 5: 'd' } })).error, '블록 비교 빠지면 안 됨');
  const n = forms.length;
  assert.equal((await call({ action: 'send', lang: 'ko', ...U, sus, u: { any: true, block: true, text: false, nocode: false }, cmp: { block: [5, 4, 3, 2, 1] }, longs: { 1: 'a', 2: 'b', 4: 'c', 5: 'd' } })).sent, true);
  assert.equal(forms.length, n + 1, '사용성도 내면 바로 간다'); assert.equal(store.get('survey_relays/s1_use').status, 'sent');
  const r2 = await call({ action: 'relay', form: 'use', idToken: 'admin', ids: ['s1'] });
  assert.equal(r2.results.s1.ok, true); assert.equal(forms.length, n + 1, '다시 안 넘김'); const f = forms[n];
  assert.equal(f.get('pageHistory'), '0,1,2,3,4,5,6,7,10,14');
  assert.equal(f.get('entry.5698604'), '① 있음'); assert.equal(f.get('entry.1554653570'), '① 있음'); assert.equal(f.get('entry.1690279863'), '② 없음'); assert.equal(f.get('entry.1381090416'), '② 없음');
  assert.equal(f.get('entry.2002103225'), '5 매우 그렇다'); assert.equal(f.get('entry.415966635'), '3 보통이다');
  assert.equal(f.get('entry.913524836'), 'a'); assert.equal(f.get('entry.1492160'), 'd'); assert.equal(f.get('entry.1091318515'), '정보'); assert.equal(f.get('entry.786410344'), '1학년');
  assert.equal(f.get('entry.12455328'), null, '안 간 길 칸은 비움');
  // 깍두기는 저장만, 구글 폼으로 안 간다
  store.set('students/t1', { name: '깍두기', schoolName: '관산중학교', grade: '1', class: '3', number: 30, isTester: true });
  const m = forms.length;
  assert.equal((await call({ action: 'send', form: 'pre', lang: 'ko', idToken: 't', studentDocId: 't1', ...ans })).sent, true);
  assert.equal(forms.length, m, '깍두기는 안 넘김'); assert.equal(store.get('survey_relays/t1_pre').status, 'saved');
  console.log('survey api ok (use·깍두기 포함)');
});
