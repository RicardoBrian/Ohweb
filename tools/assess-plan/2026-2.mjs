// 2026학년도 2학기 정보과 교수·학습 및 평가 운영 계획 → kaká 평가 계획(assess_plans) (PLATFORM-DESIGN §4.2·§8.27)
//   node tools/assess-plan/2026-2.mjs            → 확인만(기본점수·산출가능점수가 계획서와 같은지, 차시 주차 맞춤)
//   node tools/assess-plan/2026-2.mjs --apply    → assess_plans/{과목} 쓰기 + 차시에 주차(weekId)·성취기준 넣기
//   --txt <계획서 글자 파일>  (기본 ~/code/Ohweb-backups/plans/2026-2-정보과-평가운영계획.txt)
// 영역·요소·수준·주차는 계획서를 읽고 손으로 옮겼다(2026-11-29). 성취기준별 A~E 문장만 글자 파일에서 뽑는다.
// 이미 계획이 있으면 덮어쓰지 않는다(--force 로만). 화면에서 고친 것을 지키기 위해.
import { homedir } from 'node:os';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getDoc, queryEq, commitUpdates, commitRaw, toValue, DOCS_ROOT } from '../exam-grading/firestore.mjs';
import { areaBase, possibleScores, planIssues, planSummary, normStd } from '../../ohweb/public/k/assess-plan.js';

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APPLY = process.argv.includes('--apply'), FORCE = process.argv.includes('--force');
const TXT = arg('--txt') || path.join(homedir(), 'code/Ohweb-backups/plans/2026-2-정보과-평가운영계획.txt');
const SOURCE = '2026학년도 2학기 정보과 교수·학습 및 평가 운영 계획';

// ── 성취기준별 성취수준(계획서 3-가) 뽑기 ──
const lines = readFileSync(TXT, 'utf8').split('\n');
const tidy = s => s.replace(/\s+,\s*/g, ' ').replace(/,\s*\./g, '.').replace(/\s+\./g, '.').replace(/\s{2,}/g, ' ').trim();
function parseStandards(from, to) {
  const out = [];
  let cur = null, lv = null;
  const skip = l => /^=====PAGE=====|^- \d+ -$|^성취기준 성취기준별 성취수준$|^학년\d\) \d$/.test(l.trim());
  for (const raw of lines.slice(from - 1, to)) {
    const l = raw.trim();
    if (!l || skip(l)) continue;
    const m = l.match(/^정 (.*)\[9 (\d\d)-(\d\d)\]\s*(.*)$/);
    if (m) { cur = { code: `9정${m[2]}-${m[3]}`, text: m[1] + m[4], levels: {} }; out.push(cur); lv = null; continue; }
    const g = l.match(/^([A-E])(?:\s+(.*))?$/);
    if (g && cur) { lv = g[1]; cur.levels[lv] = g[2] || ''; continue; }
    if (!cur) continue;
    if (lv) cur.levels[lv] += l; else cur.text += l;
  }
  for (const s of out) { s.text = tidy(s.text); for (const k in s.levels) s.levels[k] = tidy(s.levels[k]); }
  return out;
}
const std1 = parseStandards(550, 785), std2 = parseStandards(786, 872);
// 쪽이 넘어가며 섞인 곳(9정03-07: 성취기준 뒷부분이 A 문장 사이에 끼었다) 바로잡기
const s0307 = std1.find(s => s.code === '9정03-07');
if (s0307) {
  s0307.text = '프로그램 작성에서 함수를 활용하고 프로그램 수행 결과를 디버거로 분석하여 오류를 수정한다.';
  s0307.levels.A = s0307.levels.A.replace(/디버거로 분석하여 오류를 수정한\s*다\.\s*/, '');
}

// ── 영역 · 요소 · 수행 수준 (계획서 4·6) ──
const L = (...pairs) => { const o = []; for (let i = 0; i < pairs.length; i += 2) o.push({ score: pairs[i], text: pairs[i + 1] }); return o; };
const it = (id, name, points, levels, extra = {}) => ({ id, name, points, essay: false, levels, ...extra });

