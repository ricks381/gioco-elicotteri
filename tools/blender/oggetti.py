"""Gli oggetti da sollevare: qui si costruiscono, uno per funzione. Li cuoce e li scrive carichi.py.
Origine a terra al centro dell'oggetto, muso verso -Z. Le misure devono restare uguali a quelle di src/loads/dati.ts."""
import math

import bpy
import numpy as np
from mathutils import Matrix
from PIL import Image, ImageDraw, ImageFont
from scipy.spatial import ConvexHull

import banco as M
from banco import Banco, giri

CARATTERE = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


class Officina:
    """Materiali comuni, fatti una volta sola, e cartelle dei pezzi scaricati."""

    def __init__(self, scaricati, lavoro):
        self.ph, self.lavoro, self._m = scaricati, lavoro, {}

    def mat(self, nome):
        if nome not in self._m:
            self._m[nome] = getattr(self, "_" + nome)()
        return self._m[nome]

    def scritta(self, nome, righe, larghezza, grandezza, spazio=1.25, allinea="left"):
        """Immagine con lettere bianche su nero; restituisce il file e il rapporto altezza/larghezza."""
        alto = int(len(righe) * grandezza * spazio + grandezza * 0.3)
        im = Image.new("L", (larghezza, alto), 0)
        d = ImageDraw.Draw(im)
        f = ImageFont.truetype(CARATTERE, grandezza)
        for i, r in enumerate(righe):
            x = 4 if allinea == "left" else (larghezza - d.textlength(r, f)) / 2
            d.text((x, i * grandezza * spazio), r, 255, f)
        file = self.lavoro / f"scritta-{nome}.png"
        im.save(file)
        return file, alto / larghezza

    # vernici
    def _verde(self):
        return M.vernice("verde", (0.075, 0.088, 0.050), 0.70, 0.9, 0.0, 0.62)

    def _verde_scuro(self):
        return M.vernice("verde_scuro", (0.040, 0.047, 0.030), 0.72, 0.8, 0.0, 0.7)

    def _telaio(self):
        return M.semplice("telaio", (0.022, 0.023, 0.022), 0.72, 0, 0.65, usura=0.35)

    def _gomma(self):
        return M.semplice("gomma", (0.020, 0.020, 0.021), 0.86, 0, 0.6, 0.012, 0.35)

    def _acciaio(self):
        return M.semplice("acciaio", (0.36, 0.36, 0.36), 0.42, 1, 0.25)

    def _ferro(self):
        return M.semplice("ferro", (0.10, 0.095, 0.09), 0.62, 0.6, 0.35, usura=0.6)

    def _zincato(self):
        return M.semplice("zincato", (0.42, 0.43, 0.43), 0.5, 0.8, 0.3)

    def _nero(self):
        return M.semplice("nero", (0.010, 0.010, 0.011), 0.85, 0, 0.15)

    def _vetro(self):
        return M.semplice("vetro", (0.012, 0.016, 0.018), 0.07, 0, 0.25, 0.3, 0.02)

    def _faro(self):
        return M.semplice("faro", (0.62, 0.64, 0.64), 0.12, 0, 0.1, 0.01, 0.4)

    def _fanale_rosso(self):
        return M.semplice("fanale_rosso", (0.32, 0.015, 0.012), 0.25, 0, 0.2, 0.008, 0.4)

    def _fanale_giallo(self):
        return M.semplice("fanale_giallo", (0.55, 0.20, 0.02), 0.25, 0, 0.2, 0.008, 0.4)

    def _giallo(self):
        return M.vernice("giallo", (0.60, 0.36, 0.025), 0.45, 1.3, 0.0, 0.0, (0.20, 0.19, 0.18))

    def _coperchio(self):
        return M.semplice("coperchio", (0.42, 0.030, 0.022), 0.8, 0, 0.2, 0.006, 0.4)

    def _corda(self):
        return M.filo("corda", (0.33, 0.265, 0.165), 0.92)

    def _fune(self):
        return M.filo("fune", (0.24, 0.235, 0.225), 0.5, 0.7)

    def _tela(self):
        k = M.Nodi("tela")
        c = k.mescola(0.7, (0.115, 0.118, 0.070), k.mescola(k.rampa(k.rumore(0.45, dettagli=6), 0.3, 0.7), (0.78, 0.78, 0.76), (1.2, 1.19, 1.12)), "MULTIPLY")
        alto = k.rampa(k.asse("y", True), 0.3, 1.0)
        c = k.mescola(k.per(alto, 0.30, k.rampa(k.rumore(0.3, (1, 1, 1), 7, 9), 0.35, 0.65)), c, (0.30, 0.27, 0.19))
        cole = k.rampa(k.rumore(0.06, (1, 8, 1), 5, 7), 0.5, 0.7)
        c = k.mescola(k.per(cole, 0.35), c, (0.045, 0.044, 0.030))
        c = k.mescola(k.rampa(k.ombra(0.15), 0.85, 0.3, 0, 0.75), c, (0.03, 0.03, 0.02))
        return k.fine(c, 0.93, 0, k.conto("ADD", k.per(k.rumore(0.09, (1, 2.2, 1), 6, 4), 1.2), k.per(k.rumore(0.006, dettagli=2), 0.12)), 0.5, 0.012)

    def _container(self):
        f, r = self.scritta("codice", ["ELIU  204815  6", "22G1"], 900, 84)
        g, q = self.scritta("pesi", ["MAX GR.   30.480 KG", "TARA          2.300 KG", "NETTO    28.180 KG", "CUBO        33,2 M³"], 720, 56)
        s = [(f, (0.62, 2.20, 3.03), 0.92, 0.92 * r, "+z"), (g, (0.62, 1.72, 3.03), 0.84, 0.84 * q, "+z"), (f, (0, 2.22, -3.03), 1.15, 1.15 * r, "-z"),
             (f, (1.22, 2.24, -1.9), 1.5, 1.5 * r, "+x"), (f, (-1.22, 2.24, 1.9), 1.5, 1.5 * r, "-x")]
        m = M.vernice("container", (0.50, 0.50, 0.49), 0.60, 1.2, 0.75, 0.45, (0.20, 0.09, 0.05), scritte=s, tinta=True)
        return m

    def _legno_cassa(self):
        return M.fotografico("legno_cassa", self.ph / "t/rough_wood", 1.0, chiaro=((0.15, 0.085, 0.040), (0.58, 0.40, 0.22)), asse=0.10)

    def _legno_scuro(self):
        return M.fotografico("legno_scuro", self.ph / "t/rough_wood", 1.0, (0.95, 0.80, 0.62))

    def _corteccia(self):
        k = M.Nodi("corteccia")
        im = [k.immagine(self.ph / f"t/pine_bark/{f}.jpg", None, f != "Diffuse", 1.0) for f in ("Diffuse", "Rough")]
        for i in im:
            i.inputs[0].links[0].from_node.inputs["Rotation"].default_value = (math.pi / 2, 0, 0)
        c = k.mescola(1.0, im[0].outputs[0], (1.15, 1.0, 0.88), "MULTIPLY")
        c = k.mescola(k.rampa(k.ombra(0.25), 0.8, 0.2, 0, 0.8), c, (0.02, 0.016, 0.012))
        g = k.n("ShaderNodeRGBToBW")
        k.metti(g.inputs[0], im[0].outputs[0])
        return k.fine(c, im[1].outputs[0], 0, g.outputs[0], 1.0, 0.014)

    def _taglio(self):
        """Testa segata di un tronco: anelli, spaccature e bordo di corteccia. Le coordinate del pezzo vanno da -1 a 1."""
        k = M.Nodi("taglio")
        u = k.n("ShaderNodeUVMap", uv_map="sua").outputs[0]
        l = k.n("ShaderNodeVectorMath", operation="LENGTH")
        k.metti(l.inputs[0], u)
        r = k.conto("ADD", l.outputs["Value"], k.conto("MULTIPLY_ADD", k.rumore(0.09, dettagli=3), 0.16, -0.08))
        anelli = k.conto("MULTIPLY_ADD", k.conto("SINE", k.conto("MULTIPLY", r, 95.0)), 0.5, 0.5)
        c = k.mescola(k.rampa(anelli, 0.25, 0.95), (0.56, 0.37, 0.19), (0.36, 0.205, 0.09))
        c = k.mescola(k.rampa(r, 0.62, 0.25), c, (0.34, 0.17, 0.075))
        c = k.mescola(k.rampa(k.rumore(0.05, (1, 1, 1), 8, 3), 0.45, 0.75, 0, 0.55), c, (0.16, 0.12, 0.085))
        c = k.mescola(k.rampa(r, 0.90, 0.955), c, (0.075, 0.050, 0.035))
        return k.fine(c, 0.85, 0, k.conto("ADD", k.per(anelli, 0.2), k.per(k.rumore(0.004, (1, 12, 1), 3), 0.8)), 0.6, 0.004)

    def _jet(self):
        def sopra(k):
            y = k.conto("ADD", k.asse("y"), k.conto("MULTIPLY_ADD", k.rumore(0.8, dettagli=2, seme=12), 0.14, -0.07))
            return k.conto("MAXIMUM", k.rampa(y, 1.84, 1.95), k.rampa(k.asse("y", True), 0.35, 0.6))

        def righe(k):
            def riga(v, passo, sposta=0.0, w=0.009):
                f = k.conto("PINGPONG", k.conto("ADD", v, 50.0 + sposta), passo / 2)
                return k.rampa(f, w, w * 0.4)
            z, x, y = k.asse("z"), k.conto("ABSOLUTE", k.asse("x")), k.asse("y")
            ala = k.rampa(x, 0.78, 0.80)
            coda = k.rampa(y, 2.62, 2.64)
            fus = k.conto("MULTIPLY", k.conto("SUBTRACT", 1.0, ala), k.conto("SUBTRACT", 1.0, coda))
            a = k.conto("MAXIMUM", riga(z, 1.15), k.per(riga(y, 0.62, 0.21), k.rampa(k.conto("PINGPONG", z, 1.15), 0.57, 0.58)))
            b = k.conto("MAXIMUM", riga(x, 0.98, 0.1), riga(k.conto("SUBTRACT", z, k.conto("MULTIPLY", x, 0.42)), 1.4, 0.35))
            c = k.conto("MAXIMUM", riga(y, 0.72, 0.1), riga(k.conto("SUBTRACT", z, k.conto("MULTIPLY", y, 0.75)), 1.5, 0.2))
            return k.conto("MAXIMUM", k.per(a, fus), k.conto("MAXIMUM", k.per(b, ala), k.per(c, coda)), stringi=True)
        return M.vernice("jet", (0.30, 0.325, 0.345), 0.52, 0.35, 0.0, 0.03, (0.36, 0.36, 0.35), righe, ((0.125, 0.140, 0.155), sopra))


