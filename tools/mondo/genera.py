"""Genera il mondo del gioco: `npm run mondo` (circa un minuto). Sempre uguale, a parità di seme e di src/world/luoghi.json.

Scrive in public/mondo:
  altezze.bin   quote della mappa (2049 x 2049, a passi di 2,5 centimetri) e dei dintorni fino a 40 km (513 x 513, decimetri)
  suolo.bin     di che cosa è fatto il terreno: sabbia, erba, roccia, ghiaia, fango, neve, bosco, umido, strade, campi
  alberi.bin    dove cresce ogni albero e cespuglio
  mappa.webp    la mappa disegnata
e in src/world/tracciati.json le strade e il torrente.
"""
import json
import sys
import time

import numpy as np
from PIL import Image
from scipy import ndimage as nd

from attrezzi import _caso, differenze, drena, frana, gocce, gradino, ingrandisci, lontano_da, mescola, scrivi, strati
from rilievo import FALESIA, LUOGHI, QUI, SEME, cella, costa, dune, gauss, linea, liscia_linea, lontani, pianura, quota, scava, sentiero, torrente, vicino

FUORI = f'{QUI}/../../public/mondo'
BOZZA = sys.argv[1] if len(sys.argv) > 1 else None
LATO, CELLE = LUOGHI['lato'], LUOGHI['celle']
PASSO = LATO / CELLE
inizio = time.time()


def dico(cosa):
    print(f'{time.time() - inizio:5.1f} s  {cosa}', flush=True)


def rettangolo(x, z, x0, x1, z0, z1):
    """Distanza dal bordo di un rettangolo: zero dentro."""
    return np.hypot(np.maximum(0, np.maximum(x0 - x, x - x1)), np.maximum(0, np.maximum(z0 - z, z - z1)))


def spiana(h, d, y, raccordo):
    """Porta il terreno alla quota `y` dove `d` è zero e lo raccorda entro `raccordo` metri."""
    return mescola(np.broadcast_to(y, h.shape), h, gradino(d, 0, raccordo)).astype(np.float32)


# ---------------------------------------------------------------- rilievo
L = LUOGHI
if BOZZA and '--riusa' in sys.argv:
    # solo per le prove: monti e coste dell'ultima volta
    fuori, x, z, s, h, su, monte = np.load(f'{BOZZA}/base.npz').values()
else:
    fuori = lontani()
    x, z, s, h, su, monte = vicino(fuori)
    if BOZZA:
        np.savez(f'{BOZZA}/base.npz', fuori=fuori, x=x, z=z, s=s, h=h, su=su, monte=monte)
dico('montagne e coste')

sabbia, deserto = dune(x, z)
base_deserto = nd.gaussian_filter(h, 60)
h = mescola(h, base_deserto, deserto * 0.85)

# torrente e gola
via = torrente(h)
via = liscia_linea(via, 6)
piede = via[-1]
# dalla fine dei monti al mare la strada la sceglie il terreno
foce = np.array([-330.0, -1230.0])
evita = 60 * gauss(x, z, L['segheria']['x'], L['segheria']['z'], 300) + 80 * gauss(x, z, L['paese']['x'], L['paese']['z'], 500)
giu = sentiero(h, piede, foce, 4, 90, evita)
giu = liscia_linea(linea(liscia_linea(giu, 4), 40), 3)
giu = np.r_[giu, [[-560, -1290]]]
via = linea(np.r_[via, giu[1:]], 20)
# le curve di un fiume: più larghe in pianura
t = np.r_[0, np.cumsum(np.hypot(*np.diff(via, axis=0).T))]
q0 = quota(h, via)
norm = np.gradient(via, axis=0)
norm /= np.maximum(1e-6, np.hypot(*norm.T))[:, None]
ansa = 26 * np.sin(t / 95) * gradino(q0, 130, 40) * gradino(t[-1] - t, 60, 400)
via = via + np.c_[-norm[:, 1], norm[:, 0]] * ansa[:, None]
q0 = quota(nd.gaussian_filter(h, 3), via)
gola = gradino(q0, 95, 165) * (1 - gradino(q0, 600, 740))
fondo = np.minimum.accumulate(nd.gaussian_filter1d(q0, 6) - 2.5 - 85 * nd.gaussian_filter1d(gola, 8))
fondo = np.maximum(nd.gaussian_filter1d(fondo, 6), np.linspace(1.2, 1.2, len(fondo)) - 2.4 * gradino(t, t[-1] - 260, t[-1]))
largo = mescola(mescola(13, 5, gradino(q0, 60, 700)), 15, gola)
ripa = mescola(0.24, 1.9, gola)
prima = h.copy()
h, d_fiume, _ = scava(h, x, z, via, fondo, largo, ripa)
dico(f'torrente lungo {t[-1]:.0f} m, gola lunga {20 * (gola > 0.5).sum()} m, profonda {np.max(quota(prima, via) - fondo):.0f} m')

