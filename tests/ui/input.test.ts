import { describe, expect, it } from 'vitest';
import {
  ChargeLatch, Input, MAX_PIXEL_TURN, TouchTracker, clampLength, edgeTurnFactor, keyAxes, stickVector,
  type InputEnv,
} from '../../src/input';

describe('stickVector (가상 스틱)', () => {
  it('데드존 안은 0', () => {
    expect(stickVector(5, 5, 60, 0.2)).toEqual({ x: 0, y: 0 });
    expect(stickVector(0, 0, 60, 0.2)).toEqual({ x: 0, y: 0 });
  });

  it('오른쪽은 +x, 화면 위(dy 음수)는 앞(+y)', () => {
    const r = stickVector(60, 0, 60, 0.2);
    expect(r.x).toBeCloseTo(1);
    expect(r.y).toBeCloseTo(0);
    const f = stickVector(0, -60, 60, 0.2);
    expect(f.x).toBeCloseTo(0);
    expect(f.y).toBeCloseTo(1);
  });

  it('반지름 밖은 길이 1로 자른다', () => {
    const v = stickVector(300, -400, 60, 0.2);
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(1);
    expect(v.x).toBeCloseTo(0.6);
    expect(v.y).toBeCloseTo(0.8);
  });

  it('데드존 경계부터 0에서 다시 시작해 부드럽게 커진다', () => {
    // 길이 비율 0.6, 데드존 0.2 → (0.6-0.2)/(1-0.2) = 0.5
    const v = stickVector(36, 0, 60, 0.2);
    expect(v.x).toBeCloseTo(0.5);
  });
});

describe('edgeTurnFactor (잠금 해제 중 가장자리 회전)', () => {
  it('가운데는 0, 왼쪽 끝 -1, 오른쪽 끝 +1, 띠 안에서는 비례', () => {
    expect(edgeTurnFactor(500, 1000, 0.1)).toBe(0);
    expect(edgeTurnFactor(0, 1000, 0.1)).toBeCloseTo(-1);
    expect(edgeTurnFactor(1000, 1000, 0.1)).toBeCloseTo(1);
    expect(edgeTurnFactor(50, 1000, 0.1)).toBeCloseTo(-0.5);
    expect(edgeTurnFactor(950, 1000, 0.1)).toBeCloseTo(0.5);
  });

  it('창 밖 좌표는 끝에 붙고, 띠 폭 0이면 돌지 않는다', () => {
    expect(edgeTurnFactor(-20, 1000, 0.1)).toBe(-1);
    expect(edgeTurnFactor(1200, 1000, 0.1)).toBe(1);
    expect(edgeTurnFactor(0, 1000, 0)).toBe(0);
  });
});

describe('keyAxes', () => {
  it('WASD는 카메라 기준 이동, 대각선은 길이 1', () => {
    expect(keyAxes(new Set(['KeyW']))).toMatchObject({ moveX: 0, moveY: 1 });
    const diag = keyAxes(new Set(['KeyA', 'KeyS']));
    expect(diag.moveX).toBeCloseTo(-Math.SQRT1_2);
    expect(diag.moveY).toBeCloseTo(-Math.SQRT1_2);
    expect(keyAxes(new Set(['KeyA', 'KeyD'])).moveX).toBe(0);
  });

  it('좌우 방향키와 Q/E는 회전(-1 왼쪽, +1 오른쪽)', () => {
    expect(keyAxes(new Set(['ArrowLeft'])).turn).toBe(-1);
    expect(keyAxes(new Set(['KeyE'])).turn).toBe(1);
    expect(keyAxes(new Set(['KeyQ', 'ArrowRight'])).turn).toBe(0);
  });
});

describe('clampLength', () => {
  it('길이 1을 넘으면 1로', () => {
    const v = clampLength(2, 0);
    expect(v).toEqual({ x: 1, y: 0 });
    expect(clampLength(0.3, 0.4)).toEqual({ x: 0.3, y: 0.4 });
  });
});

