import pickle,numpy as np,matplotlib,sys
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
for f in ['/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc','/System/Library/Fonts/Hiragino Sans GB.ttc']:
    try: fm.fontManager.addfont(f);plt.rcParams['font.family']=fm.FontProperties(fname=f).get_name();break
    except Exception: pass
z=pickle.load(open('design.pkl','rb'));d=z['d'];cells=z['cells']
col={'P':(.73,.68,.55),'D':(.84,.76,.61),'M':(.55,.47,.40),'S':(.62,.66,.58)}
img=np.array([col[c] for c in cells]).reshape(180,240,3)[::-1]
fig,ax=plt.subplots(figsize=(19,14.5))
ax.imshow(img,extent=[0,96,0,72])
g=d['height']['grid'];m=np.array(g['m']).reshape(g['rows'],g['cols'])
xs=np.arange(g['cols'])*g['stepKm']+g['x0'];ys=np.arange(g['rows'])*g['stepKm']+g['y0']
cs=ax.contour(xs,ys,m,levels=range(10,260,10),colors='k',linewidths=.35,alpha=.5);ax.clabel(cs,fontsize=6,fmt='%d')
sea=np.array(d['water']['sea']);ax.fill(sea[:,0],sea[:,1],color='#1d4a63')
for s in d['surface']:
    if s['type'] in('urban','industrial','field','oilfield'):
        p=np.array(s['polygon']);ax.fill(p[:,0],p[:,1],alpha=.35,color={'urban':'#8a7f70','industrial':'#6f7a85','field':'#5c7a3c','oilfield':'#5a4a3a'}[s['type']])
for isl in d['objects']['forest']['islands']:
    p=np.array(isl['polygon']);ax.fill(p[:,0],p[:,1],color='#2f5a3a')
for r in d['objects']['roads']:
    p=np.array(r['points']);ax.plot(p[:,0],p[:,1],'-',color='#f4efe2' if r['type']=='main' else '#d9cfb6',lw=2.4 if r['type']=='main' else 1.3)
for rv in d['water']['rivers']:
    p=np.array(rv['points']);ax.plot(p[:,0],p[:,1],'-',color='#2b6f8a',lw=2)
h=d['scenery']['harbor'];p=np.array(h['quay']);ax.fill(p[:,0],p[:,1],color='#999386')
for pr in h['piers']: ax.plot([pr['from'][0],pr['to'][0]],[pr['from'][1],pr['to'][1]],color='#999386',lw=3)
for t in d['objects']['settlements']:
    ax.plot(t['x'],t['y'],'s',color='#444',ms=3+2*t['tier']);ax.text(t['x']+.4,t['y']-.9,t['name'],fontsize=7,color='#222')
for s in d['sites']:
    p=np.array(s['area']+[s['area'][0]]);c='#3b8bd9' if s['owner']=='blue' else '#e0703a'
    ax.plot(p[:,0],p[:,1],'-',color=c,lw=1.8);ax.text(s['x'],s['y']+.6,s['id']+' '+s['name'],fontsize=10,weight='bold',color=c,ha='center')
b=np.array(d['display']['board']+[d['display']['board'][0]]);ax.plot(b[:,0],b[:,1],'--',color='#69c9ff',lw=1.4)
dc=np.array(d['water']['deepChannel']['points']);ax.plot(dc[:,0],dc[:,1],':',color='#9fe',lw=1.5)
ax.set_xlim(-1,97);ax.set_ylim(-1,73);ax.set_xticks(range(0,97,4));ax.set_yticks(range(0,73,4));ax.grid(alpha=.15)
plt.savefig(sys.argv[1] if len(sys.argv)>1 else 'preview.png',dpi=62,bbox_inches='tight')
