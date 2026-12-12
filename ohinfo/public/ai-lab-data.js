// AI 실험실(학생) — 사진·동기화·구독. ailab.js 를 나눈 것(2026-12-12): 동작은 그대로. 전체 설명은 ailab.js 머리말.
import { db, auth } from './firebase-config.js';
import { doc, setDoc, updateDoc, onSnapshot, collection, query, where, deleteDoc, serverTimestamp, runTransaction } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import * as C from './ai-core.js?v=202611290001';
import { prepareImage, prepareCover, fetchFirstImage } from './ai-image.js?v=202611290001';
import { trashFile, devPhotoPut, devPhotoGet, devPhotoDel } from './ai-drive.js?v=202611290001';
import { loadModel, predict, imageFromBlob, loadDriveModel } from './ai-model.js?v=202611290001';
import { probsByLabel } from './ai-render.js?v=202611290001';
import { $, DEV, S, TBon, debounce, isTable, members, pref, safeUpdate, t, toast, unsub, uploader } from './ai-lab-state.js?v=202612120001';
import { phasePct, schedule, screen } from './ai-lab-views.js?v=202612120001';

// ── 학습 진행 상황 ──
// 이 PC 화면은 매번, 모둠원 화면(Firestore)은 10%마다만 알린다(쓰기를 줄이려고).
let _lastPushed = -1;
export function setPhase(phase, i, n, force = false) {
  S.training = { phase, i, n };
  schedule();
  const pct = phasePct(S.training);
  if (force || pct - _lastPushed >= 10 || pct < _lastPushed) {
    _lastPushed = pct;
    updateDoc(pref(), { training: { state: 'running', by: S.me, phase, pct, at: serverTimestamp() } }).catch(() => {});
  }
}

// 평가·연습에 쓸 지금 모델: 실험실에서 학습한 N번 모델(드라이브), 예전 방식이면 티처블머신 링크.
export function currentModel() {
  const p = S.project;
  if (p.modelVersion) return loadDriveModel(() => auth.currentUser.getIdToken(), S.pid, p.modelVersion);
  return loadModel(p.modelUrl, { fresh: true });
}

// ── 사진 넣기 ──
export async function onPhotos(kind, labelId, files, urls, { captured = false } = {}) {
  if (kind === 'try') return tryPhoto(files, urls);
  if (kind === 'cover') return setCover(files, urls);
  // 파일은 한 장씩, 끌어온 주소들은 "사진 한 장의 후보들"이라 그중 처음 되는 것 하나만.
  const srcs = files.length ? files : (urls.length ? [urls] : []);
  let added = 0;
  for (const src of srcs) {
    try {
      const prep = Array.isArray(src)
        ? await fetchFirstImage(src, b => prepareImage(b, kind))
        : await prepareImage(src, kind);
      const fps = [...S.images.map(i => i.fp), ...uploader.items.map(i => i.fp)].filter(Boolean);
      // 그리기·카메라로 직접 만든 사진은 하나하나 일부러 만든 것이라 '같은 사진' 검사를 하지 않는다
      // (연속 찍기는 비슷한 장면이 많아 검사하면 거의 다 걸러진다)
      if (!captured && C.isDuplicate(prep.fp, fps)) { toast(t('dupPhoto'), 'warn'); continue; }
      await uploader.add({ id: C.newId('im'), pid: S.pid, labelId, kind, owner: S.me, ...prep });
      added++;
      if (prep.small) toast(t('smallPhoto'), 'warn');
    } catch (e) {
      const m = e && e.message;
      toast(t(m === 'tooSmall' ? 'tooSmall' : m === 'fetchFail' ? 'fetchFail' : 'notImage'), 'warn');
    }
  }
  return added;
}

export async function setCover(files, urls) {
  if (S.busy.cover) return;
  S.busy.cover = true; schedule();
  try {
    const url = files.length ? await prepareCover(files[0]) : (urls.length ? await fetchFirstImage(urls, prepareCover) : '');
    if (url) await safeUpdate(pref(), { 'app.cover': url });
  } catch (e) {
    const m = e && e.message;
    toast(t(m === 'tooSmall' ? 'tooSmall' : m === 'fetchFail' ? 'fetchFail' : 'notImage'), 'warn');
  }
  S.busy.cover = false; schedule();
}

