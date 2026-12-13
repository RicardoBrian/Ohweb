// 도구별 "기본 평가 기준"(요소 + 수행 수준) — 평가를 만들 때 한 번에 넣어 주는 시작점(PLATFORM-DESIGN §8.55 조각 4).
// 요소 이름·수준 설명은 score-auto.js ruleOf/autoCrit 이 읽는 말투 그대로여서, 만들자마자 채점 화면 [자동 확인]이 수준을 제안한다.
// 운영 평가(정보 "실생활 문제를 해결하는 인공지능 프로그램 개발하기")의 기준을 만점에 맞춰 늘이고 줄인 것. 고치려면 채점 화면 [평가 고치기].
const half = x => Math.round(x * 2) / 2;
const steps = m => [m, half(m * 0.8), half(m * 0.6), half(m * 0.4)];

// AI 실험실: 데이터 수집(40%) · 수집한 데이터를 AI에 적용(20%) · AI 프로그램 개발(40%)
export function ailabRubric(maxScore, { labels = 3, photos = 15 } = {}) {
  const max = Number(maxScore) || 0;
  const a = half(max * 0.4), b = half(max * 0.2), c = half(max - a - b);
  const [a1, a2, a3, a4] = steps(a), [b1, b2, b3] = steps(b), [c1, c2, c3, c4] = steps(c);
  return [
    { label: '데이터 수집하고 분류하기', max: a, levels: [
      { score: a1, desc: `레이블 ${labels}개 이상, 레이블마다 ${photos}장 이상 모았고 사진이 모두 레이블에 맞음` },
      { score: a2, desc: '모았으나 일부 사진이 레이블에 맞지 않거나 개수가 부족함' },
      { score: a3, desc: '사진은 모았으나 레이블로 나누지 못함' },
      { score: a4, desc: '수집하지 못함' }] },
    { label: '수집한 데이터를 AI에 적용하기', max: b, levels: [
      { score: b1, desc: '레이블과 AI 이름이 주제에 맞음' },
      { score: b2, desc: '분류는 했으나 주제와 맞지 않음' },
      { score: b3, desc: '분류하지 못함' }] },
    { label: 'AI 프로그램 개발하기', max: c, levels: [
      { score: c1, desc: '프로그램이 작동하고 정확도 80% 이상' },
      { score: c2, desc: '프로그램이 작동하고 정확도 60% 이상 80% 미만' },
      { score: c3, desc: '프로그램이 작동하고 정확도 60% 미만' },
      { score: c4, desc: '프로그램을 만들지 못함' }] },
  ];
}
