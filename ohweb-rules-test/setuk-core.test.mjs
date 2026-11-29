// 세특 순수 함수(ohweb/public/setuk-core.js) — node --test setuk-core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { neisBytes, subjKey, setukId, jobId, bannedHits, splitSentences, similarity, overlaps, MAX_BYTES } from '../ohweb/public/setuk-core.js';

test('NEIS 바이트: 한글 3, ASCII 1, 줄바꿈 2', () => {
  assert.equal(neisBytes('가나'), 6);
  assert.equal(neisBytes('ab 1.'), 5);
  assert.equal(neisBytes('가\n나'), 8);
  assert.equal(neisBytes('가\r\n나'), 8);
  assert.equal(neisBytes('漢'), 3);
  assert.equal(neisBytes(null), 0);
  assert.equal(MAX_BYTES, 1500);
});
test('문서 ID', () => {
  assert.equal(subjKey('정보/AI 기초'), '정보AI기초');
  assert.equal(setukId('2026-2', '정보', 'S1'), '2026-2_정보_S1');
  assert.equal(jobId('2026-2', '정보', '한국중_1_3'), '2026-2_정보_한국중_1_3');
});
test('금지어: 대소문자 무시, 한 번씩', () => {
  assert.deepEqual(bannedHits('chatgpt 로 학원 숙제, 학원', ['ChatGPT', '학원', '대회']), ['ChatGPT', '학원']);
  assert.deepEqual(bannedHits('', ['학원']), []);
});
test('문장 나누기·비슷한 정도', () => {
  assert.deepEqual(splitSentences('하나임. 둘임!\n셋'), ['하나임.', '둘임!', '셋']);
  assert.equal(similarity('변수를 상자에 비유함', '변수를 상자에 비유함'), 1);
  assert.ok(similarity('변수를 상자에 비유함', '반복문을 사용함') < 0.2);
});
test('겹침: 같은·비슷한 긴 문장만, 짧은 문장은 무시', () => {
  const long = '변수의 쓰임을 상자에 비유하여 친구에게 설명함.';
  const o = overlaps({ A: long + ' 성실함.', B: '변수의 쓰임을 상자에 비유하여 친구들에게 설명함. 성실함.', C: '반복문으로 도형을 그리는 프로그램을 스스로 완성함.' });
  assert.deepEqual(o.A, [{ sentence: long, with: ['B'] }]);
  assert.equal(o.B.length, 1);
  assert.equal(o.C, undefined);
});
test('기재 요령 검사: 이름·점수·문체·글자·띄어쓰기', async () => {
  const { styleIssues } = await import('../ohweb/public/setuk-core.js');
  const types = (t, o) => styleIssues(t, o).map(x => x.type + ':' + x.text);
  assert.deepEqual(types('반복문을 스스로 완성함. 친구에게 설명해 줌.', { names: ['김하늘'] }), []);
  assert.deepEqual(types('김하늘 학생은 반복문을 잘 씀.', { names: ['김하늘', '이도윤', '하'] }), ['name:김하늘']);
  assert.deepEqual(types('수행평가에서 25점 만점을 받음. 성취도 A임. 반에서 1등임.'), ['score:25점', 'score:성취도 A', 'score:1등']);
  assert.deepEqual(types('5점검을 거쳐 3회 고침.'), []); // '점검'·'회'는 점수가 아님
  assert.deepEqual(types('변수를 잘 이해했다. 설명을 잘해요. 끝까지 고침.'), ['ending:변수를 잘 이해했다.', 'ending:설명을 잘해요.']);
  assert.deepEqual(types('발표를 잘함 👍\t끝.'), ['char:👍 탭']);
  assert.deepEqual(types('반복문을  씀.'), ['space:1곳']);
});
test('겹침: only 로 고른 학생이 낀 짝만', () => {
  const long = '변수의 쓰임을 상자에 비유하여 친구에게 설명함.';
  const o = overlaps({ A: long, B: long, C: long }, 0.6, new Set(['A']));
  assert.deepEqual(o.A, [{ sentence: long, with: ['B', 'C'] }]);
  assert.deepEqual(o.B, [{ sentence: long, with: ['A'] }]);
});
