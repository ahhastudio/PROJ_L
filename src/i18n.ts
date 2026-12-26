import de from './data/de.json';
import es from './data/es.json';
import ptBR from './data/pt-BR.json';
import trTR from './data/tr.json';
import ko from './data/ko.json';
import ja from './data/ja.json';
import zhCN from './data/zh-CN.json';
import type { Language } from './options';

// 영어 원문을 키로 사용한다. 번역이 없는 새 문구는 원문으로 표시한다.
let language: Language = 'en';
const messages: Record<Language, Readonly<Record<string, string>>> = {
  en: {}, de, es, 'pt-BR': ptBR, tr: trTR, ja, 'zh-CN': zhCN, ko,
};

export function currentLanguage(): Language { return language; }

export function tr(source: string, ...args: (string | number)[]): string {
  const catalog = messages[language];
  const text = Object.hasOwn(catalog, source) ? catalog[source] : source;
  return args.length ? text.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)])) : text;
}

/** 계속 남아 있는 메뉴와 아이콘은 언어 변경 시에만 갱신한다. */
export function bindText(el: HTMLElement, source: string): void {
  el.setAttribute('data-i18n', source);
  el.textContent = tr(source);
}

export function bindAria(el: HTMLElement, source: string): void {
  el.setAttribute('data-i18n-aria', source);
  el.setAttribute('aria-label', tr(source));
}

export function setLanguage(value: Language): void {
  if (language === value && document.documentElement.lang === value) return;
  const previousTitle = tr('Slay From Home');
  language = value;
  // 디버그 모드의 저장 경고는 유지한다.
  document.title = document.title.replace(previousTitle, tr('Slay From Home'));
  document.documentElement.lang = value;
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = tr(el.dataset.i18n!);
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n-aria]')) el.setAttribute('aria-label', tr(el.dataset.i18nAria!));
}
