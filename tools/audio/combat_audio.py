#!/usr/bin/env python3
"""Build combat sound cues from synthesized stems, mixed in REAPER, encoded to web/media.

The stems are generated locally (no third-party samples). REAPER's ReaScript API
loads the stems as media items, sets track gain/pan, saves one project per cue and
renders through `reaper -renderproject`. FFmpeg then encodes the stereo WAVs as MP3.
"""
import math
import os
import pathlib
import random
import shutil
import struct
import subprocess
import sys
import tempfile
import wave

SR = 44100
ROOT = pathlib.Path(__file__).resolve().parents[2]
WEB_MEDIA = ROOT / "web" / "media"


def buf(dur):
    return [0.0] * int(SR * dur)


def mix_into(dst, src, at=0.0, gain=1.0):
    i0 = int(round(at * SR))
    end = min(len(dst), i0 + len(src))
    for i in range(max(0, i0), end):
        dst[i] += src[i - i0] * gain


def env_at(t, attack=0.002, decay=0.2):
    return min(1.0, t / max(1e-5, attack)) * math.exp(-t / max(1e-5, decay))


def sine(freq, dur, decay, attack=0.002, sweep=0.0, phase=0.0):
    n = int(SR * dur)
    out = [0.0] * n
    ph = phase
    for i in range(n):
        t = i / SR
        f = max(20.0, freq + sweep * t)
        ph += 2 * math.pi * f / SR
        out[i] = math.sin(ph) * env_at(t, attack, decay)
    return out


def brass(freq, dur, attack=0.035, release=0.35, harmonics=6, vibrato=0.0):
    n = int(SR * dur)
    out = [0.0] * n
    phases = [0.0] * harmonics
    for i in range(n):
        t = i / SR
        f = freq * (1 + vibrato * math.sin(2 * math.pi * 5.2 * t))
        s = 0.0
        for h in range(1, harmonics + 1):
            phases[h - 1] += 2 * math.pi * f * h / SR
            s += math.sin(phases[h - 1]) / (h ** 1.35)
        a = min(1.0, t / attack) * (0.72 + 0.28 * math.exp(-t / 0.18))
        r = min(1.0, (dur - t) / 0.08) if t > dur - 0.08 else 1.0
        out[i] = s * a * r * math.exp(-t / release)
    return out


def noise(dur, decay, seed, attack=0.002, lp=1.0, hp=0.0, swell=False):
    n = int(SR * dur)
    rng = random.Random(seed)
    out = [0.0] * n
    y = 0.0
    for i in range(n):
        t = i / SR
        x = rng.uniform(-1, 1)
        y += lp * (x - y)
        v = y if lp < 1.0 else x
        if hp > 0:
            v = x - y if lp < 1.0 else x * (1.0 - hp)
        if swell:
            e = math.sin(math.pi * min(1.0, t / dur)) ** 2
        else:
            e = min(1.0, t / attack) * math.exp(-t / decay)
        out[i] = v * e
    return out


def metal(freqs, decays, amps, dur, seed=1, click=True):
    out = buf(dur)
    for f, d, a in zip(freqs, decays, amps):
        tone = sine(f, min(dur, d * 5.5), d, attack=0.0015)
        mix_into(out, tone, 0, a)
        # slightly detuned partner gives a struck-metal shimmer
        mix_into(out, sine(f * 1.011, min(dur, d * 4), d * 0.9, attack=0.002), 0, a * 0.35)
    if click:
        n = noise(0.03, 0.008, seed, attack=0.0005, hp=0.92)
        mix_into(out, n, 0, 0.35)
    return out


def thud(low=90, sweep=-45, dur=0.35, decay=0.1, seed=3, lp=0.1):
    out = buf(dur)
    mix_into(out, sine(low, dur, decay, attack=0.004, sweep=sweep), 0, 1.0)
    mix_into(out, noise(dur, decay * 0.8, seed, attack=0.003, lp=lp), 0, 0.8)
    return out


def pluck(freq, dur=0.3, decay=0.06):
    out = buf(dur)
    mix_into(out, sine(freq, dur, decay, attack=0.001), 0, 0.7)
    mix_into(out, sine(freq * 2.02, dur, decay * 0.7, attack=0.001), 0, 0.3)
    mix_into(out, noise(0.025, 0.006, int(freq), attack=0.0005, hp=0.9), 0, 0.25)
    return out


