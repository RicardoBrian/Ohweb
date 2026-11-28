/**
 * 노션 블록 트리(loadTree 결과) → kaká 차시 문서 블록([{type, data}]).
 * 순수 함수라 노드에서 바로 시험한다(ohweb-rules-test/notion-import.test.mjs).
 *
 * 규칙(PLATFORM-DESIGN §8.16)
 *  - 구분선 → 슬라이드 나눔, 제목1 → 제목1(발표에서 새 장). 둘이 붙어 있어도 발표는 빈 장을 버린다.
 *  - 토글 → 접기 블록(토글 제목은 제목 모양 접기), 열 → 2단/3단 블록(4단 이상은 셋째 칸에 이어 붙임). 그 안쪽은 평평하게(접기 안 접기는 굵은 글).
 *  - 동기화 블록은 펼쳐서 차례대로 놓는다.
 *  - 콜아웃 색: 초록 → tip, 노랑·주황·빨강·갈색 → warn, 그 밖 → 회색. 아이콘(이모지)은 뺀다.
 *  - 노션에 올린 그림은 note.kakainfo.com/api/file?b= 로 건다(서명 주소는 1시간이면 만료).
 *  - 영상·HTML 파일·PDF·임베드 → 임베드 블록(올린 HTML은 격리해서 실행, 유튜브·구글 문서 등은 render.js embedOf).
 *  - 글자색·배경색 → <span class="kc-색(-bg)">, 수식 → 수식 블록 / 글 안 <span class="kd-eq">, 코드 언어 → lang, 북마크 → 링크 카드(미리보기 제목·설명·그림).
 *  - 하위 데이터베이스·목차·이동 경로는 가져오지 않고 skipped 에 센다.
 *  - 언어 하위 페이지([zh] …)는 빼고, 번역은 kaká의 [세 언어 번역]으로 다시 만든다.
 */
import { langOfTitle } from './notion.js';

const COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red']; // render.js COLORS 와 같게
const LANG = { python: 'python', javascript: 'javascript', typescript: 'javascript', html: 'html', xml: 'html', css: 'css', c: 'c', 'c++': 'cpp', java: 'java', json: 'json', sql: 'sql', bash: 'bash', shell: 'bash', 'plain text': 'text' };
const FILE_BASE = 'https://note.kakainfo.com/api/file?b=';
const plainId = (id) => String(id || '').replace(/-/g, '').toLowerCase();
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function href(h) {
  if (!h) return '';
  if (h.startsWith('/')) return 'https://www.notion.so' + h;
  return /^https?:\/\//i.test(h) ? h : '';
}

/** 노션 서식 글 → kaká 글 HTML(굵게·기울임·밑줄·취소선·코드·형광·링크·줄바꿈만). */
export function rich(list) {
  return (list || []).map((t) => {
    const raw = t.type === 'equation' ? t.equation?.expression : t.plain_text;
    let s = esc(raw).replace(/\n/g, '<br>');
    if (!s) return '';
    const a = t.annotations || {};
    if (t.type === 'equation') return `<span class="kd-eq">${s}</span>`;
    if (a.code) s = `<code>${s}</code>`;
    if (a.bold) s = `<b>${s}</b>`;
    if (a.italic) s = `<i>${s}</i>`;
    if (a.underline) s = `<u>${s}</u>`;
    if (a.strikethrough) s = `<s>${s}</s>`;
    const c = String(a.color || '').replace(/_background$/, '');
    if (COLORS.includes(c)) s = `<span class="kc-${c}${/_background$/.test(a.color) ? '-bg' : ''}">${s}</span>`;
    const link = href(t.href);
    if (link) s = `<a href="${esc(link)}">${s}</a>`;
    return s;
  }).join('');
}
const plain = (list) => (list || []).map((t) => t.plain_text || '').join('');

function tone(color) {
  const c = String(color || '').replace(/_background$/, '');
  if (c === 'green') return 'tip';
  if (['yellow', 'orange', 'red', 'brown'].includes(c)) return 'warn';
  return '';
}

