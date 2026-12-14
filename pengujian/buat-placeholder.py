# Membuat gambar PENGGANTI sementara (bukan foto asli) sampai Gambar.txt diekstrak.
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import random, sys
out = sys.argv[1]
def font(sz, bold=True):
    for p in ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]:
        try: return ImageFont.truetype(p, sz)
        except: pass
    return ImageFont.load_default()
def grad(w,h,c1,c2):
    im = Image.new("RGB",(w,h)); d=ImageDraw.Draw(im)
    for y in range(h):
        t=y/h; d.line([(0,y),(w,y)], fill=tuple(int(c1[i]+(c2[i]-c1[i])*t) for i in range(3)))
    return im
random.seed(7)
def foto(nama, w, h, label, gedung):
    im = grad(w,h,(125,190,220),(225,240,235)); d=ImageDraw.Draw(im)
    d.rectangle([0,int(h*.72),w,h], fill=(52,140,80))
    for _ in range(40):
        x=random.randint(0,w); y=int(h*.68)+random.randint(0,int(h*.1)); r=random.randint(int(h*.04),int(h*.08))
        d.ellipse([x-r,y-r,x+r,y+r], fill=(30+random.randint(0,30),110+random.randint(0,40),60))
    gedung(d,w,h)
    im = im.filter(ImageFilter.GaussianBlur(1.2)); d=ImageDraw.Draw(im)
    f=font(max(14,w//48)); tw=d.textlength(label,font=f)
    d.rounded_rectangle([w/2-tw/2-18,int(h*.03),w/2+tw/2+18,int(h*.03)+f.size+18], radius=12, fill=(6,78,59))
    d.text((w/2-tw/2,int(h*.03)+9), label, font=f, fill=(251,191,36))
    im.save(f"{out}/{nama}", quality=78, optimize=True, progressive=True)
def besar(d,w,h):
    x0,x1,y0,y1=w*.12,w*.88,h*.25,h*.74
    d.rectangle([x0,y0,x1,y1], fill=(236,232,220)); d.polygon([(x0-20,y0),(w/2,h*.1),(x1+20,y0)], fill=(4,120,87))
    for i in range(12):
        for j in range(4):
            xx=x0+20+i*(x1-x0-40)/12; yy=y0+20+j*(y1-y0-30)/4
            d.rectangle([xx,yy,xx+(x1-x0)/20,yy+(y1-y0)/7], fill=(70,110,140))
def kecil(d,w,h):
    x0,x1,y0,y1=w*.25,w*.75,h*.35,h*.74
    d.rectangle([x0,y0,x1,y1], fill=(250,250,248)); d.polygon([(x0-15,y0),(w/2,h*.2),(x1+15,y0)], fill=(140,85,50))
    for i in range(5):
        xx=x0+18+i*(x1-x0-30)/5; d.rectangle([xx,y0+30,xx+(x1-x0)/9,y0+30+(y1-y0)/3], fill=(120,80,50))
def udara(d,w,h):
    for i in range(6):
        xx=w*.08+i*w*.15; yy=h*.3+(i%2)*h*.12
        d.rectangle([xx,yy,xx+w*.1,yy+h*.18], fill=(230,226,215)); d.rectangle([xx,yy,xx+w*.1,yy+h*.04], fill=(4,120,87))
foto("gedung-stain.jpg",1280,720,"FOTO PENGGANTI — Gedung Terintegrasi STAIN",besar)
foto("tempat-belajar.jpg",900,675,"FOTO PENGGANTI — Tempat Belajar",kecil)
foto("kampus-hijau.jpg",1600,600,"FOTO PENGGANTI — Lingkungan Kampus Hijau",udara)
# logo pengganti
L=Image.new("RGBA",(256,256),(0,0,0,0)); d=ImageDraw.Draw(L)
d.ellipse([4,4,252,252], fill=(6,78,59)); d.ellipse([18,18,238,238], outline=(251,191,36), width=8)
f=font(46); t="STAIN"; d.text((128-d.textlength(t,font=f)/2,92),t,font=f,fill=(255,255,255))
f2=font(22); t2="TDM"; d.text((128-d.textlength(t2,font=f2)/2,146),t2,font=f2,fill=(251,191,36))
L.save(f"{out}/logo.png", optimize=True)
