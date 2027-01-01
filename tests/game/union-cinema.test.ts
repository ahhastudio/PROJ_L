import { cutExpression } from '../../src/render/battle-face';
import { STRIKE_AT } from '../../src/render/hero-pose';
import { describe, expect, it } from 'vitest';
import { BREAK_OPEN, CutIn, DUO_THRUST, FOUR_STRIKE, SQUAD_CUT, TRIO_FINISH, TRIO_STRIKES, breaking, cutActProgress, cutActTime, cutHug, cutInSeconds } from '../../src/spectacle';
import { GAME_DATA } from '../../src/sim/data';
import {
  BLAST_FREEZE, BLAST_SECONDS, COVER_SECONDS, FUSE_SECONDS, IGNITE_BURST, RELEASE_AFTER, RELEASE_LEAD, SWING_SECONDS,
  BEAM_AT, BEAM_SECONDS, assaultOf, coverSeconds, cutPunch, finishAfter, finishPose, fourFinisher, poseStep, flightDusk, igniteShock, ignitionShot, landAt, leapIn, impactRate, impactShot, lensTravel, releaseFace, releaseShot, tearAt, tearSeconds, visualBlast,
  type Assault, type CutPunch, type Shot,
} from '../../src/union-cinema';
import { SQUAD_FIRE, SQUAD_RATE, TEAM_RATE, beastSeconds } from '../../src/beast-phase';
import { PASS_FROM, RUSH_HIT } from '../../src/team-rush';
import { BLAST, FUSE, FUSE_POP, SWING, StageMood } from '../../src/render/stage-mood';

const T = GAME_DATA.balance.spectacle, U = T.union;
const aspects = [16 / 9, 21 / 9, 4 / 3, 9 / 16];
const finite = (s: Shot): boolean => Object.values(s).every(Number.isFinite);
/** 눈에서 점(기준점 앞 0, 오른쪽 right, 위 up)까지의 화면 자리(기울기 무시, -1..1이면 화면 안). */
function seen(s: Shot, right: number, up: number, aspect: number, ahead = 0): { x: number; y: number; z: number } {
  const f = [s.lookAhead - s.ahead, s.lookRight - s.right, s.lookUp - s.up], n = Math.hypot(...f), d = f.map((v) => v / n);
  const h = Math.hypot(d[0], d[1]), side = [-d[1] / h, d[0] / h, 0];
  const top = [-d[0] * d[2] / h, -d[1] * d[2] / h, h];
  const v = [ahead - s.ahead, right - s.right, up - s.up], dot = (a: number[]) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
  const z = dot(d), t = Math.tan(s.fov * Math.PI / 360);
  return { x: dot(side) / (z * t * aspect), y: dot(top) / (z * t), z };
}

