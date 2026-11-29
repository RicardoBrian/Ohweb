// 시험 점수 확인 — 자동 확인(score-auto.js) 단위 테스트: 수준 설명 읽기·제안·스크래치 세기.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { countCond, levelForCount, levelForPct, scratchStats, ruleOf, autoCrit, autoAll, readAiaUse } from '../ohweb/public/score-auto.js';

const SENSOR = { label: '다양한 센서', max: 10, levels: [{ score: 10, desc: '블록에서 쓴 센서 2개 이상' }, { score: 8, desc: '1개' }, { score: 6, desc: '화면에 놓기만 하고 블록에서 안 씀' }, { score: 4, desc: '0개' }] };
const PARTS = { label: '앱 개발 환경 요소', max: 15, levels: [15, 13, 11, 9, 7].map((score, i) => ({ score, desc: i ? `${4 - i}개` : '요소 4개 이상' })) };
const CHK = { label: '코드 작동', max: 15, checks: ['a', 'b', 'c', 'd', 'e'], levels: [{ score: 15, desc: '5개 충족' }, { score: 13, desc: '4개 충족' }, { score: 11, desc: '3개 충족' }, { score: 9, desc: '2개 충족' }, { score: 7, desc: '1개 이하' }] };
const ACC = { label: 'AI 프로그램 개발하기', max: 10, levels: [{ score: 10, desc: '프로그램이 작동하고 정확도 80% 이상' }, { score: 8, desc: '프로그램이 작동하고 정확도 60% 이상 80% 미만' }, { score: 6, desc: '프로그램이 작동하고 정확도 60% 미만' }, { score: 4, desc: '프로그램을 만들지 못함' }] };
const DATA = { label: '데이터 수집하고 분류하기', max: 10, levels: [{ score: 10, desc: '레이블 3개 이상, 레이블마다 15장 이상 모았고 사진이 모두 레이블에 맞음' }, { score: 8, desc: '모았으나 일부 사진이 레이블에 맞지 않거나 개수가 부족함' }, { score: 6, desc: '사진은 모았으나 레이블로 나누지 못함' }, { score: 4, desc: '수집하지 못함' }] };

test('수준 설명의 개수 조건', () => {
  assert.deepEqual(countCond('블록에서 쓴 센서 2개 이상'), { min: 2 });
  assert.deepEqual(countCond('1개 이하'), { max: 1 });
  assert.deepEqual(countCond('3개 충족'), { eq: 3 });
  assert.deepEqual(countCond('변수 두 가지 이상'), { min: 2 });
  assert.equal(countCond('화면에 놓기만 하고 블록에서 안 씀'), null);
});

test('개수 → 수준(높은 점수부터)', () => {
  assert.equal(levelForCount(SENSOR.levels, 3), 0);
  assert.equal(levelForCount(SENSOR.levels, 1), 1);
  assert.equal(levelForCount(SENSOR.levels, 0), 3);
  assert.equal(levelForCount(PARTS.levels, 6), 0);
  assert.equal(levelForCount(PARTS.levels, 2), 2);
  assert.equal(levelForCount(CHK.levels, 0), 4);
  assert.equal(levelForCount(CHK.levels, 4), 1);
});

test('정확도 → 수준', () => {
  assert.equal(levelForPct(ACC.levels, 85), 0);
  assert.equal(levelForPct(ACC.levels, 80), 0);
  assert.equal(levelForPct(ACC.levels, 79), 1);
  assert.equal(levelForPct(ACC.levels, 30), 2);
  assert.equal(levelForPct(ACC.levels, null), 3);
});

test('요소 → 자동 확인 규칙', () => {
  assert.equal(ruleOf(SENSOR, ['work', 'form']), 'app-sensor');
  assert.equal(ruleOf(PARTS, ['work']), 'app-parts');
  assert.equal(ruleOf(CHK, ['work']), 'checks');
  assert.equal(ruleOf(ACC, ['ailab']), 'ai-acc');
  assert.equal(ruleOf(DATA, ['ailab']), 'ai-data');
  assert.equal(ruleOf({ label: '수집한 데이터를 AI에 적용하기', levels: [] }, ['ailab']), null);
  assert.equal(ruleOf({ label: '데이터 수집', levels: [] }, ['work', 'form']), null); // 코랩은 자동 없음
  assert.equal(ruleOf({ label: '중첩 제어 구조' }, ['work']), 'sc-nest');
  assert.equal(ruleOf({ label: '실생활 문제 해결' }, ['work']), null);
});

