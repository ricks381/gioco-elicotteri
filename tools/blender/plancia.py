"""Cruscotto, consolle centrale e pannello sul soffitto del Chinook, disegnati nitidi: nell'originale un pixel copriva un centimetro.
Le superfici restano quelle dell'originale (`mappa` dice dove cade ogni punto). Gli strumenti vivi (src/vehicles/cruscotto.ts) si appoggiano sopra; qui ci sono piastre, viti, interruttori e scritte.
Uscita: un'immagine quadrata e l'elenco delle levette e manopole da fare in rilievo, come (superficie, x, y, tipo)."""
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

LATO = 2048
# origine in pixel, pixel per metro e punto dell'origine sulla superficie (metri): x verso destra, y verso il basso
ZONE = {"pannello": ((12, 8), (1000, 1036.5), (-1.0, -0.485)), "consolle": ((12, 700), (1100, 1100), (-0.245, 0.0)), "soffitto": ((580, 700), (1100, 1100), (-0.35, 0.0)), "pavimento": ((1364, 1640), (280, 280), (-1.21, -6.45))}
FONDO, PIASTRA, SCURO, CHIARO = (46, 47, 48), (62, 63, 64), (20, 21, 22), (92, 94, 95)
BIANCO, VERDE, AMBRA, ROSSO, GIALLO = (205, 208, 202), (70, 150, 92), (150, 104, 34), (150, 34, 26), (196, 156, 34)

# contorno del cruscotto visto da dietro (x, altezza) e profili (altezza, z) di consolle e soffitto, misurati sul modello
CONTORNO = [(-0.821, 0.388), (-0.953, 0.273), (-0.953, 0.072), (-0.908, 0.010), (-0.713, 0.010), (-0.639, -0.027), (-0.544, -0.027), (-0.469, 0.009), (-0.240, 0.009), (-0.240, -0.155), (0.220, -0.155), (0.220, 0.009),
            (0.449, 0.009), (0.524, -0.027), (0.619, -0.027), (0.693, 0.009), (0.888, 0.009), (0.933, 0.071), (0.933, 0.272), (0.801, 0.387), (0.647, 0.449), (0.237, 0.473), (-0.257, 0.474), (-0.667, 0.450)]
PROFILI = {"consolle": ((-0.155, -6.606), (-0.488, -6.211), (-0.507, -5.706), (-0.678, -5.624)),
           # il soffitto si legge guardando in su: l'alto delle scritte sta verso la coda
           "soffitto": ((1.446, -5.882), (1.1725, -6.0325), (1.0205, -6.654), (1.0575, -6.7105))}
PIANO = (0.2, -6.705, -0.2725)  # cruscotto: a questa altezza sta a questa z, e arretra di tanto per metro
VUOTO = (1360, 720)  # angolo di una zona dell'immagine senza scritte, per i fianchi


def lungo(zona, y, z):
    """Metri lungo il profilo per i punti (altezza, z)."""
    k = np.array(PROFILI[zona])
    q = np.stack([y, z], -1)
    lung = np.r_[0, np.cumsum(np.linalg.norm(np.diff(k, axis=0), axis=1))]
    meglio, s = np.full(len(q), np.inf), np.zeros(len(q))
    for i in range(len(k) - 1):
        v = k[i + 1] - k[i]
        t = np.clip((q - k[i]) @ v / (v @ v), 0, 1)
        d = np.linalg.norm(q - k[i] - t[:, None] * v, axis=1)
        s = np.where(d < meglio, lung[i] + t * np.linalg.norm(v), s)
        meglio = np.minimum(meglio, d)
    return s


