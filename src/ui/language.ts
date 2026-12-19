import { bindAria, bindText, setLanguage } from '../i18n';
import { LANGUAGES, isLanguage, type Options } from '../options';

/** 언어 이름은 각 언어로 고정해 어느 쪽에서도 되돌아갈 수 있게 한다. */
export function languageControl(settings: Options, changed: () => void): HTMLElement {
  const row = document.createElement('div');
  row.className = 'language-control';
  const label = document.createElement('span');
  bindText(label, 'Language');
  const select = document.createElement('select');
  bindAria(select, 'Language');
  for (const [code, name] of Object.entries(LANGUAGES)) {
    const option = new Option(name, code);
    option.lang = code;
    select.append(option);
  }
  select.value = settings.language;
  select.lang = settings.language;
  select.addEventListener('change', () => {
    const code = select.value;
    if (!isLanguage(code) || code === settings.language) return;
    settings.language = code;
    select.lang = code;
    setLanguage(code);
    changed();
  });
  row.append(label, select);
  return row;
}
