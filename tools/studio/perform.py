"""Turn a written score into a performance and record it with sampled instruments.

A score here is what a composer writes: which part plays which note on which beat, how long, and how
strongly. This module adds what players add. Timing breathes with the phrase and every player has a
feel of their own (a little early, a little late, wandering slowly rather than jittering). Loudness
follows the shape of the line, the metre and the written accents. Short notes are tongued or bounced,
long ones are held, chords are rolled across the strings. Nothing is random per note without memory:
deviations drift the way a hand does.
"""
from dataclasses import dataclass, field

import numpy as np

from . import dsp

F = np.float32


@dataclass
class Note:
    beat: float
    length: float
    midi: int
    vel: float = 70          # written dynamic, MIDI scale
    accent: float = 0.0      # extra emphasis in velocity steps
    slur: bool = False       # tied over to the next note of the line
    short: bool = None       # force the short articulation (None: decide from the length)
    chord: int = -1          # notes of one chord share an id and are rolled
    voice: str = None        # use this named articulation of the part
    ring: bool = None


class Drift:
    """A slowly wandering value (first-order autoregressive), one per player and purpose."""

    def __init__(self, rng, sigma, memory=.72):
        self.rng, self.sigma, self.memory, self.value = rng, sigma, memory, 0.0

    def __call__(self):
        self.value = self.memory * self.value + np.sqrt(1 - self.memory ** 2) * self.sigma * self.rng.standard_normal()
        return self.value


class Part:
    def __init__(self, band, name, voices, *, level=0.0, pan=0.0, room=.2, late=0.0, loose=7.0, roll=18.0,
                 touch=4.0, legato=.9, short_under=.24, ring=False, lead=.75, shape=1.0, low_cut=0, air=0.0,
                 detune=3.0, release=None, swing=None, humanize=1.0, slur=0.0, swell=0.0, pedal=0.0,
                 width=1.0, room_name=None, tone=None):
        """level is in dB against the other parts once every part has been brought to the same loudness.

        late (ms) sits the player behind or ahead of the beat, loose (ms) is how far their timing wanders,
        touch how far their loudness wanders, roll (ms) the spread of a chord across the strings.
        lead (0..1) starts every note early by that share of the time its recording takes to speak, so that
        it is heard on the beat: a bowed or blown note has to be begun before the beat, a struck one hardly.
        slur (seconds) joins notes of a line the way a wind or bowed player does. swell (dB) shapes held
        notes. pedal (beats) lets struck notes ring to the next bar line or half bar like a held pedal.
        """
        self.band, self.name, self.notes = band, name, []
        self.voices = voices if isinstance(voices, dict) else {'long': voices}
        self.level, self.pan, self.room, self.width, self.room_name, self.tone = level, pan, room, width, room_name, tone
        self.late, self.loose, self.roll, self.touch = late, loose * humanize, roll, touch * humanize
        self.legato, self.short_under, self.ring, self.lead, self.shape = legato, short_under, ring, lead, shape
        self.low_cut, self.air, self.detune, self.release, self.swing = low_cut, air, detune, release, swing
        self.slur, self.swell, self.pedal = slur, swell, pedal
        self._chord = 0

    def hit(self, beat, piece, vel=70, **kw):
        """One stroke on a piece of a drum kit or a hand percussion instrument."""
        self.notes.append(Note(beat, .25, 60, vel, voice=piece, **kw))

    def note(self, beat, midi, length, vel=70, **kw):
        self.notes.append(Note(beat, length, midi, vel, **kw))

    def chord(self, beat, midis, length, vel=70, down=True, **kw):
        """Notes struck as one gesture. down rolls from the lowest string up."""
        self._chord += 1
        for m in (sorted(midis) if down else sorted(midis, reverse=True)):
            self.notes.append(Note(beat, length, m, vel, chord=self._chord, **kw))

    def line(self, bar, row, octave=0, vel=70, unit=.5, **kw):
        """One bar in the score's own shorthand: numbers are notes, - ties, . rests, a trailing ' accents."""
        cells = row.split()
        for i, cell in enumerate(cells):
            if cell in ('.', '-'):
                continue
            j = i + 1
            while j < len(cells) and cells[j] == '-':
                j += 1
            accent = 6.0 if cell.endswith("'") else 0.0
            nxt = cells[j] if j < len(cells) else None
            self.notes.append(Note(bar * 4 + i * unit, (j - i) * unit, int(cell.rstrip("'")) + octave, vel,
                                   accent=accent, slur=nxt not in (None, '.'), **kw))


