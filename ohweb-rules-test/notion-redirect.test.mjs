// note.kakainfo.com 옮긴 수업 페이지 → kaká 차시, 옮긴 연수·안내 페이지 → 설명글 (ohnotion/functions/[[slug]].js, appSettings/ohnotion_site.kaka) — 노드에서 바로 돈다.
const store = new Map();
globalThis.caches = { default: { match: async k => store.get(String(k.url || k))?.clone(), put: async (k, r) => { store.set(String(k.url || k), r); } } };
let site = { fields: {
  closedSlugs: { arrayValue: { values: [{ stringValue: '닫힘' }] } },
  kaka: { mapValue: { fields: { 앱마지막수행: { stringValue: 'nt-41605bf8c76d81d1a4c0c5927b1f6c31' }, 닫힘: { stringValue: 'nt-x' }, 이상함: { stringValue: 'a/b"c' }, 봉사입력: { stringValue: 'note' } } } },
} };
globalThis.fetch = async url => {
  if (String(url).includes('/appSettings/ohnotion_site')) return new Response(JSON.stringify(site), { status: 200 });
  return new Response('{}', { status: 404 }); // 노션 페이지 문서: 없음 → "페이지를 찾을 수 없어요"
};
const { onRequest } = await import('../ohnotion/functions/[[slug]].js');
let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };
const go = (path, method = 'GET') => onRequest({ request: new Request('https://note.kakainfo.com' + path, { method }), env: {}, next: () => new Response('next'), waitUntil: () => {} });

let r = await go('/' + encodeURIComponent('앱마지막수행'));
ok('옮긴 페이지 → kaká 차시로 302', r.status === 302 && r.headers.get('location') === 'https://kakainfo.com/k/#lesson=nt-41605bf8c76d81d1a4c0c5927b1f6c31', r.status + ' ' + r.headers.get('location'));
r = await go('/' + encodeURIComponent('앱마지막수행') + '/41605bf8c76d81d1a4c0c5927b1f6c31');
ok('하위 페이지는 노션 그대로(돌리지 않음)', r.status !== 302);
r = await go('/' + encodeURIComponent('앱마지막수행') + '?notion');
ok('?notion 이면 노션 그대로', r.status !== 302);
r = await go('/' + encodeURIComponent('닫힘'));
ok('노션에서 닫아 둔 페이지는 닫힘 화면이 먼저', r.status !== 302);
r = await go('/' + encodeURIComponent('이상함'));
ok('차시 ID가 이상한 값이면 돌리지 않음', r.status !== 302);
r = await go('/' + encodeURIComponent('봉사입력'));
ok('설명글로 옮긴 페이지 → kakainfo.com/n/같은 주소', r.status === 302 && r.headers.get('location') === 'https://kakainfo.com/n/' + encodeURIComponent('봉사입력'), r.status + ' ' + r.headers.get('location'));
r = await go('/htmakeai');
ok('목록에 없는 페이지(연수 자료)는 그대로', r.status !== 302);
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);
