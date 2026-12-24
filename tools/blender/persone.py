"""Chi lavora col verricello: la persona da soccorrere (in piedi che saluta, poi appesa all'imbracatura) e l'addetto seduto al portellone.
Usa gli attrezzi del pilota: forme continue, pieghe della stoffa cotte nelle texture. Nessun modello esterno.
Coordinate di lavoro: quelle del pilota (bacino a (0, -0.475, -2.575), sguardo verso -Z); nel file finale l'origine cambia per ogni figura.
Uso: python tools/blender/persone.py cartella   (BOZZA=1: griglia larga, senza texture)"""
import os
import sys
import time
from pathlib import Path

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import forme as F
import pilota as P

BOZZA = os.environ.get("BOZZA") == "1"
LATO = 1536
t0 = time.time()


def detto(*a):
    print(f"[{time.time() - t0:5.1f} s]", *a, flush=True)


# parti in più rispetto a quelle del pilota
N = len(P.ASPETTO)
GIACCA, FODERA, CALZONI, SCARPONI, BERRETTO, RISVOLTO, OCCHIO, IRIDE, CAPELLI, FASCIA, FERRO, MAGLIA, SUOLA, SCATOLA, SALVAGENTE, CINGHIA, RIFLETTE = range(N, N + 17)
P.ASPETTO = np.vstack([P.ASPETTO, [
    [0.10, 0.35, 0.64, 0.62], [0.13, 0.14, 0.15, 0.85], [0.42, 0.36, 0.28, 0.86], [0.30, 0.205, 0.135, 0.74],
    [0.74, 0.22, 0.09, 0.93], [0.80, 0.26, 0.11, 0.93], [0.83, 0.81, 0.77, 0.22], [0.17, 0.115, 0.075, 0.12], [0.16, 0.115, 0.08, 0.7],
    [0.88, 0.27, 0.09, 0.66], [0.55, 0.56, 0.57, 0.32], [0.72, 0.70, 0.64, 0.9], [0.06, 0.06, 0.062, 0.8], [0.85, 0.62, 0.05, 0.5],
    [0.95, 0.30, 0.04, 0.42], [0.07, 0.075, 0.09, 0.8], [0.86, 0.87, 0.85, 0.3]]])
v = lambda *a: np.array(a, float)
lato2 = lambda q: q * (-1, 1, 1)


def mano_aperta(p, polso, dita, dorso, pollice):
    """Mano distesa: `dita` = dove puntano, `dorso` = dove guarda il dorso, `pollice` = 1 o -1, da che parte sta."""
    y = dita / np.linalg.norm(dita)
    z = dorso - (dorso @ y) * y
    z /= np.linalg.norm(z)
    x = np.cross(y, z) * pollice
    assi = np.stack([x, y, z])
    c = polso + y * 0.052
    d = F.scatola(p, c, (0.037, 0.045, 0.012), 0.012, assi)
    d = F.unisci(d, F.capsula(p, polso - y * 0.02, polso + y * 0.02, 0.028, 0.027)[0], 0.02)
    for i, (a, l) in enumerate(((0.027, 0.074), (0.0095, 0.083), (-0.0085, 0.078), (-0.026, 0.06))):
        r = polso + y * 0.092 + x * a
        nocca = r + (y + x * a * 2.4 - z * 0.12) * l * 0.5
        d = F.unisci(d, F.capsula(p, r, nocca, 0.0092, 0.0085)[0], 0.006)
        d = F.unisci(d, F.capsula(p, nocca, nocca + (y + x * a * 2.4 - z * 0.42) * l * 0.5, 0.0085, 0.0072)[0], 0.002)
    r = polso + y * 0.028 + x * 0.03
    m = r + (y * 0.55 + x * 0.8 - z * 0.25) * 0.042
    d = F.unisci(d, F.capsula(p, r, m, 0.014, 0.0108)[0], 0.012)
    return F.unisci(d, F.capsula(p, m, m + (y * 0.9 + x * 0.35 - z * 0.2) * 0.036, 0.0106, 0.0086)[0], 0.003)


def striscia(p, punti, largo, spesso, fuori):
    """Nastro lungo i punti; `fuori(m)` = da che parte guarda la faccia larga."""
    d = np.full(len(p), 9.0)
    for a, b in zip(punti, punti[1:]):
        a, b = np.asarray(a, float), np.asarray(b, float)
        m, t = (a + b) / 2, b - a
        l = np.linalg.norm(t)
        t /= l
        n = fuori(m)
        n = n - (n @ t) * t
        n /= np.linalg.norm(n)
        d = np.minimum(d, F.scatola(p, m, (largo, l / 2 + spesso, spesso), spesso * 0.8, np.stack([np.cross(t, n), t, n])))
    return d