const AREAS1 = [
  { id: 'a1', name: '문제를 해결하는 프로그래밍하기', max: 25, standards: ['9정03-05', '9정03-06'], when: { month: 9, week: 3 },
    task: '데이터를 저장하고 적용하여 다양한 문제를 해결하는 프로그램 개발하기', methods: ['포트폴리오'], ai: 'deny', aiNote: '',
    items: [
      it('a1e1', '데이터를 순차적으로 저장하고 활용하기', 5, L(5, '두 가지 변수를 활용하여 데이터를 순차적으로 저장하고 문제 해결에 적합하게 적용함', 4, '한 가지 변수를 활용하여 데이터를 순차적으로 저장하고 문제 해결에 적합하게 적용함', 4, '두 가지 변수를 활용하여 데이터를 순차적으로 저장하였으나 문제 해결에 적합하게 적용하지 못함', 3, '한 가지 변수를 활용하여 데이터를 순차적으로 저장하였으나 문제 해결에 적합하게 적용하지 못함', 2, '데이터를 순차적으로 저장하지 못함')),
      it('a1e2', '문제 해결에 적합한 연산 활용하기', 5, L(5, '문제 해결에 적합한 연산자 두 가지를 사용함', 3, '문제 해결에 적합한 연산자 한 가지를 사용함', 1, '문제 해결에 적합한 연산자를 사용하지 못함')),
      it('a1e3', '문제 해결에 적합한 제어 구조 활용하기', 15, L(15, '중첩 제어 구조를 활용하여 문제를 해결하는 프로그램을 작성함', 13, '반복 구조, 선택 구조를 모두 활용하여 문제를 해결하는 프로그램을 작성함', 11, '반복 구조, 선택 구조를 모두 활용하여 프로그램을 작성하였으나 프로그램이 문제를 해결하지 못함', 11, '반복 구조, 선택 구조 중 한 가지를 활용하여 문제를 해결하는 프로그램을 작성함', 9, '반복 구조, 선택 구조 중 한 가지를 활용하여 프로그램을 작성하였으나 프로그램이 문제를 해결하지 못함', 7, '제어 구조를 활용한 프로그램을 작성하지 못함')),
    ], planBase: 10, planScores: '25 24 23 22 21 20 19 18 17 16 15 14 13 12 11 10 9' },
  { id: 'a2', name: '다양한 학문 분야의 문제를 해결하는 프로그래밍하기', max: 30, standards: ['9정03-04', '9정03-06', '9정03-09'], when: { month: 10, week: 2 },
    task: '알고리즘을 설계하여 다양한 학문 분야의 문제를 해결하는 프로그램 개발하기', methods: ['논술', '포트폴리오'], ai: 'deny', aiNote: '',
    items: [
      it('a2e1', '다양한 학문 분야의 문제를 해결하는 알고리즘 설계하기', 10, L(10, '알고리즘의 네 가지 조건을 만족하고 다양한 학문 분야의 문제를 해결하는 알고리즘을 설계함', 8, '알고리즘의 조건 중 세 가지 조건을 만족하고 다양한 학문 분야의 문제를 해결하는 알고리즘을 설계함', 6, '알고리즘의 조건 중 두 가지 조건을 만족하고 다양한 학문 분야의 문제를 해결하는 알고리즘을 설계함', 4, '알고리즘의 조건 중 한 가지 조건을 만족하고 다양한 학문 분야의 문제를 해결하는 알고리즘을 설계함', 2, '다양한 학문 분야의 문제를 해결하는 알고리즘을 설계하지 못함'), { essay: true }),
      it('a2e2', '문제 해결에 필요한 중첩 제어 구조 활용하기', 10, L(10, '문제 해결에 적합한 중첩 제어 구조를 두 가지 이상 사용함', 8, '문제 해결에 적합한 중첩 제어 구조를 한 가지 사용함', 6, '문제 해결에 적합한 제어 구조를 사용하였으나 중첩 제어 구조를 사용하지 못함', 4, '문제 해결에 적합한 제어 구조를 사용하지 못함')),
      it('a2e3', '다양한 학문 분야의 문제 해결을 위한 소프트웨어 개발하기', 10, L(10, '두 가지 이상의 오브젝트를 활용하여 다양한 학문 분야의 문제를 해결하는 프로그램을 작성함', 8, '한 가지 오브젝트를 활용하여 다양한 학문 분야의 문제를 해결하는 프로그램을 작성함', 6, '다양한 학문 분야의 문제를 해결하는 프로그램을 작성했으나 문제를 해결하지 못함', 4, '다양한 학문 분야의 문제를 해결하는 프로그램을 작성하지 못함')),
    ], planBase: 10, planScores: '30 28 26 24 22 20 18 16 14 12 10 9' },
  { id: 'a3', name: '실생활 문제를 해결하는 인공지능 프로그램 개발하기', max: 25, standards: ['9정04-02', '9정04-03', '9정04-04'], when: { month: 11, week: 2 },
    task: '데이터를 수집하고 분류하여 실생활 문제를 해결하는 인공지능 프로그램 개발하기', methods: ['포트폴리오'], ai: 'deny', aiNote: '',
    items: [
      it('a3e1', '인공지능 학습에 필요한 데이터 수집하고 분류하기', 10, L(10, '인공지능 학습에 적합한 데이터를 수집하고 수집 결과를 레이블에 맞게 분류함', 8, '인공지능 학습에 적합한 데이터를 수집하고 수집 결과를 분류하였으나 레이블에 맞게 분류하지 못함', 6, '인공지능 학습에 적합한 데이터를 수집하였으나 수집 결과를 분류하지 못함', 4, '인공지능 학습에 적합한 데이터를 수집하지 못함')),
      it('a3e2', '수집한 데이터를 인공지능 시스템에 적용하기', 5, L(5, '수집한 데이터를 문제 해결에 적합하게 분류함', 3, '수집한 데이터를 분류했으나 문제 해결에 적합하지 않음', 1, '수집한 데이터를 분류하지 못함')),
      it('a3e3', '실생활 문제 해결을 위한 인공지능 소프트웨어 개발하기', 10, L(10, '실생활 문제를 해결하는 인공지능 프로그램을 개발하고 프로그램 결과가 정확도 70% 이상을 보임', 8, '실생활 문제를 해결하는 인공지능 프로그램을 개발하고 프로그램 결과가 정확도 50% 이상 70% 미만을 보임', 6, '실생활 문제를 해결하는 인공지능 프로그램을 개발하고 프로그램 결과가 정확도 50% 미만을 보임', 4, '실생활 문제를 해결하는 인공지능 프로그램을 개발하지 못함')),
    ], planBase: 9, planScores: '25 23 21 19 17 15 13 11 9 8' },
  { id: 'a4', name: '인공지능 윤리문제 해결방안 서술하기', max: 20, standards: ['9정04-05'], when: { month: 12, week: 1 },
    task: '인공지능 학습에 필요한 데이터를 수집하고 활용하는 과정에서 발생하는 윤리적인 문제 해결 방안 글쓰기', methods: ['논술'], ai: 'deny', aiNote: '',
    items: [
      it('a4e1', '인공지능 학습에 필요한 데이터를 수집하는 과정에서 발생하는 윤리 문제 해결 방안 서술하기', 10, null, { essay: true, parts: [
        { id: 'a4e1p1', name: '윤리 문제 찾기', points: 2, levels: L(2, '인공지능 학습에 필요한 데이터를 수집하는 과정에서 발생하는 윤리 문제를 찾음', 1, '인공지능 학습에 필요한 데이터를 수집하는 과정에서 발생하는 윤리 문제를 찾지 못함') },
        { id: 'a4e1p2', name: '해결 방안 서술하기', points: 8, levels: L(8, '인공지능 학습에 필요한 데이터를 수집하는 과정에서 발생하는 윤리 문제에 대해 실현 가능한 해결 방안 세 가지를 정확하게 서술함', 7, '인공지능 학습에 필요한 데이터를 수집하는 과정에서 발생하는 윤리 문제에 대해 실현 가능한 해결 방안 두 가지를 정확하게 서술함', 6, '인공지능 학습에 필요한 데이터를 수집하는 과정에서 발생하는 윤리 문제에 대해 실현 가능한 해결 방안 한 가지를 정확하게 서술함', 5, '인공지능 학습에 필요한 데이터를 수집하는 과정에서 발생하는 윤리 문제에 대한 해결 방안 세 가지를 서술함', 4, '인공지능 학습에 필요한 데이터를 수집하는 과정에서 발생하는 윤리 문제에 대한 해결 방안 두 가지를 서술함', 3, '인공지능 학습에 필요한 데이터를 수집하는 과정에서 발생하는 윤리 문제에 대한 해결 방안을 서술하지 못함') }] }),
      it('a4e2', '인공지능 학습에 필요한 데이터를 활용하는 과정에서 발생하는 윤리 문제 해결 방안 서술하기', 10, null, { essay: true, parts: [
        { id: 'a4e2p1', name: '윤리 문제 찾기', points: 2, levels: L(2, '인공지능 활용 과정에서 발생하는 윤리 문제를 찾음', 1, '인공지능 활용 과정에서 발생하는 윤리 문제를 찾지 못함') },
        { id: 'a4e2p2', name: '해결 방안 서술하기', points: 8, levels: L(8, '인공지능 활용 과정에서 발생하는 윤리 문제에 대해 실현 가능한 해결 방안 세 가지를 정확하게 서술함', 7, '인공지능 활용 과정에서 발생하는 윤리 문제에 대해 실현 가능한 해결 방안 두 가지를 정확하게 서술함', 6, '인공지능 활용 과정에서 발생하는 윤리 문제에 대해 실현 가능한 해결 방안 한 가지를 정확하게 서술함', 5, '인공지능 활용 과정에서 발생하는 윤리 문제에 대한 해결 방안 세 가지를 서술함', 4, '인공지능 활용 과정에서 발생하는 윤리 문제에 대한 해결 방안 두 가지를 서술함', 3, '인공지능 활용 과정에서 발생하는 윤리 문제에 대한 해결 방안을 서술하지 못함') }] }),
    ], planBase: 8, planScores: '20 19 18 17 16 15 14 13 12 11 10 9 8 7' },
];

