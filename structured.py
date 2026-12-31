"""Analytic rectangular Robin spectra, finite strip ports, thin conducting tabs.
SI units. Standalone: no mesh, training fields or COMSOL files."""
import os
for key in ['OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS']: os.environ[key]='1'
import numpy as np
from scipy.linalg import eigh,solve,block_diag,qr
from scipy.special import eval_legendre
from scipy.optimize import brentq
from functools import lru_cache
from pathlib import Path
import json
from time import perf_counter as now
N=1
from dataclasses import dataclass
@dataclass(frozen=True)
class Cell:
    Lx:float=.137
    Ly:float=.295
    Lz:float=.009
    w:tuple=(.038*137/134,)*2
    ell:tuple=(.03,)*2
    d:tuple=(.0002,)*2
    cu:float=.75
    al:float=.25
    kx:float=26.891064194384736
    ky:float=16.34561360019405
    kz:float=1.2691019568619462
    cv:float=2496367.7657034365
    H:float=15.252155540765768
    tab_k:tuple=(400.,238.)
    tab_cv:tuple=(8960*385,2700*900)
    resistivity:tuple=(1.72e-8,2.65e-8)
def configure(p):
    global t,cell,area,centers,xstart,zc
    cell=p
    for key,v in vars(p).items():globals()[key]=v
    global w,d,ell
    w,d,ell=map(np.asarray,(cell.w,cell.d,cell.ell))
    area=w*d;centers=np.array([p.cu,p.al])*Lx;xstart=centers-w/2;zc=np.array([Lz/2])
    if min(*xstart,*(Lx-xstart-w),abs(centers[0]-centers[1])-w.sum()/2,*(Lz-d))<=0:raise ValueError('tab overlap or outside body')
    if min(Lx,Ly,Lz,*w,*ell,*d,kx,ky,kz,cv,H,*p.tab_k,*p.tab_cv,*p.resistivity)<=0:raise ValueError('positive properties required')
    t={}
def tick(name,st):
    t[name]=t.get(name,0)+now()-st
    return now()
class Robin:
    def __init__(self,L,k,n,h0=None,hL=None):
        if h0 is None:h0=H
        if hL is None:hL=H
        a,b=h0/k,hL/k
        # Monotone phase equation. A safeguarded vector Newton step for all roots.
        base=np.arange(n)*np.pi;A=a*L;B=b*L
        w=base+np.minimum(2.,np.sqrt(A+B))
        for _ in range(14):
            delta=(w-base-np.arctan2(A,w)-np.arctan2(B,w))/(1+A/(w*w+A*A)+B/(w*w+B*B))
            w-=delta
            if np.max(abs(delta))<2e-12:break
        if np.max(abs(w-base-np.arctan2(A,w)-np.arctan2(B,w)))>1e-9:raise ValueError("Robin spectrum did not converge")
        u=w/L
        self.u=u
        self.ph=np.arctan2(a,u)
        self.norm=np.sqrt(L/2+a/(2*(u*u+a*a))+b/(2*(u*u+b*b)))
        self.K=k*u*u
        self.b=self.avg(L/2,L)*L
    def val(self,x):
        return np.cos(np.asarray(x)[...,None]*self.u-self.ph)/self.norm
    def avg(self,center,width):
        return self.val(center)*np.sinc(width*self.u/(2*np.pi))
    def coupling(self,a,t,w):
        # mean integral of body X(x) times normalized strip mode chi(x-a)
        u=self.u[None,:]; v=t.u[:,None]
        b=u*(a+w/2)-self.ph
        c=(v*w/2-t.ph[:,None])
        return np.sqrt(w)*.5*(np.cos(b-c)*np.sinc((u-v)*w/(2*np.pi))+np.cos(b+c)*np.sinc((u+v)*w/(2*np.pi)))/(self.norm*t.norm[:,None])
