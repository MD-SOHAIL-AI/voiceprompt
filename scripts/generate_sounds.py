"""Generate VoicePrompt's original, quiet notification assets using only the stdlib."""
from array import array
import math
import random
from pathlib import Path
import sys
import wave


RATE = 44100


def note(frequency, duration, volume=0.065):
    samples = []
    for index in range(round(RATE * duration)):
        t = index / RATE
        fade_in = min(1, t / 0.012)
        fade_out = min(1, (duration - t) / 0.025)
        envelope = math.sin(fade_in * math.pi / 2) ** 2 * math.sin(fade_out * math.pi / 2) ** 2
        samples.append(round(32767 * volume * envelope * math.exp(-t * 3) * math.sin(2 * math.pi * frequency * t)))
    return samples


def soft_click(frequency, duration, seed):
    """A rounded, dry tactile click, with a quiet body rather than a beep."""
    generator = random.Random(seed)
    filtered = 0.0
    result = []
    for index in range(round(RATE * duration)):
        t = index / RATE
        filtered += .16 * (generator.uniform(-1, 1) - filtered)
        attack = min(1.0, t / .004)
        fade = min(1.0, (duration - t) / .018)
        envelope = attack * attack * fade * fade * math.exp(-t * 75)
        body = .7 * math.sin(2 * math.pi * frequency * t) + .16 * math.sin(2 * math.pi * frequency * 1.5 * t)
        result.append(round(32767 * .075 * envelope * (body + filtered * .3)))
    return result


PACK_RATE = 22050  # Plenty for cues this soft, and half the size.
A, C, D, E, G = 440.0, 523.25, 587.33, 659.25, 783.99


def tone(frequency, duration, *, partials=((1, 1.0),), decay=9.0, attack=0.004, square=False, wobble=0.0, slide=1.0):
    """One plucked note. Partials are (multiple, loudness); higher ones fade sooner."""
    result, phase = [], 0.0
    for index in range(round(PACK_RATE * duration)):
        t = index / PACK_RATE
        bend = slide ** (t / duration) * (1 + wobble * math.sin(2 * math.pi * 5 * t))
        phase += 2 * math.pi * frequency * bend / PACK_RATE
        value = sum(loud * math.exp(-t * decay * (0.6 + 0.4 * many)) * math.sin(phase * many) for many, loud in partials)
        if square:
            value = math.copysign(math.exp(-t * decay), math.sin(phase)) * 0.55
        value *= min(1, t / attack) * min(1, (duration - t) / 0.02)
        result.append(value)
    return result


def mix(*parts, volume=0.1):
    """Parts are (start in seconds, samples). The loudest point meets the volume."""
    length = max(round(at * PACK_RATE) + len(samples) for at, samples in parts)
    total = [0.0] * length
    for at, samples in parts:
        start = round(at * PACK_RATE)
        for index, value in enumerate(samples):
            total[start + index] += value
    peak = max(map(abs, total)) or 1
    return [round(32767 * 0.6 * volume * value / peak) for value in total]


def hiss(duration, seed, dark=0.3, decay=60.0):
    generator, held, result = random.Random(seed), 0.0, []
    for index in range(round(PACK_RATE * duration)):
        t = index / PACK_RATE
        held += dark * (generator.uniform(-1, 1) - held)
        result.append(held * math.exp(-t * decay) * min(1, t / 0.002) * min(1, (duration - t) / 0.01))
    return result


def packs():
    """Five sets of four cues: begin, end, words landed, something to celebrate."""
    glass = dict(partials=((1, 1), (2.76, .35), (5.4, .12)), decay=7)
    wood = dict(partials=((1, 1), (3.93, .28), (9.2, .06)), decay=15)
    pad = dict(partials=((1, 1), (2, .35), (3, .12)), decay=3.2, attack=.03)
    chip = dict(square=True, decay=8)
    soft = dict(partials=((1, 1), (2, .2)), decay=10)
    run = lambda notes, step, length, style: [(index * step, tone(pitch, length, **style)) for index, pitch in enumerate(notes)]
    return {
        "classic": {"win": mix(*run((E, G), .055, .26, soft), volume=.07),
                    "big": mix(*run((C, E, G, 2 * C), .085, .6, soft), volume=.1)},
        "glass": {"start": mix((0, tone(2 * A, .16, **glass)), volume=.07), "stop": mix((0, tone(2 * E / 2, .16, **glass)), volume=.07),
                  "win": mix(*run((2 * E, 2 * A), .06, .5, glass), volume=.08),
                  "big": mix(*run((2 * A / 2, 2 * C, 2 * E, 2 * A, 4 * C), .075, .95, glass), volume=.1)},
        "marimba": {"start": mix((0, tone(G, .14, **wood)), volume=.12), "stop": mix((0, tone(C, .14, **wood)), volume=.12),
                    "win": mix(*run((G, 2 * C), .07, .32, wood), volume=.12),
                    "big": mix(*run((C, E, G, 2 * C, G, 2 * C), .09, .42, wood), volume=.14)},
        "tape": {"start": mix((0, hiss(.07, 3)), (.012, tone(150, .06, decay=45)), volume=.13),
                 "stop": mix((0, hiss(.08, 5, .22)), (.03, tone(105, .07, decay=40)), volume=.13),
                 "win": mix((0, hiss(.06, 7)), (.02, tone(D, .3, decay=9, wobble=.006, partials=((1, 1), (2, .3)))), volume=.09),
                 "big": mix((0, hiss(.09, 9)), *run((D, G, 2 * D), .13, .75, dict(decay=4, wobble=.006, partials=((1, 1), (2, .3), (3, .1)))), volume=.11)},
        "arcade": {"start": mix((0, tone(A, .09, slide=1.5, **chip)), volume=.05), "stop": mix((0, tone(A, .09, slide=.67, **chip)), volume=.05),
                   "win": mix(*run((2 * D, 2 * A), .06, .17, chip), volume=.055),
                   "big": mix(*run((C, E, G, 2 * C, 2 * E, 2 * G), .07, .2, chip), volume=.065)},
        "space": {"start": mix((0, tone(A / 2, .17, slide=1.5, **pad)), volume=.1), "stop": mix((0, tone(A * .75, .17, slide=.67, **pad)), volume=.1),
                  "win": mix((0, tone(A, .55, **pad)), (.05, tone(E, .5, **pad)), volume=.08),
                  "big": mix(*run((A / 2, A, E, 2 * A), .12, 1.1, pad), volume=.11)},
    }


def write(path, samples, rate):
    pcm = array("h", samples)
    if sys.byteorder != "little":
        pcm.byteswap()
    with wave.open(str(path), "wb") as output:
        output.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        output.writeframes(pcm.tobytes())


def main():
    directory = Path(__file__).resolve().parents[1] / "voiceprompt" / "assets"
    cues = {"start": soft_click(880, 0.060, 11), "stop": soft_click(620, 0.080, 23),
            "reminder": note(523.25, 0.18, 0.08) + [0] * round(RATE * 0.07) + note(659.25, 0.25, 0.08)}
    for name, samples in cues.items():
        write(directory / f"{name}.wav", samples, RATE)
    (directory / "sounds").mkdir(exist_ok=True)
    for pack, cues in packs().items():
        for name, samples in cues.items():
            write(directory / "sounds" / f"{pack}-{name}.wav", samples, PACK_RATE)


if __name__ == "__main__":
    main()
