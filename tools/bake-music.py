"""Lazy Hero – Five More Minutes. Original synth score, no external recordings.
Run python3 tools/bake-music.py with NumPy, SciPy and ffmpeg installed.
"""

from pathlib import Path
import subprocess, json
import numpy as np
from scipy import signal

R = 44100
rng = np.random.default_rng(642)
pi = 2 * np.pi
s = np.sin
mix = np.zeros((R * 32, 2))
wet = mix.copy()


def add(at, x, v, p=0, w=0.15):
    a = round((at + 0.08) * R)
    z = x[:, None] * v * np.sqrt([1 - p, 1 + p])
    mix[a : a + len(x)] += z
    wet[a : a + len(x)] += z * w


def noise(t, f, g):
    x = signal.sosfilt(
        signal.butter(2, [f, g], fs=R, btype="bandpass", output="sos"),
        rng.normal(size=len(t)),
    )
    return x / np.std(x)


def note(a, m, d, k, v, p=0):
    f = 440 * 2 ** ((m - 69) / 12)
    t = np.arange(round((d + 0.35) * R)) / R
    e = lambda b: np.exp(-t * b)
    env = lambda b, r: (1 - e(1 / b)) * np.exp(-np.maximum(t - d, 0) / r)
    u = pi * f * t
    w = 0.21
    if k == "flute":
        h = u + 0.24 * e(75) + 0.27 * s(pi * 5.4 * t) * (1 - e(4))
        y = (
            (
                s(h)
                + 0.16 * s(2 * h)
                + 0.08 * s(3 * h)
                + noise(t, 1600, 4500) * (0.016 + 0.045 * e(38))
            )
            * env(0.018, 0.042)
            * (0.8 + 0.3 * e(8))
        )
        w = 0.31
    if k == "bell":
        y = (
            (
                s(u)
                + 0.36 * s(2.008 * u) * e(5)
                + 0.22 * s(4.08 * u) * e(11)
                + 0.12 * s(6.14 * u) * e(10)
            )
            * env(0.002, 0.16)
            * e(2.8)
        )
        w = 0.4
    if k == "pluck":
        y = (
            (
                s(u + 0.6 * e(19) * s(2 * u))
                + 0.43 * s(2 * u) * e(6)
                + 0.24 * s(3 * u) * e(9)
                + 0.08 * noise(t, 950, 3200) * e(70)
            )
            * env(0.003, 0.029)
            * e(7)
        )
    if k == "bass":
        y = (
            np.tanh(
                1.35 * s(u + 0.17 * e(75))
                + 0.52 * s(2 * u)
                + 0.26 * s(3 * u) * e(7)
                + 0.19 * s(4 * u) * e(7)
            )
            * env(0.005, 0.025)
            * (0.75 + 0.34 * e(10))
        )
        w = 0.03
    if k == "horn":
        h = u + 0.55 * e(54) + 0.21 * s(pi * 5.4 * t) * (1 - e(3))
        y = (
            sum(
                s(i * h)
                * i ** (-0.92)
                * np.exp(-i * (0.05 + 0.17 * e(58) + 0.052 * (1 - e(7))))
                for i in range(1, 15)
            )
            * env(0.012, 0.045)
            * (1 + 0.25 * e(8))
        )
        w = 0.28
    if k == "string":
        y = sum(s(i * u) * i ** (-1.12) for i in range(1, 10)) * env(0.04, 0.07)
        w = 0.35
    add(a, y, v, p, w)


def drum(a, k, v, p=0):
    t = (
        np.arange(
            round(R * dict(k=0.42, s=0.4, h=0.105, o=0.38, c=1.85, t=0.5, r=0.62)[k])
        )
        / R
    )
    e = lambda b: np.exp(-t * b)
    if k == "k":
        x = s(pi * (51 * t + 2.1 * (1 - e(48)))) * e(11) + 0.18 * noise(
            t, 2000, 7500
        ) * e(155)
    if k == "s":
        x = (
            0.48 * noise(t, 1250, 10800) * e(16)
            + s(pi * (182 * t + 0.6 * (1 - e(58)))) * e(25)
            + 0.25 * s(pi * 341 * t) * e(23)
        )
    if k in "hoc":
        x = (noise(t, 6500, 15000) + 0.32 * noise(t, 3200, 6300)) * e(
            dict(h=53, o=12, c=2.65)[k]
        )
    if k == "t":
        x = (
            s(pi * ((122 - 55 * p) * t + 0.86 * (1 - e(30))))
            + 0.2 * noise(t, 370, 2100) * e(25)
        ) * e(10)
    if k == "r":
        x = noise(t, 2200, 8500) * (t / 0.62) ** 3
    add(
        a,
        x * (1 - e(1200)) * np.clip((t[-1] - t) * 180, 0, 1),
        v,
        p,
        0.04 if k in "kh" else 0.19,
    )


