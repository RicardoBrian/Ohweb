/**
 * Cloudflare Pages Function — /api/survey  (EBS 시범수업 사전·사후 설문 → 구글 폼으로 넘기기)
 *
 * 학생이 kaká(k/survey.html)에서 자기 언어로 쓴 답은 먼저 kaká 에만 저장한다(status 'saved'). 구글 폼으로는 선생님이 버튼을 눌러야 넘어간다.
 * 학생이 내면 바로 넘긴다(깍두기 빼고). 실패·옛 기록은 선생님이 다시 넘긴다.
 * 넘길 때: 서술형만 한국어로 번역(Claude Haiku, Secret ANTHROPIC_API_KEY) → 선생님 구글 폼 공개 응답 주소로 대신 응답(lib/formrelay.js).
 * 문항·entry 번호는 public/kaka/ebs-surveys.js. 기록: survey_relays/{학생ID_폼} — 원문·번역·상태(saved|sent|failed). 한 번 넘긴(sent) 것은 다시 안 넘긴다.
 * 학생(본인 확인):  state — 이미 냈는지 / send — { form, lang, rows:[1~5 ×30], longs:[글 ×4] } 저장만
 * 선생님(관리자 토큰, 학생 ID 없음):  list — { form } 낸 학생 목록 / relay — { form, ids:[학생ID…] } 골라서 구글 폼으로 넘기기
 */
import { withCors, json, isSafeId, openDb, verifyStudent } from '../../lib/student-api.js';
import { buildBody, submitToGoogle, translateToKo } from '../../lib/formrelay.js';
import { SURVEYS as SV, SCALE } from '../../public/kaka/ebs-surveys.js';
import { USE, usePath } from '../../public/kaka/ebs-usability.js';
const SURVEYS = { ...SV, use: USE }; // use = 사용성 설문(갈래 있음, 아래 useRec·useBody)

// 사용성 설문: 학생이 보낸 답을 폼 길(usePath)대로 정리한다. 빠진 게 있으면 null.
function useRec(b) {
  const u = b.u || {}, bool = v => (v === true || v === false ? v : null);
  const path = usePath({ any: bool(u.any), block: bool(u.block), text: bool(u.text), nocode: bool(u.nocode) });
  if (path.open) return null;
  const sus = Array.isArray(b.sus) ? b.sus.map(Number) : [];
  if (sus.length !== 10 || sus.some(v => !(v >= 1 && v <= 5))) return null;
  const cmp = {};
  for (const [k] of path.cmps) { const a = (b.cmp?.[k] || []).map(Number); if (a.length !== 5 || a.some(v => !(v >= 1 && v <= 5))) return null; cmp[k] = a; }
  const longs = path.B.map(([n]) => String(b.longs?.[n] || '').trim().slice(0, 2000));
  if (longs.some(t => !t)) return null;
  const used = { any: path.choices[0][1] === USE.yes };
  for (const k of ['block', 'text', 'nocode']) if (k in u && path.asks.includes(k)) used[k] = !!u[k];
  return { u: used, sus, cmp, longs, rows: [...sus, ...Object.values(cmp).flat()] };
}
// 사용성 설문을 구글 폼 칸으로(쪽 기록 pageHistory 까지 폼이 실제로 가는 길대로)
function useBody(rec, longsKo) {
  const path = usePath(rec.u), p = buildBody({ info: USE.info, subject: USE.subject, rows: [], longs: [] }, rec, {}, SCALE.ko);
  USE.sus.forEach((q, i) => p.set(`entry.${q.entry}`, SCALE.ko[rec.sus[i] - 1]));
  for (const [e, v] of path.choices) p.set(`entry.${e}`, v);
  for (const [k, entries] of path.cmps) entries.forEach((e, i) => p.set(`entry.${e}`, SCALE.ko[rec.cmp[k][i] - 1]));
  path.B.forEach(([, e], i) => p.set(`entry.${e}`, longsKo[i] || ''));
  p.set('pageHistory', path.pages.join(','));
  return p;
}

const WEB_API_KEY = 'AIzaSyB1SuaWwJgUY6SrCnmN8dmhG2cnVnGcl2s', ADMIN_EMAIL = 'qjatjr7575@gmail.com'; // translate-ai.js 와 같다
async function verifyAdmin(idToken) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${WEB_API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }) });
  const u = (await r.json().catch(() => ({}))).users?.[0];
  if (!r.ok || !u) throw new Error('로그인이 만료됐어요. 다시 로그인해 주세요.');
  if (u.email !== ADMIN_EMAIL || u.emailVerified !== true) throw new Error('선생님 계정만 쓸 수 있어요.');
}

// 저장된 답 한 건을 구글 폼으로 넘긴다(서술형은 한국어로 번역). 결과를 기록에 남기고 { ok, error } 로 돌려준다.
async function relayOne(db, env, spec, path, rec) {
  let longsKo = rec.longs;
  try {
    if (rec.lang !== 'ko') {
      if (!env.ANTHROPIC_API_KEY) throw new Error('번역 키가 없습니다.');
      longsKo = await translateToKo(env.ANTHROPIC_API_KEY, rec.longs, rec.lang);
      if (longsKo.some((t, i) => !t && rec.longs[i])) throw new Error('번역이 비어 있습니다.');
    }
    const r = await submitToGoogle(spec, rec.form === 'use' ? useBody(rec, longsKo) : buildBody(spec, rec, { rows: rec.rows, longs: longsKo }, SCALE.ko));
    if (!r.ok) throw new Error(`구글 폼이 받지 않았습니다(${r.status} ${r.hint})`);
    await db.set(path, { ...rec, longsKo, status: 'sent', sentAt: new Date().toISOString(), error: '' });
    return { ok: true };
  } catch (e) {
    console.error('survey relay:', path, e);
    const error = String(e.message || e).slice(0, 300);
    await db.set(path, { ...rec, longsKo, status: 'failed', error }).catch(() => {}); // 번역은 실패해도 남긴다
    return { ok: false, error };
  }
}

