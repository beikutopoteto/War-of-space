"""kuwaitSouth の設計図データを、OSM・標高（SRTM 由来の terrarium タイル）・衛星写真の読み取りから作る。
出力: kuwaitSouth.js（data/terrain/ へ置く）と preview.png。座標は km、原点は盤の南西。
map x = (lon-47.5)*97.55-6, map y = (lat-28.45)*110.9-2。"""
import json,math,pickle,numpy as np
from scipy import ndimage
from PIL import Image
from geo import *

W,H,CELL=96,72,.4
COLS,ROWS=int(W/CELL),int(H/CELL)

# ---------- 標高 ----------
el=np.maximum(np.load(OSM+'elev_km.npy'),0)          # 0.1km, plot x 0..103 / y 78..0
el=ndimage.gaussian_filter(el,7)                     # 建物・タンクの凹凸を消す（約0.7km）
def elev(x,y):
    r=int(np.clip((78-(y+OY))*10,0,el.shape[0]-1));c=int(np.clip((x+OX)*10,0,el.shape[1]-1));return float(el[r,c])
GX0,GY0,GSTEP=-6,-2,1
GCOLS,GROWS=104,79
grid=[[int(round(elev(GX0+i*GSTEP,GY0+j*GSTEP))) for i in range(GCOLS)] for j in range(GROWS)]

# ---------- 海岸 ----------
cp=pickle.load(open(OSM+'coast.pkl','rb'))
main=cp['main']
# 盤の近く（y -6..78）。港の埠頭は景観の harbor で描くので、陸の線は岸壁の根元で通す。
near=[p for p in main if -6<p[1]<78 and p[0]>40]
near=[p for p in near if not (62.45<p[1]<65.65)]
port_line=[[58.15,62.45],[57.95,63.3],[57.75,64.2],[57.6,65.0],[57.55,65.65]]
# near は北→南の順か確かめて差し込む
if near[0][1]<near[-1][1]: near=near[::-1]
i=next(k for k,p in enumerate(near) if p[1]<62.45)
near=near[:i]+port_line[::-1]+near[i:]
coast=dp(near,.12)
coast=[r2(p) for p in coast]
sea=[[coast[0][0],84]]+coast+[[coast[-1][0],-12],[120,-12],[120,84]]
# 盤の外の景観: 湾全体の海岸線（粗く）
# 景観の海岸線: 盤から 40 km 以内は 0.6 km、その先は 2 km で間引く（海の色の計算が海岸線の点の数に比例して重い）
def near_board(p): return -40<p[0]<136 and -40<p[1]<112
wide=[];seg=[]
for p in main:
    if seg and near_board(seg[-1])!=near_board(p):
        wide+=dp(seg,.6 if near_board(seg[-1]) else 2.0)[:-1];seg=[seg[-1]]
    seg.append(p)
wide+=dp(seg,.6 if near_board(seg[-1]) else 2.0)
if wide[0][1]>wide[-1][1]: wide=wide[::-1]   # 南（サウジ）→ 北 → イラン
scen_coast=[r2(p,1) for p in wide]
# 盤の近く（y -6..78）は細かい海岸線（港の岸壁の根元を通る線）に差し替える。
idx=[k for k,p in enumerate(scen_coast) if -4<p[1]<78 and p[0]>40]
i0,i1=idx[0],idx[-1]
fine=coast[::-1] if coast[0][1]>coast[-1][1] else coast
scen_coast=scen_coast[:i0]+[p for p in fine if -4<p[1]<78]+scen_coast[i1+1:]
far=600
scen_sea=scen_coast+[[far,scen_coast[-1][1]],[far,-far],[scen_coast[0][0],-far]]
assert inside(90,40,scen_sea) and not inside(30,40,scen_sea), 'sea side'
def dedupe(pts,closed=False):
    out=[]
    for p in pts:
        if not out or p!=out[-1]: out.append(p)
    if closed and len(out)>1 and out[0]==out[-1]: out.pop()
    return out
islands=[dedupe([r2(p,1) for p in dp(r,1.0)],True) for r in cp['islands'] if abs(area(r))>4]
scen_coast=dedupe(scen_coast);coast=dedupe(coast)

# ---------- 作戦領域 ----------
board_ctl=[[22,72],[60,72],[96,72],[96,36],[96,0],[64,0],[34,0],[28.5,3.5],[25,12],[23.2,24],[22.5,36],[21.5,48],[21.8,60]]

# ---------- 道路 ----------
acc=pickle.load(open(OSM+'roads.pkl','rb'))
def R(i): return [list(p) for p in acc[i]['s']]
def clip_y(pts,ymin=-30,ymax=80): return [p for p in pts if ymin<=p[1]<=ymax]
roads=[]
def road(id,typ,pts): roads.append({'id':id,'type':typ,'points':[r2(p) for p in pts]})
def ori(pts,near):
    return pts if math.hypot(pts[0][0]-near[0],pts[0][1]-near[1])<=math.hypot(pts[-1][0]-near[0],pts[-1][1]-near[1]) else pts[::-1]
r40=clip_y(R(0),-4,72.6)
road('40号線','main',r40+R(7)[1:])
road('95号線（サウジ側）','main',ori(R(6),[81.6,7.3])+ori(R(2),[83.7,5.3])[1:])
road('30号線（ファハヒール高速道路）','main',clip_y(R(1),40,72.6))
route306=ori(R(3),[39.6,22.3])
# 306号線と市街の接点を共通頂点にして、見た目と経路の両方をつなぐ。
def junction306(y):
    a,b=route306[0],route306[1]
    return [round(a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]),2),y]
