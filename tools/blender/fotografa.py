"""Fotografa un modello: 6 viste ortogonali e 2 prospettiche.
Uso: python tools/blender/fotografa.py modelli/seahawk.glb docs/foto seahawk
Le direzioni sono quelle del file originale: +X, -X, +Y, -Y, +Z (alto), -Z (basso)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import comune as c

ingresso, cartella, nome = sys.argv[1:4]
Path(cartella).mkdir(parents=True, exist_ok=True)
c.scena_vuota()
mesh = c.importa_glb(ingresso)
lo, hi = c.limiti(mesh)
centro, lato = (lo + hi) / 2, float((hi - lo).max())
c.imposta_render(960, 640)
c.luci()

VISTE = {
    "ypos": ((0, 1, 0), (0, 0, 1)),
    "yneg": ((0, -1, 0), (0, 0, 1)),
    "xpos": ((1, 0, 0), (0, 0, 1)),
    "xneg": ((-1, 0, 0), (0, 0, 1)),
    "alto": ((0, 0, 1), (0, 1, 0)),
    "basso": ((0, 0, -1), (0, 1, 0)),
}
for etichetta, (d, su) in VISTE.items():
    d = np.array(d, float)
    larg = {"y": hi[0] - lo[0], "x": hi[1] - lo[1], "a": hi[0] - lo[0], "b": hi[0] - lo[0]}[etichetta[0]]
    alt = (hi[1] - lo[1]) if etichetta in ("alto", "basso") else (hi[2] - lo[2])
    scala = max(larg, alt * 1.5) * 1.05
    c.camera(centro + d * lato * 2, centro, orto=float(scala), su=su)
    c.scatta(f"{cartella}/{nome}_{etichetta}.jpg")
for etichetta, d in {"tre_quarti_1": (0.8, -1.0, 0.35), "tre_quarti_2": (-0.8, 1.0, 0.45)}.items():
    d = np.array(d) / np.linalg.norm(d)
    c.camera(centro + d * lato * 1.5, centro, lente=48)
    c.scatta(f"{cartella}/{nome}_{etichetta}.jpg")
print("limiti", lo, hi)