def busto(p, seme):
    d = F.unisci(F.ellissoide_vero(p, P.BACINO, (0.165, 0.115, 0.125)), F.ellissoide_vero(p, (0, -0.33, -2.565), (0.145, 0.17, 0.11)), 0.07)
    d = F.unisci(d, F.ellissoide_vero(p, P.PETTO, (0.170, 0.175, 0.115)), 0.07)
    d = F.unisci(d, F.capsula(p, P.SPALLA_D, P.SPALLA_S, 0.062)[0], 0.05)
    return F.unisci(d, F.capsula(p, (0, -0.05, -2.545), (0, 0.02, -2.555), 0.075, 0.062)[0], 0.03)


def piede(p, caviglia, stinco, punta, alto, grosso=1.0):
    """Scarpone: gambale, collo del piede, punta arrotondata e suola spessa."""
    t = punta / np.linalg.norm(punta)
    s = -(stinco - (stinco @ t) * t)
    s /= np.linalg.norm(s)
    x = np.cross(s, t)
    assi = np.stack([x, s, t])
    d = F.capsula(p, caviglia, caviglia + stinco * alto, 0.053 * grosso, 0.056 * grosso)[0]
    tacco, mezzo, avanti = caviglia + s * 0.048 - t * 0.035, caviglia + s * 0.03 + t * 0.075, caviglia + s * 0.05 + t * 0.155
    d = F.unisci(d, F.unisci(F.capsula(p, tacco, mezzo, 0.041, 0.043)[0], F.capsula(p, mezzo, avanti, 0.044, 0.039)[0], 0.03), 0.035)
    suola = F.scatola(p, caviglia + s * 0.086 + t * 0.062, (0.044, 0.011, 0.137), 0.010, assi)
    d = F.unisci(d, F.scatola(p, caviglia + s * 0.066 + t * 0.062, (0.038, 0.018, 0.128), 0.014, assi), 0.012)
    return d, suola


