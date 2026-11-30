// 돌아가기 단추(§8.36) — 차시·학생 고정 발표에서 도구(게시판·파이썬·스크래치·AI 실험실…)로
// 넘어가면, 그 도구 화면 왼쪽 아래에 크게 "← 발표 화면으로 / 수업으로 돌아가기"를 띄운다.
// 머리글의 작은 "← 차시 이름" 글자는 학생들이 잘 못 찾았다(사용자 2026-11-30).
// 표시는 k/index.html이 [열기]를 누를 때 sessionStorage에 남긴다. 2시간 지나면 안 띄운다.
const KEY = 'kaka_return';
const T = {
  ko: { live: '발표 화면으로 돌아가기', lesson: '수업으로 돌아가기' },
  zh: { live: '返回课堂演示', lesson: '返回课堂' },
  ru: { live: 'Вернуться к презентации', lesson: 'Вернуться к уроку' },
  en: { live: 'Back to the presentation', lesson: 'Back to the lesson' },
};

export function markReturn({ lessonId = '', live = false } = {}) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ lessonId, live, at: Date.now() })); } catch {}
}
export function clearReturn() { try { sessionStorage.removeItem(KEY); } catch {} }

function read() {
  try {
    const r = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    return r && Date.now() - r.at < 2 * 3600 * 1000 ? r : null;
  } catch { return null; }
}

function mount() {
  const inFrame = (() => { try { return window.top !== window; } catch { return true; } })();
  if (inFrame || /^\/k\/?(index\.html)?$/.test(location.pathname) || /^\/exam(\.html)?$/.test(location.pathname)) return;
  const r = read(); if (!r || document.querySelector('.k-back-fab')) return;
  let lang = 'ko'; try { const l = localStorage.getItem('ohinfo_lang'); if (T[l]) lang = l; } catch {}
  const href = r.live || !r.lessonId ? '/k/' : `/k/#lesson=${encodeURIComponent(r.lessonId)}`;
  const css = document.createElement('style');
  css.textContent = `.k-back-fab { position: fixed; left: 20px; bottom: 20px; z-index: 55; display: inline-flex; align-items: center; gap: 10px;
    height: 52px; padding: 0 22px 0 18px; border-radius: 999px; background: var(--accent, #2f6a4f); color: #fff; text-decoration: none;
    font: 600 16px/1 var(--font-sans, system-ui); box-shadow: 0 6px 20px rgb(0 0 0 / .22); animation: kBackIn .4s ease-out, kBackPulse 1.6s ease-in-out .4s 3; }
  .k-back-fab:hover { filter: brightness(1.08); }
  .k-back-fab svg { flex: none; }
  @keyframes kBackIn { from { transform: translateY(24px); opacity: 0; } }
  @keyframes kBackPulse { 50% { box-shadow: 0 0 0 10px color-mix(in srgb, var(--accent, #2f6a4f) 25%, transparent), 0 6px 20px rgb(0 0 0 / .22); } }
  @media (max-width: 600px) { .k-back-fab { left: 12px; bottom: 14px; height: 46px; font-size: 15px; padding: 0 16px 0 14px; } }
  @media print { .k-back-fab { display: none; } }`;
  document.head.appendChild(css);
  const a = document.createElement('a');
  a.className = 'k-back-fab'; a.href = href;
  a.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg><span></span>`;
  a.querySelector('span').textContent = T[lang][r.live ? 'live' : 'lesson'];
  // 화면이 body를 통째로 다시 그려도 남도록 html 밑에 둔다
  document.documentElement.appendChild(a);
}

if (document.body) mount(); else addEventListener('DOMContentLoaded', mount);
