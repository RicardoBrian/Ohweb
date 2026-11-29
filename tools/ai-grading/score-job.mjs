// 시험 점수 확인(평가) — 설문으로 낸 글을 읽고 평가 요소마다 수행 수준을 "제안"한다. PLATFORM-DESIGN §4.4~4.5.
//  흐름: 관리자 score.html 이 score_assessments/{평가}.aiJob = { status:'queued', crit:[요소 번호], sids:[학생ID], redo } 를 쓴다
//   → worker.mjs 가 주기적으로 processScoreQueued() → 학생마다 출처 설문(sources type:'form')의 글 답을 모아 claude -p
//   → score_ai/{평가}.sugs[학생ID][요소] = { level, reason, flag, flagReason, model, at } (선생님만 읽음, 학생 화면에 안 나감)
//   → aiJob.status='done'. 선생님이 채점 화면에서 제안(점선)을 보고 골라 저장해야 점수가 된다.
//  - 보내는 것: 평가 이름, 요소·수행 수준 설명, 학생 글 답(문항 제목 포함, 원문). 이름·학번은 안 보냄(A1, A2…). 파일·사진은 안 보냄.
//  - 건너뛰는 것: 미제출 등 상태가 있는 학생, 그 요소에 점수가 이미 있거나 제안이 있는 학생(redo 면 다시 — 점수는 안 바뀜).
//  - 글이 하나도 없으면 AI 없이 가장 낮은 수준(model 'rule').
import { getDoc, queryEq, commitUpdates, commitRaw, toValue, DOCS_ROOT } from '../exam-grading/firestore.mjs';
import { runGrader, isBlankAnswer } from './worker.mjs';

const BATCH = Math.max(1, parseInt(process.env.AI_SCORE_BATCH || '4', 10));
const PARALLEL = Math.max(1, parseInt(process.env.AI_GRADER_PARALLEL || '3', 10));
const log = (...a) => console.log(new Date().toISOString(), ...a);
const txt = v => String(v ?? '').trim();

export const SYSTEM = [
  '너는 중학교 정보 교사의 수행평가 채점 보조다. 학생이 설문에 쓴 글을 읽고, 평가 요소마다 수행 수준 하나를 제안한다. 최종 결정은 선생님이 한다.',
  '규칙:',
  '- 요소마다 주어진 수행 수준 설명만 기준으로 고른다. 기준에 없는 감점·가산을 지어내지 않는다.',
  '- level 은 그 요소의 수준 번호(0부터).',
  '- 글만으로 판단할 수 없는 요소(앱이 실제로 동작하는지, 실행 결과 등)거나 경계 사례면 가장 그럴듯한 수준을 고르되 flag=true, flagReason 에 이유를 짧게.',
  '- reason 은 선생님이 본다. 한국어 "~다" 체 1~2문장, 근거가 된 답 번호를 밝힌다.',
  '- 외국어 답은 원문 그대로 읽고 판단한다.',
].join('\n');
export const SCHEMA = JSON.stringify({
  type: 'object', required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', required: ['id', 'crit'], properties: {
    id: { type: 'string' },
    crit: { type: 'array', items: { type: 'object', required: ['c', 'level', 'reason', 'flag'], properties: {
      c: { type: 'integer' }, level: { type: 'integer' }, reason: { type: 'string' }, flag: { type: 'boolean' }, flagReason: { type: 'string' } } } } } } } },
});

const msOf = v => (v ? Date.parse(v) || 0 : 0);
const ansText = a => Array.isArray(a) ? a.map(x => (typeof x === 'string' ? x : '')).filter(Boolean).join(', ') : typeof a === 'string' ? a : '';
// 학생 하나의 글 답 → [{label, q, a}] (설문마다 마지막 응답, 파일·구역 제외, 출처의 qs 만)
export async function studentTexts(forms, sid) {
  const out = [];
  for (const s of forms) {
    const rs = await queryEq('student_form_responses', { formId: s.formId, respondentId: sid });
    const r = rs.sort((a, b) => msOf(b.submittedAt) - msOf(a.submittedAt))[0];
    if (!r) continue;
    const only = Array.isArray(s.qs) && s.qs.length ? new Set(s.qs.map(Number)) : null;
    (r.answers || []).forEach((a, i) => {
      if (only && !only.has(i)) return;
      if (a.type === 'file' || a.type === 'section') return;
      const v = txt(ansText(a.answer));
      if (v) out.push({ label: s.label || '설문', q: txt(a.question), a: v });
    });
  }
  return out;
}

export function buildPrompt(a, crit, batch) {
  const L = [`## 평가: ${txt(a.title)}${a.subject ? ` (${txt(a.subject)})` : ''}`, '', '## 평가 요소와 수행 수준 (요소 번호 c, 수준 번호 level 로 답한다)'];
  for (const c of crit) {
    const cr = a.criteria[c];
    L.push(`[c${c}] ${txt(cr.label)} (${cr.max}점)`);
    (cr.levels || []).forEach((l, k) => L.push(`  level ${k}: ${l.score}점 — ${txt(l.desc)}`));
  }
  L.push('', `## 학생 제출물 (학생 id 마다, 위 요소 ${crit.map(c => 'c' + c).join(', ')} 를 모두 채점)`);
  for (const { id, texts } of batch) {
    L.push('', `### [${id}]`);
    texts.forEach(t => L.push(`(${t.label}) ${t.q}\n→ ${JSON.stringify(t.a)}`));
  }
  return L.join('\n');
}

