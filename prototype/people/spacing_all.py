# 5 правил по всем экранам настоящего прототипа (v3 + наши), светлая и тёмная тема.
import asyncio, sys
from playwright.async_api import async_playwright
import os
URL='file://'+os.environ.get('PROTO','/path/to/prototype/index.html')
JS = r"""
() => {
 const ids=[...new Set([...document.querySelectorAll('#ph .scr')].map(e=>e.dataset.s))];
 const out={off:{},small:{},uneven:{},screens:ids};
 const add=(o,s,v)=>{(o[s]=o[s]||new Set()).add(v)};
 for(const s of ids){
  show(s,false);
  for(const root of document.querySelectorAll(`#ph .scr.on`)){
   for(const el of root.querySelectorAll('*')){
    if(el.closest('svg')||el.closest('.chat')) continue;
    const cs=getComputedStyle(el); if(cs.display==='none'||cs.visibility==='hidden') continue;
    const r=el.getBoundingClientRect(); if(!r.width||!r.height) continue;
    const vals=[cs.paddingTop,cs.paddingRight,cs.paddingBottom,cs.paddingLeft,cs.rowGap,cs.columnGap,cs.marginTop,cs.marginBottom].map(v=>Math.abs(parseFloat(v)||0));
    const bad=vals.filter(v=>v>0&&v%8!==0&&![2,4,34].includes(v));
    const name=(el.className&&typeof el.className==='string'?'.'+el.className.trim().split(/\s+/).slice(0,2).join('.'):el.tagName.toLowerCase());
    if(bad.length) add(out.off,s,`${name}:${[...new Set(bad)].join(',')}`);
    const tappable=el.tagName==='BUTTON'||el.getAttribute('role')==='button';
    if(tappable&&!el.classList.contains('hs')&&r.height<48&&!el.matches('.ch')) add(out.small,s,`${name} ${Math.round(r.height)}`);
    if(el.matches('.cd,.cd2,.note,.opt,.fl,.cd2')){const p=vals.slice(0,4); if(new Set(p).size>1) add(out.uneven,s,`${name} ${p.join('/')}`);}
   }
  }
 }
 const conv=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,[...v]]));
 return {off:conv(out.off),small:conv(out.small),uneven:conv(out.uneven),screens:ids};
}"""
async def main():
    tag=sys.argv[1]
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':900,'height':900},device_scale_factor=2)
        errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(500)
        tot={}
        for th in ['light','dark']:
            await pg.evaluate(f"document.getElementById('{'tl' if th=='light' else 'td'}').click()")
            r=await pg.evaluate(JS)
            for k in ('off','small','uneven'):
                tot[k]=tot.get(k,0)+sum(len(v) for v in r[k].values())
            if th=='light':
                print('экраны:',' '.join(r['screens']))
                if '-v' in sys.argv:
                    for k in ('off','small','uneven'):
                        for s,v in r[k].items(): print(k,s,'|',' ; '.join(sorted(v))[:400])
        print(f"{tag}: не на шкале 8: {tot['off']} · кнопки < 48: {tot['small']} · неравные отступы карточек: {tot['uneven']} · ошибки: {len(errs)}", errs[:2])
        for s in ['home','film','log','year','settings','ldate']:
            await pg.evaluate("document.getElementById('tl').click()")
            await pg.evaluate(f"hist=[];show('{s}',false)"); await pg.wait_for_timeout(150)
            await pg.locator('#ph').screenshot(path=f'all_{tag}_{s}.png')
        await b.close()
asyncio.run(main())
