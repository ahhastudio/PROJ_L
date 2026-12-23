import * as T from 'three';
import { CLASS_ORDER, type ClassId } from '../sim/types';
import { GAME_DATA } from '../sim/data';
import { beatSeconds, cutActProgress, cutInSeconds } from '../spectacle';
import { Stage } from '../render/scene';
import manifest from '../render/asset-manifest.json';
import { createMotionActor, preloadAssets, type ManifestEntry } from '../render/assets';
import { preloadBeasts } from '../render/prop-assets';
import { CUTIN_LAYER, CutInRenderer } from '../render/cut-in';
import { CUT_CLOCK, ScreenFx, srgbColor } from '../render/screen-fx';
import { CutBeam } from '../render/cut-beam';
import { unionPalette } from '../render/union-fx';
import { RELEASE_AFTER } from '../union-cinema';
import { GUARDIAN_ENTRY } from '../render/squad-cut';
import { BEASTS, BeastPack } from '../render/beasts';
import { AWAKEN_SECONDS, showGuardian } from '../render/unlocks';
import { LordScene } from '../render/ending/lord-scene';
import { ENDING } from '../ending-cinema';
import { MAKERS, setUnionArms } from '../render/skill-visuals';
import { fxTime } from '../render/toon-fx';
import { GUARDIANS } from '../ui/seals';
import { FieldMotion } from '../motion/field';
import { TEAM_SIDE } from '../chase';
import { cutFrames, frameScene } from './framing';
import { sample, track, type Board } from './tracks';

const tune = GAME_DATA.balance.spectacle;
export type Mode = 'solo'|'duo'|'trio'|'squad'|'awaken'|'ending';
export const durations = {
  solo: beatSeconds(4,tune), duo: cutInSeconds(2,tune), trio: cutInSeconds(3,tune),
  squad: cutInSeconds(4,tune), awaken: AWAKEN_SECONDS, ending: ENDING.sky - ENDING.hall,
};
export const beastsAt = (mode: Mode, at: number) =>
  mode === 'solo' || mode === 'awaken' || (mode === 'squad' && cutActProgress(4, at/1000) >= GUARDIAN_ENTRY);

export async function makeStage(canvas: HTMLCanvasElement) {
  const files = Object.fromEntries([...CLASS_ORDER,'demonLord'].map(cls=>[cls,manifest[cls as keyof typeof manifest]]));
  const data = document.getElementById('local-models')?.textContent;
  const models: Record<string,string> | undefined = data ? JSON.parse(data) : undefined;
  const [assets] = await Promise.all([
    preloadAssets({manifest:files as Record<string,ManifestEntry>,heroTimeoutMs:30000,
      fileUrl:models ? file=>models[file] : undefined}),
    preloadBeasts(models?.['beasts.glb']),
  ]);
  await assets.background;
  const stage = new Stage(canvas), cam = stage.camera;
  const sun = new T.DirectionalLight(0xfff1d9,2);
  sun.position.set(90,120,38);
  stage.scene.add(sun,new T.HemisphereLight(0xfff9ef,0xb58e88,1.5));
  const heroes = CLASS_ORDER.map(cls=>{
    const actor = createMotionActor(cls);
    const motion = cls==='archer'||cls==='sword' ? new FieldMotion(cls,actor) : undefined;
    actor.object.traverse(o=>{ if (!(o instanceof T.Sprite)) o.layers.enable(CUTIN_LAYER); });
    stage.origin.add(actor.object);
    return { cls, actor, motion };
  });
  const objects = heroes.map(h=>h.actor.object);
  const cut = new CutInRenderer(stage);
  if (!cut.guardiansReady) throw Error('신수 모델을 불러오지 못했어요');
  const screen = new ScreenFx(stage.renderer,stage.scene,cut.target,true);
  const s = screen.state;
  cut.view = s;
  const beam = new CutBeam(), size = new T.Vector2();
  let beamFor = '';
  const awake = new T.Scene(), pack = new BeastPack(true);
  awake.add(pack.group);
  let lord: LordScene | undefined;
  const attackAxis = new T.Quaternion();
  return {
    pick(x: number,y: number) { return screen.pick(cam,x,y); },
    draw(mode: Mode, cast: ClassId[], at: number, board: Board) {
      stage.resize();
      const t = at/1000, seconds = durations[mode]*t, tall = cam.aspect<1;
      fxTime.value = seconds;
      if (mode==='ending') {
        if (!lord) {
          const shot = MAKERS.union();
          setUnionArms(shot,CLASS_ORDER);
          lord = new LordScene(CLASS_ORDER,shot,attackAxis,true);
        }
        // 마왕성 진입 직전의 사선 추적 구도를 기준으로 잡는다.
        cam.position.set(TEAM_SIDE*38,11,38);
        cam.lookAt(tall?-7:0,1,-14);
        attackAxis.copy(cam.quaternion);
        lord.at(ENDING.hall+seconds,cam);
        frameScene(cam,sample(board.tracks[track('ending',tall,'camera')],at));
        stage.render(lord.scene);
        return;
      }
      if (mode==='awaken') {
        const cls = cast[0];
        cam.fov = Math.min(88,46*Math.max(1,1.24/cam.aspect));
        cam.updateProjectionMatrix();
        pack.setMembers([cls],[cls]);
        awake.background = new T.Color(BEASTS[cls].card);
        showGuardian(pack,cam,cls,seconds,AWAKEN_SECONDS,undefined,board);
        stage.render(awake);
        return;
      }
      const n = cast.length;
      const actors = cast.map(cls=>heroes.find(h=>h.cls===cls)!);
      const panels = n===1 || n===4 ? cast : [];
      const progress = cutActProgress(n,t);
      s.cutCount=n; s.cutProgress=progress; s.cutClock=seconds*CUT_CLOCK;
      s.cutOut = n===3 ? T.MathUtils.clamp(1-(durations[mode]-seconds)/tune.cutIn.snapSeconds,0,1) : 0;
      s.cutAppear.fill(0);
      cutFrames(screen.frames,board,cast,tall,at,panels,beastsAt(mode,at));
      try {
        actors.forEach(({cls,actor,motion},i)=>{
          s.cutColors[i].set(tune.colors[cls]);
          srgbColor(GUARDIANS[cls][1],s.squadLight[i]);
          s.cutAppear[i]=1;
          if (n===1) return;
          actor.sampleMotion(seconds,1,0,null);
          motion?.update(actor,0,1,0);
          actor.setCutPose(progress,i,n,seconds);
        });
        cut.render(actors.map(h=>h.actor.object),progress,objects,panels,s.squadHands,undefined,0,screen.frames);
      } finally {
        if (n>1) actors.forEach(({actor})=>actor.setCutPose(null));
      }
      screen.apply(0);
      stage.renderer.setClearColor(0x151724);
      stage.renderer.render(screen.mesh,cam);
      if (n===2) {
        const { renderer } = stage, id = CLASS_ORDER.filter(cls=>cast.includes(cls)).join('_');
        if (beamFor!==cast.join()) {
          beamFor = cast.join();
          beam.begin(unionPalette(id),[parseInt(tune.colors[cast[0]].slice(1),16),parseInt(tune.colors[cast[1]].slice(1),16)]);
        }
        renderer.getDrawingBufferSize(size);
        beam.shoot(cut,s,screen.frames[0].w,seconds-durations.duo+RELEASE_AFTER,seconds,size.x,size.y);
        const auto = renderer.autoClear;
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(beam.scene,beam.camera);
        renderer.autoClear = auto;
      }
    },
  };
}