test('앱 인벤터: 센서·요소', () => {
  const app = { sensors: ['Clock'], types: { Button: 3, Label: 1, Image: 1, VerticalArrangement: 1, Clock: 1 } };
  const s = autoCrit(SENSOR, 'app-sensor', { app });
  assert.equal(s.suggest, 1); assert.equal(s.checks[0].pass, true); assert.equal(s.checks[1].pass, null);
  const p = autoCrit(PARTS, 'app-parts', { app });
  assert.equal(p.suggest, 0); // Button·Label·Image·Clock = 4가지(배치 뺌)
  assert.equal(autoCrit(SENSOR, 'app-sensor', {}).suggest, null);
});

test('AI 실험실: 데이터 수집·정확도', () => {
  const project = { labels: [{ id: 'a', name: '사과' }, { id: 'b', name: '배' }, { id: 'c', name: '감' }], counts: { train: { a: 15, b: 20, c: 15 } }, published: true };
  assert.equal(autoCrit(DATA, 'ai-data', { ai: { project } }).suggest, 0);
  assert.equal(autoCrit(DATA, 'ai-data', { ai: { project: { ...project, counts: { train: { a: 15, b: 3, c: 15 } } } } }).suggest, 1);
  assert.equal(autoCrit(DATA, 'ai-data', { ai: { project: { ...project, counts: { train: {} } } } }).suggest, 3);
  assert.equal(autoCrit(ACC, 'ai-acc', { ai: { project, last: { pct: 70 } } }).suggest, 1);
  assert.equal(autoCrit(ACC, 'ai-acc', { ai: { project: null } }).suggest, 3);
});

test('확인 항목 체크 개수 → 수준, 체크 전엔 제안 없음', () => {
  const a = { criteria: [CHK] };
  assert.equal(autoAll(a, ['work'], {})[0].suggest, null);
  assert.equal(autoAll(a, ['work'], { ticks: [[0, 1, 2]] })[0].suggest, 2);
});

test('스크래치: 변수·연산자·반복·조건·중첩', () => {
  const blocks = {
    h: { opcode: 'event_whenflagclicked', next: 'f', parent: null, topLevel: true },
    f: { opcode: 'control_forever', next: null, parent: 'h', inputs: { SUBSTACK: [2, 'i'] } },
    i: { opcode: 'control_if', next: 'r', parent: 'f', inputs: { CONDITION: [2, 'g'], SUBSTACK: [2, 's'] } },
    g: { opcode: 'operator_gt', parent: 'i', inputs: { OPERAND1: [3, [12, '점수', 'v1'], [10, '']], OPERAND2: [1, [10, '5']] } },
    s: { opcode: 'data_changevariableby', parent: 'i', next: null, fields: { VARIABLE: ['점수', 'v1'] } },
    r: { opcode: 'control_repeat', parent: 'i', next: null, inputs: {} }, // 조건 뒤에 이어 붙음 — 반복 안이라 중첩
    t: { opcode: 'data_setvariableto', parent: null, topLevel: true, fields: { VARIABLE: ['시간', 'v2'] } },
    a: { opcode: 'operator_add', parent: null, topLevel: true },
  };
  const s = scratchStats({ targets: [{ isStage: true, blocks: {} }, { isStage: false, blocks }] });
  assert.equal(s.sprites, 1);
  assert.deepEqual(s.variables.sort(), ['시간', '점수']);
  assert.deepEqual(s.operators.sort(), ['add', 'gt']);
  assert.equal(s.loops, 2); assert.equal(s.ifs, 1);
  assert.equal(s.nested, 2); // if 는 forever 안, repeat 는 if 다음(이어 붙음)이지만 forever 안
  const v = autoCrit({ label: '변수 사용', levels: [{ score: 5, desc: '변수 두 가지 이상' }, { score: 3, desc: '한 가지' }] }, 'sc-var', { scratch: s });
  assert.equal(v.suggest, 0); assert.equal(v.checks[0].pass, true);
});

