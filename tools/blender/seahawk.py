"""Completa il Seahawk già diviso in parti: vetri, finestrino del portellone, piloti, collettivi, verricello, luci, giunzione della coda,
poi cuoce ombre di contatto, spigoli consumati e sporco.
Uso: python tools/blender/seahawk.py parti.glb cartella-di-lavoro   (lo lancia `npm run modelli`)
Coordinate: metri dall'origine dell'elicottero, X destra, Y alto, muso verso -Z."""
import hashlib
import os
import sys
import time
from pathlib import Path

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter
from PIL import Image

import forme as F
import glb
import pezzi as K
import pilota
import texture
import vetri

ingresso, lavoro = Path(sys.argv[1]), Path(sys.argv[2])
t0 = time.time()
detto = lambda *a: print(f"[{time.time() - t0:5.1f} s]", *a, flush=True)

CABINA, ABITACOLO, VERNICE, VETRO, PILOTA, ACCESSORI, LENTE = range(7)
MATERIALI = ["cabina", "abitacolo", "vernice", "vetro", "pilota", "accessori", "lente"]
LATO_MASCHERA = 2048

j, meshes, immagini = glb.leggi(ingresso)

# --- nodi: nome -> posizione del perno nel mondo
padri = {c: i for i, n in enumerate(j["nodes"]) for c in n.get("children", [])}