def whoosh(dur, f0, f1, seed, amp=0.5):
    out = buf(dur)
    n = noise(dur, dur * 0.5, seed, attack=dur * 0.12, lp=0.2, swell=True)
    mix_into(out, n, 0, amp)
    mix_into(out, sine(f0, dur, dur * 0.45, attack=dur * 0.2, sweep=(f1 - f0) / dur), 0, amp * 0.35)
    return out


def quiet_click(dur, seed, hp=0.75):
    return noise(dur, dur * 0.35, seed, attack=0.001, hp=hp)


def c_battle_clash():
    stems = {}
    m = buf(0.58)
    mix_into(m, metal([620, 1080, 1540, 2390, 3310], [0.11, 0.09, 0.07, 0.05, 0.035],
                      [0.6, 0.45, 0.34, 0.22, 0.12], 0.5, 11), 0, 0.8)
    mix_into(m, metal([710, 1220, 1760, 2650], [0.09, 0.07, 0.05, 0.03],
                      [0.45, 0.35, 0.22, 0.12], 0.42, 12), 0.058, 0.45)
    stems["metal"] = (m, 0.75, -0.18)
    t = thud(95, -40, 0.4, 0.09, 13, 0.12)
    stems["thud"] = (t, 0.9, 0.0)
    sc = noise(0.22, 0.07, 14, attack=0.002, lp=0.22)
    stems["grit"] = (sc, 0.45, 0.22)
    return stems, 0.58


def c_battle_win():
    stems = {}
    h = buf(1.0)
    mix_into(h, brass(392.0, 0.42, vibrato=0.003), 0, 0.75)
    mix_into(h, brass(523.25, 0.62, vibrato=0.003), 0.14, 0.8)
    mix_into(h, brass(659.25, 0.55, harmonics=4), 0.30, 0.22)
    stems["horn"] = (h, 0.62, -0.1)
    b = buf(1.0)
    for f, at, a, d in [(1046.5, 0.34, 0.3, 0.25), (1568.0, 0.36, 0.2, 0.18),
                        (2093.0, 0.38, 0.12, 0.12), (1318.5, 0.52, 0.14, 0.2)]:
        mix_into(b, sine(f, min(0.65, d * 3.4), d, attack=0.002), at, a)
    stems["bell"] = (b, 0.48, 0.22)
    a = noise(0.8, 0.3, 22, attack=0.08, lp=0.03, swell=True)
    stems["air"] = (a, 0.22, 0.0)
    return stems, 1.0


def c_battle_loss():
    stems = {}
    d = buf(1.15)
    mix_into(d, thud(66, -28, 0.8, 0.32, 31, 0.06), 0, 1.0)
    mix_into(d, thud(55, -18, 0.8, 0.45, 32, 0.05), 0.16, 0.45)
    stems["drum"] = (d, 0.8, 0.0)
    b = buf(1.15)
    mix_into(b, brass(196.0, 0.5, harmonics=4, release=0.45), 0, 0.7)
    mix_into(b, brass(146.83, 0.55, harmonics=4, release=0.45), 0.17, 0.65)
    mix_into(b, brass(110.0, 0.65, harmonics=3, release=0.5), 0.36, 0.6)
    stems["brass"] = (b, 0.42, 0.12)
    r = noise(1.05, 0.45, 33, attack=0.06, lp=0.012)
    stems["rumble"] = (r, 0.42, 0.0)
    return stems, 1.15


def c_battle_retreat():
    stems = {}
    stems["whoosh"] = (whoosh(0.46, 420, 900, 41, 0.5), 0.55, -0.1)
    s = buf(0.5)
    for i, at in enumerate((0.07, 0.17, 0.27)):
        mix_into(s, quiet_click(0.08, 42 + i), at, 0.35)
        mix_into(s, thud(110, -20, 0.12, 0.035, 45 + i, 0.2), at, 0.2)
    stems["steps"] = (s, 0.45, 0.18)
    return stems, 0.55


