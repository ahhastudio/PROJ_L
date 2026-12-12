"""Build the Lazy Hero mono sound bank from oscillators and filtered noise.

Run with Python 3, numpy and scipy. No input recordings or external samples.
Only the resulting WAV and its sample offsets are needed at runtime.
"""
from pathlib import Path
import json
import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parents[1]
HZ = 24000
RNG = np.random.default_rng(173)
TAU = 2 * np.pi
bank, cues = [], {}
cursor = 0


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
    global cursor
    if not loop:
        for delay, gain in [(.042, .11), (.087, .065), (.139, .038)]:
            add(y, delay, gain * y)
        y *= np.minimum(1, np.minimum(clock(len(y) / HZ) / .001, clock(len(y) / HZ)[::-1] / .023))
    y = np.tanh(y / np.max(abs(y)) * 1.4)
    # Match the loudest 40 ms, leaving headroom for simultaneous cues.
    rms = np.sqrt(np.max(signal.fftconvolve(y*y, np.ones(960)/960, mode='same')))
    y *= min(.82 / np.max(abs(y)), .215 / rms)
    cues[key] = [cursor, len(y)]
    bank.extend([y, np.zeros(480)])
    cursor += len(y) + 480


def chime(key, notes, gap=.065, decay=.105):
    y = np.zeros(round(HZ * (len(notes) * gap + decay * 3)))
    for i, f in enumerate(notes):
        add(y, i * gap, bell(clock(4 * decay), f, decay))
    save(key, y)


# Menu feedback and the coin pickup use the same bright D-major palette.
chime('tap', [740, 988], .023, .033)
chime('join', [440, 659, 880])
chime('leave', [659, 440], .045, .07)
chime('denied', [185, 146.83], .062, .043)
chime('coin', [1244, 1865], .045, .059)
chime('upgrade', [587, 740, 880, 1175], .055)
chime('hire', [293.66, 440, 587, 740, 880, 1175], .076, .18)
chime('ready', [880, 1319, 1760], .045, .123)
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
save('charge', (.78 + .22*np.cos(8*TAU*t)) * sum(np.sin(TAU*f*t)*a for f, a in
     [(146, 1), (147, .38), (294, .54), (440, .26), (586, .12)]), True)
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

wavfile.write(ROOT/'src/audio/effects.wav', HZ, np.round(np.concatenate(bank)*32767).astype('<i2'))
(ROOT/'src/audio/clips.json').write_text(json.dumps({'rate': HZ, 'clips': cues}, indent=2)+'\n')
print(len(cues), 'sounds,', round(cursor/HZ, 2), 'seconds')