# erosione delle gocce: dove si può scavare
morbida = gradino(monte, 8, 90) * (1 - 0.75 * gradino(d_fiume, 60, 20)) * gradino(LATO / 2 - np.maximum(np.abs(x), np.abs(z)), 60, 400)
h = gocce(h, 900_000, SEME, 0.32, (morbida * 0.9 + 0.1 * gradino(s, 250, 700) * (1 - deserto)).astype(np.float32))
h = frana(h, (0.95 + 0.55 * strati(x, z, 260, 3, SEME + 61) + 1.4 * gradino(d_fiume, 150, 90) * gradino(monte, 60, 140)).astype(np.float32), PASSO, 3)
dico('erosione')

h = h + sabbia.astype(np.float32)
h = np.where(deserto > 0.01, frana(h.copy(), np.full(h.shape, 0.63, np.float32), PASSO, 4), h)

# paese su un terrazzo che scende piano verso il mare
p = L['paese']
y_paese = float(nd.gaussian_filter(h, 30)[cella(p['z']), cella(p['x'])])
h = spiana(h, np.maximum(0, np.hypot((x - p['x']) / 1.15, z - p['z']) - 175), y_paese + 0.035 * (x - p['x']) + 0.012 * (z - p['z']), 260)
# porto: banchina piatta sul mare, fondo scavato davanti
p = L['porto']
h = spiana(h, rettangolo(x, z, p['x'] + 55, p['x'] + 235, p['z'] - 170, p['z'] + 170), p['y'], 120)
acqua = rettangolo(x, z, p['x'] - 330, p['x'] + 22, p['z'] - 190, p['z'] + 190)
h = np.where((x < p['x'] + 45) & (acqua < 160), np.minimum(h, mescola(-6.5, 30.0, gradino(acqua, 0, 160))), h)
h = np.where((x < p['x'] + 45) & (acqua < 1), np.minimum(h, -6.5 + 0.4 * strati(x, z, 60, 2, 5)), h)
# aeroporto: piatto come un tavolo
a = L['aeroporto']
h = spiana(h, rettangolo(x, z, a['x0'], a['x1'], a['z0'], a['z1']), L['base']['y'], a['raccordo'])
# rifugio: spiazzo piccolo e inclinato
p = L['rifugio']
r = np.hypot(x - p['x'], z - p['z'])
verso = np.radians(p['verso'])
incl = np.tan(np.radians(p['pendenza']))
piano = p['y'] - incl * ((x - p['x']) * np.sin(verso) - (z - p['z']) * np.cos(verso))
if BOZZA:
    hs = nd.gaussian_filter(h, 4)
    gz, gx = np.gradient(hs, PASSO)
    dove = (r < 700) & (np.abs(hs - p['y']) < 25)
    voto = np.where(dove, np.hypot(gx, gz) + r / 1500 - 0.02 * (hs - nd.gaussian_filter(h, 20)), 9)
    for _ in range(4):
        i = np.unravel_index(np.argmin(voto), voto.shape)
        print('   spiazzo possibile', x[i], z[i], h[i], round(float(np.hypot(gx, gz)[i]), 2))
        voto[np.hypot(x - x[i], z - z[i]) < 120] = 9