// 작은 zip 만들기(테스트용): [이름, 글, 압축?]
function zip(files) {
  const loc = [], cen = []; let off = 0;
  for (const [name, text, deflate] of files) {
    const n = Buffer.from(name), raw = Buffer.from(text), data = deflate ? deflateRawSync(raw) : raw;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(deflate ? 8 : 0, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(deflate ? 8 : 0, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    loc.push(h, n, data); cen.push(c, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...loc, cd, e]));
}

test('앱 인벤터 .aia: 놓은 센서와 블록에서 쓰는 센서', async () => {
  const scm = '#|\n$JSON\n' + JSON.stringify({ Properties: { $Type: 'Form', $Components: [{ $Type: 'Clock', $Name: 'Clock1' }, { $Type: 'VerticalArrangement', $Components: [{ $Type: 'AccelerometerSensor', $Name: 'A1' }, { $Type: 'Button', $Name: 'B1' }] }] } }) + '\n|#';
  const bky = '<xml><block type="component_event"><mutation component_type="Clock" is_generic="false" instance_name="Clock1" event_name="Timer"></mutation></block><block type="component_event"><mutation component_type="Button" instance_name="B1"></mutation></block></xml>';
  const u = await readAiaUse(zip([['youngandroidproject/project.properties', 'x', false], ['src/a/Screen1.scm', scm, true], ['src/a/Screen1.bky', bky, false]]));
  assert.deepEqual(u, { placed: ['AccelerometerSensor', 'Clock'], used: ['Clock'] });
  const app = { sensors: u.placed, usedSensors: u.used, types: {} };
  const r = autoCrit(SENSOR, 'app-sensor', { app });
  assert.equal(r.suggest, 1); // 쓰는 센서 1개
  assert.equal(r.checks[1].pass, false); // 놓기만 한 센서
  assert.equal(autoCrit(SENSOR, 'app-sensor', { app: { sensors: ['Clock'], usedSensors: [] } }).suggest, 2); // 놓기만 → 6점
  assert.equal(autoCrit(SENSOR, 'app-sensor', { app: { sensors: [], usedSensors: [] } }).suggest, 3);
});

test('스크래치 ⓐ 함수 안 반복 · ⓑ 반복 안 돌기에 나누기', () => {
  const blocks = {
    d: { opcode: 'procedures_definition', parent: null, next: 'r', topLevel: true },
    r: { opcode: 'control_repeat', parent: 'd', next: null, inputs: { SUBSTACK: [2, 'm'] } },
    m: { opcode: 'motion_movesteps', parent: 'r', next: 't' },
    t: { opcode: 'motion_turnright', parent: 'm', next: null, inputs: { DEGREES: [3, 'v', [4, '15']] } },
    v: { opcode: 'operator_divide', parent: 't', inputs: { NUM1: [1, [4, '360']], NUM2: [3, [12, '변의 개수', 'x'], [4, '']] } },
  };
  const s = scratchStats({ targets: [{ isStage: false, blocks }] });
  assert.equal(s.procLoop, true); assert.equal(s.turnDivide, true);
  const C = { label: '중첩 제어 구조', levels: [{ score: 10, desc: 'ⓐ, ⓑ 모두 했다' }, { score: 8, desc: 'ⓐ, ⓑ 중 하나만 했다' }, { score: 6, desc: '반복하기는 썼지만 ⓐ, ⓑ 모두 하지 못했다' }, { score: 4, desc: '반복하기를 쓰지 않았다' }] };
  assert.equal(ruleOf(C, ['work']), 'sc-ab');
  assert.equal(autoCrit(C, 'sc-ab', { scratch: s }).suggest, 0);
  assert.equal(autoCrit(C, 'sc-ab', { scratch: { ...s, turnDivide: false } }).suggest, 1);
  assert.equal(autoCrit(C, 'sc-ab', { scratch: { ...s, procLoop: false, turnDivide: false } }).suggest, 2);
  assert.equal(autoCrit(C, 'sc-ab', { scratch: { ...s, procLoop: false, turnDivide: false, loops: 0 } }).suggest, 3);
});
