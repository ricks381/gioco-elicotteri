"""Piccoli pezzi meccanici (cilindri, scatole, tubi, anelli) come triangoli con le normali. Il colore è un campione di TINTE."""
import numpy as np

#         nome              colore sRGB          ruvidità metallo
TINTE = [("nero",          (0.055, 0.057, 0.06), 0.62, 0), ("acciaio", (0.52, 0.53, 0.54), 0.36, 1), ("primer", (0.40, 0.42, 0.24), 0.68, 0), ("scafo", (0.235, 0.26, 0.245), 0.7, 0),
         ("arancio",       (0.80, 0.27, 0.05), 0.82, 0), ("giallo", (0.80, 0.60, 0.10), 0.7, 0), ("alluminio", (0.72, 0.73, 0.74), 0.42, 1), ("gomma", (0.07, 0.07, 0.072), 0.85, 0),
         ("cavo",          (0.16, 0.12, 0.09), 0.75, 0), ("grigio", (0.33, 0.34, 0.35), 0.55, 0), ("rosso", (0.62, 0.07, 0.05), 0.6, 0), ("tela", (0.36, 0.38, 0.27), 0.9, 0)]
# tinte che cambiano lungo il pezzo (la seconda coordinata della texture va da 0 a 1): nome -> [(posizione, colore, ruvidità, metallo), ...]
SFUMATURE = {}
_POSTO = {t[0]: (i + 0.5) / len(TINTE) for i, t in enumerate(TINTE)}


def aggiungi_tinte(altre):
    """Colori in più per un solo elicottero: vanno aggiunti prima di costruire i pezzi, perché spostano gli altri."""
    TINTE.extend(altre)
    _POSTO.update({t[0]: (i + 0.5) / len(TINTE) for i, t in enumerate(TINTE)})


def _pezzo(P, N, tinta):
    P, N = np.asarray(P, float).reshape(-1, 3), np.asarray(N, float).reshape(-1, 3)
    N = N / np.maximum(np.linalg.norm(N, axis=1), 1e-12)[:, None]
    t = P.reshape(-1, 3, 3)
    g = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    ok = np.linalg.norm(g, axis=1) > 1e-10
    gira = (np.einsum("ij,ij->i", g, N.reshape(-1, 3, 3).sum(1)) < 0) & ok
    t[gira] = t[gira][:, ::-1]
    n = N.reshape(-1, 3, 3)
    n[gira] = n[gira][:, ::-1]
    U = np.tile([_POSTO[tinta], 0.5], (ok.sum() * 3, 1))
    return {"P": t[ok].reshape(-1, 3), "N": n[ok].reshape(-1, 3), "U": U}


def somma(*pezzi):
    piatti = []
    for p in pezzi:
        piatti += p if isinstance(p, list) else [p]
    return {k: np.concatenate([p[k] for p in piatti]) for k in ("P", "N", "U")}


def _base(d):
    d = np.asarray(d, float) / np.linalg.norm(d)
    x = np.cross(d, (0, 1, 0) if abs(d[1]) < 0.9 else (1, 0, 0))
    x /= np.linalg.norm(x)
    return x, np.cross(d, x), d


