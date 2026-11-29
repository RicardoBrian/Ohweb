// 설문지(student_forms · student_form_responses) 결과 보기 — 학생 k/forms.html 과 선생님 admin k/forms.html 이 같이 쓴다.
// 데이터는 옛 formlab·formfill·forms.html 그대로: 응답 answers = 질문(구역 뺀) 순서대로 [{question, type, answer}]
// (아주 옛 응답은 질문 id 키 객체). 설문·응답은 학생(비로그인 포함)이 쓴 값이라 글은 모두 이스케이프, 링크는 https 만.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
export const safeHttps = u => { const s = String(u ?? '').trim(); return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : ''; };
export const ms = ts => ts?.toMillis ? ts.toMillis() : (ts?.seconds ? ts.seconds * 1000 : (typeof ts === 'number' ? ts : 0));
export const fieldQs = form => (form.questions || []).filter(q => q.type !== 'section');
export const qText = q => typeof q.text === 'string' ? q.text : (q.text?.ko || '');
export const titleOf = f => typeof f.title === 'string' ? f.title : (f.title?.ko || f.title?.en || '');
// 응답을 낸 설문 주소(새 화면). 옛 /formfill?id= 도 여기로 온다.
export const fillUrl = id => `https://kakainfo.com/k/form.html?id=${encodeURIComponent(id)}`;

