import json,math
from geo import *
def build_roads():
    d=json.load(open(OSM+'base.json'))['elements']
    d=d+json.load(open(OSM+'minor.json'))['elements']
    ways=[e for e in d if e['type']=='way' and 'geometry' in e and e.get('tags',{}).get('highway') in('motorway','trunk','primary','secondary','tertiary','unclassified')]
    rank={'motorway':0,'trunk':1,'primary':2,'secondary':3,'tertiary':4,'unclassified':4}
    # chain per (class, ref/name) group to get long lines
    groups={}
    for e in ways:
        t=e['tags'];k=(rank[t['highway']],t.get('ref') or t.get('name') or '-')
        groups.setdefault(k,[]).append(e['geometry'])
    lines=[]
    for k,gs in groups.items():
        for c in chains(gs):
            m=[G(g) for g in c]
            L=sum(math.hypot(m[i+1][0]-m[i][0],m[i+1][1]-m[i][1]) for i in range(len(m)-1))
            lines.append({'rank':k[0],'ref':k[1],'pts':m,'L':L})
    lines.sort(key=lambda l:(l['rank'],-l['L']))
    acc=[]
    def near_frac(pts,tol):
        n=0;s=0
        # sample every ~.2km
        for i in range(len(pts)-1):
            a,b=pts[i],pts[i+1];seg=math.hypot(b[0]-a[0],b[1]-a[1]);k=max(1,int(seg/.2))
            for j in range(k):
                x=a[0]+(b[0]-a[0])*j/k;y=a[1]+(b[1]-a[1])*j/k;s+=1
                if any(segdist(x,y,o['s'])<tol for o in acc if o['bb'][0]-tol<=x<=o['bb'][2]+tol and o['bb'][1]-tol<=y<=o['bb'][3]+tol): n+=1
        return n/max(s,1)
    for l in lines:
        minL={0:1.5,1:1.5,2:2.5,3:3.0,4:6.0}[l['rank']]
        if l['L']<minL: continue
        s=dp(l['pts'],.08)
        if near_frac(s,.35)>.6: continue
        xs=[p[0] for p in s];ys=[p[1] for p in s]
        acc.append({**l,'s':s,'bb':(min(xs),min(ys),max(xs),max(ys))})
    return acc
if __name__=='__main__':
    import pickle
    acc=build_roads();pickle.dump(acc,open('roads.pkl','wb'))
    print(len(acc),sum(len(a['s']) for a in acc))
    for a in acc[:60]: print(a['rank'],a['ref'],round(a['L'],1),len(a['s']),r2(a['s'][0],1),r2(a['s'][-1],1))