def figura(posa):
    """Funzione distanza e parte di un corpo vestito, senza testa."""
    def f(p):
        voci = []
        tronco = busto(p, 5)
        bd, tb = P.arto(p, posa["spalla"][0], posa["gomito"][0], posa["polso"][0], (0.063, 0.052, 0.040), 11, 0.007)
        bs, tc = P.arto(p, posa["spalla"][1], posa["gomito"][1], posa["polso"][1], (0.063, 0.052, 0.040), 23, 0.007)
        gd, _ = P.arto(p, posa["anca"][0], posa["ginocchio"][0], posa["caviglia"][0], (0.088, 0.064, 0.058), 37, 0.007, 0.045)
        gs, _ = P.arto(p, posa["anca"][1], posa["ginocchio"][1], posa["caviglia"][1], (0.088, 0.064, 0.058), 53, 0.007, 0.045)
        gambe = np.minimum(F.unisci(tronco + 0.004, gd, 0.045), F.unisci(tronco + 0.004, gs, 0.045))
        if posa["chi"] == "addetto":
            tuta = tronco - 0.004 * F.rumore(p, (0.05, 0.028, 0.05))
            tuta = np.minimum(F.unisci(F.unisci(tuta, bd, 0.035), bs, 0.035), gambe)
            voci.append((tuta, P.TUTA))
            dentro = F.unisci(F.ellissoide_vero(p, (0, -0.33, -2.565), (0.15, 0.17, 0.118)), F.ellissoide_vero(p, P.PETTO, (0.172, 0.175, 0.12)), 0.07)
            dentro = F.unisci(dentro, F.capsula(p, (0.12, -0.04, -2.55), (-0.12, -0.04, -2.55), 0.062)[0], 0.05)
            giub = dentro - 0.019 - 0.0025 * F.rumore(p + 3, 0.04)
            giub = np.maximum(giub, -(p[:, 1] + 0.41 + 0.02 * np.cos(p[:, 0] * 20)))
            for l in (1, -1):
                giub = F.togli(giub, F.capsula(p, (l * 0.225, -0.09, -2.55), (l * 0.36, -0.2, -2.55), 0.082)[0], 0.012)
            giub = F.togli(giub, F.capsula(p, (0, 0.05, -2.60), (0, -0.075, -2.75), 0.052, 0.045)[0], 0.012)
            for x, y, a, b, sp in ((0.085, -0.30, 0.044, 0.05, 0.021), (-0.085, -0.30, 0.044, 0.05, 0.021), (0.092, -0.165, 0.034, 0.045, 0.016), (-0.09, -0.17, 0.036, 0.034, 0.02)):
                z = -2.565 - 0.118 * np.sqrt(max(0.05, 1 - (x / 0.19) ** 2)) - 0.012
                assi = F.ruota((0, 1, 0), np.degrees(np.arcsin(x / 0.24)) * 0.8)
                giub = F.unisci(giub, F.unisci(F.scatola(p, (x, y, z), (a, b, sp), 0.008, assi), F.scatola(p, (x, y + b * 0.62, z - sp * 0.55), (a * 1.04, b * 0.42, sp * 0.62), 0.004, assi), 0.002), 0.004)
            voci.append((giub, P.GIUBBOTTO))
            # cintura di sicurezza legata alla cabina: un nastro dalla vita verso l'alto e indietro
            vita = np.maximum(np.abs(F.ellissoide_vero(p, (0, -0.42, -2.575), (0.172, 0.14, 0.142)) - 0.014) - 0.005, np.abs(p[:, 1] + 0.415) - 0.024)
            voci.append((np.minimum(vita, striscia(p, [(0.05, -0.41, -2.435), (0.09, -0.30, -2.36), (0.12, -0.12, -2.24), (0.13, 0.05, -2.10)], 0.021, 0.004, lambda m: v(0, 0.5, 1))), FASCIA))
        else:
            voci.append((gambe - 0.002 * F.rumore(p + 5, 0.03), CALZONI))
            # giacca a vento imbottita: più larga del corpo, chiusa in fondo e ai polsi, col colletto alto
            g = F.unisci(F.ellissoide_vero(p, (0, -0.36, -2.565), (0.158, 0.2, 0.128)), tronco - 0.012, 0.06)
            g = F.unisci(g, F.ellissoide_vero(p, (0, -0.47, -2.572), (0.186, 0.19, 0.148)), 0.05)
            righe = np.abs(np.sin((p[:, 1] + 0.03 * F.rumore(p, 0.12)) * np.pi / 0.075)) ** 0.55
            g = g - 0.010 * righe - 0.004 * F.rumore(p + 7, (0.045, 0.03, 0.045))
            g = np.maximum(g, -(p[:, 1] + 0.565))
            orlo = np.maximum(np.abs(F.ellissoide_vero(p, (0, -0.47, -2.572), (0.186, 0.19, 0.148)) - 0.004) - 0.011, np.abs(p[:, 1] + 0.572) - 0.022)
            b1, b2 = [b - 0.008 - 0.007 * np.abs(np.sin(t * np.pi * 3.5)) ** 0.55 for b, t in ((bd, tb), (bs, tc))]
            for b, k in ((b1, 0), (b2, 1)):
                # la manica finisce al polso
                asse = np.subtract(posa["polso"][k], posa["gomito"][k])
                asse = asse / np.linalg.norm(asse)
                g = F.unisci(g, np.maximum(b, (p - posa["polso"][k]) @ asse + 0.008), 0.03)
            collo = np.maximum(np.abs(F.capsula(p, (0, -0.06, -2.548), (0, 0.055, -2.562), 0.092, 0.086)[0]) - 0.012, p[:, 1] - 0.034 + 0.35 * (p[:, 2] + 2.56))
            giacca = F.unisci(np.minimum(g, orlo), np.maximum(collo, -(p[:, 1] + 0.06)), 0.012)
            voci.append((giacca, GIACCA))
            # la cerniera segue la giacca, appena in rilievo
            voci.append((np.maximum(np.maximum(giacca - 0.004, np.abs(p[:, 0]) - 0.006), p[:, 2] + 2.60), FODERA))
            for k in (0, 1):
                a = np.array(posa["polso"][k])
                b = a + (np.array(posa["gomito"][k]) - a) * 0.10
                voci.append((F.capsula(p, a, b, 0.036, 0.039)[0], MAGLIA))
        for k, l in ((0, 1), (1, -1)):
            m = posa["mano"][k]
            g = m(p)
            if posa["chi"] == "addetto":
                g = F.unisci(g, F.capsula(p, np.array(posa["polso"][k]) + (np.subtract(posa["gomito"][k], posa["polso"][k])) * 0.28, posa["polso"][k], 0.0475, 0.0365)[0], 0.01)
            voci.append((g, P.GUANTI if posa["chi"] == "addetto" else P.PELLE))
            ca = np.array(posa["caviglia"][k], float)
            stinco = np.subtract(posa["ginocchio"][k], ca)
            d, suola = piede(p, ca, stinco / np.linalg.norm(stinco), np.array(posa["punta"][k], float), 0.09)
            voci += [(d, P.STIVALI if posa["chi"] == "addetto" else SCARPONI), (suola, SUOLA)]
        for d, parte in posa.get("altro", lambda p: [])(p):
            voci.append((d, parte))
        d = np.stack([a for a, _ in voci], 1)
        i = np.argmin(d, 1)
        return d[np.arange(len(p)), i], np.array([b for _, b in voci])[i]
    return f


