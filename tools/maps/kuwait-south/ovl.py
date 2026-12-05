import numpy as np,matplotlib,json,sys
matplotlib.use('Agg');import matplotlib.pyplot as plt
from PIL import Image
name,x0,x1,y0,y1=sys.argv[1],*map(float,sys.argv[2:6])
img=np.asarray(Image.open(name+'.png'))
fig,ax=plt.subplots(figsize=(16,16*(y1-y0)/(x1-x0)));ax.imshow(img,extent=[x0,x1,y0,y1])
d=json.load(open('kuwaitSouth.json'))
for r in d['objects']['roads']:
    p=np.array(r['points']);ax.plot(p[:,0],p[:,1],'-',color='r' if r['type']=='main' else 'orange',lw=1)
for dd in d['objects']['districts']:
    p=np.array(dd['polygon']+[dd['polygon'][0]]);ax.plot(p[:,0],p[:,1],'--',color='c' if dd['kind']=='urban' else 'm',lw=1.5)
ax.set_xlim(x0,x1);ax.set_ylim(y0,y1);ax.set_xticks(np.arange(x0,x1+.1,1));ax.set_yticks(np.arange(y0,y1+.1,1));ax.grid(color='w',alpha=.3,lw=.5);ax.tick_params(labelsize=7)
plt.savefig(name+'_view.png',dpi=60,bbox_inches='tight')
