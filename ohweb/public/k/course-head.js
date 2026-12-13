// 과목 머리(PLATFORM-DESIGN §8.51): 과목 이름 + 탭 수업 · 평가 · 기록 · 설정 + 안쪽 탭.
// 과목 화면(course.html)과, 과목 안에서 여는 따로 된 화면(시험 관리 admin.html · 학기 성적 grades.html · 세특 setuk.html ·
// 관찰 기록 obs.html · 학생 기록장 record.html — 주소에 ?course=)이 같은 머리를 달아 "같은 자리에서 내용만 바뀌는" 것처럼 보인다.
// base: 그 화면이 k/ 밖(admin.html)이면 'k/'.
import { esc, courseLabel, termLabel } from './k.js?v=1203';

export const MAIN = [['lessons', '수업'], ['assess', '평가'], ['record', '기록'], ['setup', '설정']];
const q = id => encodeURIComponent(id);
// 안쪽 탭: [키, 이름, 주소(k/ 기준)]. 평가 = 채점 · 시험 관리 · 학기 성적 · 평가 계획, 기록 = 세특 · 관찰 기록 · 학생 기록장
export const SUB = {
  assess: [['grade', '채점', id => `course.html?id=${q(id)}#assess`], ['exam', '시험', id => `course.html?id=${q(id)}#exam`],
    ['sem', '학기 성적', id => `course.html?id=${q(id)}#sem`], ['plan', '평가 계획', id => `course.html?id=${q(id)}#plan`]],
  record: [['setuk', '세특', id => `course.html?id=${q(id)}#setuk`], ['obs', '관찰 기록', id => `course.html?id=${q(id)}#obs`], ['rec', '학생 기록장', id => `course.html?id=${q(id)}#rec`]],
};
const mainHref = (id, k) => `course.html?id=${q(id)}#${k}`;
const at = (base, p) => !base ? p : p.startsWith('../') ? p.slice(3) : base + p;

const CSS = `.ch-tabs { max-width: 640px; }
  .k-page__head:has(+ .ch-tabs) { margin-bottom: var(--space-2); }
  .k-page__head:has(+ .ch-tabs) .t-display { margin: 0; }
  .k-select[hidden], .k-tabs[hidden] { display: none !important; }
  #kCourseHead ~ #section-exam > .section-header { display: none; }
  .ch-tabs a.k-tab { text-decoration: none; color: inherit; display: inline-flex; align-items: center; }
  .ch-sub { display: flex; flex-wrap: wrap; gap: 4px var(--space-5); margin: var(--space-3) 0 var(--space-5); }
  .ch-sub a { color: var(--ink-2); text-decoration: none; font: 500 14px/24px var(--font-sans); padding: 2px 0; border-bottom: 2px solid transparent; }
  .ch-sub a:hover { color: var(--ink); }
  .ch-sub a[aria-current="page"] { color: var(--ink); font-weight: 600; border-bottom-color: var(--accent); }
  .ch-sub a:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }`;
let styled = false;
export function courseHead(course, main, sub = '', { base = '', counts = {} } = {}) {
  if (!styled && typeof document !== 'undefined') { document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`); styled = true; }
  const id = course.id;
  const subs = SUB[main] || [];
  return `<div class="k-page__head"><span class="k-page__eyebrow">${esc(termLabel(course))} · ${esc(course.schoolName || '')}${course.status === 'archived' ? ' · 지난 과목' : ''}</span><h1 class="t-display">${esc(courseLabel(course))}</h1></div>
    <nav class="k-tabs ch-tabs" aria-label="과목"${subs.length ? '' : ' style="margin-bottom:20px"'}>${MAIN.map(([k, n]) => `<a class="k-tab" href="${at(base, mainHref(id, k))}" data-tab="${k}" aria-selected="${k === main}"${k === main ? ' aria-current="page"' : ''}>${n}${counts[k] ? ` <span class="k-count">${counts[k]}</span>` : ''}</a>`).join('')}</nav>
    ${subs.length ? `<nav class="ch-sub" aria-label="${main === 'assess' ? '평가' : '기록'}">${subs.map(([k, n, h]) => `<a href="${at(base, h(id))}" data-sub="${k}"${k === 'grade' || k === 'plan' || k === 'exam' || k === 'sem' ? ` data-view="${k}"` : ''}${main === 'record' ? ` data-rec="${k}"` : ''}${k === sub ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>` : ''}`;
}