describe('ChargeLatch (누르기·떼기·취소)', () => {
  it('누르면 차지, 떼면 발사 한 번', () => {
    const l = new ChargeLatch();
    l.press('mouse');
    expect(l.charging).toBe(true);
    expect(l.take()).toEqual({ firePressed: true, fireReleased: false, fireCancelled: false });
    expect(l.take()).toEqual({ firePressed: false, fireReleased: false, fireCancelled: false });
    l.release('mouse');
    expect(l.charging).toBe(false);
    expect(l.take()).toEqual({ firePressed: false, fireReleased: true, fireCancelled: false });
  });

  it('한 프레임 안에 눌렀다 떼도 발사가 남는다(최소 위력 발사)', () => {
    const l = new ChargeLatch();
    l.press('key');
    l.release('key');
    expect(l.charging).toBe(false);
    expect(l.take()).toEqual({ firePressed: true, fireReleased: true, fireCancelled: false });
  });

  it('한 프레임 사이에 여러 번 누르면 다음 프레임들에 한 발씩 모두 나간다', () => {
    const l = new ChargeLatch(), shots: boolean[] = [];
    for (let i = 0; i < 3; i++) { l.press('mouse'); l.release('mouse'); }
    for (let i = 0; i < 5; i++) shots.push(l.take().fireReleased);
    expect(shots).toEqual([true, true, true, false, false]);
  });

  it('밀린 발사는 멈추거나 취소하면 새지 않는다', () => {
    const l = new ChargeLatch();
    for (let i = 0; i < 3; i++) { l.press('mouse'); l.release('mouse'); }
    l.cancel();
    l.take();
    expect(l.take().fireReleased).toBe(false);
  });

  it('여러 입력이 함께 누르면 마지막이 뗄 때만 발사', () => {
    const l = new ChargeLatch();
    l.press('mouse');
    l.press('key');
    l.take();
    l.release('mouse');
    expect(l.charging).toBe(true);
    expect(l.take().fireReleased).toBe(false);
    l.release('key');
    expect(l.take().fireReleased).toBe(true);
  });

  it('같은 입력을 거듭 누르거나 누르지 않은 입력을 떼도 아무 일 없다', () => {
    const l = new ChargeLatch();
    l.release('mouse');
    expect(l.take()).toEqual({ firePressed: false, fireReleased: false, fireCancelled: false });
    l.press('key');
    l.take();
    l.press('key');
    expect(l.take().firePressed).toBe(false);
  });

  it('취소하면 발사 없이 차지가 풀리고, 뒤늦은 떼기는 무시', () => {
    const l = new ChargeLatch();
    l.press('mouse');
    l.take();
    l.cancel();
    expect(l.charging).toBe(false);
    expect(l.take()).toEqual({ firePressed: false, fireReleased: false, fireCancelled: true });
    l.release('mouse');
    expect(l.take()).toEqual({ firePressed: false, fireReleased: false, fireCancelled: false });
  });

  it('차지 중이 아닐 때 취소는 아무 일 없다', () => {
    const l = new ChargeLatch();
    l.cancel();
    expect(l.take().fireCancelled).toBe(false);
  });
});

describe('TouchTracker (손가락 배정)', () => {
  it('왼쪽 절반은 스틱, 오른쪽 절반은 회전, 버튼은 버튼 역할', () => {
    const t = new TouchTracker();
    expect(t.start(1, 100, 300, 800, null)).toBe('stick');
    expect(t.start(2, 600, 200, 800, null)).toBe('turn');
    expect(t.start(3, 760, 360, 800, 'fire')).toBe('fire');
    expect(t.roleOf(1)).toBe('stick');
    expect(t.roleOf(3)).toBe('fire');
  });

  it('스틱·회전은 손가락 하나씩만; 두 번째는 무시', () => {
    const t = new TouchTracker();
    t.start(1, 100, 300, 800, null);
    expect(t.start(2, 200, 300, 800, null)).toBeNull();
    t.start(3, 600, 300, 800, null);
    expect(t.start(4, 700, 300, 800, null)).toBeNull();
    // 무시된 손가락의 움직임·떼기는 아무 일도 하지 않는다
    t.move(4, 780, 300);
    expect(t.takeTurnPixels()).toBe(0);
    expect(t.end(4)).toBeNull();
  });

  it('스틱은 손가락이 닿은 자리가 원점', () => {
    const t = new TouchTracker();
    t.start(7, 120, 280, 800, null);
    t.move(7, 150, 240);
    expect(t.stick()).toEqual({ ox: 120, oy: 280, x: 150, y: 240 });
    t.end(7);
    expect(t.stick()).toBeNull();
  });

  it('회전 손가락의 가로 이동을 모으고, 읽으면 비운다', () => {
    const t = new TouchTracker();
    t.start(2, 500, 200, 800, null);
    t.move(2, 520, 210);
    t.move(2, 510, 190);
    expect(t.takeTurnPixels()).toBe(10);
    expect(t.takeTurnPixels()).toBe(0);
  });

  it('회전 손가락의 세로 이동(위로 +)을 따로 모으고, 읽으면 비운다', () => {
    const t = new TouchTracker();
    t.start(2, 500, 200, 800, null);
    t.move(2, 520, 210);
    t.move(2, 510, 190);
    expect(t.takePitchPixels()).toBe(10);
    expect(t.takePitchPixels()).toBe(0);
    t.start(1, 100, 300, 800, null);
    t.move(1, 100, 200);           // 스틱 손가락은 높낮이에 섞이지 않는다
    expect(t.takePitchPixels()).toBe(0);
  });

  it('차지 손가락을 누른 채 다른 손가락으로 회전할 수 있다', () => {
    const t = new TouchTracker();
    t.start(1, 760, 360, 800, 'fire');
    expect(t.start(2, 500, 150, 800, null)).toBe('turn');
    t.move(2, 540, 150);
    t.move(1, 700, 300);          // 발사 손가락이 움직여도 회전에 섞이지 않는다
    expect(t.takeTurnPixels()).toBe(40);
  });

  it('떼면 그 역할을 돌려주고 자리가 비어 다시 배정된다', () => {
    const t = new TouchTracker();
    t.start(1, 100, 300, 800, null);
    expect(t.end(1)).toBe('stick');
    expect(t.start(5, 50, 300, 800, null)).toBe('stick');
  });

  it('clear는 모든 손가락을 놓고 역할 목록을 돌려준다', () => {
    const t = new TouchTracker();
    t.start(1, 100, 300, 800, null);
    t.start(2, 760, 360, 800, 'fire');
    expect(t.clear().sort()).toEqual(['fire', 'stick']);
    expect(t.stick()).toBeNull();
    expect(t.roleOf(2)).toBeNull();
  });
});

// ---- Input 배선: 브라우저 없이 가짜 이벤트 대상으로 ----

