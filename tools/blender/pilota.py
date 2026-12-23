"""Il pilota seduto ai comandi: tuta, giubbotto, casco con visiera, guanti sulle leve.
Tutto disegnato qui, nessun modello esterno. Coordinate: x dal centro del sedile, y e z dell'elicottero.
Prova da solo: python tools/blender/pilota.py cartella"""
import os
import sys
from pathlib import Path

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")  # i processori li usa già forme.a_blocchi

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import forme as F

# --- punti del corpo (metri)
BACINO = (0, -0.475, -2.575)
PETTO = (0, -0.16, -2.545)
COLLO = (0, 0.0, -2.55)
TESTA = np.array([0, 0.128, -2.575])
SPALLA_D, GOMITO_D, POLSO_D = (0.178, -0.055, -2.55), (0.268, -0.268, -2.665), (0.096, -0.330, -2.872)
SPALLA_S, GOMITO_S, POLSO_S = (-0.178, -0.055, -2.55), (-0.292, -0.315, -2.575), (-0.326, -0.452, -2.755)
ANCA_D, GINOCCHIO_D, CAVIGLIA_D = (0.088, -0.487, -2.6), (0.178, -0.372, -2.985), (0.082, -0.668, -3.3)
ANCA_S, GINOCCHIO_S, CAVIGLIA_S = (-0.088, -0.487, -2.6), (-0.178, -0.372, -2.985), (-0.082, -0.668, -3.3)
IMPUGNATURA = np.array([0.045, -0.358, -2.956])  # della cloche
ASSE_CLOCHE = np.array([0, 0.985, 0.17])
LEVA = np.array([-0.34, -0.488, -2.845])  # impugnatura del collettivo, da abbassato
ASSE_LEVA = np.array([0, 0.42, -0.907])

PARTI = ["tuta", "giubbotto", "guanti", "stivali", "cinghie", "casco", "visiera", "pelle", "gomma"]
TUTA, GIUBBOTTO, GUANTI, STIVALI, CINGHIE, CASCO, VISIERA, PELLE, GOMMA = range(9)
#            colore sRGB            ruvidità
ASPETTO = np.array([
    [0.345, 0.365, 0.275, 0.88], [0.265, 0.275, 0.215, 0.84], [0.20, 0.215, 0.17, 0.72], [0.115, 0.10, 0.088, 0.55],
    [0.13, 0.135, 0.125, 0.78], [0.205, 0.215, 0.20, 0.52], [0.035, 0.037, 0.045, 0.07], [0.66, 0.47, 0.37, 0.52], [0.07, 0.07, 0.072, 0.62]])


def pieghe(p, t, asse, giunto, largo, passo, ampiezza, seme):
    """Pieghe della stoffa attorno a un'articolazione: onde di traverso all'arto, rotte dal rumore."""
    s = (t - giunto) / largo
    peso = np.exp(-s * s)
    onda = p @ np.asarray(asse) / passo + 1.5 * F.rumore(p + seme, 0.055)
    cresta = 1 - np.abs(np.sin(onda * np.pi)) ** 0.7
    return ampiezza * peso * (cresta - 0.35) * (0.6 + 0.6 * F.rumore(p + seme * 2.7, 0.04))


def arto(p, a, b, c, raggi, seme, ampiezza=0.006, k=0.03):
    """Due segmenti con le pieghe al gomito o al ginocchio. Restituisce distanza e tratto percorso (0-2)."""
    d1, t1 = F.capsula(p, a, b, raggi[0], raggi[1])
    d2, t2 = F.capsula(p, b, c, raggi[1] * 0.98, raggi[2])
    asse1 = np.subtract(b, a) / np.linalg.norm(np.subtract(b, a))
    asse2 = np.subtract(c, b) / np.linalg.norm(np.subtract(c, b))
    d1 = d1 - pieghe(p, t1, asse1, 1.0, 0.45, 0.034, ampiezza, seme) - pieghe(p, t1, asse1, 0.05, 0.3, 0.04, ampiezza * 0.8, seme + 1)
    d2 = d2 - pieghe(p, t2, asse2, 0.05, 0.4, 0.03, ampiezza, seme + 2) - pieghe(p, t2, asse2, 0.95, 0.35, 0.026, ampiezza * 0.8, seme + 3)
    return F.unisci(d1, d2, k), np.where(d1 < d2, t1, 1 + t2)


