// 스크래치 확장 블록 "우리 모둠 AI" — AI 실험실에서 모둠이 배포한 AI(이미지·글·표 분류)를 스크래치에서 쓴다.
// AI 코딩(aicode.html, Blockly)을 대신한다. 모델은 AI 실험실과 같은 함수(ai-model.js loadDriveModel·predict,
// ai-text-core.js predictAny, ai-table-core.js appPredict)로 불러오고 묻는다.
//
// 붙이는 방식: 확장을 웹 워커(extension-worker.js)로 띄우지 않고, 편집기 창 안에서 scratch-vm 의
//   extensionManager._registerInternalExtension 으로 바로 등록한다(펜·음악 같은 기본 확장과 같은 길).
//   그래야 화면(카메라·무대 그림)과 tfjs 를 쓸 수 있다. 확장 목록(확장 추가)에는 없고, 선생님이 켠 차시에서만 블록 칸에 나온다.
// 저장된 작품에 kakaAI 블록이 있으면 project.json extensions 에 "kakaAI" 가 들어간다. 그런 작품을 어디서 열든
//   (선생님 학생 작업 화면·AI 블록이 꺼진 차시) loadExtensionURL('kakaAI') 를 가로채 모델 없는 확장으로 등록한다 — 안 그러면 워커로 찾다가 열리지 않는다.
// 설계: PLATFORM-DESIGN.md §8.17
(function () {
  var ID = 'kakaAI';
  var LOC = (new URLSearchParams(location.search).get('locale') || 'ko').toLowerCase();
  var lang = { 'zh-cn': 'zh', zh: 'zh', ru: 'ru', en: 'en' }[LOC] || 'ko';
  var T = {
    ko: { name: '우리 모둠 AI', costume: 'AI에게 지금 모양 보여 주기', stage: 'AI에게 무대 보여 주기', camera: 'AI에게 카메라 보여 주기', cam: '카메라 [ON]', on: '켜기', off: '끄기',
      text: 'AI에게 [TEXT] 묻기', textDef: '오늘 정말 즐거웠어', table: 'AI에게 묻기:', result: 'AI 결과', prob: '[LABEL] 확률(%)', is: 'AI 결과가 [LABEL] 인가?',
      nogroup: '아직 AI 실험실 모둠이 없습니다', unpublished: '우리 모둠 AI가 아직 배포되지 않았습니다', view: '모둠 AI 블록(보기만)', loading: 'AI 불러오는 중…', fail: 'AI를 불러오지 못했습니다' },
    zh: { name: '我们小组的 AI', costume: '让 AI 看当前造型', stage: '让 AI 看舞台', camera: '让 AI 看摄像头', cam: '摄像头 [ON]', on: '开启', off: '关闭',
      text: '问 AI [TEXT]', textDef: '今天真开心', table: '问 AI：', result: 'AI 结果', prob: '[LABEL] 的概率(%)', is: 'AI 结果是 [LABEL] 吗？',
      nogroup: '还没有 AI 实验室小组', unpublished: '我们小组的 AI 还没有发布', view: '小组 AI 积木（仅查看）', loading: '正在加载 AI…', fail: '无法加载 AI' },
    ru: { name: 'ИИ нашей группы', costume: 'показать ИИ текущий костюм', stage: 'показать ИИ сцену', camera: 'показать ИИ камеру', cam: 'камера [ON]', on: 'вкл', off: 'выкл',
      text: 'спросить ИИ [TEXT]', textDef: 'сегодня было очень весело', table: 'спросить ИИ:', result: 'ответ ИИ', prob: 'вероятность [LABEL] (%)', is: 'ответ ИИ = [LABEL]?',
      nogroup: 'Пока нет группы в ИИ-лаборатории', unpublished: 'ИИ группы ещё не опубликован', view: 'блоки ИИ группы (только просмотр)', loading: 'Загрузка ИИ…', fail: 'Не удалось загрузить ИИ' },
    en: { name: 'Our Group AI', costume: 'show AI this costume', stage: 'show AI the stage', camera: 'show AI the camera', cam: 'camera [ON]', on: 'on', off: 'off',
      text: 'ask AI [TEXT]', textDef: 'today was really fun', table: 'ask AI:', result: 'AI result', prob: 'chance of [LABEL] (%)', is: 'AI result is [LABEL]?',
      nogroup: 'No AI Lab group yet', unpublished: 'Our group AI is not published yet', view: 'Group AI blocks (view only)', loading: 'Loading AI…', fail: 'Could not load AI' },
  }[lang];
  var V = '?v=202611290001';
  var ICON = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect x="9" y="9" width="22" height="22" rx="5" fill="#fff" stroke="#0b7a6d" stroke-width="2"/><circle cx="16" cy="18" r="2.4" fill="#0b7a6d"/><circle cx="24" cy="18" r="2.4" fill="#0b7a6d"/><path d="M15 25h10" stroke="#0b7a6d" stroke-width="2" stroke-linecap="round"/><path d="M20 9V4M9 20H4M31 20h5M20 31v5" stroke="#0b7a6d" stroke-width="2" stroke-linecap="round"/></svg>');

  var cfg = null;        // scratch-open 의 ai: null | {state} | {state:'ok', pid, kind, app}
  var modelP = null;     // 불러온 모델(Promise)
  var last = null;       // 마지막 결과 { probs: {labelId: p}, top } | { value }
  var vm = null, registered = false, extension = null;

  var trName = function (o) { return (o && o.tr && o.tr[lang]) || (o && o.name) || ''; };
  var labels = function () { return (cfg && cfg.app && cfg.app.labels) || []; };
  var labelText = function (l) { return (l.tr && l.tr[lang]) || l.name || l.id; };
  var isRegression = function () { return cfg && cfg.kind === 'table' && cfg.app.table.prob !== 'class'; };

  function loadModel() {
    if (modelP) return modelP;
    var a = cfg.app, k = cfg.kind;
    if (k === 'text') modelP = import('/ai-text-core.js' + V).then(function (M) { return { text: M }; });
    else if (k === 'table') modelP = import('/ai-table-core.js' + V).then(function (M) { return { table: M }; });
    else modelP = import('/ai-model.js' + V).then(function (M) {
      return (a.modelVersion ? M.loadDriveModel(null, cfg.pid, a.modelVersion) : M.loadModel(a.modelUrl)).then(function (loaded) { return { M: M, loaded: loaded }; });
    });
    modelP.catch(function (e) { console.error('[kakaAI]', e); modelP = null; });
    return modelP;
  }
  function topOf(probs) { var top = '', bp = -1; Object.keys(probs).forEach(function (id) { if (probs[id] > bp) { bp = probs[id]; top = id; } }); return top; }
  function setProbs(probs) { last = { probs: probs, top: topOf(probs) }; }

  // 그림(캔버스·이미지)을 이미지 모델에 묻는다. 투명한 곳은 흰 바탕으로.
  function askImage(src) {
    if (!ready('image') || !src) return;
    return loadModel().then(function (m) {
      var w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(src, 0, 0, w, h);
      return m.M.predict(m.loaded, c);
    }).then(function (preds) {
      var map = cfg.app.mapping || {}, ids = labels().map(function (l) { return l.id; }), probs = {};
      ids.forEach(function (id) { probs[id] = 0; });
      (preds || []).forEach(function (x) { var id = map[x.className] || (ids.indexOf(x.className) >= 0 ? x.className : ''); if (id) probs[id] = (probs[id] || 0) + x.probability; });
      setProbs(probs);
    }).catch(function (e) { console.error('[kakaAI]', e); });
  }
  function imgFromUrl(url) { return new Promise(function (res, rej) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = rej; i.src = url; }); }
  function ready(kind) { return cfg && cfg.state === 'ok' && cfg.kind === kind; }

  function Ext(runtime) { this.runtime = runtime; extension = this; }
  // 블록은 종류와 상관없이 늘 모두 정의한다 — 저장된 작품에 다른 종류의 AI 블록이 있어도(AI 없이 여는 선생님 화면 등) 그려지게.
  // 이 모둠 AI 에 맞지 않는 블록은 블록 칸에서만 숨긴다(hideFromPalette).
  var MAXF = 8;   // 표 칸 수(모르는 때 대비)
  Ext.prototype.getInfo = function () {
    var ok = cfg && cfg.state === 'ok', kind = ok ? cfg.kind : null, tb = kind === 'table' ? cfg.app.table : null;
    var hide = function (k) { return kind !== k; };
    var menus = { onoff: { acceptReporters: false, items: [{ text: T.on, value: 'on' }, { text: T.off, value: 'off' }] } };
    // 칸 이름은 모둠 표의 열(특징) — 숫자 칸은 숫자, 고르는 칸은 메뉴(변수도 넣을 수 있게)
    var args = {}, parts = [T.table];
    for (var i = 0; i < (tb ? tb.features.length : MAXF); i++) {
      var f = tb ? tb.features[i] : null, key = 'F' + i;
      parts.push((f ? trName(f) + ' ' : '') + '[' + key + ']');
      if (f && f.type === 'num') args[key] = { type: 'number', defaultValue: f.def != null ? f.def : 0 };
      else {
        menus['f' + i] = { acceptReporters: true, items: f && (f.opts || []).length ? f.opts.map(function (o, k) { return { text: ((f.optTr || [])[k] || {})[lang] || o, value: o }; }) : [{ text: ' ', value: '' }] };
        args[key] = { type: 'string', menu: 'f' + i, defaultValue: f ? (f.def != null ? f.def : (f.opts || [''])[0]) : '' };
      }
    }
    var cls = ok && !isRegression();
    menus.label = { acceptReporters: true, items: cls && labels().length ? labels().map(function (l) { return { text: labelText(l), value: l.id }; }) : [{ text: ' ', value: '' }] };
    var def = cls && labels()[0] ? labels()[0].id : '';
    var blocks = [
      // 안내: 이 scratch-vm 은 label 블록을 버리므로, 누르면 같은 글이 말풍선으로 나오는 보고 블록으로
      { opcode: 'status', blockType: 'reporter', text: cfg ? T[cfg.state] || T.view : T.view, disableMonitor: true, hideFromPalette: !!ok },
      { opcode: 'askCostume', blockType: 'command', text: T.costume, hideFromPalette: hide('image') },
      { opcode: 'askStage', blockType: 'command', text: T.stage, hideFromPalette: hide('image') },
      { opcode: 'askCamera', blockType: 'command', text: T.camera, hideFromPalette: hide('image') },
      { opcode: 'camera', blockType: 'command', text: T.cam, arguments: { ON: { type: 'string', menu: 'onoff', defaultValue: 'on' } }, hideFromPalette: hide('image') },
      { opcode: 'askText', blockType: 'command', text: T.text, arguments: { TEXT: { type: 'string', defaultValue: T.textDef } }, hideFromPalette: hide('text') },
      { opcode: 'askTable', blockType: 'command', text: parts.join(' '), arguments: args, hideFromPalette: hide('table') },
    ];
    if (ok) blocks.push('---');
    blocks.push({ opcode: 'result', blockType: 'reporter', text: T.result, hideFromPalette: !ok },
      { opcode: 'prob', blockType: 'reporter', text: T.prob, arguments: { LABEL: { type: 'string', menu: 'label', defaultValue: def } }, hideFromPalette: !cls },
      { opcode: 'is', blockType: 'Boolean', text: T.is, arguments: { LABEL: { type: 'string', menu: 'label', defaultValue: def } }, hideFromPalette: !cls });
    return { id: ID, name: T.name, color1: '#0f9d8a', color2: '#0b7a6d', color3: '#085e54', blockIconURI: ICON, menuIconURI: ICON, blocks: blocks, menus: menus };
  };
  Ext.prototype.askCostume = function (args, util) {
    if (!ready('image')) return;
    var t = util.target, c = t.getCostumes()[t.currentCostume];
    if (!c || !c.asset) return;
    return imgFromUrl(c.asset.encodeDataURI()).then(askImage, function () {});
  };
  Ext.prototype.askStage = function () {
    if (!ready('image')) return;
    var r = this.runtime.renderer;
    return new Promise(function (res) { r.requestSnapshot(res); }).then(imgFromUrl).then(askImage, function () {});
  };
  Ext.prototype.camera = function (args) {
    var v = this.runtime.ioDevices.video;
    if (args.ON === 'off') { v.disableVideo(); return; }
    return v.enableVideo();
  };
  Ext.prototype.askCamera = function () {
    if (!ready('image')) return;
    var v = this.runtime.ioDevices.video;
    var frame = function () { return v.getFrame({ format: 'canvas', dimensions: [480, 360] }); };
    var p = v.provider && v.provider.enabled ? Promise.resolve() : v.enableVideo();
    // 카메라를 막 켰으면 첫 화면이 나올 때까지 조금 기다린다(최대 3초)
    return Promise.resolve(p).then(function () {
      return new Promise(function (res) { var n = 0; (function wait() { var f = frame(); if (f || n++ > 30) res(f); else setTimeout(wait, 100); })(); });
    }).then(function (f) { if (f) return askImage(f); }, function () {});
  };
  Ext.prototype.askText = function (args) {
    if (!ready('text')) return;
    var txt = String(args.TEXT == null ? '' : args.TEXT).trim().slice(0, 100);
    if (!txt) return;
    var app = cfg.app;
    return loadModel().then(function (m) {
      return m.text.predictAny(app.text, txt, { explain: false }).catch(function () { return m.text.predictText(app.text.model, txt); });
    }).then(function (p) { setProbs(p.probs || {}); }).catch(function (e) { console.error('[kakaAI]', e); });
  };
  Ext.prototype.askTable = function (args) {
    if (!ready('table')) return;
    var tb = cfg.app.table;
    return loadModel().then(function (m) {
      var vals = tb.features.map(function (f, i) { var v = args['F' + i]; return v == null || v === '' ? f.def : (f.type === 'num' ? Number(v) : String(v)); });
      var p = m.table.appPredict(tb, vals);
      if (tb.prob === 'class') { var probs = {}; p.p.forEach(function (x, i) { probs['c' + i] = x; }); setProbs(probs); }
      else last = { value: Math.round(p.v * 100) / 100 };
    }).catch(function (e) { console.error('[kakaAI]', e); });
  };
  Ext.prototype.status = function () { return cfg ? T[cfg.state] || T.view : T.view; };
  Ext.prototype.result = function () {
    if (!last) return '';
    if (last.value != null) return last.value;
    var l = labels().filter(function (x) { return x.id === last.top; })[0];
    return l ? labelText(l) : '';
  };
  // 메뉴 값은 레이블 ID. 변수를 넣으면 레이블 이름(어느 언어든)도 받는다.
  function labelId(v) {
    v = String(v == null ? '' : v).trim();
    var ls = labels(), hit = ls.filter(function (l) { return l.id === v; })[0];
    if (hit) return hit.id;
    var low = v.toLowerCase();
    hit = ls.filter(function (l) { return [l.name].concat(Object.keys(l.tr || {}).map(function (k) { return l.tr[k]; })).some(function (n) { return String(n || '').trim().toLowerCase() === low; }); })[0];
    return hit ? hit.id : '';
  }
  Ext.prototype.prob = function (args) {
    if (!last || !last.probs) return 0;
    return Math.round((last.probs[labelId(args.LABEL)] || 0) * 100);
  };
  Ext.prototype.is = function (args) { return !!(last && last.probs && last.top && last.top === labelId(args.LABEL)); };

  function register() {
    if (registered || !vm) return;
    registered = true;
    var em = vm.extensionManager;
    em._loadedExtensions.set(ID, em._registerInternalExtension(new Ext(vm.runtime)));
  }

  window.kakaAI = {
    // 편집기가 준비되자마자(어떤 작품을 불러오기 전에) 부른다
    install: function (theVm) {
      vm = theVm;
      var em = vm.extensionManager, orig = em.loadExtensionURL.bind(em);
      em.loadExtensionURL = function (url) { if (url === ID) { register(); return Promise.resolve(); } return orig(url); };
    },
    // 작품(project.json 글자)에 kakaAI 블록이 있으면 불러오기 전에 먼저 등록한다 — 불러오는 도중에 등록하면 GUI 가 블록 칸을 그리다 오류를 낸다
    before: function (json) {
      if (registered || typeof json !== 'string' || json.indexOf('"' + ID + '"') < 0) return Promise.resolve();
      register();
      return new Promise(function (r) { setTimeout(r, 50); });
    },
    // 학생 화면(k/scratch.html)이 scratch-open 의 ai 를 넘긴다. null 이면 아무것도 안 함(이 차시엔 AI 블록 없음).
    configure: function (c) {
      if (!c) return;
      cfg = c; modelP = null; last = null;
      var wait = registered ? vm.extensionManager.refreshBlocks() : (register(), null);
      if (c.state === 'ok') loadModel();
      return Promise.resolve(wait).then(function () { return new Promise(function (r) { setTimeout(r, 50); }); });
    },
    // 시험용: 모델 준비 기다리기·마지막 결과
    whenReady: function () { return cfg && cfg.state === 'ok' ? loadModel().then(function () { return true; }) : Promise.resolve(false); },
    last: function () { return last; },
  };
})();