const ALGO2 = what => L(10, `알고리즘의 네 가지 요소를 모두 적용하여 ${what} 알고리즘을 서술함`, 8, `알고리즘의 세 가지 요소를 적용하여 ${what} 알고리즘을 서술함`, 6, `알고리즘의 두 가지 요소를 적용하여 ${what} 알고리즘을 서술함`, 4, `알고리즘의 한 가지 요소를 적용하여 ${what} 알고리즘을 서술함`);
const APPEL = () => L(15, '앱 개발 환경에서 제공하는 요소 네 가지를 활용하여 앱을 제작함', 13, '앱 개발 환경에서 제공하는 요소 세 가지를 활용하여 앱을 제작함', 11, '앱 개발 환경에서 제공하는 요소 두 가지를 활용하여 앱을 제작함', 9, '앱 개발 환경에서 제공하는 요소 한 가지를 활용하여 앱을 제작함', 7, '앱 개발 환경에서 제공하는 요소를 활용하여 앱을 제작하지 못함');
const AREAS2 = [
  { id: 'b1', name: '문제를 해결하는 프로그래밍하기', max: 30, standards: ['9정03-04', '9정03-06', '9정03-08'], when: { month: 9, week: 3 },
    task: '다양한 문제를 해결하는 프로그램 개발하기', methods: ['논술', '포트폴리오'], ai: 'deny', aiNote: '',
    items: [
      it('b1e1', '문제 해결에 적합한 알고리즘 서술하기', 10, [...ALGO2('문제를 해결하는'), { score: 2, text: '문제 해결에 적합한 알고리즘을 서술하지 못함' }], { essay: true }),
      it('b1e2', '중첩 제어 구조를 활용한 프로그램 작성하기', 15, L(15, '중첩 제어 구조 두 개를 적용하여 프로그램을 작성함', 13, '중첩 제어 구조 한 개를 적용하여 프로그램을 작성함', 11, '반복 구조, 선택 구조를 모두 적용하여 프로그램을 작성하였으나 중첩 제어 구조를 적용하지 못함', 9, '반복 구조, 선택 구조 중 한 가지를 적용하여 프로그램을 작성하였으나 중첩 제어 구조를 적용하지 못함', 7, '제어 구조를 활용한 프로그램을 작성하지 못함')),
      it('b1e3', '실생활 문제를 해결하는 프로그램 작성하기', 5, L(5, '실생활 문제를 해결하는 프로그램을 작성함', 3, '주어진 문제를 해결하는 프로그램을 작성하였으나 실생활 문제를 해결하는 프로그램을 작성하지 못함', 1, '문제를 해결하는 프로그램을 작성하지 못함')),
    ], planBase: 10, planScores: '30 28 26 24 22 20 18 16 14 12 10 9' },
  { id: 'b2', name: '문제를 해결하는 앱 프로그래밍하기', max: 30, standards: ['9정01-03', '9정03-04', '9정03-08'], when: { month: 10, week: 3 },
    task: '다양한 문제를 해결하는 앱 제작하기', methods: ['논술', '포트폴리오'], ai: 'deny', aiNote: '',
    items: [
      it('b2e1', '앱 개발을 위한 알고리즘 서술하기', 10, [...ALGO2('앱을 개발하는'), { score: 2, text: '앱을 개발하는 알고리즘을 서술하지 못함' }], { essay: true }),
      it('b2e2', '앱 개발 환경에서 제공하는 다양한 요소를 활용한 앱 프로그래밍하기', 15, APPEL()),
      it('b2e3', '문제를 해결하는 앱 프로그래밍하기', 5, L(5, '주어진 문제를 해결하는 앱을 제작함', 3, '문제를 해결하는 앱을 제작함', 1, '문제를 해결하는 앱을 제작하지 못함')),
    ], planBase: 10, planScores: '30 28 26 24 22 20 18 16 14 12 10 9' },
  { id: 'b3', name: '실생활 앱 프로그래밍 프로젝트', max: 40, standards: ['9정01-03', '9정03-08', '9정05-02'], when: { month: 11, week: 4 },
    task: '실생활 문제를 해결하는 앱을 제작하고 개발 과정에서 발생할 수 있는 윤리 문제 해결 방법 서술하기', methods: ['논술', '포트폴리오'], ai: 'deny', aiNote: '',
    subs: [
      { id: 'b3s1', name: '앱 프로그래밍하기', max: 30, items: [
        it('b3e1', '다양한 센서를 활용한 앱 프로그래밍하기', 10, L(10, '센서를 활용한 요소를 세 가지 이상 적용한 앱을 제작함', 8, '센서를 활용한 요소를 두 가지 적용한 앱을 제작함', 6, '센서를 활용한 요소를 한 가지 적용한 앱을 제작함', 4, '센서를 활용한 앱을 제작하지 못함')),
        it('b3e2', '앱 개발 환경에서 제공하는 다양한 요소를 활용한 앱 프로그래밍하기', 15, APPEL()),
        it('b3e3', '실생활 문제를 해결하는 앱 프로그래밍하기', 5, L(5, '실생활 문제를 해결하는 앱을 제작함', 3, '주어진 문제를 해결하는 앱을 제작하였으나 실생활 문제를 해결하는 앱을 제작하지 못함', 1, '문제를 해결하는 앱을 제작하지 못함')),
      ], planBase: 12 },
      { id: 'b3s2', name: '윤리 문제 서술하기', max: 10, items: [
        it('b3e4', '앱을 개발하는 과정에서 발생할 수 있는 윤리 문제 서술하기', 3, L(3, '자신이 개발한 앱에 적합한 앱을 개발하는 과정에서 발생할 수 있는 윤리 문제를 서술함', 2, '앱을 개발하는 과정에서 발생할 수 있는 윤리 문제를 서술하였으나 자신이 개발한 앱에 적합한 문제를 서술하지 못함', 1, '앱을 개발하는 과정에서 발생할 수 있는 윤리 문제를 서술하지 못함'), { essay: true }),
        it('b3e5', '앱을 개발하는 과정에서 발생할 수 있는 윤리 문제 해결 방법 서술하기', 7, L(7, '앱을 개발하는 과정에서 발생할 수 있는 윤리 문제를 해결하는 방법 두 가지를 서술함', 5, '앱을 개발하는 과정에서 발생할 수 있는 윤리 문제를 해결하는 방법 한 가지를 서술함', 3, '앱을 개발하는 과정에서 발생할 수 있는 윤리 문제를 해결하는 방법을 서술하지 못함'), { essay: true }),
      ], planBase: 4 },
    ], planBase: 16, planScores: '40 39 38 37 36 35 34 33 32 31 30 29 28 27 26 25 24 23 22 21 20 19 18 17 16 15 14' },
];

