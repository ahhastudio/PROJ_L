"""Measurements that stand in for a pair of ears: every baked sound is checked with these numbers.

They can prove a file is clean (no clicks, clipping, DC, dead air, broken loop), how bright, wide and
dynamic it is, and that it sits at the intended loudness. They cannot tell whether it is pleasant.
"""
import numpy as np
from scipy import signal

from . import dsp

BANDS = [('sub', 20, 60), ('low', 60, 250), ('lowmid', 250, 1000), ('mid', 1000, 4000), ('high', 4000, 10000), ('air', 10000, 20000)]


def report(x, rate, loop=False):
    x = np.asarray(x, np.float64)
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    mono = x.mean(axis=1)
    out = dict(seconds=round(len(x) / rate, 3), peak=round(float(np.abs(x).max()), 4), dc=round(float(np.abs(x.mean(axis=0)).max()), 5))
    out['clipped'] = int((np.abs(x) >= .999).sum())
    # Spectrum balance
    f, p = signal.welch(mono, rate, nperseg=min(len(mono), 8192))
    total = p.sum() + 1e-30
    out['bands_db'] = {name: round(float(10 * np.log10(p[(f >= lo) & (f < hi)].sum() / total + 1e-12)), 1) for name, lo, hi in BANDS}
    cum = np.cumsum(p) / total
    out['rolloff_99'] = int(f[min(len(f) - 1, np.searchsorted(cum, .99))])
    out['rolloff_999'] = int(f[min(len(f) - 1, np.searchsorted(cum, .999))])
    # Stereo
    l, r = x[:, 0], x[:, 1]
    mid, side = (l + r) / 2, (l - r) / 2
    out['width'] = round(float(np.sqrt((side ** 2).mean() / ((mid ** 2).mean() + 1e-20))), 3)
    out['correlation'] = round(float(np.corrcoef(l, r)[0, 1]) if l.std() > 0 and r.std() > 0 else 1.0, 3)
    # Clicks: an edit leaves a step that lasts exactly one sample. A recorded attack, however sharp,
    # was band-limited by the recorder and spreads over several samples, so its neighbours are large too.
    d = np.abs(np.diff(mono))
    around = np.maximum(np.r_[d[1:], 0], np.r_[0, d[:-1]]) + 1e-9
    local = signal.fftconvolve(d, np.ones(2048) / 2048, mode='same') + 1e-7
    out['clicks'] = int(((d > 6 * around) & (d > 10 * local) & (d > .03)).sum())
    # Longest silence inside the sound
    env = dsp.envelope(x.astype('f'), rate, .02)
    quiet = env < 10 ** (-66 / 20)
    run = longest = 0
    for q in quiet[::max(1, rate // 200)]:
        run = run + 1 if q else 0
        longest = max(longest, run)
    out['longest_silence'] = round(longest / 200, 2)
    if len(x) > rate:
        loud = dsp.loudness(x.astype('f'), rate)
        out.update(lufs=loud['lufs'], lra=loud['lra'], true_peak_db=loud['peak_db'])
    else:
        out['rms_db'] = round(float(10 * np.log10((x ** 2).mean() + 1e-20)), 1)
    if loop:
        n = max(8, round(.012 * rate))
        seam = np.abs(x[0] - x[-1]).max()
        typical = np.abs(np.diff(x[-n:], axis=0)).mean() + np.abs(np.diff(x[:n], axis=0)).mean() + 1e-9
        out['loop_step'] = round(float(seam / typical), 2)       # near 1 means the wrap is as smooth as its surroundings
        a, b = np.sqrt((x[:rate // 4] ** 2).mean()), np.sqrt((x[-rate // 4:] ** 2).mean())
        out['loop_level_db'] = round(float(20 * np.log10((a + 1e-9) / (b + 1e-9))), 1)
    return out


def problems(r, loop=False, quiet_ok=False):
    """Plain-language list of what is wrong with a measured sound. Empty means clean."""
    bad = []
    if r['clipped']:
        bad.append(f"{r['clipped']} clipped samples")
    if r['dc'] > .004:
        bad.append(f"DC offset {r['dc']}")
    if r['clicks']:
        bad.append(f"{r['clicks']} clicks")
    if r['peak'] < .02 and not quiet_ok:
        bad.append('almost silent')
    if r.get('true_peak_db', -9) > -.3:
        bad.append(f"true peak {r['true_peak_db']} dBFS")
    if loop and r.get('loop_step', 0) > 6:
        bad.append(f"loop seam step {r['loop_step']}")
    return bad
