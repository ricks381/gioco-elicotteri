"""Costruisce gli oggetti da sollevare e li cuoce in un solo disegno, così ognuno costa un disegno per fotogramma.
Uso (lo lancia tools/prepara-carichi.mjs): python carichi.py cartella-di-lavoro
Escono: carichi.glb e tre immagini: carichi-colore, carichi-rilievo (inclinazione e ruvidità), carichi-maschera (ombre di contatto, metallo, tinta)."""
import json
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
from scipy.ndimage import distance_transform_edt

import banco
import glb
import oggetti

LATO = 4096
# quanto è fitto il disegno su ogni oggetto, rispetto alla sua grandezza vera
FITTO = {"barile": 1.9, "cassa": 1.35, "rete": 1.25, "auto": 1.0, "tronchi": 1.05, "container": 0.80, "fuoristrada": 1.05, "masso": 1.35, "camion": 0.80, "caccia": 0.72, "gancio": 3.0, "sicura": 3.0}
# modelli e texture di Poly Haven (CC0)
MODELLI = ["barrel_03", "covered_car", "namaqualand_boulder_04", "cement_bag", "metal_jerrycan_green", "wooden_military_crate", "old_military_crate", "plastic_crate_02", "old_tyre"]
TEXTURE = ["rough_wood", "pine_bark"]

t0 = time.time()


def detto(*a):
    print(f"[{time.time() - t0:5.1f} s]", *a, flush=True)


def scarica(dove):
    """Scarica una volta sola i pezzi di Poly Haven."""
    def prendi(url):
        return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "asset-browser"})).read()

    def metti(url, file):
        if not file.exists():
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(prendi(url))

    def modello(n):
        if (dove / f"m/{n}/{n}.gltf").exists():
            return
        f = json.loads(prendi(f"https://api.polyhaven.com/files/{n}"))["gltf"]["1k"]["gltf"]
        for k, v in f["include"].items():
            metti(v["url"], dove / f"m/{n}/{k}")
        metti(f["url"], dove / f"m/{n}/{n}.gltf")

    def trama(n):
        if all((dove / f"t/{n}/{k}.jpg").exists() for k in ("Diffuse", "Rough")):
            return
        f = json.loads(prendi(f"https://api.polyhaven.com/files/{n}"))
        for k in ("Diffuse", "Rough"):
            metti(f[k]["1k"]["jpg"]["url"], dove / f"t/{n}/{k}.jpg")
    with ThreadPoolExecutor(6) as p:
        list(p.map(modello, MODELLI))
        list(p.map(trama, TEXTURE))


def senza_nascosti(o):
    """Toglie le facce che da fuori non si possono vedere: nessun raggio esce dall'oggetto."""
    me = o.data
    me.calc_loop_triangles()
    V = np.array([v.co for v in me.vertices])
    T = np.array([t.vertices for t in me.loop_triangles])
    albero = BVHTree.FromPolygons(V.tolist(), T.tolist())
    g = np.random.default_rng(1)
    D = g.normal(size=(64, 3))
    D /= np.linalg.norm(D, axis=1)[:, None]
    via = []
    for f in me.polygons:
        n = np.array(f.normal)
        k = [V[i] for i in f.vertices]
        c = np.mean(k, 0)
        # punti sparsi su tutta la faccia: con pochi punti fissi una sponda dietro tre correnti sembrava nascosta
        lati = g.integers(0, len(k), len(D))
        u, w = g.random((2, len(D)))
        u, w = np.where(u + w > 1, 1 - u, u), np.where(u + w > 1, 1 - w, w)
        punti = [c + (k[i] - c) * a + (k[(i + 1) % len(k)] - c) * b for i, a, b in zip(lati, u, w)]
        visibile = False
        for j, d in enumerate(D):
            s = d @ n
            d = d if s > 0 else -d
            if abs(s) < 0.05:
                continue
            if albero.ray_cast(Vector(punti[j] + n * 1.5e-3), Vector(d))[0] is None:
                visibile = True
                break
        if not visibile:
            via.append(f.index)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in via], context="FACES")
    bm.to_mesh(me)
    bm.free()
    return len(via)


