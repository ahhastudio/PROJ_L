"""The instruments of the band: which recordings each one is built from.

Every sound here is a recording of a real instrument, one note at a time, from the free libraries listed
in tools/studio/SOURCES.md. The libraries are large and are not part of this repository; point
STUDIO_LIBRARY at the folder that holds them (see SOURCES.md for the layout).
"""
from functools import lru_cache
from pathlib import Path
import os

import numpy as np
from scipy import signal

from . import dsp
from .sfz import Instrument

LIBRARY = Path(os.environ.get('STUDIO_LIBRARY', Path(__file__).resolve().parents[2] / '.studio-library'))
NOTE = r'(?P<note>[A-G](?:#|b(?=-?\d))?-?\d)'      # C#4, Eb2, A0

VCSL = {
    # name: (folder under VCSL, file-name pattern, layers from soft to loud, options)
    # Metal and wooden bars are tuned by their maker and their partials mislead a pitch reading: tuned=False
    # keeps them as they are.
    'marimba': ('Idiophones/Struck Idiophones/Marimba', rf'Marimba_hit_Outrigger_{NOTE}_(?P<layer>soft|med|loud)_(?P<rr>\d+)', ['soft', 'med', 'loud'], {}),
    'vibes': ('Idiophones/Struck Idiophones/Vibraphone/Soft Mallets', rf'Vibes_soft_{NOTE}_v(?P<layer>\d)_rr(?P<rr>\d)', None, dict(tuned=False)),
    'vibes_hard': ('Idiophones/Struck Idiophones/Vibraphone/Hard Mallets', rf'Vibes_hard_{NOTE}_v(?P<layer>\d)_rr(?P<rr>\d)', None, dict(tuned=False)),
    'glock': ('Idiophones/Struck Idiophones/Glockenspiel', rf'glock_(?P<layer>soft|medium|loud)_{NOTE}_(?P<rr>\d+)', ['soft', 'medium', 'loud'], dict(pitch='bar', trust=100)),
    'xylophone': ('Idiophones/Struck Idiophones/Xylophone/Soft Mallets', rf'Xylo_Soft_{NOTE}_(?P<layer>pp|ff)_(?P<rr>\d+)', ['pp', 'ff'], dict(pitch='bar', trust=100)),
    'xylophone_hard': ('Idiophones/Struck Idiophones/Xylophone/Hard Mallets', rf'Xylo_Hard_{NOTE}_(?P<layer>pp|ff)_(?P<rr>\d+)', ['pp', 'ff'], dict(pitch='bar', trust=100)),
    'harp': ('Chordophones/Composite Chordophones/Concert Harp', rf'KSHarp_{NOTE}_(?P<layer>mf|f)(?P<rr>\d)', ['mf', 'f'], {}),
    'folk_harp': ('Chordophones/Composite Chordophones/Folk Harp', rf'EWHarp_Normal_{NOTE}_v(?P<layer>\d)_RR(?P<rr>\d)', None, {}),
    'kalimba': ('Idiophones/Plucked Idiophones/Kalimba, Kenya', rf'Mbira6_Normal_MainSpirit_{NOTE}_k\d+_vl(?P<layer>\d)_rr(?P<rr>\d)', None, dict(pitch='bar', trust=100)),
    'hand_chimes': ('Idiophones/Struck Idiophones/Hand Chimes', rf'sus_{NOTE}_r(?P<rr>\d+)_main', None, {}),
    # a bell's partials are not harmonic, so its pitch is taken from its name
    'chimes': ('Idiophones/Struck Idiophones/Tubular Bells 1', rf'chimes_{NOTE}_(?P<layer>pp|p|f|ff)_rr(?P<rr>\d)', ['pp', 'p', 'f', 'ff'], dict(tuned=False)),
    'recorder': ('Aerophones/Edge-blown Aerophones/Baroque Soprano Recorder/Sustain', rf'SopRecorder_Sus_{NOTE}_rr(?P<rr>\d)', None, {}),
    'recorder_short': ('Aerophones/Edge-blown Aerophones/Baroque Soprano Recorder/Staccato', rf'SopRecorder_Stac_{NOTE}_rr(?P<rr>\d)', None, {}),
    'alto_recorder': ('Aerophones/Edge-blown Aerophones/Baroque Alto Recorder/Sustain', rf'AltRecorder_Sus_{NOTE}_rr(?P<rr>\d)', None, {}),
    'alto_recorder_short': ('Aerophones/Edge-blown Aerophones/Baroque Alto Recorder/Staccato', rf'AltRecorder_Stac_{NOTE}_rr(?P<rr>\d)', None, {}),
    'ocarina': ('Aerophones/Edge-blown Aerophones/Ocarina, Typical/Sustains/SusVib', rf'StdOcarina_SusVib_{NOTE}', None, {}),
    'strumstick': ('Chordophones/Composite Chordophones/Strumstick/Finger', rf'Strumstick_Finger_Str\d_Main_{NOTE}_vl(?P<layer>\d)_rr(?P<rr>\d)', None, {}),
}

