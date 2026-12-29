"""Shared audio helpers for the Slay From Home sound tools (NumPy, SciPy and FFmpeg only).

Audio is float32, shaped (frames, 2). Nothing here synthesizes a tone: every sound the
tools make starts from a recording.
"""
from fractions import Fraction
from functools import lru_cache
from pathlib import Path
import re
import subprocess

import numpy as np
from scipy import signal

F = np.float32


def read(path, rate, start=0.0, seconds=None):
    """Decode any audio file to stereo float32 at rate."""
    cmd = ['ffmpeg', '-v', 'error']
    if start:
        cmd += ['-ss', f'{start:.6f}']
    if seconds is not None:
        cmd += ['-t', f'{seconds:.6f}']
    cmd += ['-i', str(path), '-f', 'f32le', '-ac', '2', '-ar', str(rate), '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, '<f4').reshape(-1, 2).copy()


def native_rate(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate',
                          '-of', 'csv=p=0', str(path)], capture_output=True, text=True, check=True).stdout
    return int(out.strip().split('\n')[0])


def write_wav(path, x, rate, bits=16):
    """Write a 16 or 24 bit PCM WAV. TPDF dither keeps quiet tails clean at 16 bits."""
    from scipy.io import wavfile
    x = np.atleast_2d(np.asarray(x, np.float64).T).T
    if bits == 16:
        rng = np.random.default_rng(7)
        y = x * 32767 + rng.random(x.shape) - rng.random(x.shape)
        wavfile.write(str(path), rate, np.clip(np.rint(y), -32768, 32767).astype('<i2'))
    else:
        wavfile.write(str(path), rate, np.clip(np.rint(x * 2147483647), -2147483648, 2147483647).astype('<i4'))


def write_flac(path, x, rate):
    """Write a lossless 16 bit FLAC (through FFmpeg)."""
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(rate), '-ac', '2', '-i', '-',
                    '-sample_fmt', 's16', '-compression_level', '8', str(path)],
                   input=np.ascontiguousarray(x, '<f4').tobytes(), check=True)


def probe(path):
    """Length in seconds, channels and sample rate of an audio file."""
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries',
                          'stream=sample_rate,channels:format=duration', '-of', 'json', str(path)],
                         capture_output=True, text=True, check=True).stdout
    import json
    doc = json.loads(out)
    return dict(seconds=float(doc['format']['duration']), channels=int(doc['streams'][0]['channels']),
                rate=int(doc['streams'][0]['sample_rate']))


def stretch(x, ratio):
    """Resample so the sound plays ratio times faster (higher). Band-limited."""
    if abs(ratio - 1) < 1e-6:
        return x
    f = Fraction(1 / ratio).limit_denominator(1200)
    return signal.resample_poly(x, f.numerator, f.denominator, axis=0).astype(F)


def convert(x, source, target):
    """Change the sample rate without changing the sound."""
    if source == target:
        return x
    f = Fraction(target, source)
    return signal.resample_poly(x, f.numerator, f.denominator, axis=0).astype(F)


def db(value):
    return 10 ** (value / 20)


def fade(x, head=0.0, tail=0.0, rate=48000, curve=1.0):
    """Fade the ends in place and return x. Raised-cosine, curve bends the tail."""
    a, b = min(len(x), round(head * rate)), min(len(x), round(tail * rate))
    if a > 1:
        x[:a] *= (.5 - .5 * np.cos(np.linspace(0, np.pi, a)))[:, None].astype(F)
    if b > 1:
        x[-b:] *= ((.5 + .5 * np.cos(np.linspace(0, np.pi, b))) ** curve)[:, None].astype(F)
    return x


def mix_into(track, x, at, rate, gain=1.0):
    """Add x to track starting at seconds. Samples before zero are dropped, the end is clipped."""
    i = round(at * rate)
    if i < 0:
        x, i = x[-i:], 0
    n = min(len(x), len(track) - i)
    if n > 0:
        track[i:i + n] += x[:n] * gain


def sos(kind, freq, rate, order=2):
    return signal.butter(order, freq, btype=kind, fs=rate, output='sos')


def highpass(x, freq, rate, order=2):
    return signal.sosfilt(sos('highpass', freq, rate, order), x, axis=0).astype(F)


def lowpass(x, freq, rate, order=2):
    return signal.sosfilt(sos('lowpass', freq, rate, order), x, axis=0).astype(F)


def shelf(x, freq, gain_db, rate, high=True, q=.707):
    """RBJ shelving filter."""
    a = 10 ** (gain_db / 40)
    w = 2 * np.pi * freq / rate
    cw, alpha = np.cos(w), np.sin(w) / (2 * q)
    k = 2 * np.sqrt(a) * alpha
    s = -1 if high else 1
    b0 = a * ((a + 1) - s * (a - 1) * cw + k)
    b1 = s * 2 * a * ((a - 1) - s * (a + 1) * cw)
    b2 = a * ((a + 1) - s * (a - 1) * cw - k)
    a0 = (a + 1) + s * (a - 1) * cw + k
    a1 = -s * 2 * ((a - 1) + s * (a + 1) * cw)
    a2 = (a + 1) + s * (a - 1) * cw - k
    return signal.lfilter([b0 / a0, b1 / a0, b2 / a0], [1, a1 / a0, a2 / a0], x, axis=0).astype(F)


