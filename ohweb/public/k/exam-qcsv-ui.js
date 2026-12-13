// 과목 [평가] › 시험 › 문제 안의 CSV 받기·올리기(PLATFORM-DESIGN §8.54 조각 14). 형식·규칙은 admin.html 과 같은 ../exam-qcsv.js(planImport),
// 저장은 k/exam-question-core.js(정답은 exam_answers 에 따로, 제목·선택지는 중·러·영 자동 번역). 올린 CSV가 곧 그 시험의 문항 목록:
// ID 있는 행 수정 · ID 없는/이 시험에 없는 행 추가 · CSV에 없는 문항 삭제 · 행 순서 = 문항 순서. 오류가 한 줄이라도 있으면 아무것도 반영하지 않는다.
import { esc, chip, db, collection, getDocs, doc, updateDoc, query, where, toast } from './k.js?v=1203';
import { deleteField, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import * as QCSV from '../exam-qcsv.js?v=20261104a';
import { saveQuestionDoc, deleteQuestionDoc, translateTexts, examFormsOf } from './exam-question-core.js?v=1221';

const TYPE_FIELDS = { mc: ['options', 'optionsEn', 'optionsZh', 'optionsRu'], essay: ['minLen', 'maxLen'], code: ['inDesc', 'outDesc', 'inEx', 'outEx', 'boilerplate'] };
// 엑셀에서 "CSV(쉼표로 분리)"로 저장하면 EUC-KR 이라 UTF-8 로 읽으면 한글이 깨진다
const garbled = t => /�|ï¿½/.test(t) || t.includes('ê°') || t.includes('ë');
function readText(file) {
  const read = enc => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error || new Error('파일을 읽지 못했어요.')); r.readAsText(file, enc); });
  return read('UTF-8').then(t => garbled(t) ? read('EUC-KR') : t);
}
export const counts = p => { const n = s => p.items.filter(x => x.status === s).length;
  return { add: n('add'), update: n('update'), error: p.errorCount, del: p.deletions.length, moved: p.items.filter(x => x.status === 'same' && x.orderChanged).length, same: p.items.filter(x => x.status === 'same' && !x.orderChanged).length }; };

