import { bindAria, bindText, setLanguage } from '../i18n';
import { HOUSE_SKINS, isHouseSkin, LANGUAGES, isLanguage, type Options } from '../options';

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

/** 주택은 언어와 무관하게 저장한다. 이름만 현재 언어에 맞춰 갱신한다. */
export function houseControl(settings: Options, changed: () => void): HTMLElement {
  const row = document.createElement('div');
  row.className = 'house-control';
  const label = document.createElement('span');
  bindText(label, 'House style');
  const select = document.createElement('select');
  bindAria(select, 'House style');
  const art = document.createElement('div');
  art.className = 'house-thumbnail';
  art.setAttribute('aria-hidden', 'true');
  const skins = Object.entries(HOUSE_SKINS);
  for (const [code, name] of skins) {
    const option = new Option('', code);
    bindText(option, name);
    select.append(option);
  }
  select.value = settings.houseSkin;
  const preview = () => {
    art.style.backgroundPosition = (100 * select.selectedIndex / (skins.length - 1)) + '% center';
  };
  preview();
  select.addEventListener('change', () => {
    if (!isHouseSkin(select.value) || settings.houseSkin === select.value) return;
    settings.houseSkin = select.value;
    preview();
    changed();
  });
  row.append(art, label, select);
  return row;
}
