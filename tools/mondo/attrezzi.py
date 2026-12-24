"""Attrezzi comuni al generatore del mondo: rumore, erosione, scrittura dei file."""
import gzip

import numpy as np
from numba import njit, prange
from scipy import ndimage as nd


def gradino(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mescola(a, b, k):
    return a + (b - a) * k


@njit(cache=True)
def _caso(i, j, seme):
    h = (i * 374761393 + j * 668265263 + seme * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 16)) * 2246822519) & 0xFFFFFFFF
    return ((h ^ (h >> 13)) & 0xFFFFFFFF) / 4294967296.0


@njit(cache=True, parallel=True)
def rumore(x, z, seme):
    """Rumore a gradiente tra circa -1 e 1."""
    esce = np.empty(x.shape, np.float32)
    n, m = x.shape
    for r in prange(n):
        for c in range(m):
            a, b = x[r, c], z[r, c]
            i, j = int(np.floor(a)), int(np.floor(b))
            u, w = a - i, b - j
            v = [0.0, 0.0, 0.0, 0.0]
            for k in range(4):
                di, dj = k & 1, k >> 1
                t = _caso(i + di, j + dj, seme) * 6.283185307
                v[k] = np.cos(t) * (u - di) + np.sin(t) * (w - dj)
            su = u * u * u * (u * (u * 6 - 15) + 10)
            sw = w * w * w * (w * (w * 6 - 15) + 10)
            q = v[0] + (v[1] - v[0]) * su
            p = v[2] + (v[3] - v[2]) * su
            esce[r, c] = 1.5 * (q + (p - q) * sw)
    return esce


def strati(x, z, scala, quanti, seme, cala=0.5):
    """Più rumori sovrapposti, sempre più fini."""
    somma = np.zeros(np.broadcast(x, z).shape, np.float32)
    x, z = np.broadcast_arrays(x, z)
    peso, f = 0.5, 1 / scala
    for i in range(quanti):
        somma += peso * rumore(np.asarray(x * f, np.float64) + i * 17.3, np.asarray(z * f, np.float64) - i * 9.1, seme + i * 31)
        peso *= cala
        f *= 2.03
    return somma


DR = np.array([-1, -1, -1, 0, 0, 1, 1, 1])
DC = np.array([-1, 0, 1, -1, 1, -1, 0, 1])


@njit(cache=True)
def drena(h, fissi, passo, seme):
    """Verso quale vicino scorre l'acqua da ogni cella, in che ordine, e quanta terra raccoglie (m²)."""
    n, m = h.shape
    piatto = h.ravel()
    ordine = np.argsort(piatto)
    riceve = np.full(n * m, -1, np.int64)
    lungo = np.ones(n * m, np.float32)
    for r in range(n):
        for c in range(m):
            k = r * m + c
            if fissi[r, c]:
                continue
            meglio = 0.0
            for d in range(8):
                rr, cc = r + DR[d], c + DC[d]
                if rr < 0 or cc < 0 or rr >= n or cc >= m:
                    continue
                l = passo * (1.41421356 if DR[d] and DC[d] else 1.0)
                # un pizzico di caso toglie le file di valli tutte parallele agli assi
                p = (h[r, c] - h[rr, cc]) / l * (0.75 + 0.5 * _caso(k, d, seme))
                if p > meglio:
                    meglio, riceve[k], lungo[k] = p, rr * m + cc, l
    area = np.full(n * m, passo * passo, np.float64)
    for q in range(n * m - 1, -1, -1):
        k = ordine[q]
        if riceve[k] >= 0:
            area[riceve[k]] += area[k]
    return riceve, lungo, ordine, area


@njit(cache=True)
def _risali(h, fissi, riceve, lungo, ordine, area, forza, ripido, m_esp, molla):
    n, m = h.shape
    nuovo = h.copy()
    p = nuovo.ravel()
    v = h.ravel()
    f, s = forza.ravel(), ripido.ravel()
    g = fissi.ravel()
    for k in ordine:
        if g[k]:
            continue
        r = riceve[k]
        if r < 0:
            # una conca: si alza appena sopra, al giro dopo trova da dove uscire
            p[k] = v[k] + 1.5
            continue
        pend = min(f[k] / area[k] ** m_esp, s[k])
        p[k] = v[k] + (p[r] + pend * lungo[k] - v[k]) * molla
    return nuovo