// 질문 q(구역 뺀 순서 qi)에 대한 답. 자리가 어긋났으면(설문을 고친 뒤 낸 응답) 같은 질문 글로 찾는다.
export function ansOf(r, q, qi) {
  const a = r.answers;
  if (!a) return undefined;
  if (!Array.isArray(a)) return a[q.id];
  let el = a[qi];
  if (el === undefined || (el && typeof el === 'object' && el.question && qText(q) && el.question !== qText(q))) {
    const byText = a.find(x => x && typeof x === 'object' && x.question === qText(q));
    if (byText) el = byText;
  }
  return el && typeof el === 'object' && 'answer' in el ? el.answer : el;
}
// 보기 답: 글로 저장(formfill)하지만 아주 옛 것은 번호
export const optLabel = (q, a) => String(q.options && q.options[a] !== undefined && typeof a === 'number' ? q.options[a] : a);
const empty = a => a === undefined || a === null || a === '' || (Array.isArray(a) && !a.length);
const linkify = s => esc(s).replace(/(https:\/\/[^\s<&]+)/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
const driveId = u => { const m = String(u || '').match(/\/d\/([^/]+)|[?&]id=([^&]+)/); const id = m ? (m[1] || m[2]) : ''; return /^[A-Za-z0-9_-]+$/.test(id) ? id : ''; };
const isImg = n => /\.(jpe?g|png|gif|webp|bmp|heic|heif)$/i.test(String(n || ''));

// 첨부 하나: 드라이브 그림이면 작은 그림, 아니면 이름 링크
export function fileHtml(f, who = '') {
  const url = safeHttps(f?.url), name = f?.name || 'file', id = driveId(url);
  const cap = `${who ? esc(who) + ' · ' : ''}${esc(name)}`;
  if (!url) return `<span class="fc-file">${cap}</span>`;
  const href = id ? `https://drive.google.com/file/d/${id}/view` : url;
  return id && isImg(name)
    ? `<a class="fc-file fc-file--img" href="${esc(href)}" target="_blank" rel="noopener"><img src="https://lh3.googleusercontent.com/d/${id}=w240" data-fid="${id}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='https://drive.google.com/thumbnail?id='+this.dataset.fid+'&amp;sz=w240'}"><span>${cap}</span></a>`
    : `<a class="fc-file" href="${esc(href)}" target="_blank" rel="noopener">${cap}</a>`;
}

// 문항별 요약. L = { none, more:n=>'', who:r=>'' }
export function summaryHtml(form, resps, L) {
  let qi = -1;
  return (form.questions || []).map(q => {
    if (q.type === 'section') return qText(q) ? `<h3 class="fc-sec">${esc(qText(q))}</h3>` : '';
    qi++;
    const i = qi, got = resps.map(r => ({ r, a: ansOf(r, q, i) })).filter(x => !empty(x.a));
    const head = `<h4 class="fc-q">${esc(qText(q))}<span class="fc-n">${got.length}/${resps.length}</span></h4>`;
    if (!got.length) return `<section class="fc-block">${head}<p class="fc-none">${esc(L.none)}</p></section>`;
    if (['mc', 'dropdown', 'checkbox'].includes(q.type)) {
      const counts = new Map((q.options || []).filter(o => o !== '').map(o => [o, 0]));
      got.forEach(({ a }) => (Array.isArray(a) ? a : [a]).forEach(v => { const k = optLabel(q, v); counts.set(k, (counts.get(k) || 0) + 1); }));
      return `<section class="fc-block">${head}<div class="fc-bars">${[...counts].map(([o, c]) => { const p = Math.round(c / got.length * 100);
        return `<div class="fc-bar"><span class="fc-bar__label">${esc(o)}</span><span class="fc-bar__track"><i style="width:${p}%"></i></span><span class="fc-bar__val">${c} · ${p}%</span></div>`; }).join('')}</div></section>`;
    }
    if (q.type === 'file') return `<section class="fc-block">${head}<div class="fc-files">${got.flatMap(({ r, a }) => (Array.isArray(a) ? a : []).map(f => fileHtml(f, L.who(r)))).join('')}</div></section>`;
    const shown = got.slice(0, L.limit || 1e9);
    return `<section class="fc-block">${head}<ul class="fc-texts">${shown.map(({ r, a }) => `<li>${L.who(r) ? `<b>${esc(L.who(r))}</b>` : ''}${linkify(String(a))}</li>`).join('')}</ul>${got.length > shown.length ? `<p class="fc-none">${esc(L.more(got.length - shown.length))}</p>` : ''}</section>`;
  }).join('');
}

// 응답 하나의 답 전체
export function answersHtml(form, r, L) {
  return fieldQs(form).map((q, i) => {
    const a = ansOf(r, q, i);
    const v = empty(a) ? `<span class="fc-none">${esc(L.noAns)}</span>`
      : q.type === 'file' ? `<div class="fc-files">${(Array.isArray(a) ? a : []).map(f => fileHtml(f)).join('')}</div>`
      : Array.isArray(a) ? esc(a.map(x => optLabel(q, x)).join(', '))
      : ['mc', 'dropdown'].includes(q.type) ? esc(optLabel(q, a)) : linkify(String(a));
    return `<div class="fc-ans"><span class="fc-ans__q">${esc(qText(q))}</span><div>${v}</div></div>`;
  }).join('');
}

// CSV(엑셀용 BOM). L = { who, when, name:r=>'' }
export function downloadCsv(form, resps, L) {
  const qs = fieldQs(form);
  const rows = resps.map(r => [L.name(r), ms(r.submittedAt) ? new Date(ms(r.submittedAt)).toLocaleString('ko-KR') : '', ...qs.map((q, i) => {
    const a = ansOf(r, q, i);
    if (empty(a)) return '';
    if (q.type === 'file') return (Array.isArray(a) ? a : []).map(f => f.url || f.name).join(' | ');
    return Array.isArray(a) ? a.map(x => optLabel(q, x)).join(' | ') : optLabel(q, a);
  })]);
  const csv = [[L.who, L.when, ...qs.map(qText)], ...rows].map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const el = document.createElement('a'); el.href = url; el.download = `${(titleOf(form) || 'survey').replace(/[\\/:*?"<>|]/g, '_')}_${L.file}.csv`; el.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 결과 모양(두 화면 공통). 막대는 초록 하나 — 보기마다 색을 바꾸지 않는다.
export const CSS = `
.fc-sec { font: 600 16px/24px var(--font-sans); margin: var(--space-6) 0 0; }
.fc-block { margin: var(--space-5) 0 0; max-width: 640px; }
.fc-q { font: 600 15px/22px var(--font-sans); margin: 0 0 var(--space-2); display: flex; gap: var(--space-2); align-items: baseline; }
.fc-n { font: 400 13px/18px var(--font-sans); color: var(--ink-3); font-variant-numeric: tabular-nums; }
.fc-none { margin: 0; color: var(--ink-3); font: 400 14px/20px var(--font-sans); }
.fc-bars { display: grid; gap: 6px; }
.fc-bar { display: grid; grid-template-columns: minmax(80px, 200px) minmax(80px, 1fr) 72px; gap: var(--space-3); align-items: center; font: 400 14px/20px var(--font-sans); }
.fc-bar__label { overflow-wrap: anywhere; }
.fc-bar__track { height: 8px; border-radius: var(--radius-full); background: var(--surface-2); overflow: hidden; }
.fc-bar__track i { display: block; height: 100%; background: var(--accent); }
.fc-bar__val { color: var(--ink-2); font-variant-numeric: tabular-nums; }
.fc-texts { list-style: none; margin: 0; padding: 0; }
.fc-texts li { padding: 6px 0; border-bottom: 1px solid var(--line); font: 400 14px/21px var(--font-sans); white-space: pre-wrap; overflow-wrap: anywhere; }
.fc-texts b { font-weight: 600; margin-right: var(--space-2); }
.fc-files { display: flex; flex-wrap: wrap; gap: var(--space-3); }
.fc-file { font: 400 14px/20px var(--font-sans); color: var(--accent-ink); overflow-wrap: anywhere; }
.fc-file--img { display: grid; gap: 4px; width: 140px; text-decoration: none; }
.fc-file--img img { width: 140px; height: 105px; object-fit: cover; border-radius: var(--radius-md); background: var(--surface-2); }
.fc-file--img span { font-size: 12px; line-height: 16px; color: var(--ink-2); }
.fc-ans { display: grid; gap: 2px; margin: 0 0 var(--space-3); font: 400 15px/22px var(--font-sans); white-space: pre-wrap; overflow-wrap: anywhere; }
.fc-ans__q { font: 500 13px/18px var(--font-sans); color: var(--ink-2); white-space: normal; }
.fc-block a, .fc-ans a { color: var(--accent-ink); }
@media (max-width: 600px) { .fc-bar { grid-template-columns: 1fr 64px; } .fc-bar__label { grid-column: 1 / -1; } }
`;