sposta = p['y'] - float(nd.gaussian_filter(h, 3)[cella(p['z']), cella(p['x'])])
dico(f'rifugio: il terreno si sposta di {sposta:.0f} m')
h = h + sposta * np.exp(-((r / 420) ** 2))
h = spiana(h, np.maximum(0, r - p['raggio'] - 16), piano, p['raccordo'])

# isolotto del faro: scoglio con la cima piatta, falesie a ovest e una cala a est
f = L['faro']
u, w = (x - f['x'] + 8) / 128, (z - f['z']) / 79
r = np.hypot(u, w)
bordo = 1 + 0.42 * strati(x, z, 95, 4, SEME + 71)
cala = gauss(x, z, f['x'] + 88, f['z'] + 34, 34, 26)
r = r / bordo + cala * 0.55
scoglio = mescola(-32, f['y'] + 2.5 * strati(x, z, 60, 3, SEME + 72), 1 - gradino(r, 0.62, 1.22))
gradoni = 5 * (np.floor(scoglio / 5) + gradino(scoglio / 5 - np.floor(scoglio / 5), 0.25, 0.75))
scoglio = np.where(scoglio > -14, mescola(scoglio, gradoni, 0.55), scoglio) + 1.6 * strati(x, z, 18, 2, SEME + 73) * gradino(r, 0.3, 0.7)
# lingua di terra bassa per il molo e la casa
scoglio = mescola(scoglio, np.minimum(scoglio, 3.2), gauss(x, z, f['x'] + 78, f['z'] + 8, 26, 22, 0, 4))
h = np.where(np.hypot(x - f['x'], z - f['z']) < 420, np.maximum(h, scoglio + -30 * gradino(np.hypot(x - f['x'], z - f['z']), 200, 400)), h)
h = spiana(h, np.maximum(0, np.hypot(x - f['x'], z - f['z']) - f['raggio'] - 7), f['y'], f['raccordo'])
# faro e casa: ripiani
h = spiana(h, np.maximum(0, np.hypot(x - f['x'] + 62, z - f['z'] - 4) - 11), f['y'] + 1.5, 16)
h = spiana(h, rettangolo(x, z, f['x'] + 34, f['x'] + 52, f['z'] + 10, f['z'] + 28), f['y'] - 5, 16)
h = h.astype(np.float32)
dico('luoghi')

