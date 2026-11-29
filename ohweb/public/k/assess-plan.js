// 평가 계획(PLATFORM-DESIGN §4.2·§8.27) — 계산만 하는 모듈. 브라우저(k/course.html)와 Node(tools/assess-plan)가 같이 쓴다.
// 데이터: assess_plans/{과목ID} = { areas:[영역], weeks:[주차], standards:[성취기준], cut:[90,80,70,60], affective:[…] }
//   영역 = { id, name, max, standards, when, task, methods, ai('allow'|'deny'), aiNote, items:[요소] }  또는 하위 영역 subs:[{ id, name, max, items }]
//   요소 = { id, name, points, essay, levels:[{ score, text }] }  또는 하위 요소 parts:[{ id, name, points, levels }] (요소 배점 = 하위 합)
// 기본점수 = 요소별 최저 수준의 합, 나올 수 있는 점수 = 수준 조합의 합, 논술형 비율 = 논술형 요소 배점 / 전체 만점.

export const subsOf = a => a.subs?.length ? a.subs : [{ id: a.id, name: a.name, max: a.max, items: a.items || [] }];
export const leavesOf = items => (items || []).flatMap(it => it.parts?.length ? it.parts.map(p => ({ ...p, essay: it.essay || p.essay, parent: it })) : [it]);
export const areaLeaves = a => subsOf(a).flatMap(s => leavesOf(s.items));
const scores = l => (l.levels || []).map(v => Number(v.score)).filter(Number.isFinite);
const minOf = l => scores(l).length ? Math.min(...scores(l)) : 0;
const maxOf = l => scores(l).length ? Math.max(...scores(l)) : 0;
const r1 = x => Math.round(x * 10) / 10;

export const baseOf = items => r1(leavesOf(items).reduce((s, l) => s + minOf(l), 0));
export const areaBase = a => r1(subsOf(a).reduce((s, x) => s + baseOf(x.items), 0));
export const areaTop = a => r1(areaLeaves(a).reduce((s, l) => s + maxOf(l), 0));
export const itemPoints = it => it.parts?.length ? r1(it.parts.reduce((s, p) => s + (Number(p.points) || 0), 0)) : Number(it.points) || 0;
export const essayPoints = a => r1(areaLeaves(a).filter(l => l.essay).reduce((s, l) => s + maxOf(l), 0));

// 나올 수 있는 점수(큰 것부터). 수준 조합을 다 더한다(0.5점 단위까지).
export function possibleScores(a) {
  let set = new Set([0]);
  for (const l of areaLeaves(a)) {
    const next = new Set();
    for (const s of set) for (const v of scores(l)) next.add(r1(s + v));
    if (next.size) set = next;
  }
  return [...set].sort((x, y) => y - x);
}

// 계획 전체 요약: 만점 합, 논술형 비율(%), 영역별 기본점수
export function planSummary(plan) {
  const areas = plan?.areas || [];
  const total = r1(areas.reduce((s, a) => s + (Number(a.max) || 0), 0));
  const essay = r1(areas.reduce((s, a) => s + essayPoints(a), 0));
  return { total, essay, essayPct: total ? r1(essay / total * 100) : 0, areas: areas.map(a => ({ id: a.id, base: areaBase(a), top: areaTop(a), essay: essayPoints(a) })) };
}

// 계획이 앞뒤가 맞는지: 영역 만점 = 요소 배점 합, 요소 배점 = 가장 높은 수준, 하위 영역 만점 합, 전체 100
export function planIssues(plan) {
  const out = [];
  const areas = plan?.areas || [];
  for (const a of areas) {
    const subs = subsOf(a);
    if (a.subs?.length) {
      const sum = r1(subs.reduce((s, x) => s + (Number(x.max) || 0), 0));
      if (sum !== Number(a.max)) out.push({ areaId: a.id, msg: `${a.name}: 하위 영역 만점 합 ${sum}점 ≠ 영역 만점 ${a.max}점` });
    }
    for (const s of subs) {
      const sum = r1((s.items || []).reduce((t, it) => t + itemPoints(it), 0));
      if (sum !== Number(s.max)) out.push({ areaId: a.id, msg: `${s.name}: 요소 배점 합 ${sum}점 ≠ 만점 ${s.max}점` });
      for (const l of leavesOf(s.items)) {
        if (!scores(l).length) out.push({ areaId: a.id, msg: `${l.name}: 수행 수준이 없습니다` });
        else if (maxOf(l) !== Number(l.points)) out.push({ areaId: a.id, msg: `${l.name}: 가장 높은 수준 ${maxOf(l)}점 ≠ 배점 ${l.points}점` });
      }
    }
  }
  const total = r1(areas.reduce((s, a) => s + (Number(a.max) || 0), 0));
  if (areas.length && total !== 100) out.push({ msg: `영역 만점 합이 ${total}점입니다(수행평가 100%면 100점)` });
  return out;
}

// 성취율(%) → 성취도. cut = [A, B, C, D] 하한
export const gradeOf = (pct, cut = [90, 80, 70, 60]) => pct >= cut[0] ? 'A' : pct >= cut[1] ? 'B' : pct >= cut[2] ? 'C' : pct >= cut[3] ? 'D' : 'E';

// 수행 수준 글 ↔ 목록. 한 줄에 "점수 설명" (같은 점수에 설명이 둘이면 두 줄)
export const levelsText = levels => (levels || []).map(v => `${v.score} ${v.text}`).join('\n');
export function parseLevels(text) {
  const out = [], bad = [];
  for (const line of String(text || '').split('\n').map(s => s.trim()).filter(Boolean)) {
    const m = line.match(/^(\d+(?:\.\d+)?)\s*(?:점)?\s*[|:·\-–]?\s*(.+)$/);
    if (m) out.push({ score: Number(m[1]), text: m[2].trim() }); else bad.push(line);
  }
  out.sort((x, y) => y.score - x.score);
  return { levels: out, bad };
}

export const weekLabel = w => w ? `${w.month}월 ${w.week}주` : '';
// 성취기준 코드 정리: "[9정03-05]", "9 03-05", "정[9 03-05]" → "9정03-05"
export function normStd(s) {
  const m = String(s).match(/(\d)\s*정?\s*(\d\d)\s*-\s*(\d\d)/);
  return m ? `${m[1]}정${m[2]}-${m[3]}` : String(s).trim();
}
export const parseStds = text => [...new Set((String(text || '').match(/\d\s*정?\s*\d\d\s*-\s*\d\d/g) || []).map(normStd))];
