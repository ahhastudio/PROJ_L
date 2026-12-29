"""Play recorded instruments from SFZ sample libraries, offline.

Reads the part of the SFZ format that the free libraries listed in tools/studio/SOURCES.md use:
key and velocity ranges, alternating takes, release samples, tuning and volume. Before an instrument
is first used every recording is measured once (where the note really starts, how fast it speaks,
how far it is from equal temperament, how loud it is) and the result is kept in a cache file, so that
notes land on time and in tune however the recordings were trimmed.
"""
from dataclasses import dataclass, field
from pathlib import Path
import hashlib
import json
import re

import numpy as np
from scipy import signal

from . import dsp

F = np.float32
NAMES = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}
HEADER = re.compile(r'<(\w+)>')
OPCODE = re.compile(r'([A-Za-z_][A-Za-z0-9_]*)=')


def key(value, octave_offset=0, note_offset=0):
    """SFZ key: a MIDI number or a name such as c#4 (c4 is 60)."""
    value = str(value).strip().lower()
    if re.fullmatch(r'-?\d+', value):
        return int(value)
    m = re.fullmatch(r'([a-g])([#b]?)(-?\d+)', value)
    if not m:
        raise ValueError(f'not a key: {value}')
    return NAMES[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]] + 12 * (int(m[3]) + 1 + octave_offset) + note_offset


def _text(path, defines, seen=()):
    """SFZ source with comments removed, includes inlined and $variables replaced."""
    path = Path(path)
    out = []
    for line in path.read_text(encoding='utf-8', errors='replace').splitlines():
        line = line.split('//')[0]
        m = re.match(r'\s*#define\s+(\$\w+)\s+(\S+)', line)
        if m:
            defines[m[1]] = m[2]
            continue
        m = re.match(r'\s*#include\s+"([^"]+)"', line)
        if m:
            child = path.parent / m[1].replace('\\', '/')
            if child.exists() and child not in seen:
                out.append(_text(child, defines, (*seen, path)))
            continue
        for name in sorted(defines, key=len, reverse=True):
            line = line.replace(name, defines[name])
        out.append(line)
    return '\n'.join(out)


def parse(path):
    """Return the regions of an SFZ file as flat dictionaries, with inherited opcodes filled in."""
    path = Path(path)
    text = _text(path, {})
    scopes = {'control': {}, 'global': {}, 'master': {}, 'group': {}}
    regions = []
    parts = HEADER.split(text)
    for name, body in zip(parts[1::2], parts[2::2]):
        found = list(OPCODE.finditer(body))
        codes = {m[1]: body[m.end():found[i + 1].start() if i + 1 < len(found) else len(body)].strip()
                 for i, m in enumerate(found)}
        if name == 'region':
            regions.append({**scopes['control'], **scopes['global'], **scopes['master'], **scopes['group'], **codes})
        elif name in scopes:
            scopes[name] = codes
            for lower in ('global', 'master', 'group')[('global', 'master', 'group').index(name) + 1 if name != 'control' else 3:]:
                scopes[lower] = {}
    return regions


@dataclass
class Region:
    sample: Path
    lokey: int
    hikey: int
    center: int
    lovel: int = 0
    hivel: int = 127
    seq_length: int = 1
    seq_position: int = 1
    lorand: float = 0.0
    hirand: float = 1.0
    trigger: str = 'attack'
    volume: float = 0.0          # dB
    tune: float = 0.0            # cents, as written in the SFZ
    keytrack: float = 100.0
    veltrack: float = 100.0
    release: float = .3
    one_shot: bool = False
    label: str = ''
    offset: int = 0
    # measured
    start: int = 0               # frames of silence before the note
    speak: float = 0.0           # seconds from the start to half of the attack peak
    cents: float = 0.0           # measured distance from equal temperament
    hz: float = 0.0              # measured pitch of the recording
    level: float = 0.0           # dB RMS of the first second
    rate: int = 44100
    codes: dict = field(default_factory=dict, repr=False)