def viso(p):
    """Testa con berretto di lana: occhi, sopracciglia, naso, bocca, un po' di capelli sulle tempie."""
    q = p - P.TESTA
    pelle = F.unisci(F.ellissoide_vero(q, (0, 0.0, -0.010), (0.076, 0.110, 0.094)), F.ellissoide_vero(q, (0, -0.083, -0.050), (0.049, 0.036, 0.045)), 0.035)
    pelle = F.unisci(pelle, F.ellissoide_vero(q, (0, 0.02, 0.022), (0.078, 0.095, 0.088)), 0.03)
    pelle = F.unisci(pelle, F.capsula(q, (0, 0.012, -0.10), (0, -0.030, -0.1165), 0.0088, 0.0122)[0], 0.014)
    for l in (1, -1):
        pelle = F.unisci(pelle, F.ellissoide_vero(q, (l * 0.012, -0.035, -0.1035), (0.0088, 0.0078, 0.011)), 0.006)
        pelle = F.unisci(pelle, F.ellissoide_vero(q, (l * 0.043, -0.034, -0.070), (0.026, 0.024, 0.022)), 0.02)
        pelle = F.unisci(pelle, F.capsula(q, (l * 0.014, 0.024, -0.1005), (l * 0.05, 0.025, -0.083), 0.0075, 0.0065)[0], 0.012)
        pelle = F.togli(pelle, F.ellissoide_vero(q, (l * 0.0315, 0.004, -0.1045), (0.0185, 0.0105, 0.017)), 0.010)
    pelle = F.unisci(pelle, F.ellissoide_vero(q, (0, -0.0605, -0.0945), (0.0235, 0.0055, 0.0085)), 0.005)
    pelle = F.unisci(pelle, F.ellissoide_vero(q, (0, -0.0705, -0.0925), (0.020, 0.0062, 0.0085)), 0.005)
    pelle = F.togli(pelle, F.capsula(q, (-0.021, -0.0655, -0.100), (0.021, -0.0655, -0.100), 0.0016)[0], 0.003)
    pelle = F.unisci(pelle, F.ellissoide_vero(q, (0, -0.099, -0.083), (0.022, 0.017, 0.016)), 0.014)
    pelle = F.unisci(pelle, F.capsula(p, (0, -0.06, -2.55), (0, 0.075, -2.562), 0.060, 0.057)[0], 0.02)
    voci = [(pelle, P.PELLE)]
    for l in (1, -1):
        c = v(l * 0.0315, 0.0035, -0.0815)
        bulbo = F.lung(q - c) - 0.0135
        # palpebre: un guscio appena più grande, aperto a mandorla
        fessura = np.maximum(np.abs(q[:, 1] - c[1] + 0.001) - 0.0052 * np.sqrt(np.clip(1 - ((q[:, 0] - c[0]) / 0.0145) ** 2, 0, 1)), -1)
        palpebra = np.maximum(F.lung(q - c) - 0.0150, -fessura)
        voci[0] = (F.unisci(voci[0][0], palpebra, 0.002), P.PELLE)
        iride = np.hypot(q[:, 0] - c[0] + l * 0.001, q[:, 1] - c[1]) < 0.0052
        voci.append((np.where(iride, bulbo + 1e-4, bulbo + 1.0), IRIDE))
        voci.append((np.where(iride, bulbo + 1.0, bulbo + 1e-4), OCCHIO))
        ciglio = F.capsula(q, (l * 0.015, 0.0235, -0.1085), (l * 0.034, 0.0275, -0.0985), 0.0024, 0.0030)[0]
        ciglio = np.minimum(ciglio, F.capsula(q, (l * 0.034, 0.0275, -0.0985), (l * 0.051, 0.0215, -0.0820), 0.0030, 0.0018)[0])
        voci.append((ciglio, CAPELLI))
        voci.append((F.ellissoide_vero(q, (l * 0.0715, 0.004, -0.012), (0.0068, 0.040, 0.022)), CAPELLI))
        orecchio = F.unisci(F.ellissoide_vero(q, (l * 0.083, -0.018, 0.012), (0.009, 0.029, 0.018)), F.ellissoide_vero(q, (l * 0.081, -0.040, 0.006), (0.007, 0.010, 0.009)), 0.006)
        voci.append((F.togli(orecchio, F.ellissoide_vero(q, (l * 0.092, -0.014, 0.008), (0.006, 0.017, 0.010)), 0.004), P.PELLE))
    voci.append((np.maximum(F.ellissoide_vero(q, (0, 0.012, 0.032), (0.085, 0.10, 0.089)), np.maximum(-q[:, 2] + 0.02, -(q[:, 1] + 0.075))), CAPELLI))
    calotta = F.unisci(F.ellissoide_vero(q, (0, 0.040, 0.010), (0.090, 0.098, 0.108)), F.ellissoide_vero(q, (0, 0.125, 0.032), (0.038, 0.03, 0.04)), 0.045)
    coste = 0.0016 * np.abs(np.sin(np.arctan2(q[:, 0], q[:, 2] - 0.01) * 42))
    linea = q[:, 1] - 0.040 + 0.34 * (q[:, 2] - 0.01) * (q[:, 2] > 0.01) + 0.05 * (q[:, 2] - 0.01) * (q[:, 2] <= 0.01)
    voci.append((np.maximum(calotta - coste, -(linea - 0.004)), BERRETTO))
    voci.append((np.maximum(np.abs(calotta - 0.003) - 0.0065 - coste, np.abs(linea - 0.018) - 0.024), RISVOLTO))
    d = np.stack([a for a, _ in voci], 1)
    i = np.argmin(d, 1)
    return d[np.arange(len(p)), i], np.array([b for _, b in voci])[i]


