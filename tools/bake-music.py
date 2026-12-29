"""Record One more turn in bed and build the game's music files.

The band in tools/home_score.py is performed by tools/studio on recordings of real instruments, placed in
a room, mastered to the loudness each scene needs and checked for faults.

Run   STUDIO_LIBRARY=/path/to/libraries python3 tools/bake-music.py
      --only yard,defense   record just these cues into --prints, without rebuilding the game's files
      --prints DIR          keep the lossless recording and the check report of every cue
"""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np

from home_score import cue, garden, war
from studio import dsp, qa
from studio.perform import mixdown, verify
from studio.players import LIBRARY

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'src/audio'
RATE = 44100
# name: (file in LIBRARY/rooms, how much of the sound the room returns)
ROOMS = {'salon': ('French 18th Century Salon.wav', .62), 'stage': ('Scala Milan Opera Hall.wav', .6),
         'hall': ('Musikvereinsaal.wav', .6), 'church': ('St Nicolaes Church.wav', .42)}
# cue: (arrangement, room, loudness in LUFS, seconds of a one-shot)
CUES = {
    'reveal': (lambda: cue(False), 'hall', -16, 8.35), 'flight': (lambda: war('flight'), 'hall', -17, None),
    'team': (lambda: war('team'), 'hall', -15, None), 'lord': (lambda: war('lord'), 'church', -16, None),
    'home': (lambda: cue(True), 'salon', -17, 3.8),
    'yard': (garden, 'salon', -19, None), 'defense': (lambda: garden(True), 'salon', -19, None),
    'raid': (lambda: war('raid'), 'stage', -19, None), 'battle': (lambda: war('battle'), 'hall', -18, None),
    'crowd': (lambda: war('crowd'), 'hall', -20, None),
}
ALBUMS = {'theme.mp3': ['reveal', 'flight', 'team', 'lord', 'home'], 'yard-song.mp3': ['yard', 'defense'],
          'raid-song.mp3': ['raid', 'battle', 'crowd']}


def room(name):
    file, wet = ROOMS[name]
    impulse = dsp.read(LIBRARY / 'rooms' / file, RATE)
    return impulse / np.sqrt((impulse ** 2).sum()), wet


def master(mix, target, loops):
    """Clear the rumble, open the top a little, hold the level together and set the loudness.

    A loop is processed with its own end before it and its own start after it, so that the filters, the
    compressor and the limiter are in the same state at both ends and the seam stays inaudible.
    """
    pad = 3 * RATE if loops else 0
    inner = lambda y: y[pad:len(y) - pad] if pad else y
    y = np.concatenate([mix[-pad:], mix, mix[:pad]]) if pad else mix
    y = dsp.shelf(dsp.highpass(y, 28, RATE), 6000, 2.5, RATE)
    y = dsp.glue(y, RATE, threshold_db=dsp.loudness(inner(y), RATE)['lufs'] + 4, ratio=1.4)
    y = y * dsp.db(target - dsp.loudness(inner(y), RATE)['lufs'])
    ceiling = .89
    for _ in range(4):                            # peaks between the samples must stay under -1 dB too
        out = inner(dsp.limit(y, RATE, ceiling=ceiling)).copy()
        over = dsp.loudness(out, RATE)['peak_db'] + 1
        if over <= 0:
            break
        ceiling *= dsp.db(-over - .1)
    return out


def record(name, prints=None):
    """Perform, mix and master one cue. Returns (audio, loops)."""
    arrange, place, target, seconds = CUES[name]
    band = arrange()
    stems = band.record()
    parts = {}
    mix = mixdown(band, stems, {place: room(place)}, report=parts)
    heard = verify(band, stems)
    for part, check in heard.items():
        parts.setdefault(part, {}).update(check)
    # An edit fault shows as a one-sample step. Plucked and struck attacks really are that sharp, so only
    # the held instruments are checked for them.
    held = [p.name for p in band.parts if (p.slur or p.swell) and p.name in stems]
    steps = {name: qa.report(stems[name], RATE)['clicks'] for name in held}
    if seconds:                                   # a one-shot ends when the scene does
        mix = dsp.fade(mix[:round(seconds * RATE)].copy(), 0, .12, RATE)
    mix = master(mix, target, band.loop)
    report = qa.report(mix, RATE, loop=band.loop)
    faults = [f for f in qa.problems(report, band.loop) if 'clicks' not in f]
    faults += [f'{n} clicks in {name}' for name, n in steps.items() if n]
    for part, check in heard.items():
        if check['measured'] >= 8 and (check['wrong'] > .2 * check['measured'] or abs(check['cents'] or 0) > 20):
            faults.append(f"{part} off pitch ({check['wrong']} of {check['measured']} notes wrong, {check['cents']} cents)")
    if band.out_of_range:
        faults.append('notes outside the instrument: ' + ', '.join(f'{p} {n}' for p, _, n in sorted(band.out_of_range)))
    print(f"{name}: {report['seconds']:.2f} s  {report['lufs']:.1f} LUFS  range {report['lra']:.1f} LU  "
          f"peak {report['true_peak_db']:.1f} dB  {'; '.join(faults) or 'no faults'}", flush=True)
    if prints:
        prints.mkdir(parents=True, exist_ok=True)
        dsp.write_wav(prints / f'{name}.wav', mix, RATE)
        (prints / f'{name}.json').write_text(json.dumps(dict(check=report, faults=faults, parts=parts), indent=1) + '\n')
    return mix, band.loop


def album(filename, names, prints):
    index = {}
    pad = RATE // 10
    with tempfile.TemporaryFile() as pcm:
        for name in names:
            wave, loops = record(name, prints)
            start = pcm.tell() // 4 + pad
            index[name] = [start, start + len(wave)]
            # Give the encoder identical neighbours either side of each loop.
            wave = np.pad(wave, ((pad, pad), (0, 0)), mode='wrap' if loops else 'constant')
            pcm.write(np.rint(wave * 32767).astype('<i2').tobytes())
        pcm.seek(0)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(RATE), '-ac', '2',
                        '-i', '-', '-b:a', '192k', '-map_metadata', '-1', str(OUT / filename)], stdin=pcm, check=True)
    return index


def build(prints):
    theme = album('theme.mp3', ALBUMS['theme.mp3'], prints)
    scenes = album('yard-song.mp3', ALBUMS['yard-song.mp3'], prints)
    scenes.update(album('raid-song.mp3', ALBUMS['raid-song.mp3'], prints))
    for name, doc in [('scenes', dict(rate=RATE, beat=round(60 * RATE / 126), clips=scenes)),
                      ('theme', dict(rate=RATE, clips=theme))]:
        (OUT / (name + '.json')).write_text(json.dumps(doc, indent=2) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--prints', type=Path)
    parser.add_argument('--only')
    args = parser.parse_args()
    if args.only:
        for name in args.only.split(','):
            record(name, args.prints or Path(tempfile.mkdtemp()))
    else:
        build(args.prints)