describe('합동기 발동 샷', () => {
  it('용사들의 정면에서 땅 가까이 올려다본다', () => {
    for (const aspect of aspects) for (let k = 0; k <= 1; k += .05) {
      const s = ignitionShot(k, .4, .8, aspect);
      expect(finite(s)).toBe(true);
      expect(s.ahead).toBeGreaterThan(1);
      expect(s.up).toBeGreaterThan(.1);
      expect(s.up).toBeLessThan(1.1);
    }
  });
  it('카메라 한 대로 이어 찍는다: 프레임 사이에 눈도 초점도 튀지 않는다', () => {
    const step = 1 / 60 / U.igniteSeconds;
    for (const aspect of aspects) for (const span of [.6, 1.7]) {
      let a = ignitionShot(0, .3, span, aspect), last = Infinity;
      for (let k = step; k <= 1; k += step) {
        const b = ignitionShot(k, .3, span, aspect);
        const eye = Math.hypot(b.ahead - a.ahead, b.right - a.right, b.up - a.up);
        expect(eye).toBeLessThan(.3 * (aspect < 1 ? 2.2 : 1));
        // 속도도 이어진다: 한 프레임에 갑자기 출발하거나 멈추지 않는다
        if (last < Infinity) expect(Math.abs(eye - last)).toBeLessThan(.03 * (aspect < 1 ? 2.2 : 1));
        expect(Math.abs(b.fov - a.fov)).toBeLessThan(2);
        expect(Math.abs(b.roll - a.roll)).toBeLessThan(.02);
        last = eye; a = b;
      }
    }
  });
  it('기운이 터질 때 화각만 왈칵 벌어지고 카메라는 물러나지 않는다', () => {
    const far = (k: number) => { const s = ignitionShot(k, 0, .9, 16 / 9, U.igniteSeconds); return Math.hypot(s.ahead, s.right); };
    for (let k = .02; k <= .96; k += .02) expect(far(k)).toBeLessThanOrEqual(far(k - .02) + 1e-6);
    const fov = (after: number) => ignitionShot(IGNITE_BURST + after / U.igniteSeconds, 0, .9, 16 / 9, U.igniteSeconds).fov;
    expect(fov(.09)).toBeGreaterThan(fov(-.02) + 5);
    expect(fov(.5)).toBeLessThan(fov(-.02) + 2);
    expect([igniteShock(-1), igniteShock(0)]).toEqual([0, 0]);
    expect(igniteShock(.09)).toBeCloseTo(1);
  });
  it('동료는 하나씩 뛰어내려 기운이 터지기 전에 모두 내려앉는다', () => {
    for (let i = 0; i < 3; i++) {
      const land = landAt(i);
      expect(land).toBeLessThan(IGNITE_BURST * U.igniteSeconds);
      if (i) expect(land).toBeGreaterThan(landAt(i - 1) + .08);
      let last = Infinity;
      for (let t = 0; t <= land; t += 1 / 60) { const { up } = leapIn(i, t); expect(up).toBeLessThanOrEqual(last); last = up; }
      expect(leapIn(i, land + .001)).toMatchObject({ up: 0, out: 0 });
      // 눌렸다가 본래 키로 돌아온다
      expect(leapIn(i, land + .01).squash).toBeLessThan(.9);
      expect(leapIn(i, land + .5).squash).toBeCloseTo(1, 2);
    }
  });
  it('용사들 앞을 한 방향으로 돌아 마지막에는 주인공 얼굴로 파고든다', () => {
    const around = (k: number) => { const s = ignitionShot(k, .6, .8, 16 / 9); return Math.atan2(s.right - s.lookRight, s.ahead); };
    for (let k = .02; k <= 1; k += .02) expect(around(k)).toBeLessThanOrEqual(around(k - .02) + 1e-9);
    expect(around(0)).toBeGreaterThan(.3);
    expect(around(1)).toBeLessThan(-.2);
    const end = ignitionShot(1, .6, .8, 16 / 9);
    expect(end.lookRight).toBeCloseTo(0);
    expect(end.ahead).toBeLessThan(ignitionShot(.7, .6, .8, 16 / 9).ahead);
  });
  it('자리를 잡은 뒤에는 대형 양 끝의 가슴이 모두 화면 안에 있다', () => {
    for (const aspect of [16 / 9, 4 / 3]) for (const span of [.6, 1.1, 1.7]) for (const k of [.3, .4, IGNITE_BURST + .12, .75]) {
      const s = ignitionShot(k, .2, span, aspect);
      for (const x of [.2 - span, .2 + span]) {
        const p = seen(s, x, .9, aspect);
        expect(p.z).toBeGreaterThan(0);
        expect(Math.abs(p.x), `${aspect} ${span} ${k} ${x}`).toBeLessThan(1);
        expect(Math.abs(p.y)).toBeLessThan(1);
      }
    }
  });
});

