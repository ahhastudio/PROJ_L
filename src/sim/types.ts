export type ClassId = 'sword' | 'archer' | 'mage' | 'priest';
export const CLASS_ORDER: ClassId[] = ['sword', 'archer', 'mage', 'priest'];

export interface Balance {
  roadLength: number; roadHalf: number; laneConverge: number;
  minChargeMult: number; launchGap: number; simHz: number; maxRunSimSeconds: number;
  baseHp: number; baseGold: number; hpGrowthPerMeter: number; goldExponent: number;
  bestBonusPerMeter: number; cleanupSeconds: number; fireArrowRadius: number;
  fastForward: { normalWindow: number; targetSeconds: number; slowAfterSeconds: number; slowBoost: number };
  raid: { startMin: number; startMax: number; walkSpeed: number; failLine: number;
          rewardMult: number; countBase: number; countPerRaid: number; hpFactors: number[] };
}
export interface ZoneDef { id: string; name: string; from: number; to: number; density: number; types: string[]; }
export interface ZonesData { zones: ZoneDef[]; gatekeepers: number[]; barrierAt: number; demonLordAt: number; }
export interface MonsterDef { name: string; hpMult: number; goldMult: number; radius: number; undead: boolean; blocksRoad: boolean; }
export interface ClassesData {
  common: { chargeTime: number; sway: number; flightSpeed: number; goldMult: number };
  sword: { power: number; halfWidth: number };
  archer: { power: number; halfWidth: number; pierceKeep: number };
  mage: { power: number; halfWidth: number; radius: number; pierce: number };
  priest: { reach: number; powerSave: number; undeadDps: number };
}
export interface Effect { stat: string; op: 'add' | 'mul' | 'set'; value: number; }
export type Branch = ClassId | 'combo' | 'common' | 'lazy';
export interface NodeDef {
  id: string; name: string; desc: string; branch: Branch; pos: [number, number];
  requires: string[];          // 이 중 하나라도 레벨 1 이상이면 구매 가능. 빈 배열이면 처음부터 가능
  maxLevel: number; baseCost: number; costGrowth: number; effects: Effect[];
}
export interface GameData { balance: Balance; zones: ZonesData; monsters: Record<string, MonsterDef>; classes: ClassesData; nodes: NodeDef[]; }

export interface PartyStats {
  active: ClassId[];           // CLASS_ORDER 순서, 정리 중인 직업 제외
  chargeTime: number; sway: number; flightSpeed: number; goldMult: number; autoFire: boolean;
  sword: { power: number; halfWidth: number };
  archer: { power: number; halfWidth: number; pierceKeep: number };
  mage: { power: number; halfWidth: number; radius: number; pierce: number };
  priest: { reach: number; powerSave: number; undeadDps: number };
  combo: { holyBlade: number; fireArrow: number; shatter: number };
}
export interface Monster {
  id: number; type: string; d: number; x: number; hp: number; maxHp: number; gold: number;
  radius: number; undead: boolean; blocksRoad: boolean; alive: boolean; burned: boolean;
}
export interface Projectile {
  id: number; cls: 'sword' | 'archer' | 'mage'; d: number; x: number; laneX: number;
  power: number; pierceLeft: number; skipUntilD: number; alive: boolean;
}
export type SimEvent =
  | { type: 'launch'; cls: ClassId; projId: number }
  | { type: 'sanctuary'; reach: number }
  | { type: 'hit'; projId: number; monsterId: number; damage: number }
  | { type: 'explode'; projId: number; d: number; x: number; radius: number }
  | { type: 'kill'; monsterId: number; gold: number; by: ClassId }
  | { type: 'projEnd'; projId: number; d: number; x: number }
  | { type: 'raidBreach' }
  | { type: 'finished' };
export interface Launch { aimX: number; chargeRatio: number; }   // aimX: -1..1 (흔들림 반영 후), chargeRatio: 0..1
export interface RunResult { distance: number; kills: number; gold: number; demonLordKilled: boolean; }
export interface Progress {
  version: 1; gold: number; levels: Record<string, number>; bestDistance: number; runs: number;
  raidsCleared: number; raidPending: boolean;
  cleanup: { classes: ClassId[]; remaining: number };
  demonLordDefeated: boolean;
}
