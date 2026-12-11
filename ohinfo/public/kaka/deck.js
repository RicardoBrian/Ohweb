// kaká 발표 화면 — ohnotion 발표(present.js·lightbox.js)를 kaká 블록으로 옮긴 것. 선생님 발표(admin /k/present.html)와
// 학생 따라가기(kakainfo.com /k/)가 같이 쓴다.
//
// 모양: 1280×720 슬라이드를 화면에 맞게 통째로 확대/축소. 내용은 세로 가운데, 넘치면 0.55배까지 줄이고 그래도 넘치면 장 안에서 스크롤.
//       맨 앞은 표지(차시 이름 + 학생이 들어올 주소). 모든 장을 한 번에 만들어 두고 넘길 때는 보이기만 바꾼다(임베드가 다시 안 불려 옴).
// 조작: → ↓ Space PageDown Enter N = 다음 / ← ↑ PageUp Backspace P = 이전 / Home End / F 전체 화면 / B 또는 . 화면 가리기 /
//       화면 왼쪽 1/3 클릭 = 이전, 나머지 = 다음 / 스와이프 / 사진 누르면 크게(← → 다른 사진, Esc 닫기). 리모컨(PageDown/PageUp)도 된다.
// 잠금(locked): 학생 따라가기 — 넘기기·끝내기·가리기가 다 막히고 밖에서 go()로만 움직인다(전체 화면 F만 됨).
const W = 1280, H = 720, PAD = 72, MIN_FIT = 0.55;
const PADS = { ebs: { t: 138, b: 58, x: 74 } }; // 테마별 안쪽 여백(위는 막대 아래)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const DECK_CSS = `
body.k-presenting { overflow: hidden; }
.kdeck { position: fixed; inset: 0; z-index: 1000; background: #000; color: var(--ink); }
.kdeck__stage { position: absolute; inset: 0; overflow: hidden; }
.kdeck__canvas { position: absolute; left: 50%; top: 50%; width: ${W}px; height: ${H}px; transform-origin: center center; }
.kdeck .kslide { position: absolute; inset: 0; background: var(--bg); overflow: hidden; opacity: 0; visibility: hidden; transform: translateX(24px); transition: opacity .25s ease, transform .25s ease, visibility 0s linear .25s; }
.kdeck .kslide.is-before { transform: translateX(-24px); }
.kdeck .kslide.is-on { opacity: 1; visibility: visible; transform: none; transition: opacity .25s ease, transform .25s ease; }
.kdeck .kslide__in { position: absolute; left: ${PAD}px; top: ${PAD}px; right: ${PAD}px; transform-origin: top left; max-width: none; font-size: 28px; line-height: 1.55; }
.kdeck .kslide.is-scroll .kslide__in { bottom: ${PAD}px; overflow-y: auto; }
.kdeck--ebs .kslide.is-scroll .kslide__in { bottom: 58px; }
.kdeck .kslide__in > :first-child, .kdeck .kslide__in > .kd-toggle:first-child .kd-h { margin-top: 0 !important; }
.kdeck .kslide__in > * { margin: 0 0 .55em; }
.kdeck .kslide__in .kd-h1 { font-size: 1.9em; line-height: 1.25; margin: .9em 0 .35em; } .kdeck .kslide__in .kd-h2 { font-size: 1.45em; line-height: 1.3; margin: .8em 0 .3em; } .kdeck .kslide__in .kd-h3 { font-size: 1.2em; line-height: 1.35; }
.kdeck .kslide__in .kd-fig img { max-height: 520px; width: auto; max-width: 100%; margin: 0 auto; cursor: zoom-in; }
.kdeck .kslide__in .kd-code pre { font-size: .8em; line-height: 1.5; }
.kdeck .kslide__in .k-table { font-size: .75em; }
.kdeck .kslide__in .k-callout, .kdeck .kslide__in .k-tool { max-width: none; font-size: .95em; }
.kdeck .kslide__in .k-tool__name, .kdeck .kslide__in .k-tool__desc { font-size: .9em; line-height: 1.5; }
.kdeck .kslide__in .kd-embed--tall .kd-embed__frame, .kdeck .kslide__in .kd-embed--html .kd-embed__frame { height: 520px; min-height: 0; }
.kdeck .kslide__in .kd-embed--ratio .kd-embed__frame { width: min(100%, 960px); margin: 0 auto; }
.kdeck .kslide__in .kd-embed__open, .kdeck .kslide__in .kd-code__copy, .kdeck .kslide__in .kd-code__lang { font-size: 14px; }
.kdeck .kslide__in .kd-bm { font-size: 18px; }
.kdeck .kd-timer { display: flex; align-items: center; gap: 16px; }
.kdeck .kd-timer__btn { font-size: 20px; height: auto; padding: 10px 18px; }
.kdeck .kd-timer__btn.is-run { font: 600 44px/1 var(--font-sans); font-variant-numeric: tabular-nums; }
.kdeck .kd-timer__btn.is-end { background: var(--warn-soft); color: var(--warn); border-color: var(--warn-soft); }
.kdeck .kd-timer__label { color: var(--ink-2); }
/* 표지 */
.kdeck .kslide--title { display: flex; flex-direction: column; padding: 56px ${PAD}px; box-sizing: border-box; }
.kdeck .kslide--title .kt-eyebrow { font: 500 26px/1.3 var(--font-sans); color: var(--ink-3); margin: 0 0 10px; }
.kdeck .kslide--title h1 { font: 700 48px/1.25 var(--font-sans); margin: 0; word-break: keep-all; }
.kdeck .kslide--title .kt-addr { flex: 1; display: flex; flex-direction: column; justify-content: center; }
.kdeck .kslide--title .kt-label { font: 400 32px/1.3 var(--font-sans); color: var(--ink-2); margin-bottom: 12px; }
.kdeck .kslide--title .kt-url { white-space: nowrap; line-height: 1.1; font-weight: 700; letter-spacing: -.02em; color: var(--accent-ink); font-family: var(--font-sans); }
/* 아래 막대(움직이면 잠깐 보임) */
.kdeck__ui { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); display: flex; align-items: center; gap: 2px; padding: 4px 8px; border-radius: 10px;
  background: rgba(20,22,21,.82); color: #fff; font: 500 14px/1 var(--font-sans); opacity: 0; pointer-events: none; transition: opacity .2s; z-index: 4; }
.kdeck.is-ui .kdeck__ui, .kdeck__ui:focus-within { opacity: 1; pointer-events: auto; }
.kdeck__ui button { display: grid; place-items: center; min-width: 34px; height: 32px; padding: 0 8px; border: 0; border-radius: 6px; background: none; color: #fff; font: inherit; cursor: pointer; }
.kdeck__ui button:hover, .kdeck__ui button[aria-pressed="true"] { background: rgba(255,255,255,.16); }
.kdeck__ui svg { width: 18px; height: 18px; }
.kdeck__ui .kdeck__sep { width: 1px; height: 18px; background: rgba(255,255,255,.2); margin: 0 4px; }
.kdeck__count { min-width: 64px; text-align: center; font-variant-numeric: tabular-nums; }
.kdeck__bar { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; z-index: 3; }
.kdeck__bar span { display: block; height: 100%; width: 0; background: var(--accent); transition: width .25s ease; }
.kdeck__blank { position: absolute; inset: 0; background: #000; z-index: 2; }
.kdeck__lock { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); padding: 6px 14px; border-radius: 999px; background: rgba(20,22,21,.8); color: #fff; font: 500 14px/20px var(--font-sans); z-index: 4; pointer-events: none; }
.kdeck.is-locked .kdeck__ui [data-a]:not([data-a="full"]), .kdeck.is-locked .kdeck__count, .kdeck.is-locked .kdeck__sep { display: none; }
.kdeck.is-locked .kdeck__stage { cursor: default; }
/* 늘 보이는 오른쪽 위 칸(학생 따라가기: 언어 고르기) */
.kdeck__corner { position: absolute; top: 10px; right: 12px; z-index: 5; }

/* 테마 ebs — 발표 PPT 모양(1280×720 = PPT 20×11.25in, 1in = 64px). 파랑 4285F4·초록 34A853·빨강 EA4335·노랑 FBBC04·회색 카드 F3F3F3 */
.kdeck--ebs .kslide { background: #4285F4; }
.kdeck--ebs .kslide::before { content: ''; position: absolute; inset: 38px; background: #F3F3F3; border-radius: 26px; }
.kdeck--ebs .kslide__bar { position: absolute; left: 38px; right: 38px; top: 38px; height: 83px; background: #fff; border-radius: 26px 26px 0 0; display: flex; align-items: center; gap: 12px; padding: 0 30px; z-index: 1; }
.kdeck--ebs .kslide__bar i { width: 19px; height: 19px; border-radius: 50%; background: #858585; flex: none; }
.kdeck--ebs .kslide__bar .pill { margin-left: 22px; padding: 9px 26px; border-radius: 18px; background: #4285F4; color: #fff; font: 700 30px/1.1 var(--font-sans); white-space: nowrap; flex: none; }
.kdeck--ebs .kslide__bar h2 { margin: 0 0 0 18px; font: 700 42px/1.15 var(--font-sans); color: #202124; letter-spacing: -.01em; word-break: keep-all; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kdeck--ebs .kslide__in { z-index: 1; color: #202124; font-size: 34px; line-height: 1.4; font-weight: 500; }
.kdeck--ebs .kslide__in > * { margin: 0 0 14px; }
.kdeck--ebs .kslide__in p { margin: 0 0 12px; }
.kdeck--ebs .kslide__in .kd-h2, .kdeck--ebs .kslide__in .kd-h3 { font-size: 1.15em; line-height: 1.25; margin: 0 0 12px !important; color: #4285F4; font-weight: 700; }
.kdeck--ebs .kslide__in b { font-weight: 700; }
.kdeck--ebs .kslide__in ul, .kdeck--ebs .kslide__in ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 10px; counter-reset: st; }
.kdeck--ebs .kslide__in li { position: relative; padding: 6px 10px 6px 80px; min-height: 60px; display: block; counter-increment: st; font-weight: 600; color: #202124; }
.kdeck--ebs .kslide__in li::before { content: counter(st); position: absolute; left: 8px; top: 6px; width: 48px; height: 48px; border-radius: 50%; background: #EA4335; color: #fff; display: grid; place-items: center; font: 800 28px/1 var(--font-sans); }
.kdeck--ebs .kslide__in li:nth-child(2)::before { background: #34A853; } .kdeck--ebs .kslide__in li:nth-child(3)::before { background: #4285F4; } .kdeck--ebs .kslide__in li:nth-child(4)::before { background: #FBBC04; color: #202124; }
.kdeck--ebs .kslide__in li:nth-child(n+5)::before { background: #858585; }
.kdeck--ebs .kslide__in ul li::before { content: ''; width: 16px; height: 16px; left: 22px; top: 22px; background: #4285F4; }
.kdeck--ebs .kslide__in ul li { padding-left: 60px; }
.kdeck--ebs .kslide__in .kd-cols { gap: 22px; align-items: center; }
.kdeck--ebs .kslide__in .kd-col { min-width: 0; display: flex; flex-direction: column; gap: 12px; }
.kdeck--ebs .kslide__in .kd-fig { margin: 0; background: #fff; border-radius: 18px; padding: 10px; display: grid; place-items: center; }
.kdeck--ebs .kslide__in .kd-fig img { max-height: 400px; width: auto; max-width: 100%; border-radius: 10px; }
.kdeck--ebs .kslide__in .kd-cols { grid-template-columns: 1fr 1fr; }
.kdeck--ebs .kslide__in .kd-bm { min-height: 0; background: #4285F4; border: 0; border-radius: 18px; color: #fff !important; }
.kdeck--ebs .kslide__in .kd-bm--dl { background: #34A853; }
.kdeck--ebs .kslide__in .kd-bm__text { padding: 16px 28px; gap: 4px; }
.kdeck--ebs .kslide__in .kd-bm__t { font: 700 36px/1.25 var(--font-sans); white-space: normal; color: #fff; }
.kdeck--ebs .kslide__in .kd-bm__t::after { content: ' ↗'; } .kdeck--ebs .kslide__in .kd-bm--dl .kd-bm__t::after { content: ' ⬇'; }
.kdeck--ebs .kslide__in .kd-bm__d { font: 500 24px/1.3 var(--font-sans); color: rgba(255,255,255,.92); }
.kdeck--ebs .kslide__in .kd-bm__u { display: none; }
.kdeck--ebs .kslide__in .kd-timer { display: flex; align-items: center; gap: 14px; font-size: 26px; }
.kdeck--ebs .kslide__in .kd-timer__btn { font-size: 24px; padding: 8px 20px; }
.kdeck--ebs.is-locked .kd-timer:not(:has(.is-run)):not(:has(.is-end)) { display: none; }
.kdeck--ebs .kd-timer__btn.is-run { font-size: 48px; }
.kdeck--ebs .kslide__in .k-tool { font-size: 26px; }
.kdeck--ebs .kslide__in .k-tool * { font-size: inherit; }
.kdeck--ebs .kslide__in .kd-fig figcaption { font-size: 22px; color: #5F6368; margin-top: 6px; text-align: center; }
.kdeck--ebs .kslide__in .k-callout { max-width: none; border: 0; border-radius: 18px; background: #fff; color: #202124; padding: 16px 24px; font-size: 1em; font-weight: 600; }
.kdeck--ebs .kslide__in .k-callout--tip { background: #fff; color: #202124; border-left: 8px solid #4285F4; border-radius: 12px; }
.kdeck--ebs .kslide__in .k-callout--tip > span > b:first-child { display: inline-block; background: #E8F0FE; color: #1A73E8; border-radius: 12px; padding: 2px 18px; margin-right: 14px; font-size: .9em; }
.kdeck--ebs .kslide__in .k-callout--warn { background: #FFF4CC; color: #202124; border-left: 8px solid #FBBC04; border-radius: 12px; }
.kdeck--ebs .kslide__in .k-callout--green { background: #fff; border-left: 8px solid #34A853; border-radius: 12px; } .kdeck--ebs .kslide__in .k-callout--red { background: #fff; border-left: 8px solid #EA4335; border-radius: 12px; }
.kdeck--ebs .kslide__in .k-callout--blue { background: #fff; border-left: 8px solid #4285F4; border-radius: 12px; }
.kdeck--ebs .kslide__in .k-callout--yellow { background: #FFE082; color: #202124; }
.kdeck--ebs .kslide__in .k-callout .kd-co-h { display: block; margin-bottom: 6px; font-weight: 700; } .kdeck--ebs .kslide__in .k-callout:has(.kd-co-h) > span { font-weight: 500; }
.kdeck--ebs .kslide__in .k-table { font-size: .8em; background: #fff; border-radius: 14px; overflow: hidden; width: 100%; }
.kdeck--ebs .kslide__in .k-table th { background: #4285F4; color: #fff; }
.kdeck--ebs .kslide__in .k-tool { background: #fff; border: 0; border-radius: 18px; }
.kdeck--ebs .kslide--title { background: #4285F4; align-items: center; text-align: center; padding: 96px 120px; justify-content: center; }
.kdeck--ebs .kslide--title > * { position: relative; z-index: 1; }
.kdeck--ebs .kslide--title h1 { color: #4285F4; font-size: 60px; }
.kdeck--ebs .kslide--title .kt-eyebrow { color: #5F6368; font-size: 30px; }
.kdeck--ebs .kslide--title .kt-label { color: #5F6368; }
.kdeck--ebs .kslide--title .kt-url { color: #EA4335; }
/* 사진 크게 보기 */
.kdeck-lb { position: fixed; inset: 0; z-index: 1100; background: rgba(0,0,0,.9); display: grid; place-items: center; overflow: hidden; cursor: zoom-in; }
.kdeck-lb img { max-width: 94vw; max-height: 92vh; object-fit: contain; transition: transform .15s ease; user-select: none; -webkit-user-drag: none; }
.kdeck-lb.is-zoom { cursor: grab; } .kdeck-lb.is-zoom img { transition: none; }
.kdeck-lb__x { position: absolute; top: 14px; right: 16px; width: 40px; height: 40px; border: 0; border-radius: 8px; background: rgba(255,255,255,.12); color: #fff; font: 400 22px/1 var(--font-sans); cursor: pointer; }
.kdeck-lb__n { position: absolute; bottom: 16px; left: 50%; transform: translateX(-50%); color: rgba(255,255,255,.7); font: 500 14px/1 var(--font-sans); }
@media print { .kdeck { display: none; } }
`;

const I = {
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
  full: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>',
  blank: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><path d="m2 5 20 14"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
};

/**
 * 발표 화면 열기.
 * slides: 장마다 HTML(블록을 그린 것). title: 차시 이름, eyebrow: 과목·단원, address: 표지에 크게 쓸 주소.
 * extra: 아래 막대에 더 붙일 단추 HTML(언어·따라가기·필기 등) — 누르면 onAction(data-a 값, 단추).
 * 바깥 알림: onSlide(i, total), onClose(), onBlank(on).
 */
export function openDeck({ slides, title = '', eyebrow = '', address = '', lang = 'ko', start = 0, locked = false, closable = true, extra = '', corner = '', theme = '', onTimer, onSlide, onClose, onBlank, onAction }) {
  const pad = PADS[theme] || { t: PAD, b: PAD, x: PAD };
  let index = 0, hideT = null, isLocked = !!locked;
  const deck = document.createElement('div');
  deck.className = 'kdeck' + (theme ? ` kdeck--${theme}` : '');
  deck.innerHTML = `<div class="kdeck__stage"><div class="kdeck__canvas"></div></div><div class="kdeck__blank" hidden></div>
    <div class="kdeck__lock" hidden>${{ zh: '正在跟随老师的画面', ru: 'Следуем за экраном учителя', en: 'Following the teacher\'s screen' }[lang] || '선생님 화면을 따라가는 중'}</div>
    <div class="kdeck__ui" role="toolbar" aria-label="발표"><button type="button" data-a="prev" aria-label="이전 장" title="이전 장">${I.prev}</button><span class="kdeck__count" aria-live="polite"></span><button type="button" data-a="next" aria-label="다음 장" title="다음 장">${I.next}</button>
      ${extra ? `<span class="kdeck__sep"></span>${extra}` : ''}<span class="kdeck__sep"></span><button type="button" data-a="blank" aria-label="화면 가리기 (B)" title="화면 가리기 (B)">${I.blank}</button><button type="button" data-a="full" aria-label="전체 화면 (F)" title="전체 화면 (F)">${I.full}</button>${closable ? `<button type="button" data-a="close" aria-label="발표 끝내기 (Esc)" title="발표 끝내기 (Esc)">${I.close}</button>` : ''}</div>
    <div class="kdeck__bar"><span></span></div>${corner ? `<div class="kdeck__corner">${corner}</div>` : ''}`;
  const canvas = deck.querySelector('.kdeck__canvas');
  const cover = `<section class="kslide kslide--title">${eyebrow ? `<p class="kt-eyebrow">${esc(eyebrow)}</p>` : ''}<h1>${esc(title)}</h1>${address ? `<div class="kt-addr"><div class="kt-label">${{ zh: '请从这个地址进入', ru: 'Заходите по этому адресу', en: 'Go to this address' }[lang] || '이 주소로 들어오세요'}</div><div class="kt-url">${esc(address)}</div></div>` : ''}</section>`;
  const barOf = b => b ? `<div class="kslide__bar"><i></i><i></i><i></i>${b.pill ? `<span class="pill">${b.pill}</span>` : ''}<h2>${b.title || ''}</h2></div>` : '';
  canvas.innerHTML = cover + slides.map(h => { const o = typeof h === 'object' && h ? h : { html: h }; return `<section class="kslide">${barOf(o.bar)}<div class="kslide__in kd" lang="${esc(lang)}"${o.bar ? ' style="--bar:1"' : ''}>${o.html || ''}</div></section>`; }).join('');
  // EBS 판: 색 상자 첫머리 굵은 글(<b>제목</b> 설명)은 제목 줄로 따로 — 제목과 설명이 한 덩어리로 붙어 보이지 않게(팁 상자는 알약 모양 그대로)
  if (theme === 'ebs') canvas.querySelectorAll('.k-callout:not(.k-callout--tip) > span').forEach(sp => { let f = sp.firstChild; while (f && f.nodeType === 3 && !f.textContent.trim()) f = f.nextSibling; if (f?.nodeName === 'B' && f.nextSibling) f.classList.add('kd-co-h'); });
  const els = [...canvas.children];
  // 제목 모양 접기는 발표에서 펼쳐 둔다(노션 발표와 같음)
  canvas.querySelectorAll('details.kd-toggle--h').forEach(d => { d.open = true; });
  document.body.append(deck);
  document.body.classList.add('k-presenting');

  const fitAddr = s => { const u = s.querySelector('.kt-url'); if (!u) return; u.style.fontSize = '100px'; const w = u.scrollWidth; if (w) u.style.fontSize = `${Math.min(220, Math.floor(100 * (W - PAD * 2) / w))}px`; };
  function fit(s) {
    if (s.classList.contains('kslide--title')) return fitAddr(s);
    // 위 막대 제목: 한 줄에 안 들어가면(러시아어 등 긴 번역) 글자를 줄인다 — 막대 밖으로 넘치지 않게
    const bh = s.querySelector('.kslide__bar h2');
    if (bh) { bh.style.fontSize = ''; let z = parseFloat(getComputedStyle(bh).fontSize) || 42; while (bh.scrollWidth > bh.clientWidth + 1 && z > 20) { z -= 2; bh.style.fontSize = `${z}px`; } }
    const inner = s.querySelector('.kslide__in');
    Object.assign(inner.style, { transform: '', width: '', right: '', top: '' });
    s.classList.remove('is-scroll');
    const hasBar = !!s.querySelector('.kslide__bar'), tp = hasBar ? pad.t : PAD, bp = hasBar ? pad.b : PAD, xp = hasBar ? pad.x : PAD;
    inner.style.left = `${xp}px`; inner.style.right = `${xp}px`;
    const avail = H - tp - bp, need = inner.scrollHeight;
    if (need <= avail) { inner.style.top = `${tp + Math.floor((avail - need) / 2)}px`; return; } // 세로 가운데
    const f = avail / need;
    if (f < MIN_FIT) { s.classList.add('is-scroll'); return; } // 너무 길면 글씨는 그대로, 장 안에서 스크롤
    inner.style.right = 'auto'; inner.style.width = `${(W - xp * 2) / f}px`; inner.style.transform = `scale(${f})`; inner.style.top = `${tp + Math.floor((avail - need * f) / 2)}px`;
  }
  function layout() {
    const scale = Math.min((deck.clientWidth || innerWidth) / W, (deck.clientHeight || innerHeight) / H); // 도구를 옆에 열면 deck 이 절반 폭(.is-split)
    canvas.style.transform = `translate(-50%, -50%) scale(${scale})`;
    els.forEach(fit);
  }
  function go(i, instant = false) {
    index = Math.min(Math.max(i, 0), els.length - 1);
    els.forEach((s, k) => { s.classList.toggle('is-on', k === index); s.classList.toggle('is-before', k < index); if (instant) s.style.transition = 'none'; });
    if (instant) requestAnimationFrame(() => els.forEach(s => { s.style.transition = ''; }));
    els.forEach((s, k) => { if (k !== index) s.querySelectorAll('video, audio').forEach(m => m.pause?.()); }); // 지나간 장의 영상은 멈춤
    const cur = els[index];
    const inner = cur.querySelector('.kslide__in'); if (inner) inner.scrollTop = 0;
    [cur, els[index + 1]].filter(Boolean).forEach(s => s.querySelectorAll('[loading="lazy"]').forEach(x => { x.loading = 'eager'; })); // 다음 장 미리
    deck.querySelector('.kdeck__count').textContent = `${index + 1} / ${els.length}`;
    deck.querySelector('.kdeck__bar span').style.width = `${(index + 1) / els.length * 100}%`;
    onSlide?.(index, els.length);
  }
  const blankEl = deck.querySelector('.kdeck__blank');
  function setBlank(v) { blankEl.hidden = !v; deck.querySelector('[data-a="blank"]')?.setAttribute('aria-pressed', String(!!v)); }
  const toggleBlank = () => { setBlank(blankEl.hidden); onBlank?.(!blankEl.hidden); };
  const unblank = () => { if (!blankEl.hidden) { setBlank(false); onBlank?.(false); } };
  function setLocked(v) { isLocked = !!v; deck.classList.toggle('is-locked', isLocked); deck.querySelector('.kdeck__lock').hidden = !isLocked; }
  const toggleFull = () => { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); else deck.requestFullscreen?.().catch(() => {}); };
  function showUi() { deck.classList.add('is-ui'); clearTimeout(hideT); hideT = setTimeout(() => deck.classList.remove('is-ui'), 2500); }

  // 타이머 블록(발표에만 보임)
  let timer = null;
  // 끝나는 시각(end, 밀리초)을 기준으로 센다 — 선생님이 누르면 그 시각이 학생 화면으로 가서 같이 센다
  let timerEnd = 0;
  function runTimer(b, end) {
    clearInterval(timer); timerEnd = end;
    const tick = () => { const left = Math.max(0, Math.ceil((end - Date.now()) / 1000)); b.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; if (left <= 0) { clearInterval(timer); b.textContent = '끝'; b.classList.add('is-end'); } };
    b.classList.add('is-run'); b.classList.remove('is-end'); tick(); timer = setInterval(tick, 1000);
  }
  function setTimer(t) { // 밖(선생님 소식)에서 받은 타이머
    if (!t?.end || t.end === timerEnd || t.end < Date.now() - 30000) return;
    const b = els[t.slide]?.querySelector('.kd-timer__btn'); if (b) runTimer(b, t.end);
  }

  // ── 사진 크게 보기 ──
  let lb = null;
  function openLb(img) {
    const list = [...els[index].querySelectorAll('.kd-fig img')];
    let k = Math.max(0, list.indexOf(img)), z = 1, x = 0, y = 0, drag = null;
    lb = document.createElement('div'); lb.className = 'kdeck-lb'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-label', '사진 크게 보기');
    lb.innerHTML = `<img alt=""><button type="button" class="kdeck-lb__x" aria-label="닫기">×</button><span class="kdeck-lb__n"></span>`;
    const im = lb.querySelector('img');
    const paint = () => { im.style.transform = `translate(${x}px, ${y}px) scale(${z})`; lb.classList.toggle('is-zoom', z > 1); };
    const show = () => { im.src = list[k].currentSrc || list[k].src; z = 1; x = y = 0; paint(); lb.querySelector('.kdeck-lb__n').textContent = list.length > 1 ? `${k + 1} / ${list.length}` : ''; };
    lb.addEventListener('click', e => { if (e.target.closest('.kdeck-lb__x') || e.target === lb) return closeLb(); if (e.target === im && !drag?.moved) { z = z > 1 ? 1 : 2; x = y = 0; paint(); } });
    lb.addEventListener('wheel', e => { e.preventDefault(); z = Math.min(6, Math.max(1, z * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); if (z === 1) x = y = 0; paint(); }, { passive: false });
    im.addEventListener('pointerdown', e => { if (z <= 1) return; drag = { sx: e.clientX - x, sy: e.clientY - y, moved: false }; im.setPointerCapture(e.pointerId); });
    im.addEventListener('pointermove', e => { if (!drag) return; x = e.clientX - drag.sx; y = e.clientY - drag.sy; drag.moved = true; paint(); });
    im.addEventListener('pointerup', () => setTimeout(() => { drag = null; }, 0));
    lb.step = d => { if (list.length > 1) { k = (k + d + list.length) % list.length; show(); } };
    lb.zoom = d => { z = Math.min(6, Math.max(1, z * d)); if (z === 1) x = y = 0; paint(); };
    (document.fullscreenElement || document.body).append(lb); show();
  }
  function closeLb() { lb?.remove(); lb = null; }

  deck.querySelector('.kdeck__ui').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.a;
    if (isLocked && a !== 'full') return;
    if (a === 'prev') { unblank(); go(index - 1); } else if (a === 'next') { unblank(); go(index + 1); }
    else if (a === 'full') toggleFull(); else if (a === 'blank') toggleBlank(); else if (a === 'close') close();
    else onAction?.(a, b);
  });
  deck.querySelector('.kdeck__stage').addEventListener('click', e => {
    const img = e.target.closest('.kd-fig img'); if (img) return openLb(img);
    const tb = e.target.closest('.kd-timer__btn'); if (tb) { if (!isLocked) { const end = Date.now() + Number(tb.closest('.kd-timer').dataset.min) * 60000; runTimer(tb, end); onTimer?.({ slide: index, end, min: Number(tb.closest('.kd-timer').dataset.min) }); } return; }
    if (isLocked || deck.classList.contains('is-inking')) return;
    if (e.target.closest('a, button, iframe, video, audio, summary, pre, input, select, textarea, .kd-embed, .kd-quiz, .kd-runbox')) return;
    if (getSelection()?.toString()) return;
    go(e.clientX < innerWidth / 3 ? index - 1 : index + 1);
  });
  let tx = null;
  deck.addEventListener('touchstart', e => { tx = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  deck.addEventListener('touchend', e => { if (tx == null || isLocked || lb || deck.classList.contains('is-inking')) return; const dx = e.changedTouches[0].clientX - tx; if (Math.abs(dx) > 50) go(dx < 0 ? index + 1 : index - 1); tx = null; }, { passive: true });
  deck.addEventListener('mousemove', showUi);
  function onKey(e) {
    if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const k = e.key;
    if (lb) {
      if (k === 'Escape') closeLb(); else if (k === 'ArrowRight') lb.step(1); else if (k === 'ArrowLeft') lb.step(-1); else if (k === '+' || k === '=') lb.zoom(1.25); else if (k === '-') lb.zoom(0.8); else return;
      e.preventDefault(); e.stopPropagation(); return;
    }
    if (isLocked) { if (k === 'f' || k === 'F') toggleFull(); if (!e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); } return; }
    let done = true;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N'].includes(k)) { unblank(); go(index + 1); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P'].includes(k)) { unblank(); go(index - 1); }
    else if (k === 'Home') go(0); else if (k === 'End') go(els.length - 1);
    else if (k === 'f' || k === 'F') toggleFull();
    else if (k === 'b' || k === 'B' || k === '.') toggleBlank();
    else if (k === 'Escape') { if (!document.fullscreenElement && closable) close(); }
    else done = false;
    if (done) { e.preventDefault(); e.stopPropagation(); }
  }
  document.addEventListener('keydown', onKey, true);
  addEventListener('resize', layout);
  // 그림·글꼴·수식이 늦게 오면 높이가 바뀐다 → 다시 맞춘다. 접기를 펼치면 그 장만.
  let relay = null;
  const later = () => { clearTimeout(relay); relay = setTimeout(layout, 60); };
  canvas.addEventListener('load', later, true);
  canvas.addEventListener('toggle', e => { const s = e.target.closest?.('.kslide'); if (s) fit(s); }, true);
  const mo = new MutationObserver(later); mo.observe(canvas, { childList: true, subtree: true }); // KaTeX·Prism 이 그린 뒤
  document.fonts?.ready?.then(later);

  function close() {
    if (!deck.isConnected) return;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    document.removeEventListener('keydown', onKey, true); removeEventListener('resize', layout);
    clearInterval(timer); mo.disconnect(); closeLb();
    deck.remove(); document.body.classList.remove('k-presenting');
    onClose?.();
  }

  layout(); go(start, true); setLocked(isLocked); showUi();
  return { el: deck, go: i => { unblank(); go(i); }, index: () => index, total: () => els.length, slide: i => els[i], close, setLocked, setBlank, setTimer, layout, showUi, toggleFull };
}
