// Firebase 로그인 처리 화면(/__/auth/handler 등)을 admin.kakainfo.com 같은 주소로 비춘다.
// 아이폰 홈 화면 웹앱에서는 팝업이 안 되고, 다른 주소(firebaseapp.com)의 저장소도 막혀서 같은 주소로 리디렉트 로그인해야 한다(firebase-config.js).
const ORIGIN = 'https://ohweb-93062.firebaseapp.com';
export async function onRequest({ request }) {
  const u = new URL(request.url);
  const r = await fetch(ORIGIN + u.pathname + u.search, { method: request.method, headers: request.headers, body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body, redirect: 'manual' });
  const h = new Headers(r.headers); h.delete('content-security-policy-report-only');
  return new Response(r.body, { status: r.status, headers: h });
}