def salvagente(p):
    """Giubbotto di salvataggio gonfiabile: un collare che gira dietro la nuca, due lobi sul petto, cinghia in vita e strisce che riflettono.
    Il busto è uguale in tutte le pose: lo stesso pezzo veste chi è in acqua, chi è appeso e chi è seduto."""
    sotto = F.unisci(F.ellissoide_vero(p, (0, -0.36, -2.565), (0.158, 0.2, 0.128)), busto(p, 5) - 0.012, 0.06) - 0.016
    q = p * (1, 1, 1)
    q[:, 0] = np.abs(q[:, 0])
    # il gonfio segue il petto: più spesso in mezzo a ogni lobo, sottile ai bordi
    giro = [(0.072, -0.395, -2.715), (0.083, -0.27, -2.722), (0.090, -0.14, -2.712), (0.104, -0.02, -2.665), (0.112, 0.055, -2.585), (0.082, 0.082, -2.500), (0, 0.088, -2.462)]
    raggi = (0.050, 0.062, 0.062, 0.052, 0.047, 0.046, 0.047)
    d = np.full(len(p), 9.0)
    strada = np.zeros(len(p))
    for i, (a, b) in enumerate(zip(giro, giro[1:])):
        c, t = F.capsula(q, a, b, raggi[i], raggi[i + 1])
        strada = np.where(c < d, i + t, strada)
        d = F.unisci(d, c, 0.03) if i else c
    # la tela tira sulle cuciture e fa piccole grinze
    d = d - 0.0035 * F.rumore(p + 9, 0.03)
    # i due lobi si guardano senza toccarsi
    d = np.maximum(d, np.where(p[:, 2] < -2.60, 0.012 - q[:, 0], -1))
    voci = [(np.maximum(d, -(sotto + 0.004)), SALVAGENTE)]
    fuori = lambda y0, y1: np.maximum(np.abs(p[:, 1] - (y0 + y1) / 2) - (y1 - y0) / 2, p[:, 2] + 2.62)
    for y in (-0.085, -0.335):
        voci.append((np.maximum(d - 0.0022, fuori(y - 0.022, y + 0.022)), RIFLETTE))
    voci.append((np.maximum(np.abs(sotto - 0.004) - 0.006, np.abs(p[:, 1] + 0.262 + 0.02 * (p[:, 2] + 2.565) / 0.15) - 0.020), CINGHIA))
    fibbia = F.scatola(p, (0, -0.262, -2.752), (0.030, 0.021, 0.013), 0.006)
    ponte = np.maximum(np.abs(F.scatola(p, (0, -0.262, -2.745), (0.075, 0.018, 0.005), 0.003)) - 0.002, -9)
    voci += [(fibbia, P.GOMMA), (ponte, CINGHIA)]
    # valvola e fischietto sul lobo sinistro
    voci.append((F.capsula(p, (-0.105, -0.12, -2.772), (-0.112, -0.165, -2.780), 0.009, 0.008)[0], P.GOMMA))
    d = np.stack([a for a, _ in voci], 1)
    i = np.argmin(d, 1)
    return d[np.arange(len(p)), i], np.array([b for _, b in voci])[i]


