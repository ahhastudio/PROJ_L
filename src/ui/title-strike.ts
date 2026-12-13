// 타이틀 그림의 1280×720 기준 좌표. 손에서 검끝까지 빛이 번진 뒤 균열을 거슬러 성에 닿는다.
type Context = CanvasRenderingContext2D;
type Point = readonly [number, number];
const HAND: Point = [793, 456], GEM: Point = [825, 499], TIP: Point = [946, 683];
const GATE: Point = [1182, 290], CASTLE: Point = [1182, 272];
const LAUNCH = .32, IMPACT = .93, WHITE = 1.29, END = 1.58;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const tau = 2 * Math.PI;
const ink = '#381627';

export type StrikeSound = 'sword' | 'blast';

function glow(c: Context, [x, y]: Point, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, '#fffde8');
  g.addColorStop(.28, color + 'db');
  g.addColorStop(1, color + '00');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
}

function burst(c: Context, [x, y]: Point, r: number, rays: number, fill: string, angle = 0, inner = .45) {
  c.beginPath();
  for (let i = 0; i < 2 * rays; i++) {
    const a = angle + Math.PI * i / rays;
    const length = r * (i % 2 ? inner : .9 + .1 * Math.cos(i * 4));
    c.lineTo(x + Math.cos(a) * length, y + Math.sin(a) * length);
  }
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}

function ring(c: Context, [x, y]: Point, r: number, height: number, width: number, color: string) {
  c.lineWidth = width;
  c.strokeStyle = color;
  c.beginPath();
  c.ellipse(x, y, r, r * height, -.05, 0, tau);
  c.stroke();
}

// 잠결에 숨을 한 번 내뱉고 손에 힘이 들어가는 박자에 검풍을 낸다.
function sleepySwing(c: Context, t: number) {
  const breath = Math.sin(Math.PI * clamp(t / .48));
  c.save();
  c.translate(751, 332);
  c.rotate(.31);
  c.globalAlpha = clamp(breath * 3);
  c.fillStyle = ink;
  c.beginPath();
  c.ellipse(0, 1, 9, 2 + 5 * breath, 0, 0, tau);
  c.fill();
  c.fillStyle = '#f89677';
  c.beginPath();
  c.ellipse(0, 4 * breath, 5 * breath, 2 * breath, 0, 0, tau);
  c.fill();
  c.restore();

  const puff = clamp((t - .17) / .42);
  if (puff > 0 && puff < 1) {
    c.save();
    c.translate(740 - 68 * puff, 331 - 22 * puff * puff);
    c.scale(.25 + puff, .25 + puff);
    c.globalAlpha = 1 - puff ** 2;
    c.beginPath();
    c.moveTo(29, 6);
    c.quadraticCurveTo(20, 5, 11, 10);
    c.bezierCurveTo(4, 17, -7, 16, -10, 10);
    c.bezierCurveTo(-29, 9, -25, -13, -13, -12);
    c.bezierCurveTo(-7, -24, 11, -17, 10, -7);
    c.quadraticCurveTo(20, 3, 29, 6);
    c.fillStyle = '#fffde9'; c.strokeStyle = '#58372e'; c.lineWidth = 2.2;
    c.fill(); c.stroke();
    c.restore();
  }
  const grip = Math.sin(Math.PI * clamp((t - .13) / .27));
  if (grip <= 0) return;
  c.save();
  c.translate(...HAND);
  c.globalAlpha = grip;
  c.lineWidth = 3;
  c.lineCap = 'round';
  for (const a of [-1, -.53, -.07, 2.22, 2.67]) {
    c.beginPath();
    c.moveTo(34 * Math.cos(a), 34 * Math.sin(a));
    c.lineTo((34 + grip * 21) * Math.cos(a), (34 + grip * 21) * Math.sin(a));
    c.strokeStyle = ink;
    c.stroke();
  }
  c.restore();
}

