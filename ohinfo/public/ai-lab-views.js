// AI 실험실(학생) — 화면 그리기(① 문제 정의 ~ ⑤ 배포·현황판). ailab.js 를 나눈 것(2026-12-12): 동작은 그대로. 전체 설명은 ailab.js 머리말.
import { icon as I_ } from '/kaka/icons.js?v=1135';
import * as C from './ai-core.js?v=202611290001';
import { bindDropZone, clearZones } from './ai-image.js?v=202611290001';
import { driveConfigured } from './ai-drive.js?v=202611290001';
import { TRAIN_PARAMS } from './ai-model.js?v=202611290001';
import { appHtml, THEMES, ACCENTS, FONTS, ensureFont } from './ai-render.js?v=202611290001';
import { $, E, S, TBon, TXon, appUrl, camLocal, codeUrl, imgs, isLeader, isTable, isText, labelsOf, leaderName, loadTable, loadText, lockedTopic, maxLabels, members, minTest, minTrain, ms, nameOf, outMode, sources, stepName, t, thumbOf, tk, uploader } from './ai-lab-state.js?v=202612120001';
import { onPhotos } from './ai-lab-data.js?v=202612120001';
import { showChooser } from './ai-lab-actions.js?v=202612120001';

// ── 화면 그리기 ──
let _raf = 0;
export function schedule() {
  if (_raf) return;
  _raf = requestAnimationFrame(() => { _raf = 0; render(); });
}

export function screen(title, sub, extra = '') {
  $('main').innerHTML = (title === t('loading') && !sub && !extra) ? `<div class="empty loading"><span class="spin"></span>${E(title)}</div>` : `<div class="empty"><h2>${E(title)}</h2><p>${E(sub || '')}</p>${extra}</div>`;
}

export function render() {
  // 한글은 글자를 조합하는 동안(ㄱ+ㅗ → 고) 입력칸이 바뀌면 조합이 끊겨 "ㄱㅗ"로 남는다.
  // 조합이 끝날 때(compositionend)까지 미뤘다가 그린다.
  if (S.composing) { S.renderPending = true; return; }
  S.renderPending = false;
  applyStaticText();
  if (!S.asg) return;
  if (S.asg.notOpen) { screen(t('notOpenYet'), t('notOpenYetSub'), `<div class="choose"><button class="btn" id="recheck">${E(t('recheck'))}</button></div>`); $('recheck').addEventListener('click', () => location.reload()); return; }
  if (S.asg.status !== 'ON') return screen(t('noAssignment'), t('noAssignmentSub'));
  if (!S.pair) {
    screen(t('noPair'), t('noPairSub'), S.asgs.length > 1 ? `<div class="choose"><button class="btn" id="reChoose">${E(t('otherClass'))}</button></div>` : '');
    const b = $('reChoose'); if (b) b.addEventListener('click', showChooser);
    return;
  }
  if (!S.project) return screen(t('loading'), '');
  if (isTable() && !TBon()) { loadTable(); return screen(t('loading'), ''); }
  if (isText() && !TXon()) { loadText(); return screen(t('loading'), ''); }

  // 입력 중이던 칸과 커서 위치를 지킨다.
  const ae = document.activeElement;
  const keep = ae && ae.id && $('main').contains(ae) ? { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd } : null;
  const y = window.scrollY;

  // 다시 그리는 동안 생기는 포커스 이벤트(칸이 사라졌다 다시 생김)는 사용자가 한 일이
  // 아니다 — "쓰는 중" 표시를 저장하면 그 저장이 또 다시 그리기를 불러 끝없이 돈다.
  S.rendering = true;
  clearZones();
  $('main').innerHTML = headHtml() + (S.tab === 'board' ? boardHtml() : stepperHtml() + bannerHtml() + `<div class="step-body">${stepHtml()}</div>`) + statusHtml();
  afterRender();

  if (keep) {
    const el = $(keep.id);
    if (el) { el.focus({ preventScroll: true }); try { if (keep.s != null) el.setSelectionRange(keep.s, keep.e); } catch { /* select 등 */ } }
  }
  window.scrollTo(0, y);
  S.rendering = false;
  nudge();
}

// ── 다음에 누를 곳 안내 ──
// 지금 상태에서 학생이 다음에 누를 버튼을 골라 반짝이게 하고, 그 버튼이 새로 바뀌는 순간
// (사진이 다 모였다, 학습이 끝났다 …) 화면을 그 버튼으로 옮겨 준다. 단계를 옮긴 직후나
// 글을 쓰는 중에는 움직이지 않는다.
function nextTarget() {
  if (S.tab !== 'project' || !S.project) return '';
  const p = S.project, open = p.step || 1, leader = isLeader();
  const has = sel => (document.querySelector('#main ' + sel) ? sel : '');
  const nextBtnSel = '.next .btn.primary[data-act="step"]';
  if (TBon() && S.viewStep <= 4) return TBon().nextTarget(has);
  if (TXon() && S.viewStep >= 2 && S.viewStep <= 4) return TXon().nextTarget(has);
  switch (S.viewStep) {
    case 1:
      if (!leader) return open >= 2 ? has(nextBtnSel) : '';
      return p.defined && open >= 2 && !S.labelsDirty ? has(nextBtnSel) : has('[data-act="s1confirm"]:not([disabled])');
    case 2: {
      const mine = labelsOf().filter(isMine);
      const done = mine.every(l => imgs('train', l.id).length >= minTrain());
      return done && open >= 3 ? has(nextBtnSel) : '';
    }
    case 3: {
      const tab = S.s3tab || (leader || members().length === 1 ? 'train' : 'test');
      if (!C.hasModel(p)) return leader && tab === 'train' ? has('[data-act="train"]:not([disabled])') : '';
      if (S.training && !S.training.done && !S.training.error) return '';
      const testOk = labelsOf().every(l => imgs('test', l.id).length >= minTest());
      if (!testOk) return tab === 'test' ? '' : has('[data-act="s3tab"][data-v="test"]');
      return open >= 4 ? has(nextBtnSel) : '';
    }
    case 4: {
      const rounds = C.evalRounds(p);
      const cur = rounds[rounds.length - 1];
      if (!cur || (cur.modelVersion || 0) !== (p.modelVersion || 0)) return has('[data-act="evalrun"]:not([disabled])');
      const mine = (cur.stars || {})[S.me];
      if (!mine || !mine.s) return has('.stars');
      return open >= 5 ? has(nextBtnSel) : '';
    }
    case 5: {
      if (!p.published || p.pubSig !== appSig(appData())) return has('[data-act="publish"]:not([disabled])');
      if (outMode() === 'code') return has('[data-code-link]');
      if (!p.postId) return has('[data-act="post"]:not([disabled])');
      return has('a[href^="ohdlet.html?"]');
    }
    default: return '';
  }
}