# Drums and hand percussion: one playable piece per group of takes. (folder, pattern, layers)
PIECES = {
    'shaker_down': ('Idiophones/Struck Idiophones/Shaker, Small', r'Mid_ShakerLowFaster_Down_rr(?P<rr>\d)', None),
    'shaker_up': ('Idiophones/Struck Idiophones/Shaker, Small', r'Mid_ShakerLowFaster_Up_rr(?P<rr>\d)', None),
    'shaker_hit': ('Idiophones/Struck Idiophones/Shaker, Large', r'LShaker_Hit_rr(?P<rr>\d)', None),
    'cajon_low': ('Idiophones/Struck Idiophones/Cajon', r'Cajon_hit1_(?P<layer>mp|f|fff)_rr(?P<rr>\d)', ['mp', 'f', 'fff']),
    'cajon_mid': ('Idiophones/Struck Idiophones/Cajon', r'Cajon_hit2_(?P<layer>pp|mp|f)_rr(?P<rr>\d)', ['pp', 'mp', 'f']),
    'cajon_high': ('Idiophones/Struck Idiophones/Cajon', r'Cajon_hit3_(?P<layer>pp|mp|f|ff)_rr(?P<rr>\d)', ['pp', 'mp', 'f', 'ff']),
    'frame_low': ('Membranophones/Struck Membranophones/Frame Drum', r'HDrumL_Hit_v(?P<layer>\d)_rr(?P<rr>\d)', None),
    'frame_low_muted': ('Membranophones/Struck Membranophones/Frame Drum', r'HDrumL_HitMuted_v(?P<layer>\d)_rr(?P<rr>\d)', None),
    'frame_high': ('Membranophones/Struck Membranophones/Frame Drum', r'HDrumS_Hit_v(?P<layer>\d)_rr(?P<rr>\d)', None),
    'frame_high_muted': ('Membranophones/Struck Membranophones/Frame Drum', r'HDrumS_HitMuted_v(?P<layer>\d)_rr(?P<rr>\d)', None),
    'bongo_high': ('Membranophones/Struck Membranophones/Bongos', r'BongoH_Hit1_v(?P<layer>\d)_rr(?P<rr>\d)', None),
    'bongo_high_muted': ('Membranophones/Struck Membranophones/Bongos', r'BongoH_HitMuted1_v(?P<layer>\d)_rr(?P<rr>\d)', None),
    'bongo_low': ('Membranophones/Struck Membranophones/Bongos', r'BongoL_Hit1_v(?P<layer>\d)_rr(?P<rr>\d)', None),
    'tambourine': ('Idiophones/Struck Idiophones/Tambourine 1', r'Tamb1_Hit_v(?P<layer>\d)_rr(?P<rr>\d)', None),
    'tambourine_shake': ('Idiophones/Struck Idiophones/Tambourine 1', r'Tamb1_Shake_rr(?P<rr>\d)', None),
    'woodblock': ('Idiophones/Struck Idiophones/Woodblock', r'wood_click_(?P<layer>pp|f)_rr(?P<rr>\d)', ['pp', 'f']),
    'claves': ('Idiophones/Struck Idiophones/Claves', r'Claves1_Hit_v(?P<layer>\d)_rr(?P<rr>\d)', None),
    'clap': ('Idiophones/Struck Idiophones/Claps', r'Clap_rr(?P<rr>\d)', None),
    'snare': ('Membranophones/Struck Membranophones/Snare Drum, Modern 1', r'Snare2_HitSN_v(?P<layer>\d)_rr(?P<rr>\d)', None),
    'snare_off': ('Membranophones/Struck Membranophones/Snare Drum, Modern 1', r'Snare2_HitNS_v(?P<layer>\d)_rr(?P<rr>\d)', None),
    'field_snare': ('Membranophones/Struck Membranophones/Snare Drum, Rope Tension/Hi', r'RopeSnare_hi_sn_Main_vl(?P<layer>\d)_rr(?P<rr>\d)', None),
    'field_drum': ('Membranophones/Struck Membranophones/Snare Drum, Rope Tension/Low', r'RopeSnare_low_ns_Main_vl(?P<layer>\d)_rr(?P<rr>\d)', None),
    'bass_drum': ('Membranophones/Struck Membranophones/Bass Drum 2', r'bassdrum_hit_(?P<layer>pp|mp|mf|f|ff)(?P<rr>\d?)', ['pp', 'mp', 'mf', 'f', 'ff']),
    'crash': ('Idiophones/Struck Idiophones/Clash Cymbals 1', r'cymbal_crash1_(?P<layer>pp|mp|mf|ff)(?P<rr>\d)', ['pp', 'mp', 'mf', 'ff']),
    'cymbal': ('Idiophones/Struck Idiophones/Suspended Cymbal 1', r'susCymb1_hit_(?P<layer>mp|f|fff)(?P<rr>\d)', ['mp', 'f', 'fff']),
    'triangle': ('Idiophones/Struck Idiophones/Triangles', r'triangle1_hit_(?P<layer>pp|mp)\.', ['pp', 'mp']),
    'sleigh': ('Idiophones/Struck Idiophones/Sleigh Bells', r'Sleighbells_Hit_rr(?P<rr>\d)', None),
    'sidestick': ('Membranophones/Struck Membranophones/Snare Drum, Rope Tension', r'RopeSnare_sidestick_Main_vl(?P<layer>\d)_rr(?P<rr>\d)', None),
    'cymbal_swell': ('Idiophones/Struck Idiophones/Suspended Cymbal 1', r'susCymb1_cresc_1\.5s', None),
    'anvil': ('Idiophones/Struck Idiophones/Anvil', r'Anvil_Hit1_v(?P<layer>\d)_rr(?P<rr>\d)', None),
}

