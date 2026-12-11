/**
 * Cloudflare Pages Function — /api/consent  (EBS 시범수업 연구 참여 동의서: 학생·보호자 전자서명)
 *
 * 기록: consents/{학생ID} — { studentId, schoolName, grade, class, number, sName, sSig, sAt, gName, gRel, gSig, gAt, gToken, declined, lang }
 *   sSig·gSig 는 서명 그림(PNG data URL). 서류(PDF)는 선생님 화면이 원본 양식(public/kaka/consent-doc.js)에 얹어 만든다.
 * 학생(본인 확인):  state / sign { who:'student'|'guardian', name?, rel?, sig } — 보호자가 옆에 있으면 같은 화면에서 / decline / link — 보호자 서명 링크(토큰)
 * 보호자(로그인 없음, 링크 토큰):  g-state { token } / g-sign { token, name, rel, sig }
 * 선생님(관리자 토큰):  list — 전부(서명 그림 포함)
 */
import { withCors, json, isSafeId, openDb, verifyStudent } from '../../lib/student-api.js';
import { RELS } from '../../public/kaka/consent-doc.js';

const WEB_API_KEY = 'AIzaSyB1SuaWwJgUY6SrCnmN8dmhG2cnVnGcl2s', ADMIN_EMAIL = 'qjatjr7575@gmail.com'; // survey.js 와 같다
async function verifyAdmin(idToken) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${WEB_API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }) });
  const u = (await r.json().catch(() => ({}))).users?.[0];
  if (!r.ok || !u) throw new Error('로그인이 만료됐어요. 다시 로그인해 주세요.');
  if (u.email !== ADMIN_EMAIL || u.emailVerified !== true) throw new Error('선생님 계정만 쓸 수 있어요.');
}
const okSig = s => typeof s === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(s) && s.length > 300 && s.length < 250000;
const cleanName = s => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 30);
const token = () => [...crypto.getRandomValues(new Uint8Array(18))].map(b => b.toString(16).padStart(2, '0')).join('');
// 학생에게 돌려줄 것(보호자 토큰은 학생 본인에게만)
const view = (r, withToken) => r ? { sName: r.sName || '', sSig: r.sSig || '', sAt: r.sAt || '', gName: r.gName || '', gRel: r.gRel || '', gSig: r.gSig || '', gAt: r.gAt || '', declined: !!r.declined, ...(withToken ? { gToken: r.gToken || '' } : {}) } : null;
const signGuardian = (rec, b) => {
  const name = cleanName(b.name), rel = RELS.includes(b.rel) ? b.rel : '';
  if (!name || !rel || !okSig(b.sig)) return '보호자 이름·관계·서명을 모두 채워 주세요.';
  if (!/^[가-힣ㄱ-ㅎㅏ-ㅣ\s]+$/.test(name)) return '보호자 이름은 한글로 적어 주세요.';
  Object.assign(rec, { gName: name, gRel: rel, gSig: b.sig, gAt: new Date().toISOString(), declined: false });
  return '';
};

async function handle(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (request.method !== 'POST') return json({ error: 'Method Not Allowed' }, 405);
  let b; try { b = await request.json(); } catch { return json({ error: 'invalid JSON body' }, 400); }
  const { action, idToken, studentDocId } = b || {};
  const db = await openDb(env, 'consent');
  if (!db) return json({ error: '서버가 아직 준비되지 않았습니다. 선생님께 알려 주세요.' });

  // ── 선생님 ──
  if (action === 'list') {
    try { await verifyAdmin(idToken); } catch (e) { return json({ error: e.message, relogin: true }, 403); }
    const all = await db.queryEq('consents', { form: 'ebs' });
    return json({ items: all.map(r => ({ id: r.studentId, schoolName: r.schoolName || '', grade: r.grade, class: r.class, number: r.number, lang: r.lang || 'ko', ...view(r) })) });
  }

  // ── 보호자(링크) ──
  if (action === 'g-state' || action === 'g-sign') {
    if (typeof b.token !== 'string' || !/^[0-9a-f]{36}$/.test(b.token)) return json({ error: '링크가 올바르지 않습니다.' }, 400);
    const rec = (await db.queryEq('consents', { gToken: b.token }))[0];
    if (!rec) return json({ error: '링크가 올바르지 않거나 만료됐습니다.' }, 404);
    const who = { schoolName: rec.schoolName, grade: rec.grade, class: rec.class, number: rec.number, sName: rec.sName, lang: rec.lang };
    if (action === 'g-state') return json({ who, ...view(rec) });
    const err = signGuardian(rec, b); if (err) return json({ error: err });
    await db.set(`consents/${rec.studentId}`, rec);
    return json({ ok: true, ...view(rec) });
  }

  // ── 학생 ──
  if (!idToken || !isSafeId(studentDocId)) return json({ error: '요청 정보가 부족합니다.' }, 400);
  try { await verifyStudent(idToken, studentDocId, env); } catch (e) { return json({ error: e.message, relogin: true }, 403); }
  const student = await db.get(`students/${studentDocId}`);
  if (!student) return json({ error: '학생 정보를 찾을 수 없습니다.' }, 404);
  const path = `consents/${studentDocId}`;
  const rec = (await db.get(path)) || { form: 'ebs', studentId: studentDocId };
  Object.assign(rec, { schoolName: student.schoolName || '', grade: String(student.grade ?? ''), class: String(student.class ?? ''), number: Number(student.number) || 0, lang: ['zh', 'ru', 'en'].includes(b.lang) ? b.lang : 'ko' });
  if (!rec.sName) rec.sName = student.name || '';
  if (action === 'state') return json({ ...view(rec, true), sName: rec.sName });
  if (action === 'sign') {
    if (b.who === 'guardian') { const err = signGuardian(rec, b); if (err) return json({ error: err }); }
    else {
      if (!okSig(b.sig)) return json({ error: '서명을 해 주세요.' });
      Object.assign(rec, { sName: student.name || rec.sName, sSig: b.sig, sAt: new Date().toISOString(), declined: false });
    }
  } else if (action === 'decline') {
    Object.assign(rec, { declined: true, sSig: '', sAt: '', gSig: '', gAt: '', gName: '', gRel: '' });
  } else if (action === 'link') {
    if (!rec.gToken) rec.gToken = token();
  } else return json({ error: '알 수 없는 요청입니다.' }, 400);
  try { await db.set(path, rec); } catch (e) { console.error('consent save:', e); return json({ error: '저장하지 못했습니다. 다시 눌러 주세요.' }); }
  return json({ ok: true, ...view(rec, true) });
}
export async function onRequest({ request, env }) {
  try { return withCors(await handle(request, env), request); }
  catch (e) { console.error('consent uncaught:', e); return withCors(json({ error: '서버 오류가 발생했습니다.' }, 200), request); }
}
