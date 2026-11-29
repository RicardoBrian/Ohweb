// 세특 초안 — 학생별 근거를 모아 claude -p 로 초안을 쓴다. PLATFORM-DESIGN §5.5.
//  흐름: 관리자 k/setuk.html 이 setuk_jobs/{학기_과목_반} = { term, subject, classKey, banned, aiJob:{status:'queued', sids, redo} } 를 쓴다
//   → worker.mjs 가 주기적으로 processSetukQueued() → 학생마다 근거(gatherEvidence) → 초안
//   → setuk/{학기_과목_학생} = { term, subject, studentId, classKey, evidence:[{id:'E1', src, text}], sentences:[{text, ev}], draft, bytes, grade, model, draftAt }
//     (선생님이 다듬은 final·status 는 건드리지 않는다. 확정(status 'final')한 학생은 건너뜀)
//  - 근거: 이 학기·과목·반 평가의 항목 점수·채점 사유·메모, 선생님 비고(score_notes), 시험 서술·단답 답, 출처 설문 글, AI 실험실, 앱·스크래치 작업 요약, 수업 관찰(observations), 학기 성취도.
//  - 보내는 것: 근거 글·성취도·금지어. 이름·학번은 안 보냄(A1, A2…). 사진·파일은 안 보냄.
import { getDoc, queryEq, commitUpdates, commitRaw, toValue, DOCS_ROOT } from '../exam-grading/firestore.mjs';
import { runGrader } from './worker.mjs';
import { studentTexts } from './score-job.mjs';
import { neisBytes, setukId, bannedHits, MAX_BYTES, DEFAULT_BANNED } from '../../ohweb/public/setuk-core.js';
import { gradeOf, STATUSES } from '../../ohweb/public/score-core.js';
import { obsForSetuk, obsText } from '../../ohweb/public/k/obs-core.js';

const BATCH = Math.max(1, parseInt(process.env.AI_SETUK_BATCH || '2', 10));
const PARALLEL = Math.max(1, parseInt(process.env.AI_GRADER_PARALLEL || '3', 10));
const log = (...a) => console.log(new Date().toISOString(), ...a);
const txt = v => String(v ?? '').trim();
const cut = (s, n = 300) => { const t = txt(s).replace(/\s+/g, ' '); return t.length > n ? t.slice(0, n) + '…' : t; };
const SAFE = /^[A-Za-z0-9_-]{1,128}$/;

export const SYSTEM = [
  '너는 중학교 정보 교사의 학교생활기록부 "과목별 세부능력 및 특기사항"(세특) 초안을 쓰는 보조다. 최종 문장은 선생님이 다듬어 확정한다.',
  '규칙:',
  '- 근거 목록에 있는 사실만 쓴다. 근거에 없는 활동·태도·성품·진로를 지어내지 않는다.',
  '- 문장마다 바탕이 된 근거 번호(E1, E2…)를 ev 에 단다. 근거 없는 문장은 쓰지 않는다.',
  '- 학생 이름, 학교 이름, 점수 숫자, 성취도 글자(A~E), 평가 이름("수행평가", "시험")은 쓰지 않는다. 무엇을 했고 어떤 역량이 드러났는지 쓴다.',
  '- 문체: 주어(학생)를 빼고 명사형으로 끝낸다("~함.", "~임.", "~보임."). 한국어.',
  `- 분량: NEIS ${MAX_BYTES}바이트(한글 약 ${Math.floor(MAX_BYTES / 3)}자) 이하. 근거가 적으면 2~3문장으로 짧게 쓰고 억지로 늘리지 않는다.`,
  '- 성취도가 높으면 강점 중심, 낮으면 노력·성장 과정 중심으로 쓰되 낙인이 되는 부정적 표현은 쓰지 않는다.',
  '- 금지어 목록의 낱말과 상호·기관명은 쓰지 않는다(예: 특정 회사의 AI 이름 대신 "생성형 AI").',
  '- 외국어로 된 근거는 뜻을 한국어로 옮겨 쓴다.',
].join('\n');
export const SCHEMA = JSON.stringify({
  type: 'object', required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', required: ['id', 'sentences'], properties: {
    id: { type: 'string' },
    sentences: { type: 'array', items: { type: 'object', required: ['text', 'ev'], properties: { text: { type: 'string' }, ev: { type: 'array', items: { type: 'string' } } } } } } } } },
});

