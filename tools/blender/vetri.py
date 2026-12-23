"""Vetri ricavati dai buchi della fusoliera: si guarda ogni finestra di fronte, si segue il bordo e si tende una superficie morbida."""
import numpy as np
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import binary_dilation, binary_fill_holes, distance_transform_edt, label
from scipy.spatial import Delaunay
from skimage.measure import approximate_polygon, find_contours, points_in_poly


def _assi(direzione):
    n = np.asarray(direzione, float)
    n /= np.linalg.norm(n)
    su = np.array([0, 0, -1.0]) if abs(n[1]) > 0.9 else np.array([0, 1.0, 0])
    x = np.cross(su, n)
    x /= np.linalg.norm(x)
    return np.stack([x, np.cross(n, x), n])


def _profondita(Q, T, lato, passo, minima, massima):
    """Mappa della superficie più esterna vista lungo la direzione (come una lastra ai raggi X)."""
    m = int(2 * lato / passo)
    Z = np.full((m, m), -np.inf)
    t = Q[T]
    ok = (t[..., 0].min(1) < lato) & (t[..., 0].max(1) > -lato) & (t[..., 1].min(1) < lato) & (t[..., 1].max(1) > -lato) & (t[..., 2].max(1) > minima)
    for a, b, c in t[ok]:
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-10:
            continue
        xy = np.stack([a, b, c])[:, :2]
        lo = np.clip(np.floor((xy.min(0) + lato) / passo).astype(int) - 1, 0, m)
        hi = np.clip(np.ceil((xy.max(0) + lato) / passo).astype(int) + 1, 0, m)
        i, j = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
        px, py = (i + 0.5) * passo - lato - a[0], (j + 0.5) * passo - lato - a[1]
        v = (px * (c[1] - a[1]) - (c[0] - a[0]) * py) / det
        w = ((b[0] - a[0]) * py - px * (b[1] - a[1])) / det
        s = (v >= -1e-6) & (w >= -1e-6) & (v + w <= 1 + 1e-6)
        z = a[2] + v * (b[2] - a[2]) + w * (c[2] - a[2])
        s &= (z > minima) & (z < massima)
        np.maximum.at(Z, (j[s], i[s]), z[s])
    return Z


def vetro(P, T, centro, direzione, lato=0.75, fondo=0.12, rientro=0.012, passo=0.0025, maglia=0.055, davanti=np.inf):
    """Restituisce punti, triangoli, normali e UV in metri del vetro che chiude il buco attorno a `centro`.
    Ciò che sporge più di `davanti` metri dal centro (una staffa davanti al finestrino) non fa parte del bordo."""
    A = _assi(direzione)
    centro = np.asarray(centro, float)
    Q = (P - centro) @ A.T
    Z = _profondita(Q, T, lato, passo, -fondo, davanti)
    m = Z.shape[0]
    pieno = np.isfinite(Z)
    # fessure più strette di 5 mm non contano come aperture
    zone, _ = label(~binary_dilation(pieno, iterations=1))
    buco = zone == zone[m // 2, m // 2]
    if not zone[m // 2, m // 2]:
        raise ValueError(f"il centro {centro} non è in un'apertura")
    if buco[0].any() or buco[-1].any() or buco[:, 0].any() or buco[:, -1].any():
        raise ValueError(f"l'apertura attorno a {centro} non è chiusa")
    # il tergicristallo davanti al vetro non è cornice: si chiudono le tacche più strette di 5 cm e gli spazi fra i bracci
    r = 0.025 / passo
    buco = binary_fill_holes(distance_transform_edt(distance_transform_edt(~buco) <= r) > r)
    buco = binary_dilation(buco, iterations=int(round(0.011 / passo)))
    giro = max(find_contours(buco.astype(float), 0.5), key=len)
    # profondità della lamiera subito fuori dal bordo
    fuori = np.where(pieno & ~binary_dilation(buco, iterations=2), Z, -np.inf)
    _, (rj, ri) = distance_transform_edt(~np.isfinite(fuori), return_indices=True)
    tratto = np.linalg.norm(np.diff(giro, axis=0), axis=1)
    s = np.r_[0, np.cumsum(tratto)]
    n = max(24, int(s[-1] * passo / 0.036))
    u = np.linspace(0, s[-1], n, endpoint=False)
    # il contorno a gradini dei pixel si liscia con una media mobile
    fitto = np.stack([np.interp(np.linspace(0, s[-1], 2000, endpoint=False), s, giro[:, k]) for k in (0, 1)], 1)
    w = max(1, int(0.012 / (s[-1] * passo / 2000)))
    nucleo = np.ones(2 * w + 1) / (2 * w + 1)
    fitto = np.stack([np.convolve(np.r_[fitto[-w:, k], fitto[:, k], fitto[:w, k]], nucleo, "valid") for k in (0, 1)], 1)
    bordo = fitto[(u / s[-1] * 2000).astype(int)]
    jj, ii = np.clip(np.round(bordo).astype(int).T, 0, m - 1)
    zb = Z[rj[jj, ii], ri[jj, ii]] - rientro
    # via gli spuntoni (tergicristalli e maniglie davanti al bordo)
    med = np.array([np.median(np.take(zb, range(i - 4, i + 5), mode="wrap")) for i in range(n)])
    zb = np.minimum(zb, med + 0.004)
    B = np.stack([(bordo[:, 1] + 0.5) * passo - lato, (bordo[:, 0] + 0.5) * passo - lato], 1)
    f = RBFInterpolator(B, zb, kernel="thin_plate_spline", smoothing=2e-4)
    lo, hi = B.min(0), B.max(0)
    g = np.stack(np.meshgrid(np.arange(lo[0], hi[0], maglia), np.arange(lo[1], hi[1], maglia * 0.866), indexing="ij"), -1)
    g[:, 1::2, 0] += maglia / 2
    g = g.reshape(-1, 2)
    d = np.min(np.linalg.norm(g[:, None] - B[None], axis=2), axis=1)
    g = g[points_in_poly(g, B) & (d > maglia * 0.45)]
    XY = np.concatenate([B, g])
    tri = Delaunay(XY).simplices
    tri = tri[points_in_poly(XY[tri].mean(1), B)]
    a, b, c = (XY[tri[:, k]] for k in range(3))
    gira = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]) < 0
    tri[gira] = tri[gira][:, ::-1]
    z = f(XY)
    # il vetro segue la cornice punto per punto, ma riflette come una lastra curva liscia: senza, i riflessi ondeggiano
    base = lambda q: np.stack([np.ones(len(q)), q[:, 0], q[:, 1], q[:, 0] ** 2, q[:, 0] * q[:, 1], q[:, 1] ** 2], 1)
    k = np.linalg.lstsq(base(B), zb, rcond=None)[0]
    gx = k[1] + 2 * k[3] * XY[:, 0] + k[4] * XY[:, 1]
    gy = k[2] + k[4] * XY[:, 0] + 2 * k[5] * XY[:, 1]
    N = np.stack([-gx, -gy, np.ones(len(XY))], 1)
    N /= np.linalg.norm(N, axis=1)[:, None]
    return np.column_stack([XY, z]) @ A + centro, tri, N @ A, XY