def matrice(i):
    n = j["nodes"][i]
    M = np.eye(4)
    if "rotation" in n:
        x, y, z, w = n["rotation"]
        M[:3, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    M[:3, 3] = n.get("translation", [0, 0, 0])
    return matrice(padri[i]) @ M if i in padri else M


nodi, mondo = [], {}
for i, n in enumerate(j["nodes"]):
    padre = j["nodes"][padri[i]]["name"] if i in padri else None
    nodi.append({"nome": n["name"], "padre": padre, "t": n.get("translation"), "r": n.get("rotation"), "extra": n.get("extras"), "pezzi": meshes[n["mesh"]] if "mesh" in n else []})
    mondo[n["name"]] = matrice(i)
per_nome = {n["nome"]: n for n in nodi}
RADICE = nodi[0]["nome"]


def nodo(nome, padre=RADICE, perno=(0, 0, 0), extra=None):
    """Nuovo nodo con il perno dato nel mondo (a riposo)."""
    locale = np.linalg.inv(mondo[padre]) @ np.r_[perno, 1]
    M = np.eye(4)
    M[:3, 3] = perno
    if np.abs(mondo[padre][:3, :3] - np.eye(3)).max() > 1e-6:
        raise ValueError(f"{padre} è ruotato: non può avere figli nuovi")
    mondo[nome] = M
    n = {"nome": nome, "padre": padre, "t": locale[:3].tolist(), "r": None, "extra": extra, "pezzi": []}
    nodi.append(n)
    per_nome[nome] = n
    return n


def metti(nome, geo, materiale):
    """Aggiunge a un nodo (nel suo figlio _mesh) geometria data in coordinate del mondo."""
    m = per_nome.get(nome + "_mesh")
    if m is None:
        m = {"nome": nome + "_mesh", "padre": nome, "t": None, "r": None, "extra": None, "pezzi": []}
        nodi.append(m)
        per_nome[m["nome"]] = m
        mondo[m["nome"]] = mondo[nome]
    I = np.linalg.inv(mondo[nome])
    P = geo["P"] @ I[:3, :3].T + I[:3, 3]
    m["pezzi"].append({**geo, "materiale": materiale, "P": P, "N": geo["N"] @ I[:3, :3].T})


def triangoli_mondo(nome):
    M = mondo[nome]
    for p in per_nome[nome + "_mesh"]["pezzi"]:
        yield p, p["P"] @ M[:3, :3].T + M[:3, 3], p["N"] @ M[:3, :3].T


# ------------------------------------------------------------------ 1. vetri
# Davanti si guarda solo la pelle esterna: la plancia sfiora il parabrezza e verrebbe presa per la cornice.
# I finestrini della cabina invece hanno la cornice nel rivestimento interno.
CORPO = list(triangoli_mondo("corpo"))
PELLE, TUTTO = np.concatenate([p for pz, p, _ in CORPO if pz["materiale"] == VERNICE]), np.concatenate([p for _, p, _ in CORPO])
FINESTRE = []
for s in (1, -1):
    FINESTRE += [((s * 1.0, -0.05, -2.85), (s, 0.2, -0.12)), ((s * 0.55, 0.0, -3.35), (s * 0.35, 0.6, -0.75)), ((s * 0.52, 0.45, -2.8), (s * 0.25, 1, -0.2)),
                 ((s * 0.82, -0.7, -3.85), (s, -0.3, -0.4)), ((s * 0.90, -0.46, -3.72), (s, -0.05, -0.3))]
FINESTRE += [((0, 0.05, -3.42), (0, 0.6, -0.8)), ((-1.09, -0.2, -0.37), (-1, 0.1, 0)), ((-1.09, -0.2, 0.33), (-1, 0.1, 0))]
nodo("vetri")
for centro_f, verso in FINESTRE:
    try:
        di_cabina = centro_f[0] == -1.09
        PF = TUTTO if di_cabina else PELLE
        p, t, nn, uv = vetri.vetro(PF, np.arange(len(PF)).reshape(-1, 3), centro_f, verso, maglia=0.085, davanti=0.045 if di_cabina else np.inf)
        metti("vetri", {"P": p[t.ravel()], "N": nn[t.ravel()], "U": uv[t.ravel()]}, VETRO)
    except ValueError as e:
        detto("ATTENZIONE vetro saltato:", e)
PP = np.concatenate([p for _, p, _ in triangoli_mondo("portellone_dx")])
p, t, nn, uv = vetri.vetro(PP, np.arange(len(PP)).reshape(-1, 3), (1.1, -0.17, 0.57), (1, 0.12, 0), rientro=0.007, maglia=0.1)
metti("portellone_dx", {"P": p[t.ravel()], "N": nn[t.ravel()], "U": uv[t.ravel()]}, VETRO)
detto("vetri fatti")

# Il portellone originale ha un incavo in basso dietro (scansa il pilone), che a portellone chiuso lasciava vedere dentro la cabina.
# Lo chiude una lamiera appena rientrata, con la stessa vernice del pezzo di portellone accanto.
PORTA = [(q, pz["U"].reshape(-1, 3, 2)) for pz, q, _ in triangoli_mondo("portellone_dx") if pz["materiale"] == VERNICE]
TP = np.concatenate([q.reshape(-1, 3, 3) for q, _ in PORTA])
UP = np.concatenate([u for _, u in PORTA])


def pelle(y, z):
    """Punto più esterno del portellone a quell'altezza, e il suo posto nella texture."""
    a, e1, e2 = TP[:, 0, 1:], TP[:, 1, 1:] - TP[:, 0, 1:], TP[:, 2, 1:] - TP[:, 0, 1:]
    det = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
    det = np.where(np.abs(det) < 1e-9, np.nan, det)
    q = np.array([y, z]) - a
    u, v = (q[:, 0] * e2[:, 1] - q[:, 1] * e2[:, 0]) / det, (e1[:, 0] * q[:, 1] - e1[:, 1] * q[:, 0]) / det
    dentro = np.flatnonzero((u > -1e-5) & (v > -1e-5) & (u + v < 1 + 1e-5))
    if not len(dentro):
        return np.nan, np.full(2, np.nan)
    pesi = np.stack([1 - u - v, u, v], 1)[dentro]
    x = (pesi * TP[dentro, :, 0]).sum(1)
    k = x.argmax()
    return x[k], (pesi[k][:, None] * UP[dentro[k]]).sum(0)


righe = np.linspace(-0.655, -0.945, 8)


def salto(d):
    """Quanto la texture è discontinua nel tratto spostato di `d`: 0 = un solo pezzo di lamiera, senza giunte."""
    uv_ = np.array([[pelle(y, z - d)[1] for z in np.linspace(0.83, 1.15, 5)] for y in righe])
    s_ = max(np.abs(np.diff(uv_, 2, axis=0)).max(), np.abs(np.diff(uv_, 2, axis=1)).max())
    return s_ if np.isfinite(s_) else np.inf


prove_ = np.arange(0.32, 0.8, 0.02)
sposta = prove_[np.argmin([salto(d) for d in prove_])]
detto(f"lamiera del portellone presa {sposta:.2f} m più avanti, salto {salto(sposta):.5f}")
griglia = [[(z, y, *pelle(y, z - sposta)) for z in (0.83, 1.15)] for y in righe]
P_, N_, U_ = [], [], []
for a, b in zip(griglia, griglia[1:]):
    pend = (b[0][2] - a[0][2]) / (b[0][1] - a[0][1])
    n_ = np.array([1, -pend, 0]) / np.hypot(1, pend)
    for (z, y, x, uv_) in (a[0], b[1], b[0], a[0], a[1], b[1]):
        P_.append((x - 0.006, y, z)), N_.append(n_), U_.append(uv_)
giro_ = np.cross(np.subtract(P_[1], P_[0]), np.subtract(P_[2], P_[0]))[0]
if giro_ < 0:
    for x in (P_, N_, U_):
        for k in range(0, len(x), 3):
            x[k + 1], x[k + 2] = x[k + 2], x[k + 1]
metti("portellone_dx", {"P": np.array(P_), "N": np.array(N_), "U": np.array(U_)}, VERNICE)

# ------------------------------------------------------------------ 2. piloti e collettivi
pilota.costruisci(lavoro, (4500, 2350))
d = np.load(lavoro / "pilota.npz")
nomi_sedile = ((1, -0.5), (2, 0.5))
for k, x in nomi_sedile:
    c, t = d["corpo"].astype(float), d["testa"].astype(float)
    sposta = np.array([x, 0, 0])
    nodo(f"pilota_{k}", perno=(x, -0.475, -2.575))
    metti(f"pilota_{k}", {"P": c[:, :3] + sposta, "N": c[:, 3:6], "U": c[:, 6:8] * [1, -1] + [0, 1], "W": d["pesi"]}, PILOTA)
    nodo(f"testa_{k}", f"pilota_{k}", (x, 0.02, -2.553), {"mobile": True, "asse": [0, 1, 0]})
    metti(f"testa_{k}", {"P": t[:, :3] + sposta, "N": t[:, 3:6], "U": t[:, 6:8] * [1, -1] + [0, 1], "W": np.zeros((len(t), 4))}, PILOTA)
    # collettivo: leva che sale dal pavimento a sinistra del sedile
    L = pilota.LEVA + sposta
    a = np.asarray(pilota.ASSE_LEVA) / np.linalg.norm(pilota.ASSE_LEVA)
    perno = np.array([L[0] + 0.012, -0.735, -2.47])
    nodo(f"collettivo_{k}", perno=perno, extra={"mobile": True, "asse": [1, 0, 0]})
    y_ = np.cross((1, 0, 0), a)
    assi = np.stack([np.array([1.0, 0, 0]), a, y_ / np.linalg.norm(y_)])
    metti(f"collettivo_{k}", K.somma(
        K.tubo(K.curva([perno, perno + (0, 0.05, -0.035), L - a * 0.14, L - a * 0.05], 6), 0.0125, "nero", 10),
        K.cilindro(L - a * 0.062, L + a * 0.052, 0.0175, "gomma", 14),
        K.cilindro(L - a * 0.07, L - a * 0.058, 0.021, "alluminio", 14),
        K.scatola(L + a * 0.082, (0.026, 0.034, 0.02), "nero", 0.006, assi),
        K.cilindro(L + a * 0.082 + assi[2] * 0.018, L + a * 0.082 + assi[2] * 0.028, 0.006, "rosso", 10),
        K.scatola(L + a * 0.098 + assi[2] * 0.02 + assi[0] * 0.012, (0.004, 0.004, 0.006), "alluminio", 0.001, assi),
        K.scatola(L + a * 0.07 + assi[2] * 0.02 - assi[0] * 0.013, (0.005, 0.007, 0.004), "grigio", 0.001, assi)), ACCESSORI)
    metti("corpo", K.somma(K.scatola(perno + (0, -0.02, 0.01), (0.024, 0.032, 0.05), "nero", 0.006), K.cilindro(perno - (0.03, 0, 0), perno + (0.03, 0, 0), 0.011, "acciaio", 12)), ACCESSORI)

# ------------------------------------------------------------------ 3. verricello, gancio e imbracatura
B = np.array([1.262, 0.488, -0.33])  # punta del braccio, sopra il vano
metti("verricello", K.somma(
    K.tubo(K.curva([(1.10, 0.63, -0.30), (1.17, 0.60, -0.31), (1.235, 0.555, -0.325), B + (0, 0.03, 0)], 5), 0.021, "scafo", 10),
    K.tubo(K.curva([(1.10, 0.52, -0.22), (1.18, 0.525, -0.26), (1.245, 0.53, -0.315)], 5), 0.012, "scafo", 8),
    K.cilindro(B + (-0.012, 0.03, 0), B + (0.012, 0.03, 0), 0.034, "acciaio", 18),
    K.scatola(B + (0, 0.032, 0), (0.021, 0.042, 0.03), "nero", 0.006),
    K.tornito(B + (0, 0.0, 0), B + (0, -0.05, 0), [(0, 0), (0, 0.016), (0.5, 0.024), (1, 0.026), (1, 0.010)], "gomma", 14)), ACCESSORI)
nodo("punto_verricello", "verricello", B + (0, -0.05, 0))
G = B + (0, -0.05, 0)
nodo("gancio_verricello", "verricello", G)
uncino = K.curva([(0, -0.115, 0), (0, -0.14, 0.004), (0, -0.165, 0.026), (0, -0.192, 0.02), (0, -0.20, -0.004), (0, -0.186, -0.026), (0, -0.165, -0.03)], 5)
metti("gancio_verricello", K.somma(
    K.cilindro(G, G + (0, -0.03, 0), 0.0035, "acciaio", 8),
    K.tornito(G + (0, -0.02, 0), G + (0, -0.105, 0), [(0, 0), (0.05, 0.012), (0.3, 0.023), (0.6, 0.025), (0.9, 0.016), (1, 0)], "acciaio", 16),
    K.cilindro(G + (0, -0.10, 0), G + (0, -0.12, 0), 0.011, "acciaio", 12), K.tubo(uncino + G, 0.0075, "acciaio", 8),
    K.tubo(np.array([(0, -0.128, -0.006), (0, -0.165, -0.029)]) + G, 0.003, "acciaio", 6)), ACCESSORI)
# imbracatura di soccorso appesa dentro la cabina, accanto al vano
H = np.array([0.93, 0.17, -0.90])
nodo("imbracatura", perno=H)
goccia = K.curva([(0, -0.05, 0), (0, -0.13, 0.075), (0, -0.30, 0.125), (0, -0.46, 0.085), (0, -0.505, 0), (0, -0.46, -0.085), (0, -0.30, -0.125), (0, -0.13, -0.075), (0, -0.05, 0)], 3) + H
fascia = []
for a, b in zip(goccia, goccia[1:]):
    v = b - a
    l = np.linalg.norm(v)
    v /= l
    largo = 0.045 if (a[1] + b[1]) / 2 < H[1] - 0.2 else 0.024
    fascia.append(K.scatola((a + b) / 2, (largo, l / 2 + 0.004, 0.011 if largo > 0.03 else 0.004), "arancio", 0.004, np.stack([[1, 0, 0], v, np.cross([1, 0, 0], v)])))
metti("imbracatura", K.somma(fascia, K.anello(H + (0, -0.028, 0), (1, 0, 0), 0.026, 0.005, "acciaio", passi=16), K.cilindro(H + (-0.012, 0.0, 0), H + (0.16, 0.012, 0), 0.007, "acciaio", 8),
                             K.scatola(H + (0, -0.075, 0), (0.028, 0.014, 0.02), "giallo", 0.004)), ACCESSORI)

# ------------------------------------------------------------------ 4. giunzione della coda (si vede quando è ripiegata)
def paratia(z, verso, dado):
    """Ordinata con irrigidimenti, perni di blocco, albero di trasmissione e tubi idraulici."""
    s = lambda x, y, dz=0.0: np.array([x, y, z + verso * dz])
    contorno = [(-0.19, -0.13), (-0.205, -0.3), (-0.20, -0.5), (-0.165, -0.655), (0, -0.67), (0.165, -0.655), (0.20, -0.5), (0.205, -0.3), (0.19, -0.13), (0.10, -0.075), (-0.10, -0.075), (-0.19, -0.13)]
    pz = [K.tubo(K.curva([s(x, y, 0.006) for x, y in contorno], 2), 0.014, "primer", 6)]
    pz += [K.scatola(s(0, y, 0.008), (0.185, 0.011, 0.016), "primer", 0) for y in (-0.24, -0.41, -0.55)]
    pz += [K.scatola(s(x, -0.38, 0.006), (0.009, 0.26, 0.012), "primer", 0) for x in (-0.085, 0.085)]
    for x, y in ((0.175, -0.16), (0.175, -0.60), (0.18, -0.37)):
        pz.append(K.scatola(s(x, y, 0.014), (0.028, 0.034, 0.02), "acciaio", 0.005))
        pz.append(K.cilindro(s(x, y, 0.01), s(x, y, 0.055 if dado else 0.038), 0.015, "acciaio", 10))
    # albero di trasmissione nella gobba
    pz.append(K.tornito(s(0, 0.0, -0.01), s(0, 0.0, 0.05), [(0, 0.062), (0.35, 0.062), (0.4, 0.042), (0.8, 0.042), (0.85, 0.054), (1, 0.052), (1, 0)], "acciaio", 24))
    pz += [K.cilindro(s(0.047 * np.cos(a), 0.047 * np.sin(a), 0.01), s(0.047 * np.cos(a), 0.047 * np.sin(a), 0.03), 0.007, "nero", 5) for a in np.arange(6) * np.pi / 3]
    # tubi e cavi che passano dal lato della cerniera
    for i, (y, tinta) in enumerate(((-0.29, "gomma"), (-0.33, "gomma"), (-0.46, "cavo"), (-0.485, "cavo"))):
        pz.append(K.tubo(K.curva([s(-0.03 + 0.02 * i, y - 0.03, 0.004), s(-0.05 + 0.02 * i, y - 0.01, 0.026), s(-0.13, y, 0.03), s(-0.205, y + 0.005, 0.022), s(-0.235, y + 0.005, 0.0)], 3), 0.0085 if tinta == "gomma" else 0.006, tinta, 6))
    pz += [K.scatola(s(0.0, -0.33, 0.012), (0.055, 0.045, 0.02), "grigio", 0.005), K.scatola(s(0.0, -0.485, 0.012), (0.045, 0.035, 0.016), "nero", 0.004)]
    return K.somma(pz)


metti("corpo", paratia(7.268, 1, False), ACCESSORI)
metti("coda_pieghevole", paratia(7.312, -1, True), ACCESSORI)

# ------------------------------------------------------------------ 5. luci
from mathutils import Vector
from mathutils.bvhtree import BVHTree

albero = BVHTree.FromPolygons(TUTTO.tolist(), np.arange(len(TUTTO)).reshape(-1, 3).tolist())
PC = np.concatenate([p for nome in ("coda_pieghevole", "stabilizzatore") for _, p, _ in triangoli_mondo(nome)])
albero_coda = BVHTree.FromPolygons(PC.tolist(), np.arange(len(PC)).reshape(-1, 3).tolist())


def tocca(o, v, chi=albero):
    h = chi.ray_cast(Vector(o), Vector(v).normalized())
    if h[0] is None:
        raise ValueError(f"nessuna superficie da {o} verso {v}")
    return np.array(h[0]), np.array(h[1])


def lampada(nome, punto, asse, r, alto, padre=RADICE, extra=None, zoccolo=True):
    a = np.asarray(asse, float) / np.linalg.norm(asse)
    if zoccolo:
        metti("corpo" if padre == RADICE else padre, K.tornito(punto - a * 0.01, punto + a * 0.014, [(0, r * 1.45), (0.55, r * 1.4), (1, r * 1.12), (1, r * 0.9)], "nero", 18), ACCESSORI)
    nodo(nome, padre, punto + a * 0.012, extra)
    metti(nome, K.cupola(punto + a * 0.012, a, r, alto), LENTE)


for nome, s in (("luce_rossa", -1), ("luce_verde", 1)):
    p, _ = tocca((s * 3, -0.36, -2.0), (-s, 0, 0))
    lampada(nome, p, (s, 0, 0), 0.034, 0.045)
p, _ = tocca((0, 2.16, 12), (0, 0, -1), albero_coda)
lampada("luce_bianca", p, (0, 0, 1), 0.024, 0.035, "coda_pieghevole")
p, _ = tocca((0, -3, 2.35), (0, 1, 0))
lampada("luce_anticoll_2", p, (0, -1, 0), 0.052, 0.085)
nodo("luce_anticoll_1", "coda_pieghevole", (0, 2.41, 9.8))
# faro di atterraggio orientabile sotto il muso
p, _ = tocca((0.0, -3, -3.05), (0, 1, 0))
c = p + (0, -0.055, 0)
metti("corpo", K.somma(K.scatola(p + (0, 0.0, 0.01), (0.115, 0.012, 0.125), "scafo", 0.004), [K.scatola(p + (s * 0.098, -0.03, 0), (0.007, 0.036, 0.022), "nero", 0.003) for s in (1, -1)]), ACCESSORI)
nodo("faro", perno=c, extra={"mobile": True, "asse": [1, 0, 0]})
v = np.array([0, 0, -1.0])
metti("faro", K.somma(K.tornito(c + (0, 0, 0.055), c + (0, 0, -0.045), [(0, 0), (0.02, 0.035), (0.35, 0.074), (0.9, 0.083), (1, 0.083), (1, 0.072), (0.86, 0.070)], "nero", 24), K.cilindro(c - (0.098, 0, 0), c + (0.098, 0, 0), 0.010, "acciaio", 10)), ACCESSORI)
nodo("luce_faro", "faro", c + (0, 0, -0.03))
metti("luce_faro", K.cupola(c + (0, 0, -0.03), v, 0.0705, 0.010, lati=24, anelli=3), LENTE)

# punti di riferimento per le fasi successive
nodo("punto_gancio", perno=(0, tocca((0, -3, 0.0), (0, 1, 0))[0][1], 0.0))
nodo("cam_gancio", perno=(0, -1.02, -0.25))
nodo("cam_pilota", perno=(0.5, 0.13, -2.64))
detto("pezzi nuovi fatti")

# ------------------------------------------------------------------ 6. seconda mappa e cottura
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = "CYCLES"
s.cycles.device = "CPU"
s.cycles.use_denoising = False
s.world = bpy.data.worlds.new("nero")
im = bpy.data.images.new("cotta", LATO_MASCHERA, LATO_MASCHERA, float_buffer=True, alpha=True)
im.colorspace_settings.name = "Non-Color"
mat = bpy.data.materials.new("cotta")
mat.use_nodes = True
nt = mat.node_tree
nt.nodes.clear()
uscita, emi, tex = nt.nodes.new("ShaderNodeOutputMaterial"), nt.nodes.new("ShaderNodeEmission"), nt.nodes.new("ShaderNodeTexImage")
nt.links.new(emi.outputs[0], uscita.inputs[0])
tex.image = im
nt.nodes.active = tex
geo = nt.nodes.new("ShaderNodeNewGeometry")
ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
ao.samples, ao.inputs["Distance"].default_value = 6, 0.55
bev = nt.nodes.new("ShaderNodeBevel")
bev.samples, bev.inputs["Radius"].default_value = 6, 0.014
dot = nt.nodes.new("ShaderNodeVectorMath")
dot.operation = "DOT_PRODUCT"
nt.links.new(bev.outputs[0], dot.inputs[0])
nt.links.new(geo.outputs["Normal"], dot.inputs[1])
com = nt.nodes.new("ShaderNodeCombineXYZ")
nt.links.new(ao.outputs["AO"], com.inputs[0])
nt.links.new(dot.outputs["Value"], com.inputs[1])
com.inputs[2].default_value = 1
piu = nt.nodes.new("ShaderNodeVectorMath")
piu.operation = "ADD"
piu.inputs[1].default_value = (50, 50, 50)
nt.links.new(geo.outputs["Position"], piu.inputs[0])
nor = nt.nodes.new("ShaderNodeVectorMath")
nor.operation = "ADD"
nor.inputs[1].default_value = (2, 2, 2)
nt.links.new(geo.outputs["Normal"], nor.inputs[0])

oggetti = {}
for n_ in nodi:
    pz = [p for p in n_["pezzi"] if p["materiale"] <= VERNICE]
    if not pz:
        continue
    nome = n_["nome"][:-5]
    M = mondo[n_["nome"]]
    for p in pz:  # via i triangoli senza area, che confondono Blender
        t = np.round(p["P"], 5).reshape(-1, 3, 3)
        buoni = np.repeat(np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1) > 1e-9, 3)
        for k in "PNU":
            p[k] = p[k][buoni]
    P = np.concatenate([p["P"] for p in pz]) @ M[:3, :3].T + M[:3, 3]
    N = np.concatenate([p["N"] for p in pz]) @ M[:3, :3].T
    un, inv = np.unique(np.round(P, 5), axis=0, return_inverse=True)
    me = bpy.data.meshes.new(nome)
    me.from_pydata(np.stack([un[:, 0], -un[:, 2], un[:, 1]], 1).tolist(), [], inv.reshape(-1, 3).tolist())
    if len(me.polygons) != len(P) // 3:
        raise ValueError(f"{nome}: triangoli persi")
    me.uv_layers.new(name="due")
    me.materials.append(mat)
    me.normals_split_custom_set(np.stack([N[:, 0], -N[:, 2], N[:, 1]], 1).tolist())
    o = bpy.data.objects.new(nome, me)
    s.collection.objects.link(o)
    oggetti[nome] = (o, pz)
