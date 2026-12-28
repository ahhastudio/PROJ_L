"""Render One more turn in bed with SynthDive 646085d, SciPy and FFmpeg.
Run PYTHONPATH=/path/to/synthdive python3 tools/bake-music.py
Optional --scores DIR keeps the editable JSON, audition scores and lossless prints.
"""
import argparse
import json
import re
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly
from synthdive import render
from home_score import cue, garden, war

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'src/audio'
RATE = 44100


def print_track(folder, name, score, target, credits):
    (folder/f'{name}.json').write_text(json.dumps(score, ensure_ascii=False, indent=2)+'\n')
    path = folder/f'{name}.wav'
    report = render(score, path)
    if report['attribution_required']:
        credits.update(report['attributions'])
    if report['loop'] and report['boundary_delta'] > .04:
        raise ValueError(f'{name} has a discontinuity at its loop point')
    rate, data = wavfile.read(path)
    x = resample_poly(data.astype('f')/32768, RATE//300, rate//300, axis=0,
                      padtype='wrap' if report['loop'] else 'constant')
    x = x[:round(report['seconds']*RATE)]
    if name == 'reveal':
        x *= np.interp(np.arange(len(x))/RATE, [5.1, 5.6, 8.25, 8.35], [1, 1.42, 1.42, 0])[:,None]
    if not report['loop']:
        n = RATE//8
        x[-n:] *= np.linspace(1, 0, n)[:,None]
    measurement = subprocess.run(['ffmpeg','-nostats','-hide_banner','-f','f32le','-ar',str(RATE),
                                  '-ac','2','-i','-','-af','ebur128=framelog=quiet','-f','null','-'],
                                 input=x.tobytes(), capture_output=True, check=True)
    lufs = float(re.findall(rb'I:\s+(-?[\d.]+) LUFS', measurement.stderr)[-1])
    x *= 10**((target-lufs)/20)
    print(name, report['seconds'], 'seconds', lufs, '->', target, 'LUFS', flush=True)
    return .93*np.tanh(x/.93)


def album(folder, filename, tracks, credits):
    index = {}
    pad = RATE//10
    with tempfile.TemporaryFile() as pcm:
        for name, score, target in tracks:
            wave = print_track(folder, name, score, target, credits)
            start = pcm.tell()//4 + pad
            index[name] = [start, start + len(wave)]
            # Give the encoder identical neighbours either side of each loop.
            wave = np.pad(wave, ((pad,pad),(0,0)), mode='wrap' if score['kind']=='bgm' else 'constant')
            pcm.write(np.rint(wave*32767).astype('<i2').tobytes())
        pcm.seek(0)
        subprocess.run(['ffmpeg','-v','error','-y','-f','s16le','-ar',str(RATE),'-ac','2',
                        '-i','-','-b:a','160k','-map_metadata','-1',str(OUT/filename)], stdin=pcm, check=True)
    return index


def build(folder):
    folder.mkdir(exist_ok=True, parents=True)
    credits = set()
    theme = album(folder, 'theme.mp3', [
        ('reveal', cue(False), -16), ('flight', war('flight'), -17), ('team', war('team'), -15),
        ('lord', war('lord'), -16), ('home', cue(True), -17)], credits)
    scenes = album(folder, 'yard-song.mp3', [('yard', garden(), -19), ('defense', garden(True), -19)], credits)
    scenes.update(album(folder, 'raid-song.mp3', [
        ('raid', war('raid'), -19), ('battle', war('battle'), -18), ('crowd', war('crowd'), -20)], credits))
    for name, doc in [('scenes', dict(rate=RATE, beat=round(60*RATE/126), clips=scenes)),
                      ('theme', dict(rate=RATE, clips=theme))]:
        (OUT/(name+'.json')).write_text(json.dumps(doc, indent=2)+'\n')
    # This file is included in the web export by Vite.
    (ROOT/'public/audio-credits.txt').write_text(
        'Slay From Home  /  One more turn in bed\nOriginal music rendered with SynthDive. '
        'The wordless choir was arranged, mixed, resampled and encoded for the game.\n\n'
        + '\n\n'.join(sorted(credits)) + '\n\nGarden and marching ambience made with OpenAI Sound.\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--scores', type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        build(args.scores or Path(tmp))
        if args.scores:
            for voice in ('clarinet','marimba','bassoon'):
                print_track(args.scores, 'study-'+voice, garden(audition=(voice, -12 if voice=='bassoon' else 0)), -19, set())
