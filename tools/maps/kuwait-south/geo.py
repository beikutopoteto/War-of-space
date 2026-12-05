import json,math
OSM=__import__('os').path.join(__import__('os').path.dirname(__file__),'data')+'/'
OX,OY=6,2
def P(lat,lon): return ((lon-47.5)*97.55-OX,(lat-28.45)*110.9-OY)
def G(g): return P(g['lat'],g['lon'])
def dp(pts,tol):
    if len(pts)<3: return pts
    a,b=pts[0],pts[-1];dx,dy=b[0]-a[0],b[1]-a[1];L=math.hypot(dx,dy)
    best,bi=0,0
    for i in range(1,len(pts)-1):
        p=pts[i]
        d=abs(dy*(p[0]-a[0])-dx*(p[1]-a[1]))/L if L>1e-9 else math.hypot(p[0]-a[0],p[1]-a[1])
        if d>best: best,bi=d,i
    if best>tol: return dp(pts[:bi+1],tol)[:-1]+dp(pts[bi:],tol)
    return [a,b]
def chains(ways):
    """ways: list of coordinate lists (lat/lon dict). join by shared endpoints (node equality by rounded coords)."""
    key=lambda g:(round(g['lat'],7),round(g['lon'],7))
    segs=[list(w) for w in ways]
    out=[]
    by_start={}
    for i,s in enumerate(segs): by_start.setdefault(key(s[0]),[]).append(i)
    used=set()
    by_end={}
    for i,s in enumerate(segs): by_end.setdefault(key(s[-1]),[]).append(i)
    for i,s in enumerate(segs):
        if i in used: continue
        used.add(i);c=list(s)
        while True:
            nx=[j for j in by_start.get(key(c[-1]),[]) if j not in used]
            if not nx: break
            used.add(nx[0]);c+=segs[nx[0]][1:]
        while True:
            pv=[j for j in by_end.get(key(c[0]),[]) if j not in used]
            if not pv: break
            used.add(pv[0]);c=segs[pv[0]][:-1]+c
        out.append(c)
    return out
def area(poly):
    return sum(poly[i][0]*poly[(i+1)%len(poly)][1]-poly[(i+1)%len(poly)][0]*poly[i][1] for i in range(len(poly)))/2
def inside(x,y,poly):
    hit=False;j=len(poly)-1
    for i in range(len(poly)):
        a,b=poly[i],poly[j]
        if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]: hit=not hit
        j=i
    return hit
def segdist(x,y,pts):
    best=1e9
    for i in range(len(pts)-1):
        a,b=pts[i],pts[i+1];dx,dy=b[0]-a[0],b[1]-a[1];L=dx*dx+dy*dy
        t=0 if L==0 else max(0,min(1,((x-a[0])*dx+(y-a[1])*dy)/L))
        best=min(best,math.hypot(x-a[0]-t*dx,y-a[1]-t*dy))
    return best
def r2(p,n=2): return [round(p[0],n),round(p[1],n)]
