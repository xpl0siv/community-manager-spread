# Genera los diagramas pixel del README: python3 scripts/demo/pixel-diagrams.py docs/assets
from PIL import Image, ImageDraw, ImageFont
import sys
OUT=sys.argv[1]
F='/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
FB='/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'
BG=(5,6,10); PANEL=(16,18,28); GRID=(28,32,48)
CY=(0,229,255); MG=(255,0,200); PU=(170,40,255); GR=(80,240,90); YE=(255,200,40); RD=(255,70,70); WH=(235,235,240); GY=(140,145,165)
def lerp(a,b,t): return tuple(int(a[i]+(b[i]-a[i])*t) for i in range(3))
def grad(t): return lerp(CY,PU,t*2) if t<.5 else lerp(PU,MG,(t-.5)*2)
def font(s,b=False): return ImageFont.truetype(FB if b else F,s)
def txt(d,xy,s,c,size=8,b=False,anchor="la"):
    d.fontmode="1"; d.text(xy,s,fill=c,font=font(size,b),anchor=anchor)
def frame(d,x0,y0,x1,y1,c0=None,c1=None,fill=PANEL,step=2):
    # pixel-stepped rounded rect with gradient border
    for y in range(y0,y1+1):
        for x in range(x0,x1+1):
            cx=min(x-x0,x1-x); cy=min(y-y0,y1-y)
            if cx+cy<step: continue
            edge = cx==0 or cy==0 or cx+cy==step
            if edge:
                t=(x-x0)/max(1,x1-x0); col=grad(t) if c0 is None else lerp(c0,c1 or c0,t)
                d.point((x,y),fill=col)
            elif fill: d.point((x,y),fill=fill)
def arrow(d,x0,y,x1,c=GY):
    for x in range(x0,x1-2,2): d.point((x,y),fill=c)
    d.polygon([(x1,y),(x1-3,y-3),(x1-3,y+3)],fill=c)
def varrow(d,x,y0,y1,c=GY):
    for y in range(y0,y1-2,2): d.point((x,y),fill=c)
    d.polygon([(x,y1),(x-3,y1-3),(x+3,y1-3)],fill=c)
def dot(d,x,y,c): d.rectangle([x,y,x+2,y+2],fill=c)
def bigword(img,x,y,word,size=30):
    # gradient blocky text: render mono-bitmap then colour by x
    f=font(size,True); m=Image.new('1',img.size,0); md=ImageDraw.Draw(m); md.fontmode="1"; md.text((x,y),word,fill=1,font=f)
    bb=m.getbbox(); px=img.load(); mp=m.load()
    for yy in range(bb[1],bb[3]):
        for xx in range(bb[0],bb[2]):
            if mp[xx,yy]: px[xx,yy]=grad((xx-bb[0])/(bb[2]-bb[0]))
