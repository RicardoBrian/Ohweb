// 시험 점수 확인(교사) — 평가에 붙은 제출물 출처(score_assessments.sources)를 학생별로 바로 본다.
// 제출물은 각 도구에 그대로 있고, 여기서는 가리키기만 한다(옮기거나 지우지 않음). PLATFORM-DESIGN §4.3~4.5.
//   work   {type, lessonId, blockId, label?}  → work/{학생}_{차시}_{블록}: 학생 작업 화면(k/work.html?embed=1)을 그대로 띄움
//                                               (스크래치 실행·.aia 실행기·코랩 링크·파이썬·저장 기록)
//   form   {type, formId, qs?:[문항 번호(구역 뺀 0부터)], label?} → student_form_responses: 글·사진·파일
//   ailab  {type, asIds:[반별 ai_assignments id], label?} → ai_pairs·ai_projects: 주제·사진 수·회차별 정확도·웹앱
//   exam   (평가의 source {type:'exam', examId, asIds}) → exam_results: 문항별 답·점수
// score_assessments 는 선생님만 읽는다(규칙) — 출처는 학생 화면(score_results 복사본)에 나가지 않는다.
import { db } from './firebase-config.js';
import { collection, getDocs, getDoc, doc, query, where } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { openViewer } from './score-viewer.js';
import { scratchStats, readAiaUse } from './score-auto.js?v=20261129d';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAFE = /^[A-Za-z0-9_-]{1,128}$/;
const TYPE_KO = { work: '작업', form: '설문', ailab: 'AI 실험실', exam: '시험' };
const OHINFO = 'https://kakainfo.com';

// 평가의 출처 목록(시험 연계 source 도 하나로 친다)
export function sourcesOf(a) {
  const list = (Array.isArray(a?.sources) ? a.sources : []).filter(s => s && TYPE_KO[s.type]);
  if (a?.source?.type === 'exam' && !list.some(s => s.type === 'exam')) list.unshift({ ...a.source });
  return list;
}
// 평가를 과목 안에서 보고 있으면 그 과목 id — [AI 실험실 관리] 링크가 ?course= 를 달아 그 화면에서도 과목 머리·[평가]로 돌아오게(grade-view.js 가 정함)
let courseCtx = '';
export const setSourceCourse = id => { courseCtx = String(id || ''); };
export const sourceLabel = s => s.label || TYPE_KO[s.type];

