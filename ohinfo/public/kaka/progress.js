// 진행 표시 — 학생 화면·서버(/api/lesson)·선생님 현황판이 같이 쓴다.
// 도구 블록마다 학생 작업(work/{학생_차시_블록}) 하나로 '끝 / 하는 중 / 안 들어옴'을 정한다.
// 게시판·AI 실험실은 결과가 kaká 에 남지 않아 세지 않는다.
export const TRACKED = ['python', 'scratch', 'quiz', 'colab', 'appinventor', 'write'];
// 수행평가로 정할 수 있는 도구(PLATFORM-DESIGN §8.40) — 작품·글을 [제출]하거나(파이썬·스크래치·글쓰기) 제출 자체가 있는 도구(코랩·앱 인벤터)
export const ASSESSABLE = ['python', 'scratch', 'write', 'colab', 'appinventor'];
export const SUBMIT_BTN = ['python', 'scratch', 'write'];

// 'done' 끝 · 'doing' 하는 중 · 'none' 안 들어옴
export function workState(w) {
  if (!w) return 'none';
  if (w.submittedAt) return 'done';                                            // 수행평가로 냄
  switch (w.tool) {
    case 'python': return (Number(w.runs) || 0) > 0 ? 'done' : 'doing';        // 한 번이라도 실행
    case 'scratch': return (Number(w.blocks) || 0) > 0 ? 'done' : 'doing';     // 블록이 있는 작품을 저장
    case 'quiz': return w.total && Number(w.right) >= Number(w.total) ? 'done' : 'doing'; // 다 맞힘
    case 'colab': case 'appinventor': return 'done';
    case 'write': return String(w.text || '').trim().length >= 20 ? 'done' : 'doing';  // 몇 줄이라도 씀                           // 제출
    default: return 'doing';
  }
}

// 차시 문서에서 세는 도구 블록 ID 들(편집기가 저장할 때 course_lessons.tools 에 적는다)
export const trackedIds = blocks => (blocks || []).filter(b => b.type === 'tool' && TRACKED.includes(b.data?.tool)).map(b => b.id);

// 블록들의 상태 → 차시 하나의 상태
export function lessonState(states) {
  if (!states.length) return null;
  if (states.every(s => s === 'done')) return 'done';
  return states.some(s => s !== 'none') ? 'doing' : 'none';
}