# ---------------------------------------------------------------------------- pezzi comuni
def tegola(b, punti, spessore, mat, smusso=0.004):
    """Pannello piano dato dai suoi angoli, che sporge verso l'esterno (verso la normale) di `spessore`."""
    P = np.asarray(punti, float)
    n = np.cross(P[1] - P[0], P[2] - P[1])
    n /= np.linalg.norm(n)
    return b.fascia([P - n * 0.004, P + n * spessore], mat, smusso=smusso, liscio=30)


def ruota(b, x, z, r, larga, mat_cerchio, verso, tasselli=22):
    """Ruota con il fianco esterno verso `verso` (+1 destra). x = centro del battistrada."""
    G, w, n0 = b.o.mat("gomma"), larga, len(b.pezzi)
    da = np.array([x - verso * w / 2, r, z])
    a = da + [verso * w, 0, 0]
    b.tornito(da, a, [(0.0, r * 0.60), (0.012, r * 0.66), (0.006, r * 0.80), (0.03, r * 0.94), (w * 0.2, r * 0.985), (w * 0.8, r * 0.985), (w - 0.03, r * 0.94), (w - 0.006, r * 0.80), (w - 0.012, r * 0.66), (w - 0.03, r * 0.58)], G, 32, 50)
    b.tornito(da, a, [(w * 0.3, r * 0.1), (w * 0.3, r * 0.60), (w - 0.022, r * 0.62), (w - 0.012, r * 0.59), (w - 0.03, r * 0.55), (w - 0.10, r * 0.50), (w - 0.075, r * 0.30), (w - 0.055, r * 0.20), (w - 0.02, r * 0.18), (w - 0.012, r * 0.13), (w - 0.012, 0.0)], mat_cerchio, 28, 35)
    for i in range(8):
        t = 2 * math.pi * (i + 0.5) / 8
        c = da + [verso * (w - 0.082), r * 0.40 * math.cos(t), r * 0.40 * math.sin(t)]
        b.cilindro(c, c + [verso * 0.03, 0, 0], r * 0.032, b.o.mat("ferro"), 6, 0.002)
    for i in range(tasselli):
        for s in (1, -1):
            t = 360 * (i + (0.25 if s > 0 else 0.75)) / tasselli
            g = giri(x=t) @ giri(y=s * 24)
            c = np.array([x + s * w * 0.255, r, z]) + np.array([0, math.cos(math.radians(t)), math.sin(math.radians(t))]) * (r * 0.978)
            b.scatola(c, (w * 0.235, r * 0.026, r * 0.062), G, 0.0, g)
    # le ruote uguali dello stesso mezzo usano la stessa zona del disegno
    uguali = b.__dict__.setdefault("ruote", {})
    chiave = (r, larga, mat_cerchio.name, tasselli)
    if chiave in uguali:
        ora = type(b).stampi
        type(b).stampi = uguali[chiave]
        b.stampa(n0)
        type(b).stampi = ora
    else:
        uguali[chiave] = b.stampa(n0)


def rete(b, punti, base, cima, passo, r, mat, giri_=30, apre=0.42, sporge=0.015, angoli=4):
    """Rete tesa attorno a un mucchio: montanti e giri orizzontali sull'involucro convesso dei `punti`, aperta in cima."""
    H = ConvexHull(punti)
    n, d = H.equations[:, :3], H.equations[:, 3]
    asse = np.array([punti[:, 0].mean(), 0, punti[:, 2].mean()])

    def tocca(o, v):
        q = n @ v
        t = np.where(q > 1e-9, -(d + n @ o) / np.where(np.abs(q) > 1e-9, q, 1), np.inf)
        return o + v * (t.min() + sporge)
    alto = punti[:, 1].max()
    cuore = asse + [0, alto * 0.55, 0]
    # lungo ogni montante: su per il fianco e poi verso il centro della cima, fino all'apertura
    ang = np.arange(giri_) * 2 * np.pi / giri_
    elev = np.linspace(-1.02, 1.22, 23)
    strade = []
    for a in ang:
        P = np.array([tocca(cuore, np.array([math.cos(a) * math.cos(e), math.sin(e), math.sin(a) * math.cos(e)])) for e in elev])
        P = P[P[:, 1] > base]
        fuori = np.linalg.norm(P[:, [0, 2]] - asse[[0, 2]], axis=1)
        P = P[(P[:, 1] < alto - 0.03) | (fuori > apre)]
        strade.append(P)
        b.tubo(P, r, mat, 4)
    lung = [np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))] for P in strade]
    giro = int(min(l[-1] for l in lung) / passo)
    for g in range(giro + 1):
        q = np.array([[np.interp(g / giro * l[-1], l, P[:, k]) for k in range(3)] for P, l in zip(strade, lung)])
        q2 = np.repeat(q, 2, 0)
        q2[1::2] = (q + np.roll(q, -1, 0)) / 2
        q2[1::2] = [tocca(cuore, (p - cuore) / np.linalg.norm(p - cuore)) for p in q2[1::2]]
        b.tubo(q2, r * (1.7 if g == giro else 1), mat, 4, chiuso=True)
    return strade


# ---------------------------------------------------------------------------- oggetti
def barile(o):
    b = Banco("barile")
    b.o = o
    f = b.porta(o.ph / "m/barrel_03/barrel_03.gltf")
    P = b.punti()
    k = 0.88 / (P[:, 1].max() - P[:, 1].min())
    for x in f:
        x.data.transform(Matrix.Scale(k, 4))
    for s in (1, -1):  # morsetti sul bordo, per le due cinghie
        b.scatola((s * 0.283, 0.845, 0), (0.022, 0.045, 0.035), o.mat("ferro"), 0.006)
        b.tubo([(s * (0.285 + 0.028 * math.cos(t)), 0.905 + 0.028 * math.sin(t), 0) for t in np.linspace(0, 2 * np.pi, 13)[:-1]], 0.007, o.mat("acciaio"), 8, True)
    return b


def cassa(o):
    b = Banco("cassa")
    b.o = o
    L, S, F = o.mat("legno_cassa"), o.mat("legno_scuro"), o.mat("ferro")
    g = np.random.default_rng(4)
    X, Y, base = 0.65, 1.10, 0.12
    for z in (-0.52, 0, 0.52):  # pattini
        b.scatola((0, 0.05, z), (X - 0.02, 0.05, 0.06), S, 0.006)
    b.scatola((0, 0.6, 0), (X - 0.055, 0.46, X - 0.055), o.mat("nero"), 0)
    n = 9
    for lato in range(4):  # assi verticali con una fessura tra una e l'altra
        R = giri(y=90 * lato)
        for i in range(n):
            w = (2 * X - 0.05) / n
            x = -X + 0.025 + w * (i + 0.5)
            c = np.array([x, (base + Y - 0.03) / 2, X - 0.036])
            c = [c, [c[2], c[1], -c[0]], [-c[0], c[1], -c[2]], [-c[2], c[1], c[0]]][lato]
            b.scatola(c, (w / 2 - 0.0035, (Y - 0.03 - base) / 2 - g.uniform(0, 0.006), 0.011 + g.uniform(0, 0.002)), L, 0.0025, R)
        for y, h in ((base + 0.05, 0.05), (Y - 0.08, 0.05)):  # traverse
            c = np.array([0, y, X - 0.012])
            c = [c, [c[2], c[1], 0], [0, c[1], -c[2]], [-c[2], c[1], 0]][lato]
            b.scatola(c, (X, h, 0.0125), S, 0.004, R)
        a = np.array([0, 0.6, X - 0.012])
        a = [a, [a[2], a[1], 0], [0, a[1], -a[2]], [-a[2], a[1], 0]][lato]
        b.scatola(a, (0.66, 0.045, 0.0115), S, 0.004, R @ giri(z=33))
    for i in range(9):  # coperchio
        w = 2 * X / 9
        b.scatola((-X + w * (i + 0.5), Y - 0.016, 0), (w / 2 - 0.0035, 0.012, X), L, 0.0025)
    for z in (-0.5, 0.5):
        b.scatola((0, Y + 0.006, z), (X, 0.0125, 0.05), S, 0.004)
    for x in (1, -1):  # angolari di ferro con i chiodi
        for z in (1, -1):
            b.scatola((x * (X + 0.003), 0.6, z * (X - 0.045)), (0.003, Y / 2 - 0.09, 0.045), F, 0)
            b.scatola((x * (X - 0.045), 0.6, z * (X + 0.003)), (0.045, Y / 2 - 0.09, 0.003), F, 0)
            for y in np.linspace(0.2, 1.0, 5):
                b.cilindro((x * (X + 0.003), y, z * (X - 0.05)), (x * (X + 0.012), y, z * (X - 0.05)), 0.009, F, 6, 0.002)
                b.cilindro((x * (X - 0.05), y, z * (X + 0.003)), (x * (X - 0.05), y, z * (X + 0.012)), 0.009, F, 6, 0.002)
            b.tubo([(x * 0.58 + 0.035 * math.cos(t), Y + 0.03 + 0.035 * math.sin(t), z * 0.58) for t in np.linspace(0, 2 * np.pi, 15)[:-1]], 0.009, o.mat("acciaio"), 8, True)
    return b


