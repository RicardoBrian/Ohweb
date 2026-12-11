// /api/consent 흐름 시험(가짜 fetch): 학생 서명 → 같은 화면 보호자 서명 → 보호자 링크 서명 → 선생님 목록·거절.
import assert from 'node:assert/strict';
import { onRequest } from '../../ohinfo/functions/api/consent.js';
const store = new Map();
const unF = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(x => unF({ x }).x) : 'mapValue' in v ? unF(v.mapValue.fields || {}) : null]));
const toV = v => typeof v === 'string' ? { stringValue: v } : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(toV) } } : { nullValue: null };
const toF = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toV(v)]));
const toVb = v => typeof v === 'boolean' ? { booleanValue: v } : toV(v);
store.set('students/s1', { name: '가나', schoolName: '관산중학교', grade: '1', class: '3', number: 5 });
globalThis.fetch = async (url, o = {}) => {
  url = String(url); const body = o.body && typeof o.body === 'string' ? JSON.parse(o.body) : null;
  const R = (obj, status = 200) => new Response(JSON.stringify(obj), { status });
  if (url.includes('accounts:lookup')) return R({ users: [{ email: body.idToken === 'admin' ? 'qjatjr7575@gmail.com' : 's1@ohinfo.local', emailVerified: true }] });
  if (url.includes(':runQuery')) { const w = body.structuredQuery.where.fieldFilter, k = w.field.fieldPath, v = w.value.stringValue; return R([...store].filter(([p, d]) => p.startsWith('consents/') && d[k] === v).map(([p, d]) => ({ document: { name: 'x/documents/' + p, fields: Object.fromEntries(Object.entries(d).map(([a, b]) => [a, toVb(b)])) } }))); }
  const path = url.split('/documents/')[1].split('?')[0];
  if (o.method === 'PATCH') { store.set(path, unF(JSON.parse(o.body).fields)); return R({}); }
  return store.has(path) ? R({ fields: Object.fromEntries(Object.entries(store.get(path)).map(([a, b]) => [a, toVb(b)])) }) : R({}, 404);
};
const env = { FIRESTORE_EMULATOR_HOST: 'x', FIREBASE_AUTH_EMULATOR_HOST: 'y', FIREBASE_PROJECT_ID: 'p' };
const call = async b => (await onRequest({ request: new Request('https://kakainfo.com/api/consent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), env })).json();
const S = { idToken: 's', studentDocId: 's1' }, sig = 'data:image/png;base64,' + 'A'.repeat(400);
let r = await call({ action: 'state', ...S }); assert.equal(r.sName, '가나'); assert.equal(r.sSig, '');
assert.ok((await call({ action: 'sign', who: 'student', sig: 'x', ...S })).error, '서명 그림 없이 안 됨');
r = await call({ action: 'sign', who: 'student', sig, ...S }); assert.ok(r.ok && r.sAt);
assert.ok((await call({ action: 'sign', who: 'guardian', name: '', rel: '모', sig, ...S })).error, '보호자 이름 필요');
r = await call({ action: 'sign', who: 'guardian', name: '가엄마', rel: '모', sig, ...S }); assert.ok(r.ok && r.gAt && r.gRel === '모');
r = await call({ action: 'link', ...S }); assert.match(r.gToken, /^[0-9a-f]{36}$/);
const tok = r.gToken;
r = await call({ action: 'g-state', token: tok }); assert.equal(r.who.sName, '가나'); assert.equal(r.gToken, undefined, '보호자에게 토큰 안 돌려줌');
assert.ok((await call({ action: 'g-sign', token: tok, name: 'Юлия', rel: '모', sig })).error, '보호자 이름은 한글만');
r = await call({ action: 'g-sign', token: tok, name: '가아빠', rel: '부', sig }); assert.ok(r.ok); assert.equal(store.get('consents/s1').gName, '가아빠');
assert.ok((await call({ action: 'g-state', token: 'f'.repeat(36) })).error, '없는 링크');
assert.ok((await call({ action: 'list', idToken: 's' })).error, '학생은 목록 불가');
r = await call({ action: 'list', idToken: 'admin' }); assert.equal(r.items.length, 1); assert.ok(r.items[0].sSig && r.items[0].gSig);
r = await call({ action: 'decline', ...S }); assert.ok(r.declined && !r.sSig && !r.gSig);
console.log('consent api ok');
