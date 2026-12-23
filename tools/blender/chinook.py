"""Completa il Chinook già diviso in parti: forme arrotondate, oblò e porta veri, rotori con i piatti oscillanti, carrelli, ganci,
cabina di pilotaggio, luci; poi cuoce ombre di contatto, spigoli consumati e sporco. La livrea resta quella dell'originale.
Uso: python tools/blender/chinook.py parti.glb cartella-di-lavoro   (lo lancia `npm run modelli`)
Coordinate: metri dall'origine dell'elicottero, X destra, Y alto, muso verso -Z."""
import os
import sys
from pathlib import Path

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

import curve
import forme as F
import pezzi as K
import pilota
import plancia
from officina import Officina, albero, tocca

ingresso, lavoro = Path(sys.argv[1]), Path(sys.argv[2])
MATERIALI = ["vernice", "cabina", "abitacolo", "fodera", "pale", "vetro", "pilota", "meccanica", "lente", "plancia"]
VERNICE, CABINA, ABITACOLO, FODERA, PALE, VETRO, PILOTA, MECCANICA, LENTE, PLANCIA = range(10)
# materiali dell'originale: 0 vetri, 1 disegno grande, 2-3-6 fodera imbottita, 4-5-7 metallo dei rotori
off = Officina(ingresso, lavoro, "ch47", MATERIALI, (VERNICE, CABINA, ABITACOLO, FODERA, PALE, MECCANICA, PLANCIA))
detto = off.detto
# colori in più, solo per il Chinook: il verde è quello della sua vernice
K.aggiungi_tinte([("oliva", (0.262, 0.272, 0.176), 0.74, 0), ("brunito", (0.30, 0.235, 0.18), 0.42, 1), ("calore", (0.30, 0.22, 0.165), 0.45, 1),
                  ("lavorato", (0.27, 0.27, 0.262), 0.46, 1), ("fuliggine", (0.075, 0.068, 0.062), 0.8, 0), ("cromo", (0.70, 0.71, 0.72), 0.16, 1), ("tela_scura", (0.115, 0.12, 0.10), 0.92, 0), ("cintura", (0.30, 0.29, 0.22), 0.88, 0)])

# metallo scaldato dai gas: chiaro vicino al motore, poi paglia, bruno e nero di fuliggine all'uscita
K.SFUMATURE["calore"] = [(0, (0.46, 0.44, 0.41), 0.36, 1), (0.22, (0.41, 0.335, 0.24), 0.38, 1), (0.48, (0.30, 0.22, 0.16), 0.44, 1), (0.72, (0.195, 0.155, 0.135), 0.52, 0.9), (1, (0.075, 0.066, 0.06), 0.8, 0.3)]


# ------------------------------------------------------------------ attrezzi per lavorare sui pezzi staccati
def cil(a, b, r, tinta, lati=16, smusso=None):
    """Cilindro: gli smussi solo se si vedono."""
    return K.cilindro(a, b, r, tinta, lati, 0 if r < 0.024 else smusso)


def sca(centro, mezzi, tinta, smusso=0.003, assi=None):
    return K.scatola(centro, mezzi, tinta, 0 if smusso <= 0.005 else smusso, assi)


def dado(p, v, r, alto, tinta="acciaio", lati=6):
    """Testa di bullone o rivetto: solo ciò che spunta."""
    return K.tornito(p, np.asarray(p) + np.asarray(v) * alto, [(0, r), (1, r * 0.85), (1, 0)], tinta, lati)


def unisci(pz):
    pz = [p for p in pz if len(p["P"])]
    return {k: np.concatenate([p[k] for p in pz]) for k in ("P", "N", "U")}


def scegli(g, quali):
    q = np.repeat(quali, 3)
    return {k: g[k][q] for k in ("P", "N", "U")}


class Pezzi:
    """Triangoli di un nodo dell'originale divisi in isole, da togliere o spostare per posizione."""

    def __init__(self, nome):
        self.g, m = [], []
        for p, q, n in off.triangoli_mondo(nome):
            self.g.append({"P": q, "N": n, "U": p["U"]})
            m.append(np.full(len(q) // 3, p["materiale"]))
        self.g, self.m = unisci(self.g), np.concatenate(m)
        _, v = np.unique(np.round(self.g["P"] / 0.0015).astype(np.int64), axis=0, return_inverse=True)
        t = v.reshape(-1, 3)
        n = v.max() + 1
        _, c = connected_components(coo_matrix((np.ones(len(t) * 2), (np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]])), shape=(n, n)), directed=False)
        self.isola = np.unique(c[t[:, 0]], return_inverse=True)[1]
        T = self.g["P"].reshape(-1, 3, 3)
        k = self.isola.max() + 1
        self.lo, self.hi = np.full((k, 3), np.inf), np.full((k, 3), -np.inf)
        np.minimum.at(self.lo, self.isola, T.min(1))
        np.maximum.at(self.hi, self.isola, T.max(1))
        self.quanti = np.bincount(self.isola)

    def dentro(self, x0, x1, y0, y1, z0, z1, tri=None):
        """Isole tutte dentro una scatola (e, se dato, con quel numero di triangoli)."""
        ok = ((self.lo >= (x0, y0, z0)) & (self.hi <= (x1, y1, z1))).all(1)
        if tri is not None:
            ok &= np.isin(self.quanti, tri)
        return np.flatnonzero(ok)

    def prendi(self, isole):
        """Toglie le isole e le restituisce (vanno rimesse da chi le vuole tenere)."""
        q = np.isin(self.isola, isole)
        preso = scegli(self.g, q)
        self.togli_triangoli(q)
        return preso

    def rimetti(self, g, m):
        """Rimette un pezzo modificato, come isola nuova."""
        k = len(g["P"]) // 3
        self.g, self.m = unisci([self.g, g]), np.r_[self.m, np.full(k, m)]
        self.isola = np.r_[self.isola, np.full(k, len(self.lo))]
        self.lo, self.hi, self.quanti = np.vstack([self.lo, g["P"].min(0)]), np.vstack([self.hi, g["P"].max(0)]), np.r_[self.quanti, k]

    def togli_triangoli(self, q):
        self.g, self.m, self.isola = scegli(self.g, ~q), self.m[~q], self.isola[~q]


def taglia_piano(g, n, d, dove="P"):
    """Tiene la parte di lamiera con n·p >= d; con dove="U" il taglio segue il disegno della texture (pixel dell'originale)."""
    n = np.asarray(n, float)
    X = np.concatenate([g["P"], g["N"], g["U"]], 1).reshape(-1, 3, 8)
    s = (X[..., :3] if dove == "P" else X[..., 6:] % 1 * 2048) @ n - d
    fuori = [X[(s >= 0).all(1)]]
    for t, q in zip(X[(s < 0).any(1) & (s >= 0).any(1)], s[(s < 0).any(1) & (s >= 0).any(1)]):
        poli = []
        for i in range(3):
            a, b, qa, qb = t[i], t[(i + 1) % 3], q[i], q[(i + 1) % 3]
            if qa >= 0:
                poli.append(a)
            if (qa >= 0) != (qb >= 0):
                poli.append(a + (b - a) * qa / (qa - qb))
        fuori.append(np.array([[poli[0], poli[i], poli[i + 1]] for i in range(1, len(poli) - 1)]))
    x = np.concatenate(fuori).reshape(-1, 8)
    return {"P": x[:, :3], "N": x[:, 3:6], "U": x[:, 6:]}


def via(*nomi):
    """Toglie dei nodi dell'originale: i pezzi nuovi li ricreano con perni migliori."""
    tolti = {n["nome"] for n in off.nodi if n["nome"] in nomi or any(n["padre"] == k for k in nomi)}
    off.nodi = [n for n in off.nodi if n["nome"] not in tolti]
    for n in tolti:
        off.per_nome.pop(n)
        off.mondo.pop(n)


def tutti(inizio):
    return [n["nome"] for n in off.nodi if n["nome"].startswith(inizio) and not n["nome"].endswith("_mesh")]


via(*tutti("mozzo_"), *tutti("pala_"), *tutti("ruota_"), *tutti("ammort_"), *tutti("cloche_"), *tutti("collettivo_"))
C = Pezzi("corpo")
off.per_nome["corpo_mesh"]["pezzi"] = []

# ------------------------------------------------------------------ 1. cosa si toglie perché viene rifatto
OBLO = [(s, z, y) for s in (1, -1) for z, y in ((-2.89, 0.375), (-1.05, 0.305), (0.785, 0.235), (2.69, 0.165))]
C.prendi(C.dentro(-1.44, 1.44, -0.12, 0.72, -5.0, 3.0, tri=36))  # oblò opachi
sedili = C.prendi(np.r_[C.dentro(-1.04, -0.32, -0.7, 0.52, -6.56, -5.55), C.dentro(0.32, 1.03, -0.7, 0.52, -6.56, -5.55)])
C.prendi(C.dentro(-0.96, 0.96, -0.63, 0.03, -6.85, -6.5))  # cloche, pedali, collettivi
for s in (1, -1):
    x = sorted((s * 1.33, s * 1.76))
    for z0, z1 in ((-2.23, -1.97), (4.5, 4.78)):
        C.prendi(C.dentro(x[0], x[1], -1.70, -0.90, z0, z1))
C.prendi(C.dentro(-0.06, 0.06, -1.65, -1.1, -0.4, 2.0))  # ganci appena accennati

# schienali della truppa più bassi, come i veri: prima coprivano gli oblò
alti = np.r_[C.dentro(-1.06, -0.94, -0.6, 0.8, -3.75, 3.7), C.dentro(0.94, 1.06, -0.6, 0.8, -3.75, 3.7)]
GIU = 0.58
for i in alti:
    q = np.isin(C.isola, i)
    lo, hi = C.lo[i], C.hi[i]
    if not q.any() or hi[1] < 0.4 or hi[1] - lo[1] < 0.2:
        continue
    m = C.m[q][0]
    g = C.prendi([i])
    if hi[1] - lo[1] > 0.6:
        g = taglia_piano(g, (0, 1, 0), lo[1] + GIU)
    g["P"] = g["P"] - (0, GIU, 0)
    C.rimetti(g, m)