def merci(o):
    b = Banco("rete")
    b.o = o
    S = o.mat("legno_scuro")
    for z in (-0.72, 0, 0.72):
        b.scatola((0, 0.05, z), (0.84, 0.05, 0.055), S, 0.005)
    for i in range(9):
        b.scatola((-0.76 + i * 0.19, 0.115, 0), (0.078, 0.014, 0.80), S, 0.003)
    ph = lambda n: o.ph / f"m/{n}/{n}.gltf"
    leggeri = lambda f, n: b.semplifica(f, n)
    y = 0.13
    for x, z, a in ((-0.42, -0.42, 2), (0.24, -0.45, -3)):
        leggeri(b.porta(ph("wooden_military_crate"), (x, y, z) if x < 0 else (0.42, y, -0.10), giri(y=a + (0 if x < 0 else 90))), 2400)
    leggeri(b.porta(ph("old_military_crate"), (-0.02, y, 0.42), giri(y=4), scarta=("_b",)), 1500)
    for i, (x, h, z, a) in enumerate(((-0.45, 0.46, -0.45, 8), (-0.44, 0.64, -0.42, -6), (-0.42, 0.82, -0.44, 12), (0.42, 0.46, -0.30, 95), (0.40, 0.64, -0.28, 84), (0.43, 0.82, -0.3, 99))):
        leggeri(b.porta(ph("cement_bag"), (x, y + h, z), giri(y=a + 90)), 460)
    leggeri(b.porta(ph("plastic_crate_02"), (-0.12, y + 0.36, 0.36), giri(y=5)), 2000)
    leggeri(b.porta(ph("plastic_crate_02"), (-0.12, y + 0.60, 0.36), giri(y=-4)), 2000)
    for x, z in ((0.42, 0.42), (0.55, 0.40)):
        leggeri(b.porta(ph("metal_jerrycan_green"), (x, y + 0.46, z), giri(y=88)), 1100)
    leggeri(b.porta(ph("old_tyre"), (-0.62, y + 0.33, 0.52), giri(z=78, y=20)), 1100)
    P = b.punti()
    rete(b, P[P[:, 1] > 0.09], 0.10, 1.2, 0.165, 0.0085, o.mat("corda"), 32, 0.40)
    return b


def auto(o):
    b = Banco("auto")
    b.o = o
    f = b.porta(o.ph / "m/covered_car/covered_car.gltf", gira=giri(y=180))
    P = b.punti()
    for x in f:
        x.data.transform(Matrix.Translation(M.B((0, -P[:, 1].min(), -(P[:, 2].min() + P[:, 2].max()) / 2))))
    return b


def masso(o):
    b = Banco("masso")
    b.o = o
    f = b.porta(o.ph / "m/namaqualand_boulder_04/namaqualand_boulder_04.gltf")
    b.semplifica(f, 6500)
    P = b.punti()
    k = 0.70
    for x in f:
        x.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation(M.B((-(P[:, 0].min() + P[:, 0].max()) / 2, -P[:, 1].min() - 0.03, -(P[:, 2].min() + P[:, 2].max()) / 2))))
    rete(b, b.punti(), 0.02, 1.2, 0.21, 0.012, o.mat("fune"), 24, 0.34, 0.02)
    return b


def tronchi(o):
    b = Banco("tronchi")
    b.o = o
    g = np.random.default_rng(11)
    C, T = o.mat("corteccia"), o.mat("taglio")
    posti = [(-0.42, 0.225, 0.205), (0.0, 0.235, 0.212), (0.43, 0.22, 0.20), (-0.215, 0.585, 0.20), (0.22, 0.585, 0.21)]
    for x, y, r in posti:
        L, dz = 2.3 + g.uniform(-0.12, 0.05), g.uniform(-0.08, 0.08)
        fasi = g.uniform(0, 6.28, 6)
        ang = np.arange(20) * 2 * np.pi / 20
        sez = []
        for i, z in enumerate(np.linspace(-L, L, 17)):
            rr = r * (1 + 0.035 * np.sin(2 * ang + fasi[0] + z * 0.5) + 0.025 * np.sin(3 * ang + fasi[1]) + 0.02 * np.sin(5 * ang + fasi[2] + z * 2.1)) * (1 - 0.018 * (z + L))
            cx, cy = x + 0.018 * math.sin(z * 0.9 + fasi[3]), y + 0.008 * math.sin(z * 1.1 + fasi[4])
            sez.append(np.stack([cx + rr * np.cos(ang), cy + rr * np.sin(ang), np.full(20, z + dz)], 1))
        b.fascia(sez, C, tappi=(False, False), liscio=80)
        for s in (sez[0], sez[-1]):  # teste segate, con le coordinate per gli anelli
            c = s.mean(0)
            fuori = np.array([0, 0, -1 if s is sez[0] else 1.0])
            testa = b.fascia([s, c + (s - c) * 0.96 + fuori * 0.012, c + (s - c) * 0.5 + fuori * 0.013], T, tappi=(False, True), liscio=20)
            uv = testa.data.uv_layers.new(name="sua")
            for l in testa.data.loops:
                q = testa.data.vertices[l.vertex_index].co
                uv.data[l.index].uv = ((q.x - c[0]) / r, (q.z - c[1]) / r)
        for _ in range(2):  # monconi di ramo
            z, a = g.uniform(-1.8, 1.8), g.uniform(0.3, 2.8)
            d = np.array([math.cos(a), math.sin(a), 0.25])
            p = np.array([x, y, z + dz]) + d * r * 0.9
            b.tornito(p, p + d * 0.09, [(0, 0.045), (0.05, 0.032), (0.075, 0.028), (0.075, 0.0)], C, 9)
    P = b.punti()
    for z in (-1.35, 1.35):  # cappi d'acciaio stretti attorno al mucchio
        q = P[np.abs(P[:, 2] - z) < 0.35][:, :2]
        h = ConvexHull(q)
        c = q[h.vertices].mean(0)
        giro = []
        for a in np.arange(40) * 2 * np.pi / 40:
            v = np.array([math.cos(a), math.sin(a)])
            k = h.equations[:, :2] @ v
            t = np.where(k > 1e-9, -(h.equations[:, 2] + h.equations[:, :2] @ c) / np.where(np.abs(k) > 1e-9, k, 1), np.inf).min()
            giro.append([*(c + v * (t + 0.010)), z])
        for dz in (-0.018, 0.018):
            b.tubo(np.array(giro) + [0, 0, dz], 0.011, o.mat("fune"), 6, True)
        cima = max(giro, key=lambda p: p[1] - abs(p[0]) * 2)
        b.scatola((cima[0], cima[1] + 0.012, z), (0.045, 0.024, 0.04), o.mat("ferro"), 0.008)
    return b


