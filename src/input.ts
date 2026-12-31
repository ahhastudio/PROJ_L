import { bindText } from './i18n';
// 입력 모음: 키보드·마우스·터치를 한 상태로 모은다. 게임 루프는 매 프레임 poll(dt)만 읽는다.
//
// 키보드·마우스: W/A/S/D 이동(카메라 기준), 마우스 좌우·좌우 방향키·Q/E 회전, 마우스 위아래 = 세로 조준(포인터 잠금 중), 왼쪽 버튼·스페이스 누르기 = 차지,
//   떼기 = 발사, 왼쪽 버튼 = 한 발(누르고 있으면 연사), 휠 = 시점, Shift = 달리기, 숫자키 1~4 = 직업 칸, Tab·T = 스킬트리. 캔버스를 누르면 포인터 잠금을 요청하고(Esc로 해제),
//   잠금이 없을 때는 화면 좌우 가장자리에 둔 마우스 쪽으로 돈다.
// 터치: 화면 왼쪽 절반 = 그 자리에 생기는 가상 스틱(이동), 오른쪽 절반 드래그 = 회전(세로 성분은 세로 조준), 오른쪽 아래 발사 버튼
//   누르기 = 차지 / 떼기 = 발사(차지 중에도 다른 손가락으로 회전), 스킬 버튼. 포인터 잠금은 쓰지 않는다.
//   터치 UI는 첫 터치 입력에 나타나고 키보드·마우스 입력이 오면 숨는다.
//
// 차지가 갇히지 않게(Review Focus 2): 떼기는 창 어디서든(창 밖 포함) 발사다. 창 blur·탭 숨김·포인터 잠금 상실·
// 터치 취소는 발사 없이 차지를 취소한다(fireCancelled). 마우스 버튼이 떨어진 채 움직임이 오면 놓친 떼기로 보고 발사한다.
import './ui/touch.css';

export interface InputState {
  /** 카메라 기준 오른쪽 +, -1..1 (이동 벡터 길이는 1 이하) */
  moveX: number;
  /** 카메라 기준 앞 +, -1..1 */
  moveY: number;
  /** 이번 프레임에 돌 양(라디안, 오른쪽 = 방위 증가 = +). 감도·dt가 이미 곱해져 있다. */
  turn: number;
  /** 이번 프레임에 올려다볼 양(라디안, 위 = +). 감도가 이미 곱해져 있다. 카메라 높낮이이자 발사 높낮이(수평 보정을 거친다)의 바탕. */
  pitch: number;
  /** 발사 입력을 누르고 있다 */
  charging: boolean;
  /** 왼쪽 단추(터치는 공격 단추): 누르고 있다, 이번 프레임에 눌렀다 */
  shooting: boolean;
  shootPressed: boolean;
  /** 달리기(Shift) */
  run: boolean;
  /** 이번 프레임에 굴린 휠 칸(밀면 +) */
  wheel: number;
  /** 이번 프레임에 누르기 시작했다(한 번, 어느 단추든) */
  firePressed: boolean;
  /** 이번 프레임에 떼었다 = 발사(한 번). 같은 프레임에 firePressed도 참일 수 있다(아주 짧은 클릭). */
  fireReleased: boolean;
  /** 이번 프레임에 차지가 발사 없이 취소됐다(창 blur·탭 숨김·포인터 잠금 상실·터치 취소) */
  fireCancelled: boolean;
  /** 스킬트리 열기(한 번) */
  openTree: boolean;
  /** 이번 프레임에 누른 직업 칸(0~3, 숫자키 1~4 또는 초상화), 누른 순서대로 */
  slots: number[];
  /** 마지막 입력이 터치였다(터치 UI가 보이는 중) */
  usingTouch: boolean;
}

/** 시험용으로 바꿔 끼울 수 있는 window·document. 기본값은 브라우저의 것. */
export interface InputEnv {
  window: Pick<Window, 'addEventListener' | 'removeEventListener' | 'innerWidth' | 'innerHeight'>;
  document: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState' | 'pointerLockElement'
    | 'exitPointerLock' | 'createElement'>;
}

