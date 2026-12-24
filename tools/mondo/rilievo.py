"""Forma del terreno: coste, pianure, montagne scavate dai fiumi, gola, dune, isolotto."""
import json
import os

import numpy as np
from scipy import ndimage as nd
from scipy.interpolate import PchipInterpolator
from skimage.graph import MCP_Geometric

from attrezzi import drena, frana, gocce, gradino, ingrandisci, lontano_da, mescola, montagne, rumore, strati

QUI = os.path.dirname(os.path.abspath(__file__))
LUOGHI = json.load(open(f'{QUI}/../../src/world/luoghi.json'))
SEME = 11

# linea della costa: per ogni z, la x dove comincia la terra
COSTA = PchipInterpolator(
    [-20480, -12000, -8000, -5120, -3600, -2500, -1700, -950, -350, 80, 500, 900, 1300, 2000, 2700, 3450, 4200, 5120, 8000, 12000, 20480],
    [3000, 600, -1700, -950, -900, -1280, -800, -280, -430, -800, -590, -560, -440, -300, -400, -980, -700, 60, 2600, 1600, 6000])
# falesie: per ogni z, quanto è alta la costa a picco
FALESIA = PchipInterpolator([-20480, -5120, -3300, -2500, -1800, -1350, -900, -250, 60, 380, 700, 2700, 3400, 3900, 4600, 20480], [40, 45, 55, 48, 26, 5, 0, 0, 14, 0, 0, 0, 32, 26, 6, 30])
ISOLE = [(-13500, -6500, 2800, 1500, 640), (-9300, 7600, 1700, 900, 300), (-18000, 2600, 2300, 2000, 820), (-6700, -8200, 800, 420, 150), (-8200, 9900, 700, 500, 140)]


def griglia(lato, celle):
    a = np.linspace(-lato / 2, lato / 2, celle + 1)
    return np.meshgrid(a, a)


def gauss(x, z, cx, cz, rx, rz=None, giro=0.0, esp=2.0):
    a = np.radians(giro)
    u, w = x - cx, z - cz
    u, w = u * np.cos(a) + w * np.sin(a), -u * np.sin(a) + w * np.cos(a)
    return np.exp(-((u / rx) ** 2 + (w / (rz or rx)) ** 2) ** (esp / 2))


def costa(x, z):
    """Metri dalla riva: positivi verso terra."""
    s = x - COSTA(z)
    s = s + 260 * strati(x, z, 1300, 3, SEME + 1) + 170 * strati(x, z, 340, 3, SEME + 2) + 45 * strati(x, z, 80, 3, SEME + 3)
    for i, (cx, cz, rx, rz, _) in enumerate(ISOLE):
        r = np.hypot((x - cx) / rx, (z - cz) / rz) + 0.5 * strati(x, z, rx * 0.6, 4, SEME + 40 + i)
        s = np.maximum(s, (1 - r) * min(rx, rz))
    return s


def pianura(x, z, s):
    """Terra bassa e fondo del mare, senza montagne."""
    L = LUOGHI
    dolci = strati(x, z, 1100, 5, SEME + 5)
    # colline tonde nell'entroterra, con vallette tra l'una e l'altra
    colli = np.maximum(0, strati(x, z, 1500, 3, SEME + 4) + 0.12) ** 1.4
    terra = 2.6 * gradino(s, 0, 75) + 20 * (1 - np.exp(-np.maximum(0, s - 60) / 1100)) + ((dolci + 0.25) * 46 + colli * 210) * gradino(s, 250, 1500)
    terra += 34 * gauss(x, z, L['paese']['x'] + 60, L['paese']['z'], 520, 430)
    falesia = FALESIA(z) * (0.75 + 0.6 * strati(x, z, 420, 3, SEME + 6))
    terra += np.maximum(0, falesia) * gradino(s, -4, 34) * (1 - 0.55 * gradino(s, 150, 900))
    # isole lontane: non hanno pianura
    for cx, cz, rx, rz, alta in ISOLE:
        terra = np.where(np.hypot((x - cx) / rx, (z - cz) / rz) < 1.9, np.minimum(terra, 4 + 0.02 * np.maximum(0, s)), terra)
    # verso il deserto e oltre il terreno sale piano
    terra += 45 * gradino(x, 2300, 5200) * gradino(z, -500, 2200) + 70 * gradino(x, 5000, 12000)
    fuori = np.maximum(0, -s)
    mare = 80 * (1 - np.exp(-((fuori / 950) ** 1.25))) + np.maximum(0, falesia) * 0.16 * gradino(fuori, 0, 45)
    mare += strati(x, z, 420, 4, SEME + 7) * 9 * gradino(fuori, 150, 900) + strati(x, z, 60, 2, SEME + 8) * 1.4 * gradino(fuori, 60, 300)
    return np.where(s > 0, terra, -np.maximum(mare, 0.02 * fuori)).astype(np.float32)