def mano(p, centro, asse, palmo, polso, su_pollice):
    """Pugno chiuso attorno a un'impugnatura. `palmo` = direzione dal manico al palmo."""
    y = asse / np.linalg.norm(asse)
    x = palmo - (palmo @ y) * y
    x /= np.linalg.norm(x)
    z = np.cross(x, y)
    assi = np.stack([x, y, z])
    q = lambda gradi, r, h: centro + x * r * np.cos(np.radians(gradi)) + z * r * np.sin(np.radians(gradi)) + y * h
    d = F.scatola(p, centro + x * 0.041 + y * -0.002, (0.0145, 0.041, 0.034), 0.013, assi)
    for i, h in enumerate((0.030, 0.0105, -0.009, -0.0275)):
        r = 0.0098 if i < 3 else 0.0085
        giro = [(su_pollice * g, rr) for g, rr in ((28, 0.047), (82, 0.036), (150, 0.030), (222, 0.0275))]
        for (g0, r0), (g1, r1) in zip(giro, giro[1:]):
            d = F.unisci(d, F.capsula(p, q(g0, r0, h), q(g1, r1, h - 0.001), r, r * 0.94)[0], 0.0035)
    base = q(-su_pollice * 35, 0.044, 0.02)
    mezzo = q(-su_pollice * 95, 0.037, 0.043)
    d = F.unisci(d, F.capsula(p, base, mezzo, 0.0135, 0.0112)[0], 0.008)
    d = F.unisci(d, F.capsula(p, mezzo, q(-su_pollice * 165, 0.024, 0.056), 0.0112, 0.0092)[0], 0.004)
    d = F.unisci(d, F.capsula(p, centro + x * 0.043 - y * 0.02, polso, 0.026, 0.0295)[0], 0.02)
    return d