export interface InputOptions {
  initialTouch?: boolean;
  /** 게임 캔버스: 마우스 누르기와 포인터 잠금, 빈 곳 터치를 받는다 */
  target: HTMLElement;
  /** 터치 UI(스틱·버튼)를 붙일 곳 */
  uiRoot: HTMLElement;
  /** 방향키·Q/E·가장자리 회전 속도(라디안/초) — balance camera.turnSpeed */
  turnSpeed: number;
  /** 회전 감도 배율(확대 중이면 1보다 작게). 매 프레임 부른다. 기본 1 */
  sensitivity?: () => number;
  /** 포인터 잠금 중 마우스 1px당 회전(라디안). 기본 0.0025 */
  mouseRadPerPx?: number;
  /** 터치 드래그 1px당 회전(라디안). 기본 0.006 */
  touchRadPerPx?: number;
  /** 세로 조준 감도: 가로 1px당 회전에 대한 세로 배율 — balance camera.pitchScale. 기본 1 */
  pitchScale?: number;
  /** 잠금 해제 중 가장자리 회전 띠의 폭(창 너비 비율). 기본 0.06 */
  edgeFraction?: number;
  /** 가상 스틱 반지름(px). 기본 56 */
  stickRadius?: number;
  /** 가상 스틱 데드존(반지름 비율). 기본 0.18 */
  deadZone?: number;
  env?: InputEnv;
}

export type TouchButtonId = 'fire' | 'shoot' | 'tree';
export type TouchRole = 'stick' | 'turn' | TouchButtonId;

// ---------- 순수 계산 ----------

/** 길이가 1을 넘으면 1로 줄인다. */
export function clampLength(x: number, y: number): { x: number; y: number } {
  const len = Math.hypot(x, y);
  return len > 1 ? { x: x / len, y: y / len } : { x, y };
}

/**
 * 가상 스틱: 원점에서 손가락까지 (dx, dy)px(화면 좌표, 아래가 +) → 이동 벡터(x 오른쪽, y 앞).
 * 데드존 안은 0, 데드존 밖은 0부터 다시 커져 반지름에서 1, 그 밖은 1로 자른다.
 */
export function stickVector(dx: number, dy: number, radius: number, deadZone: number): { x: number; y: number } {
  const dist = Math.hypot(dx, dy);
  if (radius <= 0 || dist === 0) return { x: 0, y: 0 };
  const ratio = dist / radius;
  if (ratio <= deadZone) return { x: 0, y: 0 };
  const m = Math.min(1, (ratio - deadZone) / (1 - deadZone));
  return { x: (dx / dist) * m, y: (-dy / dist) * m };
}

/** 잠금 해제 중 가장자리 회전: 마우스 x가 왼쪽 띠면 -1..0, 오른쪽 띠면 0..1, 가운데는 0. */
export function edgeTurnFactor(x: number, width: number, edgeFraction: number): number {
  const band = width * edgeFraction;
  if (band <= 0) return 0;
  if (x < band) return -Math.min(1, (band - x) / band);
  if (x > width - band) return Math.min(1, (x - (width - band)) / band);
  return 0;
}

const MOVE_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1],
};
const TURN_KEYS: Record<string, number> = { ArrowLeft: -1, KeyQ: -1, ArrowRight: 1, KeyE: 1 };
const SLOT_KEYS: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4 };

/** 눌린 키(KeyboardEvent.code) → 이동(길이 1 이하)과 회전 방향(-1..1). */
export function keyAxes(held: ReadonlySet<string>): { moveX: number; moveY: number; turn: number } {
  let x = 0, y = 0, turn = 0;
  for (const code of held) {
    const m = MOVE_KEYS[code];
    if (m) { x += m[0]; y += m[1]; }
    turn += TURN_KEYS[code] ?? 0;
  }
  x = Math.max(-1, Math.min(1, x));
  y = Math.max(-1, Math.min(1, y));
  const v = clampLength(x, y);
  return { moveX: v.x, moveY: v.y, turn: Math.max(-1, Math.min(1, turn)) };
}

/**
 * 발사 입력(마우스·스페이스·터치 버튼)의 누르기·떼기·취소. 여러 입력이 같이 눌릴 수 있고, 마지막 입력을 뗄 때 한 번 발사한다.
 * 가장자리(firePressed·fireReleased·fireCancelled)는 take()가 읽고 비운다. 한 프레임 사이에 여러 번 떼었으면 프레임마다 한 번씩 내준다.
 */
export class ChargeLatch {
  private readonly held = new Set<string>();
  private pressed = false;
  private released = 0;
  private cancelled = false;

  get charging(): boolean { return this.held.size > 0; }

  holds(source: string): boolean { return this.held.has(source); }

