"""SynthDive 646085d. Render the dry components of the effects at bank rate."""
from pathlib import Path
import tempfile

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly
from synthdive import render


def note(voice, at, pitch, duration, gain, **kw):
    return dict(voice=voice, at=at, pitch=pitch, duration=duration, gain=gain, **kw)


def impacts():
    yield 'mallet', .26, [note('marimba', 0, 'D5', .08, 1, velocity=91, release=.14),
                           note('sine', .002, 364, .047, .33, end_pitch=735)]
    yield 'cork', .22, [note('pizzicato', 0, 'D3', .09, .8), note('kick', 0, 95, .118, .7),
                         note('sine', .013, 144, .086, .72, end_pitch=478)]
    yield 'smack', .23, [note('noise', 0, 3600, .029, .62), note('kick', .004, 86, .135, 1),
                          note('triangle', .011, 510, .099, .56, end_pitch=96),
                          note('marimba', .005, 'A3', .036, .78, velocity=103)]
    yield 'steel', .61, [note('noise', 0, 6300, .034, .47), note('kick', .014, 73, .17, .66),
                          note('sine', .017, 630, .116, .36, end_pitch=205),
                          note('bell', .01, 'A5', .48, .27), note('bell', .013, 1462, .21, .18)]
    yield 'boom', 1.1, [note('noise', 0, 4800, .053, .85), note('kick', .012, 50, .49, 1),
                        note('noise', .015, 385, .69, .99), note('noise', .09, 147, .83, .92),
                        note('timpani', .023, 'D2', .42, 1.28, velocity=118),
                        note('sine', .03, 157, .365, .57, end_pitch=43),
                        note('noise', .22, 640, .46, .27)]
    yield 'roll', .8, [note('timpani', t, f, .21, g, velocity=102)
                       for t, f, g in [(0,'A2',.46), (.052,'A2',.63), (.124,'D2',1)]]
    yield 'halo', 1.4, [note('harp', i*.05, f, .58, 1-i*.08)
                        for i, f in enumerate(['D4', 'A4', 'B4', 'F#5', 'E5', 'D5'])]


def bake():
    folder = Path(__file__).parent / 'sfx/home'
    folder.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for name, length, events in impacts():
            path = Path(tmp)/'take.wav'
            report = render(dict(kind='sfx', length=length, seed=724, room=.055, peak_db=-2, events=events), path)
            assert not report['attribution_required']
            hz, pcm = wavfile.read(path)
            mono = resample_poly(pcm.mean(axis=1), 24000, hz)
            wavfile.write(folder/f'{name}.wav', 24000, np.clip(mono, -32767, 32767).astype('<i2'))


if __name__ == '__main__':
    bake()
