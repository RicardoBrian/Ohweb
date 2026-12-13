// 시험 문항별 채점의 판정·저장·공개(DOM·전역 없음). admin.html 문항별 채점(admin-grade.js)과 과목 화면 채점(k/exam-grade.js)이 같이 쓴다 —
// 점수는 exam_results 에 "임시"로 저장(teacherGradedAt)하고, 반마다 [공개]하면 채점이 다 끝난 학생만 총점을 계산해 needsManual 을 푼다(학생에게 보임).
import { doc, getDoc, setDoc, updateDoc, deleteField, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { examNeedsKo } from './grade-core.js?v=1';
import { syncExamToScore } from '../exam-score-sync.js?v=20261127a';

// 자동 판정(맞음/틀림/테스트케이스)으로 이미 정해진 feedback 인가
export const qgAuto = fb => typeof fb === 'string' && (fb === 'correct' || fb.startsWith('wrong:') || fb.startsWith('cases:'));
// 선생님이 점수를 매겨야 하는 결과인가(객관식은 공개할 때 자동으로 채운다)
export const qgNeeds = r => r.type !== 'mc' && r.feedback === 'manual';
// progs: 제출한 학생 진행 기록들, 각각 _studentId 를 가진다
export const progOf = (progs, r) => progs.find(p => p.asId === r.asId && p._studentId === r.studentId);
export const isDone = (r, progs) => !!r.teacherGradedAt || !qgNeeds(r) || progOf(progs, r)?.needsManual === false;
export const classKey = p => `${p.grade || '-'}학년 ${p.class || '-'}반`;
export const byClassNum = (a, b) => String(a.grade).localeCompare(String(b.grade)) || String(a.class).localeCompare(String(b.class), 'ko', { numeric: true }) || (parseInt(a.num) || 0) - (parseInt(b.num) || 0);
export const withStudentId = p => ({ ...p, _studentId: p.studentId || p.id.split('_').slice(1).join('_') });

// 점수(·사유) 저장. 이미 공개한 학생이면 총점과 시험 점수 확인도 맞춘다. 저장했으면 true. notify(메시지, 'info'|'error')
export async function saveScoreDoc(db, { r, data, progs, results, examId, notify = () => {} }) {
  try {
    await updateDoc(doc(db, 'exam_results', r.docId), { ...data, teacherGradedAt: serverTimestamp() });
    Object.assign(r, data, { teacherGradedAt: new Date() });
    const p = progOf(progs, r);
    if (p?.needsManual === false) {
      const rs = results.filter(x => x.asId === p.asId && x.studentId === p._studentId);
      const total = rs.reduce((n, x) => n + (Number(x.score) || 0), 0);
      await updateDoc(doc(db, 'exam_progress', p.id), { totalScore: total });
      p.totalScore = total;
      syncExamToScore(db, { examId, studentIds: [p._studentId] })
        .then(sr => { if (sr.skipped.length) notify('점수 확인에서 직접 고친 학생이라 거기 점수는 그대로 둡니다', 'info'); })
        .catch(e => notify('점수 확인 반영 오류: ' + e.message, 'error'));
    }
    return true;
  } catch (e) { notify('저장 오류: ' + e.message, 'error'); return false; }
}
// 이 반에서 지금 공개할 수 있는 학생(채점이 다 끝났고 아직 안 공개)
export const publishTargets = (progs, results, key) => progs.filter(p => classKey(p) === key && p.needsManual !== false)
  .filter(p => results.filter(r => r.asId === p.asId && r.studentId === p._studentId).every(r => isDone(r, progs)));
// 공개: 총점 계산 → needsManual 해제 → 시험 점수 확인(score_*) 만들기·갱신. 시험 점수 확인 결과(sr)를 돌려준다. 확인 창은 부르는 쪽에서.
export async function publishStudents(db, { targets, results, examId }) {
  let batch = writeBatch(db), n = 0;
  const flush = async () => { if (n) { await batch.commit(); batch = writeBatch(db); n = 0; } };
  for (const p of targets) {
    const rs = results.filter(r => r.asId === p.asId && r.studentId === p._studentId);
    let total = 0, totalPoints = 0;
    for (const r of rs) {
      let score = Number(r.score) || 0;
      // 객관식은 선생님이 손대지 않았으면 맞음/틀림으로 점수를 채운다
      if (r.type === 'mc' && r.feedback === 'manual' && !r.teacherGradedAt) {
        score = r.check === 'correct' ? (Number(r.maxScore) || 0) : 0;
        batch.update(doc(db, 'exam_results', r.docId), { score }); n++;
        r.score = score;
      }
      total += score; totalPoints += Number(r.maxScore) || 0;
    }
    batch.update(doc(db, 'exam_progress', p.id), { totalScore: total, totalPoints, needsManual: false, gradedAt: serverTimestamp() }); n++;
    p.needsManual = false; p.totalScore = total; p.totalPoints = totalPoints;
    if (n > 400) await flush();
  }
  await flush();
  return syncExamToScore(db, { examId, studentIds: targets.map(p => p._studentId), publish: true });
}

// 정답·채점 기준은 exam_answers 에 따로 있다(관리자만 읽기) — 문항에 합쳐서 돌려준다
export async function attachAnswersFrom(db, questions) {
  const keys = await Promise.all(questions.map(async q => { try { return await getDoc(doc(db, 'exam_answers', q.id)); } catch (e) { return null; } }));
  return questions.map((q, i) => (keys[i] && keys[i].exists()) ? { ...q, ...keys[i].data() } : q);
}

// ── AI 채점 제안(맥 워커가 exams/{시험}.aiJob 을 보고 단답·서술 답에 aiScore·aiReason·aiFlag 를 단다) ──
export const aiCanGrade = q => !!q && (q.type === 'sa' || q.type === 'essay');
export const aiBusy = exam => ['queued', 'running'].includes(exam?.aiJob?.status);
// 문항별 채점 기준·빈 답 점수는 exam_answers(관리자만 읽기), 시험 공통 기준은 exams.aiRubric
export const saveRubric = (db, qId, v) => setDoc(doc(db, 'exam_answers', qId), { rubric: String(v || '').trim() }, { merge: true });
export const saveMinScore = (db, qId, v) => {
  const n = String(v).trim() === '' ? null : Math.max(0, parseInt(v, 10) || 0);
  return setDoc(doc(db, 'exam_answers', qId), { minScore: n === null ? deleteField() : n }, { merge: true }).then(() => n);
};
export const saveExamRubric = (db, examId, v) => updateDoc(doc(db, 'exams', examId), { aiRubric: String(v || '').trim() });
// 요청: sel = 'exam:<시험ID>'(시험 전체) | 배정ID. questionIds 가 범위, redo 면 이미 매긴 답도 새로 제안
export async function requestAiJob(db, { examId, sel, questionIds, redo }) {
  const job = { status: 'queued', sel, questionIds, redo: !!redo, requestedAt: new Date().toISOString(), progress: { done: 0, total: 0 }, message: '' };
  await updateDoc(doc(db, 'exams', examId), { aiJob: job });
  return job;
}

// ── 학생 답 한국어 번역 ── 영어·중국어·러시아어로 본 학생의 단답·서술 답을 /api/translate(원문 언어 자동)로 한 번만 번역해 exam_results.valueKo 에 저장한다(채점은 원문 기준, 번역은 읽기용).
export const needsKo = r => examNeedsKo(r);
export async function ensureAnswerKo(db, rs, { onError = () => {} } = {}) {
  const need = rs.filter(r => needsKo(r) && !r.valueKo && r.docId);
  for (let i = 0; i < need.length; i += 50) {
    const chunk = need.slice(i, i + 50);
    try {
      const res = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: chunk.map(r => String(r.value)), targetLang: 'ko', sourceLang: 'auto' }) });
      const data = await res.json();
      if (!res.ok || data.error || !data.translations) throw new Error(data.error || data.message || `HTTP ${res.status}`);
      await Promise.all(chunk.map(async (r, k) => {
        const t = data.translations[k]?.text; if (!t) return;
        r.valueKo = t;
        try { await updateDoc(doc(db, 'exam_results', r.docId), { valueKo: t }); } catch (e) { /* 저장 못 해도 화면엔 보인다 */ }
      }));
    } catch (e) { console.error('답 번역 실패', e); onError(e.message); return; }
  }
}
