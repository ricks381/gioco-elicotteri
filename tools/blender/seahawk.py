"""Completa il Seahawk già diviso in parti: vetri, finestrino del portellone, piloti, collettivi, verricello, luci, giunzione della coda,
poi cuoce ombre di contatto, spigoli consumati e sporco.
Uso: python tools/blender/seahawk.py parti.glb cartella-di-lavoro   (lo lancia `npm run modelli`)
Coordinate: metri dall'origine dell'elicottero, X destra, Y alto, muso verso -Z."""
import os
import sys
from pathlib import Path

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

import forme as F
import pezzi as K
import pilota
import texture
import vetri
from officina import Officina, albero, tocca

ingresso, lavoro = Path(sys.argv[1]), Path(sys.argv[2])
CABINA, ABITACOLO, VERNICE, VETRO, PILOTA, ACCESSORI, LENTE = range(7)
MATERIALI = ["cabina", "abitacolo", "vernice", "vetro", "pilota", "accessori", "lente"]
off = Officina(ingresso, lavoro, "seahawk", MATERIALI, (CABINA, ABITACOLO, VERNICE))
nodo, metti, triangoli_mondo, detto = off.nodo, off.metti, off.triangoli_mondo, off.detto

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
for k, x in ((1, -0.5), (2, 0.5)):
    off.pilota(k, (x, 0, 0), PILOTA)
    off.collettivo(k, (x, 0, 0), ACCESSORI)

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
TUTTI = albero(TUTTO)
CODA_ = albero(np.concatenate([p for nome in ("coda_pieghevole", "stabilizzatore") for _, p, _ in triangoli_mondo(nome)]))
for nome, s in (("luce_rossa", -1), ("luce_verde", 1)):
    p, _ = tocca((s * 3, -0.36, -2.0), (-s, 0, 0), TUTTI)
    off.lampada(nome, p, (s, 0, 0), 0.034, 0.045, ACCESSORI, LENTE)
p, _ = tocca((0, 2.16, 12), (0, 0, -1), CODA_)
off.lampada("luce_bianca", p, (0, 0, 1), 0.024, 0.035, ACCESSORI, LENTE, "coda_pieghevole")
p, _ = tocca((0, -3, 2.35), (0, 1, 0), TUTTI)
off.lampada("luce_anticoll_2", p, (0, -1, 0), 0.052, 0.085, ACCESSORI, LENTE)
nodo("luce_anticoll_1", "coda_pieghevole", (0, 2.41, 9.8))
# faro di atterraggio orientabile sotto il muso
off.faro(tocca((0.0, -3, -3.05), (0, 1, 0), TUTTI)[0], ACCESSORI, LENTE)

# punti di riferimento per le fasi successive
nodo("punto_gancio", perno=(0, tocca((0, -3, 0.0), (0, 1, 0), TUTTI)[0][1], 0.0))
nodo("cam_gancio", perno=(0, -1.02, -0.25))
nodo("cam_pilota", perno=(0.5, 0.13, -2.64))
detto("pezzi nuovi fatti")

# ------------------------------------------------------------------ 6. seconda mappa e cottura
CODA = ["coda_pieghevole", "stabilizzatore", "stab_sx", "stab_dx"]


def raggruppa(nomi):
    """Pezzi che si fanno ombra tra loro: ciò che si muove sta da solo, altrimenti lascerebbe l'ombra stampata."""
    rotore = [n for n in nomi if n.startswith(("mozzo_princ", "pala_")) and "coda" not in n]
    coda = [n for n in nomi if n == "mozzo_coda" or n.startswith("pala_coda")]
    sole = [n for n in nomi if n.startswith(("ruota", "pedale", "cloche", "portellone", "piatto", "verricello"))]
    gruppi = [CODA, rotore, coda] + [[n] for n in sole]
    return [[n for n in nomi if not any(n in g for g in gruppi)]] + gruppi


pieno, p, n, occ, spigolo = off.cuoci(raggruppa)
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
off.maschera(pieno, occ, usura, sporco)

# ------------------------------------------------------------------ 7. texture di dettaglio e file finale
for k, m in enumerate(off.j["materials"]):
    colore = off.j["textures"][m["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]
    lucido = colore - 1  # la mappa dei riflessi viene salvata subito prima del suo colore
    for i, nome in ((colore, "colore"), (lucido, "lucido")):
        (lavoro / f"seahawk-{MATERIALI[k]}-{nome}.png").write_bytes(off.immagini[i])
for nome, forza, ruvido, contrasto in (("vernice", 1.0, 0.74, 0.22), ("abitacolo", 0.9, 0.66, 0.25), ("cabina", 0.9, 0.78, 0.2)):
    texture.dettaglio(lavoro / f"seahawk-{nome}-colore.png", lavoro / f"seahawk-{nome}-lucido.png", lavoro / f"seahawk-{nome}-dettaglio.png", forza, ruvido, contrasto)
off.tavolozza()
off.scrivi()