async function tryPhoto(files, urls) {
  try {
    const blob = files[0] || (urls.length ? await fetchFirstImage(urls) : null);
    if (!blob) return;
    const photo = URL.createObjectURL(blob);
    S.tryOne = { busy: true, photo }; schedule();
    const loaded = await currentModel();
    const img = await imageFromBlob(blob);
    const preds = await predict(loaded, img);
    S.tryOne = { photo, probs: probsByLabel(preds, S.project.mapping || {}) };
  } catch (e) {
    S.tryOne = { error: true };
  }
  schedule();
}

export async function deletePhoto(id, pending) {
  if (pending) return uploader.remove(id);
  if (!confirm(t('deleteConfirm'))) return;
  const im = S.images.find(i => i.id === id);
  if (!im) return;
  if (im.driveId) trashFile(() => auth.currentUser.getIdToken(), S.pid, im.driveId).catch(() => { /* 드라이브에 남아도 기록이 없으면 내려받기에 안 들어간다 */ });
  try { await deleteDoc(doc(db, 'ai_projects', S.pid, 'images', id)); }
  catch (e) { toast(t('error'), 'err'); return; }
  if (im.local) { devPhotoDel(id); delete S.dev[id]; }
}

// ── 카메라 사진(이 기기에만) ──
// 그림은 이 기기의 브라우저에만 저장하고, Firestore에는 그림 없는 기록만 쓴다(장수·단계 계산은 그대로 된다).
export async function addDevicePhoto(kind, labelId, blob) {
  let prep;
  try { prep = await prepareImage(blob, kind); }
  catch (e) { return toast(t(e && e.message === 'tooSmall' ? 'tooSmall' : 'notImage'), 'warn'); }
  const id = C.newId('im');
  await devPhotoPut(id, { blob: prep.blob, thumb: prep.thumb, evalImg: prep.evalImg });
  S.dev[id] = { thumb: prep.thumb, evalImg: prep.evalImg || '' };
  try {
    await setDoc(doc(db, 'ai_projects', S.pid, 'images', id), {
      labelId, kind, owner: S.me, thumb: '', fp: prep.fp || '', driveId: '', local: true, dev: DEV,
      w: prep.w || 0, h: prep.h || 0, small: !!prep.small, createdAt: serverTimestamp(),
    });
  } catch (e) {
    console.error(e); devPhotoDel(id); delete S.dev[id]; toast(t('error'), 'err');
  }
}

// 이 기기에서 찍은 사진의 미리보기를 불러온다(다른 기기에서 찍은 건 📱 표시만).
async function loadDevPhotos() {
  const need = S.images.filter(i => i.local && i.dev === DEV && !(i.id in S.dev));
  if (!need.length) return;
  for (const im of need) S.dev[im.id] = { thumb: '', evalImg: '' };
  for (const im of need) {
    const v = await devPhotoGet(im.id);
    if (v) S.dev[im.id] = { thumb: v.thumb, evalImg: v.evalImg };
  }
  schedule();
}

// ── 동기화: 장수·열린 단계·현황판 요약 ──
export function sync() {
  const p = S.project;
  if (!p || !S.imagesReady) return;
  debounce('sync', async () => {
    const p = S.project;
    if (!p) return;
    if (isTable() && !TBon()) return;   // 표 데이터 화면을 불러온 뒤에 센다
    const counts = C.countImages(S.images);
    const upd = {};
    if (C.stableJson(counts) !== C.stableJson(p.counts || { train: {}, test: {} })) upd.counts = counts;
    const merged = { ...p, counts };
    const nu = TBon() ? TBon().unlock(merged) : C.nextUnlock(merged, S.asg);
    if (nu > (p.step || 1)) upd.step = nu;
    if (Object.keys(upd).length) await safeUpdate(pref(), upd);
    const sp = { ...merged, step: Math.max(nu, p.step || 1) };
    const summary = TBon() ? TBon().summary(sp) : C.buildSummary(sp, S.asg);
    if (S.pair && !C.sameSummary(S.pair.summary, summary)) {
      try { await updateDoc(doc(db, 'ai_pairs', S.pair.id), { summary }); } catch (e) { console.warn('summary', e.code); }
    }
  }, 500);
}

// ── 구독 ──
export function stop(k) { if (unsub[k]) { unsub[k](); unsub[k] = null; } }

