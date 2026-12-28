"""Draws aerial views of the Aveiro salt pans. No external images."""
import numpy as np, cv2, sys
rng=np.random.default_rng
def noise(h,w,scale,seed,octs=4):
    r=rng(seed);out=np.zeros((h,w),np.float32);a=1;t=0
    for o in range(octs):
        s=max(scale/2**o,2);g=r.random((int(h/s)+4,int(w/s)+4),dtype=np.float32)
        big=cv2.resize(g,(int(g.shape[1]*s),int(g.shape[0]*s)),interpolation=cv2.INTER_CUBIC)
        out+=a*big[:h,:w];t+=a;a*=.5
    return out/t
C=dict(deep=(16,50,57),lag=(35,82,86),jade=(103,150,140),mint=(168,198,187),rose=(203,143,143),crim=(140,48,66),blush=(224,190,184),salt=(236,238,234),mud=(120,112,98))
def split(x,y,w,h,mn,r,out):
    if (w<mn*1.9 and h<mn*1.5) or (r.random()<.10 and w<mn*3): out.append((x,y,w,h));return
    if w/h>1.15: c=w*r.uniform(.34,.66);split(x,y,c,h,mn,r,out);split(x+c,y,w-c,h,mn,r,out)
    else: c=h*r.uniform(.36,.64);split(x,y,w,c,mn,r,out);split(x,y+c,w,h-c,mn,r,out)
def scene(W,H,seed,big=None,bigc='deep',pal=None,mn=230,ang=-9,q=1.0,name='x'):
    r=rng(seed);yy,xx=np.mgrid[0:H,0:W].astype(np.float32);a=np.deg2rad(ang);cx,cy=W/2,H/2
    n1=noise(H,W,170,seed+1);n2=noise(H,W,26,seed+2,3);fine=r.random((H,W),dtype=np.float32);n3=noise(H,W,420,seed+3,3)
    u=(xx-cx)*np.cos(a)+(yy-cy)*np.sin(a)+cx+(n1-.5)*16+(n2-.5)*7
    v=-(xx-cx)*np.sin(a)+(yy-cy)*np.cos(a)+cy+(n1[::-1]-.5)*16+(n2[:,::-1]-.5)*7
    m=max(W,H)*.35;R=[]
    if big:
        bx,by,bw,bh=[k*s for k,s in zip(big,(W,H,W,H))]
        R.append((bx,by,bw,bh,bigc))
        for x0,y0,w0,h0 in((-m,-m,W+2*m,by+m),(-m,by+bh,W+2*m,H-by-bh+m),(-m,by,bx+m,bh),(bx+bw,by,W-bx-bw+m,bh)):
            if w0>40 and h0>40:
                o=[];split(x0,y0,w0,h0,mn,r,o);R+=[(*t,None) for t in o]
    else:
        o=[];split(-m,-m,W+2*m,H+2*m,mn,r,o);R=[(*t,None) for t in o]
    img=np.empty((H,W,3),np.float32);img[:]=C['mud'];img*= (0.86+.28*n2)[...,None]
    pal=pal or ['lag','jade','jade','mint','rose','crim','blush','salt','salt','deep']
    prev=None
    for x,y,w,h,c in R:
        c2=c or r.choice([p for p in pal if p!=prev]);prev=c2
        g=float(r.uniform(5,9))
        d=np.minimum(np.minimum(u-x,x+w-u),np.minimum(v-y,y+h-v))-g
        k=d>-1.5
        if not k.any(): continue
        dd=d[k];base=np.array(C[c2],np.float32);sh=np.array(C[r.choice(['mint','salt','jade'])],np.float32)
        t=n3[k];col=base*(.80+.40*t)[:,None]
        mix=np.clip((n1[k]-.56)*2.2,0,1)*(.10 if c else .42);col=col*(1-mix)[:,None]+sh*mix[:,None]
        if c2=='salt':
            col=np.array(C['salt'],np.float32)*(.86+.12*n2[k]+.07*fine[k])[:,None]
            rake=.5+.5*np.sin((u[k] if w>h else v[k])/5.5+n1[k]*5);col*=(.965+.035*rake)[:,None]
        else: # wind on the water, and salt crust that grows from the banks
            rip=np.sin((u[k]*.32+v[k]*.95)/3.1+n1[k]*22);col+=(rip*2.2*n3[k])[:,None]
            crust=np.clip(1-dd/(16+70*n1[k]),0,1)*np.clip((n2[k]*.75+fine[k]*.45-.40)*3.6,0,1)*(.45 if c else .95)
            col=col*(1-crust)[:,None]+np.array([240,241,237])*crust[:,None]
        edge=np.clip(1-dd/7,0,1)*.36;col*=(1-edge)[:,None]
        al=np.clip(dd+1.5,0,2)[:,None]/2;img[k]=img[k]*(1-al)+col*al
    # heaps of salt with their shadow, on the banks of the pans
    for x,y,w,h,c in R:
        if c or r.random()>.42 or w<mn*.8: continue
        for i in range(int(r.integers(3,7))):
            uu=x+18;vv=y+34+i*30*q
            if vv>y+h-25: break
            px=(uu-cx)*np.cos(a)-(vv-cy)*np.sin(a)+cx;py=(uu-cx)*np.sin(a)+(vv-cy)*np.cos(a)+cy;rad=10.5*q
            if not(30<px<W-30 and 30<py<H-30): continue
            x0,x1,y0,y1=int(px-30),int(px+30),int(py-30),int(py+30);X=xx[y0:y1,x0:x1];Y=yy[y0:y1,x0:x1]
            s=np.zeros((60,60),np.float32);cv2.fillPoly(s,[np.array([[30-rad*.7,30-rad*.7],[30+rad*2,30+rad*1.1],[30-rad*.7,30+rad*.7]],np.int32)],1,cv2.LINE_AA)
            s=cv2.GaussianBlur(s,(0,0),1.2)[...,None]*.5;P=img[y0:y1,x0:x1];P*=1-s
            D=np.hypot(X-px,Y-py);cov=np.clip(rad-D,0,1)[...,None];lit=1.0-.17*np.clip(((X-px)+(Y-py))/rad*.8,-.3,1)
            P[:]=P*(1-cov)+np.array([250,250,246])*lit[...,None]*cov
    img+=((fine-.5)*5)[...,None]
    light=1.05-.13*(xx/W*.4+yy/H*.6);img*=light[...,None]
    cv2.imwrite(f'example/static/img/{name}.webp',np.clip(img,0,255).astype(np.uint8)[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,74])
scene(2200,1300,12,(-.34,.03,.86,1.2),name='hero',mn=210)
scene(900,1300,31,(-.4,.27,1.9,1.1),name='hero-m',mn=170)
P=[('avaliacao',5,['deep','lag','jade','mint']),('limpeza',8,['salt','salt','mint','jade']),('peeling',14,['blush','rose','salt','crim']),('microagulhamento',22,['jade','mint','lag','salt']),('radiofrequencia',27,['crim','rose','blush','deep']),('laser',35,['rose','salt','jade','deep'])]
for n,s,p in P: scene(1000,760,s,pal=p,mn=215,name='t-'+n,ang=-14)
scene(1800,620,44,pal=['jade','mint','salt','lag','rose','blush'],mn=190,name='faixa')