north306=junction306(38.69)
west306=junction306(34.61)
road('306号線','main',[route306[0],west306,north306,*route306[1:]])
road('ワフラ道路','main',ori(R(5),[42.9,16.1]))
road('309号線','main',ori(R(4),[42.9,16.1]))
road('西部幹線','main',ori(R(8),[39.5,22.2]))
road('サバ・アル・アハマド南東道路','main',[north306,*ori(R(9),[47.3,38.7])[1:]])
road('シュアイバ港アクセス道路','main',[[54.02,63.75],[55.2,63.9],[56.4,64.0],[57.5,64.05]])
road('サバ・アル・アハマド東道路','local',ori(R(11),[51.0,33.2]))
road('304号線（ミナー・アハマディ道路）','local',ori(R(14),[48.5,68.1]))
road('ブルガン油田道路','local',ori(R(70),[26.1,51.1])+[[35.6,56.3],[39.0,56.8],[40.8,59.0]]+ori(R(84),[43.1,61.5]))
road('ブルガン縦断道路','local',ori(R(49),[39.0,56.7]))
road('マグワ連絡道路','local',ori(R(81),[39.0,47.0])+[[48.4,47.4]]+ori(R(51),[51.1,47.3]))
road('ズール連絡路','local',ori(R(58),[71.1,30.5]))
road('キラン連絡路','local',R(23))
road('国境道路','local',ori(R(39),[40.6,6.8]))
# road('ワフラ農道','local',ori(R(50),[42.0,10.6])+ori(R(85),[55.7,10.0])[1:]+[[62.2,12.1]]+ori(R(22),[56.0,13.3])[3:] if False else ori(R(22),[56.0,13.3]))  （農園の中の道は書かない。ユーザー 2026-12-01）
# road('ワフラ南農道','local',ori(R(50),[42.0,10.6]))  （農園の中の道は書かない。ユーザー 2026-12-01）
# road('ワフラ南北農道','local',ori(R(25),[59.0,12.7]))  （農園の中の道は書かない。ユーザー 2026-12-01）

road('サバ・アル・アハマド市内道路','local',[[north306[0],north306[1]],[48.4,36.9],[49.6,35.0],[50.4,33.9],[51.0,33.2]])
road('ズール製油所道路','local',[[75.8,30.6],[75.7,28.8],[75.5,27.0]])

def round_road_corners(points, junctions):
    result=[points[0]]
    for a,b,c in zip(points,points[1:],points[2:]):
        if b in junctions:
            result.append(b)
            continue
        def toward(p):
            distance=math.dist(b,p)
            ratio=min(.42/distance,.35)
            return [b[i]+ratio*(p[i]-b[i]) for i in range(2)]
        start,end=toward(a),toward(c)
        for k in range(9):
            t=k/8
            result.append([(1-t)**2*start[i]+2*t*(1-t)*b[i]+t*t*end[i] for i in range(2)])
    return [*result,points[-1]]

# サバ・アル・アハマドの外周。北辺は既存の幹線を共用し、西と南は街区の縁を回る。
road('サバ・アル・アハマド外周道路','main',round_road_corners([
    north306,[46.80,37.60],[46.42,36.58],[45.84,34.61],
    [45.25,32.42],[45.88,31.92],[47.85,30.71],[49.53,30.25],
    [50.33,30.57],[51.30,31.72],[53.08,32.51],
],[[45.84,34.61],[50.33,30.57]]))
road('サバ・アル・アハマド外周道路（東）','main',[
    [54.73,32.48],[54.55,33.56],[54.46,34.28],[54.34,35.25],[54.18,37.45],[54.11,38.34],
])
road('サバ・アル・アハマド306号線連絡路','local',[west306,[45.84,34.61]])
road('サバ・アル・アハマド西連絡路','local',[[45.84,34.61],[47.18,34.49],[49.6,35.0]])
road('サバ・アル・アハマド南連絡路','local',[[50.33,30.57],[50.20,31.42],[50.4,33.9]])

road('サバ・アル・アハマド東街区連絡路','local',[
    [50.4,33.9],[52.15,33.85],[53.43,34.04],[54.46,34.28],
])
for r in roads:
    if r['id']=='306号線' or r['id'].startswith('サバ・アル・アハマド'):
        r['detail']=True

# 端点を近くの道へつなぐ（補給と経路の網を切らない）
def nearest_on(x,y,pts):
    best=(1e9,None)
    for i in range(len(pts)-1):
        a,b=pts[i],pts[i+1];dx,dy=b[0]-a[0],b[1]-a[1];L=dx*dx+dy*dy
        t=0 if L==0 else max(0,min(1,((x-a[0])*dx+(y-a[1])*dy)/L));q=[a[0]+t*dx,a[1]+t*dy]
        d=math.hypot(x-q[0],y-q[1])
        if d<best[0]: best=(d,q)
    return best
for r in roads:
    for end in (0,-1):
        x,y=r['points'][end];best=(1e9,None)
        for o in roads:
            if o is r: continue
            d,q=nearest_on(x,y,o['points'])
            if d<best[0]: best=(d,q)
        if 1e-6<best[0]<1.2: r['points'][end]=r2(best[1])

# ---------- 拠点 ----------
def on_road(x,y):
    best=(1e9,None)
    for r in roads:
        d,q=nearest_on(x,y,r['points'])
        if d<best[0]: best=(d,q)
    return r2(best[1])
SITES=[
 ('A','シュアイバ港','本営',56.4,64.0,4,'blue',[[54.6,62.2],[56.6,61.8],[58.25,62.3],[58.75,63.0],[58.75,65.4],[57.9,65.9],[55.6,66.0],[54.4,65.2]]),
 ('B','アハマディ丘陵','丘陵',51.85,60.4,3,'blue',[[49.2,58.2],[51.5,57.6],[53.4,58.6],[53.6,61.4],[52.6,63.2],[50.2,63.0],[48.9,61.0]]),
 ('C','ミナー・アブドラ','防衛線',58.4,56.1,3,'blue',[[56.1,53.0],[58.6,52.6],[60.3,54.2],[59.9,56.8],[58.3,58.0],[56.4,57.0]]),
 ('D','サバ・アル・アハマド','市街',47.3,38.7,3,'blue',[[45.2,36.4],[47.6,35.2],[50.6,35.6],[51.4,37.8],[49.6,40.0],[46.4,40.4],[44.9,38.6]]),
 ('E','アル・ワフラ','農園',42.9,16.1,3,'blue',[[40.4,14.4],[42.6,13.0],[45.6,13.2],[46.6,15.6],[45.0,17.6],[42.2,18.2],[40.4,16.8]]),
 ('F','アッ・ズール','前線',70.5,30.0,3,'blue',[[68.2,28.6],[70.4,27.4],[73.2,28.0],[73.6,30.6],[71.8,32.2],[69.0,31.8]]),
 ('G','アル・キラン','分岐',71.1,23.3,3,'orange',[[69.0,21.8],[71.2,20.8],[74.2,21.8],[74.4,24.2],[72.0,25.2],[69.4,24.6]]),
 ('H','ヌワイシーブ国境','本営',81.6,7.3,4,'orange',[[79.0,5.2],[81.2,4.4],[84.2,5.0],[84.6,7.6],[83.0,9.4],[80.0,9.2]]),
]
sites=[]
for id,name,role,x,y,rad,owner,areaP in SITES:
    x,y=on_road(x,y)
    sites.append({'id':id,'name':name,'x':x,'y':y,'area':areaP,'radiusKm':rad,'owner':owner,'role':role})
    assert inside(x,y,areaP),id

