// 과목 [평가] 탭의 평가 계획 보기·고치기(PLATFORM-DESIGN §4.2·§8.27). 저장은 assess_plans/{과목ID} 배열을 통째로.
// 계산(기본점수·나올 수 있는 점수·논술형)은 assess-plan.js — 저장하지 않는다.
import { esc, chip, dialog, toast, newId, nv, classLabel, db, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, collection, query, where, serverTimestamp } from './k.js?v=1203';
import { classKey } from '../score-core.js?v=1201';
import { sourceChoices } from './assess-tools.js?v=3';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1136';
import { subsOf, leavesOf, areaBase, essayPoints, itemPoints, possibleScores, planSummary, planIssues, levelsText, parseLevels, weekLabel, parseStds } from './assess-plan.js?v=1201';

const pref = id => doc(db, 'assess_plans', id);
export async function loadPlan(courseId) {
  const s = await getDoc(pref(courseId));
  return s.exists() ? { id: s.id, ...s.data() } : null;
}

const ib = (attrs, ic, tip) => `<button type="button" class="k-ibtn" ${attrs} data-tip="${esc(tip)}" aria-label="${esc(tip)}">${icon(ic)}</button>`;
const stdTip = (plan, code) => { const s = (plan.standards || []).find(x => x.code === code); return s ? `<abbr title="${esc(s.text)}">${esc(code)}</abbr>` : esc(code); };
const whenText = w => w?.month ? weekLabel(w) : '';
const AI = { allow: 'AI 허용', deny: 'AI 금지' };