function injectStyle() {
  if (document.getElementById('ss-style')) return;
  const st = document.createElement('style');
  st.id = 'ss-style';
  st.textContent = `
  .ss-back { position: fixed; inset: 0; z-index: 20000; background: rgba(15,18,32,0.6); display: flex; align-items: center; justify-content: center; padding: 10px; }
  .ss-card { background: var(--bg-elevated, #fff); color: var(--text, #1d1d1f); border-radius: 16px; width: min(1560px, 100%); height: 96vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 24px 70px rgba(0,0,0,0.35); }
  .ss-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px 8px 16px; border-bottom: 1px solid var(--border, #e5e5ea); flex-wrap: wrap; }
  .ss-who { font-weight: 800; font-size: 0.98rem; white-space: nowrap; }
  .ss-sub { color: var(--sub, #666); font-size: 0.82rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1; }
  .ss-tabs { display: flex; gap: 4px; flex-wrap: wrap; padding: 8px 16px 0; }
  .ss-tab { font: inherit; font-size: 0.84rem; font-weight: 700; border: 1px solid var(--border, #ddd); background: var(--surface, #f5f5f7); color: var(--text, #1d1d1f); border-radius: 50px; padding: 5px 12px; cursor: pointer; }
  .ss-tab[aria-selected="true"] { background: var(--accent, #3b5bdb); border-color: var(--accent, #3b5bdb); color: #fff; }
  .ss-tab .t { opacity: .7; font-weight: 600; margin-right: 4px; }
  .ss-nav { font: inherit; width: 34px; height: 34px; border-radius: 50%; border: 1px solid var(--border, #ddd); background: var(--surface, #f5f5f7); color: var(--text, #1d1d1f); cursor: pointer; font-size: 1rem; }
  .ss-nav:disabled { opacity: .35; cursor: default; }
  .ss-x { width: 34px; height: 34px; border-radius: 50%; border: none; background: none; cursor: pointer; color: var(--sub, #666); font-size: 1.4rem; line-height: 1; }
  .ss-body { flex: 1; min-height: 0; overflow: auto; padding: 14px 18px; }
  .ss-body.frame { padding: 0; overflow: hidden; }
  .ss-body iframe { width: 100%; height: 100%; border: 0; display: block; }
  .ss-msg { color: var(--sub, #666); padding: 24px 4px; font-size: 0.9rem; }
  .ss-sec { margin: 0 0 18px; }
  .ss-sec h4 { margin: 0 0 6px; font-size: 0.92rem; }
  .ss-kv { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; font-size: 0.9rem; }
  .ss-kv b { color: var(--sub, #666); font-weight: 600; }
  .ss-tbl { border-collapse: collapse; font-size: 0.88rem; }
  .ss-tbl td, .ss-tbl th { border-bottom: 1px solid var(--border, #e5e5ea); padding: 5px 10px; text-align: left; vertical-align: top; }
  .ss-tbl th { color: var(--sub, #666); font-weight: 600; }
  .ss-ans { white-space: pre-wrap; word-break: break-word; }
  .ss-resp { border-top: 1px solid var(--border, #e5e5ea); padding-top: 10px; margin-top: 10px; }
  .ss-resp:first-child { border-top: 0; margin-top: 0; padding-top: 0; }
  .ss-when { color: var(--sub, #666); font-size: 0.82rem; margin-bottom: 6px; }
  .ss-body .fc-ans { margin: 0 0 12px; }
  .ss-body .fc-ans__q { display: block; font-weight: 700; font-size: 0.86rem; color: var(--sub, #555); margin-bottom: 2px; }
  .ss-body .fc-files { display: flex; flex-wrap: wrap; gap: 10px; }
  .ss-body .fc-file--img { display: inline-flex; flex-direction: column; gap: 4px; font-size: 0.8rem; text-decoration: none; color: inherit; }
  .ss-body .fc-file--img img { max-width: 360px; max-height: 280px; border-radius: 8px; border: 1px solid var(--border, #e5e5ea); cursor: zoom-in; }
  .ss-body .fc-none { color: var(--sub, #888); }
  .ss-card.side { display: grid; grid-template-columns: minmax(0, 1fr) 380px; grid-template-rows: auto minmax(0, 1fr); }
  .ss-card.side .ss-head { grid-column: 1 / -1; }
  .ss-main { display: flex; flex-direction: column; min-height: 0; min-width: 0; }
  .ss-side { border-left: 1px solid var(--border, #e5e5ea); overflow: auto; min-height: 0; padding: 12px 14px 16px; background: var(--bg-elevated, #fff); }
  @media (max-width: 900px) { .ss-card.side { grid-template-columns: 1fr; grid-template-rows: auto minmax(0, 1fr) 40%; } .ss-side { border-left: 0; border-top: 1px solid var(--border, #e5e5ea); } }
  .ss-btn { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 0.86rem; font-weight: 700; padding: 6px 14px; border-radius: 50px; border: 1px solid var(--border, #ddd); background: var(--surface, #f5f5f7); color: var(--text, #1d1d1f); text-decoration: none; }`;
  document.head.appendChild(st);
}

