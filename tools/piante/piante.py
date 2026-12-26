"""Alberi, cespugli ed erba, partendo da piante vere di Poly Haven (CC0).

1. fotografa rametti e ciuffi veri e li mette in un'immagine sola (`rami.png`);
2. costruisce alberi leggeri con quei rametti, in due versioni: vicino e a media distanza (`piante.bin`);
3. fotografa ogni albero da 8 lati e 3 altezze: da lontano nel gioco si vede la foto (`lontane.png`),
   con un'altra immagine che dice da che parte guarda ogni foglia, per dare luce e ombra alla chioma (`verso.png`).

Uso: npm run piante                 (scarica 150 MB la prima volta, poi un paio di minuti)
     ... piante.py lavoro rami      solo il punto 1        ... piante.py lavoro alberi     solo 2 e 3
"""
import gzip
import json
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import bpy
import numpy as np
from mathutils import Matrix
from PIL import Image
from scipy import ndimage as nd

LAVORO = sys.argv[1] if len(sys.argv) > 1 else 'node_modules/.cache/modelli/piante'
FAI = sys.argv[2] if len(sys.argv) > 2 else 'tutto'
FUORI = 'public/mondo'
LATO, TESSERA = 2048, 512
MARGINE = 8

# ------------------------------------------------------------- 1. rametti
# tessera: pianta, pezzi (nome, spostamento x, giro in gradi, misura), tinta, quanto del colore proprio resta
ABETE, ABETE2, FOGLIE, FOGLIE2, PINO, PINO2, CIPRESSO, CIPRESSO2, SIEPE, SECCO, CIUFFO, CIUFFO2, CORT_ABETE, CORT_FOGLIE, CORT_PINO, SPIGHE = range(16)
RAMI = {
    ABETE: ('fir_sapling', [('fir_sapling_a', 0, 0, 1), ('fir_sapling_a', 0, 90, 0.97)], '#3f5a2c', 0.8),
    ABETE2: ('fir_sapling', [('fir_sapling_b', 0, 30, 1), ('fir_sapling_c', 0, 120, 1.2)], '#456030', 0.8),
    FOGLIE: ('searsia_lucida', [('searsia_lucida_a_LOD0', 0, 0, 1)], '#526836', 0.75),
    FOGLIE2: ('searsia_lucida', [('searsia_lucida_b_LOD0', 0, 0, 1), ('searsia_lucida_d_LOD0', -0.25, 60, 1)], '#5c6e3a', 0.75),
    PINO: ('pine_sapling_small', [('pine_sapling_small_a', 0, 0, 1), ('pine_sapling_small_b', 0, 70, 1.1)], '#4c6338', 0.8),
    PINO2: ('pine_sapling_small', [('pine_sapling_small_c', 0, 0, 1), ('pine_sapling_small_b', 0, 150, 0.95)], '#526a3a', 0.8),
    CIPRESSO: ('othonna_cerarioides', [('othonna_cerarioides_b', 0, 0, 1)], '#33472c', 0.7),
    CIPRESSO2: ('othonna_cerarioides', [('othonna_cerarioides_c', 0, 0, 1)], '#374d2e', 0.7),
    SIEPE: ('searsia_lucida', [('searsia_lucida_c_LOD0', 0, 0, 1), ('searsia_lucida_e_LOD0', 0.3, 0, 1.1)], '#50613a', 0.7),
    SECCO: ('searsia_lucida', [('searsia_lucida_d_LOD0', 0, 0, 1), ('searsia_lucida_f_LOD0', 0.3, 40, 1.2)], '#8f8452', 0.5),
    CIUFFO: ('grass_medium_02', [('grass_medium_02_e', 0, 0, 1), ('grass_medium_02_d', 0.06, 50, 1), ('grass_medium_02_c', -0.08, 0, 1.2)], '#77854a', 0.8),
    CIUFFO2: ('grass_medium_02', [('grass_medium_02_d', 0, 0, 1), ('grass_medium_02_c', 0.08, 90, 1.1), ('grass_medium_02_b', -0.1, 0, 1.2)], '#6f8046', 0.8),
    SPIGHE: ('grass_medium_02', [('grass_medium_02_e', 0, 140, 1), ('grass_medium_02_e', 0.05, 40, 0.9)], '#a99a62', 0.6),
}
CORTECCE = {CORT_ABETE: ('bark_brown_02', '#5d5046'), CORT_FOGLIE: ('bark_brown_01', '#6d6556'), CORT_PINO: ('pine_bark', '#705a4a')}