function mediaUrl(b, v) {
  if (v.type === 'external') return v.external?.url || '';
  if (v.type === 'file') return FILE_BASE + plainId(b.id);
  return '';
}

export function toKaka(tree) {
  let out = [];
  const skipped = {};
  const skip = (type) => { skipped[type] = (skipped[type] || 0) + 1; };
  const push = (type, data) => out.push({ type, data });
  const para = (html) => { if (html) push('paragraph', { text: html }); };
  const linkPara = (url, label) => { if (url) para(`<a href="${esc(url)}">${esc(label || url)}</a>`); };

  // 목록: 이어진 같은 종류 항목을 한 블록으로 모은다. 안쪽 목록은 items 로.
  const LIST = { bulleted_list_item: 'unordered', numbered_list_item: 'ordered', to_do: 'checklist' };
  function listItem(b) {
    const v = b[b.type] || {};
    const kids = (b.children || []).filter((c) => LIST[c.type]);
    const rest = (b.children || []).filter((c) => !LIST[c.type]);
    const extra = rest.map((c) => (c.type === 'paragraph' ? rich(c.paragraph?.rich_text) : '')).filter(Boolean);
    return {
      content: [rich(v.rich_text), ...extra].join('<br>'),
      meta: b.type === 'to_do' ? { checked: !!v.checked } : {},
      items: kids.map(listItem),
    };
  }

  // 콜아웃 안쪽: 글·목록은 줄로 합치고, 그림·표 같은 것은 콜아웃 뒤에 따로 놓는다.
  function calloutBody(b) {
    const lines = [rich(b.callout?.rich_text)];
    const after = [];
    for (const c of b.children || []) {
      const v = c[c.type] || {};
      if (c.type === 'paragraph' || c.type === 'quote') lines.push(rich(v.rich_text));
      else if (LIST[c.type]) lines.push((c.type === 'numbered_list_item' ? '· ' : '• ') + rich(v.rich_text));
      else if (/^heading_/.test(c.type)) lines.push(`<b>${rich(v.rich_text)}</b>`);
      else after.push(c);
    }
    return { text: lines.filter(Boolean).join('<br>'), after };
  }

  // 안쪽 블록(접기·2단의 칸)을 따로 모은다. 안쪽에는 슬라이드 나눔·접기·2단을 다시 넣지 않는다(평평하게).
  let depth = 0;
  function inner(list) {
    const prev = out; out = []; depth++;
    walk(list);
    const r = out.filter((x) => x.type !== 'slide').flatMap((x) => (x.type === 'columns' ? x.data.cols.flat() : x.type === 'toggle' ? [{ type: 'paragraph', data: { text: `<b>${x.data.text}</b>` } }, ...x.data.blocks] : [x]));
    out = prev; depth--;
    return r;
  }
  function walk(list) {
    for (let i = 0; i < (list || []).length; i++) {
      const b = list[i];
      const v = b[b.type] || {};
      if (LIST[b.type]) {
        const style = LIST[b.type], items = [];
        while (i < list.length && list[i].type === b.type) items.push(listItem(list[i++]));
        i--;
        push('list', { style, meta: {}, items });
        continue;
      }
      switch (b.type) {
        case 'paragraph':
          if (/^🌐/.test(plain(v.rich_text).trim()) && plain(v.rich_text).length <= 12) { skip('lang_line'); break; } // "🌐 다른 언어" 안내 줄
          para(rich(v.rich_text)); walk(b.children); break;
        case 'heading_1': case 'heading_2': case 'heading_3': {
          const level = Number(b.type.slice(-1));
          if (v.is_toggleable && !depth) push('toggle', { text: rich(v.rich_text), level, blocks: inner(b.children) }); // 토글 제목 → 제목 모양 접기
          else { push('header', { text: rich(v.rich_text), level }); walk(b.children); }
          break;
        }
        case 'toggle':
          if (depth) { para(`<b>${rich(v.rich_text)}</b>`); walk(b.children); } else push('toggle', { text: rich(v.rich_text), blocks: inner(b.children) });
          break;
        case 'quote': push('callout', { tone: '', text: [rich(v.rich_text), ...(b.children || []).filter((c) => c.type === 'paragraph').map((c) => rich(c.paragraph.rich_text))].filter(Boolean).join('<br>') }); break;
        case 'callout': { const { text, after } = calloutBody(b); if (text) push('callout', { tone: tone(v.color), text }); walk(after); break; }
        case 'code': { const lang = LANG[String(v.language || '').toLowerCase()]; push('code', { code: plain(v.rich_text), ...(lang ? { lang } : {}) }); break; }
        case 'equation': if (v.expression) push('math', { tex: v.expression }); break;
        case 'divider': push('slide', {}); break;
        case 'image': { const url = mediaUrl(b, v); if (url) push('image', { url, caption: rich(v.caption) }); break; }
        case 'video': case 'audio': case 'pdf': case 'file': {
          const url = mediaUrl(b, v), cap = rich(v.caption);
          const name = v.name || (() => { try { return decodeURIComponent(new URL(v.file?.url || v.external?.url || '').pathname.split('/').pop()); } catch { return ''; } })();
          if (!url) break;
          if (b.type === 'file' && /\.html?$/i.test(name)) push('embed', { url, caption: cap || esc(name), as: 'html' }); // 올린 HTML 파일 → 격리해서 실행
          else if (b.type === 'video') push('embed', v.type === 'file' ? { url, caption: cap, as: 'video' } : { url, caption: cap });
          else if (b.type === 'audio') push('embed', { url, caption: cap, as: 'audio' });
          else if (b.type === 'pdf') push('embed', v.type === 'file' ? { url, caption: cap, as: 'pdf' } : { url, caption: cap });
          else linkPara(url, plain(v.caption) || name || '파일');
          break;
        }
        case 'embed': {
          const url = v.url || '';
          if (!/^https?:/i.test(url)) break;
          // 노션에 올린 HTML 파일을 임베드로 넣은 경우: 서명 주소라 /api/file 로
          if (/\.html?(\?|$)/i.test(url) && /(file\.notion\.so|amazonaws\.com|notion-static|notionusercontent)/i.test(url)) push('embed', { url: FILE_BASE + plainId(b.id), caption: rich(v.caption), as: 'html' });
          else push('embed', { url, caption: rich(v.caption) });
          break;
        }
        case 'bookmark': case 'link_preview':
          if (/^https?:\/\//i.test(v.url || '')) push('bookmark', { url: v.url, title: esc(b.meta?.title || plain(v.caption) || ''), desc: esc(b.meta?.description || ''), ...(/^https:\/\//.test(b.meta?.image || '') ? { image: b.meta.image } : {}) });
          break;
        case 'table': {
          const rows = (b.children || []).filter((r) => r.type === 'table_row').map((r) => (r.table_row?.cells || []).map(rich));
          if (rows.length) push('table', { withHeadings: !!v.has_column_header, content: rows });
          break;
        }
        case 'column_list': {
          const cols = (b.children || []).filter((c) => c.type === 'column').map((c) => (depth ? null : inner(c.children)));
          if (depth || cols.length < 2) { for (const col of b.children || []) walk(col.children); break; }
          push('columns', { cols: [cols[0], cols[1], ...(cols.length > 2 ? [cols.slice(2).flat()] : [])] }); // 4단 이상은 셋째 칸에 이어 붙임
          break;
        }
        case 'column': case 'synced_block': walk(b.children); break;
        case 'child_page':
          if (langOfTitle(v.title)) { skip('lang_page'); break; }
          linkPara(`https://www.notion.so/${plainId(b.id)}`, v.title); break;
        case 'link_to_page': {
          const t = b.target; const title = t ? plain(Object.values(t.properties || {}).find((p) => p.type === 'title')?.title) : '';
          linkPara(t?.url || `https://www.notion.so/${plainId(v.page_id)}`, title || '노션 페이지'); break;
        }
        default: skip(b.type);
      }
    }
  }
  walk(tree);
  // 빈 글로 끝나거나 맨 앞이 슬라이드 나눔이면 정리
  while (out[0]?.type === 'slide') out.shift();
  while (out.at(-1)?.type === 'slide') out.pop();
  return { blocks: out, skipped };
}
