"""Build the Lazy Hero sound bank with NumPy and SciPy.

Edited CC0 excerpts and credits are in tools/sfx. All layering is done here
so a sound still costs one voice in the browser.
"""
from pathlib import Path
import json
import numpy as np
from scipy import signal
from scipy.io import wavfile

from relic_cues import relic_cues, shrine_cues
from box_cues import box_cues
from raid_cues import raid_cues
from ending_cues import ending_cues
from cat_cues import cat_cues
from bee_cues import bee_cues

ROOT = Path(__file__).resolve().parents[1]
HZ = 24000
RNG = np.random.default_rng(173)
TAU = 2 * np.pi
synth = {}


def clock(seconds):
    return np.arange(round(HZ * seconds)) / HZ


def osc(freq):
    return np.sin(np.cumsum(freq) * TAU / HZ)


def noise(t, low, high):
    filt = signal.butter(3, [low, high], btype='band', output='sos', fs=HZ)
    y = signal.sosfilt(filt, RNG.standard_normal(len(t)))
    return y / np.std(y)


def envelope(t, decay, attack=.003):
    return (1 - np.exp(-t / attack)) * np.exp(-t / decay)


def sweep(t, a, b):
    u = t / t[-1]
    return osc(a * (b / a) ** u) * np.sin(np.pi * u) ** 1.4


def bell(t, freq, decay=.105):
    return sum(a * np.sin(TAU * freq * n * t) * envelope(t, decay / n**.6)
               for n, a in [(1, 1), (2.004, .34), (3.02, .17), (4.98, .06)])


def drum(t, freq=66, decay=.105):
    return (osc(freq * (1 + 2.7 * np.exp(-t / .029))) * envelope(t, decay)
            + .5 * noise(t, 50, 260) * envelope(t, decay * .88)
            + .26 * noise(t, 600, 4600) * envelope(t, .03, .0008))


def wind(t, high=2300):
    u = t / t[-1]
    return (noise(t, 90, 480) + u * noise(t, 600, high)) * np.sin(np.pi * u) ** 2


def add(track, start, sound):
    i = round(start * HZ)
    n = max(0, min(len(track) - i, len(sound)))
    track[i:i + n] += sound[:n]


def save(key, y, loop=False):
    if not loop:
        for delay, gain in [(.042, .11), (.087, .065), (.139, .038)]:
            add(y, delay, gain * y)
        y *= np.minimum(1, np.minimum(clock(len(y) / HZ) / .001, clock(len(y) / HZ)[::-1] / .023))
    y = np.tanh(y / np.max(abs(y)) * 1.4)
    # Match the loudest 40 ms, leaving headroom for simultaneous cues.
    rms = np.sqrt(np.max(signal.fftconvolve(y*y, np.ones(960)/960, mode='same')))
    y *= min(.82 / np.max(abs(y)), .215 / rms)
    synth[key] = y


def chime(key, notes, gap=.065, decay=.105):
    y = np.zeros(round(HZ * (len(notes) * gap + decay * 3)))
    for i, f in enumerate(notes):
        add(y, i * gap, bell(clock(4 * decay), f, decay))
    save(key, y)


# A plucked, felt-damped D major palette shared by the menu and the yard.
def pluck(notes, gap, decay, length):
    y = np.zeros(round(HZ * length))
    u = clock(decay * 5)
    for i, f in enumerate(notes):
        tone = sum(a * np.sin(TAU*f*n*u) * envelope(u, decay / n**.8, .004)
                   for n, a in [(1, 1), (2, .21), (3.02, .09), (5.2, .035)])
        add(y, i*gap, tone * .84**i)
    return 0, y / level(y)