VSCO = {
    # name: (sfz mapping, options)
    'bass': 'ContrabassPizz', 'bass_bow': 'ContrabassSusVB', 'bass_short': 'ContrabassSpic',
    'cellos': 'CelloEnsSusVib', 'cellos_short': 'CelloEnsSpic', 'cellos_pizz': 'CelloEnsPizz',
    'violas': 'ViolaEnsSusVib', 'violas_short': 'ViolaEnsSpic', 'violas_pizz': 'ViolaEnsPizz',
    'violins': 'ViolinEnsSusVib', 'violins_short': 'ViolinEnsSpic', 'violins_pizz': 'ViolinEnsPizz',
    'violins_trem': 'ViolinEnsTrem', 'cellos_trem': 'CelloEnsTrem',
    'clarinet': 'ClarinetSus', 'clarinet_short': 'ClarinetStac', 'bassoon': 'BassoonSus', 'bassoon_short': 'BassoonStac',
    'flute': 'FluteSusVib', 'flute_short': 'FluteStac', 'oboe': 'OboeSusVib', 'oboe_short': 'OboeStac',
    'piccolo_short': 'PiccoloStac',
    'horn': 'FHornSus', 'horn_short': 'FHornStac', 'trumpet': 'TrumpetSus', 'trumpet_short': 'TrumpetStac',
    'trombone': 'TromboneSus', 'trombone_short': 'TromboneStac', 'tuba': 'TubaSus', 'tuba_short': 'TubaStac',
    'timpani': 'Timpani', 'timpani_roll': 'TimpaniRolls', 'upright_piano': 'UprightPiano', 'organ': 'OrganQuiet',
    'orch_harp': 'Harp', 'orch_glock': 'Glockenspiel', 'tubular_bells': 'TubularBells',
}


