// ?scene=hud: 게임 루프 없이 HUD(와 &touch=1이면 터치 UI)를 평범한 배경 위에 띄우는 확인용 장면.
// 대표 상태(&phase=run이면 추적 중: 게이지·슬롯 대신 기술 위치가 보인다): 차지 중간, 3,400m를 나는 기술, 미니맵에 이벤트 대상과 습격 방향,
// 정리 중인 마법사, 쿨타임이 도는 동료와 합류한 동료, 빨리 감기, 알림과 큰 골드 연출.
import { Input } from '../input';
import { GAME_DATA } from '../sim/data';
import { Hud, type HudView } from './hud';

declare global {
  interface Window { __sceneReady?: boolean; }
}

const DEG = Math.PI / 180;

export function mountHudDemo(uiRoot: HTMLElement, opts: { touch?: boolean; phase?: 'yard' | 'run' } = {}): void {
  const bg = document.createElement('div');
  bg.style.cssText = 'position:fixed;inset:0;background:linear-gradient(#7fb4e6 0%,#cfe6f5 52%,#7da35a 52%,#4f7a3a 100%)';
  uiRoot.parentElement?.insertBefore(bg, uiRoot);

  const { balance, zones, landmarks } = GAME_DATA;
  const hud = new Hud(uiRoot, { maxDistance: balance.roadLength, wards: zones.gatekeepers, sectors: GAME_DATA.sectors, raidPull: balance.raid.pull });
  const done = new Set(['yawning_knight', 'party_fund_safe']);
  const best = 4210;
  const view: HudView = {
    phase: opts.phase ?? 'yard',
    bearing: 0.5 * DEG,
    landmarks: landmarks.filter((l) => !done.has(l.id)).map((l) => ({
      bearing: l.bearingDeg * DEG, r: l.r, kind: l.kind, reachable: l.r <= best,
    })),
    raidBearing: 140 * DEG,
    bestDistance: best, humanCastle: 4600,
    sanctuaryRadius: 0,
    blessed: { sword: 9.4, archer: 2.2 },
    skillDistance: 3400,
    gold: 123_456,
    run: { kills: 37, gold: 8_420 },
    unlocked: ['sword', 'archer', 'mage', 'priest'],
    main: 'archer',
    cleaning: ['mage'],
    cleanupRemaining: 42.3,
    charge: 0.55,
    cooldowns: { sword: { left: 0.6, seconds: 36 } }, ready: ['priest'], joined: ['priest'],
    fastForward: 4,
    raidNotice: { state: 'calm', left: 330, fill: .45 },
    buyable: 3, canBuy: true, level: 41, goldRate: { sword: 128, archer: 64 }, relicsNew: 1, guardians: true,
    alarm: { on: true, ringing: false, ready: true, rest: 0 },
  };

  const input = opts.touch ? new Input({ target: bg, uiRoot, turnSpeed: 1.6 }) : null;
  if (input) {
    // 실제 터치 경로로: 왼쪽 아래에 스틱 손가락을 대고 끌어 두고, 발사 버튼을 누른 채로 둔다
    const h = window.innerHeight;
    const touch = (type: string, id: number, x: number, y: number) =>
      new PointerEvent(type, { pointerType: 'touch', pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: 1 });
    bg.dispatchEvent(touch('pointerdown', 1, 150, h - 130));
    window.dispatchEvent(touch('pointermove', 1, 185, h - 160));
    input.touchButton('fire')?.dispatchEvent(touch('pointerdown', 2, window.innerWidth - 60, h - 60));
  }

  let frames = 0;
  const frame = () => {
    input?.poll(1 / 60);
    hud.update(view);
    if (++frames === 3) {
      hud.goldBurst(98_765, 'Yawning Black Knight down!', 600);   // 스크린샷에 잡히게 오래 머문다
      window.__sceneReady = true;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
