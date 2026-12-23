"""Controlla che, ripiegandosi, pale e coda del Seahawk non si attraversino: stampa le distanze minime (metri) in 11 momenti.

Uso, dopo `npm run modelli -- seahawk`: python tools/blender/incastri.py
Ripete le formule di src/vehicles/impianti.ts e legge gli angoli da src/config.ts.
"""
import math
import os
import re
import sys

import numpy as np
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation as R

QUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, QUI)
import glb  # noqa: E402

RADICE = os.path.join(QUI, '..', '..')
j,meshes,_=glb.leggi(RADICE + '/node_modules/.cache/modelli/seahawk-completo.glb')
N=j['nodes']; padre={c:i for i,n in enumerate(N) for c in n.get('children',[])}
def loc(i, extra={}):
    n=N[i]; M=np.eye(4); M[:3,:3]=R.from_quat(n.get('rotation',[0,0,0,1])).as_matrix(); M[:3,3]=n.get('translation',[0,0,0])
    s=n.get('scale',[1,1,1]); M=M@np.diag([*s,1])
    e=extra.get(n['name']); return M if e is None else M@e
def mondo(i,extra={}):
    M=loc(i,extra)
    while i in padre: i=padre[i]; M=loc(i,extra)@M
    return M
rng=np.random.default_rng(1)
def punti(pezzi,passo=.05):
    out=[]
    for p in pezzi:
        T=p['P'].reshape(-1,3,3); a=np.linalg.norm(np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]),axis=1)/2
        n=np.maximum(1,(a/passo**2*2).astype(int)); k=np.repeat(np.arange(len(T)),n); u=rng.random((len(k),2)); f=u.sum(1)>1; u[f]=1-u[f]
        out.append(T[k,0]+u[:,:1]*(T[k,1]-T[k,0])+u[:,1:]*(T[k,2]-T[k,0]))
    return np.concatenate(out)
gruppo={}
def catena(i):
    out=[N[i]['name']]
    while i in padre: i=padre[i]; out.append(N[i]['name'])
    return out
P=[]
for i,n in enumerate(N):
    if 'mesh' not in n or '_lod' in n['name']: continue
    c=catena(i); g='corpo'
    for x in c:
        m=re.match(r'(pala_[1-4])$|(pala_coda)|(coda_pieghevole)|(mozzo_princ|piatto)',x)
        if m: g=m[1] or ('codarotore' if m[2] else 'coda' if m[3] else 'mozzo'); break
    P.append((i,g,punti(meshes[n['mesh']])))
mor=lambda t:(lambda t:t*t*t*(t*(t*6-15)+10))(min(max(t,0),1))
src=open(RADICE + '/src/vehicles/impianti.ts').read()
TEMPI={m[0]:(float(m[1]),float(m[2])) for m in re.findall(r'(\w+): \[([\d.]+), ([\d.]+)\]',src)}
cfg=open(RADICE + '/src/config.ts').read()
cfg=cfg[cfg.index('impianti:'):cfg.index('luci:')]
num=lambda k:float(re.search(k+r':\s*(-?[\d.]+)',cfg)[1])
co=re.search(r'destra: \{ davanti: (-?[\d.]+), dietro: (-?[\d.]+) \}.*?sinistra: \{ davanti: (-?[\d.]+), dietro: (-?[\d.]+) \}',cfg,re.S); co=[float(x) for x in co.groups()]
fa=lambda n,t:mor((t-TEMPI[n][0])/(TEMPI[n][1]-TEMPI[n][0]))
print(TEMPI,co,num('taglio'),num('coda'),num('semiali'),num('alzaDavanti'))
nome={n['name']:i for i,n in enumerate(N)}
def dirp(i,coda=False):
    pts=np.concatenate([p for k,g,p in P if N[i]['name'] in catena(k)]) ; d=pts.mean(0); 
    if coda: d=d*[0,1,1]
    else: d=d*[1,0,1]
    return d/np.linalg.norm(d)
def rot(ax,a): M=np.eye(4); M[:3,:3]=R.from_rotvec(np.array(ax)*a).as_matrix(); return M
def allinea(az,p=4):
    pa=2*math.pi/p; r=(az-pa/2)%pa; return pa-r if r>pa/2 else -r
def stato(t):
    ex={}
    d1=dirp(nome['pala_1']); az=math.atan2(d1[0],-d1[2]); giro=-allinea(az)*fa('rotore',t); ex['mozzo_princ']=rot([0,1,0],giro)
    for k in range(1,5):
        d=dirp(nome[f'pala_{k}']); a=math.atan2(d[0],-d[2])-giro; a=math.atan2(math.sin(a),math.cos(a)); lato=1 if a>=0 else -1; dav=abs(a)<math.pi/2
        q=fa('paleDavanti' if dav else 'paleDietro',t); p=co[0:2] if lato>0 else co[2:4]
        manca=math.pi-math.radians(p[0] if dav else p[1])-abs(a); ta=mor(q*2.2)
        Q=rot([0,1,0],-lato*manca*q)@rot(np.cross(d,[0,1,0]),math.radians(num('alzaDavanti') if dav else num('alzaDietro'))*q)@rot(d,lato*math.radians(num('taglio'))*ta)
        h=np.append(d*.72,0); T=np.eye(4); T[:3,3]=(h-Q@h)[:3]; ex[f'pala_{k}']=T@Q
    d=dirp(nome['pala_coda_1'],True); ex['mozzo_coda']=rot([1,0,0],-allinea(math.atan2(d[1],d[2]))*fa('rotore',t))
    s=math.radians(num('semiali'))*fa('semiali',t); ex['stab_sx']=rot([0,0,1],-s); ex['stab_dx']=rot([0,0,1],s)
    ex['coda_pieghevole']=rot([0,1,0],-fa('coda',t)*math.radians(num('coda')))
    return ex
if __name__=='__main__':
    for t in np.linspace(0,1,11):
        ex=stato(t); G={}
        for i,g,p in P:
            M=mondo(i,ex); q=p@M[:3,:3].T+M[:3,3]; G.setdefault(g,[]).append(q)
        G={k:np.concatenate(v) for k,v in G.items()}
        # vicino al mozzo le radici delle pale toccano per forza
        for k in list(G):
            if k.startswith('pala_'): G[k]=G[k][np.hypot(G[k][:,0],G[k][:,2])>1.35]
        ks=sorted(G); out=[]
        for a in range(len(ks)):
            T=cKDTree(G[ks[a]])
            for b in range(a+1,len(ks)):
                if {ks[a],ks[b]}<={'mozzo','corpo'} or {ks[a],ks[b]}=={'coda','codarotore'} or ({ks[a],ks[b]}=={'coda','corpo'}): continue
                dd,ii=T.query(G[ks[b]],distance_upper_bound=.35); k=dd.argmin()
                if dd[k]<.3: out.append((round(float(dd[k]),2),ks[a],ks[b],G[ks[b]][k].round(2).tolist()))
        tutto=np.concatenate(list(G.values()))
        c=G['coda']; dd,_=cKDTree(G['corpo'][G['corpo'][:,2]<7]).query(c); 
        print(round(t,2),'lungo',(tutto[:,2].max()-tutto[:,2].min()).round(2),'largo',(tutto[:,0].max()-tutto[:,0].min()).round(2),'alto',tutto[:,1].max().round(2),'coda-corpo',dd.min().round(2),sorted(out)[:7])