def prod3(x,y,z):return (x[:,None,None]*y[None,:,None]*z[None,None,:]).ravel()
def port(x,z):return np.kron(x,z)
def green(D,y=None):
    if y is None:y=Ly
    u=np.sqrt(D/ky)
    r=(ky*u-H)/(ky*u+H)
    return (np.exp(-u*(Ly-y))+r*np.exp(-u*(Ly+y)))/((ky*u+H)*(1-r*r*np.exp(-2*u*Ly)))
def gram(X,Z,R):
    a,b=len(X),len(Z)
    P=(X[:,None]*X[None,:]).reshape(a*a,-1)
    Q=(Z[:,None]*Z[None,:]).reshape(b*b,-1)
    return ((P@R)@Q.T).reshape(a,a,b,b).transpose(0,2,1,3).reshape(a*b,a*b)
def tab_system(r,m,loc=None):

    # modal coordinates mass-normalized. No restriction at s=0 until coupling.
    C=[]; T=[]; J=[]; F=[]; B=[]; G=[]; modes=[]
    j=np.arange(m); c=np.sqrt(2*j+1)
    # shifted orthonormal Legendre, derivatives integrated exactly
    n=np.minimum(j[:,None],j[None,:])
    deriv0=2*(n*(n+1))*np.outer(c,c)*((j[:,None]+j[None,:])%2==0)
    for p,(k,cap) in enumerate(zip(cell.tab_k,cell.tab_cv)):
        w,ell,d=cell.w[p],cell.ell[p],cell.d[p]
        xi,dist=loc[p]
        deriv=deriv0/ell**2
        t=Robin(w,k,r); modes.append(t)
        lam,V=eigh(k*deriv+H/ell*np.outer(c,c))
        scale=np.sqrt(cap*w*d*ell)
        rt=(c*(-1.)**j)@V/scale
        S=np.array([eval_legendre(j,s)*c for s in (2*np.asarray(dist)/ell-1)])@V/scale
        mat=(np.sqrt(w)*t.val(xi))
        G.append(np.kron(np.eye(r*N),rt[None,:]))
        T.append(np.repeat((t.K[:,None]+2*H/d+lam)/cap,N,axis=0).ravel())
        source=np.repeat(t.b/np.sqrt(w),N)[:,None]*V[0,:]*(area[p]*ell/scale)
        f=np.zeros((r*N*m,5));f[:,1+p]=source.ravel()
        F.append(f)
        # rows: layer, length, width. columns: width mode, layer, length mode
        B.append(np.einsum('ij,ab,cd->icajbd',np.eye(N),mat,S).transpose(0,1,2,4,3,5).reshape(N*len(xi)*len(dist),-1))
    return modes,np.concatenate(T),block_diag(*G),np.vstack(F),block_diag(*B)