def montagne(h, fissi, forza, ripido, passo, giri, seme, m_esp=0.45, molla=0.6):
    """Cerca il rilievo in equilibrio tra terra che sale e fiumi che scavano: valli ramificate e creste, come nelle montagne vere."""
    for i in range(giri):
        d = drena(h, fissi, passo, seme + i // 6)
        h = _risali(h, fissi, *d, forza, ripido, m_esp, molla if i < giri - 4 else 1.0)
    return h


@njit(cache=True)
def gocce(h, quante, seme, scava, dove, vita=70, inerzia=0.06, capacita=5.0, posa=0.25, evapora=0.015, raggio=2):
    """Erosione con gocce di pioggia: incide i ruscelli e deposita ai piedi dei pendii. `dove` = quanto si può scavare in ogni punto."""
    np.random.seed(seme)
    n, m = h.shape
    pesi = np.zeros((2 * raggio + 1, 2 * raggio + 1), np.float32)
    for a in range(-raggio, raggio + 1):
        for b in range(-raggio, raggio + 1):
            pesi[a + raggio, b + raggio] = max(0.0, raggio + 0.5 - np.sqrt(a * a + b * b))
    pesi /= pesi.sum()
    for _ in range(quante):
        x, y = np.random.random() * (m - 3) + 1, np.random.random() * (n - 3) + 1
        if dove[int(y), int(x)] <= 0:
            continue
        dx = dy = 0.0
        vel, acqua, terra = 1.0, 1.0, 0.0
        for _ in range(vita):
            i, j = int(x), int(y)
            u, w = x - i, y - j
            a, b, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
            gx = (b - a) * (1 - w) + (d - c) * w
            gy = (c - a) * (1 - u) + (d - b) * u
            qui = a * (1 - u) * (1 - w) + b * u * (1 - w) + c * (1 - u) * w + d * u * w
            dx = dx * inerzia - gx * (1 - inerzia)
            dy = dy * inerzia - gy * (1 - inerzia)
            l = np.sqrt(dx * dx + dy * dy)
            if l < 1e-6:
                break
            dx, dy = dx / l, dy / l
            nx, ny = x + dx, y + dy
            if nx < raggio + 1 or ny < raggio + 1 or nx >= m - raggio - 2 or ny >= n - raggio - 2:
                break
            ii, jj = int(nx), int(ny)
            uu, ww = nx - ii, ny - jj
            poi = h[jj, ii] * (1 - uu) * (1 - ww) + h[jj, ii + 1] * uu * (1 - ww) + h[jj + 1, ii] * (1 - uu) * ww + h[jj + 1, ii + 1] * uu * ww
            dh = poi - qui
            porta = max(-dh, 0.02) * vel * acqua * capacita
            libero = dove[j, i]
            if dh > 0 or terra > porta or libero <= 0:
                q = min(dh, terra) if dh > 0 else (terra - porta) * posa
                q = max(0.0, q)
                terra -= q
                h[j, i] += q * (1 - u) * (1 - w)
                h[j, i + 1] += q * u * (1 - w)
                h[j + 1, i] += q * (1 - u) * w
                h[j + 1, i + 1] += q * u * w
            else:
                q = min((porta - terra) * scava * libero, -dh)
                for aa in range(-raggio, raggio + 1):
                    for bb in range(-raggio, raggio + 1):
                        h[j + aa, i + bb] -= q * pesi[aa + raggio, bb + raggio]
                terra += q
            vel = min(6.0, np.sqrt(max(0.05, vel * vel - dh * 1.2)))
            acqua *= 1 - evapora
            x, y = nx, ny
            if acqua < 0.05:
                break
    return h


@njit(cache=True)
def frana(h, massimo, passo, giri):
    """Dove è più ripido di `massimo` la terra scivola giù."""
    n, m = h.shape
    for _ in range(giri):
        for r in range(1, n - 1):
            for c in range(1, m - 1):
                for d in range(8):
                    rr, cc = r + DR[d], c + DC[d]
                    l = passo * (1.41421356 if DR[d] and DC[d] else 1.0)
                    troppo = h[r, c] - h[rr, cc] - massimo[r, c] * l
                    if troppo > 0:
                        h[r, c] -= troppo * 0.12
                        h[rr, cc] += troppo * 0.12
    return h


def ingrandisci(a, lato, x, z):
    """Legge una griglia quadrata centrata sull'origine nei punti dati, con interpolazione cubica."""
    n = a.shape[0] - 1
    return nd.map_coordinates(a, [(z + lato / 2) / lato * n, (x + lato / 2) / lato * n], order=3, mode='nearest').astype(np.float32)


def lontano_da(punti, passo, forma, lato):
    """Distanza in metri di ogni cella da una linea spezzata, e a che punto della linea sta il più vicino."""
    d = np.full(forma, 1e9, np.float32)
    dove = np.zeros(forma, np.float32)
    corsa = 0.0
    for (ax, az), (bx, bz) in zip(punti[:-1], punti[1:]):
        lungo = float(np.hypot(bx - ax, bz - az))
        largo = 240
        c0, c1 = [int(np.clip((v + lato / 2) / passo, 0, forma[1])) for v in (min(ax, bx) - largo, max(ax, bx) + largo)]
        r0, r1 = [int(np.clip((v + lato / 2) / passo, 0, forma[0])) for v in (min(az, bz) - largo, max(az, bz) + largo)]
        if c1 > c0 and r1 > r0 and lungo > 0:
            x = np.arange(c0, c1) * passo - lato / 2
            z = (np.arange(r0, r1) * passo - lato / 2)[:, None]
            t = np.clip(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / lungo**2, 0, 1)
            q = np.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t)
            meglio = q < d[r0:r1, c0:c1]
            d[r0:r1, c0:c1][meglio] = q[meglio]
            dove[r0:r1, c0:c1][meglio] = (corsa + t * lungo)[meglio]
        corsa += lungo
    return d, dove


def scrivi(percorso, *pezzi):
    """Più tabelle di numeri in un file compresso, una dopo l'altra."""
    dati = gzip.compress(b''.join(np.ascontiguousarray(p).tobytes() for p in pezzi), 9, mtime=0)
    with open(percorso, 'wb') as f:
        f.write(dati)
    return len(dati)


def differenze(q):
    """Interi a 16 bit come scarto dalla previsione dei vicini, byte alti e bassi separati: così si comprimono molto di più."""
    q = q.astype(np.int32)
    p = np.zeros_like(q)
    p[1:, 1:] = q[1:, :-1] + q[:-1, 1:] - q[:-1, :-1]
    p[0, 1:] = q[0, :-1]
    p[1:, 0] = q[:-1, 0]
    e = q - p
    e = ((e << 1) ^ (e >> 31)).astype(np.uint16)
    return (e >> 8).astype(np.uint8), (e & 255).astype(np.uint8)
