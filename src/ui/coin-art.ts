// 금화 그림: 먹선을 두른 도톰한 금화에 조는 얼굴이 새겨져 있다. 한 바퀴를 몇 장으로 미리 그려 두고 쓴다.

const FRAMES = 16;
/** 그림 한 장의 크기(px)와 그 안의 금화 반지름. */
const SIZE = 128;
const R = 50;
const INK = '#4a2408';

let frames: HTMLCanvasElement[] | null = null;

/** turn(라디안)만큼 돈 금화. (x, y)가 가운데, 반지름 r. */
export function drawCoin(g: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number): void {
  frames ??= Array.from({ length: FRAMES }, (_, i) => paint((i / FRAMES) * Math.PI));
  const k = ((turn / Math.PI) % 1 + 1) % 1;
  const s = (r / R) * SIZE;
  g.drawImage(frames[Math.floor(k * FRAMES) % FRAMES], x - s / 2, y - s / 2, s, s);
}

/** 앞을 보는 금화의 그림 주소(CSS 배경용). */
export function coinUrl(): string { return paint(0).toDataURL(); }

function paint(turn: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d')!;
  g.translate(SIZE / 2, SIZE / 2);
  const w = Math.max(0.06, Math.abs(Math.cos(turn)));       // 앞면의 가로 폭
  const edge = 13 * Math.sin(turn) * (Math.cos(turn) >= 0 ? 1 : -1);      // 옆면이 보이는 만큼
  const disc = (dx: number, r: number, color: string | CanvasGradient): void => {
    g.beginPath(); g.ellipse(dx, 0, r * w, r, 0, 0, Math.PI * 2); g.fillStyle = color; g.fill();
  };
  const slab = (grow: number, color: string): void => {
    disc(-edge / 2, R + grow, color); disc(edge / 2, R + grow, color);
    g.fillStyle = color;
    const a = Math.abs(edge) / 2;
    g.fillRect(-a, -(R + grow), a * 2, (R + grow) * 2);
  };
  slab(7, INK);
  slab(0, '#c9750f');
  // 앞면: 테 → 안쪽 홈 → 바탕
  g.save();
  g.translate(edge / 2, 0);
  const rim = g.createLinearGradient(-R * w, -R, R * w, R);
  rim.addColorStop(0, '#fff6b8'); rim.addColorStop(0.45, '#ffd23a'); rim.addColorStop(1, '#f09a1a');
  disc(0, R, rim);
  disc(0, R * 0.8, '#b9660c');
  const face = g.createLinearGradient(0, -R * 0.8, 0, R * 0.8);
  face.addColorStop(0, '#ffe066'); face.addColorStop(1, '#ffb422');
  g.save(); g.translate(1.5 * w, 2.5); disc(0, R * 0.75, face); g.restore();
  // 조는 얼굴
  g.scale(w, 1);
  g.strokeStyle = '#8f4c08'; g.lineWidth = 7; g.lineCap = 'round';
  const arc = (x: number, y: number, r: number): void => { g.beginPath(); g.arc(x, y, r, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); };
  arc(-16, -9, 11); arc(16, -9, 11);
  g.beginPath(); g.ellipse(0, 18, 6, 8, 0, 0, Math.PI * 2); g.fillStyle = '#8f4c08'; g.fill();
  // 빛 줄
  g.beginPath(); g.ellipse(0, 0, R, R, 0, 0, Math.PI * 2); g.clip();
  g.globalAlpha = 0.5; g.fillStyle = '#ffffff';
  g.rotate(0.6); g.fillRect(-34, -R * 1.2, 13, R * 2.4); g.fillRect(-16, -R * 1.2, 5, R * 2.4);
  g.restore();
  return c;
}