def spinta(x, z, s):
    """Da 0 a 1: quanto la terra vuole salire. Decide dove sono le montagne."""
    c = LUOGHI['cima']
    a = 1.0 * gauss(x, z, c['x'], c['z'], 2000, 1750, 35, 3)
    a += 0.62 * gauss(x, z, 1900, -4300, 1500, 1000, 0, 2.6)
    a += 1.5 * gauss(x, z, 9500, -9000, 7500, 3300, -42, 3)
    a += 0.8 * gauss(x, z, 1500, -12500, 3300, 3800, 0, 3)
    a += 0.75 * gauss(x, z, 12500, 3500, 3000, 9500, 12, 4)
    a += 0.45 * gauss(x, z, 9000, 14000, 6500, 3600, -20, 4)
    for cx, cz, rx, rz, alta in ISOLE:
        a += alta / 1000 * gauss(x, z, cx, cz, rx * 0.75, rz * 0.75, 0, 2.5)
    a *= 0.72 + 0.6 * strati(x, z, 1700, 3, SEME + 9)
    return np.clip(a, 0, None) * gradino(s, 60, 500)


def alza(x, z, passo, giri, seme, parti=None, bordo=None):
    s = costa(x, z)
    piano = pianura(x, z, s)
    su = spinta(x, z, s)
    fissi = su < 0.03
    if bordo is not None:
        fissi = fissi | bordo
    ripido = (0.62 + 0.42 * strati(x, z, 700, 3, seme) + 0.25 * strati(x, z, 160, 2, seme + 5)).clip(0.42, 1.25)
    ripido = ripido * gradino(su, 0.0, 0.45)
    h = piano + su * 300 + 25 * strati(x, z, 260, 4, seme + 9) * (su > 0.03) if parti is None else parti + 8 * strati(x, z, 90, 3, seme + 9) * (su > 0.03)
    h = np.where(fissi, piano if parti is None else np.where(su < 0.03, piano, parti), h).astype(np.float32)
    h = montagne(h, fissi, (su * 150).astype(np.float32), ripido.astype(np.float32), passo, giri, seme)
    # ai piedi dei monti i fiumi restano sulla pianura, non sotto
    return np.maximum(h, piano - 1), piano, su, s


def lontani():
    """Tutto intorno, fino all'orizzonte: 40 km con una quota ogni 80 metri."""
    l = LUOGHI['lontano']
    x, z = griglia(l['lato'], l['celle'])
    h, piano, su, s = alza(x, z, l['lato'] / l['celle'], 60, SEME + 200)
    return np.where(su < 0.03, piano, nd.gaussian_filter(h, 0.6)).astype(np.float32)