// forms-core(학생·선생님 설문 화면이 같이 쓰는 렌더러)는 kakainfo.com 에 있다.
let formsCore = null;
const loadFormsCore = () => (formsCore ||= import('https://kakainfo.com/kaka/forms-core.js?v=1135'));
const cache = new Map(); // 평가 하나를 보는 동안 학생을 넘겨도 다시 안 읽을 것(설문지·AI 실험실 배정의 모둠 등)
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f().catch(e => { cache.delete(k); throw e; })); return cache.get(k); };
const msOf = ts => ts?.toMillis ? ts.toMillis() : (ts?.seconds ? ts.seconds * 1000 : (typeof ts === 'string' ? Date.parse(ts) : Number(ts) || 0));
const whenOf = ts => { const m = msOf(ts); return m ? new Date(m).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; };

// AI 실험실: 이 학생이 든 모둠과 그 모둠의 지금 프로젝트(배정마다 모둠·프로젝트 목록을 한 번만 읽는다)
async function ailabOf(s, sid, memo) {
  let pair = null;
  for (const asId of (s.asIds || []).filter(x => SAFE.test(x))) {
    const pairs = await memo('pairs:' + asId, () => getDocs(query(collection(db, 'ai_pairs'), where('asId', '==', asId))).then(q => q.docs.map(d => ({ id: d.id, ...d.data() }))));
    pair = pairs.find(p => (p.members || []).includes(sid));
    if (pair) break;
  }
  if (!pair) return { pair: null, project: null, evals: [], last: null };
  const projs = await memo('projs:' + pair.asId, () => getDocs(query(collection(db, 'ai_projects'), where('asId', '==', pair.asId))).then(q => q.docs.map(d => ({ id: d.id, ...d.data() }))));
  const mine = projs.filter(p => p.pairId === pair.id).sort((a, b) => (b.round || 1) - (a.round || 1));
  const project = mine.find(x => x.id === pair.currentProjectId) || mine[0] || null;
  const evals = project ? Object.keys(project.evals || {}).filter(k => /^r\d+$/.test(k)).map(k => project.evals[k]).sort((a, b) => a.n - b.n) : [];
  return { pair, project, evals, last: evals[evals.length - 1] || null };
}

// scratch_assets 의 파일 하나(600KB 조각 {이름}_1, _2… 을 이어 붙임) → 바이트. 앱 인벤터 .aia 도 여기({MD5}.aia). k/scratch-fs.js 와 같은 방식.
const b64ToBytes = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
async function loadAsset(name) {
  const h = (await getDoc(doc(db, 'scratch_assets', name))).data(); if (!h) return null;
  const segs = [b64ToBytes(h.d || '')];
  for (let i = 1; i < (h.parts || 1); i++) segs.push(b64ToBytes((await getDoc(doc(db, 'scratch_assets', `${name}_${i}`))).data()?.d || ''));
  const all = new Uint8Array(segs.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of segs) { all.set(x, o); o += x.length; }
  return all;
}

// 자동 확인용 데이터(학생 하나): { app: work.stats, scratch: scratchStats(), ai: {project, last} }. 화면은 score-auto.js 가 만든다.
// 평가 하나를 보는 동안 모둠·프로젝트 목록은 한 번만 읽는다(clearAutoCache 로 비움).
const acache = new Map();
const aonce = (k, f) => { if (!acache.has(k)) acache.set(k, f().catch(e => { acache.delete(k); throw e; })); return acache.get(k); };
export const clearAutoCache = () => acache.clear();
export async function autoData(assess, sid) {
  const out = {};
  for (const s of sourcesOf(assess)) {
    if (s.type === 'work' && !out.app && !out.scratch && SAFE.test(s.lessonId || '') && SAFE.test(s.blockId || '')) {
      const w = await getDoc(doc(db, 'work', `${sid}_${s.lessonId}_${s.blockId}`));
      const d = w.exists() ? w.data() : null;
      if (d?.stats) {
        out.app = d.stats;
        // 센서를 놓은 앱만 .aia 를 열어 블록에서 쓰는 센서를 센다(못 읽으면 놓은 수로만)
        if ((d.stats.sensors || []).length && /^[0-9a-f]{32}\.aia$/.test(d.file || '')) {
          try { const b = await loadAsset(d.file); if (b) out.app = { ...d.stats, usedSensors: (await readAiaUse(b)).used }; } catch (e) { console.warn('aia', e); }
        }
      }
      else if (d?.projectId && SAFE.test(d.projectId)) {
        const pj = await getDoc(doc(db, 'scratch_projects', d.projectId));
        if (pj.exists() && pj.data().json) { try { out.scratch = scratchStats(pj.data().json); } catch { /* 깨진 작품은 자동 확인 없음 */ } }
      }
    }
    if (s.type === 'ailab' && !out.ai) { const r = await ailabOf(s, sid, aonce); out.ai = { project: r.project, last: r.last }; }
  }
  return out;
}