  press(source: string): void {
    if (this.held.has(source)) return;
    if (this.held.size === 0) this.pressed = true;
    this.held.add(source);
  }

  release(source: string): void {
    if (!this.held.delete(source)) return;
    if (this.held.size === 0) this.released++;
  }

  /** 발사 없이 모든 누름을 푼다. 누르고 있지 않았으면 아무 일 없다. */
  cancel(): void {
    this.released = Math.min(1, this.released);     // 밀린 발사는 버린다
    if (this.held.size === 0) return;
    this.held.clear();
    this.cancelled = true;
  }

  take(): { firePressed: boolean; fireReleased: boolean; fireCancelled: boolean } {
    const r = { firePressed: this.pressed, fireReleased: this.released > 0, fireCancelled: this.cancelled };
    this.pressed = this.cancelled = false;
    if (this.released) this.released--;
    return r;
  }
}

interface Finger { role: TouchRole; ox: number; oy: number; x: number; y: number; }

/**
 * 손가락(pointerId) 배정. 버튼 위에서 시작하면 그 버튼, 아니면 왼쪽 절반 = 스틱, 오른쪽 절반 = 회전.
 * 스틱과 회전은 손가락 하나씩만 맡고, 이미 맡은 쪽에 새 손가락이 오면 무시한다(null).
 */
export class TouchTracker {
  private readonly fingers = new Map<number, Finger>();
  private turnPx = 0;
  private pitchPx = 0;

  start(id: number, x: number, y: number, viewportWidth: number, button: TouchButtonId | null): TouchRole | null {
    if (this.fingers.has(id)) return null;
    let role: TouchRole;
    if (button) role = button;
    else {
      role = x < viewportWidth / 2 ? 'stick' : 'turn';
      for (const f of this.fingers.values()) if (f.role === role) return null;
    }
    this.fingers.set(id, { role, ox: x, oy: y, x, y });
    return role;
  }

  move(id: number, x: number, y: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    if (f.role === 'turn') {
      this.turnPx += x - f.x;
      this.pitchPx += f.y - y;       // 화면 위로 끌면 위를 본다
    }
    f.x = x;
    f.y = y;
  }

  /** 손가락을 놓고 그 역할을 돌려준다(배정되지 않은 손가락이면 null). */
  end(id: number): TouchRole | null {
    const f = this.fingers.get(id);
    if (!f) return null;
    this.fingers.delete(id);
    return f.role;
  }

  clear(): TouchRole[] {
    const roles = [...this.fingers.values()].map((f) => f.role);
    this.fingers.clear();
    this.turnPx = 0;
    this.pitchPx = 0;
    return roles;
  }

  roleOf(id: number): TouchRole | null {
    return this.fingers.get(id)?.role ?? null;
  }

  /** 스틱 손가락의 원점과 현재 위치(없으면 null). */
  stick(): { ox: number; oy: number; x: number; y: number } | null {
    for (const f of this.fingers.values()) if (f.role === 'stick') return { ox: f.ox, oy: f.oy, x: f.x, y: f.y };
    return null;
  }

  /** 지난번 이후 회전 손가락의 가로 이동(px)을 돌려주고 비운다. */
  takeTurnPixels(): number {
    const v = this.turnPx;
    this.turnPx = 0;
    return v;
  }

  /** 지난번 이후 회전 손가락의 세로 이동(px, 위로 +)을 돌려주고 비운다. */
  takePitchPixels(): number {
    const v = this.pitchPx;
    this.pitchPx = 0;
    return v;
  }
}

// ---------- 브라우저 배선 ----------

/** 터치 UI: 가상 스틱(손가락 자리에 뜬다)과 발사·스킬 버튼. */
class TouchUi {
  readonly layer: HTMLElement;
  readonly buttons: Record<TouchButtonId, HTMLElement>;
  private readonly stickBase: HTMLElement;
  private readonly stickKnob: HTMLElement;

  constructor(doc: InputEnv['document'], parent: HTMLElement, private readonly radius: number) {
    const el = (cls: string, text = ''): HTMLElement => {
      const e = doc.createElement('div');
      e.className = cls;
      if (text) bindText(e, text);
      return e;
    };
    this.layer = el('touch-ui');
    this.stickBase = el('touch-stick');
    this.stickKnob = el('touch-knob');
    this.stickBase.appendChild(this.stickKnob);
    this.buttons = {
      fire: el('touch-btn touch-fire', 'Charge'),
      shoot: el('touch-btn touch-shoot', 'Fire'),
      tree: el('touch-btn touch-tree', 'Skills'),
    };
    for (const b of Object.values(this.buttons)) {
      b.setAttribute('role', 'button');
      this.layer.appendChild(b);
    }
    this.layer.appendChild(this.stickBase);
    parent.appendChild(this.layer);
  }