// ── 주차별 교수·학습 운영 계획(계획서 1) ──
const D = '디지털 기반 수업★', P = '문제 중심 학습', Q = '탐구학습', T = '토의·토론학습', C = '진로연계교육★';
const W = (month, week, unit, stds, methods, focus, assess = false) => ({ id: `w${month}-${week}`, month, week, unit, standards: stds.map(s => '9정' + s), methods, focus, assess });
const A1 = '알고리즘과 프로그래밍', AI = '인공지능', DC = '디지털 문화';
const WEEKS1 = [
  W(8, 3, A1, ['03-02', '03-04'], [P, D], '문제의 상태를 분석하는 과정을 이해했는지 평가하기'),
  W(8, 4, A1, ['03-05'], [P, Q, D], '프로그래밍 언어의 종류를 올바르게 구분할 수 있는지 평가하기'),
  W(9, 1, A1, ['03-06'], [P, Q, D], '문제 상황에 맞는 연산자를 활용한 수식을 만들 수 있는지 평가하기'),
  W(9, 2, A1, ['03-07'], [P, Q, D], '함수를 사용하는 이유를 이해하고 함수를 활용한 프로그램을 작성할 수 있는지 평가하기'),
  W(9, 3, A1, ['03-05', '03-06', '03-07'], [P, Q, D], '(수행평가) 프로그래밍 요소들을 올바르게 적용해 문제를 해결하는 프로그램을 작성했는지 평가하기', true),
  W(9, 4, A1, ['03-08'], [P, D, C], '실생활의 예를 통해 어려운 문제 상황에 알맞은 프로그램을 작성하고 디버깅을 통해서 프로그램을 완성할 수 있는지 평가하기'),
  W(10, 1, A1, ['03-08', '03-09'], [P, D], '실생활의 문제와 다양한 학문 분야의 문제를 해결하는 프로그램을 작성할 수 있는지 평가하기'),
  W(10, 2, A1, ['03-04', '03-06', '03-09'], [P, D], '(수행평가) 프로그래밍 요소들을 적용해 다양한 학문 분야의 문제를 해결하는 프로그램을 만들 수 있는지 평가하기', true),
  W(10, 3, AI, ['04-01'], [Q, D], '인공지능 소프트웨어를 구분할 수 있는지 평가하기'),
  W(10, 4, AI, ['04-02'], [Q, D], '데이터를 수집하고 분류하는 과정 평가하기'),
  W(10, 5, AI, ['04-03'], [P, D], '다양한 데이터를 수집하고 이를 인공지능 시스템에 적용할 수 있는지 평가하기'),
  W(11, 1, AI, ['04-03'], [P, D], '다양한 데이터를 수집하고 이를 인공지능 시스템에 적용할 수 있는지 평가하기'),
  W(11, 2, AI, ['04-02', '04-03', '04-04'], [P, D, C], '(수행평가) 다양한 데이터를 수집하여 실생활 문제를 해결하는 인공지능 프로그램을 작성할 수 있는지 평가하기', true),
  W(11, 3, AI, ['04-04'], [P, D], '문제 해결에 적합한 인공지능 시스템을 적용할 수 있는지 평가하기'),
  W(11, 4, AI, ['04-05'], [P, D], '인공지능 학습, 활용 과정에서 발생하는 윤리적인 문제를 찾을 수 있는지 평가하기'),
  W(12, 1, AI, ['04-05'], [P, D, '약물 및 사이버 중독 예방★'], '(수행평가) 인공지능 학습, 활용 과정에서 발생하는 윤리적인 문제를 찾고 이에 대한 현실적인 해결 방안을 서술할 수 있는지 평가하기', true),
  W(12, 2, DC, ['05-01'], [Q, D], '디지털 사회의 특성을 이해했는지 평가하기'),
  W(12, 3, DC, ['05-01'], [Q, D], '미래 사회의 직업의 변화를 이해했는지 평가하기'),
  W(12, 4, DC, ['05-02'], [Q, T, D], '디지털 사회에서 안전한 생활을 위한 규칙을 이해했는지 평가하기'),
  W(12, 5, DC, ['05-02'], [T, D], '디지털 사회에서 안전한 생활을 위한 규칙을 이해했는지 평가하기'),
  W(1, 1, DC, ['05-02'], [T, D], '디지털 사회에서 안전한 생활을 위한 규칙을 이해했는지 평가하기'),
];
const CS = '컴퓨팅 시스템', IC = '정보문화';
const WEEKS2 = [
  W(8, 3, A1, ['03-04'], [P, D], '문제의 핵심 요소를 찾고 이를 알고리즘으로 표현할 수 있는지 평가하기'),
  W(8, 4, A1, ['03-05'], [P, Q, D], '데이터를 저장하고 이를 활용할 수 있는지 평가하기'),
  W(9, 1, A1, ['03-06'], [P, D, '재난안전★'], '중첩 제어 구조를 활용한 프로그램을 작성할 수 있는지 평가하기'),
  W(9, 2, A1, ['03-06'], [P, Q, D], '중첩 제어 구조를 활용한 프로그램을 작성할 수 있는지 평가하기'),
  W(9, 3, A1, ['03-08'], [P, D], '(수행평가) 실생활 문제를 해결하는 프로그램의 알고리즘을 작성하고 이를 구현할 수 있는지 평가하기', true),
  W(9, 4, A1, ['01-03'], [Q, D, '사회정서교육(생명존중)★'], '앱 개발 환경에서 제공하는 다양한 요소를 활용할 수 있는지 평가하기'),
  W(10, 1, A1, ['01-03'], [P, Q, D, C], '앱 개발 환경에서 제공하는 다양한 요소를 활용할 수 있는지 평가하기'),
  W(10, 2, A1, ['01-03', '03-04', '03-08'], [P, Q, D], '앱 개발 환경에서 제공하는 다양한 요소를 활용해 프로그래밍할 수 있는지 평가하기'),
  W(10, 3, A1, ['01-03', '03-04', '03-08'], [P, D], '(수행평가) 앱 개발 환경에서 제공하는 다양한 요소를 활용해 주어진 문제를 해결하는 앱을 프로그래밍할 수 있는지 평가하기', true),
  W(10, 4, A1, ['01-03', '03-04', '03-08'], [P, Q, D], '실생활 문제를 해결하는 앱을 프로그래밍할 수 있는지 평가하기'),
  W(10, 5, A1, ['05-02'], [P, D, C], '실생활 문제를 해결하는 앱을 프로그래밍할 수 있는지 평가하기'),
  W(11, 1, A1, ['01-03', '03-08'], [P, Q, D, '재난안전★'], '다양한 센서를 활용한 앱을 프로그래밍할 수 있는지 평가하기'),
  W(11, 2, A1, ['01-03', '03-08'], [P, D], '센서를 활용한 앱을 프로그래밍할 수 있는지 평가하기'),
  W(11, 3, A1, ['05-02', '01-03', '03-08'], [P, Q, D], '앱을 개발하는 과정에서 발생할 수 있는 윤리적 문제와 이를 해결하는 해결방안을 찾을 수 있는지 평가하기'),
  W(11, 4, A1, ['05-02', '01-03', '03-08'], [P, D], '(수행평가) 앱을 개발하는 과정에서 발생할 수 있는 윤리적 문제와 이를 해결하는 해결방안을 서술할 수 있는지 평가하기', true),
  W(12, 1, CS, ['01-03'], [P, Q, D], '피지컬 컴퓨팅 시스템의 동작 원리를 이해하고 있는지 평가하기'),
  W(12, 2, CS, ['01-03'], [Q, D], '피지컬 컴퓨팅 시스템을 활용한 앱을 제작하고 이를 평가하기'),
  W(12, 3, CS, ['01-03'], [Q, D, '생활안전★'], '사물인터넷의 원리를 이해하고 있는지 평가하기'),
  W(12, 4, CS, ['01-03', '03-08'], [P, Q, D], '센서와 피지컬 컴퓨팅 장치를 활용한 앱을 제작할 수 있는지 평가하기'),
  W(12, 5, CS, ['01-03', '03-08'], [P, D], '센서와 피지컬 컴퓨팅 장치를 활용한 앱을 제작할 수 있는지 평가하기'),
  W(1, 1, IC, ['05-02'], [Q, D], '정보 사회에서 지켜야 할 디지털 윤리에 대해서 이해하고 있는지 평가하기'),
];

