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