  show(on: boolean): void { this.layer.classList.toggle('on', on); }

  setButtons(vis: Record<TouchButtonId, boolean>): void {
    for (const id of Object.keys(vis) as TouchButtonId[]) this.buttons[id].classList.toggle('hidden', !vis[id]);
  }

  setCharging(on: boolean): void { this.buttons.fire.classList.toggle('charging', on); }

  setStick(s: { ox: number; oy: number; x: number; y: number } | null): void {
    this.stickBase.classList.toggle('on', s !== null);
    if (!s) return;
    let dx = s.x - s.ox, dy = s.y - s.oy;
    const d = Math.hypot(dx, dy);
    if (d > this.radius) { dx *= this.radius / d; dy *= this.radius / d; }
    this.stickBase.style.left = `${s.ox}px`;
    this.stickBase.style.top = `${s.oy}px`;
    this.stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  dispose(): void { this.layer.remove(); }
}

type AnyEvent = Event & Partial<PointerEvent> & Partial<KeyboardEvent>;

/** 누를 수 있는 HUD 조작(단추·미니맵) 위인가. */
const HUD_CONTROL = 'button, [role="button"], .hud-map';
function overControl(target: EventTarget | null | undefined): boolean {
  const el = target as { closest?: (sel: string) => unknown } | null | undefined;
  return typeof el?.closest === 'function' && !!el.closest(HUD_CONTROL);
}

/** 탑뷰에서 끌어다 놓는 칸(영웅·포탑) 위인가. */
function overPad(target: EventTarget | null | undefined): boolean {
  const el = target as { closest?: (sel: string) => unknown } | null | undefined;
  return typeof el?.closest === 'function' && !!el.closest('[data-pad]');
}

const PREVENT_KEYS = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/**
 * 한 번의 poll에서 픽셀 기반 회전·세로 조준(마우스·터치)의 최대 크기(라디안, 감도 곱하기 전).
 * 잠금 진입·해제 때의 큰 movementX·movementY 튐을 막는다.
 */
export const MAX_PIXEL_TURN = Math.PI / 2;

export class Input {
  private readonly latch = new ChargeLatch();
  /** 왼쪽 단추: 한 발씩 쏜다 */
  private readonly trigger = new ChargeLatch();
  private wheel = 0;
  private readonly touches = new TouchTracker();
  private readonly keys = new Set<string>();
  private readonly win: InputEnv['window'];
  private readonly doc: InputEnv['document'];
  private readonly target: HTMLElement;
  private readonly uiRoot: HTMLElement;
  private readonly turnSpeed: number;
  private readonly sensitivity: () => number;
  private readonly mouseRadPerPx: number;
  private readonly touchRadPerPx: number;
  private readonly pitchScale: number;
  private readonly edgeFraction: number;
  private readonly stickRadius: number;
  private readonly deadZone: number;
  private readonly unbind: (() => void)[] = [];
  private touchUi: TouchUi | null = null;
  private buttonVis: Record<TouchButtonId, boolean> = { fire: true, shoot: true, tree: true };
  private usingTouch = false;
  private locked = false;
  private mouseButtons = 0;
  private mouseTurnPx = 0;
  /** 포인터 잠금 중 쌓인 마우스 세로 이동(px, 위로 +) */
  private mousePitchPx = 0;
  /** 잠금 해제 중 창 안의 마우스 x(창 밖이거나 모르면 null) */
  private mouseX: number | null = null;
  private freeCursor = false;
  private pointer: { x: number; y: number } | null = null;
  private openTree = false;
  private slots: number[] = [];
  private suspended = false;
  /** 터치 버튼을 마우스·펜으로 누른 pointerId(같은 번호의 손가락과 섞이지 않게 따로 기억한다) */
  private readonly penOnButton = new Set<number>();

