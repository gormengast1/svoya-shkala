import asyncio, json, sys
from playwright.async_api import async_playwright

import os
URL = 'file://' + os.path.join(os.path.dirname(os.path.abspath(__file__)), 'harness2.html')
SHOTS = os.path.dirname(os.path.abspath(__file__))
res = {'checks': [], 'errors': []}

def ok(name, cond, extra=''):
    res['checks'].append((name, bool(cond), extra))

async def screen(pg):
    return await pg.evaluate("cur")

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 760, 'height': 900})
        pg.on('pageerror', lambda e: res['errors'].append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and res['errors'].append(m.text))
        await pg.goto(URL); await pg.wait_for_timeout(300)

        # вход: Главная → Люди за 1 нажатие
        await pg.click('.hs[data-go="people"]'); await pg.wait_for_timeout(150)
        ok('Главная → Люди: 1 нажатие', await screen(pg) == 'people')
        feed = '.pf[data-s="people"]'

        # части ленты за ≤1 нажатие из «Людей»
        async def from_feed(sel, expect, name):
            await pg.evaluate("render=null") if False else None
            await pg.evaluate("show('people',false)"); await pg.wait_for_timeout(100)
            el = pg.locator(f'{feed} {sel}').first
            vis = await el.count() > 0
            if not vis:
                ok(name, False, 'нет элемента'); return
            await el.scroll_into_view_if_needed(); await el.click(); await pg.wait_for_timeout(200)
            ok(name, await screen(pg) == expect, await screen(pg))

        await from_feed('button.cd[data-pf^="ev:"]', 'pevent', 'Люди → «Ты идёшь» (показ): 1')
        await from_feed('.mini', 'dating', 'Люди → «Идёте вместе?» анкеты: 1')
        await from_feed('.row .rb[data-pf="ev:cure"]', 'pevent', 'Люди → ближайший показ: 1')
        await from_feed('.row .rb[data-pf="ev:norw"]', 'pevent', 'Люди → книжная встреча: 1')
        await from_feed('#pfDat .cta', 'dating', 'Люди → знакомства (letterdate): 1')

        # «Иду» прямо в строке
        await pg.evaluate("show('people',false)"); await pg.wait_for_timeout(100)
        btn = pg.locator(f'{feed} .go[data-pf="rsvp:cure"]')
        await btn.scroll_into_view_if_needed(); await btn.click(); await pg.wait_for_timeout(150)
        ok('«Иду» в строке переключается', 'Иду ✓' in await pg.locator(f'{feed} .go[data-pf="rsvp:cure"]').inner_text())
        await pg.locator(f'{feed} .go[data-pf="rsvp:cure"]').click()

        # чипы прокручивают к блоку
        await pg.evaluate("show('people',false);document.getElementById('pfSc').scrollTop=0")
        await pg.click(f'{feed} [data-pf="chip:pfBooks"]'); await pg.wait_for_timeout(700)
        top = await pg.evaluate("document.getElementById('pfSc').scrollTop")
        ok('Чип «Книги» прокручивает ленту', top > 100, top)

        # показ без «Иду»: анкет нет, только число; после «Иду» — «Идёте вместе?»
        await pg.evaluate("show('people',false)")
        r = pg.locator(f'{feed} .row .rb[data-pf="ev:day"]'); await r.scroll_into_view_if_needed(); await r.click(); await pg.wait_for_timeout(150)
        ev = '.pf[data-s="pevent"]'
        txt = await pg.locator(ev).inner_text()
        ok('Показ до «Иду»: только число, без анкет', 'увидишь, когда нажмёшь' in txt and 'Смотреть анкеты' not in txt)
        await pg.click(f'{ev} .mb .p'); await pg.wait_for_timeout(150)
        txt = await pg.locator(ev).inner_text()
        ok('Показ после «Иду»: «Идёте вместе?» и кнопка анкет', 'ИДЁТЕ ВМЕСТЕ' in txt and 'Смотреть анкеты' in txt)

        # полный путь: показ → анкеты → мэтч → чат → назад до «Людей»
        await pg.click(f'{ev} [data-pf="dating"]'); await pg.wait_for_timeout(150)
        for _ in range(3):
            await pg.click('#kdLike'); await pg.wait_for_timeout(450)
        ok('3 × «интересно» → мэтч', await pg.evaluate("document.getElementById('kdm').classList.contains('on')"))
        await pg.click('#kdToChat'); await pg.wait_for_timeout(150)
        ok('Мэтч → чат', await pg.evaluate("document.getElementById('kdc').classList.contains('on')"))
        for _ in range(3):
            await pg.click('#kdBack'); await pg.wait_for_timeout(150)
        ok('Чат → «Назад» ×3 → «Люди» (нет тупика)', await screen(pg) == 'people', await screen(pg))

        # у каждого экрана раздела есть выход
        for s in ['people', 'pevent', 'dating']:
            await pg.evaluate(f"show('{s}',false)"); await pg.wait_for_timeout(100)
            has = await pg.locator(f'.scr[data-s="{s}"].on .tgb button, .scr[data-s="{s}"].on #kdBack').count()
            ok(f'Экран {s}: есть «Назад»', has > 0)
        await pg.evaluate("show('pevent',false)")
        await pg.click('.pf[data-s="pevent"] .tgb button'); await pg.wait_for_timeout(100)
        ok('Показ → «Назад» → «Люди»', await screen(pg) == 'people')
        await pg.click('.pf[data-s="people"] .tgb button'); await pg.wait_for_timeout(100)
        ok('«Люди» → «Назад» → Главная', await screen(pg) == 'home')

        # добавление события: Люди → Добавить → Переслать → Открыть → проверить → Опубликовать
        await pg.evaluate("hist=[];show('people',false);document.getElementById('pfSc').scrollTop=0"); await pg.wait_for_timeout(100)
        await pg.click('.pf[data-s="people"] .addb'); await pg.wait_for_timeout(120)
        ok('Люди → «Добавить событие»: 1', await screen(pg) == 'padd')
        await pg.click('.pf[data-s="padd"] [data-pf="scr:pbot"]'); await pg.wait_for_timeout(120)
        ok('Добавить → чат с ботом', await screen(pg) == 'pbot' and 'Нашёл 3 показа' in await pg.locator('.pf[data-s="pbot"]').inner_text())
        await pg.click('.pf[data-s="pbot"] .bbtn'); await pg.wait_for_timeout(120)
        txt = await pg.locator('.pf[data-s="pdraft"]').inner_text()
        ok('Черновик: пометка «проверь» и повтор', 'Проверь название' in txt and 'уже в афише' in txt)
        await pg.click('.pf[data-s="pdraft"] [data-pf="fix"] >> nth=0'); await pg.wait_for_timeout(120)
        ok('«Проверь» снимается выбором', 'Проверь название' not in await pg.locator('.pf[data-s="pdraft"]').inner_text())
        await pg.click('.pf[data-s="pdraft"] [data-pf="publish"]'); await pg.wait_for_timeout(150)
        ok('Опубликовать → Люди, новые показы видны автору', await screen(pg) == 'people' and 'Асако' in await pg.locator('.pf[data-s="people"]').inner_text())
        # домашний показ
        await pg.click('.pf[data-s="people"] .addb'); await pg.click('.pf[data-s="padd"] [data-pf="scr:phome"]'); await pg.wait_for_timeout(120)
        ok('Домашний показ: адрес скрыт до 3 часов', 'гости увидят' in await pg.locator('.pf[data-s="phome"]').inner_text())
        await pg.click('.pf[data-s="phome"] [data-pf="g:t"]'); await pg.wait_for_timeout(100)
        ok('Гость подтверждается', 'занято 2' in await pg.locator('.pf[data-s="phome"]').inner_text())
        await pg.click('.pf[data-s="phome"] .tgb button'); await pg.wait_for_timeout(100)
        ok('Домашний → «Назад» → Добавить', await screen(pg) == 'padd')
        await pg.click('.pf[data-s="padd"] .tgb button'); await pg.wait_for_timeout(100)
        ok('Добавить → «Назад» → Люди', await screen(pg) == 'people')
        # после показа и показ с языком
        await pg.evaluate("document.querySelector('[data-pscn=\"pafter\"]').click()"); await pg.wait_for_timeout(120)
        txt = await pg.locator('.pf[data-s="pafter"]').inner_text()
        ok('После показа: «был», шкала зала, «зал разделился», «вы оба были»', all(x in txt for x in ['ТЫ БЫЛ', 'ШКАЛА ЗАЛА', 'ЗАЛ РАЗДЕЛИЛСЯ', 'ВЫ ОБА БЫЛИ']))
        await pg.click('.pf[data-s="pafter"] [data-pf="dating"]'); await pg.wait_for_timeout(120)
        ok('«Вы оба были» → анкеты', await screen(pg) == 'dating')
        await pg.evaluate("document.querySelector('[data-pscn=\"pevent\"]').click()"); await pg.wait_for_timeout(120)
        txt = await pg.locator('.pf[data-s="pevent"]').inner_text()
        ok('Показ: язык и «лишний билет»', 'язык оригинала' in txt and 'лишний билет' in txt)
        # спрос «хочу на большом экране»
        await pg.evaluate("hist=[];show('people',false)"); await pg.wait_for_timeout(100)
        bb = pg.locator('.pf[data-s="people"] [data-pf="big"]'); await bb.scroll_into_view_if_needed(); await bb.click(); await pg.wait_for_timeout(120)
        ok('«Хочу на большом экране»: счётчик растёт', '43 человек' in await pg.locator('.pf[data-s="people"]').inner_text())

        # состояния из боковой панели + снимки в обеих темах
        states = ['normal', 'noprofile', 'moderation', 'limit', 'nobody', 'blocked', 'empty']
        expect = {'normal': 'Смотреть 9 анкет', 'noprofile': 'Создать анкету', 'moderation': 'анкету проверяют', 'limit': 'на сегодня всё',
                  'nobody': 'пока никого', 'blocked': '1 человек скрыт', 'empty': 'ПОКА ЗДЕСЬ ТИХО'}
        pg2 = await b.new_page(viewport={'width': 760, 'height': 900}, device_scale_factor=2)
        pg2.on('pageerror', lambda e: res['errors'].append(str(e)))
        await pg2.goto(URL); await pg2.wait_for_timeout(300)
        shots = []
        for i, s in enumerate(states):
            await pg2.evaluate(f"document.querySelector('[data-pstate=\"{s}\"]').click()"); await pg2.wait_for_timeout(150)
            t = await pg2.locator('.pf[data-s="people"]').inner_text()
            ok(f'Состояние {s}', expect[s] in t)
            if s in ('normal', 'empty', 'limit'):
                await pg2.evaluate("document.getElementById('ph').scrollIntoView()")
                el = pg2.locator('#ph'); path = fSHOTS + f'/st_{s}.png'
                await el.screenshot(path=path); shots.append(path)
        # тёмная тема
        await pg2.evaluate("document.getElementById('td').click()"); await pg2.evaluate("document.querySelector('[data-pstate=\"normal\"]').click()"); await pg2.wait_for_timeout(150)
        ok('Тёмная тема применяется', await pg2.evaluate("document.querySelector('.pf[data-s=\"people\"]').classList.contains('dk')"))
        await pg2.locator('#ph').screenshot(path=SHOTS + '/st_dark.png')
        await pg2.evaluate("document.querySelector('.pf[data-s=\"people\"] .sc').scrollTop=420"); await pg2.wait_for_timeout(100)
        await pg2.locator('#ph').screenshot(path=SHOTS + '/st_dark2.png')
        await pg2.evaluate("document.getElementById('tl').click();show('pevent',false)"); await pg2.wait_for_timeout(150)
        await pg2.locator('#ph').screenshot(path=SHOTS + '/st_event.png')
        for sc in ['pbot', 'pdraft', 'phome', 'pafter']:
            await pg2.evaluate("(sc) => { if (sc === 'pbot') document.querySelector('[data-pscn=pbot]').click(); else show(sc, false); }", sc)
            await pg2.wait_for_timeout(150)
            await pg2.locator('#ph').screenshot(path=SHOTS + f'/st_{sc}.png')
        await b.close()
    passed = sum(1 for c in res['checks'] if c[1])
    for n, c, e in res['checks']:
        print(('OK  ' if c else 'FAIL'), n, e if not c else '')
    print(f'{passed}/{len(res["checks"])} проверок, ошибок в консоли: {len(res["errors"])}', res['errors'][:3])

asyncio.run(main())