export function nudge() {
  document.querySelectorAll('#main .nudge').forEach(el => el.classList.remove('nudge'));
  let sel = '';
  try { sel = nextTarget(); } catch (e) { console.warn('nudge', e); }
  const el = sel ? document.querySelector('#main ' + sel) : null;
  if (el) el.classList.add('nudge');
  const key = `${S.pid}|${S.viewStep}|${sel}`;
  const prev = S.lastNext;
  S.lastNext = key;
  if (!el || !prev || prev === key) return;
  if (prev.split('|').slice(0, 2).join('|') !== key.split('|').slice(0, 2).join('|')) return;   // 단계를 막 옮겼으면 맨 위 그대로
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && !['radio', 'checkbox', 'button'].includes(ae.type)))) return;
  const r = el.getBoundingClientRect();
  if (r.top >= 70 && r.bottom <= window.innerHeight - 70) return;   // 이미 보이면 그대로
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

export function applyStaticText() {
  document.documentElement.lang = S.lang;
  document.title = `${t('appName')} — kakainfo`;
  $('navTitle').textContent = t('appName');
  document.querySelectorAll('.lang-item').forEach(el => el.classList.toggle('on', el.dataset.lang === S.lang));
}

function headHtml() {
  const ms_ = members().map(id => `<span class="mem${id === S.me ? ' me' : ''}">${E(nameOf(id))}${id === S.pair.leaderId ? ` <em>${E(t('leader'))}</em>` : ''}</span>`).join('');
  return `${S.asg.title ? `<div class="lab-lesson"><span>${E(t('lessonTitle'))}</span><b>${E(S.asg.title)}</b></div>` : ''}<div class="lab-head">
    <div class="lab-pair"><span class="pair-no">${E(t('pairN', { n: S.pair.no || '' }))}</span>${ms_}<span class="round">${E(t('modelN', { n: S.project.round || 1 }))}</span></div>
    <div class="seg" role="tablist">
      <button data-act="tab" data-v="project" class="${S.tab === 'project' ? 'on' : ''}">${E(t('tabProject'))}</button>
      <button data-act="tab" data-v="board" class="${S.tab === 'board' ? 'on' : ''}">${E(t('tabBoard'))}</button>
    </div>
  </div>`;
}

function stepperHtml() {
  const open = S.project.step || 1;
  return `<ol class="stepper">${C.STEPS.map(n => {
    const cls = [n === S.viewStep ? 'cur' : '', n < open ? 'done' : '', n > open ? 'lock' : ''].join(' ');
    return `<li><button class="${cls}" data-act="step" data-v="${n}" ${n > open ? `disabled title="${E(t('locked'))}"` : ''}>
      <span class="sn">${n < open ? '✓' : n}</span><span class="st">${E(stepName(n))}</span></button></li>`;
  }).join('')}</ol>`;
}

function bannerHtml() {
  const open = S.project.step || 1;
  if (open <= S.viewStep || S.bannerFor === open) return '';
  return `<div class="banner"><span>${E(t('stepOpened'))} <b>${open}. ${E(stepName(open))}</b></span>
    <button class="btn sm" data-act="step" data-v="${open}">${E(t('go'))} →</button>
    <button class="x" data-act="banner-x" aria-label="${E(t('close'))}">×</button></div>`;
}

function statusHtml() {
  const n = uploader.count;
  if (!n && uploader.state !== 'notConfigured') return '';
  let msg, cls = '';
  if (uploader.state === 'notConfigured') { msg = t('driveNotSet'); cls = 'warn'; }
  else if (uploader.state === 'retrying') { msg = `${t('pendingN', { n })} · ${t('uploadRetry')}`; cls = 'warn'; }
  else msg = `${t('pendingN', { n })} · ${t('uploading')}`;
  return `<div class="savebar ${cls}"><span class="spin"></span>${E(msg)}</div>`;
}

function stepHtml() {
  if (TBon() && S.viewStep >= 1 && S.viewStep <= 4) return TBon().step(S.viewStep);
  if (TXon() && S.viewStep >= 2 && S.viewStep <= 4) return TXon().step(S.viewStep);
  switch (S.viewStep) {
    case 1: return step1();
    case 2: return step2();
    case 3: return step3();
    case 4: return step4();
    case 5: return step5();
    default: return '';
  }
}

export function tipsHtml(list) {
  return `<div class="tips"><b>${E(t('tipsTitle'))}</b><ul>${list.map(x => `<li>${E(x)}</li>`).join('')}</ul></div>`;
}
function lead(key) { return `<p class="lead">${E(t(key))}</p>`; }
// 넓은 화면: 하는 일(main)은 왼쪽, 도움말·참고(side)는 오른쪽 칸으로. 좁은 화면에서는 위아래로 그대로 쌓인다.
// even: 두 칸을 같은 너비로(④ 평가처럼 양쪽 다 쓸 게 많을 때).
export function cols(main, side, even = false) {
  if (!side) return main;
  return `<div class="cols${even ? ' even' : ''}"><div class="col-main">${main}</div><div class="col-side">${side}</div></div>`;
}
export function draftOr(key, v) { return S.drafts[key] != null ? S.drafts[key] : (v || ''); }

// ── ① 문제 정의 ──
function step1() {
  const p = S.project;
  const labels = S.labels || labelsOf();
  const leader = isLeader();
  const hasImg = id => imgs('train', id).length + imgs('test', id).length > 0;
  const tips = tipsHtml(t(tk('s1Tips')));
  let body = lead('s1Lead');
  if (!leader) {
    let main = `<div class="note">${E(t('s1Wait', { name: leaderName() }))}</div>`;
    main += `<div class="card"><div class="field"><label>${E(t(tk('topicLabel')))}</label><div class="ro">${E(lockedTopic() || p.topic || '…')}</div></div>
      <div class="field"><label>${E(t('labelsLabel'))}</label>
      <div class="ro-labels">${labels.length ? labels.map(l => `<div class="ro-label"><b>${E(l.name || '…')}</b>${ownerTag(l)}${trHtml(l)}</div>`).join('') : '<div class="ro">…</div>'}</div></div></div>`;
    body += cols(main, tips);
    if (p.defined && p.step >= 2) body += nextBtn(2, 's2');
    return body;
  }
  body += cols(`<div class="card">
    <div class="field"><label for="f-topic">${E(t(tk('topicLabel')))}</label>
      ${lockedTopic() ? `<div class="ro">${E(lockedTopic())}</div><div class="muted sm">${E(t('topicLocked'))}</div>`
        : `<input id="f-topic" data-field="topic" maxlength="40" placeholder="${E(t(tk('topicPh')))}" value="${E(draftOr('topic', p.topic))}">`}</div>
    <div class="field"><label>${E(t('labelsLabel'))}</label>
      <div class="label-rows">${labels.map((l, i) => `<div class="label-row">
        <span class="ln">${i + 1}</span>
        <input id="f-lname-${E(l.id)}" data-field="lname" data-id="${E(l.id)}" maxlength="${C.LABEL_NAME_MAX}" placeholder="${E(t('labelPh'))}" value="${E(l.name)}">
        <button class="icon-btn" data-act="lremove" data-id="${E(l.id)}" ${labels.length <= 2 || hasImg(l.id) ? 'disabled' : ''} aria-label="${E(t('del'))}">×</button>
      </div><div class="owner-line"><span class="muted">${E(t('owner'))}</span>${ownerChips(l, 's1')}</div>${trHtml(l)}`).join('')}</div>
      ${labels.length < maxLabels() ? `<button class="btn ghost sm" data-act="ladd">${E(t('addLabel'))}</button>` : ''}
    </div>
    <div id="s1err" class="err"></div>
    <button class="btn primary" data-act="s1confirm" ${S.busy.s1 ? 'disabled' : ''}>${E(S.busy.s1 ? t('translating') : (p.defined ? t('saveChanges') : t('s1Confirm')))}</button>
  </div>`, tips);
  if (p.defined && p.step >= 2) body += nextBtn(2, 's2');
  return body;
}

