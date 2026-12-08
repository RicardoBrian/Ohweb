// /api/survey 흐름 시험(네트워크 없이 가짜 fetch): 학생 저장 → 선생님 목록 → 선생님만 넘기기 → 구글 폼 호출 확인.
import assert from 'node:assert/strict';
import { onRequest } from '../../ohinfo/functions/api/survey.js';
import { SURVEYS } from '../../ohinfo/public/kaka/ebs-surveys.js';
const store = new Map(), forms = [];
const unF = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(x => unF({ x }).x) : 'mapValue' in v ? unF(v.mapValue.fields || {}) : null]));
store.set('students/s1', { name: '가나', schoolName: '관산중학교', grade: '1', class: '3', number: 5 });
globalThis.fetch = async (url, o = {}) => {
  url = String(url); const body = o.body && typeof o.body === 'string' && o.headers?.['Content-Type']?.includes('json') ? JSON.parse(o.body) : null;
  const R = (obj, status = 200) => new Response(typeof obj === 'string' ? obj : JSON.stringify(obj), { status });
  if (url.includes('accounts:lookup')) return R({ users: [{ email: body.idToken === 'admin' ? 'qjatjr7575@gmail.com' : 's1@ohinfo.local', emailVerified: true }] });
  if (url.includes('docs.google.com')) { forms.push(new URLSearchParams(o.body)); return R('<div class="freebirdFormviewerViewResponseConfirm">응답이 기록</div>'); }
  if (url.includes(':runQuery')) { const f = body.structuredQuery.where.fieldFilter.value.stringValue; return R([...store].filter(([k, v]) => k.startsWith('survey_relays/') && v.form === f).map(([k, v]) => ({ document: { name: 'x/' + k, fields: toF(v) } }))); }
  const path = url.split('/documents/')[1];
  if (o.method === 'PATCH') { store.set(path, unF(JSON.parse(o.body).fields)); return R({}); }
  return store.has(path) ? R({ fields: toF(store.get(path)) }) : R({}, 404);
};
const toV = v => typeof v === 'string' ? { stringValue: v } : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(toV) } } : { nullValue: null };
const toF = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toV(v)]));
const env = { FIRESTORE_EMULATOR_HOST: 'x', FIREBASE_AUTH_EMULATOR_HOST: 'y', FIREBASE_PROJECT_ID: 'p' };
const call = async b => (await onRequest({ request: new Request('https://kakainfo.com/api/survey', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), env })).json();
const spec = SURVEYS.pre, ans = { rows: spec.rows.map(() => 4), longs: spec.longs.map(() => '좋았어요') };

assert.equal((await call({ action: 'state', form: 'pre', idToken: 's', studentDocId: 's1' })).sent, false);
assert.equal((await call({ action: 'send', form: 'pre', lang: 'ko', idToken: 's', studentDocId: 's1', ...ans })).sent, true);
assert.equal(forms.length, 0, '학생이 내도 구글 폼으로는 안 간다');
assert.equal(store.get('survey_relays/s1_pre').status, 'saved');
assert.equal((await call({ action: 'state', form: 'pre', idToken: 's', studentDocId: 's1' })).sent, true);
assert.ok((await call({ action: 'list', form: 'pre', idToken: 's' })).error, '학생 토큰으로 목록 불가');
assert.equal((await call({ action: 'list', form: 'pre', idToken: 'admin' })).items.length, 1);
const r = await call({ action: 'relay', form: 'pre', idToken: 'admin', ids: ['s1'] });
assert.equal(r.results.s1.ok, true); assert.equal(forms.length, 1);
assert.equal(store.get('survey_relays/s1_pre').status, 'sent');
await call({ action: 'relay', form: 'pre', idToken: 'admin', ids: ['s1'] });
assert.equal(forms.length, 1, '두 번 넘기지 않는다');
console.log('survey api ok');