def tornito(a, b, profilo, tinta, lati=16):
    """Solido di rivoluzione lungo a→b: profilo = [(posizione 0-1, raggio), ...]."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    x, y, d = _base(b - a)
    L = np.linalg.norm(b - a)
    ang = np.linspace(0, 2 * np.pi, lati + 1)
    giro = np.cos(ang)[:, None] * x + np.sin(ang)[:, None] * y
    P, N = [], []
    for (t0, r0), (t1, r1) in zip(profilo, profilo[1:]):
        c0, c1 = a + d * L * t0, a + d * L * t1
        dz, dr = L * (t1 - t0), r1 - r0
        n = giro * dz - d * dr
        if abs(dz) + abs(dr) < 1e-9:
            continue
        for i in range(lati):
            q = [c0 + giro[i] * r0, c0 + giro[i + 1] * r0, c1 + giro[i + 1] * r1, c1 + giro[i] * r1]
            m = [n[i], n[i + 1], n[i + 1], n[i]]
            P += [q[0], q[1], q[2], q[0], q[2], q[3]]
            N += [m[0], m[1], m[2], m[0], m[2], m[3]]
    return _pezzo(P, N, tinta)


def cilindro(a, b, r, tinta, lati=16, smusso=None):
    L = np.linalg.norm(np.subtract(b, a))
    if smusso == 0:  # senza smussi: metà dei triangoli, per i pezzi piccoli
        return tornito(a, b, [(0, 0), (0, r), (1, r), (1, 0)], tinta, lati)
    s = min(r * 0.18, L * 0.25) if smusso is None else smusso
    return tornito(a, b, [(0, 0), (0, r - s), (s / L, r), (1 - s / L, r), (1, r - s), (1, 0)], tinta, lati)


def tubo(punti, r, tinta, lati=8):
    """Tubo lungo una spezzata, con i giunti raccordati."""
    p = np.asarray(punti, float)
    d = np.gradient(p, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    x, _, _ = _base(d[0])
    giri = []
    ang = np.linspace(0, 2 * np.pi, lati + 1)
    for q, v in zip(p, d):
        x = x - v * (x @ v)
        x /= np.linalg.norm(x)
        y = np.cross(v, x)
        giri.append((q, np.cos(ang)[:, None] * x + np.sin(ang)[:, None] * y))
    P, N = [], []
    for (q0, g0), (q1, g1) in zip(giri, giri[1:]):
        for i in range(lati):
            v = [q0 + g0[i] * r, q0 + g0[i + 1] * r, q1 + g1[i + 1] * r, q1 + g1[i] * r]
            m = [g0[i], g0[i + 1], g1[i + 1], g1[i]]
            P += [v[0], v[1], v[2], v[0], v[2], v[3]]
            N += [m[0], m[1], m[2], m[0], m[2], m[3]]
    return _pezzo(P, N, tinta)


def curva(punti, n=16):
    """Curva morbida (Catmull-Rom) che passa per i punti."""
    p = np.asarray(punti, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    fuori = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = p[i - 1:i + 3]
            fuori.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(fuori + [p[-2]])


def scatola(centro, mezzi, tinta, smusso=0.003, assi=None):
    """Scatola con gli spigoli smussati."""
    c, h = np.asarray(centro, float), np.asarray(mezzi, float)
    A = np.eye(3) if assi is None else np.asarray(assi, float)
    s = max(0.0, min(smusso, h.min() * 0.6))
    P, N = [], []
    vivo = smusso <= 0  # spigoli vivi: 12 triangoli invece di 44

    def quad(v, n):
        P.extend([v[0], v[1], v[2], v[0], v[2], v[3]])
        N.extend([n] * 6)

    for k in range(3):
        i, j = (k + 1) % 3, (k + 2) % 3
        for segno in (1, -1):
            v = []
            for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
                q = np.zeros(3)
                q[k], q[i], q[j] = segno * h[k], a * (h[i] - s), b * (h[j] - s)
                v.append(q)
            n = np.zeros(3)
            n[k] = segno
            quad(v, n)
        for a in () if vivo else (1, -1):
            for b in (1, -1):
                v = []
                for t, lato in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
                    q = np.zeros(3)
                    q[k] = t * (h[k] - s)
                    q[i] = a * (h[i] - (s if lato else 0))
                    q[j] = b * (h[j] - (0 if lato else s))
                    v.append(q)
                n = np.zeros(3)
                n[i], n[j] = a, b
                quad(v, n)
    for a in () if vivo else (1, -1):
        for b in (1, -1):
            for d in (1, -1):
                g = np.array([a, b, d], float)
                P += [g * (h - [0, s, s]), g * (h - [s, 0, s]), g * (h - [s, s, 0])]
                N += [g] * 3
    return _pezzo(np.array(P) @ A + c, np.array(N) @ A, tinta)


def anello(centro, asse, R, r, tinta, giro=360, inizio=0, lati=8, passi=24, schiaccia=None):
    x, y, d = _base(asse)
    a = np.radians(np.linspace(inizio, inizio + giro, passi + 1))
    k = np.ones(2) if schiaccia is None else np.asarray(schiaccia)
    p = np.asarray(centro) + np.cos(a)[:, None] * x * R * k[0] + np.sin(a)[:, None] * y * R * k[1]
    return tubo(p, r, tinta, lati)


def cupola(centro, asse, r, alto, tinta="alluminio", lati=16, anelli=5):
    """Mezza bolla: lenti e coperchi delle luci."""
    c, a = np.asarray(centro, float), np.asarray(asse, float) / np.linalg.norm(asse)
    q = np.linspace(0, np.pi / 2, anelli + 1)
    return tornito(c, c + a * alto, [(np.sin(t), r * np.cos(t)) for t in q], tinta, lati)