# ---------------------------------------------------------------- strade
pr, pa, ae = L['porto'], L['paese'], L['base']
# al rifugio non arriva nessuna strada: ci si va in elicottero
rf, sg, de = L['rifugio'], L['segheria'], L['deserto']
# le strade girano al largo della recinzione dell'aeroporto, che sta a x0 + 6
vieta = 500 * (rettangolo(x, z, a['x0'], a['x1'] - 5, a['z0'], a['z1']) < 20) + 900 * gradino(d_fiume, 26, 10) * (d_fiume < 26)
ingresso = (a['x0'] - 30, ae['z'] + 120)
k_gola = int(np.argmin(np.abs(np.interp(np.arange(len(via)), np.arange(len(via)), q0) - 200)))
STRADE = [
    ('asfalto', 'costiera nord', [(-700, -5110), (-520, -3700), (-560, -2300), (-120, -1480), (60, -1010), (180, -760)]),
    ('asfalto', 'paese-porto', [(180, -760), (60, -400), (-330, 250), (pr['x'] + 175, pr['z'] - 120)]),
    ('asfalto', 'costiera sud', [(pr['x'] + 175, pr['z'] - 120), (-240, 1300), (-60, 2300), (-190, 3300), (180, 4350), (420, 5110)]),
    ('asfalto', 'paese-aeroporto', [(420, -640), (560, 100), (640, 900), (ingresso[0], ae['z'] - 180), ingresso]),
    ('asfalto', 'porto-aeroporto', [(pr['x'] + 235, pr['z'] + 40), (150, 1100), (640, 1500), (ingresso[0], ae['z'] - 180)]),
    ('asfalto', 'aeroporto-est', [ingresso, (820, 3160), (1500, 3330), (2300, 2300), (3300, 1500), (5110, 1250)]),
    ('sterrata', 'segheria', [(420, -640), (1000, -480), (sg['x'], sg['z'] + 40)]),
    ('sterrata', 'gola', [(sg['x'], sg['z'] + 40), 'gola']),
    ('sterrata', 'deserto', [(2300, 2300), (2900, 2850), (de['x'], de['z']), (4050, 3750)]),
    ('sterrata', 'colline', [(640, 900), (1500, 420), (2500, 380), (3300, 1500)]),
]
rampa = {'asfalto': (3.6, 9.0), 'sterrata': (2.3, 6.0)}
d_strada = np.full(h.shape, 1e9, np.float32)
d_sterrata = np.full(h.shape, 1e9, np.float32)
corsa_strada = np.zeros(h.shape, np.float32)
tracciati = []
for tipo, nome, passi in STRADE:
    pezzi = []
    if 'gola' in passi:
        # dentro la gola la strada corre accanto al torrente, sulla sponda
        i0 = int(np.argmax(q0 < 430))
        i1 = int(np.argmax(q0 < 165))
        tratto = via[i0:i1:2][::-1]
        n = np.gradient(tratto, axis=0)
        n /= np.hypot(*n.T)[:, None]
        riva = tratto + np.c_[n[:, 1], -n[:, 0]] * 12
        passi = [passi[0], tuple(riva[0]), riva]
    for da, al in zip(passi[:-1], passi[1:]):
        if isinstance(da, np.ndarray):
            continue
        if isinstance(al, np.ndarray):
            pezzi.append(al)
            continue
        pezzi.append(sentiero(h, da, al, 4, 260 if tipo == 'asfalto' else 170, vieta))
    p = np.concatenate([pezzi[0]] + [q[1:] for q in pezzi[1:]])
    p = liscia_linea(linea(liscia_linea(p, 3), 14 if nome == 'gola' else 24), 5 if nome == 'gola' else 14)
    p = linea(p, 12)
    if nome == 'porto-aeroporto':
        # finisce sul bordo della strada del paese, dove la incontra
        altra = np.array(tracciati[-1]['punti'])[:, :2]
        lontana = np.hypot(*(p[:, None] - altra[None]).transpose(2, 0, 1))
        fine = int(np.argmax(lontana.min(1) < 16))
        meta, arrivo = altra[lontana[fine].argmin()], tracciati[-1]['punti'][lontana[fine].argmin()][2]
        verso = (meta - p[fine - 1]) / np.hypot(*(meta - p[fine - 1]))
        p = np.r_[p[:fine], [meta - verso * 3.4]]
    mezza, scarpa = rampa[tipo]
    # profilo dolce: la strada taglia i dossi e riempie le conche
    q = nd.gaussian_filter1d(quota(nd.gaussian_filter(h, 1), p), 7 if tipo == 'asfalto' else 4, mode='nearest')
    # davanti al cancello dell'aeroporto la strada è alla quota del piazzale
    q = mescola(ae['y'], q, gradino(np.hypot(*(p - ingresso).T), 40, 240))
    if nome == 'porto-aeroporto':
        q = mescola(arrivo, q, gradino(np.hypot(*(p - p[-1]).T), 12, 200))
    d, corsa = lontano_da(p, PASSO, h.shape, LATO)
    t_ = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    letto = np.interp(corsa, t_, q)
    ferma = rettangolo(x, z, a['x0'], a['x1'], a['z0'], a['z1']) < 1
    h = np.where((d < 60) & ~ferma, mescola(letto, h, gradino(d, mezza + 3.5, mezza + 3.5 + scarpa * 2.2)), h).astype(np.float32)
    meglio = d < d_strada
    corsa_strada = np.where(meglio, corsa, corsa_strada)
    d_strada = np.minimum(d_strada, d)
    if tipo == 'sterrata':
        d_sterrata = np.minimum(d_sterrata, d)
    tracciati.append({'nome': nome, 'tipo': tipo, 'punti': [[round(float(c[0]), 1), round(float(c[1]), 1), round(float(v), 2)] for c, v in zip(p, q)]})