def corpo(p, sottile=True):
    """Distanza e parte (indice) per il corpo senza testa."""
    pz = p.copy()
    # --- tuta: tronco, gambe e braccia
    tronco = F.unisci(F.ellissoide_vero(p, BACINO, (0.168, 0.115, 0.135)), F.ellissoide_vero(p, (0, -0.33, -2.565), (0.148, 0.17, 0.115)), 0.07)
    tronco = F.unisci(tronco, F.ellissoide_vero(p, PETTO, (0.172, 0.175, 0.118)), 0.07)
    tronco = F.unisci(tronco, F.capsula(p, SPALLA_D, SPALLA_S, 0.062)[0], 0.05)
    tronco = F.unisci(tronco, F.capsula(p, (0, -0.05, -2.545), (0, 0.02, -2.555), 0.075, 0.062)[0], 0.03)
    tronco -= 0.004 * F.rumore(p, (0.05, 0.028, 0.05)) + pieghe(p, (p[:, 1] + 0.42) / 0.3, (0, 1, 0.25), 0, 0.35, 0.035, 0.007, 5)
    bd, tbd = arto(p, SPALLA_D, GOMITO_D, POLSO_D, (0.061, 0.049, 0.037), 11)
    bs, tbs = arto(p, SPALLA_S, GOMITO_S, POLSO_S, (0.061, 0.049, 0.037), 23)
    gd, tgd = arto(p, ANCA_D, GINOCCHIO_D, CAVIGLIA_D, (0.09, 0.066, 0.059), 37, 0.007, 0.045)
    gs, tgs = arto(p, ANCA_S, GINOCCHIO_S, CAVIGLIA_S, (0.09, 0.066, 0.059), 53, 0.007, 0.045)
    # tasche sulle cosce
    for lato, an, gi in ((1, ANCA_D, GINOCCHIO_D), (-1, ANCA_S, GINOCCHIO_S)):
        m = np.array(an) * 0.42 + np.array(gi) * 0.58
        assi = F.ruota((1, 0, 0), -18) @ np.eye(3)
        t = F.scatola(p, m + np.array([lato * 0.022, 0.071, 0]), (0.05, 0.007, 0.075), 0.006, assi)
        if lato > 0:
            gd = F.unisci(gd, t, 0.006)
        else:
            gs = F.unisci(gs, t, 0.006)
    # braccia e gambe si raccordano al tronco, ma tra loro si toccano soltanto
    tuta = np.minimum(F.unisci(F.unisci(tronco, bd, 0.035), bs, 0.035), F.unisci(F.unisci(tronco, gd, 0.045), gs, 0.045))

    # --- giubbotto di sopravvivenza: un guscio sopra il petto, aperto sulle braccia
    dentro = F.unisci(F.ellissoide_vero(p, (0, -0.33, -2.565), (0.15, 0.17, 0.118)), F.ellissoide_vero(p, PETTO, (0.172, 0.175, 0.12)), 0.07)
    dentro = F.unisci(dentro, F.capsula(p, (0.12, -0.04, -2.55), (-0.12, -0.04, -2.55), 0.062)[0], 0.05)
    giub = dentro - 0.017 - 0.0025 * F.rumore(p + 3, 0.04)
    giub = np.maximum(giub, -(p[:, 1] + 0.41 + 0.02 * np.cos(p[:, 0] * 20)))
    for lato in (1, -1):
        giub = F.togli(giub, F.capsula(p, (lato * 0.225, -0.09, -2.55), (lato * 0.36, -0.2, -2.55), 0.082)[0], 0.012)
    giub = F.togli(giub, F.capsula(p, (0, 0.05, -2.60), (0, -0.075, -2.75), 0.052, 0.045)[0], 0.012)
    tasche = np.full(len(p), 1.0)
    for x, y, a, b, sp in ((0.085, -0.30, 0.044, 0.05, 0.019), (-0.085, -0.30, 0.044, 0.05, 0.019), (0.092, -0.165, 0.034, 0.045, 0.014), (-0.09, -0.17, 0.036, 0.034, 0.02)):
        # ogni tasca poggia sulla curva del petto
        z = -2.565 - 0.118 * np.sqrt(max(0.05, 1 - (x / 0.19) ** 2)) - 0.012
        assi = F.ruota((0, 1, 0), np.degrees(np.arcsin(x / 0.24)) * 0.8)
        t = F.scatola(p, (x, y, z), (a, b, sp), 0.008, assi)
        patta = F.scatola(p, (x, y + b * 0.62, z - sp * 0.55), (a * 1.04, b * 0.42, sp * 0.62), 0.004, assi)
        tasche = np.minimum(tasche, F.unisci(t, patta, 0.002))
    lampo = F.scatola(p, (0, -0.25, -2.698), (0.007, 0.16, 0.012), 0.003)
    giub = F.unisci(F.unisci(giub, tasche, 0.004), lampo, 0.003)

    # --- cinghie: due spallacci che scendono al centro, più la cintura
    spall = np.full(len(p), 1.0)
    for lato in (1, -1):
        giro = [(lato * 0.075, 0.0, -2.45), (lato * 0.082, 0.025, -2.55), (lato * 0.088, -0.02, -2.645), (lato * 0.075, -0.13, -2.70), (lato * 0.045, -0.26, -2.722), (lato * 0.016, -0.392, -2.72)]
        for a, b in zip(giro, giro[1:]):
            m = (np.array(a) + b) / 2
            v = np.subtract(b, a)
            l = np.linalg.norm(v)
            v = v / l
            x = np.array([1.0, 0, 0]) - v * v[0]
            x /= np.linalg.norm(x)
            spall = np.minimum(spall, F.scatola(p, m, (0.021, l / 2 + 0.012, 0.0035), 0.003, np.stack([x, v, np.cross(x, v)])))
    vita = np.maximum(np.abs(F.ellissoide_vero(p, (0, -0.43, -2.575), (0.176, 0.14, 0.148)) - 0.012) - 0.0035, np.abs((p[:, 1] + 0.405) - 0.35 * (p[:, 2] + 2.72)) - 0.021)
    fibbia, _ = F.capsula(p, (0, -0.4, -2.722), (0, -0.4, -2.742), 0.03)
    fibbia = np.maximum(fibbia, np.abs(p[:, 2] + 2.738) - 0.009)
    cinghie = np.minimum(np.minimum(spall, vita), fibbia)

    # --- guanti e stivali
    gu = mano(p, IMPUGNATURA, ASSE_CLOCHE, np.array([0.72, 0, 0.69]), np.array(POLSO_D), -1)
    gu = np.minimum(gu, mano(p, LEVA, ASSE_LEVA, np.array([-0.45, 0.89, 0.41]), np.array(POLSO_S), -1))
    for g, po in ((GOMITO_D, POLSO_D), (GOMITO_S, POLSO_S)):
        inizio = np.array(po) + (np.array(g) - po) * 0.28
        gu = F.unisci(gu, F.capsula(p, inizio, po, 0.0475, 0.0365)[0], 0.01)
    st = np.full(len(p), 1.0)
    for ca, gi in ((CAVIGLIA_D, GINOCCHIO_D), (CAVIGLIA_S, GINOCCHIO_S)):
        ca = np.array(ca)
        punta = ca + (0, 0.022, -0.155)
        tacco = ca + (0, -0.052, 0.035)
        s = F.unisci(F.capsula(p, tacco, ca + (0, -0.022, -0.07), 0.041, 0.045)[0], F.capsula(p, ca + (0, -0.022, -0.07), punta, 0.045, 0.038)[0], 0.03)
        s = F.unisci(s, F.capsula(p, ca, ca + (np.array(gi) - ca) * 0.1, 0.05, 0.05)[0], 0.03)
        st = np.minimum(st, s)

    d = np.stack([tuta, giub, gu, st, cinghie], 1)
    i = np.argmin(d, 1)
    return d[np.arange(len(p)), i], np.array([TUTA, GIUBBOTTO, GUANTI, STIVALI, CINGHIE])[i]