for o, _ in oggetti.values():
    o.select_set(True)
bpy.context.view_layer.objects.active = oggetti["corpo"][0]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=np.radians(60), island_margin=0.0009, margin_method="FRACTION", rotate_method="AXIS_ALIGNED")
bpy.ops.object.mode_set(mode="OBJECT")
for o, pz in oggetti.values():
    uv = np.empty(len(o.data.loops) * 2, np.float32)
    o.data.uv_layers[0].data.foreach_get("uv", uv)
    uv, k = uv.reshape(-1, 2).astype(float), 0
    for p in pz:
        p["V"] = np.column_stack([uv[k:k + len(p["P"]), 0], 1 - uv[k:k + len(p["P"]), 1]])
        k += len(p["P"])
detto("seconda mappa fatta")

CODA = ["coda_pieghevole", "stabilizzatore", "stab_sx", "stab_dx"]
ROTORE = [n for n in oggetti if n.startswith(("mozzo_princ", "pala_")) and "coda" not in n]
ROT_CODA = [n for n in oggetti if n == "mozzo_coda" or n.startswith("pala_coda")]
SOLE = [n for n in oggetti if n.startswith(("ruota", "pedale", "cloche", "portellone", "piatto", "verricello"))]
gruppi = [CODA, ROTORE, ROT_CODA] + [[n] for n in SOLE]
gruppi.insert(0, [n for n in oggetti if not any(n in g for g in gruppi)])