def window(d,W,H,title):
    frame(d,2,2,W-3,H-3,fill=BG,step=4)
    d.rectangle([6,6,W-7,16],fill=(30,33,45))
    for i,c in enumerate((RD,YE,GR)): dot(d,10+i*6,10,c)
    txt(d,(W-10,8),">_",WH,8,True,"ra"); txt(d,(W//2,8),title,GY,8,False,"ma")
def save(img,name,k=3):
    img.resize((img.width*k,img.height*k),Image.NEAREST).save(f"{OUT}/{name}",optimize=True)

# ---------- banner ----------
W,H=430,140; img=Image.new('RGB',(W,H),BG); d=ImageDraw.Draw(img)
window(d,W,H,"community-manager-spread")
txt(d,(14,24),"CommunityManager",WH,13,True)
bigword(img,12,38,"SPREAD",34)
txt(d,(14,80),"Local AI Media Distribution Engine",GY,8)
steps=[("NOTICIA",CY),("IA LOCAL",PU),("VÍDEO",MG),("REDES",GR)]
x=14
for i,(s,c) in enumerate(steps):
    w=len(s)*5+12; frame(d,x,96,x+w,112,c,c); txt(d,(x+w//2,100),s,WH,8,True,"ma")
    if i<3: arrow(d,x+w+3,104,x+w+15)
    x+=w+18
for i,s in enumerate(("API","WORKERS","OLLAMA","RENDER")):
    dot(d,14+i*52,122,GR); txt(d,(19+i*52,119),s,WH,8)
# vertical phone
frame(d,330,24,410,128,CY,MG,fill=PANEL,step=4)
d.rectangle([338,32,370,38],fill=MG); txt(d,(340,31),"BOLSA",WH,7,True)
d.rectangle([338,44,400,47],fill=WH); d.rectangle([338,50,385,53],fill=WH)
pts=[(338,100),(350,92),(360,96),(372,80),(384,86),(400,66)]
for a,b in zip(pts,pts[1:]): d.line([a,b],fill=GR,width=1)
d.rectangle([338,110,402,112],fill=GY); d.rectangle([338,116,390,118],fill=GY)
save(img,"banner-pixel.png")

# ---------- SPREAD ----------
W,H=430,120; img=Image.new('RGB',(W,H),BG); d=ImageDraw.Draw(img)
window(d,W,H,"S·P·R·E·A·D")
nodes=[("S","SOURCE","RSS·URL·tema",CY),("P","PLAN","contrasta API",(60,170,255)),("R","REVIEW","¿guion?",PU),
       ("E","ENCODE","voz+render",(210,30,230)),("A","APPROVE","¿vídeo?",MG),("D","DISTRIB.","7 redes",GR)]
bw,gap,x0,y=58,12,12,34
for i,(L,n,s,c) in enumerate(nodes):
    x=x0+i*(bw+gap); frame(d,x,y,x+bw,y+44,c,c)
    txt(d,(x+bw//2,y+3),L,c,16,True,"ma"); txt(d,(x+bw//2,y+22),n,WH,8,True,"ma"); txt(d,(x+bw//2,y+32),s,GY,7,False,"ma")
    if i<5: arrow(d,x+bw+2,y+22,x+bw+gap-1,c)
def loop(xa,xb,yy,label,c):
    d.line([(xa,y+45),(xa,yy)],fill=c); d.line([(xa,yy),(xb,yy)],fill=c); d.line([(xb,yy),(xb,y+48)],fill=c)
    d.polygon([(xb,y+45),(xb-3,y+48),(xb+3,y+48)],fill=c); txt(d,((xa+xb)//2,yy+2),label,c,7,False,"ma")
cx=lambda i:x0+i*(bw+gap)+bw//2
loop(cx(2)-6,cx(1)+6,86,"corregir",YE); loop(cx(4)-6,cx(3)+6,86,"regenerar",YE)
loop(cx(5),cx(0),102,"📈 retención real → guía el próximo tema (decides tú)".replace("📈 ",""),GR)
save(img,"flujo-spread.png")

# ---------- Producción ----------
W,H=430,172; img=Image.new('RGB',(W,H),BG); d=ImageDraw.Draw(img)
window(d,W,H,"producción: quién infiere y quién decide")
def card(x,y,w,t,s,kind):
    c={"ia":PU,"det":CY,"hum":GR}[kind]; frame(d,x,y,x+w,y+26,c,c)
    txt(d,(x+w//2,y+4),t,WH,8,True,"ma"); txt(d,(x+w//2,y+15),s,GY,7,False,"ma")
def band(y,label):
    txt(d,(12,y),label,YE,8,True)
band(24,"1· TEXTO")
card(70,22,90,"GUIONISTA","guion + plan JSON","ia"); arrow(d,163,35,193)
card(196,22,96,"REVISOR","cifras sin respaldo","det")
txt(d,(180,55),"reescribe x2 u omite",YE,7,False,"ma")
d.line([(244,49),(244,52)],fill=YE); d.line([(115,52),(244,52)],fill=YE); d.line([(115,52),(115,50)],fill=YE); d.polygon([(115,49),(112,52),(118,52)],fill=YE)
band(66,"2· IMAGEN"); band(75,"  Y SONIDO")
xs=[70,158,246,334]; items=[("VOZ","tiempos/palabra"),("DIRECTOR","escena por frase"),("CAMARÓGRAFO","plano y mov."),("MOTOR RUST","4 s aprox.")]
for i,(t,s) in enumerate(items):
    card(xs[i],64,80,t,s,"det")
    if i<3: arrow(d,xs[i]+82,77,xs[i+1]-2)
band(110,"3· CONTROL")
card(70,108,120,"REVISOR DEL VÍDEO","simula al espectador","det"); arrow(d,193,121,223)
card(226,108,96,"PERSONA","aprueba o corrige","hum")
varrow(d,385,50,62); varrow(d,374,92,106)
for i,(c,l) in enumerate(((PU,"modelo (Ollama)"),(CY,"código determinista"),(GR,"decisión humana"))):
    dot(d,14+i*120,150,c); txt(d,(20+i*120,147),l,GY,8)
save(img,"produccion-pixel.png")