// ── 정의적 능력 평가(계획서 7) — 점수가 아니라 기록(§5) ──
const AFF1 = [
  { name: '인공지능 윤리', standards: ['9정04-03'], from: { month: 10, week: 5 }, to: { month: 11, week: 1 }, method: '관찰 및 면담: 인공지능에 데이터를 학습시키는 과정에서 인공지능 윤리를 정의적으로 이해하고 실천할 수 있는지 평가한다.' },
  { name: '정보 윤리', standards: ['9정05-02'], from: { month: 12, week: 4 }, to: { month: 1, week: 1 }, method: '관찰 및 면담: 디지털 공간에서 지켜야 할 것들에 대해서 정의적으로 이해하고 실천할 수 있는지 평가한다.' },
];
const AFF2 = [
  { name: '데이터 윤리', standards: ['9정03-05'], from: { month: 10, week: 4 }, to: { month: 10, week: 5 }, method: '관찰 및 면담: 앱을 개발하기 위해 필요한 데이터를 수집하는 과정에서 데이터 윤리를 정의적으로 이해하고 실천할 수 있는지 평가한다.' },
  { name: '앱 프로그래밍 윤리', standards: ['9정05-02'], from: { month: 11, week: 3 }, to: { month: 11, week: 4 }, method: '관찰 및 면담: 앱을 개발하고 이를 활용하는 과정에서 앱 개발 윤리를 정의적으로 이해하고 실천할 수 있는지 평가한다.' },
];

