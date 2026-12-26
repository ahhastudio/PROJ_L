import { bindAria } from '../i18n';
import './game-logo.css';

/** 타이틀과 엔딩에서 같은 언어별 로고를 쓴다. */
export function gameLogo(): HTMLElement {
  const root = document.createElement('div');
  root.className = 'game-logo';
  root.setAttribute('role', 'img');
  bindAria(root, 'Slay From Home');
  return root;
}