h = spiana(h, rettangolo(x, z, ingresso[0], a['x0'], ingresso[1] - 7, ingresso[1] + 7), ae['y'], 26)
dico(f'{len(STRADE)} strade, {sum(len(t["punti"]) for t in tracciati) * 12 / 1000:.1f} km')

# quote definitive, a passi di 2,5 centimetri
interi = np.round(h * 40).astype(np.int32) + 4800
dico(f'da {h.min():.0f} a {h.max():.0f} m')
assert interi.min() >= 0 and interi.max() < 65536
h = ((interi - 4800) / 40).astype(np.float32)

# ---------------------------------------------------------------- materiali
gz, gx = np.gradient(h, PASSO)
pend = np.hypot(gx, gz)
ny = 1 / np.sqrt(1 + pend**2)
liscio = nd.gaussian_filter(h, 5)
curva = (h - liscio).clip(-6, 6)
mezza = nd.uniform_filter(h, 2)[::2, ::2].astype(np.float32)
_, _, _, area = drena(mezza, mezza < 0, PASSO * 2, 3)
bagna = nd.zoom(np.log10(area.reshape(mezza.shape)), h.shape[0] / mezza.shape[0], order=1, grid_mode=False)[: h.shape[0], : h.shape[1]]
bagna = np.pad(bagna, [(0, h.shape[0] - bagna.shape[0]), (0, h.shape[1] - bagna.shape[1])], 'edge').astype(np.float32)
n1, n2, n3 = strati(x, z, 380, 4, SEME + 81), strati(x, z, 75, 3, SEME + 82), strati(x, z, 22, 2, SEME + 83)
arido = gradino(gauss(x, z, L['deserto']['x'] + 500, L['deserto']['z'] + 100, 3000, 2600, 0, 3) + 0.25 * n1, 0.3, 0.72)

w = {}
w['roccia'] = np.maximum(gradino(pend + 0.16 * n2 + 0.12 * n3, 0.62, 0.86), gradino(monte + 200 * n1, 620, 900) * gradino(pend + 0.2 * n2, 0.28, 0.6))
w['roccia'] = np.maximum(w['roccia'], gradino(FALESIA(z) + 16 * n1, 9, 24) * gradino(s, 75, 20) * gradino(h, -9, -4) * gradino(pend + 0.2 * n3, 0.12, 0.34))
faro_r = np.hypot(x - f['x'], z - f['z'])
w['roccia'] = np.maximum(w['roccia'], (faro_r < 260) * gradino(pend + 0.25 * n3, 0.16, 0.36))
rive = gradino(h + 2.2 * n2, 3.6, 1.7) * gradino(s, 190, 90) + gradino(s, 25, 0)
w['sabbia'] = np.maximum(np.clip(rive, 0, 1) * (faro_r > 260), gradino(deserto + 0.35 * n1, 0.25, 0.6) * gradino(sabbia + 5 * n2, 0.6, 3.5))
w['ghiaia'] = np.maximum(gradino(d_fiume + 9 * n3 + 4 * n2, 21, 12) * (h > 0.4), gradino(pend + 0.1 * n2, 0.42, 0.6) * gradino(monte, 420, 700) * 0.85)
w['ghiaia'] = np.maximum(w['ghiaia'], gradino(FALESIA(z), 4, 14) * gradino(h, 3.4, 1.4) * gradino(h, -6, -1.5) * 0.8)
w['fango'] = np.maximum(gradino(bagna + 0.5 * n2, 4.9, 5.6) * gradino(pend, 0.2, 0.06) * (1 - deserto) * gradino(s, 60, 200) * gradino(monte, 260, 60), gradino(h, -9, -16) * 0.7)
w['neve'] = gradino(h + 70 * n1 + 34 * n2 - 90 * (pend - 0.6), 930, 1000) * gradino(pend + 0.2 * n3, 1.25, 0.85)
w['terra'] = np.clip(arido * (0.85 + 0.6 * n2) + 0.5 * gradino(n2 + 0.6 * n1, 0.24, 0.5) * gradino(pend, 0.06, 0.2), 0, 1)
w['erba'] = np.ones(h.shape)
# ognuno copre quelli che vengono dopo
resta = np.ones(h.shape, np.float32)
for m in ('neve', 'roccia', 'ghiaia', 'fango', 'sabbia', 'terra', 'erba'):
    v = np.clip(w[m], 0, 1) * resta
    resta = resta - v
    w[m] = v