# ------------------------------------------------------------------ 2. fuori e dentro
TRI = C.g["P"].reshape(-1, 3, 3)
TUTTO = albero(C.g["P"])
from mathutils import Vector


def quanto_cielo(P, N, raggi=36):
    """Frazione di raggi che escono all'aperto partendo da ogni triangolo."""
    g = np.random.default_rng(5)
    d = g.normal(size=(raggi, 3))
    d /= np.linalg.norm(d, axis=1)[:, None]
    esce = np.zeros(len(P))
    for i, (p, n) in enumerate(zip(P, N)):
        o = p + n * 0.004
        for v in d:
            v = v if v @ n > 0 else -v
            if TUTTO.ray_cast(Vector(o), Vector(v), 9.0)[0] is None:
                esce[i] += 1
    return esce / raggi


nt = np.cross(TRI[:, 1] - TRI[:, 0], TRI[:, 2] - TRI[:, 0])
nt /= np.maximum(np.linalg.norm(nt, axis=1), 1e-12)[:, None]
verso = np.sign(np.einsum("ij,ij->i", nt, C.g["N"].reshape(-1, 3, 3).sum(1)))[:, None]
centri = TRI.mean(1)
cielo = quanto_cielo(centri, nt * verso)
# il vano è un tubo aperto dietro: chi vede poco cielo ed è dentro la sagoma sta all'interno
sagoma = (np.abs(centri[:, 0]) < 1.36) & (centri[:, 1] > -1.12) & (centri[:, 1] < 1.62) & (centri[:, 2] > -7.6) & (centri[:, 2] < 7.7)
dentro = sagoma & (cielo < 0.16)
davanti = sagoma & (centri[:, 2] < -5.12)
verso_centro = np.einsum("ij,ij->i", nt * verso, np.stack([-centri[:, 0], 0.3 - centri[:, 1], np.clip(centri[:, 2], -6.6, 99) - centri[:, 2]], 1)) > 0
dentro |= davanti & verso_centro & (cielo < 0.62)
dentro |= sagoma & (centri[:, 2] > 3.7) & verso_centro & (np.abs(centri[:, 0]) < 1.33) & (cielo < 0.6)
detto(f"dentro {dentro.sum()}, fuori {(~dentro).sum()} triangoli")
cabina = dentro & (centri[:, 2] < -5.12)
imbottito = np.isin(C.m, (2, 3))

# ------------------------------------------------------------------ 3. porta anteriore destra
uv = C.g["U"].reshape(-1, 3, 2) % 1 * 2048
porta = (C.m == 1) & (uv[..., 0] > 325).all(1) & (uv[..., 0] < 549).all(1) & (uv[..., 1] > 1622).all(1) & (uv[..., 1] < 1752).all(1) & (centri[:, 0] > 1.2) & ~dentro
if porta.sum() != 12:
    raise ValueError(f"porta: attesi 12 triangoli, trovati {porta.sum()}")
# i bordi delle due metà sono quelli dipinti nella texture (in pixel dell'originale: u = altezza, v = lungo la fusoliera)
ANTA, META, SPACCO = (1635.5, 1741.5), (334.5, 424.5, 545.0), scegli(C.g, porta)
ritaglia = lambda g, *tagli: [g := taglia_piano(g, n_, d_, "U") for n_, d_ in tagli][-1]
colonna = ritaglia(SPACCO, ((0, 1), ANTA[0]), ((0, -1), -ANTA[1]))
PORTA = {"porta_ant_dx": ritaglia(colonna, ((1, 0), META[0]), ((-1, 0), -META[1])), "porta_ant_dx_alta": ritaglia(colonna, ((1, 0), META[1]), ((-1, 0), -META[2]))}
TELAIO = unisci([ritaglia(SPACCO, ((0, -1), -ANTA[0])), ritaglia(SPACCO, ((0, 1), ANTA[1])), ritaglia(colonna, ((-1, 0), -META[0])), ritaglia(colonna, ((1, 0), META[2]))])
PZ, PY = (-5.135, -4.318), (-0.672, 0.985)  # luce del vano porta
SPACCO_Y = 0.069  # dove si dividono le due metà
# la faccia interna della porta è un disegno sulla parete: si taglia come quella esterna e segue le due metà. L'originale ne ha due strati, ne basta uno
parete = dentro & (centri[:, 0] > 1.2) & (centri[:, 2] < -4.2) & (centri[:, 2] > -5.3) & (uv[..., 0] > 1030).all(1) & (uv[..., 0] < 1256).all(1) & (uv[..., 1] > 855).all(1) & (uv[..., 1] < 982).all(1)
primo = parete & np.isin(np.round(uv[..., 0]), (1034, 1204, 1243, 1250, 1254)).all(1)
if primo.sum() != 8:
    raise ValueError(f"porta, faccia interna: attesi 8 triangoli, trovati {primo.sum()}")
foglio = scegli(C.g, primo)
striscia = taglia_piano(taglia_piano(foglio, (0, 0, 1), PZ[0]), (0, 0, -1), -PZ[1])
DENTRO_PORTA = {"porta_ant_dx": taglia_piano(taglia_piano(striscia, (0, 1, 0), PY[0]), (0, -1, 0), -SPACCO_Y), "porta_ant_dx_alta": taglia_piano(taglia_piano(striscia, (0, 1, 0), SPACCO_Y), (0, -1, 0), -PY[1])}
PARETE = unisci([taglia_piano(foglio, (0, 0, -1), -PZ[0]), taglia_piano(foglio, (0, 0, 1), PZ[1]), taglia_piano(striscia, (0, -1, 0), -PY[0]), taglia_piano(striscia, (0, 1, 0), PY[1])])
# maniglie, chiavistelli e gradino disegnati in rilievo sulla porta si muovono con lei
MANIGLIE = {k: np.isin(C.isola, C.dentro(1.17, 1.32, y0, y1, -5.06, -4.32)) & dentro for k, y0, y1 in (("porta_ant_dx", -0.47, 0.09), ("porta_ant_dx_alta", 0.80, 0.90))}
dentro_porta = parete | MANIGLIE["porta_ant_dx"] | MANIGLIE["porta_ant_dx_alta"]

# ------------------------------------------------------------------ 4. forme arrotondate
CURVA = dict(tolleranza=0.0055, massimo=0.045, giri=3)
# i pezzetti sottili (sonde, antenne, maniglie) restano com'erano: gonfiandoli perderebbero la forma
lati_ = np.sort(C.hi - C.lo, axis=1)
minuti = ((lati_[:, 0] < 0.05) | (lati_[:, 1] < 0.12))[C.isola]
fuori_tutto = ~dentro & ~porta & ~imbottito
# cruscotto, visiera, consolle, pannello sul soffitto e pavimento dei piloti: stesse superfici, disegno nuovo e nitido (plancia.py)
isole_ = [i for i in range(len(C.lo)) for lo, hi in (((-0.953, -0.678, -7.654), (0.933, 0.474, -5.624)), ((-0.963, 0.272, -6.852), (0.943, 0.523, -6.588)), ((-1.192, -0.703, -6.433), (1.171, -0.499, -5.892)), ((-0.348, 1.020, -6.711), (0.331, 1.446, -5.882))) if np.abs(np.r_[C.lo[i] - lo, C.hi[i] - hi]).max() < 0.06]
if len(isole_) != 4:
    raise ValueError(f"cruscotto: attesi 4 pezzi, trovati {len(isole_)}")
cruscotto_ = np.isin(C.isola, isole_)
fuori_tutto &= ~cruscotto_
nt = np.cross(*(C.g["P"].reshape(-1, 3, 3)[:, k] - C.g["P"].reshape(-1, 3, 3)[:, 0] for k in (1, 2)))
nt /= np.linalg.norm(nt, axis=1, keepdims=True) + 1e-12
nt *= np.sign(np.einsum("ij,ij->i", nt, C.g["N"].reshape(-1, 3, 3).sum(1)))[:, None]
grande = np.isin(C.isola, [i for i in isole_ if C.lo[i][1] < -0.6 and C.hi[i][1] > 0])
facce = {"pannello": grande & (nt[:, 2] > 0.9) & (nt[:, 1] > 0.2) & (nt[:, 1] < 0.36) & (centri[:, 2] < -6.55), "consolle": grande & (nt[:, 1] > 0.3) & (np.abs(nt[:, 0]) < 0.1) & (centri[:, 2] > -6.55), "soffitto": cruscotto_ & (centri[:, 1] > 0.6) & (nt[:, 1] < -0.4) & (np.abs(nt[:, 0]) < 0.1), "pavimento": np.isin(C.isola, [i for i in isole_ if C.hi[i][1] < 0])}
if [int(q_.sum()) for q_ in facce.values()] != [22, 8, 6, 9]:
    raise ValueError(f"cruscotto: facce inattese {[int(q_.sum()) for q_ in facce.values()]}")
