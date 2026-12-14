import { bindText } from '../i18n';
import logoUrl from './title/logo.webp';
import './game-logo.css';

/** 타이틀과 엔딩에서 같은 원화와 현지어 제목을 쓴다. */
export function gameLogo(): HTMLElement {
  const root = document.createElement('div');
  root.className = 'game-logo';
  const art = new Image();
  art.src = logoUrl;
  art.alt = 'Lazy Hero';
  const local = document.createElement('strong');
  bindText(local, art.alt);
  root.append(art, local);
  return root;
}
