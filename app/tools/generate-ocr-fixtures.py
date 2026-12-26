"""Reproducible synthetic OCR test labels. No actual medication/health data."""
from PIL import Image, ImageDraw, ImageFont
import base64,json,io
from pathlib import Path
font='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
bold='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
out={}
for key in ['clear','covered','conflict']:
    image=Image.new('L',(1000,470),255)
    d=ImageDraw.Draw(image)
    d.rounded_rectangle((12,12,988,458),radius=18,outline=90,width=3)
    d.text((65,40),'SYNTHETIC TEST LABEL',font=ImageFont.truetype(bold,42),fill=0)
    d.line((65,110,935,110),fill=100,width=3)
    f=ImageFont.truetype(font,52)
    d.text((65,140),'NAME: DEMO ALPHA',font=f,fill=0)
    if key=='covered':
        d.text((65,214),'AMOUNT:',font=f,fill=0)
        d.rectangle((350,212,905,278),fill=0)
    else:
        d.text((65,214),'AMOUNT: 1 UNIT',font=f,fill=0)
    d.text((65,288),'TIME: 08:00',font=f,fill=0)
    if key=='conflict':
        d.text((65,362),'TIME: 19:00',font=f,fill=0)
    else:
        d.text((65,384),'NOT FOR MEDICAL USE',font=ImageFont.truetype(bold,28),fill=50)
    b=io.BytesIO();image=image.point(lambda x:0 if x<180 else 255,mode='1');image.save(b,format='PNG',optimize=True)
    out[key]=base64.b64encode(b.getvalue()).decode('ascii')
Path(__file__).resolve().parents[1].joinpath('src/ocr-fixtures.json').write_text(json.dumps(out,separators=(',',':'))+'\n',encoding='utf-8')