// ── 지금 있는 차시 → 주차(Claude가 차시 문서를 읽고 맞춤, 2026-11-29) ──
const LESSON_WEEK = {
  BWlWY7L3740zvSTOFYHB: { '도형펜슬': 'w9-1', '반짝반짝 빗자루': 'w9-2', '도형펜슬 수행평가': 'w9-3',
    '인공지능 기술: 컴퓨터 비전': 'w10-3', '표정 분류 AI 만들기: 데이터의 종류·질·양': 'w10-4', '표정 분류 AI로 블록 코딩하기': 'w10-5', '인공지능 프로그램 만들기 수행평가 안내': 'w11-2',
    '우리모둠 ai모델 만들기': 'w11-3', 'AI 모델 만들기: 문장을 읽는 AI': 'w11-3', 'AI 모델 만들기: 손글씨 숫자 맞히기': 'w11-3',
    'AI 윤리 쟁점 사례 찾기': 'w11-4', '인공지능 윤리 문제 유형 연습 해설': 'w12-1' },
  'mig-2026-2-app': { 'O/X 퀴즈 앱 만들기': 'w10-2', 'O/X 퀴즈 앱 수행평가': 'w10-3', '폭탄 돌리기 앱 만들기': 'w11-1', '폭탄 돌리기 앱 수행평가': 'w11-2', '내 앱 만들기': 'w11-4' },
};

