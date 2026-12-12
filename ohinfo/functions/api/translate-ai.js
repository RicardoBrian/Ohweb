/**
 * Cloudflare Pages Function — /api/translate-ai
 *
 * 실시간 자막(kaka/caption.js)의 AI 번역(처음 실험 화면 lab/live-translate 에서 만듦, 화면은 2026-12-12 지움). Claude Haiku 5.5 가
 * 앞 문장(문맥)과 용어집을 같이 읽고, 한 번에 여러 언어로 옮긴다.
 *
 * - 키: Cloudflare Pages(ohinfo) Secret `ANTHROPIC_API_KEY`.
 * - 교사(관리자)만: Firebase idToken 을 받아 관리자 이메일인지 확인한다.
 *   (돈이 드는 API라 학생·외부가 못 부르게 막는다.)
 * - 요청: { idToken, text, sourceLang, targets:['en','zh','ru'], context:['앞 문장', ...], glossary:'코랩=Colab\n...' }
 * - 응답: { translations: { en:'...', zh:'...' }, ms, usage } 또는 { error }
 * - stream:true 면 text/plain 으로 JSON 글자를 오는 대로 흘려보낸다(화면이 조각 JSON 을 읽어 언어별로 바로 띄움).
 *   로그인·입력 오류는 스트림 전에 위와 같은 JSON 으로 돌려준다 — 화면은 Content-Type 으로 구분한다.
 */

const WEB_API_KEY = 'AIzaSyB1SuaWwJgUY6SrCnmN8dmhG2cnVnGcl2s'; // 번들에 이미 공개된 값. idToken 검증에만 쓴다.
const ADMIN_EMAIL = 'qjatjr7575@gmail.com'; // ohweb-firestore.rules 의 isAdmin() 과 같음
const MODEL = 'claude-haiku-5-5';

const ALLOWED_ORIGINS = ['https://kakainfo.com', 'https://www.kakainfo.com', 'https://info.kakainfo.com', 'https://admin.kakainfo.com'];
function cors(request) {
  const origin = request.headers.get('Origin') || '';
  const ok = ALLOWED_ORIGINS.includes(origin) || /^https:\/\/[a-z0-9-]+\.ohinfo\.pages\.dev$/.test(origin) || /^http:\/\/localhost:\d+$/.test(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}
// 실패도 200 + { error } — 5xx면 Cloudflare 가 본문을 자기 오류 페이지로 바꾼다.
const json = (request, body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors(request) } });

const LANG_NAMES = { ko: 'Korean', en: 'English', zh: 'Simplified Chinese', ru: 'Russian' };

// 기본 용어집 — 수업에서 늘 같은 말로 옮겨야 하는 것. 화면에서 더 붙일 수 있다.
// AI 실험실 단계 이름은 학생 화면(ai-i18n.js 의 s1~s5)과 똑같이 맞춘다 — 자막과 화면 글자가 같아야 찾는다.
const BASE_GLOSSARY = [
  '코랩 = en: Colab / zh: Colab / ru: Colab',
  '티처블머신 = Teachable Machine (모든 언어 그대로)',
  '앱 인벤터 = App Inventor (모든 언어 그대로)',
  '카카, kaká = kaká (번역하지 않음)',
  '깍두기 = 번역하지 않고 그대로 둔다(테스트용 학생을 가리키는 말)',
  '수행평가 = en: performance assessment / zh: 表现性评价 / ru: практическая работа',
  '에포크 = en: epoch / zh: epoch / ru: эпоха',
  'AI 실험실(AI 수업) 다섯 단계 — 학생 화면에 이 이름으로 나온다. "문제 정의부터"는 "1단계 문제 정의부터"라는 뜻이다:',
  '  문제 정의 (1단계) = en: Define / zh: 定义问题 / ru: Задача',
  '  데이터 수집 (2단계) = en: Collect / zh: 收集数据 / ru: Сбор данных',
  '  학습 (3단계) = en: Train / zh: 训练 / ru: Обучение',
  '  평가 (4단계) = en: Evaluate / zh: 评估 / ru: Оценка',
  '  배포 (5단계) = en: Deploy / zh: 发布 / ru: Публикация',
  '  다섯 과정, 다섯 단계 = en: the five steps / zh: 五个步骤 / ru: пять шагов (process 나 进程 으로 옮기지 않는다)',
  '단계 이름을 쓸 때는 따옴표 없이 위 이름 그대로 쓰고, 필요하면 "step 1" 처럼 번호를 붙인다.',
].join('\n');

// 같은 토큰을 문장마다 다시 확인하지 않도록 잠깐 기억한다(이 작업자 메모리에만, 최대 50분).
const verified = new Map();
async function verifyAdmin(idToken) {
  const hit = verified.get(idToken);
  if (hit && hit > Date.now()) return;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${WEB_API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }),
  });
  const d = await r.json().catch(() => ({}));
  const u = d.users?.[0];
  if (!r.ok || !u) throw new Error('로그인이 만료됐어요. 다시 로그인해 주세요.');
  if (u.email !== ADMIN_EMAIL || u.emailVerified !== true) throw new Error('선생님 계정만 쓸 수 있어요.');
  if (verified.size > 200) verified.clear();
  verified.set(idToken, Date.now() + 50 * 60 * 1000);
}

