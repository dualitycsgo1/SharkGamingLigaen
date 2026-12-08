from pathlib import Path
from html import escape
import json, re
from reportlab.pdfgen import canvas
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
ASSETS=ROOT/'docs/guide-assets'
OUT=ROOT/'output/pdf/SharkGamingLigaen-Guide.pdf'
OUT.parent.mkdir(parents=True,exist_ok=True)
(ROOT/'tmp/pdfs').mkdir(parents=True,exist_ok=True)
W,H=A4; M=42; CW=W-2*M
NAVY=colors.HexColor('#0B1323'); INK=colors.HexColor('#14233B')
BLUE=colors.HexColor('#2855FF'); CYAN=colors.HexColor('#00BBC7')
MUTED=colors.HexColor('#607089'); PALE=colors.HexColor('#F0F4FA')
LINE=colors.HexColor('#D6DFEC'); WHITE=colors.white
AMBER=colors.HexColor('#9C5C00'); WARM=colors.HexColor('#FFF4DC')
VPS='http://178.83.164.129:3000'
REPO='https://github.com/dualitycsgo1/SharkGamingLigaen'
REL=REPO+'/releases/tag/HUD'
FONTS=Path('C:/Windows/Fonts')
for name,file in [('Body','calibri.ttf'),('Bold','calibrib.ttf'),('Italic','calibrii.ttf'),('Mono','consola.ttf')]:
    pdfmetrics.registerFont(TTFont(name,str(FONTS/file)))
pdfmetrics.registerFontFamily('Body',normal='Body',bold='Bold',italic='Italic',boldItalic='Bold')
pdfmetrics.registerFontFamily('Bold',normal='Bold',bold='Bold',italic='Italic',boldItalic='Bold')
c=canvas.Canvas(str(OUT),pagesize=A4,pageCompression=1)
c.setTitle('Shark Gaming Ligaen - guide til controller, LHM, OBS og Chrome-bridge')
c.setAuthor('Shark Gaming Ligaen')
c.setSubject('Dansk guide til Windows-casterpakke 1.2.0 og HUD 1.5.0. 8. december 2026.')
c.setKeywords('Shark Gaming Ligaen, LHM, OBS, Chrome, Draft Bridge, producer, guide')
PAGE=0; checks=[]

def clean(s):
    return str(s).replace('\u2011','-').replace('\u2013','-').replace('\u2014','-')

def text(s,x,y,width=CW,size=10.6,leading=None,color=INK,font='Body',after=7):
    style=ParagraphStyle('p',fontName=font,fontSize=size,leading=leading or size*1.35,textColor=color,spaceAfter=0)
    p=Paragraph(clean(s),style); _,ph=p.wrap(width,1000)
    if y-ph<49: raise ValueError(f'Page {PAGE} overflow: {s[:65]} bottom={y-ph:.1f}')
    p.drawOn(c,x,y-ph);checks.append({'page':PAGE,'bottom':round(y-ph,1),'text':re.sub('<[^>]+>','',s)[:70]})
    return y-ph-after

def line(y,x=M,width=CW):
    c.setStrokeColor(LINE);c.setLineWidth(.6);c.line(x,y,x+width,y)

def footer():
    if not PAGE:return
    c.setFillColor(MUTED);c.setFont('Body',8)
    c.drawString(M,28,'SHARK GAMING LIGAEN  /  PRODUKTIONSGUIDE')
    c.drawRightString(W-M,28,f'{PAGE:02d} / 14  ·  08.12.2026')

def page(title,sub='',section='GUIDE'):
    global PAGE
    if PAGE:footer();c.showPage()
    PAGE+=1;c.setFillColor(WHITE);c.rect(0,0,W,H,fill=1,stroke=0)
    c.bookmarkPage('page'+str(PAGE));c.addOutlineEntry(clean(title),'page'+str(PAGE),0,False)
    c.setFillColor(BLUE);c.rect(M,H-42,28,3,fill=1,stroke=0)
    text(section.upper(),M+39,H-31,CW-39,8.5,color=MUTED,font='Bold')
    y=text(title,M,H-65,CW,25,29,font='Bold',after=10)
    if sub:y=text(sub,M,y,CW,11.3,15,color=MUTED,after=15)
    return y

def h2(s,y,x=M,width=CW):return text(s,x,y,width,14.2,17,font='Bold',after=9)

def note(s,y,x=M,width=CW,tone='blue'):
    fill=WARM if tone=='amber' else PALE
    accent=AMBER if tone=='amber' else BLUE
    p=Paragraph(clean(s),ParagraphStyle('note',fontName='Body',fontSize=10.3,leading=14,textColor=INK))
    _,ph=p.wrap(width-28,1000);height=ph+22
    if y-height<49:raise ValueError(f'Note overflow page {PAGE}')
    c.setFillColor(fill);c.roundRect(x,y-height,width,height,7,fill=1,stroke=0)
    c.setFillColor(accent);c.rect(x,y-height+8,3,height-16,fill=1,stroke=0)
    p.drawOn(c,x+14,y-11-ph)
    return y-height-13

def step(n,title,body,y,x=M,width=CW):
    c.setFillColor(BLUE);c.circle(x+11,y-11,11,fill=1,stroke=0)
    c.setFillColor(WHITE);c.setFont('Bold',10);c.drawCentredString(x+11,y-14,str(n))
    z=text(title,x+34,y,width-34,11.6,15,font='Bold',after=3)
    return text(body,x+34,z,width-34,10.5,14,after=13)