def regions_of(path, root=None):
    path = Path(path)
    out = []
    for c in parse(path):
        if 'sample' not in c or c['sample'].startswith('*'):
            continue
        oct_off, note_off = int(c.get('octave_offset', 0)), int(c.get('note_offset', 0))
        k = lambda name, default=None: key(c[name], oct_off, note_off) if name in c else default
        lo, hi = k('lokey', k('key', 0)), k('hikey', k('key', 127))
        center = k('pitch_keycenter', k('key', lo))
        base = Path(root) if root else path.parent
        sample = base / (c.get('default_path', '') + c['sample']).replace('\\', '/')
        out.append(Region(
            sample=sample, lokey=lo, hikey=hi, center=center,
            lovel=int(c.get('lovel', 0)), hivel=int(c.get('hivel', 127)),
            seq_length=int(c.get('seq_length', 1)), seq_position=int(c.get('seq_position', 1)),
            lorand=float(c.get('lorand', 0)), hirand=float(c.get('hirand', 1)),
            trigger=c.get('trigger', 'attack'), volume=float(c.get('volume', 0)),
            tune=float(c.get('tune', 0)) + 100 * float(c.get('transpose', 0)),
            keytrack=float(c.get('pitch_keytrack', 100)), veltrack=float(c.get('amp_veltrack', 100)),
            release=float(c.get('ampeg_release', .3)), one_shot=c.get('loop_mode') == 'one_shot',
            label=c.get('group_label', ''), offset=int(c.get('offset', 0)), codes=c))
    return out


def measure(region):
    """Find where the note starts, how quickly it speaks, its tuning and its level."""
    rate = dsp.native_rate(region.sample)
    x = dsp.read(region.sample, rate)
    mono = x.mean(axis=1)
    env = dsp.envelope(x, rate, .003)
    peak = float(env.max()) or 1e-9
    if env[:max(1, round(.002 * rate))].max() > .03 * peak:
        start = 0                                   # the recording was cut right at the note
    else:
        floor = float(np.median(env[:max(1, round(.004 * rate))]))
        over = np.flatnonzero(env > min(max(.03 * peak, 4 * floor), .2 * peak))
        start = max(0, int(over[0]) - round(.003 * rate)) if len(over) else 0
    first = env[start:start + round(.45 * rate)]
    speak = float(np.argmax(first > .5 * first.max()) / rate) if len(first) else 0.0
    second = x[start:start + rate]
    level = float(20 * np.log10(np.sqrt((second ** 2).mean()) + 1e-9))
    hz = 0.0
    if region.keytrack:
        a = start + round(min(.08, .25 * (len(mono) - start) / rate) * rate)
        seg = mono[a:a + round(.6 * rate)]
        if len(seg) > 2048:
            seg = seg - seg.mean()
            spec = np.fft.rfft(seg * np.hanning(len(seg)), 2 * len(seg))
            ac = np.fft.irfft(np.abs(spec) ** 2)[:len(seg)]
            # The pitch is the shortest period that repeats nearly as well as the best one. The file name
            # is not trusted for the octave: libraries disagree on whether middle C is C3 or C4.
            lo, hi = max(2, int(rate / 5000)), min(len(ac) - 2, int(rate / 24))
            if hi > lo + 4 and ac[0] > 0:
                best = float(ac[lo:hi].max())
                tops = lo + signal.argrelmax(ac[lo:hi])[0]
                tops = tops[ac[tops] >= .82 * best]
                if len(tops) and best > .25 * ac[0]:
                    one = _peak(ac, float(tops[0]), .04)
                    # then over about 20 ms worth of cycles for a fine reading at any pitch
                    cycles = max(1, min(round(.02 * rate / one[0]), int(len(seg) / 2.4 / one[0])))
                    many = _peak(ac, one[0] * cycles, .012) if cycles > 1 else one
                    hz = float(rate / ((many[0] / cycles) if many else one[0]))
    return dict(start=start, speak=speak, hz=hz, level=level, rate=rate)


def _peak(ac, lag, spread):
    """Best autocorrelation lag within spread (a fraction) of lag, refined by a parabola."""
    lo, hi = max(2, int(lag * (1 - spread))), min(len(ac) - 2, int(np.ceil(lag * (1 + spread))))
    if hi <= lo:
        return None
    i = lo + int(np.argmax(ac[lo:hi + 1]))
    y0, y1, y2 = ac[i - 1], ac[i], ac[i + 1]
    shift = .5 * (y0 - y2) / (y0 - 2 * y1 + y2) if (y0 - 2 * y1 + y2) != 0 else 0
    return i + float(np.clip(shift, -1, 1)), float(y1)