export function downloadCsv(st) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([QCSV.buildCsv(st.questions)], { type: 'text/csv;charset=utf-8;' }));
  a.download = `문항_${String(st.exam?.title || st.examId).replace(/[\\/:*?"<>|]/g, '_')}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast(st.questions.length ? `문항 ${st.questions.length}개를 받았어요. 정답이 들어 있으니 학생에게 보내지 마세요.` : '문항이 없어 예시 4문항이 든 양식을 받았어요. 예시 줄은 지우고 쓰세요.');
}
// 파일 고르기 → 읽어서 미리보기(st.csv)를 만든다
export function pickCsv(st, { render }) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.csv,text/csv'; inp.dataset.egCsvfile = '';
  inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    try {
      const text = await readText(file);
      const plan = QCSV.planImport(text, st.questions, examFormsOf(st.exam));
      if (plan.error) { toast(plan.error); return; }
      st.csv = { ...plan, fileName: file.name }; render();
    } catch (e) { toast('파일을 읽지 못했어요: ' + (e.message || e)); }
  };
  document.body.appendChild(inp); inp.style.display = 'none'; inp.click(); setTimeout(() => inp.remove(), 60000);
}
export function csvPreview(st) {
  const p = st.csv; if (!p) return '';
  const c = counts(p), nothing = !c.add && !c.update && !c.del && !c.moved;
  const tag = { add: chip('done', '추가'), update: chip('live', '수정'), error: chip('warn', '오류') };
  const stat = it => it.status === 'same' ? (it.orderChanged ? chip('', '순서만') : chip('', '그대로')) : tag[it.status];
  const rows = p.items.map(it => `<tr><td class="k-muted t-small">${it.line}줄</td><td>${stat(it)}</td><td>${esc(QCSV.QCSV_TYPE_LABEL[it.data.type] || '')}</td><td>${esc(it.data.title || '')}${it.errors.length ? `<div class="eg-err t-small">${it.errors.map(esc).join('<br>')}</div>` : it.fromOtherId ? '<div class="k-muted t-small">이 시험에 없는 문항ID → 새 문항으로 추가</div>' : ''}</td></tr>`).join('')
    + p.deletions.map(x => `<tr><td class="k-muted t-small">-</td><td>${chip('warn', '삭제')}</td><td>${esc(QCSV.QCSV_TYPE_LABEL[x.type] || x.type || '')}</td><td>${esc(x.title || '')}</td></tr>`).join('');
  return `<section class="eq-csv"><b>CSV 미리보기 · ${esc(p.fileName)}</b>
    <p class="t-small" style="margin:6px 0">추가 ${c.add} · 수정 ${c.update} · 삭제 <b>${c.del}</b> · 순서만 ${c.moved} · 그대로 ${c.same}${c.error ? ` · <b class="eg-err">오류 ${c.error}</b>` : ''}</p>
    ${c.error ? '<p class="eg-err t-small">오류가 있는 줄을 고쳐서 다시 올리세요. 오류가 하나라도 있으면 아무것도 반영하지 않아요.</p>' : ''}
    <div style="max-height:340px;overflow:auto"><table class="k-table"><thead><tr><th>줄</th><th>상태</th><th>유형</th><th>제목</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="row" style="margin-top:var(--space-2)"><button type="button" class="k-btn k-btn--sm k-btn--ghost" data-eq-csvcancel>취소</button><button type="button" class="k-btn k-btn--sm k-btn--primary" data-eq-csvapply${c.error || nothing ? ' disabled' : ''}>${nothing ? '바뀐 것 없음' : '반영'}</button></div></section>`;
}
// 제목·내용·보기를 zh/ru/en 으로 번역한 필드. 실패한 언어는 수정일 때 지워서(옛 문장의 번역이 남지 않게) [번역 보완]이 다시 잡게 한다.
async function translateFields(data, isUpdate) {
  const opts = data.type === 'mc' ? (data.options || []) : [];
  const texts = [data.title, ...(data.content ? [data.content] : []), ...opts];
  const langs = [['zh-cn', 'Zh'], ['ru', 'Ru'], ['en', 'En']];
  const settled = await Promise.allSettled(langs.map(([code]) => translateTexts(texts, code)));
  const out = {}; let failed = false;
  langs.forEach(([, cap], i) => {
    if (settled[i].status === 'fulfilled') {
      const r = settled[i].value; let j = 0;
      out['title' + cap] = r[j++] || '';
      if (data.content) out['content' + cap] = r[j++] || ''; else if (isUpdate) out['content' + cap] = deleteField();
      if (opts.length) out['options' + cap] = r.slice(j);
    } else { failed = true; if (isUpdate) { out['title' + cap] = deleteField(); out['content' + cap] = deleteField(); if (opts.length) out['options' + cap] = deleteField(); } }
  });
  return { out, failed };
}
// 반영. 끝나면 목록을 다시 읽도록 reload(st)를 부른다.
export async function applyCsv(st, { render, reload }) {
  const p = st.csv; if (!p || p.errorCount) return;
  const c = counts(p); let taken = 0;
  try { taken = (await getDocs(query(collection(db, 'exam_progress'), where('examId', '==', p.examId || st.examId)))).size; } catch (e) { /* 몰라도 진행 */ }
  const lines = [`추가 ${c.add}개, 수정 ${c.update}개, 삭제 ${c.del}개${c.moved ? `, 순서 변경 ${c.moved}개` : ''}를 반영할까요?`];
  if (c.del) lines.push('', '삭제할 문항:', ...p.deletions.slice(0, 10).map(x => '· ' + (x.title || x.id)), ...(c.del > 10 ? [`· …외 ${c.del - 10}개`] : []));
  if (taken) lines.push('', `※ 이 시험은 이미 ${taken}명이 응시(입장)했어요. 문항을 바꾸거나 지우면 결과·채점이 맞지 않을 수 있어요.`);
  if (!confirm(lines.join('\n'))) return;
  const failed = []; let done = 0, trFailed = 0;
  for (const it of p.items) {
    if (it.status === 'same' && !it.orderChanged) continue;
    try {
      if (it.status === 'same') { await updateDoc(doc(db, 'exam_questions', it.id), { order: it.order }); done++; continue; }
      const isUpdate = it.status === 'update', data = { ...it.data, examId: st.examId, order: it.order };
      if (isUpdate) {
        Object.entries(TYPE_FIELDS).forEach(([type, keys]) => { if (type !== data.type) keys.forEach(k => { data[k] = deleteField(); }); });
        if (data.type === 'essay') ['minLen', 'maxLen'].forEach(k => { if (!data[k]) data[k] = deleteField(); });
      }
      if (it.textChanged) { const tr = await translateFields(data, isUpdate); Object.assign(data, tr.out); if (tr.failed) trFailed++; }
      await saveQuestionDoc(db, isUpdate ? it.id : null, data, { createdAt: serverTimestamp() });
      done++;
    } catch (e) { failed.push(`${it.line}줄 「${it.data.title}」: ${e.message}`); }
  }
  for (const x of p.deletions) { try { await deleteQuestionDoc(db, x.id); done++; } catch (e) { failed.push(`삭제 「${x.title || x.id}」: ${e.message}`); } }
  st.csv = null; st.edit = null;
  await reload(st); render();
  if (failed.length) { st.csvFail = failed; render(); toast(`${failed.length}건을 저장하지 못했어요.`); }
  else toast(`문항 ${done}건을 반영했어요.` + (trFailed ? ` (번역 실패 ${trFailed}개 — 문제 고치기에서 다시 저장하면 번역돼요)` : ''));
}
