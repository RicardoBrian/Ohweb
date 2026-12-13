// 도구(AI 실험실·스크래치…)를 평가의 한 가지 입력 방식으로 붙이는 어댑터 + "도구에서 가져오기" 대화상자 (PLATFORM-DESIGN §8.55).
// 도구 입력은 평가 문서 sources[] 한 칸(`{type, …, label}`)으로 붙는다 — 단수 `source` 는 시험 연동 계약(exam-score-sync.js)이라 그대로 둔다.
// 어댑터 하나 = 도구 하나. 필요한 것 네 가지:
//   candidates({db, course, classKeys}) → [{key, title, meta, classKeys, source}]  가져올 수 있는 묶음(제출 단위)
//   matches(source, cand) → 이 평가의 출처가 그 묶음이면 true ("이미 있음", 이어 쓰기)
//   (낸 학생 판정) = assess-view.js submittedIds   (제출물 보기) = score-sources.js 의 renderSource
// 평가 만들기·채점·공개·이의신청·이력·학기 성적은 평가 단위 기존 기능을 그대로 쓴다 — 여기선 평가 문서만 만든다.
import { db, collection, doc, getDoc, getDocs, addDoc, serverTimestamp, esc, toast, loadLessons, orderLessons } from './k.js?v=1203';
import { fsDecode } from 'https://kakainfo.com/kaka/render.js?v=1230';
import * as SC from '../score-core.js';
import { box } from './assess-form.js?v=2';
import { ailabRubric } from './assess-rubric.js?v=1';

// AI 실험실: ai_assignments 는 반마다 한 문서라, 같은 제목·종류끼리 묶어 "과제 하나"로 보인다. 상태(ON/OFF)로 거르지 않는다(끝난 과제는 대부분 OFF).
export const ailab = {
  type: 'ailab', name: 'AI 실험실', label: 'AI 실험실', empty: '배정한 AI 실험실 과제가 없습니다.',
  note: '과제를 고르면 평가가 만들어지고, 모둠·학생 제출물은 채점 화면에서 이름을 눌러 봅니다.',
  async candidates({ course, classKeys }) {
    const rows = (await getDocs(collection(db, 'ai_assignments'))).docs.map(d => ({ id: d.id, ...d.data() }));
    const want = course ? new Set((course.classes || []).map(c => SC.classKey(course.schoolName, course.grade, c))) : null;
    const groups = new Map();
    for (const r of rows) {
      if (!r.schoolName || !SC.nv(r.grade) || !SC.nv(r.class)) continue;
      const ck = SC.classKey(r.schoolName, r.grade, r.class);
      if (want && !want.has(ck)) continue;
      const k = `${String(r.title || '').trim()}|${r.kind || 'image'}`;
      if (!groups.has(k)) groups.set(k, { key: k, title: String(r.title || '').trim() || '(제목 없음)', kind: r.kind || 'image', asIds: [], classKeys: [] });
      const g = groups.get(k); g.asIds.push(r.id); if (!g.classKeys.includes(ck)) g.classKeys.push(ck);
    }
    const KIND = { image: '사진', text: '글', table: '표' };
    return [...groups.values()].sort((a, b) => a.title.localeCompare(b.title, 'ko')).map(g => ({
      key: g.key, title: g.title, classKeys: g.classKeys, meta: `${KIND[g.kind] || g.kind} · ${g.classKeys.length}개 반`,
      source: { type: 'ailab', asIds: g.asIds, label: 'AI 실험실' },
    }));
  },
  rubricName: '데이터 수집 · AI 적용 · 프로그램(정확도) 3요소와 수준 설명으로 시작 — 채점 화면 [자동 확인]이 수준을 제안',
  rubric: ailabRubric,
  matches: (s, cand) => s?.type === 'ailab' && (s.asIds || []).some(id => cand.source.asIds.includes(id)),
};

