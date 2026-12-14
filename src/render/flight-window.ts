// 작은 창: 날아가던 기술 하나를 화면 한쪽의 작은 창에서 이어 보여 준다(연속공격).
// 창마다 카메라·몬스터·소품·이펙트를 따로 갖고, 본 화면이 그려진 뒤 그 자리에 세계를 한 번 더 그린다.
import { insetRect, type Rect } from '../barrage';
import type { GameData, Monster } from '../sim/types';
import { CameraRig, type CameraTuning } from './camera';
import { Effects } from './effects';
import { MonsterView } from './monster-view';
import type { PropField } from './props';
import type { Stage } from './scene';
import type { World } from './world';

/** 작은 창에서 자세히 보이는 몬스터 수. */
const DETAIL = 70;

export class FlightWindow {
  readonly stage: Stage;
  readonly rig: CameraRig;
  readonly view: MonsterView;
  readonly effects: Effects;
  /** 지금 기술을 보여 주고 있다 */
  busy = false;
  private readonly props: PropField;
  private readonly frame = document.createElement('div');
  rect: Rect = { x: 0, y: 0, w: 0, h: 0 };

  constructor(private readonly main: Stage, private readonly world: World, data: GameData, tuning: CameraTuning, private readonly uiRoot: HTMLElement, private readonly slot: number) {
    this.stage = main.layer(true);
    this.rig = new CameraRig(this.stage, tuning);
    this.view = new MonsterView(this.stage, data, world, DETAIL);
    this.effects = new Effects(this.stage, this.rig, world, this.view);
    this.props = world.extraProps(this.stage);
    this.stage.origin.visible = false;
    this.frame.className = 'flight-window';
    this.frame.style.cssText = 'position:absolute;pointer-events:none;display:none;z-index:2;box-sizing:border-box;border:4px solid #1d1420;border-radius:4px;outline:4px solid #f5e8ca;box-shadow:0 0 0 7px #1d1420,9px 11px 0 rgba(29,20,32,.7);';
    uiRoot.append(this.frame);
  }

  /** 본 화면의 카메라를 이어받아 기술을 보여 주기 시작한다. */
  open(rig: CameraRig, monsters: Monster[], seed: number, done: string[]): void {
    this.busy = true;
    this.rig.adopt(rig);
    this.view.setField(seed, done);
    this.view.setRun(monsters);
  }

  /** 기술이 끝났다: 창을 바로 끈다. */
  close(): void {
    this.busy = false;
    this.effects.clearRelics();
    this.effects.sync([]);
  }

  /** 켜져 있다(창은 커졌다 줄어들지 않고 화면 한쪽 제자리에서 켜지고 꺼진다). */
  get shown(): boolean { return this.busy; }

  update(dt: number): void {
    if (this.shown) {
      this.stage.focusX = this.rig.focusX;
      this.stage.focusY = this.rig.focusY;
      this.rig.update(dt);
      this.view.update(this.rig.focusX, this.rig.focusY, dt);
      this.effects.update(dt);
    }
    this.rect = insetRect(this.slot, 1, 0, this.uiRoot.clientWidth, this.uiRoot.clientHeight);
    const s = this.frame.style, r = this.rect;
    s.display = this.shown && r.w > 8 ? 'block' : 'none';
    s.left = `${r.x}px`; s.top = `${r.y}px`; s.width = `${r.w}px`; s.height = `${r.h}px`;
  }

  /** 본 화면 위에 그린다. */
  render(): void {
    if (!this.shown || this.rect.w < 8) return;
    this.props.update(this.rig.focusX, this.rig.focusY);
    this.world.beginInset(this.stage.camera, this.rig.focusX, this.rig.focusY);
    this.stage.origin.visible = true;
    this.main.renderInset(this.stage.camera, this.rect);
    this.stage.origin.visible = false;
    this.world.endInset();
  }
}