// 레이블을 모으는 사람: 모둠이면 여러 명. 대표는 이름 칩을 눌러 켜고 끈다.
export const namesOf = l => C.ownersOf(l).map(nameOf).join(', ');
export const isMine = l => C.ownersOf(l).includes(S.me);
export function ownerChips(l, scope) {
  const on = new Set(C.ownersOf(l));
  return `<div class="ochips" role="group" aria-label="${E(t('owner'))}">${members().map(m =>
    `<button type="button" class="ochip${on.has(m) ? ' on' : ''}" data-act="otoggle" data-scope="${scope}" data-id="${E(l.id)}" data-m="${E(m)}">${E(nameOf(m))}</button>`).join('')}</div>`;
}
export function ownerTag(l) {
  return `<span class="tag${isMine(l) ? ' me' : ''}">${E(isMine(l) ? t('mine') : t('collector', { name: namesOf(l) }))}</span>`;
}

function trHtml(l) {
  const tr = l.tr || {};
  const others = C.LANGS.filter(x => tr[x] && tr[x] !== l.name);
  if (!others.length) return '';
  return `<div class="tr-line">${others.map(x => `<span>${x.toUpperCase()} ${E(tr[x])}</span>`).join('')}</div>`;
}

export function nextBtn(step, key) {
  return `<div class="next"><button class="btn primary" data-act="step" data-v="${step}">${E(t(key === 's2' ? 's2Next' : key))} →</button></div>`;
}

// ── ② 데이터 수집 ──
function photoGrid(kind, labelId, canDelete) {
  const done = imgs(kind, labelId).sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  const pend = uploader.pendingFor(kind, labelId);
  const cell = (im, pending) => `<div class="ph${pending ? ' pend' : ''}${im.small ? ' small' : ''}"${im.small ? ` title="${E(t('smallPhoto'))}"` : ''}>${thumbOf(im) ? `<img src="${E(thumbOf(im))}" alt="" loading="lazy">` : `<span class="ph-dev" title="${E(t('devPhoto'))}">${I_('phone', 16)}</span>`}
    ${im.small ? `<span class="ph-small">${E(t('smallBadge'))}</span>` : ''}
    ${pending ? '<span class="ph-spin"></span>' : ''}
    ${canDelete(im) ? `<button class="ph-x" data-act="photo-del" data-id="${E(im.id)}" data-pending="${pending ? 1 : 0}" aria-label="${E(t('del'))}">×</button>` : ''}</div>`;
  return `<div class="photos">${pend.map(i => cell(i, true)).join('')}${done.map(i => cell(i, false)).join('')}</div>`;
}

// 그리기·카메라 버튼(선생님이 배정에서 켠 것만). only: 'camera'면 카메라만.
function captureBtns(kind, labelId, only = '') {
  const src = sources();
  const z = `${kind}:${E(labelId)}`;
  return [
    src.includes('draw') && only !== 'camera' ? `<button class="btn sm" data-act="cap" data-v="draw" data-zone="${z}">${I_('pencil', 16)} ${E(t('capDraw'))}</button>` : '',
    src.includes('camera') ? `<button class="btn sm" data-act="cap" data-v="camera" data-zone="${z}">${I_('camera', 16)} ${E(t('capCamera'))}</button>` : '',
  ].join('');
}

function zoneHtml(kind, labelId, standalone = false) {
  const src = sources();
  if (!src.includes('search')) {
    // 태블릿 수업: 끌어다 놓기 대신 그리기·카메라만
    return `<div class="dz cap-only"><span>${E(t('capHint'))}</span><div class="cap-btns">${captureBtns(kind, labelId)}</div></div>`;
  }
  const extra = captureBtns(kind, labelId);
  return `<div class="dz" tabindex="0"${standalone ? ` data-dropzone="${kind}:${E(labelId)}"` : ''}>
    <span>${E(t('dropHere'))}</span>
    <button class="btn sm" data-act="pick" data-zone="${kind}:${E(labelId)}">${E(t('chooseFiles'))}</button>${extra ? `<div class="cap-btns">${extra}</div>` : ''}</div>`;
}

function howToHtml() {
  if (!sources().includes('search')) {
    const steps = [sources().includes('draw') ? t('capHowDraw') : '', sources().includes('camera') ? t('capHowCam') : '', camLocal() ? t('capLocalNote') : ''].filter(Boolean);
    return `<div class="howto"><b>${E(t('howTo'))}</b><ol>${steps.map(x => `<li>${E(x)}</li>`).join('')}</ol></div>`;
  }
  return `<div class="howto"><b>${E(t('howTo'))}</b><ol>${t('howToSteps').map(x => `<li>${E(x)}</li>`).join('')}</ol><p>${E(t('howToAlt'))}</p></div>`;
}

function step2() {
  const labels = labelsOf();
  const min = minTrain();
  const counts = labels.map(l => imgs('train', l.id).length);
  let main = '';
  if (C.isUnbalanced(counts)) main += `<div class="note warn">${E(t('unbalanced'))}</div>`;
  main += `<div class="lgrid">${labels.map(l => {
    const mine = isMine(l);
    // 이 기기에 저장되어 올라가기를 기다리는 사진도 바로 센다(올라가는 동안 막대가 멈춰 보이지 않게)
    const c = imgs('train', l.id).length + uploader.pendingFor('train', l.id).length;
    const pct = Math.min(100, Math.round(c * 100 / min));
    return `<div class="lcard${mine ? ' mine' : ''}"${mine ? ` data-dropzone="train:${E(l.id)}"` : ''}>
      <div class="lc-head"><b>${E(l.name)}</b>${ownerTag(l)}</div>
      ${isLeader() && members().length > 1 ? ownerChips(l, 's2') : ''}
      <div class="prog"><div class="bar"><span style="width:${pct}%"></span></div>
        <span class="cnt">${E(t('countOf', { c, m: min }))}</span></div>
      <div class="lc-state ${c >= min ? 'ok' : ''}">${E(c >= min ? t('enough') : t('needMore', { n: min - c }))}${imgs('train', l.id).some(i => i.small) ? ` <span class="warn-txt">· ${E(t('smallCount', { n: imgs('train', l.id).filter(i => i.small).length }))}</span>` : ''}</div>
      ${mine ? zoneHtml('train', l.id) : `<div class="not-mine">${E(t('notMine', { name: namesOf(l) }))}</div>${camLocal() ? `<div class="cap-btns">${captureBtns('train', l.id, 'camera')}</div>` : ''}`}
      ${photoGrid('train', l.id, im => im.owner === S.me || isLeader())}
    </div>`;
  }).join('')}</div>`;
  let body = lead('s2Lead') + cols(main, `<div class="two">${howToHtml()}${tipsHtml(t('s2Tips'))}</div>`);
  if (S.project.step >= 3) body += nextBtn(3, 's2Next');
  return body;
}