// 수업 칸(스크래치·앱 인벤터·파이썬·코랩·글쓰기): 차시 문서의 도구 칸 하나 = 평가 하나. 제출물은 work/{학생}_{차시}_{칸} 이고 이미 `work` 출처로 보기·미응시 계산·자동 확인이 된다
// (스크래치 작품 = work.projectId → scratch_projects, 앱 인벤터 = work.file → scratch_assets). 그래서 새 type 을 만들지 않고 같은 `{type:'work', lessonId, blockId}` 를 쓴다.
const WORK_TOOLS = { scratch: '스크래치', appinventor: '앱 인벤터', python: '파이썬', colab: '코랩', write: '글쓰기' };
export const work = {
  type: 'work', name: '수업 작품', label: '', tag: false, pick: '수업 칸', // tag:false = 목록 줄에 도구 이름을 따로 안 붙임(계획에서 이은 평가 대부분이 work 출처)
  empty: '이 과목 차시에 스크래치·앱 인벤터·파이썬·코랩·글쓰기 칸이 없습니다.',
  note: '차시의 도구 칸을 고르면 평가가 만들어지고, 학생 작품은 채점 화면에서 이름을 눌러 바로 실행해 봅니다.',
  async candidates({ course }) {
    if (!course) return [];
    const lessons = orderLessons(course, await loadLessons(course.id)), out = [];
    const classKeys = (course.classes || []).map(c => SC.classKey(course.schoolName, course.grade, c));
    for (const l of lessons) {
      if (!l.docId) continue;
      const d = fsDecode((await getDoc(doc(db, 'docs', l.docId))).data() || {});
      for (const b of d.blocks || []) {
        if (b.type !== 'tool' || !WORK_TOOLS[b.data?.tool]) continue;
        const name = String(b.data.title || '').trim() || String(l.name || '').trim() || WORK_TOOLS[b.data.tool];
        out.push({ key: `${l.id}|${b.id}`, title: name, classKeys, meta: `${l.no} ${String(l.name || '').trim()} · ${WORK_TOOLS[b.data.tool]}${b.data.optional ? ' · 연습' : ''}`,
          source: { type: 'work', lessonId: l.id, blockId: b.id, label: name } });
      }
    }
    return out;
  },
  matches: (s, cand) => s?.type === 'work' && s.lessonId === cand.source.lessonId && s.blockId === cand.source.blockId,
};
export const ADAPTERS = [ailab, work];

// 이 평가가 어떤 도구에서 왔나(목록 표시용): 맞는 어댑터 이름들
export const toolNames = a => ADAPTERS.filter(ad => ad.tag !== false && (a?.sources || []).some(s => s?.type === ad.type)).map(ad => ad.name);

