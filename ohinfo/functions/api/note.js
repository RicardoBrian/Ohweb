/**
 * Cloudflare Pages Function — /api/note  (설명글 공개 화면 kakainfo.com/n/{주소})
 *
 * 설명글(연수·공지·안내)은 차시와 같은 docs 컬렉션에 kind: 'note' 로 있다(PLATFORM-DESIGN §3.1, §8.20).
 * docs 는 선생님만 읽게 잠겨 있으므로 여기서 서비스 계정으로 읽어 필요한 것만 보낸다.
 *   - 로그인 없이 누구나(링크). status 가 'public' 인 것만. 초안은 "없는 글"과 같게 답한다.
 *   - 비밀번호(locked): note_secrets/{문서ID}.password 와 맞을 때만 본문을 보낸다.
 *   - 발표자 메모·도구 블록은 보내지 않는다(설명글에는 도구를 넣지 않는다).
 * body: { slug, password? } → { note: {title, i18n, category, blocks, tr, updatedAt} } | { locked, wrong? } | { error }
 */
import { withCors, json, openDb } from '../../lib/student-api.js';

const NOT_FOUND = { error: 'notfound' };
const HIDE = new Set(['note', 'tool']);

async function handle(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (request.method !== 'POST') return json({ error: 'Method Not Allowed' }, 405);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'invalid JSON body' }, 400); }
  const slug = String(body?.slug || '').trim().normalize('NFC');
  if (!slug || slug.length > 100) return json(NOT_FOUND);
  const db = await openDb(env, 'note');
  if (!db) return json({ error: '사이트가 아직 준비되지 않았습니다.' });
  // 주소로 찾고, 없으면 옛 노션 주소로(note.kakainfo.com/{주소} 가 여기로 넘어온다 — 설명글 주소를 바꿨어도 산다)
  const pick = list => list.find(d => d.kind === 'note' && d.status === 'public');
  const note = pick(await db.queryEq('docs', { slug })) || pick(await db.queryEq('docs', { notionSlug: slug }));
  if (!note) return json(NOT_FOUND);
  if (note.locked) {
    const secret = await db.get(`note_secrets/${note.id}`);
    const given = String(body.password || '');
    if (!secret?.password || given !== secret.password) return json({ locked: true, wrong: !!given });
  }
  const blocks = (note.blocks || []).filter(b => !HIDE.has(b?.type));
  const keep = new Set(blocks.map(b => b.id));
  const tr = Object.fromEntries(Object.entries(note.tr || {}).map(([lang, m]) => [lang, Object.fromEntries(Object.entries(m || {}).filter(([id]) => keep.has(id)))]));
  return json({ note: { title: note.title || '', i18n: note.i18n || {}, category: note.category || '', blocks, tr, updatedAt: note.updatedAt || '' } });
}

export async function onRequest({ request, env }) {
  try { return withCors(await handle(request, env), request); }
  catch (e) { console.error('note:', e); return withCors(json({ error: '서버 오류가 발생했습니다.' }), request); }
}
