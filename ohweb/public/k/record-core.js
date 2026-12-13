// 학생 기록장 공통(화면 없음) — PLATFORM-DESIGN §5.4·§8.29. k/record.html 과 테스트가 같이 쓴다.
// 원칙(§5.2): 기록을 복사해 쌓지 않는다. 흩어진 원천을 읽어 학생 한 명 × 과목 타임라인으로 묶을 뿐이다.
import { normStd, parseStds } from './assess-plan.js?v=1201';

const txt = v => String(v ?? '').trim();
const cut = (s, n = 400) => { const t = txt(s).replace(/\s+/g, ' '); return t.length > n ? t.slice(0, n) + '…' : t; };

// Firestore Timestamp · ISO 글자 · 숫자 → ms (없으면 0)
export function toMs(v) {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  const t = Date.parse(v); return Number.isFinite(t) ? t : 0;
}
// 학기 'YYYY-S' → 한국 시각 [시작, 끝) ms. 1학기 3~7월, 2학기 8월~다음 해 2월(obs-core termOf 와 같은 경계).
export function termRange(term) {
  const m = String(term || '').match(/^(\d{4})-([12])$/); if (!m) return [0, Infinity];
  const y = +m[1], kst = (yy, mm) => Date.UTC(yy, mm - 1, 1) - 9 * 3600000;
  return m[2] === '1' ? [kst(y, 3), kst(y, 8)] : [kst(y, 8), kst(y + 1, 3)];
}
export const courseTerm = c => `${c.year}-${c.semester}`;

// 외국어 글인가: 글자 중 한글이 적고(30% 미만) 다른 글자(라틴·키릴·한자)가 4개 이상.
export function isForeign(s) {
  const t = txt(s); if (!t) return false;
  const ko = (t.match(/[가-힣ㄱ-ㆎ]/g) || []).length;
  const other = (t.match(/[A-Za-zЀ-ӿ一-鿿]/g) || []).length;
  return other >= 4 && ko < (ko + other) * 0.3;
}
const stdsOf = v => [...new Set((Array.isArray(v) ? v : [v]).flatMap(x => parseStds(x)))];