def container(o):
    b = Banco("container")
    b.o = o
    V, N, F = o.mat("container"), o.mat("nero"), o.mat("ferro")
    X, Y, Z = 1.219, 2.591, 3.029
    fuori, dentro = 0.012, 0.048
    passo = 0.278

    def onde(da, a):
        """Profilo della lamiera grecata: [(lungo, profondità), ...]."""
        n = round((a - da) / passo)
        p = (a - da) / n
        r = []
        for i in range(n):
            t = da + i * p
            r += [(t, fuori), (t + p * 0.26, fuori), (t + p * 0.5, dentro), (t + p * 0.76, dentro)]
        return r + [(a, fuori)]
    for s in (1, -1):
        q = onde(-Z + 0.10, Z - 0.10)
        b.lastra([(s * (X - p), t) for t, p in q] + [(s * (X - 0.07), Z - 0.1), (s * (X - 0.07), -Z + 0.1)], 0.15, Y - 0.06, V, 0, asse="y")
        b.scatola((s * (X - 0.03), Y - 0.05, 0), (0.03, 0.035, Z - 0.1), V, 0.006)
        b.scatola((s * (X - 0.024), 0.095, 0), (0.024, 0.075, Z - 0.1), V, 0.006)
        for z in (-1.03, 1.03):  # tasche per il muletto
            b.scatola((s * (X - 0.02), 0.095, z), (0.0215, 0.052, 0.18), N, 0)
            b.scatola((s * (X - 0.02), 0.155, z), (0.0245, 0.012, 0.20), V, 0.003)
        for z in (Z - 0.075, -Z + 0.075):  # montanti e blocchi d'angolo con i fori
            b.scatola((s * (X - 0.075), Y / 2, z), (0.072, Y / 2 - 0.10, 0.072), V, 0.012)
            for y in (0.059, Y - 0.059):
                b.scatola((s * (X - 0.08), y, z * (Z - 0.088) / abs(z)), (0.081, 0.059, 0.089), V, 0.008)
                b.cilindro((s * (X - 0.02), y, z * (Z - 0.088) / abs(z)), (s * (X + 0.0015), y, z * (Z - 0.088) / abs(z)), 0.036, N, 14, 0)
                k = 1 if z > 0 else -1
                b.cilindro((s * (X - 0.08), y, k * (Z - 0.02)), (s * (X - 0.08), y, k * (Z + 0.0015)), 0.034, N, 14, 0)
                k = 1 if y > 1 else -1
                b.scatola((s * (X - 0.08), y + k * 0.0585, z * (Z - 0.088) / abs(z)), (0.032, 0.0015, 0.05), N, 0)
    # tetto grecato di traverso, pavimento, testata
    q = [(t, Y - 0.018 - (0.0 if p == fuori else 0.022)) for t, p in onde(-Z + 0.12, Z - 0.12)]
    b.lastra(q + [(Z - 0.12, Y - 0.08), (-Z + 0.12, Y - 0.08)], -X + 0.05, X - 0.05, V, 0)
    b.scatola((0, 0.16, 0), (X - 0.06, 0.03, Z - 0.06), o.mat("legno_scuro"), 0)
    for z in np.linspace(-2.6, 2.6, 13):
        b.scatola((0, 0.075, z), (X - 0.05, 0.05, 0.025), V, 0)
    q = onde(-X + 0.14, X - 0.14)
    b.lastra([(t, -Z + p) for t, p in q] + [(X - 0.14, -Z + 0.07), (-X + 0.14, -Z + 0.07)], 0.16, Y - 0.1, V, 0, asse="y")
    for y, h in ((0.09, 0.075), (Y - 0.065, 0.06)):
        b.scatola((0, y, -Z + 0.045), (X - 0.14, h, 0.04), V, 0.006)
        b.scatola((0, y, Z - 0.045), (X - 0.14, h, 0.04), V, 0.006)
    # porte: due battenti, guarnizione, quattro aste con camme e maniglie, cerniere
    b.scatola((0, 1.33, Z - 0.075), (X - 0.14, 1.17, 0.015), N, 0)
    for s in (1, -1):
        c = s * 0.535
        b.scatola((c, 1.33, Z - 0.05), (0.527, 1.155, 0.018), V, 0.005)
        for y in np.linspace(0.42, 2.24, 5):  # nervature del battente
            b.lastra([(c - 0.49, y - 0.15), (c + 0.49, y - 0.15), (c + 0.49, y + 0.15), (c - 0.49, y + 0.15)], Z - 0.034, Z - 0.020, V, 0.012, asse="z")
        for x in (c - 0.27, c + 0.27):
            b.cilindro((x, 0.10, Z + 0.010), (x, Y - 0.05, Z + 0.010), 0.017, o.mat("zincato"), 10, 0)
            for y in (0.10, 0.62, 1.95, Y - 0.08):
                b.scatola((x, y, Z - 0.004), (0.045, 0.03, 0.022), F, 0.004)
            b.scatola((x + 0.10 * s, 1.18, Z + 0.022), (0.13, 0.014, 0.008), o.mat("zincato"), 0.004)
            b.scatola((x + 0.20 * s, 1.18, Z - 0.004), (0.03, 0.05, 0.02), F, 0.004)
        for y in np.linspace(0.35, 2.3, 4):
            b.scatola((s * (X - 0.135), y, Z - 0.008), (0.045, 0.045, 0.014), V, 0.004)
            b.cilindro((s * (X - 0.115), y - 0.05, Z + 0.004), (s * (X - 0.115), y + 0.05, Z + 0.004), 0.012, F, 8, 0.002)
    return b