// ── 채점 잇기(§8.28): 영역.scoreId → score_assessments. 반별 채점 수는 score_results(점수가 들어간 학생) ──
const termOf = c => `${c.year}-${c.semester}`;
// 미응시: 평가의 제출물 출처(sources·시험 source) 어디에도 낸 기록이 없는 학생. 내기만 하고 비어 있는 것(빈 작품·빈 설문·빈 AI 프로젝트)은 낸 것으로 친다.
//  work = work/{학생}_{차시}_{블록} 문서, form = 설문 응답, ailab = 모둠에 프로젝트가 있음, exam = exam_progress.status 'submitted'.
//  출처가 없는 평가(파일 올리기 등)는 알 수 없음 → null.
//  낸 기록이 없어도 선생님이 점수를 준 학생(기본점수 등, status 'missing' 이 아닌 점수)은 미응시로 세지 않는다.
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const rowsOf = async (col, field, val) => (await getDocs(query(collection(db, col), where(field, '==', val)))).docs.map(d => ({ id: d.id, ...d.data() }));
export async function submittedIds(a) {
  const srcs = (Array.isArray(a?.sources) ? a.sources : []).filter(Boolean);
  if (a?.source?.type === 'exam') srcs.push(a.source);
  const ids = new Set(); let known = false;
  await Promise.all(srcs.map(async s => {
    if (s.type === 'work' && SAFE_ID.test(s.lessonId || '') && SAFE_ID.test(s.blockId || '')) {
      known = true;
      (await rowsOf('work', 'lessonId', s.lessonId)).forEach(w => { if (w.blockId === s.blockId && w.studentId) ids.add(w.studentId); });
    } else if (s.type === 'form' && SAFE_ID.test(s.formId || '')) {
      known = true;
      (await rowsOf('student_form_responses', 'formId', s.formId)).forEach(r => r.respondentId && ids.add(r.respondentId));
    } else if (s.type === 'ailab' || s.type === 'exam') {
      for (const asId of (s.asIds || []).filter(x => SAFE_ID.test(x))) {
        known = true;
        if (s.type === 'exam') (await rowsOf('exam_progress', 'asId', asId)).forEach(p => p.status === 'submitted' && p.studentId && ids.add(p.studentId));
        else {
          const [pairs, projs] = await Promise.all([rowsOf('ai_pairs', 'asId', asId), rowsOf('ai_projects', 'asId', asId)]);
          const has = new Set(projs.map(p => p.pairId));
          pairs.filter(p => has.has(p.id)).forEach(p => (p.members || []).forEach(m => ids.add(m)));
        }
      }
    }
  }));
  return known ? ids : null;
}
// 과목 [평가] 탭 채점 현황: 계획 영역에 이은 평가 + 이 과목 반에 배정한 이 학기 평가(계획과 안 이은 것도) → byId. mine = 계획에 안 이은 것(최근 순).
export async function loadScoreStatus(course, plan) {
  const all = (await getDocs(collection(db, 'score_assessments'))).docs.map(d => ({ id: d.id, ...d.data() }));
  const linked = new Set((plan?.areas || []).map(a => a.scoreId).filter(Boolean));
  const keys = new Set((course.classes || []).map(c => classKey(course.schoolName, course.grade, c)));
  const ms = v => v?.toMillis ? v.toMillis() : (v ? Date.parse(v) || 0 : 0);
  const mine = all.filter(a => a.term === termOf(course) && !linked.has(a.id) && (a.classKeys || []).some(k => keys.has(k)))
    .sort((p, q) => ms(q.createdAt) - ms(p.createdAt)).map(a => a.id);
  const ids = [...linked, ...mine];
  const stu = (await getDocs(query(collection(db, 'students'), where('schoolName', '==', course.schoolName)))).docs.map(d => ({ id: d.id, ...d.data() })).filter(x => !x.isTester); // 깍두기(isTester, 반마다 30번 — 선생님 테스트용)는 평가·기록 명단에서 뺀다
  const inClass = key => stu.filter(x => classKey(x.schoolName, x.grade, x.class) === key);
  const byId = {};
  await Promise.all(ids.map(async aid => {
    const a = all.find(x => x.id === aid);
    if (!a) return;
    const [rs, sub] = await Promise.all([
      getDocs(query(collection(db, 'score_results'), where('assessmentId', '==', aid))).then(q => q.docs.map(d => d.data())),
      submittedIds(a).catch(e => { console.warn('미응시 확인 실패', aid, e); return null; }),
    ]);
    const scored = new Set(rs.filter(r => r.status !== 'missing' && typeof r.score === 'number').map(r => r.studentId));
    byId[aid] = { a, rows: (a.classKeys || []).map(key => ({ key, cls: key.split('__c')[1] || key, total: inClass(key).length,
      graded: rs.filter(r => r.classKey === key && typeof r.score === 'number').length, published: (a.publishedClasses || []).includes(key), ongoing: (a.ongoingClasses || []).includes(key),
      absent: sub ? inClass(key).filter(x => !sub.has(x.id) && !scored.has(x.id)).sort((p, q) => (Number(p.number) || 0) - (Number(q.number) || 0)) : null })) };
  }));
  return { all: all.filter(a => a.term === termOf(course)), byId, mine };
}
// 채점은 kaká 채점 화면(k/grade.html, §8.31)으로. 옛 화면(score.html)은 거기서 링크.
// 과목 화면 안에서 쓸 때는 setScoreBase(과목ID)를 불러 두면 같은 자리(course.html#score=)로 열린다
let scoreBase = '';
export const setScoreBase = id => { scoreBase = id || ''; };
export const scoreHref = (aid, key) => scoreBase ? `course.html?id=${encodeURIComponent(scoreBase)}#score=${encodeURIComponent(aid)}${key ? '&c=' + encodeURIComponent(key) : ''}`
  : `grade.html?a=${encodeURIComponent(aid)}${key ? '&c=' + encodeURIComponent(key) : ''}`;