lineare = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
video = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.clip(v, 1e-6, None) ** (1 / 2.4) - 0.055)
esa = lambda t: lineare(np.array([int(t[i:i + 2], 16) for i in (1, 3, 5)]) / 255)


def scarica(u, f):
    if not os.path.exists(f):
        os.makedirs(os.path.dirname(f), exist_ok=True)
        d = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'asset-tool'}), timeout=120).read()
        with open(f, 'wb') as o:
            o.write(d)
    return f


def elenco(n):
    return json.load(open(scarica(f'https://api.polyhaven.com/files/{n}', f'{LAVORO}/api/{n}.json')))['gltf']['1k']['gltf']


def modello(n):
    g = elenco(n)
    f = f'{LAVORO}/src/{n}/{n}.gltf'
    with ThreadPoolExecutor(6) as e:
        list(e.map(lambda a: scarica(*a), [(g['url'], f)] + [(v['url'], f'{LAVORO}/src/{n}/{k}') for k, v in g['include'].items() if '..' not in k and ('diff' in k or k.endswith('.bin'))]))
    return f


def scena():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.use_denoising = False
    s.cycles.transparent_max_bounces = 64
    s.cycles.max_bounces = 0
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    c = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    c.data.type = 'ORTHO'
    c.data.clip_end = 1000
    s.collection.objects.link(c)
    s.camera = c
    return s, c


def solo_colore(m, soglia=0.5):
    """Il materiale mostra il colore com'è, senza luci; i buchi restano trasparenti."""
    t = m.node_tree
    b = next(q for q in t.nodes if q.type == 'BSDF_PRINCIPLED')
    fine = next(q for q in t.nodes if q.type == 'OUTPUT_MATERIAL')
    e, tr, mx = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeBsdfTransparent'), t.nodes.new('ShaderNodeMixShader')
    mx.inputs[0].default_value = 1
    if b.inputs['Base Color'].links:
        t.links.new(b.inputs['Base Color'].links[0].from_socket, e.inputs[0])
    if b.inputs['Alpha'].links:
        k = t.nodes.new('ShaderNodeMath')
        k.operation = 'GREATER_THAN'
        k.inputs[1].default_value = soglia
        t.links.new(b.inputs['Alpha'].links[0].from_socket, k.inputs[0])
        t.links.new(k.outputs[0], mx.inputs[0])
    t.links.new(tr.outputs[0], mx.inputs[1])
    t.links.new(e.outputs[0], mx.inputs[2])
    t.links.new(mx.outputs[0], fine.inputs[0])


def allarga(rgb, a):
    """Il colore delle foglie continua anche nel trasparente: niente bordi scuri quando l'immagine rimpicciolisce."""
    dove = nd.distance_transform_edt(a < 0.6, return_distances=False, return_indices=True)
    return rgb[dove[0], dove[1]]


def tinta(rgb, a, voluta, suo, forza=1.0):
    """Porta il colore medio a quello voluto. `forza` = contrasto tra chiari e scuri: sotto 1 li avvicina."""
    lin = lineare(rgb)
    media = lin[a > 0.6].mean(0)
    r = lin / media
    if forza != 1:
        luce = np.clip(r @ np.array([0.3, 0.55, 0.15]), 0.03, 6)[..., None]
        r = r * luce ** (forza - 1)
        r = r / r[a > 0.6].mean()
    g = (r @ np.array([0.3, 0.55, 0.15]))[..., None]
    return np.clip(video(esa(voluta) * np.clip(g + (r - g) * suo, 0.05, 4)), 0, 1)