def nel_mondo(zona, x, y):
    """Punto e normale di un comando dato in coordinate della sua zona."""
    if zona == "pannello":
        n = np.array([0, -PIANO[2], 1])
        return np.array([x, -y, PIANO[1] + (-y - PIANO[0]) * PIANO[2]]), n / np.linalg.norm(n)
    k = np.array(PROFILI[zona])
    lung = np.r_[0, np.cumsum(np.linalg.norm(np.diff(k, axis=0), axis=1))]
    i = int(np.clip(np.searchsorted(lung, y) - 1, 0, len(k) - 2))
    v = (k[i + 1] - k[i]) / (lung[i + 1] - lung[i])
    p = k[i] + v * (y - lung[i])
    n = np.array([0, v[1], -v[0]])  # davanti a chi legge: consolle verso l'alto, soffitto verso il basso
    return np.array([x, *p]), n


def mappa(zona, P, N):
    """Coordinate della texture per punti del mondo; `zona` None = fianchi, in tinta unita."""
    if zona == "pannello":
        return uv(zona, P[:, 0], -P[:, 1])
    if zona == "pavimento":
        return uv(zona, P[:, 0], P[:, 2])
    if zona:
        return uv(zona, P[:, 0], lungo(zona, P[:, 1], P[:, 2]))
    asse = np.abs(N).argmax(1)
    a, b = np.where(asse == 0, P[:, 2], P[:, 0]), np.where(asse == 1, P[:, 2], P[:, 1])
    return np.stack([VUOTO[0] + 330 + (a - a.mean()) * 160, VUOTO[1] + 640 + (b - b.mean()) * 160], -1) / LATO


def uv(zona, x, y):
    (ox, oy), (sx, sy), (x0, y0) = ZONE[zona]
    return np.stack([(ox + (np.asarray(x) - x0) * sx) / LATO, (oy + (np.asarray(y) - y0) * sy) / LATO], -1)


