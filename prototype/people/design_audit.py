# Реальные токены прототипа: что используется на всех экранах (обе темы).
import asyncio, json, sys
from collections import Counter
from playwright.async_api import async_playwright
JS = r"""
() => {
 const ids=[...new Set([...document.querySelectorAll('#ph .scr')].map(e=>e.dataset.s))];
 const C={color:{},bg:{},font:{},size:{},radius:{},weight:{},pairs:[]};
 const inc=(o,k)=>{o[k]=(o[k]||0)+1};
 const bgOf=el=>{for(let e=el;e;e=e.parentElement){const b=getComputedStyle(e).backgroundColor;if(b&&b!=='rgba(0, 0, 0, 0)'&&b!=='transparent')return b}return 'rgb(255,255,255)'};
 for(const s of ids){
  show(s,false);
  for(const root of document.querySelectorAll('#ph .scr.on')) for(const el of root.querySelectorAll('*')){
   if(el.closest('svg')) continue;
   const cs=getComputedStyle(el); if(cs.display==='none') continue;
   const r=el.getBoundingClientRect(); if(!r.width||!r.height) continue;
   const own=[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
   if(own){inc(C.color,cs.color);inc(C.font,cs.fontFamily.split(',')[0].replace(/['"]/g,''));inc(C.size,cs.fontSize);inc(C.weight,cs.fontWeight);
     C.pairs.push([s,cs.color,bgOf(el),parseFloat(cs.fontSize),+cs.fontWeight,el.textContent.trim().slice(0,24)]);}
   if(cs.backgroundColor!=='rgba(0, 0, 0, 0)') inc(C.bg,cs.backgroundColor);
   if(cs.borderTopLeftRadius!=='0px') inc(C.radius,cs.borderTopLeftRadius);
  }
 }
 return C;
}"""
def rgb(s):
    import re
    v=[float(x) for x in re.findall(r'[\d.]+',s)]
    return v[:3]+[v[3] if len(v)>3 else 1]
def lum(c):
    def ch(x):
        x/=255; return x/12.92 if x<=0.03928 else ((x+0.055)/1.055)**2.4
    return 0.2126*ch(c[0])+0.7152*ch(c[1])+0.0722*ch(c[2])
def contrast(a,b):
    fa,fb=rgb(a),rgb(b)
    if fa[3]<1: fa=[fa[i]*fa[3]+fb[i]*(1-fa[3]) for i in range(3)]+[1]
    la,lb=lum(fa),lum(fb); return (max(la,lb)+0.05)/(min(la,lb)+0.05)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':900,'height':900})
        await pg.goto('file://'+__import__('os').environ.get('PROTO','/path/to/prototype/index.html')); await pg.wait_for_timeout(500)
        res={}
        for th in ['light','dark']:
            await pg.evaluate(f"document.getElementById('{'tl' if th=='light' else 'td'}').click()")
            res[th]=await pg.evaluate(JS)
        await b.close()
    top=lambda d,n=12:sorted(d.items(),key=lambda x:-x[1])[:n]
    for th in ('light','dark'):
        C=res[th]
        print(f"\n== {th}: цветов текста {len(C['color'])}, фонов {len(C['bg'])}, шрифтов {len(C['font'])}, размеров {len(C['size'])}, скруглений {len(C['radius'])}")
        print('шрифты', top(C['font'],6)); print('размеры', top(C['size'],14)); print('скругления', top(C['radius'],12)); print('веса',top(C['weight'],6))
        fails=[]
        for s,fg,bg,sz,w,t in C['pairs']:
            need=3 if (sz>=24 or (sz>=18.66 and w>=700)) else 4.5
            c=contrast(fg,bg)
            if c<need: fails.append((s,round(c,2),need,t,fg,bg))
        uniq={}
        for f in fails: uniq.setdefault((f[0],f[4],f[5]),f)
        print(f"контраст ниже AA: {len(uniq)} сочетаний")
        for f in list(uniq.values())[:25]: print('  ',f)
    json.dump(res,open('tokens.json','w'))
asyncio.run(main())
