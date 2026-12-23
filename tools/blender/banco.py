"""Banco da lavoro per gli oggetti da sollevare: pezzi con gli spigoli smussati e materiali che si consumano, fatti con Blender.
Le coordinate sono quelle del gioco (X destra, Y alto, muso verso -Z), in metri."""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector


def B(p):
    """Dal gioco a Blender."""
    return Vector((p[0], -p[2], p[1]))


def giri(x=0, y=0, z=0):
    """Rotazione in gradi attorno agli assi del gioco: prima X, poi Y, poi Z."""
    return Matrix.Rotation(math.radians(z), 3, (0, -1, 0)) @ Matrix.Rotation(math.radians(y), 3, (0, 0, 1)) @ Matrix.Rotation(math.radians(x), 3, (1, 0, 0))


class Banco:
    """Raccoglie i pezzi di un oggetto."""

    stampi = 0

    def __init__(self, nome):
        self.nome, self.pezzi = nome, []

    def _chiudi(self, bm, mat, smusso=0.0, segmenti=1, angolo=30, liscio=40, uv=None):
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if smusso > 0:
            vivi = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > math.radians(angolo)]
            bmesh.ops.bevel(bm, geom=vivi, offset=smusso, segments=segmenti, profile=0.6, affect="EDGES", clamp_overlap=True)
        me = bpy.data.meshes.new(self.nome)
        for f in bm.faces:
            f.smooth = True
        bm.to_mesh(me)
        bm.free()
        me.set_sharp_from_angle(angle=math.radians(liscio))
        me.materials.append(mat)
        o = bpy.data.objects.new(self.nome, me)
        bpy.context.scene.collection.objects.link(o)
        self.pezzi.append(o)
        return o

    def scatola(self, c, mezzi, mat, smusso=0.008, gira=None, segmenti=1):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2)
        S = Matrix.Diagonal((mezzi[0], mezzi[2], mezzi[1]))
        for v in bm.verts:
            v.co = (gira @ (S @ v.co) if gira else S @ v.co) + B(c)
        return self._chiudi(bm, mat, min(smusso, min(mezzi) * 0.6), segmenti)

    def lastra(self, profilo, x0, x1, mat, smusso=0.01, larga=None, segmenti=1, asse="x"):
        """Sagoma vista di lato [(z, y), ...] stesa da x0 a x1. `larga(y)` moltiplica la larghezza a ogni altezza.
        Con asse="y" la sagoma è vista dall'alto [(x, z), ...] e si stende in altezza da x0 a x1; con "z" è vista da davanti [(x, y), ...]."""
        bm = bmesh.new()

        def punto(a, b, t):
            if asse == "x":
                return B((t * (larga(b) if larga else 1), b, a))
            return B((a, t, b)) if asse == "y" else B((a, b, t))
        giu = [bm.verts.new(punto(a, b, x0)) for a, b in profilo]
        su = [bm.verts.new(punto(a, b, x1)) for a, b in profilo]
        n = len(profilo)
        bm.faces.new(giu)
        bm.faces.new(su[::-1])
        for i in range(n):
            bm.faces.new((giu[i], su[i], su[(i + 1) % n], giu[(i + 1) % n]))
        return self._chiudi(bm, mat, smusso, segmenti)

    def stampa(self, da, a=None):
        """Dà un numero a ogni faccia dei pezzi da..a: le loro copie useranno la stessa zona del disegno. Restituisce il numero di partenza."""
        inizio = Banco.stampi
        for o in self.pezzi[da:a]:
            n = len(o.data.polygons)
            t = o.data.attributes.get("stampo") or o.data.attributes.new("stampo", "INT", "FACE")
            t.data.foreach_set("value", np.arange(Banco.stampi, Banco.stampi + n, dtype=np.int32))
            Banco.stampi += n
        return inizio

    def fascia(self, sezioni, mat, chiusa=True, tappi=(True, True), smusso=0.0, liscio=40, lungo=None):
        """Pelle tesa tra sezioni con lo stesso numero di punti. `lungo` = posizione di ogni sezione lungo il disegno (solo per i fili)."""
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("sua") if lungo is not None else None
        V = [[bm.verts.new(B(p)) for p in s] for s in sezioni]
        n = len(V[0])
        for s, (a, b) in enumerate(zip(V, V[1:])):
            for i in range(n if chiusa else n - 1):
                j = (i + 1) % n
                q = [a[i], a[j], b[j], b[i]]
                try:
                    f = bm.faces.new(q)
                except ValueError:
                    continue
                if uv:
                    for l, (u, v) in zip(f.loops, ((i, s), (i + 1, s), (i + 1, s + 1), (i, s + 1))):
                        l[uv].uv = (u / n, lungo[v])
        if tappi[0]:
            bm.faces.new(V[0])
        if tappi[1]:
            bm.faces.new(V[-1][::-1])
        return self._chiudi(bm, mat, smusso, liscio=liscio)

    def tornito(self, a, b, profilo, mat, lati=24, liscio=40, smusso=0.0):
        """Solido di rivoluzione da a verso b: profilo = [(metri lungo l'asse, raggio), ...]."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        d = (b - a) / np.linalg.norm(b - a)
        x = np.cross(d, (0, 1, 0) if abs(d[1]) < 0.9 else (1, 0, 0))
        x /= np.linalg.norm(x)
        y = np.cross(d, x)
        ang = np.arange(lati) * 2 * np.pi / lati
        giro = np.cos(ang)[:, None] * x + np.sin(ang)[:, None] * y
        return self.fascia([a + d * t + giro * max(r, 1e-4) for t, r in profilo], mat, tappi=(profilo[0][1] > 1e-3, profilo[-1][1] > 1e-3), liscio=liscio, smusso=smusso)

    def cilindro(self, a, b, r, mat, lati=16, smusso=0.004):
        L = float(np.linalg.norm(np.subtract(b, a)))
        s = min(smusso, r * 0.4, L * 0.3)
        return self.tornito(a, b, [(0, r - s), (s, r), (L - s, r), (L, r - s)], mat, lati, liscio=50)

    def tubo(self, punti, r, mat, lati=8, chiuso=False):
        """Tubo lungo una linea; `r` può essere un raggio per ogni punto."""
        P = np.asarray(punti, float)
        r = np.broadcast_to(np.asarray(r, float), len(P))
        n = len(P)
        T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if chiuso else np.gradient(P, axis=0)
        T /= np.maximum(np.linalg.norm(T, axis=1), 1e-9)[:, None]
        x = np.cross(T[0], (0, 1, 0) if abs(T[0][1]) < 0.9 else (1, 0, 0))
        x /= np.linalg.norm(x)
        ang = np.arange(lati) * 2 * np.pi / lati
        sez = []
        for i in range(n):
            x = x - T[i] * (x @ T[i])
            x /= np.linalg.norm(x)
            y = np.cross(T[i], x)
            sez.append(P[i] + r[i] * (np.cos(ang)[:, None] * x + np.sin(ang)[:, None] * y))
        if chiuso:
            sez.append(sez[0])
            P = np.vstack([P, P[:1]])
        lungo = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        return self.fascia(sez, mat, tappi=(not chiuso, not chiuso), liscio=70, lungo=lungo)

    def specchia(self, da):
        """Copia dall'altra parte (destra-sinistra) i pezzi aggiunti dopo il numero `da`."""
        for i in range(da, len(self.pezzi)):
            if "stampo" not in self.pezzi[i].data.attributes:
                self.stampa(i, i + 1)
        for o in list(self.pezzi[da:]):
            me = o.data.copy()
            me.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
            me.flip_normals()
            g = me.attributes.get("specchiata") or me.attributes.new("specchiata", "INT", "FACE")
            v = np.empty(len(me.polygons), np.int32)
            g.data.foreach_get("value", v)
            g.data.foreach_set("value", 1 - v)
            c = bpy.data.objects.new(o.name, me)
            bpy.context.scene.collection.objects.link(c)
            self.pezzi.append(c)

    def copia(self, pezzi, sposta=(0, 0, 0), gira=None, attorno=(0, 0, 0)):
        fatti = []
        for o in pezzi:
            me = o.data.copy()
            if gira is not None:
                c = B(attorno)
                me.transform(Matrix.Translation(c) @ gira.to_4x4() @ Matrix.Translation(-c))
            me.transform(Matrix.Translation(B(sposta)))
            c = bpy.data.objects.new(o.name, me)
            bpy.context.scene.collection.objects.link(c)
            self.pezzi.append(c)
            fatti.append(c)
        return fatti

    def porta(self, file, sposta=(0, 0, 0), gira=None, scala=1.0, scarta=()):
        """Porta dentro un modello scaricato, con il suo materiale. Resta appoggiato alla sua origine."""
        prima = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(file))
        nuovi = [o for o in bpy.data.objects if o not in prima]
        bpy.context.view_layer.update()
        fatti = []
        for o in nuovi:
            if o.type == "MESH" and not any(s in o.name for s in scarta):
                M = Matrix.Translation(B(sposta)) @ (gira.to_4x4() if gira else Matrix()) @ Matrix.Scale(scala, 4) @ o.matrix_world
                o.parent = None
                o.matrix_world = Matrix()
                o.data.transform(M)
                if o.data.uv_layers:
                    o.data.uv_layers[0].name = "sua"
                self.pezzi.append(o)
                fatti.append(o)
        for o in nuovi:
            if o not in fatti:
                bpy.data.objects.remove(o)
        return fatti

    def semplifica(self, oggetti, triangoli):
        """Riduce un gruppo di pezzi a circa tanti triangoli in tutto."""
        for o in oggetti:
            o.data.calc_loop_triangles()
        n = sum(len(o.data.loop_triangles) for o in oggetti)
        if n <= triangoli:
            return
        for o in oggetti:
            m = o.modifiers.new("d", "DECIMATE")
            m.ratio = triangoli / n
            me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            o.modifiers.clear()
            o.data = me
            for f in me.polygons:
                f.use_smooth = True

    def punti(self, da=0):
        return np.concatenate([np.array([o.matrix_world @ v.co for v in o.data.vertices]) for o in self.pezzi[da:]])[:, [0, 2, 1]] * [1, 1, -1]