def fuoristrada(o):
    b = Banco("fuoristrada")
    b.o = o
    V, D, N, T, F, W = (o.mat(n) for n in ("verde", "verde_scuro", "nero", "telaio", "ferro", "vetro"))
    ant, post, r = -1.60, 1.56, 0.465
    corpo = [(-2.20, 0.68), (-2.23, 0.98), (-2.15, 1.05), (-0.84, 1.26), (2.22, 1.26), (2.26, 1.22), (2.26, 0.62), (2.18, 0.60),
             (2.10, 0.86), (1.93, 1.03), (1.20, 1.03), (1.02, 0.86), (0.96, 0.50), (-0.98, 0.50), (-1.04, 0.84), (-1.20, 0.985), (-1.98, 0.985), (-2.12, 0.84)]
    b.lastra(corpo, -1.05, 1.05, V, 0.016, segmenti=2)
    largo = lambda y: 1.03 - (y - 1.26) * 0.27
    cabina = [(-0.82, 1.22), (-0.60, 1.79), (-0.50, 1.835), (1.00, 1.835), (1.14, 1.80), (2.20, 1.285), (2.20, 1.22)]
    b.lastra(cabina, -1, 1, V, 0.018, larga=largo, segmenti=2)
    # sotto: telaio, passaruota chiusi, assali
    b.scatola((0, 0.72, 0), (0.60, 0.27, 2.05), N, 0.02)
    b.scatola((0, 0.50, 0.1), (0.40, 0.09, 2.0), T, 0.02)
    for z in (ant, post):
        b.cilindro((-0.8, r, z), (0.8, r, z), 0.055, T, 10)
        for s in (1, -1):
            b.scatola((s * 0.62, r - 0.06, z), (0.24, 0.02, 0.10), T, 0.01, giri(z=s * -8))
            b.tubo([(s * 0.58, 0.40, z + 0.1), (s * 0.50, 0.80, z + 0.1)], 0.04, F, 8)
    n0 = len(b.pezzi)
    for z in (ant, post):
        ruota(b, 0.915, z, r, 0.31, D, 1)
    # fiancata destra (poi si specchia): porte, vetri, cerniere, maniglie
    lato = lambda z, y: (largo(y), y, z)
    basso = lambda z, y: (1.05, y, z)
    for z0, z1 in ((-0.70, 0.20), (0.25, 0.96)):
        tegola(b, [basso(z0, 0.56), basso(z0, 1.235), basso(z1, 1.235), basso(z1, 0.56)], 0.018, V, 0.007)
        for (a, h), (c, k) in (((z0 + 0.07, 0.62), (z1 - 0.07, 1.16)), ((z0 + 0.07, 1.16), (z1 - 0.07, 0.62))):  # croce stampata
            d = np.array([c - a, k - h])
            d /= np.linalg.norm(d)
            q = np.array([-d[1], d[0]]) * 0.022
            tegola(b, [basso(a + q[0], h + q[1]), basso(c + q[0], k + q[1]), basso(c - q[0], k - q[1]), basso(a - q[0], h - q[1])][::1 if d[1] < 0 else 1], 0.026, V, 0.006)
        b.cilindro((1.06, 0.89, (z0 + z1) / 2), (1.082, 0.89, (z0 + z1) / 2), 0.045, V, 14, 0.006)
        b.scatola((1.085, 1.12, z1 - 0.12), (0.012, 0.016, 0.055), F, 0.005)
        b.scatola((1.075, 1.12, z1 - 0.12), (0.006, 0.034, 0.08), D, 0.004)
        for y in (0.68, 1.08):
            b.cilindro((1.075, y - 0.035, z0 + 0.0), (1.075, y + 0.035, z0 + 0.0), 0.014, D, 8, 0.003)
    va = [[(-0.665, 1.30), (-0.50, 1.735), (0.18, 1.735), (0.18, 1.30)], [(0.27, 1.30), (0.27, 1.735), (0.94, 1.735), (0.94, 1.30)]]
    for q in va:
        c = np.mean(q, 0)
        tegola(b, [lato(*p) for p in q], 0.014, V, 0.005)
        tegola(b, [lato(*(c + (np.array(p) - c) * [0.86, 0.80])) for p in q], 0.018, N, 0.0)
        tegola(b, [lato(*(c + (np.array(p) - c) * [0.83, 0.76])) for p in q], 0.021, W, 0.003)
    tegola(b, [lato(1.10, 1.33), lato(1.10, 1.66), lato(1.36, 1.55), lato(1.82, 1.33)], 0.012, V, 0.006)
    tegola(b, [basso(1.02, 1.09), basso(1.02, 1.235), basso(2.16, 1.235), basso(2.16, 1.09)], 0.010, V, 0.004)
    b.scatola((1.075, 0.55, -0.02), (0.05, 0.022, 0.92), T, 0.008)  # predellino
    b.scatola((1.055, 1.03, -1.55), (0.012, 0.05, 0.40), V, 0.006)
    for z in (ant, post):  # parafanghi di gomma
        q = [(-0.62, 0.50), (-0.56, 0.82), (-0.40, 0.985), (0.40, 0.985), (0.56, 0.82), (0.62, 0.52)]
        k = 0.03 if z > 0 else 0
        b.tubo([(1.052, y + k, z + a * (0.92 if z < 0 else 0.93)) for a, y in q], 0.022, o.mat("gomma"), 6)
    b.tubo([(1.02, 1.30, -0.72), (1.20, 1.36, -0.80), (1.22, 1.58, -0.80)], 0.011, D, 6)
    b.scatola((1.24, 1.50, -0.80), (0.085, 0.13, 0.022), D, 0.012, giri(y=-14))
    b.scatola((1.245, 1.50, -0.776), (0.072, 0.115, 0.004), W, 0.002, giri(y=-14))
    # parabrezza, un vetro per parte
    pz = lambda y: -0.82 + (y - 1.22) * 0.386
    q = [(0.045, 1.325), (0.90, 1.325), (0.815, 1.745), (0.045, 1.745)]
    tegola(b, [(x, y, pz(y)) for x, y in q][::-1], 0.014, D, 0.005)
    c = np.mean(q, 0)
    tegola(b, [(*(c + (np.array(p) - c) * [0.90, 0.80]), pz((c + (np.array(p) - c) * [0.90, 0.80])[1])) for p in q][::-1], 0.019, W, 0.003)
    b.tubo([(0.42, 1.315, pz(1.315) - 0.03), (0.30, 1.38, pz(1.38) - 0.03), (0.16, 1.60, pz(1.60) - 0.025)], 0.006, N, 5)
    # muso: fari, frecce, ganci
    b.tornito((0.80, 0.865, -2.19), (0.80, 0.865, -2.275), [(0, 0.125), (0.05, 0.125), (0.08, 0.112), (0.08, 0.098), (0.05, 0.095), (0.05, 0.0)], D, 24)
    b.tornito((0.80, 0.865, -2.235), (0.80, 0.865, -2.275), [(0, 0.095), (0.012, 0.093), (0.03, 0.055), (0.037, 0.0)], o.mat("faro"), 20)
    b.scatola((0.97, 0.955, -2.245), (0.045, 0.03, 0.02), o.mat("fanale_giallo"), 0.006)
    b.scatola((0.62, 0.62, -2.34), (0.02, 0.05, 0.06), F, 0.006)
    b.tubo([(0.62, 0.62 + 0.04 * math.sin(t), -2.43 + 0.045 * math.cos(t)) for t in np.linspace(0, 2 * np.pi, 11)[:-1]], 0.012, F, 6, True)
    # coda: fanali, paracolpi, maniglione
    b.scatola((0.90, 1.05, 2.272), (0.085, 0.055, 0.022), D, 0.006)
    b.scatola((0.935, 1.05, 2.29), (0.038, 0.036, 0.014), o.mat("fanale_rosso"), 0.006)
    b.scatola((0.86, 1.05, 2.29), (0.026, 0.036, 0.014), o.mat("fanale_giallo"), 0.006)
    b.scatola((0.70, 0.62, 2.33), (0.26, 0.055, 0.05), D, 0.01)
    b.tubo([(0.55, 0.62 + 0.04 * math.sin(t), 2.42 + 0.045 * math.cos(t)) for t in np.linspace(0, 2 * np.pi, 11)[:-1]], 0.012, F, 6, True)
    b.scatola((0.915, 0.42, 2.12), (0.15, 0.16, 0.008), o.mat("gomma"), 0)
    # anelli di sollevamento sul cofano e in coda
    for p in ((0.72, 1.085, -2.02), (0.86, 1.275, 2.08)):
        b.tubo([(p[0], p[1] + 0.035 + 0.035 * math.sin(t), p[2] + 0.035 * math.cos(t)) for t in np.linspace(0, 2 * np.pi, 13)[:-1]], 0.010, F, 6, True)
        b.scatola(p, (0.03, 0.012, 0.045), D, 0.004)
    b.specchia(n0)
    # al centro: calandra, cofano, paraurti, portello posteriore, antenne
    b.scatola((0, 0.86, -2.222), (0.60, 0.125, 0.012), N, 0)
    for x in np.linspace(-0.56, 0.56, 11):
        b.scatola((x, 0.86, -2.238), (0.020, 0.13, 0.016), V, 0.005)
    b.scatola((0, 0.995, -2.235), (0.63, 0.018, 0.02), V, 0.006)
    b.scatola((0, 0.725, -2.225), (0.63, 0.018, 0.02), V, 0.006)
    b.scatola((0, 0.62, -2.30), (0.98, 0.075, 0.045), D, 0.014)
    b.scatola((0, 0.60, -2.36), (0.30, 0.07, 0.03), F, 0.01)
    cof = lambda x, z: (x, 1.05 + (z + 2.15) * 0.1603, z)
    tegola(b, [cof(-0.60, -2.04), cof(-0.60, -0.92), cof(0.60, -0.92), cof(0.60, -2.04)][::-1], 0.022, V, 0.010)
    tegola(b, [cof(-0.30, -1.62), cof(-0.30, -1.10), cof(0.30, -1.10), cof(0.30, -1.62)][::-1], 0.030, V, 0.006)
    for z in np.linspace(-1.56, -1.16, 9):
        y = cof(0, z)[1]
        b.scatola((0, y + 0.034, z), (0.25, 0.010, 0.012), N, 0.0, giri(x=28))
    dz = lambda y: 1.14 + (1.80 - y) * 2.058
    por = [(-0.72, 1.70), (0.72, 1.70), (0.80, 1.36), (-0.80, 1.36)]
    tegola(b, [(x, y, dz(y)) for x, y in por], 0.016, V, 0.006)
    tegola(b, [(x * 0.80, 1.53 + (y - 1.53) * 0.55, dz(1.53 + (y - 1.53) * 0.55)) for x, y in por], 0.022, W, 0.004)
    tegola(b, [(-0.72, 0.72, 2.26), (-0.72, 1.20, 2.26), (0.72, 1.20, 2.26), (0.72, 0.72, 2.26)][::-1], 0.016, V, 0.007)
    for x in (-0.45, 0, 0.45):
        b.scatola((x, 0.96, 2.283), (0.035, 0.20, 0.010), V, 0.005)
    b.scatola((0, 0.60, 2.31), (0.10, 0.06, 0.06), F, 0.01)
    for x in (0.93, -0.93):
        b.cilindro((x, 1.26, 2.12), (x, 1.36, 2.12), 0.030, N, 10)
        b.tubo([(x, 1.36, 2.12), (x, 1.9, 2.14), (x, 2.55, 2.24)], 0.0055, N, 4)
    b.cilindro((0.2, 1.83, 0.75), (0.2, 1.87, 0.75), 0.11, D, 20, 0.012)
    return b