const fieldOf = sid => '`' + String(sid).replace(/[`\\]/g, '') + '`';
async function setJob(aid, job) { await commitUpdates([{ path: `score_assessments/${aid}`, data: { aiJob: job } }]); }

export async function processScoreJob(a) {
  const aid = a.id, job = { ...a.aiJob, status: 'running', startedAt: new Date().toISOString(), message: '' };
  await setJob(aid, job);
  try {
    const crit = (job.crit || []).map(Number).filter(c => a.criteria?.[c]?.levels?.length);
    const forms = (a.sources || []).filter(s => s?.type === 'form' && /^[A-Za-z0-9_-]{1,128}$/.test(s.formId || ''));
    if (!crit.length || !forms.length) throw new Error('AI 로 볼 요소(수준 있음)나 설문 출처가 없습니다');
    const old = (await getDoc(`score_ai/${aid}`))?.sugs || {};
    const res = Object.fromEntries((await queryEq('score_results', { assessmentId: aid })).map(r => [r.studentId, r]));
    // 할 일: 학생마다 아직 점수·제안이 없는 요소(redo 면 전부)
    const todo = [];
    for (const sid of (job.sids || [])) {
      const r = res[sid];
      if (r && r.status && r.status !== 'normal') continue;
      const cs = crit.filter(c => job.redo || (r?.items?.[c]?.score == null && !old[sid]?.[c]));
      if (cs.length) todo.push({ sid, cs });
    }
    job.progress = { done: 0, total: todo.length };
    await setJob(aid, job);
    const sugs = {}; let flags = 0, model = '';
    const at = new Date().toISOString();
    const put = (sid, c, v) => { (sugs[sid] ||= {})[c] = { ...v, at }; if (v.flag) flags++; };
    // 글 모으기(이름 대신 A1, A2…)
    const items = [];
    for (const t of todo) {
      const texts = await studentTexts(forms, t.sid);
      if (!texts.length || isBlankAnswer(texts.map(x => x.a).join(' '))) {
        for (const c of t.cs) { const lv = a.criteria[c].levels, low = lv.reduce((m, l, k) => (Number(l.score) < Number(lv[m].score) ? k : m), 0); put(t.sid, c, { level: low, reason: '설문에 쓴 글이 없다.', flag: false, flagReason: '', model: 'rule' }); }
        job.progress.done++;
      } else items.push({ ...t, id: 'A' + (items.length + 1), texts });
    }
    // 같은 요소 묶음끼리 BATCH 명씩 → PARALLEL 개씩 동시에
    const groups = {};
    for (const it of items) (groups[it.cs.join(',')] ||= []).push(it);
    const tasks = [];
    for (const g of Object.values(groups)) for (let i = 0; i < g.length; i += BATCH) tasks.push(g.slice(i, i + BATCH));
    let chain = Promise.resolve();
    const save = () => (chain = chain.then(() => commitRaw([{ update: { name: `${DOCS_ROOT}/score_ai/${aid}`, fields: { sugs: toValue(sugs) } },
      updateMask: { fieldPaths: Object.keys(sugs).flatMap(sid => Object.keys(sugs[sid]).map(c => `sugs.${fieldOf(sid)}.\`${c}\``)) },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }] }])));
    const run = async batch => {
      const cs = batch[0].cs, { items: out, model: m } = await runGrader(buildPrompt(a, cs, batch), { system: SYSTEM, schema: SCHEMA });
      model = m;
      for (const b of batch) {
        const got = out.find(x => x.id === b.id);
        for (const c of cs) {
          const g = got?.crit?.find(x => Number(x.c) === c), n = a.criteria[c].levels.length;
          if (!g || !(g.level >= 0 && g.level < n)) { put(b.sid, c, { level: null, reason: '', flag: true, flagReason: 'AI 가 이 요소를 답하지 않았다', model: m }); continue; }
          put(b.sid, c, { level: Math.round(g.level), reason: txt(g.reason).slice(0, 500), flag: !!g.flag, flagReason: txt(g.flagReason).slice(0, 300), model: m });
        }
      }
      job.progress.done += batch.length;
      await save(); await setJob(aid, job);
    };
    if (Object.keys(sugs).length) await save();
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(PARALLEL, tasks.length) }, async () => { while (next < tasks.length) await run(tasks[next++]); }));
    await chain;
    Object.assign(job, { status: 'done', finishedAt: new Date().toISOString(), model: model || 'rule', message: `${job.progress.total}명 제안${flags ? ` · 확인 필요 ${flags}` : ''}` });
    await setJob(aid, job);
    return job;
  } catch (e) {
    log('평가 작업 실패', aid, e.message);
    Object.assign(job, { status: 'error', finishedAt: new Date().toISOString(), message: e.message.slice(0, 300) });
    await setJob(aid, job);
    return job;
  }
}

export async function processScoreQueued() {
  const queued = await queryEq('score_assessments', { 'aiJob.status': 'queued' });
  const out = [];
  for (const a of queued) { log('평가 작업 시작', a.title); out.push(await processScoreJob(a)); }
  return out;
}