def c_arrow_volley():
    stems = {}
    b = buf(0.8)
    for i, at in enumerate((0.0, 0.055, 0.115, 0.17)):
        mix_into(b, pluck(150 + i * 18, 0.25, 0.055), at, 0.7)
        mix_into(b, noise(0.04, 0.012, 50 + i, attack=0.001, hp=0.85), at, 0.3)
    stems["bow"] = (b, 0.55, -0.2)
    f = buf(0.7)
    for i, at in enumerate((0.07, 0.13, 0.19, 0.25)):
        mix_into(f, sine(1700 - i * 130, 0.28, 0.1, attack=0.035, sweep=-2200), at, 0.16)
        mix_into(f, noise(0.26, 0.1, 60 + i, attack=0.035, lp=0.12, hp=0.4, swell=True), at, 0.16)
    stems["flight"] = (f, 0.4, 0.12)
    im = buf(0.8)
    for i, at in enumerate((0.35, 0.41, 0.48, 0.54)):
        mix_into(im, thud(115 + i * 10, -25, 0.2, 0.045, 70 + i, 0.18), at, 0.55)
    stems["impact"] = (im, 0.55, 0.2)
    return stems, 0.8


def c_arrow_in():
    stems = {}
    w = buf(0.95)
    for i, at in enumerate((0.0, 0.07, 0.14, 0.21, 0.28)):
        mix_into(w, sine(2050 - i * 90, 0.34, 0.12, attack=0.025, sweep=-3100), at, 0.11)
    stems["whistle"] = (w, 0.36, -0.12)
    n = noise(0.8, 0.24, 81, attack=0.25, lp=0.14, hp=0.32, swell=True)
    stems["air"] = (n, 0.48, 0.08)
    im = buf(0.95)
    for i, at in enumerate((0.46, 0.52, 0.57, 0.63, 0.69)):
        mix_into(im, thud(98 + i * 8, -20, 0.25, 0.05, 82 + i, 0.16), at, 0.55)
        mix_into(im, metal([540 + i * 40, 880 + i * 50], [0.045, 0.03], [0.1, 0.06], 0.16, 90 + i, False), at, 0.35)
    stems["impact"] = (im, 0.62, 0.16)
    return stems, 0.95


def c_soul_clash():
    stems = {}
    stems["whoosh"] = (whoosh(0.62, 190, 560, 101, 0.5), 0.52, -0.1)
    stems["back"] = (sine(560, 0.55, 0.2, attack=0.04, sweep=-650), 0.52, 0.14)
    g = buf(0.78)
    for f, at, a, d in [(880, 0.17, 0.32, 0.16), (1320, 0.18, 0.22, 0.12),
                        (1980, 0.19, 0.16, 0.085), (2640, 0.20, 0.10, 0.06),
                        (1174.7, 0.22, 0.12, 0.18)]:
        mix_into(g, sine(f, min(0.62, d * 3.7), d, attack=0.002), at, a)
    stems["glass"] = (g, 0.55, 0.15)
    p = thud(68, -22, 0.55, 0.15, 103, 0.07)
    stems["pulse"] = (p, 0.46, 0.0)
    return stems, 0.78


def c_soul_win():
    stems = {}
    a = buf(0.95)
    for f, g, at in [(440.0, 0.3, 0.0), (554.37, 0.24, 0.03), (659.25, 0.22, 0.06), (880.0, 0.18, 0.1)]:
        mix_into(a, sine(f, 0.85, 0.34, attack=0.055), at, g)
        mix_into(a, sine(f * 2.004, 0.55, 0.18, attack=0.045), at + 0.02, g * 0.18)
    stems["chordA"] = (a, 0.55, -0.22)
    b = buf(0.95)
    for f, g, at in [(659.25, 0.22, 0.12), (987.77, 0.14, 0.2), (1318.5, 0.1, 0.27)]:
        mix_into(b, sine(f, 0.7, 0.22, attack=0.05), at, g)
    stems["shimmer"] = (b, 0.45, 0.25)
    stems["air"] = (noise(0.85, 0.3, 111, attack=0.1, lp=0.06, swell=True), 0.22, 0.0)
    return stems, 0.95