# ---------- 地表（見た目）と効果の地形 ----------
oil_burgan=[[33.3,56.1],[33.7,56.8],[38.9,56.7],[41.3,52.8],[41.8,49.5],[39.0,45.3],[38.3,45.6],[38.7,50.9],[37.9,54.3]]
oil_magwa=[[41.8,56.8],[39.8,68.5],[39.3,72],[46.6,72],[46.8,69.5],[44.3,60.8]]
# 衛星写真で黒い斑の油田の広がりは、OSM の区画より西へ広い（ブルガン本体）。
oil_burgan_wide=[[30.5,43.5],[34.0,41.8],[38.2,42.6],[41.6,46.4],[42.2,50.8],[41.4,55.2],[39.6,57.8],[35.6,58.6],[31.6,57.2],[29.8,52.2],[29.6,47.2]]
farms=[[41.3,7.1],[50,7.0],[58,7.4],[64.5,7.8],[67.8,9.6],[67.4,12.4],[64.8,14.6],[61.2,16.0],[58.6,17.2],[56.4,19.4],[53.2,19.9],[50.6,19.4],[47.6,17.8],[45.4,16.9],[43.1,14.4],[41.4,13.8]]
# 市街地・工場の地区。資料（標準地図・衛星写真・OSM の土地利用）で市街地・工場と決めた範囲を多角形で引き、中を建物で埋める。
r40pts=[p for p in roads[0]['points'] if 31.2<=p[1]<=52.0]
if r40pts[0][1]<r40pts[-1][1]: r40pts=r40pts[::-1]          # 北→南
cn=coast if coast[0][1]>coast[-1][1] else coast[::-1]         # 北→南
k0=next(i for i,p in enumerate(cn) if p[1]<=52.0)
k1=next(i for i,p in enumerate(cn) if p[0]>=80.0 and p[1]<31.5)   # ズールの岬
cstrip=cn[k0:k1+1][::-1]                                      # 岬→北
coastal_strip=[[round(x+.5,2),y] for x,y in r40pts]+[[71.2,31.1],[76.0,31.1],[79.8,31.0]]+[[round(x-.35,2),round(y-.2,2)] if y<31.6 else [round(x-.35,2),y] for x,y in cstrip]
DISTRICTS=[
 # id, 名前, 種類, 型, 段階, 街路の向き(rad または None), 多角形
 ('fahaheel','ファハヒール・マンガフ','urban','grid',2,1.62,[[53.0,64.7],[55.4,65.1],[57.16,65.8],[57.01,66.37],[56.67,67.05],[56.30,67.65],[56.03,68.82],[55.88,70.06],[56.22,72],[54.4,72],[54.09,70.51],[52.75,71.03],[52.6,68]]),
 ('ahmadi','アハマディ','urban','grid',1,1.3,[[46.6,66.0],[49.6,65.3],[52.2,65.6],[52.6,68],[52.75,71.03],[50.94,71.32],[49.47,71.18],[48.12,70.71],[46.85,70.58],[46.5,69]]),
 ('shuaiba-industry','シュアイバ工業地区・港','industrial','grid',1,1.76,[[53.4,59.4],[55.4,58.6],[57.2,59.3],[58.1,60.8],[58.15,62.45],[57.19,65.65],[55.4,65.1],[53.0,64.7]]),
 ('mina-abdullah-industry','ミナー・アブドラ工業地区','industrial','grid',1,1.2,[[50.0,54.1],[52.6,54.0],[54.9,55.3],[56.2,58.4],[55.4,58.6],[53.4,59.4],[53.4,61.6],[52.3,59.9],[51.3,60.0],[50.2,59.2]]),
 ('mina-abdullah-refinery','ミナー・アブドラ製油所','industrial','grid',1,1.95,[[56.2,58.4],[57.6,56.6],[59.4,55.8],[59.2,57.5],[58.7,59.4],[58.1,60.8],[57.2,59.3],[55.4,58.6]]),
 ('ali-sabah','アリー・サバーフ・アッサーレム','urban','grid',1,0.6,[[56.3,53.3],[57.6,52.9],[59.4,53.5],[59.9,54.2],[58.6,55.6],[57.4,56.6],[56.4,56.2]]),
 ('bnaider-zour-coast','ブナイデル〜ズールの沿岸工業帯','industrial','grid',1,1.95,coastal_strip),
 ('zour','ズール製油所・発電所','industrial','grid',1,0.0,[[71.2,25.4],[77.8,25.4],[80.2,26.4],[80.2,28.9],[76.6,29.2],[71.2,28.9]]),
 ('sabah-al-ahmad','サバ・アル・アハマド市','urban','grid',1,1.27,[[47.35,38.25],[50.0,38.25],[53.25,38.25],[53.2,37.2],[52.55,36.4],[52.1,35.3],[51.6,34.0],[51.0,32.6],[50.4,31.3],[49.6,30.6],[48.2,30.9],[46.9,31.7],[45.6,32.5],[46.2,34.5],[46.8,36.5]]),
 ('sabah-al-ahmad-east','サバ・アル・アハマド市（東の街区）','urban','grid',1,1.27,[[52.6,33.0],[53.8,33.2],[53.8,34.7],[52.6,34.6]]),
 ('khiran','キラン（サバ・アル・アハマド海上都市）','urban','grid',1,1.05,[[75.48,15.19],[77.25,14.33],[79.49,14.94],[79.78,15.87],[79.75,17.24],[79.96,18.82],[80.23,20.07],[80.06,21.52],[79.97,22.15],[80.19,24.05],[77.4,25.0],[74.6,23.4],[73.8,19.6],[74.93,17.03]]),
 ('wafra','アル・ワフラ','urban','grid',1,.47,[[43.3,13.9],[45.2,13.4],[46.6,14.6],[46.2,16.8],[44.4,17.2],[43.3,15.9]]),
]
# 町の外縁を回るゲーム用の道。既設道路が外周を担う区間は共用する。
def bypass_junction(road_id, near):
    route=next(r for r in roads if r['id']==road_id)
    line=route['points']
    _,i,point=min((dist,i,p) for i in range(len(line)-1)
                  for dist,p in [nearest_on(*near,line[i:i+2])])
    point=r2(point)
    if point not in line[i:i+2]:
        line.insert(i+1,point)
    route['detail']=True
    return point