def bullet(s,y,x=M,width=CW):
    c.setFillColor(CYAN);c.circle(x+3,y-6,2,fill=1,stroke=0)
    return text(s,x+14,y,width-14,10.5,14,after=7)

def link(label,url,y,x=M,width=CW):
    return text(f'<link href="{escape(url,quote=True)}" color="#2855FF"><u>{escape(label)}</u></link>',x,y,width,10.5,14,after=8)

def photo(name,x,y,width,crop=None,caption=None,border=True):
    path=ASSETS/name; iw,ih=Image.open(path).size
    sx,sy,sw,sh=crop or (0,0,iw,ih)
    scale=width/sw;height=sh*scale
    if y-height<49:raise ValueError(f'Photo overflow page {PAGE}: {name}')
    c.saveState();p=c.beginPath();p.rect(x,y-height,width,height);c.clipPath(p,stroke=0)
    c.drawImage(ImageReader(str(path)),x-sx*scale,y-(ih-sy)*scale,width=iw*scale,height=ih*scale,mask='auto')
    c.restoreState()
    if border:c.setStrokeColor(LINE);c.setLineWidth(.7);c.rect(x,y-height,width,height,fill=0,stroke=1)
    z=y-height-7
    if caption:z=text(caption,x,z,width,8.3,11,color=MUTED,after=12)
    return z

def table(rows,widths,y,headers=None,size=10):
    for ri,row in enumerate(([headers] if headers else [])+rows):
        ishead=headers is not None and ri==0
        ps=[Paragraph(clean(str(s)),ParagraphStyle('cell',fontName='Bold' if ishead else 'Body',fontSize=size,leading=size*1.3,textColor=WHITE if ishead else INK)) for s in row]
        heights=[p.wrap(w-20,900)[1] for p,w in zip(ps,widths)]
        height=max(heights)+18
        if y-height<49:raise ValueError(f'Table overflow page {PAGE}: {row[0]}')
        c.setFillColor(NAVY if ishead else (PALE if ri%2 else WHITE));c.rect(M,y-height,sum(widths),height,fill=1,stroke=0)
        x=M
        for p,w,ph in zip(ps,widths,heights):p.drawOn(c,x+10,y-9-ph);x+=w
        y-=height
    return y-15

def card(title,body,x,y,width,height,accent=BLUE):
    c.setFillColor(PALE);c.roundRect(x,y-height,width,height,7,fill=1,stroke=0)
    c.setFillColor(accent);c.rect(x+13,y-25,20,3,fill=1,stroke=0)
    z=text(title,x+13,y-38,width-26,12.5,15,font='Bold',after=8)
    text(body,x+13,z,width-26,10.4,14)

def arrow(x1,y1,x2,y2,color=BLUE):
    import math
    c.setStrokeColor(color);c.setFillColor(color);c.setLineWidth(1.7);c.line(x1,y1,x2,y2)
    a=math.atan2(y2-y1,x2-x1);p=c.beginPath();p.moveTo(x2,y2)
    p.lineTo(x2-7*math.cos(a-.45),y2-7*math.sin(a-.45));p.lineTo(x2-7*math.cos(a+.45),y2-7*math.sin(a+.45));p.close();c.drawPath(p,fill=1,stroke=0)

# 01 / Cover
PAGE=1;c.bookmarkPage('page1');c.addOutlineEntry('Start her','page1',0,False)
c.setFillColor(NAVY);c.rect(0,205,W,H-205,fill=1,stroke=0)
c.setFillColor(BLUE);c.rect(0,H-8,W,8,fill=1,stroke=0)
c.drawImage(str(ROOT/'public/assets/Shark-Gaming-Logo-600px.png'),M,H-104,width=146,height=58,preserveAspectRatio=True,anchor='c',mask='auto')
text('SHARK GAMING LIGAEN',M,H-136,CW,11.5,color=CYAN,font='Bold')
text('Én pakke.<br/>Klar til kamp.',M,H-168,CW,41,44,color=WHITE,font='Bold')
text('Pak ud. Klargør én gang.<br/>Start derefter med 02-Start-kamp.cmd.',M,H-270,CW,15,20,color=colors.HexColor('#BFCFE7'))
text('WINDOWS-PAKKE 1.2.0  ·  HUD 1.5.0  ·  TIL CASTERE OG PRODUCERE',M,H-327,CW,9.1,color=CYAN,font='Bold')
photo('hud-native.jpg',M,H-355,CW,border=False)
text('HUD-illustration med testdata. Kompakt scoreboard med spillere, KDA, CS og items.',M,190,CW,8.2,10,color=MUTED)
text('Find det, du skal bruge',M,175,CW,15,font='Bold')
for x,title,body in [(M,'KOM I GANG','Systemet og opstart · s. 2-4<br/>Kampopsætning · s. 5'),(M+176,'DRAFT OG GRAFIK','Chrome-bridge · s. 6-8<br/>OBS og afvikling · s. 9-10'),(M+352,'UNDER KAMPEN','Serie og timere · s. 11-12<br/>Fejlfinding og drift · s. 13-14')]:
    text(title,x,139,160,9,color=BLUE,font='Bold')
    text(body,x,119,160,9.4,14)