def c_soul_loss():
    stems = {}
    d = buf(1.0)
    mix_into(d, sine(118, 0.95, 0.42, attack=0.03, sweep=-28), 0, 0.7)
    mix_into(d, sine(176, 0.9, 0.32, attack=0.04, sweep=-38), 0, 0.35)
    stems["drone"] = (d, 0.55, 0.0)
    stems["breath"] = (noise(0.95, 0.34, 113, attack=0.06, lp=0.1, hp=0.3, swell=True), 0.4, 0.16)
    stems["pulse"] = (thud(52, -10, 0.9, 0.3, 114, 0.04), 0.4, 0.0)
    return stems, 1.0


def c_bolt_shot():
    stems = {}
    stems["twang"] = (pluck(230, 0.2, 0.045), 0.55, -0.15)
    f = buf(0.4)
    mix_into(f, sine(1850, 0.24, 0.12, attack=0.006, sweep=-3600), 0.02, 0.55)
    mix_into(f, noise(0.2, 0.08, 121, attack=0.005, lp=0.3, hp=0.4, swell=True), 0.02, 0.22)
    stems["flight"] = (f, 0.42, 0.08)
    h = buf(0.45)
    mix_into(h, metal([740, 1240, 1980], [0.06, 0.04, 0.025], [0.35, 0.22, 0.12], 0.22, 122, True), 0.21, 0.8)
    mix_into(h, noise(0.1, 0.03, 123, attack=0.001, lp=0.4, hp=0.35), 0.21, 0.35)
    stems["hit"] = (h, 0.52, 0.16)
    return stems, 0.45


def c_bomb_volley():
    stems = {}
    f = noise(0.35, 0.16, 131, attack=0.04, lp=0.5, hp=0.55, swell=True)
    mix_into(f, noise(0.1, 0.03, 132, attack=0.002, hp=0.8), 0.12, 0.4)
    stems["fuse"] = (f, 0.35, -0.08)
    b = buf(0.65)
    mix_into(b, thud(92, -48, 0.5, 0.16, 133, 0.08), 0.29, 1.0)
    mix_into(b, noise(0.32, 0.11, 134, attack=0.002, lp=0.25), 0.29, 0.8)
    mix_into(b, noise(0.1, 0.035, 135, attack=0.001, hp=0.7), 0.29, 0.4)
    for i, at in enumerate((0.38, 0.45, 0.53)):
        mix_into(b, quiet_click(0.05, 136 + i, hp=0.6), at, 0.3)
    stems["boom"] = (b, 0.85, 0.0)
    return stems, 0.65


def c_bomb():
    stems = {}
    b = buf(1.35)
    mix_into(b, thud(64, -38, 1.0, 0.34, 141, 0.05), 0, 1.0)
    mix_into(b, sine(44, 1.2, 0.5, attack=0.01, sweep=-12), 0.02, 0.55)
    stems["boom"] = (b, 0.92, 0.0)
    n = buf(1.2)
    mix_into(n, noise(0.5, 0.16, 142, attack=0.002, lp=0.2), 0.0, 0.9)
    mix_into(n, noise(0.22, 0.07, 143, attack=0.001, hp=0.7), 0.0, 0.5)
    mix_into(n, noise(1.0, 0.4, 144, attack=0.06, lp=0.025), 0.15, 0.5)
    stems["blast"] = (n, 0.58, 0.1)
    d = buf(1.3)
    for i, at in enumerate((0.26, 0.34, 0.43, 0.53, 0.62, 0.75, 0.9)):
        mix_into(d, quiet_click(0.1, 150 + i, hp=0.55), at, 0.4)
        mix_into(d, thud(100 + i * 9, -18, 0.14, 0.03, 160 + i, 0.2), at, 0.25)
    stems["debris"] = (d, 0.38, -0.22)
    return stems, 1.35


def c_bomb_fuse():
    stems = {}
    f = noise(0.65, 0.5, 171, attack=0.05, lp=0.5, hp=0.5, swell=True)
    stems["hiss"] = (f, 0.42, -0.1)
    c = buf(0.65)
    for i, at in enumerate((0.06, 0.17, 0.29, 0.41, 0.5)):
        mix_into(c, quiet_click(0.035, 172 + i, hp=0.75), at, 0.6)
    stems["crackle"] = (c, 0.36, 0.12)
    return stems, 0.65