const stdsFor = (all, codes) => all.filter(s => codes.includes(s.code));
const usedCodes = (areas, weeks, aff) => [...new Set([...areas.flatMap(a => a.standards), ...weeks.flatMap(w => w.standards), ...aff.flatMap(a => a.standards)])].map(normStd).sort();
const clean = a => { const { planBase, planScores, ...rest } = a; return { ...rest, ...(rest.subs ? { subs: rest.subs.map(({ planBase, ...s }) => s) } : {}) }; };
export const PLANS = [
  { courseId: 'BWlWY7L3740zvSTOFYHB', label: '1학년 정보', areas: AREAS1, weeks: WEEKS1, affective: AFF1, std: std1, essayPct: 30 },
  { courseId: 'mig-2026-2-app', label: '2학년 정보(앱 프로그래밍)', areas: AREAS2, weeks: WEEKS2, affective: AFF2, std: std2, essayPct: 30 },
];

let bad = 0;
const check = (cond, msg) => { if (!cond) { bad++; console.log('❌ ' + msg); } };
const writes = [];
for (const P of PLANS) {
  const codes = usedCodes(P.areas, P.weeks, P.affective);
  const standards = stdsFor(P.std, codes);
  check(standards.length === codes.length, `${P.label}: 성취수준 못 찾은 성취기준 ${codes.filter(c => !P.std.some(s => s.code === c)).join(', ')}`);
  for (const s of standards) check('ABCDE'.split('').every(k => s.levels[k]?.length > 10), `${P.label} ${s.code}: A~E 문장 빠짐`);
  const plan = { courseId: P.courseId, source: SOURCE, cut: [90, 80, 70, 60], areas: P.areas.map(clean), weeks: P.weeks, standards, affective: P.affective };
  for (const a of P.areas) {
    const base = areaBase(a);
    check(base === a.planBase, `${P.label} ${a.name}: 기본점수 ${base} ≠ 계획서 ${a.planBase}`);
    for (const s of a.subs || []) check(areaBase({ items: s.items }) === s.planBase, `${s.name}: 기본점수 ≠ 계획서 ${s.planBase}`);
    // 계획서 산출가능점수 = 조합 + 최하점(기본점수−1, 하위 영역마다). kaká는 최하점을 안 쓰므로(§4.1) 조합만 비교
    const lowest = a.subs ? a.subs.length : 1;
    const plan = a.planScores.split(' ').map(Number).filter(x => x >= a.planBase);
    const ours = possibleScores(a);
    check(JSON.stringify(plan) === JSON.stringify(ours), `${P.label} ${a.name}: 나올 수 있는 점수 ${ours.join(' ')} ≠ 계획서 ${plan.join(' ')} (최하점 ${lowest}개 뺌)`);
    console.log(`  ${P.label} · ${a.name} ${a.max}점 · 기본 ${base} · 조합 ${ours.length}가지`);
  }
  const sum = planSummary(plan);
  check(sum.total === 100, `${P.label}: 만점 합 ${sum.total}`);
  check(sum.essayPct === P.essayPct, `${P.label}: 논술형 ${sum.essayPct}% ≠ 계획서 ${P.essayPct}%`);
  for (const i of planIssues(plan)) check(false, `${P.label}: ${i.msg}`);
  console.log(`${P.label}: 영역 ${plan.areas.length} · 주차 ${plan.weeks.length} · 성취기준 ${standards.length} · 논술형 ${sum.essayPct}%`);

  const existing = await getDoc(`assess_plans/${P.courseId}`);
  if (existing && !FORCE) console.log(`  이미 평가 계획이 있음 — 건너뜀(--force 로 덮어쓰기)`);
  else writes.push({ path: `assess_plans/${P.courseId}`, data: { ...plan, updatedAt: new Date() } });
  const lessons = await queryEq('course_lessons', { courseId: P.courseId });
  const map = LESSON_WEEK[P.courseId] || {};
  for (const l of lessons) {
    const wid = map[l.name];
    if (!wid) { console.log(`  차시 주차 없음: ${l.name}`); continue; }
    const w = P.weeks.find(x => x.id === wid);
    check(!!w, `${l.name}: 주차 ${wid} 없음`);
    if (l.weekId === wid && l.standards?.length) continue;
    writes.push({ path: `course_lessons/${l.id}`, data: { weekId: wid, standards: l.standards?.length ? l.standards : w.standards }, mask: ['weekId', 'standards'] });
    console.log(`  ${l.name} → ${w.month}월 ${w.week}주 ${w.standards.join(', ')}`);
  }
}
if (bad) { console.log(`\n계획서와 다른 곳 ${bad}건 — 쓰지 않음`); process.exit(1); }
if (!APPLY) { console.log(`\n확인 끝 — 쓸 문서 ${writes.length}개 (--apply 로 씀)`); process.exit(0); }
// 평가 계획은 새 문서(통째로 씀), 차시는 weekId·standards 만 고친다
const plans = writes.filter(w => w.path.startsWith('assess_plans/'));
await commitRaw(plans.map(w => ({ update: { name: `${DOCS_ROOT}/${w.path}`, fields: Object.fromEntries(Object.entries(w.data).map(([k, v]) => [k, v instanceof Date ? { timestampValue: v.toISOString() } : toValue(v)])) } })));
await commitUpdates(writes.filter(w => !w.path.startsWith('assess_plans/')));
console.log(`\n${writes.length}개 문서를 썼습니다.`);