def vicino(largo):
    """La mappa del gioco: 10 km con una quota ogni 5 metri."""
    lato, celle = LUOGHI['lato'], LUOGHI['celle']
    x, z = griglia(lato, celle // 2)
    da_fuori = ingrandisci(largo, LUOGHI['lontano']['lato'], x, z)
    bordo = np.zeros(x.shape, bool)
    bordo[[0, -1], :] = bordo[:, [0, -1]] = True
    h, piano, su, s = alza(x, z, lato / celle * 2, 70, SEME + 300, da_fuori, bordo)
    # la cima ha la quota voluta
    c = LUOGHI['cima']
    monte = np.hypot(x - c['x'], z - c['z']) < 1500
    k = (c['y'] - 20) / (h - piano)[monte].max()
    print(f'cima prima di scalare {h[monte].max():.0f} m, fattore {k:.2f}')
    h = piano + (h - piano) * k
    # al bordo si raccorda con ciò che sta fuori
    dentro = lato / 2 - np.maximum(np.abs(x), np.abs(z))
    h = mescola(da_fuori, h, gradino(dentro, 0, 650))

    # a 5 metri: le valli dritte lungo gli assi si incurvano, e si aggiunge il dettaglio fine
    x, z = griglia(lato, celle)
    dentro = lato / 2 - np.maximum(np.abs(x), np.abs(z))
    storto = gradino(dentro, 0, 400)
    dx = (34 * strati(x, z, 420, 3, SEME + 11) + 9 * strati(x, z, 90, 2, SEME + 12)) * storto
    dz = (34 * strati(x, z, 420, 3, SEME + 13) + 9 * strati(x, z, 90, 2, SEME + 14)) * storto
    s = costa(x, z)
    piano = pianura(x, z, s)
    monte = ingrandisci((h - pianura(*griglia(lato, celle // 2), costa(*griglia(lato, celle // 2)))).astype(np.float32), lato, x + dx, z + dz)
    su = ingrandisci(su.astype(np.float32), lato, x + dx, z + dz)
    h = piano + monte * gradino(s, 0, 60)
    roccia = gradino(monte, 60, 320)
    # strati di roccia più dura: gradoni e pareti
    fascia = (h + 26 * strati(x, z, 240, 3, SEME + 15)) / 62
    gradone = (np.floor(fascia) + gradino(fascia - np.floor(fascia), 0.3, 0.72) - fascia) * 62
    h += gradone * 0.34 * roccia * gradino(strati(x, z, 900, 3, SEME + 16), -0.2, 0.25)
    h += 7 * strati(x, z, 45, 3, SEME + 17) * roccia
    return x, z, s, h.astype(np.float32), su, monte


def dune(x, z):
    """Dune con il lato dolce verso il vento (ovest) e quello ripido sottovento."""
    d = LUOGHI['deserto']
    r = np.hypot((x - d['x']) / 1.12, z - d['z']) + 260 * strati(x, z, 900, 3, SEME + 21)
    zona = 1 - gradino(r, d['raggio'] * 0.72, d['raggio'] * 1.12)
    alto = np.zeros(x.shape)
    for lungo, massimo, seme in ((230, 27, 22), (95, 7, 26)):
        p = (x + 0.22 * z + 0.95 * lungo * strati(x, z, lungo * 3.3, 3, SEME + seme) + 0.5 * lungo * strati(x, z * 0.35, lungo * 1.4, 2, SEME + seme + 1)) / lungo
        t = p - np.floor(p)
        onda = np.where(t < 0.74, gradino(t, 0, 0.74) ** 1.15, 1 - gradino(t, 0.74, 1.0))
        forza = gradino(strati(x, z, lungo * 2.6, 3, SEME + seme + 2) + 0.42, 0.05, 0.75)
        alto += massimo * onda * forza
    return alto * zona, zona


def linea(p, ogni=20):
    """Curva morbida per i punti dati, un punto ogni `ogni` metri."""
    p = np.asarray(p, float)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    t = np.linspace(0, d[-1], max(2, int(d[-1] / ogni) + 1))
    c = np.stack([PchipInterpolator(d, p[:, i])(t) for i in range(2)], 1)
    return c


def liscia_linea(p, giri):
    p = p.copy()
    for _ in range(giri):
        p[1:-1] = 0.25 * p[:-2] + 0.5 * p[1:-1] + 0.25 * p[2:]
    return p


def cella(v):
    return int(round((v + LUOGHI['lato'] / 2) / (LUOGHI['lato'] / LUOGHI['celle'])))


def quota(h, p):
    k = LUOGHI['celle'] / LUOGHI['lato']
    p = np.asarray(p)
    return nd.map_coordinates(h, [(p[:, 1] + LUOGHI['lato'] / 2) * k, (p[:, 0] + LUOGHI['lato'] / 2) * k], order=1, mode='nearest')


def sentiero(h, da, a, passa=4, pendenza=60.0, evita=None):
    """La via più comoda tra due punti: aggira i pendii ripidi invece di salirli dritti."""
    g = nd.uniform_filter(h, passa)[::passa, ::passa]
    passo = LUOGHI['lato'] / LUOGHI['celle'] * passa
    gz, gx = np.gradient(g, passo)
    costo = 1 + pendenza * (gx**2 + gz**2) + 400 * (g < 1.2)
    if evita is not None:
        costo = costo + evita[::passa, ::passa]
    trova = lambda p: (cella(p[1]) // passa, cella(p[0]) // passa)
    m = MCP_Geometric(costo)
    m.find_costs([trova(da)], [trova(a)])
    via = np.array(m.traceback(trova(a)), float) * passo - LUOGHI['lato'] / 2
    return np.r_[[da], via[1:-1, ::-1], [a]]


def torrente(h):
    """Il fiume principale che scende dalla cima verso il mare: la sua linea dalla sorgente alla foce."""
    c = LUOGHI['cima']
    n = h.shape[0]
    piccola = nd.uniform_filter(h, 2)[::2, ::2].astype(np.float32)
    passo = LUOGHI['lato'] / (piccola.shape[0] - 1)
    riceve, _, _, area = drena(piccola, piccola < 0.5, passo, 1)
    m = piccola.shape[1]
    r, q = np.indices(piccola.shape)
    x, z = q * passo - LUOGHI['lato'] / 2, r * passo - LUOGHI['lato'] / 2
    a = area.reshape(piccola.shape)
    # dove esce dai monti, verso sud-ovest della cima
    giro = np.degrees(np.arctan2(x - c['x'], c['z'] - z)) % 360
    fascia = (np.abs(np.hypot(x - c['x'], z - c['z']) - 1500) < 25) & (giro > 190) & (giro < 285) & (piccola > 120)
    k = int(np.argmax(np.where(fascia, a, 0)))
    # a monte: sempre l'affluente più grande
    monta = {}
    for i, d in enumerate(riceve):
        if d >= 0 and (d not in monta or area[i] > area[monta[d]]):
            monta[d] = i
    su = [k]
    while su[-1] in monta and area[monta[su[-1]]] > 9e4:
        su.append(monta[su[-1]])
    p = [(x.ravel()[i], z.ravel()[i]) for i in su[::-1]]
    return np.array(p)


def scava(h, x, z, via, fondo, largo, ripa):
    """Abbassa il terreno lungo una linea: fondo piatto largo `largo` ai lati, poi sponde con pendenza `ripa`."""
    d, corsa = lontano_da(via, LUOGHI['lato'] / LUOGHI['celle'], h.shape, LUOGHI['lato'])
    lungo = np.r_[0, np.cumsum(np.hypot(*np.diff(via, axis=0).T))]
    f, l, p = [np.interp(corsa, lungo, v if np.ndim(v) else np.full(len(via), v)) for v in (fondo, largo, ripa)]
    d = d + 5 * strati(x, z, 40, 2, SEME + 31) * gradino(d, l * 0.6, l * 1.6)
    parete = f + np.maximum(0, d - l) * p
    return np.where(d < 235, np.minimum(h, parete), h).astype(np.float32), d, corsa
