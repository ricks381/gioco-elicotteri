"""Raddoppia una texture senza ridipingerla: le linee oblique, che a grandezza doppia farebbero i gradini, si lisciano nel verso in cui corrono.
Colori medi, scritte e stemmi restano quelli dell'originale."""
import multiprocessing as mp

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

_dati = None


def _lungo_le_linee(im, lungo=3.2, passi=4):
    """Media di ogni punto con i vicini nel verso della linea che ci passa sopra, tanto più quanto la linea è netta."""
    L = im @ np.array([0.3, 0.59, 0.11], np.float32)
    gy, gx = np.gradient(gaussian_filter(L, 0.9, mode="wrap"))
    a, b, c = (gaussian_filter(q, 2.4, mode="wrap") for q in (gx * gx, gx * gy, gy * gy))
    r = np.sqrt((a - c) ** 2 + 4 * b * b)
    teta = 0.5 * np.arctan2(2 * b, a - c) + np.pi / 2
    netta = np.clip((r / (a + c + 2e-5) - 0.35) / 0.45, 0, 1)
    dx, dy = np.cos(teta), np.sin(teta)
    h, w = L.shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    somma, pesi = im.copy(), 1.0
    for k in range(1, passi + 1):
        d = lungo * k / passi
        p = float(np.exp(-0.5 * (d / (lungo * 0.6)) ** 2))
        for s in (1, -1):
            pos = np.stack([y + s * d * dy, x + s * d * dx])
            for i in range(3):
                somma[..., i] += p * map_coordinates(im[..., i], pos, order=1, mode="grid-wrap")
        pesi += 2 * p
    return im + (somma / pesi - im) * netta[..., None]


def _striscia(k):
    im, alto, margine, giri = _dati
    n = im.shape[0]
    righe = np.arange(k * alto - margine, (k + 1) * alto + margine) % n
    x = im[righe]
    for _ in range(giri):
        x = _lungo_le_linee(x)
    return x[margine:-margine]


def raddoppia(ingresso, uscita, nitido=0.7, giri=2):
    global _dati
    im = Image.open(ingresso).convert("RGB")
    n = im.width
    # cornice ripetuta: la texture è ripetibile e i bordi devono combaciare
    m = 8
    a = np.pad(np.asarray(im), ((m, m), (m, m), (0, 0)), mode="wrap")
    g = Image.fromarray(a).resize(((n + 2 * m) * 2,) * 2, Image.LANCZOS)
    x = np.asarray(g)[2 * m:-2 * m, 2 * m:-2 * m].astype(np.float32) / 255
    alto = x.shape[0] // 8
    _dati = (x, alto, 24, giri)
    with mp.get_context("fork").Pool(4) as pool:
        x = np.concatenate(pool.map(_striscia, range(8)))
    _dati = None
    sfocata = np.stack([gaussian_filter(x[..., i], 1.6, mode="wrap") for i in range(3)], -1)
    x = np.clip(x + np.clip((x - sfocata) * nitido, -0.12, 0.12), 0, 1)
    Image.fromarray((x * 255 + 0.5).astype(np.uint8)).save(uscita, compress_level=3)


if __name__ == "__main__":
    import sys
    raddoppia(*sys.argv[1:3])
