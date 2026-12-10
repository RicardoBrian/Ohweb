// EBS 시범수업 학생 사용성 설문(수업 후) — 구글 폼(forms.gle/19uJis4X3ttaS6na8)으로 넘길 문항 표와 갈래 길.
// 학생 화면(k/survey.html?f=use)과 서버(functions/api/survey.js)가 같이 읽는다. 폼 FB_PUBLIC_LOAD_DATA_ 에서 뽑았다(2026-12-10).
// 폼은 "전에 써 본 도구"(있음·없음 → 블록·텍스트·노코딩)에 따라 같은 문항이 다른 칸(entry)으로 갈라진다. usePath 가 그 길을 그대로 따라간다.
// 쪽 번호(pageHistory): 0 첫 화면, 1 나의 정보, 2 수업 시간, 3 SUS, 4 써 본 적, 5 블록?, 6 블록 비교, 7 텍스트?(블록 있음), 8 텍스트?(블록 없음),
// 9 텍스트 비교, 10 노코딩?(→14), 11 노코딩 비교, 12 노코딩?(→15), 13 노코딩 비교, 14 소감 B1·B2·B4·B5, 15 소감 B1~B5, 16 소감 B1·B2·B3·B5(써 본 적 없음)
export const USE = {
  form: 'https://docs.google.com/forms/d/e/1FAIpQLSdS6Utn2ROnqHt0wpYNeo4b24Md9ifRoaGkLPdaVADJ388n_A/formResponse',
  info: { school: 798629559, level: 1317505755, grade: 786410344, class: 1436259544, number: 411469469, subject: 1091318515 },
  subject: '정보',
  sus: [
    { entry: 415966635, ko: '나는 이 프로그램을 자주 사용하고 싶다고 생각한다.', zh: '我想经常使用这个程序。', ru: 'Я хотел(а) бы часто пользоваться этой программой.', en: 'I think I would like to use this program often.' },
    { entry: 1390857959, ko: '이 프로그램은 쓸데없이 복잡하다.', zh: '这个程序复杂得没有必要。', ru: 'Эта программа излишне сложная.', en: 'This program is unnecessarily complicated.' },
    { entry: 390407678, ko: '이 프로그램은 쓰기 쉽다고 생각한다.', zh: '我觉得这个程序很容易使用。', ru: 'Мне кажется, этой программой легко пользоваться.', en: 'I think this program is easy to use.' },
    { entry: 1477934966, ko: '이 프로그램을 쓰려면 선생님이나 다른 사람의 도움이 필요할 것 같다.', zh: '使用这个程序好像需要老师或别人的帮助。', ru: 'Чтобы пользоваться этой программой, мне, наверное, нужна помощь учителя или других людей.', en: 'I think I would need help from a teacher or someone else to use this program.' },
    { entry: 1736568174, ko: '이 프로그램의 여러 기능들이 서로 잘 이어져 있다.', zh: '这个程序的各个功能衔接得很好。', ru: 'Разные функции этой программы хорошо связаны между собой.', en: "The program's features fit well together." },
    { entry: 1145369339, ko: '이 프로그램은 앞뒤가 안 맞는 부분이 많다고 생각한다.', zh: '我觉得这个程序有很多前后不一致的地方。', ru: 'Мне кажется, в этой программе много несогласованного.', en: 'I think there is too much inconsistency in this program.' },
    { entry: 1040407460, ko: '대부분의 친구들이 이 프로그램 쓰는 방법을 금방 배울 것 같다.', zh: '我觉得大多数同学很快就能学会使用这个程序。', ru: 'Думаю, большинство одноклассников быстро научатся пользоваться этой программой.', en: 'I think most of my classmates would learn to use this program quickly.' },
    { entry: 748252385, ko: '이 프로그램은 사용하기 번거롭다.', zh: '这个程序用起来很麻烦。', ru: 'Этой программой пользоваться неудобно.', en: 'This program is awkward to use.' },
    { entry: 2134057980, ko: '나는 이 프로그램을 잘 쓸 자신이 있다.', zh: '我有信心能用好这个程序。', ru: 'Я уверен(а), что смогу хорошо пользоваться этой программой.', en: 'I feel confident using this program.' },
    { entry: 911725285, ko: '이 프로그램을 쓰기 전에 배워야 할 것이 아주 많았다.', zh: '在使用这个程序之前，我需要学很多东西。', ru: 'Прежде чем пользоваться этой программой, мне пришлось многому научиться.', en: 'I needed to learn a lot before I could use this program.' },
  ],
  // 전에 써 본 도구와 비교(블록·텍스트·노코딩 모두 같은 다섯 문장, 칸 번호만 다름)
  cmpRows: [
    { ko: '코딩을 몰라도 데이터 분석(데이터 불러오기·정리하기·그래프나 그림으로 나타내기)을 쉽게 할 수 있다.', zh: '即使不会编程，也能轻松进行数据分析（导入、整理数据，用图表或图片表示）。', ru: 'Даже без знания программирования можно легко анализировать данные (загружать, упорядочивать, показывать графиком или картинкой).', en: 'Even without coding, I can easily analyze data (load it, organize it, show it as a graph or picture).' },
    { ko: '코딩을 몰라도 AI 모델을 만들고, AI 모델이 얼마나 잘 작동하는지 쉽게 확인할 수 있다.', zh: '即使不会编程，也能制作人工智能模型，并轻松检查它运行得好不好。', ru: 'Даже без знания программирования можно создать модель ИИ и легко проверить, насколько хорошо она работает.', en: 'Even without coding, I can build an AI model and easily check how well it works.' },
    { ko: '전에 써 본 도구보다 이 프로그램의 사용법을 배우기 쉽다.', zh: '这个程序比以前用过的工具更容易学会。', ru: 'Научиться пользоваться этой программой легче, чем инструментом, которым я пользовался(ась) раньше.', en: 'This program is easier to learn than the tool I used before.' },
    { ko: '데이터 분석과 AI 모델 만들기의 개념을 이해하는 데 도움이 된다.', zh: '有助于理解数据分析和制作人工智能模型的概念。', ru: 'Помогает понять, что такое анализ данных и создание модели ИИ.', en: 'It helps me understand the ideas of data analysis and building AI models.' },
    { ko: '전에 써 본 도구 대신 이 프로그램을 수업에서 써 보고 싶다.', zh: '我想在课上用这个程序代替以前用过的工具。', ru: 'Я хотел(а) бы использовать на уроках эту программу вместо прежнего инструмента.', en: 'I would like to use this program in class instead of the tool I used before.' },
  ],
  cmp: {
    block: [2002103225, 1311356599, 1125344608, 26859725, 550749747],
    text: [12455328, 1123512933, 1080840996, 1428805480, 1488167544],
    nocode: [1512442221, 168231873, 866122404, 1318228424, 858271819],
    nocode2: [1422309101, 335673006, 946877755, 299679087, 1837554396],
  },
  // 써 본 적 있나(있음·없음) — 같은 질문도 길에 따라 칸이 다르다
  ask: {
    any: { ko: '이번 수업 전에 코딩이나 AI·데이터 실습 도구(예: 엔트리, 스크래치, 파이썬, 오렌지3 등)를 사용해 본 적이 있나요?', zh: '这节课之前，你用过编程或人工智能·数据实践工具（如 Entry、Scratch、Python、Orange3 等）吗？', ru: 'До этого урока ты пользовался(ась) программированием или инструментами для ИИ и данных (например, Entry, Scratch, Python, Orange3)?', en: 'Before this class, have you used coding or AI/data practice tools (e.g. Entry, Scratch, Python, Orange3)?' },
    block: { ko: "이번 수업 전에 '블록 코딩 기반' AI·데이터 실습 도구(예: 엔트리, 스크래치 등)를 사용해 본 경험이 있나요?", zh: '这节课之前，你用过“积木式编程”的人工智能·数据实践工具（如 Entry、Scratch 等）吗？', ru: 'До этого урока ты пользовался(ась) инструментами для ИИ и данных на основе блочного программирования (например, Entry, Scratch)?', en: 'Before this class, have you used block-coding AI/data tools (e.g. Entry, Scratch)?' },
    text: { ko: "이번 수업 전에 '텍스트 코딩 기반(글자로 명령어를 입력하는 코딩)' AI·데이터 실습 도구(예: 파이썬(코랩, 주피터 노트북 등))를 사용해 본 경험이 있나요?", zh: '这节课之前，你用过“文本编程”（用文字输入命令）的人工智能·数据实践工具（如 Python（Colab、Jupyter Notebook 等））吗？', ru: 'До этого урока ты пользовался(ась) инструментами для ИИ и данных с текстовым программированием (команды вводятся текстом), например Python (Colab, Jupyter Notebook)?', en: 'Before this class, have you used text-coding AI/data tools (typing commands), e.g. Python (Colab, Jupyter Notebook)?' },
    nocode: { ko: "이번 수업 전에 '노코딩 기반' AI·데이터 실습 도구(예: 오렌지3, 브라이틱스 등)를 사용해 본 경험이 있나요?", zh: '这节课之前，你用过“无代码”的人工智能·数据实践工具（如 Orange3、Brightics 等）吗？', ru: 'До этого урока ты пользовался(ась) инструментами для ИИ и данных без кода (например, Orange3, Brightics)?', en: 'Before this class, have you used no-code AI/data tools (e.g. Orange3, Brightics)?' },
  },
  yes: '① 있음', no: '② 없음',
  B: {
    1: { ko: '이 프로그램으로 수업하면서 가장 도움이 되었던 점은 무엇인가요? 그때 사용한 기능이나 화면도 함께 적어 주세요.', zh: '用这个程序上课时，最有帮助的是什么？请一起写出当时用的功能或画面。', ru: 'Что больше всего помогло на уроке с этой программой? Напиши, какой функцией или экраном ты тогда пользовался(ась).', en: 'What helped you most in class with this program? Also write which feature or screen you used.' },
    2: { ko: '이 프로그램으로 수업하면서 나에게 생긴 좋은 변화(흥미, 참여, 개념 이해 등)가 있다면 자세히 적어 주세요.', zh: '用这个程序上课后，你有什么好的变化（兴趣、参与、理解概念等）？请详细写一写。', ru: 'Какие хорошие изменения произошли у тебя на уроках с этой программой (интерес, участие, понимание понятий)? Опиши подробно.', en: 'What good changes (interest, participation, understanding) did you notice in yourself? Please describe.' },
    3: { ko: '이 프로그램으로 데이터 분석이나 AI 모델 만들기를 하면서 혼자 해낸 것과 어려웠던 것을 적어 주세요.', zh: '用这个程序做数据分析或制作人工智能模型时，哪些是你自己完成的？哪些比较难？', ru: 'Что ты смог(ла) сделать сам(а) при анализе данных или создании модели ИИ в этой программе, а что было трудно?', en: 'While analyzing data or building AI models, what did you manage on your own, and what was hard?' },
    4: { ko: '전에 써 본 프로그램(엔트리, 오렌지3, 코랩 등)과 비교할 때 이 프로그램만의 다른 점은 무엇인가요?', zh: '和以前用过的程序（Entry、Orange3、Colab 等）相比，这个程序有什么不同？', ru: 'Чем эта программа отличается от тех, которыми ты пользовался(ась) раньше (Entry, Orange3, Colab и др.)?', en: 'Compared with programs you used before (Entry, Orange3, Colab, etc.), what is different about this one?' },
    5: { ko: '이 프로그램을 수업에서 더 잘 사용하기 위해 고치거나 더했으면 하는 기능은 무엇인가요?', zh: '为了在课上更好地使用这个程序，你希望修改或增加什么功能？', ru: 'Что стоит исправить или добавить, чтобы этой программой было лучше пользоваться на уроках?', en: 'What should be fixed or added so this program works better in class?' },
  },
  Bsets: {
    a: [[1, 913524836], [2, 558008361], [4, 1203136279], [5, 1492160]],
    b: [[1, 562502927], [2, 1690692412], [3, 1831558819], [4, 12725892], [5, 444992225]],
    none: [[1, 1636576878], [2, 176817967], [3, 376688169], [5, 369344849]],
  },
};