  constructor(o: InputOptions) {
    this.win = o.env?.window ?? window;
    this.doc = o.env?.document ?? document;
    this.target = o.target;
    this.uiRoot = o.uiRoot;
    this.turnSpeed = o.turnSpeed;
    this.sensitivity = o.sensitivity ?? (() => 1);
    this.mouseRadPerPx = o.mouseRadPerPx ?? 0.0025;
    this.touchRadPerPx = o.touchRadPerPx ?? 0.006;
    this.pitchScale = o.pitchScale ?? 1;
    this.edgeFraction = o.edgeFraction ?? 0.06;
    this.stickRadius = o.stickRadius ?? 56;
    this.deadZone = o.deadZone ?? 0.18;

    const w = this.win, d = this.doc, t = this.target;
    this.on(w, 'keydown', (e) => this.onKeyDown(e));
    this.on(w, 'keyup', (e) => this.onKeyUp(e));
    this.on(t, 'pointerdown', (e) => this.onTargetDown(e));
    this.on(w, 'pointerdown', (e) => this.onWindowDown(e));
    this.on(w, 'pointermove', (e) => this.onMove(e));
    this.on(w, 'pointerup', (e) => this.onUp(e));
    this.on(w, 'pointercancel', (e) => this.onCancel(e));
    this.on(w, 'pointerout', (e) => { if (e.pointerType === 'mouse' && !e.relatedTarget) this.mouseX = null; });
    this.on(w, 'blur', () => this.loseFocus());
    this.on(d, 'visibilitychange', () => { if (this.doc.visibilityState === 'hidden') this.loseFocus(); });
    this.on(d, 'pointerlockchange', () => this.onLockChange());
    this.on(t, 'contextmenu', (e) => e.preventDefault());
    this.on(t, 'wheel', (e) => {
      e.preventDefault();
      const by = (e as unknown as WheelEvent).deltaY;
      if (!this.suspended && by) this.wheel += Math.sign(by) * Math.min(1, Math.abs(by) / 100);
    });
    if (o.initialTouch) this.setTouchMode(true);
    this.on(d, 'gesturestart', (e) => e.preventDefault());      // iOS 핀치 확대 막기
  }

  /**
   * 이번 프레임의 입력. 렌더 프레임마다 정확히 한 번, 프레임 처리기에서 부른다(고정 단계 루프 안에서 부르지 않는다):
   * 한 번짜리 값(firePressed·fireReleased·fireCancelled·openTree)과 회전 누적은 읽으면 비워지므로,
   * 프레임 처리기가 고정 단계 수(0번이든 여러 번이든)와 상관없이 그 프레임에 한 번 처리해야 잃거나 겹치지 않는다.
   * 멈춤(suspend) 중에는 움직임·회전 0, 차지·한 번짜리 값 없음.
   */
  poll(dt: number): InputState {
    if (this.suspended) {
      return {
        moveX: 0, moveY: 0, turn: 0, pitch: 0, charging: false, firePressed: false, fireReleased: false, fireCancelled: false,
        openTree: false, slots: [], usingTouch: this.usingTouch, shooting: false, shootPressed: false, run: false, wheel: 0,
      };
    }
    const k = keyAxes(this.keys);
    let mx = k.moveX, my = k.moveY;
    const st = this.touches.stick();
    if (st) {
      const v = stickVector(st.x - st.ox, st.y - st.oy, this.stickRadius, this.deadZone);
      mx += v.x;
      my += v.y;
    }
    const move = clampLength(mx, my);

    const s = this.sensitivity();
    let dir = k.turn;
    if (!this.locked && !this.freeCursor && !this.usingTouch && this.mouseX !== null) {
      dir += edgeTurnFactor(this.mouseX, this.win.innerWidth, this.edgeFraction);
    }
    const pixelTurn = this.mouseTurnPx * this.mouseRadPerPx + this.touches.takeTurnPixels() * this.touchRadPerPx;
    const turn = Math.max(-MAX_PIXEL_TURN, Math.min(MAX_PIXEL_TURN, pixelTurn)) * s
      + Math.max(-1, Math.min(1, dir)) * this.turnSpeed * dt * s;
    this.mouseTurnPx = 0;
    const pixelPitch = this.mousePitchPx * this.mouseRadPerPx + this.touches.takePitchPixels() * this.touchRadPerPx;
    const pitch = Math.max(-MAX_PIXEL_TURN, Math.min(MAX_PIXEL_TURN, pixelPitch)) * this.pitchScale * s;
    this.mousePitchPx = 0;

    const edges = this.latch.take(), shot = this.trigger.take();
    const state: InputState = {
      moveX: move.x, moveY: move.y, turn, pitch,
      charging: this.latch.charging, ...edges, firePressed: edges.firePressed || shot.firePressed,
      shooting: this.trigger.charging, shootPressed: shot.firePressed, run: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'), wheel: this.wheel,
      openTree: this.openTree, slots: this.slots, usingTouch: this.usingTouch,
    };
    this.openTree = false;
    this.slots = [];
    this.wheel = 0;
    this.touchUi?.setCharging(this.latch.charging);
    return state;
  }

