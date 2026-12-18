# Gera cenas: duas maos (foto real, de cima) deitadas numa mesa, vistas por uma camera de celular.
import numpy as np, json, glob, os, sys
from PIL import Image, ImageFilter, ImageDraw
W,H=1280,720
rng=np.random.default_rng(7)
def lookat(cam,alvo):
    f=alvo-cam; f/=np.linalg.norm(f); r=np.cross(f,[0,0,1.]); r/=np.linalg.norm(r); d=np.cross(f,r)   # d aponta para baixo na imagem
    return np.stack([r,d,f])
def P_mesa(cam,alvo,fov):
    R=lookat(cam,alvo); fx=(W/2)/np.tan(np.radians(fov)/2); K=np.array([[fx,0,W/2],[0,fx,H/2],[0,0,1.]])
    M=K@R; t=-M@cam
    return np.stack([M[:,0],M[:,1],t],1)        # (X,Y,1) da mesa -> pixel homogeneo
def mesa_tex(kind):
    yy,xx=np.mgrid[0:600,0:900].astype(float)
    base={'madeira':(150,105,65),'escura':(55,40,32),'branca':(225,222,215),'cinza':(120,122,126),'toalha':(190,60,60),'clara':(200,170,130)}[kind]
    n1=np.asarray(Image.fromarray((rng.random((600,40))*255).astype('uint8')).resize((900,600),Image.BICUBIC)).astype(float)-128
    n2=np.asarray(Image.fromarray((rng.random((60,90))*255).astype('uint8')).resize((900,600),Image.BICUBIC)).astype(float)-128
    t=n1*.10+n2*.12
    img=np.array(base,float)[None,None]+t[...,None]
    if kind=='toalha': img+=((((xx//30)+(yy//30))%2)*40-20)[...,None]
    return np.clip(img,0,255)
def fundo():
    b=np.zeros((H,W,3)); c=rng.integers(40,220,3)
    b[:]=c
    for _ in range(14):
        x,y=rng.integers(0,W),rng.integers(0,H); w,h=rng.integers(60,400),rng.integers(40,300)
        b[y:y+h,x:x+w]=rng.integers(20,240,3)
    return np.asarray(Image.fromarray(b.astype('uint8')).filter(ImageFilter.GaussianBlur(6))).astype(float)
def recorta(path):
    im=Image.open(path).convert('RGB'); im=im.resize((800,600),Image.LANCZOS); a=np.asarray(im).astype(float)
    mx=a.max(2); mn=a.min(2); sat=(mx-mn)/(mx+1)
    m=((sat>0.13)|(mx<150)).astype('uint8')*255
    m=Image.fromarray(m).filter(ImageFilter.MedianFilter(7)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
    m=np.asarray(m).astype(float)/255
    ys,xs=np.where(m>.5)
    if len(ys)<20000: return None
    lum=np.median((a[...,0]*.299+a[...,1]*.587+a[...,2]*.114)[m>.9])
    return a,m,(xs.min(),ys.min(),xs.max(),ys.max()),lum
def amostra(img,x,y):
    h,w=img.shape[:2]; x=np.clip(x,0,w-1.001); y=np.clip(y,0,h-1.001); x0=x.astype(int); y0=y.astype(int); fx=(x-x0)[...,None] if img.ndim==3 else x-x0; fy=(y-y0)[...,None] if img.ndim==3 else y-y0
    return img[y0,x0]*(1-fx)*(1-fy)+img[y0,x0+1]*fx*(1-fy)+img[y0+1,x0]*(1-fx)*fy+img[y0+1,x0+1]*fx*fy
VISTAS={  # nome: (camY, altura, alvoY, fov)   mesa em cm; jogador em Y<0, dedos apontam +Y
 'frontal-baixa':( 42,12,  2, 68),
 'frontal-media':( 40,20,  2, 68),
 'frontal-alta': ( 34,34,  0, 68),
 'traseira-peito':(-22,34, 8, 70),
 'traseira-alta':( -8,45,  6, 70),
}
def cena(path,vista,mesa,escurece=1.0,sem=0):
    r=recorta(path)
    if r is None: return None
    a,m,(x0,y0,x1,y1),lum=r
    if escurece!=1: a=a*np.array([escurece,escurece*.92,escurece*.85])[None,None]; lum*=escurece
    cy,alt,ay,fov=VISTAS[vista]
    cam=np.array([rng.normal(0,2),cy+rng.normal(0,2),alt*rng.uniform(.9,1.1)]); alvo=np.array([rng.normal(0,1.5),ay,0.])
    P=P_mesa(cam,alvo,fov); Pi=np.linalg.inv(P)
    yy,xx=np.mgrid[0:H,0:W].astype(float)
    q=Pi@np.stack([xx.ravel(),yy.ravel(),np.ones(W*H)]); X=(q[0]/q[2]).reshape(H,W); Y=(q[1]/q[2]).reshape(H,W); frente=(q[2].reshape(H,W)*np.sign(Pi[2]@np.array([W/2,H*.9,1])))>0
    na_mesa=frente&(np.abs(X)<60)&(Y>-16)&(Y<45) if vista.startswith('frontal') else frente&(np.abs(X)<70)&(Y>-30)&(Y<60)
    tex=mesa_tex(mesa); out=fundo()
    s=19.5/(y1-y0)                      # cm por pixel da foto
    pele=tuple(int(v) for v in np.median(a[m>.9],0))
    proj=lambda X_,Y_:(lambda q:(q[0]/q[2],q[1]/q[2]))(P@np.array([X_,Y_,1.]))
    maos=[]
    for lado in (-1,1):
        maos.append((lado,lado*rng.uniform(9,14),rng.uniform(-9,-5),np.radians(rng.normal(0,8))-lado*np.radians(6)))
    cam2=Image.fromarray(out.astype('uint8')); d=ImageDraw.Draw(cam2)
    frontal=vista.startswith('frontal')
    manga=tuple(int(v) for v in rng.integers(20,235,3)) if rng.random()<.5 else None     # manga comprida ou braco nu
    if frontal:      # pessoa atras da mesa: tronco, pescoco, rosto e cabelo
        p1,p2=proj(-21,-16),proj(21,-16); pc=abs(p2[0]-p1[0])/42; topo=min(p1[1],p2[1])
        camisa=tuple(int(v) for v in rng.integers(20,240,3)); ox=(p1[0]+p2[0])/2
        d.polygon([(ox-24*pc,topo+4),(ox+24*pc,topo+4),(ox+19*pc,topo-42*pc),(ox-19*pc,topo-42*pc)],fill=camisa)
        d.rectangle([ox-5*pc,topo-50*pc,ox+5*pc,topo-40*pc],fill=pele)
        d.ellipse([ox-11*pc,topo-74*pc,ox+11*pc,topo-44*pc],fill=tuple(int(v) for v in rng.integers(10,90,3)))
        d.ellipse([ox-8.5*pc,topo-70*pc,ox+8.5*pc,topo-47*pc],fill=pele)
        for lado,cx,cyh,yaw in maos:  # braco de cima, do ombro ate a borda da mesa
            q=proj(cx*1.15,-16); d.line([(ox+np.sign(q[0]-ox)*19*pc,topo-38*pc),q],fill=manga or pele,width=int(8*pc))
    out=np.asarray(cam2).astype(float)
    t=amostra(tex,(X*6+450)%898,(Y*6+300)%598); out=np.where(na_mesa[...,None],t,out)   # a mesa cobre a pessoa
    cam2=Image.fromarray(np.clip(out,0,255).astype('uint8')); d=ImageDraw.Draw(cam2)
    def pol(pts,cor): d.polygon([proj(*q) for q in pts],fill=cor)
    for _ in range(rng.integers(3,7)):   # objetos na mesa; alguns com cor de pele
        ox_,oy_=rng.uniform(-45,45),rng.uniform(-12,38); w_,h_=rng.uniform(4,16),rng.uniform(4,16)
        if any(abs(ox_-cx)<14+w_/2 and -12<oy_<18 for _,cx,_,_ in maos): continue
        cor=pele if rng.random()<.3 else tuple(int(v) for v in rng.integers(15,245,3))
        if rng.random()<.5: pol([(ox_-w_/2,oy_-h_/2),(ox_+w_/2,oy_-h_/2),(ox_+w_/2,oy_+h_/2),(ox_-w_/2,oy_+h_/2)],cor)
        else: pol([(ox_+w_/2*np.cos(t_),oy_+h_/2*np.sin(t_)) for t_ in np.linspace(0,6.28,24)],cor)
    for lado,cx,cyh,yaw in maos:         # antebraco na mesa, do pulso ate a borda perto da pessoa
        fim=-16 if frontal else -32; l=3.2
        pol([(cx-l,cyh+1.5),(cx+l,cyh+1.5),(cx*1.15+l*1.3,fim),(cx*1.15-l*1.3,fim)],manga or pele)
        if manga: pol([(cx-l,cyh+1.5),(cx+l,cyh+1.5),(cx+l,cyh-3),(cx-l,cyh-3)],pele)   # pulso aparece
    out=np.asarray(cam2).astype(float)
    Hs=[]
    for lado,cx,cyh,yaw in maos:
        c,sn=np.cos(yaw),np.sin(yaw)
        u0=(x0+x1)/2; v0=y0
        e=-1.0 if lado==-1 else 1.0   # mao original de um lado; espelhada do outro
        A=np.array([[c*(-e*s), -sn*s, cx-(c*(-e*s)*u0)-(-sn*s)*v0],[sn*(-e*s), c*s, cyh-(sn*(-e*s)*u0)-(c*s)*v0],[0,0,1.]])
        Ai=np.linalg.inv(A); u=Ai[0,0]*X+Ai[0,1]*Y+Ai[0,2]; v=Ai[1,0]*X+Ai[1,1]*Y+Ai[1,2]
        dentro=na_mesa&(u>1)&(u<798)&(v>1)&(v<598)
        al=np.where(dentro,amostra(m,u,v),0)[...,None]; col=amostra(a,u,v)
        sombra=np.where(dentro,amostra(m,u+6,v-5),0)[...,None]*.25
        out=out*(1-sombra*(1-al)); out=out*(1-al)+col*al
        Hs.append((P@A).tolist())
    g=rng.uniform(.55,1.15); out=np.clip(out*g+rng.normal(0,3,out.shape),0,255).astype('uint8')
    return Image.fromarray(out).filter(ImageFilter.GaussianBlur(.6)),Hs,float(lum)
if __name__=='__main__':
    parte,de=int(sys.argv[1]),int(sys.argv[2]); rng=np.random.default_rng(100+parte)
    os.makedirs('cenas',exist_ok=True); fs=sorted(glob.glob('img/*.jpg'))
    mesas=['madeira','escura','branca','cinza','toalha','clara']; meta=[]
    for i,f in enumerate(fs):
        if i%de!=parte: continue
        for j,vista in enumerate(VISTAS):
            k=i*5+j; esc=[1.0,0.55,0.75][k%3]
            r=cena(f,vista,mesas[k%6],esc)
            if not r: continue
            im,Hs,lum=r; nome=f'{os.path.basename(f)[:-4]}_{vista}'; im.save(f'cenas/{nome}.jpg',quality=88)
            meta.append(dict(nome=nome,foto=os.path.basename(f),vista=vista,mesa=mesas[k%6],escurece=esc,lum=lum,H=Hs))
    json.dump(meta,open(f'cenas/meta_{parte}.json','w')); print(parte,len(meta),'cenas')