// u = { any, block, text, nocode } (true·false, 묻지 않은 것은 무시) → 폼이 실제로 가는 길
// { pages:[쪽…], choices:[[칸, 값]…], asks:[물을 것…], cmps:[[종류, 칸5]…], B:[[번호, 칸]…] }
export function usePath(u = {}) {
  const pages = [0, 1, 2, 3, 4], choices = [], asks = ['any'], cmps = [];
  const yn = v => (v ? USE.yes : USE.no);
  if (u.any == null) return { pages, choices, asks, cmps, B: [], open: true };
  choices.push([5698604, yn(u.any)]);
  if (!u.any) { pages.push(16); return { pages, choices, asks, cmps, B: USE.Bsets.none }; }
  asks.push('block'); pages.push(5);
  if (u.block == null) return { pages, choices, asks, cmps, B: [], open: true };
  choices.push([1554653570, yn(u.block)]);
  if (u.block) { pages.push(6); cmps.push(['block', USE.cmp.block]); }
  asks.push('text'); pages.push(u.block ? 7 : 8);
  if (u.text == null) return { pages, choices, asks, cmps, B: [], open: true };
  choices.push([u.block ? 1690279863 : 1257698983, yn(u.text)]);
  if (u.text) { pages.push(9); cmps.push(['text', USE.cmp.text]); }
  asks.push('nocode');
  const viaA = u.block || u.text; // 블록이나 텍스트를 써 봤으면 10쪽(→14), 둘 다 없으면 12쪽(→15)
  pages.push(viaA ? 10 : 12);
  if (u.nocode == null) return { pages, choices, asks, cmps, B: [], open: true };
  choices.push([viaA ? 1381090416 : 737121748, yn(u.nocode)]);
  if (u.nocode) { pages.push(viaA ? 11 : 13); cmps.push(['nocode', viaA ? USE.cmp.nocode : USE.cmp.nocode2]); }
  pages.push(viaA ? 14 : 15);
  return { pages, choices, asks, cmps, B: viaA ? USE.Bsets.a : USE.Bsets.b };
}
