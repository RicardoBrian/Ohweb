// 러시아어 화상 키보드(kaká 공용) — 사용자 규칙(2026-12-08): 러시아어로 보는 학생의 서술·주관식 칸은 무조건 화상 키보드가 뜬다.
// 칸을 누를 때 그 칸의 가장 가까운 [lang] 이 ru 면 화면 아래에 자판이 뜬다. 글자를 넣고 input 이벤트를 보내므로 저장·글자 수가 직접 입력과 같다.
// 코드 칸(.cm-editor, [data-no-kb]), 숫자·비밀번호 칸은 건너뛴다. 쓰는 곳: import { ruKeyboard } from '/kaka/ru-keyboard.js'; ruKeyboard();
const ROWS = [
  ['ё', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-'],
  ['й', 'ц', 'у', 'к', 'е', 'н', 'г', 'ш', 'щ', 'з', 'х', 'ъ'],
  ['ф', 'ы', 'в', 'а', 'п', 'р', 'о', 'л', 'д', 'ж', 'э'],
  ['shift', 'я', 'ч', 'с', 'м', 'и', 'т', 'ь', 'б', 'ю', '⌫'],
  [',', '.', '?', '!', 'space', 'enter'],
];
const CSS = `#kk-ru{position:fixed;left:0;right:0;bottom:0;z-index:5000;display:none;background:var(--surface,#fff);color:var(--ink,#111);border-top:1px solid var(--line-strong,#ccc);box-shadow:0 -4px 24px rgba(0,0,0,.15);padding:10px 8px 14px;touch-action:manipulation}
#kk-ru.is-on{display:block} body.kk-ru-open{padding-bottom:300px}
#kk-ru .r{display:flex;justify-content:center;gap:5px;margin-bottom:5px} #kk-ru .x{position:absolute;top:6px;right:10px;border:0;background:none;font-size:20px;cursor:pointer;color:inherit}
#kk-ru button.k{min-width:min(40px,7.5vw);height:42px;padding:0 6px;border-radius:8px;border:1px solid var(--line-strong,#ccc);background:var(--bg,#fafafa);color:inherit;font:600 16px/1 var(--font-sans,sans-serif);cursor:pointer;user-select:none;-webkit-user-select:none}
#kk-ru button.k:active{transform:scale(.94)} #kk-ru button.w{min-width:64px;font-size:13px} #kk-ru button.sp{min-width:min(200px,30vw)} #kk-ru button.on{background:var(--accent-soft,#dde7ff)}`;

export function ruKeyboard() {
  if (window.__kkRu) return; window.__kkRu = true;
  let shift = false, target = null;
  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  const box = document.createElement('div'); box.id = 'kk-ru'; box.setAttribute('aria-label', 'Русская клавиатура');
  const md = e => e.preventDefault(); // 눌러도 칸이 포커스를 잃지 않게
  const paint = () => {
    box.innerHTML = `<button class="x" aria-label="close">×</button>` + ROWS.map(r => `<div class="r">${r.map(k =>
      k === 'shift' ? `<button class="k w${shift ? ' on' : ''}" data-k="shift">⇧</button>` : k === '⌫' ? `<button class="k w" data-k="bs">⌫</button>`
      : k === 'space' ? `<button class="k sp" data-k=" ">␣</button>` : k === 'enter' ? `<button class="k w" data-k="\n">↵</button>`
      : `<button class="k" data-k="${k}">${shift && /[а-яё]/.test(k) ? k.toUpperCase() : k}</button>`).join('')}</div>`).join('');
  };
  const edit = fn => { if (!target || !document.contains(target)) return close(); fn(target); target.dispatchEvent(new Event('input', { bubbles: true })); };
  const close = () => { box.classList.remove('is-on'); document.body.classList.remove('kk-ru-open'); target = null; };
  box.addEventListener('mousedown', md); box.addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); });
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('x')) return close();
    const k = b.dataset.k;
    if (k === 'shift') { shift = !shift; return paint(); }
    if (k === 'bs') return edit(el => { const s = el.selectionStart, n = el.selectionEnd; if (s === n && s > 0) { el.value = el.value.slice(0, s - 1) + el.value.slice(s); el.selectionStart = el.selectionEnd = s - 1; } else if (s !== n) { el.value = el.value.slice(0, s) + el.value.slice(n); el.selectionStart = el.selectionEnd = s; } });
    if (k === '\n' && target?.tagName !== 'TEXTAREA') return; // 한 줄 칸은 줄바꿈 없음
    edit(el => { const v = shift ? k.toUpperCase() : k, s = el.selectionStart ?? el.value.length, n = el.selectionEnd ?? s;
      if (el.maxLength > 0 && el.value.length - (n - s) + v.length > el.maxLength) return;
      el.value = el.value.slice(0, s) + v + el.value.slice(n); el.selectionStart = el.selectionEnd = s + v.length; });
    if (shift) { shift = false; paint(); }
  });
  // body 밖(html 바로 아래)에 둔다 — 화면들이 body.innerHTML 을 통째로 다시 그려서 body 안에 두면 지워졌다(2026-12-09)
  paint(); document.documentElement.append(box);
  const fits = el => el?.matches?.('textarea, input:not([type]), input[type=text], input[type=search]') && !el.readOnly && !el.disabled
    && !el.closest('.cm-editor, [data-no-kb], #kk-ru') && (el.closest('[lang]')?.getAttribute('lang') || '').slice(0, 2) === 'ru';
  document.addEventListener('focusin', e => { if (fits(e.target)) { if (!box.isConnected) document.documentElement.append(box); target = e.target; box.classList.add('is-on'); document.body.classList.add('kk-ru-open'); setTimeout(() => target?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 50); } });
  document.addEventListener('focusout', e => { if (e.target === target) setTimeout(() => { if (document.activeElement === document.body || !fits(document.activeElement)) close(); }, 150); });
}