piano_aereo = rettangolo(x, z, a['x0'], a['x1'], a['z0'], a['z1'])

# ---------------------------------------------------------------- campi coltivati
coltivo = gradino(ny, 0.955, 0.985) * w['erba'] * (1 - gradino(h, 75, 120)) * gradino(s, 260, 420) * gradino(d_fiume, 60, 110) * (1 - gradino(np.abs(z - 600) + 900 * n1, 3300, 3700)) * gradino(x + 700 * n1, 3150, 2900)
coltivo *= gradino(piano_aereo, 90, 150) * gradino(np.hypot(x - pa['x'], z - pa['z']), 330, 400) * gradino(np.hypot(x - sg['x'], z - sg['z']), 260, 330)
MAGLIA = 175
gi, gj = np.floor(x / MAGLIA).astype(int), np.floor(z / MAGLIA).astype(int)
d1, d2, chi = np.full(h.shape, 1e9), np.full(h.shape, 1e9), np.zeros(h.shape)
caso = np.vectorize(_caso)
for di in (-1, 0, 1):
    for dj in (-1, 0, 1):
        i, j = gi + di, gj + dj
        iu, inv = np.unique(i * 100003 + j, return_inverse=True)
        jj = (iu + 50001) % 100003 - 50001
        ii = (iu - jj) // 100003
        r1, r2, r3 = caso(ii, jj, 21), caso(ii, jj, 22), caso(ii, jj, 23)
        inv = inv.reshape(h.shape)
        # poligoni allungati lungo i bordi: distanza a metà tra tonda e quadrata
        ax, az = np.abs(x - ((ii + 0.15 + 0.7 * r1) * MAGLIA)[inv]), np.abs(z - ((jj + 0.15 + 0.7 * r2) * MAGLIA)[inv])
        d = 0.6 * np.hypot(ax, az) + 0.4 * np.maximum(ax, az)
        t = r3[inv]
        prima_ = d < d1
        d2 = np.where(prima_, d1, np.minimum(d2, d))
        chi = np.where(prima_, t, chi)
        d1 = np.where(prima_, d, d1)
coltivo = coltivo * (chi > 0.3)
confine = coltivo * np.clip((d2 - d1) / 16, 0, 1)
coltura = np.where(chi > 0.3, (chi - 0.3) / 0.7, 0)
dico('materiali e campi')

# ---------------------------------------------------------------- boschi e alberi
forra = np.hypot(x - L['segheria']['x'] - 260, z - L['segheria']['z'] + 300)
macchia = strati(x, z, 620, 4, SEME + 91) + 0.4 * strati(x, z, 140, 3, SEME + 92)
bosco = gradino(macchia + 0.95 * gauss(x, z, 1900, -950, 900, 700, 20, 2.6) + 0.5 * gradino(monte, 20, 160) * gradino(monte, 640, 420) - 0.5 * arido, 0.32, 0.6)
bosco *= gradino(pend, 0.85, 0.6) * (1 - gradino(h + 60 * n1, 690, 800)) * np.clip(w['erba'] + 0.6 * w['terra'] + 0.3 * w['roccia'], 0, 1) * gradino(s, 150, 260)
bosco *= gradino(d_fiume, 24, 40) * gradino(piano_aereo, 100, 170) * (1 - np.clip(coltivo * 3, 0, 1)) * gradino(np.hypot(x - sg['x'], z - sg['z']), 75, 95)
bosco *= gradino(np.hypot(x - pa['x'], z - pa['z']), 240, 330) * gradino(np.hypot(x - rf['x'], z - rf['z']), 60, 110) * (1 - deserto) * (faro_r > 400)
libero = (d_strada > 9) & (h > 1.6) & (piano_aereo > 70) & (d_fiume > 14) & (np.hypot(x - pa['x'], z - pa['z']) > 215) & (np.hypot(x - sg['x'], z - sg['z']) > 70)
libero &= (rettangolo(x, z, pr['x'] - 100, pr['x'] + 260, pr['z'] - 200, pr['z'] + 200) > 10) & (np.hypot(x - rf['x'], z - rf['z']) > 45) & (faro_r > 400)

