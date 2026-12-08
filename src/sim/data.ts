import type { Balance, ClassesData, GameData, MonsterDef, NodeDef, ZonesData } from './types';
import balance from '../data/balance.json';
import zones from '../data/zones.json';
import monsters from '../data/monsters.json';
import classes from '../data/classes.json';
import nodes from '../data/nodes.json';

export const GAME_DATA: GameData = {
  balance: balance as Balance,
  zones: zones as ZonesData,
  monsters: monsters as Record<string, MonsterDef>,
  classes: classes as ClassesData,
  nodes: nodes as NodeDef[],
};
