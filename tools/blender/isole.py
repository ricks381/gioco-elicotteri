"""Isole di geometria di un modello: gruppi di triangoli collegati tra loro.
Le coordinate restituite sono quelle del gioco (Y alto, X destra, muso verso -Z), non ancora scalate."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import comune as c


def carica(percorso, tolleranza=1e-4):
    """Restituisce punti saldati per posizione, triangoli, materiale e isola di ogni triangolo."""
    c.scena_vuota()
    P, T, M, base = [], [], [], 0
    nomi = []
    for o in c.importa_glb(percorso):
        v = c.vertici(o)
        me = o.data
        me.calc_loop_triangles()
        t = np.empty(len(me.loop_triangles) * 3, dtype=np.int32)
        me.loop_triangles.foreach_get("vertices", t)
        mat = o.material_slots[0].material.name if o.material_slots else "?"
        if mat not in nomi:
            nomi.append(mat)
        P.append(v)
        T.append(t.reshape(-1, 3) + base)
        M.append(np.full(len(t) // 3, nomi.index(mat)))
        base += len(v)
    P, T, M = np.concatenate(P), np.concatenate(T), np.concatenate(M)
    P = np.stack([-P[:, 0], P[:, 2], P[:, 1]], 1)  # Blender -> gioco
    dim = (P.max(0) - P.min(0)).max()
    _, unici, inv = np.unique(np.round(P / (dim * tolleranza)).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    P, T = P[unici], inv.reshape(-1)[T]
    a = np.concatenate([T[:, 0], T[:, 1]])
    b = np.concatenate([T[:, 1], T[:, 2]])
    n, comp = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(len(P), len(P))), directed=False)
    return P, T, M, comp[T[:, 0]], nomi


def tabella(P, T, M, isola):
    righe = []
    for i in np.unique(isola):
        t = T[isola == i]
        p = P[np.unique(t)]
        righe.append(dict(id=int(i), tri=len(t), mat=sorted(set(M[isola == i].tolist())), lo=p.min(0), hi=p.max(0)))
    return sorted(righe, key=lambda r: -r["tri"])


if __name__ == "__main__":
    dati = carica(sys.argv[1])
    minimo = int(sys.argv[2]) if len(sys.argv) > 2 else 30
    righe = tabella(*dati[:4])
    print("materiali", dati[4], "isole", len(righe), "triangoli", len(dati[1]))
    for r in righe:
        if r["tri"] >= minimo:
            print(r["id"], r["tri"], r["mat"], np.round(r["lo"], 1).tolist(), np.round(r["hi"], 1).tolist())