rng = np.random.default_rng(SEME)


def semina(densita, maglia, tipo, alto, basso):
    """Un albero al massimo per ogni quadrato di `maglia` metri, con probabilità `densita`."""
    n = int(LATO / maglia)
    i, j = np.meshgrid(np.arange(n), np.arange(n))
    px = ((i + rng.random(i.shape)) * maglia - LATO / 2).ravel()
    pz = ((j + rng.random(j.shape)) * maglia - LATO / 2).ravel()
    c, r = np.clip(((px + LATO / 2) / PASSO).round().astype(int), 0, CELLE), np.clip(((pz + LATO / 2) / PASSO).round().astype(int), 0, CELLE)
    ok = (rng.random(len(px)) < densita[r, c]) & libero[r, c] & (np.maximum(np.abs(px), np.abs(pz)) < LATO / 2 - 40)
    return np.c_[px[ok], pz[ok], np.full(ok.sum(), tipo), basso + (alto - basso) * rng.random(ok.sum()) ** 1.3]


# tipi: 0 abete, 1 latifoglia, 2 pino/macchia mediterranea, 3 cipresso, 4 cespuglio, 5 cespuglio secco
freddo = gradino(h + 90 * n1, 170, 330)
siepe = np.exp(-(((confine - 0.12) / 0.09) ** 2)) * (coltivo > 0.5)
alberi = [
    semina(bosco * (0.06 + 0.94 * freddo) * 0.92, 8.2, 0, 24, 10),
    semina(bosco * (1 - freddo) * 0.8 + siepe * 0.05 + 0.006 * w['erba'] * (1 - coltivo) * (1 - arido), 10.5, 1, 13, 6),
    semina(bosco * (1 - freddo) * 0.35 + 0.05 * gradino(s, 420, 160) * w['erba'] + 0.004 * w['terra'], 12, 2, 12, 6),
    semina((w['erba'] * 0.10 + 0.12 * w['terra'] * (1 - arido * 0.8) + siepe * 0.35 + 0.03 * w['roccia'] * gradino(h, 700, 400)) * (h < 780) * (1 - coltivo * 0.97 * (siepe < 0.2)), 11, 4, 2.4, 0.9),
    semina(arido * (0.10 + 0.08 * n2) * gradino(sabbia, 3, 1), 14, 5, 1.7, 0.6),
]
# cipressi lungo le strade del paese e attorno all'ingresso dell'aeroporto
for t in tracciati:
    if t['nome'] not in ('paese-aeroporto', 'paese-porto', 'porto-aeroporto'):
        continue
    p = np.array(t['punti'])[:, :2]
    n = np.gradient(p, axis=0)
    n /= np.hypot(*n.T)[:, None]
    for i in range(4, len(p) - 4, 2):
        if np.sin(i * 0.05 + len(p)) < -0.1:
            continue
        for lato in (-1, 1):
            px, pz = p[i] + np.array([-n[i, 1], n[i, 0]]) * 8.5 * lato
            r, c = cella(pz), cella(px)
            if h[r, c] > 1.6 and piano_aereo[r, c] > 70 and np.hypot(px - pa['x'], pz - pa['z']) > 215 and d_fiume[r, c] > 16 and d_strada[r, c] > 6:
                alberi.append(np.array([[px, pz, 3, 9 + 5 * rng.random()]]))
alberi = np.concatenate(alberi)
print('   alberi per tipo', np.bincount(alberi[:, 2].astype(int)))

# macchia scura a terra: da lontano sostituisce l'ombra degli alberi
scuro = np.zeros(h.shape, np.float32)
grandi = alberi[alberi[:, 2] < 4]
np.add.at(scuro, (((grandi[:, 1] + LATO / 2) / PASSO).round().astype(int), ((grandi[:, 0] + LATO / 2) / PASSO).round().astype(int)), (grandi[:, 3] / 13) ** 2)
scuro = np.clip(nd.gaussian_filter(scuro, 0.8) * 2.3, 0, 1)

