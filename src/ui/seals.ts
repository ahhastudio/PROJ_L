import { CLASS_ORDER, type ClassId } from '../sim/types';

export const GUARDIANS = {
  sword: ['White Tiger', '#f8f6ef', 'M-13 -12L-5 -9L0 -11L5 -9L13 -12L11 2L6 10L0 13L-6 10L-11 2ZM-10 -2L-3 0L-5 3ZM10 -2L3 0L5 3ZM-2 -10L0 -3L2 -10ZM-3 5L0 9L3 5Z'],
  archer: ['Azure Dragon', '#53cbff', 'M-14 -11L-3 -7L6 -14L4 -8L14 -10L8 -5L12 2L7 2L2 12L-8 10L-12 5L-4 1L-5 -4ZM-3 -4L1 0L5 -3ZM-7 5L-6 8L-3 5Z'],
  mage: ['Vermilion Bird', '#ff8246', 'M-14 -10L-3 -3L0 -13L5 -7L3 -3L14 -10L10 0L4 3L8 5L0 13L-8 5L-4 3L-10 0ZM0 8L3 1L0 3L-3 1Z'],
  priest: ['Black Tortoise', '#61edc0', 'M-3 -8Q0 -17 3 -8L9 -9L13 -6L9 -3L9 4L13 9L7 10L4 8L0 14L-4 8L-7 10L-13 9L-9 4L-9 -3L-13 -6L-9 -9ZM-6 -3L0 -7L6 -3L6 4L0 7L-6 4ZM-4 -2L0 -4L4 -2L4 3L0 5L-4 3Z'],
} as const;

/** 지도와 마왕의 결계가 같은 순서와 문양을 쓴다. */
export function drawSeals(g: CanvasRenderingContext2D, x: number, y: number, radius: number, awake: readonly ClassId[]): void {
  CLASS_ORDER.forEach((cls, i) => {
    const [, color, shape] = GUARDIANS[cls], lit = awake.includes(cls);
    g.save();
    g.translate(x + radius * (i - 1.5) * 2.32, y);
    g.scale(radius / 20, radius / 20);
    g.beginPath(); g.arc(0, 0, 20, 0, 2 * Math.PI);
    g.fillStyle = '#23152f'; g.fill();
    g.strokeStyle = lit ? color : '#9c8295'; g.lineWidth = 3;
    if (lit) { g.shadowColor = color; g.shadowBlur = radius * .45; }
    g.stroke();
    g.fillStyle = lit ? color : '#917d90';
    g.fill(new Path2D(shape), 'evenodd');
    g.restore();
  });
}

/** 각성한 방위마다 한 줄기씩 뻗는 균열. */
export function cracks(g: CanvasRenderingContext2D, x: number, y: number, r: number, awake: readonly ClassId[]): void {
  CLASS_ORDER.forEach((cls, i) => {
    if (!awake.includes(cls)) return;
    g.save(); g.translate(x, y); g.rotate(i * Math.PI / 2 + .72);
    g.scale(r / 100, r / 100);
    g.strokeStyle = GUARDIANS[cls][1]; g.lineWidth = 2.6;
    g.stroke(new Path2D('M0 99L-4 80L6 71L-2 54L10 33L5 13M6 71L22 67L27 59M-2 54L-19 48'));
    g.restore();
  });
}