class Instrument:
    """One SFZ file. keep filters the regions (for a single articulation of a larger file)."""

    def __init__(self, path, root=None, cache=None, keep=None, rate=44100, tuned=True, name=None, regions=None,
                 find_octave=False, pitch=None, trust=70):
        """pitch(region) overrides the measured pitch of a recording (for drums and bells, whose partials
        are not harmonic). A measured pitch further than trust cents from the key is taken as a misreading."""
        self.path, self.rate, self.name, self.find_octave = Path(path), rate, name or Path(path).stem, find_octave
        self.pitch, self.trust = pitch, trust
        self.regions = regions if regions is not None else [r for r in regions_of(path, root) if keep is None or keep(r)]
        missing = sorted({str(r.sample) for r in self.regions if not r.sample.exists()})
        if missing:
            raise FileNotFoundError(f'{self.name}: {len(missing)} samples missing, first {missing[0]}')
        if not self.regions:
            raise ValueError(f'{self.name}: no regions')
        self._measure(Path(cache) if cache else None)
        self.tuned = tuned
        self.vary = 0            # borrow recordings from this many keys either side as alternating takes
        self.curve = 2.0         # loudness follows (velocity / 127) ** curve
        self._turn = {}
        self._sounds = {}

    def _measure(self, folder):
        tag = hashlib.sha1(str(self.path).encode()).hexdigest()[:10]
        file = folder / f'{self.name}-{tag}-3.json' if folder else None   # the 3 is the version of measure()
        table = json.loads(file.read_text()) if file and file.exists() else {}
        dirty = False
        for r in self.regions:
            k = str(r.sample)
            if k not in table:
                table[k] = measure(r)
                dirty = True
            for name, value in table[k].items():
                setattr(r, name, value)
        if file and dirty:
            folder.mkdir(parents=True, exist_ok=True)
            file.write_text(json.dumps(table, indent=1))
        self._tune()
        for trig in {r.trigger for r in self.regions}:
            group = sorted((r for r in self.regions if r.trigger == trig), key=lambda r: (r.lovel, r.center))
            self._level(group)

    def _tune(self):
        """Settle the octave the library's note names mean, then how far each recording is from its key."""
        pitched = [r for r in self.regions if r.keytrack and r.hz > 0 and r.trigger == 'attack']
        self.octave = self.unsure = 0
        if not pitched:
            return
        off = np.array([12 * np.log2(r.hz / (440 * 2 ** ((r.center - 69) / 12))) for r in pitched])
        self.octave = int(round(float(np.median(off)) / 12)) if getattr(self, 'find_octave', False) else 0
        if self.octave:
            for r in self.regions:
                if r.keytrack:
                    r.center += 12 * self.octave
                    r.lokey += 12 * self.octave
                    r.hikey += 12 * self.octave
        if self.pitch:                           # once the octave is known, a better reading of each note
            for r in self.regions:
                r.hz = self.pitch(r)
            pitched = [r for r in self.regions if r.keytrack and r.hz > 0 and r.trigger == 'attack']
        for r in self.regions:
            cents = 1200 * np.log2(r.hz / (440 * 2 ** ((r.center - 69) / 12))) if r.keytrack and r.hz > 0 else 0.0
            r.cents = float(cents) if abs(cents) < self.trust else 0.0      # further off than that is a misreading
        self.unsure = sum(1 for r in pitched if r.cents == 0.0 and r.hz > 0 and abs(1200 * np.log2(r.hz / (440 * 2 ** ((r.center - 69) / 12)))) >= self.trust)

    @staticmethod
    def _level(group):
        # Even out single recordings that are far louder or quieter than their neighbours.
        rank = lambda r: r.codes.get('_rank', r.hivel)
        ranks = sorted({rank(r) for r in group})
        for k in ranks:
            rs = [r for r in group if rank(r) == k]
            if len(rs) < 5:
                continue
            levels = np.array([r.level for r in rs])
            trend = signal.medfilt(np.pad(levels, 2, mode='edge'), 5)[2:-2]
            for r, off in zip(rs, levels - trend):
                r.codes['_even'] = float(-np.clip(off, -6, 6) * .7) if abs(off) > 2.5 else 0.0
        # Softer layers were recorded quieter. Bring every layer to the level of the loudest one, key by key,
        # so the layer chosen sets the colour of the note and the velocity curve alone sets how loud it is.
        if len(ranks) > 1:
            at = {k: {} for k in ranks}
            for r in group:                      # a mapping may already make up for its quiet layers
                at[rank(r)].setdefault(r.center, r.level + r.volume)
            for k in ranks:
                shared = [at[ranks[-1]][c] - at[k][c] for c in at[k] if c in at[ranks[-1]]]
                gap = float(np.median(shared)) if shared else float(np.median(list(at[ranks[-1]].values())) - np.median(list(at[k].values())))
                for r in group:
                    if rank(r) == k:
                        r.codes['_layer'] = float(np.clip(gap, -6, 24))

    @classmethod
    def from_files(cls, name, files, pattern, *, layers=None, cache=None, rate=44100, tuned=True, release=.3,
                   one_shot=False, fixed_key=None, volume=0.0, reach=5, pitch=None, trust=70):
        """Build an instrument from recordings whose names carry the note, the loudness layer and the take.

        pattern is a regular expression with the named groups note (such as C#4), and optionally layer and rr.
        layers lists the layer names from soft to loud; without it they are sorted. Unpitched instruments
        pass fixed_key and leave the note group out. reach is how many semitones the lowest and highest
        recordings may be stretched beyond themselves.
        """
        rx = re.compile(pattern, re.I)
        found = []
        for f in sorted(map(Path, files)):
            m = rx.search(f.name)
            if not m:
                continue
            g = m.groupdict()
            note = fixed_key if fixed_key is not None else key(g['note'])
            found.append((note, (g.get('layer') or '').lower(), int(g.get('rr') or 1), f))
        if not found:
            raise ValueError(f'{name}: no file matches {pattern}')
        order = [l.lower() for l in layers] if layers else sorted({l for _, l, _, _ in found})
        regions = []
        for note in sorted({n for n, *_ in found}):
            here = sorted({l for n, l, _, _ in found if n == note}, key=order.index)
            for i, layer in enumerate(here):
                lovel = 0 if i == 0 else round(127 * i / len(here)) + 1
                hivel = 127 if i == len(here) - 1 else round(127 * (i + 1) / len(here))
                takes = sorted(f for n, l, _, f in found if n == note and l == layer)
                for k, f in enumerate(takes):
                    regions.append(Region(sample=f, lokey=note, hikey=note, center=note, lovel=lovel, hivel=hivel,
                                          seq_length=len(takes), seq_position=k + 1, release=release, one_shot=one_shot,
                                          keytrack=0.0 if fixed_key is not None else 100.0, volume=volume, label=layer,
                                          codes={'_rank': order.index(layer)}))
        if fixed_key is None:           # each recording covers the keys up to halfway to its neighbours
            notes = sorted({r.center for r in regions})
            for i, note in enumerate(notes):
                lo = note - reach if i == 0 else (notes[i - 1] + note) // 2 + 1
                hi = note + reach if i == len(notes) - 1 else (note + notes[i + 1]) // 2
                for r in regions:
                    if r.center == note:
                        r.lokey, r.hikey = lo, hi
        return cls(Path(files[0]).parent / name, cache=cache, rate=rate, tuned=tuned and fixed_key is None, name=name,
                   regions=regions, find_octave=fixed_key is None, pitch=pitch, trust=trust)

    @property
    def low(self):
        return min(r.lokey for r in self.regions if r.trigger == 'attack')

    @property
    def high(self):
        return max(r.hikey for r in self.regions if r.trigger == 'attack')

    def pick(self, midi, velocity, rng, trigger='attack'):
        """The regions that sound for this key and velocity, honouring alternating takes."""
        hits = [r for r in self.regions if r.trigger == trigger and r.lokey <= midi <= r.hikey and r.lovel <= velocity <= r.hivel]
        if not hits and trigger == 'attack':        # outside the mapped range: borrow the nearest key
            near = min((r for r in self.regions if r.trigger == 'attack' and r.lovel <= velocity <= r.hivel),
                       key=lambda r: min(abs(midi - r.lokey), abs(midi - r.hikey)), default=None)
            hits = [r for r in self.regions if near and r.trigger == 'attack' and (r.lokey, r.hikey) == (near.lokey, near.hikey)
                    and r.lovel <= velocity <= r.hivel]
        if not hits:
            return []
        if self.vary and trigger == 'attack' and max(r.seq_length for r in hits) == 1:
            # A library with one take per note repeats itself exactly. A player never does, so now and then
            # take the recording of a neighbouring key instead; note() tunes it to the key that was asked for.
            turn = self._turn.get((midi, 'vary'), int(rng.integers(3)))
            self._turn[(midi, 'vary')] = turn + 1
            centers = sorted({r.center for r in self.regions if r.trigger == 'attack' and r.keytrack})
            here = hits[0].center
            near = [c for c in centers if c != here and abs(c - here) <= self.vary]
            if near and turn % 3:
                other = near[(turn // 3 + turn % 3) % len(near)]
                borrowed = [r for r in self.regions if r.trigger == 'attack' and r.center == other and r.lovel <= velocity <= r.hivel]
                hits = borrowed or hits
        length = max(r.seq_length for r in hits)
        if length > 1:
            turn = self._turn.get((midi, trigger), int(rng.integers(length)))
            self._turn[(midi, trigger)] = turn + 1
            hits = [r for r in hits if r.seq_length == 1 or r.seq_position == turn % r.seq_length + 1] or hits
        if any(r.lorand > 0 or r.hirand < 1 for r in hits):
            draw = rng.random()
            hits = [r for r in hits if r.lorand <= draw < r.hirand] or hits
        return hits

    def _sound(self, region, ratio):
        k = (str(region.sample), round(ratio, 5))
        if k not in self._sounds:
            x = dsp.cached(str(region.sample), region.rate)[max(region.start, region.offset):]
            y = dsp.stretch(x, ratio * region.rate / self.rate).copy()
            self._sounds[k] = dsp.fade(y, .0007, 0, self.rate)     # no step if the file starts away from zero
        return self._sounds[k]

    def note(self, midi, velocity, seconds, rng, *, detune=0.0, gain=1.0, release=None, soften=True, ring=False,
             slurred=0.0, swell=0.0):
        """Render one note. Returns (audio, lead): lead is how many seconds before the beat it should start.

        seconds is how long the key is held. ring lets plucked and struck notes sound to their natural end.
        slurred (seconds) joins the note to the one before it: the tongued or bowed start of the recording
        is skipped and the note fades in over that time. swell (dB) lets a held note bloom and taper.
        """
        hits = self.pick(midi, velocity, rng)
        if not hits:
            return np.zeros((1, 2), F), 0.0
        out, lead = None, 0.0
        for r in hits:
            cents = (midi - r.center) * r.keytrack + r.tune + detune - (r.cents if self.tuned and r.keytrack else 0)
            x = self._sound(r, 2 ** (cents / 1200))
            if slurred:
                skip = min(len(x) // 4, round((r.speak + .5 * slurred) * self.rate))
                x = dsp.fade(x[skip:].copy(), slurred, 0, self.rate, curve=.6)
            hold = round(seconds * self.rate)
            fall = r.release if release is None else release
            if r.one_shot or ring:
                y = x.copy()
            else:
                n = min(len(x), hold + round(fall * self.rate * 3))
                y = x[:n].copy()
                if hold < n:                        # let go of the key: an exponential release
                    y[hold:] *= np.exp(-np.arange(n - hold) / (fall * self.rate / 2.2))[:, None].astype(F)
                    dsp.fade(y, 0, min(.03, fall), self.rate)
            if swell and hold > .35 * self.rate:    # a held note is never flat: it blooms, then tapers
                n = min(len(y), hold)
                t = np.arange(n) / n
                y[:n] *= dsp.db(swell * (np.sin(np.pi * np.minimum(1, t / .45) / 2) ** 2 * (1 - .8 * np.maximum(0, (t - .6) / .4) ** 2) - .55))[:, None].astype(F)
            amp = dsp.db(r.volume + r.codes.get('_even', 0.0) + r.codes.get('_layer', 0.0)) * (velocity / 127) ** (self.curve * r.veltrack / 100) * gain
            y *= amp
            top = min(92, r.hivel)                  # within a layer, quieter playing is also darker
            if soften and velocity < top:
                y = dsp.shelf(y, 3800, -(top - velocity) * .075, self.rate)
            if out is None:
                out = y
            else:
                n = max(len(out), len(y))
                out = np.pad(out, ((0, n - len(out)), (0, 0))) + np.pad(y, ((0, n - len(y)), (0, 0)))
            lead = max(lead, r.speak)
        return out, lead

    def release_note(self, midi, velocity, rng, gain=1.0):
        """A recorded release (key-up noise, damper, string stop) if the library has one."""
        hits = self.pick(midi, velocity, rng, 'release')
        if not hits:
            return None
        r = hits[0]
        cents = (midi - r.center) * r.keytrack + r.tune
        x = self._sound(r, 2 ** (cents / 1200))
        return x * dsp.db(r.volume) * (velocity / 127) ** (2 * r.veltrack / 100) * gain