def principal(region):
    """The note a kettledrum is heard at: its lowest strong partial, not a harmonic fundamental."""
    x = dsp.cached(str(region.sample), region.rate).mean(axis=1)
    x = x[region.start + round(.1 * region.rate):region.start + round(1.1 * region.rate)]
    spec = np.abs(np.fft.rfft(x * np.hanning(len(x)), 8 * len(x)))
    freq = np.fft.rfftfreq(8 * len(x), 1 / region.rate)
    band = (freq > 60) & (freq < 330)
    tops = signal.argrelmax(np.where(band, spec, 0), order=40)[0]
    tops = tops[spec[tops] > .3 * spec[band].max()]
    return float(freq[tops[0]]) if len(tops) else 0.0


def bar(region):
    """The pitch of a struck bar or tine: its partial nearest the named note. Such sounds are not harmonic,
    so the period of the wave says little, but the first partial is what the ear takes as the note."""
    x = dsp.cached(str(region.sample), region.rate).mean(axis=1)
    x = x[region.start + round(.02 * region.rate):region.start + round(.62 * region.rate)]
    if len(x) < 2048:
        return 0.0
    spec = np.abs(np.fft.rfft(x * np.hanning(len(x)), 8 * len(x)))
    freq = np.fft.rfftfreq(8 * len(x), 1 / region.rate)
    named = 440 * 2 ** ((region.center - 69) / 12)
    near = (freq > named * .93) & (freq < named * 1.075)
    i = int(np.argmax(np.where(near, spec, 0)))
    return float(freq[i]) if spec[i] > .05 * spec.max() else 0.0


def cache():
    folder = LIBRARY / '_measured'
    return folder


@lru_cache(maxsize=None)
def get(name):
    """The named instrument, built on first use."""
    if name in VCSL:
        folder, pattern, layers, options = VCSL[name]
        files = sorted((LIBRARY / 'VCSL' / folder).rglob('*.wav'))
        options = {**options, 'pitch': bar} if options.get('pitch') == 'bar' else options
        return Instrument.from_files(name, files, pattern, layers=layers, cache=cache(), **options)
    if name in PIECES:
        folder, pattern, layers = PIECES[name]
        files = sorted((LIBRARY / 'VCSL' / folder).rglob('*.wav'))
        return Instrument.from_files(name, files, pattern, layers=layers, cache=cache(), fixed_key=60, one_shot=True)
    if name in VSCO:
        root = LIBRARY / 'VSCO-2-CE'
        drum = dict(pitch=principal, trust=130) if name.startswith('timpani') else {}
        return Instrument(root / 'sfz' / f'{VSCO[name]}.sfz', root=root, cache=cache(), name=name, **drum)
    if name == 'upright_bass':      # plucked double bass, four takes of every note
        files = sorted((LIBRARY / 'karoryfer.meatbass' / 'Samples' / 'pizz').glob('*.wav'))
        return Instrument.from_files(name, files, rf'^{NOTE}_vl(?P<layer>\d)_rr(?P<rr>\d)', cache=cache(), release=.2)
    if name == 'piano':             # a concert grand, sixteen strengths of touch on every third key
        files = sorted((LIBRARY / 'SalamanderGrandPiano' / 'Samples').glob('*.flac'))
        return Instrument.from_files(name, files, rf'^{NOTE}v(?P<layer>\d+)\.flac$', layers=[str(i) for i in range(1, 17)],
                                     cache=cache(), release=.22, tuned=False)      # keep the tuner's stretch
    if name == 'guitar':
        g = Instrument(LIBRARY / 'spanish-classical-guitar' / 'SpanishClassicalGuitar-20190618.sfz', cache=cache(), name=name)
        g.vary = 2
        return g
    raise KeyError(name)


def kit(*names):
    """Several pieces played by one drummer: {piece: instrument}, for Part(voices=...)."""
    return {n: get(n) for n in names}