def rami():
    foglio = np.zeros((LATO, LATO, 4))
    riquadri = np.zeros((16, 4))
    for n in dict.fromkeys(v[0] for v in RAMI.values()):
        s, cam = scena()
        bpy.ops.import_scene.gltf(filepath=os.path.abspath(modello(n)))
        for m in bpy.data.materials:
            if m.node_tree and any(q.type == 'BSDF_PRINCIPLED' for q in m.node_tree.nodes):
                solo_colore(m)
        base = {o.name: o for o in bpy.data.objects if o.type == 'MESH'}
        for o in base.values():
            o.hide_render = True
        s.cycles.samples = 48
        for k, (chi, pezzi, colore, suo) in RAMI.items():
            if chi != n:
                continue
            copie = []
            for nome, dx, giro, grande in pezzi:
                o = base[nome].copy()
                p = np.array([v.co for v in base[nome].data.vertices][::7])
                piede = np.median(p[p[:, 2] < p[:, 2].min() + 0.02 * np.ptp(p[:, 2])], 0)
                o.parent = None
                o.matrix_world = Matrix.Translation((dx, 0, 0)) @ Matrix.Rotation(np.radians(giro), 4, 'Z') @ Matrix.Scale(grande, 4) @ Matrix.Translation((-piede[0], -piede[1], -p[:, 2].min()))
                o.hide_render = False
                s.collection.objects.link(o)
                copie.append(o)
            bpy.context.view_layer.update()
            v = np.concatenate([np.array([o.matrix_world @ q.co for q in o.data.vertices][::5]) for o in copie])
            alto, mezzo = v[:, 2].max() * 1.02, np.abs(v[:, 0]).max() * 1.02
            lato = max(alto, mezzo * 2)
            cam.data.ortho_scale = lato
            cam.location = (0, v[:, 1].min() - 5, lato / 2)
            cam.rotation_euler = (np.pi / 2, 0, 0)
            t = TESSERA - 2 * MARGINE
            s.render.resolution_x = s.render.resolution_y = t
            s.render.filepath = os.path.abspath(f'{LAVORO}/ramo{k}.png')
            bpy.ops.render.render(write_still=True)
            for o in copie:
                bpy.data.objects.remove(o)
            im = np.asarray(Image.open(f'{LAVORO}/ramo{k}.png').convert('RGBA')) / 255
            im = np.pad(im, ((MARGINE, MARGINE), (MARGINE, MARGINE), (0, 0)))
            r, c = (k // 4) * TESSERA, (k % 4) * TESSERA
            foglio[r:r + TESSERA, c:c + TESSERA, :3] = tinta(allarga(im[..., :3], im[..., 3]), im[..., 3], colore, suo, 0.35 if k in (CIUFFO, CIUFFO2, SPIGHE) else 1.35)
            foglio[r:r + TESSERA, c:c + TESSERA, 3] = im[..., 3]
            # mezza larghezza e altezza del disegno, come frazione della tessera
            riquadri[k] = [mezzo / lato * t / TESSERA, alto / lato * t / TESSERA, MARGINE / TESSERA, mezzo * 2 / alto]
    for k, (n, colore) in CORTECCE.items():
        im = np.asarray(Image.open(scarica(f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{n}/{n}_diff_1k.jpg', f'{LAVORO}/src/{n}.jpg')).convert('RGB').resize((TESSERA, TESSERA), 3)) / 255
        r, c = (k // 4) * TESSERA, (k % 4) * TESSERA
        foglio[r:r + TESSERA, c:c + TESSERA, :3] = tinta(im, np.ones(im.shape[:2]), colore, 0.35)
        foglio[r:r + TESSERA, c:c + TESSERA, 3] = 1
    Image.fromarray((foglio * 255).round().astype(np.uint8)).save(f'{LAVORO}/rami.png')
    np.save(f'{LAVORO}/riquadri.npy', riquadri)


# ------------------------------------------------------------- 2. alberi (altezza 1, Y in alto)
class Pianta:
    def __init__(self, seme, riquadri):
        self.caso = np.random.default_rng(seme)
        self.q = riquadri
        self.p, self.n, self.uv, self.ao, self.piega, self.i = [], [], [], [], [], []

    def _metti(self, p, n, uv, ao, piega, i):
        base = sum(len(a) for a in self.p)
        self.p.append(np.asarray(p, float))
        n = np.asarray(n, float)
        self.n.append(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6))
        self.uv.append(np.asarray(uv, float))
        self.ao.append(np.asarray(ao, float))
        self.piega.append(np.asarray(piega, float))
        self.i.append(np.asarray(i) + base)

    def ramo(self, da, verso, fianco, lungo, tessera, largo=None, piega=0.0, centro=None, sfera=0.7, ao=(1, 1), muove=0.6, piatto=False):
        """Un rametto: due facce piegate a tetto lungo il gambo. `sfera` = quanto la luce lo vede come parte di una chioma tonda attorno a `centro`."""
        da, u = np.array(da, float), np.array(verso, float)
        u /= np.linalg.norm(u)
        s = np.array(fianco, float) - np.dot(fianco, u) * u
        s /= np.linalg.norm(s)
        n = np.cross(s, u)
        mezzo, alto, orlo, forma = self.q[tessera]
        w = (largo or lungo * forma) / 2
        giu = -n * np.tan(piega) * w
        col, rig = tessera % 4, tessera // 4
        x = lambda k: (col + 0.5 + k * mezzo) / 4
        y = lambda k: (rig + 1 - orlo - k * alto) / 4
        if piatto:
            p = [da - s * w, da + s * w, da + u * lungo - s * w, da + u * lungo + s * w]
            uv = [(x(-1), y(0)), (x(1), y(0)), (x(-1), y(1)), (x(1), y(1))]
            nn = [n - s * 0.4, n + s * 0.4, n - s * 0.4, n + s * 0.4]
            luce = [ao[0]] * 2 + [ao[1]] * 2
            pm = [0.2 * muove] * 2 + [muove] * 2
            tri = [0, 1, 3, 0, 3, 2]
        else:
            p = [da - s * w + giu, da, da + s * w + giu, da + u * lungo - s * w + giu, da + u * lungo, da + u * lungo + s * w + giu]
            uv = [(x(-1), y(0)), (x(0), y(0)), (x(1), y(0)), (x(-1), y(1)), (x(0), y(1)), (x(1), y(1))]
            k = 0.35 + piega
            nn = [n - s * k, n, n + s * k] * 2
            luce = [ao[0]] * 3 + [ao[1]] * 3
            pm = [0.2 * muove] * 3 + [muove] * 3
            tri = [0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4]
        p = np.array(p)
        if centro is not None:
            f = p - np.array(centro)
            f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6)
            nn = np.array(nn) * (1 - sfera) + f * sfera
        self._metti(p, nn, uv, luce, pm, tri)

    def tronco(self, punti, raggi, tessera, lati=7, ao=0.75, muove=0.0):
        col, rig = tessera % 4, tessera // 4
        punti = np.array(punti, float)
        P, N, U, A, M, I = [], [], [], [], [], []
        for k, (c, r) in enumerate(zip(punti, raggi)):
            d = punti[min(k + 1, len(punti) - 1)] - punti[max(k - 1, 0)]
            d /= np.linalg.norm(d)
            a = np.cross(d, [0, 0, 1] if abs(d[2]) < 0.9 else [1, 0, 0])
            a /= np.linalg.norm(a)
            b = np.cross(d, a)
            for j in range(lati + 1):
                t = j / lati * 2 * np.pi
                v = a * np.cos(t) + b * np.sin(t)
                P.append(c + v * r)
                N.append(v)
                U.append(((col + 0.03 + 0.94 * j / lati) / 4, (rig + (0.97 if k % 2 == 0 else 0.03)) / 4))
                A.append(ao * (0.75 + 0.25 * min(1, k)))
                M.append(muove * k / len(punti))
        L = lati + 1
        for k in range(len(punti) - 1):
            for j in range(lati):
                I += [k * L + j, (k + 1) * L + j + 1, k * L + j + 1, k * L + j, (k + 1) * L + j, (k + 1) * L + j + 1]
        self._metti(P, N, U, A, M, I)

    def fine(self):
        return [np.concatenate(a) for a in (self.p, self.n, self.uv, self.ao, self.piega, self.i)]


def abete(seme, q, leggero, rado=1.0, largo=0.2):
    a = Pianta(seme, q)
    r = a.caso
    a.tronco([[0, -0.03, 0], [0, 0.3, 0], [0.004, 0.7, 0], [0, 0.97, 0]], [0.017, 0.013, 0.007, 0.001], CORT_ABETE, 5 if leggero else 8)
    piani = 9 if leggero else int(22 * rado)
    for k in range(piani):
        t = (k + 0.2 * r.random()) / piani
        y = 0.09 + 0.83 * t ** 0.92
        lungo = (largo * (1 - t) ** 0.8 + 0.028) * (1.08 if leggero else 1)
        quanti = (5 if t < 0.6 else 4) if leggero else (8 if t < 0.35 else 7 if t < 0.65 else 5)
        g0 = r.random() * 7
        for j in range(quanti):
            g = g0 + j / quanti * 2 * np.pi + r.normal() * 0.16
            l = lungo * (0.82 + 0.32 * r.random())
            su = -0.32 + 0.95 * t + r.normal() * 0.08
            v = [np.cos(g) * np.cos(su), np.sin(su), np.sin(g) * np.cos(su)]
            a.ramo([0, y + r.normal() * 0.006, 0], v, [-np.sin(g), 0, np.cos(g)], l, ABETE if j % 2 else ABETE2, l * (0.98 if leggero else 0.8), 0.45, [0, y - 0.09, 0], 0.55, (0.42, 1), 0.5 + 0.5 * t)
    for j in range(2):
        a.ramo([0, 0.86, 0], [0, 1, 0], [np.cos(j * 1.57), 0, np.sin(j * 1.57)], 0.14, ABETE, 0.07, 0, [0, 0.84, 0], 0.7, (0.7, 1), 1, piatto=True)
    return a.fine()


def palle(r, quante, centro, raggi, grande, minima):
    """Centri dei ciuffi di chioma, sparsi in un uovo senza starsi troppo addosso."""
    scelti = []
    for _ in range(4000):
        v = r.normal(size=3)
        v *= r.random() ** 0.4 / np.linalg.norm(v)
        p = np.array(centro) + v * raggi
        if all(np.linalg.norm(p - o) > minima for o, _ in scelti):
            scelti.append((p, grande * (0.8 + 0.4 * r.random())))
        if len(scelti) == quante:
            break
    return scelti


def chioma(seme, q, leggero, centro, raggi, quante, grande, minima, tessere, foglia, per_palla, corteccia, tronco, forcella, spessore=0.022, storto=0.03, su=0.55):
    a = Pianta(seme, q)
    r = a.caso
    bocce = palle(r, quante, centro, np.array(raggi), grande, minima)
    piega = np.array([r.normal() * storto, forcella, r.normal() * storto])
    a.tronco([[0, -0.03, 0], piega * [0.35, 0.5, 0.35], piega], [spessore * 1.25, spessore, spessore * 0.8], corteccia, 5 if leggero else 8)
    for p, g in bocce[: 4 if leggero else 9]:
        m = piega * 0.45 + p * 0.55 + [0, -0.03, 0]
        a.tronco([piega - [0, 0.02, 0], m, p], [spessore * 0.6, spessore * 0.38, spessore * 0.12], corteccia, 3 if leggero else 5, 0.6, 0.3)
    c = np.array(centro)
    for p, g in bocce:
        n = max(3, round(per_palla * (0.36 if leggero else 1)))
        for j in range(n):
            # punti ben distribuiti sulla boccia, più fitti sopra che sotto
            y = 1 - 1.7 * (j + 0.5) / n
            t = j * 2.39996 + r.random() * 0.7
            d = np.array([np.sqrt(max(0, 1 - y * y)) * np.cos(t), y, np.sqrt(max(0, 1 - y * y)) * np.sin(t)])
            fuori = d + (p - c) * 0.9 / max(raggi)
            fuori /= np.linalg.norm(fuori)
            l = foglia * (0.8 + 0.45 * r.random()) * (1.45 if leggero else 1)
            v = fuori * (1 - su) + np.array([0, su, 0]) + r.normal(size=3) * 0.18
            v /= np.linalg.norm(v)
            f = np.cross(v, fuori + r.normal(size=3) * 0.45)
            # in basso e verso il centro arriva meno luce
            alto = np.clip((p[1] + d[1] * g - (c[1] - raggi[1] - g)) / (2 * (raggi[1] + g)), 0, 1)
            luce = 0.5 + 0.5 * alto
            a.ramo(p + d * g * 0.62 - v * l * 0.42, v, f, l, tessere[j % len(tessere)], None, 0.3, c - [0, raggi[1] * 0.4, 0], 0.72, (luce * 0.6, luce), 0.5 + 0.5 * alto, piatto=leggero)
    return a.fine()


def cipresso(seme, q, leggero):
    a = Pianta(seme, q)
    r = a.caso
    a.tronco([[0, -0.03, 0], [0, 0.4, 0], [0, 0.8, 0]], [0.014, 0.011, 0.004], CORT_ABETE, 5)
    piani = 6 if leggero else 12
    for k in range(piani):
        t = k / (piani - 1)
        y = 0.03 + 0.76 * t
        raggio = 0.062 * np.sin(np.pi * (0.16 + 0.84 * t) ** 0.62) ** 0.7 + 0.004
        quanti = 4 if leggero else 6
        for j in range(quanti):
            g = (j + k * 0.5) / quanti * 2 * np.pi + r.normal() * 0.1
            f = np.array([np.cos(g), 0, np.sin(g)])
            l = (0.27 if leggero else 0.21) * (0.85 + 0.3 * r.random())
            a.ramo(f * raggio * 0.72 + [0, y, 0], f * 0.05 + [0, 1, 0] - f * 0.16 * t, [-f[2], 0, f[0]], l, CIPRESSO if (j + k) % 2 else CIPRESSO2, 0.085 * (1.35 if leggero else 1), 0.35, [0, y, 0], 0.7, (0.6, 0.95), 0.25 + 0.5 * t, piatto=leggero)
    return a.fine()


def cespuglio(seme, q, leggero, tessere, largo, luce=1.0):
    a = Pianta(seme, q)
    r = a.caso
    n = 4 if leggero else 9
    for j in range(n):
        g = j / n * 2 * np.pi + r.random() * 0.4
        f = np.array([np.cos(g), 0, np.sin(g)])
        dentro = 0.25 if j % 3 == 0 else 1
        fuori = (0.12 + 0.2 * r.random()) * dentro
        l = 0.78 + 0.25 * r.random()
        a.ramo(f * 0.1 * dentro * largo - [0, 0.06, 0], f * fuori * largo + [0, 1, 0], [-f[2], 0, f[0]], l, tessere[j % len(tessere)], largo * (0.95 if leggero else 0.75), 0.3, [0, -0.1, 0], 0.75, (0.55 * luce, luce), 0.8, piatto=leggero)
    return a.fine()


def specie(q):
    due = lambda f: (f(False), f(True))
    F, P = (FOGLIE, FOGLIE2), (PINO, PINO2)
    return {
        'abete': due(lambda l: abete(3, q, l)),
        'abete magro': due(lambda l: abete(8, q, l, 0.85, 0.165)),
        'quercia': due(lambda l: chioma(5, q, l, [0, 0.62, 0], [0.31, 0.23, 0.31], 13, 0.15, 0.16, F, 0.24, 11, CORT_FOGLIE, 1, 0.27)),
        'pioppo': due(lambda l: chioma(12, q, l, [0, 0.6, 0], [0.18, 0.29, 0.18], 11, 0.125, 0.14, F[::-1], 0.21, 11, CORT_FOGLIE, 1, 0.25, 0.018)),
        'pino a ombrello': due(lambda l: chioma(21, q, l, [0, 0.83, 0], [0.38, 0.07, 0.38], 14, 0.11, 0.16, P, 0.2, 11, CORT_PINO, 1, 0.6, 0.02, 0.05, 0.75)),
        'pino marittimo': due(lambda l: chioma(27, q, l, [0, 0.66, 0], [0.23, 0.23, 0.23], 13, 0.115, 0.16, P, 0.2, 10, CORT_PINO, 1, 0.42, 0.018, 0.04, 0.65)),
        'cipresso': due(lambda l: cipresso(4, q, l)),
        'cespuglio': due(lambda l: cespuglio(6, q, l, (SIEPE, FOGLIE2), 1.15)),
        'cespuglio secco': due(lambda l: cespuglio(9, q, l, (SECCO, SPIGHE, SECCO), 1.0)),
    }


# ------------------------------------------------------------- 3. foto da lontano
GIRI, ALTEZZE = 8, (6, 38, 80)
PICCOLA = 128


def scrivi(tutte, lati):
    voci, dati = [], []
    for (nome, livelli), lato in zip(tutte.items(), lati):
        voce = {'nome': nome, 'lato': round(float(lato), 4), 'livelli': []}
        for p, n, uv, ao, piega, i in livelli:
            v = np.zeros((len(p), 8), np.int16)
            v[:, :3] = np.round(np.clip(p, -1.6, 1.6) * 20000)
            v[:, 3] = np.round(np.clip(ao, 0, 1) * 32767)
            v[:, 4:6] = np.round(uv * 32767)
            # verso della superficie in due numeri: l'ottaedro srotolato
            o = n / np.abs(n).sum(1, keepdims=True)
            xz = np.where(o[:, 1:2] >= 0, o[:, [0, 2]], (1 - np.abs(o[:, [2, 0]])) * np.where(o[:, [0, 2]] >= 0, 1, -1))
            segni = np.round((xz * 0.5 + 0.5) * 255).astype(np.uint16)
            v[:, 6] = (segni[:, 0] | (segni[:, 1] << 8)).astype(np.uint16).view(np.int16)
            v[:, 7] = np.round(np.clip(piega, 0, 1) * 32767)
            voce['livelli'].append([len(p), len(i)])
            dati += [v.tobytes(), i.astype(np.uint16).tobytes()]
        voci.append(voce)
    testa = json.dumps(voci, ensure_ascii=False, separators=(',', ':')).encode()
    testa += b' ' * (-len(testa) % 4)
    corpo = np.uint32(len(testa)).tobytes() + testa + b''.join(dati)
    with open(f'{FUORI}/piante.bin', 'wb') as f:
        f.write(gzip.compress(corpo, 9, mtime=0))
    for v in voci:
        print(v['nome'], [f'{a} vertici, {b // 3} triangoli' for a, b in v['livelli']], 'lato', v['lato'])
    print('piante.bin', os.path.getsize(f'{FUORI}/piante.bin') // 1000, 'kB')


def alberi():
    q = np.load(f'{LAVORO}/riquadri.npy')
    tutte = specie(q)
    s, cam = scena()
    s.cycles.samples = 24
    im = bpy.data.images.load(os.path.abspath(f'{LAVORO}/rami.png'))
    m = bpy.data.materials.new('pianta')
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    N, L = t.nodes.new, t.links.new
    foto, luce, per, em, tr, mx, fine, k = N('ShaderNodeTexImage'), N('ShaderNodeAttribute'), N('ShaderNodeVectorMath'), N('ShaderNodeEmission'), N('ShaderNodeBsdfTransparent'), N('ShaderNodeMixShader'), N('ShaderNodeOutputMaterial'), N('ShaderNodeMath')
    foto.image = im
    luce.attribute_name = 'luce'
    per.operation = 'MULTIPLY'
    k.operation = 'GREATER_THAN'
    k.inputs[1].default_value = 0.45
    L(foto.outputs[0], per.inputs[0])
    L(luce.outputs['Color'], per.inputs[1])
    L(per.outputs[0], em.inputs[0])
    L(foto.outputs[1], k.inputs[0])
    L(k.outputs[0], mx.inputs[0])
    L(tr.outputs[0], mx.inputs[1])
    L(em.outputs[0], mx.inputs[2])
    L(mx.outputs[0], fine.inputs[0])
    verso = N('ShaderNodeAttribute')
    verso.attribute_name = 'verso'
    foglio = np.zeros((LATO, LATO, 4))
    # il verso delle foglie cambia piano: basta mezza misura
    versi = np.full((LATO // 2, LATO // 2, 3), (0.5, 0.5, 1.0))
    lati = []
    grande = PICCOLA * 2
    for w, (nome, livelli) in enumerate(tutte.items()):
        p, n, uv, ao, piega, i = livelli[0]
        mesh = bpy.data.meshes.new(nome)
        # dal gioco (Y in alto) a Blender (Z in alto)
        mesh.from_pydata(np.c_[p[:, 0], -p[:, 2], p[:, 1]].tolist(), [], i.reshape(-1, 3).tolist())
        mesh.uv_layers.new(name='uv').data.foreach_set('uv', np.c_[uv[i, 0], 1 - uv[i, 1]].ravel())
        # l'ombra tra le foglie resta nella foto; un po' di più dove la chioma guarda in basso
        o = ao * (0.86 + 0.14 * n[:, 1])
        mesh.color_attributes.new('luce', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[o, o, o, np.ones(len(o))].ravel())
        # verso della superficie, da -1..1 a 0..1, con gli assi di Blender
        mesh.color_attributes.new('verso', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[np.c_[n[:, 0], -n[:, 2], n[:, 1]] * 0.5 + 0.5, np.ones(len(o))].ravel())
        mesh.materials.append(m)
        lato = max(1.04, 2.06 * np.hypot(p[:, 0], p[:, 2]).max())
        lati.append(lato)
        for e, gradi in enumerate(ALTEZZE):
            g = np.radians(gradi)
            copie = []
            for j in range(GIRI):
                ob = bpy.data.objects.new(f'{nome}{j}', mesh)
                # la foto j guarda la pianta dal giro j: qui è la pianta che gira
                ob.matrix_world = Matrix.Translation(((j - (GIRI - 1) / 2) * lato, 0, 0)) @ Matrix.Rotation(-j / GIRI * 2 * np.pi, 4, 'Z')
                s.collection.objects.link(ob)
                copie.append(ob)
            mezzo = np.array([0, 0, 0.5])
            cam.location = mezzo + np.array([0, -np.cos(g), np.sin(g)]) * 8
            cam.rotation_euler = (np.pi / 2 - g, 0, 0)
            cam.data.ortho_scale = lato * GIRI
            s.render.resolution_x, s.render.resolution_y = grande * GIRI, grande
            s.render.filepath = os.path.abspath(f'{LAVORO}/lontano.png')
            bpy.ops.render.render(write_still=True)
            r = np.asarray(Image.open(f'{LAVORO}/lontano.png').convert('RGBA')) / 255
            L(verso.outputs['Color'], em.inputs[0])
            bpy.ops.render.render(write_still=True)
            L(per.outputs[0], em.inputs[0])
            v = np.asarray(Image.open(f'{LAVORO}/lontano.png').convert('RGBA')) / 255
            for ob in copie:
                bpy.data.objects.remove(ob)
            a = r[..., 3]
            col = lineare(allarga(r[..., :3], a))
            # rimpicciolita a metà pesando il colore con quanto è pieno
            meta = lambda v: v.reshape(PICCOLA, 2, PICCOLA * GIRI, 2, -1).mean((1, 3))
            pieno = meta(a[..., None])
            c = meta(col * (a[..., None] + 0.01)) / (pieno + 0.01)
            quarto = lambda v: v.reshape(PICCOLA // 2, 4, PICCOLA // 2 * GIRI, 4, -1).mean((1, 3))
            nn = quarto(lineare(allarga(v[..., :3], v[..., 3])) * 2 - 1)
            for j in range(GIRI):
                x = w * GIRI * len(ALTEZZE) + e * GIRI + j
                rr, cc = (x // 16) * PICCOLA, (x % 16) * PICCOLA
                b = slice(j * PICCOLA, (j + 1) * PICCOLA)
                foglio[rr:rr + PICCOLA, cc:cc + PICCOLA, :3] = video(c[:, b])
                foglio[rr:rr + PICCOLA, cc:cc + PICCOLA, 3] = pieno[:, b, 0]
                # dagli assi della pianta girata a quelli della foto: destra, alto, verso chi guarda
                h = PICCOLA // 2
                t = nn[:, j * h:(j + 1) * h]
                a = -j / GIRI * 2 * np.pi
                X, Y, Z = t[..., 0] * np.cos(a) - t[..., 1] * np.sin(a), t[..., 0] * np.sin(a) + t[..., 1] * np.cos(a), t[..., 2]
                f = np.stack([X, Y * np.sin(g) + Z * np.cos(g), -Y * np.cos(g) + Z * np.sin(g)], -1)
                versi[rr // 2:rr // 2 + h, cc // 2:cc // 2 + h] = f / np.maximum(np.linalg.norm(f, axis=-1, keepdims=True), 1e-3) * 0.5 + 0.5
    Image.fromarray((np.clip(foglio, 0, 1) * 255).round().astype(np.uint8)).save(f'{LAVORO}/lontane.png')
    Image.fromarray((np.clip(versi, 0, 1) * 255).round().astype(np.uint8)).save(f'{LAVORO}/verso.png')
    scrivi(tutte, lati)


os.makedirs(LAVORO, exist_ok=True)
if FAI in ('tutto', 'rami'):
    rami()
if FAI in ('tutto', 'alberi'):
    alberi()
