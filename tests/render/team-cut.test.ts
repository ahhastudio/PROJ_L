import { describe, expect, it } from 'vitest';
import { coversScene } from '../../src/render/screen-fx';
import { orderCutCast } from '../../src/render/cut-in';
import { cutExpression } from '../../src/render/battle-face';
import { CLASS_ORDER } from '../../src/sim/types';
import { formation } from '../../src/formation';
import { CutIn, DUO_SHOUT, DUO_THRUST, SQUAD_CUT, cutActProgress, cutActTime, cutInSeconds, hasTeamCut } from '../../src/spectacle';
import { GAME_DATA } from '../../src/sim/data';

const tuning = GAME_DATA.balance.spectacle;

describe('합동기 컷인 배역', () => {
  it('모든 3인 조합에서 주인공이 마지막까지 기다리고, 두 동료는 앞에서 본 왼쪽부터 차례로 기를 보낸다', () => {
    for (const u of GAME_DATA.unions.filter(u => u.members.length === 3)) {
      const party = CLASS_ORDER.filter(cls => u.members.includes(cls)).map(cls => ({ cls }));
      for (const main of party) {
        const cast = orderCutCast(party.slice(), main.cls);
        expect(cast[2]).toBe(main);
        // 마당 대형의 오른쪽(+x)이 앞에서 보면 왼쪽이다: 발사 장면에서 기를 보내는 쪽과 같다
        const seats = formation(party.filter(m => m !== main).map(m => m.cls));
        expect(seats.get(cast[0].cls)!.x).toBeGreaterThan(seats.get(cast[1].cls)!.x);
      }
    }
  });

  it('2인은 주인공이 앞에 서고 4인은 분할 컷 순서를 유지한다', () => {
    const party = CLASS_ORDER.map(cls => ({ cls }));
    expect(orderCutCast(party.slice(0, 2), 'archer')[0].cls).toBe('archer');
    expect(orderCutCast(party.slice(), 'priest')).toEqual(party);
    expect([1, 2, 3, 4].map(hasTeamCut)).toEqual([false, true, true, true]);
  });

  it.each([2, 3, 4])('%i인 동작은 한 방향으로 진행하고 원래 발사 시점에 끝난다', count => {
    let previous = cutActProgress(count, 0);
    expect(previous).toBe(0);
    for (let i = 1; i <= 100; i++) {
      const t = cutActProgress(count, i / 100);
      expect(t).toBeGreaterThan(previous);
      previous = t;
    }
    expect(previous).toBeCloseTo(1);
  });

  it.each([2, 3, 4])('%i인 동작 시간표는 역으로 되돌릴 수 있고 합의한 길이와 맞는다', count => {
    for (let i = 0; i <= 100; i++) expect(cutActTime(count, cutActProgress(count, i / 100))).toBeCloseTo(i / 100, 6);
    // 시간표의 마지막 초와 balance.json의 길이가 어긋나면 타격이 느려지거나 빨라진다
    const T = cutInSeconds(count, tuning);
    expect(T).toBeCloseTo({ 2: 2.25, 3: 2.6, 4: 2.75 }[count]!);
  });

  it('얼굴이 자리를 잡은 순간에만 붙들고 돌진과 타격은 원래 빠르기를 지킨다', () => {
    // 동작이 [from, to]에 머무는 실제 초. old: 붙들기가 없던 때의 전체 길이
    const hold = (n: number, from: number, to: number) => (cutActTime(n, to) - cutActTime(n, from)) * cutInSeconds(n, tuning);
    const old = { 3: 2.25, 4: 2.5 } as const;
    expect(hold(2, .1, .15)).toBeGreaterThan(.2);        // 주인공 혼자
    expect(hold(2, .36, .42)).toBeGreaterThan(.2);       // 둘이 함께
    expect(hold(2, .58, .7)).toBeGreaterThan(.3);        // 함성
    expect(hold(3, .245, .275)).toBeGreaterThan(.18);    // 한 명씩 내지른 순간
    expect(hold(3, .495, .525)).toBeGreaterThan(.18);
    expect(hold(3, .79, .81)).toBeGreaterThan(.18);
    expect(hold(4, SQUAD_CUT.cry, .6)).toBeGreaterThan(.4);
    for (const [from, to] of [[.1, .245], [.275, .495], [.525, .79], [.81, 1]]) expect(hold(3, from, to)).toBeLessThanOrEqual((to - from) * old[3] + .01);
    for (const [from, to] of [[.16, .29], [.385, .47], [.6, .7], [.7, .8]]) expect(hold(4, from, to)).toBeLessThanOrEqual((to - from) * old[4] + .01);
  });

  it('표정은 노려보기에서 시작해 마지막 순간에만 포효한다', () => {
    for (const count of [2, 3, 4]) for (let slot = 0; slot < count; slot++) expect(cutExpression(count, slot, 0)).toBe('glare');
    for (const slot of [0, 1]) {
      expect(cutExpression(2, slot, .58)).toBe('glare');
      expect(cutExpression(2, slot, DUO_THRUST.pull)).toBe('roar');
      // 알아볼 만큼은 외친다
      expect((cutActTime(2, DUO_THRUST.out) - cutActTime(2, DUO_SHOUT)) * cutInSeconds(2, tuning)).toBeGreaterThan(.3);
    }
    // 3인은 무기를 휘두를 때까지 이를 악문다(union-cinema.test.ts)
    [.25, .5, .79].forEach((at, slot) => expect(cutExpression(3, slot, at)).toBe('glare'));
    for (let slot = 0; slot < 4; slot++) {
      expect(cutExpression(4, slot, SQUAD_CUT.eyes)).toBe('glare');
      expect(cutExpression(4, slot, .6)).toBe('roar');
    }
    // 4인은 주인공이 먼저, 나머지가 한 칸씩 이어 포효한다
    for (let lead = 0; lead < 4; lead++) {
      const opens = [0, 1, 2, 3].map((slot) => { let t = SQUAD_CUT.eyes; while (cutExpression(4, slot, t, lead) === 'glare') t += .001; return t; });
      expect(opens[lead]).toBe(Math.min(...opens));
      expect(new Set(opens).size).toBe(4);
      expect(opens[lead]).toBeCloseTo(SQUAD_CUT.cry, 1);
    }
  });

  it('4인의 신수는 비행 카메라로 넘어가는 0.35초와 그 뒤에도 예전 빠르기로 다가온다', () => {
    const T = cutInSeconds(4, tuning), at = (s: number) => cutActProgress(4, s / T);
    for (const s of [T - .34, T - .1, T, T + .3]) expect((at(s + .01) - at(s)) / .01).toBeCloseTo(1 / 2.5, 5);
  });

  it.each([2, 3, 4])('%i인 합류가 화면을 덮는 동안에만 들판을 생략한다', cutCount => {
    const state = { cutCount, cutProgress: 0.05, cutOut: 0 };
    expect(coversScene(state)).toBe(false);
    state.cutProgress = 0.6;
    expect(coversScene(state)).toBe(true);
    state.cutOut = 0.1;
    expect(coversScene(state)).toBe(false);
    // 발동의 마지막 얼굴에서 이어질 때는 첫 장부터 덮고, 3인은 폭발이 찢어지면 뒤를 보여 준다. 2인은 쏠 때까지 덮고 있다
    expect(coversScene({ cutCount, cutProgress: 0, cutOut: 0, hug: 1 })).toBe(true);
    expect(coversScene({ cutCount, cutProgress: .9, cutOut: 0, hug: 0 })).toBe(cutCount !== 3);
  });

  it.each([2, 3, 4])('%i인 합류 중에 건너뛰어도 컷인이 끝나고 전투 시간이 흐른다', count => {
    const cut = new CutIn(tuning.cutIn);
    cut.start(cutInSeconds(count, tuning), count);
    cut.update(cut.total * 0.35);
    expect(cut.timeScale).toBe(0);
    cut.skip();
    cut.update(tuning.cutIn.snapSeconds + 0.001);
    expect(cut.active).toBe(false);
    expect(cut.timeScale).toBe(1);
  });
});
