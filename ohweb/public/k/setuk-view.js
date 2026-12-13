// 세특 화면 본체 — 과목 [기록] › 세특(course.html 안)과 따로 된 setuk.html 이 같이 쓴다. PLATFORM-DESIGN §5.5·§8.51.
import { header, requireAdmin, esc, toast, db, collection, doc, getDoc, getDocs, setDoc, query, where, serverTimestamp } from './k.js?v=1203';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1136';
import * as SC from '../score-core.js';
import { neisBytes, setukId, jobId, DEFAULT_BANNED, bannedHits, overlaps, styleIssues, MAX_BYTES } from '../setuk-core.js?v=2';
import { obsForSetuk, dayLabel } from './obs-core.js?v=1';

const CSS = `.st-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-5); }
  .st-bar .k-select { height: var(--control); font-size: 14px; }
  .st-cols { display: grid; grid-template-columns: minmax(0, 360px) minmax(0, 640px); gap: var(--space-6); align-items: start; }
  @media (max-width: 960px) { .st-cols { grid-template-columns: minmax(0, 1fr); } }
  .st-list { width: 100%; }
  .st-list tbody tr { cursor: pointer; }
  .st-list tr[aria-selected="true"] td { background: var(--accent-soft); }
  .st-list td.b { font-variant-numeric: tabular-nums; color: var(--ink-2); }
  .st-list td.b.over { color: var(--danger); font-weight: 600; }
  .st-ed h2 { font: 600 19px/28px var(--font-sans); margin: 0 0 var(--space-2); display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  .st-ed .k-textarea { min-height: 260px; font: 400 15px/26px var(--font-sans); }
  .st-meter { display: flex; align-items: center; gap: var(--space-3); margin: var(--space-2) 0; font: 400 13px/20px var(--font-sans); color: var(--ink-2); font-variant-numeric: tabular-nums; }
  .st-meter.over b { color: var(--danger); }
  .st-acts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin: var(--space-3) 0 var(--space-5); }
  .st-warn { margin: 0 0 var(--space-3); padding: 0; list-style: none; font: 400 14px/22px var(--font-sans); }
  .st-warn li { margin: 0 0 4px; } .st-warn b { color: var(--warn-ink, var(--ink)); }
  .st-src summary { cursor: pointer; font: 600 14px/22px var(--font-sans); color: var(--ink-2); margin: 0 0 var(--space-2); }
  .st-sent { margin: 0 0 6px; font: 400 14px/22px var(--font-sans); }
  .st-sent .ev { font: 500 12px/1 var(--font-sans); color: var(--ink-3); margin-left: 4px; }
  .st-evs { list-style: none; margin: var(--space-3) 0 0; padding: 0; font: 400 13px/20px var(--font-sans); color: var(--ink-2); }
  .st-evs li { margin: 0 0 6px; } .st-evs b { color: var(--ink); font-weight: 600; margin-right: 6px; }
  .st-job { font: 400 14px/20px var(--font-sans); color: var(--ink-2); }
  .st-sum { margin: var(--space-2) 0 0; font: 400 13px/20px var(--font-sans); color: var(--ink-2); }
  .st-sum button { appearance: none; border: 0; background: none; padding: 0; font: inherit; color: var(--accent-ink); cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }`;