def camion(o):
    b = Banco("camion")
    b.o = o
    V, D, N, T, F, W = (o.mat(n) for n in ("verde", "verde_scuro", "nero", "telaio", "ferro", "vetro"))
    ant, p1, p2, r = -2.50, 1.02, 2.42, 0.60
    cab = [(-3.56, 0.98), (-3.60, 1.58), (-3.40, 2.70), (-3.30, 2.80), (-1.84, 2.84), (-1.74, 2.76), (-1.72, 0.98),
           (-1.80, 0.98), (-1.88, 1.24), (-2.06, 1.38), (-2.94, 1.38), (-3.12, 1.24), (-3.20, 0.98)]
    largo = lambda y: 1.22 - max(y - 1.58, 0) * 0.055
    b.lastra(cab, -1, 1, V, 0.03, larga=largo, segmenti=2)
    fz = lambda y: -3.60 + (y - 1.58) * 0.1786
    b.scatola((0, 1.05, -2.6), (0.75, 0.33, 0.90), N, 0.02)
    for s in (1, -1):
        b.scatola((s * 0.43, 0.97, 0.05), (0.045, 0.12, 3.55), T, 0.008)
    for z in np.linspace(-1.4, 3.4, 7):
        b.scatola((0, 0.97, z), (0.40, 0.08, 0.04), T, 0.005)
    for z in (ant, p1, p2):
        b.cilindro((-0.95, r, z), (0.95, r, z), 0.075, T, 12)
        b.tornito((-0.24, r, z), (0.24, r, z), [(0, 0.10), (0.10, 0.20), (0.24, 0.23), (0.38, 0.20), (0.48, 0.10)], T, 14)
    b.tubo([(0, 0.78, -1.4), (0, 0.72, 0.8)], 0.055, T, 10)
    b.tubo([(0, 0.66, 1.2), (0, 0.66, 2.2)], 0.05, T, 10)
    b.scatola((0, 1.18, -0.95), (0.35, 0.22, 0.30), T, 0.03)
    n0 = len(b.pezzi)
    ruota(b, 1.02, ant, r, 0.36, D, 1, 24)
    ruota(b, 1.02, p1, r, 0.40, D, -1 * -1, 24)
    ruota(b, 1.02, p2, r, 0.40, D, 1, 24)
    for a in (ant, (p1 + p2) / 2):  # balestre
        for i in range(4):
            b.scatola((0.60, 0.74 + i * 0.022, a), (0.045, 0.010, 0.62 - i * 0.11), T, 0)
    lato = lambda z, y: (largo(y), y, z)
    # porta
    tegola(b, [lato(-3.32, 1.42), lato(-3.18, 2.62), lato(-2.02, 2.62), lato(-2.02, 1.42)], 0.014, V, 0.007)
    q = [(-3.18, 1.80), (-3.08, 2.52), (-2.12, 2.52), (-2.12, 1.80)]
    tegola(b, [lato(*p) for p in q], 0.018, N, 0.004)
    c = np.mean(q, 0)
    tegola(b, [lato(*(c + (np.array(p) - c) * 0.94)) for p in q], 0.021, W, 0.004)
    b.scatola((1.245, 1.60, -2.16), (0.014, 0.022, 0.075), N, 0.006)
    b.tubo([(1.23, 1.45, -3.36), (1.27, 1.5, -3.36), (1.27, 1.95, -3.32), (1.225, 2.0, -3.31)], 0.012, D, 6)
    for y in (0.66, 0.98):  # gradini
        b.scatola((1.10, y, -3.33), (0.10, 0.018, 0.12), F, 0.004)
    b.scatola((1.19, 0.82, -3.33), (0.012, 0.20, 0.13), D, 0.004)
    # specchi
    b.tubo([(1.20, 2.62, -3.36), (1.46, 2.60, -3.46), (1.46, 1.92, -3.46), (1.22, 1.88, -3.50)], 0.013, N, 6)
    b.scatola((1.47, 2.34, -3.47), (0.11, 0.17, 0.035), N, 0.015, giri(y=-12))
    b.scatola((1.475, 2.34, -3.432), (0.095, 0.15, 0.004), W, 0.002, giri(y=-12))
    b.scatola((1.47, 2.05, -3.47), (0.10, 0.075, 0.03), N, 0.012, giri(y=-12))
    # parabrezza
    q = [(0.03, 1.74), (1.10, 1.74), (1.05, 2.56), (0.03, 2.56)]
    tegola(b, [(x, y, fz(y)) for x, y in q][::-1], 0.012, N, 0.004)
    c = np.mean(q, 0)
    tegola(b, [(*(c + (np.array(p) - c) * 0.94), fz((c + (np.array(p) - c) * 0.94)[1])) for p in q][::-1], 0.016, W, 0.004)
    b.tubo([(0.30, 1.70, fz(1.7) - 0.03), (0.42, 1.78, fz(1.78) - 0.028), (0.70, 2.20, fz(2.2) - 0.024)], 0.008, N, 5)
    for q in ((1.24, 0.98, -3.52), (1.27, 1.22, 3.52)):  # golfari sui fianchi
        b.tubo([(q[0] + 0.012, q[1] + 0.03 + 0.04 * math.sin(t), q[2] + 0.04 * math.cos(t)) for t in np.linspace(0, 2 * np.pi, 13)[:-1]], 0.012, F, 6, True)
        b.scatola((q[0] - 0.02, q[1] - 0.02, q[2]), (0.03, 0.035, 0.05), D, 0.006)
    # fari nel paraurti
    b.scatola((0.92, 0.90, -3.665), (0.20, 0.125, 0.02), N, 0.01)
    for x in (0.83, 1.01):
        b.tornito((x, 0.90, -3.665), (x, 0.90, -3.70), [(0, 0.085), (0.02, 0.085), (0.03, 0.07), (0.034, 0.0)], o.mat("faro"), 18)
    b.scatola((1.16, 0.90, -3.66), (0.030, 0.07, 0.035), o.mat("fanale_giallo"), 0.008)
    b.tubo([(0.45, 0.72 + 0.05 * math.sin(t), -3.74 + 0.05 * math.cos(t)) for t in np.linspace(0, 2 * np.pi, 11)[:-1]], 0.016, F, 6, True)
    b.scatola((0.45, 0.72, -3.68), (0.025, 0.05, 0.05), F, 0.008)
    # sponde del cassone
    for i in range(3):
        z0 = -1.12 + i * 1.58
        z1 = z0 + 1.55
        b.scatola((1.215, 1.60, (z0 + z1) / 2), (0.018, 0.255, (z1 - z0) / 2), V, 0.006)
        for y in (1.40, 1.60, 1.80):
            b.scatola((1.236, y, (z0 + z1) / 2), (0.010, 0.030, (z1 - z0) / 2 - 0.05), V, 0.006)
        for z in (z0 + 0.25, z1 - 0.25):
            b.scatola((1.245, 1.365, z), (0.012, 0.05, 0.035), F, 0.004)
        b.scatola((1.225, 1.60, z0 - 0.015), (0.030, 0.30, 0.028), D, 0.006)
    b.scatola((1.225, 1.60, 3.61), (0.030, 0.30, 0.028), D, 0.006)
    for z in np.linspace(-0.95, 3.45, 12):  # occhielli e legacci del telone
        b.tubo([(1.275, 1.90, z), (1.295, 1.78, z + 0.02), (1.268, 1.42, z + 0.035)], 0.007, o.mat("corda"), 4)
    for z in (p1, p2):  # parafanghi posteriori
        a = np.radians(np.linspace(20, 160, 9))
        prof = [(z + 0.72 * math.cos(t), 0.60 + 0.68 * math.sin(t)) for t in a]
        b.lastra(prof + [(z + 0.70 * math.cos(t), 0.60 + 0.66 * math.sin(t)) for t in a[::-1]], 0.80, 1.24, D, 0)
    b.scatola((1.02, 0.60, 3.40), (0.20, 0.30, 0.010), o.mat("gomma"), 0)
    b.scatola((0.95, 1.12, 3.665), (0.18, 0.075, 0.03), D, 0.008)
    b.scatola((1.05, 1.12, 3.70), (0.055, 0.05, 0.012), o.mat("fanale_rosso"), 0.008)
    b.scatola((0.90, 1.12, 3.70), (0.045, 0.05, 0.012), o.mat("fanale_giallo"), 0.008)
    b.specchia(n0)
    # muso
    b.scatola((0, 0.86, -3.62), (1.22, 0.17, 0.055), D, 0.02, segmenti=2)
    b.scatola((0, 0.62, -3.55), (0.85, 0.08, 0.03), D, 0.01)
    b.scatola((0, 1.32, -3.592), (0.78, 0.20, 0.012), N, 0)
    for y in np.linspace(1.16, 1.48, 6):
        b.scatola((0, y, -3.612), (0.80, 0.016, 0.018), V, 0.005, giri(x=-18))
    for x in (-0.80, 0.80):
        b.scatola((x, 1.32, -3.608), (0.02, 0.21, 0.02), V, 0.006)
    b.cilindro((-0.45, 2.82, -2.45), (-0.45, 2.88, -2.45), 0.30, V, 24, 0.015)
    b.cilindro((-0.45, 2.88, -2.45), (-0.45, 2.90, -2.45), 0.24, D, 24, 0.008)
    for x in (-0.9, 0.9):
        b.scatola((x, 2.83, -3.20), (0.05, 0.022, 0.03), o.mat("fanale_giallo"), 0.008)
    # dietro la cabina: presa d'aria, marmitta, ruota di scorta, serbatoio e cassette
    b.tubo([(1.00, 1.25, -1.50), (1.00, 2.6, -1.50)], 0.085, D, 14)
    b.cilindro((1.00, 2.58, -1.50), (1.00, 2.80, -1.50), 0.14, N, 18, 0.02)
    b.cilindro((-0.98, 1.15, -1.48), (-0.98, 1.75, -1.48), 0.12, F, 16, 0.02)
    b.tubo([(-0.98, 1.7, -1.48), (-0.98, 2.5, -1.48), (-0.98, 2.62, -1.44)], 0.045, F, 10)
    n1 = len(b.pezzi)
    ruota(b, 0, 0, r, 0.34, D, 1, 24)
    for x in b.pezzi[n1:]:  # la scorta sta in piedi, di faccia
        x.data.transform(Matrix.Translation(M.B((0.0, 1.30, -1.40))) @ giri(y=90).to_4x4() @ Matrix.Translation(M.B((0, 0, 0))))
    b.cilindro((-0.98, 0.82, -1.15), (-0.98, 0.82, -0.02), 0.27, V, 24, 0.03)
    for z in (-0.95, -0.22):
        b.tubo([(-0.98 + 0.28 * math.cos(t), 0.82 + 0.28 * math.sin(t), z) for t in np.linspace(0, 2 * np.pi, 25)[:-1]], 0.010, T, 5, True)
    b.cilindro((-0.98, 1.08, -0.35), (-0.98, 1.13, -0.35), 0.05, F, 12)
    b.scatola((0.98, 0.84, -0.60), (0.22, 0.24, 0.52), V, 0.015)
    b.scatola((1.205, 0.84, -0.60), (0.006, 0.20, 0.48), D, 0.004)
    b.scatola((1.215, 0.94, -0.60), (0.010, 0.02, 0.05), F, 0.004)
    # pianale, sponda posteriore, barra
    b.scatola((0, 1.30, 1.25), (1.24, 0.045, 2.40), D, 0.008)
    for z in np.linspace(-0.95, 3.45, 9):
        b.scatola((0, 1.19, z), (1.20, 0.065, 0.035), T, 0)
    b.scatola((0, 1.60, 3.632), (1.19, 0.255, 0.018), V, 0.006)
    for x in np.linspace(-0.95, 0.95, 5):
        b.scatola((x, 1.60, 3.655), (0.03, 0.24, 0.010), V, 0.006)
    b.scatola((0, 0.72, 3.58), (1.10, 0.05, 0.035), D, 0.008)
    b.scatola((0, 0.95, 3.66), (0.12, 0.10, 0.08), F, 0.012)
    # telone sugli archi
    g = np.random.default_rng(3)
    archi = np.linspace(-1.12, 3.62, 6)
    fase = g.uniform(0, 6.28, (4, 3))
    sez = []
    for z in np.linspace(-1.12, 3.62, 49):
        fra = np.min(np.abs(archi - z)) / (archi[1] - archi[0]) * 2
        molle = math.sin(min(fra, 1) * math.pi / 2) ** 1.3
        s = []
        for t in np.linspace(-1, 1, 33):
            a = abs(t)
            if a > 0.55:  # fianco
                k = (a - 0.55) / 0.45
                x, y = 1.268 - 0.035 * (1 - k), 2.66 - k * 0.89
                x -= 0.030 * molle * math.sin(k * math.pi)
            else:
                k = a / 0.55
                e = 3.2
                x = 1.227 * k ** 0.92
                y = 2.66 + 0.40 * (1 - min(k, 1) ** e) ** (1 / 1.7)
                y -= 0.045 * molle * (1 - k ** 2)
            pieghe = sum(0.0035 * math.sin(f[0] + z * (5 + 3 * i) + t * (3 + 4 * i) + f[1]) for i, f in enumerate(fase))
            giu = max(0, (a - 0.8) / 0.2)
            pieghe += 0.012 * giu * math.sin(z * 14.3 + 1.5)
            s.append((math.copysign(x + pieghe, t) if a > 0.02 else x * t, y + pieghe, z))
        sez.append(s)
    telo = b.fascia(sez, o.mat("tela"), chiusa=False, tappi=(False, False), liscio=70)
    for s, k in ((sez[0], -1), (sez[-1], 1)):  # teste del telone
        P = np.array(s)
        c = np.array([0, 2.35, P[0, 2] + k * 0.0])
        b.fascia([P, c + (P - c) * [0.985, 0.985, 1] + [0, 0, k * 0.012], c + (P - c) * [0.55, 0.5, 1] + [0, 0, -k * 0.02]], o.mat("tela"), tappi=(False, True), liscio=50)
        for x in (-0.62, 0.62):
            b.scatola((x, 2.35, P[0, 2] + k * 0.006), (0.022, 0.42, 0.010), D, 0.003)
    return b