# 02 / Architecture
y=page('Sådan hænger systemet sammen','Observer-pc’en er den computer, hvor League-kampen eller replayet kører.','01 / Overblik')
y=note('<b>To adresser, to opgaver:</b><br/>'+VPS+' = fælles controller og grafik.<br/>http://127.0.0.1:3000 = statistik på din egen observer-pc.',y)
top=y; gap=18; bw=(CW-gap)/2
card('VPS - fælles produktion','Kampvalg fra Sheets, hold og logoer, blue/red, serieformat, seriescore og de fire OBS-browserkilder.<br/><br/><b>Controlleren åbnes i browseren.</b>',M,top,bw,155)
card('Observer-pc - live spil','League + LHM + statistikdelen.<br/><br/><b>02-Start-kamp.cmd</b> starter statistik i baggrunden og åbner LHM. LHM leverer spilur og timere; statistikdelen leverer KDA, CS og items.',M+bw+gap,top,bw,155,CYAN)
arrow(M+bw,top-103,M+bw+gap,top-103)
y=top-172
y=text('Pilen viser hold- og seriemetadata fra VPS til LHM. De levende spiltal bliver på observer-pc’en.',M,y,CW,9.6,13,color=MUTED,after=15)
y=h2('Draft har sin egen forbindelse',y)
flow=[('Drafter-fane','Åben i Chrome'),('Chrome-bridge','Læser picks/bans'),('VPS → Studio','Grafik til OBS')]
fw=(CW-30)/3
for i,(a,b) in enumerate(flow):
    x=M+i*(fw+15);c.setFillColor(PALE);c.roundRect(x,y-67,fw,67,6,fill=1,stroke=0)
    text(a,x+10,y-12,fw-20,11,font='Bold');text(b,x+10,y-34,fw-20,9.5,color=MUTED)
    if i<2:arrow(x+fw,y-33,x+fw+15,y-33)
y-=86
y=note('<b>Producer på en anden pc?</b> Brug <b>03-Aabn-controller.cmd</b> dér. Installér Chrome-bridgen på den pc, som har Drafter-fanen åben. Statistikdelen skal kun køre på observer-pc’en med League.',y)
y=table([['Producer','Klargør og afvikler. Kan styre bridge, men ikke ændre Sheets-nøgle eller brugere.'],['Admin','Har samme funktioner og kan desuden håndtere Sheets-nøgle og login-brugere.'],['OBS og LHM','Programkilder og LHM-metadata kan læses uden login.']],[115,CW-115],y,headers=['Adgang','Hvad bruges den til?'])
text('Chrome-bridgen kan køre på producerens pc. Controller og Drafter skal være åbne i samme Chrome-profil som udvidelsen.',M,y,CW,10.3)

# 03 / Getting started
y=page('Start her: én download','Du skal ikke installere Node eller skrive terminalkommandoer. Pakken har det nødvendige med.','02 / Hurtigstart')
y=step(1,'Hent den samlede Windows-pakke','Åbn releasen, og hent <b>SharkGamingLigaen-Casterpakke-Windows.zip</b>. Brug <b>Udpak alle</b>, og behold mappen et fast sted. Kør filerne fra den udpakkede mappe.',y)
y=link('Åbn release og downloads',REL,y,x=M+34,width=CW-34)
y=step(2,'Første gang: dobbeltklik 01-Foerste-gang.cmd','Filen åbner START-HER, Chrome-udvidelser og LHM, hvis det er installeret. Følg LHM-trinnene på side 4 og Chrome-trinnene på side 6-7. De godkendelser udfører du selv én gang.',y)
y=step(3,'Hver kamp: dobbeltklik 02-Start-kamp.cmd','Gør det på pc’en med League. Statistik starter i baggrunden, og controlleren åbnes. LHM startes eller genbruges. Pakken forsøger at starte den importerede Shark-HUD; start den selv i LHM, hvis den ikke vises. Vælg kampen i controlleren (s. 5).',y)
y=h2('De fire filer i pakkens mappe',y)
y=table([['01-Foerste-gang.cmd','Engangsopsætning og guide.'],['02-Start-kamp.cmd','Daglig start på observer-pc’en.'],['03-Aabn-controller.cmd','Kun controller - fx på producerens pc.'],['04-Stop-statistik.cmd','Stop pakkens statistik efter udsendelsen.']],[208,CW-208],y,headers=['Dobbeltklik på','Det gør filen'],size=10)
y=note('<b>Hvad følger med?</b> HUD-ZIP, Chrome-bridge, lokal statistik, Node-runtime og denne guide. Behold filerne og undermapperne samlet. Der kræves ingen separat statistik-ZIP.',y)
text('<b>Forudsætninger:</b> Windows 10/11 x64, League, LHM og Google Chrome. OBS bruges på streaming-pc’en. LHM/Chrome installeres fra deres officielle sider, hvis de mangler. Login udleveres af administratoren.',M,y,CW,10.3)