G = [55, 59, 62, 67]
A = [57, 60, 64, 67]
D = [54, 57, 60, 62]
B = [54, 59, 62, 66]
E = [55, 59, 64, 67]
C = [55, 60, 64, 67]
ch = [(43, G), (38, G), (45, A), (38, D), (47, B), (40, E), (48, C), (38, D)]
tune = [
    (0, 67, 0.88),
    (1, 71, 0.36),
    (1.5, 74, 0.37),
    (2, 76, 0.65),
    (3, 74, 0.88),
    (4, 72, 0.8),
    (5, 76, 0.49),
    (5.5, 72, 0.36),
    (6, 69, 0.78),
    (7, 66, 0.43),
    (7.5, 69, 0.37),
    (8, 71, 0.82),
    (9, 74, 0.4),
    (9.5, 79, 0.47),
    (10, 78, 0.68),
    (11, 76, 0.77),
    (12, 72, 0.81),
    (13, 71, 0.39),
    (13.5, 67, 0.31),
    (14, 69, 1.04),
]

tracks = []
index = {}


def finish(key, seconds, loop=True):
    n = round(seconds * R)
    # Fold reverb and releases back into the next downbeat, then add codec guard samples.
    audio = mix[round(0.08 * R) : round(0.08 * R) + n + 2 * R].copy()
    for i in range(2):
        t = np.arange(int(R * 1.6)) / R
        ir = rng.normal(size=len(t)) * np.exp(-4.6 * t) * (t > 0.028)
        ir = signal.sosfilt(
            signal.butter(2, [220, 6300], fs=R, btype="bandpass", output="sos"), ir
        )
        ir /= np.linalg.norm(ir)
        audio[:, i] += signal.fftconvolve(
            wet[round(0.08 * R) : round(0.08 * R) + len(audio), i]
            + 0.28 * wet[round(0.08 * R) : round(0.08 * R) + len(audio), 1 - i],
            ir,
        )[: len(audio)]
    if loop:
        audio[: 2 * R] += audio[n:]
    audio = 0.76 * np.tanh(0.69 * audio[:n])
    pad = R // 10
    start = sum(map(len, tracks)) + pad
    index[key] = [start, start + n]
    tracks.append(
        np.pad(audio, ((pad, pad), (0, 0)), mode="wrap" if loop else "constant")
    )
    mix.fill(0)
    wet.fill(0)


beat = 60 / 88


def swing(q):
    return beat * (q + (0.105 if q % 1 == 0.5 else 0))


def yard(q, m, d):
    t = swing(q)
    note(t, m, d * beat, "flute", 0.25, 0.06)
    if q % 2 == 0 or q == 9.5:
        note(t + 0.008, m + 12, 0.49, "bell", 0.079, -0.32)


for q, m, d in tune:
    yard(q, m, d)
    note(swing(q + 16), m, 0.43 * d, "bell", 0.17, 0.18)
    if q % 2 == 0:
        note(swing(q + 16.5), m - 12, 0.2, "pluck", 0.11, -0.3)
yard(31, 66, 0.48)
for j, (root, h) in enumerate(ch * 2):
    q = j * 2
    note(swing(q), root, 0.36, "bass", 0.295)
    note(swing(q), root + 12, 0.19, "pluck", 0.1, -0.2)
    for i, m in enumerate(h):
        note(swing(q + 1) + i * 0.012, m, 0.17, "pluck", 0.114, -0.39)
        if j % 2 == 0:
            note(swing(q + 1.5) + i * 0.008, m, 0.1, "pluck", 0.046, 0.43)
    if j % 2:
        note(swing(q + 0.5), h[2] + 12, 0.14, "pluck", 0.136, 0.45)
    for x in [0, 0.5, 1, 1.5]:
        drum(swing(q + x), "h", 0.013 if x % 1 == 0 else 0.028, 0.36)
    drum(swing(q + 1), "s", 0.048, -0.08)

finish("yard", beat * 32)


