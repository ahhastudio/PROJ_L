import './ui/ink.css';
import './ui/battle.css';
import { Game, type PreviewScene } from './game';
import { preloadAssets } from './render/assets';
import { preloadProps } from './render/prop-assets';
import { preloadCat } from './render/yard-cat';
import { temporaryStorage } from './save/save';
import type { ClassId } from './sim/types';
import { ActionPreview, UnionInk, type PreviewStyle } from './ui/union-ink';
import './ui/attack-ink.js';

export async function playBattle(kind: PreviewScene, cast: ClassId[],
                                 canvas: HTMLCanvasElement, ui: HTMLElement, done: () => void, guardians = 5, style: PreviewStyle = 'action') {
  void preloadCat().catch(() => {});
  const [assets] = await Promise.all([preloadAssets(), preloadProps()]);
  await Promise.race([assets.background, new Promise(resolve => setTimeout(resolve, 8000))]);
  const touch = matchMedia('(pointer: coarse)').matches;
  const teamInk = kind !== 'attack' || style === 'off' ? undefined
    : style === 'speech' && cast.length > 1 ? new UnionInk(ui, cast)
    : new ActionPreview(ui, cast, style !== 'lines');
  const game = new Game(canvas, ui, temporaryStorage(), { touch, shot: false, fullTest: true, teamInk });
  await game.rehearse();
  game.playPreview(kind, cast, done, guardians);
}
