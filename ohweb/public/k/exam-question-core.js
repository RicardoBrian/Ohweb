// 시험 문항 저장·삭제·번역(DOM·전역 없음). admin.html 문제 관리(admin-exam.js)와 과목 화면 문제 편집(k/exam-question.js)이 같이 쓴다.
// 정답(answer·testCases·rubric·minScore)은 학생이 읽을 수 있는 exam_questions 가 아니라 exam_answers/{문항ID}에 따로 둔다.
import { collection, addDoc, deleteDoc, doc, setDoc, getDoc, updateDoc, deleteField } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

export const FORM_LETTERS = ['A', 'B', 'C', 'D'];
export const examFormsOf = e => (Array.isArray(e?.forms) ? e.forms : []).filter(f => FORM_LETTERS.includes(f));
export const ANSWER_KEYS = ['answer', 'testCases', 'rubric', 'minScore'];

// 번역(Netlify Function 경유)
export async function translateTexts(texts, targetLang) {
  const res = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts, targetLang, sourceLang: 'ko' }) });
  const data = await res.json();
  if (!res.ok || data.error || !data.translations) throw new Error(data.error || `HTTP ${res.status}`);
  return data.translations.map(t => t.text);
}
// 제목·내용·객관식 선택지를 중·러·영으로 번역해 data 에 title/content/options + Zh/Ru/En 으로 붙인다(실패하면 그 언어만 빠짐)
export async function addQuestionTranslations(data) {
  try {
    const optsKo = data.type === 'mc' ? (data.options || []) : [];
    const all = [data.title, data.content].filter(Boolean).concat(optsKo);
    if (!all.length) return data;
    await Promise.all([['zh-cn', 'Zh'], ['ru', 'Ru'], ['en', 'En']].map(async ([code, cap]) => {
      const res = await translateTexts(all, code); let i = 0;
      if (data.title) data['title' + cap] = res[i++] || '';
      if (data.content) data['content' + cap] = res[i++] || '';
      if (optsKo.length) data['options' + cap] = res.slice(i);
    }));
  } catch (e) { console.error('auto-translate question:', e); }
  return data;
}
export function sortQuestions(qs) { return qs.slice().sort((a, b) => (a.order || 0) - (b.order || 0)); }
// 새 문항 순서 = 최댓값+1(중간을 지운 뒤 추가해도 겹치지 않게)
export const nextOrder = qs => qs.reduce((m, q) => Math.max(m, Number(q.order) || 0), 0) + 1;

export async function saveQuestionDoc(db, docId, data, extraOnCreate) {
  const qFields = { ...data };
  const key = {};
  ANSWER_KEYS.forEach(k => { if (k in qFields) { key[k] = qFields[k]; delete qFields[k]; } });

  let id = docId;
  if (id) {
    // 예전 문항에 남아있는 평문 정답 필드도 이 참에 지운다.
    const strip = {};
    ANSWER_KEYS.forEach(k => { strip[k] = deleteField(); });
    await updateDoc(doc(db, 'exam_questions', id), { ...qFields, ...strip });
  } else {
    id = (await addDoc(collection(db, 'exam_questions'), { ...qFields, ...(extraOnCreate || {}) })).id;
  }
  // merge를 쓰지 않는다 — 문항 유형을 바꿨을 때(예: 코딩→객관식) 이전
  // 유형의 testCases가 남아 채점에 끼어드는 걸 막으려면 매번 통째로 덮어써야 한다.
  // 채점 기준(rubric, AI 채점용): 넘어오면 그 값, 안 넘어오면(예전 CSV 등) 있던 값을 남긴다.
  // minScore: 빈 답·의미 없는 답에 주는 점수(AI 채점이 AI 없이 바로 제안)
  let rubric = 'rubric' in key ? String(key.rubric || '').trim() : '';
  let minScore = 'minScore' in key ? key.minScore : null;
  if (!('rubric' in key) || !('minScore' in key)) {
    try {
      const old = await getDoc(doc(db, 'exam_answers', id));
      const o = old.exists() ? old.data() : {};
      if (!('rubric' in key)) rubric = o.rubric || '';
      if (!('minScore' in key)) minScore = o.minScore ?? null;
    } catch (e) { /* 새 문항 */ }
  }
  await setDoc(doc(db, 'exam_answers', id), {
    examId: data.examId || '',
    answer: key.answer ?? '',
    testCases: key.testCases ?? [],
    ...(rubric ? { rubric } : {}),
    ...(Number.isFinite(Number(minScore)) && minScore !== null && minScore !== '' ? { minScore: Number(minScore) } : {}),
  });
  return id;
}

export async function deleteQuestionDoc(db, id) {
  await deleteDoc(doc(db, 'exam_questions', id));
  try { await deleteDoc(doc(db, 'exam_answers', id)); } catch (e) { /* 정답 문서가 없을 수도 있다 */ }
}