def action(full):
    b = 60 / (158 if full else 140)

    def hit(x):
        return x * b

    melody = tune[:-1] + [
        (14, 69, 0.74),
        (15, 74, 0.33),
        (15.5, 76, 0.31),
        (16, 79, 1.32),
        (17.5, 76, 0.37),
        (18, 78, 0.66),
        (19, 74, 0.42),
        (19.5, 71, 0.33),
        (20, 76, 0.72),
        (21, 74, 0.36),
        (21.5, 71, 0.35),
        (22, 74, 1.41),
        (24, 72, 0.76),
        (25, 76, 0.35),
        (25.5, 79, 0.35),
        (26, 81, 0.64),
        (27, 78, 0.37),
        (27.5, 74, 0.36),
        (28, 79, 2.24),
    ]
    for q, m, d in melody:
        if not full:
            note(hit(q), m, b * d, "flute", 0.23)
            note(hit(q), m - 12, b * d, "horn", 0.10, -0.25)
            continue
        for dt, detune, p, v in [
            (0, 0, 0.06, 0.197),
            (0.012, 0.065, -0.37, 0.104),
            (0.017, -0.08, 0.43, 0.107),
        ]:
            note(hit(q) + dt, m + detune, b * d, "horn", v, p)
        note(hit(q), m - 12, b * d, "horn", 0.105, -0.05)
        if q % 2 == 0:
            note(hit(q), m + 12, b * d, "bell", 0.09, 0.28)
    chords = ch + [(36, C), (38, D), (40, E), (35, G), (36, C), (38, D), (31, G)]
    for j, (root, h) in enumerate(chords):
        q = j * 2
        if j in [0, 4, 8, 12, 14]:
            drum(hit(q), "c", 0.093, -0.33)
        for i, m in enumerate(h):
            note(
                hit(q) + 0.009 * i,
                m + 0.08,
                1.05 if j == 14 else 0.67,
                "string",
                0.054,
                (-1) ** i * 0.68,
            )
            note(
                hit(q) + 0.01 * i,
                m - 0.08,
                1.05 if j == 14 else 0.67,
                "string",
                0.049,
                -((-1) ** i) * 0.7,
            )
            if full and i != 2:
                for off in [0] if j == 14 else [0, 1.5]:
                    note(
                        hit(q + off),
                        m - 12,
                        0.72 if j == 14 else 0.117,
                        "horn",
                        0.083,
                        0.24,
                    )
        if j == 14:
            note(hit(q), root, 0.93, "bass", 0.42)
            note(hit(q), root + 12, 0.88, "bass", 0.21)
            drum(hit(q), "k", 0.65)
            break
        for i in range(4):
            x = hit(q + i * 0.5)
            note(
                x,
                root + (12 if i == 3 else 0),
                0.154,
                "bass",
                0.31 if i % 2 == 0 else 0.264,
            )
            drum(x, "o" if i == 3 and j % 2 else "h", 0.049 if i % 2 else 0.037, 0.43)
            for z in range(2):
                note(
                    x + z * 0.25 * b,
                    h[[0, 1, 2, 3, 2, 1, 3, 1][2 * i + z]] + 12,
                    0.085,
                    "pluck",
                    0.107,
                    (-1) ** i * 0.52,
                )
        drum(hit(q), "k", 0.54)
        if j % 2 == 0:
            drum(hit(q + 1.5), "k", 0.36)
        drum(hit(q + 1), "s", 0.325)
        if j in (3, 7, 11, 13):
            for i in range(3):
                drum(
                    hit(q + 1.25 + 0.25 * i),
                    "t" if i or j == 13 else "s",
                    0.215 + i * 0.045,
                    i * 0.48 - 0.47,
                )

    for i in range(4):
        drum(hit(31 + i * 0.25), "t", 0.17 + i * 0.036, i * 0.31 - 0.51)
    finish("team" if full else "flight", b * 32)


action(False)
action(True)
# Minor-key call and response. The siege adds a galloping low ostinato.
for siege in (True, False):
    b = 60 / (148 if siege else 96)
    chords = [
        (31, [55, 58, 62]),
        (39, [55, 58, 63]),
        (36, [55, 60, 63]),
        (38, [54, 57, 62]),
    ]
    for j, (root, h) in enumerate(chords):
        start = 4 * b * j
        for i, m in enumerate(h):
            note(start, m, 3.8 * b, "string", 0.11, i * 0.55 - 0.55)
            note(start, m - 12, 1.78 * b, "horn", 0.11, 0.42 - i * 0.42)
        for i in range(4):
            a = start + b * i
            note(a, root, 0.7 * b, "bass", 0.32)
            drum(a, "k" if i % 2 == 0 else "t", 0.38, i * 0.19 - 0.35)
            if siege:
                note(a + 0.5 * b, root + 12, 0.32 * b, "bass", 0.21)
                drum(a + 0.5 * b, "h", 0.064, 0.45)
                if i % 2:
                    drum(a, "s", 0.26)
            else:
                note(a, h[i % 3] + 12, 0.46, "bell", 0.12, -0.25)
        if j % 2 == 0:
            drum(start, "c", 0.07)
    for q, m, d in tune:
        m = {71: 70, 76: 75, 66: 66}.get(m, m)
        note(b * q, m - (0 if siege else 12), d * b, "horn", 0.19, 0.1)
    finish("raid" if siege else "lord", 16 * b)
# sleepy tag
for i, m in enumerate([79, 74, 71, 67]):
    a = 0 + [0, 0.31, 0.51, 0.92][i]
    note(a, m, 0.31, "bell", 0.153, -0.21)
    note(a, m - 12, 0.22, "pluck", 0.144, 0.19)
    if i == 3:
        note(a, 43, 0.42, "bass", 0.194)

finish("home", 2.8, False)
out = Path(__file__).resolve().parents[1] / "src/audio"
pcm = (np.concatenate(tracks) * 32767).astype("<i2")
subprocess.run(
    [
        "ffmpeg",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "s16le",
        "-ar",
        str(R),
        "-ac",
        "2",
        "-i",
        "-",
        "-codec:a",
        "libmp3lame",
        "-b:a",
        "160k",
        str(out / "theme.mp3"),
    ],
    input=pcm.tobytes(),
    check=True,
)
(out / "theme.json").write_text(json.dumps(dict(rate=R, clips=index), indent=2) + "\n")