function scoreLine(a, st) {
  if (!a.scoreId) return `<p class="pa-meta">${chip('', '채점 연결 없음')} <button type="button" class="k-btn k-btn--sm" data-pstart="${a.id}">채점 시작</button> <button type="button" class="k-btn k-btn--sm k-btn--ghost" data-plink="${a.id}">있는 평가와 잇기</button></p>`;
  const s = st.byId[a.scoreId];
  if (!s) return `<p class="pa-meta">${chip('warn', '이은 평가를 찾지 못함')} ${ib(`data-plink="${a.id}"`, 'link', '다른 평가와 잇기')}</p>`;
  const diff = [];
  if (Number(s.a.maxScore) !== Number(a.max)) diff.push(`만점 ${s.a.maxScore} (계획 ${a.max})`);
  if (s.a.baseScore != null && Number(s.a.baseScore) !== areaBase(a)) diff.push(`기본점수 ${s.a.baseScore} (계획 ${areaBase(a)})`);
  const cls = s.rows.map(r => `<a href="${scoreHref(s.a.id, r.key)}">${esc(classLabel(r.cls))}</a> ${r.graded}${r.total ? '/' + r.total : ''}명${r.published ? ' ' + chip('done', '공개') : r.total && r.graded < r.total ? ' ' + chip('warn', `남음 ${r.total - r.graded}`) : ''}${r.absent?.length ? ' ' + chip('warn', `미응시 ${r.absent.length}`) : ''}`).join(' · ');
  const abs = s.rows.filter(r => r.absent?.length).map(r => `<a href="${scoreHref(s.a.id, r.key)}">${esc(classLabel(r.cls))}</a> ${r.absent.map(x => `${esc(x.number ?? '')} ${esc(x.name || '')}`.trim()).join(', ')}`);
  const noSrc = s.rows.length && s.rows.every(r => r.absent === null);
  return `<p class="pa-meta">채점 <a href="${scoreHref(s.a.id)}"><b>${esc(s.a.title)}</b></a> ${ib(`data-plink="${a.id}"`, 'link', '다른 평가와 잇기')}<br>${cls || '<span class="k-muted">대상 반 없음</span>'}</p>
    ${abs.length ? `<p class="pa-meta pa-absent">미응시(낸 기록 없음) — ${abs.join(' · ')}</p>` : noSrc ? '' : s.rows.length ? `<p class="k-muted t-small pa-meta pa-absent">미응시 없음</p>` : ''}
    ${diff.length ? `<p class="k-muted t-small pa-meta">계획과 다름: ${esc(diff.join(' · '))}</p>` : ''}`;
}
const gradedSum = (a, st) => { const s = st?.byId[a.scoreId]; if (!s) return ''; const g = s.rows.reduce((t, r) => t + r.graded, 0), n = s.rows.reduce((t, r) => t + r.total, 0), ab = s.rows.reduce((t, r) => t + (r.absent?.length || 0), 0); return ` · 채점 ${g}${n ? '/' + n : ''}${ab ? ` · 미응시 ${ab}` : ''}`; };