class FakeClassList {
  private s = new Set<string>();
  add(...c: string[]) { c.forEach((x) => this.s.add(x)); }
  remove(...c: string[]) { c.forEach((x) => this.s.delete(x)); }
  toggle(c: string, on?: boolean) { const v = on ?? !this.s.has(c); if (v) this.s.add(c); else this.s.delete(c); return v; }
  contains(c: string) { return this.s.has(c); }
}
class FakeEl extends EventTarget {
  style: Record<string, string> = {};
  classList = new FakeClassList();
  className = '';
  textContent = '';
  children: FakeEl[] = [];
  parent: FakeEl | null = null;
  attrs: Record<string, string> = {};
  lockRequests = 0;
  appendChild(c: FakeEl) { this.children.push(c); c.parent = this; return c; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  requestPointerLock() { this.lockRequests++; }
}
class FakeDoc extends EventTarget {
  visibilityState = 'visible';
  pointerLockElement: unknown = null;
  createElement() { return new FakeEl(); }
  exitPointerLock() { this.pointerLockElement = null; }
}
class FakeWin extends EventTarget { innerWidth = 1000; innerHeight = 600; }

function setup() {
  const win = new FakeWin();
  const doc = new FakeDoc();
  const canvas = new FakeEl();
  const ui = new FakeEl();
  const env = { window: win, document: doc } as unknown as InputEnv;
  const input = new Input({
    target: canvas as unknown as HTMLElement, uiRoot: ui as unknown as HTMLElement,
    turnSpeed: 2, mouseRadPerPx: 0.01, touchRadPerPx: 0.02, edgeFraction: 0.1, env,
  });
  return { win, doc, canvas, ui, input };
}
function ev(type: string, props: Record<string, unknown> = {}): Event {
  return Object.assign(new Event(type, { cancelable: true }), props);
}
const key = (type: 'keydown' | 'keyup', code: string, repeat = false) => ev(type, { code, repeat });
const mouse = (type: string, props: Record<string, unknown> = {}) =>
  ev(type, { pointerType: 'mouse', pointerId: 1, button: 0, buttons: 0, clientX: 500, clientY: 300, movementX: 0, ...props });
const touch = (type: string, id: number, x: number, y: number) =>
  ev(type, { pointerType: 'touch', pointerId: id, button: 0, buttons: 1, clientX: x, clientY: y });

describe('Input: 키보드', () => {
  it('WASD 이동, 방향키 회전(초당 turnSpeed × 감도)', () => {
    const { win, input } = setup();
    win.dispatchEvent(key('keydown', 'KeyW'));
    win.dispatchEvent(key('keydown', 'ArrowRight'));
    const s = input.poll(0.5);
    expect(s.moveY).toBe(1);
    expect(s.turn).toBeCloseTo(1);     // 2 rad/s × 0.5 s
    win.dispatchEvent(key('keyup', 'KeyW'));
    expect(input.poll(0.1).moveY).toBe(0);
  });

  it('스페이스: 누르면 차지, 키 반복은 무시, 떼면 발사', () => {
    const { win, input } = setup();
    win.dispatchEvent(key('keydown', 'Space'));
    expect(input.poll(0.016)).toMatchObject({ charging: true, firePressed: true });
    win.dispatchEvent(key('keydown', 'Space', true));
    expect(input.poll(0.016)).toMatchObject({ charging: true, firePressed: false });
    win.dispatchEvent(key('keyup', 'Space'));
    expect(input.poll(0.016)).toMatchObject({ charging: false, fireReleased: true });
  });

  it('Tab은 스킬트리(한 번만), Tab 기본 동작은 막는다', () => {
    const { win, input } = setup();
    const tab = key('keydown', 'Tab');
    win.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(input.poll(0.016)).toMatchObject({ openTree: true });
    expect(input.poll(0.016)).toMatchObject({ openTree: false });
  });

  it('숫자키 1~5는 직업 칸(0~3)과 고양이(4)를 누른 순서대로 한 번씩, 키 반복은 세지 않는다', () => {
    const { win, input } = setup();
    win.dispatchEvent(key('keydown', 'Digit1'));
    win.dispatchEvent(key('keydown', 'Digit4'));
    win.dispatchEvent(key('keydown', 'Digit4', true));
    win.dispatchEvent(key('keydown', 'Digit5'));
    win.dispatchEvent(key('keydown', 'Digit6'));
    expect(input.poll(0.016).slots).toEqual([0, 3, 4]);
    expect(input.poll(0.016).slots).toEqual([]);
  });

  it('초상화 누르기(tapSlot)도 같은 값으로 온다', () => {
    const { input } = setup();
    input.tapSlot(2);
    expect(input.poll(0.016).slots).toEqual([2]);
  });

  it('멈춤 중의 숫자키·초상화는 버린다', () => {
    const { win, input } = setup();
    win.dispatchEvent(key('keydown', 'Digit1'));
    input.suspend();
    win.dispatchEvent(key('keydown', 'Digit2'));
    input.tapSlot(3);
    expect(input.poll(0.016).slots).toEqual([]);
    input.resume();
    expect(input.poll(0.016).slots).toEqual([]);
  });

  it('숫자키는 차지를 끊지 않는다', () => {
    const { win, input } = setup();
    win.dispatchEvent(key('keydown', 'Space'));
    input.poll(0.016);
    win.dispatchEvent(key('keydown', 'Digit2'));
    win.dispatchEvent(key('keyup', 'Digit2'));
    expect(input.poll(0.016)).toMatchObject({ charging: true, fireReleased: false, fireCancelled: false, slots: [1] });
  });

  it('T로도 스킬트리를 연다(누르고 있어도 한 번만)', () => {
    const { win, input } = setup();
    win.dispatchEvent(key('keydown', 'KeyT'));
    expect(input.poll(0.016)).toMatchObject({ openTree: true });
    win.dispatchEvent(key('keydown', 'KeyT', true));
    expect(input.poll(0.016)).toMatchObject({ openTree: false });
  });
});

describe('Input: 마우스', () => {
  it('캔버스에서 오른쪽 단추를 누르면 차지와 포인터 잠금 요청, 창 어디서 떼도 발사', () => {
    const { win, canvas, input } = setup();
    canvas.dispatchEvent(mouse('pointerdown', { button: 2, buttons: 2 }));
    expect(canvas.lockRequests).toBe(1);
    expect(input.poll(0.016).charging).toBe(true);
    win.dispatchEvent(mouse('pointerup', { button: 2, buttons: 0, clientX: -50 }));
    expect(input.poll(0.016)).toMatchObject({ charging: false, fireReleased: true });
  });

  it('창 밖에서 떼어 pointerup을 못 받아도, 다음 움직임에서 버튼이 떨어져 있으면 발사', () => {
    const { win, canvas, input } = setup();
    canvas.dispatchEvent(mouse('pointerdown', { button: 2, buttons: 2 }));
    input.poll(0.016);
    win.dispatchEvent(mouse('pointermove', { buttons: 0 }));
    expect(input.poll(0.016)).toMatchObject({ charging: false, fireReleased: true });
  });

  it('HUD 위 등 캔버스 밖에서 누른 것은 차지하지 않는다', () => {
    const { win, input } = setup();
    win.dispatchEvent(mouse('pointerdown', { button: 2, buttons: 2 }));
    win.dispatchEvent(mouse('pointermove', { buttons: 2 }));
    expect(input.poll(0.016).charging).toBe(false);
  });

  it('왼쪽 단추는 모으지 않고 쏜다. 누르고 있는 동안 shooting이고, 오른쪽 차지와 따로 논다', () => {
    const { win, canvas, input } = setup();
    canvas.dispatchEvent(mouse('pointerdown', { button: 0, buttons: 1 }));
    expect(input.poll(0.016)).toMatchObject({ shooting: true, shootPressed: true, charging: false });
    expect(input.poll(0.016)).toMatchObject({ shooting: true, shootPressed: false });
    canvas.dispatchEvent(mouse('pointerdown', { button: 2, buttons: 3 }));
    expect(input.poll(0.016)).toMatchObject({ shooting: true, charging: true });
    win.dispatchEvent(mouse('pointermove', { button: 0, buttons: 2 }));
    expect(input.poll(0.016)).toMatchObject({ shooting: false, charging: true });
    win.dispatchEvent(ev('blur'));
    expect(input.poll(0.016)).toMatchObject({ shooting: false, charging: false, fireCancelled: true });
  });

  it('포인터 잠금 중에는 움직인 만큼 돌고 감도 함수가 곱해진다', () => {
    const { doc, canvas, win } = setup();
    void win;
    const zoomed = new Input({
      target: canvas as unknown as HTMLElement, uiRoot: new FakeEl() as unknown as HTMLElement,
      turnSpeed: 2, mouseRadPerPx: 0.01, sensitivity: () => 0.5,
      env: { window: win, document: doc } as unknown as InputEnv,
    });
    doc.pointerLockElement = canvas;
    doc.dispatchEvent(ev('pointerlockchange'));
    win.dispatchEvent(mouse('pointermove', { movementX: 40 }));
    expect(zoomed.poll(0.016).turn).toBeCloseTo(0.2);   // 40 × 0.01 × 0.5
    zoomed.dispose();
  });

  it('잠금 해제 중에는 화면 가장자리에 둔 마우스 쪽으로 돈다', () => {
    const { win, input } = setup();
    win.dispatchEvent(mouse('pointermove', { clientX: 0 }));
    expect(input.poll(0.5).turn).toBeCloseTo(-1);       // -1 × 2 rad/s × 0.5 s
    win.dispatchEvent(mouse('pointermove', { clientX: 500 }));
    expect(input.poll(0.5).turn).toBe(0);
    // 창 밖으로 나가면 멈춘다
    win.dispatchEvent(mouse('pointermove', { clientX: 995 }));
    win.dispatchEvent(ev('pointerout', { pointerType: 'mouse', relatedTarget: null }));
    expect(input.poll(0.5).turn).toBe(0);
  });

  it('가장자리라도 단추(HUD 조작) 위에 올린 마우스로는 돌지 않는다', () => {
    const { win, input } = setup();
    const onButton = mouse('pointermove', { clientX: 995 });
    // 오른쪽 위 단추(스킬·지도·자동 발사)는 가장자리 띠 안에 있다
    Object.defineProperty(onButton, 'target', { value: { closest: (sel: string) => (sel.includes('[role="button"]') ? {} : null) } });
    win.dispatchEvent(onButton);
    expect(input.poll(0.5).turn).toBe(0);
    win.dispatchEvent(mouse('pointermove', { clientX: 995 }));
    expect(input.poll(0.5).turn).toBeGreaterThan(0);
  });
});

describe('Input: 차지가 갇히지 않는다 (Review Focus 2)', () => {
  it('창 blur → 차지 취소(발사 없음), 눌린 키도 풀린다', () => {
    const { win, input } = setup();
    win.dispatchEvent(key('keydown', 'Space'));
    win.dispatchEvent(key('keydown', 'KeyW'));
    input.poll(0.016);
    win.dispatchEvent(ev('blur'));
    expect(input.poll(0.016)).toMatchObject({ charging: false, fireCancelled: true, fireReleased: false, moveY: 0 });
    win.dispatchEvent(key('keyup', 'Space'));        // 돌아와서 뗀 키는 발사하지 않는다
    expect(input.poll(0.016).fireReleased).toBe(false);
  });

  it('탭이 숨겨지면 취소', () => {
    const { win, doc, canvas, input } = setup();
    void win;
    canvas.dispatchEvent(mouse('pointerdown', { button: 2, buttons: 2 }));
    input.poll(0.016);
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(ev('visibilitychange'));
    expect(input.poll(0.016)).toMatchObject({ charging: false, fireCancelled: true });
  });

  it('포인터 잠금을 잃으면(Esc) 취소, 잠금을 얻을 때는 취소하지 않는다', () => {
    const { doc, canvas, input } = setup();
    canvas.dispatchEvent(mouse('pointerdown', { button: 2, buttons: 2 }));
    doc.pointerLockElement = canvas;
    doc.dispatchEvent(ev('pointerlockchange'));
    expect(input.poll(0.016)).toMatchObject({ charging: true, fireCancelled: false });
    doc.pointerLockElement = null;
    doc.dispatchEvent(ev('pointerlockchange'));
    expect(input.poll(0.016)).toMatchObject({ charging: false, fireCancelled: true });
  });
});

describe('Input: 터치', () => {
  it('첫 터치에 터치 UI가 생기고 보이며, 키보드·마우스 입력이 오면 숨는다', () => {
    const { win, canvas, ui, input } = setup();
    expect(ui.children.length).toBe(0);
    canvas.dispatchEvent(touch('pointerdown', 1, 100, 300));
    expect(input.poll(0.016).usingTouch).toBe(true);
    const layer = ui.children[0];
    expect(layer.classList.contains('on')).toBe(true);
    win.dispatchEvent(key('keydown', 'KeyW'));
    expect(input.poll(0.016).usingTouch).toBe(false);
    expect(layer.classList.contains('on')).toBe(false);
  });

  it('터치 중에는 포인터 잠금을 요청하지 않는다', () => {
    const { canvas } = setup();
    canvas.dispatchEvent(touch('pointerdown', 1, 700, 300));
    expect(canvas.lockRequests).toBe(0);
  });

  it('왼쪽 절반 스틱으로 이동, 오른쪽 절반 드래그로 회전', () => {
    const { win, canvas, input } = setup();
    canvas.dispatchEvent(touch('pointerdown', 1, 100, 300));
    win.dispatchEvent(touch('pointermove', 1, 100, 200));      // 위로 100px → 앞으로 끝까지
    canvas.dispatchEvent(touch('pointerdown', 2, 700, 300));
    win.dispatchEvent(touch('pointermove', 2, 730, 300));      // 오른쪽 30px
    const s = input.poll(0.016);
    expect(s.moveY).toBeCloseTo(1);
    expect(s.moveX).toBeCloseTo(0);
    expect(s.turn).toBeCloseTo(0.6);                            // 30 × 0.02
    win.dispatchEvent(touch('pointerup', 1, 100, 200));
    expect(input.poll(0.016).moveY).toBe(0);
  });

  it('발사 버튼: 누르면 차지, 다른 손가락으로 회전, 어디서 떼든 발사', () => {
    const { win, canvas, ui, input } = setup();
    canvas.dispatchEvent(touch('pointerdown', 9, 100, 300));   // 터치 UI 생성
    win.dispatchEvent(touch('pointerup', 9, 100, 300));
    const fire = input.touchButton('fire') as unknown as FakeEl;
    expect(fire).toBeTruthy();
    void ui;
    fire.dispatchEvent(touch('pointerdown', 1, 900, 550));
    canvas.dispatchEvent(touch('pointerdown', 2, 600, 300));
    win.dispatchEvent(touch('pointermove', 2, 650, 300));
    expect(input.poll(0.016)).toMatchObject({ charging: true, firePressed: true });
    win.dispatchEvent(touch('pointerup', 1, 300, 100));
    expect(input.poll(0.016)).toMatchObject({ charging: false, fireReleased: true });
  });

  it('터치 취소(pointercancel)는 발사 없이 차지 취소', () => {
    const { win, canvas, input } = setup();
    canvas.dispatchEvent(touch('pointerdown', 9, 100, 300));
    win.dispatchEvent(touch('pointerup', 9, 100, 300));
    (input.touchButton('fire') as unknown as FakeEl).dispatchEvent(touch('pointerdown', 1, 900, 550));
    input.poll(0.016);
    win.dispatchEvent(touch('pointercancel', 1, 900, 550));
    expect(input.poll(0.016)).toMatchObject({ charging: false, fireCancelled: true, fireReleased: false });
  });

  it('스킬트리 버튼은 한 번씩', () => {
    const { win, canvas, input } = setup();
    canvas.dispatchEvent(touch('pointerdown', 9, 100, 300));
    win.dispatchEvent(touch('pointerup', 9, 100, 300));
    (input.touchButton('tree') as unknown as FakeEl).dispatchEvent(touch('pointerdown', 2, 900, 300));
    expect(input.poll(0.016)).toMatchObject({ openTree: true });
    expect(input.poll(0.016)).toMatchObject({ openTree: false });
  });
});

const pen = (type: string, id: number, x: number, y: number, buttons = 1) =>
  ev(type, { pointerType: 'pen', pointerId: id, button: 0, buttons, clientX: x, clientY: y, movementX: 0 });

/** 터치 UI를 만들어 두고(첫 터치) 버튼 요소를 돌려준다. */
function withTouchUi() {
  const t = setup();
  t.canvas.dispatchEvent(touch('pointerdown', 9, 100, 300));
  t.win.dispatchEvent(touch('pointerup', 9, 100, 300));
  t.input.poll(0.016);
  const btn = (id: 'fire' | 'tree') => t.input.touchButton(id) as unknown as FakeEl;
  return { ...t, btn };
}

describe('Input: 터치 버튼을 마우스·펜으로 눌러도 갇히지 않는다', () => {
  it('마우스로 발사 버튼: 누르면 차지, 떼면 발사', () => {
    const { win, input, btn } = withTouchUi();
    btn('fire').dispatchEvent(mouse('pointerdown', { buttons: 1, pointerId: 1 }));
    expect(input.poll(0.016)).toMatchObject({ charging: true, firePressed: true });
    win.dispatchEvent(mouse('pointerup', { buttons: 0, pointerId: 1 }));
    expect(input.poll(0.016)).toMatchObject({ charging: false, fireReleased: true });
  });

  it('마우스로 발사 버튼을 누른 채 창 밖에서 떼어 pointerup을 놓쳐도, 다음 움직임에서 발사', () => {
    const { win, input, btn } = withTouchUi();
    btn('fire').dispatchEvent(mouse('pointerdown', { buttons: 1, pointerId: 1 }));
    input.poll(0.016);
    win.dispatchEvent(mouse('pointermove', { buttons: 0, pointerId: 1 }));
    expect(input.poll(0.016)).toMatchObject({ charging: false, fireReleased: true });
  });

  it('펜으로 발사 버튼 누른 뒤 pointercancel → 발사 없이 취소', () => {
    const { win, input, btn } = withTouchUi();
    btn('fire').dispatchEvent(pen('pointerdown', 4, 900, 550));
    expect(input.poll(0.016).charging).toBe(true);
    win.dispatchEvent(pen('pointercancel', 4, 900, 550, 0));
    expect(input.poll(0.016)).toMatchObject({ charging: false, fireCancelled: true, fireReleased: false });
  });

  it('펜으로 발사 버튼: 떼면 발사', () => {
    const { win, input, btn } = withTouchUi();
    btn('fire').dispatchEvent(pen('pointerdown', 4, 900, 550));
    input.poll(0.016);
    win.dispatchEvent(pen('pointerup', 4, 900, 550, 0));
    expect(input.poll(0.016)).toMatchObject({ charging: false, fireReleased: true });
  });

  it('마우스로 스킬 버튼: 한 번씩, 떼고 나면 아무것도 남지 않는다', () => {
    const { win, input, btn } = withTouchUi();
    btn('tree').dispatchEvent(mouse('pointerdown', { buttons: 1, pointerId: 1 }));
    win.dispatchEvent(mouse('pointerup', { buttons: 0, pointerId: 1 }));
    expect(input.poll(0.016)).toMatchObject({ openTree: true, charging: false });
    expect(input.poll(0.016)).toMatchObject({
      openTree: false, charging: false, fireReleased: false, fireCancelled: false,
    });
    // 같은 버튼을 다시 누를 수 있다(배정이 풀렸다)
    btn('tree').dispatchEvent(mouse('pointerdown', { buttons: 1, pointerId: 1 }));
    expect(input.poll(0.016).openTree).toBe(true);
  });

  it('같은 번호의 손가락과 마우스가 섞이지 않는다', () => {
    const { win, canvas, input } = withTouchUi();
    canvas.dispatchEvent(touch('pointerdown', 1, 100, 300));    // 스틱 손가락 id 1
    win.dispatchEvent(touch('pointermove', 1, 100, 200));
    win.dispatchEvent(mouse('pointermove', { buttons: 0, pointerId: 1 }));
    win.dispatchEvent(mouse('pointerup', { buttons: 0, pointerId: 1 }));
    expect(input.poll(0.016).moveY).toBeCloseTo(1);
  });
});

describe('Input: 멈춤(suspend)·재개(resume)', () => {
  it('지도에서 움직인 커서와 닫은 뒤의 키 반복이 습격 조준에 새지 않는다', () => {
    const { win, input } = setup();
    input.setFreeCursor(true);
    win.dispatchEvent(key('keydown', 'ArrowRight'));
    win.dispatchEvent(mouse('pointermove', { clientX: 40, clientY: 60, movementX: 15 }));
    input.suspend();
    win.dispatchEvent(mouse('pointermove', { clientX: 400, clientY: 80, movementX: 16 }));
    input.resume();
    win.dispatchEvent(key('keydown', 'ArrowRight', true));
    expect(input.takePointer()).toBeNull();
    expect(input.poll(.1).turn).toBe(0);
    win.dispatchEvent(key('keyup', 'ArrowRight'));
    win.dispatchEvent(key('keydown', 'ArrowRight'));
    expect(input.poll(.1).turn).not.toBe(0);
  });

  it('멈춘 동안 생긴 입력은 재개 뒤에 나오지 않는다', () => {
    const { win, canvas, input } = setup();
    input.suspend();
    win.dispatchEvent(key('keydown', 'KeyR'));
    win.dispatchEvent(key('keydown', 'Tab'));
    win.dispatchEvent(key('keydown', 'Space'));
    win.dispatchEvent(key('keyup', 'Space'));
    win.dispatchEvent(key('keydown', 'KeyW'));
    canvas.dispatchEvent(mouse('pointerdown', { buttons: 1 }));
    win.dispatchEvent(mouse('pointerup', { buttons: 0 }));
    expect(input.poll(0.016)).toMatchObject({ charging: false, openTree: false, moveY: 0 });
    input.resume();
    expect(input.poll(0.016)).toMatchObject({
      charging: false, firePressed: false, fireReleased: false, fireCancelled: false,
      openTree: false, moveY: 0, turn: 0,
    });
    expect(canvas.lockRequests).toBe(0);
  });

  it('멈추기 전에 시작한 누름은 재개 뒤에 발사하지 않는다(마우스·키·터치)', () => {
    const { win, canvas, input, btn } = withTouchUi();
    canvas.dispatchEvent(mouse('pointerdown', { buttons: 1 }));
    win.dispatchEvent(key('keydown', 'Space'));
    btn('fire').dispatchEvent(touch('pointerdown', 3, 900, 550));
    input.poll(0.016);
    input.suspend();
    expect(input.poll(0.016).charging).toBe(false);
    input.resume();
    win.dispatchEvent(mouse('pointermove', { buttons: 1 }));     // 아직 누른 채: 새 누름으로 보지 않는다
    win.dispatchEvent(mouse('pointerup', { buttons: 0 }));
    win.dispatchEvent(key('keyup', 'Space'));
    win.dispatchEvent(touch('pointerup', 3, 900, 550));
    expect(input.poll(0.016)).toMatchObject({ charging: false, firePressed: false, fireReleased: false, fireCancelled: false });
  });

  it('자유 커서(습격): 잠그지 않고, 가장자리 회전 없이, 움직인 커서 자리를 한 번씩 알려 준다', () => {
    const { win, doc, canvas, input } = setup();
    doc.pointerLockElement = canvas;
    doc.dispatchEvent(ev('pointerlockchange'));
    input.setFreeCursor(true);
    expect(doc.pointerLockElement).toBeNull();
    doc.dispatchEvent(ev('pointerlockchange'));
    win.dispatchEvent(mouse('pointermove', { clientX: 990, clientY: 40, movementX: 5 }));
    expect(input.takePointer()).toEqual({ x: 990, y: 40 });
    expect(input.takePointer()).toBeNull();
    expect(input.poll(0.1).turn).toBe(0);
    let locks = 0;
    (canvas as unknown as { requestPointerLock: () => void }).requestPointerLock = () => { locks++; };
    canvas.dispatchEvent(mouse('pointerdown', { buttons: 1 }));
    expect(locks).toBe(0);
    input.setFreeCursor(false);
    win.dispatchEvent(mouse('pointermove', { clientX: 500, clientY: 40, movementX: 5 }));
    expect(input.takePointer()).toBeNull();
  });

  it('releasePointer: 잡고 있던 포인터 잠금을 풀어 커서로 단추를 누를 수 있다', () => {
    const { doc, canvas, input } = setup();
    doc.pointerLockElement = canvas;
    doc.dispatchEvent(ev('pointerlockchange'));
    input.releasePointer();
    expect(doc.pointerLockElement).toBeNull();
    doc.pointerLockElement = 'other';
    input.releasePointer();
    expect(doc.pointerLockElement).toBe('other');
  });

  it('멈춘 동안의 회전 픽셀은 버려진다', () => {
    const { win, doc, canvas, input } = setup();
    doc.pointerLockElement = canvas;
    doc.dispatchEvent(ev('pointerlockchange'));
    input.suspend();
    win.dispatchEvent(mouse('pointermove', { movementX: 50 }));
    input.resume();
    expect(input.poll(0.016).turn).toBe(0);
  });

  it('멈춘 동안 Space·Tab 기본 동작을 막지 않는다(패널 버튼을 키보드로)', () => {
    const { win, input } = setup();
    input.suspend();
    const space = key('keydown', 'Space');
    const tab = key('keydown', 'Tab');
    win.dispatchEvent(space);
    win.dispatchEvent(tab);
    expect(space.defaultPrevented).toBe(false);
    expect(tab.defaultPrevented).toBe(false);
  });

  it('재개 뒤에는 평소처럼 받는다', () => {
    const { win, input } = setup();
    input.suspend();
    input.resume();
    win.dispatchEvent(key('keydown', 'Space'));
    win.dispatchEvent(key('keyup', 'Space'));
    expect(input.poll(0.016)).toMatchObject({ firePressed: true, fireReleased: true });
  });
});

describe('Input: 회전 픽셀 정리', () => {
  it('한 poll의 픽셀 회전은 MAX_PIXEL_TURN으로 자른다', () => {
    const { win, doc, canvas, input } = setup();
    doc.pointerLockElement = canvas;
    doc.dispatchEvent(ev('pointerlockchange'));
    win.dispatchEvent(mouse('pointermove', { movementX: 100_000 }));
    expect(input.poll(0.016).turn).toBeCloseTo(MAX_PIXEL_TURN);
  });

  it('포인터 잠금이 바뀌거나 창이 포커스를 잃으면 쌓인 마우스 회전을 버린다', () => {
    const { win, doc, canvas, input } = setup();
    doc.pointerLockElement = canvas;
    doc.dispatchEvent(ev('pointerlockchange'));
    win.dispatchEvent(mouse('pointermove', { movementX: 30 }));
    doc.pointerLockElement = null;
    doc.dispatchEvent(ev('pointerlockchange'));
    expect(input.poll(0.016).turn).toBe(0);
    doc.pointerLockElement = canvas;
    doc.dispatchEvent(ev('pointerlockchange'));
    win.dispatchEvent(mouse('pointermove', { movementX: 30 }));
    win.dispatchEvent(ev('blur'));
    expect(input.poll(0.016).turn).toBe(0);
  });
});

describe('Input: dispose', () => {
  it('모든 리스너를 떼고 터치 UI를 지운다', () => {
    const { win, canvas, ui, input } = setup();
    canvas.dispatchEvent(touch('pointerdown', 9, 100, 300));
    input.dispose();
    expect(ui.children.length).toBe(0);
    win.dispatchEvent(key('keydown', 'Space'));
    canvas.dispatchEvent(mouse('pointerdown', { buttons: 1 }));
    expect(input.poll(0.016).charging).toBe(false);
  });
});

describe('Input: 세로 조준(pitch)', () => {
  function locked(opts: { sensitivity?: () => number; pitchScale?: number } = {}) {
    const win = new FakeWin();
    const doc = new FakeDoc();
    const canvas = new FakeEl();
    const input = new Input({
      target: canvas as unknown as HTMLElement, uiRoot: new FakeEl() as unknown as HTMLElement,
      turnSpeed: 2, mouseRadPerPx: 0.01, touchRadPerPx: 0.02, ...opts,
      env: { window: win, document: doc } as unknown as InputEnv,
    });
    doc.pointerLockElement = canvas;
    doc.dispatchEvent(ev('pointerlockchange'));
    return { win, doc, canvas, input };
  }

  it('잠금 중 마우스를 위로(movementY 음수) 올리면 위를 본다(+), 감도와 pitchScale이 곱해진다', () => {
    const { win, input } = locked({ sensitivity: () => 0.5, pitchScale: 0.8 });
    win.dispatchEvent(mouse('pointermove', { movementY: -40 }));
    expect(input.poll(0.016).pitch).toBeCloseTo(40 * 0.01 * 0.8 * 0.5);
    win.dispatchEvent(mouse('pointermove', { movementY: 20 }));
    expect(input.poll(0.016).pitch).toBeCloseTo(-20 * 0.01 * 0.8 * 0.5);
    expect(input.poll(0.016).pitch).toBe(0);           // 읽으면 비워진다
  });

  it('가로 움직임은 높낮이에 섞이지 않고, 세로 움직임은 회전에 섞이지 않는다', () => {
    const { win, input } = locked();
    win.dispatchEvent(mouse('pointermove', { movementX: 30 }));
    expect(input.poll(0.016)).toMatchObject({ pitch: 0 });
    win.dispatchEvent(mouse('pointermove', { movementY: 30 }));
    expect(input.poll(0.016).turn).toBe(0);
  });

  it('한 poll의 픽셀 높낮이는 MAX_PIXEL_TURN으로 자른다', () => {
    const { win, input } = locked();
    win.dispatchEvent(mouse('pointermove', { movementY: -100_000 }));
    expect(input.poll(0.016).pitch).toBeCloseTo(MAX_PIXEL_TURN);
  });

  it('잠금이 없으면 마우스 세로 움직임은 높낮이가 아니다', () => {
    const { win, input } = setup();
    win.dispatchEvent(mouse('pointermove', { movementY: -40, clientY: 100 }));
    expect(input.poll(0.016).pitch).toBe(0);
  });

  it('오른쪽 절반 드래그의 세로 성분은 높낮이(위로 끌면 +)', () => {
    const { win, canvas, input } = setup();
    canvas.dispatchEvent(touch('pointerdown', 2, 700, 300));
    win.dispatchEvent(touch('pointermove', 2, 700, 280));      // 위로 20px
    const s = input.poll(0.016);
    expect(s.pitch).toBeCloseTo(20 * 0.02);
    expect(s.turn).toBe(0);
  });

  it('멈춘 동안의 높낮이 픽셀은 버려지고, 멈춤 중 poll은 0', () => {
    const { win, input } = locked();
    input.suspend();
    win.dispatchEvent(mouse('pointermove', { movementY: -50 }));
    expect(input.poll(0.016).pitch).toBe(0);
    input.resume();
    expect(input.poll(0.016).pitch).toBe(0);
  });

  it('포인터 잠금이 바뀌면 쌓인 높낮이를 버린다', () => {
    const { win, doc, input } = locked();
    win.dispatchEvent(mouse('pointermove', { movementY: -30 }));
    doc.pointerLockElement = null;
    doc.dispatchEvent(ev('pointerlockchange'));
    expect(input.poll(0.016).pitch).toBe(0);
  });
});