async function handleTeacher(b, env) {
  const { action, idToken, form } = b;
  try { await verifyAdmin(idToken); } catch (e) { return json({ error: e.message, relogin: true }, 403); }
  const db = await openDb(env, 'survey');
  if (!db) return json({ error: '설문 서버가 아직 준비되지 않았습니다.' });
  const spec = SURVEYS[form];
  if (action === 'list') {
    const all = await db.queryEq('survey_relays', { form });
    return json({ items: all.map(x => ({ id: x.studentId, name: x.name || '', schoolName: x.schoolName || '', grade: x.grade, class: x.class, number: x.number, lang: x.lang, status: x.status, at: x.at || '', sentAt: x.sentAt || '', error: x.error || '', rows: x.rows || [], longs: x.longs || [], longsKo: x.longsKo || [] })) });
  }
  if (action === 'relay') {
    const ids = (Array.isArray(b.ids) ? b.ids : []).filter(isSafeId).slice(0, 5); // 한 번에 5명(번역 시간)
    const results = {};
    for (const id of ids) {
      const path = `survey_relays/${id}_${form}`, rec = await db.get(path);
      if (!rec) { results[id] = { ok: false, error: '낸 답이 없습니다.' }; continue; }
      if (rec.status === 'sent') { results[id] = { ok: true, already: true }; continue; }
      results[id] = await relayOne(db, env, spec, path, rec);
    }
    return json({ results });
  }
  return json({ error: '알 수 없는 요청입니다.' }, 400);
}

async function handle(request, env, waitUntil) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (request.method !== 'POST') return json({ error: 'Method Not Allowed' }, 405);
  let b; try { b = await request.json(); } catch { return json({ error: 'invalid JSON body' }, 400); }
  const { action, idToken, studentDocId, form, lang } = b || {};
  if (['list', 'relay'].includes(action) && idToken && SURVEYS[form]) return handleTeacher(b, env);
  if (!idToken || !isSafeId(studentDocId) || !SURVEYS[form]) return json({ error: '요청 정보가 부족합니다.' }, 400);
  try { await verifyStudent(idToken, studentDocId, env); } catch (e) { return json({ error: e.message, relogin: true }, 403); }
  const db = await openDb(env, 'survey');
  if (!db) return json({ error: '설문 서버가 아직 준비되지 않았습니다. 선생님께 알려 주세요.' });
  const student = await db.get(`students/${studentDocId}`);
  if (!student) return json({ error: '학생 정보를 찾을 수 없습니다.' }, 404);
  const path = `survey_relays/${studentDocId}_${form}`, old = await db.get(path);
  if (action === 'state') return json({ sent: !!old, at: old?.at || '' });
  if (action !== 'send') return json({ error: '알 수 없는 요청입니다.' }, 400);
  if (old) return json({ sent: true, already: true, at: old.at }); // 한 번 냈으면 끝(고치기는 선생님이)

  const spec = SURVEYS[form];
  const ur = form === 'use' ? useRec(b) : null;
  if (form === 'use' && !ur) return json({ error: '빠진 문항이 있습니다.' });
  const rows = ur ? ur.rows : Array.isArray(b.rows) ? b.rows.map(Number) : [], longs = ur ? ur.longs : Array.isArray(b.longs) ? b.longs.map(x => String(x || '').trim().slice(0, 2000)) : [];
  if (!ur && (rows.length !== spec.rows.length || rows.some(v => !(v >= 1 && v <= 5)) || longs.length !== spec.longs.length || longs.some(t => !t))) return json({ error: '빠진 문항이 있습니다.' });
  const from = ['zh', 'ru', 'en'].includes(lang) ? lang : 'ko';
  const at = new Date().toISOString(), rec = { form, studentId: studentDocId, name: student.name || '', schoolName: student.schoolName || '', grade: String(student.grade ?? ''), class: String(student.class ?? ''), number: Number(student.number) || 0, lang: from, rows, longs, at, ...(ur ? { u: ur.u, sus: ur.sus, cmp: ur.cmp } : {}) };
  try {
    await db.set(path, { ...rec, status: 'saved' });
    // 낸 즉시 구글 폼으로(2026-12-11 선생님 지시). 깍두기(isTester)는 넘기지 않는다. 실패하면 failed 로 남고 선생님 화면에서 다시 넘긴다.
    if (!student.isTester) { const job = relayOne(db, env, spec, path, { ...rec, status: 'saved' }); if (waitUntil) waitUntil(job); else await job; }
    return json({ sent: true });
  } catch (e) {
    console.error('survey save:', form, e);
    return json({ error: '저장하지 못했습니다. 다시 눌러 주세요.' });
  }
}
export async function onRequest({ request, env, waitUntil }) {
  try { return withCors(await handle(request, env, waitUntil), request); }
  catch (e) { console.error('survey uncaught:', e); return withCors(json({ error: '설문 서버 오류가 발생했습니다.' }, 200), request); }
}