def caccia(o):
    b = Banco("caccia")
    b.o = o
    J, N, F, W, R = (o.mat(n) for n in ("jet", "nero", "ferro", "vetro", "coperchio"))
    S = np.array([(-7.30, 1.76, 0.012, 0.012, 2.0), (-7.05, 1.765, 0.075, 0.075, 2.0), (-6.5, 1.785, 0.19, 0.19, 2.0), (-5.7, 1.83, 0.325, 0.33, 2.1), (-4.9, 1.885, 0.43, 0.445, 2.2), (-4.0, 1.93, 0.52, 0.55, 2.3),
                  (-3.0, 1.955, 0.60, 0.62, 2.4), (-2.0, 1.96, 0.66, 0.66, 2.5), (-0.5, 1.95, 0.72, 0.68, 2.7), (1.0, 1.93, 0.76, 0.66, 2.8), (2.5, 1.92, 0.76, 0.63, 2.7), (4.0, 1.92, 0.70, 0.59, 2.4), (5.2, 1.93, 0.60, 0.55, 2.15), (6.15, 1.94, 0.52, 0.515, 2.0)])
    ang = np.arange(40) * 2 * np.pi / 40

    def anello(z, y, w, h, e, x=0.0):
        c, s = np.cos(ang), np.sin(ang)
        return np.stack([x + w * np.sign(c) * np.abs(c) ** (2 / e), y + h * np.sign(s) * np.abs(s) ** (2 / e), np.full(40, z)], 1)
    zz = np.concatenate([np.linspace(-7.3, -5.7, 9), np.linspace(-5.3, 6.15, 28)])
    from scipy.interpolate import PchipInterpolator
    f = PchipInterpolator(S[:, 0], S[:, 1:])
    b.fascia([anello(z, *f(z)) for z in zz], J, liscio=60)
    b.tubo([(0, 1.76, -7.28), (0, 1.76, -7.85)], 0.013, o.mat("acciaio"), 8)
    # dorso dietro l'abitacolo
    D = PchipInterpolator([-3.1, -2.4, -1.0, 1.5, 4.0, 5.9], np.array([(2.42, 0.40, 0.46, 2.0), (2.44, 0.40, 0.44, 2.0), (2.44, 0.38, 0.36, 2.0), (2.40, 0.34, 0.28, 2.0), (2.34, 0.28, 0.22, 2.0), (2.30, 0.16, 0.12, 2.0)]))
    b.fascia([anello(z, *D(z)) for z in np.linspace(-3.1, 5.9, 20)], J, liscio=60)
    # tettuccio: vetro, telaio, montanti
    C = PchipInterpolator([-5.25, -4.9, -4.3, -3.6, -3.05], np.array([(2.18, 0.06, 0.04), (2.20, 0.25, 0.20), (2.26, 0.385, 0.46), (2.33, 0.41, 0.54), (2.40, 0.405, 0.495)]))
    b.fascia([anello(z, *C(z), 2.1) for z in np.linspace(-5.25, -3.05, 16)], W, liscio=70)
    for z, k in ((-4.42, 1.012), (-3.06, 1.012)):
        a = [anello(z + d, C(z + d)[0], C(z + d)[1] * k, C(z + d)[2] * k, 2.1) for d in ((-0.03, 0.03) if z < -4 else (-0.05, 0.01))]
        b.fascia(a, J, tappi=(False, False), liscio=60)
    # ugello
    b.tornito((0, 1.94, 6.10), (0, 1.94, 7.2), [(0, 0.525), (0.10, 0.525), (0.14, 0.50), (0.95, 0.375), (0.96, 0.350), (0.55, 0.40), (0.40, 0.0)], o.mat("ferro"), 36, 25)
    for i in range(18):
        t = 2 * math.pi * i / 18
        d = np.array([math.cos(t), math.sin(t), 0])
        b.tubo([np.array([0, 1.94, 6.26]) + d * 0.497, np.array([0, 1.94, 7.04]) + d * 0.379], 0.009, N, 4)
    b.tornito((0, 1.94, 6.98), (0, 1.94, 7.10), [(0, 0.36), (0.05, 0.395), (0.10, 0.36), (0.115, 0.0)], R, 28)
    n0 = len(b.pezzi)
    # presa d'aria destra, chiusa con il coperchio rosso
    I = PchipInterpolator([-2.35, -1.5, 0.0, 1.8, 3.4], np.array([(1.93, 0.245, 0.44, 5.0), (1.93, 0.275, 0.46, 4.4), (1.92, 0.30, 0.48, 3.8), (1.90, 0.26, 0.42, 3.0), (1.90, 0.10, 0.22, 2.2)]))
    X = PchipInterpolator([-2.35, -1.5, 0, 1.8, 3.4], [0.90, 0.90, 0.86, 0.76, 0.66])
    sez = [anello(z, *I(z), x=float(X(z))) for z in np.linspace(-2.35, 3.4, 18)]
    sez[0][:, 2] += (sez[0][:, 0] - 0.90) * 0.9  # bocca obliqua
    c0 = sez[0].mean(0)
    dentro = [c0 + (sez[0] - c0) * 0.90 + [0, 0, 0.012], c0 + (sez[0] - c0) * 0.86 + [0, 0, 0.35]]
    b.fascia(sez, J, tappi=(False, True), liscio=60)
    b.fascia([sez[0], dentro[0]], J, tappi=(False, False), liscio=60)
    b.fascia([c0 + (sez[0] - c0) * 0.90 + [0, 0, 0.03], c0 + (sez[0] - c0) * 0.88 - [0, 0, 0.035], c0 + (sez[0] - c0) * 0.80 - [0, 0, 0.055]], R, liscio=50)
    b.tubo([c0 + [0.02, 0.10, -0.05], c0 + [0.0, 0.08, -0.12], c0 + [0.0, -0.08, -0.12], c0 + [0.02, -0.10, -0.05]], 0.012, N, 6)
    b.scatola((0.655, 1.93, -1.9), (0.02, 0.43, 0.62), J, 0.006)

    def ala(radice, punta, spess, mat=J, quota=0.0):
        """Superficie sottile: radice e punta = (x, y, z davanti, z dietro)."""
        c = np.linspace(0, 1, 13)
        prof = 5 * spess * (0.2969 * np.sqrt(c) - 0.1260 * c - 0.3516 * c ** 2 + 0.2843 * c ** 3 - 0.1036 * c ** 4)
        prof[-1] = 0.0012
        giro = np.concatenate([np.stack([c, prof], 1), np.stack([c[::-1], -prof[::-1]], 1)[:-1]])
        r, p = np.asarray(radice, float), np.asarray(punta, float)
        su = np.array([-(p[1] - r[1]), p[0] - r[0], 0.0])
        su /= np.linalg.norm(su)
        out = []
        for t in np.linspace(0, 1, 9).tolist() + [1.006]:
            q = r + (p - r) * min(t, 1)
            corda, k = q[3] - q[2], (1 if t <= 1 else 0.35)
            m = (q[2] + q[3]) / 2
            base = np.array([q[0], q[1], 0]) + (p[:3] - r[:3]) * [1, 1, 0] * max(t - 1, 0) * 1.0
            out.append([base + su * h * corda * k + np.array([0, 0, m + (q[2] + g_ * corda - m) * (1 if t <= 1 else 0.985)]) for g_, h in giro])
        return b.fascia(out, mat, liscio=50)
    ala((0.60, 1.90, -0.95, 3.75), (4.62, 1.84, 2.45, 3.85), 0.05)
    tegola(b, [(0.60, 1.90, -3.1), (0.78, 1.90, -1.2), (1.05, 1.90, -0.45), (0.60, 1.90, -0.45)], 0.02, J, 0.008)
    ala((0.50, 1.90, 4.55, 6.35), (2.62, 1.78, 5.95, 6.75), 0.045)
    for x, z in ((1.25, 3.50), (3.0, 3.62)):  # cerniere e perni sotto l'ala
        b.scatola((x, 1.80, z), (0.035, 0.05, 0.28), J, 0.015)
    b.tornito((4.66, 1.84, 2.2), (4.66, 1.84, 4.0), [(0, 0.005), (0.15, 0.035), (0.4, 0.045), (1.6, 0.045), (1.8, 0.02)], J, 12)
    # carrello principale
    b.tubo([(0.62, 1.50, 1.35), (1.18, 0.86, 1.42), (1.24, 0.36, 1.45)], 0.055, o.mat("zincato"), 10)
    b.tubo([(0.55, 1.42, 0.75), (1.18, 0.80, 1.38)], 0.028, o.mat("zincato"), 8)
    ruota(b, 1.36, 1.45, 0.36, 0.20, o.mat("zincato"), 1, 0)
    tegola(b, [(1.05, 1.44, 0.95), (1.24, 0.80, 1.05), (1.24, 0.80, 1.80), (1.05, 1.44, 1.95)], 0.02, J, 0.006)
    b.scatola((0.70, 1.36, 1.35), (0.16, 0.03, 0.45), N, 0)
    b.specchia(n0)
    # carrello anteriore
    b.tubo([(0, 1.45, -3.55), (0, 0.30, -3.72)], 0.05, o.mat("zincato"), 10)
    b.tubo([(0, 1.36, -2.95), (0, 0.80, -3.62)], 0.026, o.mat("zincato"), 8)
    b.scatola((0, 1.30, -3.40), (0.17, 0.03, 0.55), N, 0)
    for s in (1, -1):
        tegola(b, [(s * 0.17, 1.36, -3.95), (s * 0.20, 0.98, -3.9), (s * 0.20, 0.98, -2.9), (s * 0.17, 1.36, -2.85)][::s], 0.015, J, 0.005)
    b.tornito((0.06, 0.72, -3.76), (0.06, 0.72, -3.80), [(0, 0.055), (0.03, 0.055), (0.04, 0.0)], o.mat("faro"), 14)
    ruota(b, 0, -3.74, 0.29, 0.17, o.mat("zincato"), 1, 0)
    # deriva con timone, antenne
    c = np.linspace(0, 1, 13)
    prof = 5 * 0.05 * (0.2969 * np.sqrt(c) - 0.1260 * c - 0.3516 * c ** 2 + 0.2843 * c ** 3 - 0.1036 * c ** 4)
    prof[-1] = 0.0012
    giro = np.concatenate([np.stack([c, prof], 1), np.stack([c[::-1], -prof[::-1]], 1)[:-1]])
    sez = []
    for t in np.linspace(0, 1, 9):
        y, z0, z1 = 2.38 + t * 2.34, 2.75 + t * 2.55 - 0.35 * (1 - t) ** 3 * 2, 6.10 + t * 0.55
        sez.append([(h * (z1 - z0), y, z0 + g_ * (z1 - z0)) for g_, h in giro])
    b.fascia(sez, J, liscio=50)
    b.tornito((0, 4.74, 5.05), (0, 4.74, 6.85), [(0, 0.004), (0.2, 0.05), (0.7, 0.065), (1.5, 0.055), (1.8, 0.01)], J, 14)
    b.tornito((0, 2.55, 5.55), (0, 2.50, 6.75), [(0, 0.10), (0.6, 0.13), (1.05, 0.10), (1.2, 0.03)], J, 14)
    b.lastra([(-1.45, 2.78), (-1.32, 3.0), (-1.18, 3.0), (-1.12, 2.77)], -0.008, 0.008, N, 0.003)
    b.lastra([(-2.2, 1.32), (-2.1, 1.14), (-1.95, 1.14), (-1.88, 1.31)], -0.008, 0.008, N, 0.003)
    for p in ((0.55, 2.36, -2.1), (-0.55, 2.36, -2.1), (0.58, 2.36, 3.1), (-0.58, 2.36, 3.1)):  # golfari
        b.tubo([(p[0], p[1] + 0.03 + 0.035 * math.sin(t), p[2] + 0.035 * math.cos(t)) for t in np.linspace(0, 2 * np.pi, 13)[:-1]], 0.010, o.mat("acciaio"), 6, True)
    return b