// ── 출처별 그리기: body 에 그린다. 반환값 없음 ──
const RENDER = {
  work(body, s, st) {
    if (!SAFE.test(s.lessonId || '') || !SAFE.test(s.blockId || '')) { body.innerHTML = '<p class="ss-msg">차시·블록 주소가 잘못되었습니다.</p>'; return; }
    body.classList.add('frame');
    body.innerHTML = `<iframe title="학생 작업" src="${new URL(`k/work.html?lesson=${encodeURIComponent(s.lessonId)}&block=${encodeURIComponent(s.blockId)}&stu=${encodeURIComponent(st.id)}&embed=1`, import.meta.url).href}"></iframe>`;
  },

  async form(body, s, st) {
    if (!SAFE.test(s.formId || '')) { body.innerHTML = '<p class="ss-msg">설문 주소가 잘못되었습니다.</p>'; return; }
    const [FC, form, resps] = await Promise.all([
      loadFormsCore(),
      once('form:' + s.formId, async () => { const d = await getDoc(doc(db, 'student_forms', s.formId)); return d.exists() ? d.data() : null; }),
      getDocs(query(collection(db, 'student_form_responses'), where('formId', '==', s.formId), where('respondentId', '==', st.id))).then(q => q.docs.map(d => d.data())),
    ]);
    if (!form) { body.innerHTML = '<p class="ss-msg">설문을 찾지 못했습니다(지워졌을 수 있음).</p>'; return; }
    if (!body.isConnected) return;
    if (!resps.length) { body.innerHTML = `<p class="ss-msg">「${esc(FC.titleOf(form))}」에 낸 응답이 없습니다.</p>`; return; }
    resps.sort((a, b) => msOf(b.submittedAt) - msOf(a.submittedAt));
    const only = Array.isArray(s.qs) && s.qs.length ? new Set(s.qs.map(Number)) : null;
    body.innerHTML = `<div class="ss-sec"><h4>${esc(FC.titleOf(form))}${resps.length > 1 ? ` · 응답 ${resps.length}개(최근 것부터)` : ''}</h4></div>` + resps.map(r => {
      const box = document.createElement('div');
      box.innerHTML = FC.answersHtml(form, r, { noAns: '답 없음' });
      if (only) [...box.children].forEach((el, i) => { if (!only.has(i)) el.remove(); });
      return `<div class="ss-resp"><div class="ss-when">낸 시각 ${esc(whenOf(r.submittedAt))}${r.editedAt ? ` · 고침 ${esc(whenOf(r.editedAt))}` : ''}</div>${box.innerHTML}</div>`;
    }).join('');
    // 사진은 팝업으로 크게(드라이브 미리보기 그림). 다른 파일은 드라이브에서 열린다.
    body.querySelectorAll('a.fc-file--img').forEach(a => a.addEventListener('click', e => {
      const id = a.querySelector('img')?.dataset.fid; if (!id) return;
      e.preventDefault();
      openViewer({ name: a.textContent.trim(), url: `https://lh3.googleusercontent.com/d/${id}=w2000`, mimeType: 'image/png' });
    }));
  },

  async ailab(body, s, st) {
    const { pair, project: p, evals, last } = await ailabOf(s, st.id, once);
    if (!body.isConnected) return;
    if (!pair) { body.innerHTML = '<p class="ss-msg">AI 실험실 모둠에 이 학생이 없습니다.</p>'; return; }
    const sum = pair.summary || {};
    const names = (pair.members || []).map(id => esc((pair.memberNames || {})[id] || id) + (id === pair.leaderId ? '★' : '')).join(' · ');
    const train = p?.counts?.train || {}, test = p?.counts?.test || {};
    const labels = (p?.labels || []).map(l => `<tr><td>${esc((l.emoji || '') + ' ' + (l.name || ''))}</td><td>${train[l.id] || 0}</td><td>${test[l.id] || 0}</td></tr>`).join('');
    const myStar = last?.stars?.[st.id];
    body.innerHTML = `
      <div class="ss-sec ss-kv">
        <b>모둠</b><span>${esc(pair.no || '')}모둠 · ${names}</span>
        <b>주제</b><span>${esc(p?.topic || sum.topic || '-')}${(p?.round || 1) > 1 ? ` · ${p.round}번째 모델` : ''}</span>
        <b>정확도</b><span><strong>${last?.pct != null ? `${last.pct}%` : sum.acc != null ? `${sum.acc}%` : '평가 안 함'}</strong>${last ? ` (테스트 ${last.correct ?? '?'}/${last.total ?? '?'} · ${esc(whenOf(last.at))})` : ''}</span>
        <b>공개</b><span>${p?.published ? `<a href="${OHINFO}/aiapp.html?id=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">${esc(sum.title || '웹앱')} ↗</a>` : '아직 안 함'}</span>
      </div>
      ${labels ? `<div class="ss-sec"><h4>레이블 · 사진 수</h4><table class="ss-tbl"><tr><th>레이블</th><th>학습</th><th>테스트</th></tr>${labels}</table></div>` : ''}
      ${evals.length ? `<div class="ss-sec"><h4>회차별 평가</h4><table class="ss-tbl"><tr><th>회</th><th>정확도</th><th>원인 · 고칠 점</th></tr>${evals.map(r => `<tr><td>${r.n}</td><td>${r.pct != null ? r.pct + '%' : '오차 ' + esc(r.mae)}</td><td class="ss-ans">${esc([(r.cause || []).join(', '), r.causeText, r.fix].filter(Boolean).join(' / '))}</td></tr>`).join('')}</table></div>` : ''}
      ${myStar ? `<div class="ss-sec"><h4>이 학생의 별점</h4><div class="ss-ans">${'★'.repeat(Number(myStar.s) || 0)} ${esc(myStar.reason || '')}</div></div>` : ''}
      <p><a class="ss-btn" href="${new URL('k/ailab.html', import.meta.url).href}${courseCtx ? '?course=' + encodeURIComponent(courseCtx) : ''}" target="_blank" rel="noopener">AI 실험실 관리 ↗</a></p>`;
  },

  async exam(body, s, st) {
    const asIds = (s.asIds || []).filter(x => SAFE.test(x));
    const rows = (await Promise.all(asIds.map(asId => getDocs(query(collection(db, 'exam_results'), where('asId', '==', asId), where('studentId', '==', st.id))).then(q => q.docs.map(d => d.data())))))
      .flat().sort((a, b) => (a.qIdx ?? 0) - (b.qIdx ?? 0));
    if (!body.isConnected) return;
    if (!rows.length) { body.innerHTML = '<p class="ss-msg">시험 답안이 없습니다(안 봤거나 아직 제출 전).</p>'; return; }
    const val = v => typeof v === 'string' ? v : JSON.stringify(v ?? '');
    body.innerHTML = `<table class="ss-tbl" style="width:100%"><tr><th style="width:28%">문항</th><th>답</th><th style="white-space:nowrap">점수</th><th style="width:22%">채점</th></tr>${rows.map(r => `<tr>
      <td>${esc(r.title || '')}</td><td class="ss-ans">${esc(val(r.value))}</td><td style="white-space:nowrap">${esc(r.score ?? '-')} / ${esc(r.maxScore ?? '')}</td><td class="ss-ans">${esc(String(r.feedback ?? '').slice(0, 400))}</td></tr>`).join('')}</table>`;
  },
};

