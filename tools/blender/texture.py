"""Rilievo e lucidità ricavati dalle texture originali: righe dei pannelli incise, rivetti, graffi leggeri.
Uscita: R e G = inclinazione della superficie, B = ruvidità. Lo spazio di colore e il disegno originali non si toccano."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, minimum_filter, zoom


def _rumore(n, passo, seme):
    g = np.random.default_rng(seme).random((passo, passo))
    z = zoom(np.pad(g, 2, mode="wrap"), n / passo, order=3)
    m = int(2 * n / passo)
    z = z[m:m + n, m:m + n]
    return (z - z.mean()) / z.std()


def dettaglio(base, lucido, uscita, forza=1.0, ruvido=0.72, contrasto=0.22):
    im = np.asarray(Image.open(base).convert("RGB")).astype(np.float32) / 255
    n = im.shape[0]
    L = im @ np.array([0.3, 0.59, 0.11], np.float32)
    if lucido is None:  # senza mappa dei riflessi: i punti chiari sono quelli più consumati e lucidi
        sp = L
    else:
        sp = Image.open(lucido)
        sp = np.asarray(sp.getchannel("A") if sp.mode == "RGBA" else sp.convert("L")).astype(np.float32) / 255
    if sp.shape[0] != n:
        sp = zoom(sp, n / sp.shape[0], order=1)
    giro = lambda a, s: gaussian_filter(a, s, mode="wrap")
    k = n / 2048
    # le righe scure e sottili sono fessure tra i pannelli; i rivetti sono anellini scuri
    fondo = giro(L, 9 * k)
    scuro = np.clip((fondo - L) / np.maximum(fondo, 0.06) - 0.05, 0, 0.55)
    chiaro = np.clip((giro(sp, 0.7 * k + 0.2) - giro(sp, 7 * k)) * 1.4, -0.1, 0.4)
    alto = -giro(scuro, 0.6) * 2.4 + giro(chiaro, 0.7) * 0.9
    # lamiera non perfettamente piana: ondulazioni larghissime e bassissime
    alto = alto + 0.22 * _rumore(n, 24, 3) * 0.6
    gy, gx = (np.roll(alto, -1, 0) - np.roll(alto, 1, 0)) / 2, (np.roll(alto, -1, 1) - np.roll(alto, 1, 1)) / 2
    nx, ny = -gx * forza, gy * forza
    m = np.maximum(1, np.hypot(nx, ny) / 0.6)
    medio = sp - giro(sp, 60 * k)
    ruv = ruvido - contrasto * medio * 1.6 + 0.10 * giro(scuro, 1.2) + 0.035 * _rumore(n, 96, 8)
    f = np.stack([nx / m * 0.5 + 0.5, ny / m * 0.5 + 0.5, np.clip(ruv, 0.2, 0.98)], -1)
    Image.fromarray((np.clip(f, 0, 1) * 255 + 0.5).astype(np.uint8)).save(uscita)