describe('합동기 발사 샷', () => {
  const LEADS = ['blade', 'arrow', 'orb'] as const, ALL: Assault[] = ['beam', ...LEADS];
  it('2인은 누가 앞장서든 함께 에네르기파를 쏘고, 3인은 앞장선 직업의 무기로 덮친다', () => {
    const all = ['sword', 'archer', 'mage', 'priest'] as const;
    expect(all.map((c) => assaultOf(c, 2))).toEqual(['beam', 'beam', 'beam', 'beam']);
    expect(all.map((c) => assaultOf(c, 3))).toEqual(['blade', 'arrow', 'orb', 'orb']);
  });
  it('2인은 화면을 바꾸지 않고 앞뒤로 선 컷인 속에서 쏜다: 손을 끝까지 내지르는 순간이 발사 박자의 타격과 겹친다', () => {
    const total = cutInSeconds(2, T), shot = total - RELEASE_AFTER;
    expect(cutActProgress(2, shot / total)).toBeCloseTo(DUO_THRUST.out, 2);
    expect(BEAM_SECONDS).toBeCloseTo(BEAM_AT + RELEASE_AFTER);
    // 내지르기 전에 손을 당기는 동작이 눈에 보일 만큼 길고, 내지르는 동작은 짧다
    const at = (act: number) => cutActTime(2, act) * total;
    expect(at(DUO_THRUST.push) - at(DUO_THRUST.pull)).toBeGreaterThan(.12);
    expect(at(DUO_THRUST.out) - at(DUO_THRUST.push)).toBeLessThan(.1);
    // 비행이 시작되기 전에 빛이 화면을 다 덮는다
    expect(shot + COVER_SECONDS).toBeLessThan(total);
  });
  it('2인의 컷인은 발사 박자에 끝부분을 넘긴다: 그림의 진행은 그대로이고, 건너뛰면 곧바로 쏜다', () => {
    const total = cutInSeconds(2, T), k = new CutIn(T.cutIn);
    k.start(total, 2, 0, BEAM_SECONDS);
    k.update(total / 2);
    expect(k.total).toBeCloseTo(total);
    expect(k.progress).toBeCloseTo(.5);
    expect(k.remaining).toBeCloseTo(total / 2 - BEAM_SECONDS);
    k.update(total / 2 - BEAM_SECONDS + .001);
    expect(k.active).toBe(false);
    expect(k.total).toBeCloseTo(total);
    k.start(total, 2, 0, BEAM_SECONDS);
    k.update(.5);
    k.skip();
    expect(k.active).toBe(false);
    expect(k.total).toBeCloseTo(total);
  });
  it('2인은 준비 동작 없이 곧바로 쏘아 비행이 더 일찍 시작된다', () => {
    expect(BEAM_AT).toBeGreaterThan(0);
    expect(BEAM_AT).toBeLessThan(STRIKE_AT);
  });
  it.each(LEADS)('%s: 처음부터 바짝 붙은 광각이고, 무기를 휘두른 뒤에도 물러나지 않고 끝까지 당긴다', (lead) => {
    const { strike } = TRIO_FINISH[lead], end = strike + finishAfter(lead);
    const at = (t: number, center = 0) => releaseShot(lead, t, strike, center, .8, 16 / 9);
    /** 1m가 화면 높이에서 차지하는 몫 */
    const zoom = (t: number) => { const s = at(t); return 1 / (Math.hypot(s.ahead, s.right - s.lookRight) * Math.tan(s.fov * Math.PI / 360)); };
    expect(at(-RELEASE_LEAD).fov).toBeGreaterThan(75);
    expect(zoom(-1)).toBe(zoom(-RELEASE_LEAD));
    // 휘두른 뒤로는 한 번도 멀어지지 않는다
    let last = zoom(strike);
    for (let t = strike; t <= end; t += .01) { expect(zoom(t)).toBeGreaterThanOrEqual(last - 1e-9); last = zoom(t); }
    expect(last).toBeGreaterThan(zoom(strike) * 1.25);
    expect(last).toBeGreaterThan(zoom(-RELEASE_LEAD) * 1.6);
    for (let t = -RELEASE_LEAD; t <= end; t += .01) {
      const face = seen(at(t), 0, 1, 16 / 9);
      // 얼굴은 늘 화면 안에 있다
      expect(face.z).toBeGreaterThan(0);
      expect(Math.abs(face.x)).toBeLessThan(.6);
      expect(Math.abs(face.y)).toBeLessThan(.7);
    }
    expect(finite(at(Number.NaN))).toBe(true);
    // 양옆에 고르게 섰으면 처음부터 얼굴이 보이는 쪽(끝나는 쪽)에서 찍고, 한쪽에만 섰으면 그 반대편에서 들어온다
    expect(Math.sign(at(-RELEASE_LEAD).right)).toBe(Math.sign(at(end).right));
    for (const center of [-.5, .5]) { const s = at(-RELEASE_LEAD, center); expect(Math.sign(s.right - center)).toBe(-Math.sign(center)); }
  });
  it.each(LEADS)('%s: 화면 주사율이 달라도 같은 자세에서 멈춘다', (lead) => {
    const end = TRIO_FINISH[lead].strike + finishAfter(lead);
    const held = [30, 60, 144].map((fps) => {
      // 동작(FieldMotion·PriestCast)처럼 0에서 한 번 멈춘다
      let posed = 0, clip = -STRIKE_AT, struck = false, shown = false;
      for (let t = 0; t <= end; t += 1 / fps) {
        const d = poseStep(posed, finishPose(lead, t));
        expect(d).toBeGreaterThanOrEqual(0);
        posed += d;
        clip = struck ? clip + d : Math.min(0, clip + d);
        struck = clip >= 0;
        shown ||= clip === 0;
      }
      expect(shown).toBe(true);
      return clip;
    });
    for (const clip of held) expect(Math.abs(clip - (finishPose(lead, end) - STRIKE_AT))).toBeLessThan(.02);
    if (lead === 'blade') for (const clip of held) expect(Math.abs(clip - held[0])).toBeLessThan(.001);
  });
  it.each(LEADS)('%s: 덮치는 순간은 슬로모션이고, 기술은 비행으로 넘어가기 직전에 예전과 같은 간격으로 출발한다', (lead) => {
    const { strike, launch } = TRIO_FINISH[lead], end = strike + finishAfter(lead);
    // 비행의 속도감은 그대로다: 출발한 뒤 카메라가 따라붙기까지의 시간이 2인과 같다
    expect(end - launch).toBeCloseTo(RELEASE_AFTER);
    expect(finishPose(lead, 0)).toBe(0);
    expect(finishPose(lead, strike)).toBeCloseTo(STRIKE_AT);
    let last = 0;
    for (let t = 0; t <= end; t += .01) { const p = finishPose(lead, t); expect(p).toBeGreaterThanOrEqual(last); last = p; }
    // 휘두른 뒤의 동작은 절반보다 느리게 흐른다
    expect((finishPose(lead, end) - STRIKE_AT) / finishAfter(lead)).toBeLessThan(.5);
    // 칼은 제 속도로 단숨에 휘두른다
    if (lead === 'blade') expect((STRIKE_AT - finishPose(lead, strike - .06)) / .06).toBeGreaterThan(.95);
    else expect(coverSeconds(lead)).toBeGreaterThan(COVER_SECONDS * 1.5);
  });
  it.each(['arrow', 'orb'] as const)('%s은 놓인 뒤 멈추지 않고 빨라지며 비행 전에 렌즈에 닿는다', (lead) => {
    expect(lensTravel(lead, 0)).toBe(0);
    const cover = coverSeconds(lead);
    expect(lensTravel(lead, cover)).toBeCloseTo(1);
    expect(cover).toBeLessThan(finishAfter(lead));
    const step = (t: number) => lensTravel(lead, t + .03) - lensTravel(lead, t);
    expect(step(0)).toBeGreaterThan(0);
    expect(step(cover - .04)).toBeGreaterThan(step(.02) * 1.8);
  });
  it.each(ALL)('%s: 화면은 휘두른 뒤에 찢기고, 비행으로 넘어가는 순간에도 튀지 않으며 끝까지 벌어진다', (lead) => {
    const at = (since: number, gone = -1) => ({ ...tearAt(lead, since, gone, { enter: 0, open: 0 }) });
    const end = lead === 'beam' ? RELEASE_AFTER : finishAfter(lead);
    expect(at(0)).toEqual({ enter: 0, open: 0 });
    const before = at(end), after = at(end, 0);
    expect(before.enter).toBeCloseTo(after.enter);
    expect(before.open).toBeCloseTo(after.open);
    let last = after.open;
    for (let g = 0; g <= tearSeconds(lead); g += .01) { const { open } = at(end, g); expect(open).toBeGreaterThanOrEqual(last); last = open; }
    expect(at(end, tearSeconds(lead)).open).toBeGreaterThan(1.1);
    // 신수의 얼굴이 화면을 채우는 때에는 이미 넓게 벌어져, 조각이 얼굴을 오래 가리지 않는다
    expect(at(end, RUSH_HIT / TEAM_RATE).open).toBeGreaterThan(.45);
    expect(tearSeconds(lead)).toBeLessThan(PASS_FROM / TEAM_RATE);
  });
  it('흑백 컷은 실제 속도에서 보일 만큼 길고 비행 전에 끝난다', () => {
    const m = new StageMood(), at = (t: number) => { m.play(SWING, t / SWING_SECONDS, t); return m; };
    expect(Array.from({ length: 60 }, (_, i) => at(i / 60).inked).filter(Boolean).length).toBeGreaterThanOrEqual(10);
    expect(at(RELEASE_AFTER).print.x).toBe(0);
    expect(at(-.01).print.x).toBe(0);
    // 들어가고 나올 때는 색 화면이 함께 보인다
    expect(at(0).print.x).toBe(SWING);
    expect(at(0).inked).toBe(false);
    expect(at(SWING_SECONDS * .95).inked).toBe(false);
  });
});

