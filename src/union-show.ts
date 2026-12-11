// 4인 합동공격 구경 페이지(?show=union): 저장과 상관없이, 넷을 모아 힘을 모으고 쏘기를 되풀이한다.
// 실제 게임을 그대로 돌리고 자판 입력만 대신 넣는다.
import { SAVE_KEY, type KV } from './save/save';
import type { Game } from './game';

/** 보여 줄 때의 강화(신수 넷과 4인 합동이 열려 있고, 한 번에 너무 멀리 가지 않는 정도). */
const LEVELS: Record<string, number> = {
  sword_root: 1, sword_final: 5, archer_unlock: 1, archer_final: 5, mage_unlock: 1, mage_final: 5,
  priest_unlock: 1, priest_noon: 5, common_charge: 4, u_sword_archer_mage_priest: 1,
};
/** 고블린 무리가 있는 쪽. */
const BEARING = (324 * Math.PI) / 180;
const CALLS = ['Digit2', 'Digit3', 'Digit4'] as const;
const ALLIES = ['archer', 'mage', 'priest'] as const;
/** 마당에 선 뒤 첫 동료를 부르기까지, 부르는 사이, 힘을 다 모으고 버티는 시간(초). */
const BEFORE = 0.8, BETWEEN = 0.35, HOLD = 0.9;

/** 이번 구경 동안만 기억하는 저장(하던 게임은 건드리지 않는다). */
export function showStorage(): KV {
  const mem = new Map<string, string>([[SAVE_KEY, JSON.stringify({ version: 1, levels: LEVELS, raidsCleared: 4, bestDistance: 800 })]]);
  return { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, v); }, removeItem: (k) => { mem.delete(k); } };
}

export function playUnionShow(game: Game): void {
  const key = (type: 'keydown' | 'keyup', code: string): void => { window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true })); };
  const tap = (code: string): void => { key('keydown', code); key('keyup', code); };
  let t = 0, called = 0, held = false, full = 0, last = performance.now();
  game.debugSpectacleTier(4);
  const tick = (now: number): void => {
    const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    const s = game.debugState();
    if (s.mode !== 'yard') {
      if (held) { key('keyup', 'Space'); held = false; }
      t = called = full = 0;
    } else if (!game.debugSkipNap()) {
      if (t === 0) {
        game.debugProgress({ cooldowns: { sword: 0, archer: 0, mage: 0, priest: 0 } });
        game.debugBearing(BEARING);
      }
      t += dt;
      if (called < CALLS.length && t >= BEFORE + called * BETWEEN) {
        // 이미 모인 동료를 또 누르면 빠지므로 확인하고 부른다
        if (!s.union.joined.includes(ALLIES[called])) tap(CALLS[called]);
        called++;
      }
      else if (!held && t >= BEFORE + CALLS.length * BETWEEN + 0.3 && (game.debugGathered() || t > 12)) { key('keydown', 'Space'); held = true; }
      else if (held && s.charge >= 0.999 && (full += dt) >= HOLD) { key('keyup', 'Space'); held = false; t = 0; called = 0; full = 0; }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