let styled = false;
export async function mountSetuk(root, { params: P = new URLSearchParams(location.search), embedded = false, onUrl = null } = {}) {
  if (!styled) { document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`); styled = true; }
  const cleanups = [];
  const $ = sel => root.querySelector(sel) || document.createElement('div'); // 화면을 떠난 뒤 늦게 오는 그리기는 버린다
  const urlSync = o => { if (embedded) onUrl?.(o); else history.replaceState(null, '', '?' + new URLSearchParams({ ...(P.get('course') ? { course: P.get('course') } : {}), ...o })); };
  const hl = (sub, o) => embedded ? `course.html?id=${encodeURIComponent(P.get('course'))}#${sub}&${new URLSearchParams(o)}` : `${{ setuk: 'setuk', obs: 'obs', rec: 'record' }[sub]}.html?${new URLSearchParams(o)}`;
// 세특(과목별 세부능력 및 특기사항) — PLATFORM-DESIGN §5.5.
// 학기·과목·반을 고르면 학생마다: 맥 AI 초안(근거 번호 달림) → 선생님이 다듬어 저장·확정 → 복사·CSV.
// 초안은 맥 워커(tools/ai-grading/setuk-job.mjs)가 쓴다: setuk_jobs/{학기_과목_반}.aiJob 요청 → setuk/{학기_과목_학생}.
// 검사: NEIS 바이트(1500), 금지어(appSettings/setuk.banned — 학교 목록), 같은 반 다른 학생과 겹치는 문장.

const numOf = v => Number(String(v ?? '').replace(/\D/g, '')) || 0;
const [stSnap, aSnap, cfg] = await Promise.all([getDocs(collection(db, 'students')), getDocs(collection(db, 'score_assessments')), getDoc(doc(db, 'appSettings', 'setuk'))]);
let banned = (cfg.exists() && Array.isArray(cfg.data().banned) && cfg.data().banned.length) ? cfg.data().banned : DEFAULT_BANNED;
const classByKey = {};
stSnap.docs.forEach(d => {
  const x = d.data(); if (x.isTester || !x.schoolName || !SC.nv(x.grade) || !SC.nv(x.class)) return;
  const k = SC.classKey(x.schoolName, x.grade, x.class);
  (classByKey[k] ||= { key: k, label: SC.classLabel(x.schoolName, x.grade, x.class), students: [] }).students.push({ id: d.id, number: x.number, name: x.name || '' });
});
Object.values(classByKey).forEach(c => c.students.sort((a, b) => numOf(a.number) - numOf(b.number)));
const assessments = aSnap.docs.map(d => ({ id: d.id, ...d.data() }));
const terms = [...new Set(assessments.map(a => a.term).filter(Boolean))].sort().reverse();
const S = { term: P.get('term') || terms[0] || '', subject: P.get('subject') || '', classKey: P.get('class') || '' };
// 과목 안(?course=, 과목 [기록] › 세특 §8.51): 그 과목 학기·이름·첫 반으로 열고 과목 머리를 단다
const course = P.get('course') ? await getDoc(doc(db, 'courses', P.get('course'))).then(d => d.exists() ? { id: d.id, ...d.data() } : null).catch(() => null) : null;
if (course) {
  S.term = P.get('term') || `${course.year}-${course.semester}`; S.subject = P.get('subject') || course.name;
  S.classKey = P.get('class') || (course.classes?.length ? SC.classKey(course.schoolName, course.grade, course.classes[0]) : '');
  if (!terms.includes(S.term)) terms.unshift(S.term);
}
let docs = {}, cur = null, dirty = false, timer = null, obs = {};
// 같은 학기·과목 모든 반의 세특(다른 반과 겹침 검사) · 이 과목 반들의 학생 이름(이름 검사) · 걸린 학생만 보기
let allDocs = {}, subjKeys = [], onlyIssues = false;

root.innerHTML = `${course ? '<div style="margin:0 0 var(--space-4)">' : '<div class="k-page__head"><h1 class="t-display">세특</h1>'}
  <p class="k-muted" style="margin:0;max-width:640px">이 학기·과목의 채점 사유, 서술 답, 설문 글, AI 실험실 기록을 근거로 맥 AI가 초안을 씁니다(이름은 보내지 않음). 다듬어 확정한 뒤 NEIS에 붙여 넣으세요.</p></div>
  <div class="st-bar"><select class="k-select" id="term" aria-label="학기"></select><select class="k-select" id="subject" aria-label="과목"></select><select class="k-select" id="cls" aria-label="반"></select>
    <button class="k-btn k-btn--primary" id="ai">${icon('ai', 16)} AI 초안 쓰기</button>
    <button class="k-ibtn" id="csv" data-tip="CSV 내려받기" aria-label="CSV 내려받기">${icon('download', 18)}</button>
    <button class="k-btn k-btn--ghost" id="ban">금지어</button><span class="st-job" id="job"></span></div>
  <div class="st-cols"><div><table class="k-table st-list"><thead><tr><th class="num">번호</th><th>이름</th><th>상태</th><th class="num">바이트</th><th>검사</th></tr></thead><tbody id="list"></tbody></table><p class="st-sum" id="sum"></p></div>
    <section class="st-ed" id="ed"><p class="k-muted">학생을 고르세요.</p></section></div>`;

const opt = (vals, v, label = x => x) => vals.map(x => `<option value="${esc(x)}" ${x === v ? 'selected' : ''}>${esc(label(x))}</option>`).join('');
function paintPickers() {
  const inTerm = assessments.filter(a => a.term === S.term);
  const subs = [...new Set(inTerm.map(a => a.subject).filter(Boolean))].sort();
  if (!subs.includes(S.subject)) S.subject = subs[0] || '';
  const cks = [...new Set(inTerm.filter(a => a.subject === S.subject).flatMap(a => a.classKeys || []))].filter(k => classByKey[k]).sort((a, b) => classByKey[a].label.localeCompare(classByKey[b].label, 'ko', { numeric: true }));
  if (!cks.includes(S.classKey)) S.classKey = cks[0] || '';
  subjKeys = cks;
  $('#term').innerHTML = opt(terms, S.term); $('#subject').innerHTML = opt(subs, S.subject); $('#cls').innerHTML = opt(cks, S.classKey, k => classByKey[k].label);
  if (course) { $('#term').hidden = true; $('#subject').hidden = true; } // 과목 안에서는 학기·과목이 정해져 있다
  urlSync({ term: S.term, subject: S.subject, class: S.classKey });
}
const students = () => classByKey[S.classKey]?.students || [];
const textOf = d => d ? (d.final ?? d.draft ?? '') : '';
const statusOf = d => !d ? '' : d.status === 'final' ? '확정' : d.final != null && d.final !== d.draft ? '고침' : d.draftAt ? '초안' : d.final ? '고침' : '';
let over = {};
const subjNames = () => subjKeys.flatMap(k => classByKey[k]?.students || []).map(s => s.name);
// 겹침: 같은 학기·과목 모든 반(이 반은 화면에 있는 글, cur 는 고치는 중인 글)
function overAll(curText, ids = students().map(s => s.id)) {
  const texts = Object.fromEntries(Object.entries(allDocs).map(([sid, d]) => [sid, textOf(d)]));
  students().forEach(s => { texts[s.id] = s.id === cur && curText != null ? curText : textOf(docs[s.id]); });
  return overlaps(texts, 0.6, new Set(ids));
}
function checks(sid, t = textOf(docs[sid]), dup = over[sid] || []) {
  return { bytes: neisBytes(t), ban: bannedHits(t, banned), dup, style: t ? styleIssues(t, { names: subjNames() }) : [] };
}
const issueCount = c => c.ban.length + c.dup.length + c.style.length + (c.bytes > MAX_BYTES ? 1 : 0);
function paintList() {
  over = overAll();
  const l = students(), cs = Object.fromEntries(l.map(s => [s.id, checks(s.id)]));
  const bad = l.filter(s => issueCount(cs[s.id])).length, fin = l.filter(s => docs[s.id]?.status === 'final').length, big = l.filter(s => cs[s.id].bytes > MAX_BYTES).length;
  $('#sum').innerHTML = l.length ? `확정 ${fin}/${l.length}명 · 검사 걸림 ${bad}명${big ? ` · 1500바이트 넘음 ${big}명` : ''}${bad || onlyIssues ? ` · <button type="button" class="st-only" aria-pressed="${onlyIssues}">${onlyIssues ? '모두 보기' : '걸린 학생만'}</button>` : ''}` : '';
  $('#list').innerHTML = l.filter(s => !onlyIssues || issueCount(cs[s.id]) || s.id === cur).map(s => {
    const d = docs[s.id], c = cs[s.id], st = statusOf(d), n = issueCount(c);
    return `<tr data-sid="${esc(s.id)}" aria-selected="${cur === s.id}"><td class="num">${esc(s.number)}</td><td>${esc(s.name)}</td>
      <td>${st ? `<span class="k-chip ${st === '확정' ? 'k-chip--done' : ''}">${st}</span>` : '<span class="k-muted">없음</span>'}</td>
      <td class="num b ${c.bytes > MAX_BYTES ? 'over' : ''}">${c.bytes || ''}</td><td>${n ? `<span class="k-chip k-chip--warn">${n}</span>` : ''}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="k-muted">이 반 학생이 없습니다.</td></tr>';
}
async function load() {
  paintPickers(); cur = null; dirty = false;
  $('#ed').innerHTML = '<p class="k-muted">학생을 고르세요.</p>';
  if (!S.classKey) { $('#list').innerHTML = ''; return; }
  const q = await getDocs(query(collection(db, 'setuk'), where('term', '==', S.term), where('subject', '==', S.subject), where('classKey', '==', S.classKey)));
  docs = Object.fromEntries(q.docs.map(d => [d.data().studentId, d.data()]));
  try { // 다른 반 세특(겹침 검사)
    const qa = await getDocs(query(collection(db, 'setuk'), where('term', '==', S.term), where('subject', '==', S.subject)));
    allDocs = Object.fromEntries(qa.docs.map(d => d.data()).filter(d => d.classKey !== S.classKey).map(d => [d.studentId, d]));
  } catch (e) { allDocs = {}; console.warn('다른 반 세특 못 읽음', e); }
  // 관찰 기록(k/obs.html) — 이 학기·과목 것. AI 초안의 근거로도 들어간다(맥 워커 setuk-job.mjs)
  obs = {};
  try {
    const os = await getDocs(query(collection(db, 'observations'), where('classKey', '==', S.classKey)));
    obsForSetuk(os.docs.map(d => ({ id: d.id, ...d.data() })), S.term, S.subject).forEach(o => (obs[o.studentId] ||= []).push(o));
  } catch (e) { console.warn('관찰 못 읽음', e); }
  paintList();
  const j = await getDoc(doc(db, 'setuk_jobs', jobId(S.term, S.subject, S.classKey)));
  if (/^(queued|running)$/.test(j.data()?.aiJob?.status || '')) watch(); else $('#job').textContent = '';
}
const nameOf = sid => {
  const s = students().find(x => x.id === sid); if (s) return `${s.number}번 ${s.name}`;
  const k = allDocs[sid]?.classKey, o = classByKey[k]?.students.find(x => x.id === sid);
  return o ? `${classByKey[k].label} ${o.number}번 ${o.name}` : sid;
};
function paintEd() {
  const sid = cur, s = students().find(x => x.id === sid), d = docs[sid] || {}, c = checks(sid);
  const ev = Object.fromEntries((d.evidence || []).map(e => [e.id, e]));
  $('#ed').innerHTML = `<h2>${esc(s.number)}번 ${esc(s.name)} ${d.grade ? `<span class="k-chip">성취도 ${esc(d.grade)}</span>` : ''} ${statusOf(d) ? `<span class="k-chip ${d.status === 'final' ? 'k-chip--done' : ''}">${statusOf(d)}</span>` : ''}</h2>
    <textarea class="k-textarea" id="txt" aria-label="세특" placeholder="${d.draftAt ? '' : 'AI 초안이 아직 없습니다. 직접 쓰거나 [AI 초안 쓰기]를 누르세요.'}">${esc(textOf(d))}</textarea>
    <div class="st-meter ${c.bytes > MAX_BYTES ? 'over' : ''}" id="meter"></div>
    <ul class="st-warn" id="warn"></ul>
    <div class="st-acts"><button class="k-btn k-btn--primary" id="save">저장</button>
      <button class="k-btn" id="fin">${d.status === 'final' ? '확정 풀기' : '확정'}</button>
      <button class="k-ibtn" id="copy" data-tip="복사" aria-label="복사">${icon('copy', 18)}</button>
      ${d.draft && textOf(d) !== d.draft ? '<button class="k-btn k-btn--ghost" id="revert">AI 초안으로 되돌리기</button>' : ''}
      <button class="k-btn k-btn--ghost k-btn--sm" id="prev">← 앞 학생</button><button class="k-btn k-btn--ghost k-btn--sm" id="next">다음 학생 →</button></div>
    ${(d.sentences || []).length || (d.evidence || []).length ? `<details class="st-src" open><summary>AI 초안과 근거 ${d.evidence?.length || 0}개${d.model ? ` · ${esc(d.model)}` : ''}</summary>
      ${(d.sentences || []).map(x => `<p class="st-sent">${esc(x.text)}<span class="ev" title="${esc((x.ev || []).map(id => `${id} ${ev[id]?.src || ''}: ${ev[id]?.text || ''}`).join('\n'))}">${esc((x.ev || []).join(' '))}</span></p>`).join('')}
      <ul class="st-evs">${(d.evidence || []).map(e => `<li><b>${esc(e.id)}</b>${esc(e.src)} — ${esc(e.text)}</li>`).join('')}</ul></details>` : (d.draftAt ? '<p class="k-muted">모을 근거가 없어 초안을 쓰지 않았습니다.</p>' : '')}
    <details class="st-src" id="obs" ${(obs[sid] || []).length ? 'open' : ''}><summary>수업 관찰 ${(obs[sid] || []).length}개</summary>
      <ul class="st-evs">${(obs[sid] || []).map(o => `<li><b>${esc(dayLabel(o.day))}</b>${o.affective ? `[${esc(o.affective)}] ` : ''}${(o.tags || []).map(esc).join(', ')}${o.tags?.length && o.text ? ' — ' : ''}${esc(o.text || '')}</li>`).join('')}</ul>
      <p style="margin:6px 0 0;font-size:13px"><a href="${hl('obs', { class: S.classKey, stu: sid })}">관찰 남기기·고치기</a> · <a href="${hl('rec', { term: S.term, subject: S.subject, s: sid })}">학생 기록장</a>${(obs[sid] || []).length ? ' · 새로 남긴 관찰은 AI 초안을 다시 쓰면 근거에 들어갑니다' : ''}</p></details>`;
  paintChecks();
}
function paintChecks() {
  const t = $('#txt').value, b = neisBytes(t), ban = bannedHits(t, banned);
  const dup = overAll(t, [cur])[cur] || [], style = t ? styleIssues(t, { names: subjNames() }) : [];
  $('#meter').className = `st-meter ${b > MAX_BYTES ? 'over' : ''}`;
  $('#meter').innerHTML = `<b>${b}</b> / ${MAX_BYTES}바이트 · ${[...t].length}자${dirty ? ' · 저장 안 함' : ''}`;
  $('#warn').innerHTML = [...ban.map(w => `<li><b>금지어</b> "${esc(w)}"</li>`), ...style.map(x => `<li><b>${esc(x.label)}</b> ${x.type === 'ending' ? `"${esc(x.text.slice(0, 50))}${x.text.length > 50 ? '…' : ''}" — '~함.' '~임.'처럼 명사형으로` : x.type === 'name' ? `"${esc(x.text)}" — 이름은 쓰지 않습니다` : x.type === 'score' ? `"${esc(x.text)}" — 점수·등급·석차는 쓰지 않습니다` : x.type === 'char' ? `${esc(x.text)} — NEIS에 넣을 수 없습니다` : `두 칸 띄어쓰기 ${esc(x.text)}`}</li>`), ...dup.map(x => `<li><b>겹침</b> ${esc(x.with.map(nameOf).join(', '))}와 비슷: "${esc(x.sentence.slice(0, 60))}${x.sentence.length > 60 ? '…' : ''}"</li>`)].join('');
}
async function save(patch = {}) {
  const t = $('#txt').value.trim(), id = setukId(S.term, S.subject, cur);
  const data = { term: S.term, subject: S.subject, studentId: cur, classKey: S.classKey, final: t === (docs[cur]?.draft || '').trim() && docs[cur]?.draft ? null : t, bytes: neisBytes(t), status: docs[cur]?.status === 'final' ? 'final' : 'draft', ...patch, updatedAt: serverTimestamp() };
  await setDoc(doc(db, 'setuk', id), data, { merge: true });
  docs[cur] = { ...(docs[cur] || {}), ...data }; dirty = false;
}
async function pick(sid) {
  if (dirty && cur) { try { await save(); toast('저장했습니다'); } catch (e) { toast('저장 실패: ' + e.message); return; } }
  cur = sid; paintList(); paintEd();
}
$('#sum').addEventListener('click', e => { if (e.target.closest('.st-only')) { onlyIssues = !onlyIssues; paintList(); } });
$('#list').addEventListener('click', e => { const tr = e.target.closest('tr[data-sid]'); if (tr) pick(tr.dataset.sid); });
$('#ed').addEventListener('input', e => { if (e.target.id === 'txt') { dirty = true; paintChecks(); } });
$('#ed').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !cur) return;
  try {
    if (b.id === 'save') { await save(); toast('저장했습니다'); paintList(); paintEd(); }
    if (b.id === 'fin') { const fin = docs[cur]?.status !== 'final'; await save({ status: fin ? 'final' : 'draft' }); toast(fin ? '확정했습니다 — AI 가 다시 쓰지 않습니다' : '확정을 풀었습니다'); paintList(); paintEd(); }
    if (b.id === 'revert') { $('#txt').value = docs[cur].draft; dirty = true; paintChecks(); }
    if (b.id === 'copy') { await navigator.clipboard.writeText($('#txt').value.trim()); toast('복사했습니다'); }
    if (b.id === 'prev' || b.id === 'next') { const l = students(), i = l.findIndex(s => s.id === cur) + (b.id === 'next' ? 1 : -1); if (l[i]) pick(l[i].id); }
  } catch (err) { toast('실패: ' + err.message); }
});
for (const k of ['term', 'subject', 'cls']) $('#' + k).addEventListener('change', async e => {
  if (dirty && !confirm('저장 안 한 글이 있습니다. 버리고 바꿀까요?')) { paintPickers(); return; }
  S[k === 'cls' ? 'classKey' : k] = e.target.value; await load();
});
const bu = e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
addEventListener('beforeunload', bu); cleanups.push(() => removeEventListener('beforeunload', bu), () => clearInterval(timer));

// AI 초안 요청
$('#ai').onclick = async () => {
  const ws = await getDoc(doc(db, 'appSettings', 'aiGradingWorker')).catch(() => null);
  const on = Date.now() - (ws?.data()?.lastSeen?.toMillis?.() || 0) < 90000;
  const l = students(), fin = l.filter(s => docs[s.id]?.status === 'final').length, has = l.filter(s => docs[s.id]?.draftAt && docs[s.id]?.status !== 'final').length;
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:16px;background:rgba(20,24,22,.32)';
  wrap.innerHTML = `<form class="k-dialog" role="dialog" aria-modal="true"><h2 class="k-dialog__title">AI 초안 쓰기</h2>
    <p class="k-dialog__body">${on ? '맥 채점기 연결됨.' : '맥 채점기가 꺼져 있습니다 — 요청은 기다렸다가 켜지면 처리됩니다.'} ${esc(classByKey[S.classKey].label)} ${l.length}명 중 확정 ${fin}명은 건너뜁니다. 이름·학번은 보내지 않습니다.</p>
    <label class="k-field" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" name="redo"> 초안이 있는 ${has}명도 다시 쓰기(선생님이 고친 글은 그대로)</label>
    <div class="k-dialog__actions"><button type="button" class="k-btn k-btn--ghost" data-x>닫기</button><button class="k-btn k-btn--primary">요청</button></div></form>`;
  document.body.append(wrap);
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-x]')) wrap.remove(); });
  wrap.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const redo = e.target.redo.checked; wrap.remove();
    try {
      await setDoc(doc(db, 'setuk_jobs', jobId(S.term, S.subject, S.classKey)), { term: S.term, subject: S.subject, classKey: S.classKey, banned,
        aiJob: { status: 'queued', sids: l.map(s => s.id), redo, requestedAt: new Date().toISOString() } });
      toast('요청했습니다. 끝나면 목록에 초안이 보입니다.'); watch();
    } catch (err) { toast('요청 실패: ' + err.message); }
  };
};
function watch() {
  clearInterval(timer);
  const key = jobId(S.term, S.subject, S.classKey);
  const tick = async () => {
    if (key !== jobId(S.term, S.subject, S.classKey)) { clearInterval(timer); return; }
    const j = (await getDoc(doc(db, 'setuk_jobs', key))).data()?.aiJob || {};
    if (j.status === 'queued') $('#job').textContent = 'AI 대기 중…';
    else if (j.status === 'running') $('#job').textContent = `AI 초안 ${j.progress?.done ?? 0}/${j.progress?.total ?? '?'}`;
    else {
      clearInterval(timer); $('#job').textContent = j.status === 'error' ? `실패: ${j.message || ''}` : (j.message || '');
      const keep = cur, wasDirty = dirty;
      const q = await getDocs(query(collection(db, 'setuk'), where('term', '==', S.term), where('subject', '==', S.subject), where('classKey', '==', S.classKey)));
      docs = Object.fromEntries(q.docs.map(d => [d.data().studentId, d.data()]));
      paintList(); if (keep && !wasDirty) { cur = keep; paintEd(); }
    }
  };
  timer = setInterval(() => tick().catch(console.warn), 4000); tick().catch(console.warn);
}

// 금지어(학교 기재 요령) — appSettings/setuk.banned. 이 문서는 누구나 읽을 수 있는 설정이라 금지어만 둔다.
$('#ban').onclick = () => {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:16px;background:rgba(20,24,22,.32)';
  wrap.innerHTML = `<form class="k-dialog" role="dialog" aria-modal="true"><h2 class="k-dialog__title">금지어</h2>
    <p class="k-dialog__body">학교 기재 요령의 쓰면 안 되는 말. 쉼표나 줄로 나눕니다. AI 초안 요청과 검사에 씁니다.</p>
    <textarea class="k-textarea" name="w" rows="8">${esc(banned.join(', '))}</textarea>
    <div class="k-dialog__actions"><button type="button" class="k-btn k-btn--ghost" data-x>닫기</button><button class="k-btn k-btn--primary">저장</button></div></form>`;
  document.body.append(wrap);
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-x]')) wrap.remove(); });
  wrap.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const list = [...new Set(e.target.w.value.split(/[,\n]/).map(x => x.trim()).filter(Boolean))];
    try { await setDoc(doc(db, 'appSettings', 'setuk'), { banned: list }, { merge: true }); banned = list; wrap.remove(); toast('저장했습니다'); paintList(); if (cur) paintChecks(); }
    catch (err) { toast('저장 실패: ' + err.message); }
  };
};

// CSV: 반·번호·이름·세특(확정이 아니어도 지금 글)·바이트·상태
$('#csv').onclick = () => {
  const rows = [['반', '번호', '이름', '세특', '바이트', '상태']].concat(students().map(s => { const d = docs[s.id]; const t = textOf(d); return [classByKey[S.classKey].label, s.number, s.name, t, neisBytes(t), statusOf(d) || '없음']; }));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + SC.toCSV(rows)], { type: 'text/csv' }));
  a.download = `세특_${S.term}_${S.subject}_${classByKey[S.classKey]?.label || ''}.csv`; a.click();
};
await load();
if (P.get('stu') && students().some(s => s.id === P.get('stu'))) pick(P.get('stu'));
  return () => cleanups.forEach(f => f());
}
