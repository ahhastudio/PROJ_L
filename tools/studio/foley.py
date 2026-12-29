"""Cut, shape and layer recorded sounds into game effects.

Every effect in the game is built from recordings: of things being hit, swung, burnt and broken, of
animals and people, and of real instruments. Nothing here makes a sound of its own. There is no
oscillator and no noise generator, only what can be done to a recording in an editing room: cut it,
change its speed, shape its loudness, filter it, put it in a room and lay it over another.

A sound is a float32 array of shape (frames, 2) at RATE.

    door = take('usc_Red_Library_Doors/door slam 03.wav', start=.21, seconds=.6)
    knock = stage([(door, 0, 0), (speed(take('oga_wood/knock1.wav'), 3), .012, -6)], seconds=.31)
"""
from pathlib import Path
import json
import os

import numpy as np
from scipy import signal

from . import dsp

F = np.float32
RATE = 48000
LIBRARY = Path(os.environ.get('STUDIO_LIBRARY', Path(__file__).resolve().parents[2] / '.studio-library'))
SOURCES = LIBRARY / 'sfx'                 # the collected recordings (see tools/sfx/README.md)
used = {}                                 # every excerpt this run has read: {key: (source, start, seconds)}


def take(source, start=0.0, seconds=None):
    """An excerpt of a source recording, as stereo at RATE. source is a path under the collected recordings."""
    path = SOURCES / source
    if not path.exists():
        raise FileNotFoundError(f'{source} is not in {SOURCES}')
    used[f'{source}|{start:g}|{seconds if seconds is None else format(seconds, "g")}'] = (str(source), start, seconds)
    return dsp.read(path, RATE, start, seconds)


def info(source):
    """Length in seconds, channels and sample rate of a source recording."""
    return dsp.probe(SOURCES / source)


def _player(name, key, take):
    """The instrument, set so that the next note depends only on what is asked of it.

    Players rotate through their recordings of a note from call to call, as the score needs. An effect must
    come out the same however many effects were built before it, so here the seed picks the recording,
    or take names it outright.
    """
    from . import players
    player = players.get(name)
    player._turn.clear()
    if take is not None:
        player._turn[(key, 'attack')] = take
    return player


def note(instrument, midi, velocity=90, seconds=1.0, ring=True, seed=0, take=None, **how):
    """A note played on a recorded instrument: note('glock', 86), note('harp', 62, 70).

    The names are those of studio.players (marimba, vibes, glock, xylophone, harp, kalimba, hand_chimes,
    recorder, guitar, upright_bass, flute, horn, trumpet, timpani, violins_pizz ...). midi 60 is middle C.
    ring lets a struck or plucked note sound to its end; pass ring=False to stop it after seconds.
    Different seeds give different recordings of the note where the library has several; take picks one
    by number. Percussion pieces are played with piece(name).
    """
    y, _ = _player(instrument, midi, take).note(midi, velocity, seconds, np.random.default_rng(seed), ring=ring, **how)
    return dsp.convert(y, 44100, RATE)


def piece(name, velocity=90, seed=0, take=None):
    """One stroke on a piece of percussion (woodblock, claves, triangle, tambourine, bass_drum, crash ...)."""
    y, _ = _player(name, 60, take).note(60, velocity, 1.0, np.random.default_rng(seed), ring=True)
    return dsp.convert(y, 44100, RATE)


# ---------------------------------------------------------------- finding the sound inside a recording
def loudness_curve(x, window=.01):
    """Level in dB every window seconds."""
    n = max(1, round(window * RATE))
    power = (x ** 2).mean(axis=1)
    frames = len(power) // n
    return 10 * np.log10(power[:frames * n].reshape(frames, n).mean(axis=1) + 1e-12)


def events(x, threshold_db=-36, gap=.12, least=.02):
    """The separate sounds in a recording: [(start, end)] in seconds, split wherever it falls quiet for gap.

    threshold_db is measured against the loudest moment of the recording.
    """
    level = loudness_curve(x)
    loud = level > level.max() + threshold_db
    out, begin, quiet = [], None, 0
    for i, on in enumerate(loud):
        if on:
            begin = i if begin is None else begin
            quiet = 0
        elif begin is not None:
            quiet += 1
            if quiet * .01 >= gap:
                out.append((begin * .01, (i - quiet + 1) * .01))
                begin = None
    if begin is not None:
        out.append((begin * .01, len(loud) * .01))
    return [(max(0, a - .005), b + .01) for a, b in out if b - a >= least]


def attack(x, threshold_db=-24):
    """Seconds to the first moment the sound comes within threshold_db of its peak."""
    env = np.abs(x).max(axis=1)
    return float(np.argmax(env > env.max() * dsp.db(threshold_db))) / RATE


