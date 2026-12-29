"""Write the credits that ship with the game and the list of every recording the sound is made from.

    python3 tools/audio-credits.py

Reads tools/sfx/sources.json (written by bake-sfx.py) and tools/sfx/ambience-sources.json (written by
bake-ambience.py), and writes public/audio-credits.txt and tools/sfx/README.md. Run it after either bake.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/'
INSTRUMENTS = [
    ('Versilian Studios Chamber Orchestra 2, Community Edition', 'Versilian Studios', 'https://github.com/sgossner/VSCO-2-CE',
     'strings, woodwind, brass, timpani, percussion'),
    ('Versilian Community Sample Library', 'Versilian Studios', 'https://github.com/sgossner/VCSL',
     'marimba, vibraphone, glockenspiel, xylophone, harp, kalimba, hand chimes, wine glasses, hand percussion'),
    ('Spanish Classical Guitar', 'FreePats project', 'https://github.com/freepats/spanish-classical-guitar', 'guitar'),
    ('Meatbass', 'Karoryfer Samples', 'https://github.com/sfzinstruments/karoryfer.meatbass', 'plucked upright bass'),
]
FAMILIES = {'ui': 'menus and rewards', 'heroes': 'hero attacks', 'unions': 'union attacks and guardians',
            'breaks': 'destruction and the house', 'raid': 'raids', 'events': 'ending, cat and bees',
            'ambience': 'garden and marching beds'}


def packs():
    merged = {}
    for name in ('sources.json', 'ambience-sources.json'):
        for folder, pack in json.loads((ROOT / 'tools/sfx' / name).read_text()).items():
            if folder in merged:
                merged[folder]['families'] += [f for f in pack['families'] if f not in merged[folder]['families']]
                for file, cuts in pack['files'].items():
                    merged[folder]['files'][file] = sorted(set(merged[folder]['files'].get(file, []) + cuts))
            else:
                merged[folder] = pack
    return dict(sorted(merged.items(), key=lambda item: item[1]['title'].lower()))


def author(pack):
    return pack['author'].split(' (')[0]


def credits(all_packs):
    by = [p for p in all_packs.values() if p['licence'].startswith('CC BY')]
    free = [p for p in all_packs.values() if not p['licence'].startswith('CC BY')]
    lines = [
        'Slay From Home  /  One more turn in bed', '',
        'Everything you hear was recorded: the music is played on recordings of acoustic instruments, and the',
        'sound effects are edited from recordings of real things. Nothing is synthesized or generated.', '',
        'MUSIC', '',
        'Original score, performed with these recorded instruments (all CC0 1.0):',
        *[f'  {title}, {who}. {url}' for title, who, url, _ in INSTRUMENTS], '',
        'Halls and rooms: Voxengo impulse responses, https://www.voxengo.com/impulses/', '',
        'SOUND EFFECTS AND AMBIENCE', '',
        'The recordings below were cut, layered, filtered and changed in speed and level for the game.', '',
        'Used under Creative Commons Attribution licences',
        '(CC BY 3.0: https://creativecommons.org/licenses/by/3.0/, CC BY 4.0: https://creativecommons.org/licenses/by/4.0/):',
        *[f'  {p["credit"]}' for p in by], '',
        f'In the public domain or released under CC0 1.0 ({CC0}), with thanks:',
        *[f'  "{p["title"]}", {author(p)}. {p["url"]}' for p in free], '',
    ]
    return '\n'.join(lines)


def readme(all_packs):
    excerpts = sum(len(cuts) for p in all_packs.values() for cuts in p['files'].values())
    lines = [
        '# Where every sound effect comes from', '',
        'This file is written by `python3 tools/audio-credits.py`; do not edit it by hand.', '',
        f'The effects and the two ambience beds are edited from {sum(len(p["files"]) for p in all_packs.values())} recordings'
        f' ({excerpts} excerpts) in {len(all_packs)} packs. Nothing is synthesized and nothing is generated.'
        ' The recordings are not in the repository: they live in the library folder described in'
        ' `tools/studio/SOURCES.md`, under `sfx/`, with the licence of every folder in its `INDEX.json`.', '',
        '- `tools/sfx_cues/` builds each effect; `tools/bake-sfx.py` balances them and writes `src/audio/effects.wav`'
        ' and `src/audio/clips.json`.',
        '- `tools/bake-ambience.py` writes `src/audio/yard.mp3` and `src/audio/march.mp3`.',
        '- `tools/sfx/levels.json` holds the length and level the game expects of every take.',
        '- `tools/sfx/sources.json` and `tools/sfx/ambience-sources.json` are the lists below as data, with the place'
        ' of every excerpt in seconds.', '',
        'A build stops if a recording comes from a folder whose licence is not CC0, public domain or CC BY.'
        ' Credits for the CC BY recordings ship with the game in `public/audio-credits.txt`.', '',
        '## Notes on the licences', '',
        '- The USC folders are the USC Optical Sound Effects Library on archive.org (studio effects from the 1930s'
        ' to the 1980s, given to the USC School of Cinematic Arts). Each item page states "CC0 1.0 Universal".',
        '- The radio aporee field recordings carry the Public Domain Mark, a label chosen by the recordist rather'
        ' than a CC0 waiver.',
        '- The PDsounds.org recordings are tagged public domain on Wikimedia Commons.', '',
        '## Packs', '',
        '| Pack | By | Licence | Used for | Recordings |',
        '|---|---|---|---|---|',
    ]
    for folder, p in all_packs.items():
        used = ', '.join(FAMILIES[f] for f in p['families'])
        lines.append(f'| [{p["title"]}]({p["url"]}) | {author(p)} | {p["licence"]} | {used} | {len(p["files"])} |')
    lines += ['', '## Recordings', '']
    for folder, p in all_packs.items():
        lines += [f'### {p["title"]}', '', f'`{folder}/`, {p["licence"]}', '']
        lines += [f'- `{file}`' + (f' at {", ".join(f"{c:g}" for c in cuts)} s' if any(cuts) else '') for file, cuts in p['files'].items()]
        lines.append('')
    return '\n'.join(lines)


if __name__ == '__main__':
    all_packs = packs()
    (ROOT / 'public/audio-credits.txt').write_text(credits(all_packs))
    (ROOT / 'tools/sfx/README.md').write_text(readme(all_packs))
    by = sum(p['licence'].startswith('CC BY') for p in all_packs.values())
    print(f'{len(all_packs)} packs, {by} with a credit line')