// ── ③ 학습 ──
function step3() {
  const leader = isLeader();
  const solo = members().length === 1;
  const tab = S.s3tab || (leader || solo ? 'train' : 'test');
  let body = lead('s3Lead');
  body += `<div class="seg sub">
    <button data-act="s3tab" data-v="train" class="${tab === 'train' ? 'on' : ''}">${E(t('tabTrain'))}${leader ? '' : ` · ${E(leaderName())}`}</button>
    <button data-act="s3tab" data-v="test" class="${tab === 'test' ? 'on' : ''}">${E(t('tabTest'))}</button></div>`;
  body += tab === 'train' ? trainTab(leader) : testTab();
  if (S.project.step >= 4) body += `<div class="next"><button class="btn primary" data-act="step" data-v="4">${E(t('s3Next'))} →</button></div>`;
  return body;
}

// 학습 단계별 진행률(%) — 사진 받기 0~20, 기본 모델 20~25, 특징 뽑기 25~50, 학습 50~95, 저장 95~100.
const PHASE_SPAN = { photos: [0, 20], base: [20, 25], extract: [25, 50], train: [50, 95], save: [95, 100] };
export function phasePct(tr) {
  const [a, b] = PHASE_SPAN[tr.phase] || [0, 0];
  return Math.round(a + (b - a) * (tr.n ? Math.min(1, tr.i / tr.n) : 0));
}

function trainTab(leader) {
  const p = S.project;
  const labels = labelsOf();
  const tr = S.training;
  const remote = p.training && p.training.state === 'running' && p.training.by !== S.me && Date.now() - ms(p.training.at) < 5 * 60000 ? p.training : null;
  const busy = !!(tr && !tr.done && !tr.error);
  const pending = uploader.items.filter(i => i.kind === 'train').length;
  const newN = C.newSinceTraining(p, S.images);
  const v = p.modelVersion || 0;
  let h = leader ? '' : `<div class="note">${E(t('leaderOnly', { name: leaderName() }))}</div>`;
  let side = '';

  side += `<div class="card"><h3>${E(t('trainData'))}</h3><div class="tdata">${labels.map(l => {
    const list = imgs('train', l.id).filter(i => i.driveId || i.local);
    const small = list.filter(i => i.small).length;
    return `<div class="trow"><b>${E(l.name)}</b><span class="cnt">${E(t('countOf', { c: list.length, m: minTrain() }))}</span>${small ? `<span class="warn-txt">${E(t('smallCount', { n: small }))}</span>` : ''}</div>`;
  }).join('')}</div>
    ${newN ? `<div class="note warn">${E(t('newSince', { n: newN }))}</div>` : ''}
    ${pending ? `<div class="note">${E(t('pendingFirst', { n: pending }))}</div>` : ''}
    ${!driveConfigured() ? `<div class="note warn">${E(t('driveNotSet'))}</div>` : ''}</div>`;

  const P = TRAIN_PARAMS;
  side += `<div class="card"><h3>${E(t('paramsTitle'))}</h3><div class="params">${[['epochs', P.epochs], ['batch', P.batchSize], ['lr', P.learningRate]].map(([k, val]) =>
    `<details class="param"><summary><b>${E(t('params.' + k + '.name'))}</b> <code>${val}</code> <span class="info" aria-hidden="true">ⓘ</span></summary><p>${E(t('params.' + k + '.help'))}</p></details>`).join('')}</div></div>`;

  h += '<div class="card train-box">';
  if (leader) {
    h += `<button class="btn primary big" data-act="train" ${busy || pending || !driveConfigured() ? 'disabled' : ''}>${E(v ? t('retrain', { n: v + 1 }) : t('trainStart'))}</button>`;
  }
  const show = busy ? tr : remote;
  if (show) {
    const pct = busy ? phasePct(tr) : (remote.pct || 0);
    const label = busy ? t('phase_' + tr.phase, { i: tr.i, n: tr.n }) : t('trainingBy', { name: nameOf(remote.by), pct });
    h += `<div class="tprog"><div class="bar"><span style="width:${pct}%"></span></div><div class="muted"><span class="spin"></span>${E(label)}</div></div>`;
  }
  if (tr && tr.error === 'noChange') {
    // 사진을 보충했으면 경고는 저절로 사라진다.
    if (C.sameTrainingData(p, S.images, labels)) h += `<div class="note warn">${E(t('noChange', { n: v }))}<div class="next"><button class="btn" data-act="step" data-v="2">← ${E(t('goCollect'))}</button></div></div>`;
  } else if (tr && tr.error) h += `<div class="err">${E(t(tr.error))}</div>`;
  if (tr && tr.done) h += `<div class="note ok">${E(t('trainDone', { n: tr.v }))}</div>`;
  const models = Object.values(p.models || {}).filter(m => m && m.v).sort((a, b) => b.v - a.v);
  if (models.length) {
    h += `<h4>${E(t('modelList'))}</h4><div class="mlist">${models.map(m => `<div class="mitem${m.v === v ? ' cur' : ''}">
      <b>${E(t('modelItem', { n: m.v, c: m.photos || 0 }))}</b>${m.valAcc != null ? ` · ${E(t('valAcc', { p: m.valAcc }))}` : ''}</div>`).join('')}</div>
      <p class="muted sm">ⓘ ${E(t('valHelp'))}</p>`;
  } else if (!leader && !show) {
    h += `<div class="muted">${E(t('noModelYet'))}</div>`;
  }
  return cols(h + '</div>', side);
}

function testTab() {
  const labels = labelsOf();
  const min = minTest();
  const total = imgs('test').length;
  let h = `<div class="note">${E(t('s3TestLead'))}<br><b>${E(t('s3TestNote'))}</b></div>
    <div class="muted">${E(t('testCount', { c: total, m: min }))}</div>`;
  h += `<div class="lgrid">${labels.map(l => {
    const c = imgs('test', l.id).length + uploader.pendingFor('test', l.id).length;
    return `<div class="lcard test" data-dropzone="test:${E(l.id)}"><div class="lc-head"><b>${E(l.name)}</b><span class="cnt ${c >= min ? 'ok' : ''}">${c} / ${min}</span></div>
      ${zoneHtml('test', l.id)}
      ${photoGrid('test', l.id, () => true)}</div>`;
  }).join('')}</div>`;
  return h;
}

// ── ④ 평가 ──
export function labelById(id) { return labelsOf().find(l => l.id === id); }

