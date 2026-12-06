import math,urllib.request,os,time,sys,numpy as np
from PIL import Image
OX,OY=6,2
def tile(lat,lon,z):
    n=2**z;return (lon+180)/360*n,(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
def fetch(url,path):
    if os.path.exists(path) and os.path.getsize(path)>100:return
    for i in range(4):
        try:
            req=urllib.request.Request(url,headers={'User-Agent':'terrain-sketch/1.0'});open(path,'wb').write(urllib.request.urlopen(req,timeout=40).read());return
        except Exception as e: time.sleep(2)
    raise SystemExit('fail')
def region(name,x0,x1,y0,y1,z,res=.02):
    lat0=(y0+OY)/110.9+28.45;lat1=(y1+OY)/110.9+28.45;lon0=(x0+OX)/97.55+47.5;lon1=(x1+OX)/97.55+47.5
    tx0,ty0=tile(lat1,lon0,z);tx1,ty1=tile(lat0,lon1,z);X0,Y0,X1,Y1=int(tx0),int(ty0),int(tx1),int(ty1)
    os.makedirs('tiles',exist_ok=True)
    im=Image.new('RGB',((X1-X0+1)*256,(Y1-Y0+1)*256))
    for tx in range(X0,X1+1):
        for ty in range(Y0,Y1+1):
            p=f'tiles/sat{z}_{tx}_{ty}';fetch(f'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{ty}/{tx}',p)
            im.paste(Image.open(p).convert('RGB'),((tx-X0)*256,(ty-Y0)*256))
    a=np.asarray(im);n=2**z
    xs=np.arange(x0,x1,res);ys=np.arange(y1,y0,-res);X,Y=np.meshgrid(xs,ys)
    lon=(X+OX)/97.55+47.5;lat=(Y+OY)/110.9+28.45
    px=((lon+180)/360*n-X0)*256;py=((1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)/2*n-Y0)*256
    out=a[np.clip(py.astype(int),0,a.shape[0]-1),np.clip(px.astype(int),0,a.shape[1]-1)]
    Image.fromarray(out).save(name+'.png');print(name,out.shape)
if __name__=='__main__':
    region(sys.argv[1],*map(float,sys.argv[2:6]),int(sys.argv[6]),float(sys.argv[7]) if len(sys.argv)>7 else .02)
