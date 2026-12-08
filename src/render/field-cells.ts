// 들판 칸 불러오기 범위(순수 함수). MonsterView가 초점 칸이 바뀔 때만 칸을 채우므로,
// 그 칸 안 어느 자리에 초점이 있어도 reach가 닿는 칸을 모두 덮도록 칸 경계 기준으로 넓힌다.

export interface CellRange { x0: number; x1: number; y0: number; y1: number; }

/** 칸 (cx, cy) 안 모든 자리에서 reach(m) 안에 드는 칸 범위(양 끝 포함). */
export function cellLoadRange(cx: number, cy: number, cellSize: number, reach: number): CellRange {
  return {
    x0: Math.floor((cx * cellSize - reach) / cellSize),
    x1: Math.floor(((cx + 1) * cellSize + reach) / cellSize),
    y0: Math.floor((cy * cellSize - reach) / cellSize),
    y1: Math.floor(((cy + 1) * cellSize + reach) / cellSize),
  };
}