const STATUS_KO = Object.fromEntries(STATUSES.map(x => [x.id, x.label]));
// 학생 하나의 근거 → { evidence:[{id, src, text}], grade, total, max }
export async function gatherEvidence({ assessments, sid, memo, term, subject }) {
  const ev = [], add = (src, text) => { if (txt(text)) ev.push({ id: 'E' + (ev.length + 1), src, text: cut(text, 400) }); };
  let total = 0, max = 0;
  for (const a of assessments) {
    const r = await getDoc(`score_results/${a.id}_${sid}`);
    if (r) {
      // 성취도는 점수가 들어간 평가로만(아직 채점 안 한 평가를 0점으로 치지 않는다)
      if (r.score != null) { total += Number(r.score) || 0; max += Number(a.maxScore) || 0; }
      const items = (r.items || []).filter(it => it && (it.score != null || txt(it.reason)))
        .map(it => `${txt(it.label)} ${it.score ?? '-'}/${it.max ?? ''}${txt(it.reason) ? ` — ${txt(it.reason)}` : ''}`).join('; ');
      const st = r.status && r.status !== 'normal' ? `(${STATUS_KO[r.status] || r.status}) ` : '';
      add(`평가: ${txt(a.title)}`, `${st}${items || `총 ${r.score ?? '-'}/${a.maxScore}`}${txt(r.memo) ? ` / 메모: ${txt(r.memo)}` : ''}${(r.deductions || []).length ? ` / 감점: ${r.deductions.map(d => d.label).join(', ')}` : ''}`);
    }
    const notes = await memo('notes:' + a.id, async () => (await getDoc(`score_notes/${a.id}`))?.notes || {});
    if (txt(notes[sid])) add(`선생님 비고: ${txt(a.title)}`, notes[sid]);
    // 시험 답(객관식 빼고)
    const srcs = [...(Array.isArray(a.sources) ? a.sources : []), ...(a.source?.type === 'exam' ? [a.source] : [])];
    for (const s of srcs) {
      if (s.type === 'exam') {
        for (const asId of (s.asIds || []).filter(x => SAFE.test(x))) {
          // 서술형이거나 긴 답만(단답은 평가 줄의 점수로 충분)
          const rows = (await queryEq('exam_results', { asId, studentId: sid })).filter(x => x.type !== 'mc' && typeof x.value === 'string' && (x.type === 'essay' || txt(x.value).length >= 40));
          rows.sort((x, y) => (x.qIdx ?? 0) - (y.qIdx ?? 0)).forEach(x => add(`시험 답: ${txt(a.title)} — ${cut(x.title, 60)}`, `"${cut(x.value)}" (${x.score ?? '-'}/${x.maxScore ?? ''})${txt(x.feedback) && !/^(manual|correct|wrong)$/.test(x.feedback) ? ` 채점: ${cut(x.feedback, 150)}` : ''}`));
        }
      }
      if (s.type === 'form' && SAFE.test(s.formId || '')) {
        (await studentTexts([s], sid)).forEach(t => add(`설문: ${t.label}`, `${cut(t.q, 80)} → "${cut(t.a)}"`));
      }
      if (s.type === 'ailab') {
        for (const asId of (s.asIds || []).filter(x => SAFE.test(x))) {
          const pairs = await memo('pairs:' + asId, () => queryEq('ai_pairs', { asId }));
          const pair = pairs.find(p => (p.members || []).includes(sid)); if (!pair) continue;
          const projs = await memo('projs:' + asId, () => queryEq('ai_projects', { asId }));
          const mine = projs.filter(p => p.pairId === pair.id).sort((x, y) => (y.round || 1) - (x.round || 1));
          const p = mine.find(x => x.id === pair.currentProjectId) || mine[0]; if (!p) continue;
          const evs = Object.keys(p.evals || {}).filter(k => /^r\d+$/.test(k)).map(k => p.evals[k]).sort((x, y) => x.n - y.n), last = evs[evs.length - 1];
          const photos = Object.values(p.counts?.train || {}).reduce((n, v) => n + (Number(v) || 0), 0);
          add('AI 실험실', `모둠 ${(pair.members || []).length}명, 주제 "${cut(p.topic, 80)}", 레이블 ${(p.labels || []).map(l => l.name).join('·')}, 학습 사진 ${photos}장, 정확도 ${last?.pct != null ? last.pct + '%' : '평가 안 함'}${p.published ? ', 웹앱 공개' : ''}`);
          evs.forEach(e => { const t = [(e.cause || []).join(', '), e.causeText, e.fix].filter(txt).join(' / '); if (t) add('AI 실험실 분석', `${e.n}회 평가 원인·고칠 점: ${t}`); });
          const star = last?.stars?.[sid]; if (txt(star?.reason)) add('AI 실험실 자기평가', `별 ${star.s}개 — ${star.reason}`);
          break;
        }
      }
      if (s.type === 'work' && SAFE.test(s.lessonId || '') && SAFE.test(s.blockId || '')) {
        const w = await getDoc(`work/${sid}_${s.lessonId}_${s.blockId}`);
        if (w?.stats) add(`앱 작업: ${txt(s.label) || txt(a.title)}`, `화면 ${w.stats.screens || 0}, 컴포넌트 ${w.stats.components || 0}(${Object.keys(w.stats.types || {}).join(', ')}), 센서 ${(w.stats.sensors || []).join(', ') || '없음'}, 블록 ${w.stats.blocks || 0}, 제출 ${w.saves || 1}번`);
        else if (w?.projectId) add(`스크래치 작업: ${txt(s.label) || txt(a.title)}`, `블록 ${w.blocks || 0}, 스프라이트 ${w.sprites || 0}, 저장 ${w.saves || 1}번`);
      }
    }
  }
  // 수업 중 관찰(k/obs.html) — 이 학기, 과목이 적혀 있으면 같은 과목만
  if (term) {
    const os = obsForSetuk(await queryEq('observations', { studentId: sid }), term, subject);
    os.forEach(o => add(o.affective ? `수업 관찰(${txt(o.affective)})` : '수업 관찰', `${txt(o.day)}${o.lessonName ? ` ${cut(o.lessonName, 40)}` : ''}: ${obsText(o)}`));
  }
  return { evidence: ev, total, max, grade: max ? gradeOf(total, max) : '' };
}