// 제출물 보기 창. students = 지금 표의 학생 순서([{id, number, name}]), index = 누른 학생.
// side(aside, 학생) 를 주면 오른쪽에 채점 칸을 그린다(학생을 넘기면 다시 그림).
export function openSources(assess, students, index, startTab = 0, side = null) {
  injectStyle();
  const list = sourcesOf(assess);
  let i = index, tab = Math.min(startTab, Math.max(0, list.length - 1));
  const back = document.createElement('div');
  back.className = 'ss-back';
  back.innerHTML = `<div class="ss-card${side ? ' side' : ''}" role="dialog" aria-label="제출물">
    <div class="ss-head"><button class="ss-nav" data-go="-1" title="앞 학생 (←)" aria-label="앞 학생">‹</button><button class="ss-nav" data-go="1" title="다음 학생 (→)" aria-label="다음 학생">›</button>
      <span class="ss-who"></span><span class="ss-sub">${esc(assess.title || '')}</span><button class="ss-x" title="닫기 (Esc)" aria-label="닫기">×</button></div>
    <div class="ss-main"><div class="ss-tabs" role="tablist"></div><div class="ss-body"></div></div>${side ? '<aside class="ss-side" aria-label="채점"></aside>' : ''}</div>`;
  document.body.appendChild(back);
  const $b = sel => back.querySelector(sel);
  const paint = async () => {
    const st = students[i];
    $b('.ss-who').textContent = `${st.number ?? ''}번 ${st.name || ''}`;
    back.querySelectorAll('[data-go]').forEach(b => { b.disabled = !students[i + Number(b.dataset.go)]; });
    $b('.ss-tabs').innerHTML = list.map((s, k) => `<button class="ss-tab" role="tab" data-tab="${k}" aria-selected="${k === tab}"><span class="t">${esc(TYPE_KO[s.type])}</span>${esc(s.label || '')}</button>`).join('');
    const old = $b('.ss-body'), body = old.cloneNode(false); // 다른 학생·탭으로 가면 이전 iframe·늦게 온 응답을 버린다
    body.className = 'ss-body'; old.replaceWith(body);
    if (side) side($b('.ss-side'), st);
    if (!list.length) { body.innerHTML = '<p class="ss-msg">이 평가에 연결된 제출물 출처가 없습니다.</p>'; return; }
    body.innerHTML = '<p class="ss-msg">불러오는 중…</p>';
    try { await RENDER[list[tab].type](body, list[tab], st); }
    catch (e) { console.error(e); if (body.isConnected) body.innerHTML = `<p class="ss-msg">불러오지 못했습니다: ${esc(e.message)}</p>`; }
  };
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); cache.clear(); };
  const go = d => { if (students[i + d]) { i += d; paint(); } };
  const onKey = e => {
    if (document.querySelector('.sv-back')) return; // 사진 팝업이 위에 있으면 그쪽이 먼저
    if (e.key === 'Escape') close();
    else if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  };
  document.addEventListener('keydown', onKey);
  back.addEventListener('click', e => {
    if (e.target === back || e.target.closest('.ss-x')) return close();
    const g = e.target.closest('[data-go]'); if (g) return go(Number(g.dataset.go));
    const t = e.target.closest('[data-tab]'); if (t) { tab = Number(t.dataset.tab); paint(); }
  });
  paint();
  return close;
}

// 창 없이 제출물 하나를 그 자리(body)에 그린다 — kaká 채점 화면(k/grade.html)이 쓴다. student = {id, number, name}.
export function renderSource(body, src, student) { injectStyle(); return RENDER[src.type](body, src, student); }