def bypass(road_id, start, bends, end):
    points=[bypass_junction(*start),*bends,bypass_junction(*end)]
    road(road_id,'main',round_road_corners(points,[]))
    roads[-1]['detail']=True

bypass('アハマディ・ファハヒール外周道路',
       ('ブルガン油田道路',[47,66.34]),
       [[46.22,66.28],[46.05,67.51],[46.10,68.87],[46.45,70.30],
        [47.12,70.92],[48.48,71.18],[49.83,71.63],[51.15,71.63],
        [52.63,71.40],[53.35,71.14]],
       ('30号線（ファハヒール高速道路）',[54.21,70.27]))
bypass('ファハヒール・シュアイバ海岸側外周道路',
       ('30号線（ファハヒール高速道路）',[54.31,71.06]),
       [[54.97,71.17],[55.63,70.94],[56.02,70.48],[56.10,69.64],
        [56.21,68.69],[56.37,67.77],[56.70,67.18],[57.12,66.68],
        [57.35,66.02],[57.34,65.27],[57.42,64.60]],
       ('シュアイバ港アクセス道路',[57.50,64.05]))
bypass('アリー・サバーフ外周道路',
       ('40号線',[56.69,52.71]),
       [[57.27,52.52],[59.34,52.94],[60.12,53.55],[60.18,54.35],
        [59.64,55.2],[58.68,56.03]],
       ('30号線（ファハヒール高速道路）',[58.38,56.14]))
bypass('キラン外周道路',
       ('40号線',[75.47,13.49]),
       [[77.08,13.76],[79.30,14.29],[79.81,14.88],[80.07,15.94],[80.04,17.25],[80.25,18.75],[80.51,20.08],[80.37,21.11]],
       ('キラン連絡路',[80.19,21.86]))
bypass('アル・ワフラ外周道路',
       ('ワフラ道路',[42.94,16.07]),
       [[42.83,15.25],[42.88,14.12],[43.33,13.51],[44.34,13.16],
        [45.13,13.08],[45.93,13.33],[46.68,14.05],[47.03,14.92],
        [47.06,16.06],[46.93,17.26]],
       ('309号線',[46.84,17.94]))

BYPASS_LINKS={
    'ahmadi':['アハマディ・ファハヒール外周道路','304号線（ミナー・アハマディ道路）'],
    'fahaheel':['アハマディ・ファハヒール外周道路','30号線（ファハヒール高速道路）'],
    'ali-sabah':['アリー・サバーフ外周道路','40号線','30号線（ファハヒール高速道路）'],
    'khiran':['キラン外周道路','40号線','キラン連絡路'],
    'wafra':['アル・ワフラ外周道路','ワフラ道路','309号線'],
}
DAMAGE={'sabah-al-ahmad':1,'sabah-al-ahmad-east':1,'wafra':1,'khiran':2,'zour':1}
urban=[(n,p) for i,n,k,_,_,_,p in DISTRICTS if k=='urban']
industrial=[(n,p) for i,n,k,_,_,_,p in DISTRICTS if k=='industrial']+[('ブルガン集油所',[[32.4,37.2],[35.4,36.0],[36.2,38.2],[34.0,41.4],[32.4,41.2]])]
# 地区どうしが重ならないか（0.1 km の点で数える）
for a in range(len(DISTRICTS)):
    for b in range(a+1,len(DISTRICTS)):
        pa,pb=DISTRICTS[a][6],DISTRICTS[b][6];xs=[p[0] for p in pa];ys=[p[1] for p in pa];n=0
        for x in np.arange(min(xs),max(xs),.1):
            for y in np.arange(min(ys),max(ys),.1):
                if inside(x,y,pa) and inside(x,y,pb): n+=1
        if n>3: print('district overlap',DISTRICTS[a][0],DISTRICTS[b][0],round(n*.01,2),'km2')
khiran_lagoon=[[74.3,18.6],[75.6,18.0],[77.0,19.2],[78.4,22.4],[80.6,23.6],[81.2,24.8],[79.4,25.1],[76.8,24.4],[75.0,22.0]]

# セルの分類
cls=np.load(OSM+'cls.npz');E=cls['e'];S=cls['slope'];L=cls['L'];V=cls['V']
cells=[]
dense_board=[]
for i,a in enumerate(board_ctl):
    b=board_ctl[(i+1)%len(board_ctl)]
    for j in range(3): dense_board.append([round(a[0]+(b[0]-a[0])*j/3,3),round(a[1]+(b[1]-a[1])*j/3,3)])