function watchProject(pid) {
  if (S.pid === pid) return;
  ['project', 'images', 'app', 'fb'].forEach(stop);
  S.pid = pid; S.project = null; S.images = []; S.imagesReady = false; S.labels = null; S.training = null;
  S.evalRun = null; S.tryOne = null; S.drafts = {}; S.viewStep = 0; S.appDoc = null;
  unsub.project = onSnapshot(pref(), snap => {
    if (!snap.exists()) return;
    S.project = { id: snap.id, ...snap.data({ serverTimestamps: 'estimate' }) };
    const ae = document.activeElement;
    const typingLabel = ae && ae.dataset && ae.dataset.field === 'lname';
    if (!S.labelsDirty && !typingLabel) S.labels = (S.project.labels || []).map(l => ({ ...l }));
    if (!S.viewStep) {
      const saved = Number(sessionStorage.getItem('ailab_view_' + pid));
      S.viewStep = saved && saved <= (S.project.step || 1) ? saved : (S.project.step || 1);
      S.bannerFor = S.project.step || 1;
    }
    sync(); schedule();
  }, e => { console.error(e); screen(t('error'), e.code || ''); });
  unsub.images = onSnapshot(collection(db, 'ai_projects', pid, 'images'), snap => {
    S.images = snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
    S.imagesReady = true;
    loadDevPhotos();
    sync(); schedule();
  });
  unsub.app = onSnapshot(doc(db, 'ai_apps', pid), snap => { S.appDoc = snap.exists() ? snap.data() : null; schedule(); }, () => {});
  // 친구 피드백(친구가 우리 웹앱 결과에 남긴 것) — 표 데이터 앱은 받지 않는다
  S.fb = [];
  if (!isTable()) unsub.fb = onSnapshot(collection(db, 'ai_apps', pid, 'feedback'), snap => { S.fb = snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })); schedule(); }, () => { S.fb = []; });
  uploader.open(pid);
}

export async function ensureProject(round) {
  const pair = S.pair;
  const pid = `${pair.id}_${round}`;
  await runTransaction(db, async tx => {
    const ref = doc(db, 'ai_projects', pid);
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      tx.set(ref, {
        asId: S.asg.id, pairId: pair.id, round, memberEmails: pair.memberEmails,
        schoolName: S.asg.schoolName || '', grade: S.asg.grade || '', class: S.asg.class || '',
        // 빈 레이블 칸 2개를 만들고 모둠원을 번갈아 나눠 맡겨 둔다(대표가 바로 이름만 쓰면 되게).
        step: 1, defined: false, topic: '', counts: { train: {}, test: {} },
        labels: isTable() ? [] : [0, 1].map(i => ({ id: C.newId('l'), name: '', owners: pair.members.filter((_, k) => k % 2 === i || pair.members.length === 1), tr: {} })),
        appLabels: {}, app: { title: '', theme: 'minimal' }, published: false,
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
    }
    tx.update(doc(db, 'ai_pairs', pair.id), { round, currentProjectId: pid });
  });
}

function watchPair() {
  stop('pair');
  const q = query(collection(db, 'ai_pairs'), where('asId', '==', S.asg.id), where('members', 'array-contains', S.me));
  unsub.pair = onSnapshot(q, async snap => {
    const d = snap.docs[0];
    S.pair = d ? { id: d.id, ...d.data() } : null;
    if (!S.pair) { ['project', 'images', 'app', 'fb'].forEach(stop); S.pid = ''; S.project = null; return schedule(); }
    if (!S.pair.currentProjectId) {
      try { await ensureProject(S.pair.round ? S.pair.round : 1); }
      catch (e) { console.error(e); screen(t('error'), e.code || e.message); }
      return;
    }
    watchProject(S.pair.currentProjectId);
    schedule();
  }, e => { console.error(e); screen(t('error'), e.code || ''); });
}

export function watchBoard(on) {
  stop('board');
  if (!on) return;
  unsub.board = onSnapshot(query(collection(db, 'ai_pairs'), where('asId', '==', S.asg.id)), snap => {
    S.board = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    schedule();
  });
}

export function chooseAsg(a) {
  S.asg = a;
  sessionStorage.setItem('ailab_as', a.id);
  stop('asg');
  unsub.asg = onSnapshot(doc(db, 'ai_assignments', a.id), snap => {
    if (snap.exists()) { S.asg = { id: snap.id, ...snap.data() }; schedule(); }
  });
  watchPair();
}