def testa(p, *_):
    """Testa con casco da volo: calotta, cuffie, visiera abbassata, microfono e sottogola."""
    q = p - TESTA
    guscio = F.unisci(F.ellissoide_vero(q, (0, 0.022, 0.012), (0.122, 0.125, 0.142)), F.ellissoide_vero(q, (0, -0.03, 0.05), (0.108, 0.10, 0.098)), 0.04)
    for lato in (1, -1):
        guscio = F.unisci(guscio, F.ellissoide_vero(q, (lato * 0.096, -0.04, 0.0), (0.038, 0.062, 0.052)), 0.022)
    # apertura del viso e del collo
    viso = F.scatola(q, (0, -0.10, -0.115), (0.077, 0.108, 0.088), 0.045)
    pieno = guscio
    guscio = F.togli(guscio, viso, 0.012)
    guscio = np.maximum(guscio, -(q[:, 1] + 0.118 - 0.30 * q[:, 2]))
    bordo = np.maximum(np.abs(F.unisci(viso, -pieno, 0)) - 0.0, 0)
    bordo = np.sqrt(viso ** 2 + (pieno + 0.003) ** 2) - 0.0065
    bordo = np.maximum(bordo, -(q[:, 1] + 0.118 - 0.30 * q[:, 2]))
    # cresta del binario della visiera e attacco per il visore notturno
    dorso = np.maximum(np.abs(q[:, 0]) - 0.016, np.maximum(pieno - 0.008, -q[:, 1] - 0.02))
    dorso = np.maximum(dorso, q[:, 2] - 0.06)
    attacco = F.scatola(q, (0, 0.082, -0.128), (0.024, 0.02, 0.013), 0.005)
    casco = F.unisci(guscio, F.unisci(dorso, attacco, 0.004), 0.006)
    # visiera scura abbassata fino al naso
    vis = np.maximum(np.abs(F.ellissoide_vero(q, (0, 0.012, 0.004), (0.121, 0.122, 0.147)) - 0.004) - 0.0022, 0.0 * q[:, 0] - 1)
    taglio = -(q[:, 1] + 0.036 - 0.55 * np.maximum(np.abs(q[:, 0]) - 0.02, 0) * 0.55)
    vis = np.maximum(vis, taglio)
    vis = np.maximum(vis, q[:, 1] - 0.072)
    vis = np.maximum(vis, q[:, 2] + 0.012)
    # viso: guance, mento, naso, labbra
    pelle = F.unisci(F.ellissoide_vero(q, (0, -0.008, -0.012), (0.074, 0.105, 0.092)), F.ellissoide_vero(q, (0, -0.083, -0.052), (0.047, 0.036, 0.043)), 0.035)
    pelle = F.unisci(pelle, F.capsula(q, (0, 0.012, -0.10), (0, -0.032, -0.116), 0.009, 0.0125)[0], 0.014)
    for lato in (1, -1):
        pelle = F.unisci(pelle, F.ellissoide_vero(q, (lato * 0.012, -0.037, -0.103), (0.009, 0.008, 0.011)), 0.006)
        pelle = F.unisci(pelle, F.ellissoide_vero(q, (lato * 0.043, -0.034, -0.068), (0.026, 0.024, 0.022)), 0.02)
    pelle = F.unisci(pelle, F.ellissoide_vero(q, (0, -0.0605, -0.0935), (0.0235, 0.0055, 0.0085)), 0.005)
    pelle = F.unisci(pelle, F.ellissoide_vero(q, (0, -0.0705, -0.0915), (0.020, 0.0062, 0.0085)), 0.005)
    pelle = F.togli(pelle, F.capsula(q, (-0.021, -0.0655, -0.099), (0.021, -0.0655, -0.099), 0.0016)[0], 0.003)
    pelle = F.unisci(pelle, F.ellissoide_vero(q, (0, -0.099, -0.083), (0.022, 0.017, 0.016)), 0.014)
    collo = F.capsula(p, (0, -0.035, -2.55), (0, 0.075, -2.562), 0.061, 0.058)[0]
    pelle = F.unisci(pelle, collo, 0.02)
    # sottogola, braccetto e microfono
    sotto = np.full(len(p), 1.0)
    giro = [(-0.092, -0.07, -0.02), (-0.07, -0.108, -0.045), (-0.035, -0.128, -0.062), (0, -0.133, -0.068), (0.035, -0.128, -0.062), (0.07, -0.108, -0.045), (0.092, -0.07, -0.02)]
    for a, b in zip(giro, giro[1:]):
        sotto = np.minimum(sotto, F.capsula(q, a, b, 0.0062)[0])
    mic = [(-0.108, -0.055, -0.03), (-0.1, -0.07, -0.085), (-0.055, -0.072, -0.125), (-0.018, -0.068, -0.127)]
    m = np.full(len(p), 1.0)
    for a, b in zip(mic, mic[1:]):
        m = np.minimum(m, F.capsula(q, a, b, 0.0036)[0])
    m = np.minimum(m, F.ellissoide_vero(q, (-0.004, -0.067, -0.126), (0.019, 0.0105, 0.0088)))
    gomma = np.minimum(np.minimum(sotto, m), bordo)

    d = np.stack([casco, vis, pelle, gomma], 1)
    i = np.argmin(d, 1)
    return d[np.arange(len(p)), i], np.array([CASCO, VISIERA, PELLE, GOMMA])[i]