def c_wall_break():
    stems = {}
    c = buf(0.75)
    for i, at in enumerate((0.0, 0.055, 0.12, 0.2)):
        mix_into(c, noise(0.12, 0.025 + i * 0.008, 181 + i, attack=0.001, lp=0.35, hp=0.25), at, 0.7)
        mix_into(c, sine(190 - i * 25, 0.12, 0.045, attack=0.002), at, 0.28)
    stems["crack"] = (c, 0.6, -0.15)
    stems["thud"] = (thud(82, -36, 0.55, 0.13, 185, 0.07), 0.8, 0.0)
    d = buf(0.82)
    for i, at in enumerate((0.13, 0.21, 0.29, 0.36, 0.44, 0.53, 0.64, 0.72)):
        mix_into(d, quiet_click(0.06, 190 + i, hp=0.5), at, 0.5)
        mix_into(d, thud(130 + (i % 3) * 22, -16, 0.12, 0.03, 200 + i, 0.25), at, 0.28)
    stems["debris"] = (d, 0.45, 0.18)
    return stems, 0.82


def c_siege_impact():
    stems = {}
    m = buf(0.75)
    mix_into(m, metal([280, 460, 760, 1150, 1900], [0.2, 0.17, 0.13, 0.09, 0.055],
                      [0.62, 0.5, 0.34, 0.22, 0.12], 0.7, 211), 0, 0.85)
    mix_into(m, metal([330, 610, 940, 1440], [0.14, 0.1, 0.07, 0.04],
                      [0.4, 0.3, 0.2, 0.1], 0.6, 212), 0.045, 0.45)
    stems["iron"] = (m, 0.78, -0.1)
    b = buf(0.75)
    mix_into(b, thud(76, -34, 0.68, 0.2, 213, 0.07), 0, 1.0)
    mix_into(b, noise(0.3, 0.09, 214, attack=0.002, lp=0.22, hp=0.2), 0.02, 0.55)
    stems["bass"] = (b, 0.82, 0.08)
    d = buf(0.7)
    for i, at in enumerate((0.2, 0.3, 0.42, 0.55)):
        mix_into(d, quiet_click(0.08, 215 + i, hp=0.5), at, 0.36)
    stems["debris"] = (d, 0.35, 0.2)
    return stems, 0.75


def c_facility_break():
    stems = {}
    c = buf(1.1)
    for i, at in enumerate((0.0, 0.08, 0.17, 0.29)):
        mix_into(c, noise(0.18, 0.04, 221 + i, attack=0.001, lp=0.4, hp=0.2), at, 0.65)
        mix_into(c, thud(120 - i * 15, -20, 0.3, 0.06, 225 + i, 0.15), at, 0.35)
    mix_into(c, noise(0.8, 0.32, 229, attack=0.04, lp=0.03), 0.1, 0.55)
    stems["collapse"] = (c, 0.68, -0.08)
    f = buf(1.1)
    mix_into(f, noise(0.7, 0.3, 231, attack=0.03, lp=0.25, hp=0.25, swell=True), 0, 0.75)
    for i, at in enumerate((0.1, 0.22, 0.36, 0.49, 0.61)):
        mix_into(f, quiet_click(0.05, 232 + i, hp=0.7), at, 0.35)
    stems["fire"] = (f, 0.62, 0.12)
    return stems, 1.1


def c_arrow_hit():
    stems = {}
    impact = buf(0.22)
    mix_into(impact, thud(135, -35, 0.18, 0.045, 301, 0.18), 0, 0.75)
    mix_into(impact, metal([720, 1180, 1840], [0.055, 0.04, 0.025], [0.22, 0.14, 0.08], 0.18, 302, False), 0.004, 0.65)
    mix_into(impact, noise(0.08, 0.022, 303, attack=0.001, hp=0.8), 0, 0.5)
    stems["impact"] = (impact, 0.68, 0.08)
    stems["air"] = (noise(0.16, 0.05, 304, attack=0.012, lp=0.25, hp=0.35, swell=True), 0.32, -0.1)
    return stems, 0.22


