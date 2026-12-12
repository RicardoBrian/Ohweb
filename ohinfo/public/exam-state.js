// 학생 시험 — 여러 파일이 같이 바꾸는 값(맨 먼저 실행되도록 따로 둠). exam.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.

export const ST = { currentLang: localStorage.getItem('ohinfo_lang') || 'ko', currentAssignment: null, currentExam: null, questions: [], answers: {}, codeAnswers: {}, alertCount: 0, pasteBlockCount: 0, timerInterval: null, remainSec: 0, submitted: false, _startedAtMs: 0, _clockSkewMs: 0, _dialogOpen: false, codeRunning: false }; // 여러 파일이 같이 바꾸는 값(파일을 나누면서 한 곳으로 모았다)