def coastdist(x,y): return segdist(x,y,coast)
built=[p for _,p in urban]+[p for _,p in industrial]
counts={}
for r in range(ROWS):
    for c in range(COLS):
        x,y=(c+.5)*CELL,(r+.5)*CELL
        e=E[r,c];k='P'
        if any(inside(x,y,p) for p in built) or inside(x,y,farms): k='P'
        elif inside(x,y,khiran_lagoon): k='S'
        elif e<2.6 and x>60 and coastdist(x,y)<2.4: k='S'          # 海岸のサブカ（塩性の低地）
        elif S[r,c]>10.5 and e>35 and min(segdist(x,y,rd['points']) for rd in roads)>.6: k='M'   # 段丘の急な縁（道路の上には置かない）
        elif L[r,c]>199 and V[r,c]<12: k='D'                        # 明るく滑らかな砂の広がり
        cells.append(k);counts[k]=counts.get(k,0)+1
print('cells',counts)
# 小さな飛び地をならす（多数決）
g=np.array(cells).reshape(ROWS,COLS)
codes={'P':0,'D':1,'M':2,'S':3};inv='PDMS'
gi=np.vectorize(codes.get)(g)
def majority(a,keep):
    out=a.copy()
    for r in range(1,ROWS-1):
        for c in range(1,COLS-1):
            if a[r,c] in keep: continue
            w=a[r-1:r+2,c-1:c+2].ravel();vals,cnt=np.unique(w,return_counts=True)
            if cnt.max()>=6: out[r,c]=vals[cnt.argmax()]
    return out
gi=majority(gi,{})
gi=majority(gi,{})
cells=''.join(inv[v] for v in gi.ravel())
def rle(s):
    out=[];i=0
    while i<len(s):
        j=i
        while j<len(s) and s[j]==s[i]: j+=1
        out.append(f'{s[i]}{j-i}' if j-i>1 else s[i]);i=j
    return ''.join(out)
cells_rle=rle(cells)
print('rle',len(cells_rle),{k:cells.count(k) for k in 'PDMS'})

# ---------- 町 ----------
# 単独の町（地区の外）。中心は地図の道の上。
towns=[
 dict(id='shuaiba-port',name='シュアイバ港と工業地区',x=56.4,y=64.0,layout='grid',tier=1,count=46,facilities=['port','depot'],industrial=True,district='shuaiba-industry',angle=1.76,damage=0,why='港の裏の工業地区。本営 A と同じ位置'),
 dict(id='nuwaiseeb',name='ヌワイシーブ',x=82.4,y=6.2,layout='roadside',tier=0,count=12,damage=2,why='国境の検問所。降下の初日に落ちた'),
 dict(id='burgan-gc',name='ブルガン集油所',x=38.6,y=44.2,layout='roadside',tier=0,count=12,facilities=['depot'],damage=0,why='油田の集油所'),
]
for t in towns:
    if t.get('district'): continue
    q=on_road(t['x'],t['y']);dd=math.hypot(q[0]-t['x'],q[1]-t['y'])
    if dd>.3: t['x'],t['y']=q
# 農園の中の農家: 農道に沿って 2.6 km ごと
farm_roads=[r for r in roads if r['id'].startswith('ワフラ農道') or r['id'] in('ワフラ南農道','ワフラ南北農道')]
hamlets=[]
for r in farm_roads:
    pts=r['points'];acc_=0;nxt=1.2
    for i in range(len(pts)-1):
        a,b=pts[i],pts[i+1];L=math.hypot(b[0]-a[0],b[1]-a[1])
        while nxt<=acc_+L:
            t=(nxt-acc_)/L;x,y=a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t
            if inside(x,y,farms) and all(math.hypot(x-h[0],y-h[1])>2.0 for h in hamlets) and not inside(x,y,DISTRICTS[-1][6]): hamlets.append((x,y))
            nxt+=2.6
        acc_+=L
for k,(x,y) in enumerate(hamlets):
    towns.append(dict(id=f'wafra-farm-{k+1}',name='ワフラ農園の農家',x=round(x,2),y=round(y,2),layout='roadside',tier=0,count=8,damage=0,why='農道沿いの農家'))
# 地区は1つの町として埋める（区画に分けると道がつながらない。ユーザー 2026-12-01）。建物の数の枠は 面積 ÷ 1棟あたりの面積。
towns=[t for t in towns if not t.get('district')]
for did,name,kind,layout,tier,angle,poly in DISTRICTS:
    xs=[p[0] for p in poly];ys=[p[1] for p in poly];area_=0;inner=None
    for x in np.arange(min(xs),max(xs),.1):
        for y in np.arange(min(ys),max(ys),.1):
            if inside(x,y,poly) and not inside(x,y,sea):
                area_+=.01
                if inner is None or abs(x-sum(xs)/len(xs))+abs(y-sum(ys)/len(ys))<abs(inner[0]-sum(xs)/len(xs))+abs(inner[1]-sum(ys)/len(ys)): inner=(x,y)
    # 仮の景観密度。工業地区の棟数枠は従来の密度を使う。
    per=.032 if kind=='urban' else .14
    t=dict(id=did,name=name,x=round(inner[0],2),y=round(inner[1],2),layout='district',tier=tier,count=int(round(area_/per)),district=did,damage=DAMAGE.get(did,0))
    t['detail']={'landmarks':0 if kind=='industrial' else min(7,max(2,round(area_/6)))}
    if did=='sabah-al-ahmad':
        t['edgeLinks']=dict(north='サバ・アル・アハマド南東道路',south='サバ・アル・アハマド外周道路',maxKm=.44)
    if did=='sabah-al-ahmad-east':
        t['edgeLinks']=dict(south='サバ・アル・アハマド東道路',maxKm=.44)
    if did in BYPASS_LINKS:
        t['edgeLinks']=dict(north=BYPASS_LINKS[did],south=BYPASS_LINKS[did],maxKm=.65)
    if did in ('fahaheel','shuaiba-industry'):
        links=t.setdefault('edgeLinks',dict(maxKm=.65))
        links['local']=dict(south='ファハヒール・シュアイバ海岸側外周道路')
    if did=='wafra':
        t['edgeLinks']['local']=dict(north='309号線',south='アル・ワフラ外周道路')
    if did=='shuaiba-industry': t.update(id='shuaiba-port',x=56.4,y=64.0,facilities=['port','depot'])
    if angle is not None: t['angle']=angle
    if kind=='industrial': t['industrial']=True
    towns.append(t);print('district',did,round(area_,1),'km2',t['count'])
