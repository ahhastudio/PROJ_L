// 합동기에서만 쓰는 전투 표정: 노려보기(glare), 눈에 힘주기(focus), 포효(roar). 눈은 한 번도 감지 않는다.
// 평소 얼굴 그림(face.ts)에서 볼·반창고만 남기고 눈썹·눈·입을 다시 그린다. 같은 표정도 손으로 다시 그린 듯 조금씩 다른
// 두세 장(BOIL)을 번갈아 써서 멈춰 있는 동안에도 선이 떨린다.
import * as THREE from 'three';
import type { ClassId } from '../sim/types';
import { DUO_SHOUT } from '../spectacle';
import type { BattlePose } from '../union-cinema';
import { FACES } from './face';
import { SQUAD_BEATS, squadSeconds, squadTurn } from './squad-cut';

export type { BattlePose };
/** 한 표정을 이루는 장 수(집중은 한 장, 포효는 석 장)와 1초에 넘기는 장 수. */
export const BOIL: Record<BattlePose, number> = { glare: 2, focus: 1, roar: 3 };
export const BOIL_RATE = 12;

/** 얼굴 컷인의 동작 진행 t에서 slot번째 용사의 표정. 발동 때부터 노려보던 얼굴에서 이어지고, 한 번 벌린 입은 다시 다물지 않는다. lead: 4인에서 먼저 포효하는 주인공의 칸. */
export function cutExpression(count: number, slot: number, t: number, lead = 0): BattlePose {
  // 4인은 주인공부터 한 바퀴 돌며 제 칸이 밝아지는 순간에 입을 벌린다
  if (count === 4) return squadSeconds(t) >= SQUAD_BEATS.roar[squadTurn(slot, lead)] - .02 ? 'roar' : 'glare';
  // 3인은 힘을 모아 주는 내내 이를 악물고, 컷인이 끝난 뒤 무기를 휘두르며 외친다(releaseFace)
  return count === 2 && t >= DUO_SHOUT ? 'roar' : 'glare';
}

const LOOK: Record<ClassId, { brow: string; eye: number; size: number; iris: string; mouth: number; jaw: number; lash?: boolean }> = {
  sword: { brow: '#5e3218', eye: 101, size: 1, iris: '#ff5a1f', mouth: 303, jaw: 1 },
  archer: { brow: '#8e3a1e', eye: 98, size: 1, iris: '#27c768', mouth: 303, jaw: .95, lash: true },
  mage: { brow: '#f1ece6', eye: 94, size: .9, iris: '#7a5cff', mouth: 292, jaw: .86 },
  priest: { brow: '#29212c', eye: 108, size: .97, iris: '#ffb21e', mouth: 304, jaw: .98 },
};
/** 함성의 입. lip: 윗입술 왼쪽 끝에서 시계 방향으로 도는 윤곽, teeth: 윗니 아래 끝의 높이(왼쪽, 가운데, 오른쪽), tongue: 혀의 자리와 반지름. */
interface Shout { lip: readonly (readonly number[])[]; teeth: readonly [number, number, number]; tongue: readonly [number, number, number, number]; }
const SHOUT: Partial<Record<ClassId, Shout>> = {
  // 검사: 한쪽 입꼬리를 치켜올리고 비스듬히 내지른다
  sword: { lip: [[-62, -24], [-52, -52, -26, -57, 4, -58], [38, -60, 68, -58, 82, -40], [99, -12, 103, 30, 85, 51], [60, 71, -54, 71, -78, 55], [-99, 34, -86, -2, -62, -24]], teeth: [-10, -21, -27], tongue: [2, 67, 56, 34] },
  // 궁수: 턱을 옆으로 당겨 찢어지게 외친다
  archer: { lip: [[-54, -40], [-30, -57, 30, -58, 58, -43], [82, -18, 99, 24, 88, 46], [68, 67, -60, 69, -82, 50], [-97, 26, -78, -18, -54, -40]], teeth: [-22, -27, -24], tongue: [0, 68, 58, 32] },
  // 성직자: 세로로 크게 벌린다
  priest: { lip: [[-62, -35], [-50, -57, 50, -57, 62, -35], [84, -4, 84, 38, 54, 59], [28, 71, -28, 71, -54, 59], [-84, 38, -84, -4, -62, -35]], teeth: [-16, -22, -16], tongue: [0, 66, 46, 38] },
};
const INK = '#26121d', PAPER = '#fffdf3';

