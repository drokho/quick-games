# Rock outcrops for the ridden escape: a small height-field model of a crag, seen from the game's own angle, lit and
# snowed on, rendered large and reduced. No image generator. python3 crag.py <outdir>
import sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
G=3.0                       # grid cells to a world unit
SE,CE=.62,.785              # the view: depth is squashed by SE, height by CE
def noise(shape,cell,rng):
    h,w=shape; g=rng.random((int(h/cell)+4,int(w/cell)+4)); yy,xx=np.mgrid[0:h,0:w]/cell
    return map_coordinates(g,[yy+1,xx+1],order=3,mode='wrap')*2-1
def fbm(shape,cell,rng,o=5,p=.5):
    r=np.zeros(shape);a=1;s=0
    for i in range(o):
        r+=a*noise(shape,max(cell/2**i,1.6),rng);s+=a;a*=p
    return r/s
def crag(a,b,H,seed,cells,peaks,W=None):
    rng=np.random.default_rng(seed); mx,my=a+34,b+30
    w,h=int(2*mx*G),int(2*my*G); y,x=np.mgrid[0:h,0:w]/G; x=x-mx; y=y-my
    warp=fbm((h,w),30*G,rng,4)*13; warp2=fbm((h,w),30*G,rng,4)*13; X=x+warp; Yy=y+warp2
    env=1-np.sqrt((X/a)**2+(Yy/b)**2)                 # 1 middle, 0 the foot
    # where the peaks are
    ridge=np.zeros((h,w))
    for (px,py,ph,pr) in peaks: ridge=np.maximum(ridge,ph*np.clip(1-np.hypot((X-px*a)/(pr*a),(Yy-py*b)/(b*1.15)),0,1)**.62)
    # blocks: each cell of a stretched pattern is one slab of rock with its own height and tilt
    n=cells; cx=rng.uniform(-a,a,n);cy=rng.uniform(-b,b,n); d1=np.full((h,w),1e9);idx=np.zeros((h,w),int);d2=np.full((h,w),1e9)
    for i in range(n):
        d=np.hypot((X-cx[i])*1.25+(Yy-cy[i])*.35,(Yy-cy[i])*1.0); m=d<d1; d2=np.where(m,d1,np.minimum(d2,d)); idx=np.where(m,i,idx); d1=np.minimum(d,d1)
    base=np.array([ridge[int(np.clip((cy[i]+my)*G,0,h-1)),int(np.clip((cx[i]+mx)*G,0,w-1))] for i in range(n)])
    lift=base*rng.uniform(.72,1.12,n); tx=rng.uniform(-.55,.35,n); ty=rng.uniform(-.25,.75,n)
    z=(lift[idx]*H+tx[idx]*(X-cx[idx])*.8+ty[idx]*(Yy-cy[idx])*.8)*.72+ridge*H*.28
    crease=np.clip((d2-d1)/5,0,1); z-= (1-crease)*7
    z+=fbm((h,w),16*G,rng,6,.55)*9*np.clip(env*4,0,1)
    st=(z*.9+x*.24+fbm((h,w),40*G,rng,3)*9)/9.5; z+= (np.abs((st%1)-.5)*2-.5)*2.4*np.clip(env*4,0,1)      # layers in the stone
    z*=np.clip(env*5.2+.02,0,1)**.55; z=np.where(env<=0,0,np.maximum(z,0))
    z=gaussian_filter(z,.7)
    # snow: lies where it is flat enough, fills the hollows, drifts against the foot
    sm=gaussian_filter(z,5); gy,gx=np.gradient(sm,1/G); slope=np.hypot(gx,gy)
    snow=np.clip((1.12-slope)/.42+fbm((h,w),12*G,rng,4)*.75,0,1); snow=snow*snow*(3-2*snow)
    foot=np.clip(1-(env+.02+fbm((h,w),14*G,rng,4)*.10)/.13,0,1)*(env>-.24); drift=foot*np.clip((env+.24)/.24,0,1)*11*np.clip(1+y/b*.3,.6,1.4)
    snow=np.maximum(snow,np.clip(foot*2.2,0,1)); zs=np.maximum(gaussian_filter(z,6.5)+2.2*snow,gaussian_filter(drift,5)); z2=z*(1-snow)+np.maximum(zs,z*.0)*snow; z2=np.maximum(z2,gaussian_filter(drift,5)); z2=gaussian_filter(z2,.8)
    gy,gx=np.gradient(z2,1/G); nz=1/np.sqrt(1+gx**2+gy**2); nx,ny=-gx*nz,-gy*nz
    L=np.array([-.62,.12,.77]);L/=np.linalg.norm(L); dif=np.clip(nx*L[0]+ny*L[1]+nz*L[2],0,1)
    # its own shadow
    sh=np.zeros((h,w)); 
    for s in range(1,60):
        t=s*2.2; sx=np.clip((np.arange(w)+L[0]*t*G/ .77*1).astype(int),0,w-1); sy=np.clip((np.arange(h)+L[1]*t*G/.77).astype(int),0,h-1)
        sh=np.maximum(sh,np.clip((z2[sy][:,sx]-(z2+t*1.0))/6,0,1))
    ao=np.clip(1-(gaussian_filter(z2,14)-z2)/26,.35,1.12)*np.clip(1-(gaussian_filter(z2,4)-z2)/9,.5,1.1)
    light=.34+.74*dif*(1-.72*gaussian_filter(sh,1.5)); light*=ao; light=np.maximum(light,snow*(.56+.3*dif))
    tint=fbm((h,w),22*G,rng,4); fine=fbm((h,w),3*G,rng,3)
    rock=np.stack([122+tint*20,127+tint*18,137+tint*15],-1)*(1+fine[...,None]*.22)*(.8+.2*crease[...,None])
    ice=np.stack([226+fine*6,236+fine*5,248+fine*4],-1); 
    alb=rock*(1-snow[...,None])+ice*snow[...,None]
    col=alb*np.clip(light,0,1.12)[...,None]; amb=np.array([.86,.97,1.2]); col*= (1-(1-np.clip(light,0,1))[...,None]*(1-amb)*.55)
    alpha=np.clip((env+.22+fbm((h,w),10*G,rng,4)*.07)/.17,0,1); alpha=np.where(z>3,1,alpha)
    # seen from the front and above: for each column, from the front row back, what shows over what is before it
    P=G; ph=int((2*my*SE+H*1.25*CE+20)*P); out=np.zeros((ph,w,4)); v=((y+my)*SE-z2*CE)*P+(H*1.25*CE+10)*P; hor=np.full(w,ph,int); cols=np.arange(w)
    tex=1+.34*fbm((ph,w),9*P,rng,5,.62)+.0; lay=fbm((ph,w),34*P,rng,5,.6)*26; yy=np.arange(ph)[:,None]/P+np.arange(w)[None]/P*.22+lay; tex*=1-.13*np.clip(1-np.abs((yy/8.5)%1-.5)*7,0,1); jn=(np.arange(w)[None]/P+fbm((ph,w),26*P,rng,5,.6)*30)/17; tex*=1-.12*np.clip(1-np.abs(jn%1-.5)*13,0,1)
    cliff=np.clip((.62-nz)/.35,0,1)*(1-snow)*(1-np.clip(foot*2,0,1))
    for r in range(h-1,-1,-1):
        t=np.clip(np.floor(v[r]).astype(int),0,ph-1); 
        for c in cols[t<hor]:
            out[t[c]:hor[c],c,:3]=col[r,c][None]*(1+(tex[t[c]:hor[c],c]-1)*cliff[r,c]*1.5)[:,None]; out[t[c]:hor[c],c,3]=alpha[r,c]*255; hor[c]=t[c]
    im=out.copy(); 
    foot_v=(my*SE)*P+(H*1.25*CE+10)*P         # the middle of its base
    A=im[...,3]; ys,xs=np.where(A>8); y0,y1,x0,x1=ys.min(),ys.max()+1,xs.min(),xs.max()+1
    I=Image.fromarray(np.clip(im,0,255).astype('uint8'),'RGBA')
    pm=Image.fromarray(np.clip(np.concatenate([im[...,:3]*A[...,None]/255,A[...,None]],-1),0,255).astype('uint8'),'RGBa').convert('RGBA').crop((x0,y0,x1,y1))
    s=(W or 1.9)/P; size=(round((x1-x0)*s),round((y1-y0)*s))
    pm=pm.convert('RGBa').resize(size,Image.LANCZOS).convert('RGBA')
    return pm,dict(w=size[0],h=size[1],wide=round((x1-x0)/P,1),ax=round((w/2-x0)/(x1-x0),3),up=round((y1-foot_v)/P,1),a=a,b=b)
if __name__=='__main__':
    import json
    D=sys.argv[1]; M={}
    for name,ar in dict(crag1=dict(a=112,b=56,H=150,seed=int(sys.argv[2]) if len(sys.argv)>2 else 4,cells=34,peaks=[(-.3,-.1,1,.8),(.42,.05,.72,.62)]),
                        crag2=dict(a=78,b=52,H=178,seed=11,cells=24,peaks=[(.05,-.1,1,.95),(-.5,.2,.5,.6)]),
                        crag3=dict(a=168,b=52,H=112,seed=23,cells=48,peaks=[(-.62,0,.8,.5),(-.05,-.1,1,.52),(.6,.1,.62,.5)])).items():
        im,m=crag(**ar); im.save(f'{D}/{name}.webp',quality=82,method=6); M[name]=m; print(name,m)
    json.dump(M,open(D+'/crags.json','w'))
    W=Image.new('RGB',(1500,520),(168,184,206)); x=10
    for n in M: i=Image.open(f'{D}/{n}.webp'); W.paste(i,(x,500-i.height),i); x+=i.width+20
    W.save('sheet.png')