function levelRows(plan, l, head, editAttr) {
  const lv = l.levels || [];
  return lv.map((v, i) => `<tr>${i === 0 ? `<td rowspan="${lv.length}" class="pa-el">${head}${editAttr ? ' ' + ib(editAttr, 'pencil', '요소 고치기') : ''}</td>` : ''}
    <td>${esc(v.text)}</td><td class="num">${esc(v.score)}</td></tr>`).join('')
    || `<tr><td class="pa-el">${head}${editAttr ? ' ' + ib(editAttr, 'pencil', '요소 고치기') : ''}</td><td class="k-muted">수행 수준이 없습니다</td><td></td></tr>`;
}
function itemRows(plan, a, s, it) {
  const tag = `${esc(it.name)} <span class="k-muted">${itemPoints(it)}점</span>${it.essay ? ' ' + chip('', '논술형') : ''}`;
  if (!it.parts?.length) return levelRows(plan, it, tag, `data-pitem="${it.id}" data-area="${a.id}" data-sub="${s.id}"`);
  return `<tr><td colspan="3" class="pa-el">${tag} ${ib(`data-pitem="${it.id}" data-area="${a.id}" data-sub="${s.id}"`, 'pencil', '요소 고치기')}</td></tr>`
    + it.parts.map(p => levelRows(plan, p, `<span class="pa-part">${esc(p.name)} <span class="k-muted">${esc(p.points)}점</span></span>`, `data-ppart="${p.id}" data-item="${it.id}" data-area="${a.id}" data-sub="${s.id}"`)).join('');
}
function areaView(plan, a, st) {
  const subs = subsOf(a), multi = !!a.subs?.length;
  const tables = subs.map(s => `${multi ? `<h4 class="t-small pa-sub">${esc(s.name)} <span class="k-muted">${esc(s.max)}점 · 기본 ${areaBase({ items: s.items })}</span></h4>` : ''}
    <table class="k-table pa-table"><thead><tr><th>평가 요소</th><th>수행 수준</th><th class="num">점수</th></tr></thead><tbody>
    ${(s.items || []).map(it => itemRows(plan, a, s, it)).join('')}</tbody></table>
    <button type="button" class="k-btn k-btn--sm k-btn--ghost" data-padd-item="${a.id}" data-sub="${s.id}">요소 넣기</button>`).join('');
  const ps = possibleScores(a);
  return `<details class="pa-area" data-open-id="${a.id}"><summary><b>${esc(a.name)}</b> <span class="k-muted">${esc(a.max)}점 · 기본 ${areaBase(a)}${whenText(a.when) ? ' · ' + whenText(a.when) : ''}${gradedSum(a, st)}</span></summary>
    <div class="pa-body">
      <p class="pa-meta">${a.task ? esc(a.task) : '<span class="k-muted">수행과제 없음</span>'} ${ib(`data-parea="${a.id}"`, 'pencil', '영역 고치기')}</p>
      ${st ? scoreLine(a, st) : ''}
      <p class="k-muted t-small pa-meta">성취기준 ${(a.standards || []).map(c => stdTip(plan, c)).join(' · ') || '없음'} · 평가 방법 ${esc((a.methods || []).join('·') || '없음')} · ${AI[a.ai] || 'AI 정하지 않음'}${a.aiNote ? ` (${esc(a.aiNote)})` : ''}</p>
      ${tables}
      <p class="k-muted t-small">나올 수 있는 점수 ${ps.join(' · ')}</p>
    </div></details>`;
}
function weeksView(plan, lessons) {
  const ws = plan.weeks || [];
  if (!ws.length) return '';
  const lessonsOf = w => lessons.filter(l => l.weekId === w.id);
  return `<details class="pa-area"><summary><b>주차별 계획</b> <span class="k-muted">${ws.length}주 · 차시 ${lessons.filter(l => l.weekId).length}개 이음</span></summary><div class="pa-body" style="overflow-x:auto">
    <table class="k-table pa-table"><thead><tr><th>주</th><th>단원 · 성취기준</th><th>수업·평가 연계의 주안점</th><th>차시</th></tr></thead><tbody>
    ${ws.map(w => `<tr><td class="pa-nowrap">${esc(weekLabel(w))}${w.assess ? '<br>' + chip('warn', '수행평가') : ''}</td>
      <td>${esc(w.unit || '')}<br><span class="k-muted t-small">${(w.standards || []).map(c => stdTip(plan, c)).join(' · ')}</span></td>
      <td>${esc(w.focus || '')}<br><span class="k-muted t-small">${esc((w.methods || []).join(' · '))}</span></td>
      <td>${lessonsOf(w).map(l => `<a href="lesson.html?id=${l.id}">${esc(l.no)} ${esc(l.name)}</a>`).join('<br>') || '<span class="k-muted">–</span>'} ${ib(`data-pweek="${w.id}"`, 'pencil', '주차 고치기')}</td></tr>`).join('')}
    </tbody></table></div></details>`;
}
function stdView(plan) {
  const ss = plan.standards || [];
  if (!ss.length) return '';
  return `<details class="pa-area"><summary><b>성취기준별 성취수준</b> <span class="k-muted">${ss.length}개 · A~E (세특 근거 문장)</span></summary><div class="pa-body">
    ${ss.map(s => `<p class="pa-std"><b>[${esc(s.code)}]</b> ${esc(s.text)}</p><dl class="pa-lv">${'ABCDE'.split('').map(k => s.levels?.[k] ? `<dt>${k}</dt><dd>${esc(s.levels[k])}</dd>` : '').join('')}</dl>`).join('')}
  </div></details>`;
}
export const PLAN_CSS = `
  .pa { max-width: 760px; margin-bottom: var(--space-6); }
  .pa-area { margin: 0 0 var(--space-2); }
  .pa-area > summary { cursor: pointer; padding: 6px 0; }
  .pa-body { padding: 4px 0 var(--space-4) 18px; }
  .pa-meta { margin: 0 0 6px; }
  .pa-table { margin: 6px 0; }
  .pa-table td { vertical-align: top; }
  .pa-el { width: 34%; }
  .pa-part { display: block; padding-left: 12px; }
  .pa-sub { margin: var(--space-3) 0 0; }
  .pa-nowrap { white-space: nowrap; }
  .pa-std { margin: var(--space-3) 0 4px; }
  .pa-lv { display: grid; grid-template-columns: 20px 1fr; gap: 2px 8px; margin: 0; font-size: 14px; color: var(--ink-2); }
  .pa-lv dd { margin: 0; }
  .pa-sum { margin: 0 0 var(--space-3); }
  .pa .k-callout { max-width: 560px; margin-bottom: var(--space-3); }`;