describe('발동에서 비행까지 한 장면으로 이어진다', () => {
  it.each([2, 3, 4])('%i인 컷인은 발동의 마지막 얼굴에서 시작해 첫 동작 전에 제 구도로 물러난다', (count) => {
    expect(cutHug(count, 0)).toBe(1);
    const first = { 2: .43, 3: TRIO_STRIKES[0], 4: SQUAD_CUT.eyes }[count]!;
    expect(cutHug(count, first)).toBe(0);
    let last = 1;
    for (let t = 0; t <= 1; t += .005) { const h = cutHug(count, t); expect(h).toBeLessThanOrEqual(last + 1e-9); expect(last - h).toBeLessThan(.12); last = h; }
    // 얼굴을 알아볼 동안은 붙어 있다
    const seconds = cutInSeconds(count, T);
    let held = 0;
    for (let s = 0; s < 1; s += .01) if (cutHug(count, (() => { let t = 0; while (t < 1 && cutActTime(count, t) * seconds < s) t += .002; return t; })()) === 1) held += .01;
    expect(held).toBeGreaterThan(.1);
  });
  it('3인만 폭발이 찢어지며 발사 장면이 드러나고, 카메라는 그때 이미 달리기 시작한다', () => {
    expect(breaking(3, BREAK_OPEN - .01)).toBe(false);
    expect(breaking(3, BREAK_OPEN)).toBe(true);
    const left = (1 - cutActTime(3, BREAK_OPEN)) * cutInSeconds(3, T);
    expect(left).toBeGreaterThan(.16);
    expect(left).toBeLessThanOrEqual(RELEASE_LEAD + .02);
    for (const count of [2, 4]) expect(breaking(count, 1)).toBe(false);
  });
  it('입은 컷인에서 발사까지 다물고 있다가 마지막 한 방에서 한 번만 벌린다', () => {
    const steps = Array.from({ length: 201 }, (_, i) => i / 200);
    for (const count of [2, 3, 4]) for (let slot = 0; slot < count; slot++) {
      const faces = steps.map((t) => cutExpression(count, slot, t));
      // 3인은 컷인이 끝난 뒤 이어지는 발사 장면에서 외친다
      if (count === 3) faces.push(...steps.map((t) => releaseFace(t - .3, TRIO_FINISH.blade.strike)));
      expect(faces.filter((f, i) => f !== faces[i - 1]), `${count}인 ${slot}`).toEqual(['glare', 'roar']);
    }
    expect(releaseFace(-.3, .17)).toBe('glare');
    expect(releaseFace(.17, .17)).toBe('roar');
  });
  it('밤은 신수가 뛰쳐나오는 동안 남아 있다가 서서히 걷힌다', () => {
    expect(flightDusk(0, 1.2)).toBe(1);
    expect(flightDusk(1.2, 1.2)).toBe(1);
    let last = 1;
    for (let t = 0; t < 3; t += 1 / 60) { const k = flightDusk(t, 1.2); expect(last - k).toBeLessThan(.05); expect(k).toBeLessThanOrEqual(last); last = k; }
    expect(last).toBe(0);
    expect(flightDusk(1.2 + .45, 1.2, .45)).toBe(0);
  });
  it('네 신수가 합쳐질 때의 빛은 광선이 터지는 순간에 맞춰 터지고, 진행이 끝나면 화면에서 빠진다', () => {
    const born = (beastSeconds(true) - SQUAD_FIRE) / SQUAD_RATE;
    expect(Math.abs(FUSE_POP * FUSE_SECONDS - born)).toBeLessThan(1 / 60);
    const m = new StageMood();
    m.play(FUSE, .3, .1);
    expect(m.print.x).toBe(FUSE);
    expect(m.inked).toBe(false);      // 색이 남는 컷이라 다른 화면 효과를 끄지 않는다
    m.play(FUSE, 1, FUSE_SECONDS);
    expect(m.print.x).toBe(0);
    m.play(BLAST, -1, 0);             // 번쩍임을 끈 설정
    expect(m.print.x).toBe(0);
  });
});