function charge(c: Context, t: number) {
  const p = clamp(t / LAUNCH), power = Math.sin(p * Math.PI / 2);
  c.globalAlpha = power * (1 - clamp((t - LAUNCH) / .22));
  glow(c, HAND, 62, '#ffb52b');
  glow(c, GEM, 85 * power, '#ff8116');
  burst(c, GEM, 46 * power, 4, '#fff9c1', t * 3, .13);
  for (let i = 0; i < 10; i++) {
    const a = i * 2.4 + p * .4, d = (1 - p) * (75 + i * 5) + 12;
    burst(c, [GEM[0] + Math.cos(a) * d, GEM[1] + Math.sin(a) * d], 6, 4, '#fffcd6', a);
  }
  // 빛은 검에 그려진 파란 면을 타고 내려간다.
  const u = clamp((t - .13) / .19);
  c.save();
  c.translate(...GEM);
  c.rotate(-.58);
  const grad = c.createLinearGradient(0, 0, 0, 220);
  grad.addColorStop(0, '#fffde5');
  grad.addColorStop(.8, '#84faff');
  grad.addColorStop(1, '#fff');
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = grad;
  c.beginPath();
  c.moveTo(-25, 16);
  c.lineTo(-22, 180 * u);
  c.lineTo(0, 220 * u);
  c.lineTo(24, 180 * u);
  c.lineTo(25, 16);
  c.fill();
  c.restore();
  glow(c, [GEM[0] + 121 * u, GEM[1] + 184 * u], 67, '#50e6ff');
}

function surge(c: Context, time: number) {
  const p = clamp(time / (IMPACT - LAUNCH));
  // 검끝과 성문을 잇는 직선 위에서 원근에 따라 이동량만 바꾼다.
  const head = p * (1.55 - .55 * p);
  const at = (u: number): Point => [
    TIP[0] + u * (GATE[0] - TIP[0]),
    TIP[1] + u * (GATE[1] - TIP[1]),
  ];
  const kick = clamp(time / .27);
  if (kick < 1) {
    c.globalAlpha = 1 - kick;
    glow(c, TIP, 170, '#43dcff');
    burst(c, TIP, 165 * Math.sqrt(kick), 13, '#fffde1', .2, .23);
    ring(c, TIP, 30 + 182 * kick, .23, 10 * (1 - kick), '#fcffff');
  }
  // 원근에 맞춰 줄어드는 꼬리와 지면에서 솟는 파편.
  c.lineCap = 'round';
  const fade = 1 - clamp((time - (IMPACT - LAUNCH)) / .28);
  for (const [color, width, alpha] of [['#035391', 43, .75], ['#16dcff', 34, 1], ['#ffffd8', 15, 1]] as const) {
    for (let n = 0; n < head; n += .02) {
      const strength = Math.max(.14, 1 - (head - n) * 2.4);
      c.globalAlpha = alpha * fade * strength;
      c.lineWidth = width * (1 - .86 * n) * strength;
      c.beginPath(); c.moveTo(...at(n)); c.lineTo(...at(Math.min(head, n + .021))); c.stroke();
    }
  }
  for (let i = 0; i < 40; i++) {
    const age = (time - i / 40 * (IMPACT - LAUNCH)) / .38;
    if (age < 0 || age >= 1) continue;
    const k = i / 40, [x, y] = at(k * (1.55 - .55 * k)), size = 1 - i / 50;
    const dx = (i % 2 ? -1 : 1) * age * (42 + i % 7 * 14) * size;
    const dy = age * (age * 204 - 155 - 16 * (i % 4)) * size;
    c.globalAlpha = 1 - age;
    burst(c, [x + dx, y + dy], 8 * size, 4, i % 3 ? '#fffde4' : '#763728', i + age * 6, .63);
  }
  const [x, y] = at(head), r = 1 - .66 * p;
  c.globalAlpha = fade;
  glow(c, [x, y], 122 * r, '#4cdbff');
  // 검풍의 앞쪽이 낫 모양으로 일어선다.
  c.save();
  c.translate(x, y); c.scale(r, r);
  c.beginPath();
  c.moveTo(-71, -152);
  c.quadraticCurveTo(53, -118, 7, 6);
  c.quadraticCurveTo(11, -98, -71, -152);
  c.fillStyle = '#ffffec'; c.strokeStyle = '#36dfff'; c.lineWidth = 6;
  c.stroke(); c.fill();
  c.restore();
  burst(c, [x, y], 77 * r, 8, '#fffefa', p * 2, .22);
}

