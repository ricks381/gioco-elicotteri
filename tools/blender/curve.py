"""Arrotonda un modello squadrato senza rifarlo: ogni triangolo segue la curva suggerita dalle sue normali.
Gli spigoli vivi restano vivi (ma i bordi tondi diventano tondi davvero) e le coordinate della texture non si muovono."""
import numpy as np


def _unita(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def _spigoli(P, N):
    """Per ogni lato di triangolo: vertici saldati, indice dello spigolo unico, se è liscio."""
    _, primo, v = np.unique(np.round(P.reshape(-1, 3) / 2e-4).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    v = v.reshape(-1, 3)
    X = P.reshape(-1, 3)[primo]
    a, b = v, np.roll(v, -1, 1)
    na, nb = N, np.roll(N, -1, 1)
    gira = a > b
    lo, hi = np.where(gira, b, a), np.where(gira, a, b)
    nlo, nhi = np.where(gira[..., None], nb, na), np.where(gira[..., None], na, nb)
    chiave = lo.astype(np.int64) * len(X) + hi
    un, inv, quanti = np.unique(chiave.ravel(), return_inverse=True, return_counts=True)
    ordine = np.argsort(inv, kind="stable")
    inizio = np.r_[0, np.cumsum(quanti)[:-1]]
    nl, nh = nlo.reshape(-1, 3)[ordine], nhi.reshape(-1, 3)[ordine]
    due = quanti == 2
    i, k = inizio, np.minimum(inizio + 1, len(ordine) - 1)
    liscio = due & (np.einsum("ij,ij->i", nl[i], nl[k]) > 0.985) & (np.einsum("ij,ij->i", nh[i], nh[k]) > 0.985)
    return X, v, inv.reshape(-1, 3), un // len(X), un % len(X), nl[i], nh[i], liscio


def _meta(P, N, massimo, angolo):
    """Punto di mezzo curvo di ogni spigolo unico, e di quanto si stacca dalla corda."""
    X, v, lato, lo, hi, nl, nh, liscio = _spigoli(P, N)
    A, B = X[lo], X[hi]
    corda = B - A
    lungo = np.linalg.norm(corda, axis=1)
    # lati lisci: la curva parte tangente alla superficie
    c1 = (2 * A + B - np.einsum("ij,ij->i", corda, nl)[:, None] * nl) / 3
    c2 = (2 * B + A + np.einsum("ij,ij->i", corda, nh)[:, None] * nh) / 3
    m = (A + 3 * c1 + 3 * c2 + B) / 8
    # spigoli vivi e bordi: la curva segue gli spigoli vicini, se proseguono quasi dritti
    vivi = np.flatnonzero(~liscio)
    capi = np.concatenate([lo[vivi], hi[vivi]])
    altri = np.concatenate([hi[vivi], lo[vivi]])
    o = np.argsort(capi, kind="stable")
    capi, altri = capi[o], altri[o]
    quanti = np.bincount(capi, minlength=len(X))
    da = np.r_[0, np.cumsum(quanti)[:-1]]
    T = np.zeros_like(X)
    due = np.flatnonzero(quanti == 2)
    d0, d1 = X[altri[da[due]]] - X[due], X[altri[da[due] + 1]] - X[due]
    u0, u1 = _unita(d0), _unita(d1)
    ok = np.einsum("ij,ij->i", u0, u1) < -np.cos(np.radians(angolo))
    # tangente pesata: i tratti corti contano di più
    l0, l1 = np.linalg.norm(d0, axis=1)[:, None], np.linalg.norm(d1, axis=1)[:, None]
    t = _unita(u1 * l0 - u0 * l1)
    T[due[ok]] = t[ok]
    u = _unita(corda)
    ta, tb = T[lo], T[hi]
    ta = np.where((np.linalg.norm(ta, axis=1) < 0.5)[:, None], u, ta * np.sign(np.einsum("ij,ij->i", ta, u))[:, None])
    tb = np.where((np.linalg.norm(tb, axis=1) < 0.5)[:, None], u, tb * np.sign(np.einsum("ij,ij->i", tb, u))[:, None])
    mv = (A + B) / 2 + (ta - tb) * lungo[:, None] / 8
    m = np.where(liscio[:, None], m, mv)
    s = m - (A + B) / 2
    l = np.linalg.norm(s, axis=1)
    tetto = np.minimum(massimo, 0.13 * lungo)
    s *= np.minimum(1, tetto / np.maximum(l, 1e-9))[:, None]
    return (A + B) / 2 + s, np.minimum(l, tetto), lungo, lato


def arrotonda(g, tolleranza=0.003, massimo=0.05, giri=3, angolo=38, corto=0.03):
    """g = {P, N, U} con un vertice per angolo. Divide solo dove la curva si stacca più di `tolleranza` metri."""
    P, N, U = (np.asarray(g[k], float).reshape(-1, 3, w) for k, w in (("P", 3), ("N", 3), ("U", 2)))
    N = _unita(N)
    for _ in range(giri):
        meta, stacco, lungo, lato = _meta(P, N, massimo, angolo)
        taglia = ((stacco > tolleranza) & (lungo > corto))[lato]
        if not taglia.any():
            break
        M = meta[lato]
        a, b = P, np.roll(P, -1, 1)
        na, nb = N, np.roll(N, -1, 1)
        d = b - a
        v = 2 * np.einsum("ijk,ijk->ij", d, na + nb) / np.maximum(np.einsum("ijk,ijk->ij", d, d), 1e-12)
        MN = _unita(na + nb - v[..., None] * d)
        MU = (U + np.roll(U, -1, 1)) / 2
        nuovi = []
        n = taglia.sum(1)
        nuovi.append((P[n == 0], N[n == 0], U[n == 0]))
        # porta il lato tagliato (o quello intero) in prima posizione, poi divide in 2, 3 o 4
        for quanti in (1, 2, 3):
            q = np.flatnonzero(n == quanti)
            if not len(q):
                continue
            gira = np.argmax(taglia[q] if quanti != 2 else ~taglia[q], axis=1)
            idx = (gira[:, None] + np.arange(3)) % 3
            r = q[:, None]
            V = [(x[r, idx], y[r, idx]) for x, y in ((P, M), (N, MN), (U, MU))]

            def tri(*nomi):
                # nomi: 0-2 vertici, 3-5 punti di mezzo dei lati 0-2
                nuovi.append(tuple(np.stack([(x if k < 3 else y)[:, k % 3] for k in nomi], 1) for x, y in V))

            if quanti == 1:
                tri(0, 3, 2), tri(3, 1, 2)
            elif quanti == 2:  # intero il lato 0-1
                tri(4, 2, 5)
                # il quadrilatero 0-1-4-5 si divide sulla diagonale più corta: qui basta sempre la stessa
                tri(0, 1, 4), tri(0, 4, 5)
            else:
                tri(0, 3, 5), tri(3, 1, 4), tri(5, 4, 2), tri(3, 4, 5)
        P, N, U = (np.concatenate([x[k] for x in nuovi]) for k in range(3))
    return {"P": P.reshape(-1, 3), "N": N.reshape(-1, 3), "U": U.reshape(-1, 2)}


def buca(g, centro, raggio, assi=(2, 1), lati=28, vicino=None):
    """Toglie da una lamiera un cerchio visto lungo l'asse mancante in `assi`. `vicino` = quali triangoli toccare (per triangolo)."""
    P, N, U = (np.asarray(g[k], float).reshape(-1, 3, w) for k, w in (("P", 3), ("N", 3), ("U", 2)))
    c = np.asarray(centro, float)
    ang = np.arange(lati) * 2 * np.pi / lati
    poli = c + raggio * np.stack([np.cos(ang), np.sin(ang)], 1)
    q = P[..., assi]
    tocco = (q.min(1) < c + raggio).all(1) & (q.max(1) > c - raggio).all(1)
    if vicino is not None:
        tocco &= vicino
    fuori = []
    for k in np.flatnonzero(tocco):
        dentro = [np.concatenate([P[k, i], N[k, i], U[k, i]]) for i in range(3)]
        for e in range(lati):
            a, b = poli[e], poli[(e + 1) % lati]
            lato = lambda x: (b[0] - a[0]) * (x[assi[1]] - a[1]) - (b[1] - a[1]) * (x[assi[0]] - a[0])
            ins, out = [], []
            m = len(dentro)
            for i in range(m):
                x, y = dentro[i], dentro[(i + 1) % m]
                dx, dy = lato(x), lato(y)
                (ins if dx >= 0 else out).append(x)
                if (dx >= 0) != (dy >= 0):
                    t = dx / (dx - dy)
                    z = x + (y - x) * t
                    ins.append(z)
                    out.append(z)
            fuori += [np.stack([out[0], out[i], out[i + 1]]) for i in range(1, len(out) - 1)]
            dentro = ins
            if len(dentro) < 3:
                break
    pezzi = [np.concatenate([P[~tocco], N[~tocco], U[~tocco]], -1)]
    if fuori:
        f = np.array(fuori)
        area = np.linalg.norm(np.cross(f[:, 1, :3] - f[:, 0, :3], f[:, 2, :3] - f[:, 0, :3]), axis=1)
        pezzi.append(f[area > 1e-8])
    x = np.concatenate(pezzi)
    return {"P": x[..., :3].reshape(-1, 3), "N": _unita(x[..., 3:6]).reshape(-1, 3), "U": x[..., 6:].reshape(-1, 2)}
