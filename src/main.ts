// 게으른 용사 진입점.
// 지금은 정지 장면만 보여준다: ?scene=yard|meadow|forest|waste|castle|sanctuary (없으면 yard).
// 게임 흐름은 이후 태스크에서 이 자리를 대신한다.
import { GAME_DATA } from './sim/data';
import { CameraRig } from './render/camera';
import { Stage } from './render/scene';
import { World } from './render/world';

interface SceneSetup { follow: number | null; sanctuary: number; }

const SCENES: Record<string, SceneSetup> = {
  yard: { follow: null, sanctuary: 0 },
  meadow: { follow: 600, sanctuary: 0 },
  forest: { follow: 2500, sanctuary: 0 },
  waste: { follow: 5500, sanctuary: 0 },
  castle: { follow: 9600, sanctuary: 0 },
  sanctuary: { follow: null, sanctuary: 150 },
};

declare global {
  interface Window { __sceneReady?: boolean; }
}

function start(): void {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const name = new URLSearchParams(location.search).get('scene') ?? 'yard';
  const setup = SCENES[name];
  if (!setup) throw new Error(`알 수 없는 장면: ${name}`);

  const stage = new Stage(canvas);
  const world = new World(stage, GAME_DATA);
  const rig = new CameraRig(stage);
  world.setSanctuary(setup.sanctuary, 1);

  const pose = (dt: number) => {
    if (setup.follow === null) rig.setYard(0);
    else rig.follow(setup.follow, 0, dt);
    rig.update(dt);
  };
  pose(100);                     // 첫 프레임부터 자리 잡은 상태로

  let last = performance.now();
  let frames = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    pose(dt);
    world.update(rig.focusD);
    stage.render();
    if (++frames === 3) window.__sceneReady = true;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start();