function explosion(c: Context, seconds: number) {
  const [x, y] = CASTLE;
  const p = clamp(seconds / (END - IMPACT));
  const spread = 1 - (1 - p) ** 4;
  c.globalAlpha = 1;
  glow(c, CASTLE, 235, '#ffaf38');
  ring(c, CASTLE, 30 + 248 * spread, .3, 10 * (1 - p), '#fff5c8');
  burst(c, CASTLE, 96 + 90 * Math.sin(Math.PI * Math.sqrt(p)), 16, '#ff6b22', .08, .33);
  burst(c, CASTLE, 90 + 78 * Math.sin(Math.PI * Math.sqrt(p)), 16, '#ffdf51', .08, .38);
  // 한 덩어리의 먹선 안에서 불꽃이 부풀고, 위쪽으로 솟는다.
  for (const [pad, color] of [[6, ink], [2, '#be3520'], [-5, '#ff8522'], [-14, '#ffe06a']] as const) {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4, d = (36 + 16 * Math.cos(i * 5)) * spread;
      const cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d - p * (38 + i * 5);
      const r = (28 + (i % 5) * 4) * spread + pad;
      if (r > 0) { c.moveTo(cx + r, cy); c.arc(cx, cy, r, 0, tau); }
    }
    c.fill();
  }
  glow(c, [x, y - 25 * p], 120, '#fff364');
  burst(c, CASTLE, 110 * (1 - p), 10, '#fffce1', -.1, .46);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const radius = (112 + i % 7 * 18) * spread;
    const dx = radius * Math.cos(a), dy = radius * Math.sin(a) - 135 * p + p * p * 170;
    burst(c, [x + dx, y + dy], (i % 4 + 3) * (1 - .6 * p), 4, i % 2 ? ink : '#fffddd', a + p * 7, .62);
  }
}

/** 타이틀과 같은 좌표계에서만 그린다. 발사와 폭발은 게임의 프레임 시간으로 동기화한다. */
export class TitleStrike {
  private readonly ctx: Context | null;
  private readonly rate: number;
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private readonly art: HTMLElement, fresh: boolean) {
    this.rate = fresh ? 1 : 1.45;
    if (this.reduced) { this.ctx = null; return; }
    const canvas = document.createElement('canvas');
    canvas.className = 'title-strike';
    canvas.width = 1920; canvas.height = 1080;
    canvas.setAttribute('aria-hidden', 'true');
    art.append(canvas);
    this.ctx = canvas.getContext('2d');
    this.ctx?.scale(1.5, 1.5);
  }

  frame(before: number, now: number, shake: number, sound?: (key: StrikeSound) => void): number {
    if (this.reduced) return clamp(now / .4);
    const t = now * this.rate, last = before * this.rate;
    if (last < LAUNCH && t >= LAUNCH) sound?.('sword');
    if (last < IMPACT && t >= IMPACT) sound?.('blast');
    const c = this.ctx;
    if (c) {
      c.clearRect(0, 0, 1280, 720);
      if (t < LAUNCH + .22) charge(c, t);
      if (t < .59) sleepySwing(c, t);
      if (t >= LAUNCH && t < IMPACT + .28) surge(c, t - LAUNCH);
      if (t >= IMPACT) explosion(c, t - IMPACT);
    }
    const recoil = (at: number) => t < at ? 0 : Math.exp(-13 * (t - at)) * Math.cos(66 * (t - at));
    const kick = shake * (.48 * recoil(LAUNCH) + recoil(IMPACT));
    // 가로로 긴 화면은 검끝을 먼저 잡은 뒤 검풍을 따라 위쪽 성으로 올라간다.
    const focus = clamp(t / LAUNCH) * (1 - clamp((t - LAUNCH) / (IMPACT - LAUNCH)));
    const pan = Math.min(0, window.innerHeight - .5625 * window.innerWidth) * .4 * focus;
    const zoom = 1 + .07 * clamp(t / END) ** 2;
    this.art.style.transform = `translate(${-.52 * kick}%, calc(${pan}px + ${.61 * kick}%)) scale(${zoom})`;
    return clamp((t - WHITE) / (END - WHITE));
  }
}
