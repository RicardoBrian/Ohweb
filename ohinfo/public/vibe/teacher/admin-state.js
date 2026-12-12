// 시험 관리 — 여러 파일이 같이 바꾸는 값(맨 먼저 실행되도록 따로 둠). admin.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.

export const ST = {
  schools: [],
  csvData: [],
  _appStudents: [],
  _assignList: [],
  _assignCache: {},
  examCtx: '',
  exams: [],
  _gradeAs: '',
  _resultMode: 'table',
}; // 여러 파일이 같이 바꾸는 값(파일을 나누면서 한 곳으로 모았다)
