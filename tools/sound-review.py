"""Build the page on which the old and the new sound of the game are compared by ear.

    python3 tools/sound-review.py [--before origin/main]

Writes shots/sound-review/sound-review.html and, beside it, data/*.js: the game's own audio files of both
versions (A: the given commit, B: the working tree), wrapped so that the page opens with a double click.
What is said about each sound comes from tools/sound-review.notes.json; every cue of the game must be there.
"""
import argparse
from base64 import b64encode
import html
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
FILES = ['theme.mp3', 'yard-song.mp3', 'raid-song.mp3', 'yard.mp3', 'march.mp3', 'effects.wav']
INDEXES = ['clips', 'theme', 'scenes']

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--before', default='origin/main', help='the commit that holds the old sound')
args = parser.parse_args()


def old(name):
    return subprocess.run(['git', 'show', f'{args.before}:src/audio/{name}'], cwd=ROOT, capture_output=True, check=True).stdout


out = ROOT / 'shots/sound-review'
(out / 'data').mkdir(parents=True, exist_ok=True)
index = {'A': {n: json.loads(old(n + '.json')) for n in INDEXES},
         'B': {n: json.loads((ROOT / f'src/audio/{n}.json').read_text()) for n in INDEXES}}
size = 0
for name in FILES:
    for version, data in [('A', old(name)), ('B', (ROOT / 'src/audio' / name).read_bytes())]:
        key = f'{version}-{name.rsplit(".", 1)[0]}'
        text = f"(window.SOUND=window.SOUND||{{}})['{key}']='{b64encode(data).decode('ascii')}'\n"
        (out / 'data' / f'{key}.js').write_text(text)
        size += len(text)

notes = json.loads((ROOT / 'tools/sound-review.notes.json').read_text())
told = {item['key'] for group in notes['groups'] if group['kind'] == 'sfx' for item in group['items']}
cues = set(index['B']['clips']['clips'])
if told != cues:
    raise SystemExit(f'notes are missing {sorted(cues - told)} and name unknown cues {sorted(told - cues)}')
if set(index['A']['clips']['clips']) != cues:
    raise SystemExit('the two versions do not hold the same cues')

page = (ROOT / 'tools/sound-review.template.html').read_text()
page = page.replace('CREDITS_TEXT', html.escape((ROOT / 'public/audio-credits.txt').read_text()))
page = page.replace('AUDIO_INDEX', json.dumps(index)).replace('REVIEW_NOTES', json.dumps(notes, ensure_ascii=False))
(out / 'sound-review.html').write_text(page)
print(out / 'sound-review.html', f'{len(page) / 1e3:.0f} kB page, {size / 1e6:.0f} MB of sound beside it,',
      sum(len(g['items']) for g in notes['groups']), 'items')