describe('합동기 명중 샷', () => {
  it('기술이 비워 놓은 길 뒤쪽에서 보고, 가라앉은 뒤에는 떠올라 버섯구름까지 담는다', () => {
    for (const r of [8, 15, 25, 55]) {
      const R = visualBlast(r), hit = impactShot(0, U.freezeSeconds, R, 3, 16 / 9), end = impactShot(U.lingerSeconds, U.freezeSeconds, R, 3, 16 / 9);
      expect(hit.ahead).toBeLessThan(-R);
      expect(Math.abs(hit.right)).toBeLessThanOrEqual(3);
      expect(end.up).toBeGreaterThan(hit.up);
      const cap = seen(end, 0, R * 1.75, 16 / 9), foot = seen(end, 0, 0, 16 / 9);
      expect(cap.y).toBeLessThan(1);
      expect(foot.y).toBeGreaterThan(-1);
    }
  });
  it('보이는 폭발은 아무리 작거나 커도 화면에 담기는 크기다', () => {
    expect(visualBlast(2)).toBe(11);
    expect(visualBlast(15)).toBe(15);
    expect(visualBlast(200)).toBe(26);
    expect(visualBlast(Number.NaN)).toBe(11);
  });
});

describe('합동기 명중의 시간', () => {
  it('멎었다가 느리게 흐르고 원래 속도로 돌아온다. 뒤로 가거나 빨라지지 않는다', () => {
    expect(impactRate(-1, U)).toBe(1);
    expect(impactRate(0, U)).toBeLessThan(.05);
    expect(impactRate(U.freezeSeconds + .01, U)).toBeCloseTo(U.slowRate);
    expect(impactRate(U.freezeSeconds + U.slowSeconds, U)).toBe(1);
    let last = 0;
    for (let t = 0; t < 2; t += .01) { const v = impactRate(t, U); expect(v).toBeGreaterThanOrEqual(last); expect(v).toBeLessThanOrEqual(1); last = v; }
  });
  it('흑백 동안에도 카메라가 멈추지 않고 파고들며, 폭발이 부풀 때 구도가 튀지 않는다', () => {
    const at = (t: number) => impactShot(t, BLAST_FREEZE, 26, 3, 16 / 9), step = 1 / 60;
    for (let t = 0; t + step * 1.5 < BLAST_FREEZE; t += step) expect(at(t + step).ahead, t.toFixed(2)).toBeGreaterThan(at(t).ahead);
    expect(Math.abs(at(BLAST_FREEZE + .001).ahead - at(BLAST_FREEZE - .001).ahead)).toBeLessThan(.5);
    // 색이 돌아오기 시작할 때는 이미 폭발이 부풀고 있다
    expect(BLAST_FREEZE).toBeLessThan(BLAST_SECONDS * .56);
  });
});

