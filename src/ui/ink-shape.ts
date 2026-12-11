// 손으로 그린 듯 살짝 삐뚤한 동그라미(순수 계산).

/** 반지름 r의 삐뚤한 원의 점들(중심 0). seed가 같으면 늘 같다. */
export function wobbly(r: number, seed: number, amount = 0.03, n = 24): { x: number; y: number }[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + amount * (Math.sin(a * 2 + seed * 1.7) * 0.6 + Math.sin(a * 3 + seed * 2.9) * 0.4);
    return { x: Math.cos(a) * r * k, y: Math.sin(a) * r * k };
  });
}

/** 점들을 부드럽게 잇는 닫힌 SVG 길. */
export function closedPath(p: readonly { x: number; y: number }[]): string {
  const f = (v: number): string => v.toFixed(2);
  const mid = (i: number): string => { const a = p[i % p.length], b = p[(i + 1) % p.length]; return `${f((a.x + b.x) / 2)} ${f((a.y + b.y) / 2)}`; };
  let d = `M${mid(p.length - 1)}`;
  for (let i = 0; i < p.length; i++) d += `Q${f(p[i].x)} ${f(p[i].y)} ${mid(i)}`;
  return `${d}Z`;
}