# la cottura dura un minuto: se la forma non è cambiata si riusa quella già fatta
RICETTA = "ao6 0.55 bevel6 0.014 x8"
firma = hashlib.sha1(RICETTA.encode() + repr(gruppi).encode())
for _, pz in oggetti.values():
    for p in pz:
        firma.update(np.round(p["P"], 4).tobytes() + np.round(p["V"], 4).tobytes())
riserva = lavoro / f"seahawk-cotta-{firma.hexdigest()[:12]}.npz"


def cuoci(collega, campioni, gruppi):
    for l in list(emi.inputs[0].links):
        nt.links.remove(l)
    nt.links.new(collega, emi.inputs[0])
    s.cycles.samples = campioni
    im.pixels.foreach_set(np.zeros(LATO_MASCHERA ** 2 * 4, np.float32))
    for g in gruppi:
        for n, (o, _) in oggetti.items():
            o.hide_render = n not in g
            o.select_set(n in g)
        bpy.context.view_layer.objects.active = oggetti[g[0]][0]
        bpy.ops.object.bake(type="EMIT", margin=0, use_clear=False)
    b = np.empty(LATO_MASCHERA ** 2 * 4, np.float32)
    im.pixels.foreach_get(b)
    return b.reshape(LATO_MASCHERA, LATO_MASCHERA, 4)[::-1, :, :3].copy()


