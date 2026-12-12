// 게시판(ohdlet) — 여러 파일이 같이 바꾸는 값(맨 먼저 실행되도록 따로 둠). ohdlet.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.

export const ST = { currentBoardKey: '', currentClassMeta: { boardLayout: 'grid', columns: [] }, currentExample: '', currentLang: localStorage.getItem('ohinfo_lang') || 'ko', currentPosts: [], currentSort: 'new', imgList: [], postSubmitting: false }; // 여러 파일이 같이 바꾸는 값(파일을 나누면서 한 곳으로 모았다)