# 04 / LHM
y=page('Første gang: klargør LHM','Gør dette på samme pc som League. 02-Start-kamp.cmd tager derefter sig af statistikdelen.','03 / Observer-pc')
y=step(1,'Importér og vælg standard-HUD’en','Log ind i LHM, og vælg <b>League of Legends</b>. Under <b>HUDs → Add new HUD</b> vælges pakkens <b>HUD/SharkGamingLigaen-LoL-HUD.zip</b>. Lad denne indre ZIP være samlet.',y)
y=step(2,'Sæt League op til LHM','Aktivér League-integrationen. Kør spillet i <b>1920×1080 og Borderless</b>. Hold spillets <b>Score Display</b> synligt for CS-aflæsning og <b>Objective/Neutral Timers</b> synlige for objective-timere. Det gælder spillets egne felter under overlayet.',y)
y=step(3,'Sæt adresserne i HUD-indstillingerne','Åbn indstillingerne for Shark Gaming Ligaen-HUD’en. Brug forskellige adresser til metadata og lokal statistik:',y)
panelH=148;c.setFillColor(NAVY);c.roundRect(M,y-panelH,CW,panelH,8,fill=1,stroke=0)
for title,value,py in [('Streamserver URL',VPS,y-14),('Lokal statistikserver','http://127.0.0.1:3000',y-80)]:
    text(title,M+16,py,CW-32,9.7,color=colors.HexColor('#B9C9DE'),font='Bold')
    c.setFillColor(colors.HexColor('#17263D'));c.roundRect(M+16,py-45,CW-32,29,4,fill=1,stroke=0)
    text(value,M+26,py-24,CW-52,11,color=WHITE,font='Mono')
y-=panelH+8;y=text('Skematisk gengivelse af de to adressefelter i LHM.',M,y,CW,8.3,color=MUTED,after=14)
y=step(4,'Prøv en kamp','Dobbeltklik på <b>02-Start-kamp.cmd</b>. Statistik kører i baggrunden, også når startvinduet lukkes. Start HUD’en i LHM, hvis den ikke vises. Kontrollér kampur og alle 10 spilleres KDA, CS og items. I champion select følger draft-timeren klientens tid; ved ukendt aktiv side vises den centralt.',y)
y=note('<b>Opdatér både pakke og HUD:</b><br/>1. Kør <b>04-Stop-statistik.cmd</b> fra den gamle pakke.<br/>2. Pak den nye pakke ud, og importér dens HUD-ZIP i LHM.<br/>3. Luk hele LHM, og kør <b>02-Start-kamp.cmd</b> fra den nye pakke.<br/>Du skal ikke selv genstarte VPS’en ved pakkeopdatering.',y)
y=h2('Hvis navnene fra Sheetet ikke matcher spillerne',y)
text('Vælg <b>Forbindelse & OBS → Spillerparring til LHM</b> i controlleren. Indtast det fulde in-game navn/Riot ID, og tryk <b>Gem spillerparring</b>. Par kun spillere til det rigtige hold. HUD’en kan visuelt udelade #tag, men den fulde identitet bruges til matching.',M,y,CW,10.5)

# 05 / Setup
y=page('Vælg dagens kamp','Setup gør kampen aktiv i LHM straks. OBS-program skifter først, når du tager grafikken på.','04 / Kampopsætning')
y=photo('setup-match.jpg',M,y,CW,crop=(190,190,750,527),caption='Controllerens kampvalg. Formatet BO3 kommer her fra arket. Hold og dato er eksempler.')
y=step(1,'Division og kamp','Åbn <b>Setup</b>. Vælg <b>Division → Fortsæt</b>, og vælg kampen. Kontrollér hold, dato og tidspunkt.',y)
y=step(2,'Serieformat','Formatet bruges fra Sheetet. Hvis det mangler eller er ugyldigt, skal du vælge <b>BO1, BO3 eller BO5</b>, før du fortsætter.',y)
y=step(3,'Draft & forbindelse','Indsæt kampens <b>Draft-URL</b>, fx <font name="Mono">https://drafter.lol/draft/DIT_ROOM?game=1</font>. Vælg sekunder per pausegrafik, og tryk <b>Klargør produktion</b>.',y)
note('<b>Setup gemt er ikke det samme som draft forbundet.</b> En bridge-fejl ophæver ikke den gemte kamp eller HUD’en. Kontrollér draft-forbindelsen særskilt på side 7.',y,tone='amber')

# 06 / Chrome installation
y=page('Installér Chrome-bridgen','Gøres én gang i den Chrome-profil, som skal have controlleren og Drafter åbne.','05 / Chrome-plugin')
y=step(1,'Find Chrome-bridge i pakken','Udvidelsen er allerede med i den samlede ZIP. Find mappen <b>Chrome-bridge</b>. Du skal ikke hente repositoryet eller bygge noget.',y)
y=step(2,'Indlæs den udpakkede udvidelse','<b>01-Foerste-gang.cmd</b> åbner <b>chrome://extensions</b>. Slå <b>Udviklertilstand / Developer mode</b> til. Klik <b>Indlæs udpakket / Load unpacked</b>, og vælg pakkens <b>Chrome-bridge</b>-mappe.',y)
top=y;c.setFillColor(PALE);c.roundRect(M,top-174,CW,174,8,fill=1,stroke=0)
c.setFillColor(WHITE);c.roundRect(M+14,top-40,CW-28,25,4,fill=1,stroke=0)
text('chrome://extensions',M+24,top-21,CW-48,10,font='Mono')
text('Udvidelser',M+18,top-55,190,16,font='Bold')
text('Udviklertilstand  TIL',M+CW-172,top-59,154,10,color=BLUE,font='Bold')
c.setFillColor(BLUE);c.roundRect(M+18,top-112,145,30,4,fill=1,stroke=0)
text('Indlæs udpakket',M+29,top-89,125,10.4,color=WHITE,font='Bold')
text('Vælg:  SharkGamingLigaen-Casterpakke / <b>Chrome-bridge</b>',M+18,top-130,CW-36,11)
text('Mappen indeholder manifest.json, popup.html og background.js.',M+18,top-150,CW-36,9.3,color=MUTED)
y=top-183;y=text('Vejledende illustration. Chrome kan vise engelske eller danske knapnavne.',M,y,CW,8.3,color=MUTED,after=14)
y=step(3,'Kontrollér og fastgør udvidelsen','Find <b>Shark Ligaen · Draft Bridge</b> på udvidelsessiden, og kontrollér, at den er slået til. Brug puslespilsikonet i Chrome til at fastgøre den, så popup’en er let at åbne.',y)
y=note('<b>Vælg mappen, ikke ZIP’en.</b> Det skal være den mappe, som indeholder <b>manifest.json</b> - ikke hele projektets overmappe. Behold mappen på sin placering efter installationen.',y)
note('<b>Opdatér også bridgen til 1.2.0:</b> Brug filerne fra den nye pakkes <b>Chrome-bridge</b>-mappe. Klik <b>Genindlæs</b> på chrome://extensions, og genindlæs <b>både controlleren og Drafter-fanen</b>. Tilkobl derefter igen. Det giver adgang til draft-timer og lock-animationer.',y)