def pesi(p):
    """Quanto ogni punto segue: braccio destro (cloche), braccio sinistro (collettivo), gamba destra, gamba sinistra."""
    def catena(a, b, c, largo):
        d1, t1 = F.capsula(p, a, b, 0.05)
        d2, t2 = F.capsula(p, b, c, 0.045)
        l1, l2 = np.linalg.norm(np.subtract(b, a)), np.linalg.norm(np.subtract(c, b))
        s = np.where(d1 < d2, t1 * l1, l1 + t2 * l2) / (l1 + l2)
        return F.gradino(s, 0.12, 0.95) * (1 - F.gradino(np.minimum(d1, d2), largo, largo + 0.06))
    mani = lambda c: 1 - F.gradino(F.lung(p - c), 0.08, 0.13)
    d = np.maximum(catena(SPALLA_D, GOMITO_D, POLSO_D, 0.03), mani(IMPUGNATURA))
    s = np.maximum(catena(SPALLA_S, GOMITO_S, POLSO_S, 0.03), mani(LEVA))
    gd = catena(ANCA_D, GINOCCHIO_D, CAVIGLIA_D, 0.05)
    gs = catena(ANCA_S, GINOCCHIO_S, CAVIGLIA_S, 0.05)
    piede = lambda c: 1 - F.gradino(F.lung(p - np.add(c, (0, -0.02, -0.06))), 0.13, 0.2)
    gd = np.maximum(gd ** 2, piede(CAVIGLIA_D))
    gs = np.maximum(gs ** 2, piede(CAVIGLIA_S))
    centro = 1 - F.gradino(np.abs(p[:, 0]), 0.0, 0.05)
    lato = p[:, 0] > 0
    return np.stack([d * (p[:, 0] > -0.05), s * (p[:, 0] < 0.05), np.where(lato, gd, 0) * (1 - 0.5 * centro), np.where(lato, 0, gs) * (1 - 0.5 * centro)], 1)


