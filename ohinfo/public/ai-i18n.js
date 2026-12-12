// AI 실험실 4개 언어 문장 — 한국어·영어·중국어(간체)·러시아어.
// 화면 문장은 전부 여기서 꺼내 쓴다. 키가 빠지면 한국어로, 그것도 없으면 키를 보여 준다.
import { ko } from './ai-i18n-ko.js?v=202612120001';
import { en } from './ai-i18n-en.js?v=202612120001';
import { zh } from './ai-i18n-zh.js?v=202612120001';
import { ru } from './ai-i18n-ru.js?v=202612120001';
export const I18N = { ko, en, zh, ru };
export function getLang() {
  let l = '';
  try { l = localStorage.getItem('ohinfo_lang') || ''; } catch { /* 저장소를 못 쓰면 브라우저 언어로 */ }
  if (I18N[l]) return l;
  const nav = String((globalThis.navigator && navigator.language) || 'ko').toLowerCase();
  if (nav.startsWith('zh')) return 'zh';
  if (nav.startsWith('ru')) return 'ru';
  if (nav.startsWith('en')) return 'en';
  return 'ko';
}
export function setLang(l) {
  try { localStorage.setItem('ohinfo_lang', l); } catch { /* 무시 */ }
}
export function makeT(lang) {
  const dict = I18N[lang] || ko;
  return (key, vars) => {
    let v = key.split('.').reduce((o, k) => (o == null ? o : o[k]), dict);
    if (v == null) v = key.split('.').reduce((o, k) => (o == null ? o : o[k]), ko);
    if (v == null) return key;
    if (typeof v === 'string' && vars) v = v.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
    return v;
  };
}