chime('tap', [493.88], .018, .037)
chime('join', [369.99, 554.37], .06, .082)
chime('leave', [369.99, 293.66], .055, .061)
chime('denied', [185, 146.83], .062, .043)
chime('coin', [880, 1174.66], .05, .047)
chime('upgrade', [369.99, 440, 587.33], .057)
chime('hire', [293.66, 440, 587, 740, 880, 1175], .076, .18)
chime('ready', [440, 659.25, 880], .044, .092)
chime('best', [587, 880, 1175, 1480], .106, .21)
chime('victory', [293.66, 440, 587, 880, 740, 880, 1175], .123, .25)
chime('defeat', [392, 329.63, 293.66, 220, 196], .145, .25)
t = clock(.13)
save('step', (.7 * noise(t, 120, 390) + .18 * noise(t, 900, 3800)) * envelope(t, .027))
t = clock(1.2)
y = drum(t, 52, .26)
for at in [0, .36]:
    u = clock(.48)
    add(y, at, sweep(u, 218, 262) + .55 * sweep(u, 327, 393))
save('warning', y)

# Continuous beds. Integer cycles for the hum and a wrapped noise crossfade.
t = clock(1)
save('charge', (.86 + .14*np.cos(2*TAU*t)) * sum(np.sin(TAU*f*t)*a for f, a in
     [(147, .8), (220, .46), (294, .27), (440, .11)]), True)
t = clock(1.6)
y = noise(t, 56, 310) + .25 * noise(t, 380, 1500) + .11 * noise(t, 2200, 5800)
k = HZ // 5
w = np.linspace(0, np.pi/2, k)
y[:k] = y[:k]*np.sin(w) + y[-k:]*np.cos(w)
save('flight', y[:-k], True)

# Solo releases. Short, distinct leading transients for allies and rapid raids.
t = clock(.52)
y = .68 * wind(clock(.175), 5400)
blade = drum(t, 101, .078) + .32 * bell(t, 1570, .13) + .25 * bell(t, 2278, .08)
add(blade, .015, y)
save('sword', blade)
t = clock(.415)
save('archer', .58*noise(t, 1000, 6800)*envelope(t,.055)
     + osc(210 + 710*np.exp(-t/.021))*envelope(t,.064) + .43*sweep(t,1680,432))
t = clock(.68)
save('mage', drum(t,55,.16) + .42*wind(t,4400) + .33*noise(t,180,900)*envelope(t,.24)
     + .24*noise(t,2200,6800)*RNG.binomial(1,.1,len(t))*envelope(t,.21))
t = clock(.88)
save('priest', sum(bell(t,f,.245) for f in (587.33,880,1174.66)) + .36*wind(t,3700))
chime('sanctuary', [293.66, 440, 587.33], .11, .25)

# Short cues are fired by transitions in the animation, not by a fixed timer.
t = clock(.19)
save('slice', wind(t,6300) + .8*sweep(t,1330,290))
t = clock(.34)
save('echo', sweep(t,293,587) + .64*sweep(t,441,880) + .26*wind(t))
t = clock(.20)
save('late', sweep(t,240,920) + .45*bell(t,990,.04))
t = clock(.27)
save('lock', drum(t,124,.056) + .52*bell(t,1319,.055) + .4*bell(t,1979,.056))
t = clock(.49)
save('roar', drum(t,49,.162) + .66*sweep(t,1080,104) + .34*wind(t))
t = clock(.86)
save('union', drum(t,49,.192) + .58*sweep(t,622,69) + .41*wind(t)
     + .24*sum(bell(t,f,.185) for f in [220,293.66,440]))
for key, f, size in [('tiger', 145, .65), ('dragon', 192, .48), ('phoenix', 390, .16), ('tortoise', 92, .87)]:
    t = clock(.585)
    phase = TAU/HZ * np.cumsum(f*(1.33 - 1.16*t + .083*np.sin(t*26)))
    voice = sum(np.sin(i*phase)/i**.84 for i in range(1, 12))
    y = np.tanh(voice*(1+size*noise(t,23,96)))*np.sin(np.pi*t/t[-1])
    y += .74 * drum(t, 46+f*.145) + .25*wind(t,3700)
    if key == 'phoenix':
        y += .48*sweep(t,2050,720)
    if key == 'tortoise':
        add(y, .128, .8*drum(t,47,.18))
    save(key, y)