def tight(x, threshold_db=-40, lead=.002, tail_db=-50):
    """Cut the silence before the sound (keeping lead seconds) and the silence after it."""
    env = np.abs(x).max(axis=1)
    peak = env.max()
    if peak <= 0:
        return x
    first = int(np.argmax(env > peak * dsp.db(threshold_db)))
    last = len(env) - int(np.argmax(env[::-1] > peak * dsp.db(tail_db)))
    return fade(x[max(0, first - round(lead * RATE)):last].copy(), .001, min(.02, (last - first) / RATE / 4))


def centroid(x):
    """Where the weight of the spectrum lies, in Hz. A swish is high, a thud is low."""
    spec = np.abs(np.fft.rfft(x.mean(axis=1))) ** 2
    freq = np.fft.rfftfreq(len(x), 1 / RATE)
    return float((spec * freq).sum() / (spec.sum() + 1e-20))


def describe(x):
    """Numbers to judge a sound without hearing it."""
    env = np.abs(x).max(axis=1)
    spec = np.abs(np.fft.rfft(x.mean(axis=1))) ** 2
    freq = np.fft.rfftfreq(len(x), 1 / RATE)
    total = spec.sum() + 1e-20
    share = lambda lo, hi: round(float(10 * np.log10(spec[(freq >= lo) & (freq < hi)].sum() / total + 1e-12)), 1)
    half = float(np.argmax(np.cumsum(env ** 2) > .5 * (env ** 2).sum())) / RATE
    return dict(seconds=round(len(x) / RATE, 3), peak=round(float(env.max()), 3), attack_ms=round(attack(x) * 1000, 1),
                half_energy_at=round(half, 3), centroid=round(centroid(x)),
                low=share(20, 250), mid=share(250, 2000), high=share(2000, 8000), air=share(8000, 24000),
                width=round(float(np.sqrt(((x[:, 0] - x[:, 1]) ** 2).mean() / (((x[:, 0] + x[:, 1]) ** 2).mean() + 1e-20))), 2))


# ---------------------------------------------------------------- shaping
def speed(x, semitones):
    """Play faster (higher and shorter) or slower (lower and longer), like a tape."""
    return dsp.stretch(x, 2 ** (semitones / 12))


def fade(x, head=0.0, tail=0.0, curve=1.0):
    return dsp.fade(x, head, tail, RATE, curve)


def cut(x, start=0.0, seconds=None, head=.002, tail=.03):
    """Part of a sound, with short fades so the cut is not heard."""
    a = round(start * RATE)
    b = len(x) if seconds is None else min(len(x), a + round(seconds * RATE))
    return fade(x[a:b].copy(), head, min(tail, (b - a) / RATE / 2))


def shape(x, points):
    """Loudness over time. points: [(seconds, gain)] joined by straight lines; the ends hold."""
    t = np.arange(len(x)) / RATE
    times, gains = zip(*points)
    return (x * np.interp(t, times, gains)[:, None]).astype(F)


def decay(x, seconds, after=0.0):
    """Let the sound die away faster: it falls 60 dB in seconds, starting after."""
    t = np.maximum(0, np.arange(len(x)) / RATE - after)
    return (x * (10 ** (-3 * t / seconds))[:, None]).astype(F)


def swell(x, to=.7):
    """Rise to a peak at this share of the length and fall away: a breath, a gust, a pass-by."""
    u = np.linspace(0, 1, len(x))
    env = np.where(u < to, np.sin(np.pi / 2 * u / to) ** 2, np.cos(np.pi / 2 * (u - to) / (1 - to)) ** 2)
    return (x * env[:, None]).astype(F)


def backwards(x):
    return x[::-1].copy()


def gain(x, db):
    return (x * dsp.db(db)).astype(F)


def low(x, hz, order=2):
    """Keep what lies below hz."""
    return dsp.lowpass(x, hz, RATE, order)


def high(x, hz, order=2):
    """Keep what lies above hz."""
    return dsp.highpass(x, hz, RATE, order)


def tilt(x, hz, db, top=True):
    """Raise or lower everything above hz (top) or below it."""
    return dsp.shelf(x, hz, db, RATE, high=top)


def bump(x, hz, db, q=1.0):
    return dsp.bell(x, hz, db, RATE, q)


def pan(x, position):
    """-1 left .. 1 right."""
    return dsp.pan(x, position)


def narrow(x, width=0.0):
    """0 folds the sound to the middle, 1 leaves it, above 1 widens it."""
    mid, side = x.mean(axis=1, keepdims=True), (x[:, :1] - x[:, 1:]) / 2
    return np.concatenate([mid + width * side, mid - width * side], axis=1).astype(F)


def loudest(x, window=.04):
    """The level of the loudest moment (RMS over window, both channels)."""
    n = min(len(x), round(window * RATE))
    power = signal.fftconvolve((x ** 2).mean(axis=1), np.ones(n) / n, mode='valid')
    return float(np.sqrt(max(power.max(), 1e-20)))