  /** 터치 버튼 보이기(추적 중에는 발사·스킬 숨김 등). 터치 UI가 아직 없으면 생길 때 적용된다. */
  setTouchButtons(vis: Partial<Record<TouchButtonId, boolean>>): void {
    this.buttonVis = { ...this.buttonVis, ...vis };
    this.touchUi?.setButtons(this.buttonVis);
  }

  /** 터치 버튼 요소(터치 UI가 아직 없으면 null). */
  touchButton(id: TouchButtonId): HTMLElement | null {
    return this.touchUi?.buttons[id] ?? null;
  }

  /** HUD의 직업 칸(초상화)을 눌렀다. */
  tapSlot(slot: number): void {
    if (!this.suspended) this.slots.push(slot);
  }

  /** HUD의 스킬 아이콘을 눌렀다. */
  tapTree(): void {
    if (!this.suspended) this.openTree = true;
  }

  get pointerLocked(): boolean { return this.locked; }

  /**
   * 게임 입력 멈춤(스킬트리·결과 패널 등이 열린 동안). 누르고 있던 차지는 발사 없이 풀리고, 쌓인 한 번짜리 값과 회전은 버려진다.
   * 멈춘 동안 들어온 입력은 무시하며 Space·Tab 기본 동작도 막지 않는다(패널 버튼을 키보드로 쓸 수 있게).
   */
  suspend(): void {
    if (this.suspended) return;
    this.reset();
    this.suspended = true;
  }

  /** 멈춤을 풀고 깨끗한 상태에서 다시 받는다. 패널을 닫은 키·버튼은 입력으로 새어 들지 않는다. */
  resume(): void {
    if (!this.suspended) return;
    this.reset();
    this.suspended = false;
  }

  /** 잡고 있던 포인터 잠금을 푼다(커서로 눌러야 하는 화면). */
  releasePointer(): void {
    if (this.doc.pointerLockElement === this.target) this.doc.exitPointerLock();
  }

  /** 커서로 방향을 정하는 화면(습격): 켜면 잠금을 풀고 다시 걸지 않으며, 가장자리 회전 대신 takePointer()가 커서 자리를 준다. */
  setFreeCursor(on: boolean): void {
    this.freeCursor = on;
    this.pointer = null;
    if (on) this.releasePointer();
  }

  /** 자유 커서일 때, 지난번 뒤로 커서가 움직였으면 그 자리(창 px). 아니면 null. */
  takePointer(): { x: number; y: number } | null {
    const p = this.pointer;
    this.pointer = null;
    return p;
  }

  get isSuspended(): boolean { return this.suspended; }

  /** 모든 리스너를 떼고 터치 UI를 지우며, 잡고 있던 포인터 잠금을 푼다. */
  dispose(): void {
    for (const off of this.unbind.splice(0)) off();
    this.touchUi?.dispose();
    this.touchUi = null;
    if (this.locked && this.doc.pointerLockElement === this.target) this.doc.exitPointerLock();
    this.locked = false;
    this.latch.cancel();
    this.latch.take();
    this.keys.clear();
    this.touches.clear();
  }

  // ---- 내부 ----

  private on(t: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>, type: string, fn: (e: AnyEvent) => void): void {
    const h = fn as EventListener;
    const opts: AddEventListenerOptions = { passive: false };
    t.addEventListener(type, h, opts);
    this.unbind.push(() => t.removeEventListener(type, h, opts));
  }

  private setTouchMode(on: boolean): void {
    if (on && !this.touchUi) this.createTouchUi();
    if (this.usingTouch === on) return;
    this.usingTouch = on;
    this.touchUi?.show(on);
    if (on) this.mouseX = null;
  }

  private createTouchUi(): void {
    const ui = new TouchUi(this.doc, this.uiRoot, this.stickRadius);
    ui.setButtons(this.buttonVis);
    (Object.keys(ui.buttons) as TouchButtonId[]).forEach((id) => {
      this.on(ui.buttons[id], 'pointerdown', (e) => this.onTouchStart(e, id));
    });
    this.touchUi = ui;
  }