function buildPrompt({ text, sourceLang, targets, context, glossary }) {
  const system = [
    'You are a live caption translator for a Korean high school computer-science class (AI, Python, Colab).',
    'The teacher speaks; the speech-recognition text may contain small recognition errors — translate what the teacher most likely meant.',
    'Translate ONLY the current sentence. Use the previous sentences only to resolve pronouns, omitted subjects and references like "this" or "that model".',
    'Keep it natural, short and spoken, the way a classroom interpreter would say it. Do not add explanations.',
    'Follow the glossary exactly. Leave names, code, file names and numbers as they are.',
    '',
    'Glossary (Korean = translation; "en:/zh:/ru:" gives the term for each language):',
    BASE_GLOSSARY,
    glossary ? String(glossary).slice(0, 1500) : '',
  ].join('\n');
  const prev = (context || []).slice(-2).map(s => String(s).slice(0, 300));
  const user = [
    `Source language: ${LANG_NAMES[sourceLang] || sourceLang}`,
    `Target languages: ${targets.map(t => `${t} (${LANG_NAMES[t]})`).join(', ')}`,
    prev.length ? `Previous sentences (context only, do not translate):\n${prev.map(s => '- ' + s).join('\n')}` : 'Previous sentences: (none)',
    `Current sentence to translate:\n${String(text).slice(0, 600)}`,
  ].join('\n\n');
  return { system, user };
}

async function handle(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(request) });
  if (request.method !== 'POST') return json(request, { error: 'Method Not Allowed' }, 405);
  if (!env.ANTHROPIC_API_KEY) return json(request, { error: 'ANTHROPIC_API_KEY 가 설정되지 않았어요.' });

  let body;
  try { body = await request.json(); } catch { return json(request, { error: 'invalid JSON body' }, 400); }
  const { idToken, text, sourceLang = 'ko', context = [], glossary = '', stream = false } = body || {};
  const targets = (Array.isArray(body?.targets) ? body.targets : []).filter(t => LANG_NAMES[t] && t !== sourceLang);
  if (!idToken) return json(request, { error: '로그인이 필요해요.', relogin: true }, 401);
  if (!text || !String(text).trim() || !targets.length) return json(request, { error: 'missing params' }, 400);

  try { await verifyAdmin(idToken); } catch (e) { return json(request, { error: e.message, relogin: true }, 403); }

  const { system, user } = buildPrompt({ text, sourceLang, targets, context, glossary });
  const schema = {
    type: 'object',
    properties: Object.fromEntries(targets.map(t => [t, { type: 'string' }])),
    required: targets,
    additionalProperties: false,
  };
  const t0 = Date.now();
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2026-10-21',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1024,
      stream: !!stream,
      // 한 문장 번역이라 생각할 필요가 없다 — 끄면 첫 글자가 훨씬 빨리 온다(Haiku 5.5 는 effort high 이하에서 끌 수 있음).
      thinking: { type: 'disabled' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content: user }],
    }),
  });
  if (stream && r.ok && r.body) return new Response(textDeltas(r.body), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...cors(request) },
  });
  const raw = await r.text();
  let d;
  try { d = JSON.parse(raw); } catch { return json(request, { error: `Claude: JSON 아닌 응답 (HTTP ${r.status})` }); }
  if (!r.ok) return json(request, { error: `Claude HTTP ${r.status} — ${d.error?.message || raw.slice(0, 200)}` });
  if (d.stop_reason === 'refusal') return json(request, { error: '이 문장은 AI가 번역하지 않았어요.' });
  const out = d.content?.find(b => b.type === 'text')?.text || '';
  let translations;
  try { translations = JSON.parse(out); } catch { return json(request, { error: 'Claude: 번역 결과를 읽지 못했어요.' }); }
  return json(request, { translations, ms: Date.now() - t0, usage: { in: d.usage?.input_tokens, out: d.usage?.output_tokens } });
}

// Anthropic 의 SSE(event/data 줄)에서 text_delta 글자만 뽑아 그대로 흘려보낸다.
// 거절·오류는 글자 대신 맨 끝에 \u0000 + 이유를 붙여 알린다(번역문에는 나올 수 없는 글자).
function textDeltas(body) {
  const dec = new TextDecoder(), enc = new TextEncoder();
  let buf = '';
  return body.pipeThrough(new TransformStream({
    transform(chunk, ctl) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        let ev; try { ev = JSON.parse(line.slice(5)); } catch { continue; }
        if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') ctl.enqueue(enc.encode(ev.delta.text));
        else if (ev.type === 'message_delta' && ev.delta?.stop_reason === 'refusal') ctl.enqueue(enc.encode('\u0000이 문장은 AI가 번역하지 않았어요.'));
        else if (ev.type === 'error') ctl.enqueue(enc.encode('\u0000Claude 오류: ' + (ev.error?.message || '')));
      }
    },
  }));
}

export async function onRequest({ request, env }) {
  try {
    return await handle(request, env);
  } catch (e) {
    console.error('translate-ai uncaught:', e);
    return json(request, { error: '번역 서버에 문제가 생겼어요.' });
  }
}