// 대화상자: 묶음을 고르면 평가를 만들어(이미 있으면 그 평가로) onDone(평가ID) 로 넘긴다.
// assessments: 지금 있는 평가들, classByKey/labelOf: 반 이름, term/course: 새 평가에 넣을 학기·과목
export async function importFromTool(adapter, { course, assessments, term, clsLabel, onDone }) {
  const m = box(`${adapter.title || adapter.name + '에서 가져오기'}`, '<p class="g-note">불러오는 중…</p>');
  try {
    const cands = await adapter.candidates({ course });
    const existing = c => assessments.find(a => (a.sources || []).some(s => adapter.matches(s, c)));
    if (!cands.length) { m.body.innerHTML = `<p class="g-note">${esc(adapter.empty)}</p>`; return; }
    m.body.innerHTML = `<p class="g-note">${esc(adapter.note)} 요소는 '결과물' 하나로 시작하고, 나누거나 수준(루브릭)을 넣는 건 채점 화면의 [평가 고치기]에서 합니다. 점수·공개는 다른 평가와 같습니다.</p>
      <label class="k-field"><span class="k-label">${esc(adapter.pick || '과제')}</span><select class="k-select" id="ti-c">${cands.map((c, i) => `<option value="${i}">${esc(c.title)} — ${esc(c.meta)}${existing(c) ? ' (이미 있음)' : ''}</option>`).join('')}</select></label>
      <div class="af-grid" style="grid-template-columns:2fr 1fr"><label class="k-field"><span class="k-label">평가 이름</span><input class="k-input" id="ti-t"></label>
      <label class="k-field"><span class="k-label">만점</span><input class="k-input" id="ti-m" type="number" min="1" step="any" value="100"></label></div>
      ${adapter.rubric ? `<label class="gs-opts" style="margin:0"><span><input type="checkbox" id="ti-r" checked> 기본 평가 기준으로 시작</span></label><p class="g-note">${esc(adapter.rubricName)}</p>` : ''}
      <p class="g-note" id="ti-n"></p>`;
    const sel = m.q('#ti-c'), ti = m.q('#ti-t'), btn = () => m.q('#ti-ok');
    const sync = () => {
      const c = cands[Number(sel.value)], ex = existing(c);
      ti.value = ex ? ex.title : c.title; ti.disabled = m.q('#ti-m').disabled = !!ex; if (m.q('#ti-r')) m.q('#ti-r').disabled = !!ex; if (ex) m.q('#ti-m').value = ex.maxScore ?? '';
      m.q('#ti-n').textContent = `대상 반: ${c.classKeys.map(clsLabel).join(', ')}${ex ? ' — 이미 만든 평가로 이어 갑니다.' : ''}`;
      if (btn()) btn().textContent = ex ? '평가로 가기' : '평가 만들기';
    };
    m.foot.insertAdjacentHTML('beforeend', '<button class="k-btn k-btn--primary" id="ti-ok">평가 만들기</button>');
    sel.onchange = sync; sync();
    btn().onclick = async ev => {
      const c = cands[Number(sel.value)], ex = existing(c);
      if (ex) { m.close(); return onDone(ex.id); }
      const title = ti.value.trim(), maxScore = Number(m.q('#ti-m').value);
      if (!title) return toast('평가 이름을 쓰세요.');
      if (!(maxScore > 0)) return toast('만점은 0보다 커야 합니다.');
      ev.target.disabled = true;
      const criteria = adapter.rubric && m.q('#ti-r')?.checked ? adapter.rubric(maxScore) : [{ label: '결과물', max: maxScore }]; // 채점 화면은 요소 칸에 점수를 넣으므로 요소 하나로 시작 — 나누려면 [평가 고치기]
      try {
        const ref = await addDoc(collection(db, 'score_assessments'), { title, subject: course?.name || '', term, maxScore, baseScore: null, criteria, classKeys: c.classKeys, publishedClasses: [],
          sources: [c.source], createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        m.close(); onDone(ref.id, { id: ref.id, title, subject: course?.name || '', term, maxScore, baseScore: null, criteria, classKeys: c.classKeys, publishedClasses: [], sources: [c.source] });
      } catch (err) { toast('실패: ' + err.message); ev.target.disabled = false; }
    };
  } catch (err) { m.body.innerHTML = `<p class="g-err">${esc(err.message)}</p>`; }
}

// 평가 계획 영역 [채점 시작]에서 쓰는 "제출물 출처(선택)" 목록: 모든 어댑터의 후보 + 이미 다른 평가가 쓰는 것은 제외.
// 돌려줌: [{ i, label, source }] — 고른 번호(i)로 source 를 찾는다. 못 읽으면 빈 목록(출처 없이 시작)
export async function sourceChoices(course, assessments = []) {
  const out = [];
  for (const ad of ADAPTERS) {
    let cs = []; try { cs = await ad.candidates({ course }); } catch { /* 도구 목록을 못 읽어도 채점 시작은 된다 */ }
    for (const c of cs) {
      if (assessments.some(a => (a.sources || []).some(s => ad.matches(s, c)))) continue;
      out.push({ i: out.length, label: `${ad.name} · ${c.title} (${c.meta})`, source: c.source });
    }
  }
  return out;
}