class Band:
    """A group of players sharing one tempo and one room."""

    def __init__(self, bars, bpm, *, rate=44100, seed=1, swing=.5, breathe=0.0, phrase=8, loop=True,
                 seconds=None, metre=4):
        self.bars, self.bpm, self.rate, self.swing, self.loop, self.metre = bars, bpm, rate, swing, loop, metre
        self.beats = bars * metre
        self.seconds = seconds or self.beats * 60 / bpm
        self.rng = np.random.default_rng(seed)
        self.parts = []
        self.phrase = phrase
        self.out_of_range = set()        # (part, instrument, note) the instrument cannot really play
        self.played = []                 # (part, note, seconds at which it should be heard, seconds held, pitched)
        # Tempo map: slower into the end of each phrase, a touch faster through its middle. The whole
        # cue still lasts exactly its written length, so loops and layers stay in step.
        grid = np.linspace(0, self.beats, self.beats * 24 + 1)
        pos = (grid / metre % phrase) / phrase
        tempo = 1 + breathe * (.55 * np.sin(np.pi * pos) ** 2 - 1.0 * np.clip((pos - .86) / .14, 0, 1) ** 2
                               - .35 * np.clip((.05 - pos) / .05, 0, 1))
        wander = np.cumsum(self.rng.standard_normal(len(grid))) if breathe else np.zeros(len(grid))
        if breathe:
            wander -= np.linspace(wander[0], wander[-1], len(grid))
            tempo *= 1 + .35 * breathe * wander / (np.abs(wander).max() + 1e-9)
        step = np.diff(grid) / ((tempo[:-1] + tempo[1:]) / 2)
        clock = np.concatenate([[0], np.cumsum(step)])
        self._grid, self._clock = grid, clock * (self.seconds / clock[-1])

    def part(self, name, voices, **kw):
        p = Part(self, name, voices, **kw)
        self.parts.append(p)
        return p

    def time(self, beat, swing=None):
        """Seconds at which a beat is played, with swung off-beat eighths."""
        s = self.swing if swing is None else swing
        whole = np.floor(beat * 2) / 2
        frac = beat - whole
        on = (np.round(whole * 2) % 2 == 0)
        # the off-beat eighth moves from .5 to s; positions in between are stretched linearly
        if on:
            b = np.floor(beat) + frac * (s / .5)
        else:
            b = np.floor(beat) + s + frac * ((1 - s) / .5)
        return float(np.interp(b, self._grid, self._clock))

    # ------------------------------------------------------------------ dynamics
    def _shape(self, part):
        """Velocity added by the musical line: phrase arch, metre, contour, endings."""
        notes = sorted(part.notes, key=lambda n: (n.beat, n.midi))
        if not notes:
            return {}
        pitches = np.array([n.midi for n in notes], float)
        out = {}
        span = self.phrase * self.metre
        for i, n in enumerate(notes):
            pos = (n.beat % span) / span
            arch = 7.0 * np.sin(np.pi * min(1, pos / .62) / 2) if pos < .62 else 7.0 * np.cos(np.pi * (pos - .62) / .76)
            in_bar = n.beat % self.metre
            metre = 3.5 if in_bar < .02 else 1.5 if abs(in_bar - self.metre / 2) < .02 else -1.0 if in_bar % 1 < .02 else -3.5
            lo, hi = max(0, i - 6), min(len(notes), i + 7)
            contour = float(np.clip((n.midi - pitches[lo:hi].mean()) * .55, -6, 6))
            out[id(n)] = part.shape * (arch - 2.5 + metre + contour)
        return out

    # ------------------------------------------------------------------ recording
    def record(self, only=None):
        """Play every part. Returns {name: stem} with stems of the full cue length plus a tail."""
        tail = round(4.0 * self.rate)
        frames = round(self.seconds * self.rate)
        stems = {}
        for part in self.parts:
            if only and part.name not in only:
                continue
            stem = np.zeros((frames + tail, 2), F)
            rng = np.random.default_rng(self.rng.integers(1 << 31))
            timing, touch, tune = Drift(rng, part.loose / 1000), Drift(rng, part.touch), Drift(rng, part.detune, .5)
            shape = self._shape(part)
            rolls = {}
            before = None                            # the previous note of a single line
            for n in sorted(part.notes, key=lambda n: (n.beat, n.chord, n.midi)):
                swing = part.swing
                at = self.time(n.beat, swing) + part.late / 1000
                until = n.beat + n.length
                if part.pedal and n.voice is None:
                    until = max(until, (np.floor(n.beat / part.pedal + 1e-6) + 1) * part.pedal - .08)
                end = self.time(min(self.beats, until), swing)
                if n.chord >= 0:                     # one hand gesture: the chord shares a timing offset
                    if n.chord not in rolls:
                        rolls[n.chord] = [timing(), 0, rng.uniform(.75, 1.3)]
                    base, k, speed = rolls[n.chord]
                    at += base + k * part.roll / 1000 * speed
                    rolls[n.chord][1] += 1
                    vel_roll = -1.2 * k
                else:
                    at += timing()
                    vel_roll = 0.0
                seconds = max(.03, end - self.time(n.beat, swing))
                short = n.short if n.short is not None else seconds < part.short_under
                voice = self.voices_of(part, n, short)
                if n.voice is None and not voice.low - 1 <= n.midi <= voice.high + 1:
                    self.out_of_range.add((part.name, voice.name, n.midi))
                ring = part.ring if n.ring is None else n.ring
                held = seconds * (1.03 if n.slur else .5 if short and 'short' not in part.voices else part.legato)
                held *= 1 + rng.uniform(-.04, .04)
                vel = float(np.clip(n.vel + n.accent + shape.get(id(n), 0) + touch() + vel_roll, 12, 126))
                # A wind or bowed player joins most neighbouring notes in one breath or bow, and starts a
                # new one after a rest, on a repeated note, after a wide leap, and now and then for shape.
                joined = 0.0
                if part.slur and before is not None and before.slur and not short and n.chord < 0 \
                        and abs(before.beat + before.length - n.beat) < .02 and before.midi != n.midi \
                        and abs(before.midi - n.midi) <= 7 and rng.random() > .22:
                    joined = part.slur * rng.uniform(.8, 1.25)
                if part.slur and n.slur and not short:
                    held = seconds + .045            # carry the note into the next one
                audio, speak = voice.note(n.midi, round(vel), held, rng, detune=tune(), release=part.release, ring=ring,
                                          slurred=joined, swell=part.swell)
                before = n if n.chord < 0 else None
                start = at - (0 if joined else part.lead * min(speak, .11))
                self.played.append((part.name, n.midi, at % self.seconds if self.loop else at, held,
                                    n.voice is None and not getattr(voice, 'pitch', None) and getattr(voice, 'tuned', True), bool(joined)))
                if self.loop and start < 0:
                    start += self.seconds            # an early pickup belongs to the end of the loop
                dsp.mix_into(stem, audio, start, self.rate)
            stems[part.name] = stem
        return stems

    @staticmethod
    def voices_of(part, note, short):
        if note.voice:
            return part.voices[note.voice]
        if short and 'short' in part.voices:
            return part.voices['short']
        return part.voices['long']

    def fold(self, stem):
        """Wrap the tail of a looping cue round to its start so the loop is seamless."""
        frames = round(self.seconds * self.rate)
        if not self.loop:
            return stem
        out = stem[:frames].copy()
        extra = stem[frames:]
        n = min(len(extra), frames)
        out[:n] += extra[:n]
        return out


