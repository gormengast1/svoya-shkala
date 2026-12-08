import asyncio, re
from playwright.async_api import async_playwright
ALLOWED_FONTS={'Oswald','JetBrains Mono','system-ui'}
ALLOWED_RAD={'999px','16px','20px','28px','10px','6px','50%','4px'}
JS=r"""()=>{const o={fonts:{},sizes:{},rad:{},offscale:[],small:[],filled:0,shadows:0};const inc=(m,k)=>m[k]=(m[k]||0)+1;
for(const sec of document.querySelectorAll('#ph section')){for(const el of sec.querySelectorAll('*')){if(el.closest('svg'))continue;const cs=getComputedStyle(el);const r=el.getBoundingClientRect();if(!r.width||!r.height||cs.display==='none')continue;
 if([...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())){inc(o.fonts,cs.fontFamily.split(',')[0].replace(/['"]/g,'').trim());inc(o.sizes,cs.fontSize)}
 if(cs.borderTopLeftRadius!=='0px')inc(o.rad,cs.borderTopLeftRadius);
 const v=[cs.paddingTop,cs.paddingRight,cs.paddingBottom,cs.paddingLeft,cs.rowGap,cs.columnGap].map(x=>parseFloat(x)||0).filter(x=>x>0&&x%8&&![2,4].includes(x));if(v.length)o.offscale.push(el.className+':'+v.join(','));
 if((el.tagName==='BUTTON'||el.getAttribute('role')==='button')&&r.height<48)o.small.push(el.textContent.trim().slice(0,12)+' '+Math.round(r.height));
 if(cs.boxShadow!=='none')o.shadows++;}}return o}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':820,'height':1800},device_scale_factor=1)
        await pg.goto('file://'+__import__('os').path.abspath('docs/design/blind-test/book.html')+''); await pg.wait_for_timeout(500)
        o=await pg.evaluate(JS)
        await pg.screenshot(path='blind.png',full_page=True)
        await b.close()
    bad_f={k:v for k,v in o['fonts'].items() if k not in ALLOWED_FONTS}
    bad_s={k:v for k,v in o['sizes'].items() if float(k[:-2])<11}
    bad_r={k:v for k,v in o['rad'].items() if k not in ALLOWED_RAD}
    print('шрифты вне DESIGN.md:',bad_f); print('текст < 11:',bad_s); print('скругления вне шкалы:',bad_r)
    print('отступы вне 8/16/24:',len(set(o['offscale'])),sorted(set(o['offscale']))[:6]); print('кнопки < 48:',o['small'][:6]); print('тени:',o['shadows'])
asyncio.run(main())
