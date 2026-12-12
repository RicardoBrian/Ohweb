// AI 실험실(학생) — 단추·입력 동작. ailab.js 를 나눈 것(2026-12-12): 동작은 그대로. 전체 설명은 ailab.js 머리말.
import { db, auth } from './firebase-config.js';
import { doc, setDoc, updateDoc, collection, serverTimestamp, deleteField, addDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import * as C from './ai-core.js?v=202611290001';
import { makeT, setLang } from './ai-i18n.js?v=202612120001';
import { driveConfigured, fetchTrainPhotos, refetchTrainPhoto, saveModelToDrive, devPhotoGet } from './ai-drive.js?v=202611290001';
import { predict, imageFromSrc, trainModel, rememberModel } from './ai-model.js?v=202611290001';
import { probsByLabel, ACCENTS, FONTS } from './ai-render.js?v=202611290001';
import { $, E, S, TBon, TXon, appUrl, camLocal, debounce, imgs, isLeader, isTable, isText, labelsOf, lockedTopic, maxLabels, members, ms, outMode, pref, safeUpdate, t, timers, toast, uploader } from './ai-lab-state.js?v=202612120001';
import { appData, appSig, fbReady, labelById, nudge, schedule, screen, updatePreview } from './ai-lab-views.js?v=202612120001';
import { addDevicePhoto, chooseAsg, currentModel, deletePhoto, ensureProject, onPhotos, setCover, setPhase, stop, watchBoard } from './ai-lab-data.js?v=202612120001';

// ── 동작 ──
export const actions = {
  tab(v) { S.tab = v; watchBoard(v === 'board'); schedule(); },
  step(v) {
    const n = Number(v);
    if (n > (S.project.step || 1)) return;
    S.viewStep = n; S.bannerFor = Math.max(S.bannerFor, S.project.step || 1);
    sessionStorage.setItem('ailab_view_' + S.pid, String(n));
    S.tryOne = null;
    schedule(); window.scrollTo({ top: 0, behavior: 'smooth' });
  },
  'banner-x'() { S.bannerFor = S.project.step || 1; schedule(); },
  s3tab(v) { S.s3tab = v; schedule(); },
  'goto-test'() { S.s3tab = 'test'; actions.step(3); },
  ladd() {
    const ls = S.labels || [];
    if (ls.length >= maxLabels()) return;
    // 맡은 레이블이 가장 적은 모둠원에게 준다.
    const load = m => ls.filter(l => C.ownersOf(l).includes(m)).length;
    const owner = [...members()].sort((a, b) => load(a) - load(b))[0] || S.me;
    S.labels = [...ls, { id: C.newId('l'), name: '', owners: [owner], tr: {} }];
    saveLabels();
  },
  // 모으는 사람 켜고 끄기(대표). ①은 고치는 중인 목록에, ②는 바로 저장.
  otoggle(_, el) {
    if (!isLeader()) return;
    const flip = l => {
      if (l.id !== el.dataset.id) return l;
      const set = new Set(C.ownersOf(l));
      if (set.has(el.dataset.m)) set.delete(el.dataset.m); else set.add(el.dataset.m);
      const { owner, ...rest } = l;
      return { ...rest, owners: members().filter(m => set.has(m)) };
    };
    if (el.dataset.scope === 's1') { S.labels = (S.labels || []).map(flip); saveLabels(); }
    else {
      const labels = labelsOf().map(flip).map(l => { const { owner, ...rest } = l; return { ...rest, owners: C.ownersOf(l) }; });
      if (labels.some(l => !C.ownersOf(l).length)) return toast(t('e_noOwner'), 'warn');
      safeUpdate(pref(), { labels });
    }
  },
  lremove(_, el) {
    S.labels = (S.labels || []).filter(l => l.id !== el.dataset.id);
    saveLabels();
  },
  async s1confirm() {
    const topic = lockedTopic() || (S.drafts.topic != null ? S.drafts.topic : S.project.topic || '').trim();
    const labels = (S.labels || []).map(l => ({ ...l, name: String(l.name || '').trim() }));
    const errs = [];
    if (!topic) errs.push('noTopic');
    errs.push(...C.validateLabels(labels, members(), maxLabels()));
    if (errs.length) { $('s1err').textContent = errs.map(e => t('e_' + e, { n: maxLabels() })).join(' '); return; }
    // 입력하며 걸어 둔 레이블 자동 저장이 번역 결과를 덮어쓰지 않게 먼저 멈춘다.
    clearTimeout(timers['labels-save']); clearTimeout(timers['labels']);
    S.labelsDirty = true;
    S.busy.s1 = true; schedule();
    const src = S.lang;
    const todo = labels.filter(l => l.trOf !== l.name);
    let topicTr = S.project.topicTr || {};
    if (todo.length || S.project.topic !== topic) {
      const texts = [...todo.map(l => C.withContext(l.name, topic)), topic];
      for (const lang of C.LANGS) {
        try {
          const r = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts, targetLang: lang, sourceLang: 'auto' }) });
          const data = await r.json();
          if (data.error || !Array.isArray(data.translations)) throw new Error(data.error || 'translate');
          todo.forEach((l, i) => { l.tr = { ...(l.tr || {}), [lang]: C.stripContext(data.translations[i].text) }; });
          topicTr = { ...topicTr, [lang]: data.translations[texts.length - 1].text };
        } catch (e) { console.warn('번역 실패(원문으로 진행):', lang, e.message); }
      }
      todo.forEach(l => { l.tr = { ...(l.tr || {}), [src]: l.name }; l.trOf = l.name; });
    }
    const ok = await safeUpdate(pref(), {
      topic, topicTr, labels, defined: true, srcLang: S.project.srcLang || src,
      step: Math.max(S.project.step || 1, 2), updatedAt: serverTimestamp(),
    });
    S.busy.s1 = false; S.labelsDirty = false; delete S.drafts.topic;
    if (ok) S.labels = labels.map(l => ({ ...l }));
    if (ok) actions.step(2); else schedule();
  },
  pick(_, el) {
    const [kind, id] = el.dataset.zone.split(':');
    const inp = $('filePick');
    inp.dataset.zone = `${kind}:${id}`;
    inp.multiple = kind !== 'try' && kind !== 'cover';
    inp.click();
  },
  // ✍️ 그리기 · 📸 카메라: 필요할 때만 불러온다.
  async cap(mode, el) {
    const [kind, labelId] = el.dataset.zone.split(':');
    const M = await import('./ai-capture.js?v=202611290001');
    if (kind === 'cover') return M.openDraw({ t, title: t('coverTitle'), single: true, onAdd: blob => setCover([blob], []) });
    const lab = labelById(labelId);
    const local = mode === 'camera' && camLocal() && kind !== 'try';
    const onAdd = blob => (kind === 'try' ? onPhotos('try', labelId, [blob], []) : local ? addDevicePhoto(kind, labelId, blob) : onPhotos(kind, labelId, [blob], [], { captured: true }));
    const opts = { t, title: kind === 'try' ? t('tryOne') : `${lab ? lab.name : ''}${kind === 'test' ? ' · ' + t('tabTest') : ''}`, onAdd, single: kind === 'try', note: local ? t('capLocalNote') : '' };
    (mode === 'draw' ? M.openDraw : M.openCamera)(opts);
  },
  'photo-del'(_, el) { deletePhoto(el.dataset.id, el.dataset.pending === '1'); },
  'cover-del'() { safeUpdate(pref(), { 'app.cover': '' }); },
  // ③ 학습(대표만): 드라이브의 학습 사진 → 이 PC에서 학습 → 드라이브에 N번 모델로 저장.
  async train() {
    if (!isLeader() || (S.training && !S.training.done && !S.training.error)) return;
    const labels = labelsOf();
    const v = (S.project.modelVersion || 0) + 1;
    const list = imgs('train').filter(i => i.driveId && labels.some(l => l.id === i.labelId));
    // 카메라 사진(이 기기에만)은 드라이브가 아니라 이 기기에서 꺼낸다.
    const devList = imgs('train').filter(i => i.local && !i.driveId && labels.some(l => l.id === i.labelId));
    if (!list.length && !devList.length) return;
    // 사진이 지난 학습 때와 똑같으면 다시 학습해도 같은 모델이 나온다 — 학습하지 않고 알려 준다.
    if (C.sameTrainingData(S.project, S.images, labels)) {
      S.training = { error: 'noChange' };
      toast(t('noChange', { n: S.project.modelVersion }), 'warn');
      return schedule();
    }
    const getToken = () => auth.currentUser.getIdToken();
    setPhase('photos', 0, list.length + devList.length, true);
    try {
      const blobs = list.length ? await fetchTrainPhotos(getToken, S.pid, list.map(i => i.driveId), (i, n) => setPhase('photos', i, n + devList.length)) : new Map();
      const got = list.filter(i => blobs.has(i.driveId));
      const devSamples = [];
      for (const i of devList) {
        const v = await devPhotoGet(i.id);
        if (v && v.blob) devSamples.push({ id: i.id, labelId: i.labelId, blob: v.blob, local: true });
      }
      if (devSamples.length < devList.length) toast(t('devMissing', { n: devList.length - devSamples.length }), 'warn');
      const res = await trainModel({
        labelIds: labels.map(l => l.id),
        samples: [...got.map(i => ({ id: i.id, driveId: i.driveId, labelId: i.labelId, blob: blobs.get(i.driveId) })), ...devSamples],
        onPhase: (ph, i, n) => setPhase(ph, i, n),
        retry: s => (s.local ? Promise.resolve(null) : refetchTrainPhoto(getToken, S.pid, s.driveId)),
      });
      const skipped = new Set(res.skipped || []);
      const devUsed = new Set(devSamples.map(x => x.id));
      const used = [...got, ...devList.filter(i => devUsed.has(i.id))].filter(i => !skipped.has(i.id));
      if (skipped.size) toast(t('skippedPhotos', { n: skipped.size }), 'warn');
      setPhase('save', 0, 1, true);
      await saveModelToDrive(getToken, S.pid, v, res.files);
      rememberModel(S.pid, v, res.loaded);
      const counts = {};
      used.forEach(i => { counts[i.labelId] = (counts[i.labelId] || 0) + 1; });
      await updateDoc(pref(), {
        modelVersion: v, mapping: C.identityMapping(labels), mappingOk: true,
        trainedIds: used.map(i => i.id), modelAt: serverTimestamp(),
        [`models.v${v}`]: { v, at: serverTimestamp(), photos: used.length, counts, valAcc: res.valAcc != null ? Math.round(res.valAcc * 100) : null },
        training: { state: 'done', by: S.me, at: serverTimestamp() },
      });
      S.training = { done: true, v };
      toast(t('trainDone', { n: v }), 'ok');
    } catch (e) {
      console.error(e);
      S.training = { error: e.code === 'baseFail' || e.code === 'photoFail' ? e.code : 'trainFail' };
      updateDoc(pref(), { training: { state: 'error', by: S.me, at: serverTimestamp() } }).catch(() => {});
    }
    schedule();
  },
  async evalrun() {
    const tests = imgs('test');
    if (!tests.length || S.evalRun) return;
    S.evalRun = { i: 0, n: tests.length }; schedule();
    try {
      const loaded = await currentModel();
      const mapping = S.project.mapping || {};
      const results = [];
      let missing = 0;
      for (const im of tests) {
        // 카메라 사진(이 기기에만)은 그 사진을 찍은 기기에서만 평가할 수 있다.
        const src = im.local ? (S.dev[im.id] && S.dev[im.id].evalImg) : im.evalImg;
        if (!src) { missing++; S.evalRun.i++; continue; }
        const img = await imageFromSrc(src);
        const probs = probsByLabel(await predict(loaded, img), mapping);
        let best = '', bp = -1;
        for (const l of labelsOf()) { const p = probs[l.id] || 0; if (p > bp) { bp = p; best = l.id; } }
        results.push({ imgId: im.id, labelId: im.labelId, got: best, p: Math.round(bp * 100), ok: best === im.labelId });
        S.evalRun.i++; schedule();
      }
      if (missing) toast(t('devMissing', { n: missing }), 'warn');
      if (!results.length) throw new Error('noTests');
      const sc = C.scoreResults(results);
      const rounds = C.evalRounds(S.project);
      const n = rounds.length ? rounds[rounds.length - 1].n + 1 : 1;
      await safeUpdate(pref(), {
        [`evals.r${n}`]: {
          n, at: serverTimestamp(), total: sc.total, correct: sc.correct, pct: sc.pct, per: sc.per,
          wrong: results.filter(r => !r.ok).map(({ imgId, labelId, got, p }) => ({ imgId, labelId, got, p })),
          modelVersion: S.project.modelVersion || 0, stars: {}, cause: [], causeText: '', fix: '',
        },
      });
      S.evalRun = null; S.drafts.star = null; delete S.drafts.reason; delete S.drafts.causeText; delete S.drafts.fix;
    } catch (e) {
      console.error(e);
      S.evalRun = { error: true, i: 0, n: 0 };
      setTimeout(() => { S.evalRun = null; schedule(); }, 4000);
    }
    schedule();
  },
  star(v) { S.drafts.star = Number(v); schedule(); },
  async starsave() {
    const cur = C.currentEval(S.project);
    if (!cur) return;
    const mine = (cur.stars || {})[S.me] || {};
    const s = S.drafts.star || mine.s || 0;
    const reason = (S.drafts.reason != null ? S.drafts.reason : mine.reason || '').trim();
    if (!s) return toast(t('needStar'), 'warn');
    if (!reason) return toast(t('needReason'), 'warn');
    const ok = await safeUpdate(pref(), { [`evals.${cur.key}.stars.${S.me}`]: { s, reason, at: serverTimestamp() } });
    if (ok) { toast(t('saved'), 'ok'); S.drafts.star = null; delete S.drafts.reason; }
    schedule();
  },
  async cause(v, el) {
    const cur = C.currentEval(S.project);
    if (!cur) return;
    const set = new Set(cur.cause || []);
    if (el.checked) set.add(v); else set.delete(v);
    await safeUpdate(pref(), { [`evals.${cur.key}.cause`]: [...set] });
  },
  async theme(v) { await safeUpdate(pref(), { 'app.theme': v }); },
  async accent(v) { await safeUpdate(pref(), { 'app.accent': ACCENTS.includes(v) ? v : '' }); },
  async font(v) { await safeUpdate(pref(), { 'app.font': FONTS.includes(v) ? v : '' }); },
  async emoji(v, el) { await safeUpdate(pref(), { [`appLabels.${el.dataset.id}.emoji`]: v }); },
  async phrase(v, el) { await safeUpdate(pref(), { [`appLabels.${el.dataset.id}.phrase`]: Number(v) }); },
  'preview-label'(v) { S.previewLabel = Number(v); schedule(); },
  async publish() {
    const a = appData();
    const err = $('s5err');
    if (!a.title.trim()) { err.textContent = t('e_title'); $('f-title') && $('f-title').focus(); return; }
    if (isTable() && !a.table) { err.textContent = t('tNoPick'); return; }
    if (isText() && !a.text) { err.textContent = t('noModelYet'); return; }
    // 대문(사진 + 설명)은 꼭 넣는다 — 어떤 앱인지 한눈에 보이게(블록 코딩만 하는 수업은 웹앱을 꾸미지 않는다)
    const webApp = outMode() !== 'code';
    if (webApp && !a.cover) { err.textContent = t('e_cover'); return; }
    if (webApp && !a.desc.trim()) { err.textContent = t('e_desc'); $('f-desc') && $('f-desc').focus(); return; }
    if (webApp) for (const l of a.labels) {
      if (l.phrase === C.CUSTOM_PHRASE) {
        const v = C.validateCustomPhrase(S.drafts['custom-' + l.id] != null ? S.drafts['custom-' + l.id] : l.custom);
        if (v) { err.textContent = `${l.name}: ${t('c_' + v)}`; return; }
      }
    }
    err.textContent = '';
    S.busy.pub = true; schedule();
    try {
      // 남아 있는 입력을 먼저 저장
      await flushDrafts();
      const fresh = appData();
      const upd = {};
      // 직접 쓴 문구: "레이블 + 뒷말" 문장 전체를 다른 언어로 번역해 둔다.
      for (const l of fresh.labels) {
        if (l.phrase !== C.CUSTOM_PHRASE || !l.custom) continue;
        const sentence = `${l.name}${l.custom}`;
        const al = (S.project.appLabels || {})[l.id] || {};
        if (al.customTrOf === sentence) continue;
        const tr = {};
        for (const lang of C.LANGS) {
          if (lang === (l.customLang || S.lang)) continue;
          try {
            const r = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: [sentence], targetLang: lang, sourceLang: 'auto' }) });
            const d = await r.json();
            if (d.translations && d.translations[0] && d.translations[0].text) tr[lang] = d.translations[0].text;
          } catch { /* 번역이 안 되면 원문을 보여 준다 */ }
        }
        upd[`appLabels.${l.id}.customTr`] = tr;
        upd[`appLabels.${l.id}.customTrOf`] = sentence;
        l.customTr = tr;
      }
      // 앱 설명도 다른 언어로 번역해 둔다(바뀌었을 때만).
      const desc = fresh.desc.trim().slice(0, C.DESC_MAX);
      let descTr = (S.project.app && S.project.app.descTr) || {};
      if (desc && (S.project.app || {}).descTrOf !== desc) {
        descTr = {};
        for (const lang of C.LANGS) {
          if (lang === fresh.descLang) continue;
          try {
            const r = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: [desc], targetLang: lang, sourceLang: 'auto' }) });
            const d = await r.json();
            if (d.translations && d.translations[0] && d.translations[0].text) descTr[lang] = d.translations[0].text;
          } catch { /* 번역이 안 되면 원문을 보여 준다 */ }
        }
        upd['app.descTr'] = descTr;
        upd['app.descTrOf'] = desc;
      }
      const pub = {
        title: fresh.title.trim().slice(0, C.TITLE_MAX), theme: fresh.theme, accent: fresh.accent, font: fresh.font, srcLang: fresh.srcLang,
        cover: fresh.cover || '', desc, descLang: fresh.descLang, descTr, inputs: fresh.inputs,
        labels: fresh.labels.map(({ id, name, tr, emoji, phrase, custom, customLang, customTr }) => ({ id, name, tr, emoji, phrase, custom, customLang, customTr })),
        modelVersion: fresh.modelVersion, modelUrl: fresh.modelUrl, mapping: fresh.mapping, published: true, updatedAt: serverTimestamp(),
        // 카메라 사진 피드백: 선생님이 배정에서 "카메라 사진도 드라이브에 저장하기"를 켰을 때만
        camFeedback: !!(S.asg && S.asg.cameraUpload),
        ...(fresh.table ? { table: (({ key, ...rest }) => rest)(fresh.table) } : {}),
        ...(fresh.text ? { text: fresh.text } : {}),
      };
      await setDoc(doc(db, 'ai_apps', S.pid), pub, { merge: true });
      // 서버(/api/ai-model)가 모델을 미리 받아 두게 한 번 불러 둔다 — 첫 방문자가 기다리지 않게.
      if (pub.modelVersion && !pub.text) fetch(`/api/ai-model?pid=${encodeURIComponent(S.pid)}&v=${pub.modelVersion}`).then(r => r.arrayBuffer()).catch(() => {});
      await updateDoc(pref(), { ...upd, published: true, pubSig: appSig(fresh), 'app.publishedAt': serverTimestamp() });
      toast(t('published'), 'ok');
    } catch (e) {
      console.error(e); toast(t('error') + ': ' + (e.code || e.message), 'err');
    }
    S.busy.pub = false; schedule();
  },
  async copy() {
    try { await navigator.clipboard.writeText(appUrl()); toast(t('copied'), 'ok'); }
    catch { const el = $('f-url'); el.select(); document.execCommand('copy'); toast(t('copied'), 'ok'); }
  },
  async post() {
    const b = S.asg.board;
    if (!b || !b.name || S.project.postId) return;
    S.busy.post = true; schedule();
    try {
      const url = appUrl();
      const a = appData();
      const sx = { ko: 'Ko', zh: 'Zh', ru: 'Ru', en: 'En' };
      const texts = {};
      for (const lang of C.LANGS) {
        const tl = makeT(lang);
        texts['sub' + sx[lang]] = `[${C.nv(S.asg.grade)}-${C.nv(S.asg.class)}] ` + tl('postTitle', { title: a.title });
        texts['msg' + sx[lang]] = tl('postBody', { url, labels: a.labels.map(l => `${l.emoji || ''}${C.labelName(l, lang)}`).join(', ') });
      }
      const ref = await addDoc(collection(db, 'posts'), {
        classTitle: b.name, boardKey: C.classBoardKey(b), grade: b.grade || '', group: b.group || '',
        num: String(S.session.number || ''), name: S.session.name || '', studentId: S.me, srcLang: S.lang,
        ...texts, imgs: [], column: '', likes: 0, pinned: false, deleted: false,
        // 선생님이 배정에서 "반별로 나누기"를 고르면 ohdlet에서 같은 반 학생에게만 보인다.
        ...((S.asg.boardScope || 'class') === 'class' ? { aiScope: 'class', aiGrade: C.nv(S.asg.grade), aiClass: C.nv(S.asg.class) } : {}),
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      await updateDoc(pref(), { postId: ref.id });
      toast(t('posted'), 'ok');
    } catch (e) { console.error(e); toast(t('error') + ': ' + (e.code || e.message), 'err'); }
    S.busy.post = false; schedule();
  },
  // 새 피드백을 한 번에 데이터로: 4개 중 1개는 테스트 데이터로(평가 점수가 부풀지 않게), 나머지는 학습 데이터로
  async fbuseall() {
    if (S.busy.fbAll) return;
    const list = fbReady();
    if (!list.length) return;
    S.busy.fbAll = true; S.fbAdded = null; schedule();
    let a = 0, b = 0;
    try {
      for (const [i, f] of list.entries()) {
        const v = i % 4 === 3 ? 'test' : 'train';
        let n = 0;
        try {
          if (f.text && TXon()) n = await TXon().addTexts(v, f.want, f.text);
          else if (f.img) n = await onPhotos(v, f.want, [await (await fetch(f.img)).blob()], []);
        } catch (e) { console.warn('[fb]', e); }
        if (!n) continue;
        await safeUpdate(doc(db, 'ai_apps', S.pid, 'feedback', f.id), { status: v, statusBy: S.me });
        if (v === 'test') b++; else a++;
      }
      S.fbAdded = { a, b };
      toast(t('fbAdded', { a, b }), 'ok');
    } finally { S.busy.fbAll = false; schedule(); }
  },
  async fbuse(v, el) {
    const f = (S.fb || []).find(x => x.id === el.dataset.id);
    if (!f || f.status !== 'new' || S.busy['fb' + f.id]) return;
    S.busy['fb' + f.id] = true;
    try {
      if (v === 'train' || v === 'test') {
        let n = 0;
        if (f.text && TXon()) n = await TXon().addTexts(v, f.want, f.text);
        else if (f.img) n = await onPhotos(v, f.want, [await (await fetch(f.img)).blob()], []);
        if (!n) return;
      }
      await safeUpdate(doc(db, 'ai_apps', S.pid, 'feedback', f.id), { status: v, statusBy: S.me });
      toast(t('fbDone_' + v), 'ok');
    } finally { delete S.busy['fb' + f.id]; }
  },
  async newmodel() {
    if (!confirm(t('newModelConfirm'))) return;
    try { await ensureProject((S.pair.round || S.project.round || 1) + 1); }
    catch (e) { toast(t('error') + ': ' + (e.code || e.message), 'err'); }
  },
};

// ① 레이블 저장(대표만). 입력할 때마다가 아니라 잠깐 멈췄을 때 저장한다.
function saveLabels(redraw = true) {
  S.labelsDirty = true;
  if (redraw) schedule();
  debounce('labels', async () => {
    const labels = (S.labels || []).map(l => ({ id: l.id, name: String(l.name || '').slice(0, C.LABEL_NAME_MAX), owners: C.ownersOf(l), tr: l.tr || {}, ...(l.trOf ? { trOf: l.trOf } : {}) }));
    await safeUpdate(pref(), { labels, updatedAt: serverTimestamp() });
    S.labelsDirty = false;
  }, 500);
}

// 입력 칸: 글자는 drafts에 두고, 함께 보는 칸은 잠깐 멈추면 저장한다.
async function saveField(field, el) {
  const v = el.value;
  const cur = C.currentEval(S.project);
  switch (field) {
    case 'topic': return safeUpdate(pref(), { topic: v.slice(0, 40), updatedAt: serverTimestamp() });
    case 'title': return safeUpdate(pref(), { 'app.title': v.slice(0, C.TITLE_MAX) });
    case 'desc': return safeUpdate(pref(), { 'app.desc': v.slice(0, C.DESC_MAX), 'app.descLang': S.lang });
    case 'causeText': case 'fix':
      if (cur) return safeUpdate(pref(), { [`evals.${cur.key}.${field}`]: v.slice(0, 300) });
      return;
    case 'custom': {
      const id = el.dataset.id;
      if (C.validateCustomPhrase(v)) return;  // 잘못된 글은 저장하지 않는다(화면에 이유가 보인다)
      return safeUpdate(pref(), { [`appLabels.${id}.custom`]: v, [`appLabels.${id}.customLang`]: S.lang });
    }
  }
}
const SAVED_FIELDS = new Set(['topic', 'title', 'desc', 'causeText', 'fix', 'custom']);
async function flushDrafts() {
  for (const key of Object.keys(timers)) {
    if (!key.startsWith('field:')) continue;
    clearTimeout(timers[key]);
    const el = $(key.slice(6));
    if (el) await saveField(el.dataset.field, el);
  }
}

function draftKey(el) {
  const f = el.dataset.field;
  return f === 'custom' ? 'custom-' + el.dataset.id : f;
}

export function bindEvents() {
  const main = $('main');
  main.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || !main.contains(el)) return;
    const act = el.dataset.act;
    if (el.type === 'checkbox' || el.type === 'radio') return; // change에서 처리
    if (el.tagName === 'SELECT') return; // change에서 처리
    const fn = actions[act] || (TBon() && TBon().actions[act]) || (TXon() && TXon().actions[act]);
    if (fn) { e.preventDefault(); fn(el.dataset.v, el); }
  });
  main.addEventListener('change', e => {
    const el = e.target;
    const fn = el.dataset.act && (actions[el.dataset.act] || (TBon() && TBon().actions[el.dataset.act]));
    if (fn && (el.type === 'checkbox' || el.type === 'radio' || el.tagName === 'SELECT')) return fn(el.dataset.v, el);
    const f = el.dataset.field;
  });
  main.addEventListener('input', e => {
    const el = e.target;
    const f = el.dataset.field;
    if (!f) return;
    if (f === 'lname') {
      S.labels = (S.labels || []).map(l => l.id === el.dataset.id ? { ...l, name: el.value } : l);
      S.labelsDirty = true;
      // 확정한 뒤(사진을 모으는 중)에는 고친 이름을 바로 저장하지 않는다 — [바뀐 내용 저장]을 눌러야
      // 이름 검사와 번역을 거쳐 한꺼번에 바뀐다(지우는 도중 빈 이름이 친구 화면에 보이지 않게).
      if (S.project && S.project.defined) return nudge();
      return debounce('labels-save', () => saveLabels(false), 400);
    }
    if (TXon() && TXon().onInput(el)) return;
    if (TBon()) {
      const r = TBon().onInput(el);
      if (r === 'preview') updatePreview(el);
      if (r) return;
    }
    S.drafts[draftKey(el)] = el.value;
    if (f === 'custom' || f === 'title' || f === 'desc') updatePreview(el); // 입력칸은 그대로 두고 미리보기만
    if (SAVED_FIELDS.has(f)) debounce('field:' + el.id, () => saveField(f, el), 700);
  });
  main.addEventListener('keydown', e => { if (TXon()) TXon().onKey(e); });
  main.addEventListener('compositionstart', () => { S.composing = true; });
  main.addEventListener('compositionend', () => { S.composing = false; if (S.renderPending) schedule(); });
  main.addEventListener('focusin', e => {
    if (S.rendering) return;
    const f = e.target.dataset && e.target.dataset.field;
    if (f !== 'causeText' && f !== 'fix') return;
    const ed = (S.project.editing || {})[f];
    if (ed && ed.by === S.me && Date.now() - ms(ed.at) < 30000) return; // 이미 표시해 둠
    updateDoc(pref(), { [`editing.${f}`]: { by: S.me, at: serverTimestamp() } }).catch(() => {});
  });
  main.addEventListener('focusout', e => {
    if (S.rendering) return;
    const el = e.target;
    const f = el.dataset && el.dataset.field;
    if ((f === 'causeText' || f === 'fix') && ((S.project.editing || {})[f] || {}).by === S.me) updateDoc(pref(), { [`editing.${f}`]: deleteField() }).catch(() => {});
    if (SAVED_FIELDS.has(f) && timers['field:' + el.id]) {
      clearTimeout(timers['field:' + el.id]); delete timers['field:' + el.id];
      saveField(f, el).then(() => { delete S.drafts[draftKey(el)]; });
    } else if (SAVED_FIELDS.has(f)) {
      setTimeout(() => { if (document.activeElement !== el) delete S.drafts[draftKey(el)]; }, 1500);
    }
  });

  const pick = $('filePick');
  pick.addEventListener('change', () => {
    const [kind, id] = (pick.dataset.zone || '').split(':');
    const files = Array.from(pick.files || []);
    pick.value = '';
    if (kind) onPhotos(kind, id, files, []);
  });

  window.addEventListener('beforeunload', e => {
    if (uploader.count && driveConfigured()) { e.preventDefault(); e.returnValue = t('leaveWarn'); return t('leaveWarn'); }
  });

  // 상단 메뉴
  document.querySelectorAll('.lang-item').forEach(el => el.addEventListener('click', () => {
    S.lang = el.dataset.lang; setLang(S.lang); S.t = makeT(S.lang);
    $('langDD').classList.add('hidden'); schedule();
  }));
  $('langBtn').addEventListener('click', e => { e.stopPropagation(); $('langDD').classList.toggle('hidden'); });
  document.addEventListener('click', () => $('langDD').classList.add('hidden'));
  $('darkBtn').addEventListener('click', () => {
    document.body.classList.toggle('dark');
    localStorage.setItem('dark', document.body.classList.contains('dark') ? '1' : '0');
  });
}


export function showChooser() {
  stop('pair'); stop('asg'); ['project', 'images', 'app', 'fb'].forEach(stop);
  S.asg = null; S.pair = null; S.project = null; S.pid = '';
  const label = a => `${a.title || a.id} · ${C.nv(a.grade)}-${C.nv(a.class)}${S.inPair && S.inPair.has(a.id) ? '' : ' (' + t('noGroupShort') + ')'}`;
  screen(t('chooseAssignment'), '', `<div class="choose">${S.asgs.map(a => `<button class="btn" data-asg="${E(a.id)}">${E(label(a))}</button>`).join('')}</div>`);
  $('main').querySelectorAll('[data-asg]').forEach(b => b.addEventListener('click', () => chooseAsg(S.asgs.find(a => a.id === b.dataset.asg))));
}