# ---------------------------------------------------------------- scrittura
import os
os.makedirs(FUORI, exist_ok=True)
quattro = lambda v: np.round(np.clip(v, 0, 1) * 15).astype(np.uint8)
due = lambda a_, b_: (quattro(a_) << 4) | quattro(b_)
strada8 = np.clip(np.round(d_strada * 8), 0, 254).astype(np.uint8)
strada8 = np.where(d_strada < 31.8, strada8, 255).astype(np.uint8)
suolo = [due(w['sabbia'], w['roccia']), due(w['ghiaia'], w['fango']), due(w['neve'], w['terra']), due(bosco, scuro), due(confine, coltura), strada8, (d_sterrata <= d_strada).astype(np.uint8) * (d_strada < 32)]
peso_s = scrivi(f'{FUORI}/suolo.bin', *suolo)
lont = np.round(fuori * 10).astype(np.int32) + 10000
peso_a = scrivi(f'{FUORI}/altezze.bin', *differenze(interi), *differenze(lont))
ordine = np.lexsort((np.floor(alberi[:, 0] / 320), np.floor(alberi[:, 1] / 320)))
alberi = alberi[ordine]
px = np.round((alberi[:, 0] + LATO / 2) * 6).astype(np.uint16)
pz = np.round((alberi[:, 1] + LATO / 2) * 6).astype(np.uint16)
peso_t = scrivi(f'{FUORI}/alberi.bin', px, pz, np.round(alberi[:, 3] * 10).astype(np.uint8), alberi[:, 2].astype(np.uint8))
json.dump({'torrente': [[round(float(a_), 1), round(float(b_), 1), round(float(c_), 1)] for (a_, b_), c_ in zip(via[::2], fondo[::2])], 'strade': tracciati}, open(f'{QUI}/../../src/world/tracciati.json', 'w'), separators=(',', ':'))
dico(f'altezze {peso_a / 1e6:.2f} MB, suolo {peso_s / 1e6:.2f} MB, alberi {len(alberi)} in {peso_t / 1e6:.2f} MB')

# mappa disegnata
TINTE = {'sabbia': (214, 193, 145), 'roccia': (138, 130, 118), 'ghiaia': (166, 160, 148), 'fango': (120, 106, 84), 'neve': (246, 249, 252), 'terra': (168, 139, 100), 'erba': (118, 134, 72)}
c = sum(w[m][..., None] * np.array(t, np.float32) for m, t in TINTE.items())
colt = np.stack([np.interp(coltura, [0, 0.3, 0.33, 0.62, 0.66, 1], v) for v in ((104, 120, 186, 200, 134, 146), (128, 142, 164, 178, 112, 120), (66, 74, 98, 110, 84, 90))], -1)
c = mescola(c, colt, gradino(confine, 0.25, 0.4)[..., None])
c = mescola(c, np.array([62, 84, 44]), (np.clip(bosco * 0.75 + scuro * 0.5, 0, 0.9))[..., None])
luce = np.clip((gx * 0.6 + gz * 0.45 + 0.75) * ny, 0.15, 1.5) / 0.75
c = c * (0.45 + 0.55 * luce)[..., None]
c = mescola(c, np.where(d_sterrata <= d_strada, 1, 0)[..., None] * np.array([222, 205, 170]) + np.where(d_sterrata <= d_strada, 0, 1)[..., None] * np.array([92, 92, 94]), gradino(d_strada, 7.5, 4)[..., None])
prof = np.clip(-h / 45, 0, 1)[..., None] ** 0.6
c = np.where(h[..., None] < 0, mescola(np.array([116, 190, 188]), np.array([24, 74, 112]), prof), c)
im = Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)[:-1, :-1])
im.save(f'{FUORI}/mappa.webp', quality=78, method=6)
if BOZZA:
    im.save(f'{BOZZA}/mappa.jpg', quality=88)
    np.save(f'{BOZZA}/h.npy', h)
dico('fatto')
