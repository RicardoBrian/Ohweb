// EBS 시범수업 사전·사후 설문 — 구글 폼(응답 시트)으로 넘길 문항 표. 학생 화면(k/survey.html)과 서버(functions/api/survey.js)가 같이 읽는다.
// 폼 문항을 고치면 입력칸 번호(entry)가 바뀌니, 폼을 확정한 뒤엔 건드리지 않는다. 구글 폼 공개 주소의 FB_PUBLIC_LOAD_DATA_ 에서 뽑아 번역을 붙여 만들었다.
export const SURVEYS = {
 "pre": {
  "form": "https://docs.google.com/forms/d/e/1FAIpQLSdgmp2LRxx18VZeXsK-AaLC5MNcUmoDFF4SN2eKCPo1SEx4Hg/formResponse",
  "pageHistory": "0,1,3,4,5",
  "info": {
   "school": 1580193453,
   "level": 1939622424,
   "grade": 363505349,
   "class": 1282059830,
   "number": 709161115,
   "subject": 689728
  },
  "subject": "정보",
  "rows": [
   {
    "entry": 969770380,
    "ko": "나는 인공지능이 도출한 결과나 행동을 윤리적으로 판단할 수 있다.",
    "zh": "我能从伦理角度评判人工智能得出的结果或行为。",
    "ru": "Я могу оценивать с этической точки зрения результаты и действия искусственного интеллекта.",
    "en": "I can judge the results or actions of AI from an ethical point of view."
   },
   {
    "entry": 1173755652,
    "ko": "나는 인공지능이 사생활(프라이버시)에 미칠 영향을 설명할 수 있다.",
    "zh": "我能说明人工智能会对隐私产生什么影响。",
    "ru": "Я могу объяснить, как ИИ влияет на частную жизнь (приватность).",
    "en": "I can explain how AI affects privacy."
   },
   {
    "entry": 1569710245,
    "ko": "나는 인공지능이 미래의 직업에 미칠 영향을 말할 수 있다.",
    "zh": "我能说出人工智能会对未来的职业产生什么影响。",
    "ru": "Я могу рассказать, как ИИ повлияет на профессии будущего.",
    "en": "I can talk about how AI will affect future jobs."
   },
   {
    "entry": 1500310168,
    "ko": "나는 인공지능의 발전에 따라 변화하는 직업의 모습을 예측할 수 있다.",
    "zh": "我能预测随着人工智能的发展，职业会发生怎样的变化。",
    "ru": "Я могу предсказать, как будут меняться профессии с развитием ИИ.",
    "en": "I can predict how jobs will change as AI develops."
   },
   {
    "entry": 600373752,
    "ko": "나는 인공지능을 통해 변화할 우리 삶의 모습을 예측할 수 있다.",
    "zh": "我能预测人工智能将如何改变我们的生活。",
    "ru": "Я могу предсказать, как ИИ изменит нашу жизнь.",
    "en": "I can predict how AI will change our lives."
   },
   {
    "entry": 1720070370,
    "ko": "나는 인공지능이 미래에 할 수 있는 일을 예측할 수 있다.",
    "zh": "我能预测人工智能未来能做的事情。",
    "ru": "Я могу предсказать, что ИИ сможет делать в будущем.",
    "en": "I can predict what AI will be able to do in the future."
   },
   {
    "entry": 713342402,
    "ko": "나는 인공지능이 우리 사회에 미칠 잠재적인 영향을 말할 수 있다.",
    "zh": "我能说出人工智能对我们社会可能产生的影响。",
    "ru": "Я могу рассказать о возможном влиянии ИИ на наше общество.",
    "en": "I can talk about the potential impact of AI on our society."
   },
   {
    "entry": 216705036,
    "ko": "나는 현재의 인공지능과 미래의 인공지능의 차이를 설명할 수 있다.",
    "zh": "我能说明现在的人工智能与未来的人工智能有什么不同。",
    "ru": "Я могу объяснить, чем сегодняшний ИИ отличается от будущего.",
    "en": "I can explain the difference between today's AI and future AI."
   },
   {
    "entry": 1449835935,
    "ko": "나는 인공지능 프로젝트를 성공적으로 진행하기 위한 계획을 수립할 수 있다.",
    "zh": "我能制定成功完成人工智能项目的计划。",
    "ru": "Я могу составить план успешной работы над проектом с ИИ.",
    "en": "I can make a plan to carry out an AI project successfully."
   },
   {
    "entry": 835218518,
    "ko": "나는 인공지능 프로젝트를 진행하기 위하여 필요한 정보를 모두 알고 있다.",
    "zh": "我知道进行人工智能项目所需的全部信息。",
    "ru": "Я знаю всю информацию, необходимую для проекта с ИИ.",
    "en": "I know all the information needed to carry out an AI project."
   },
   {
    "entry": 1541908117,
    "ko": "나는 인공지능 프로젝트를 진행하는 과정에서 발생하는 문제의 해결 방안을 도출할 수 있다.",
    "zh": "我能想出解决人工智能项目进行中出现的问题的办法。",
    "ru": "Я могу найти решение проблем, возникающих в ходе проекта с ИИ.",
    "en": "I can come up with solutions to problems that come up during an AI project."
   },
   {
    "entry": 113918583,
    "ko": "나는 인공지능 프로젝트에 내가 가진 인공지능 지식을 활용할 수 있다.",
    "zh": "我能把自己掌握的人工智能知识运用到人工智能项目中。",
    "ru": "Я могу применять свои знания об ИИ в проекте с ИИ.",
    "en": "I can use my AI knowledge in an AI project."
   },
   {
    "entry": 993436425,
    "ko": "나는 인공지능 프로젝트를 주도적으로 진행할 수 있다.",
    "zh": "我能主动推进人工智能项目。",
    "ru": "Я могу самостоятельно вести проект с ИИ.",
    "en": "I can lead an AI project on my own initiative."
   },
   {
    "entry": 787203157,
    "ko": "나는 인공지능을 활용하여 필요한 결과물을 얻을 수 있다.",
    "zh": "我能利用人工智能得到所需的成果。",
    "ru": "Я могу с помощью ИИ получить нужный результат.",
    "en": "I can use AI to get the results I need."
   },
   {
    "entry": 1344189650,
    "ko": "나는 인공지능으로 해결할 수 있는 문제와 해결할 수 없는 문제를 구분할 수 있다.",
    "zh": "我能区分人工智能能解决的问题和不能解决的问题。",
    "ru": "Я могу отличать проблемы, которые ИИ может решить, от тех, которые не может.",
    "en": "I can tell which problems AI can solve and which it cannot."
   },
   {
    "entry": 1796061007,
    "ko": "나는 인공지능을 활용한 문제 해결 과정의 장점과 단점을 말할 수 있다.",
    "zh": "我能说出用人工智能解决问题的优点和缺点。",
    "ru": "Я могу назвать плюсы и минусы решения проблем с помощью ИИ.",
    "en": "I can describe the pros and cons of solving problems with AI."
   },
   {
    "entry": 382104944,
    "ko": "나는 인공지능을 통한 문제 해결을 위하여 적절한 모델을 선택할 수 있다.",
    "zh": "我能为用人工智能解决问题选择合适的模型。",
    "ru": "Я могу выбрать подходящую модель для решения проблемы с помощью ИИ.",
    "en": "I can choose a suitable model for solving a problem with AI."
   },
   {
    "entry": 1455045623,
    "ko": "나는 내가 만든 인공지능 프로그램의 정확도를 테스트할 수 있다.",
    "zh": "我能测试自己做的人工智能程序的准确率。",
    "ru": "Я могу проверить точность созданной мной программы с ИИ.",
    "en": "I can test the accuracy of an AI program I made."
   },
   {
    "entry": 1758184961,
    "ko": "나는 인공지능이 결과를 도출하는 과정을 설명할 수 있다.",
    "zh": "我能说明人工智能得出结果的过程。",
    "ru": "Я могу объяснить, как ИИ приходит к результату.",
    "en": "I can explain how AI arrives at a result."
   },
   {
    "entry": 2145346267,
    "ko": "나는 인공지능이 실제 세계(그림이나 언어 등)를 인식하는 방법을 알고 있다.",
    "zh": "我知道人工智能如何识别真实世界（图片或语言等）。",
    "ru": "Я знаю, как ИИ распознаёт реальный мир (изображения, язык и т. д.).",
    "en": "I know how AI recognizes the real world (pictures, language, etc.)."
   },
   {
    "entry": 508918759,
    "ko": "나는 기술에 인공지능이 도입되었을 때, 나타나는 변화를 설명할 수 있다.",
    "zh": "我能说明技术引入人工智能后出现的变化。",
    "ru": "Я могу объяснить, какие изменения происходят, когда в технологии внедряют ИИ.",
    "en": "I can explain the changes that happen when AI is introduced into technology."
   },
   {
    "entry": 884787247,
    "ko": "나는 인공지능의 작동 원리를 단순화하여 설명할 수 있다.",
    "zh": "我能把人工智能的工作原理简化后讲出来。",
    "ru": "Я могу просто объяснить принцип работы ИИ.",
    "en": "I can explain how AI works in simple terms."
   },
   {
    "entry": 445323246,
    "ko": "나는 인공지능이 이미지를 분류하는 원리를 말할 수 있다(e.g. 개와 고양이, 숫자).",
    "zh": "我能说出人工智能分类图像的原理（例如狗和猫、数字）。",
    "ru": "Я могу рассказать, как ИИ классифицирует изображения (например, собак и кошек, цифры).",
    "en": "I can describe how AI classifies images (e.g. dogs and cats, digits)."
   },
   {
    "entry": 1278412141,
    "ko": "나는 인공지능이 이미지 판별의 정확도나 속도를 높이기 위한 방안을 말할 수 있다.",
    "zh": "我能说出提高人工智能图像判别准确率或速度的方法。",
    "ru": "Я могу назвать способы повысить точность или скорость распознавания изображений ИИ.",
    "en": "I can describe ways to improve the accuracy or speed of AI image recognition."
   },
   {
    "entry": 707977070,
    "ko": "나는 인공지능 프로젝트를 성공적으로 수행하기 위하여 필요한 데이터가 무엇인지 알고 있다.",
    "zh": "我知道成功完成人工智能项目需要什么数据。",
    "ru": "Я знаю, какие данные нужны для успешного проекта с ИИ.",
    "en": "I know what data is needed to carry out an AI project successfully."
   },
   {
    "entry": 1649261750,
    "ko": "나는 데이터를 필요한 상황에 맞게 처리 및 변환, 정리, 분석할 수 있다.",
    "zh": "我能根据情况处理、转换、整理和分析数据。",
    "ru": "Я могу обрабатывать, преобразовывать, упорядочивать и анализировать данные под нужную ситуацию.",
    "en": "I can process, convert, organize and analyze data to fit the situation."
   },
   {
    "entry": 173095449,
    "ko": "나는 데이터를 학습이나 의사 결정, 문제 해결에 활용할 수 있다.",
    "zh": "我能把数据用于学习、决策和解决问题。",
    "ru": "Я могу использовать данные для обучения, принятия решений и решения проблем.",
    "en": "I can use data for learning, decision making and problem solving."
   },
   {
    "entry": 1756962154,
    "ko": "나는 데이터 내용과 데이터의 출처를 비판적으로 평가할 수 있다.",
    "zh": "我能批判性地评价数据的内容和来源。",
    "ru": "Я могу критически оценивать содержание и источник данных.",
    "en": "I can critically evaluate the content and the source of data."
   },
   {
    "entry": 1323559502,
    "ko": "나는 편향된 데이터가 아니라 다양한 관점의 데이터를 수집할 수 있다.",
    "zh": "我能收集不同观点的数据，而不是带有偏见的数据。",
    "ru": "Я могу собирать данные с разных точек зрения, а не предвзятые данные.",
    "en": "I can collect data from many perspectives, not biased data."
   },
   {
    "entry": 261996951,
    "ko": "나는 인공지능을 사회적으로 올바르게 활용하기 위한 방안을 제안할 수 있다.",
    "zh": "我能提出让人工智能在社会上被正确使用的办法。",
    "ru": "Я могу предложить способы правильного использования ИИ в обществе.",
    "en": "I can suggest ways to use AI properly in society."
   }
  ],
  "longs": [
   {
    "entry": 163627351,
    "ko": "해결하고 싶은 문제",
    "zh": "想解决的问题",
    "ru": "Проблема, которую хочу решить",
    "en": "The problem I want to solve"
   },
   {
    "entry": 2077934471,
    "ko": "필요한 데이터",
    "zh": "需要的数据",
    "ru": "Нужные данные",
    "en": "The data I need"
   },
   {
    "entry": 857082205,
    "ko": "AI가 할 일(추천·분류·예측 등)",
    "zh": "人工智能要做的事（推荐、分类、预测等）",
    "ru": "Что должен делать ИИ (рекомендации, классификация, прогноз и т. д.)",
    "en": "What the AI will do (recommend, classify, predict, etc.)"
   },
   {
    "entry": 540592427,
    "ko": "데이터를 모으거나 AI를 사용할 때 주의할 점",
    "zh": "收集数据或使用人工智能时要注意的地方",
    "ru": "На что обращать внимание при сборе данных или использовании ИИ",
    "en": "What to watch out for when collecting data or using AI"
   }
  ]
 },
 "post": {
  "form": "https://docs.google.com/forms/d/e/1FAIpQLScoX2uAecIv1fsIyP41y2Zgiakl6S_x3hxBGb_zAjJXz2jzVw/formResponse",
  "pageHistory": "0,1,3,4,5",
  "info": {
   "school": 392418825,
   "level": 1660448731,
   "grade": 1665202039,
   "class": 1593169274,
   "number": 431747646,
   "subject": 1699890500
  },
  "subject": "정보",
  "rows": [
   {
    "entry": 1655546743,
    "ko": "나는 인공지능이 도출한 결과나 행동을 윤리적으로 판단할 수 있다.",
    "zh": "我能从伦理角度评判人工智能得出的结果或行为。",
    "ru": "Я могу оценивать с этической точки зрения результаты и действия искусственного интеллекта.",
    "en": "I can judge the results or actions of AI from an ethical point of view."
   },
   {
    "entry": 498744103,
    "ko": "나는 인공지능이 사생활(프라이버시)에 미칠 영향을 설명할 수 있다.",
    "zh": "我能说明人工智能会对隐私产生什么影响。",
    "ru": "Я могу объяснить, как ИИ влияет на частную жизнь (приватность).",
    "en": "I can explain how AI affects privacy."
   },
   {
    "entry": 1377762022,
    "ko": "나는 인공지능이 미래의 직업에 미칠 영향을 말할 수 있다.",
    "zh": "我能说出人工智能会对未来的职业产生什么影响。",
    "ru": "Я могу рассказать, как ИИ повлияет на профессии будущего.",
    "en": "I can talk about how AI will affect future jobs."
   },
   {
    "entry": 85695621,
    "ko": "나는 인공지능의 발전에 따라 변화하는 직업의 모습을 예측할 수 있다.",
    "zh": "我能预测随着人工智能的发展，职业会发生怎样的变化。",
    "ru": "Я могу предсказать, как будут меняться профессии с развитием ИИ.",
    "en": "I can predict how jobs will change as AI develops."
   },
   {
    "entry": 840872318,
    "ko": "나는 인공지능을 통해 변화할 우리 삶의 모습을 예측할 수 있다.",
    "zh": "我能预测人工智能将如何改变我们的生活。",
    "ru": "Я могу предсказать, как ИИ изменит нашу жизнь.",
    "en": "I can predict how AI will change our lives."
   },
   {
    "entry": 2040480966,
    "ko": "나는 인공지능이 미래에 할 수 있는 일을 예측할 수 있다.",
    "zh": "我能预测人工智能未来能做的事情。",
    "ru": "Я могу предсказать, что ИИ сможет делать в будущем.",
    "en": "I can predict what AI will be able to do in the future."
   },
   {
    "entry": 392625465,
    "ko": "나는 인공지능이 우리 사회에 미칠 잠재적인 영향을 말할 수 있다.",
    "zh": "我能说出人工智能对我们社会可能产生的影响。",
    "ru": "Я могу рассказать о возможном влиянии ИИ на наше общество.",
    "en": "I can talk about the potential impact of AI on our society."
   },
   {
    "entry": 1986369573,
    "ko": "나는 현재의 인공지능과 미래의 인공지능의 차이를 설명할 수 있다.",
    "zh": "我能说明现在的人工智能与未来的人工智能有什么不同。",
    "ru": "Я могу объяснить, чем сегодняшний ИИ отличается от будущего.",
    "en": "I can explain the difference between today's AI and future AI."
   },
   {
    "entry": 698535928,
    "ko": "나는 인공지능 프로젝트를 성공적으로 진행하기 위한 계획을 수립할 수 있다.",
    "zh": "我能制定成功完成人工智能项目的计划。",
    "ru": "Я могу составить план успешной работы над проектом с ИИ.",
    "en": "I can make a plan to carry out an AI project successfully."
   },
   {
    "entry": 272582888,
    "ko": "나는 인공지능 프로젝트를 진행하기 위하여 필요한 정보를 모두 알고 있다.",
    "zh": "我知道进行人工智能项目所需的全部信息。",
    "ru": "Я знаю всю информацию, необходимую для проекта с ИИ.",
    "en": "I know all the information needed to carry out an AI project."
   },
   {
    "entry": 4424805,
    "ko": "나는 인공지능 프로젝트를 진행하는 과정에서 발생하는 문제의 해결 방안을 도출할 수 있다.",
    "zh": "我能想出解决人工智能项目进行中出现的问题的办法。",
    "ru": "Я могу найти решение проблем, возникающих в ходе проекта с ИИ.",
    "en": "I can come up with solutions to problems that come up during an AI project."
   },
   {
    "entry": 2025038252,
    "ko": "나는 인공지능 프로젝트에 내가 가진 인공지능 지식을 활용할 수 있다.",
    "zh": "我能把自己掌握的人工智能知识运用到人工智能项目中。",
    "ru": "Я могу применять свои знания об ИИ в проекте с ИИ.",
    "en": "I can use my AI knowledge in an AI project."
   },
   {
    "entry": 1718863350,
    "ko": "나는 인공지능 프로젝트를 주도적으로 진행할 수 있다.",
    "zh": "我能主动推进人工智能项目。",
    "ru": "Я могу самостоятельно вести проект с ИИ.",
    "en": "I can lead an AI project on my own initiative."
   },
   {
    "entry": 1942823729,
    "ko": "나는 인공지능을 활용하여 필요한 결과물을 얻을 수 있다.",
    "zh": "我能利用人工智能得到所需的成果。",
    "ru": "Я могу с помощью ИИ получить нужный результат.",
    "en": "I can use AI to get the results I need."
   },
   {
    "entry": 2111692149,
    "ko": "나는 인공지능으로 해결할 수 있는 문제와 해결할 수 없는 문제를 구분할 수 있다.",
    "zh": "我能区分人工智能能解决的问题和不能解决的问题。",
    "ru": "Я могу отличать проблемы, которые ИИ может решить, от тех, которые не может.",
    "en": "I can tell which problems AI can solve and which it cannot."
   },
   {
    "entry": 1712282678,
    "ko": "나는 인공지능을 활용한 문제 해결 과정의 장점과 단점을 말할 수 있다.",
    "zh": "我能说出用人工智能解决问题的优点和缺点。",
    "ru": "Я могу назвать плюсы и минусы решения проблем с помощью ИИ.",
    "en": "I can describe the pros and cons of solving problems with AI."
   },
   {
    "entry": 1710537903,
    "ko": "나는 인공지능을 통한 문제 해결을 위하여 적절한 모델을 선택할 수 있다.",
    "zh": "我能为用人工智能解决问题选择合适的模型。",
    "ru": "Я могу выбрать подходящую модель для решения проблемы с помощью ИИ.",
    "en": "I can choose a suitable model for solving a problem with AI."
   },
   {
    "entry": 2027103092,
    "ko": "나는 내가 만든 인공지능 프로그램의 정확도를 테스트할 수 있다.",
    "zh": "我能测试自己做的人工智能程序的准确率。",
    "ru": "Я могу проверить точность созданной мной программы с ИИ.",
    "en": "I can test the accuracy of an AI program I made."
   },
   {
    "entry": 533934690,
    "ko": "나는 인공지능이 결과를 도출하는 과정을 설명할 수 있다.",
    "zh": "我能说明人工智能得出结果的过程。",
    "ru": "Я могу объяснить, как ИИ приходит к результату.",
    "en": "I can explain how AI arrives at a result."
   },
   {
    "entry": 92507652,
    "ko": "나는 인공지능이 실제 세계(그림이나 언어 등)를 인식하는 방법을 알고 있다.",
    "zh": "我知道人工智能如何识别真实世界（图片或语言等）。",
    "ru": "Я знаю, как ИИ распознаёт реальный мир (изображения, язык и т. д.).",
    "en": "I know how AI recognizes the real world (pictures, language, etc.)."
   },
   {
    "entry": 1497382378,
    "ko": "나는 기술에 인공지능이 도입되었을 때, 나타나는 변화를 설명할 수 있다.",
    "zh": "我能说明技术引入人工智能后出现的变化。",
    "ru": "Я могу объяснить, какие изменения происходят, когда в технологии внедряют ИИ.",
    "en": "I can explain the changes that happen when AI is introduced into technology."
   },
   {
    "entry": 42626398,
    "ko": "나는 인공지능의 작동 원리를 단순화하여 설명할 수 있다.",
    "zh": "我能把人工智能的工作原理简化后讲出来。",
    "ru": "Я могу просто объяснить принцип работы ИИ.",
    "en": "I can explain how AI works in simple terms."
   },
   {
    "entry": 1256034714,
    "ko": "나는 인공지능이 이미지를 분류하는 원리를 말할 수 있다(e.g. 개와 고양이, 숫자).",
    "zh": "我能说出人工智能分类图像的原理（例如狗和猫、数字）。",
    "ru": "Я могу рассказать, как ИИ классифицирует изображения (например, собак и кошек, цифры).",
    "en": "I can describe how AI classifies images (e.g. dogs and cats, digits)."
   },
   {
    "entry": 1827830337,
    "ko": "나는 인공지능이 이미지 판별의 정확도나 속도를 높이기 위한 방안을 말할 수 있다.",
    "zh": "我能说出提高人工智能图像判别准确率或速度的方法。",
    "ru": "Я могу назвать способы повысить точность или скорость распознавания изображений ИИ.",
    "en": "I can describe ways to improve the accuracy or speed of AI image recognition."
   },
   {
    "entry": 580955880,
    "ko": "나는 인공지능 프로젝트를 성공적으로 수행하기 위하여 필요한 데이터가 무엇인지 알고 있다.",
    "zh": "我知道成功完成人工智能项目需要什么数据。",
    "ru": "Я знаю, какие данные нужны для успешного проекта с ИИ.",
    "en": "I know what data is needed to carry out an AI project successfully."
   },
   {
    "entry": 2104377068,
    "ko": "나는 데이터를 필요한 상황에 맞게 처리 및 변환, 정리, 분석할 수 있다.",
    "zh": "我能根据情况处理、转换、整理和分析数据。",
    "ru": "Я могу обрабатывать, преобразовывать, упорядочивать и анализировать данные под нужную ситуацию.",
    "en": "I can process, convert, organize and analyze data to fit the situation."
   },
   {
    "entry": 657470760,
    "ko": "나는 데이터를 학습이나 의사 결정, 문제 해결에 활용할 수 있다.",
    "zh": "我能把数据用于学习、决策和解决问题。",
    "ru": "Я могу использовать данные для обучения, принятия решений и решения проблем.",
    "en": "I can use data for learning, decision making and problem solving."
   },
   {
    "entry": 1155601148,
    "ko": "나는 데이터 내용과 데이터의 출처를 비판적으로 평가할 수 있다.",
    "zh": "我能批判性地评价数据的内容和来源。",
    "ru": "Я могу критически оценивать содержание и источник данных.",
    "en": "I can critically evaluate the content and the source of data."
   },
   {
    "entry": 650963086,
    "ko": "나는 편향된 데이터가 아니라 다양한 관점의 데이터를 수집할 수 있다.",
    "zh": "我能收集不同观点的数据，而不是带有偏见的数据。",
    "ru": "Я могу собирать данные с разных точек зрения, а не предвзятые данные.",
    "en": "I can collect data from many perspectives, not biased data."
   },
   {
    "entry": 796936801,
    "ko": "나는 인공지능을 사회적으로 올바르게 활용하기 위한 방안을 제안할 수 있다.",
    "zh": "我能提出让人工智能在社会上被正确使用的办法。",
    "ru": "Я могу предложить способы правильного использования ИИ в обществе.",
    "en": "I can suggest ways to use AI properly in society."
   }
  ],
  "longs": [
   {
    "entry": 1780567105,
    "ko": "해결하고 싶은 문제",
    "zh": "想解决的问题",
    "ru": "Проблема, которую хочу решить",
    "en": "The problem I want to solve"
   },
   {
    "entry": 2071581755,
    "ko": "필요한 데이터",
    "zh": "需要的数据",
    "ru": "Нужные данные",
    "en": "The data I need"
   },
   {
    "entry": 2147092241,
    "ko": "AI가 할 일(추천·분류·예측 등)",
    "zh": "人工智能要做的事（推荐、分类、预测等）",
    "ru": "Что должен делать ИИ (рекомендации, классификация, прогноз и т. д.)",
    "en": "What the AI will do (recommend, classify, predict, etc.)"
   },
   {
    "entry": 442714302,
    "ko": "데이터를 모으거나 AI를 사용할 때 주의할 점",
    "zh": "收集数据或使用人工智能时要注意的地方",
    "ru": "На что обращать внимание при сборе данных или использовании ИИ",
    "en": "What to watch out for when collecting data or using AI"
   }
  ]
 }
};
export const SCALE = {"ko": ["1 전혀 그렇지 않다", "2 그렇지 않다", "3 보통이다", "4 그렇다", "5 매우 그렇다"], "zh": ["1 非常不同意", "2 不同意", "3 一般", "4 同意", "5 非常同意"], "ru": ["1 совсем не согласен", "2 не согласен", "3 нейтрально", "4 согласен", "5 полностью согласен"], "en": ["1 Strongly disagree", "2 Disagree", "3 Neutral", "4 Agree", "5 Strongly agree"]};