if riserva.exists():
    c = np.load(riserva)
    ombre, pos, nrm = c["ombre"], c["pos"], c["nrm"]
else:
    ombre = cuoci(com.outputs[0], 8, gruppi)
    detto("ombre di contatto cotte")
    # posizione e normali non dipendono dai vicini: un pezzo alla volta, con la scena vuota, è molto più svelto
    pos = cuoci(piu.outputs[0], 1, [[n] for n in oggetti])
    nrm = cuoci(nor.outputs[0], 1, [[n] for n in oggetti])
    detto("posizioni e normali cotte")
    for vecchia in lavoro.glob("seahawk-cotta-*.npz"):
        vecchia.unlink()
    np.savez(riserva, ombre=ombre, pos=pos, nrm=nrm)
pieno = (pos[..., 0] > 1) & (ombre[..., 2] > 0.5)
p = np.stack([pos[..., 0] - 50, pos[..., 2] - 50, -(pos[..., 1] - 50)], -1)[pieno].astype(float)
n = np.stack([nrm[..., 0] - 2, nrm[..., 2] - 2, -(nrm[..., 1] - 2)], -1)[pieno].astype(float)


def liscia(a, sigma):
    """Sfocatura che non mescola isole diverse con il vuoto."""
    x = np.zeros(pieno.shape, np.float32)
    x[pieno] = a
    return (gaussian_filter(x, sigma) / np.maximum(gaussian_filter(pieno.astype(np.float32), sigma), 1e-3))[pieno]