settlements=[]
for t in towns:
    s_={'type':'市街地','culture':'ME'};s_.update({k:v for k,v in t.items() if k!='why'});settlements.append(s_)
print('settlements',len(settlements),'buildings(枠)',sum(t['count'] for t in towns))
districts=[{'id':did,'name':name,'kind':kind,'polygon':poly} for did,name,kind,layout,tier,angle,poly in DISTRICTS]

# ---------- ヤシ（農園の中の不整形な林） ----------
rng=np.random.default_rng(29121)
palm_islands=[]
def blob(cx,cy,rx,ry,n=6):
    a0=rng.random()*6.28
    return [[round(cx+math.cos(a0+k*6.283/n)*rx*(.7+.5*rng.random()),2),round(cy+math.sin(a0+k*6.283/n)*ry*(.7+.5*rng.random()),2)] for k in range(n)]
tries=0
while len(palm_islands)<150 and tries<20000:
    tries+=1
    x=41+rng.random()*27;y=7+rng.random()*13
    if not inside(x,y,farms) or inside(x,y,DISTRICTS[-1][6]): continue
    if any(math.hypot(x-p[0][0],y-p[0][1])<.75 for p in palm_islands): continue
    q=on_road(x,y)
    if math.hypot(q[0]-x,q[1]-y)<.3: continue
    palm_islands.append(blob(x,y,.28+rng.random()*.3,.22+rng.random()*.26))
for cx,cy in [(52.8,33.6),(53.6,34.8),(57.2,36.2)]:
    palm_islands.append(blob(cx,cy,.4,.3))

# ---------- 水路（キランの潮汐水路） ----------
khiran_ch={'id':'khiran','name':'キランの潮汐水路','points':[[74.6,18.8],[75.1,21.0],[76.2,23.2],[78.0,24.3],[80.2,24.6],[81.5,24.3]],'widths':[.12,.16,.2,.24,.3,.36]}
# キラン連絡路と水路の交点に橋
def seg_inter(p1,p2,p3,p4):
    d=(p2[0]-p1[0])*(p4[1]-p3[1])-(p2[1]-p1[1])*(p4[0]-p3[0])
    if abs(d)<1e-12: return None
    t=((p3[0]-p1[0])*(p4[1]-p3[1])-(p3[1]-p1[1])*(p4[0]-p3[0]))/d;u=((p3[0]-p1[0])*(p2[1]-p1[1])-(p3[1]-p1[1])*(p2[0]-p1[0]))/d
    if 0<=t<=1 and 0<=u<=1: return [p1[0]+t*(p2[0]-p1[0]),p1[1]+t*(p2[1]-p1[1])]
bridges=[]
for r in roads:
    pts=r['points']
    for i in range(len(pts)-1):
        for j in range(len(khiran_ch['points'])-1):
            q=seg_inter(pts[i],pts[i+1],khiran_ch['points'][j],khiran_ch['points'][j+1])
            if q: bridges.append({'id':'khiran-'+str(len(bridges)+1),'river':'khiran','x':round(q[0],2),'y':round(q[1],2),'road':r['id']})
bridges=[b for i,b in enumerate(bridges) if all(math.hypot(b['x']-o['x'],b['y']-o['y'])>.4 for o in bridges[:i])]
print('bridges',bridges)
fords=[{'id':'khiran-ford','river':'khiran','x':75.0,'y':20.6,'widthKm':.3}]

# ---------- 港（大規模: 張り出し3本・一般用3/8） ----------
ang=math.atan2(65.65-62.45,57.55-58.15)   # 海岸線の向き（北向き）
harbor={
 'angle':round(ang,4),
 'quay':[[58.15,62.45],[58.7,62.5],[58.62,65.62],[57.55,65.65],[57.6,65.0],[57.75,64.2],[57.95,63.3]],
 'piers':[
  {'use':'container','from':[58.66,62.95],'to':[59.85,63.25],'widthKm':.26},
  {'use':'container','from':[58.64,63.95],'to':[59.55,64.1],'widthKm':.3},
  {'use':'general','from':[58.62,65.0],'to':[59.3,65.1],'widthKm':.26},
 ],
 'quayBerths':[
  {'use':'container','from':[58.7,62.55],'to':[58.68,63.6]},
  {'use':'container','from':[58.67,63.7],'to':[58.66,64.4]},
  {'use':'general','from':[58.65,64.6],'to':[58.63,65.55]},
 ],
 'warehouses':[[58.23,62.69,.20,.13],[58.06,63.40,.19,.12],[57.98,63.79,.23,.12],
               [57.87,64.34,.23,.13],[57.81,64.68,.23,.13],[57.73,65.04,.24,.13],[57.73,65.39,.24,.13]],
 'lanes':[[[57.5,64.05],[58.45,64.05],[58.45,62.7]],[[58.45,64.05],[58.42,65.45]]],
 'yards':[[58.26,63.05,4,5],[58.24,63.65,4,5],[58.20,64.36,4,5],
          [59.24,63.10,1,6,.247],[59.08,64.02,1,4,.163]],
 'cranes':[{'at':[58.60,62.68],'rotation':1.55,'scale':[.106,.145,.15]},
           {'at':[58.60,63.40],'rotation':1.55,'scale':[.106,.145,.15]},
           {'at':[58.58,63.69],'rotation':1.55,'scale':[.106,.145,.15]},
           {'at':[58.56,64.30],'rotation':1.55,'scale':[.106,.145,.15]}],
 'ferry':{'at':[59.25,65.1],'rotation':round(ang+math.pi/2,3),'queue':[[[58.0+.12*k,64.85],[58.0+.12*k,65.3]] for k in range(4)]},
 'detail':{
  # 仮の港内設備。道路と干渉する陸側の柵には、門の分だけ切れ目を残す。
  'fences':[[[58.23,62.53],[58.08,63.03],[57.86,63.90]],[[57.82,64.17],[57.67,64.87],[57.61,65.54],[57.96,65.55]],
            [[58.20,65.55],[58.57,65.53]]],
  'gates':[[[57.86,63.90],[57.82,64.17]],[[57.96,65.55],[58.20,65.55]]],
  'lights':[[58.39,62.67],[58.39,63.35],[58.35,63.90],[58.36,64.60],[58.22,65.42],
            [59.68,63.20],[59.42,64.08],[58.99,65.05]]
 }
}

