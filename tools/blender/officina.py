"""Attrezzi comuni per completare un elicottero già diviso in parti: nodi con i perni, pezzi nuovi, piloti, luci,
cottura di ombre di contatto e usura, scrittura del file finale. Li usano seahawk.py e chinook.py.
Coordinate: metri dall'origine dell'elicottero, X destra, Y alto, muso verso -Z."""
import hashlib
import time

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter

import glb
import pezzi as K
import pilota

LATO_MASCHERA = 2048


def albero(P):
    """Struttura per lanciare raggi contro un elenco di triangoli."""
    return BVHTree.FromPolygons(P.tolist(), np.arange(len(P)).reshape(-1, 3).tolist())


def tocca(o, v, chi):
    """Primo punto toccato (e normale) partendo da `o` verso `v`."""
    h = chi.ray_cast(Vector(o), Vector(v).normalized())
    if h[0] is None:
        raise ValueError(f"nessuna superficie da {o} verso {v}")
    return np.array(h[0]), np.array(h[1])


class Officina:
    def __init__(self, ingresso, lavoro, nome, materiali, cotti):
        """`materiali` = nomi nell'ordine degli indici; `cotti` = indici che ricevono la seconda mappa con ombre e usura."""
        self.t0 = time.time()
        self.lavoro, self.nome, self.materiali, self.cotti = lavoro, nome, materiali, set(cotti)
        self.j, meshes, self.immagini = glb.leggi(ingresso)
        nodi = self.j["nodes"]
        self._padri = {c: i for i, n in enumerate(nodi) for c in n.get("children", [])}
        self.nodi, self.mondo = [], {}
        for i, n in enumerate(nodi):
            padre = nodi[self._padri[i]]["name"] if i in self._padri else None
            self.nodi.append({"nome": n["name"], "padre": padre, "t": n.get("translation"), "r": n.get("rotation"), "extra": n.get("extras"), "pezzi": meshes[n["mesh"]] if "mesh" in n else []})
            self.mondo[n["name"]] = self._matrice(i)
        self.per_nome = {n["nome"]: n for n in self.nodi}
        self.radice = self.nodi[0]["nome"]

    def detto(self, *a):
        print(f"[{time.time() - self.t0:5.1f} s]", *a, flush=True)

    def _matrice(self, i):
        n = self.j["nodes"][i]
        M = np.eye(4)
        if "rotation" in n:
            x, y, z, w = n["rotation"]
            M[:3, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
        M[:3, 3] = n.get("translation", [0, 0, 0])
        return self._matrice(self._padri[i]) @ M if i in self._padri else M

    # ------------------------------------------------------------------ nodi e pezzi
    def nodo(self, nome, padre=None, perno=(0, 0, 0), extra=None):
        """Nuovo nodo con il perno dato nel mondo (a riposo)."""
        padre = padre or self.radice
        locale = np.linalg.inv(self.mondo[padre]) @ np.r_[perno, 1]
        M = np.eye(4)
        M[:3, 3] = perno
        if np.abs(self.mondo[padre][:3, :3] - np.eye(3)).max() > 1e-6:
            raise ValueError(f"{padre} è ruotato: non può avere figli nuovi")
        self.mondo[nome] = M
        n = {"nome": nome, "padre": padre, "t": locale[:3].tolist(), "r": None, "extra": extra, "pezzi": []}
        self.nodi.append(n)
        self.per_nome[nome] = n
        return n

    def metti(self, nome, geo, materiale):
        """Aggiunge a un nodo (nel suo figlio _mesh) geometria data in coordinate del mondo."""
        m = self.per_nome.get(nome + "_mesh")
        if m is None:
            m = {"nome": nome + "_mesh", "padre": nome, "t": None, "r": None, "extra": None, "pezzi": []}
            self.nodi.append(m)
            self.per_nome[m["nome"]] = m
            self.mondo[m["nome"]] = self.mondo[nome]
        I = np.linalg.inv(self.mondo[nome])
        P = geo["P"] @ I[:3, :3].T + I[:3, 3]
        m["pezzi"].append({**geo, "materiale": materiale, "P": P, "N": geo["N"] @ I[:3, :3].T})

    def triangoli_mondo(self, nome):
        M = self.mondo[nome]
        for p in self.per_nome[nome + "_mesh"]["pezzi"]:
            yield p, p["P"] @ M[:3, :3].T + M[:3, 3], p["N"] @ M[:3, :3].T

    # ------------------------------------------------------------------ piloti e luci
    def pilota(self, k, sposta, mat_pilota):
        """Mette il pilota k; `sposta` = da dove è disegnato in pilota.py al suo sedile. Il file pilota.npz deve esserci già."""
        d = np.load(self.lavoro / "pilota.npz")
        c, t = d["corpo"].astype(float), d["testa"].astype(float)
        sposta = np.asarray(sposta, float)
        self.nodo(f"pilota_{k}", perno=np.add(pilota.BACINO, sposta))
        self.metti(f"pilota_{k}", {"P": c[:, :3] + sposta, "N": c[:, 3:6], "U": c[:, 6:8] * [1, -1] + [0, 1], "W": d["pesi"]}, mat_pilota)
        self.nodo(f"testa_{k}", f"pilota_{k}", np.array([0, 0.02, -2.553]) + sposta, {"mobile": True, "asse": [0, 1, 0]})
        self.metti(f"testa_{k}", {"P": t[:, :3] + sposta, "N": t[:, 3:6], "U": t[:, 6:8] * [1, -1] + [0, 1], "W": np.zeros((len(t), 4))}, mat_pilota)

    def collettivo(self, k, sposta, mat):
        """Leva che sale dal pavimento a sinistra del sedile."""
        L = pilota.LEVA + np.asarray(sposta, float)
        a = np.asarray(pilota.ASSE_LEVA) / np.linalg.norm(pilota.ASSE_LEVA)
        perno = np.array([L[0] + 0.012, -0.735 + sposta[1], -2.47 + sposta[2]])
        self.nodo(f"collettivo_{k}", perno=perno, extra={"mobile": True, "asse": [1, 0, 0]})
        y_ = np.cross((1, 0, 0), a)
        assi = np.stack([np.array([1.0, 0, 0]), a, y_ / np.linalg.norm(y_)])
        self.metti(f"collettivo_{k}", K.somma(
            K.tubo(K.curva([perno, perno + (0, 0.05, -0.035), L - a * 0.14, L - a * 0.05], 6), 0.0125, "nero", 10),
            K.cilindro(L - a * 0.062, L + a * 0.052, 0.0175, "gomma", 14),
            K.cilindro(L - a * 0.07, L - a * 0.058, 0.021, "alluminio", 14),
            K.scatola(L + a * 0.082, (0.026, 0.034, 0.02), "nero", 0.006, assi),
            K.cilindro(L + a * 0.082 + assi[2] * 0.018, L + a * 0.082 + assi[2] * 0.028, 0.006, "rosso", 10),
            K.scatola(L + a * 0.098 + assi[2] * 0.02 + assi[0] * 0.012, (0.004, 0.004, 0.006), "alluminio", 0.001, assi),
            K.scatola(L + a * 0.07 + assi[2] * 0.02 - assi[0] * 0.013, (0.005, 0.007, 0.004), "grigio", 0.001, assi)), mat)
        self.metti("corpo", K.somma(K.scatola(perno + (0, -0.02, 0.01), (0.024, 0.032, 0.05), "nero", 0.006), K.cilindro(perno - (0.03, 0, 0), perno + (0.03, 0, 0), 0.011, "acciaio", 12)), mat)

    def lampada(self, nome, punto, asse, r, alto, mat, lente, padre=None, extra=None, zoccolo=True):
        a = np.asarray(asse, float) / np.linalg.norm(asse)
        if zoccolo:
            self.metti(padre or "corpo", K.tornito(punto - a * 0.01, punto + a * 0.014, [(0, r * 1.45), (0.55, r * 1.4), (1, r * 1.12), (1, r * 0.9)], "nero", 18), mat)
        self.nodo(nome, padre, punto + a * 0.012, extra)
        self.metti(nome, K.cupola(punto + a * 0.012, a, r, alto), lente)

    def faro(self, p, mat, lente):
        """Faro di atterraggio orientabile, appeso al punto `p` della pancia."""
        c = p + (0, -0.055, 0)
        self.metti("corpo", K.somma(K.scatola(p + (0, 0.0, 0.01), (0.115, 0.012, 0.125), "scafo", 0.004), [K.scatola(p + (s * 0.098, -0.03, 0), (0.007, 0.036, 0.022), "nero", 0.003) for s in (1, -1)]), mat)
        self.nodo("faro", perno=c, extra={"mobile": True, "asse": [1, 0, 0]})
        v = np.array([0, 0, -1.0])
        self.metti("faro", K.somma(K.tornito(c + (0, 0, 0.055), c + (0, 0, -0.045), [(0, 0), (0.02, 0.035), (0.35, 0.074), (0.9, 0.083), (1, 0.083), (1, 0.072), (0.86, 0.070)], "nero", 24), K.cilindro(c - (0.098, 0, 0), c + (0.098, 0, 0), 0.010, "acciaio", 10)), mat)
        self.nodo("luce_faro", "faro", c + (0, 0, -0.03))
        self.metti("luce_faro", K.cupola(c + (0, 0, -0.03), v, 0.0705, 0.010, lati=24, anelli=3), lente)

    # ------------------------------------------------------------------ seconda mappa e cottura
    def cuoci(self, raggruppa, da_solo=None):
        """Seconda mappa senza sovrapposizioni, poi ombre di contatto, spigoli, posizione e normale di ogni punto.
        `raggruppa(nomi)` = elenco di gruppi di nodi che si fanno ombra tra loro.
        Restituisce (pieno, p, n, occ, spigolo): maschera dei punti usati e, per ognuno, posizione, normale, ombra e spigolo."""
        L = LATO_MASCHERA
        bpy.ops.wm.read_factory_settings(use_empty=True)
        s = bpy.context.scene
        s.render.engine = "CYCLES"
        s.cycles.device = "CPU"
        s.cycles.use_denoising = False
        s.world = bpy.data.worlds.new("nero")
        im = bpy.data.images.new("cotta", L, L, float_buffer=True, alpha=True)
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
        for n_ in self.nodi:
            pz = [p for p in n_["pezzi"] if p["materiale"] in self.cotti]
            if not pz:
                continue
            nome = n_["nome"][:-5]
            M = self.mondo[n_["nome"]]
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
        self.detto("seconda mappa fatta")

        gruppi = raggruppa(list(oggetti))
        # la cottura dura un minuto: se la forma non è cambiata si riusa quella già fatta
        ricetta = "ao6 0.55 bevel6 0.014 x8"
        firma = hashlib.sha1(ricetta.encode() + repr(gruppi).encode())
        for _, pz in oggetti.values():
            for p in pz:
                firma.update(np.round(p["P"], 4).tobytes() + np.round(p["V"], 4).tobytes())
        riserva = self.lavoro / f"{self.nome}-cotta-{firma.hexdigest()[:12]}.npz"

        def passa(collega, campioni, gruppi):
            for l in list(emi.inputs[0].links):
                nt.links.remove(l)
            nt.links.new(collega, emi.inputs[0])
            s.cycles.samples = campioni
            im.pixels.foreach_set(np.zeros(L ** 2 * 4, np.float32))
            for g in gruppi:
                for n, (o, _) in oggetti.items():
                    o.hide_render = n not in g
                    o.select_set(n in g)
                bpy.context.view_layer.objects.active = oggetti[g[0]][0]
                bpy.ops.object.bake(type="EMIT", margin=0, use_clear=False)
            b = np.empty(L ** 2 * 4, np.float32)
            im.pixels.foreach_get(b)
            return b.reshape(L, L, 4)[::-1, :, :3].copy()

        if riserva.exists():
            c = np.load(riserva)
            ombre, pos, nrm = c["ombre"], c["pos"], c["nrm"]
        else:
            ombre = passa(com.outputs[0], 8, gruppi)
            self.detto("ombre di contatto cotte")
            # posizione e normali non dipendono dai vicini: un pezzo alla volta, con la scena vuota, è molto più svelto
            pos = passa(piu.outputs[0], 1, [[n] for n in oggetti])
            nrm = passa(nor.outputs[0], 1, [[n] for n in oggetti])
            self.detto("posizioni e normali cotte")
            for vecchia in self.lavoro.glob(f"{self.nome}-cotta-*.npz"):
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

        return pieno, p, n, np.clip(liscia(ombre[..., 0][pieno], 0.9), 0, 1), np.clip(1 - liscia(ombre[..., 1][pieno], 0.6), 0, 1)

    def maschera(self, pieno, occ, usura, sporco):
        """Scrive la seconda mappa: rosso = ombre di contatto, verde = spigoli consumati, blu = sporco."""
        M3 = np.zeros((LATO_MASCHERA, LATO_MASCHERA, 3), np.float32)
        M3[pieno] = np.stack([occ, usura, sporco], 1)
        _, (ri, ci) = distance_transform_edt(~pieno, return_indices=True)
        Image.fromarray((np.clip(M3[ri, ci], 0, 1) * 255 + 0.5).astype(np.uint8)).save(self.lavoro / f"{self.nome}-maschera.png")
        self.detto(f"maschera scritta, {pieno.mean() * 100:.0f}% della mappa usato")

    def tavolozza(self, prefisso="accessori"):
        """Colori, ruvidità e metallo dei pezzi meccanici."""
        px = 64 if K.SFUMATURE else 16
        tav = np.zeros((px, px * len(K.TINTE), 3), np.uint8)
        orm = np.zeros_like(tav)
        for i, (_, colore, ruv, met) in enumerate(K.TINTE):
            tav[:, i * px:(i + 1) * px] = np.round(np.array(colore) * 255)
            orm[:, i * px:(i + 1) * px] = (255, round(ruv * 255), met * 255)
        for nome, tappe in K.SFUMATURE.items():
            i = [t[0] for t in K.TINTE].index(nome)
            k = np.linspace(0, 1, px)[:, None]
            dove = [t[0] for t in tappe]
            for q in (tav, orm):
                val = [[v * 255 for v in t[1]] if q is tav else [255, t[2] * 255, t[3] * 255] for t in tappe]
                q[:, i * px:(i + 1) * px] = np.stack([np.interp(k, dove, [v[j] for v in val]) for j in range(3)], -1).round()
        Image.fromarray(tav).save(self.lavoro / f"{prefisso}-colore.png")
        Image.fromarray(orm).save(self.lavoro / f"{prefisso}-orm.png")

    def scrivi(self):
        """Un solo pezzo per materiale in ogni nodo, poi il file."""
        for n_ in self.nodi:
            uniti = {}
            for p in n_["pezzi"]:
                uniti.setdefault(p["materiale"], []).append(p)
            n_["pezzi"] = [{"materiale": m, **{k: np.concatenate([q[k] for q in ps]) for k in ("P", "N", "U", "V", "W") if k in ps[0]}} for m, ps in sorted(uniti.items())]
        glb.scrivi(self.lavoro / f"{self.nome}-completo.glb", self.nodi, self.materiali)
        self.detto("triangoli:", sum(len(p["P"]) // 3 for n_ in self.nodi for p in n_["pezzi"]))
