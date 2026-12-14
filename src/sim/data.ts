import type { Balance, ClassesData, GameData, LandmarkDef, MonsterDef, NodeDef, RaidMapDef, RelicDef, SectorDef, UnionDef, WonderDef, ZonesData } from './types';
import balance from '../data/balance.json';
import zones from '../data/zones.json';
import monsters from '../data/monsters.json';
import classes from '../data/classes.json';
import nodes from '../data/nodes.json';
import sectors from '../data/sectors.json';
import unions from '../data/unions.json';
import wonders from '../data/wonders.json';
import landmarks from '../data/landmarks.json';
import relics from '../data/relics.json';
import raidMaps from '../data/raid-maps.json';

export const GAME_DATA: GameData = {
  balance: balance as unknown as Balance,
  zones: zones as ZonesData,
  monsters: monsters as Record<string, MonsterDef>,
  classes: classes as ClassesData,
  nodes: nodes as NodeDef[],
  sectors: sectors as SectorDef[],
  landmarks: landmarks as LandmarkDef[],
  unions: unions as UnionDef[],
  wonders: wonders as WonderDef[],
  relics: relics as RelicDef[],
  raidMaps: raidMaps as RaidMapDef[],
};