function step4() {
  const p = S.project;
  let h = lead('s4Lead');
  if (!C.hasModel(p)) return h + `<div class="note warn">${E(t('noModelYet'))}</div>`;
  const tests = imgs('test');
  const rounds = C.evalRounds(p);
  const cur = rounds[rounds.length - 1];
  if (!tests.length) {
    return h + `<div class="note warn">${E(t('noTests'))}</div><div class="next"><button class="btn" data-act="goto-test">← ${E(t('tabTest'))}</button></div>`;
  }
  const run = S.evalRun;
  const top = `<div class="card eval-top">
    <button class="btn primary" data-act="evalrun" ${run ? 'disabled' : ''}>▶ ${E(rounds.length ? t('rerun') : t('runEval'))}</button>
    ${run ? `<div class="muted"><span class="spin"></span>${E(run.i ? t('evaluating', { i: run.i, n: run.n }) : t('loadingModel'))}</div>` : ''}
    ${run && run.error ? `<div class="err">${E(t('modelLoadFail'))}</div>` : ''}
    ${cur && (cur.modelVersion || 0) !== (p.modelVersion || 0) ? `<div class="note warn">${E(t('notEvaluated', { n: p.modelVersion }))} ${E(t('modelChanged'))}</div>` : ''}
    ${C.newSinceTraining(p, S.images) ? `<div class="note">${E(t('newSince', { n: C.newSinceTraining(p, S.images) }))}</div>` : ''}
    ${rounds.length > 1 ? `<div class="history"><b>${E(t('history'))}</b> ${rounds.map(r => `<span class="hchip">${E(t('roundN', { n: r.n }))} ${r.pct}%</span>`).join(' → ')}</div>` : ''}
  </div>`;
  h += cols(top + (cur ? evalResultHtml(cur) : '') + tryOneHtml(), cur ? ratingHtml(cur) + causeHtml(cur) : '', true);
  h += `<div class="note">${E(t('retrainHint'))}</div>`;
  h += `<div class="next two-btn"><button class="btn" data-act="step" data-v="2">← ${E(t('goCollect'))}</button>
    ${p.step >= 5 ? `<button class="btn primary" data-act="step" data-v="5">${E(t('goDeploy'))} →</button>` : `<span class="muted">${E(t('needStarToDeploy'))}</span>`}</div>`;
  return h;
}

function evalResultHtml(r) {
  const per = r.per || {};
  const bars = labelsOf().map(l => {
    const x = per[l.id] || { total: 0, correct: 0 };
    const pct = x.total ? Math.round(x.correct * 100 / x.total) : 0;
    return `<div class="erow"><span>${E(l.name)}</span><div class="bar"><span style="width:${pct}%"></span></div><span class="cnt">${x.correct}/${x.total}</span></div>`;
  }).join('');
  const wrong = (r.wrong || []).map(w => {
    const im = S.images.find(i => i.id === w.imgId);
    return `<div class="wcard">${im && thumbOf(im) ? `<img src="${E(thumbOf(im))}" alt="">` : `<div class="ph-gone">${im && im.local ? I_('phone', 20) : '?'}</div>`}
      <div><span class="muted">${E(t('answer'))}</span> <b>${E((labelById(w.labelId) || {}).name || '?')}</b></div>
      <div><span class="muted">${E(t('aiSaid'))}</span> <b class="bad">${E((labelById(w.got) || {}).name || '?')}</b> ${w.p}%</div></div>`;
  }).join('');
  return `<div class="card"><div class="score"><span class="big">${r.pct}%</span><span>${E(t('score', { n: r.total, c: r.correct }))}</span><span class="hchip">${E(t('roundN', { n: r.n }))}</span>${r.modelVersion ? `<span class="hchip">${E(t('evalWith', { n: r.modelVersion }))}</span>` : ''}</div>
    <div class="ebars">${bars}</div>
    <h4>${E(t('wrongTitle'))}</h4>${wrong ? `<div class="wgrid">${wrong}</div>` : `<div class="ok-msg">${E(t('allRight'))}</div>`}</div>`;
}

export function ratingHtml(r) {
  const mine = (r.stars || {})[S.me] || {};
  const sel = S.drafts.star != null ? S.drafts.star : (mine.s || 0);
  const stars = [1, 2, 3, 4, 5].map(n => `<button class="star${n <= sel ? ' on' : ''}" data-act="star" data-v="${n}" aria-label="${n}">★</button>`).join('');
  const others = members().filter(m => m !== S.me).map(m => {
    const o = (r.stars || {})[m];
    return `<div class="peer"><b>${E(t('partnerEval', { name: nameOf(m) }))}</b> ${o ? `<span class="stars-ro">${'★'.repeat(o.s)}${'☆'.repeat(5 - o.s)}</span><div>${E(o.reason || '')}</div>` : '<span class="muted">…</span>'}</div>`;
  }).join('');
  return `<div class="card"><h3>${E(t('starsTitle'))}</h3><p>${E(t('starsQ'))}</p><div class="stars">${stars}</div>
    <textarea id="f-reason" data-field="reason" maxlength="300" rows="2" placeholder="${E(t('reasonPh'))}">${E(draftOr('reason', mine.reason))}</textarea>
    <div class="row"><button class="btn primary sm" data-act="starsave">${E(t('saveMine'))}</button>${mine.s ? `<span class="muted">${I_('check', 14)} ${E(t('saved'))}</span>` : ''}</div>
    ${others}</div>`;
}

function editingNote(field) {
  const ed = (S.project.editing || {})[field];
  if (!ed || ed.by === S.me || Date.now() - ms(ed.at) > 60000) return '';
  return `<span class="typing">${I_('pencil', 14)} ${E(t('typing', { name: nameOf(ed.by) }))}</span>`;
}

export function causeHtml(r, key = 'causes', fixPh = 'fixPh') {
  const causes = t(key);
  const sel = new Set(r.cause || []);
  return `<div class="card"><h3>${E(t('causeTitle'))}</h3>
    <div class="checks">${Object.keys(causes).map(k => `<label class="check"><input type="checkbox" data-act="cause" data-v="${k}" ${sel.has(k) ? 'checked' : ''}> ${E(causes[k])}</label>`).join('')}</div>
    <div class="field">${editingNote('causeText')}<textarea id="f-causeText" data-field="causeText" maxlength="300" rows="2" placeholder="${E(t('causeTextPh'))}">${E(draftOr('causeText', r.causeText))}</textarea></div>
    <h3>${E(t('fixTitle'))}</h3>
    <div class="field">${editingNote('fix')}<textarea id="f-fix" data-field="fix" maxlength="300" rows="2" placeholder="${E(t(fixPh))}">${E(draftOr('fix', r.fix))}</textarea></div></div>`;
}

function tryOneHtml() {
  const tr = S.tryOne;
  let res = '';
  if (tr && tr.busy) res = `<div class="muted"><span class="spin"></span>${E(t('thinking'))}</div>`;
  else if (tr && tr.probs) {
    res = `<div class="try-res"><img src="${E(tr.photo)}" alt=""><div class="ebars">${labelsOf().map(l => {
      const pct = Math.round((tr.probs[l.id] || 0) * 100);
      return `<div class="erow"><span>${E(l.name)}</span><div class="bar"><span style="width:${pct}%"></span></div><span class="cnt">${pct}%</span></div>`;
    }).join('')}</div></div>`;
  } else if (tr && tr.error) res = `<div class="err">${E(t('modelLoadFail'))}</div>`;
  return `<details class="card" ${tr ? 'open' : ''}><summary><b>${E(t('tryOne'))}</b> <span class="muted">${E(t('tryOneHint'))}</span></summary>
    ${zoneHtml('try', 'x', true)}${res}</details>`;
}