def mixdown(band, stems, rooms, *, master_db=0.0, reference=-30.0, report=None):
    """Balance the stems, place them in the room and return the stereo mix (with reverb tail folded for loops).

    Every stem is first brought to the same loudness, so a part's level says how loud it is against the
    others whatever library its recordings came from. rooms: {name: (impulse, wet)}; a part sends
    part.room of itself to its room (part.room_name, or the first one).
    """
    frames = len(next(iter(stems.values())))
    dry = np.zeros((frames, 2), F)
    sends = {name: np.zeros((frames, 2), F) for name in rooms}
    for part in band.parts:
        if part.name not in stems:
            continue
        x = stems[part.name]
        if not np.abs(x).max() > 0:
            continue
        if part.low_cut:
            x = dsp.highpass(x, part.low_cut, band.rate)
        if part.air:
            x = dsp.shelf(x, 7000, part.air, band.rate)
        for kind, freq, gain in part.tone or ():
            x = dsp.shelf(x, freq, gain, band.rate, high=kind == 'high') if kind in ('low', 'high') else dsp.bell(x, freq, gain, band.rate)
        if part.width != 1:
            mid, side = x.mean(axis=1, keepdims=True), (x[:, :1] - x[:, 1:]) / 2
            x = np.concatenate([mid + part.width * side, mid - part.width * side], axis=1)
        loud = dsp.loudness(x, band.rate)['lufs']
        peak = 20 * np.log10(float(np.abs(x).max()))
        # A short stroke measures quieter than it is heard, so its peak may not rise further than 20 dB
        # above the common loudness.
        gain = dsp.db(min(reference - loud, reference + 20 - peak) + part.level) if np.isfinite(loud) and loud > -69 \
            else dsp.db(reference + 20 - peak + part.level)
        if report is not None:
            report[part.name] = dict(raw_lufs=round(float(loud), 1), raw_peak=round(peak, 1), level=part.level, notes=len(part.notes))
        x = dsp.pan(x, part.pan) * gain
        dry += x
        sends[part.room_name or next(iter(rooms))] += x * part.room
    out = dry
    for name, (impulse, wet) in rooms.items():
        tail = dsp.convolve(sends[name], impulse, wet=wet, rate=band.rate)
        if len(tail) > len(out):
            out = np.pad(out, ((0, len(tail) - len(out)), (0, 0)))
        out[:len(tail)] += tail
    return band.fold(out) * dsp.db(master_db)