describe('컷인 전 발동 시간', () => {
  const c = T.cutIn;
  it('발동하는 동안 판은 멎어 있고 칸은 아직 없다', () => {
    const k = new CutIn(c), total = cutInSeconds(2, T);
    k.start(total, 2, U.igniteSeconds);
    k.update(U.igniteSeconds / 2);
    expect(k.active).toBe(true);
    expect(k.timeScale).toBe(0);
    expect(k.ignition).toBeCloseTo(.5);
    expect(k.progress).toBe(0);
    expect(k.appear(0)).toBe(0);
    expect(k.out).toBe(0);
    k.update(U.igniteSeconds / 2 + total / 2);
    expect(k.ignition).toBe(1);
    expect(k.progress).toBeCloseTo(.5);
    k.update(total / 2 + .001);
    expect(k.active).toBe(false);
  });
  it('발동 중에 건너뛰면 얼굴 컷인도 나오지 않고, 시작 직후의 누르기는 모아 둔다', () => {
    const k = new CutIn(c);
    k.start(2, 2, U.igniteSeconds);
    k.skip();
    expect(k.active).toBe(true);
    k.update(c.skipAfter + .001);
    expect(k.active).toBe(false);
    k.start(2, 2, U.igniteSeconds);
    k.update(.4);
    k.skip();
    expect(k.active).toBe(false);
  });
  it('발동이 없는 컷인은 예전 그대로다', () => {
    const k = new CutIn(c);
    k.start(.8, 1);
    expect(k.ignition).toBe(1);
    expect(k.elapsed).toBe(0);
  });
});

