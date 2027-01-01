// 유물의 옛 사진 한 장. 종이 테두리는 그대로 두고 그림이 든 창만 어두운 실루엣으로 덮는다.
import './photo.css';
import { tr } from '../i18n';
import type { RelicDef } from '../sim/types';

export const photoUrl = (r: RelicDef): string => `assets/photos/${r.id}.webp`;

/** lit이 아니면 실루엣이다. 나중에 lit 반을 붙이면 서서히 드러난다. */
export function photoCard(r: RelicDef, lit: boolean, cls = ''): HTMLElement {
  const card = document.createElement('div');
  card.className = `photo ${cls}${lit ? ' lit' : ''}`;
  for (const shade of [false, true]) {
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.loading = 'lazy';
    img.src = photoUrl(r);
    if (shade) img.className = 'photo-shade';
    card.append(img);
  }
  return card;
}

/** 방금 주운 사진: 화면에 툭 떨어져 서서히 드러난 뒤 위로 빠진다. 여럿이면 차례로 나온다. */
export class PhotoPop {
  private readonly wait: RelicDef[] = [];
  private busy = false;
  constructor(private readonly parent: HTMLElement) {}

  add(r: RelicDef): void { this.wait.push(r); this.next(); }

  private next(): void {
    const r = this.busy ? undefined : this.wait.shift();
    if (!r) return;
    this.busy = true;
    const box = document.createElement('div'), card = photoCard(r, false), name = document.createElement('b');
    box.className = 'photo-pop';
    box.setAttribute('role', 'status');
    name.textContent = tr(r.name);
    box.append(card, name);
    this.parent.append(box);
    setTimeout(() => card.classList.add('lit'), 700);
    setTimeout(() => { box.remove(); this.busy = false; this.next(); }, 4200);
  }
}