export function buildPrompt({ subject, banned, batch }) {
  const L = [`## 과목: ${txt(subject)}`, '', `## 금지어(쓰지 않는다): ${banned.join(', ')}`, '', '## 학생별 근거 (학생 id 마다 세특 초안 하나)'];
  for (const b of batch) {
    L.push('', `### [${b.id}] 학기 성취도 ${b.grade || '-'}`);
    b.evidence.forEach(e => L.push(`${e.id} (${e.src}) ${e.text}`));
  }
  return L.join('\n');
}

const setukPath = (term, subject, sid) => `setuk/${setukId(term, subject, sid)}`;
async function setJob(id, job) { await commitUpdates([{ path: `setuk_jobs/${id}`, data: { aiJob: job } }]); }
async function writeDraft(term, subject, classKey, sid, data) {
  const fields = { term, subject, studentId: sid, classKey, ...data };
  await commitRaw([{ update: { name: `${DOCS_ROOT}/${setukPath(term, subject, sid)}`, fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toValue(v)])) },
    updateMask: { fieldPaths: Object.keys(fields) }, updateTransforms: [{ fieldPath: 'draftAt', setToServerValue: 'REQUEST_TIME' }] }]);
}

export async function processSetukJob(jd) {
  const { id, term, subject, classKey } = jd, job = { ...jd.aiJob, status: 'running', startedAt: new Date().toISOString(), message: '' };
  const banned = Array.isArray(jd.banned) && jd.banned.length ? jd.banned : DEFAULT_BANNED;
  await setJob(id, job);
  try {
    const assessments = (await queryEq('score_assessments', { term })).filter(a => (a.subject || '') === subject && (a.classKeys || []).includes(classKey));
    const cache = new Map(), memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
    const todo = [];
    for (const sid of (job.sids || [])) {
      const cur = await getDoc(setukPath(term, subject, sid));
      if (cur?.status === 'final') continue;           // 확정은 절대 다시 안 씀
      if (cur?.draftAt && !job.redo) continue;          // 초안 있으면 "다시" 일 때만
      todo.push(sid);
    }
    job.progress = { done: 0, total: todo.length };
    await setJob(id, job);
    const items = [];
    for (const sid of todo) {
      const g = await gatherEvidence({ assessments, sid, memo, term, subject });
      if (!g.evidence.length) { await writeDraft(term, subject, classKey, sid, { evidence: [], sentences: [], draft: '', bytes: 0, grade: g.grade, model: 'rule' }); job.progress.done++; continue; }
      items.push({ sid, id: 'A' + (items.length + 1), ...g });
    }
    let model = '', over = 0, ban = 0;
    const tasks = []; for (let i = 0; i < items.length; i += BATCH) tasks.push(items.slice(i, i + BATCH));
    const run = async batch => {
      const { items: out, model: m } = await runGrader(buildPrompt({ subject, banned, batch }), { system: SYSTEM, schema: SCHEMA });
      model = m;
      for (const b of batch) {
        const got = out.find(x => x.id === b.id);
        const ids = new Set(b.evidence.map(e => e.id));
        const sentences = (got?.sentences || []).map(s => ({ text: txt(s.text), ev: (s.ev || []).filter(x => ids.has(x)) })).filter(s => s.text);
        const draft = sentences.map(s => s.text).join(' '), bytes = neisBytes(draft);
        if (bytes > MAX_BYTES) over++;
        if (bannedHits(draft, banned).length) ban++;
        await writeDraft(term, subject, classKey, b.sid, { evidence: b.evidence, sentences, draft, bytes, grade: b.grade, model: m });
      }
      job.progress.done += batch.length;
      await setJob(id, job);
    };
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(PARALLEL, tasks.length) }, async () => { while (next < tasks.length) await run(tasks[next++]); }));
    Object.assign(job, { status: 'done', finishedAt: new Date().toISOString(), model: model || 'rule',
      message: `${job.progress.total}명 초안${over ? ` · ${MAX_BYTES}바이트 넘음 ${over}` : ''}${ban ? ` · 금지어 ${ban}` : ''}` });
    await setJob(id, job);
    return job;
  } catch (e) {
    log('세특 작업 실패', id, e.message);
    Object.assign(job, { status: 'error', finishedAt: new Date().toISOString(), message: e.message.slice(0, 300) });
    await setJob(id, job);
    return job;
  }
}

export async function processSetukQueued() {
  const queued = await queryEq('setuk_jobs', { 'aiJob.status': 'queued' });
  const out = [];
  for (const j of queued) { log('세특 작업 시작', j.id); out.push(await processSetukJob(j)); }
  return out;
}
