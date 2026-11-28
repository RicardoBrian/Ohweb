// 진행 표시 — 학생 화면·서버(/api/lesson)·선생님 현황판이 같이 쓴다.
// 도구 블록마다 학생 작업(work/{학생_차시_블록}) 하나로 '끝 / 하는 중 / 안 들어옴'을 정한다.
// 게시판·AI 실험실은 결과가 kaká 에 남지 않아 세지 않는다.
export const TRACKED = ['python', 'scratch', 'quiz', 'colab', 'appinventor'];

// 'done' 끝 · 'doing' 하는 중 · 'none' 안 들어옴
export function workState(w) {
  if (!w) return 'none';
  switch (w.tool) {
    case 'python': return (Number(w.runs) || 0) > 0 ? 'done' : 'doing';        // 한 번이라도 실행
    case 'scratch': return (Number(w.blocks) || 0) > 0 ? 'done' : 'doing';     // 블록이 있는 작품을 저장
    case 'quiz': return w.total && Number(w.right) >= Number(w.total) ? 'done' : 'doing'; // 다 맞힘
    case 'colab': case 'appinventor': return 'done';                           // 제출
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