def verify(band, stems):
    """Listen back to every part: is each note at the written pitch, and does it sound when it should?

    For each part, notes that start clear of the part's other notes are measured in the recorded stem.
    Returns {part: {notes, cents (median distance from the written pitch), wrong (notes that sound nearer
    to another semitone), octave (notes that sound an octave up), late_ms (median delay of the attack)}}.
    """
    out = {}
    rate = band.rate
    for part in band.parts:
        if part.name not in stems:
            continue
        mono = stems[part.name].mean(axis=1)
        mine = sorted((p for p in band.played if p[0] == part.name), key=lambda p: p[2])
        cents, wrong, octave, late, heard = [], 0, 0, [], 0
        for i, (_, midi, at, held, pitched, joined) in enumerate(mine):
            near = [q for j, q in enumerate(mine) if j != i and -.03 < q[2] - at < .22]
            if near or at < .05:
                continue
            a = round(at * rate)
            if not joined:                           # where does the attack really rise?
                window = np.abs(mono[max(0, a - round(.12 * rate)):a + round(.2 * rate)])
                env = np.convolve(window, np.ones(64) / 64, mode='same')
                floor = env[:round(.03 * rate)].mean()
                if env.max() > 4 * floor + 1e-5:
                    late.append((np.argmax(env > floor + .5 * (env.max() - floor)) - min(a, round(.12 * rate))) / rate * 1000)
            if not pitched or held < .12:
                continue
            seg = mono[a + round(.05 * rate):a + round(min(max(held, .15), .3) * rate)]
            if len(seg) < 1024 or np.abs(seg).max() < 1e-4:
                continue
            seg = seg - seg.mean()
            spec = np.fft.rfft(seg * np.hanning(len(seg)), 4 * len(seg))
            ac = np.fft.irfft(np.abs(spec) ** 2)
            score = {}
            for off in (-2, -1, 0, 1, 2):
                lag = rate / (440 * 2 ** ((midi + off - 69) / 12))
                lo, hi = int(lag * .985), int(np.ceil(lag * 1.015)) + 1
                if hi + 1 >= len(seg):
                    break
                k = lo + int(np.argmax(ac[lo:hi + 1]))
                score[off] = (float(ac[k]), k)
            if len(score) < 5 or ac[0] <= 0:
                continue
            heard += 1
            best = max(score, key=lambda o: score[o][0])
            if best != 0 and score[best][0] > 1.15 * score[0][0]:
                wrong += 1
                continue
            lag = rate / (440 * 2 ** ((midi - 69) / 12))
            lo, hi = int(lag * .96), int(np.ceil(lag * 1.04)) + 1
            k = lo + int(np.argmax(ac[lo:hi + 1]))
            y0, y1, y2 = ac[k - 1], ac[k], ac[k + 1]
            k += .5 * (y0 - y2) / (y0 - 2 * y1 + y2) if (y0 - 2 * y1 + y2) != 0 else 0
            cents.append(1200 * np.log2(lag / k))
            half = int(round(lag / 2))
            if half > 8 and ac[half - 2:half + 3].max() > .93 * score[0][0]:
                octave += 1
        out[part.name] = dict(notes=len(mine), measured=heard,
                              cents=round(float(np.median(cents)), 1) if cents else None,
                              spread=round(float(np.percentile(np.abs(cents), 90)), 1) if cents else None,
                              wrong=wrong, octave=octave,
                              late_ms=round(float(np.median(late)), 1) if late else None)
    return out