# 07 / Automatic connection
y=page('Forbind Chrome til VPS’en','Den automatiske vej overfører bridge-nøgle, room og game fra controlleren til udvidelsen.','06 / Chrome-plugin')
top=y; pw=188; rx=M+pw+24;rw=CW-pw-24
left_end=photo('extension-popup.jpg',M,top,pw,crop=(8,18,355,640),caption='Popup illustreret fra udvidelsens faktiske layout. Ingen nøgle er vist.')
z=step(1,'Samme Chrome-profil','Åbn VPS-controlleren i den profil, hvor udvidelsen er installeret, og log ind.',top,x=rx,width=rw)
z=step(2,'Angiv Shark-server','Åbn popup’en, og skriv <b>'+VPS+'</b> i <b>Shark-server</b>. Medtag http:// og porten.',z,x=rx,width=rw)
z=step(3,'Giv kontrolpanelet adgang','Klik den nederste knap: <b>Giv kontrolpanelet adgang til automatisk Setup</b>. Godkend adgang til den valgte serveradresse.',z,x=rx,width=rw)
z=step(4,'Tilkobl kampen','Gennemfør Setup. Gå til <b>Studio</b>, og klik <b>Brug Chrome-bridge</b>. Controlleren overfører kampens forbindelsesoplysninger.',z,x=rx,width=rw)
z=step(5,'Åbn Drafter','Klik <b>Åbn draft i ny fane</b>. Hold fanen åben i samme Chrome-profil.',z,x=rx,width=rw)
y=min(z,left_end)-10
y=photo('chrome-connect.jpg',M,y,CW,crop=(248,421,970,120),caption='De to knapper i Studio: tilkobl udvidelsen, og åbn kampens draft-link.')
y=note('<b>Den rigtige kontrol:</b> Se efter frisk <b>BRIDGE · room / G1</b> og korrekte picks/bans i preview. <b>Chrome-bridge tilkoblet</b> bekræfter tilkoblingen, men er ikke alene bevis på modtagne draft-data.',y)
y=text('Vælg <b>Live draft</b>, og tryk <b>TAKE</b>, når preview er korrekt. I den automatiske vej behøver popup’ens nøgle, room og game normalt ikke udfyldes manuelt.',M,y,CW,10.4)
note('<b>Nyt i draften:</b> Ved det aktive hold vises kildens resttid med <b>PICK/BAN</b>. Tiden skjules, hvis data mangler eller er over 5 sekunder gamle. Nye bekræftede valg får en lock-animation; hover, første visning og genforbindelse afspiller ikke gamle locks.',y)

# 08 / Manual fallback + next game
y=page('Hvis draften ikke kommer igennem','Bridgen leverer draftvalg og draft-timer. CS, KDA og objectives kommer lokalt fra spillet.','07 / Chrome-plugin')
y=h2('Manuel tilkobling som reservevej',y)
top=y;right=M+280
z=step(1,'Find bridge-nøglen','I controlleren: <b>Forbindelse & OBS → Live draft-bridge → Vis bridge-nøgle</b>. Kopiér den privat.',top,width=267)
z=step(2,'Udfyld popup’en','Indsæt <b>Shark-server</b>, <b>Bridge-nøgle</b>, <b>Draft-room URL eller ID</b> og <b>Game</b>.',z,width=267)
z=step(3,'Start levering','Markér <b>Send live-data</b>, og klik <b>Gem forbindelse</b>. Godkend eventuel servertilladelse. Hold det korrekte draft-link åbent.',z,width=267)
right_end=photo('settings.jpg',right,top,CW-280,crop=(244,354,330,84),caption='Nøglen findes i controlleren. Vis den aldrig på stream eller i et screenshot.')
right_end=text('<b>Tre forskellige ting</b><br/><br/>Login: adgang til controlleren.<br/><br/>Sheets-nøgle: administratorens adgang til kampdata.<br/><br/>Bridge-nøgle: udvidelsens adgang til draft-feedet.',right,right_end,CW-280,10.3,14)
y=min(z,right_end)-10
y=note('En aktiv Setup på serveren bestemmer room og game. Dens valg har forrang for popup’ens manuelle værdier. Efter <b>Skift bridge-nøgle</b> skal udvidelsen tilkobles igen.',y)
y=h2('Når serien går til næste game',y)
y=bullet('Registrér vinderen i controlleren, og vælg <b>Gå til game 2 →</b> eller det ønskede <b>Aktuelt game</b>.',y)
y=bullet('Bridgen følger det nye game, men <b>den åbne Drafter-fane navigeres ikke automatisk</b>. Åbn det opdaterede draft-link fra Studio.',y)
y=bullet('Kontrollér <b>?game=2</b>, status <b>G2</b> og nye picks i preview. En gammel game 1-fane bliver ignoreret.',y)
y=note('<b>Hold Drafter vågen:</b> Tilføj drafter.lol under Chromes <b>Indstillinger → Ydeevne → Hold altid disse websites aktive</b> (engelsk: Always keep these sites active). Hold browseren åben under draften.',y)
text('Ved “Udvidelsen er ikke tilkoblet denne side”: kontrollér samme Chrome-profil, korrekt VPS-adresse og servertilladelsen fra side 7. Klik derefter Brug Chrome-bridge igen.',M,y,CW,10.4)