occ = np.clip(liscia(ombre[..., 0][pieno], 0.9), 0, 1)
spigolo = np.clip(1 - liscia(ombre[..., 1][pieno], 0.6), 0, 1)
rum = lambda passo, seme: F.a_blocchi(lambda q: F.rumore(q + seme, passo), p)
g = F.gradino
macchie = 0.5 + 0.5 * rum(0.11, 1.3) * 0.7 + 0.15 * rum(0.03, 7.1)
usura = g(spigolo, 0.03, 0.2) * g(occ, 0.45, 0.8) * g(macchie, 0.38, 0.72)
# sporco: fessure, olio sotto i rotori, fuliggine dietro gli scarichi, colature sui fianchi
fessure = (1 - occ) ** 1.4 * 0.55
colature = g(0.5 + 0.5 * rum((0.035, 0.5, 0.035), 3.7), 0.62, 0.95) * g(np.abs(n[:, 0]), 0.35, 0.8) * g(-p[:, 1], -0.6, 0.9) * 0.4
strisce = g(0.5 + 0.5 * rum((0.05, 0.05, 0.75), 11.0), 0.5, 0.9)
olio = np.exp(-((p[:, 0] / 0.62) ** 2 + ((p[:, 2] - 0.75) / 1.5) ** 2)) * (p[:, 1] > 0.75) * (0.35 + 0.65 * strisce) * 0.75
olio += np.exp(-((p[:, 1] - 2.0) ** 2 + (p[:, 2] - 9.55) ** 2) / 0.16) * 0.55 * (0.5 + 0.5 * strisce)
mozzo = np.exp(-(np.hypot(p[:, 0] + 0.019, p[:, 2] + 0.054) / 0.55) ** 2) * (p[:, 1] > 1.05) * (0.3 + 0.5 * macchie) * 0.7
fumo = np.exp(-(((np.abs(p[:, 0]) - 0.78) / 0.34) ** 2 + ((p[:, 1] - 0.72) / 0.4) ** 2)) * g(p[:, 2], 1.5, 2.1) * (1 - g(p[:, 2], 2.6, 5.4)) * (0.55 + 0.45 * strisce) * 0.8
pancia = g(-n[:, 1], 0.3, 0.9) * g(-p[:, 1], 0.85, 1.15) * (0.25 + 0.45 * strisce) * 0.6
bassi = g(-p[:, 1], 0.95, 1.6) * 0.35 * macchie
sporco = np.clip(1 - (1 - fessure) * (1 - colature) * (1 - np.clip(olio, 0, 0.8)) * (1 - mozzo) * (1 - fumo) * (1 - pancia) * (1 - bassi), 0, 1)
M3 = np.zeros((LATO_MASCHERA, LATO_MASCHERA, 3), np.float32)
M3[pieno] = np.stack([occ, usura, sporco], 1)
_, (ri, ci) = distance_transform_edt(~pieno, return_indices=True)
Image.fromarray((np.clip(M3[ri, ci], 0, 1) * 255 + 0.5).astype(np.uint8)).save(lavoro / "seahawk-maschera.png")
detto(f"maschera scritta, {pieno.mean() * 100:.0f}% della mappa usato")

