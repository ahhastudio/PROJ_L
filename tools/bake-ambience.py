"""Bake stereo, gapless beds from two WAV recordings (garden, marching)."""
import argparse
import subprocess
from pathlib import Path
import numpy as np
from scipy import signal
from scipy.io import wavfile
from scipy.ndimage import gaussian_filter


def garden(x, rate):
    # Separate short, pitched chirps from the steady broadband rustle.
    # A single smooth mask for both channels keeps the birds in place.
    size = 4 * round(rate * .008)
    window = dict(fs=rate, nperseg=size, noverlap=3*size//4)
    f, _, z = signal.stft(x.T, **window)
    power = gaussian_filter(np.mean(abs(z)**2, axis=0), (.9, 1.6))
    floor = np.median(power, axis=1, keepdims=True)
    contrast = 10 * np.log10((power + 1e-16) / (floor + 1e-16))
    calls = gaussian_filter(np.interp(contrast, [6, 15], [0, 1])**2, (.8, 1.2))
    calls *= np.interp(f, [900, 1600, 5200, 6900], [0, 1, 1, 0])[:, None]
    breeze = np.interp(f, [50, 180, 500, 1000, 1800, 4000],
                       [.01, .099, .061, .031, .012, .003])[:, None]
    y = signal.istft(z * (breeze + calls), **window)[1].T[:len(x)]
    return .14 * np.tanh(y / .14)


def march(x, rate):
    # Let the gaps between footsteps go quiet, even at maximum zoom.
    envelope = np.sqrt(gaussian_filter(np.mean(x*x, axis=1), rate * .022))
    return x * np.interp(envelope, [.05, .16], [.19, .5])[:, None]


def render(path, name, band, seconds, process):
    rate, pcm = wavfile.read(path)
    y = signal.sosfilt(signal.butter(2, band, 'bandpass', fs=rate, output='sos'), pcm, axis=0)
    y = y[round(.6*rate):-round(.6*rate)]
    n = round(seconds*rate)
    assert len(y) > 2*n and y.shape[1] == 2
    # Establish the reference level before cleanup so the noise stays down.
    y *= .11 / np.sqrt(np.mean(y*y))
    y = process(y, rate)
    y = .58 * y.mean(axis=1, keepdims=True) + .42 * y
    phase = np.linspace(0, np.pi/2, n)[:, None]
    seam = y[-n:] * np.cos(phase) + y[:n] * np.sin(phase)
    y = np.concatenate((y[n:-n], seam))
    y = np.roll(y, -round(1.2*rate), axis=0)
    target = Path(__file__).resolve().parents[1] / 'src/audio' / name
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(rate),
                    '-ac', '2', '-i', '-', '-ar', '24000', '-b:a', '96k', target],
                   input=y.astype('<f4').tobytes(), check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('garden')
    parser.add_argument('march')
    args = parser.parse_args()
    render(args.garden, 'yard.mp3', [105, 7600], 3, garden)
    render(args.march, 'march.mp3', [85, 2100], 2, march)
