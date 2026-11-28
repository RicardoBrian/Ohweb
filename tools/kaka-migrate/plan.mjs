// 2026-2학기 노션 수업 페이지 → kaká 과목·단원·차시 (2026-11-29 사용자와 정함)
// - 노션에는 반별 공개가 없어서 지금처럼 모든 반에 연다(노션에서 닫아 둔 페이지만 닫힘).
// - slug = note.kakainfo.com/{주소}(notion_pages 문서 ID). 순서 = 단원 안 차시 순서.
// - tools: 차시 끝에 붙일 도구 블록(게시판·AI 실험실). 반마다 같은 이름의 게시판(classes)·수업(ai_assignments)을 고른다.
export const COURSES = [
  {
    key: 'app', id: 'mig-2026-2-app', name: '앱 프로그래밍', year: 2026, semester: 2,
    schoolName: '관산중학교', grade: '2', classes: ['1', '2', '3', '4', '5'],
    units: [
      { id: 'u-ox', name: 'O/X 퀴즈 앱', lessons: ['OX퀴즈', 'examoxzuiz'] },
      { id: 'u-bomb', name: '폭탄 돌리기 앱', lessons: ['boom', '폭탄수행'] },
      { id: 'u-myapp', name: '내 앱 만들기', lessons: ['앱마지막수행'] },
    ],
  },
  {
    // 이미 있는 과목(선생님이 만든 중1 정보). 단원 '프로그래밍'(id 그대로)에 더한다.
    key: 'info', id: 'BWlWY7L3740zvSTOFYHB', existing: true,
    units: [
      { id: 'u-aimodel', name: '인공지능 모델 만들기', lessons: [
        { slug: '모둠AI', tools: [{ tool: 'ailab', title: '우리 모둠 인공지능 모델 만들기' }, { tool: 'board', name: '우리 모둠 인공지능 모델 공유하기' }] },
        { slug: 'textai', tools: [{ tool: 'ailab', title: '좋아요 싫어요' }, { tool: 'board', name: '우리 반 좋아요 싫어요' }] },
        { slug: 'write', tools: [{ tool: 'ailab', title: '숫자 인식 인공지능' }, { tool: 'board', name: '숫자 학습 인공지능' }] },
      ] },
      { id: '*프로그래밍', name: '프로그래밍', lessons: ['shape', 'bling', 'shapeexam'] },
      { id: 'u-vision', name: '인공지능 기술', lessons: [
        '비전',
        { slug: '표정분류', tools: [{ tool: 'ailab', title: 'Happy or Sad or Anger' }, { tool: 'board', name: 'Happy or Sad or Anger' }] },
      ] },
      { id: 'u-ethics', name: '인공지능 윤리', lessons: [
        { slug: '윤리쟁점사례찾기', tools: [{ tool: 'board', name: 'AI 윤리 쟁점 사례 찾기' }] },
        { slug: '인공지능윤리수행연습', tools: [{ tool: 'board', name: '11/25 인공지능 윤리 사례별 내 해결 방안' }] },
      ] },
    ],
    deleteLessonNames: ['ㅋㅋ'], // 사용자 확인(2026-11-29): 시험용 차시 지움
  },
  {
    key: 'ai', id: 'mig-2026-2-ai', name: '인공지능 일반', year: 2026, semester: 2,
    schoolName: '2026인공지능일반', grade: '1', classes: ['1'],
    units: [
      { id: 'u-py', name: '파이썬 프로그래밍', lessons: ['파이썬'] },
      { id: 'u-concept', name: '인공지능 이해', lessons: ['인공지능개념', '2026인공지능일반수행'] },
      { id: 'u-aiprog', name: '인공지능 프로그래밍', lessons: ['인프', '인프수행', '출석대체'] },
      { id: 'u-mymodel', name: '나만의 인공지능 모델', lessons: ['나만의인공지능모델'] },
    ],
  },
];