  private onKeyDown(e: AnyEvent): void {
    if (this.suspended) return;
    const code = e.code ?? '';
    if (PREVENT_KEYS.has(code)) e.preventDefault();
    this.setTouchMode(false);
    if (code === 'Space') { if (!e.repeat) this.latch.press('key'); return; }
    if (code === 'Tab' || code === 'KeyT') { if (!e.repeat) this.openTree = true; return; }
    if (code in SLOT_KEYS) { if (!e.repeat) this.tapSlot(SLOT_KEYS[code]); return; }
    if (!e.repeat && (code in MOVE_KEYS || code in TURN_KEYS || code.startsWith('Shift'))) this.keys.add(code);
  }

  private onKeyUp(e: AnyEvent): void {
    const code = e.code ?? '';
    if (code === 'Space') this.latch.release('key');
    this.keys.delete(code);
  }

  /** 캔버스 위 누르기: 마우스는 한 발(왼쪽)·차지(오른쪽), 터치는 스틱·회전. */
  private onTargetDown(e: AnyEvent): void {
    if (this.suspended) { if (e.pointerType !== 'touch') this.mouseButtons = e.buttons ?? 0; return; }
    if (e.pointerType === 'touch') { this.onTouchStart(e, null); return; }
    this.setTouchMode(false);
    this.applyMouseButtons(e.buttons ?? 0, true);
    if ((e.button === 0 || e.button === 2) && !this.locked) this.requestLock();
  }

  /** 캔버스 밖(HUD 패널 등)에서 누른 마우스는 차지하지 않지만 버튼 상태는 맞춰 둔다. */
  private onWindowDown(e: AnyEvent): void {
    if (e.pointerType === 'touch' || e.target === this.target) return;
    if (this.freeCursor && !this.suspended && overPad(e.target)) {
      this.pointer = { x: e.clientX ?? 0, y: e.clientY ?? 0 };
      this.applyMouseButtons(e.buttons ?? 0, true);
      return;
    }
    this.mouseButtons = e.buttons ?? 0;
  }

  private onMove(e: AnyEvent): void {
    const id = e.pointerId ?? 0;
    if (e.pointerType === 'touch') {
      this.touches.move(id, e.clientX ?? 0, e.clientY ?? 0);
      if (this.touches.roleOf(id) === 'stick') this.touchUi?.setStick(this.touches.stick());
      return;
    }
    if (this.suspended) { this.mouseButtons = e.buttons ?? 0; return; }
    // 터치 버튼을 마우스·펜으로 누른 채 창 밖에서 떼어 pointerup을 놓쳤으면 여기서 뗀 것으로 본다
    if (this.penOnButton.has(id) && ((e.buttons ?? 0) & 1) === 0) this.onTouchEnd(id, false);
    const mx = e.movementX ?? 0, my = e.movementY ?? 0;
    if (mx !== 0 || my !== 0) this.setTouchMode(false);
    if (this.locked) { this.mouseTurnPx += mx; this.mousePitchPx -= my; }
    // HUD 단추(스킬·지도·자동 발사·미니맵) 위에서는 가장자리 띠 안이어도 돌지 않는다
    else if (!this.usingTouch) this.mouseX = overControl(e.target) ? null : e.clientX ?? null;
    if (this.freeCursor && !this.locked) this.pointer = { x: e.clientX ?? 0, y: e.clientY ?? 0 };
    // 잠금 중에는 이벤트가 캔버스로 오므로 캔버스에서 시작한 누름으로 본다
    this.applyMouseButtons(e.buttons ?? 0, this.locked || e.target === this.target || (this.freeCursor && overPad(e.target)));
  }

  /** 떼기는 포인터 종류가 아니라 배정된 pointerId로 가른다: 터치 버튼을 마우스·펜으로 눌렀어도 손가락처럼 끝난다. */
  private onUp(e: AnyEvent): void {
    const id = e.pointerId ?? 0;
    if (this.ownsPointer(e, id)) this.onTouchEnd(id, false);
    if (e.pointerType !== 'touch') this.applyMouseButtons(e.buttons ?? 0, false);
  }

  private onCancel(e: AnyEvent): void {
    const id = e.pointerId ?? 0;
    if (this.ownsPointer(e, id)) this.onTouchEnd(id, true);
    if (e.pointerType === 'touch') return;
    this.latch.cancel();
    this.trigger.cancel();
    this.mouseButtons = 0;
  }

