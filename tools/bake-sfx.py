"""Build the Slay From Home sound bank from recordings.

Every cue is put together in tools/sfx_cues from recordings of real things and real instruments; nothing
is synthesized. This script balances each take to the loudness the game mixes it at (tools/sfx/levels.json),
checks it and writes src/audio/effects.wav (48 kHz stereo) with its index, src/audio/clips.json.

Run   STUDIO_LIBRARY=/path/to/libraries python3 tools/bake-sfx.py
      --only ui,heroes     build just these families and report, without writing the bank
      --prints DIR         also keep each take as its own file, with the check report
"""
import argparse
import importlib
import json
from pathlib import Path

import numpy as np

from studio import dsp, foley, qa

ROOT = Path(__file__).resolve().parents[1]
RATE = foley.RATE
FAMILIES = ['ui', 'heroes', 'unions', 'breaks', 'raid', 'events']
LOOPS = {'charge', 'flight', 'sleepBreath'}
GAP = RATE // 50            # silence between takes, so that neighbours never bleed into each other
CEILING = .84               # no sample of the bank goes above this
HOLD = 3.0                  # dB by which a limiter may hold the tip of a hit


def check(key, y, old):
    """What is wrong with a finished take, in plain words. Empty means clean."""
    r = qa.report(y, RATE, loop=key in LOOPS)
    bad = [f for f in qa.problems(r, key in LOOPS, quiet_ok=True) if 'clicks' not in f]
    seconds = len(y) / RATE
    if abs(seconds - old['seconds']) > max(.06, .25 * old['seconds']):
        bad.append(f"{seconds:.2f} s long, the game expects about {old['seconds']:.2f} s")
    edge = np.abs(y[:8]).max() if key not in LOOPS else 0
    if edge > .02:
        bad.append('starts with a step')
    if key not in LOOPS and np.abs(y[-8:]).max() > .01:
        bad.append('ends with a step')
    if key not in LOOPS and foley.attack(y, -20) > .12 and old['seconds'] < .7:
        bad.append(f'the sound arrives {foley.attack(y, -20) * 1000:.0f} ms after the cue')
    return bad, r


def build(families, prints=None, write=True):
    levels = json.loads((ROOT / 'tools/sfx/levels.json').read_text())
    made, used = {}, {}
    for name in families:
        foley.used.clear()
        made.update(importlib.import_module(f'sfx_cues.{name}').build())
        used[name] = list(foley.used.values())
    unknown = sorted(set(made) - set(levels))
    if unknown:
        raise SystemExit(f'not cues of the game: {unknown}')
    bank, clips, cursor, report, faults = [], {}, 0, {}, 0
    for key, spec in levels.items():
        if key not in made:
            if write:
                raise SystemExit(f'no recording was made for {key}')
            continue
        takes = made[key]
        if len(takes) != len(spec):
            raise SystemExit(f'{key}: the game alternates {len(spec)} takes, {len(takes)} were made')
        clips[key] = []
        for i, (y, old) in enumerate(zip(takes, spec)):
            y = foley.finish(np.asarray(y, np.float32), loop=key in LOOPS)
            y = y * (old['level'] / foley.loudest(y))
            # A real hit is sharper than the synthetic one it replaces. Hold its tip by a few dB at most;
            # beyond that the take stays a little quieter rather than losing its attack.
            over = max(0.0, float(20 * np.log10(np.abs(y).max() / CEILING)))
            held = min(over, HOLD)
            if over:
                y = dsp.limit(y * dsp.db(held - over), RATE, ceiling=CEILING, lookahead=.0015, release=.03)
            short = float(20 * np.log10(foley.loudest(y) / old['level']))
            bad, r = check(key, y, old)
            if short < -6:
                bad.append(f'{-short:.1f} dB quieter than the game expects, because of one sharp peak: soften it')
            faults += len(bad)
            report[f'{key}{i + 1 if len(spec) > 1 else ""}'] = dict(
                seconds=round(len(y) / RATE, 3), was=old['seconds'], peak=round(float(np.abs(y).max()), 3),
                attack_ms=round(foley.attack(y, -20) * 1000, 1), width=r['width'], bands=r['bands_db'],
                held_db=round(held, 1), short_db=round(short, 1), faults=bad)
            if bad:
                print(f'  {key}{i + 1}: ' + '; '.join(bad))
            clips[key].append([cursor, len(y)])
            bank += [y, np.zeros((GAP, 2), np.float32)]
            cursor += len(y) + GAP
            if prints:
                prints.mkdir(parents=True, exist_ok=True)
                dsp.write_wav(prints / f'{key}{i + 1 if len(spec) > 1 else ""}.wav', y, RATE)
    print(len(clips), 'cues,', sum(map(len, clips.values())), 'takes,', round(cursor / RATE, 2), 'seconds,', faults, 'faults')
    packs = foley.manifest(used)
    if prints:
        (prints / 'sfx.json').write_text(json.dumps(report, indent=1) + '\n')
        (prints / 'used.json').write_text(json.dumps(packs, indent=1) + '\n')
    if write:
        dsp.write_wav(ROOT / 'src/audio/effects.wav', np.concatenate(bank), RATE)
        (ROOT / 'src/audio/clips.json').write_text(json.dumps({'rate': RATE, 'clips': clips}, indent=2) + '\n')
        (ROOT / 'tools/sfx/sources.json').write_text(json.dumps(packs, indent=1, ensure_ascii=False) + '\n')
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--only')
    parser.add_argument('--prints', type=Path)
    args = parser.parse_args()
    build(args.only.split(',') if args.only else FAMILIES, args.prints, write=not args.only)
