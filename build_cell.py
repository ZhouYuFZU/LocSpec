# Browser entry point. All inputs stay in the Web Worker.
import structured as st
import numpy as np
import json
ORDERS=(15,24,34,45,59,75,90,120)
def parse(body):
    p=body['cell']
    def num(k,lo,hi):
        x=p[k]
        if type(x) not in (float,int) or not lo<=x<=hi:raise ValueError(k)
        return float(x)
    def pair(key,lo,hi,scale=1):
        return tuple(num(j+key,lo,hi)*scale for j in ['cu','al'])
    dim=[num(k,1,1000)/1000 for k in ('x','y','z')]
    q=st.Cell(Lx=dim[0],Ly=dim[1],Lz=dim[2],
        kx=num('kx',.01,1000),ky=num('ky',.01,1000),kz=num('kz',.01,1000),
        cv=num('rho',10,30000)*num('cp',10,10000),
        cu=num('cuPos',0,100)/100,al=num('alPos',0,100)/100,
        w=pair('W',2.1,500,.001),ell=pair('L',1,300,.001),d=pair('D',.01,10,.001),
        tab_k=pair('K',.01,1000),tab_cv=tuple(a*b for a,b in zip(pair('Rho',10,30000),pair('Cp',10,10000))),
        resistivity=pair('E',.01,10000,1e-8))
    n=body['order']
    if type(n)!=int or n not in ORDERS:raise ValueError('order')
    return q,n
def generate(cell,n):
    st.facex,st.facez,st.sourcez=48,96,48
    a=st.build(cell,order=n,r=24,depth=13,cut=(128,1024),shifts=(0.,.3))
    vals=[a['K'],a['side'],a['R'][1].T@a['R'][0],a['B'][:,0],a['B'][:,1:3]@a['res']+a['B'][:,3],a['loads'].T,a['C']]
    out=np.concatenate([v.ravel() for v in vals])
    if (not np.isfinite(out).all() or out.size!=8*n*n+631*n or a['trace']>=1e-8 or np.linalg.eigvalsh(a['K']).min()<=0):
        raise ArithmeticError('basis check')
    return out.astype('<f8').tobytes()

def web_build(request):
    return np.frombuffer(generate(*parse(json.loads(request))),dtype=np.uint8)