# 09 / OBS
y=page('Tilføj grafikkerne i OBS','OBS henter programkilderne fra VPS’en. Browserkilderne kræver ikke login.','08 / OBS')
y=step(1,'Opret en Browser Source per kanal','Brug <b>1920 × 1080</b> og <b>30 FPS</b>, som angivet i controlleren. Slå <b>Luk kilde, når den ikke er synlig</b> fra.',y)
y=step(2,'Kopiér de rigtige URL’er','Find dem under <b>Forbindelse & OBS → Browserkilder</b> eller nederst på hver controllerfane. Brug VPS-adressen og undlad <b>?bus=preview</b>.',y)
rows=[]
for name,path,desc in [('Pause','pause','Kampkort, stilling, holdkort, rotation og nedtælling.'),('Studio','studio','Transparent draft, holdkort og kampbar over kamera.'),('In Game','ingame','Sponsorrotation over gameplay.'),('Interview','interview','Fuldskærmsgrafik for den valgte spiller.')]:
    rows.append([name,f'<link href="{VPS}/output/{path}" color="#2855FF">{VPS}/output/{path}</link><br/>'+desc])
y=table(rows,[88,CW-88],y,headers=['Kanal','URL og indhold'],size=10)
y=note('<b>In Game-browserkilden er sponsorlaget.</b> Selve LoL-HUD’en kommer fra LHM på observer-pc’en. Kontrollér i OBS, at jeres optagelse/overførsel faktisk indeholder gameplay og LHM-overlayet.',y)
y=h2('Tænk i lag',y)
for i,(a,b) in enumerate([('ØVERST','Studio-/sponsor-browsergrafik efter behov'),('SPILBILLEDE','Gameplay med LHM-HUD fra observer-pc’en'),('ANDEN SCENE','Kamera, Pause eller Interview efter udsendelsens plan')]):
    height=48;c.setFillColor(PALE if i!=1 else colors.HexColor('#E6F6F7'));c.roundRect(M,y-height,CW,height,5,fill=1,stroke=0)
    text(a,M+12,y-10,104,8.7,color=BLUE,font='Bold');text(b,M+119,y-10,CW-133,10.6,14);y-=height+8
y-=7
note('<b>TAKE skifter ikke scene i OBS.</b> TAKE sender kun controllerens preview til program for den valgte kanal. Vælg OBS-scenen separat i OBS eller på jeres Stream Deck.',y,tone='amber')

# 10 / Production
y=page('Afvikling: Preview → TAKE → Program','Kontrollér indholdet til venstre. Det til højre er den grafik, OBS-browserkilden modtager.','09 / Under udsendelsen')
y=photo('preview-program.jpg',M,y,CW,crop=(248,149,970,425),caption='Eksempel: Preview og Program kan bevidst vise forskellige hold, indtil næste TAKE.')
y=note('<b>Grundregel:</b> Vælg grafik eller redigér felter → <b>Opdatér preview</b>, når der er en formular → kontrollér preview → <b>TAKE</b>. <b>Ctrl+Enter</b> tager på, når controlleren har fokus.',y)
top=y;cw=(CW-18)/2;ch=124
card('Pause','Vælg et fast indslag, eller aktivér <b>Automatisk rotation</b>. Vælg sekunder per grafik, tryk <b>Opdatér preview</b> og TAKE. Kun Program roterer.',M,top,cw,ch)
card('Studio','Vælg <b>Live draft</b>, et holdkort, kampbar eller <b>Rent kamerabillede</b>. Kontrollér indholdet før TAKE. Picks/bans opdateres videre efter TAKE.',M+cw+18,top,cw,ch,CYAN)
card('Interview','Vælg <b>Spiller</b> fra kampens hold. Tryk <b>Opdatér preview</b> og TAKE. Kilden er fuldskærm og har sit eget Program.',M,top-ch-14,cw,ch)
card('In Game','Vælg sponsor-<b>Playlist</b>, interval og placering. Kontrollér <b>Sponsoraktivering slået til</b>. Opdatér preview og TAKE. <b>Fullscreen CTA</b> dækker hele spillet.',M+cw+18,top-ch-14,cw,ch,CYAN)
y=top-2*ch-30
text('<b>Skjul output</b> gør kun den valgte programkilde transparent. <b>Vis output igen</b> eller TAKE viser den igen. Holdvalg, sideskift, seriescore og den globale nedtælling kan virke straks uden TAKE.',M,y,CW,10.4)

