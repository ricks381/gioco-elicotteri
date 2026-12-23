"""Funzioni condivise dagli script Blender (bpy come modulo Python, senza schermo)."""
import math
import bpy
import numpy as np
from mathutils import Vector


def scena_vuota():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def importa_glb(percorso):
    """Importa un GLB e restituisce le mesh con le trasformazioni applicate (Z in alto)."""
    prima = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(percorso))
    nuovi = [o for o in bpy.data.objects if o not in prima]
    mesh = [o for o in nuovi if o.type == "MESH"]
    bpy.context.view_layer.update()
    for o in mesh:
        m = o.matrix_world.copy()
        o.parent = None
        o.data.transform(m)
        o.matrix_world.identity()
    for o in nuovi:
        if o.type != "MESH":
            bpy.data.objects.remove(o)
    bpy.context.view_layer.update()
    return mesh


def vertici(oggetto):
    v = np.empty(len(oggetto.data.vertices) * 3, dtype=np.float32)
    oggetto.data.vertices.foreach_get("co", v)
    return v.reshape(-1, 3)


def limiti(oggetti):
    v = np.concatenate([vertici(o) for o in oggetti if len(o.data.vertices)])
    return v.min(0), v.max(0)


def imposta_render(larghezza, altezza, campioni=24):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = campioni
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 4
    s.render.resolution_x = larghezza
    s.render.resolution_y = altezza
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = "JPEG"
    s.render.image_settings.quality = 88
    s.view_settings.view_transform = "Standard"


def luci(forza_sole=3.0, forza_cielo=0.9):
    mondo = bpy.data.worlds.new("cielo")
    bpy.context.scene.world = mondo
    mondo.use_nodes = True
    sfondo = mondo.node_tree.nodes.get("Background")
    if sfondo is None:
        sfondo = mondo.node_tree.nodes.new("ShaderNodeBackground")
        uscita = mondo.node_tree.nodes.new("ShaderNodeOutputWorld")
        mondo.node_tree.links.new(sfondo.outputs[0], uscita.inputs[0])
    sfondo.inputs[0].default_value = (0.62, 0.70, 0.80, 1)
    sfondo.inputs[1].default_value = forza_cielo
    dati = bpy.data.lights.new("sole", "SUN")
    dati.energy = forza_sole
    dati.angle = math.radians(2)
    sole = bpy.data.objects.new("sole", dati)
    sole.rotation_euler = (math.radians(40), math.radians(15), math.radians(35))
    bpy.context.scene.collection.objects.link(sole)
    return sole


def camera(posizione, bersaglio, orto=None, lente=50, su=(0, 0, 1)):
    dati = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", dati)
    bpy.context.scene.collection.objects.link(cam)
    pos, ber = Vector(posizione), Vector(bersaglio)
    avanti = (ber - pos).normalized()
    alto = Vector(su)
    destra = avanti.cross(alto).normalized()
    alto = destra.cross(avanti)
    m = cam.matrix_world.copy()
    m.col[0][:3], m.col[1][:3], m.col[2][:3] = destra, alto, -avanti
    m.col[3][:3] = pos
    cam.matrix_world = m
    if orto:
        dati.type = "ORTHO"
        dati.ortho_scale = orto
    dati.lens = lente
    dist = (ber - pos).length
    dati.clip_start = dist / 1000
    dati.clip_end = dist * 10
    bpy.context.scene.camera = cam
    return cam


def scatta(percorso):
    bpy.context.scene.render.filepath = str(percorso)
    bpy.ops.render.render(write_still=True)
