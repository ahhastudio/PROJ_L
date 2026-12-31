import './ui/ink.css';
import './ui/battle.css';
import { Game, type PreviewScene } from './game';
import { preloadAssets } from './render/assets';
import { preloadProps } from './render/prop-assets';
import { preloadCat } from './render/yard-cat';
import { temporaryStorage } from './save/save';
import type { ClassId } from './sim/types';
import { ActionPreview, type PreviewStyle } from './ui/union-ink';
import './ui/attack-ink.js';
import { ChasePreview } from './chase-preview';

export async function playBattle(kind: PreviewScene, cast: ClassId[],
                                 canvas: HTMLCanvasElement, ui: HTMLElement, done: () => void, guardians = 5, style: PreviewStyle = 'action', chaseCamera = false) {
  void preloadCat().catch(() => {});
  const [assets] = await Promise.all([preloadAssets(), preloadProps()]);
  await Promise.race([assets.background, new Promise(resolve => setTimeout(resolve, 8000))]);
  const touch = matchMedia('(pointer: coarse)').matches;
  const teamInk = kind === 'attack' && style === 'action' ? new ActionPreview(ui, cast) : undefined;
  const chase = chaseCamera ? new ChasePreview(ui) : undefined;
  const game = new Game(canvas, ui, temporaryStorage(), { touch, shot: false, fullTest: true, teamInk, chase });
  await game.rehearse();
  game.playPreview(kind, cast, done, guardians);
}
