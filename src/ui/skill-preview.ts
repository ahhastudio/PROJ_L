import { CLASS_ORDER, type ClassId, type NodeDef } from '../sim/types';

const tint = { sword: '#8cdeff', archer: '#94f67e', mage: '#ff8649', priest: '#ffe573' };
const pairs: Record<string, ClassId[]> = {
  holy: ['sword', 'priest'], shatter: ['sword', 'mage'], fire: ['archer', 'mage'],
};

export function previewMembers(node: NodeDef, team: readonly ClassId[] | null): readonly ClassId[] {
  if (team) return team;
  const pair = node.id.match(/^combo_(holy|shatter|fire)/);
  if (pair) return pairs[pair[1]];
  if (node.id === 'lazy_barrage' || node.id === 'lazy_autofire') return ['sword'];
  return CLASS_ORDER.filter(c => node.branch === c && !node.id.endsWith('_unlock'));
}

/** 미리보기 선택 또는 첫 구매 직후에 지도 위에 짧게 그린다. 전투 시뮬레이션이나 클릭을 점유하지 않는다. */
export function previewSkill(parent: HTMLElement, node: NodeDef, team: readonly ClassId[] | null): void {
  parent.querySelector('.skill-preview')?.remove();
  const members = previewMembers(node, team);
  if (!members.length) return;
  const card = document.createElement('div'), screen = document.createElement('canvas');
  card.className = 'skill-preview';
  screen.width = 600; screen.height = 124;
  const g = screen.getContext('2d')!;
  for (const c of members) {
    const face = document.createElement('span');
    face.className = 'portrait portrait-' + c;
    card.append(face);
  }
  card.append(node.name, screen);
  parent.append(card);
  const start = performance.now();
  const draw = (now: number) => {
    if (!card.isConnected) return;
    const t = (now - start) / 1000;
    if (t > 1.65) { card.remove(); return; }
    g.clearRect(0, 0, 600, 124);
    const shots = node.id === 'lazy_barrage' || node.id === 'lazy_autofire' ? 2 : 1;
    for (let i = 0; i < shots; ++i) {
      const p = Math.min(1, Math.max(0, (t - i * .32) / .88)), x = 38 + p * 460;
      if (!p) continue;
      members.forEach((c, index) => {
        const a = (index - (members.length - 1) / 2) * 29;
        g.save();
        g.strokeStyle = g.shadowColor = tint[c];
        g.lineWidth = 7; g.shadowBlur = 10; g.fillStyle = '#fffbea';
        g.beginPath(); g.moveTo(0, 62 + a);
        g.quadraticCurveTo(x * .65, 62 + a, x, 62 + a * (1 - p)); g.stroke();
        g.translate(x, 62 + a * (1 - p));
        g.beginPath();
        if (c === 'sword') {
          g.moveTo(-22, -49); g.quadraticCurveTo(62, 0, -22, 49); g.quadraticCurveTo(20, 0, -22, -49);
        } else if (c === 'archer') {
          g.moveTo(-25, -16); g.lineTo(20, 0); g.lineTo(-25, 16); g.lineTo(-14, 0); g.closePath();
        } else if (c === 'mage') g.arc(0, 0, 20, 0, Math.PI * 2);
        else { g.ellipse(0, 0, 12, 44, 0, 0, Math.PI * 2); }
        g.stroke(); g.fill(); g.restore();
      });
      if (p === 1) {
        const k = Math.min(1, (t - i * .32 - .88) / .4);
        g.save(); g.globalAlpha = 1 - k; g.translate(x, 62); g.fillStyle = '#fff1a3';
        for (let j = 0; j < 12; j++) { g.rotate(Math.PI / 6); g.fillRect(6 + 62 * k, -4, 34, 8); }
        g.restore();
      }
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