def usa(b):
    """Unisce i pezzi di un oggetto in uno solo."""
    for o in b.pezzi:
        if "sua" not in o.data.uv_layers:
            o.data.uv_layers.new(name="sua")
        for u in [u.name for u in o.data.uv_layers if u.name != "sua"]:
            o.data.uv_layers.remove(o.data.uv_layers[u])
        for nome, v in (("stampo", -1), ("specchiata", 0)):
            if nome not in o.data.attributes:
                t = o.data.attributes.new(nome, "INT", "FACE")
                t.data.foreach_set("value", np.full(len(o.data.polygons), v, np.int32))
    bpy.ops.object.select_all(action="DESELECT")
    for o in b.pezzi:
        o.select_set(True)
    bpy.context.view_layer.objects.active = b.pezzi[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = b.nome
    o.data.uv_layers.new(name="atlante")
    return o


def mappa(pezzi):
    """Seconda mappa comune a tutti, senza sovrapposizioni."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in pezzi:
        o.data.uv_layers.active = o.data.uv_layers["atlante"]
        o.select_set(True)
    bpy.context.view_layer.objects.active = pezzi[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=np.radians(62), island_margin=0.0, rotate_method="AXIS_ALIGNED", scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in pezzi:
        me = o.data
        uv, sua = (np.empty(len(me.loops) * 2, np.float32) for _ in range(2))
        me.uv_layers["atlante"].data.foreach_get("uv", uv)
        me.uv_layers["sua"].data.foreach_get("uv", sua)
        uv, sua = uv.reshape(-1, 2), sua.reshape(-1, 2)
        V = np.array([v.co for v in me.vertices])
        L = np.array([l.vertex_index for l in me.loops])
        # quanto disegno c'è per ogni metro
        a = np.array([f.loop_start for f in me.polygons])
        metri = np.linalg.norm(V[L[a]] - V[L[a + 1]], axis=1)
        scala = np.median((np.linalg.norm(uv[a] - uv[a + 1], axis=1) / np.maximum(metri, 1e-9))[metri > 0.02])
        # corde e funi: tutte sulla stessa strisciolina
        fili = {i for i, m in enumerate(me.materials) if m.name in ("corda", "fune")}
        for f in me.polygons:
            if f.material_index in fili:
                for l in f.loop_indices:
                    u, v = sua[l]
                    uv[l] = (3 + f.material_index * 0.1 + u * 0.05 * scala, 3 + (0.35 - abs(v % 0.7 - 0.35)) * scala)
        # copie e pezzi specchiati: il disegno del primo
        stampi, gira, primo = np.empty(len(me.polygons), np.int32), np.empty(len(me.polygons), np.int32), {}
        me.attributes["stampo"].data.foreach_get("value", stampi)
        me.attributes["specchiata"].data.foreach_get("value", gira)
        for f, t, g in zip(me.polygons, stampi, gira):
            if t < 0:
                continue
            qui = list(f.loop_indices)
            if g:  # nei pezzi specchiati i vertici girano al contrario, a partire dallo stesso
                qui = qui[:1] + qui[:0:-1]
            if t in primo:
                uv[qui] = primo[t]
            else:
                primo[t] = uv[qui].copy()
        # ogni oggetto in una zona sua: chi si sovrappone viene trattato come un pezzo solo
        me.uv_layers["atlante"].data.foreach_set("uv", (uv * FITTO[o.name] + np.array([12.0 * pezzi.index(o), 0], np.float32)).ravel())
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, rotate_method="AXIS_ALIGNED", scale=True, merge_overlap=True, margin_method="FRACTION", margin=0.0007, shape_method="CONVEX")
    bpy.ops.object.mode_set(mode="OBJECT")


def collega(nome, uscita):
    """Fa uscire dal materiale un solo dato, come se fosse luce."""
    m = bpy.data.materials[nome]
    nt = m.node_tree
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    if "vero" not in m:
        m["vero"] = out.inputs[0].links[0].from_node.name
    if uscita is None:
        nt.links.new(nt.nodes[m["vero"]].outputs[0], out.inputs[0])
        return
    e = nt.nodes.get("cotto") or nt.nodes.new("ShaderNodeEmission")
    e.name = "cotto"
    for l in list(e.inputs[0].links):
        nt.links.remove(l)
    if isinstance(uscita, bpy.types.NodeSocket):
        nt.links.new(uscita, e.inputs[0])
    else:
        e.inputs[0].default_value = (*uscita, 1) if isinstance(uscita, (tuple, list)) else (uscita,) * 3 + (1,)
    nt.links.new(e.outputs[0], out.inputs[0])


def cuoci(pezzi, lato, che, campioni):
    """Un passaggio su tutti gli oggetti, ognuno per conto suo. `che(materiale)` = uscita da cuocere; None = il rilievo."""
    s = bpy.context.scene
    im = bpy.data.images.new("cotta", lato, lato, float_buffer=True, alpha=True)
    im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.zeros(lato * lato * 4, np.float32))
    s.cycles.samples = campioni
    for m in bpy.data.materials:
        if m.name not in banco.USCITE and not m.get("scaricato"):
            continue
        collega(m.name, che(m) if che else None)
        t = m.node_tree.nodes.get("tela_cotta") or m.node_tree.nodes.new("ShaderNodeTexImage")
        t.name, t.image = "tela_cotta", im
        m.node_tree.nodes.active = t
    for o in pezzi:
        for q in pezzi:
            q.hide_render = q is not o
            q.select_set(q is o)
        bpy.context.view_layer.objects.active = o
        o.data.uv_layers.active = o.data.uv_layers["atlante"]
        if che:
            bpy.ops.object.bake(type="EMIT", margin=0, use_clear=False)
        else:
            bpy.ops.object.bake(type="NORMAL", margin=0, use_clear=False, normal_space="TANGENT", normal_r="POS_X", normal_g="POS_Y", normal_b="POS_Z")
    b = np.empty(lato * lato * 4, np.float32)
    im.pixels.foreach_get(b)
    bpy.data.images.remove(im)
    b = b.reshape(lato, lato, 4)[::-1]
    pieno = b[..., 3] > 0.5
    # attorno ai pezzi il disegno continua, altrimenti da lontano i bordi diventano neri
    i = distance_transform_edt(~pieno, return_distances=False, return_indices=True)
    return b[..., :3][i[0], i[1]], pieno


def scaricati():
    """I materiali dei modelli scaricati: si ritrovano le uscite da cuocere, più uno sporco leggero negli angoli."""
    for m in bpy.data.materials:
        if m.name in banco.USCITE or not m.node_tree:
            continue
        p = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if p is None:
            continue
        m["scaricato"] = True

        def uscita(k):
            i = p.inputs[k]
            return i.links[0].from_socket if i.links else (tuple(i.default_value)[:3] if i.type == "RGBA" else float(i.default_value))
        banco.USCITE[m.name] = {"colore": uscita("Base Color"), "ruvido": uscita("Roughness"), "metallo": uscita("Metallic"), "tinta": 0.0}
        for n in m.node_tree.nodes:  # le coordinate restano quelle del modello, anche quando la mappa attiva è l'atlante
            if n.type == "TEX_IMAGE" and not n.inputs[0].links:
                u = m.node_tree.nodes.new("ShaderNodeUVMap")
                u.uv_map = "sua"
                m.node_tree.links.new(u.outputs[0], n.inputs[0])
            if n.type == "NORMAL_MAP":
                n.uv_map = "sua"


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x < 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def salva(x, file):
    Image.fromarray(np.uint8(np.clip(x, 0, 1) * 255 + 0.5)).save(file)


if __name__ == "__main__":
    lavoro = Path(sys.argv[1])
    lavoro.mkdir(parents=True, exist_ok=True)
    scarica(lavoro / "polyhaven")
    detto("pezzi scaricati")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.use_denoising = False
    s.world = bpy.data.worlds.new("nero")
    o = oggetti.Officina(lavoro / "polyhaven", lavoro)
    pezzi = []
    for nome, f in oggetti.OGGETTI.items():
        p = usa(f(o))
        via = senza_nascosti(p)
        p.data.calc_loop_triangles()
        detto(nome, len(p.data.loop_triangles), "triangoli,", via, "facce nascoste tolte")
        pezzi.append(p)
    scaricati()
    mappa(pezzi)
    detto("mappa fatta")

    U = banco.USCITE
    colore, pieno = cuoci(pezzi, LATO, lambda m: U[m.name]["colore"], 1)
    detto(f"colore cotto, {pieno.mean():.0%} della tela usata")
    salva(srgb(colore), lavoro / "carichi-colore.png")
    M = LATO // 2
    nor, _ = cuoci(pezzi, M, None, 1)
    ruv, _ = cuoci(pezzi, M, lambda m: U[m.name]["ruvido"], 1)
    detto("rilievo cotto")
    salva(np.dstack([nor[..., :2], ruv[..., 0]]), lavoro / "carichi-rilievo.png")
    met, _ = cuoci(pezzi, M, lambda m: U[m.name]["metallo"], 1)
    tin, _ = cuoci(pezzi, M, lambda m: U[m.name]["tinta"], 1)

    def ombra(m):
        if m.name in ("corda", "fune"):
            return 0.8
        n = m.node_tree.nodes.new("ShaderNodeAmbientOcclusion")
        n.samples = 12
        n.inputs["Distance"].default_value = 0.7
        return n.outputs["AO"]
    omb, _ = cuoci(pezzi, M, ombra, 2)
    detto("ombre cotte")
    salva(np.dstack([omb[..., 0], met[..., 0], tin[..., 0]]), lavoro / "carichi-maschera.png")

    nodi = [{"nome": "carichi", "padre": None, "pezzi": []}]
    for p in pezzi:
        me = p.data
        me.calc_loop_triangles()
        giri = np.array([t.loops for t in me.loop_triangles]).ravel()
        V = np.array([v.co for v in me.vertices])
        L = np.array([l.vertex_index for l in me.loops])
        N = np.empty(len(me.loops) * 3, np.float32)
        me.corner_normals.foreach_get("vector", N)
        uv = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers["atlante"].data.foreach_get("uv", uv)
        gioco = lambda q: np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1)
        nodi.append({"nome": p.name, "padre": "carichi", "pezzi": []})
        nodi.append({"nome": p.name + "_mesh", "padre": p.name, "pezzi": [{"materiale": 0, "P": gioco(V[L[giri]]), "N": gioco(N.reshape(-1, 3)[giri]), "U": uv.reshape(-1, 2)[giri] * [1, -1] + [0, 1]}]})
    glb.scrivi(lavoro / "carichi-grezzo.glb", nodi, ["carichi"])
    detto("scritto carichi-grezzo.glb")