# ------------------------------------------------------------------ pose
due = lambda q: (v(*q), lato2(v(*q)))
SPALLE = (v(0.178, -0.055, -2.55), v(-0.178, -0.055, -2.55))
ANCHE = due((0.088, -0.487, -2.585))
pugno = lambda c, asse, palmo, polso, segno: (lambda p: P.mano(p, v(*c), v(*asse), v(*palmo), v(*polso), segno))

# in piedi: braccio destro alzato che saluta, l'altro lungo il corpo
IN_PIEDI = {
    "chi": "persona", "spalla": (v(0.176, -0.035, -2.55), SPALLE[1]),
    "gomito": (v(0.375, 0.115, -2.60), v(-0.262, -0.305, -2.525)), "polso": (v(0.33, 0.365, -2.655), v(-0.285, -0.555, -2.60)),
    "anca": ANCHE, "ginocchio": (v(0.118, -0.90, -2.615), v(-0.112, -0.90, -2.60)), "caviglia": (v(0.135, -1.335, -2.565), v(-0.125, -1.335, -2.55)),
    "punta": (v(0.22, 0, -1), v(-0.2, 0, -1)),
    "mano": (lambda p: mano_aperta(p, v(0.33, 0.365, -2.655), v(-0.12, 1, -0.10), v(0.1, 0.1, 1), 1), lambda p: mano_aperta(p, v(-0.285, -0.555, -2.60), v(0.0, -1, -0.12), v(-1, 0, 0.25), -1)),
}
# appesa: la fascia passa dietro la schiena e sotto le ascelle, le mani tengono le due cinghie che salgono al gancio
GANCIO = v(0, 0.60, -2.735)


def imbracatura(p):
    dietro = [(0.165, -0.14, -2.700), (0.225, -0.185, -2.615), (0.205, -0.20, -2.495), (0.12, -0.20, -2.420), (0, -0.20, -2.395), (-0.12, -0.20, -2.420), (-0.205, -0.20, -2.495), (-0.225, -0.185, -2.615), (-0.165, -0.14, -2.700)]
    d = striscia(p, dietro, 0.050, 0.011, lambda m: v(m[0], 0, m[2] + 2.55))
    ferro = np.full(len(p), 9.0)
    for l in (1, -1):
        d = np.minimum(d, striscia(p, [(l * 0.165, -0.14, -2.700), (l * 0.150, 0.02, -2.735), (l * 0.105, 0.24, -2.75), tuple(GANCIO + (l * 0.022, -0.045, 0))], 0.021, 0.0045, lambda m: v(l * 0.55, 0.0, -1)))
        ferro = np.minimum(ferro, F.scatola(p, (l * 0.158, -0.07, -2.716), (0.028, 0.016, 0.012), 0.005))
    ferro = np.minimum(ferro, np.sqrt((np.hypot(p[:, 0], p[:, 1] - GANCIO[1] + 0.03) - 0.026) ** 2 + (p[:, 2] - GANCIO[2]) ** 2) - 0.0062)
    return [(d, FASCIA), (ferro, FERRO)]


APPESA = {
    "chi": "persona", "spalla": (v(0.172, -0.045, -2.56), v(-0.172, -0.045, -2.56)),
    "gomito": due((0.262, -0.245, -2.755)), "polso": due((0.196, -0.015, -2.812)),
    "anca": ANCHE, "ginocchio": (v(0.108, -0.865, -2.775), v(-0.104, -0.885, -2.72)), "caviglia": (v(0.112, -1.285, -2.635), v(-0.105, -1.31, -2.60)),
    "punta": (v(0.12, -0.75, -1), v(-0.1, -0.85, -1)),
    "mano": (pugno((0.139, 0.075, -2.741), (-0.2, 1, -0.06), (0.75, 0, -0.66), (0.196, -0.015, -2.812), -1), pugno((-0.139, 0.075, -2.741), (0.2, 1, -0.06), (-0.75, 0, -0.66), (-0.196, -0.015, -2.812), 1)),
    "altro": imbracatura,
}
# addetto: seduto sulla soglia, gambe fuori, mano sinistra sul cavo e pulsantiera nella destra
CAVO = v(-0.205, -0.165, -3.005)
PULSANTI = v(0.13, -0.375, -2.885)