def c_wall_bump():
    stems = {}
    th = buf(0.22)
    mix_into(th, thud(92, -34, 0.18, 0.055, 311, 0.1), 0, 0.85)
    mix_into(th, noise(0.1, 0.03, 312, attack=0.001, lp=0.18), 0, 0.35)
    stems["thud"] = (th, 0.75, 0.0)
    wood = buf(0.16)
    mix_into(wood, metal([210, 370, 610], [0.07, 0.045, 0.025], [0.4, 0.28, 0.14], 0.14, 313, True), 0, 0.7)
    stems["wood"] = (wood, 0.55, -0.12)
    stems["dust"] = (noise(0.25, 0.09, 314, attack=0.005, lp=0.12, hp=0.25), 0.28, 0.18)
    return stems, 0.22


def c_snap():
    stems = {}
    snap = buf(0.48)
    for i, at in enumerate((0.0, 0.035)):
        mix_into(snap, noise(0.08, 0.025, 321 + i, attack=0.001, lp=0.35, hp=0.3), at, 0.75)
        mix_into(snap, sine(520 - i * 90, 0.1, 0.035, attack=0.001, sweep=-180), at, 0.3)
    mix_into(snap, thud(105, -35, 0.28, 0.07, 323, 0.12), 0.03, 0.6)
    stems["snap"] = (snap, 0.62, -0.12)
    twang = buf(0.42)
    mix_into(twang, metal([430, 690, 1020], [0.08, 0.055, 0.03], [0.25, 0.16, 0.08], 0.38, 324, False), 0.02, 0.8)
    stems["twang"] = (twang, 0.45, 0.18)
    return stems, 0.48


def c_slay():
    stems = {}
    stems["slash"] = (whoosh(0.26, 900, 260, 331, 0.55), 0.55, -0.16)
    hit = buf(0.42)
    mix_into(hit, metal([310, 520, 880], [0.09, 0.06, 0.035], [0.32, 0.22, 0.12], 0.3, 332, False), 0.12, 0.8)
    mix_into(hit, thud(78, -26, 0.35, 0.12, 333, 0.07), 0.13, 0.8)
    stems["hit"] = (hit, 0.65, 0.06)
    return stems, 0.52


def c_thunder():
    stems = {}
    stems["crack"] = (noise(0.14, 0.035, 341, attack=0.0005, lp=0.9, hp=0.15), 0.55, -0.1)
    rumble = buf(1.5)
    mix_into(rumble, thud(48, -12, 1.25, 0.55, 342, 0.035), 0.03, 1.0)
    mix_into(rumble, thud(64, -18, 1.0, 0.38, 343, 0.05), 0.18, 0.45)
    mix_into(rumble, noise(1.2, 0.45, 344, attack=0.06, lp=0.03), 0.08, 0.55)
    stems["rumble"] = (rumble, 0.72, 0.0)
    roll = buf(1.4)
    for i, at in enumerate((0.12, 0.29, 0.48, 0.72)):
        mix_into(roll, noise(0.5, 0.18, 345 + i, attack=0.03, lp=0.05, hp=0.1, swell=True), at, 0.3 / (1 + i * 0.3))
    stems["roll"] = (roll, 0.35, 0.16)
    return stems, 1.5


def c_ending_win():
    stems = {}
    horn = buf(1.4)
    mix_into(horn, brass(392.0, 0.55, vibrato=0.002), 0, 0.6)
    mix_into(horn, brass(523.25, 0.72, vibrato=0.002), 0.13, 0.65)
    mix_into(horn, brass(659.25, 0.75, harmonics=4), 0.28, 0.25)
    stems["horn"] = (horn, 0.55, -0.12)
    bell = buf(1.35)
    for f, at, a, d in [(1046.5, 0.34, 0.25, 0.25), (1318.5, 0.47, 0.18, 0.2),
                        (1568.0, 0.58, 0.14, 0.18), (2093.0, 0.7, 0.08, 0.12)]:
        mix_into(bell, sine(f, min(0.7, d * 3.6), d, attack=0.002), at, a)
    stems["bell"] = (bell, 0.44, 0.22)
    stems["air"] = (noise(1.25, 0.32, 351, attack=0.1, lp=0.025, swell=True), 0.2, 0.0)
    return stems, 1.4