// 원천 → 기록 줄 [{id, at, kind, title, text, sub, standards, foreign, ko, href}] (새것부터)
//  src: { course, lessons, plan, assessments, results:{asId:r}, notes:{asId:text}, examAnswers:[{asId,title,qTitle,value,score,maxScore,at}],
//         works, helps, obs, posts, qna:[{text,at}], labs:[{asId,project,stars,evals}], forms:[{label,q,a,at}] }
export function buildEntries(src) {
  const { course = {}, lessons = [], plan = null } = src;
  const L = Object.fromEntries(lessons.map(l => [l.id, l]));
  const lessonName = id => txt(L[id]?.name);
  const lessonStds = id => stdsOf(L[id]?.standards || []);
  const areaOf = Object.fromEntries((plan?.areas || []).filter(a => a.scoreId).map(a => [a.scoreId, a]));
  const out = [], add = e => { if (txt(e.text) || txt(e.title)) out.push({ standards: [], sub: '', ...e, foreign: !e.ko && e.free !== false && isForeign(e.text) }); };

  for (const a of src.assessments || []) {
    const r = (src.results || {})[a.id], area = areaOf[a.id], stds = area ? stdsOf(area.standards) : [];
    if (r) {
      const items = (r.items || []).filter(it => it && (it.score != null || txt(it.reason)))
        .map(it => `${txt(it.label)} ${it.score ?? '-'}/${it.max ?? ''}${txt(it.reason) ? ` — ${txt(it.reason)}` : ''}`);
      const text = [items.join('\n'), txt(r.memo) && `메모: ${txt(r.memo)}`, (r.deductions || []).length && `감점: ${r.deductions.map(d => d.label).join(', ')}`].filter(Boolean).join('\n');
      add({ id: 'sr_' + a.id, at: toMs(r.updatedAt) || toMs(a.date) || toMs(a.updatedAt), kind: '평가', free: false,
        title: `${txt(a.title)}${r.score != null ? ` · ${r.score}/${a.maxScore ?? ''}점` : ' · 채점 전'}`, text, standards: stds,
        sub: area ? `계획: ${txt(area.name)}` : '', href: `grade.html?a=${encodeURIComponent(a.id)}${r.classKey ? '&c=' + encodeURIComponent(r.classKey) : ''}&s=${encodeURIComponent(r.studentId || '')}` });
    }
    const n = (src.notes || {})[a.id];
    if (txt(n)) add({ id: 'sn_' + a.id, at: toMs(r?.updatedAt) || toMs(a.updatedAt), kind: '비고', title: `선생님 비고 · ${txt(a.title)}`, text: n, standards: stds });
  }
  for (const x of src.examAnswers || []) {
    const area = areaOf[x.asId];
    add({ id: 'ea_' + x.asId + '_' + (x.qIdx ?? x.qTitle), at: toMs(x.at), kind: '시험 답', title: `${txt(x.title)} — ${cut(x.qTitle, 60)}`,
      text: x.value, sub: x.score != null ? `${x.score}/${x.maxScore ?? ''}점${txt(x.feedback) ? ' · ' + cut(x.feedback, 160) : ''}` : '', standards: area ? stdsOf(area.standards) : [] });
  }
  for (const w of src.works || []) {
    if (w.courseId && course.id && w.courseId !== course.id) continue;
    const n = Number(w.saves) || 1, base = { id: 'w_' + w.lessonId + '_' + w.blockId, at: toMs(w.updatedAt), standards: lessonStds(w.lessonId), free: false,
      href: `work.html?lesson=${encodeURIComponent(w.lessonId)}` };
    const where = lessonName(w.lessonId);
    if (w.tool === 'quiz') add({ ...base, kind: '확인 문제', title: where, text: `${w.right ?? 0}/${w.total ?? 0} 맞힘${w.done != null && w.total && w.done < w.total ? ` (${w.done}개 풂)` : ''}` });
    else if (w.tool === 'python') add({ ...base, kind: '작업', title: `파이썬 · ${where}`, text: `저장 ${n}번, 실행 ${Number(w.runs) || 0}번, ${txt(w.code).split('\n').filter(l => l.trim()).length}줄` });
    else if (w.tool === 'scratch') add({ ...base, kind: '작업', title: `스크래치 · ${where}`, text: `블록 ${w.blocks || 0}, 스프라이트 ${w.sprites || 0}, 저장 ${n}번` });
    else if (w.tool === 'appinventor') { const s = w.stats || {}; add({ ...base, kind: '작업', title: `앱 인벤터 · ${where}`, text: `화면 ${s.screens || 0}, 컴포넌트 ${s.components || 0}, 블록 ${s.blocks || 0}${(s.sensors || []).length ? `, 센서 ${s.sensors.join(', ')}` : ''}, 제출 ${n}번` }); }
    else if (w.tool === 'colab') add({ ...base, kind: '작업', title: `코랩 · ${where}`, text: `노트북 제출 ${n}번` });
    else if (w.tool === 'answer') add({ ...base, kind: '학습지 답', title: where, text: cut(w.text, 160) });
    else if (w.tool === 'check') add({ ...base, kind: '학습지 점검', title: where, text: `체크 ${(w.checked || []).length}개` });
    else add({ ...base, kind: '작업', title: where, text: `저장 ${n}번` });
  }
  for (const h of src.helps || []) {
    if (h.courseId && course.id && h.courseId !== course.id) continue;
    add({ id: 'h_' + h.lessonId, at: toMs(h.at), kind: '도움 요청', title: lessonName(h.lessonId), free: false, standards: lessonStds(h.lessonId),
      text: `${Number(h.asks) || 1}번 요청${h.open ? ' · 아직 열림' : h.resolvedBy === 'student' ? ' · 스스로 취소' : ' · 해결'}` });
  }
  for (const o of src.obs || []) {
    add({ id: 'o_' + (o.id || o.at), at: toMs(o.at), kind: '관찰', title: o.affective ? `정의적 · ${txt(o.affective)}` : (txt(o.lessonName) || '수업 관찰'),
      text: [(o.tags || []).join(', '), txt(o.text)].filter(Boolean).join(' — '), standards: stdsOf(o.standards || []).concat(o.lessonId ? lessonStds(o.lessonId) : []).filter((v, i, s) => s.indexOf(v) === i),
      href: o.classKey ? `obs.html?class=${encodeURIComponent(o.classKey)}&stu=${encodeURIComponent(o.studentId || '')}` : '' });
  }
  for (const p of src.posts || []) {
    if (p.deleted) continue;
    const src0 = (p.srcLang || 'ko').toLowerCase().slice(0, 2), sfx = { zh: 'Zh', ru: 'Ru', en: 'En' }[src0];
    const orig = sfx ? [p['sub' + sfx], p['msg' + sfx]].filter(txt).join('\n') : [p.subKo, p.msgKo].filter(txt).join('\n');
    const ko = sfx ? [p.subKo, p.msgKo].filter(txt).join('\n') : '';
    add({ id: 'p_' + p.id, at: toMs(p.createdAt), kind: '게시판', title: txt(p.classTitle) || '정보 게시판', text: orig || [p.subKo, p.msgKo].filter(txt).join('\n'),
      ko, sub: (p.imgs || []).length ? `사진 ${p.imgs.length}장` : '' });
  }
  for (const m of src.qna || []) add({ id: 'q_' + (m.id || m.at), at: toMs(m.at), kind: '질문', title: '질문 게시판', text: m.text });
  for (const f of src.forms || []) add({ id: 'f_' + f.label + f.q, at: toMs(f.at), kind: '설문', title: `${txt(f.label)} — ${cut(f.q, 60)}`, text: f.a });
  for (const lab of src.labs || []) {
    const p = lab.project || {}, evs = lab.evals || [], last = evs[evs.length - 1];
    const photos = Object.values(p.counts?.train || {}).reduce((n, v) => n + (Number(v) || 0), 0);
    const at = toMs(p.updatedAt) || toMs(p.createdAt);
    add({ id: 'ai_' + lab.asId, at, kind: 'AI 실험실', title: txt(p.topic) || 'AI 실험실', free: false,
      text: `모둠 ${lab.members || 1}명, 레이블 ${(p.labels || []).map(l => l.name).join('·') || '-'}, 학습 사진 ${photos}장, 정확도 ${last?.pct != null ? last.pct + '%' : '평가 안 함'}${p.published ? ', 웹앱 공개' : ''}` });
    evs.forEach(e => { const t = [(e.cause || []).join(', '), e.causeText, e.fix].filter(txt).join(' / '); if (t) add({ id: `ai_${lab.asId}_e${e.n}`, at: toMs(e.at) || at, kind: 'AI 실험실', title: `${e.n}회 평가 — 원인·고칠 점`, text: t }); });
    const star = lab.stars; if (star && (star.s != null || txt(star.reason))) add({ id: 'ai_' + lab.asId + '_star', at: toMs(star.at) || toMs(last?.at) || at, kind: '자기평가', title: `AI 실험실 · 별 ${star.s ?? '-'}개`, text: star.reason || '' });
  }
  return out.sort((a, b) => b.at - a.at);
}

// 성취기준별: 계획 성취기준 순서 → 나머지 코드 순 → 성취기준 없음. 한 기록이 여러 성취기준에 걸리면 각각에 나온다.
export function groupByStandard(entries, plan) {
  const known = (plan?.standards || []).map(s => ({ code: normStd(s.code), text: txt(s.text) }));
  const map = new Map(known.map(s => [s.code, { ...s, entries: [] }]));
  const none = { code: '', text: '성취기준 없음', entries: [] };
  for (const e of entries) {
    if (!e.standards.length) { none.entries.push(e); continue; }
    for (const c of e.standards) { if (!map.has(c)) map.set(c, { code: c, text: '', entries: [] }); map.get(c).entries.push(e); }
  }
  const rank = c => { const i = known.findIndex(s => s.code === c); return i < 0 ? 1e6 : i; };
  const groups = [...map.values()].filter(g => g.entries.length).sort((a, b) => rank(a.code) - rank(b.code) || a.code.localeCompare(b.code));
  return none.entries.length ? [...groups, none] : groups;
}

// 줄 수 요약: {kind: n}
export const kindCounts = entries => entries.reduce((m, e) => (m[e.kind] = (m[e.kind] || 0) + 1, m), {});