/** 떨림: 같은 장은 늘 같은 자리로 어긋난다. */
const jitter = (seed: number, k: number): number => { const v = Math.sin(seed * 91.7 + k * 47.3) * 9631.7; return (v - Math.floor(v)) * 2 - 1; };

export function battleFace(sheet: THREE.Texture, cls: ClassId, pose: BattlePose, frame: number): THREE.CanvasTexture {
  const image = sheet.image as HTMLImageElement, look = LOOK[cls];
  const w = image.width / FACES.length, h = image.height;
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 768;
  const c = canvas.getContext('2d')!;
  c.scale(2, 2);
  c.drawImage(image, FACES.indexOf('fierce') * w, 0, w, h, 0, 0, 512, 384);
  c.clearRect(0, 0, 512, 244);
  c.clearRect(138, 244, 236, 140);
  // 예전 입꼬리의 점과 눈 그늘 자투리까지 지운다
  c.clearRect(104, 316, 304, 68);
  c.clearRect(129, 244, 256, 8);
  c.lineJoin = c.lineCap = 'round';
  let n = 0;
  const j = (amount: number): number => jitter(frame + 1, ++n) * amount;
  const fill = (color: string | CanvasGradient, line = 0): void => {
    c.fillStyle = color; c.fill();
    if (line) { c.lineWidth = line; c.strokeStyle = INK; c.stroke(); }
  };
  /** 가운데가 굵고 양 끝이 가는 붓선 */
  const stroke = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, thick: number, color = INK): void => {
    const nx = y1 - y0, ny = x0 - x1, l = Math.hypot(nx, ny) || 1, ox = nx / l * thick, oy = ny / l * thick;
    c.beginPath(); c.moveTo(x0, y0);
    c.quadraticCurveTo(cx + ox, cy + oy, x1, y1);
    c.quadraticCurveTo(cx - ox, cy - oy, x0, y0);
    c.closePath(); fill(color);
  };

  // ── 눈과 눈썹 ──
  for (const side of [-1, 1]) {
    c.save();
    c.translate(256, 178); c.scale(side, 1); c.translate(look.eye, 0); c.scale(look.size, look.size);
    const focused = pose === 'focus';
    if (focused) { c.translate(0, 3); c.scale(1, .86); }
    // 눈썹 아래로 드리운 그늘
    c.beginPath(); c.moveTo(-84, 22); c.quadraticCurveTo(-30, -20, 84, -74); c.quadraticCurveTo(92, 6, 40, 58); c.quadraticCurveTo(-40, 78, -84, 22); c.closePath();
    fill('rgba(122,34,44,.3)');
    const wide = pose === 'roar' ? 1 : 0;
    c.beginPath();
    // 위 눈꺼풀은 안쪽으로 내리꽂히는 곧은 선, 아래는 치켜 올라간 활
    c.moveTo(-62, 4 + 6 * wide + j(2));
    c.quadraticCurveTo(-8, -14 - 14 * wide, 62, -44 - 14 * wide + j(3));
    c.bezierCurveTo(78, -2, 52, 42 + 18 * wide, 6, 42 + 18 * wide + j(2));
    c.bezierCurveTo(-34, 42 + 14 * wide, -58, 26, -62, 4 + 6 * wide);
    c.closePath(); fill(PAPER);
    c.save(); c.clip();
    // 흰자 위로 떨어지는 눈꺼풀 그늘
    c.beginPath(); c.moveTo(-70, -10); c.lineTo(80, -64); c.lineTo(80, -30 - 8 * wide); c.quadraticCurveTo(0, 2 - 6 * wide, -70, 22); c.closePath(); fill('rgba(96,60,110,.4)');
    // 작아진 눈동자: 직업 색으로 타오르는 테
    const r = focused ? 21 : pose === 'roar' ? 20 : 25, x = -9 + j(1.6), y = 6 + 2 * wide + j(1.6);
    const glow = c.createRadialGradient(x, y + 4, 2, x, y, r);
    glow.addColorStop(0, PAPER); glow.addColorStop(.42, look.iris); glow.addColorStop(1, look.iris);
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); fill(glow, 7);
    c.beginPath(); c.ellipse(x, y, r * .3, r * (pose === 'roar' ? .36 : .5), 0, 0, Math.PI * 2); fill(INK);
    c.beginPath(); c.arc(x + 7, y - 9, 5.5, 0, Math.PI * 2); fill(PAPER);
    c.restore();
    // 굵은 위 눈꺼풀, 가는 아래 눈꺼풀
    c.beginPath(); c.moveTo(-72, 10 + 6 * wide); c.quadraticCurveTo(-8, -20 - 14 * wide, 72, -56 - 14 * wide);
    c.quadraticCurveTo(68, -30 - 10 * wide, 60, -34 - 14 * wide); c.quadraticCurveTo(-6, -4 - 12 * wide, -60, 14 + 6 * wide); c.closePath(); fill(INK);
    stroke(-50, 26 + 8 * wide, 6, 60 + 24 * wide, 64, 4, 3.4);
    if (look.lash) for (const k of [0, 1]) stroke(56, -40 - 12 * wide + 16 * k, 76, -56 + 14 * k, 98, -66 - 6 * wide + 26 * k, 4);
    // 눈 밑에 팽팽히 당겨진 살
    stroke(-34, 58 + 18 * wide, 10, 74 + 20 * wide, 46, 56 + 14 * wide + j(3), 2.6, 'rgba(96,28,38,.8)');
    if (wide) stroke(30, 84, 52, 76, 70, 58 + j(3), 2.4, 'rgba(96,28,38,.8)');
    // 홍채의 반사광이 짧게 십자로 뻗는다. 눈썹은 그 위에 그린다.
    if (focused) {
      c.save();
      c.translate(x + 9, y - 3);
      c.rotate(-.23);
      stroke(-31, 0, 0, -1, 37, 0, 4.2, PAPER);
      stroke(0, -17, 0, 0, 0, 19, 4.2, PAPER);
      c.beginPath(); c.arc(0, 0, 5, 0, Math.PI * 2); fill(PAPER);
      c.restore();
    }
    // 눈썹: 미간에서 눈을 누르고 바깥으로 치솟는다
    const press = focused ? 7 : pose === 'roar' ? 2 : 0;
    c.beginPath(); c.moveTo(-88, -2 + press + j(2));
    c.bezierCurveTo(-52, -22 + press, 22, -62, 92 + j(3), -108);
    c.bezierCurveTo(88, -76, 40, -42, -4, -24 + press);
    c.quadraticCurveTo(-50, -4 + press, -76, 20 + press);
    c.closePath(); fill(look.brow, 6.5);
    c.restore();
  }
  // 미간과 콧잔등의 주름
  c.save(); c.translate(256, 178);
  for (const side of [-1, 1]) {
    stroke(side * 9, -48, side * 3, -30, side * 12, -10 + j(2), 3.6);
    if (pose !== 'glare') stroke(side * 24, 22, side * 12, 30, side * 5, 28 + j(2), 3);
  }
  c.restore();

  // ── 입 ──
  c.save(); c.translate(256, look.mouth + j(1.4)); c.scale(look.jaw, look.jaw);
  // 마법사는 입을 벌리면 수염이 망가지므로, 외칠 때도 눈만 부릅뜨고 이를 악문다
  const shout = pose === 'roar' ? SHOUT[cls] : undefined;
  if (shout) {
    // 장마다 턱이 조금씩 더 벌어졌다 다물린다. 윗입술은 제자리에 있다
    c.translate(0, -56); c.rotate(.018 * j(1)); c.scale(1 + .02 * j(1), 1 - .035 + .035 * j(1)); c.translate(0, 56);
    const lips = (dy = 0): void => {
      const [from, ...curves] = shout.lip;
      c.beginPath(); c.moveTo(from[0], from[1] + dy);
      for (const [a, b, d, e, x, y] of curves) c.bezierCurveTo(a, b + dy, d, e + dy, x, y + dy);
      c.closePath();
    };
    // 붓으로 그은 윤곽: 턱 쪽이 굵고 윗입술은 가늘다
    c.strokeStyle = INK;
    lips(2.5); c.lineWidth = 14; c.stroke();
    lips(); c.lineWidth = 11; c.stroke();
    lips(); fill('#7a1426');
    c.save(); c.clip();
    // 목구멍의 어둠은 경계가 또렷한 한 덩어리
    c.beginPath(); c.moveTo(-130, -90); c.lineTo(130, -90); c.lineTo(112, 14); c.quadraticCurveTo(0, 66, -112, 14); c.closePath(); fill('#2e0612');
    const [tx, ty, tw, th] = shout.tongue;
    c.beginPath(); c.ellipse(tx, ty, tw, th, 0, 0, Math.PI * 2); fill('#cf3b49');
    c.beginPath(); c.ellipse(tx - 2, ty + 9, tw * .84, th * .84, 0, 0, Math.PI * 2); fill('#ef6a74');
    stroke(tx, ty - th * .5, tx + 2, ty - 2, tx, ty + 8, 2.6, '#b02a3a');
    // 윗니는 틈을 긋지 않은 하얀 띠 하나(송곳니는 그리지 않는다)
    const [left, mid, right] = shout.teeth;
    c.beginPath(); c.moveTo(-130, -90); c.lineTo(130, -90); c.lineTo(110, right); c.quadraticCurveTo(0, mid * 2 - (left + right) / 2, -110, left); c.closePath(); fill(PAPER, 4);
    // 윗입술이 이에 드리운 그늘
    c.clip(); lips(); c.lineWidth = 24; c.strokeStyle = 'rgba(96,60,110,.26)'; c.stroke();
    c.restore();
    // 입꼬리에 팽팽히 당겨진 살
    for (const side of [-1, 1]) {
      stroke(side * 92, -56, side * 114, -40, side * 116, -8 + j(3), 3.6);
      stroke(side * 104, 22, side * 110, 40, side * 96, 58 + j(2), 2.8);
    }
  } else {
    // 앙다문 이: 한쪽 입꼬리를 더 끌어올려 으르렁거린다
    const g = .86, up = 10;
    const lips = (): void => {
      c.beginPath(); c.moveTo(-86 * g, 12); c.bezierCurveTo(-50, -30, 40, -34, 88 * g, -14 - up + j(2));
      c.bezierCurveTo(100 * g, 4, 96 * g, 22, 78 * g, 28); c.bezierCurveTo(40, 22, -40, 24, -72 * g, 40);
      c.bezierCurveTo(-92 * g, 38, -98 * g, 24, -86 * g, 12); c.closePath();
    };
    lips(); fill(PAPER);
    c.save(); c.clip();
    stroke(-96, 25, 0, 0, 96, 6 - up * .6, 3.4);
    for (let i = -3; i <= 3; i++) stroke(i * 25 + j(1), -34, i * 26, 4, i * 25 - 2, 44, 2.6);
    c.beginPath(); c.moveTo(-96, 48); c.quadraticCurveTo(0, 16, 96, 34); c.lineTo(96, 60); c.lineTo(-96, 60); c.closePath(); fill('rgba(110,70,110,.32)');
    c.restore();
    lips(); c.lineWidth = 8.5; c.strokeStyle = INK; c.stroke();
    stroke(-104 * g, 4, -112 * g, 22, -98 * g, 44, 3.4);
    stroke(94 * g, -40 - up, 114 * g, -18, 104 * g, 18, 3.8);
  }
  c.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = sheet.flipY;
  texture.colorSpace = sheet.colorSpace;
  texture.anisotropy = 4;
  texture.repeat.set(FACES.length, 1);
  return texture;
}