# 11 / Series
y=page('Registrér vinder og skift sider','Serie & game-resultat findes i Pause og Studio. Kontrollér altid Aktuelt game, før du registrerer.','10 / Mellem games')
y=photo('series.jpg',M,y,CW,crop=(250,0,965,595),caption='Vinderknapperne opdaterer HUD’en straks. Byt Blue / Red flytter holdene, ikke deres sejre.')
y=step(1,'Registrér vinderen','Klik <b>[holdnavn] vandt game N</b>. Seriescore og sejrmarkeringerne i HUD’en opdateres uden TAKE. Dobbeltklik giver ikke en ekstra sejr.',y)
y=step(2,'Ret en fejl','Klik på det andet holds vinderknap, eller vælg <b>Fortryd registrering af game N</b>. Resultatet følger holdets identitet ved sideskift.',y)
y=step(3,'Klargør næste game','Vælg <b>Gå til game N →</b> eller <b>Aktuelt game</b>. Kontrollér <b>Byt Blue / Red</b>, og åbn det opdaterede draft-link. Game skifter ikke automatisk.',y)
y=note('<b>BO1:</b> 1 sejrmarkering. <b>BO3:</b> 2 markeringer. <b>BO5:</b> 3 markeringer.<br/>HUD’en ændres straks; Studio-grafikken kræver TAKE. Resultater gemmes på VPS’en, men skrives ikke tilbage til Google Sheets.',y)
text('Når serien er afgjort, kan tidligere registreringer stadig rettes. Games, som allerede indgår i resultatet fra Sheetet, kan ikke registreres som ekstra sejre.',M,y,CW,9.8)

# 12 / Timers and shortcuts
y=page('Timere og HUD-genveje','Der er to forskellige ure: spillets lokale timere og produktionens globale nedtælling.','11 / Live HUD')
y=h2('Objective-timere følger spillet',y)
top=y
photo('hud-native.jpg',M,top,153,crop=(236,0,160,72),caption='Baron-eksempel fra HUD’en.')
photo('hud-native.jpg',M+177,top,153,crop=(1524,0,160,72),caption='Dragon-eksempel fra HUD’en.')
text('Lokale LHM-data.<br/><b>Ctrl+Alt+F6</b><br/>viser/skjuler begge.',M+354,top-5,CW-354,10.2,14)
y=top-94
y=text('Ukendte eller udløbne objective-timere forsvinder. Senere Dragon-/Baron-spawns kræver gyldige timerfelter fra LHM. Slå <b>Neutral Timers</b> til i spillet, og hold timerområdet synligt til LHM’s aflæsning. Første spawns kan vises fra standardreglerne; slå planlagte førstespawns fra ved ældre replays eller andre køer.',M,y,CW,10.2,13.6,after=12)
y=h2('Global nedtælling styres i controlleren',y)
y=photo('countdown.jpg',M,y,CW,crop=(250,320,965,202),caption='Betjeningen findes på alle faner. Den synlige nedtællingsgrafik bruges på Pause-outputtet.')
y=text('Skriv fx <b>05:00</b> → <b>Anvend tid</b> → <b>Start</b>. <b>Pause</b> holder tiden. <b>Nulstil</b> gendanner senest anvendte varighed og sætter uret på pause. Anvend tid bevarer Kører/Pause. Alt virker straks uden TAKE; grafikskift, skjul/vis og genstart nulstiller ikke uret.',M,y,CW,10.2,13.6,after=13)
y=h2('Brug venstre Ctrl + venstre Alt',y)
y=table([['F1','Vis/skjul scoreboard','F4','Vis/skjul spillerpaneler'],['F2','Vis/skjul draft','F5','Vis/skjul partnerlogoer'],['F3','Vis/skjul hele HUD’en','F6','Vis/skjul objective-timere']],[35,220,35,CW-290],y,size=9.6)
y=text('HUD’en skal være startet. Standard-HUD’en kan skifte alle visninger; draft-/scoreboard-varianter fastholder deres egen visning. Genveje ændrer den aktive visning, mens checkboksene viser de gemte startværdier. Spell-ikoner viser valgte spells - ikke resterende cooldowns.',M,y,CW,9.7,13,after=12)
y=h2('Scoreboard: items og CS',y)
text('Bundpanelet er <b>900×240 px</b> med uigennemsigtig baggrund. Kun spillere, K/D/A, CS, <b>6 itemfelter og et trinketfelt</b> vises; topbaren er uændret. <b>CS kan følge hvert point</b>, når spillets Score Display er synligt, og LHM aflæser det. Ellers bruges Riots CS i trin på 10. Ingen ekstra billedaflæsning eller hyppigere datahentning.',M,y,CW,9.7,13)