class Body:
    def __init__(self,tabs,box=(12,24,18),cut=(128,1024),shifts=(0.,.1,3.,60.),trace=(24,48),depth=1,axes=None):
        st=now()
        gx,gy,gz=([np.linspace(0.,l,num) for l,num in [(Lx,11),(Ly,11),(Lz,16)]] if axes is None else axes)
        nx,ny,nz=self.box=box
        tx,ty=trace
        assert cut[0]>=max(tx,nx) and cut[1]>=nz and tx>=nx and ty>=ny
        x=Robin(Lx,kx,cut[0]);y=Robin(Ly,ky,ty);z=Robin(Lz,kz,cut[1])
        X=np.vstack([x.coupling(a,t,width) for a,t,width in zip(xstart,tabs,w)])
        from scipy.special import spherical_jn
        # Only each strip's own thickness moments belong to its physical port.
        # Evaluate both sets jointly, then select the two matching blocks.
        widths=d[:1] if d[0]==d[1] else d
        Z=np.vstack([np.sqrt(2*j+1)*np.cos(zc[:,None]*z.u-z.ph+j*np.pi/2)*spherical_jn(j,th*z.u/2)/z.norm for th in widths for j in range(depth)])
        nzp=len(Z)
        pa=len(X)*depth
        self.pick=pick=(slice(None) if len(widths)==1 else np.arange(len(X)*nzp).reshape(2,len(X)//2,2,depth)[[0,1],:,[0,1],:].ravel())
        def trim(A):return A[pick,:][:,pick]
        self.np=pa
        self.n0=nx*ny*nz
        self.tr=trace
        self.z0=z.val(0.)[:nz]/np.sqrt(cv)
        self.z1=z.val(Lz)[:nz]/np.sqrt(cv)
        self.l=(x.K[:nx,None,None]+y.K[None,:ny,None]+z.K[None,None,:nz]).ravel()/cv
        self.C=np.einsum('ax,y,iz->aixyz',X[:,:nx],y.val(Ly)[:ny],Z[:,:nz]).reshape(len(X)*nzp,-1)[pick]/np.sqrt(cv)
        self.F=np.zeros((len(self.l),5))
        self.F[:,0]=prod3(x.b[:nx],y.b[:ny],z.b[:nz])/np.sqrt(cv)
        for j,zz in enumerate([self.z0,self.z1]): self.F[:,3+j]=prod3(x.b[:nx],y.b[:ny],zz)
        self.P=np.kron(np.kron(x.val(gx)[:,:nx],y.val(gy)[:,:ny]),z.val(gz)[:,:nz])/np.sqrt(cv)
        self.high=[np.zeros((tx*ty,0)),np.zeros((tx*ty,0))]
        st=tick("global",st)
        if not shifts:return
        D=x.K[:,None]+z.K[None,:]
        Dx=x.K[:tx,None]+y.K[None,:ty]
        # Isolate the omitted tensor block. The y sum is infinite, not truncated at ny.
        G=[]; deriv=[]; outputs=[]; HT=[[],[]]
        xp=x.val(gx); zp=z.val(gz)
        # Exact subtraction of the low tensor space in x-z coordinates.
        # Complex step only on a scalar transfer function; no complex GEMM.
        gyv=y.val(gy)[:,:ny];tyv=y.val(Ly)[:ny]
        Ux=(xp[:,None,:]*X[None,:,:]).reshape(-1,len(x.u))
        Uz=(zp[:,None,:]*Z[None,:,:]).reshape(-1,len(z.u))
        for s in shifts:
            R=green(D+cv*(s+1e-20j))
            core=1/(D[:nx,None,:nz]+y.K[None,:ny,None]+cv*(s+1e-20j))
            rem=R.copy()
            rem[:nx,:nz]-=(core*(tyv**2)[None,:,None]).sum(1)
            G.append(trim(gram(X,Z,np.ascontiguousarray(rem.real))))
            deriv.append(trim(gram(X,Z,rem.imag/1e-20)))
            subfield=np.einsum("yi,i,xiz->yxz",gyv,tyv,core.real)
            out=[]
            for l,v in enumerate(gy):
                A=R.real.copy() if v==Ly else green(D+cv*s,v)
                A[:nx,:nz]-=subfield[l]
                out.append((Ux@(A@Uz.T)).reshape(len(gx),len(X),len(gz),nzp).transpose(0,2,1,3))
            outputs.append(np.stack(out,axis=1).reshape(len(gx)*len(gy)*len(gz),-1)[:,pick])
            small=self.C.T/(self.l[:,None]+s)
            for j,v in enumerate([0.,Lz]):
                az=(Z*z.val(v))
                zsum=((1/(Dx.reshape(-1,1)+z.K+cv*s))@az.T).reshape(tx,ty,nzp)
                f=np.einsum('ax,y,xyi->xyai',X[:,:tx],y.val(Ly),zsum).reshape(tx,ty,-1)[:,:,pick]
                f[:nx,:ny]-=np.einsum('xyzp,z->xyp',small.real.reshape(nx,ny,nz,pa),[self.z0,self.z1][j])
                HT[j].append(f.reshape(-1,pa))
        st=tick("green",st)
        M=np.block([[-deriv[i] if i==j else (G[i]-G[j])/(t-s) for j,t in enumerate(shifts)] for i,s in enumerate(shifts)])
        K=np.block([[G[i]-t*M[i*pa:(i+1)*pa,j*pa:(j+1)*pa] for j,t in enumerate(shifts)] for i in range(len(shifts))])
        M=(M+M.T)/2;K=(K+K.T)/2
        # Reflection about the thickness midplane: chi_j(-z)=(-1)^j chi_j(z).
        maps=[];ls=[]
        for parity in [0,1]:
            index=np.flatnonzero(np.tile(np.arange(depth)%2,len(X)*len(shifts))==parity)
            if not len(index):continue
            key=np.ix_(index,index);Ml=M[key];Kl=K[key]
            d0=1/np.sqrt(np.diag(Ml))
            ev,U=eigh(d0[:,None]*Ml*d0)
            keep=ev>1.e-11
            V=d0[:,None]*U[:,keep]/np.sqrt(ev[keep])
            A=V.T@Kl@V
            lam,U=eigh((A+A.T)/2)
            if min(lam)<=0:
                d1=1/np.sqrt(np.diag(Kl))
                ek,V=eigh(d1[:,None]*Kl*d1)
                assert ek.min()>-1.e-7*ek.max()
                V=d1[:,None]*V[:,ek>1e-9]/np.sqrt(ek[ek>1e-9])
                A=V.T@Ml@V
                em,U=eigh((A+A.T)/2)
                U=U[:,em>1.e-11]/np.sqrt(em[em>1.e-11])
                lam=1/em[em>1.e-11]
            W=np.zeros((len(M),len(lam)));W[index]=V@U
            maps.append(W);ls.append(lam)
        W=np.hstack(maps);lam=np.concatenate(ls)
        st=tick("eig",st)
        self.l=np.r_[self.l,lam]
        self.C=np.column_stack((self.C,np.hstack(G)@W))
        self.P=np.column_stack((self.P,np.hstack(outputs)@W))
        self.high=[np.hstack(b)@W for b in HT]
        self.F=np.vstack((self.F,np.zeros((len(lam),5))))
        # Modal identity: integral against constant via exact y-average, and z-face loads.
        for j in range(2):
            self.F[self.n0:,3+j]=np.kron(x.b[:tx],y.b[:ty])@self.high[j]
        heat=[]
        for s in shifts:
            u=np.sqrt((D+cv*s)/ky)
            r=(ky*u-H)/(ky*u+H)
            av=-np.expm1(-u*Ly)*(1+r*np.exp(-u*Ly))/(u*(ky*u+H)*(1-r*r*np.exp(-2*u*Ly)))
            heat.append((X@(x.b[:,None]*av*z.b)@Z.T).ravel()[pick]-self.C[:,:self.n0]@(self.F[:self.n0,0]/(self.l[:self.n0]+s)))
        self.F[self.n0:,0]=np.concatenate(heat)@W
        self.sideinfo=(x,y,z,X,Z,shifts,W,tabs,cv,Lx,Ly,Lz,green,area,w)
        self.interp=max(np.max(abs(self.C[:,self.n0:]@(self.C[:,self.n0:].T/(lam[:,None]+s))-g)) for g,s in zip(G,shifts))
        tick("rotate",st)
    def face(self,U,j):
        nx,ny,nz=self.box
        a=self.high[j]@U[self.n0:]
        a.reshape(*self.tr,-1)[:nx,:ny]+=np.einsum('xyzp,z->xyp',U[:self.n0].reshape(*self.box,-1),[self.z0,self.z1][j])
        return a
    def transpose(self,V,j):
        nx,ny,nz=self.box
        w=V.reshape(*self.tr,-1)[:nx,:ny]
        z=[self.z0,self.z1][j]
        return np.vstack((np.einsum('xyp,z->xyzp',w,z).reshape(self.n0,-1),self.high[j].T@V))

class Coupled:
    def __init__(self,r=4,m=9,loc=None,**kwargs):
        self.r=r
        tabs,self.lt,self.ct,self.ft,self.pt=tab_system(r,m,loc)
        self.b=b=Body(tabs,**kwargs)
        st=now()
        self.n=len(b.l)
        self.hi=np.empty(0,dtype=int)
        if b.np!=len(self.ct):
            depth=b.np//len(self.ct)
            self.lo=np.arange(b.np).reshape(-1,depth,N)[:,0].ravel()
            self.hi=np.setdiff1d(np.arange(b.np),self.lo)
            self.memo={}
        else:self.lo=np.arange(b.np)
        self.f=np.vstack((b.F,self.ft))
        self.l=np.r_[b.l,self.lt]
        self.ix=b.l[:b.n0].argsort()
        self.info=dict(body=b.n0,ports=b.np,high=self.n-b.n0,tab=len(self.lt),match=getattr(b,'interp',0.))
        tick("constraint",st)
    def schur(self,s):
        if s not in self.memo:
            b=self.b
            x,y,z,X,Z=b.sideinfo[:5]
            nx,ny,nz=b.box
            d=(x.K[:nx,None,None]+y.K[None,:ny,None]+z.K[None,None,:nz]+cv*s)
            tr=gram(X[:,:nx],Z[:,:nz],(y.val(Ly)[:ny,None]**2/d).sum(1))
            tr=tr[b.pick,:][:,b.pick]
            V=b.C[:,b.n0:]
            tr+=(V/(b.l[b.n0:]+s))@V.T
            tr=.5*(tr+tr.T)
            from scipy.linalg import cho_factor
            self.memo[s]=tr,cho_factor(tr[np.ix_(self.hi,self.hi)],lower=True)
        return self.memo[s]
    def correct(self,U):
        from scipy.linalg import cho_solve
        b=self.b;Ch=b.C[self.hi]
        return (Ch.T@cho_solve(self.schur(0.)[1],Ch@U))/b.l[:,None]
    def resolvent(self,s,f=None):
        # Eliminate high strip moments on the contact side before lifting.
        from scipy.linalg import cho_solve
        b=self.b
        if f is None:f=self.f
        u=f[:self.n]/(b.l[:,None]+s)
        v=f[self.n:]/(self.lt[:,None]+s)
        T=self.ct.T/(self.lt[:,None]+s)
        Y=np.diag(self.ct@T)
        S,fac=self.schur(s);l,h=self.lo,self.hi
        P=cho_solve(fac,S[np.ix_(h,l)])
        g=b.C@u;d=cho_solve(fac,g[h])
        Z=S[np.ix_(l,l)]-S[np.ix_(l,h)]@P
        rhs=g[l]-S[np.ix_(l,h)]@d+Z@((self.ct@v)/Y[:,None])
        theta=solve(np.eye(len(Y))+Z*(1/Y-H*np.repeat(area,self.r)),rhs)
        flux=(self.ct@v-theta)/Y[:,None]
        nu=np.empty_like(g)
        nu[l]=flux+H*np.repeat(area,self.r)[:,None]*theta
        nu[h]=-d-P@nu[l]
        return np.vstack((u+(b.C.T@nu)/(b.l[:,None]+s),v-T@flux))
    def low(self,N):
        # Extend original body modes by the minimum static energy tab lift.
        U=np.zeros((self.n,N));U[self.ix[:N],np.arange(N)]=1.
        T=self.ct.T/self.lt[:,None]
        if len(self.hi):U-=self.correct(U)
        return np.vstack((U,T@((self.b.C[self.lo]@U)/np.diag(self.ct@T)[:,None])))
    def reduce(self,name,low=9,samples=(0,.005,.04,.3,2.,20.),cross=(0.,.03),save=True):
        st=now()
        loads=np.vstack((profile(self.b,256,ky,H,False),np.zeros((len(self.lt),2))))
        st=tick("collector",st)
        both=np.hstack([self.f,loads])
        z=[self.resolvent(s,both) for s in samples]
        V=[self.low(low)]+[a[:,:5] for a in z]
        if cross:
            U=z[0][:self.n,1:3]
            rhs=np.hstack([self.b.transpose(self.b.face(U,j),j) for j in range(2)])
            rhs=np.vstack((rhs,np.zeros((len(self.lt),4))))
            for s in cross:V.append(self.resolvent(s,rhs))
        V.extend([a[:,5:] for a in z])
        st=tick("resolvent",st)
        v=np.hstack(V)
        v/=np.linalg.norm(v,axis=0)
        Q,R=qr(v,mode='economic')
        # Keep the trace constraint even in nearly dependent directions.
        Q=Q[:,abs(R.diagonal())>2e-10]
        U=Q[:self.n]; V=Q[self.n:]
        if len(self.hi):U-=self.correct(U)
        C=self.b.C[self.lo]@U
        T=self.ct.T/self.lt[:,None]
        V+=T@((C-self.ct@V)/np.diag(self.ct@T)[:,None])
        Q,_=qr(Q,mode='economic')
        U=Q[:self.n];V=Q[self.n:]
        C=self.b.C[self.lo]@U
        err=np.max(abs(C-self.ct@V))
        if len(self.hi):err=max(err,np.max(abs(self.b.C[self.hi]@U)))
        assert err<1e-8
        K=Q.T@(self.l[:,None]*Q)-H*(C.T*np.repeat(area,self.r))@C
        K=(K+K.T)/2
        P=np.vstack((self.b.P@U,self.pt@V))
        A,B=[self.b.face(U,j) for j in range(2)]
        A=A.T@A; B=B.T@B
        out=dict(K=K,A=A,B=B,F=Q.T@self.f,P=P,C=C)
        # Verify nonnegative energy even when both large faces are insulated.
        ev=np.linalg.eigvalsh(K-H*(A+B))
        assert min(ev)>0
        if save:np.savez(name+'.npz',**out)
        diag=dict(self.info,name=name,order=len(K),trace=err,min_rate=ev.min())
        if save:print(json.dumps(diag),flush=True)
        tick("projection",st)
        return out,diag,U,Q.T@loads
from scipy.special import roots_legendre
def coeff(p,N):
    k=np.arange(1,N+1)*np.pi/Lx
    g=2/Lx*np.cos(k*centers[p])*np.sinc(k*w[p]/(2*np.pi))
    return k,g
def energy(p,N):
    k,g=coeff(p,N)
    return Ly/(3*Lx)+.5*Lx*np.sum(g*g/(k*np.tanh(k*Ly)))
def solution(x,y,p,N):
    # Returns unit sheet potential with zero area mean, current components per amp, on tensor product x,y.
    k,g=coeff(p,N)
    a=k[:,None]*np.asarray(y)[None,:]
    f=np.exp(a-(k*Ly)[:,None]);r=np.exp(-a-(k*Ly)[:,None])
    d=(g/(-np.expm1(-2*k*Ly)))[:,None]
    C=np.cos(np.outer(x,k));S=np.sin(np.outer(x,k))
    u=(y*y-Ly**2/3)/(2*Lx*Ly)+C@(d*(f+r)/k[:,None])
    jx=-S@(d*(f+r));jy=y/(Lx*Ly)+C@(d*(f-r))
    return u,jx,jy
def rule(N):
    # Gauss integration, refined near y=Ly for local thermal kernels.
    n=max(30,int(np.ceil(.06*N)))
    v,wg=roots_legendre(n)
    edges=np.array([0,.00003,.0002,.001,.004,.015,.05,.14,.295])*(Ly/.295)
    step=np.diff(edges)[:,None]/2
    y=Ly-(edges[:-1,None]+(v+1)*step).ravel()
    wy=(step*wg).ravel()
    nx=max(640,4*N)
    x=(np.arange(nx)+.5)*Lx/nx
    return x,y,Lx/nx,wy

def fields(N,p=0):
    x,y,dx,wy=rule(N)
    _,a,b=solution(x,y,p,N)
    J2=a*a+b*b;e=energy(p,N)
    assert abs(dx*J2.sum(0)@wy-e)<2e-9
    return x,y,dx,wy,(J2/e-1/(Lx*Ly))/Lz
facex=96;facez=384;sourcez=1024
def profile(b,N,ky,href,ablate):
    x,y,z,X,Z,shifts,W,tabs,cv,Lx,Ly,Lz,green,area,w=b.sideinfo
    nx,ny,nz=b.box
    xc,yc,dx,wy,F=fields(N)
    proj=x.val(xc).T*dx
    fx=(proj@F)*wy
    symmetric=abs(centers.sum()-Lx)<1e-14 and w[0]==w[1]
    parity=(-1.)**np.arange(len(x.u))
    fx2=fx*parity[:,None] if symmetric else (proj@fields(N,1)[-1])*wy
    D=x.K[:,None]+z.K[None,:]
    low=np.column_stack([((a[:nx]@y.val(yc)[:,:ny])[:,:,None]*z.b[:nz]/np.sqrt(cv)).ravel() for a in (fx,fx2)])
    rows=[]
    # Uniform-through-thickness source. Odd z integrals vanish exactly.
    idx=np.arange(0,min(sourcez,len(z.u)),2)
    D=D[:,idx]
    for s in shifts:
        u=np.sqrt((D+cv*s)/ky)
        r=(ky*u-href)/(ky*u+href)
        # Batched analytic y-projection, both collectors share Green factors.
        integ=np.empty_like(D);other=np.empty_like(D)
        for l in range(0,len(idx),16):
            v=u[:,l:l+16,None]
            valid=np.searchsorted(-yc,45/v[0,0,0]-Ly)
            if not valid:
                integ[:,l:l+16]=0;other[:,l:l+16]=0;continue
            A=np.exp(-v*(Ly-yc[:valid]))
            if l==0:A+=r[:,l:l+16,None]*np.exp(-v*(Ly+yc[:valid]))
            integ[:,l:l+16]=np.einsum("ijk,ik->ij",A,fx[:,:valid])
            if not symmetric:other[:,l:l+16]=np.einsum("ijk,ik->ij",A,fx2[:,:valid])
        if symmetric:other=parity[:,None]*integ
        scale=z.b[idx]/((ky*u+href)*(1-r*r*np.exp(-2*u*Ly)))
        full=np.column_stack([(X@(q*scale)@Z[:,idx].T).ravel()[b.pick] for q in (integ,other)])
        rows.append(full-b.C[:,:b.n0]@(low/(b.l[:b.n0,None]+s)))
    return np.vstack([low,W.T@np.vstack(rows)])
def project(b,U,C,A,B,ff,wide):
    x,y,z,X,Z,shifts,W,tabs,cv,Lx,Ly,Lz,green,area,w=b.sideinfo
    nx,ny,nz=b.box
    nr=U.shape[1];na=len(X);nb=len(Z)
    u=U[:b.n0].copy()
    active=(W@U[b.n0:]).reshape(len(shifts),-1,nr)
    for s,d in zip(shifts,active):
        u-=(b.C[:,:b.n0].T@d.reshape(-1,nr))/(b.l[:b.n0,None]+s)
    u=u.reshape(nx,ny,nz,nr)/np.sqrt(cv)
    wx=np.zeros((len(shifts),na*nb,nr))
    wx[:,b.pick,:]=active
    wx=wx.reshape(len(shifts),na,nb,nr)
    H=[];f=[];n=min(facez,len(z.u))
    for val in [0,Lx]:
        R=np.zeros((len(y.u),n,nr))
        R[:ny,:nz]=np.einsum('i,ijkl->jkl',x.val(val)[:nx],u)
        for s,d in zip(shifts,wx):
            # Sum over x modes at the surface, retaining y,z as orthonormal coordinates.
            inv=1/(x.K[:,None]+(y.K[:,None]+z.K[:n]+cv*s).ravel())
            xx=((X*x.val(val))@inv).reshape(na,-1,n)*y.val(Ly)[None,:,None]
            R+=np.einsum('ayz,bz,abr->yzr',xx,Z[:,:n],d,optimize=True)
        R=R.reshape(-1,nr);H.append(R.T@R);f.append(np.kron(y.b,z.b[:n])@R)
    k=min(facex,len(x.u))
    for val in [0,Ly]:
        R=np.zeros((k,n,nr))
        R[:nx,:nz]=np.einsum('j,ijkl->ikl',y.val(val)[:ny],u)
        for s,d in zip(shifts,wx):
            g=green(x.K[:k,None]+z.K[:n]+cv*s,val)
            R+=g[:,:,None]*np.einsum('ax,bz,abr->xzr',X[:,:k],Z[:,:n],d,optimize=True)
        R=R.reshape(-1,nr);H.append(R.T@R);f.append(np.kron(x.b[:k],z.b[:n])@R)
    # Remove the two roots from y=Ly, using exactly the root representation in K.
    H[-1]-=(C.T*np.repeat(area,len(tabs[0].b)))@C
    f[-1]-=np.concatenate([a*t.b/np.sqrt(width) for a,width,t in zip(area,w,tabs)])@C
    return np.stack(H+[A,B]),np.column_stack(f+[ff[:,3],ff[:,4]])

def prepare(p,r=24,depth=13,cut=(128,1024),shifts=(0.,.1,3.,60.),box=(12,24,18)):
    configure(p)
    loc=[([.001,b/2,b-.001],[0.,l/2,l]) for b,l in zip(w,ell)]
    x=np.r_[np.linspace(0,Lx,11),(xstart[:,None]+np.array([v[0] for v in loc])).ravel()]
    axes=(x,np.linspace(0,Ly,11),np.linspace(0,Lz,5))
    return Coupled(r=r,m=9,loc=loc,box=box,cut=cut,trace=(24,48),depth=depth,axes=axes,shifts=shifts)
def finish(m,order=34):
    low,k,q={15:(4,1,1),24:(6,2,1),34:(9,3,1),45:(9,4,2),59:(9,6,2),75:(18,7,2),90:(26,8,2),120:(42,10,2)}[order]
    samples=tuple(sorted([0.,.3,.005,20.,.04,2.,.015,.8,.001,6.][:k]))
    mat,info,U,F=m.reduce('cell',low=low,samples=samples,cross=(0.,.03)[:q],save=False)
    st=now()
    R=np.stack([m.b.face(U,j) for j in range(2)])
    sides,loads=project(m.b,U,mat['C'],mat['A'],mat['B'],mat['F'],True)
    K=mat['K']-H*sides.sum(0)
    sheet=np.array(cell.resistivity)/(np.array([16.,17.])*np.array([14e-6,20e-6]))
    resistance=sheet*np.array([energy(i,256) for i in range(2)])
    B=np.column_stack((mat['F'][:,:3]/[Lx*Ly*Lz,*(area*ell)],F@resistance))
    C=np.vstack([mat['P'][:605],mat['P'][17*55:]])
    assert len(K)==order and np.all(np.isfinite(C))
    tick("faces",st)
    return dict(K=K,C=C,B=B,R=R,side=sides,loads=loads,trace=info['trace'],res=np.array(cell.resistivity)*ell/area)
def build(p=Cell(),order=34,**kw):
    start=now()
    m=prepare(p,**kw)
    a=finish(m,order)
    t['total']=now()-start
    return a