def attrezzi_addetto(p):
    s = F.unisci(F.scatola(p, PULSANTI + (0, 0.022, 0), (0.016, 0.062, 0.016), 0.008), F.scatola(p, PULSANTI + (0, 0.085, 0), (0.021, 0.026, 0.021), 0.007), 0.006)
    cavo = np.full(len(p), 9.0)
    giro = [PULSANTI + (0, -0.04, 0), PULSANTI + (0.02, -0.10, 0.05), v(0.20, -0.50, -2.70), v(0.27, -0.555, -2.50), v(0.24, -0.555, -2.33)]
    for a, b in zip(giro, giro[1:]):
        cavo = np.minimum(cavo, F.capsula(p, a, b, 0.0062)[0])
    tasto = F.lung(p - PULSANTI - (0, 0.09, -0.021)) - 0.009
    return [(s, SCATOLA), (np.minimum(cavo, tasto), P.GOMMA)]


ADDETTO = {
    "chi": "addetto", "spalla": SPALLE, "gomito": (v(0.262, -0.275, -2.64), v(-0.262, -0.245, -2.735)), "polso": (v(0.178, -0.335, -2.838), v(-0.245, -0.165, -2.93)),
    "anca": due((0.090, -0.487, -2.6)), "ginocchio": (v(0.150, -0.470, -3.005), v(-0.135, -0.475, -3.01)), "caviglia": (v(0.150, -0.875, -3.04), v(-0.150, -0.87, -3.06)),
    "punta": (v(0.12, -0.18, -1), v(-0.14, -0.22, -1)),
    "mano": (pugno(PULSANTI, (0, 1, 0), (0.72, 0, 0.69), (0.178, -0.335, -2.838), -1), pugno(CAVO, (0, 1, 0), (-0.5, 0, 0.86), (-0.245, -0.165, -2.93), 1)),
    "altro": attrezzi_addetto,
}

# la persona messa in salvo: seduta in cabina, mani sulle cosce
SEDUTA = {
    "chi": "persona", "spalla": SPALLE, "gomito": (v(0.258, -0.290, -2.60), v(-0.262, -0.285, -2.61)), "polso": (v(0.168, -0.352, -2.812), v(-0.160, -0.350, -2.80)),
    "anca": due((0.090, -0.487, -2.6)), "ginocchio": (v(0.128, -0.470, -3.005), v(-0.118, -0.475, -3.01)), "caviglia": (v(0.120, -0.875, -3.02), v(-0.125, -0.87, -2.97)),
    "punta": (v(0.10, -0.03, -1), v(-0.12, -0.03, -1)),
    "mano": (lambda p: mano_aperta(p, v(0.168, -0.352, -2.812), v(-0.16, -0.20, -1), v(0.18, 1, -0.2), -1), lambda p: mano_aperta(p, v(-0.160, -0.350, -2.80), v(0.14, -0.20, -1), v(-0.18, 1, -0.2), 1)),
}

#           forma, riquadro basso e alto, passo, triangoli, origine nel gioco
FIGURE = {
    "in_piedi": (figura(IN_PIEDI), (-0.42, -1.45, -2.86), (0.50, 0.62, -2.34), 0.0052, 4600, v(0, -1.432, -2.575)),
    "appesa": (figura(APPESA), (-0.40, -1.45, -2.98), (0.40, 0.62, -2.32), 0.0050, 5000, GANCIO),
    "addetto": (figura(ADDETTO), (-0.42, -1.05, -3.30), (0.38, 0.09, -2.05), 0.0050, 4800, v(0, -0.60, -2.575)),
    "seduta": (figura(SEDUTA), (-0.40, -1.05, -3.30), (0.40, 0.09, -2.32), 0.0054, 3600, v(0, -0.60, -2.575)),
    "viso": (viso, (-0.13, -0.10, -2.75), (0.13, 0.33, -2.40), 0.0026, 2900, None),
    "salvagente": (salvagente, (-0.24, -0.48, -2.82), (0.24, 0.16, -2.36), 0.0042, 1500, v(0, -0.60, -2.575)),
    "casco": (P.testa, (-0.16, -0.06, -2.79), (0.16, 0.30, -2.37), 0.0032, 2000, None),
}