class Tela:
    def __init__(self, k=2):
        self.k = k
        self.im = Image.new("RGB", (LATO * k, LATO * k), FONDO)
        self.d = ImageDraw.Draw(self.im)
        self.rilievi = []
        self.zona = "pannello"

    def p(self, x, y):
        return tuple(uv(self.zona, x, y) * LATO * self.k)

    def s(self, m):
        return m * ZONE[self.zona][1][0] * self.k

    def testo(self, x, y, t, alto=0.0055, colore=BIANCO):
        self.d.text(self.p(x, y), t, fill=colore, font=ImageFont.load_default(max(8, self.s(alto) * 1.32)), anchor="mm")

    def retta(self, x0, y0, x1, y1, colore, r=0.0, bordo=None, largo=0.0008):
        self.d.rounded_rectangle([*self.p(x0, y0), *self.p(x1, y1)], self.s(r), fill=colore, outline=bordo, width=max(1, round(self.s(largo))))

    def cerchio(self, x, y, r, colore, bordo=None, largo=0.0008):
        a, b = self.p(x, y)
        q = self.s(r)
        self.d.ellipse([a - q, b - q, a + q, b + q], fill=colore, outline=bordo, width=max(1, round(self.s(largo))))

    def linea(self, x0, y0, x1, y1, colore, largo=0.0008):
        self.d.line([*self.p(x0, y0), *self.p(x1, y1)], fill=colore, width=max(1, round(self.s(largo))))

    def vite(self, x, y, r=0.0026):
        self.cerchio(x, y + 0.0005, r * 1.25, SCURO)
        self.cerchio(x, y, r, CHIARO)
        a = (x * 977 + y * 613) % 3.14
        c, s = np.cos(a) * r * 0.8, np.sin(a) * r * 0.8
        self.linea(x - c, y - s, x + c, y + s, SCURO, 0.0007)

    def piastra(self, x0, y0, x1, y1, nome="", colore=PIASTRA, viti=True):
        """Una piastra avvitata: ombra attorno, filo di luce sopra, nome in alto."""
        self.retta(x0 - 0.0012, y0 - 0.0012, x1 + 0.0012, y1 + 0.0018, SCURO, 0.004)
        self.retta(x0, y0, x1, y1, colore, 0.003)
        self.linea(x0 + 0.003, y0 + 0.0006, x1 - 0.003, y0 + 0.0006, CHIARO, 0.0007)
        if viti:
            for x in (x0 + 0.006, x1 - 0.006):
                for y in (y0 + 0.006, y1 - 0.006):
                    self.vite(x, y)
        if nome:
            self.testo((x0 + x1) / 2, y0 + 0.0075, nome)

    def levetta(self, x, y, nome="", su=True, vera=True):
        self.cerchio(x, y, 0.0062, SCURO)
        self.cerchio(x, y, 0.0048, CHIARO)
        self.cerchio(x, y, 0.0026, SCURO)
        if vera:
            self.rilievi.append((self.zona, x, y, "su" if su else "giu"))
        else:
            self.linea(x, y, x, y + (-0.008 if su else 0.008), (176, 178, 176), 0.0034)
        if nome:
            self.testo(x, y + 0.0145, nome, 0.0046)

    def manopola(self, x, y, r=0.0095, nome="", giro=0.7, vera=True):
        for a in np.linspace(-2.2, 2.2, 7):
            self.linea(x + np.sin(a) * r * 1.2, y - np.cos(a) * r * 1.2, x + np.sin(a) * r * 1.42, y - np.cos(a) * r * 1.42, BIANCO, 0.0007)
        self.cerchio(x, y + 0.001, r * 1.08, SCURO)
        self.cerchio(x, y, r, (34, 35, 36), CHIARO)
        self.linea(x, y, x + np.sin(giro) * r * 0.9, y - np.cos(giro) * r * 0.9, BIANCO, 0.0014)
        if vera:
            self.rilievi.append((self.zona, x, y, "manopola"))
        if nome:
            self.testo(x, y + r * 1.42 + 0.0065, nome, 0.0046)

    def finestra(self, x, y, l, h, t="", colore=VERDE):
        self.retta(x - l / 2 - 0.002, y - h / 2 - 0.002, x + l / 2 + 0.002, y + h / 2 + 0.002, SCURO, 0.002, CHIARO)
        self.retta(x - l / 2, y - h / 2, x + l / 2, y + h / 2, (10, 14, 12), 0.001)
        if t:
            self.testo(x, y, t, h * 0.62, colore)

    def tasti(self, x0, y0, colonne, righe, passo=(0.014, 0.012), nomi=None):
        for j in range(righe):
            for i in range(colonne):
                x, y = x0 + i * passo[0], y0 + j * passo[1]
                self.retta(x - passo[0] * 0.40, y - passo[1] * 0.38, x + passo[0] * 0.40, y + passo[1] * 0.40, SCURO, 0.0012)
                self.retta(x - passo[0] * 0.36, y - passo[1] * 0.36, x + passo[0] * 0.36, y + passo[1] * 0.32, (78, 80, 80), 0.001)
                n = nomi[(j * colonne + i) % len(nomi)] if nomi else ""
                if n:
                    self.testo(x, y - 0.0003, n, min(passo[1] * 0.40, passo[0] * 0.92 / len(n)))

    def spie(self, x0, y0, colonne, righe, nomi, passo=(0.026, 0.0115), colore=AMBRA):
        for j in range(righe):
            for i in range(colonne):
                x, y = x0 + i * passo[0], y0 + j * passo[1]
                self.retta(x - passo[0] * 0.46, y - passo[1] * 0.42, x + passo[0] * 0.46, y + passo[1] * 0.42, (24, 23, 20), 0.0008, SCURO)
                self.testo(x, y, nomi[(j * colonne + i) % len(nomi)], passo[1] * 0.42, colore)

    def orologio(self, x, y, d, nome="", massimo=10, ago=0.6, tacche=10, archi=True):
        """Strumento a lancetta, fermo: i sei che contano sono vivi e stanno sopra il disegno."""
        r = d / 2
        self.retta(x - r * 1.06, y - r * 1.06, x + r * 1.06, y + r * 1.06, (40, 41, 42), r * 0.5, SCURO)
        self.cerchio(x, y, r, (30, 31, 32), CHIARO, 0.001)
        self.cerchio(x, y, r * 0.88, (11, 12, 13))
        g = lambda v: -2.4 + 4.8 * v
        if archi:
            a, b = self.p(x, y)
            q = self.s(r * 0.83)
            self.d.arc([a - q, b - q, a + q, b + q], np.degrees(g(0.35)) - 90, np.degrees(g(0.8)) - 90, fill=VERDE, width=max(1, round(self.s(d * 0.028))))
            self.d.arc([a - q, b - q, a + q, b + q], np.degrees(g(0.9)) - 90, np.degrees(g(1)) - 90, fill=ROSSO, width=max(1, round(self.s(d * 0.028))))
        for i in range(tacche * 2 + 1):
            a = g(i / tacche / 2)
            l = 0.66 if i % 2 == 0 else 0.73
            self.linea(x + np.sin(a) * r * l, y - np.cos(a) * r * l, x + np.sin(a) * r * 0.8, y - np.cos(a) * r * 0.8, BIANCO, d * (0.014 if i % 2 == 0 else 0.008))
            if i % 4 == 0:
                self.testo(x + np.sin(a) * r * 0.52, y - np.cos(a) * r * 0.52, f"{round(massimo * i / tacche / 2)}", d * 0.085)
        if nome:
            self.testo(x, y - r * 0.27, nome, d * 0.080, (165, 168, 164))
        a = g(ago)
        self.linea(x - np.sin(a) * r * 0.15, y + np.cos(a) * r * 0.15, x + np.sin(a) * r * 0.72, y - np.cos(a) * r * 0.72, BIANCO, d * 0.024)
        self.cerchio(x, y, r * 0.12, (40, 42, 42))