def c_ending_loss():
    stems = {}
    drum = buf(1.5)
    mix_into(drum, thud(64, -24, 1.0, 0.34, 361, 0.05), 0, 1.0)
    mix_into(drum, thud(52, -16, 1.0, 0.42, 362, 0.04), 0.18, 0.42)
    stems["drum"] = (drum, 0.78, 0.0)
    brass_line = buf(1.5)
    mix_into(brass_line, brass(196.0, 0.55, harmonics=4, release=0.45), 0, 0.62)
    mix_into(brass_line, brass(146.83, 0.65, harmonics=4, release=0.45), 0.17, 0.58)
    mix_into(brass_line, brass(110.0, 0.72, harmonics=3, release=0.5), 0.36, 0.55)
    stems["brass"] = (brass_line, 0.42, 0.12)
    stems["rumble"] = (noise(1.4, 0.55, 363, attack=0.07, lp=0.012), 0.4, 0.0)
    return stems, 1.5


def c_gate_open():
    stems = {}
    s = buf(1.1)
    n = noise(1.0, 0.75, 241, attack=0.08, lp=0.12)
    mix_into(s, n, 0, 0.8)
    mix_into(s, sine(74, 0.95, 0.7, attack=0.08, sweep=-8), 0, 0.4)
    stems["scrape"] = (s, 0.55, -0.08)
    c = buf(1.0)
    mix_into(c, metal([150, 260, 410], [0.18, 0.12, 0.08], [0.5, 0.35, 0.2], 0.6, 242), 0.46, 0.85)
    mix_into(c, thud(70, -20, 0.5, 0.16, 243, 0.08), 0.46, 0.8)
    stems["clunk"] = (c, 0.7, 0.1)
    r = buf(0.95)
    for i, at in enumerate((0.5, 0.57, 0.65, 0.74, 0.84)):
        mix_into(r, quiet_click(0.05, 244 + i, hp=0.7), at, 0.55)
        mix_into(r, sine(780 + (i % 2) * 170, 0.25, 0.08, attack=0.002), at, 0.14)
    stems["chain"] = (r, 0.4, 0.22)
    return stems, 1.1


BUILDERS = {
    "arrow-hit": c_arrow_hit,
    "wall-bump": c_wall_bump,
    "snap": c_snap,
    "slay": c_slay,
    "thunder": c_thunder,
    "ending-win": c_ending_win,
    "ending-loss": c_ending_loss,
    "battle-clash": c_battle_clash,
    "battle-win": c_battle_win,
    "battle-loss": c_battle_loss,
    "battle-retreat": c_battle_retreat,
    "arrow-volley": c_arrow_volley,
    "arrow-in": c_arrow_in,
    "soul-clash": c_soul_clash,
    "soul-win": c_soul_win,
    "soul-loss": c_soul_loss,
    "bolt-shot": c_bolt_shot,
    "bomb-volley": c_bomb_volley,
    "bomb": c_bomb,
    "bomb-fuse": c_bomb_fuse,
    "wall-break": c_wall_break,
    "siege-impact": c_siege_impact,
    "facility-break": c_facility_break,
    "gate-open": c_gate_open,
}


def normalize(samples, peak=0.82):
    hi = max((abs(v) for v in samples), default=0.0)
    if hi < 1e-9:
        return samples
    k = peak / hi
    return [v * k for v in samples]


def write_wav(path, samples):
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as w:
        w.setparams((1, 2, SR, 0, "NONE", "not compressed"))
        frames = bytearray()
        for v in samples:
            frames.extend(struct.pack("<h", round(max(-1.0, min(1.0, v)) * 32767)))
        w.writeframes(frames)