def pesi(nome, q):
    """Quanto ogni punto segue la mano (che saluta, o che tiene il cavo) e quanto dondolano le gambe."""
    posa = {"in_piedi": IN_PIEDI, "appesa": APPESA, "addetto": ADDETTO}.get(nome)
    w = np.zeros((len(q), 4))
    if posa is None:
        return w
    k = 1 if nome == "addetto" else 0
    a, b, c = posa["spalla"][k], posa["gomito"][k], posa["polso"][k]
    if nome != "appesa":
        d1, t1 = F.capsula(q, a, b, 0.05)
        d2, t2 = F.capsula(q, b, c, 0.045)
        l1, l2 = np.linalg.norm(b - a), np.linalg.norm(c - b)
        s = np.where(d1 < d2, t1 * l1, l1 + t2 * l2) / (l1 + l2)
        vicino = np.minimum(np.minimum(d1, d2), F.lung(q - c - (c - b) * 0.45) - 0.08)
        w[:, 0] = F.gradino(s, 0.1, 1.0) * (1 - F.gradino(vicino, 0.035, 0.10))
        if nome == "addetto":
            w[:, 0] = np.maximum(w[:, 0], 1 - F.gradino(F.lung(q - CAVO), 0.07, 0.12))
    w[:, 1] = F.gradino(-q[:, 1], 0.55, 1.45) ** 1.3 if nome == "appesa" else F.gradino(-q[:, 1], 0.55, 1.0) ** 1.5 if nome == "addetto" else 0  # seduta in cabina non si muove
    return w


def main(cartella):
    import bpy
    import json
    from PIL import Image
    import glb
    cartella = Path(cartella)
    cartella.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    oggetti = {}
    for nome, (f, lo, hi, passo, tri, _) in FIGURE.items():
        oggetti[nome] = P._oggetto(nome, *P.superficie(f, lo, hi, passo * (2 if BOZZA else 1)), tri)
        detto(nome, len(oggetti[nome].data.polygons), "triangoli")
    bpy.ops.object.select_all(action="DESELECT")
    for o in oggetti.values():
        o.data.uv_layers.new(name="UVMap")
        o.select_set(True)
    bpy.context.view_layer.objects.active = oggetti["in_piedi"]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=np.radians(62), island_margin=0.003)
    bpy.ops.object.mode_set(mode="OBJECT")
    for nome, volte in (("viso", 1.9), ("casco", 1.3)):
        me = oggetti[nome].data
        uv = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers[0].data.foreach_get("uv", uv)
        me.uv_layers[0].data.foreach_set("uv", uv * volte)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin=0.003)
    bpy.ops.object.mode_set(mode="OBJECT")
    pezzi = {n: P._leggi(o) for n, o in oggetti.items()}
    detto("mappa fatta")
    immagini = P.cuoci([(FIGURE[n][0], pezzi[n]) for n in pezzi], 256 if BOZZA else LATO)
    for nome, im in zip(("colore", "normali", "orm"), immagini):
        Image.fromarray(im).save(cartella / f"persone-{nome}.png")
    detto("texture cotte")
    nodi = [{"nome": "persone", "padre": None, "pezzi": []}]
    collo = v(0, 0.02, -2.553)
    for nome, corpo in (("in_piedi", "in_piedi"), ("appesa", "appesa"), ("addetto", "addetto"), ("seduta", "seduta")):
        origine = FIGURE[corpo][5]
        for parte, perno in ((corpo, origine), ("casco" if nome == "addetto" else "viso", collo)):
            Q, M, U = pezzi[parte]
            testa = parte != corpo
            n = f"testa_{nome}" if testa else nome
            nodi.append({"nome": n, "padre": nome if testa else "persone", "t": (perno - origine if testa else v(0, 0, 0)).tolist(),
                         "pezzi": [{"materiale": 0, "P": Q - perno, "N": M, "U": U * [1, -1] + [0, 1], "W": pesi(parte, Q.astype(float))}]})
    Q, M, U = pezzi["salvagente"]
    origine = FIGURE["salvagente"][5]
    nodi.append({"nome": "salvagente", "padre": "persone", "t": [0, 0, 0], "pezzi": [{"materiale": 0, "P": Q - origine, "N": M, "U": U * [1, -1] + [0, 1], "W": np.zeros((len(Q), 4))}]})
    glb.scrivi(cartella / "persone-grezzo.glb", nodi, ["persone"])
    (cartella / "persone.json").write_text(json.dumps({
        "cavo": (CAVO - FIGURE["addetto"][5]).tolist(), "piedi": float(GANCIO[1] + 1.42), "gancio": GANCIO.tolist()}))
    detto("scritto persone-grezzo.glb")


if __name__ == "__main__":
    main(sys.argv[1])