// ── ⑤ 배포 ──
function appLabel(l) {
  const a = (S.project.appLabels || {})[l.id] || {};
  return {
    id: l.id, name: l.name, tr: l.tr || {}, emoji: a.emoji || '', phrase: Number.isInteger(a.phrase) ? a.phrase : 0,
    custom: a.custom || '', customLang: a.customLang || '', customTr: a.customTr || {},
  };
}
export function appData() {
  const p = S.project;
  return {
    title: (S.drafts.title != null ? S.drafts.title : (p.app && p.app.title)) || '',
    theme: (p.app && p.app.theme) || 'minimal',
    accent: (p.app && p.app.accent) || '', font: (p.app && p.app.font) || '',
    srcLang: p.srcLang || 'ko',
    cover: (p.app && p.app.cover) || '',
    desc: (S.drafts.desc != null ? S.drafts.desc : (p.app && p.app.desc)) || '',
    descLang: (p.app && p.app.descLang) || S.lang, descTr: (p.app && p.app.descTr) || {},
    labels: labelsOf().map(appLabel),
    modelVersion: p.modelVersion || 0, modelUrl: p.modelVersion ? '' : (p.modelUrl || ''), mapping: p.mapping || {},
    inputs: isTable() || isText() ? [] : sources().filter(x => x !== 'search'),
    ...(TBon() ? { table: TBon().appTable() } : {}),
    ...(TXon() ? { text: TXon().appText() } : {}),
    hiddenPhrases: (S.appDoc && S.appDoc.hiddenPhrases) || {},
  };
}
// 공개 뒤에 고친 게 있는지 비교하는 서명(번역 결과는 빼고).
export function appSig(a) {
  // 표 데이터 앱만 고른 모델·단위를 더한다(이미지 앱의 서명은 예전 그대로 — 이미 공개한 앱이 '바뀜'으로 보이지 않게)
  const tb = a.table ? { tb: [a.table.key, a.table.unit] } : {};
  return JSON.stringify({ ...tb, accent: a.accent, font: a.font, title: a.title, desc: a.desc, cover: a.cover ? a.cover.length + a.cover.slice(-24) : '', theme: a.theme, v: a.modelVersion, m: a.modelUrl, map: a.mapping, l: a.labels.map(l => [l.id, l.name, l.emoji, l.phrase, l.custom]) });
}