chime('assemble', [293.66, 369.99, 440, 587.33, 880], .04, .19)
t = clock(.59)
save('rush', wind(t,4000) + .8*sweep(t,134,729))
t = clock(.22)
save('pulse', drum(t,96,.078) + .33*sweep(t,660,120))

# Destruction and debris.
t = clock(.127)
save('hit', drum(t,157,.028) + .54*noise(t,550,1750)*envelope(t,.03))
t = clock(.245)
save('pop', drum(t,121,.057) + osc(127+610*np.exp(-t/.06))*envelope(t,.067))
t = clock(.62)
save('boss', drum(t,47,.21) + .43*noise(t,190,670)*envelope(t,.18) + .48*sweep(t,350,88))
for key, length, count, freq in [('wood', .43, 9, 290), ('stone', .39, 7, 610),
                                  ('house', .79, 22, 230), ('castle', 1.68, 55, 104),
                                  ('blast', .68, 9, 165), ('finale', 1.13, 28, 111)]:
    t = clock(length)
    y = drum(t, freq*.32+23, length*.26)
    if key in ('blast', 'finale', 'castle'):
        y += noise(t, 41, 224)*envelope(t,length*.38)*.81 + .45*noise(t,290,3040)*envelope(t,.15)
    for i in range(count):
        a = RNG.uniform(.02, length*.84)
        u = clock(.13)
        f = freq*RNG.uniform(.65,3.1)
        splinter = bell(u,f,.021)+noise(u,410,4400)*envelope(u,.015)
        add(y,a, splinter*(1-a/length)*.67)
    if key == 'wood':
        y += .33*noise(t, 1800, 5300)*envelope(t,.145)
    if key == 'house':
        add(y, .14, .69*drum(clock(.5), 76))
    save(key, y)


# Each take is premixed. Keep the first transient close to the animation cue
# and balance short windows rather than normalizing the entire reverb tail.
def level(y):
    return np.sqrt(signal.fftconvolve(y*y, np.ones(960)/960, mode='same').max())


def layer(name, gain=1, rate=1, delay=0):
    hz, pcm = wavfile.read(ROOT / 'tools/sfx' / (name + '.wav'))
    assert hz == HZ and pcm.ndim == 1
    y = signal.resample_poly(pcm.astype(float) / 32768, 100, round(rate * 100))
    return delay, y * (gain / level(y))


takes = {}