describe('얼굴 컷인의 박자', () => {
  const out: CutPunch = { zoom: 1, shake: 0 };
  it('늘 화면을 채운다: 당김은 1 아래로 내려가지 않고 떨림을 가릴 만큼 크다', () => {
    for (const n of [1, 2, 3, 4]) for (let p = 0; p <= 1; p += .004) {
      cutPunch(n, p, 2, out);
      expect(out.zoom).toBeGreaterThanOrEqual(1);
      // 떨림의 최대 폭(uv .011 × shake)이 당겨서 생긴 여백 안에 든다
      if (out.shake > .05) expect((out.zoom - 1) / out.zoom / 2).toBeGreaterThan(.0085 * out.shake);
    }
  });
});

describe('4인 동시 공격', () => {
  it.each(['sword', 'archer', 'mage', 'priest'] as const)('%s의 3인 마무리와 같은 자세와 표정을 같은 타격 박자에 쓴다', cls => {
    const kind = assaultOf(cls, 3);
    if (kind === 'beam') throw new Error('3인 마무리 없음');
    const strike = TRIO_FINISH[kind].strike;
    expect(fourFinisher(cls, 0).attack).toBeNull();
    for (const offset of [-.16, -.06, 0, .035, .14, .32]) {
      const frame = fourFinisher(cls, FOUR_STRIKE.hit + offset);
      expect(frame.attack).toBeCloseTo(finishPose(kind, strike + offset));
      expect(frame.face).toBe(releaseFace(strike + offset, strike));
    }
    expect(fourFinisher(cls, FOUR_STRIKE.hit).attack).toBeCloseTo(STRIKE_AT);
    // 화면이 일찍 깨져도 3인 공격을 빨리 감거나 마지막 자세로 건너뛰지 않는다.
    const visible = FOUR_STRIKE.burst - FOUR_STRIKE.hit;
    expect(fourFinisher(cls, FOUR_STRIKE.burst).attack).toBeCloseTo(finishPose(kind, strike + Math.min(visible, finishAfter(kind))));
    expect(fourFinisher(cls, FOUR_STRIKE.hit + finishAfter(kind) + .1).attack).toBeCloseTo(finishPose(kind, strike + finishAfter(kind)));
  });
});