def disegna(uscita):
    t = Tela()
    # ---------------------------------------------------------------- cruscotto. y verso il basso = -(altezza)
    q = lambda y: -y
    # la piastra di fondo segue il contorno del cruscotto, con un filo di luce sul bordo
    c = np.array(CONTORNO)
    centro = np.array([0, 0.2])
    dentro = [t.p(*((v - centro) * (1 - m / np.abs(v - centro).max()) + centro) * (1, -1)) for m in (0.006, 0.010) for v in c]
    t.d.polygon(dentro[:len(c)], fill=SCURO)
    t.d.polygon(dentro[len(c):], fill=PIASTRA)
    t.d.line([*dentro[len(c):], dentro[len(c)]], fill=(80, 82, 83), width=3)
    t.piastra(-0.318, q(0.335), -0.032, q(-0.004), viti=False)
    t.piastra(-0.027, q(0.318), 0.322, q(0.014), viti=False)
    for x, y in ((-0.935, 0.262), (-0.935, 0.085), (-0.80, 0.375), (-0.66, 0.432), (-0.45, 0.445), (-0.25, 0.457), (0.23, 0.457), (0.43, 0.445), (0.64, 0.432), (0.782, 0.375), (0.915, 0.262), (0.915, 0.085),
                 (-0.88, 0.024), (-0.72, 0.024), (-0.43, 0.024), (-0.335, 0.024), (0.335, 0.024), (0.41, 0.024), (0.70, 0.024), (0.87, 0.024), (-0.60, -0.014), (0.57, -0.014)):
        t.vite(x, q(y))
    for x, y, d, n, m, a in ((-0.893, 0.247, 0.078, "TRIM", 10, 0.5), (-0.893, 0.160, 0.078, "TEMP °C", 50, 0.42), (-0.893, 0.075, 0.074, "HYD PSI", 40, 0.62),
                             (0.361, 0.288, 0.066, "XMSN °C", 15, 0.5), (0.361, 0.214, 0.066, "OIL PSI", 10, 0.6), (0.361, 0.140, 0.066, "HYD 1", 40, 0.66), (0.361, 0.066, 0.066, "HYD 2", 40, 0.64),
                             (-0.262, 0.112, 0.074, "VOLT DC", 30, 0.8), (-0.262, 0.034, 0.070, "AC LOAD", 15, 0.35)):
        t.orologio(x, q(y), d, n, m, a)
    # rilevatore di minacce radar: schermo tondo verde
    t.cerchio(-0.232, q(0.252), 0.057, (32, 33, 34), CHIARO, 0.0012)
    t.cerchio(-0.232, q(0.252), 0.049, (16, 44, 40))
    for r in (0.016, 0.032, 0.046):
        t.cerchio(-0.232, q(0.252), r, None, (44, 104, 84), 0.0008)
    for a in np.arange(8) * np.pi / 4:
        t.linea(-0.232 + np.sin(a) * 0.016, q(0.252) + np.cos(a) * 0.016, -0.232 + np.sin(a) * 0.046, q(0.252) + np.cos(a) * 0.046, (44, 104, 84), 0.0008)
    t.manopola(-0.150, q(0.294), 0.0085, "BRT", 0.4)
    t.levetta(-0.118, q(0.294), "PWR")
    t.levetta(-0.088, q(0.294), "TEST", False)
    t.spie(-0.137, q(0.232), 2, 3, ["MISSILE", "RADAR", "LOW", "SEARCH", "TRACK", "SELF T"], (0.044, 0.0135))
    t.tasti(-0.150, q(0.180), 5, 1, (0.020, 0.014), ["1", "2", "3", "4", "5"])
    # maniglie antincendio con la cornice a strisce
    t.retta(-0.118, q(0.452), 0.148, q(0.352), (52, 53, 54), 0.006, SCURO)
    for i in range(38):
        x = -0.112 + i * 0.00686
        for y in (0.4475, 0.3565):
            t.linea(x, q(y - 0.003), x + 0.0045, q(y + 0.003), GIALLO, 0.0028)
    for x, n in ((-0.052, "1"), (0.082, "2")):
        t.retta(x - 0.044, q(0.425), x + 0.044, q(0.383), SCURO, 0.006)
        t.retta(x - 0.040, q(0.421), x + 0.040, q(0.388), (128, 30, 24), 0.005, (72, 16, 12), 0.0014)
        t.testo(x, q(0.409), f"FIRE PULL {n}", 0.0078, (226, 220, 206))
        t.testo(x, q(0.3965), "FUEL SHUT-OFF", 0.0050, (226, 220, 206))
        t.testo(x, q(0.3725), f"ENG {n}", 0.006)
    t.levetta(0.015, q(0.415), "DISCH", vera=False)
    for x in (-0.56, 0.62):
        t.retta(x - 0.034, q(0.428), x + 0.034, q(0.398), SCURO, 0.002)
        t.retta(x - 0.032, q(0.426), x + 0.032, q(0.400), (64, 46, 18), 0.0015)
        t.testo(x, q(0.413), "MASTER CAUTION", 0.0050, (214, 158, 58))
    for x, n in ((-0.735, "157"), (0.715, "157")):
        t.finestra(x, q(0.388), 0.046, 0.017, n, BIANCO)
    for x in (-0.44, -0.30, 0.30, 0.44):
        t.manopola(x, q(0.408), 0.0075, "FLOOD" if x < 0 else "PANEL", x * 3)
    # parte bassa al centro
    t.piastra(-0.232, 0.012, -0.092, 0.148, "HYD")
    for i, n in enumerate(("FLT 1", "FLT 2", "UTIL")):
        t.levetta(-0.196 + i * 0.034, 0.045, n)
        t.levetta(-0.196 + i * 0.034, 0.095, ("PTU", "RAMP", "ISOL")[i], i == 1)
    t.piastra(-0.086, 0.012, 0.070, 0.148, "XPDR")
    t.finestra(-0.008, 0.043, 0.105, 0.024, "1200  C", VERDE)
    for i in range(4):
        t.manopola(-0.063 + i * 0.037, 0.093, 0.0085, ("M1", "M2", "M3", "ALT")[i], -1 + i * 0.6)
    t.piastra(0.076, 0.012, 0.212, 0.148, "AFCS")
    t.tasti(0.108, 0.047, 3, 2, (0.036, 0.025), ["1", "BOTH", "2", "HDG", "RAD", "BARO"])
    t.levetta(0.110, 0.108, "PTCH")
    t.levetta(0.144, 0.108, "ROLL")
    t.levetta(0.178, 0.108, "YAW")

    # ---------------------------------------------------------------- consolle: y = metri dal bordo alto lungo la superficie
    t.zona = "consolle"
    t.retta(-0.245, 0.0, 0.245, 1.22, FONDO)
    sx, dx = (-0.178, -0.006), (0.004, 0.176)

    def radio(lato, y, nome, freq):
        a, b = lato
        m = (a + b) / 2
        t.piastra(a, y, b, y + 0.092, nome)
        t.finestra(m, y + 0.028, 0.092, 0.018, freq)
        for i in range(4):
            t.manopola(a + 0.027 + i * 0.0395, y + 0.062, 0.0088, ("OFF", "SQL", "CHAN", "VOL")[i], -1.2 + i * 0.7)

    def interfono(lato, y):
        a, b = lato
        t.piastra(a, y, b, y + 0.092, "INTERPHONE")
        for i in range(5):
            t.levetta(a + 0.024 + i * 0.026, y + 0.032, ("1", "2", "3", "4", "NAV")[i], i % 2 == 0)
        t.manopola(a + 0.045, y + 0.068, 0.0095, "", 0.3)
        t.manopola(a + 0.120, y + 0.068, 0.0095, "", -0.6)

    def navigatore(lato, y):
        a, b = lato
        m = (a + b) / 2
        t.piastra(a, y, b, y + 0.150, "DOPPLER / GPS NAV")
        t.finestra(m, y + 0.041, 0.136, 0.046)
        for i, r in enumerate(("N 44 06 12", "E 010 24 50", "TRK 157  GS 118")):
            t.testo(m, y + 0.027 + i * 0.0145, r, 0.0088, (86, 190, 112))
        t.tasti(a + 0.032, y + 0.081, 6, 4, (0.0218, 0.0162), list("123ABC456DEF789GHI0") + ["ENT", "CLR", "TGT", "KYB", "F1"])

    def gancio(lato, y):
        a, b = lato
        t.piastra(a, y, b, y + 0.120, "CARGO HOOK")
        for i, n in enumerate(("FWD", "MID", "AFT")):
            x = a + 0.036 + i * 0.050
            t.retta(x - 0.0145, y + 0.021, x + 0.0145, y + 0.047, (120, 30, 24), 0.002, SCURO)
            t.testo(x, y + 0.034, n, 0.0072)
            t.levetta(x, y + 0.071, ("ARM", "OPEN", "ARM")[i], i != 1)
        t.testo((a + b) / 2, y + 0.106, "EMERG REL ALL", 0.0055, GIALLO)

    def luci(lato, y, nome="LIGHTING"):
        a, b = lato
        t.piastra(a, y, b, y + 0.120, nome)
        for i in range(3):
            t.manopola(a + 0.036 + i * 0.050, y + 0.040, 0.0098, ("INST", "CONS", "DOME")[i], -0.6 + i)
            t.levetta(a + 0.036 + i * 0.050, y + 0.086, ("POS", "ANTI-C", "FORM")[i], i != 2)

    radio(sx, 0.020, "UHF-AM", "254.150")
    radio(dx, 0.020, "VHF-FM", "30.875")
    navigatore(sx, 0.120)
    interfono(dx, 0.120)
    radio(dx, 0.220, "VHF-AM", "121.500")
    interfono(sx, 0.278)
    gancio(dx, 0.320)
    luci(sx, 0.378)
    radio(dx, 0.448, "HF-SSB", "6.7120")
    t.piastra(sx[0], 0.532, sx[1], 0.700, "RAMP / DOOR")
    t.levetta(-0.142, 0.572, "UP")
    t.levetta(-0.092, 0.572, "STOP", False)
    t.levetta(-0.042, 0.572, "DOWN", False)
    t.spie(-0.142, 0.614, 3, 2, ["RAMP", "DOOR", "HATCH", "OPEN", "CLOSED", "LOCK"], (0.050, 0.017))
    t.manopola(-0.092, 0.665, 0.014, "", 0.9)
    t.piastra(dx[0], 0.548, dx[1], 0.700, "ENGINE CONDITION")
    for i, x in enumerate((0.052, 0.128)):
        t.retta(x - 0.006, 0.576, x + 0.006, 0.676, SCURO, 0.006, CHIARO)
        for k, n in enumerate(("FLT", "GND", "STOP")):
            t.testo(x + 0.021, 0.584 + k * 0.042, n, 0.0052)
        t.rilievi.append(("consolle", x, 0.590, "leva"))
    t.piastra(sx[0], 0.708, dx[1], 0.860, "POWER DISTRIBUTION")
    for j in range(3):
        for i in range(11):
            x, y = -0.158 + i * 0.0316, 0.744 + j * 0.036
            t.cerchio(x, y, 0.0072, SCURO)
            t.cerchio(x, y, 0.0056, (72, 74, 74), CHIARO)
            t.testo(x, y, str(5 + (i * 7 + j * 3) % 4 * 5), 0.0050)
            t.testo(x, y + 0.0135, ("HYD", "NAV", "UHF", "LTS", "ENG", "TRIM", "HOIST", "PITOT", "FUEL", "IFF", "DC")[(i + j * 4) % 11], 0.0036)
    t.piastra(sx[0], 0.868, dx[1], 1.018, "MISCELLANEOUS")
    for i in range(6):
        t.levetta(-0.150 + i * 0.060, 0.905, ("PITOT", "WIPER", "HEAT", "VENT", "ANTI-ICE", "TEST")[i], i % 3 != 1)
        t.levetta(-0.150 + i * 0.060, 0.965, ("SAS 1", "SAS 2", "GEN 1", "GEN 2", "APU", "BATT")[i], i % 4 != 2)
    t.piastra(sx[0], 1.030, dx[1], 1.200)
    t.testo(0, 1.115, "157", 0.022)

    # ---------------------------------------------------------------- soffitto: y = metri dal dietro
    t.zona = "soffitto"
    t.retta(-0.35, 0.0, 0.35, 1.03, FONDO)
    t.piastra(-0.335, 0.325, -0.115, 0.570, "FUEL CONTROL")
    t.piastra(-0.105, 0.325, 0.105, 0.570, "ENGINE START")
    t.piastra(0.115, 0.325, 0.325, 0.570, "ELECTRICAL")
    for c, nomi in ((-0.225, ("L FWD", "L MAIN", "L AFT", "X-FEED", "R FWD", "R MAIN", "R AFT", "REFUEL")), (0.0, ("ENG 1", "ENG 2", "IGN 1", "IGN 2", "MOTOR", "START", "FADEC 1", "FADEC 2")), (0.220, ("GEN 1", "GEN 2", "APU GEN", "BATT", "EXT PWR", "BUS TIE", "XFMR 1", "XFMR 2"))):
        for i, n in enumerate(nomi):
            t.levetta(c - 0.072 + (i % 4) * 0.048, 0.375 + (i // 4) * 0.060, n, (i * 5) % 3 != 1, vera=False)
        t.spie(c - 0.072, 0.502, 4, 2, ["ON", "OFF", "LOW", "FAIL"], (0.046, 0.0155), VERDE)
        t.manopola(c, 0.542, 0.010, "", 0.5)
    t.piastra(-0.335, 0.580, -0.005, 0.855, "ANTI-ICE / WINDSHIELD")
    t.piastra(0.005, 0.580, 0.325, 0.855, "INTERIOR LIGHTS")
    for c, s in ((-0.17, 0), (0.165, 1)):
        for i in range(5):
            t.manopola(c - 0.116 + i * 0.058, 0.635, 0.0125, (("PILOT", "CTR", "COPLT", "PITOT", "ENG"), ("PLT", "COPLT", "OVHD", "CARGO", "STBY"))[s][i], -1 + i * 0.5)
            t.levetta(c - 0.116 + i * 0.058, 0.705, ("ON", "AUTO", "ON", "TEST", "ON")[i], i != 3, vera=False)
        for j in range(2):
            for i in range(9):
                x, y = c - 0.128 + i * 0.032, 0.767 + j * 0.044
                t.cerchio(x, y, 0.0078, SCURO)
                t.cerchio(x, y, 0.0060, (72, 74, 74), CHIARO)
                t.testo(x, y, str(5 + (i * 3 + j) % 4 * 5), 0.0054)
                t.testo(x, y + 0.0145, ("LTS", "HYD", "AFCS", "XMSN", "HEAT", "CARGO", "RAMP", "NAV", "ICS")[(i + 4 * j) % 9], 0.0038)
    t.piastra(-0.335, 0.012, 0.325, 0.298, "CIRCUIT BREAKERS")
    for j in range(5):
        for i in range(18):
            x, y = -0.315 + i * 0.0365, 0.056 + j * 0.050
            t.cerchio(x, y, 0.0082, SCURO)
            t.cerchio(x, y, 0.0063, (74, 76, 76), CHIARO)
            t.testo(x, y, str(5 + (i * 7 + j * 5) % 4 * 5), 0.0056)
            t.testo(x, y + 0.0155, ("DC BUS", "ENG 1", "ENG 2", "HYD", "FUEL", "LTS", "ICS", "UHF", "VHF", "NAV", "HOOK", "RAMP", "APU", "TRIM", "HEAT", "WIPER", "PITOT", "IFF")[(i + j * 5) % 18], 0.0040)

    # ---------------------------------------------------------------- pavimento dei piloti: lamiere avvitate con strisce antiscivolo (x, z)
    t.zona = "pavimento"
    t.retta(-1.21, -6.46, 1.21, -5.87, SCURO)
    for i in range(6):
        x0 = -1.2 + i * 0.4
        t.retta(x0 + 0.004, -6.455, x0 + 0.396, -5.875, (58, 59, 58), 0.006, CHIARO, 0.004)
        for k in range(4):
            t.retta(x0 + 0.03, -6.43 + k * 0.137, x0 + 0.37, -6.335 + k * 0.137, (34, 35, 35), 0.012)
        for x in (x0 + 0.018, x0 + 0.382):
            for z in np.arange(-6.44, -5.88, 0.137):
                t.cerchio(x, z, 0.0055, CHIARO, SCURO, 0.003)

    im = t.im.resize((LATO, LATO), Image.LANCZOS)
    # usura: polvere chiara sulle piastre, polpastrelli attorno ai comandi
    a = np.asarray(im).astype(np.float32)
    g = np.random.default_rng(3).random((LATO // 8, LATO // 8)).astype(np.float32)
    m = np.asarray(Image.fromarray((g * 255).astype(np.uint8)).resize((LATO, LATO), Image.BICUBIC).filter(ImageFilter.GaussianBlur(5))).astype(np.float32) / 255 - 0.5
    fine = np.random.default_rng(4).normal(size=(LATO, LATO)).astype(np.float32)
    Image.fromarray(np.clip(a * (1 + m * 0.22 + fine * 0.015)[..., None], 0, 255).astype(np.uint8)).save(uscita)
    return t.rilievi


if __name__ == "__main__":
    import sys
    r = disegna(sys.argv[1])
    print(len(r), "comandi in rilievo")
