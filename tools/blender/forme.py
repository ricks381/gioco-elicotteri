"""Forme morbide descritte con distanze (SDF) e rumore, in numpy: servono a modellare i piloti.
Un punto è una riga (x, y, z) in metri, con gli assi del gioco: X destra, Y alto, muso verso -Z."""
import multiprocessing as mp
import os

import numpy as np

_lavoro = None


def _pezzo(i):
    f, p, n = _lavoro
    return f(p[i:i + n])


def lung(v):
    return np.sqrt(np.einsum("ij,ij->i", v, v))


def capsula(p, a, b, ra, rb=None):
    """Tubo dai capi tondi tra a e b, che può assottigliarsi. Restituisce distanza e posizione lungo il tubo (0-1)."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    rb = ra if rb is None else rb
    ab = b - a
    t = np.clip((p - a) @ ab / max(ab @ ab, 1e-12), 0, 1)
    return lung(p - a - t[:, None] * ab) - (ra + (rb - ra) * t), t


def ellissoide(p, c, r):
    q = (p - np.asarray(c, float)) / np.asarray(r, float)
    k = lung(q)
    return (k - 1) * np.min(r) * np.where(k > 1, 1.0, 1.0)


def ellissoide_vero(p, c, r):
    r = np.asarray(r, float)
    q = p - np.asarray(c, float)
    k0 = lung(q / r)
    k1 = lung(q / (r * r))
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def scatola(p, c, mezzi, tondo=0.0, assi=None):
    q = p - np.asarray(c, float)
    if assi is not None:
        q = q @ np.asarray(assi, float).T
    d = np.abs(q) - (np.asarray(mezzi, float) - tondo)
    return lung(np.maximum(d, 0)) + np.minimum(d.max(1), 0) - tondo


def unisci(a, b, k):
    """Unione raccordata: k = larghezza del raccordo in metri."""
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def togli(a, b, k):
    return -unisci(-a, b, k)


def ruota(asse, gradi):
    a = np.asarray(asse, float)
    a /= np.linalg.norm(a)
    t = np.radians(gradi)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


_g = np.random.default_rng(7)
_TAB = _g.random((32, 32, 32)) * 2 - 1


def rumore(p, scala):
    """Rumore morbido tra -1 e 1; `scala` = grandezza delle macchie in metri (una o tre)."""
    q = p / np.asarray(scala, float)
    i = np.floor(q).astype(int)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = np.zeros(len(p))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out += w * _TAB[(i[:, 0] + dx) % 32, (i[:, 1] + dy) % 32, (i[:, 2] + dz) % 32]
    return out


def gradino(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def a_blocchi(f, p, n=60_000):
    """Calcola f su tanti punti, a pezzi e su tutti i processori."""
    global _lavoro
    inizi = range(0, len(p), n)
    if len(p) > 3 * n and mp.current_process().name == "MainProcess":
        _lavoro = (f, p, n)
        with mp.get_context("fork").Pool(os.cpu_count()) as pool:
            parti = pool.map(_pezzo, inizi, chunksize=1)
        _lavoro = None
    else:
        parti = [f(p[i:i + n]) for i in inizi]
    if isinstance(parti[0], tuple):
        return tuple(np.concatenate(x) for x in zip(*parti))
    return np.concatenate(parti)


def normale(f, p, e=0.0012):
    g = np.stack([f(p + d) - f(p - d) for d in np.eye(3) * e], 1)
    return g / np.maximum(lung(g), 1e-12)[:, None]
