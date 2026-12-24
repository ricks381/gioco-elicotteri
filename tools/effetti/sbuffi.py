"""Sedici sbuffi di polvere visti di fronte, con la luce che arriva da cinque lati diversi.

Ogni sbuffo è una nuvoletta vera, tridimensionale: grumi di grandezze diverse consumati dal rumore. Per ognuna si calcola
quanta luce arriva in ogni punto da destra, sinistra, alto, basso e di fronte. Il gioco mescola le cinque luci secondo dove sta il sole.

Uso: python tools/effetti/sbuffi.py   (circa 60 s, scrive public/effetti/sbuffi-luce.webp e sbuffi-forma.webp)
"""
import os
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

LATO = 256  # punti per sbuffo
CUBO = 128  # punti del volume
RIGHE = 4
ESCE = Path(__file__).resolve().parents[2] / 'public' / 'effetti'


def rumore(gen, n, celle):
    """Rumore morbido tra -1 e 1, che si ripete ai bordi."""
    g = gen.standard_normal((celle, celle, celle))
    c = np.arange(n) / n * celle
    z, y, x = np.meshgrid(c, c, c, indexing='ij')
    return map_coordinates(g, [z, y, x], order=3, mode='grid-wrap')


def volume(seme):
    gen = np.random.default_rng(seme)
    n = CUBO
    a = (np.arange(n) + 0.5) / n * 2 - 1
    z, y, x = np.meshgrid(a, a, a, indexing='ij')
    # rumore che sposta tutto: i grumi non restano palle
    sposta = [sum(rumore(gen, n, c) * p for c, p in ((4, 0.075), (8, 0.045), (16, 0.022))) for _ in range(3)]
    x, y, z = x + sposta[0], y + sposta[1], z + sposta[2]
    # un cuore e tanti grumi attorno, sempre più piccoli
    d = np.full((n, n, n), -9.0)
    allunga = gen.uniform(0.85, 1.15, 3)
    centri = [(np.zeros(3), 0.44)]
    for quanti, dove, raggio in ((9, 0.47, 0.29), (24, 0.64, 0.17), (38, 0.76, 0.1)):
        for _ in range(quanti):
            v = gen.standard_normal(3)
            v /= np.linalg.norm(v)
            centri.append((v * dove * gen.uniform(0.75, 1.08) * allunga, raggio * gen.uniform(0.75, 1.25)))
    for c, r in centri:
        q = 1 - np.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) / r
        d = np.maximum(d, q * r)
    # consumato dal rumore: più ai bordi che dentro
    fine = rumore(gen, n, 12) * 0.5 + rumore(gen, n, 24) * 0.32 + rumore(gen, n, 48) * 0.2
    forma = d + fine * 0.05
    denso = np.clip(forma / 0.16, 0, 1) ** 1.35
    denso *= 0.62 + 0.38 * np.clip(0.5 + fine * 0.6, 0, 1)
    # aloni: polvere fine attorno ai grumi
    denso += gaussian_filter(denso, 5) * 0.3
    r = np.sqrt(((np.arange(n) + 0.5) / n * 2 - 1) ** 2)
    zz, yy, xx = np.meshgrid(r, r, r, indexing='ij')
    fuori = np.clip((0.97 - np.sqrt(xx ** 2 + yy ** 2 + zz ** 2)) / 0.22, 0, 1)
    return denso * fuori * fuori * (3 - 2 * fuori)


def sbuffo(seme):
    s = volume(seme) * (7.0 / CUBO)
    # assi: z verso chi guarda, y in alto, x a destra
    def arriva(asse, verso):
        """Luce che resta entrando da un lato: parte diritta più parte rimbalzata, che penetra di più."""
        v = np.flip(s, asse) if verso else s
        t = np.cumsum(v, axis=asse) - v * 0.5
        t = np.flip(t, asse) if verso else t
        return 0.7 * np.exp(-1.7 * t) + 0.3 * np.exp(-0.3 * t)

    davanti = np.cumsum(np.flip(s, 0), axis=0)
    vista = np.flip(np.exp(-(davanti - np.flip(s, 0) * 0.5)), 0)
    peso = vista * (1 - np.exp(-s))
    alfa = peso.sum(0)
    luci = [arriva(2, True), arriva(2, False), arriva(1, True), arriva(1, False), arriva(0, True)]
    sfuma = lambda v: gaussian_filter(v, 0.5)
    fuori = [sfuma((l * peso).sum(0)) / np.maximum(sfuma(alfa), 1e-4) for l in luci]
    # dove non c'è polvere si allarga il colore vicino: niente orli scuri quando l'immagine si rimpicciolisce
    vuoto = alfa < 0.02
    if vuoto.any():
        i = distance_transform_edt(vuoto, return_distances=False, return_indices=True)
        fuori = [gaussian_filter(v[tuple(i)], 2) * vuoto + v * ~vuoto for v in fuori]
    im = np.stack([*fuori, np.clip((alfa - 0.012) / 0.988, 0, 1)], -1)[::-1]
    c = (np.arange(LATO) + 0.5) / LATO * CUBO - 0.5
    yy, xx = np.meshgrid(c, c, indexing='ij')
    return np.stack([map_coordinates(im[..., k], [yy, xx], order=3, mode='nearest') for k in range(6)], -1)


def main():
    with Pool(min(4, os.cpu_count() or 1)) as p:
        tutti = p.map(sbuffo, range(41, 41 + RIGHE * RIGHE))
    foglio = np.zeros((LATO * RIGHE, LATO * RIGHE, 6))
    for i, t in enumerate(tutti):
        r, c = divmod(i, RIGHE)
        foglio[r * LATO:(r + 1) * LATO, c * LATO:(c + 1) * LATO] = t
    print('luce media per lato', foglio[foglio[..., 5] > 0.3].mean(0).round(3))
    ESCE.mkdir(parents=True, exist_ok=True)
    for nome, canali in (('luce', slice(0, 3)), ('forma', slice(3, 6))):
        f = ESCE / f'sbuffi-{nome}.webp'
        Image.fromarray((np.clip(foglio[..., canali], 0, 1) * 255 + 0.5).astype(np.uint8)).save(f, quality=90, method=6)
        print(f, f.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    sys.exit(main())