# ---------- 景観 ----------
# ブルガンの既存の区画を使い、ゲーム用の仮の油井と小規模な集油設備を置く。
oil_pads=[]
for i,(x,y) in enumerate([(31.8,45.0),(33.5,43.8),(35.1,44.4),(36.5,43.5),(37.5,45.8),
                         (31.0,47.3),(33.2,47.6),(35.5,47.4),(37.5,48.4),(40.3,47.5),
                         (31.1,50.0),(33.3,50.1),(35.4,50.6),(37.4,51.3),(40.9,51.5),
                         (31.4,53.1),(33.1,53.4),(35.9,53.6),(37.7,55.1),(39.6,54.1),
                         (33.4,55.9),(35.3,56.7),(38.7,56.7)]):
    rx,ry=on_road(x,y)
    if inside(x,y,oil_burgan_wide) and math.hypot(x-rx,y-ry)>.36 and not any(inside(x,y,p) for _,p in urban+industrial):
        oil_pads.append({'x':x,'y':y,'angle':round(.15+(i%5)*.29,2),'kind':'station' if i in (6,18) else 'pump'})

wide=json.load(open(OSM+'wide.json'))['elements']
srd=[]
for c in chains([e['geometry'] for e in wide if e['type']=='way' and e['tags'].get('highway')=='motorway']):
    m=dp([G(g) for g in c],.8)
    L=sum(math.hypot(m[i+1][0]-m[i][0],m[i+1][1]-m[i][1]) for i in range(len(m)-1))
    if L<25: continue
    # 盤の中は地図の道路で描くので外の区間だけ
    piece=[]
    for p in m:
        if -2<p[0]<98 and -2<p[1]<74:
            if len(piece)>1: srd.append(piece)
            piece=[]
        else: piece.append(r2(p,1))
    if len(piece)>1: srd.append(piece)
# 重複（上下線）を間引く
kept=[]
for s in sorted(srd,key=len,reverse=True):
    if all(min(segdist(p[0],p[1],k) for k in kept)<1.2 for p in s[::2]) if kept else False: continue
    kept.append(s)
surfaces=[]
for e in wide:
    if e['type']=='way' and e['tags'].get('landuse')=='residential':
        m=dp([G(g) for g in e['geometry']],.5)
        if len(m)>=4 and abs(area(m))>2 and not (0<m[0][0]<96 and 0<m[0][1]<72): surfaces.append({'polygon':[r2(p,1) for p in m],'color':'#a39a85'})
scen_settlements=[]
for name,lat,lon,seed in [('クウェート市',29.3697,47.9783,29151),('ジャフラ',29.3375,47.6581,29152),('アル・ハフジ',28.4225,48.4928,29153),('ファオ',29.9744,48.4718,29154),('アバダン',30.3636,48.2591,29155),('ハールク島',29.2452,50.3117,29156),('バンダル・デイラム',30.0529,50.1625,29157),('アブ・ハリーファ',29.125,48.123,29158)]:
    x,y=P(lat,lon);scen_settlements.append({'name':name,'x':round(x,1),'y':round(y,1),'angle':round(rng.random()-.5,2),'seed':seed})

# ファハヒールの北へ、同じ向きの街路を続ける。盤外は景観専用。
north_district={
    'id':'fahaheel-north-scenery','angle':1.62,'tier':2,'count':240,'detail':{'landmarks':2},
    'polygon':[[54.4,71.96],[56.63,71.96],[56.36,73.25],[55.98,74.47],
               [55.69,75.44],[54.76,75.82],[53.84,75.41],[53.91,74.45],[54.16,73.54]]
}
north_trunk=[[54.31,71.06],[54.50,72.53],[54.60,73.73],[54.72,74.86],[54.73,75.9],[54.52,77.15]]
surfaces.append({'polygon':north_district['polygon'],'color':'#a39a85'})
scen_settlements=[s for s in scen_settlements if s['name']!='アブ・ハリーファ']

d={
 'meta':{'id':'kuwaitSouth','name':'クウェート南部（サウジ国境〜シュアイバ港）','location':'クウェート南部 アハマディ・ブルガン・サバ・アル・アハマド・アル・ワフラ・アル・キラン〜ヌワイシーブ国境',
  'latitude':28.8,'longitude':48.1,'origin':{'lat':round(28.45+OY/110.9,4),'lon':round(47.5+OX/97.55,4),'kmPerDegLon':97.55,'kmPerDegLat':110.9},
  'widthKm':W,'heightKm':H,'cellKm':CELL,'elevationExaggeration':5,'seed':29101,'seaLevelM':0,
  'terrainTypes':['乾いた砂礫の海岸平野','西へ上る砂漠の段丘'],
  'townMix':'港と湾岸は盤目、古い社宅町と農園の町は自然都市、国境と海辺は道沿い',
  'sources':['OpenStreetMap（道路・海岸線・地名・土地利用、2026-12-01 取得）','標高: AWS Terrain Tiles（SRTM ほか）','衛星写真: Esri World Imagery（目視で読み取り）']},
 'height':{'grid':{'x0':GX0,'y0':GY0,'stepKm':GSTEP,'cols':GCOLS,'rows':GROWS,'m':[v for row in grid for v in row]},'baseM':4,'interpolationRadiusKm':10,'noiseM':.15,'points':[]},
 'water':{'coastDistanceMode':'segment','coast':coast,'sea':sea,'rivers':[khiran_ch],'ponds':[],
  'deepChannel':{'name':'クウェート南部沿岸の航路（撤退船団）','points':[[94.5,1.0],[91.4,12.0],[87.4,24.0],[80.6,35.0],[75.6,45.0],[67.8,55.0],[61.6,63.6]],'widthKm':1.0}},
 'display':{'board':dense_board,'units':[]},
}
d['scenery']={'marginKm':160,'meshStepKm':8,'smoothTerritory':True,'surfaceBlendKm':.8,
 'harbor':harbor,'oilPads':oil_pads,'coast':scen_coast,'sea':scen_sea,'farLand':islands,'farRidges':[],
 'settlements':scen_settlements,'roads':kept,'surfaces':surfaces,
 'districts':[north_district],'detailRoads':[north_trunk]}
