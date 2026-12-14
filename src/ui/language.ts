import { bindAria, bindText, setLanguage } from '../i18n';
import type { Options } from '../options';

/** 언어 이름은 각 언어로 고정해 두어 어느 쪽에서도 되돌아갈 수 있다. */
export function languageControl(settings: Options, changed: () => void): HTMLElement {
  const row = document.createElement('div');
  row.className = 'language-control';
  row.setAttribute('role', 'group');
  bindAria(row, 'Language');
  const label = document.createElement('span');
  bindText(label, 'Language');
  row.append(label);
  for (const [code, name] of [['en', 'English'], ['zh-CN', '简体中文']] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.lang = code;
    button.textContent = name;
    button.setAttribute('aria-pressed', String(settings.language === code));
    button.addEventListener('click', () => {
      if (settings.language === code) return;
      settings.language = code;
      setLanguage(code);
      for (const b of row.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === button));
      changed();
    });
    row.append(button);
  }
  return row;
}