esterno = unisci([curve.arrotonda(scegli(C.g, fuori_tutto & ~minuti), **CURVA), scegli(C.g, fuori_tutto & minuti), TELAIO])
interno = {CABINA: unisci([scegli(C.g, dentro & ~cabina & ~imbottito & ~dentro_porta), PARETE]), ABITACOLO: scegli(C.g, cabina & ~imbottito & ~cruscotto_), FODERA: scegli(C.g, imbottito)}
interno[ABITACOLO] = curve.arrotonda(interno[ABITACOLO], tolleranza=0.006, massimo=0.03, giri=2)
fianchi = curve.arrotonda(scegli(C.g, cruscotto_ & ~np.any(list(facce.values()), axis=0)), tolleranza=0.006, massimo=0.03, giri=2)
interno[PLANCIA] = unisci([{**g_, "U": plancia.mappa(z_, g_["P"], g_["N"])} for z_, g_ in (*((k, scegli(C.g, q_)) for k, q_ in facce.items()), (None, fianchi))])
detto("fusoliera:", {k: len(v["P"]) // 3 for k, v in {"esterno": esterno, **interno}.items()})

# ------------------------------------------------------------------ 5. oblò: fori veri, guarnizione di gomma, vetro bombato
RO = 0.222


def fuori_da(g, s):
    return g["P"].reshape(-1, 3, 3)[..., 0].min(1) * s > 0.9 if s > 0 else g["P"].reshape(-1, 3, 3)[..., 0].max(1) < -0.9


def piano(g, s, z, y, r, da):
    """Centro e normale della lamiera attorno a un oblò, toccandola con otto raggi. `da` = lato da cui si guarda."""
    a = albero(g["P"])
    q = np.array([tocca((da, y + r * np.sin(t), z + r * np.cos(t)), (np.sign(s * 1.0) * (1 if abs(da) < 1.2 else -1), 0, 0), a)[0] for t in np.arange(8) * np.pi / 4])
    c = q.mean(0)
    n = np.linalg.svd(q - c)[2][2]
    return c, n * np.sign(n[0]) * s


def oblo(nodo, s, z, y, lamiera, foderato, bombato=False):
    c, n = piano(lamiera, s, z, y, 0.262, s * 3)
    prof = 0.075
    if foderato is not None:
        ci, _ = piano(foderato, s, z, y, 0.262, s * 0.75)
        prof = float((c - ci) @ n)
    anello = lambda *p, tinta="gomma", lati=26: K.tornito(c, c + n, p, tinta, lati)
    pz = [anello((-0.006, 0.272), (0.007, 0.268), (0.0115, 0.254), (0.007, 0.236), (-0.02, RO - 0.002)),
          anello((-0.02, RO - 0.002), (-prof, RO + 0.004), tinta="nero"),
          K.tornito(c - n * prof, c - n * prof - n, [(0.0, RO + 0.004), (0.008, RO + 0.012), (0.006, 0.272), (-0.004, 0.276)], "nero", 26)]
    x, y_, _ = K._base(n)
    for t in np.arange(12) * np.pi / 6 + 0.26:
        p = c + (np.cos(t) * x + np.sin(t) * y_) * 0.2555 + n * 0.0112
        pz.append(dado(p, n, 0.006, 0.0035, lati=5))
    mec(nodo, *pz)
    if not bombato:
        g = K.cupola(c - n * 0.012, n, RO, 0.014, lati=26, anelli=2)
        off.metti(nodo if nodo != "corpo" else "vetri", {**g, "U": np.zeros((len(g["P"]), 2))}, VETRO)


def mec(nodo, *pezzi):
    off.metti(nodo, K.somma(*pezzi), MECCANICA)


# vetri dell'originale: ogni finestra ha due lastre, resta quella esterna
G = Pezzi("vetri")
tieni = []
for i in range(len(G.lo)):
    diag = lambda k: np.linalg.norm(G.hi[k] - G.lo[k])
    doppi = [k for k in range(len(G.lo)) if k != i and np.abs(G.lo[k] - G.lo[i]).max() < 0.03 and np.abs(G.hi[k] - G.hi[i]).max() < 0.03]
    fuori_ = lambda k: np.abs(np.r_[G.lo[k] - (0, 0.3, -5.9), G.hi[k] - (0, 0.3, -5.9)]).sum()
    if all(fuori_(i) > fuori_(k) or (fuori_(i) == fuori_(k) and i < k) for k in doppi):
        tieni.append(i)
detto(f"vetri: {len(tieni)} lastre su {len(G.lo)}")
tieni = np.setdiff1d(tieni, G.dentro(1.2, 1.45, 0.18, 0.72, -5.0, -4.45))  # il vetro della porta è suo
# via anche i dischi degli oblò, che hanno già il vetro nuovo, e la lastra interna del finestrino a sinistra: due riflessi uno sull'altro facevano un velo grigio
misura_ = G.hi - G.lo
disco = (misura_[:, 0] < 0.05) & (np.abs(misura_[:, 1] - 0.45) < 0.03) & (np.abs(misura_[:, 2] - 0.45) < 0.03) & (np.abs(G.lo[:, 0]) > 1.3)
tieni = np.setdiff1d(tieni, np.r_[np.flatnonzero(disco), G.dentro(-1.31, -1.24, 0.0, 0.9, -5.25, -4.2)])
detto('vetri tenuti:', len(tieni))
vetri = curve.arrotonda(scegli(G.g, np.isin(G.isola, tieni)), tolleranza=0.003, massimo=0.010, giri=2)
via("vetri")
off.nodo("vetri")
off.metti("vetri", vetri, VETRO)

for s, z, y in OBLO:
    oblo("corpo", s, z, y, scegli(esterno, fuori_da(esterno, s)), scegli(interno[FODERA], fuori_da(interno[FODERA], s)), bombato=z == 0.785)
for s, z, y in OBLO:
    esterno = curve.buca(esterno, (z, y), 0.243, lati=20, vicino=fuori_da(esterno, s))
    interno[FODERA] = curve.buca(interno[FODERA], (z, y), 0.247, lati=16, vicino=fuori_da(interno[FODERA], s))
off.nodo("porta_ant_dx", perno=(1.366, PY[0] + 0.004, -4.727), extra={"mobile": True, "asse": [0, 0, 1]})
off.nodo("porta_ant_dx_alta", perno=(0.55, 0.33, -4.727), extra={"mobile": True, "asse": [0, 0, 1]})
oblo("porta_ant_dx_alta", 1, -4.72, 0.463, PORTA["porta_ant_dx_alta"], DENTRO_PORTA["porta_ant_dx_alta"])
PORTA["porta_ant_dx_alta"] = curve.buca(PORTA["porta_ant_dx_alta"], (-4.72, 0.463), 0.243)
DENTRO_PORTA["porta_ant_dx_alta"] = curve.buca(DENTRO_PORTA["porta_ant_dx_alta"], (-4.72, 0.463), 0.243, lati=20)
for nome, g in PORTA.items():
    off.metti(nome, g, VERNICE)
    off.metti(nome, unisci([DENTRO_PORTA[nome], scegli(C.g, MANIGLIE[nome])]), CABINA)
# vano della porta nella fodera
f = interno[FODERA]
lato = f["P"].reshape(-1, 3, 3)[..., 0].min(1) > 0.95
fianco, resto = scegli(f, lato), scegli(f, ~lato)
parti_ = [taglia_piano(fianco, (0, 0, 1), PZ[1]), taglia_piano(fianco, (0, 0, -1), -PZ[0])]
mezzo = taglia_piano(taglia_piano(fianco, (0, 0, -1), -PZ[1]), (0, 0, 1), PZ[0])
parti_ += [taglia_piano(mezzo, (0, 1, 0), PY[1]), taglia_piano(mezzo, (0, -1, 0), -PY[0])]
interno[FODERA] = unisci([resto, *parti_])

off.metti("corpo", esterno, VERNICE)
for m, g in interno.items():
    off.metti("corpo", g, m)

# ------------------------------------------------------------------ 6. rampa: fuori verniciata, dentro come il vano
R = Pezzi("rampa")
off.per_nome["rampa_mesh"]["pezzi"] = []
TR = R.g["P"].reshape(-1, 3, 3)
nr = R.g["N"].reshape(-1, 3, 3).mean(1)
sotto = nr[:, 1] < -0.2
# le due passerelle in fondo si ripiegano sulla rampa: aperte come nel modello, da chiusa sporgerebbero dalla coda
fondo_ = np.isin(R.isola, R.dentro(-0.8, 0.8, -2.0, -1.5, 6.4, 8.4))
assert fondo_.sum() == 30, fondo_.sum()
off.nodo("rampa_alette", "rampa", (0, -1.538, 6.578), {"mobile": True, "asse": [1, 0, 0]})
for nodo_, quali_ in (("rampa", ~fondo_), ("rampa_alette", fondo_)):
    off.metti(nodo_, scegli(R.g, quali_ & sotto & (R.m == 1)), VERNICE)
    off.metti(nodo_, scegli(R.g, quali_ & ~sotto & (R.m == 1)), CABINA)
    off.metti(nodo_, scegli(R.g, quali_ & (R.m != 1)), FODERA)
CERNIERA = np.array([0, -1.113, 3.96])
bordi = []
for s in (1, -1):
    # martinetti idraulici e cerniere ai lati della rampa
    bordi += [cil(CERNIERA + (s * 1.0, 0, 0), CERNIERA + (s * 1.16, 0, 0), 0.034, "acciaio", 14), cil(CERNIERA + (s * 0.32, 0, 0), CERNIERA + (s * 0.46, 0, 0), 0.034, "acciaio", 14)]
mec("rampa", *bordi)

# ------------------------------------------------------------------ 7. rotori: mozzo a tre bracci, cerniere, pale con profilo alare, piatto oscillante con le aste
ROTORI = {"ant": (np.array([-0.024, 2.763, -5.809]), 1, (40, 160, 280)), "post": (np.array([0.002, 3.837, 5.95]), -1, (80, 200, 320))}
RAGGIO, CORDA = 9.15, 0.813
E1 = 0.285  # cerniera di battimento: la pala si alza e si abbassa qui (deve essere uguale a CONFIG.rotori.battimento.ch47)
ASTA = (0.42, 0.27)  # estremità del braccetto di passo: lungo la pala e verso il bordo d'attacco


def gira_y(g, gradi, centro=(0, 0, 0), specchia=False):
    """Ruota attorno all'asse verticale: 0 = verso il muso, positivo verso destra. `specchia` = per il rotore che gira al contrario."""
    P, N, U = (np.array(g[k], float) for k in ("P", "N", "U"))
    if specchia:
        P, N = P * (-1, 1, 1), N * (-1, 1, 1)
        P, N, U = (x.reshape(-1, 3, x.shape[1])[:, ::-1].reshape(-1, x.shape[1]) for x in (P, N, U))
    a = -np.radians(gradi)
    M = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    return {"P": P @ M.T + centro, "N": N @ M.T, "U": U}


def L_(s, y, t):
    """Punto della pala tipo (rotore antiorario, pala verso il muso): s lungo la pala, y in alto, t verso il bordo d'attacco."""
    return np.array([-t, y, -s], float)


def pala_tipo():
    """Superficie della pala: attacco tondo che diventa profilo alare, svergolata e un po' cadente perché ferma."""
    n = 11
    fi = np.r_[np.linspace(np.pi, 0, n), np.linspace(0, -np.pi, n)[1:]]  # dal bordo d'uscita sopra, al bordo d'attacco, al bordo d'uscita sotto
    st = np.r_[1.02, 1.2, 1.42, 1.6, 1.78, 1.96, 2.14, 2.32, 2.7, 3.3, 4.0, 4.8, 5.6, 6.4, 7.2, 7.9, 8.5, 8.9, 9.08, RAGGIO]
    P, U = [], []
    for r in st:
        w = F.gradino(np.array(r), 1.45, 2.3)
        spess = np.interp(r, [2.3, 6, 9.15], [0.125, 0.105, 0.085])
        xc = (1 - np.cos(fi)) / 2
        t_ = 5 * spess * (0.2969 * np.sqrt(xc) - 0.126 * xc - 0.3516 * xc ** 2 + 0.2843 * xc ** 3 - 0.1015 * xc ** 4) + 0.003
        ala = np.stack([CORDA * (0.25 - xc), CORDA * (t_ * np.sign(np.sin(fi) + 1e-9) + 0.018 * 4 * xc * (1 - xc))], 1)
        tondo = np.stack([0.078 * np.cos(fi), 0.070 * np.sin(fi)], 1)
        q = tondo * (1 - w) + ala * w
        if r == RAGGIO:
            q = q * (0.97, 0.35) + (0, 0.004)
        a = np.radians((3.5 - 12 * (r / RAGGIO - 0.75)) * w)
        t, y = q[:, 0] * np.cos(a) - q[:, 1] * np.sin(a), q[:, 0] * np.sin(a) + q[:, 1] * np.cos(a)
        cade = 0.012 - 0.0076 * max(r - 0.9, 0) ** 2
        P.append(np.stack([-t, y + cade, np.full(len(t), -r)], 1))
        c_ = (0.25 * CORDA - q[:, 0]) / CORDA
        U.append(np.stack([np.clip(c_, 0, 1) * 0.98 + 0.01, np.full(len(t), r / RAGGIO * 0.99)], 1))  # texture sua: larga una corda, lunga una pala
    P, U = np.array(P), np.array(U)
    # normali morbide dalla griglia; il bordo d'uscita resta vivo
    ds, df = np.gradient(P, axis=0), np.gradient(P, axis=1)
    N = np.cross(df, ds)
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    if N[10, n // 2, 1] < 0:
        N = -N
    pz = []
    for i in range(len(st) - 1):
        for k in range(len(fi) - 1):
            q = [(i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)]
            pz += [q[0], q[1], q[2], q[0], q[2], q[3]]
    ii = np.array(pz)
    g = {"P": P[ii[:, 0], ii[:, 1]], "N": N[ii[:, 0], ii[:, 1]], "U": U[ii[:, 0], ii[:, 1]]}
    # punta chiusa
    c = P[-1].mean(0)
    for k in range(len(fi) - 1):
        for v, u in ((c, U[-1].mean(0)), (P[-1, k], U[-1, k]), (P[-1, k + 1], U[-1, k + 1])):
            g["P"], g["N"], g["U"] = np.vstack([g["P"], v]), np.vstack([g["N"], (0, 0, -1)]), np.vstack([g["U"], u])
    t = g["P"].reshape(-1, 3, 3)
    m = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    ok = np.linalg.norm(m, axis=1) > 1e-9
    gira = np.einsum("ij,ij->i", m, g["N"].reshape(-1, 3, 3).sum(1)) < 0
    for k in "PNU":
        x = g[k].reshape(-1, 3, g[k].shape[1])
        x[gira] = x[gira][:, ::-1]
        g[k] = x[ok].reshape(-1, x.shape[2])
    return g


def braccio_tipo():
    """Tutto ciò che sta tra il mozzo e la pala e si muove con lei: manicotto del passo, braccetto, cerniera verticale con i serbatoi d'olio, smorzatore."""
    s0 = 0.92
    pz = [
        sca(L_(0.345, 0, 0), (0.052, 0.058, 0.09), "lavorato", 0.012),
        K.tornito(L_(0.40, 0, 0), L_(0.80, 0, 0), [(0, 0.05), (0, 0.108), (0.05, 0.116), (0.16, 0.116), (0.18, 0.096), (0.55, 0.096), (0.60, 0.114), (0.70, 0.114), (0.72, 0.09), (1, 0.082)], "oliva", 16),
        # forcella che abbraccia la cerniera verticale
        *[sca(L_(0.875, y, 0), (0.078, 0.022, 0.105), "lavorato", 0.012) for y in (0.075, -0.075)],
        K.tornito(L_(s0, -0.205, 0), L_(s0, 0.235, 0), [(0, 0), (0, 0.05), (0.03, 0.062), (0.22, 0.062), (0.24, 0.05), (0.74, 0.05), (0.74, 0.088), (0.755, 0.092), (0.95, 0.092), (0.985, 0.078), (1, 0)], "oliva", 16),
        cil(L_(s0, 0.235, 0), L_(s0, 0.255, 0), 0.026, "lavorato", 12),
        K.anello(L_(s0, 0.135, 0), (0, 1, 0), 0.0925, 0.005, "lavorato", passi=16, lati=3),
        # radice della pala
        sca(L_(0.965, 0, 0), (0.092, 0.050, 0.085), "lavorato", 0.018),
        K.tornito(L_(1.02, 0, 0), L_(1.16, 0.008, 0), [(0, 0.05), (0, 0.092), (0.25, 0.096), (0.8, 0.096), (1, 0.078)], "nero", 16),
        # braccetto del passo con lo snodo
        K.tubo(K.curva([L_(0.54, 0.0, 0.08), L_(0.50, 0.004, 0.17), L_(ASTA[0], 0.0, ASTA[1])], 3), 0.028, "oliva", 8),
        cil(L_(ASTA[0], -0.03, ASTA[1]), L_(ASTA[0], 0.032, ASTA[1]), 0.030, "lavorato", 12, 0),
        # smorzatore del ritardo, sul lato del bordo d'uscita
        cil(L_(0.50, 0.012, -0.175), L_(0.86, 0.012, -0.195), 0.040, "oliva", 14),
        cil(L_(0.86, 0.012, -0.195), L_(1.09, 0.012, -0.175), 0.017, "cromo", 10),
        sca(L_(0.50, 0.012, -0.135), (0.032, 0.026, 0.06), "lavorato", 0),
        sca(L_(1.10, 0.012, -0.13), (0.026, 0.024, 0.066), "lavorato", 0),
        # tubicino dell'olio
        K.tubo(K.curva([L_(0.62, 0.10, 0.03), L_(0.68, 0.15, 0.04), L_(0.78, 0.165, 0.05), L_(0.85, 0.15, 0.045)], 2), 0.006, "gomma", 5),
    ]
    for a in np.arange(8) * np.pi / 4:
        for s_ in (0.415,):
            c = L_(s_, 0.092 * np.sin(a), 0.092 * np.cos(a))
            pz.append(dado(c + L_(-0.0, 0, 0), L_(-1, 0, 0), 0.009, 0.018))
    return K.somma(*pz)


def mozzo_tipo():
    pz = [
        K.tornito((0, -0.40, 0), (0, 0.13, 0), [(0, 0.085), (0.5, 0.085), (0.52, 0.12), (0.62, 0.155), (0.70, 0.185), (0.90, 0.185), (0.94, 0.165), (0.94, 0.10), (1, 0.095), (1, 0)], "lavorato", 24),
        K.tornito((0, 0.13, 0), (0, 0.165, 0), [(0, 0.075), (0.7, 0.072), (1, 0.05), (1, 0)], "oliva", 18),
    ]
    for a in np.arange(12) * np.pi / 6:
        c = np.array([0.135 * np.cos(a), 0.095, 0.135 * np.sin(a)])
        pz.append(dado(c, (0, 1, 0), 0.012, 0.022))
    base = K.somma(*pz)
    braccio = K.somma(
        *[sca(L_(0.225, 0, t), (0.034, 0.062, 0.12), "lavorato", 0.014) for t in (0.128, -0.128)],
        # perno orizzontale con i coperchi
        *[K.tornito(L_(E1, 0, t * 0.09), L_(E1, 0, t * 0.215), [(0, 0.045), (0, 0.075), (0.5, 0.078), (0.55, 0.062), (0.92, 0.058), (1, 0.040), (1, 0)], "oliva", 16) for t in (1, -1)],
        cil(L_(E1, 0, -0.1), L_(E1, 0, 0.1), 0.040, "lavorato", 16))
    return base, braccio


def piatto_tipo():
    """Anello girevole con tre orecchie e le aste che salgono ai braccetti del passo (altezze dal centro del rotore)."""
    y = PIATTO
    pz = [K.tornito((0, y - 0.022, 0), (0, y + 0.022, 0), [(0, 0.215), (0, 0.300), (0.15, 0.316), (0.85, 0.316), (1, 0.300), (1, 0.215), (0, 0.215)], "lavorato", 30),
          K.tornito((0, y - 0.030, 0), (0, y + 0.030, 0), [(0, 0.170), (0, 0.205), (1, 0.205), (1, 0.170)], "oliva", 24)]
    orecchia = K.somma(
        sca((L_(ASTA[0], y, ASTA[1]) * 0.80 * (1, 0, 1)) + (0, y, 0), (0.030, 0.016, 0.085), "lavorato", 0.008, assi=_assi_verso(L_(ASTA[0], 0, ASTA[1]))),
        cil(L_(ASTA[0], y - 0.028, ASTA[1]), L_(ASTA[0], y + 0.026, ASTA[1]), 0.028, "lavorato", 12, 0),
        K.tornito(L_(ASTA[0], y + 0.02, ASTA[1]), L_(ASTA[0], -0.028, ASTA[1]), [(0, 0.010), (0.12, 0.012), (0.18, 0.019), (0.82, 0.019), (0.88, 0.012), (1, 0.010)], "acciaio", 10),
        cil(L_(ASTA[0], y + 0.045, ASTA[1]), L_(ASTA[0], y + 0.060, ASTA[1]), 0.021, "lavorato", 6, 0.002))
    return K.somma(*pz), orecchia


def _assi_verso(v):
    v = np.asarray(v, float) / np.linalg.norm(v)
    return np.stack([np.cross((0, 1, 0), v), (0, 1, 0), v])


PIATTO = -0.222
PALA, BRACCIO, (MOZZO, MOZZO_B), (ANELLO, ORECCHIA) = pala_tipo(), braccio_tipo(), mozzo_tipo(), piatto_tipo()
detto("pala:", len(PALA["P"]) // 3, "braccio:", len(BRACCIO["P"]) // 3, "mozzo:", (len(MOZZO["P"]) + 3 * len(MOZZO_B["P"])) // 3, "piatto:", (len(ANELLO["P"]) + 3 * len(ORECCHIA["P"])) // 3)
COPIE = []  # pezzi uguali tra loro: si cuociono una volta sola e poi si copiano con la loro seconda mappa
for r, (c, senso, gradi) in ROTORI.items():
    s = senso < 0
    off.nodo(f"mozzo_{r}", perno=c, extra={"mobile": True, "asse": [0, 1, 0]})
    off.metti(f"mozzo_{r}", gira_y(MOZZO, 0, c, s), MECCANICA)
    for g in gradi:
        off.metti(f"mozzo_{r}", gira_y(MOZZO_B, g, c, s), MECCANICA)
    off.nodo(f"piatto_{r}", f"mozzo_{r}", c + (0, PIATTO, 0), {"mobile": True, "asse": [1, 0, 0]})
    off.metti(f"piatto_{r}", gira_y(ANELLO, 0, c, s), MECCANICA)
    for g in gradi:
        off.metti(f"piatto_{r}", gira_y(ORECCHIA, g, c, s), MECCANICA)
    for k, g in enumerate(gradi, 1):
        a = np.radians(g)
        off.nodo(f"pala_{r}_{k}", f"mozzo_{r}", c, {"mobile": True, "asse": [0, 0, 1], "direzione": [float(np.sin(a)), 0.0, float(-np.cos(a))]})
        COPIE.append((f"pala_{r}_{k}", lambda q, g=g, c=c, s=s: gira_y(q, g, c, s), s))
    # manicotto di gomma a soffietto tra il collare e il piatto, fermo
    y0 = -0.36
    soff = [(0, 0.235)] + [(0.15 + 0.7 * i / 4, 0.225 if i % 2 else 0.200) for i in range(5)] + [(1, 0.19), (1, 0.09)]
    mec("corpo", K.tornito(c + (0, y0, 0), c + (0, PIATTO - 0.036, 0), soff, "gomma", 22))
primo = COPIE[0]
off.metti(primo[0], primo[1](PALA), PALE)
off.metti(primo[0], primo[1](BRACCIO), MECCANICA)

# ------------------------------------------------------------------ 8. ruote e carrelli
CC, AU, AV = np.array([0.8403, 0.1813]), np.array([-0.1379, -0.0325]), np.array([-0.0325, 0.1378])  # dove sta la ruota dipinta nella texture


def ruota(c, r, lato, mezza=0.083):
    """Pneumatico e cerchio torniti; il disegno (cerchio verde coi fori) è quello originale. `lato` = da che parte sta la faccia bella."""
    k = r / 0.3242
    faccia = [(0.044, 0.0), (0.043, 0.034), (0.022, 0.060), (0.020, 0.115), (0.052, 0.158), (0.064, 0.180), (0.081, 0.215), (0.082, 0.252), (0.068, 0.293), (0.046, 0.314)]
    solchi = [(0.046, 0.314), (0.036, 0.3242), (0.032, 0.317), (0.027, 0.3242), (0.004, 0.3242), (0.0, 0.316)]
    prof = [(x * mezza / 0.083, q * k, 0) for x, q in faccia] + [(x * mezza / 0.083, q * k, 1) for x, q in solchi]
    retro = [(0.030, 0.0), (0.030, 0.150), (0.064, 0.180), (0.081, 0.215), (0.082, 0.252), (0.068, 0.293), (0.046, 0.314)]  # la faccia dal lato del freno è più semplice
    prof += [(-x * mezza / 0.083, q * k, 1) for x, q in reversed(solchi)] + [(-x * mezza / 0.083, q * k, 0) for x, q in reversed(retro)]
    n = 24
    a = np.arange(n + 1) * 2 * np.pi / n
    pz = {"P": [], "N": [], "U": []}
    for (x0, r0, z0), (x1, r1, z1) in zip(prof, prof[1:]):
        if z0 != z1 or abs(x0 - x1) + abs(r0 - r1) < 1e-6:
            continue
        nn = np.array([(r1 - r0), -(x1 - x0)])
        nn = nn / np.linalg.norm(nn)
        q = np.array([[(x, rr * np.cos(t), rr * np.sin(t)) for t in a] for x, rr in ((x0, r0), (x1, r1))])
        m = np.array([(nn[0], nn[1] * np.cos(t), nn[1] * np.sin(t)) for t in a])
        for i in range(n):
            v = [(0, i), (0, i + 1), (1, i + 1), (1, i)]
            for t3 in ((0, 1, 2), (0, 2, 3)):
                P3 = np.array([q[v[j]] for j in t3])
                g = np.cross(P3[1] - P3[0], P3[2] - P3[0])
                if np.linalg.norm(g) < 1e-9:
                    continue
                ordine = t3 if g @ m[i] > 0 else t3[::-1]
                for j in ordine:
                    p, w = q[v[j]], v[j][1]
                    pz["P"].append(p), pz["N"].append(m[w])
                    if z0:  # battistrada: la striscia di gomma scura
                        pz["U"].append((0.07 + 0.024 * (w % 12), 0.418 + 0.08 * p[0]))
                    else:
                        pz["U"].append(CC + (AU * p[2] * (1 if x0 > 0 else -1) + AV * p[1]) / k * (0.99 if q[v[j]][0] else 1))
    P, N = np.array(pz["P"]) * (lato, 1, 1), np.array(pz["N"]) * (lato, 1, 1)
    U = np.array(pz["U"])
    if lato < 0:
        P, N, U = (x.reshape(-1, 3, x.shape[1])[:, ::-1].reshape(-1, x.shape[1]) for x in (P, N, U))
    return {"P": P + c, "N": N, "U": U}


def normali_morbide(g, angolo=35):
    """Normali medie dove i pezzi si raccordano senza spigolo."""
    t = g["P"].reshape(-1, 3, 3)
    m = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    _, v = np.unique(np.round(g["P"], 5), axis=0, return_inverse=True)
    f = np.repeat(m, 3, 0)
    fu = f / np.maximum(np.linalg.norm(f, axis=1), 1e-12)[:, None]
    o = np.argsort(v, kind="stable")
    ini = np.r_[0, np.flatnonzero(np.diff(v[o])) + 1, len(o)]
    N = np.empty_like(g["N"])
    c = np.cos(np.radians(angolo))
    for a, b in zip(ini, ini[1:]):
        q = o[a:b]
        w = (fu[q] @ fu[q].T) > c
        N[q] = w @ f[q]
    return {**g, "N": N / np.maximum(np.linalg.norm(N, axis=1), 1e-12)[:, None]}


FUORI = albero(esterno["P"])
RUOTE = {"ant_sx": (-1, np.array([-1.558, -1.566, -2.103]), 0.355), "ant_dx": (1, np.array([1.573, -1.566, -2.103]), 0.355),
         "post_sx": (-1, np.array([-1.612, -1.581, 4.632]), 0.341), "post_dx": (1, np.array([1.642, -1.581, 4.632]), 0.341)}
for nome, (s, c, r) in RUOTE.items():
    davanti = nome.startswith("ant")
    off.nodo(f"ruota_{nome}", perno=c, extra={"mobile": True, "asse": [1, 0, 0]})
    off.nodo(f"ammort_{nome}", perno=(c[0], -1.0, c[2]), extra={"mobile": True, "asse": [1, 0, 0]})
    if davanti:
        g = unisci([ruota(c + (s * 0.163, 0, 0), r, s), ruota(c - (s * 0.163, 0, 0), r, -s)])
        g0 = c  # gamba tra le due ruote
    else:
        g = ruota(c, r, s)
        g0 = c - (s * 0.175, 0, 0)
    off.metti(f"ruota_{nome}", normali_morbide(g), VERNICE)
    # cilindro fisso: dalla pancia in giù
    alto = tocca((g0[0], -3, g0[2]), (0, 1, 0), FUORI)[0][1]
    y1 = alto - (0.115 if davanti else 0.17)
    mec("corpo",
        K.tornito((g0[0], alto + 0.05, g0[2]), (g0[0], y1, g0[2]), [(0, 0.085), (0.55, 0.085), (0.56, 0.066), (0.86, 0.066), (0.87, 0.076), (1, 0.074), (1, 0.040)], "oliva", 16),
        sca((g0[0], alto - 0.004, g0[2]), (0.105, 0.014, 0.125), "oliva", 0.006),
        *[dado((g0[0] + a * 0.083, alto - 0.018, g0[2] + b * 0.1), (0, -1, 0), 0.011, 0.012) for a in (1, -1) for b in (1, -1)])
    b_ = f"ammort_{nome}"
    asse = np.array([1.0, 0, 0])
    collo = np.array([g0[0], y1 - 0.02, g0[2]])
    dietro = -1 if davanti else 1  # il compasso sta sul lato libero
    ginocchio = np.array([g0[0], (y1 + c[1]) / 2 + 0.02, g0[2] + dietro * 0.165])
    piede = np.array([g0[0], c[1] + 0.075, g0[2] + dietro * 0.055])
    pz = [
        cil((g0[0], y1 + 0.13, g0[2]), (g0[0], c[1] + 0.06, g0[2]), 0.043, "cromo", 16, 0),
        K.tornito((g0[0], y1 - 0.045, g0[2]), (g0[0], y1 + 0.004, g0[2]), [(0, 0.044), (0, 0.060), (0.2, 0.066), (0.8, 0.066), (1, 0.060)], "oliva", 16),
        K.tornito((g0[0], c[1] + 0.115, g0[2]), (g0[0], c[1] - 0.065, g0[2]), [(0, 0.044), (0, 0.056), (0.25, 0.064), (0.8, 0.066), (1, 0.05), (1, 0)], "oliva", 16),
        # compasso: due bracci a V che impediscono alla ruota di girare su sé stessa
        *[K.tubo([collo + (a * 0.036, -0.005, dietro * 0.05), ginocchio + (a * 0.012, 0, 0)], 0.0135, "oliva", 6) for a in (1, -1)],
        *[K.tubo([ginocchio + (a * 0.012, 0, 0), piede + (a * 0.036, 0, 0)], 0.0135, "oliva", 6) for a in (1, -1)],
        cil(ginocchio - asse * 0.032, ginocchio + asse * 0.032, 0.018, "acciaio", 12),
        cil(collo + (-0.05, -0.005, dietro * 0.055), collo + (0.05, -0.005, dietro * 0.055), 0.016, "acciaio", 10),
        cil(piede - asse * 0.05, piede + asse * 0.05, 0.016, "acciaio", 10),
        # tubo del freno
        K.tubo(K.curva([(g0[0] + 0.05, y1 - 0.02, g0[2] - dietro * 0.045), (g0[0] + 0.075, y1 - 0.13, g0[2] - dietro * 0.075), (g0[0] + 0.065, c[1] + 0.14, g0[2] - dietro * 0.07), (g0[0] + 0.045, c[1] + 0.04, g0[2] - dietro * 0.05)], 3), 0.007, "gomma", 5)]
    if davanti:
        pz += [cil(c - asse * 0.20, c + asse * 0.20, 0.034, "acciaio", 18)]
        pz += [cil(c + asse * (a * 0.070), c + asse * (a * 0.115), 0.118, "nero", 20, 0.008) for a in (1, -1)]
    else:
        pz += [cil(g0, c + asse * s * 0.04, 0.036, "acciaio", 18), cil(c - asse * s * 0.105, c - asse * s * 0.060, 0.120, "nero", 20, 0.008)]
    off.metti(b_, K.somma(*pz), MECCANICA)
detto("carrelli fatti")

# ------------------------------------------------------------------ 9. scarichi dei motori: doppia parete, cono interno, metallo brunito dal calore
for s, cx in ((1, 1.222), (-1, -1.214)):
    c = np.array([cx, 1.352, 5.33])
    v = lambda dz: c + (0, 0, dz)
    tubo_ = K.tornito(v(0.0), v(0.432), [(z / 0.432, r) for z, r in ((0.02, 0.290), (0.055, 0.284), (0.13, 0.280), (0.24, 0.280), (0.33, 0.284), (0.40, 0.290), (0.432, 0.294))], "calore", 24)
    tubo_["U"][:, 1] = np.clip((tubo_["P"][:, 2] - c[2] - 0.02) / 0.412, 0.02, 0.98)
    pz = [K.tornito(v(-0.05), v(0.02), [(0, 0.283), (1, 0.290)], "oliva", 24), tubo_]
    pz += [K.tornito(v(0.432), v(0.0), [(0, 0.294), (0, 0.279), (0.4, 0.266), (1, 0.255)], "fuliggine", 24), K.tornito(v(0.0), v(0.006), [(0, 0.27), (1, 0.05)], "fuliggine", 24),
           K.anello(v(0.06), (0, 0, 1), 0.286, 0.009, "acciaio", passi=24, lati=4), K.anello(v(0.425), (0, 0, 1), 0.291, 0.008, "brunito", passi=24, lati=4),
           K.tornito(v(0.02), v(0.36), [(0, 0.125), (0.25, 0.130), (0.6, 0.10), (1, 0.0)], "brunito", 18)]
    for a in np.arange(5) * 2 * np.pi / 5 + 0.3:
        d = np.array([np.cos(a), np.sin(a), 0])
        pz.append(sca(v(0.10) + d * 0.19, (0.075, 0.008, 0.055), "brunito", 0.004, np.stack([d, np.cross((0, 0, 1), d), (0, 0, 1)])))
    for a in np.arange(16) * np.pi / 8:
        d = np.array([np.cos(a), np.sin(a), 0])
        pz.append(dado(v(0.012) + d * 0.290, d, 0.008, 0.009))
    mec("corpo", *pz)

# ------------------------------------------------------------------ 10. tre ganci sotto la pancia
def gancio(z, scala_, corpo):
    y = tocca((0, -3, z), (0, 1, 0), FUORI)[0][1]
    k = scala_
    p = lambda a, b, d: np.array([a * k, y - b * k, z + d * k])
    unc = K.curva([p(0, 0.20, 0), p(0, 0.25, 0.006), p(0, 0.30, 0.052), p(0, 0.365, 0.052), p(0, 0.405, 0.0), p(0, 0.385, -0.055), p(0, 0.335, -0.070)], 3)
    pz = [sca(p(0, 0.004, 0), (0.12 * k, 0.010 * k, 0.17 * k), "oliva", 0.004), *[sca(p(a * 0.060, 0.055, 0), (0.012 * k, 0.05 * k, 0.05 * k), "oliva", 0.006) for a in (1, -1)],
          cil(p(-0.085, 0.075, 0), p(0.085, 0.075, 0), 0.020 * k, "acciaio", 14), sca(p(0, 0.135, 0), (0.042 * k, 0.07 * k, 0.058 * k), "nero", 0.012),
          K.tornito(p(0, 0.19, 0), p(0, 0.235, 0), [(0, 0), (0, 0.040 * k), (0.8, 0.036 * k), (1, 0.026 * k)], "acciaio", 16),
          K.tubo(unc, 0.0235 * k, "acciaio", 8), K.tubo([p(0, 0.225, -0.022), p(0, 0.335, -0.066)], 0.010 * k, "giallo", 6),
          K.tubo(K.curva([p(0.05, 0.11, 0.03), p(0.09, 0.09, 0.09), p(0.08, 0.03, 0.14), p(0.07, 0.0, 0.15)], 3), 0.007 * k, "gomma", 5)]
    mec("corpo", *pz)
    return p(0, 0.375, 0)


gancio(-2.15, 0.62, "corpo")
gancio(2.05, 0.62, "corpo")
PUNTO_GANCIO = gancio(0.0, 0.95, "corpo")
off.nodo("punto_gancio", perno=PUNTO_GANCIO)
off.nodo("cam_gancio", perno=(0.0, PUNTO_GANCIO[1] + 0.32, -0.55))

# ------------------------------------------------------------------ 11. porta anteriore destra: metà bassa con i gradini, metà alta che scorre sotto il tetto
XP = 1.366
spess = 0.055
P0 = lambda y, z, d=0.0: np.array([np.interp(y, [-0.735, 0.217, 0.534, 0.82, 0.995], [1.365, 1.364, 1.355, 1.307, 1.262]) - d, y, z])
zc, zl = (PZ[0] + PZ[1]) / 2, (PZ[1] - PZ[0]) / 2 - 0.03
mec("porta_ant_dx", sca(P0(-0.305, zc, 0.034), (0.018, 0.345, zl - 0.01), "grigio", 0.008),
    *[sca(P0(y, zc, 0.085), (0.052, 0.013, zl * 0.62), "alluminio", 0.004) for y in (-0.50, -0.29, -0.08)],
    *[sca(P0(y, zc, 0.140), (0.004, 0.022, zl * 0.62), "giallo", 0.002) for y in (-0.50, -0.29, -0.08)],
    *[sca(P0(-0.305, zc + a * zl * 0.70, 0.075), (0.040, 0.30, 0.010), "alluminio", 0.004) for a in (1, -1)],
    *[cil((XP - 0.012, PY[0] + 0.004, zc + a * 0.30 - 0.05), (XP - 0.012, PY[0] + 0.004, zc + a * 0.30 + 0.05), 0.017, "acciaio", 12) for a in (1, -1)],
    *[K.tubo(K.curva([P0(0.02, zc + a * (zl - 0.03), 0.05), P0(-0.16, zc + a * (zl - 0.035), 0.075), P0(-0.42, zc + a * (zl - 0.03), 0.05)], 4), 0.0045, "acciaio", 6) for a in (1, -1)])
n_alta = [sca(P0(y, zc, 0.032), (0.014, 0.018, zl - 0.01), "grigio", 0.005) for y in (0.085, 0.80)]
for a in (1, -1):
    for ya, yb in ((0.085, 0.52), (0.52, 0.80)):
        d_ = P0(yb, 0) - P0(ya, 0)
        l_ = np.linalg.norm(d_)
        n_alta.append(sca((P0(ya, zc, 0.036) + P0(yb, zc, 0.036)) / 2 + (0, 0, a * (zl - 0.03)), (0.014, l_ / 2 + 0.01, 0.018), "grigio", 0.005, np.stack([np.cross(d_ / l_, (0, 0, 1)), d_ / l_, (0, 0, 1)])))
mec("porta_ant_dx_alta", *n_alta)
# cornice del vano: lamiera piegata e guarnizione
cornice = [P0(y, z, 0.055) for y, z in ((PY[0], PZ[0]), (0.22, PZ[0]), (0.534, PZ[0]), (0.82, PZ[0]), (PY[1], PZ[0]), (PY[1], PZ[1]), (0.82, PZ[1]), (0.534, PZ[1]), (0.22, PZ[1]), (PY[0], PZ[1]), (PY[0], PZ[0]))]
for a, b in zip(cornice, cornice[1:]):
    m, d = (a + b) / 2, b - a
    l = np.linalg.norm(d)
    d /= l
    e = np.cross(d, (1, 0, 0)) / np.linalg.norm(np.cross(d, (1, 0, 0)))
    # verso l'interno del vano
    mec("corpo", sca(m - e * np.sign(e @ (m - (m[0], 0.13, zc))) * -0.012, (l / 2 + 0.012, 0.042, 0.012), "grigio", 0.003, np.stack([d, np.cross(e, d), e])),
        K.tubo([a + (0.030, 0, 0), b + (0.030, 0, 0)], 0.006, "gomma", 5))
# guide sotto il tetto dove scorre la metà alta
mec("corpo", *[K.tubo(K.curva([P0(0.80, z, 0.07), P0(0.95, z, 0.10), (1.02, 1.12, z), (0.80, 1.20, z), (0.35, 1.235, z)], 3), 0.012, "alluminio", 6) for z in (PZ[0] - 0.02, PZ[1] + 0.02)])

# ------------------------------------------------------------------ 12. cabina di pilotaggio
SEDILI = (-0.675, 0.675)
OCCHI = np.array([0.0, 0.66, -5.90])
SPOSTA = OCCHI - (0, 0.13, -2.64)  # da dov'è disegnato il pilota al suo posto qui
bacino = np.add(pilota.BACINO, SPOSTA)
PAVIMENTO = -0.60


def sedile(x):
    """Sedile corazzato: vasca, cuscini, fianchi, poggiatesta, cinture, colonne e guide."""
    q = lambda a, y, z: np.array([x + a, bacino[1] + y, bacino[2] + z])
    incl = np.radians(13)
    assi = np.stack([(1, 0, 0), (0, np.cos(incl), np.sin(incl)), (0, -np.sin(incl), np.cos(incl))])
    schiena = lambda a, h, d: q(a, -0.10, 0.155) + assi[1] * h + assi[2] * d
    pz = [sca(q(0, -0.150, -0.13), (0.225, 0.040, 0.235), "tela_scura", 0.022), sca(q(0, -0.205, -0.12), (0.255, 0.022, 0.265), "nero", 0.010),
          sca(schiena(0, 0.32, 0.0), (0.215, 0.33, 0.034), "tela_scura", 0.022, assi), sca(schiena(0, 0.36, 0.05), (0.262, 0.44, 0.018), "nero", 0.010, assi),
          sca(schiena(0, 0.755, -0.008), (0.135, 0.075, 0.040), "tela_scura", 0.024, assi)]
    for s in (1, -1):
        pz += [sca(schiena(s * 0.258, 0.34, -0.055), (0.012, 0.40, 0.085), "nero", 0.008, assi), sca(q(s * 0.258, -0.12, -0.11), (0.012, 0.085, 0.24), "nero", 0.008),
               K.tubo([schiena(s * 0.17, 0.80, 0.085), (x + s * 0.17, PAVIMENTO, bacino[2] + 0.33)], 0.018, "grigio", 10), K.tubo([q(s * 0.17, -0.22, -0.30), (x + s * 0.17, PAVIMENTO, bacino[2] - 0.28)], 0.015, "grigio", 8),
               sca((x + s * 0.17, PAVIMENTO + 0.012, bacino[2]), (0.022, 0.014, 0.42), "grigio", 0.004),
               sca(schiena(s * 0.085, 0.44, -0.038), (0.022, 0.21, 0.003), "cintura", 0.001, assi)]
    return K.somma(*pz)


for x in SEDILI:
    mec("corpo", sedile(x))
pilota.costruisci(lavoro, (4500, 2350))
for k, x in ((1, SEDILI[0]), (2, SEDILI[1])):
    sp = SPOSTA + (x, 0, 0)
    off.pilota(k, sp, PILOTA)
    off.collettivo(k, sp, MECCANICA)
    L = pilota.LEVA + sp
    mec("corpo", sca((L[0] + 0.012, (-0.735 + sp[1] + PAVIMENTO) / 2 - 0.02, -2.47 + sp[2] + 0.01), (0.030, (-0.735 + sp[1] - PAVIMENTO) / 2, 0.06), "nero", 0.006))
    # cloche: leva dal pavimento, impugnatura con i pulsanti
    I_ = pilota.IMPUGNATURA + sp
    perno = I_ + (-0.013, -0.427, -0.18)
    off.nodo(f"cloche_{k}", perno=perno, extra={"mobile": True, "asse": [1, 0, 0]})
    off.metti(f"cloche_{k}", K.somma(
        K.tubo(K.curva([perno, perno + (0, 0.14, -0.012), perno + (0.004, 0.27, 0.045), I_ + (0, -0.085, 0.006), I_ + (0, -0.05, 0)], 5), 0.0125, "nero", 10),
        K.tornito(I_ + (0, -0.06, 0.002), I_ + (0, 0.075, -0.012), [(0, 0.015), (0.08, 0.021), (0.5, 0.0185), (0.8, 0.021), (0.92, 0.023), (1, 0.014), (1, 0)], "gomma", 16),
        sca(I_ + (0, 0.068, -0.004), (0.021, 0.016, 0.022), "nero", 0.006), cil(I_ + (-0.008, 0.08, 0.004), I_ + (-0.008, 0.092, 0.004), 0.0055, "alluminio", 8), cil(I_ + (0.010, 0.078, 0.01), I_ + (0.010, 0.088, 0.01), 0.0055, "rosso", 6),
        sca(I_ + (0, 0.02, -0.028), (0.006, 0.014, 0.006), "nero", 0.002)), MECCANICA)
    mec("corpo", K.tornito((perno[0], PAVIMENTO, perno[2]), perno + (0, 0.055, 0), [(0, 0.09), (0.12, 0.085), (0.2, 0.05), (0.72, 0.048), (0.76, 0.060), (0.86, 0.045), (1, 0.017)], "gomma", 14))
    # pedali
    for lato, s in (("dx", 1), ("sx", -1)):
        c = np.array([x + s * 0.082, -0.668 + sp[1], -3.3 + sp[2]])
        pp = c + (0, -0.115, -0.115)
        off.nodo(f"pedale_{k}_{lato}", perno=pp, extra={"mobile": True, "asse": [1, 0, 0]})
        incl = np.radians(38)
        assi = np.stack([(1, 0, 0), (0, np.cos(incl), np.sin(incl)), (0, -np.sin(incl), np.cos(incl))])
        cp = c + (0, -0.018, -0.062)
        off.metti(f"pedale_{k}_{lato}", K.somma(sca(cp, (0.052, 0.088, 0.007), "alluminio", 0.003, assi), *[sca(cp + assi[1] * h + assi[2] * 0.009, (0.046, 0.005, 0.004), "gomma", 0.001, assi) for h in (-0.05, -0.018, 0.014, 0.046)],
                  *[K.tubo([pp + (a * 0.03, 0, 0), cp - assi[2] * 0.006 + (a * 0.03, 0.01, 0)], 0.009, "nero", 8) for a in (1, -1)]), MECCANICA)
        mec("corpo", cil(pp - (0.055, 0, 0), pp + (0.055, 0, 0), 0.014, "acciaio", 10), sca(((pp[0]), (pp[1] + PAVIMENTO) / 2, pp[2] - 0.004), (0.014, (pp[1] - PAVIMENTO) / 2 + 0.01, 0.022), "nero", 0.004))
    # poggiapiedi inclinato: prima i piedi stavano per aria
    mec("corpo", sca((x, -0.735 + sp[1] - 0.045, -3.16 + sp[2]), (0.20, 0.010, 0.17), "nero", 0.004), *[K.tubo([(x + a * 0.17, -0.78 + sp[1], -3.05 + sp[2] + b * 0.0), (x + a * 0.17, PAVIMENTO, -3.05 + sp[2])], 0.012, "alluminio", 8) for a in (1, -1) for b in (0,)])
# levette, manopole e leve dei motori in rilievo, dove il disegno le aspetta
pz = []
for zona, x_, y_, tipo in plancia.disegna(lavoro / "ch47-plancia.png"):
    p, n = plancia.nel_mondo(zona, x_, y_)
    lungo_ = np.cross((1, 0, 0), n) * (-1 if zona == "soffitto" else 1)
    if tipo == "manopola":
        pz.append(dado(p, n, 0.0092, 0.015, "nero", 6))
    elif tipo == "leva":
        pz += [sca(p + n * 0.030, (0.004, 0.004, 0.032), "alluminio", 0, np.stack([(1, 0, 0), lungo_, n])), dado(p + n * 0.055, n, 0.013, 0.022, "gomma", 6)]
    else:
        v = n + lungo_ * (0.45 if tipo == "su" else -0.45)
        pz.append(K.tornito(p, p + v / np.linalg.norm(v) * 0.021, [(0, 0.0034), (1, 0)], "alluminio", 3))
mec("corpo", *pz)
detto("cruscotto disegnato,", len(pz), "comandi in rilievo")
off.nodo("cam_pilota", perno=(SEDILI[1], OCCHI[1], OCCHI[2]))

# ------------------------------------------------------------------ 13. luci e tergicristalli
TUTTI = albero(np.concatenate([esterno["P"], *[g["P"] for g in PORTA.values()]]))
for nome, s in (("luce_rossa", -1), ("luce_verde", 1)):
    p, _ = tocca((s * 4, -0.62, -3.35), (-s, 0, 0), TUTTI)
    off.lampada(nome, p, (s, 0, 0), 0.036, 0.048, MECCANICA, LENTE)
p, _ = tocca((0, 1.15, 12), (0, 0, -1), TUTTI)
off.lampada("luce_bianca", p, (0, 0, 1), 0.026, 0.036, MECCANICA, LENTE)
p, _ = tocca((0, 6, 7.05), (0, -1, 0), TUTTI)
off.lampada("luce_anticoll_1", p, (0, 1, 0), 0.055, 0.095, MECCANICA, LENTE)
p, _ = tocca((0, -3, 3.0), (0, 1, 0), TUTTI)
off.lampada("luce_anticoll_2", p, (0, -1, 0), 0.055, 0.088, MECCANICA, LENTE)
off.faro(tocca((0.0, -3, -4.35), (0, 1, 0), TUTTI)[0], MECCANICA, LENTE)
# plafoniere del vano: una lente per ognuna delle dodici lampade dell'originale
off.nodo("luce_vano", perno=(0, 1.0, -0.6))
off.metti("luce_vano", K.somma(*[K.cupola((s * 0.465, np.interp(z, [-3.51, 2.19], [1.158, 0.945]), z), (0, -1, 0), 0.047, 0.012, lati=12, anelli=2) for s in (1, -1) for z in (-3.51, -2.39, -1.24, -0.10, 1.05, 2.19)]), LENTE)
VETRI_ = albero(vetri["P"])
for s in (1, -1):
    # tergicristallo: perno sotto il parabrezza, braccio e spazzola appoggiata al vetro
    base = tocca((s * 0.42, 0.40, -9), (0, 0, 1), TUTTI)[0]
    punti = []
    for t in np.linspace(0, 1, 6):
        x, y = s * (0.36 + 0.10 * t), 0.56 + 0.33 * t
        punti.append(tocca((x, y, -9), (0, 0, 1), VETRI_)[0] + (0, 0.008, -0.014))
    mec("corpo", cil(base + (0, 0, 0.02), base + (0, 0.01, -0.035), 0.018, "nero", 12), K.tubo([base + (0, 0.004, -0.028), (punti[2] + punti[3]) / 2 + (0, 0.006, -0.022)], 0.006, "nero", 6), K.tubo(punti, 0.0065, "gomma", 4))
detto("pezzi nuovi fatti")
BOZZA = os.environ.get("BOZZA")

# ------------------------------------------------------------------ 14. seconda mappa e cottura
def raggruppa(nomi):
    """Pezzi che si fanno ombra tra loro: ciò che si muove sta da solo, altrimenti lascerebbe l'ombra stampata."""
    sole = [n for n in nomi if n != "corpo"]
    return [["corpo"]] + [[n] for n in sole]


if not BOZZA:
    pieno, p, n, occ, spigolo = off.cuoci(raggruppa)
# le altre cinque pale sono copie della prima, compresa la seconda mappa
prima = {q["materiale"]: q for q in off.per_nome[primo[0] + "_mesh"]["pezzi"]}
for nome, porta_, specchio in COPIE[1:]:
    for m, sagoma_ in ((PALE, PALA), (MECCANICA, BRACCIO)):
        g = porta_(sagoma_)
        if not BOZZA:
            v = prima[m]["V"]
            g["V"] = v.reshape(-1, 3, 2)[:, ::-1].reshape(-1, 2) if specchio else v
        off.metti(nome, g, m)

# ------------------------------------------------------------------ 15. sporco, usura e texture
if not BOZZA:
    rum = lambda passo, seme: F.a_blocchi(lambda q: F.rumore(q + seme, passo), p)
    g = F.gradino
    macchie = 0.5 + 0.5 * rum(0.11, 1.3) * 0.7 + 0.15 * rum(0.03, 7.1)
    usura = g(spigolo, 0.03, 0.2) * g(occ, 0.45, 0.8) * g(macchie, 0.38, 0.72)
    fessure = (1 - occ) ** 1.4 * 0.55
    colature = g(0.5 + 0.5 * rum((0.035, 0.5, 0.035), 3.7), 0.62, 0.95) * g(np.abs(n[:, 0]), 0.35, 0.8) * g(-p[:, 1], -1.2, 0.8) * 0.35
    strisce = g(0.5 + 0.5 * rum((0.05, 0.05, 0.75), 11.0), 0.5, 0.9)
    # olio e grasso attorno ai mozzi, che cola sui piloni
    olio = 0
    for c, _, _ in ROTORI.values():
        d = np.hypot(p[:, 0] - c[0], p[:, 2] - c[2])
        olio = olio + np.exp(-(d / 0.62) ** 2) * g(p[:, 1], c[1] - 0.75, c[1] - 0.25) * (0.25 + 0.55 * macchie) * 0.75
    # fuliggine dietro gli scarichi, sui fianchi del pilone
    fumo = np.exp(-(((np.abs(p[:, 0]) - 0.95) / 0.55) ** 2 + ((p[:, 1] - 1.30) / 0.42) ** 2)) * g(p[:, 2], 5.2, 5.9) * (1 - g(p[:, 2], 6.6, 8.2)) * (0.4 + 0.6 * strisce) * 0.4
    pancia = g(-n[:, 1], 0.3, 0.9) * g(-p[:, 1], 0.85, 1.15) * (0.25 + 0.45 * strisce) * 0.6
    bassi = g(-p[:, 1], 0.95, 1.6) * 0.35 * macchie
    # pavimento e rampa: impronte e polvere portate dentro
    dentro_ = (np.abs(p[:, 0]) < 1.15) & (p[:, 1] > -1.15) & (p[:, 1] < -0.8) & (n[:, 1] > 0.7)
    passi = dentro_ * (0.25 + 0.5 * macchie) * 0.7
    sporco = np.clip(1 - (1 - fessure) * (1 - colature) * (1 - np.clip(olio, 0, 0.8)) * (1 - fumo) * (1 - pancia) * (1 - bassi) * (1 - passi), 0, 1)
    off.maschera(pieno, occ, usura, sporco)

import ingrandisci
import texture
from PIL import Image
from scipy.ndimage import gaussian_filter

Image.MAX_IMAGE_PIXELS = None

for i, nome in ((0, "disegno"), (2, "fodera")):
    src = lavoro / f"ch47-{nome}-originale.png"
    fatta = lavoro / f"ch47-{nome}.png"
    if not (src.exists() and src.read_bytes() == off.immagini[off.j["textures"][i]["source"]] and fatta.exists()):
        src.write_bytes(off.immagini[off.j["textures"][i]["source"]])
        ingrandisci.raddoppia(src, fatta)
        detto(f"texture {nome} raddoppiata")


def vernice_pale(uscita, n=1024):
    """Vernice delle pale: la tinta è quella dell'originale; nastro metallico consumato sul bordo d'attacco, giunti e striature lungo la pala."""
    from io import BytesIO
    vecchia = np.asarray(Image.open(BytesIO(off.immagini[off.j["textures"][3]["source"]])).convert("RGB").resize((512, 512))).astype(float) / 255
    tinta = np.median(vecchia[:, 380:440].reshape(-1, 3), 0)
    g = np.random.default_rng(12)
    r, c = np.linspace(0, RAGGIO, n)[:, None], np.linspace(0, 1, n)[None]
    liscio = lambda a, su, giu: (lambda b: (b - b.mean()) / b.std())(gaussian_filter(a, (su, giu), mode="wrap"))
    strie, chiazze, grana = liscio(g.random((n, n)), 26, 1.6), liscio(g.random((n, n)), 34, 60), liscio(g.random((n, n)), 0.7, 0.7)
    im = tinta * (1 + 0.045 * strie + 0.075 * chiazze + 0.02 * grana)[..., None]
    # nastro contro l'erosione, dal secondo terzo della pala alla punta: bordo sfrangiato
    nastro = F.gradino(0.085 + 0.012 * strie + 0.004 * grana - c, 0, 0.006) * F.gradino(r, 2.6, 2.75)
    im = im * (1 - nastro[..., None]) + np.array([0.43, 0.43, 0.42]) * (1 + 0.10 * strie + 0.05 * grana)[..., None] * nastro[..., None]
    # giunti dei pannelli dietro il longherone, come nel disegno originale
    d = np.abs((r - 2.3) / 0.62 - np.round((r - 2.3) / 0.62)) * 0.62
    giunti = np.maximum((d < 0.0075) * (c > 0.36) * (r > 2.2), (np.abs(c - 0.36) < 0.0022) * (r > 2.2))
    im *= 1 - 0.42 * giunti[..., None]
    # olio e grasso che la forza centrifuga trascina verso l'esterno
    im *= 1 - (0.30 * np.exp(-np.maximum(r - 1.0, 0) / 0.8) * np.clip(0.6 + 0.4 * strie, 0, 1))[..., None]
    Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8)).save(uscita)


vernice_pale(lavoro / "ch47-pale.png")
if not BOZZA:
    for nome, forza, ruvido, contrasto in (("disegno", 0.7, 0.76, 0.18), ("fodera", 1.3, 0.86, 0.1), ("pale", 0.35, 0.86, 0.1), ("plancia", 0.45, 0.6, 0.15)):
        texture.dettaglio(lavoro / f"ch47-{nome}.png", None, lavoro / f"ch47-{nome}-dettaglio.png", forza, ruvido, contrasto)
        # il rilievo a metà grandezza: la differenza non si vede, e il file pesa un quarto
        rilievo = Image.open(lavoro / f"ch47-{nome}-dettaglio.png")
        lato_ = 1024 if nome == "plancia" else 2048
        if rilievo.width > lato_:
            rilievo.resize((lato_, lato_), Image.BOX).save(lavoro / f"ch47-{nome}-dettaglio.png")
off.tavolozza("ch47-accessori")
off.scrivi()