export function planView(plan, lessons, open = new Set(), st = null) {
  if (!plan) return `<section class="pa"><div class="k-callout"><span class="k-callout__label">평가 계획이 없습니다</span>
    <span>학교 평가계획서를 받으면 Claude가 옮겨 넣습니다. 직접 만들려면 빈 계획에서 영역을 넣으세요.</span>
    <span><button type="button" class="k-btn k-btn--sm" id="pa-new">빈 평가 계획 만들기</button></span></div></section>`;
  const sum = planSummary(plan), issues = planIssues(plan), cut = plan.cut || [90, 80, 70, 60];
  const html = `<section class="pa"><div class="unit__head"><h2 class="t-heading">평가 계획</h2>${ib('id="pa-cut"', 'pencil', '성취도 기준 고치기')}</div>
    <p class="pa-sum">수행평가 ${sum.total}점 · 영역 ${plan.areas?.length || 0}개 · 논술형 ${sum.essayPct}%${sum.essay ? ` (${sum.essay}점)` : ''}. 성취도는 성취율 A ${cut[0]}% · B ${cut[1]}% · C ${cut[2]}% · D ${cut[3]}% 이상, 그 아래 E.
      ${plan.source ? `<br><span class="k-muted t-small">${esc(plan.source)}</span>` : ''}</p>
    ${issues.length ? `<div class="k-callout k-callout--warn"><span class="k-callout__label">앞뒤가 안 맞는 곳 ${issues.length}개</span><span>${issues.map(i => esc(i.msg)).join('<br>')}</span></div>` : ''}
    ${(plan.areas || []).map(a => areaView(plan, a, st)).join('')}
    <p><button type="button" class="k-btn k-btn--sm" id="pa-add-area">영역 넣기</button></p>
    ${weeksView(plan, lessons)}${stdView(plan)}
    <p class="k-muted t-small">기본점수는 요소마다 가장 낮은 수준을 더한 값입니다(미제출 점수). 최하점(−1)은 쓰지 않습니다.</p></section>`;
  return open.size ? html.replace(/<details class="pa-area" data-open-id="([^"]+)">/g, (m, id) => open.has(id) ? m.replace('>', ' open>') : m) : html;
}
export const openAreas = () => new Set([...document.querySelectorAll('details.pa-area[open][data-open-id]')].map(d => d.dataset.openId));

// ── 고치기 ──
const ta = (name, label, value, hint = '', rows = 5) => `<label class="k-field"><span class="k-label">${label}</span><textarea class="k-textarea" name="${name}" rows="${rows}">${esc(value)}</textarea>${hint ? `<span class="k-hint">${hint}</span>` : ''}</label>`;
const chk = (name, label, on, danger) => `<label class="chk"${danger ? '' : ' style="color:inherit"'}><input type="checkbox" name="${name}"${on ? ' checked' : ''}> ${label}</label>`;
const parseWhen = t => { const m = String(t || '').match(/(\d{1,2})\s*월\s*(\d)\s*주/); return m ? { month: Number(m[1]), week: Number(m[2]) } : null; };
const num = v => Number(String(v).replace(/[^\d.]/g, '')) || 0;

async function levelsFrom(v) {
  const { levels, bad } = parseLevels(v.levels);
  if (bad.length) { toast(`점수로 시작하지 않는 줄이 있습니다: ${bad[0]}`); return null; }
  return levels;
}