d['surface']=[
 {'id':'wafra-farms','type':'field','as':'平地','plotCells':1,'polygon':farms},
 *[{'id':'urban-'+str(i),'name':n,'type':'urban','as':'平地','polygon':p} for i,(n,p) in enumerate(urban)],
 *[{'id':'industrial-'+str(i),'name':n,'type':'industrial','as':'平地','color':'#a39e92','polygon':p} for i,(n,p) in enumerate(industrial)],
 {'id':'oilfield-burgan','name':'ブルガン油田','type':'oilfield','as':'平地','color':'#a29579','polygon':oil_burgan_wide},
 {'id':'oilfield-magwa','name':'マグワ・アハマディ油田','type':'oilfield','as':'平地','color':'#a69a7e','polygon':oil_magwa},
 {'id':'khiran-lagoon','name':'キランの潟','type':'sabkha','as':'沼地','color':'#9aa58e','polygon':khiran_lagoon},
 {'id':'sabkha','type':'sabkha','as':'沼地','color':'#cbc2a8','cellPalette':True,'polygon':[[0,0],[96,0],[96,72],[0,72]]},
 {'id':'sand','type':'sand','as':'砂漠','color':'#d5c39c','cellPalette':True,'polygon':[[0,0],[96,0],[96,72],[0,72]]},
 {'id':'scarp','type':'rock','as':'山岳','color':'#a8977c','cellPalette':True,'polygon':[[0,0],[96,0],[96,72],[0,72]]},
 {'id':'plains-gravel','type':'gravel','as':'平地','cellPalette':True,'polygon':[[0,0],[96,0],[96,72],[0,72]]},
]
d['objects']={
 'forest':{'type':'森林','kind':'palm','species':['ナツメヤシ'],'seed':29121,'count':5800,'renderFactor':.55,'roadClearanceKm':.3,'terraceMaxYKm':72,'avoidWater':True,'islandShare':1,'minSpacingKm':.09,'bands':[],'islands':[{'polygon':p} for p in palm_islands]},
 'shrubs':{'type':'低木','species':['乾燥低木','タマリスク','サバクヨモギ'],'seed':29131,'count':1400,'renderCount':1000,'varied':True,'lobeMin':3,'lobeMax':4,'geometryDetail':0,'clusterKm':2.6,'roadClearanceKm':.2,'terraceMaxYKm':72,
   'zones':[{'id':'wadi-west','kind':'steppe','polygon':[[22,20],[34,20],[36,44],[28,58],[22,58]],'density':.22},
            {'id':'coastal-plain','kind':'steppe','polygon':[[56,26],[70,24],[74,36],[64,46],[56,44]],'density':.2},
            {'id':'farm-edge','kind':'steppe','polygon':[[38,4],[70,6],[70,20],[56,22],[40,20]],'density':.2},
            {'id':'sabkha-verge','kind':'salt','polygon':[[72,8],[86,4],[86,14],[82,26],[74,26]],'density':.3}]},
 'reeds':{'seed':29141,'count':160,'coverIds':['khiran-lagoon'],'roadClearanceKm':.2},
 'districts':districts,
 'settlements':settlements,
 'roads':roads,'bridges':bridges,'fords':fords,
}
d['sites']=sites
json.dump(d,open('kuwaitSouth.json','w'),ensure_ascii=False)
pickle.dump({'d':d,'cells':cells},open('design.pkl','wb'))
print('roads',len(roads),sum(len(r['points']) for r in roads),'coast',len(coast),'scen coast',len(scen_coast),'islands',len(islands),'srd',len(kept),'surfaces',len(surfaces))

# ---------- JS へ書き出す ----------
def js(v): return json.dumps(v,ensure_ascii=False,separators=(',',':'))
dd=dict(d);terrain_note='平地 P・砂漠 D・山岳 M・沼地 S の連長圧縮（南の行から、西→東）'
head="""/* 第二章 第1節「ホルムズ撤退」地形：クウェート南部（サウジ国境〜シュアイバ港）。
   設計図は docs/terrain/kuwaitSouth.md。実在の道路・海岸線・標高から作った（作り方は設計図の「資料」）。
   初回参照時に生成。戦闘規則は data/ground-rules.js。 */
(function(){
 let cached;
 Object.defineProperty(window.WOS_TERRAIN,'kuwaitSouth',{enumerable:true,get(){return cached||(cached=create());}});
 function create(){
"""
body=[]
for k in ['meta','height','water','display','scenery','surface','objects','sites']:
    body.append(f"  const {k}={js(dd[k])};")
body.append("  // "+terrain_note)
body.append(f"  const cellsRle={js(cells_rle)};")
body.append("""  const d={meta,height,water,display,scenery,surface,objects,sites};
  // 地区の多角形（clip）を渡す。街路と建物をこの範囲に収める。
  for(const s of objects.settlements){const district=s.district&&objects.districts.find(v=>v.id===s.district);if(district)Object.defineProperty(s,'clip',{value:district.polygon});}  // 数え上げない欄（JSON・複製に出さない）
  const cols=240,rows=180,cells=Array(cols*rows).fill(null),kinds={P:'平地',D:'砂漠',M:'山岳',S:'沼地'};
  function inside(x,y,p){let hit=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}
  let i=0;for(const [,k,n] of cellsRle.matchAll(/([PDMS])(\\d*)/g)){const kind=kinds[k];for(let j=0;j<(n?+n:1);j++,i++){const x=(i%cols+.5)*.4,y=(Math.floor(i/cols)+.5)*.4;if(inside(x,y,display.board)&&!inside(x,y,water.sea))cells[i]=kind;}}
  d.terrain={cols,rows,cells};
  return d;
 }
})();
""")
open('kuwaitSouth.js','w').write(head+'\n'.join(body))
print('js bytes',len(head+'\n'.join(body)))
