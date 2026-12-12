/**
 * Cloudflare Pages Function — /api/teacher-token  (PLATFORM-DESIGN §9.2)
 * 학생이 내 프로젝트로 로그인한 뒤 부른다: 로그인 토큰으로 본인 확인 → 명렬로 담당 교사를 찾아 → 그 교사 Firebase 프로젝트용 커스텀 토큰을 준다.
 * 담당 교사 DB 가 아직 없으면(지금은 모두) { teacher: null } — 학생 화면은 그대로 내 DB 를 쓴다.
 * 요청 { studentDocId, idToken } → { teacher: null } 또는 { teacher: { email, name, firebase: { apiKey, projectId, authDomain, appId }, token } }
 */
import { withCors, json, isSafeId, openDb, teacherFor, mintStudentToken, verifyStudent } from '../../lib/student-api.js';

export async function onRequest({ request, env }) {
  if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }), request);
  if (request.method !== 'POST') return withCors(json({ error: 'POST 만 됩니다.' }), request);
  try {
    const { studentDocId: studentId, idToken } = await request.json();
    if (!isSafeId(studentId) || !idToken) return withCors(json({ error: '요청 정보가 부족합니다.' }), request);
    await verifyStudent(idToken, studentId, env);
    const roster = await openDb(env, 'teacher-token');
    if (!roster) return withCors(json({ error: '수업 화면이 아직 준비되지 않았습니다. 선생님께 알려 주세요.' }), request);
    const student = await roster.get(`students/${studentId}`);
    if (!student) return withCors(json({ error: '학생 정보를 찾을 수 없습니다.' }), request);
    const t = await teacherFor(roster, student);
    if (!t) return withCors(json({ teacher: null }), request);
    return withCors(json({ teacher: { email: t.id, name: t.name || '', firebase: { apiKey: t.apiKey, projectId: t.projectId, authDomain: t.authDomain || `${t.projectId}.firebaseapp.com`, appId: t.appId || '' },
      token: await mintStudentToken(env, t, studentId, student) } }), request);
  } catch (e) { return withCors(json({ error: e.message || '요청에 실패했습니다.' }), request); }
}