def bell(x, freq, gain_db, rate, q=1.0):
    """RBJ peaking filter."""
    a = 10 ** (gain_db / 40)
    w = 2 * np.pi * freq / rate
    alpha = np.sin(w) / (2 * q)
    b = [1 + alpha * a, -2 * np.cos(w), 1 - alpha * a]
    den = [1 + alpha / a, -2 * np.cos(w), 1 - alpha / a]
    return signal.lfilter(np.array(b) / den[0], np.array(den) / den[0], x, axis=0).astype(F)


def pan(x, position):
    """Move a stereo recording left or right while keeping its own width.

    position is -1 (left) to 1 (right). The far channel is folded into the near one instead of being
    thrown away, and the result keeps the power of the original.
    """
    p = float(np.clip(position, -1, 1))
    if p == 0:
        return x
    k = abs(p)
    near, far = (1, 0) if p > 0 else (0, 1)
    y = np.empty_like(x)
    y[:, far] = x[:, far] * (1 - k)
    y[:, near] = x[:, near] + x[:, far] * k
    return (y * np.sqrt(1 / (1 - k + k * k))).astype(F)


def envelope(x, rate, window=.01):
    """Peak envelope of the louder channel, one value per frame."""
    n = max(1, round(window * rate))
    from scipy.ndimage import maximum_filter1d
    return maximum_filter1d(np.abs(x).max(axis=1), n, mode='nearest')


def _recover(need, coef):
    gain = np.empty_like(need)
    g = 1.0
    for i in range(len(need)):
        g = 1 - (1 - g) * coef
        if need[i] < g:
            g = need[i]
        gain[i] = g
    return gain


try:                                    # the loop above is the only slow spot; Numba is optional
    import numba
    _recover = numba.njit(cache=True)(_recover)
except Exception:                       # pragma: no cover
    pass


def limit(x, rate, ceiling=.89, lookahead=.004, release=.12):
    """Look-ahead peak limiter. Leaves anything under the ceiling untouched."""
    from scipy.ndimage import minimum_filter1d
    need = np.minimum(1, ceiling / np.maximum(np.abs(x).max(axis=1), 1e-9)).astype(np.float64)
    n = max(1, round(lookahead * rate))
    need = minimum_filter1d(need, 2 * n + 1, mode='nearest')        # reach the reduction before the peak arrives
    gain = _recover(need, float(np.exp(-1 / (release * rate))))
    window = np.hanning(2 * n + 1)
    smooth = np.convolve(gain, window / window.sum(), mode='same')
    return (x * np.minimum(gain, smooth)[:, None]).astype(F)


def glue(x, rate, threshold_db=-18, ratio=1.6, attack=.03, release=.25, makeup_db=0):
    """A slow, gentle bus compressor. It follows the level of the whole mix, both channels alike."""
    level = np.sqrt(signal.sosfilt(sos('lowpass', 1 / (2 * np.pi * attack), rate, 1), (x ** 2).mean(axis=1)).clip(1e-12))
    over = np.maximum(0, 20 * np.log10(level) - threshold_db)
    reduction = over * (1 - 1 / ratio)
    reduction = signal.sosfilt(sos('lowpass', 1 / (2 * np.pi * release), rate, 1), reduction)
    return (x * db(makeup_db - reduction)[:, None]).astype(F)


def loudness(x, rate):
    """Integrated loudness, loudness range and true peak (EBU R128, measured by FFmpeg)."""
    done = subprocess.run(['ffmpeg', '-nostats', '-hide_banner', '-f', 'f32le', '-ar', str(rate), '-ac', '2', '-i', '-',
                           '-af', 'ebur128=framelog=quiet:peak=true', '-f', 'null', '-'],
                          input=np.ascontiguousarray(x, '<f4').tobytes(), capture_output=True, check=True).stderr
    grab = lambda pattern: float(re.findall(pattern, done)[-1])
    return dict(lufs=grab(rb'I:\s+(-?[\d.]+) LUFS'), lra=grab(rb'LRA:\s+(-?[\d.]+) LU'), peak_db=grab(rb'Peak:\s+(-?[\d.]+|-inf) dBFS'))


def convolve(x, impulse, wet=1.0, dry=0.0, predelay=0.0, rate=48000):
    """Convolution reverb with a stereo impulse response (left to left, right to right)."""
    tail = np.stack([signal.fftconvolve(x[:, c], impulse[:, c]) for c in (0, 1)], axis=1)
    out = np.zeros((len(tail) + round(predelay * rate), 2), F)
    out[:len(x)] += dry * x
    out[round(predelay * rate):] += wet * tail
    return out


@lru_cache(maxsize=None)
def cached(path, rate):
    return read(path, rate)


def find(folder, pattern):
    """Files under folder whose path matches the regular expression, sorted."""
    rx = re.compile(pattern, re.I)
    return sorted(p for p in Path(folder).rglob('*') if p.is_file() and rx.search(str(p)))