def superficie(f, lo, hi, passo):
    """Superficie della forma in triangoli. I punti lontani si calcolano solo su una griglia grossa."""
    from scipy.ndimage import zoom
    from skimage.measure import marching_cubes
    k = 4
    n = [int(np.ceil((b - a) / (passo * k))) + 1 for a, b in zip(lo, hi)]
    larga = np.stack(np.meshgrid(*[a + np.arange(m) * passo * k for a, m in zip(lo, n)], indexing="ij"), -1).reshape(-1, 3)
    d = F.a_blocchi(lambda q: f(q)[0], larga).reshape(n)
    fine = [(m - 1) * k + 1 for m in n]
    D = zoom(d, [a / b for a, b in zip(fine, n)], order=1, grid_mode=False, mode="nearest").astype(np.float32)
    vicino = np.argwhere(np.abs(D) < passo * k * 1.1)
    D[tuple(vicino.T)] = F.a_blocchi(lambda q: f(q)[0], np.array(lo) + vicino * passo)
    v, t, _, _ = marching_cubes(D, 0.0, spacing=(passo,) * 3)
    # il volume dice da che parte guardano i triangoli: negativo = forma rivoltata come un guanto
    volume = np.einsum("ij,ij->i", v[t[:, 0]], np.cross(v[t[:, 1]], v[t[:, 2]])).sum()
    return v + np.array(lo), t if volume > 0 else t[:, ::-1]


def _oggetto(nome, v, t, quanti):
    """Mesh di Blender alleggerita fino a `quanti` triangoli."""
    import bpy
    me = bpy.data.meshes.new(nome)
    me.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), [], t.tolist())
    o = bpy.data.objects.new(nome, me)
    bpy.context.scene.collection.objects.link(o)
    m = o.modifiers.new("leggero", "DECIMATE")
    m.ratio = quanti / len(t)
    m.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get()
    o.data = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear()
    o.data.shade_smooth()
    return o


def _leggi(o):
    """Triangoli con posizione, normale e UV per angolo, negli assi del gioco."""
    me = o.data
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    giri = np.empty(n * 3, np.int32)
    me.loop_triangles.foreach_get("loops", giri)
    vert = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", vert)
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    no = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get("vector", no)
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers[0].data.foreach_get("uv", uv)
    g = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    return g(co.reshape(-1, 3))[vert[giri]], g(no.reshape(-1, 3))[giri], uv.reshape(-1, 2)[giri]


