/**
 * Cloudflare Pages Function — /api/survey  (EBS 시범수업 사전·사후 설문 → 구글 폼으로 넘기기)
 *
 * 학생이 kaká(k/survey.html)에서 자기 언어로 쓴 답을 받아 → 서술형만 한국어로 번역(Claude Haiku, Secret ANTHROPIC_API_KEY)
 * → 선생님 구글 폼 공개 응답 주소로 대신 응답한다(lib/formrelay.js). 문항·entry 번호는 public/kaka/ebs-surveys.js.
 * 기록: survey_relays/{학생ID_폼} — 낸 답 원문·번역·결과(sent|failed). 이미 보냈으면 다시 안 보낸다(성적 처리처럼 한 번만).
 *   state — 이 학생이 이미 냈는지
 *   send  — { form:'pre'|'post', lang, rows:[1~5 ×30], longs:[글 ×4] }
 */
import { withCors, json, isSafeId, openDb, verifyStudent } from '../../lib/student-api.js';
import { buildBody, submitToGoogle, translateToKo } from '../../lib/formrelay.js';
import { SURVEYS, SCALE } from '../../public/kaka/ebs-surveys.js';

async function handle(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (request.method !== 'POST') return json({ error: 'Method Not Allowed' }, 405);
  let b; try { b = await request.json(); } catch { return json({ error: 'invalid JSON body' }, 400); }
  const { action, idToken, studentDocId, form, lang } = b || {};
  if (!idToken || !isSafeId(studentDocId) || !SURVEYS[form]) return json({ error: '요청 정보가 부족합니다.' }, 400);
  try { await verifyStudent(idToken, studentDocId, env); } catch (e) { return json({ error: e.message, relogin: true }, 403); }
  const db = await openDb(env, 'survey');
  if (!db) return json({ error: '설문 서버가 아직 준비되지 않았습니다. 선생님께 알려 주세요.' });
  const student = await db.get(`students/${studentDocId}`);
  if (!student) return json({ error: '학생 정보를 찾을 수 없습니다.' }, 404);
  const path = `survey_relays/${studentDocId}_${form}`, old = await db.get(path);
  if (action === 'state') return json({ sent: old?.status === 'sent', at: old?.at || '' });
  if (action !== 'send') return json({ error: '알 수 없는 요청입니다.' }, 400);
  if (old?.status === 'sent') return json({ sent: true, already: true, at: old.at });

  const spec = SURVEYS[form];
  const rows = Array.isArray(b.rows) ? b.rows.map(Number) : [], longs = Array.isArray(b.longs) ? b.longs.map(x => String(x || '').trim().slice(0, 2000)) : [];
  if (rows.length !== spec.rows.length || rows.some(v => !(v >= 1 && v <= 5)) || longs.length !== spec.longs.length || longs.some(t => !t)) return json({ error: '빠진 문항이 있습니다.' });
  const from = ['zh', 'ru', 'en'].includes(lang) ? lang : 'ko';
  const at = new Date().toISOString(), rec = { form, studentId: studentDocId, name: student.name || '', schoolName: student.schoolName || '', grade: String(student.grade ?? ''), class: String(student.class ?? ''), number: Number(student.number) || 0, lang: from, rows, longs, at };
  try {
    let longsKo = longs;
    if (from !== 'ko') {
      if (!env.ANTHROPIC_API_KEY) throw new Error('번역 키가 없습니다.');
      longsKo = await translateToKo(env.ANTHROPIC_API_KEY, longs, from);
      if (longsKo.some((t, i) => !t && longs[i])) throw new Error('번역이 비어 있습니다.');
    }
    rec.longsKo = longsKo;
    const r = await submitToGoogle(spec, buildBody(spec, student, { rows, longs: longsKo }, SCALE.ko));
    if (!r.ok) throw new Error(`구글 폼이 받지 않았습니다(${r.status} ${r.hint})`);
    await db.set(path, { ...rec, status: 'sent' });
    return json({ sent: true });
  } catch (e) {
    console.error('survey:', form, e);
    await db.set(path, { ...rec, status: 'failed', error: String(e.message || e).slice(0, 300) }).catch(() => {});
    return json({ error: '보내지 못했습니다. 다시 눌러 주세요.', detail: String(e.message || e).slice(0, 200) });
  }
}
export async function onRequest({ request, env }) {
  try { return withCors(await handle(request, env), request); }
  catch (e) { console.error('survey uncaught:', e); return withCors(json({ error: '설문 서버 오류가 발생했습니다.' }, 200), request); }
}