// 클릭 처리. 처리했으면 true. ctx = { courseId, plan(), setPlan(p), render() }
export async function onPlanClick(b, ctx) {
  const d = b.dataset, plan = ctx.plan();
  const save = async patch => {
    await updateDoc(pref(ctx.courseId), { ...patch, updatedAt: serverTimestamp() });
    ctx.setPlan({ ...plan, ...patch }); ctx.render();
  };
  const area = id => plan.areas.find(a => a.id === id);
  const subItems = (a, sid) => a.subs?.length ? a.subs.find(s => s.id === sid).items : a.items;
  const putItems = (a, sid, items) => a.subs?.length ? { ...a, subs: a.subs.map(s => s.id === sid ? { ...s, items } : s) } : { ...a, items };
  const putArea = a => plan.areas.map(x => x.id === a.id ? a : x);

  if (b.id === 'pa-new') {
    await setDoc(pref(ctx.courseId), { courseId: ctx.courseId, source: '', cut: [90, 80, 70, 60], areas: [], weeks: [], standards: [], affective: [], updatedAt: serverTimestamp() });
    ctx.setPlan(await loadPlan(ctx.courseId)); ctx.render(); return true;
  }
  if (!plan) return false;
  if (b.id === 'pa-cut') {
    const c = plan.cut || [90, 80, 70, 60];
    const v = await dialog({ title: '성취도 기준', body: '성취율(원점수 ÷ 만점) 하한입니다. 그 아래는 E.', fields: ['A', 'B', 'C', 'D'].map((k, i) => ({ key: k, label: `${k} 이상(%)`, value: c[i], type: 'number' })) });
    if (!v) return true;
    const cut = ['A', 'B', 'C', 'D'].map(k => num(v[k]));
    if (cut.some((x, i) => i && x >= cut[i - 1])) { toast('A > B > C > D 순서로 쓰세요.'); return true; }
    await save({ cut }); return true;
  }
  if (b.id === 'pa-add-area' || d.parea) {
    const a = d.parea ? area(d.parea) : { id: newId(), name: '', max: 0, standards: [], when: null, task: '', methods: [], ai: 'deny', aiNote: '', items: [] };
    const v = await dialog({ title: d.parea ? '영역 고치기' : '영역 넣기', ok: d.parea ? '저장' : '영역 넣기', fields: [
      { key: 'name', label: '영역 이름', value: a.name, placeholder: '문제를 해결하는 프로그래밍하기' },
      { key: 'max', label: '만점(= 반영 비율 %)', value: a.max, type: 'number' },
      { key: 'when', label: '평가 시기', value: whenText(a.when), placeholder: '9월 3주' },
      { key: 'standards', label: '성취기준', value: (a.standards || []).join(', '), placeholder: '9정03-05, 9정03-06' },
      { key: 'methods', label: '평가 방법', value: (a.methods || []).join(', '), placeholder: '논술, 포트폴리오', hint: '쉼표로 나눕니다.' }],
      extra: ta('task', '수행과제', a.task || '', '', 2)
        + `<label class="k-field"><span class="k-label">AI 사용</span><select class="k-select" name="ai"><option value="deny"${a.ai !== 'allow' ? ' selected' : ''}>금지</option><option value="allow"${a.ai === 'allow' ? ' selected' : ''}>허용 — 제출에 AI 사용 기록(도구·프롬프트)</option></select></label>`
        + `<label class="k-field"><span class="k-label">AI 허용 범위·금지 행위</span><input class="k-input" name="aiNote" value="${esc(a.aiNote || '')}" autocomplete="off"></label>`
        + (d.parea ? chk('del', '이 영역을 지웁니다', false, true) : '') });
    if (!v) return true;
    if (v.del) { await save({ areas: plan.areas.filter(x => x.id !== a.id) }); toast(`"${a.name}" 영역을 지웠습니다.`); return true; }
    if (!v.name.trim()) { toast('영역 이름을 쓰세요.'); return true; }
    const na = { ...a, name: v.name.trim(), max: num(v.max), when: parseWhen(v.when), standards: parseStds(v.standards), methods: v.methods.split(/[,·]/).map(s => s.trim()).filter(Boolean), task: v.task.trim(), ai: v.ai === 'allow' ? 'allow' : 'deny', aiNote: v.aiNote.trim() };
    await save({ areas: d.parea ? putArea(na) : [...plan.areas, na] }); return true;
  }
  if (d.paddItem || d.pitem) {
    const a = area(d.paddItem || d.area), items = subItems(a, d.sub);
    const it = d.pitem ? items.find(x => x.id === d.pitem) : { id: newId(), name: '', points: 0, essay: false, levels: [] };
    const hasParts = !!it.parts?.length;
    const v = await dialog({ title: d.pitem ? '평가 요소 고치기' : '평가 요소 넣기', ok: d.pitem ? '저장' : '요소 넣기',
      body: hasParts ? `하위 요소 ${it.parts.length}개(${it.parts.map(p => esc(p.name)).join(', ')})는 각각 고칩니다. 배점은 하위 합 ${itemPoints(it)}점.` : '',
      fields: [{ key: 'name', label: '평가 요소', value: it.name }, ...(hasParts ? [] : [{ key: 'points', label: '배점', value: it.points, type: 'number' }])],
      extra: (hasParts ? '' : ta('levels', '수행 수준', levelsText(it.levels), '한 줄에 "점수 설명". 같은 점수에 설명이 둘이면 두 줄로 씁니다.', 7))
        + chk('essay', '논술형 요소', it.essay) + (d.pitem ? chk('del', '이 요소를 지웁니다', false, true) : '') });
    if (!v) return true;
    if (v.del) { await save({ areas: putArea(putItems(a, d.sub, items.filter(x => x.id !== it.id))) }); return true; }
    if (!v.name.trim()) { toast('평가 요소 이름을 쓰세요.'); return true; }
    const ni = { ...it, name: v.name.trim(), essay: !!v.essay };
    if (!hasParts) {
      const levels = await levelsFrom(v); if (!levels) return true;
      Object.assign(ni, { points: num(v.points) || (levels[0]?.score ?? 0), levels });
    }
    await save({ areas: putArea(putItems(a, d.sub, d.pitem ? items.map(x => x.id === it.id ? ni : x) : [...items, ni])) }); return true;
  }
  if (d.ppart) {
    const a = area(d.area), items = subItems(a, d.sub), it = items.find(x => x.id === d.item), p = it.parts.find(x => x.id === d.ppart);
    const v = await dialog({ title: '하위 요소 고치기', body: esc(it.name), fields: [{ key: 'name', label: '하위 요소', value: p.name }, { key: 'points', label: '배점', value: p.points, type: 'number' }],
      extra: ta('levels', '수행 수준', levelsText(p.levels), '한 줄에 "점수 설명".', 6) });
    if (!v) return true;
    const levels = await levelsFrom(v); if (!levels) return true;
    const np = { ...p, name: v.name.trim() || p.name, points: num(v.points), levels };
    const ni = { ...it, parts: it.parts.map(x => x.id === p.id ? np : x) };
    await save({ areas: putArea(putItems(a, d.sub, items.map(x => x.id === it.id ? ni : x))) }); return true;
  }
  if (d.pstart) {
    const a = area(d.pstart), c = ctx.course;
    const criteria = subsOf(a).flatMap(s => (s.items || []).flatMap(it => it.parts?.length
      ? it.parts.map(p => ({ label: `${it.name} · ${p.name}`, max: Number(p.points) || 0, levels: (p.levels || []).map(v => ({ score: v.score, desc: v.text })) }))
      : [{ label: it.name, max: Number(it.points) || 0, levels: (it.levels || []).map(v => ({ score: v.score, desc: v.text })) }]));
    const choices = await sourceChoices(c, ctx.status()?.all || []);
    const v = await dialog({ title: '채점 시작', ok: '평가 만들기', extra: choices.length ? `<label class="k-field"><span class="k-label">제출물 출처 (선택)</span><select class="k-select" name="src"><option value="">없음 — 점수만 넣음</option>${choices.map(x => `<option value="${x.i}">${esc(x.label)}</option>`).join('')}</select><span class="k-hint">AI 실험실 과제·차시의 스크래치 등 칸을 고르면 채점 화면에서 학생 작품을 바로 봅니다.</span></label>` : '', body: `시험 점수 확인에 "${esc(a.name)}" 평가를 만듭니다 — 만점 ${a.max}점, 미제출 기본점수 ${areaBase(a)}점, 평가 요소 ${criteria.length}개(수행 수준 그대로), 대상 ${c.classes.map(classLabel).join(' ')}. 학생 공개는 채점 화면에서 반별로 합니다.`,
      fields: [{ key: 'title', label: '평가 이름', value: a.name }] });
    if (!v) return true;
    const ref = await addDoc(collection(db, 'score_assessments'), { title: v.title.trim() || a.name, subject: c.name, term: termOf(c), maxScore: Number(a.max), baseScore: areaBase(a), criteria,
      classKeys: c.classes.map(k => classKey(c.schoolName, c.grade, k)), publishedClasses: [], plan: { courseId: ctx.courseId, areaId: a.id }, ...(v.src !== '' && v.src != null && choices[Number(v.src)] ? { sources: [choices[Number(v.src)].source] } : {}), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    ctx.dropStatus();
    await save({ areas: putArea({ ...a, scoreId: ref.id }) });
    toast('평가를 만들었습니다. 반 이름을 누르면 채점 화면이 열립니다.'); return true;
  }
  if (d.plink) {
    const a = area(d.plink), list = ctx.status()?.all || [];
    const v = await dialog({ title: '채점과 잇기', body: `"${esc(a.name)}" 영역을 시험 점수 확인의 평가와 잇습니다. 점수·공개는 그 평가 그대로입니다.`,
      extra: `<label class="k-field"><span class="k-label">평가 (${esc(termOf(ctx.course))}학기)</span><select class="k-select" name="aid"><option value="">잇지 않음</option>
        ${list.map(x => `<option value="${x.id}"${x.id === a.scoreId ? ' selected' : ''}>${esc(x.subject || '')} · ${esc(x.title)} (${esc(x.maxScore)}점)</option>`).join('')}</select></label>` });
    if (!v) return true;
    const na = { ...a }; if (v.aid) na.scoreId = v.aid; else delete na.scoreId;
    ctx.dropStatus();
    await save({ areas: putArea(na) }); return true;
  }
  if (d.pweek) {
    const w = plan.weeks.find(x => x.id === d.pweek);
    const v = await dialog({ title: `${weekLabel(w)} 고치기`, fields: [
      { key: 'unit', label: '단원', value: w.unit || '' },
      { key: 'standards', label: '성취기준', value: (w.standards || []).join(', ') },
      { key: 'methods', label: '수업 방법', value: (w.methods || []).join(', ') }],
      extra: ta('focus', '수업·평가 연계의 주안점', w.focus || '', '', 3) + chk('assess', '수행평가 주', w.assess) });
    if (!v) return true;
    const nw = { ...w, unit: v.unit.trim(), standards: parseStds(v.standards), methods: v.methods.split(/[,·]\s*/).map(s => s.trim()).filter(Boolean), focus: v.focus.trim(), assess: !!v.assess };
    await save({ weeks: plan.weeks.map(x => x.id === w.id ? nw : x) }); return true;
  }
  return false;
}

// 차시 창: 주차 고르기(고르면 성취기준 칸이 비어 있을 때 그 주 성취기준을 채운다)
export function weekSelect(plan, weekId) {
  if (!plan?.weeks?.length) return '';
  return `<label class="k-field"><span class="k-label">계획서 주차</span><select class="k-select" name="weekId" data-week-pick><option value="">고르지 않음</option>
    ${plan.weeks.map(w => `<option value="${w.id}"${w.id === weekId ? ' selected' : ''}>${esc(weekLabel(w))} · ${esc(w.unit || '')}${w.assess ? ' · 수행평가' : ''}</option>`).join('')}</select>
    <span class="k-hint">고르면 그 주 성취기준이 붙습니다.</span></label>`;
}
document.addEventListener('change', e => {
  const s = e.target.closest?.('[data-week-pick]');
  if (!s || !window.__kakaPlan) return;
  const w = window.__kakaPlan.weeks.find(x => x.id === s.value);
  const inp = s.closest('form')?.querySelector('input[name="standards"]');
  if (w && inp) inp.value = w.standards.join(', ');
});
export { essayPoints, leavesOf };
