"""Lettura e scrittura di file GLB non compressi con numpy, senza passare da Blender: niente cambi di assi e niente sorprese."""
import json
import struct

import numpy as np

_TIPI = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
_QUANTI = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def leggi(file):
    """Restituisce (json, lista dei mesh). Ogni mesh è un elenco di pezzi {materiale, P, N, U} con un vertice per angolo."""
    b = open(file, "rb").read()
    n = struct.unpack_from("<I", b, 12)[0]
    j = json.loads(b[20:20 + n])
    dati = b[20 + n + 8:]

    def acc(i):
        a = j["accessors"][i]
        v = j["bufferViews"][a["bufferView"]]
        t, k = _TIPI[a["componentType"]], _QUANTI[a["type"]]
        inizio = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        passo = v.get("byteStride", 0) or np.dtype(t).itemsize * k
        grezzi = np.frombuffer(dati, np.uint8, passo * (a["count"] - 1) + np.dtype(t).itemsize * k, inizio)
        x = np.lib.stride_tricks.as_strided(grezzi, (a["count"], np.dtype(t).itemsize * k), (passo, 1))
        x = np.ascontiguousarray(x).view(t).reshape(a["count"], k)
        if a.get("normalized"):
            x = x.astype(np.float32) / np.iinfo(t).max
        return x

    meshes = []
    for m in j["meshes"]:
        pezzi = []
        for p in m["primitives"]:
            at = p["attributes"]
            i = acc(p["indices"]).ravel().astype(np.int64)
            pezzi.append({"materiale": p.get("material", 0), "P": acc(at["POSITION"])[i].astype(np.float64), "N": acc(at["NORMAL"])[i].astype(np.float64), "U": acc(at["TEXCOORD_0"])[i].astype(np.float64)})
        meshes.append(pezzi)
    immagini = []
    for im in j.get("images", []):
        v = j["bufferViews"][im["bufferView"]]
        immagini.append(dati[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]])
    return j, meshes, immagini


def scrivi(file, nodi, materiali):
    """nodi: elenco di dizionari {nome, padre, t, r, extra, pezzi}; ogni pezzo {materiale, P, N, U, V?, W?} con un vertice per angolo."""
    corpo = bytearray()
    j = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "accessors": [], "bufferViews": [], "materials": [{"name": m} for m in materiali]}
    indice = {n["nome"]: i for i, n in enumerate(nodi)}

    def acc(x, tipo, limiti=False):
        x = np.ascontiguousarray(x)
        while len(corpo) % 4:
            corpo.append(0)
        j["bufferViews"].append({"buffer": 0, "byteOffset": len(corpo), "byteLength": x.nbytes})
        corpo.extend(x.tobytes())
        a = {"bufferView": len(j["bufferViews"]) - 1, "componentType": {np.dtype(np.float32): 5126, np.dtype(np.uint32): 5125}[x.dtype], "count": len(x), "type": tipo}
        if limiti:
            a["min"], a["max"] = x.min(0).tolist(), x.max(0).tolist()
        j["accessors"].append(a)
        return len(j["accessors"]) - 1

    for n in nodi:
        g = {"name": n["nome"]}
        if n.get("t") is not None:
            g["translation"] = [float(v) for v in n["t"]]
        if n.get("r") is not None:
            g["rotation"] = [float(v) for v in n["r"]]
        if n.get("extra"):
            g["extras"] = n["extra"]
        prim = []
        for p in n.get("pezzi", []):
            if not len(p["P"]):
                continue
            nomi = [("POSITION", "P", "VEC3"), ("NORMAL", "N", "VEC3"), ("TEXCOORD_0", "U", "VEC2"), ("TEXCOORD_1", "V", "VEC2"), ("_PESI", "W", "VEC4")]
            tutto = np.concatenate([np.asarray(p[k], np.float32) for _, k, _ in nomi if k in p], 1)
            tutto = np.round(tutto, 6) + 0.0
            unici, inv = np.unique(tutto, axis=0, return_inverse=True)
            c, at = 0, {}
            for g_nome, k, tipo in nomi:
                if k in p:
                    q = _QUANTI[tipo]
                    at[g_nome] = acc(unici[:, c:c + q].astype(np.float32), tipo, g_nome == "POSITION")
                    c += q
            t = inv.reshape(-1, 3)
            t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
            prim.append({"attributes": at, "indices": acc(t.reshape(-1, 1).astype(np.uint32), "SCALAR"), "material": p["materiale"]})
        if prim:
            j["meshes"].append({"name": n["nome"], "primitives": prim})
            g["mesh"] = len(j["meshes"]) - 1
        j["nodes"].append(g)
    for i, n in enumerate(nodi):
        if n.get("padre"):
            j["nodes"][indice[n["padre"]]].setdefault("children", []).append(i)
        else:
            j["scenes"][0]["nodes"].append(i)
    while len(corpo) % 4:
        corpo.append(0)
    j["buffers"] = [{"byteLength": len(corpo)}]
    t = json.dumps(j, separators=(",", ":")).encode()
    t += b" " * (-len(t) % 4)
    with open(file, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(t) + 8 + len(corpo)))
        f.write(struct.pack("<II", len(t), 0x4E4F534A) + t)
        f.write(struct.pack("<II", len(corpo), 0x004E4942) + bytes(corpo))