def cuoci(pezzi, lato):
    """Colore, normali e occlusione/ruvidità/metallo: pieghe e cuciture della forma fine sulla mesh leggera."""
    from scipy.ndimage import distance_transform_edt
    colore = np.zeros((lato, lato, 3), np.float32)
    nor = np.full((lato, lato, 3), (0.5, 0.5, 1.0), np.float32)
    orm = np.zeros((lato, lato, 3), np.float32)
    pieno = np.zeros((lato, lato), bool)
    for f, (P3, N3, U3) in pezzi:
        # ogni texel: triangolo e coordinate al suo interno
        righe, colonne, tri, bar = [], [], [], []
        A = U3.reshape(-1, 3, 2).copy()
        A[..., 1] = 1 - A[..., 1]
        A *= lato
        for i, (a, b, c) in enumerate(A):
            det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if abs(det) < 1e-9:
                continue
            lo, hi = np.floor(A[i].min(0) - 0.5).astype(int), np.ceil(A[i].max(0) + 0.5).astype(int)
            x, y = np.meshgrid(np.arange(max(lo[0], 0), min(hi[0], lato)), np.arange(max(lo[1], 0), min(hi[1], lato)))
            x, y = x.ravel(), y.ravel()
            px, py = x + 0.5 - a[0], y + 0.5 - a[1]
            v = (px * (c[1] - a[1]) - (c[0] - a[0]) * py) / det
            w = ((b[0] - a[0]) * py - px * (b[1] - a[1])) / det
            ok = (v > -0.02) & (w > -0.02) & (v + w < 1.02)
            righe.append(y[ok]); colonne.append(x[ok]); tri.append(np.full(ok.sum(), i)); bar.append(np.stack([1 - v - w, v, w], 1)[ok])
        r, k, tri, bar = np.concatenate(righe), np.concatenate(colonne), np.concatenate(tri), np.concatenate(bar)
        PT, NT, UT = P3.reshape(-1, 3, 3), N3.reshape(-1, 3, 3), U3.reshape(-1, 3, 2)
        p = np.einsum("ij,ijk->ik", bar, PT[tri])
        n0 = np.einsum("ij,ijk->ik", bar, NT[tri])
        n0 /= np.maximum(F.lung(n0), 1e-9)[:, None]
        solo = lambda q: F.a_blocchi(lambda z: f(z)[0], q)
        g = F.normale(solo, p)
        for _ in range(2):
            p = p - g * np.clip(solo(p), -0.01, 0.01)[:, None]
        g = F.normale(solo, p, 0.0009)
        parte = F.a_blocchi(lambda z: f(z)[1], p - g * 0.0002)
        # base tangente del triangolo, raddrizzata sulla normale interpolata
        e1, e2 = PT[:, 1] - PT[:, 0], PT[:, 2] - PT[:, 0]
        d1, d2 = UT[:, 1] - UT[:, 0], UT[:, 2] - UT[:, 0]
        det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
        det = np.where(np.abs(det) < 1e-12, 1e-12, det)
        T = ((e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det[:, None])[tri]
        B = ((e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det[:, None])[tri]
        T -= n0 * np.einsum("ij,ij->i", T, n0)[:, None]
        T /= np.maximum(F.lung(T), 1e-9)[:, None]
        B -= n0 * np.einsum("ij,ij->i", B, n0)[:, None] + T * np.einsum("ij,ij->i", B, T)[:, None]
        B /= np.maximum(F.lung(B), 1e-9)[:, None]
        # occlusione: quanto spazio libero c'è davanti alla superficie
        occ = np.zeros(len(p))
        for h, peso in ((0.008, 0.3), (0.02, 0.3), (0.045, 0.25), (0.09, 0.15)):
            occ += peso * np.clip(solo(p + g * h) / h, 0, 1)
        occ = 0.25 + 0.75 * occ
        a = ASPETTO[parte].copy()
        stoffa = np.isin(parte, (TUTA, GIUBBOTTO, GUANTI, CINGHIE))
        # trama: più chiara sulle creste, più scura nelle pieghe, con macchie leggere
        macchie = 1 + 0.07 * F.rumore(p, 0.03) + 0.05 * F.rumore(p + 9, 0.008)
        a[:, :3] *= (macchie * (0.72 + 0.30 * occ) * np.where(stoffa, 1.0, 1.0))[:, None]
        viso = parte == PELLE
        if viso.any():
            q = p[viso] - TESTA
            labbra = np.exp(-((q[:, 0] / 0.02) ** 2 + ((q[:, 1] + 0.066) / 0.0085) ** 2)) * (q[:, 2] < -0.085)
            barba = F.gradino(-q[:, 1], 0.045, 0.075) * (q[:, 1] > -0.13)
            col = a[viso, :3]
            col = col * (1 - 0.14 * barba[:, None] * np.array([1.0, 0.85, 0.7]))
            col = col * (1 - labbra[:, None]) + labbra[:, None] * np.array([0.56, 0.33, 0.29])
            a[viso, :3] = col
        rv = np.clip(a[:, 3] + 0.05 * F.rumore(p + 4, 0.012) * (parte != VISIERA), 0.04, 1)
        colore[r, k] = np.clip(a[:, :3], 0, 1)
        nt = np.stack([np.einsum("ij,ij->i", g, T), np.einsum("ij,ij->i", g, B), np.maximum(np.einsum("ij,ij->i", g, n0), 0.15)], 1)
        nor[r, k] = np.nan_to_num(nt / np.maximum(F.lung(nt), 1e-9)[:, None]) * 0.5 + 0.5
        orm[r, k] = np.stack([occ, rv, np.zeros(len(p))], 1)
        pieno[r, k] = True
    # i bordi delle isole si allargano, così le mipmap non prendono il nero
    _, (ri, ki) = distance_transform_edt(~pieno, return_indices=True)
    return [(np.clip(x[ri, ki], 0, 1) * 255 + 0.5).astype(np.uint8) for x in (colore, nor, orm)]


def costruisci(cartella, triangoli=(5200, 2600), lato=1024):
    """Scrive pilota.npz e le tre texture. Se lo script non è cambiato riusa quelli già fatti."""
    import hashlib
    import bpy
    from PIL import Image
    cartella = Path(cartella)
    qui = Path(__file__).resolve().parent
    firma = hashlib.sha1((qui / "pilota.py").read_bytes() + (qui / "forme.py").read_bytes() + repr((triangoli, lato)).encode()).hexdigest()
    esito = cartella / "pilota.npz"
    if esito.exists() and str(np.load(esito)["firma"]) == firma:
        return
    c0 = _oggetto("corpo", *superficie(corpo, (-0.44, -0.80, -3.56), (0.38, 0.06, -2.37), 0.005), triangoli[0])
    t0 = _oggetto("testa", *superficie(testa, (-0.16, -0.06, -2.79), (0.16, 0.30, -2.37), 0.003), triangoli[1])
    bpy.ops.object.select_all(action="DESELECT")
    for o in (c0, t0):
        o.data.uv_layers.new(name="UVMap")
        o.select_set(True)
    bpy.context.view_layer.objects.active = c0
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=np.radians(62), island_margin=0.004)
    # la testa si guarda da vicino: più texel del corpo
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.empty(len(t0.data.loops) * 2, np.float32)
    t0.data.uv_layers[0].data.foreach_get("uv", uv)
    t0.data.uv_layers[0].data.foreach_set("uv", uv * 1.7)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    pezzi = [_leggi(c0), _leggi(t0)]
    for nome, im in zip(("colore", "normali", "orm"), cuoci([(corpo, pezzi[0]), (testa, pezzi[1])], lato)):
        Image.fromarray(im).save(cartella / f"pilota-{nome}.png")
    np.savez(esito, firma=firma, corpo=np.concatenate(pezzi[0], 1), testa=np.concatenate(pezzi[1], 1), pesi=pesi(pezzi[0][0].astype(float)))


if __name__ == "__main__":
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    costruisci(sys.argv[1])
