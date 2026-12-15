import type { FloodGrid } from './flood';

/** 습격 지형: 지역 미로 하나. 렌더러와 소품 정리가 읽는다. */
export interface RaidTerrain {
  theme: 'default' | 'snow' | 'autumn' | 'kingdom';
  seed: number;
  bearing: number;
  flood: FloodGrid;
}