# ------------------------------------------------------------------ 7. texture di dettaglio e file finale
base = {}
for k, m in enumerate(j["materials"]):
    colore = j["textures"][m["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]
    lucido = colore - 1  # la mappa dei riflessi viene salvata subito prima del suo colore
    for i, nome in ((colore, "colore"), (lucido, "lucido")):
        (lavoro / f"seahawk-{MATERIALI[k]}-{nome}.png").write_bytes(immagini[i])
for nome, forza, ruvido, contrasto in (("vernice", 1.0, 0.74, 0.22), ("abitacolo", 0.9, 0.66, 0.25), ("cabina", 0.9, 0.78, 0.2)):
    texture.dettaglio(lavoro / f"seahawk-{nome}-colore.png", lavoro / f"seahawk-{nome}-lucido.png", lavoro / f"seahawk-{nome}-dettaglio.png", forza, ruvido, contrasto)
px = 16
tav = np.zeros((px, px * len(K.TINTE), 3), np.uint8)
orm = np.zeros_like(tav)
for i, (_, colore, ruv, met) in enumerate(K.TINTE):
    tav[:, i * px:(i + 1) * px] = np.round(np.array(colore) * 255)
    orm[:, i * px:(i + 1) * px] = (255, round(ruv * 255), met * 255)
Image.fromarray(tav).save(lavoro / "accessori-colore.png")
Image.fromarray(orm).save(lavoro / "accessori-orm.png")

# un solo pezzo per materiale in ogni nodo
for n_ in nodi:
    uniti = {}
    for p in n_["pezzi"]:
        uniti.setdefault(p["materiale"], []).append(p)
    n_["pezzi"] = [{"materiale": m, **{k: np.concatenate([q[k] for q in ps]) for k in ("P", "N", "U", "V", "W") if k in ps[0]}} for m, ps in sorted(uniti.items())]
glb.scrivi(lavoro / "seahawk-completo.glb", nodi, MATERIALI)
detto("triangoli:", sum(len(p["P"]) // 3 for n_ in nodi for p in n_["pezzi"]))