# ---------------------------------------------------------------------------- materiali
# nome del materiale -> uscite da cuocere: colore, ruvidità, metallo, quanto prende la tinta del singolo oggetto
USCITE = {}


class Nodi:
    """Materiale costruito a blocchi. Ogni funzione restituisce un'uscita da collegare."""

    def __init__(self, nome):
        self.m = bpy.data.materials.new(nome)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.t.nodes.clear()
        self.geo = self.n("ShaderNodeNewGeometry")
        self.pos = self.geo.outputs["Position"]

    def n(self, tipo, **prop):
        x = self.t.nodes.new(tipo)
        for k, v in prop.items():
            setattr(x, k, v)
        return x

    def metti(self, ingresso, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.t.links.new(v, ingresso)
        elif isinstance(v, (tuple, list)) and len(v) == 3 and ingresso.type == "RGBA":
            ingresso.default_value = (*v, 1)
        else:
            ingresso.default_value = v

    def conto(self, op, a, b=0.0, c=0.0, stringi=False):
        x = self.n("ShaderNodeMath", operation=op, use_clamp=stringi)
        for i, v in enumerate((a, b, c)):
            self.metti(x.inputs[i], v)
        return x.outputs[0]

    def per(self, *v):
        r = v[0]
        for x in v[1:]:
            r = self.conto("MULTIPLY", r, x)
        return r

    def rampa(self, v, a, b, da=0.0, fino=1.0):
        x = self.n("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        self.metti(x.inputs[0], v)
        for i, q in zip((1, 2, 3, 4), (a, b, da, fino)):
            x.inputs[i].default_value = q
        return x.outputs[0]

    def mescola(self, quanto, a, b, modo="MIX"):
        x = self.n("ShaderNodeMix", data_type="RGBA", blend_type=modo)
        self.metti(x.inputs[0], quanto)
        self.metti(x.inputs[6], a)
        self.metti(x.inputs[7], b)
        return x.outputs[2]

    def rumore(self, scala, allunga=(1, 1, 1), dettagli=4, seme=0.0):
        """Rumore nello spazio; `allunga` in coordinate del gioco (macchie più lunghe con numeri più grandi). `scala` = metri di una macchia."""
        mp = self.n("ShaderNodeMapping")
        self.metti(mp.inputs[0], self.pos)
        mp.inputs["Scale"].default_value = (1 / allunga[0], 1 / allunga[2], 1 / allunga[1])
        mp.inputs["Location"].default_value = (seme, seme * 1.7, seme * 0.6)
        x = self.n("ShaderNodeTexNoise")
        self.metti(x.inputs["Vector"], mp.outputs[0])
        x.inputs["Scale"].default_value = 1 / scala
        x.inputs["Detail"].default_value = dettagli
        return x.outputs[0]

    def ombra(self, distanza=0.4, dentro=False):
        x = self.n("ShaderNodeAmbientOcclusion", inside=dentro, samples=8)
        x.inputs["Distance"].default_value = distanza
        return x.outputs["AO"]

    def spigolo(self, raggio=0.012):
        """1 sugli spigoli, 0 nelle superfici piane."""
        b = self.n("ShaderNodeBevel", samples=6)
        b.inputs["Radius"].default_value = raggio
        d = self.n("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        self.metti(d.inputs[0], b.outputs[0])
        self.metti(d.inputs[1], self.geo.outputs["Normal"])
        return self.rampa(d.outputs["Value"], 0.995, 0.88)

    def asse(self, k, normale=False):
        s = self.n("ShaderNodeSeparateXYZ")
        self.metti(s.inputs[0], self.geo.outputs["Normal"] if normale else self.pos)
        v = s.outputs[{"x": 0, "y": 2, "z": 1}[k]]
        return self.conto("MULTIPLY", v, -1.0) if k == "z" else v

    def immagine(self, file, dove=None, dati=False, scatola=None):
        im = bpy.data.images.load(str(file), check_existing=True)
        if dati:
            im.colorspace_settings.name = "Non-Color"
        x = self.n("ShaderNodeTexImage", image=im)
        if scatola is not None:
            x.projection, x.projection_blend = "BOX", 0.15
            mp = self.n("ShaderNodeMapping")
            self.metti(mp.inputs[0], self.pos)
            mp.inputs["Scale"].default_value = (1 / scatola,) * 3
            self.metti(x.inputs[0], mp.outputs[0])
        elif dove is not None:
            self.metti(x.inputs[0], dove)
        return x

    def decalco(self, colore, file, centro, largo, alto, faccia):
        """Scritta su una faccia piana: faccia = '+x', '-x', '+z', '-z'. L'immagine è bianca dove c'è vernice."""
        lato, segno = faccia[1], 1 if faccia[0] == "+" else -1
        a = self.asse("z" if lato == "x" else "x")
        k = "z" if lato == "x" else "x"
        verso = {("x", 1): -1, ("x", -1): 1, ("z", 1): 1, ("z", -1): -1}[(lato, segno)]
        u = self.conto("MULTIPLY_ADD", self.conto("SUBTRACT", a, float(centro[{"x": 0, "z": 2}[k]])), verso / largo, 0.5)
        v = self.conto("MULTIPLY_ADD", self.conto("SUBTRACT", self.asse("y"), float(centro[1])), 1 / alto, 0.5)
        c = self.n("ShaderNodeCombineXYZ")
        self.metti(c.inputs[0], u)
        self.metti(c.inputs[1], v)
        im = self.immagine(file, c.outputs[0], dati=True)
        im.extension = "CLIP"
        gira = self.rampa(self.conto("MULTIPLY", self.asse(lato, True), float(segno)), 0.5, 0.8)
        consumo = self.rampa(self.rumore(0.05, dettagli=6, seme=3), 0.36, 0.5, 0.25, 0.95)
        return self.mescola(self.per(im.outputs[0], gira, consumo), colore, (0.80, 0.80, 0.77))

    def fine(self, colore, ruvido, metallo=0.0, rilievo=None, forza=0.3, distanza=0.004, normale=None, tinta=0.0):
        """Chiude il materiale e tiene da parte le uscite per la cottura."""
        USCITE[self.m.name] = {"colore": colore, "ruvido": ruvido, "metallo": metallo, "tinta": tinta}
        p = self.n("ShaderNodeBsdfPrincipled")
        self.metti(p.inputs["Base Color"], colore)
        self.metti(p.inputs["Roughness"], ruvido)
        self.metti(p.inputs["Metallic"], metallo)
        if normale is not None:
            q = self.n("ShaderNodeNormalMap", uv_map="sua")
            self.metti(q.inputs["Color"], normale)
            self.metti(p.inputs["Normal"], q.outputs[0])
        elif rilievo is not None:
            b = self.n("ShaderNodeBump")
            b.inputs["Strength"].default_value, b.inputs["Distance"].default_value = forza, distanza
            self.metti(b.inputs["Height"], rilievo)
            self.metti(p.inputs["Normal"], b.outputs[0])
        u = self.n("ShaderNodeOutputMaterial")
        self.t.links.new(p.outputs[0], u.inputs[0])
        return self.m


def vernice(nome, colore, ruvido=0.62, usura=1.0, ruggine=0.0, polvere=0.5, fondo=(0.24, 0.22, 0.19), pannelli=None, colore2=None, scritte=(), tinta=False):
    """Vernice che ha vissuto: schiarita dal sole, spigoli consumati, colature, polvere in basso e negli angoli."""
    k = Nodi(nome)
    c = colore
    if colore2 is not None:  # seconda tinta: maschera(k) -> 0-1
        c = k.mescola(colore2[1](k), c, colore2[0])
    macchie = k.rumore(0.5, dettagli=6, seme=1)
    c = k.mescola(0.55, c, k.mescola(k.rampa(macchie, 0.3, 0.7), tuple(v * 0.80 for v in (1, 1, 1)), (1.12, 1.11, 1.09)), "MULTIPLY")
    alto = k.rampa(k.asse("y", True), 0.2, 1.0)
    c = k.mescola(k.per(alto, 0.22), c, (0.55, 0.55, 0.50))
    for file, centro, largo, alt, faccia in scritte:
        c = k.decalco(c, file, centro, largo, alt, faccia)
    cole = k.rampa(k.rumore(0.05, (1, 9, 1), 5, 7), 0.50, 0.72)
    c = k.mescola(k.per(cole, 0.30, k.rampa(k.conto("ABSOLUTE", k.asse("y", True)), 0.6, 0.2)), c, (0.10, 0.085, 0.07))
    chiazze = 0.0
    if ruggine:  # nasce da spigoli e angoli, poche macchie in mezzo alla lamiera
        vicino = k.conto("MAXIMUM", k.spigolo(0.03), k.rampa(k.ombra(0.10), 0.9, 0.5))
        soglia = k.conto("ADD", k.rumore(0.11, (1, 2.0, 1), 10, 21), k.conto("MULTIPLY", vicino, 0.11))
        chiazze = k.rampa(soglia, 0.74 - 0.10 * ruggine, 0.79 - 0.10 * ruggine)
        c = k.mescola(chiazze, c, k.mescola(k.rumore(0.02, seme=5), (0.13, 0.045, 0.02), (0.30, 0.12, 0.045)))
    graffio = k.rampa(k.rumore(0.045, dettagli=8, seme=11), 0.42, 0.62)
    sp = k.per(k.spigolo(), graffio, usura)
    c = k.mescola(sp, c, fondo)
    ao = k.ombra(0.25)
    sporco = k.conto("MAXIMUM", k.rampa(ao, 0.75, 0.25, 0, 0.7), k.per(k.rampa(k.asse("y"), 0.95, 0.12), k.rampa(k.rumore(0.22, dettagli=7, seme=31), 0.35, 0.65), polvere))
    c = k.mescola(sporco, c, k.mescola(polvere, (0.055, 0.048, 0.04), (0.25, 0.20, 0.135)))
    r = k.conto("ADD", ruvido, k.conto("MULTIPLY_ADD", k.rumore(0.08, dettagli=6, seme=2), 0.22, -0.11))
    r = k.conto("ADD", r, k.conto("MULTIPLY", sporco, 0.25), stringi=True)
    ril = k.conto("MULTIPLY", k.rumore(0.012, dettagli=3), 0.25)
    if pannelli is not None:
        linee = pannelli(k)
        c = k.mescola(k.per(linee, 0.55), c, (0.05, 0.05, 0.05))
        ril = k.conto("SUBTRACT", ril, linee)
    pulito = k.per(k.conto("SUBTRACT", 1.0, chiazze), k.conto("SUBTRACT", 1.0, sporco), k.conto("SUBTRACT", 1.0, sp)) if tinta else 0.0
    return k.fine(c, r, 0.0, ril, 0.35, 0.003, tinta=pulito)


def filo(nome, colore, ruvido, metallo=0.0):
    """Corde e funi delle reti: tutte usano la stessa strisciolina di disegno, quindi niente che dipenda dal posto."""
    k = Nodi(nome)
    u = k.n("ShaderNodeSeparateXYZ")
    k.metti(u.inputs[0], k.n("ShaderNodeUVMap", uv_map="sua").outputs[0])
    trefoli = k.conto("MULTIPLY_ADD", k.conto("SINE", k.conto("ADD", k.per(u.outputs[0], 18.85), k.per(u.outputs[1], 210.0))), 0.5, 0.5)
    c = k.mescola(k.rampa(trefoli, 0.1, 0.8), tuple(v * 0.35 for v in colore), colore)
    return k.fine(c, ruvido, metallo, trefoli, 0.5, 0.003)


def semplice(nome, colore, ruvido, metallo=0.0, polvere=0.4, grana=0.02, forza=0.25, usura=0.0):
    k = Nodi(nome)
    c = k.mescola(0.5, colore, k.mescola(k.rumore(0.15, dettagli=6), (0.7, 0.7, 0.7), (1.25, 1.25, 1.25)), "MULTIPLY")
    if usura:
        c = k.mescola(k.per(k.spigolo(0.008), k.rampa(k.rumore(0.03, dettagli=8), 0.4, 0.6), usura), c, (0.42, 0.42, 0.42))
    sporco = k.conto("MAXIMUM", k.rampa(k.ombra(0.2), 0.7, 0.2, 0, 0.6), k.per(k.rampa(k.asse("y"), 1.0, 0.1), k.rampa(k.rumore(0.12, dettagli=7, seme=31), 0.4, 0.62), polvere))
    c = k.mescola(sporco, c, k.mescola(polvere, (0.04, 0.035, 0.03), (0.24, 0.19, 0.13)))
    return k.fine(c, k.conto("ADD", ruvido, k.conto("MULTIPLY", sporco, 0.3), stringi=True), metallo, k.rumore(grana, dettagli=5), forza, 0.003)


def fotografico(nome, cartella, misura, tinta=(1, 1, 1), forza=0.8, chiaro=None, scuro=0.75, asse=None):
    """Materiale da fotografie (Poly Haven, CC0), steso a scatola. Con `asse` ogni asse di legno ha un tono diverso."""
    k = Nodi(nome)
    im = [k.immagine(cartella / f"{f}.jpg", None, f != "Diffuse", misura) for f in ("Diffuse", "Rough")]
    c = im[0].outputs[0]
    if chiaro is not None:  # legno più giovane: si tengono le venature e si cambia il colore di fondo
        g = k.n("ShaderNodeRGBToBW")
        k.metti(g.inputs[0], c)
        c = k.mescola(k.rampa(g.outputs[0], 0.03, 0.36), chiaro[0], chiaro[1])
    if asse is not None:
        c = k.mescola(1.0, c, k.mescola(k.rampa(k.rumore(asse, (1, 30, 1), 0, 3), 0.3, 0.7), (0.66, 0.62, 0.58), (1.18, 1.16, 1.12)), "MULTIPLY")
    c = k.mescola(1.0, c, tinta, "MULTIPLY")
    c = k.mescola(k.rampa(k.ombra(0.12), 0.8, 0.2, 0, scuro), c, (0.03, 0.024, 0.018))
    grigio = k.n("ShaderNodeRGBToBW")
    k.metti(grigio.inputs[0], im[0].outputs[0])
    return k.fine(c, im[1].outputs[0], 0.0, grigio.outputs[0], forza, 0.006)