function step5() {
  if (outMode() === 'code') return step5Code();
  FONTS.forEach(ensureFont);   // 글꼴 고르기 견본용(⑤ 화면에서만)
  const p = S.project;
  const a = appData();
  const hidden = a.hiddenPhrases;
  let h = lead('s5Lead');
  h += `<div class="deploy"><div class="deploy-form">`;
  h += `<div class="card"><div class="field"><label for="f-title">${E(t('appTitle'))}</label>
    <input id="f-title" data-field="title" maxlength="${C.TITLE_MAX}" placeholder="${E(t('appTitlePh'))}" value="${E(a.title)}"></div>
    <label>${E(t('design'))}</label><div class="themes">${THEMES.map(th => `<button class="theme-card${a.theme === th ? ' on' : ''}" data-act="theme" data-v="${th}"><span class="sw sw-${th}"></span>${E(t('themes.' + th))}</button>`).join('')}</div>
    <label>${E(t('accentLabel'))}</label><div class="accents">
      <button class="acc def${!a.accent ? ' on' : ''}" data-act="accent" data-v="" title="${E(t('accentDefault'))}">${E(t('accentDefault'))}</button>
      ${ACCENTS.map(c => `<button class="acc${a.accent === c ? ' on' : ''}" data-act="accent" data-v="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}</div>
    <label>${E(t('fontLabel'))}</label><div class="fonts">
      ${['', ...FONTS].map(f => `<button class="font-card${a.font === f ? ' on' : ''}" data-act="font" data-v="${f}"><span class="ff ff-${f || 'base'}">가나다 Abc</span>${E(t('fonts.' + (f || 'base')))}</button>`).join('')}</div></div>`;
  // 대문 꾸미기: 어떤 앱인지 한눈에 보이게 사진 한 장과 짧은 설명(둘 다 선택)
  h += `<div class="card"><h3>${E(t('coverTitle'))}</h3><p class="muted sm">${E(t('coverHelp'))}</p>
    ${a.cover ? `<div class="cover-pv"><img src="${E(a.cover)}" alt=""><button class="btn sm" data-act="cover-del">${E(t('coverDel'))}</button></div>` : ''}
    <div class="dz" tabindex="0" data-dropzone="cover:x"><span>${E(a.cover ? t('coverChange') : t('coverAdd'))}</span>
      <button class="btn sm" data-act="pick" data-zone="cover:x">${E(t('chooseFiles'))}</button>
      <button class="btn sm" data-act="cap" data-v="draw" data-zone="cover:x">${I_('pencil', 16)} ${E(t('capDraw'))}</button></div>
    ${S.busy.cover ? `<div class="muted"><span class="spin"></span>${E(t('uploading'))}</div>` : ''}
    <div class="field"><label for="f-desc">${E(t('descLabel'))}</label>
      <textarea id="f-desc" data-field="desc" maxlength="${C.DESC_MAX}" rows="2" placeholder="${E(t('descPh'))}">${E(a.desc)}</textarea></div>
    ${(S.appDoc && S.appDoc.hiddenPhrases && (S.appDoc.hiddenPhrases._cover || S.appDoc.hiddenPhrases._desc)) ? `<div class="note warn">${E(t('hiddenCover'))}</div>` : ''}</div>`;
  if (TBon() && !TBon().isClass()) h += TBon().unitCard();
  else h += `<div class="card"><h3>${E(t('perLabel'))}</h3>${a.labels.map((l, i) => {
    const name = l.name;
    const err = l.phrase === C.CUSTOM_PHRASE ? C.validateCustomPhrase(draftOr('custom-' + l.id, l.custom)) : '';
    return `<div class="al">
      <div class="al-head"><b>${E(name)}</b><button class="btn ghost sm" data-act="preview-label" data-v="${i}" aria-label="${E(name)}">${I_('eye', 16)}</button></div>
      <div class="emojis">${C.EMOJIS.map(em => `<button class="em${l.emoji === em ? ' on' : ''}" data-act="emoji" data-id="${E(l.id)}" data-v="${em}">${em}</button>`).join('')}</div>
      <div class="phrases">${C.PHRASES.map((ph, k) => `<label class="radio"><input type="radio" name="ph-${E(l.id)}" data-act="phrase" data-id="${E(l.id)}" data-v="${k}" ${l.phrase === k ? 'checked' : ''}> ${E(C.fillPhrase(ph[S.lang] || ph.ko, C.labelName(l, S.lang)))}</label>`).join('')}
        <label class="radio custom"><input type="radio" name="ph-${E(l.id)}" data-act="phrase" data-id="${E(l.id)}" data-v="${C.CUSTOM_PHRASE}" ${l.phrase === C.CUSTOM_PHRASE ? 'checked' : ''}> ${E(t('customLabel'))}:
          <span class="cust"><b>${E(name)}</b><input id="f-custom-${E(l.id)}" data-field="custom" data-id="${E(l.id)}" maxlength="${C.CUSTOM_PHRASE_MAX}" placeholder="${E(t('customPh'))}" value="${E(draftOr('custom-' + l.id, l.custom))}"></span></label>
        <div class="err sm" id="err-c-${E(l.id)}">${err && l.phrase === C.CUSTOM_PHRASE ? E(t('c_' + err)) : ''}</div>
        ${hidden[l.id] ? `<div class="note warn">${E(t('hiddenNote'))}</div>` : ''}
      </div></div>`;
  }).join('')}</div>`;
  const dirty = p.published && p.pubSig !== appSig(a);
  const evaluated = C.evalRounds(p).some(r => (r.modelVersion || 0) === (p.modelVersion || 0));
  h += `<div class="card">${TBon() ? TBon().deployLine() : ''}${p.modelVersion ? `<div class="deploy-model"><b>${E(t('deployModel', { n: p.modelVersion }))}</b></div>
    ${evaluated ? '' : `<div class="note warn">${E(t('deployNotEval', { n: p.modelVersion }))}</div>`}` : ''}
    <div id="s5err" class="err"></div>
    <button class="btn primary" data-act="publish" ${S.busy.pub ? 'disabled' : ''}>${E(S.busy.pub ? t('publishing') : (p.published ? t('saveChanges') : t('publish')))}</button>
    ${p.published ? `<div class="url-box"><label>${E(t('publicUrl'))}${dirty ? '' : ` ${I_('check', 14)}`}</label><div class="row">
      <input id="f-url" readonly value="${E(appUrl())}"><button class="btn sm" data-act="copy">${E(t('copy'))}</button>
      <a class="btn sm" href="${E(appUrl())}" target="_blank" rel="noopener">${E(t('open'))} ↗</a></div></div>
      ${postHtml()}
      ${isTable() ? '' : fbCard()}
      ${outMode() === 'app' ? '' : `<div class="note"><a class="btn sm" href="${E(codeUrl())}" target="_blank" rel="noopener">${E(t('codeWithAi'))} ↗</a> <span class="muted sm">${E(t('codeHelp'))}</span></div>`}
      <button class="btn ghost" data-act="newmodel">＋ ${E(t('newModel'))}</button>` : ''}</div>`;
  h += `</div><div class="deploy-preview"><div class="pv-label">${E(t('previewAs'))}</div>
    <div class="pv-tabs">${TBon() ? '' : a.labels.map((l, i) => `<button class="${i === S.previewLabel ? 'on' : ''}" data-act="preview-label" data-v="${i}">${E(l.emoji || '')} ${E(C.labelName(l, S.lang))}</button>`).join('')}</div>
    <div class="pv-frame">${previewHtml(a)}</div></div></div>`;
  return h;
}

// ⑤ 블록 코딩만: 웹앱 꾸미기 없이 AI 이름만 정해 내보내고, 코딩 화면에서 작품을 만들어 게시판에 올린다.
function step5Code() {
  const p = S.project;
  const a = appData();
  const dirty = p.published && p.pubSig !== appSig(a);
  const evaluated = C.evalRounds(p).some(r => (r.modelVersion || 0) === (p.modelVersion || 0));
  let main = `<div class="card"><div class="field"><label for="f-title">${E(t('codeAiName'))}</label>
    <input id="f-title" data-field="title" maxlength="${C.TITLE_MAX}" placeholder="${E(t('appTitlePh'))}" value="${E(a.title)}"></div>
    ${TBon() ? TBon().deployLine() : ''}${p.modelVersion ? `<div class="deploy-model"><b>${E(t('deployModel', { n: p.modelVersion }))}</b></div>
    ${evaluated ? '' : `<div class="note warn">${E(t('deployNotEval', { n: p.modelVersion }))}</div>`}` : ''}
    <div id="s5err" class="err"></div>
    ${!p.published || dirty || S.busy.pub ? `<button class="btn primary" data-act="publish" ${S.busy.pub ? 'disabled' : ''}>${E(S.busy.pub ? t('publishing') : (p.published ? t('saveChanges') : t('codePublish')))}</button>` : ''}
    ${p.published ? `<div class="note ok">${E(t('codePublished'))}</div>
      <a class="btn primary big" data-code-link href="${E(codeUrl())}" target="_blank" rel="noopener">${E(t('codeWithAi'))} ↗</a>
      <p class="muted sm">${E(t(S.asg && S.asg.board && S.asg.board.name ? 'codeHelpPost' : 'codeHelpSaved'))}</p>
      <button class="btn ghost" data-act="newmodel">＋ ${E(t('newModel'))}</button>` : ''}</div>`;
  if (TBon() && !TBon().isClass()) main += TBon().unitCard();
  if (p.published && !isTable()) main += fbCard();
  return lead('s5LeadCode') + cols(main, tipsHtml(t('codeTips')));
}

// 제목·직접 쓰기를 입력하는 동안: 입력칸은 건드리지 않고 미리보기와 그 칸의 오류 문구만 바꾼다.
export function updatePreview(el) {
  const frame = document.querySelector('.pv-frame');
  if (frame) frame.innerHTML = previewHtml(appData());
  if (el && el.dataset.field === 'custom') {
    const box = $('err-c-' + el.dataset.id);
    if (box) { const v = C.validateCustomPhrase(el.value); box.textContent = v ? t('c_' + v) : ''; }
  }
}

function previewHtml(a) {
  if (TBon()) {
    if (!a.table) return `<div class="note warn">${E(t('tNoPick'))}</div>`;
    return appHtml(a, S.lang, S.t, { ...TBon().sampleState(a.table), sample: true });
  }
  if (TXon()) return appHtml(a, S.lang, S.t, { ...TXon().sampleState(a, S.previewLabel), sample: true });
  const ls = a.labels;
  const top = ls[Math.min(S.previewLabel, ls.length - 1)] || ls[0];
  const probs = {};
  ls.forEach(l => { probs[l.id] = l === top ? 0.87 : 0.13 / Math.max(1, ls.length - 1); });
  const data = { ...a, labels: ls.map(l => ({ ...l, custom: S.drafts['custom-' + l.id] != null ? S.drafts['custom-' + l.id] : l.custom, customLang: l.customLang || S.lang })) };
  // 미리보기 사진 자리: 고른 레이블의 첫 사진
  const ph = imgs('train', top && top.id)[0] || imgs('test', top && top.id)[0];
  return appHtml(data, S.lang, S.t, { photo: ph ? thumbOf(ph) : '', probs, sample: true, status: 'ready' });
}

// ── 친구 피드백: 친구가 우리 웹앱에서 "틀렸어요"라고 알려 준 것 → 학습/테스트 데이터로 넣거나 넘기기 ──
function fbCard() {
  const list = S.fb || [];
  const good = list.filter(f => f.ok).length;
  const bad = list.filter(f => !f.ok).length;
  // 맞아요도 사진·문장이 있으면 그 레이블의 데이터가 된다(맞힌 것도 더 배우면 더 확실해진다)
  const shown = list.filter(f => !f.ok || f.text || f.img)
    .sort((a, b) => (a.status === 'new' ? 0 : 1) - (b.status === 'new' ? 0 : 1) || ms(b.at) - ms(a.at));
  const lname = id => { const l = labelById(id); return l ? l.name : '?'; };
  const ready = fbReady();
  const item = f => {
    const media = f.text ? `<div class="fbtext">“${E(f.text)}”</div>` : f.img ? `<img class="fbimg" src="${E(f.img)}" alt="">` : `<div class="muted sm">${E(t('fbNoMedia'))}</div>`;
    const can = (f.text || f.img) && labelById(f.want);
    const btns = f.status === 'new'
      ? `<div class="row">${can ? `<button class="btn sm" data-act="fbuse" data-v="train" data-id="${E(f.id)}">${E(t('fbToTrain'))}</button><button class="btn sm" data-act="fbuse" data-v="test" data-id="${E(f.id)}">${E(t('fbToTest'))}</button>` : ''}<button class="btn ghost sm" data-act="fbuse" data-v="skip" data-id="${E(f.id)}">${E(t('fbSkip'))}</button></div>`
      : `<span class="tag">${E(t('fbDone_' + f.status))}</span>`;
    const line = f.ok
      ? `<span class="tag">${I_('up', 14)} ${E(t('fbRight'))}</span> <b>${E(lname(f.want))}</b>`
      : `<span class="muted">${E(t('fbAi'))}</span> <b class="bad">${E(lname(f.got))}</b> → <span class="muted">${E(t('fbFriend'))}</span> <b>${E(lname(f.want))}</b>`;
    return `<div class="fbi${f.status === 'new' ? ' new' : ''}">${media}
      <div class="fbl">${line}${f.note ? ` · <span>${E(f.note)}</span>` : ''}</div>${btns}</div>`;
  };
  const added = S.fbAdded;
  return `<div class="card fbcard"><h3>${E(t('fbTitle'))} <span class="hchip">${I_('up', 14)} ${good}</span> <span class="hchip">${I_('down', 14)} ${bad}</span></h3>
    <p class="muted sm">${E(t('fbHelp'))}</p>
    ${ready.length ? `<div class="row"><button class="btn primary sm" data-act="fbuseall" ${S.busy.fbAll ? 'disabled' : ''}>${E(S.busy.fbAll ? t('uploading') : t('fbAll', { n: ready.length }))}</button>
      <span class="muted sm">${E(t('fbAllHelp'))}</span></div>` : ''}
    ${added ? `<div class="note ok">${E(t('fbAdded', { a: added.a, b: added.b }))}
      <div class="row" style="margin-top:6px"><button class="btn sm" data-act="step" data-v="3">${E(t('fbGoTrain'))}</button></div></div>` : ''}
    ${shown.length ? `<div class="fblist">${shown.map(item).join('')}</div>` : `<div class="muted">${E(t('fbNone'))}</div>`}
    ${!added && shown.some(f => f.status === 'train' || f.status === 'test') ? `<div class="note">${E(t('fbRetrainHint'))}</div>` : ''}</div>`;
}
// 한 번에 넣을 수 있는 피드백: 아직 처리 안 했고, 사진·문장과 레이블이 있는 것(오래된 것부터)
export const fbReady = () => (S.fb || []).filter(f => f.status === 'new' && (f.text || f.img) && labelById(f.want)).sort((a, b) => ms(a.at) - ms(b.at));

// ohdlet에서 그 게시판을 바로 여는 주소
function ohdletUrl(b) {
  const q = new URLSearchParams({ board: b.name, school: b.schoolName || '', grade: b.grade || '', group: b.group || '' });
  return 'ohdlet.html?' + q.toString();
}

function postHtml() {
  const b = S.asg.board;
  const link = b && b.name ? ` <a class="btn ghost sm" href="${E(ohdletUrl(b))}" target="_blank" rel="noopener">↗ ${E(t('openOhdlet'))}</a>` : '';
  if (S.project.postId) return `<div class="note ok">${E(t('postedAlready'))}${link}</div>`;
  if (!b || !b.name) return `<div class="note">${E(t('noBoard'))}</div>`;
  return `<button class="btn" data-act="post" ${S.busy.post ? 'disabled' : ''}>${I_('pin', 16)} ${E(t('postOhdlet'))}</button>`;
}

// ── 현황판 ──
function boardHtml() {
  const list = [...S.board].sort((a, b) => (a.no || 0) - (b.no || 0));
  if (!list.length) return `<div class="empty"><p>${E(t('boardEmpty'))}</p></div>`;
  return `<h2 class="board-title">${E(t('boardTitle'))}</h2><div class="board">${list.map(pr => {
    const s = pr.summary || {};
    const step = s.step || 1;
    const min = s.minPerLabel || minTrain();
    const needPhotos = step === 2 && (s.labels || []).some(l => l.c < min);
    const names = (pr.members || []).map(id => (pr.memberNames || {})[id] || '').join(' · ');
    return `<div class="bcard${pr.id === S.pair.id ? ' mine' : ''}">
      <div class="bc-head"><b>${E(t('pairN', { n: pr.no || '' }))}</b><span>${E(names)}</span></div>
      <div class="dots">${C.STEPS.map(n => `<span class="${n < step ? 'd' : n === step ? 'c' : ''}"></span>`).join('')}<em>${E(t('stepNow', { n: step, name: stepName(step) }))}</em></div>
      ${s.topic ? `<div class="bc-topic">${E(s.topic)}</div>` : ''}
      <div class="bc-labels">${(s.labels || []).map(l => `<span>${E(l.emoji || '')}${E(l.name)} <b>${l.c}</b></span>`).join('')}</div>
      <div class="bc-state">${s.published ? `<span class="ok">${E(t('done'))}</span> <a href="aiapp.html?id=${encodeURIComponent(pr.currentProjectId || '')}" target="_blank" rel="noopener">${E(t('viewApp'))} ↗</a>`
        : needPhotos ? `<span class="soft">${E(t(isText() ? 'xNeedSent' : 'needPhotos'))}</span>`
        : s.acc != null ? `<span>${E(t('accuracy', { p: s.acc }))}</span>`
        : s.mae != null ? `<span>${E(t('tMaeBoard', { v: s.mae }))}</span>`
        : s.model ? `<span>${E(t('modelReady'))}</span>` : ''}</div>
    </div>`;
  }).join('')}</div>`;
}

// ── 그린 뒤: 사진 칸 연결 ──
function afterRender() {
  document.querySelectorAll('[data-dropzone]').forEach(el => {
    const [kind, id] = el.dataset.dropzone.split(':');
    bindDropZone(el, (files, urls) => onPhotos(kind, id, files, urls));
  });
}

