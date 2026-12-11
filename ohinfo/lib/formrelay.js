// 설문 넘기기(구글 폼 공개 응답 주소로 대신 응답) — functions/api/survey.js 가 쓰고, tools/dev/formrelay-test.mjs 로 시험한다.
// 학생이 kaká 에서 자기 언어로 쓴 답 → (서술형만 한국어로 번역) → 폼의 entry.번호=값 으로 formResponse 에 POST.
import { normGC } from './student-api.js';

// 폼에 넣을 값들. 학교·학년·반·번호·수업은 학생 정보로 채운다(학생이 따로 쓰지 않음).
export function buildBody(spec, student, { rows = [], longs = [] }, scaleKo) {
  const p = new URLSearchParams(), put = (entry, v) => { if (entry != null && v !== undefined && v !== '') p.set(`entry.${entry}`, String(v)); };
  const i = spec.info || {};
  put(i.school, student.schoolName || '');
  put(i.level, /초등/.test(student.schoolName || '') ? '초등학교' : /고등/.test(student.schoolName || '') ? '고등학교' : '중학교');
  put(i.grade, `${normGC(student.grade)}학년`);
  put(i.class, normGC(student.class));
  put(i.number, student.number);
  put(i.subject, spec.subject);
  spec.rows.forEach((r, k) => put(r.entry, scaleKo[(Number(rows[k]) || 0) - 1]));
  spec.longs.forEach((l, k) => put(l.entry, longs[k] || ''));
  p.set('fvv', '1'); p.set('fbzx', String(Date.now()));
  if (spec.pageHistory) p.set('pageHistory', spec.pageHistory);
  return p;
}

// 성공이면 { ok:true }. 구글은 기록되면 200 + 확인 화면(“다른 응답 제출” 링크 usp=form_confirm), 빠진 칸이 있으면 400 을 준다.
// 확인 문구는 폼마다 바꿀 수 있고(EBS 폼은 “응답해 주셔서 감사합니다.”) “다른 응답 제출” 링크도 끌 수 있다(2026-12-11 홍명교·아유나 건).
export async function submitToGoogle(spec, body, fetchFn = fetch) {
  const r = await fetchFn(spec.form, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString(), redirect: 'manual' });
  const text = r.status === 200 ? await r.text() : '';
  // 확인 화면 = 문항(role=listitem)이 없고, 확인 문구 칸(vHW8K)이나 “다른 응답 제출” 링크가 있다. 중간 쪽이면 200 이어도 문항이 있다.
  const ok = r.status === 200 && !/role="listitem"/.test(text) && /class="vHW8K"|usp=form_confirm|freebirdFormviewerViewResponseConfirm|응답이 기록|Your response has been recorded/.test(text);
  return { ok, status: r.status, hint: ok ? '' : ((text.match(/<title>(.*?)<\/title>/)?.[1] || '').slice(0, 60) + (r.status === 200 ? (/role="listitem"/.test(text) ? ' · 문항 화면' : ' · 문항 없음') : '')) };
}

const LANG = { zh: '중국어', ru: '러시아어', en: '영어' };
// 서술 답을 한국어로(Claude Haiku). 학생 글이라 뜻을 바꾸지 않고 그대로 옮기게 한다.
export async function translateToKo(apiKey, texts, fromLang, fetchFn = fetch) {
  const todo = texts.map((t, i) => [i, String(t || '').trim()]).filter(([, t]) => t);
  if (!todo.length) return texts.map(() => '');
  const r = await fetchFn('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2026-10-21' },
    body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 2048, thinking: { type: 'disabled' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: { type: 'object', properties: { ko: { type: 'array', items: { type: 'string' } } }, required: ['ko'], additionalProperties: false } } },
      system: `중학생이 ${LANG[fromLang] || fromLang}로 쓴 설문 서술 답을 한국어로 옮겨라. 뜻을 더하거나 빼지 말고, 학생 말투 그대로 자연스러운 한국어 한 문장 안팎으로. 다른 설명은 쓰지 마라. 입력 배열과 같은 길이·순서의 배열 ko 만 돌려라.`,
      messages: [{ role: 'user', content: JSON.stringify(todo.map(([, t]) => t)) }] }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`번역 실패 HTTP ${r.status} ${d.error?.message || ''}`.trim());
  const ko = JSON.parse(d.content?.find(b => b.type === 'text')?.text || '{}').ko;
  if (!Array.isArray(ko) || ko.length !== todo.length) throw new Error('번역 결과가 올바르지 않습니다.');
  const out = texts.map(() => ''); todo.forEach(([i], k) => { out[i] = String(ko[k] || '').trim(); });
  return out;
}