def lua_mixer(sounds, workdir):
    """Create a ReaScript that builds one REAPER project per cue from the stems."""
    lines = [
        "local root = [[" + str(workdir) + "]]",
        "local defs = {",
    ]
    for name, stems in sounds.items():
        lines.append(f"  {{ name = {name!r}, tracks = {{")
        for track, (_, gain, pan) in stems.items():
            path = str(workdir / "stems" / name / f"{track}.wav")
            lines.append(
                f"    {{ file = {path!r}, gain = {gain}, pan = {pan} }},"
            )
        lines.append("  } },")
    lines += [
        "}",
        "for _, def in ipairs(defs) do",
        "  for i = reaper.CountTracks(0) - 1, 0, -1 do reaper.DeleteTrack(reaper.GetTrack(0, i)) end",
        "  for i, src in ipairs(def.tracks) do",
        "    reaper.InsertTrackAtIndex(i - 1, true)",
        "    local track = reaper.GetTrack(0, i - 1)",
        "    reaper.SetMediaTrackInfo_Value(track, 'D_VOL', src.gain)",
        "    reaper.SetMediaTrackInfo_Value(track, 'D_PAN', src.pan)",
        "    local item = reaper.AddMediaItemToTrack(track)",
        "    local take = reaper.AddTakeToMediaItem(item)",
        "    local source = reaper.PCM_Source_CreateFromFile(src.file)",
        "    reaper.SetMediaItemTake_Source(take, source)",
        "    local len = reaper.GetMediaSourceLength(source)",
        "    reaper.SetMediaItemInfo_Value(item, 'D_LENGTH', len)",
        "    reaper.SetMediaItemInfo_Value(item, 'D_FADEINLEN', 0)",
        "    reaper.SetMediaItemInfo_Value(item, 'D_FADEOUTLEN', 0.035)",
        "  end",
        "  reaper.GetSetProjectInfo_String(0, 'RENDER_FILE', root .. '/render', true)",
        "  reaper.GetSetProjectInfo_String(0, 'RENDER_PATTERN', def.name, true)",
        "  reaper.GetSetProjectInfo(0, 'RENDER_SRATE', 44100, true)",
        "  reaper.GetSetProjectInfo(0, 'RENDER_CHANNELS', 2, true)",
        "  reaper.GetSetProjectInfo(0, 'RENDER_TAILFLAG', 0, true)",
        "  reaper.Main_SaveProjectEx(0, root .. '/projects/' .. def.name .. '.rpp', 0)",
        "end",
        "reaper.Main_OnCommand(40004, 0)",
    ]
    return "\n".join(lines) + "\n"


def main():
    work = pathlib.Path(tempfile.mkdtemp(prefix="lr-combat-audio-"))
    (work / "stems").mkdir(parents=True)
    (work / "projects").mkdir(parents=True)
    (work / "render").mkdir(parents=True)
    sounds = {}
    durations = {}
    for name, fn in BUILDERS.items():
        stems, dur = fn()
        durations[name] = dur
        sounds[name] = stems
        for track, (samples, _, _) in stems.items():
            write_wav(work / "stems" / name / f"{track}.wav", normalize(samples))
        print(f"synthesized {name} ({dur:.2f}s, {len(stems)} stems)")

    # A throwaway REAPER configuration keeps tests away from the user's normal settings.
    home = work / "home"
    home.mkdir()
    lua_path = work / "mix.lua"
    lua_path.write_text(lua_mixer(sounds, work), encoding="utf-8")
    ini = work / "reaper.ini"
    env = dict(os.environ, HOME=str(home))
    reaper = shutil.which("reaper")
    if not reaper:
        raise SystemExit("REAPER executable not found")
    subprocess.run(
        ["xvfb-run", "-a", reaper, "-newinst", "-nosplash", "-cfgfile", str(ini), str(lua_path)],
        env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30,
    )
    rendered = {}
    for name in sounds:
        rpp = work / "projects" / f"{name}.rpp"
        if not rpp.exists():
            raise SystemExit(f"REAPER did not create {rpp}")
        subprocess.run(
            ["xvfb-run", "-a", reaper, "-newinst", "-nosplash", "-cfgfile", str(ini),
             "-renderproject", str(rpp)],
            env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30,
        )
        wav = work / "render" / f"{name}.wav"
        if not wav.exists():
            raise SystemExit(f"REAPER did not render {wav}")
        rendered[name] = wav
        print(f"rendered {name}")

    WEB_MEDIA.mkdir(parents=True, exist_ok=True)
    for name, wav in rendered.items():
        mp3 = WEB_MEDIA / f"{name}.mp3"
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav),
             "-af", "alimiter=limit=0.9:level=disabled", "-c:a", "libmp3lame", "-q:a", "4", str(mp3)],
            check=True,
        )
        print(f"encoded {mp3.relative_to(ROOT)}")
    print(f"work directory: {work}")


if __name__ == "__main__":
    main()
