import pickle,numpy as np,matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from PIL import Image
O='/private/tmp/claude-501/-Users-bpoteto-Desktop-----/19da5eed-3029-4d09-a5e8-57855673ed38/scratchpad/osm/'
img=np.asarray(Image.open(O+'sat_km.png'))
acc=pickle.load(open('roads.pkl','rb'))
fig,ax=plt.subplots(figsize=(20,15))
ax.imshow(img,extent=[-6,97,-2,76])
cols=['r','orange','yellow','cyan','magenta']
for i,a in enumerate(acc):
    xs,ys=zip(*a['s']);ax.plot(xs,ys,'-',color=cols[a['rank']],lw=1.6)
    m=a['s'][len(a['s'])//2];ax.text(m[0],m[1],str(i),color='w',fontsize=9,weight='bold')
ax.set_xlim(-2,98);ax.set_ylim(-4,76);ax.set_xticks(range(0,97,4));ax.set_yticks(range(0,73,4));ax.grid(alpha=.3)
plt.savefig('roads_preview.png',dpi=65,bbox_inches='tight')
