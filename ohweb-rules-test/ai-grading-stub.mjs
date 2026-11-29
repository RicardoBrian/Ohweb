#!/usr/bin/env node
// AI 채점 테스트용 가짜 claude: 프롬프트를 받아 [A#] 마다 점수를 돌려준다.
// 답에 "상자" 가 있으면 만점, "모름" 이면 flag. 받은 프롬프트는 AI_STUB_LOG 에 덧붙인다.
import { appendFileSync } from 'node:fs';
let s = ''; process.stdin.on('data', d => s += d); process.stdin.on('end', () => {
  if (process.env.AI_STUB_LOG) appendFileSync(process.env.AI_STUB_LOG, s + '\n=====\n');
  if (/## 과목: /.test(s)) { // 세특 초안: 학생 [A#] 마다 근거 E# 를 단 문장 둘(하나는 없는 근거 E99 도 붙여 걸러지나 본다)
    const items = s.split(/^### /m).slice(1).map(b => { const id = b.match(/^\[(A\d+)\]/)[1]; const ev = [...b.matchAll(/^(E\d+) /gm)].map(m => m[1]);
      return { id, sentences: [{ text: '변수의 쓰임을 상자에 비유하여 설명함.', ev: [ev[0], 'E99'] }, { text: '실생활 문제를 앱으로 해결하려는 태도가 보임.', ev: ev.slice(1, 2) }] }; });
    process.stdout.write(JSON.stringify({ is_error: false, structured_output: { items }, modelUsage: { 'stub-model': {} } })); return;
  }
  if (/## 평가: /.test(s)) { // 평가(수행 수준) 작업: [A#] 마다 c 요소를, 글에 "상자" 있으면 level 0, "모름"이면 flag
    const cs = [...s.matchAll(/^\[c(\d+)\]/gm)].map(m => Number(m[1]));
    const items = s.split(/^### /m).slice(1).map(b => { const id = b.match(/^\[(A\d+)\]/)[1]; return { id, crit: cs.map(c => ({ c, level: /상자/.test(b) ? 0 : 1, reason: '근거 답 2번.', flag: /모름/.test(b), flagReason: /모름/.test(b) ? '글이 짧다' : '' })) }; });
    process.stdout.write(JSON.stringify({ is_error: false, structured_output: { items }, modelUsage: { 'stub-model': {} } })); return;
  }
  const max = Number((s.match(/배점 (\d+)점/) || [])[1] || 0);
  const items = [...s.matchAll(/^\[(A\d+)\] (?:\(\d+자, 공백 포함[^)]*\) )?(.*)$/gm)].map(([, id, v]) => ({ id, score: /상자/.test(v) ? max + 5 : 3,
    reason: /상자/.test(v) ? '핵심어가 있다.' : '핵심어가 빠졌다.', flag: /모름/.test(v), flagReason: /모름/.test(v) ? '판단 어려움' : '' }));
  process.stdout.write(JSON.stringify({ is_error: false, structured_output: { items }, modelUsage: { 'stub-model': {} } }));
});