  /**
   * 마우스 버튼 비트 변화: 왼쪽(1)은 누르는 동안 쏘고, 오른쪽(2)은 새로 눌리면 차지(캔버스에서일 때만), 떨어지면 발사.
   * pointerup을 놓쳐도(창 밖에서 뗌) 다음 움직임의 buttons로 떼기를 알아챈다.
   */
  private applyMouseButtons(buttons: number, onTarget: boolean): void {
    if (this.suspended) { this.mouseButtons = buttons; return; }
    const gained = buttons & ~this.mouseButtons;
    const lost = this.mouseButtons & ~buttons;
    this.mouseButtons = buttons;
    if (gained & 1 && onTarget) this.trigger.press('mouse');
    if (lost & 1) this.trigger.release('mouse');
    if (gained & 2 && onTarget) this.latch.press('mouse');
    if (lost & 2) this.latch.release('mouse');
  }

  /** 이 포인터가 배정된 손가락이거나 터치 버튼을 누른 마우스·펜인가. */
  private ownsPointer(e: AnyEvent, id: number): boolean {
    return e.pointerType === 'touch' ? this.touches.roleOf(id) !== null && !this.penOnButton.has(id) : this.penOnButton.has(id);
  }

  /** 손가락(또는 터치 버튼 위의 마우스·펜) 누르기. 터치 모드로 바꾸는 것은 실제 터치뿐이다. */
  private onTouchStart(e: AnyEvent, button: TouchButtonId | null): void {
    if (this.suspended) return;
    e.preventDefault();
    if (e.pointerType === 'touch') this.setTouchMode(true);
    const id = e.pointerId ?? 0;
    const role = this.touches.start(id, e.clientX ?? 0, e.clientY ?? 0, this.win.innerWidth, button);
    if (role && e.pointerType !== 'touch') this.penOnButton.add(id);
    if (role === 'fire') this.latch.press(`touch:${id}`);
    else if (role === 'shoot') this.trigger.press(`touch:${id}`);
    else if (role === 'tree') this.openTree = true;
    else if (role === 'stick') this.touchUi?.setStick(this.touches.stick());
  }

  /** 손가락 떼기: 발사 손가락은 어디서 떼든 발사, 취소(pointercancel)면 차지 취소. */
  private onTouchEnd(id: number, cancelled: boolean): void {
    this.penOnButton.delete(id);
    const role = this.touches.end(id);
    if (role === 'fire') {
      if (cancelled) this.latch.cancel();
      else this.latch.release(`touch:${id}`);
    } else if (role === 'shoot') this.trigger.release(`touch:${id}`);
    else if (role === 'stick') this.touchUi?.setStick(null);
  }

  private loseFocus(): void {
    this.latch.cancel();
    this.trigger.cancel();
    this.keys.clear();
    this.touches.clear();
    this.penOnButton.clear();
    this.touchUi?.setStick(null);
    this.mouseButtons = 0;
    this.mouseX = null;
    this.mouseTurnPx = 0;
    this.mousePitchPx = 0;
  }

  /** 멈춤·재개: 누름을 발사 없이 풀고 쌓인 한 번짜리 값·회전을 모두 버린다(마우스 버튼 상태는 실제 값을 계속 따른다). */
  private reset(): void {
    this.latch.cancel();
    this.latch.take();
    this.trigger.cancel();
    this.trigger.take();
    this.wheel = 0;
    this.keys.clear();
    this.touches.clear();
    this.penOnButton.clear();
    this.touchUi?.setStick(null);
    this.touchUi?.setCharging(false);
    this.mouseTurnPx = 0;
    this.mousePitchPx = 0;
    this.mouseX = null;
    this.pointer = null;
    this.openTree = false;
    this.slots = [];
  }

  private onLockChange(): void {
    const now = this.doc.pointerLockElement === this.target;
    if (this.locked && !now) { this.latch.cancel(); this.trigger.cancel(); }
    this.locked = now;
    this.mouseX = null;
    this.mouseTurnPx = 0;     // 잠금 진입·해제 때의 튄 movementX·movementY를 버린다
    this.mousePitchPx = 0;
  }

  private requestLock(): void {
    if (this.usingTouch || this.freeCursor) return;
    try {
      const p: unknown = this.target.requestPointerLock();
      if (p instanceof Promise) p.catch(() => undefined);    // 거절돼도 가장자리 회전으로 조작할 수 있다
    } catch { /* 잠금을 지원하지 않는 환경 */ }
  }
}