def level(x, to=1.0):
    """Scale so that the loudest moment sits at to. Use it to balance layers before stage()."""
    return (x * (to / loudest(x))).astype(F)


# ---------------------------------------------------------------- putting sounds together
def stage(layers, seconds=None, tail=.04):
    """Lay sounds over each other. layers: [(sound, at seconds, gain dB)] or (sound, at, gain, pan).

    The result is seconds long (or as long as the layers need) and ends in a short fade.
    """
    end = max(at + len(x) / RATE for x, at, *_ in layers)
    frames = round((seconds or end) * RATE)
    out = np.zeros((frames, 2), F)
    for x, at, db, *where in layers:
        y = pan(x, where[0]) if where and where[0] else x
        dsp.mix_into(out, y, at, RATE, dsp.db(db))
    return fade(out, 0, min(tail, frames / RATE / 3))


_rooms = {}


def room(x, name='Small Drum Room.wav', wet_db=-16, predelay=0.0, extra=.35):
    """Put the sound in a room. wet_db is the level of the room against the sound itself.

    extra seconds are added for the room to ring out; cut or fade afterwards if the effect must be short.
    """
    if name not in _rooms:
        impulse = dsp.read(LIBRARY / 'rooms' / name, RATE)
        _rooms[name] = impulse / np.sqrt((impulse ** 2).sum())
    padded = np.pad(x, ((0, round(extra * RATE)), (0, 0)))
    wet = dsp.convolve(padded, _rooms[name], wet=1.0, dry=0.0, predelay=predelay, rate=RATE)[:len(padded)]
    return (padded + wet * dsp.db(wet_db)).astype(F)


def seamless(x, seconds, blend=.25):
    """A loop of this length cut from a steady recording: its end is blended into its start."""
    n, k = round(seconds * RATE), round(blend * RATE)
    if len(x) < n + k:
        raise ValueError('the recording is too short for this loop')
    body = x[:n + k].copy()
    w = np.sin(np.linspace(0, np.pi / 2, k))[:, None].astype(F)
    body[:k] = body[:k] * w + body[n:n + k] * np.sqrt(1 - w ** 2)
    return body[:n]


def steady(x, window=.25, floor_db=-9, ceiling_db=6):
    """Even out a long recording whose level wanders, so that a loop cut from it does not pulse."""
    n = round(window * RATE)
    env = np.sqrt(signal.fftconvolve((x ** 2).mean(axis=1), np.ones(n) / n, mode='same').clip(1e-12))
    target = np.median(env)
    return (x * np.clip(target / env, dsp.db(floor_db), dsp.db(ceiling_db))[:, None]).astype(F)


def finish(x, seconds=None, loop=False):
    """Trim to length and remove any offset. The bank sets the final loudness, so levels here are free."""
    if seconds is not None:
        n = round(seconds * RATE)
        if len(x) < n:
            x = np.pad(x, ((0, n - len(x)), (0, 0)))
        elif not loop:
            x = fade(x[:n].copy(), 0, min(.03, seconds / 4))
        else:
            x = x[:n]
    x = x - x.mean(axis=0, keepdims=True)
    return (x if loop else fade(x, .0008, 0)).astype(F)


def manifest(by_family):
    """The packs a build is cut from, each with its licence, for tools/sfx/*.json and the credits.

    used: {family: [(file, start, seconds)]}. A recording whose licence is not confirmed stops the build.
    """
    index = {e['folder']: e for e in json.loads((SOURCES / 'INDEX.json').read_text())}
    packs = {}
    for family, excerpts in by_family.items():
        for file, start, _ in excerpts:
            entry = index[file.split('/')[0]]
            part = next((s for s in entry.get('per_subfolder', []) if file.startswith(s['path'])), {})
            licence = part.get('licence', entry['licence'])
            if not (licence in ('CC0', 'public domain') or licence.startswith('CC BY ') and 'SA' not in licence and 'NC' not in licence):
                raise SystemExit(f'{file} ({family}): licence {licence!r} may not be used')
            folder = part.get('path', entry['folder'])
            pack = packs.setdefault(folder, dict(
                title=part.get('title', entry['title']), author=part.get('author', entry['author']),
                url=part.get('url', entry['url']), licence=licence, credit=entry.get('attribution'), families=[], files={}))
            if family not in pack['families']:
                pack['families'].append(family)
            cuts = pack['files'].setdefault(file[len(folder):].lstrip('/'), [])
            if round(start, 2) not in cuts:
                cuts.append(round(start, 2))
    return {folder: dict(pack, files={f: sorted(c) for f, c in sorted(pack['files'].items())}) for folder, pack in sorted(packs.items())}