# 13 / Troubleshooting
y=page('Fejlfinding - start ved den rigtige kilde','Ændr én ting ad gangen. Kontrollér resultatet i HUD eller Program efter hvert trin.','12 / Når noget mangler')
y=photo('hud-native.jpg',M,y,CW,crop=(510,840,900,240),caption='Testdata: kompakte spillerrækker med seks itemfelter og trinket. Tomme felter er ledige pladser; ITEMS — betyder, at inventory-data mangler.')
rows=[
 ['KDA eller items mangler','Kør den nye <b>02-Start-kamp.cmd</b> på League-pc’en. Kontrollér aktiv kamp, lokal statistikadresse og ny HUD. Opdatér begge dele som på side 4.'],
 ['CS springer med 10','Riot-data kan være afrundet. Lad spillets <b>Score Display</b> være synligt, så LHM kan aflæse CS. Visning per point kræver en gyldig LHM-aflæsning.'],
 ['LHM: port 1386 / 10086','Luk alle LHM-vinduer normalt én gang. Start med den nye <b>02-Start-kamp.cmd</b>. Den åbner ikke en ekstra LHM-proces. Er porten stadig optaget, kontakt administratoren.'],
 ['Port 3000 er optaget','Statistik genbruges, hvis den allerede kører. Ved gammel pakke: kør dens <b>04-Stop-statistik.cmd</b>, og start den nye pakke. Andre servere lukkes separat.'],
 ['HUD eller timer mangler','Kontrollér Ctrl+Alt+F3/F6, aktiv Setup og VPS-adresse. Timere kræver synlige <b>Neutral Timers</b>; udløbne eller ukendte tider skjules.'],
 ['Draft er ikke opdateret','Kontrollér Chrome-profil og servertilladelse (s. 7). Klik <b>Brug Chrome-bridge</b>, åbn korrekt game-link, og hold Drafter-fanen vågen (s. 8).'],
 ['Draft-timer mangler','Opdatér Chrome-bridge til 1.2.0, og genindlæs begge faner. Kilden skal vise resttid og en entydig aktiv pick/ban-side. Over 5 sekunder gamle data skjules.'],
 ['Hold, score eller OBS er forkert','Kontrollér kamp, game og Blue/Red. Se på <b>Program</b>, tryk TAKE på rette kanal, og kontrollér OBS-scenen samt URL’en uden <b>?bus=preview</b>.']
]
y=table(rows,[124,CW-124],y,headers=['Symptom','Prøv dette'],size=9.2)
note('<b>Stadig fejl?</b> Behold hele pakken samlet. Gem fejltekst og <b>.state</b>-logs til administratoren. Ved loginfejl: genindlæs og log ind igen. Genstart ikke VPS’en for lokale KDA-, CS- eller itemproblemer.',y,tone='amber')

# 14 / Operations and references
y=page('Kampdag, afslutning og administrator','En kort tjekliste til den, der overtager produktionen.','13 / Drift og opslag')
y=h2('Kampdag - når installationen er på plads',y)
for s in ['Åbn League/replay. Dobbeltklik <b>02-Start-kamp.cmd</b> på observer-pc’en.','Start HUD’en i LHM, hvis den ikke allerede vises. Log ind i controlleren.','Kontrollér kamp, format, game, Blue/Red og seriescore.','I Studio: <b>Brug Chrome-bridge → Åbn draft i ny fane</b>. Kontrollér picks/bans.','Kontrollér kampur, KDA, CS og items for alle 10 spillere samt OBS og lyd/video.']:
    y=bullet(s,y)
y=h2('Efter udsendelsen',y-4)
y=text('Stop udsendelsen i OBS. Dobbeltklik <b>04-Stop-statistik.cmd</b>. Luk Drafter, LHM og League efter behov, og log ud af controlleren. Stopfilen stopper kun den statistikdel, som pakken selv har startet. <b>VPS-servicen bliver kørende.</b>',M,y,CW,10.4,14,after=14)
y=h2('Administratorens opgaver',y)
y=text('Under <b>Forbindelse & OBS</b> kan Admin ændre <b>Google Sheets</b>-nøglen og håndtere <b>Login-brugere</b>. Producer kan håndtere bridge-forbindelsen, men ikke disse to områder. Webkontoen Admin er ikke et SSH-login til operativsystemet.',M,y,CW,10.4,14,after=10)
y=note('Den installerede VPS-service hedder <b>shark-liga.service</b> og kører på port <b>3000</b>. Loginoplysninger og nøgler udleveres privat. Ved ny serveradresse/HTTPS-domæne skal URL’en opdateres i LHM, OBS og Chrome-bridgen; Chrome skal have adgang til den nye adresse.',y)
y=h2('Links og versionsgrundlag',y)
links=[('Controller',VPS),('Samlet Windows-pakke og seneste release',REL),('Hent LHM fra den officielle side','https://lhm.gg/'),('Hent Google Chrome','https://www.google.com/chrome/'),('Repository og teknisk driftsvejledning',REPO),('LHM: import og LoL-konfiguration','https://guide.lhm.gg/docs/lhm-basics/games-configurations/league-of-legends/'),('Chrome: indlæs en udpakket udvidelse','https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world'),('Chrome: hold vigtige faner aktive','https://support.google.com/chrome/answer/12929150')]
for label,url in links:y=link(label,url,y)
text('Opdateret 8. december 2026 til Windows-pakke 1.2.0 og HUD 1.5.0. Controllerbilleder er fra installationen. HUD-eksemplet bruger testdata; popup-billedet illustrerer udvidelsens faktiske layout. Browsertekst kan variere med sprog og version. Releasen angiver kildekodens commit.',M,y,CW,8.5,11.4,color=MUTED)

footer();c.save()
assert PAGE==14,PAGE
(ROOT/'tmp/pdfs/layout-checks.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding='utf8')
print(f'Created {OUT} ({PAGE} pages, {OUT.stat().st_size} bytes)')