def gancio(o):
    """Gancio da carico con peso e girevole. Origine: dove si appoggia l'anello delle cinghie; la corda entra dall'alto."""
    b = Banco("gancio")
    b.o = o
    G, F, A = o.mat("giallo"), o.mat("ferro"), o.mat("zincato")
    b.tornito((0, 0.215, 0), (0, 0.56, 0), [(0, 0.030), (0.012, 0.055), (0.035, 0.082), (0.07, 0.093), (0.17, 0.093), (0.205, 0.080), (0.225, 0.052), (0.235, 0.036), (0.27, 0.036), (0.28, 0.030), (0.345, 0.027), (0.345, 0.0)], G, 28, 32)
    b.tornito((0, 0.30, 0), (0, 0.38, 0), [(0.0, 0.0935), (0.008, 0.0955), (0.045, 0.0955), (0.053, 0.0935)], o.mat("nero"), 28, 60)
    b.tornito((0, 0.165, 0), (0, 0.225, 0), [(0, 0.022), (0.01, 0.036), (0.045, 0.036), (0.055, 0.026)], A, 18, 35)
    P = np.array([(0.0, 0.205), (0.004, 0.180), (0.030, 0.148), (0.064, 0.108), (0.079, 0.055), (0.068, 0.002), (0.036, -0.034), (-0.006, -0.043), (-0.047, -0.028), (-0.072, 0.008), (-0.079, 0.045), (-0.080, 0.072)])
    raggi = [0.020, 0.021, 0.022, 0.024, 0.027, 0.030, 0.032, 0.031, 0.027, 0.021, 0.015, 0.009]
    from scipy.interpolate import CubicSpline
    t = np.linspace(0, len(P) - 1, 34)
    b.tubo([(x, y, 0) for x, y in CubicSpline(np.arange(len(P)), P)(t)], np.interp(t, np.arange(len(P)), raggi), F, 14)
    b.cilindro((0.024, 0.152, -0.027), (0.024, 0.152, 0.027), 0.009, A, 12)
    return b


def sicura(o):
    """Linguetta a molla che chiude il gancio. Origine sul suo perno."""
    b = Banco("sicura")
    b.o = o
    A = o.mat("zincato")
    d = np.array([-0.104, -0.080, 0.0])
    n = np.array([-d[1], d[0], 0]) / np.linalg.norm(d)
    for z in (-0.019, 0.019):
        b.fascia([[np.array([0, 0, z + s]) + n * 0.011, np.array([0, 0, z + s]) - n * 0.011, d + [0, 0, z * 0.4 + s] - n * 0.007, d + [0, 0, z * 0.4 + s] + n * 0.007] for s in (-0.002, 0.002)], A, smusso=0.0008)
    b.fascia([[d * k + [0, 0, -w] + n * 0.009, d * k + [0, 0, w] + n * 0.009, d * k + [0, 0, w] + n * 0.013, d * k + [0, 0, -w] + n * 0.013] for k, w in ((0.05, 0.020), (0.5, 0.016), (1.0, 0.011))], A, smusso=0.0)
    b.cilindro((0, 0, -0.024), (0, 0, 0.024), 0.0065, A, 10)
    return b


OGGETTI = {"barile": barile, "cassa": cassa, "rete": merci, "auto": auto, "tronchi": tronchi, "container": container, "fuoristrada": fuoristrada, "masso": masso, "camion": camion, "caccia": caccia, "gancio": gancio, "sicura": sicura}
