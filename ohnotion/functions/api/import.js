/**
 * Cloudflare Pages Function — POST /api/import   (kaká 차시 편집기의 [노션에서 가져오기])
 *
 * body: { idToken, page: 노션 주소|ID, partial? }
 *  → { title, blocks: [{type, data}], skipped: {노션 블록 종류: 개수} }
 *  → 페이지가 커서 한 번에 못 읽으면 { incomplete: true, partial, done } — 받은 partial을 그대로 다시 보낸다.
 *
 * 관리자(선생님)만: Firebase ID 토큰을 Identity Toolkit으로 확인한다(rules의 isAdmin과 같은 이메일).
 * 노션 통합(NOTION_TOKEN)을 연결한 페이지만 읽을 수 있다 — note.kakainfo.com에 등록한 페이지와 그 하위 페이지.
 */
import { makeClient, extractPageId, explainError, loadTree, pageTitle, langOfTitle, CALL_BUDGET } from '../../lib/notion.js';
import { toKaka } from '../../lib/to-kaka.js';

const WEB_API_KEY = 'AIzaSyB1SuaWwJgUY6SrCnmN8dmhG2cnVnGcl2s'; // 공개 웹 키(firebase-config.js와 같음). 토큰 확인에만 쓴다.
const ADMIN_EMAIL = 'qjatjr7575@gmail.com';
const ORIGINS = ['https://admin.kakainfo.com', 'https://note.kakainfo.com'];

function cors(request) {
  const o = request.headers.get('Origin') || '';
  const ok = ORIGINS.includes(o) || /^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(o) || /^http:\/\/localhost(:\d+)?$/.test(o);
  return { 'Access-Control-Allow-Origin': ok ? o : ORIGINS[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
}
// 실패도 200 + {error}: 5xx면 Cloudflare가 본문을 자기 오류 화면으로 바꾼다.
const reply = (request, body) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(request) } });

export const onRequestOptions = ({ request }) => new Response(null, { status: 204, headers: cors(request) });

async function isAdmin(idToken) {
  if (!idToken) return false;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${WEB_API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }),
  });
  const u = (await r.json().catch(() => ({}))).users?.[0];
  return !!u && u.email === ADMIN_EMAIL && u.emailVerified === true;
}

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return reply(request, { error: '잘못된 요청입니다.' }); }
  if (!(await isAdmin(body.idToken))) return reply(request, { error: '선생님 계정으로 로그인해야 합니다.' });
  const pageId = extractPageId(body.page);
  if (!pageId) return reply(request, { error: '노션 페이지 주소를 알아보지 못했습니다.' });
  if (!env.NOTION_TOKEN) return reply(request, { error: '노션 연결 설정(NOTION_TOKEN)이 없습니다.' });

  const partial = body.partial && typeof body.partial === 'object' ? body.partial : { kids: {}, rows: {}, targets: {}, meta: {} };
  for (const k of ['kids', 'rows', 'targets', 'meta']) partial[k] ||= {};
  // 토큰 확인에 1번 썼으니 노션 호출은 렌더와 같은 한도보다 넉넉하게(무료 플랜 요청당 외부 호출 50번).
  const client = makeClient(env.NOTION_TOKEN, { budget: CALL_BUDGET + 20 });
  try {
    if (!partial.page) partial.page = await client.page(pageId);
    const tree = await loadTree(client, pageId, partial);
    if (!tree.complete) return reply(request, { incomplete: true, partial, done: Object.keys(partial.kids).length });
    const { blocks, skipped } = toKaka(tree.blocks);
    const t = pageTitle(partial.page);
    return reply(request, { title: langOfTitle(t)?.title || t || '제목 없음', blocks, skipped });
  } catch (e) {
    if (e?.name === 'BudgetExhausted') return reply(request, { incomplete: true, partial, done: Object.keys(partial.kids).length });
    return reply(request, { error: explainError(e) });
  }
}