def mix(key, length, synthetic, *layers, base=None):
    y = np.zeros(round(length * HZ))
    if synthetic:
        dry = synth[base or key]
        add(y, 0, dry * (synthetic / level(dry)))
    for delay, clip in layers:
        add(y, delay, clip)
    # Let longer casts die away after the release even when the source
    # contains a sustained sound beyond our cut point.
    if length >= .75:
        tail = round(length * HZ * .44)
        y[-tail:] *= np.cos(np.linspace(0, np.pi/2, tail))**1.55
    # Early reflections, filtered to avoid repeated bright clicks.
    if length > .38:
        room = signal.sosfilt(signal.butter(2, 3400, fs=HZ, output='sos'), y)
        for delay, gain in ((.033, .098), (.069, .066), (.119, .034)):
            add(y, delay, room * gain)
    y = np.tanh(.28 * y / level(y))
    y *= min(.84 / np.max(abs(y)), .226 / level(y))
    y[:24] *= np.linspace(0, 1, 24)
    fade = min(round(.12 * HZ), len(y) // 4)
    y[-fade:] *= np.linspace(1, 0, fade)**1.6
    takes.setdefault(key, []).append(y)


for foot in ('boot', 'step'):
    mix('step', .19, .4, layer(foot, .87, 1.12))

# Each repeat has a slightly different, short attack. No hard metallic click.
for pop, rate in [('bubble2', .86), ('bubble1', .89), ('bubble8', .78)]:
    mix('tap', .135, .27, layer(pop, .75, rate), layer('tap', .26, 1.36))
for notes in [(739.99, 880), (587.33, 880), (659.25, 987.77)]:
    mix('coin', .24, .1, pluck(notes, .043, .046, .24), layer('bubble1', .24, 1.1))
mix('upgrade', .53, .13, pluck([369.99, 554.37, 739.99], .064, .116, .53),
    layer('bubble6', .32, .82), layer('grace', .16, 1.28, .045))

# Separate the four heroes by attack shape as well as pitch.
for swish, metal, rate in [('swipe', 'steel', .81), ('swing', 'ring', .71), ('whip', 'slash', .86)]:
    mix('sword', .56, .36, layer(swish, 1, rate), layer(metal, .19, rate, .028),
        layer('gale', .37, 1.58, .01))
for string, air, rate in [('bow', 'flick', 1.06), ('twang', 'swipe', 1.22), ('bow2', 'swing', 1.15)]:
    mix('archer', .41, .09, layer(string, .96, .8), layer('fletch', .37, rate),
        layer(air, .87, rate, .042), layer('tension', .42, .91), layer('tap', .32, 1.62))
for flame, rate in [('burst', 1.12), ('flare', 1.25), ('flame', 1.14)]:
    mix('mage', .74, .45, layer(flame, 1, rate), layer('crack', .43, 1.52),
        layer('swipe', .66, .7))
for light, rate in [('bless', 1.31), ('heal', 1.19), ('grace', 1.34)]:
    mix('priest', .8, .36, layer(light, .58, rate * .85), layer('swing', .81, .76))
mix('sanctuary', 1.17, .87, layer('bless', .63, .87), layer('grace', .42, 1.17, .14))
mix('ready', .55, .44, layer('heal', .5, 1.29), pluck([440, 659.25], .066, .13, .55))

# Cut-ins and releases. The late arrival keeps the comic pitch bend.
mix('slice', .34, .42, layer('whip', 1, 1.21), layer('steel', .54, 1.18))
mix('echo', .54, .6, layer('grace', .8, 1.64), layer('swing', .76, .67))
mix('late', .28, .89, layer('flick', .92, .84), layer('fletch', .41, 1.41, .065))
mix('lock', .41, .53, layer('slam', .86), layer('steel', .76, .78, .025))
mix('roar', .6, .42, layer('rise', .87, 1.41), layer('crack', .59, 1.2))
mix('duo', 1.18, .46, layer('thud', .73), layer('surge', .72, 1.29),
    layer('grace', .72, 1.12), base='union')
mix('trio', 1.18, .48, layer('flame', .79), layer('heal', .42, .89),
    layer('crack', .76, 1.18, .08), layer('wind', .54, 1.13, .17), base='union')
mix('union', 1.48, .49, layer('thump', .95), layer('burst', .9, .86),
    layer('surge', .67, 1.01, .03), layer('thunder', .66, 1.2, .13))

# Distinct calls within each guardian's short entrance.
mix('tiger', .62, .22, layer('snarl', .9, .83), layer('bellow', .75, 1.1), layer('punch', .52))
mix('dragon', .68, .2, layer('roar', 1, 1.42), layer('growl', .79), layer('wind', .55, 1.45))
mix('phoenix', .62, .24, layer('cry', .52, 1.35), layer('flare', .91, 1.48), layer('heal', .56, 1.51))
mix('tortoise', .63, .27, layer('earth', .91, 1.04), layer('bellow', .97, .81))
mix('assemble', .77, .68, layer('spark', .78, 1.6), layer('rise', .51, 1.12))
mix('rush', 1.16, .44, layer('surge', .61, 1.17), layer('gale', .87, .96), layer('sub', .63))

# Keep rapid hits brief so a dense wave leaves room for the next launch.
for hit, pop, air, speed in [('knock', 'bubble3', 'flick', 1.16), ('punch', 'bubble6', 'swipe', 1.08),
                             ('tap', 'bubble8', 'swing', 1.29)]:
    mix('hit', .18, .41, layer(hit, 1, speed), layer(air, .32, speed), layer('snap', .23, speed))
    mix('pop', .25, .34, layer(pop, .9, speed * .74, .009), layer(hit, .31, speed), layer(air, .17, speed, .03))
mix('boss', .68, .37, layer('grunt', .98, .88), layer('thud', 1), layer('earth', .76, 1.16))
for crack, fall, rock, rate in [('snap', 'wood', 'rubble', .87), ('split', 'planks', 'rocks', 1.04)]:
    mix('wood', .48, .17, layer('log', .73, rate), layer(crack, .84, .68 * rate),
        layer(fall, .55, rate, .06))
    mix('stone', .51, .14, layer('earth', .9, 1.26 * rate), layer('chips', .7, .72 * rate),
        layer(rock, .6, rate, .04))
    mix('blast', .74, .21, layer('crunch', .93, rate), layer('flame', .74, rate),
        layer('chips', .42, .62, .031))
mix('house', 1.05, .18, layer('split', .8, .65), layer('rumble', 1, 1.16),
    layer('planks', .94, .76, .1), layer('rubble', .68, .99, .26))
mix('castle', 2.14, .19, layer('thunder', .89, .87), layer('blast', .84, .93),
    layer('rumble', .94, .74, .21), layer('chips', .55, .5, .48), layer('rubble', .6, .6, .87))
mix('finale', 1.53, .25, layer('blast', .86, .9), layer('thunder', .87, 1.08),
    layer('grace', .58, .75, .17), layer('sub', .7, .73, .11))

# A short knuckle tap and the decaying modes of a hollow wooden door.
t = clock(.29)
tap = noise(t, 820, 3900) * np.exp(-t/.0038) * .59
for freq, gain, decay in [(129, .49, .062), (203, 1, .043), (337, .65, .029),
                          (528, .39, .023), (826, .41, .013), (1460, .18, .009)]:
    tap += gain * np.sin(TAU * freq * t) * np.exp(-t / decay)
save('doorKnock', tap)
takes['doorKnock'] = [synth.pop('doorKnock')]

# The pack arrives together, then hands off to the merge. The last chord
# dissolves with the light before the separate castle collapse.
mix('pack', 1.54, .1, layer('gale', .72, .88), layer('snarl', .46, .86, .06),
    layer('earth', .6, 1.05, .21), layer('flare', .33, .84, .38),
    layer('growl', .5, .91, .55), layer('rise', .45, .95, .86), base='rush')
u = clock(2.9)
shine = wind(u, 1950) + sum(.22*np.sin(TAU*f*u) for f in (146.83, 220, 293.66, 440.25)) * np.sin(np.pi*u/2.9)**2
mix('pierce', 2.93, .18, layer('thud', .87), layer('thunder', .86, .93, .075),
    layer('surge', .62, .78, .13), (0, shine * (.49 / level(shine))),
    layer('grace', .29, .71, .86), layer('heal', .26, .86, 1.39), base='finale')

# A fingertip on a small dry plank. Shorter and lower than the confirm chime.
t = clock(.105)
for pitch in (1, .943, 1.059):
    tick = noise(t, 540, 3100) * envelope(t, .004, .0006) * .32
    for freq, gain, decay in [(345, .66, .016), (592, 1, .012), (997, .47, .008), (1682, .22, .006)]:
        tick += gain * np.sin(TAU * freq * pitch * t) * envelope(t, decay, .001)
    mix('menuMove', .105, 0, (0, tick))

# The title bubble expands for 52% of each 3.3 s cycle. Low, rounded
# exhalation, a brief pause, then lighter air drawn back through the nose.
t = clock(3.3)
def puff(start, duration):
    u = np.clip((t - start) / duration, 0, 1)
    return np.sin(np.pi * u)**1.5 * (1.2 - .5*u)

out = puff(.035, 1.64)
inhale = puff(1.8, 1.29)
air = noise(t, 180, 620) * .52 + noise(t, 640, 1230) * .26
nose = noise(t, 990, 1560) * .39 + noise(t, 1670, 2750) * .18
pitch = 117 - 14 * t + 2.3 * np.sin(TAU * t * 1.75)
hum = sum(a * osc(pitch * n) for n, a in [(1, .24), (2, .31), (3, .15)])
breath = out * (air + .17*nose + hum*out) + inhale * (.42*air + .76*nose)
takes['sleepBreath'] = [breath * (.18 / level(breath))]

# Raid transients. The sweep and the low impact arrive on different beats.
for rate in (.94, 1.06):
    mix('raidCannon', .58, 0, layer('steel', .54, rate), layer('slash', .55, rate),
        (.018, drum(clock(.52), 76*rate, .108)), layer('thump', .63, rate, .023))
    t = clock(.34)
    laser = osc((360+1750*np.exp(-t/.041))*rate)*envelope(t,.083)
    mix('raidRay', .34, 0, (0, laser), layer('twang', .42, rate*1.48), layer('spark', .21, rate*1.7))
    mix('raidFire', .71, 0, layer('flare', .67, rate), layer('flame', .9, rate, .077),
        layer('gale', .47, 1.8*rate, .11))
    mix('raidFan', .099, 0, layer('snap', .7, 1.56*rate), layer('punch', .42, 1.75*rate),
        (.001, drum(clock(.085),180*rate,.024)))
    mix('raidMortar', .4, 0, layer('thud', .62, 1.31*rate), layer('wind', .52, 2.1*rate, .04),
        (0, sweep(clock(.25), 410*rate, 125*rate)))
    # One sound for a whole swath of enemies folding, with staggered little impacts.
    rattle = np.zeros(round(.38 * HZ))
    for i in range(12):
        t = clock(.09)
        chip = noise(t, 450, 4700) * envelope(t,.012) + bell(t,RNG.uniform(220,740),.018)
        add(rattle, .002*i*i, chip*(1-i/17))
    mix('raidBreak', .48, 0, layer('crunch', .68, 1.2*rate), layer('rocks', .42, 1.55*rate, .03),
        (0, rattle), (.015, drum(clock(.38),83*rate,.088)))
mix('raidHalo', .8, 0, layer('heal', .47, 1.38), (.025, bell(clock(.66),587.33,.16)),
    (.087, bell(clock(.6),880,.14)))
mix('raidAlarm', .65, 0, layer('ring', .71, 1.26), layer('slam', .8, .87),
    (.02, drum(clock(.59), 61, .163)))
mix('raidSpray', .43, 0, (0, noise(clock(.43),1100,5400)*envelope(clock(.43),.116,.021)),
    layer('bubble2', .42, 1.23, .03), layer('bubble6', .33, 1.8, .102))

for key, y in [*relic_cues(HZ).items(), *box_cues(HZ).items(), *raid_cues(HZ).items(), *shrine_cues(HZ).items(), *ending_cues(HZ).items(), *cat_cues(HZ).items(), *bee_cues(HZ).items()]:
    takes[key] = [y]

bank, cues, cursor = [], {}, 0
for key in dict.fromkeys([*synth, *takes]):
    cues[key] = []
    for y in takes[key] if key in takes else [synth[key]]:
        cues[key].append([cursor, len(y)])
        bank.extend([y, np.zeros(480)])
        cursor += len(y) + 480
wavfile.write(ROOT/'src/audio/effects.wav', HZ, np.round(np.concatenate(bank)*32767).astype('<i2'))
(ROOT/'src/audio/clips.json').write_text(json.dumps({'rate': HZ, 'clips': cues}, indent=2)+'\n')
print(len(cues), 'cues,', sum(map(len, cues.values())), 'takes,', round(cursor/HZ, 2), 'seconds')
