"""Pack a standalone listening room. Arguments are the old src/audio and --scores directories."""
import argparse
from base64 import b64encode
import json
import html
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('before', type=Path)
parser.add_argument('scores', type=Path)
args = parser.parse_args()
out = root / 'shots/sound-review/sound-review.html'
out.parent.mkdir(parents=True, exist_ok=True)
audio, indices = {}, {}


def pack(key, path):
    audio[key] = b64encode(path.read_bytes()).decode('ascii')


for version, folder in [('A', args.before), ('B', root/'src/audio')]:
    for name in ['clips', 'theme', 'scenes']:
        indices[version+name] = json.loads((folder/(name+'.json')).read_text())
    for name in ['effects.wav', 'theme.mp3', 'yard-song.mp3', 'yard.mp3']:
        pack(version+name, folder/name)
pack('Bmarch.mp3', root/'src/audio/march.mp3')
with tempfile.TemporaryDirectory() as tmp:
    for study in ['clarinet', 'bassoon', 'marimba']:
        path = Path(tmp)/'study.mp3'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', args.scores/f'study-{study}.wav',
                        '-b:a', '160k', path], check=True)
        pack('B'+study, path)
page = Path(__file__).with_name('sound-review.template.html').read_text()
page = page.replace('CREDITS_TEXT', html.escape((root/'public/audio-credits.txt').read_text()))
out.write_text(page.replace('AUDIO_INDEX', json.dumps(indices)).replace('AUDIO_DATA', json.dumps(audio)))
print(out, out.stat().st_size)
