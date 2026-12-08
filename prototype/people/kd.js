(function(){var ph=document.getElementById("ph");var t=document.createElement("template");t.innerHTML="<section class=\"scr kd\" data-s=\"people\" data-t=\"any\"><style>\n.kd{--k1:#1c2d59;--k2:#22396f;--kc:#2a4a98;--kl:rgba(190,210,255,.16);--ki:#f3f6ff;--km:#b8c7f0;--kg:#3fe08a;--kt:#3fd3c6;--ko:#ff8a3d;--kr:#ff6b55;--kv1:#5b62f0;--kv2:#9a68d8;--kn:#1a2a54}\n.kd .kw{width:393px;height:852px;position:relative;overflow:hidden;background:linear-gradient(180deg,var(--k1),var(--k2) 60%,#1f3366);color:var(--ki);font:600 13px/1.35 Inter,'JetBrains Mono',system-ui,sans-serif;user-select:none}\n.kd *{box-sizing:border-box}\n.kd .kh{font-family:\"Inter Tight\",Inter,system-ui,sans-serif;letter-spacing:-.045em;font-weight:900}\n.kd .tg{height:56px;display:flex;align-items:center;justify-content:space-between;padding:0 16px;font:15px system-ui,sans-serif;background:#16244a;border-bottom:1px solid var(--kl)}\n.kd .tg button{background:none;border:0;color:var(--ki);font:15px system-ui,sans-serif;padding:0;display:flex;align-items:center;gap:2px;cursor:pointer;min-height:44px}\n.kd .vw{position:absolute;top:56px;left:0;right:0;bottom:106px;display:flex;flex-direction:column;opacity:0;pointer-events:none;transition:opacity .3s}\n.kd .vw.on{opacity:1;pointer-events:auto}\n.kd .lg{display:inline-flex}.kd .lg i{width:15px;height:15px;border-radius:50%;margin-left:-5px;display:block}.kd .lg i:first-child{margin:0;background:var(--ko)}.kd .lg i:nth-child(2){background:var(--kg);mix-blend-mode:screen}.kd .lg i:nth-child(3){background:#45c8f0;mix-blend-mode:screen;border-radius:30%}\n.kd .pad{padding:12px 14px 0}\n.kd .eb{display:flex;align-items:center;gap:7px;font:800 9.5px Inter,sans-serif;letter-spacing:.16em;color:#c9d6ff}\n.kd .eb:before{content:\"\";width:8px;height:8px;border-radius:50%;background:var(--kg)}\n.kd .big{font-size:24px;margin:3px 0 1px;line-height:1.05}.kd .big em{font-style:normal;color:var(--kg)}\n.kd .sub{color:var(--km);font-weight:700;font-size:12px;margin-bottom:8px}\n.kd .deck{position:relative;height:486px}\n.kd .cd{position:absolute;inset:0;border-radius:16px;background:var(--kc);border:1px solid rgba(160,185,255,.28);overflow:hidden;touch-action:pan-y;transition:transform .35s cubic-bezier(.2,.8,.2,1),opacity .35s}\n.kd .cd.dr{transition:none}\n.kd .chd{height:38px;display:flex;justify-content:space-between;align-items:center;padding:0 12px;font:800 8.5px Inter,sans-serif;letter-spacing:.17em;background:repeating-linear-gradient(-55deg,rgba(255,255,255,.07) 0 2px,transparent 2px 26px),linear-gradient(90deg,var(--kv1),var(--kv2))}\n.kd .who{display:flex;gap:12px;align-items:center;padding:0 12px;margin-top:-6px}\n.kd .av{width:62px;height:62px;border-radius:50%;border:3px solid #fff;flex:none;display:grid;place-items:center;background:#33508f;color:#c9d6ff}\n.kd .av svg{width:22px;height:22px}\n.kd .nm{font-size:17px;margin-top:16px}.kd .nm span{font-size:13px;font-weight:700;margin-left:3px}\n.kd .ph{font-size:10px;font-weight:700;color:#c3d0f5;margin-top:2px}\n.kd .q{padding:8px 12px 0;font-weight:800;font-size:12px}\n.kd .ab{padding:4px 12px 8px;font-size:11px;line-height:1.4;font-weight:600;color:#d3ddfa;border-bottom:1px solid var(--kl);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}\n.kd .sec{padding:8px 12px 0;position:relative}\n.kd .lb{font:800 8.5px Inter,sans-serif;letter-spacing:.16em;color:#9fb3ea}\n.kd .ff{font-size:15px;margin:1px 0 7px}\n.kd .ht{position:absolute;right:12px;top:20px;color:var(--ko)}\n.kd .ps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}\n.kd .pst{aspect-ratio:2/3;border-radius:4px;position:relative;overflow:hidden;box-shadow:0 0 0 1px rgba(0,0,0,.35),0 4px 10px rgba(0,0,0,.35)}\n.kd .pst svg{position:absolute;inset:0;width:100%;height:100%;display:block}\n.kd .pt{font-size:8.5px;font-weight:700;color:#dbe4ff;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.kd .st{display:grid;grid-template-columns:1fr 1fr 1.2fr;text-align:center;padding:7px 0 6px;margin:4px 12px 0;border-bottom:1px solid var(--kl)}\n.kd .st b{font:900 15px \"Inter Tight\",Inter,sans-serif;display:block}.kd .st span{font-size:9.5px;font-weight:700;color:#a7b9ea}\n.kd .sr{color:var(--kg);font-size:12px;letter-spacing:-1px}\n.kd .rw{padding:7px 12px 3px;font-size:10.5px;color:#d5defa;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.kd .rw b{font-weight:800}\n.kd .mt{display:flex;justify-content:space-between;padding:2px 12px;font-size:9.5px;font-weight:700;color:#cbd6f7}\n.kd .mt span:first-child:before{content:\"\";display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--kg);margin-right:5px}\n.kd .sp{position:absolute;top:60px;padding:4px 10px;border:3px solid;border-radius:8px;font:900 20px \"Inter Tight\",Inter,sans-serif;opacity:0}\n.kd .sp.l{left:14px;color:var(--kt);transform:rotate(-14deg)}.kd .sp.p{right:14px;color:var(--kr);transform:rotate(14deg)}\n.kd .ac{display:flex;align-items:center;justify-content:space-between;padding:10px 6px 0}\n.kd .bt{width:60px;height:60px;border-radius:50%;border:2.5px solid;display:flex;flex-direction:column;align-items:center;justify-content:center;font:800 9px Inter,sans-serif;cursor:pointer;color:var(--ki)}\n.kd .bt:active{transform:scale(.92)}\n.kd .bt svg{width:22px;height:22px;fill:none;stroke-width:2.6;stroke-linecap:round}\n.kd .bp{background:#3f3466;border-color:var(--kr)}.kd .bp svg{stroke:var(--kr)}\n.kd .bl{background:#1f6a86;border-color:var(--kt)}.kd .bl svg{stroke:#bff8f1}\n.kd .hn{font-weight:700;font-size:10px;color:#c6d3f7;text-align:center;line-height:1.3}\n.kd #kdm{align-items:center;text-align:center;background:radial-gradient(60% 40% at 50% 40%,rgba(70,200,210,.45),transparent 70%)}\n.kd #kdm .lg{margin-top:70px;animation:kp .6s cubic-bezier(.3,1.6,.5,1) both}.kd #kdm .lg i{width:40px;height:40px;margin-left:-13px}.kd #kdm .lg i:first-child{margin:0}\n.kd .gh{color:var(--kg);font-size:30px;margin-top:4px;animation:kb 1.3s .6s infinite}\n.kd #kdm h2{font-size:34px;margin:30px 0 8px;animation:kp .6s .15s cubic-bezier(.3,1.6,.5,1) both}\n.kd #kdm p{margin:0;color:#dfe7ff;font-weight:700;line-height:1.5}\n.kd .pl{margin-top:12px;padding:5px 12px;border-radius:999px;border:1.5px solid var(--kt);background:rgba(63,211,198,.22);font-size:10.5px;font-weight:700}.kd .pl b{color:var(--kg)}\n.kd .pa{display:flex;gap:16px;margin-top:26px;align-items:center}\n.kd .pa .av{width:70px;height:70px}\n.kd .pa .av.open{background:repeating-linear-gradient(45deg,#6f86c9 0 6px,#5a71b6 6px 12px);color:#fff;font:800 10px Inter,sans-serif}\n.kd .pn{font-size:11px;color:#c6d3f7;margin-top:10px;max-width:290px;line-height:1.4}\n.kd .mb{margin-top:16px;min-height:44px;padding:0 20px;border-radius:999px;border:0;background:var(--kg);color:#0e3b22;font:800 13px Inter,sans-serif;cursor:pointer}\n.kd .mb.done{background:rgba(63,224,138,.18);color:#bff5d6;border:1.5px solid var(--kg)}\n.kd .go{margin-top:auto;margin-bottom:18px;min-height:44px;font-size:12px;font-weight:800;color:#dbe4ff;background:none;border:0;cursor:pointer}\n@keyframes kp{from{transform:scale(.4);opacity:0}}\n@keyframes kb{0%,100%{transform:scale(1)}15%{transform:scale(1.18)}30%{transform:scale(1)}45%{transform:scale(1.1)}}\n@keyframes ku{from{transform:translateY(10px);opacity:0}}\n@keyframes kt{0%,100%{opacity:.25}40%{opacity:1}}\n.kd .chh{display:flex;align-items:center;gap:10px;padding:8px 14px;border-bottom:1px solid var(--kl)}\n.kd .chh .av{width:30px;height:30px;border-width:1.5px}.kd .chh .av svg{width:14px;height:14px}.kd .chh .av.open{font-size:7px}\n.kd .cn{font:900 13.5px \"Inter Tight\",Inter,sans-serif;letter-spacing:-.03em}\n.kd .cs{font-size:9.5px;font-weight:700;color:#c7d4f7}.kd .cs:before{content:\"\\25CF \";color:var(--kg)}.kd .cs.off:before{color:#8090b8}\n.kd .th{flex:1;padding:16px 14px;display:flex;flex-direction:column;overflow:hidden}\n.kd .dy{text-align:center;font:800 8.5px Inter,sans-serif;letter-spacing:.14em;color:#b3c2ea}\n.kd .wy{text-align:center;font-size:11px;font-weight:700;color:#d1dcfa;margin:8px 0 18px;line-height:1.45}\n.kd .wy i{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#2ea777;margin:0 auto 8px;color:#bfffe0;font-style:normal;font-size:10px}\n.kd .wy b{color:#fff}.kd .wy em{font-style:normal;color:var(--kg)}\n.kd .ms{display:flex;align-items:flex-end;gap:6px;margin-bottom:10px;animation:ku .3s both;justify-content:flex-end}\n.kd .bb{background:#3f6ae6;padding:8px 12px;border-radius:14px 14px 4px 14px;font-size:11.5px;font-weight:700;max-width:78%}\n.kd .bk{align-self:center;margin-top:18px;background:#3e64d8;border:1.5px solid #6f93ff;border-radius:8px;padding:9px 16px;font-size:12px;font-weight:800;display:flex;gap:8px;align-items:center;animation:kp .45s cubic-bezier(.3,1.6,.5,1) both}\n.kd .ty{display:none;gap:4px;padding:10px 12px;background:#2b4c9c;border-radius:14px;width:max-content}.kd .ty b{width:5px;height:5px;border-radius:50%;background:#cfe0ff;animation:kt 1s infinite}.kd .ty b:nth-child(2){animation-delay:.15s}.kd .ty b:nth-child(3){animation-delay:.3s}\n.kd .cp{padding:8px 12px 4px;border-top:1px solid var(--kl)}\n.kd .fd{display:flex;align-items:center;background:#3a62cf;border-radius:999px;padding:4px 4px 4px 14px;border:1px solid rgba(255,255,255,.18)}\n.kd .fd input{flex:1;background:none;border:0;color:#fff;font:700 13px Inter,sans-serif;outline:none;height:36px}\n.kd .fd input::placeholder{color:#c6d5ff}\n.kd .sd{width:36px;height:36px;border-radius:50%;border:0;background:var(--kg);display:grid;place-items:center;cursor:pointer;flex:none}\n.kd .sd svg{width:15px;height:15px;fill:#0e3b22}\n.kd .tp{text-align:center;font-size:9px;font-weight:700;color:#aab9e3;padding:6px 0 0}\n.kd .dead .fd{background:#2a3f78;opacity:.7}\n.kd .nv{position:absolute;left:0;right:0;bottom:0;padding:8px 16px 34px;display:flex;gap:10px;align-items:center;background:var(--kn);border-top:1px solid var(--kl)}\n.kd .nv nav{flex:1;height:64px;border-radius:999px;background:#22386e;border:1.5px solid rgba(190,210,255,.35);display:flex;justify-content:space-around;align-items:center}\n.kd .kbtn{font:inherit;color:inherit}\n.kd .nv nav span{font:600 11px Inter,sans-serif;display:flex;flex-direction:column;align-items:center;gap:2px;width:64px;font-size:11px;color:#9fb0de}\n.kd .nv nav span.on{color:var(--kg)}\n.kd .nv svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}\n.kd .nv .pb{width:64px;height:64px;border-radius:32px;border:1.5px solid rgba(190,210,255,.35);background:var(--ko);display:grid;place-items:center;color:#161615}\n.kd .kbtn{background:none;border:0;padding:0;cursor:pointer}\n.kd button:focus-visible{outline:3px solid var(--kg);outline-offset:2px}\n@media (prefers-reduced-motion:reduce){.kd *{animation:none!important;transition:none!important}}\n</style><div class=\"kw\"><svg width=\"0\" height=\"0\" style=\"position:absolute\" aria-hidden=\"true\"><filter id=\"kdGrain\"><feTurbulence type=\"fractalNoise\" baseFrequency=\".9\" numOctaves=\"2\" stitchTiles=\"stitch\"/><feColorMatrix values=\"0 0 0 0 .08  0 0 0 0 .08  0 0 0 0 .07  0 0 0 .7 0\"/></filter></svg>\n<div class=\"tg\"><button id=\"kdBack\" aria-label=\"Назад\"><svg width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M19 12H5M11 6l-6 6 6 6\"/></svg> Назад</button><span style=\"font-weight:600\">Люди</span><span class=\"lg\" style=\"width:84px;justify-content:flex-end\"><i></i><i></i><i></i></span></div>\n\n<div class=\"vw on\" id=\"kdd\"><div class=\"pad\">\n <div class=\"eb\">ЗНАКОМСТВА ПО ВКУСУ</div>\n <div class=\"big kh\">найди свою пару<em>.</em></div>\n <div class=\"sub\">по четырём любимым фильмам.</div>\n <div class=\"deck\" id=\"kdDeck\"></div>\n <div class=\"ac\">\n  <button class=\"bt bp\" id=\"kdPass\" aria-label=\"Мимо\"><svg viewBox=\"0 0 24 24\"><path d=\"M6 6l12 12M18 6 6 18\"/></svg>мимо</button>\n  <div class=\"hn\">листай — следующий<br>поворот сюжета</div>\n  <button class=\"bt bl\" id=\"kdLike\" aria-label=\"Интересно\"><svg viewBox=\"0 0 24 24\"><path d=\"M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z\"/></svg>интересно</button>\n </div></div></div>\n\n<div class=\"vw\" id=\"kdm\">\n <span class=\"lg\"><i></i><i></i><i></i></span><div class=\"gh\">&#9829;</div>\n <h2 class=\"kh\">это взаимно!</h2>\n <p>вы с <b>existentialcrisis</b><br>совпали по вкусу.</p>\n <div class=\"pl\">совместимость: <b>93%</b></div>\n <div class=\"pa\"><div class=\"av\" id=\"kdMe\"></div><span style=\"color:var(--kg);font-size:20px\">&#9829;</span><div class=\"av\" id=\"kdThey\"></div></div>\n <button class=\"mb\" id=\"kdShow\">Показать моё фото</button>\n <div class=\"pn\" id=\"kdNote\">Фото видно, только если человек сам его открыл. Твоё — по кнопке, его — когда он решит.</div>\n <button class=\"go\" id=\"kdToChat\">Написать &rarr;</button>\n</div>\n\n<div class=\"vw\" id=\"kdc\">\n <div class=\"chh\"><div class=\"av\" id=\"kdChAv\"></div><div style=\"flex:1\"><div class=\"cn\">existentialcrisis</div><div class=\"cs\" id=\"kdCs\">в сети</div></div></div>\n <div class=\"th\" id=\"kdTh\">\n  <div class=\"dy\">СЕГОДНЯ · 9:41</div>\n  <div class=\"wy\"><i>&#9829;</i>вы совпали, потому что оба поставили<br><b>«Сядь за руль моей машины»</b> <em>&#9733;&#9733;&#9733;&#9733;&#9733;</em></div>\n  <div class=\"ty\" id=\"kdTy\"><b></b><b></b><b></b></div>\n </div>\n <div class=\"cp\" id=\"kdCp\"><form class=\"fd\" id=\"kdForm\"><input id=\"kdIn\" aria-label=\"Сообщение\" placeholder=\"сообщение...\" autocomplete=\"off\" value=\"какой твой любимый фильм Линча?\"><button class=\"sd\" aria-label=\"Отправить\"><svg viewBox=\"0 0 24 24\"><path d=\"M3 11.5 21 3l-6.5 18-3-7.5z\"/></svg></button></form>\n <div class=\"tp\" id=\"kdTp\">будь собой. если только ты не красный флаг.</div></div>\n</div>\n\n<div class=\"nv\"><nav aria-label=\"Разделы\">\n <button class=\"kbtn\" data-kgo=\"home\"><span><svg viewBox=\"0 0 24 24\"><path d=\"M4 10.5 12 4l8 6.5V20H4z\"/></svg>Главная</span></button>\n <span><svg viewBox=\"0 0 24 24\"><circle cx=\"11\" cy=\"11\" r=\"6.5\"/><path d=\"m20 20-4.2-4.2\"/></svg>Поиск</span>\n <span class=\"on\"><svg viewBox=\"0 0 24 24\"><path d=\"M5 5h14v10H10l-4 4v-4H5z\"/></svg>Люди</span>\n <button class=\"kbtn\" data-kgo=\"year\"><span><svg viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"8.5\" r=\"4\"/><path d=\"M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5\"/></svg>Профиль</span></button>\n</nav><span class=\"pb\" aria-hidden=\"true\"><svg viewBox=\"0 0 24 24\" style=\"width:28px;height:28px\"><path d=\"M12 5v14M5 12h14\"/></svg></span></div>\n</div></section>";ph.insertBefore(t.content,ph.querySelector(".hs"));})();
{
const KP=[
 {n:'hopelessromantic',a:20,q:'«ищу своего мистера Дарси»',ab:'Плачу на финалах, даже если знаю их наизусть. Ищу человека для вечеров под пледом и долгих разговоров после титров.',f:[['Ла-Ла Ленд','2016','#2c2a7a','#f7c64a','pair'],['Дневник памяти','2004','#9fd3e8','#2b4a6b','rain'],['10 причин моей ненависти','1999','#f2f2f2','#d43b5a','stripes'],['Гордость и предубеждение','2005','#26303c','#f1e6c8','field']],s:['428','73','4,2',4],r:'<b>недавно</b> снова «Гордость и предубеждение». серьёзно.',m:'89% эмоционального урона',w:'61 в «Хочу»'},
 {n:'literallytylerdurden',a:21,q:'«ты не поймёшь. это про общество.»',ab:'Пересказываю «Бойцовский клуб» на вечеринках и не стыжусь. Пишу длинные рецензии, читаю их вслух. Ищу того, кто дослушает.',f:[['Бойцовский клуб','1999','#f06aa8','#fff27a','soap'],['Американский психопат','2000','#e9e9ef','#b3122a','figure'],['Волк с Уолл-стрит','2013','#2b3a8c','#f5f5f5','city'],['Джокер','2019','#d64a3a','#ffd9a0','stairs']],s:['1 247','312','3,1',3],r:'<b>недавно</b> написал рецензию на 9 абзацев о «Бойцовском клубе»',m:'87% претенциозности',w:'108 в «Хочу»'},
 {n:'existentialcrisis',a:20,q:'«ищу, с кем помолчать после трёхчасового фильма.»',ab:'Медленное кино, ночные сеансы и тишина после. Могу час обсуждать один кадр. Хамагути — лучший режиссёр, спорить готова.',f:[['Человек, который спит','1974','#e9e9e6','#151515','figure'],['Американская ночь','1973','#121418','#f4f4f4','camera'],['Сядь за руль моей машины','2021','#c2201f','#fff4f0','car'],['Исцеление','1997','#1d2a24','#cfe3d4','sun']],s:['2 103','876','3,8',4],r:'<b>недавно</b> «Исцеление» в 2:47 ночи',m:'98% совпадение вкуса',w:'47 в «Хочу»'}
];
const $k=id=>document.getElementById(id),kesc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const LOCK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const MOTIF={
 pair:(i,b)=>`<circle cx="50" cy="52" r="30" fill="${i}" opacity=".9"/><path d="M38 150v-48l6-14 6 14v48M58 150v-46l6-14 6 14v46" fill="${b}" stroke="${i}" stroke-width="2"/>`,
 rain:(i)=>`${[...Array(14)].map((_,k)=>`<path d="M${(k*13)%100+4} ${(k*29)%90} l-4 14" stroke="${i}" stroke-width="1.5" opacity=".7"/>`).join('')}<path d="M20 112c10-16 50-16 60 0" fill="none" stroke="${i}" stroke-width="4"/>`,
 stripes:(i)=>`${[...Array(6)].map((_,k)=>`<rect x="0" y="${k*18}" width="100" height="9" fill="${i}" opacity="${.15+k*.12}"/>`).join('')}`,
 field:(i)=>`<rect y="86" width="100" height="64" fill="${i}" opacity=".25"/><circle cx="70" cy="40" r="16" fill="${i}" opacity=".85"/><path d="M46 86v-22l4-8 4 8v22" fill="${i}"/>`,
 soap:(i)=>`<rect x="22" y="34" width="56" height="42" rx="10" fill="${i}"/><text x="50" y="62" font-size="11" font-weight="900" text-anchor="middle" fill="#f06aa8" font-family="Inter Tight,Inter,sans-serif">SOAP</text>`,
 figure:(i)=>`<circle cx="50" cy="42" r="13" fill="${i}"/><path d="M28 108c2-28 12-42 22-42s20 14 22 42z" fill="${i}"/>`,
 city:(i)=>`${[[8,60],[24,40],[40,70],[56,30],[72,55],[86,45]].map(([x,h])=>`<rect x="${x}" y="${110-h}" width="13" height="${h}" fill="${i}" opacity=".85"/>`).join('')}`,
 stairs:(i)=>`${[...Array(7)].map((_,k)=>`<rect x="${k*14}" y="${40+k*10}" width="${100-k*14}" height="10" fill="${i}" opacity="${.35+k*.08}"/>`).join('')}<circle cx="30" cy="30" r="7" fill="${i}"/>`,
 camera:(i)=>`<circle cx="36" cy="44" r="14" fill="none" stroke="${i}" stroke-width="5"/><circle cx="64" cy="44" r="14" fill="none" stroke="${i}" stroke-width="5"/><rect x="26" y="62" width="48" height="30" rx="3" fill="${i}"/><path d="M74 70l14-8v30l-14-8z" fill="${i}"/>`,
 car:(i)=>`<path d="M14 92h72l-8-20H30z" fill="${i}"/><circle cx="32" cy="94" r="7" fill="#1a1a1a"/><circle cx="68" cy="94" r="7" fill="#1a1a1a"/><path d="M0 104h100" stroke="${i}" stroke-width="1.5" opacity=".6"/>`,
 sun:(i)=>`<circle cx="50" cy="56" r="24" fill="${i}" opacity=".9"/><path d="M0 98h100" stroke="${i}" stroke-width="2"/><path d="M20 98l14-18 10 12 12-20 24 26z" fill="${i}" opacity=".5"/>`
};
const kposter=f=>`<div class="pst"><svg viewBox="0 0 100 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100" height="150" fill="${f[2]}"/>${MOTIF[f[4]](f[3],f[2])}<rect width="100" height="150" filter="url(#kdGrain)" opacity=".35"/><rect x="3" y="3" width="94" height="144" fill="none" stroke="${f[3]}" stroke-width=".8" opacity=".5"/><text x="94" y="12" text-anchor="end" font-size="8" font-weight="700" fill="${f[3]}" font-family="Inter,sans-serif">${f[1]}</text><foreignObject x="6" y="112" width="88" height="34"><div xmlns="http://www.w3.org/1999/xhtml" style="font:900 ${f[0].length>14?8.5:10.5}px/1.02 'Inter Tight',Inter,sans-serif;hyphens:auto;overflow-wrap:break-word;letter-spacing:-.02em;text-transform:uppercase;color:${f[3]};display:flex;align-items:flex-end;height:100%">${kesc(f[0])}</div></foreignObject></svg></div>`;
const kcard=(p,i)=>`<article class="cd" style="z-index:${10-i}"><div class="sp l">ИНТЕРЕСНО</div><div class="sp p">МИМО</div>
 <div class="chd"><span>УЧАСТНИК КИНОКУБРИКА</span><span>0${i+1} / 03</span></div>
 <div class="who"><div class="av" aria-label="Фото скрыто">${LOCK}</div><div style="flex:1;min-width:0"><div class="nm kh">${kesc(p.n)}<span>${p.a}</span></div><div class="ph">фото — после взаимного «Интересно»</div></div></div>
 <div class="q">${kesc(p.q)}</div><div class="ab">${kesc(p.ab)}</div>
 <div class="sec"><div class="lb">СОВМЕСТИМОСТЬ ВКУСОВ</div><div class="ff kh">четыре любимых</div><span class="ht">&#9829;</span>
 <div class="ps">${p.f.map(f=>`<div>${kposter(f)}<div class="pt">${kesc(f[0])}</div></div>`).join('')}</div></div>
 <div class="st"><div><b>${p.s[0]}</b><span>фильмов</span></div><div><b>${p.s[1]}</b><span>рецензий</span></div><div><b><span class="sr">${'&#9733;'.repeat(p.s[3])}<span style="opacity:.35">${'&#9733;'.repeat(5-p.s[3])}</span></span> ${p.s[2]}</b><span>средняя</span></div></div>
 <div class="rw">${p.r}</div><div class="mt"><span>${kesc(p.m)}</span><span>${kesc(p.w)}</span></div></article>`;
let ki=0,kbusy=false,ksent=false;
const kview=id=>document.querySelectorAll('.kd .vw').forEach(v=>v.classList.toggle('on',v.id===id));
function kdeal(){ki=0;$k('kdDeck').innerHTML=KP.map(kcard).join('');kbind()}
function kfly(d){if(kbusy)return;const c=$k('kdDeck').children[ki];if(!c)return;kbusy=true;
 c.querySelector(d>0?'.sp.l':'.sp.p').style.opacity=1;c.style.transform=`translateX(${d*480}px) rotate(${d*22}deg)`;c.style.opacity=0;
 const last=ki===KP.length-1;ki++;
 setTimeout(()=>{kbusy=false;if(last){if(d>0)kview('kdm');else kdeal()}else if(d>0)say('Отправили «Интересно». Если ответят тем же — будет мэтч')},380)}
function kbind(){[...$k('kdDeck').children].forEach(c=>{let x0=null,dx=0;
 c.addEventListener('pointerdown',e=>{if(c!==$k('kdDeck').children[ki])return;x0=e.clientX;c.classList.add('dr');c.setPointerCapture(e.pointerId)});
 c.addEventListener('pointermove',e=>{if(x0===null)return;dx=e.clientX-x0;c.style.transform=`translateX(${dx}px) rotate(${dx/18}deg)`;c.querySelector('.sp.l').style.opacity=Math.max(0,dx/100);c.querySelector('.sp.p').style.opacity=Math.max(0,-dx/100)});
 const up=()=>{if(x0===null)return;x0=null;c.classList.remove('dr');if(Math.abs(dx)>90)kfly(Math.sign(dx));else{c.style.transform='';c.querySelectorAll('.sp').forEach(s=>s.style.opacity=0)}dx=0};
 c.addEventListener('pointerup',up);c.addEventListener('pointercancel',up)})}
function kreset(){ksent=false;kdeal();kview('kdd');
 [$k('kdMe'),$k('kdThey'),$k('kdChAv')].forEach(a=>{a.className='av';a.innerHTML=LOCK});
 const b=$k('kdShow');b.className='mb';b.textContent='Показать моё фото';b.disabled=false;
 $k('kdNote').textContent='Фото видно, только если человек сам его открыл. Твоё — по кнопке, его — когда он решит.';
 $k('kdTh').querySelectorAll('.ms,.bk').forEach(n=>n.remove());$k('kdCs').textContent='в сети';$k('kdCs').classList.remove('off');
 $k('kdCp').classList.remove('dead');$k('kdIn').disabled=false;$k('kdIn').placeholder='сообщение...';$k('kdIn').value='какой твой любимый фильм Линча?';$k('kdTp').textContent='будь собой. если только ты не красный флаг.'}
$k('kdPass').onclick=()=>kfly(-1);$k('kdLike').onclick=()=>kfly(1);
$k('kdShow').onclick=()=>{const b=$k('kdShow');if(b.disabled)return;b.disabled=true;b.className='mb done';b.textContent='Твоё фото открыто';
 const me=$k('kdMe');me.className='av open';me.textContent='ТЫ';$k('kdNote').textContent='existentialcrisis видит твоё фото. Его фото — когда он сам откроет.';
 setTimeout(()=>{[$k('kdThey'),$k('kdChAv')].forEach(a=>{a.className='av open';a.textContent='ФОТО'});$k('kdNote').textContent='existentialcrisis тоже открыл фото.'},1800)};
$k('kdToChat').onclick=()=>kview('kdc');
$k('kdBack').onclick=()=>{const on=document.querySelector('.kd .vw.on').id;if(on==='kdd'){show('home',false)}else kview(on==='kdc'?'kdm':'kdd')};
document.querySelectorAll('.kd [data-kgo]').forEach(b=>b.onclick=()=>show(b.dataset.kgo,false));
$k('kdForm').addEventListener('submit',e=>{e.preventDefault();const v=$k('kdIn').value.trim();if(!v||ksent)return;ksent=true;
 const m=document.createElement('div');m.className='ms';m.innerHTML='<div class="bb"></div>';m.querySelector('.bb').textContent=v;
 $k('kdTh').insertBefore(m,$k('kdTy'));$k('kdIn').value='';
 setTimeout(()=>{$k('kdTy').style.display='flex'},700);
 setTimeout(()=>{$k('kdTy').style.display='none';const b=document.createElement('div');b.className='bk';b.innerHTML='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>вас заблокировали.';$k('kdTh').appendChild(b);
  $k('kdCs').textContent='недоступен';$k('kdCs').classList.add('off');$k('kdCp').classList.add('dead');$k('kdIn').disabled=true;$k('kdIn').placeholder='Ну и…';$k('kdTp').textContent='этот пользователь больше недоступен'},2600)});
kreset();const kj=document.querySelector('[data-jump="people"]');if(kj)kj.addEventListener('click',kreset);

/* Раздел «Люди»: лента событий и людей в Ретро-комиксе; letterdate (data-s="ldate") — одна из частей. */
{
const ph=document.getElementById('ph');
const dsec=document.querySelector('.kd[data-s="people"]');if(dsec)dsec.dataset.s='ldate';
const css=`.pf{--tomato:#FF5A3C;--lilac:#8C7CFF;--butter:#FFD24A;--lime:#C6F36B;--ice:#9FD8F5;--on:#161615;--bg:#F4F1E8;--sf:#FFFDF7;--rs:#E9E5D8;--ln:#D6D1C2;--tx:#161615;--t2:#3D3C38;--t3:#66645D;--limeInk:#3F6B00;--butterInk:#7A5A00}
.pf.dk{--bg:#161615;--sf:#222220;--rs:#2E2E2B;--ln:#3A3A36;--tx:#F4F1E8;--t2:#C9C6BC;--t3:#9C9A92;--limeInk:#C6F36B;--butterInk:#FFD24A}
.pf .w{width:393px;height:852px;display:flex;flex-direction:column;background:var(--bg);color:var(--tx);font:13px/18px 'JetBrains Mono',monospace;position:relative;overflow:hidden}
.pf *{box-sizing:border-box}.pf button{font:inherit;color:inherit;cursor:pointer}
.pf .tgb{height:56px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:0 16px;font:15px system-ui,sans-serif;border-bottom:1px solid var(--ln);background:var(--bg)}
.pf .tgb button{background:none;border:0;padding:0;font:15px system-ui,sans-serif;min-height:44px;display:flex;align-items:center;gap:2px}
.pf .dots{display:inline-flex;width:32px;height:32px;border-radius:16px;border:1.5px solid var(--tx);align-items:center;justify-content:center;font-weight:700}
.pf .sc{flex:1;overflow-y:auto;overflow-x:hidden;padding:16px 16px 24px;display:flex;flex-direction:column;gap:16px;scrollbar-width:none}.pf .sc::-webkit-scrollbar{display:none}
.pf .sc>*{flex-shrink:0}
.pf .D{font-family:Oswald,sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:.01em}
.pf .h1{font-size:34px;line-height:34px;margin:0}.pf .h2{font-size:22px;line-height:24px;margin:0}
.pf .lb{font:500 12px Oswald,sans-serif;text-transform:uppercase;letter-spacing:.06em;color:var(--t3)}
.pf .sm{font-size:11px;line-height:14px}.pf .t2{color:var(--t2)}.pf .t3{color:var(--t3)}
.pf .chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;margin:-8px -16px;padding:8px 16px;position:sticky;top:-16px;z-index:3;background:var(--bg)}.pf .chips::-webkit-scrollbar{display:none}
.pf .ch{flex:none;height:36px;padding:0 14px;border-radius:999px;border:1.5px solid var(--ln);background:var(--sf);font-size:12px}
.pf .ch.on{background:var(--tx);color:var(--bg);border-color:var(--tx)}
.pf .cd{border-radius:24px;padding:16px;border:1.5px solid var(--tx);position:relative;overflow:hidden}
.pf .row{display:flex;align-items:center;gap:16px;min-height:64px;border-bottom:1px solid var(--ln);padding:8px 0}
.pf .row:last-child{border-bottom:0}
.pf .rb{flex:1;min-width:0;text-align:left;background:none;border:0;padding:0;display:flex;align-items:center;gap:16px}
.pf .ell{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.pf .mp{width:40px;height:60px;flex:none;border-radius:6px;overflow:hidden;border:1.5px solid var(--tx)}
.pf .mp .pst{box-shadow:none;border-radius:0}
.pf .pst{position:relative;overflow:hidden;width:100%;height:100%;display:block}.pf .pst svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.pf .go{flex:none;height:36px;min-width:64px;padding:0 12px;border-radius:999px;border:1.5px solid var(--tx);background:var(--sf);font-size:12px}
.pf .go.on{background:var(--lime);color:var(--on)}
.pf .av{width:36px;height:36px;border-radius:18px;background:var(--rs);display:grid;place-items:center;font:700 13px Oswald,sans-serif;flex:none}
.pf .bar{height:6px;border-radius:3px;background:var(--rs);overflow:hidden;margin-top:8px}.pf .bar i{display:block;height:100%;background:var(--lilac)}
.pf .strip{display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding-inline:16px;margin:0 -16px;padding:2px 16px;scrollbar-width:none}.pf .strip::-webkit-scrollbar{display:none}
.pf .mini{scroll-snap-align:start;flex:none;width:228px;border-radius:16px;overflow:hidden;background:#2a4a98;color:#f3f6ff;border:1.5px solid var(--tx);text-align:left;padding:0}
.pf .mini .hd{height:26px;display:flex;align-items:center;justify-content:space-between;padding:0 8px;font:800 8px Inter,sans-serif;letter-spacing:.15em;background:repeating-linear-gradient(-55deg,rgba(255,255,255,.07) 0 2px,transparent 2px 22px),linear-gradient(90deg,#5b62f0,#9a68d8)}
.pf .mini .bd{padding:8px 16px 10px;font:700 11px/1.35 Inter,sans-serif}
.pf .mini .ps4{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:8px}
.pf .mini .pc{display:flex;justify-content:space-between;margin-top:8px;font-size:10px;color:#c9d6ff}.pf .mini .pc b{color:#3fe08a}
.pf .ld{background:linear-gradient(180deg,#1c2d59,#22396f);color:#f3f6ff;border-color:var(--tx)}
.pf .ld .lg{display:inline-flex}.pf .ld .lg i{width:16px;height:16px;border-radius:50%;margin-left:-5px}.pf .ld .lg i:first-child{margin:0;background:#ff8a3d}.pf .ld .lg i:nth-child(2){background:#3fe08a;mix-blend-mode:screen}.pf .ld .lg i:nth-child(3){background:#45c8f0;mix-blend-mode:screen;border-radius:30%}
.pf .ld .t{font:900 22px/1.05 'Inter Tight',Inter,sans-serif;letter-spacing:-.045em;margin:10px 0 4px}.pf .ld .t em{font-style:normal;color:#3fe08a}
.pf .ld .s{font:700 12px Inter,sans-serif;color:#b8c7f0}
.pf .ld .cta{margin-top:16px;min-height:44px;padding:0 18px;border-radius:999px;border:0;background:#3fe08a;color:#0e3b22;font:800 13px Inter,sans-serif}
.pf .ld .bdg{position:absolute;right:14px;top:14px;background:#ff8a3d;color:#161615;border-radius:999px;padding:2px 9px;font:800 11px Inter,sans-serif}
.pf .ld .ps3{display:flex;gap:4px;position:absolute;right:14px;bottom:14px;width:96px}.pf .ld .ps3>*{flex:1}
.pf .nav{flex:none;padding:8px 16px 34px;display:flex;gap:8px;align-items:center;background:var(--bg)}
.pf .nav nav{flex:1;height:64px;border-radius:999px;background:var(--sf);border:1.5px solid var(--tx);display:flex;justify-content:space-around;align-items:center}
.pf .nav nav button,.pf .nav nav span{background:none;border:0;display:flex;flex-direction:column;align-items:center;gap:2px;width:64px;font-size:11px;color:var(--t3)}
.pf .nav nav .on{color:var(--tx);font-weight:700}
.pf svg.i{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;flex:none}
.pf .plus{width:64px;height:64px;border-radius:32px;border:1.5px solid var(--tx);background:var(--tomato);color:var(--on);display:grid;place-items:center}
.pf .hero{height:300px;margin:-16px -16px 0;border-bottom:1.5px solid var(--tx);position:relative}.pf .hero .pst{border-radius:0;height:100%;aspect-ratio:auto;box-shadow:none}
.pf .meta{display:grid;grid-template-columns:1fr 1fr;gap:8px}.pf .meta div{background:var(--sf);border:1.5px solid var(--ln);border-radius:16px;padding:16px}
.pf .mb{flex:none;padding:8px 16px 34px;display:flex;gap:8px;background:var(--bg)}
.pf .mb button{flex:1;min-height:52px;border-radius:16px;border:1.5px solid var(--tx);font:700 15px 'JetBrains Mono',monospace}
.pf .mb .p{background:var(--tomato);color:var(--on)}.pf .mb .p.on{background:var(--lime)}.pf .mb .s{background:var(--sf)}
.pf .lock{display:flex;gap:-8px}.pf .lock span{width:34px;height:34px;border-radius:17px;background:#33508f;border:2px solid var(--bg);margin-left:-8px;display:grid;place-items:center;color:#c9d6ff}.pf .lock span:first-child{margin:0}
.pf .note{background:var(--rs);border-radius:16px;padding:16px;font-size:12px}
.pf button:focus-visible{outline:3px solid var(--tomato);outline-offset:2px}`;
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);

const I={back:'<path d="M19 12H5M11 6l-6 6 6 6"/>',home:'<path d="M4 10.5 12 4l8 6.5V20H4z"/>',search:'<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',people:'<path d="M5 5h14v10H10l-4 4v-4H5z"/>',me:'<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/>',plus:'<path d="M12 5v14M5 12h14"/>',ticket:'<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z"/>',lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',book:'<path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4z"/><path d="M9 20V8"/>'};
const ic=(n,s)=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"${s?` style="width:${s}px;height:${s}px"`:''}>${I[n]}</svg>`;
const tgbar=(left,title)=>`<div class="tgb"><button data-pf="${left}">${ic('back',18)} Назад</button><span style="font-weight:600">${title}</span><span class="dots">⋯</span></div>`;
const nav=`<div class="nav"><nav aria-label="Разделы"><button data-pf="home">${ic('home')}Главная</button><span>${ic('search')}Поиск</span><button class="on" data-pf="people">${ic('people')}Люди</button><button data-pf="year">${ic('me')}Профиль</button></nav><span class="plus" aria-hidden="true">${ic('plus',28)}</span></div>`;

const EV={
 drive:{t:'Сядь за руль моей машины',f:['Сядь за руль моей машины','2021','#c2201f','#fff4f0','car'],place:'Magic Cinema',when:'пт, 11 дек · 19:30',price:'45 000 сум',seats:'осталось 18 мест',going:14,sim:3,mine:'ты ставил 5 · 2023',kind:'Показ'},
 cure:{t:'Исцеление',f:['Исцеление','1997','#1d2a24','#cfe3d4','sun'],place:'Кинотеатр «Ватан», зал 2',when:'сб, 12 дек · 21:00',price:'35 000 сум',seats:'осталось 40 мест',going:8,sim:2,mine:'ещё не смотрел · в «Хочу»',kind:'Показ'},
 day:{t:'Американская ночь',f:['Американская ночь','1973','#121418','#f4f4f4','camera'],place:'Ilhom, киноклуб',when:'вс, 13 дек · 18:00',price:'бесплатно',seats:'вход свободный',going:21,sim:5,mine:'ты ставил 4,5 · 2024',kind:'Показ'},
 mood:{t:'Любовное настроение',f:['Любовное настроение','2000','#7a1020','#ffd9a0','pair'],place:'Magic Cinema',when:'ср, 16 дек · 20:00',price:'45 000 сум',seats:'осталось 6 мест',going:30,sim:7,mine:'ты ставил 5 · 2022',kind:'Показ'},
 norw:{t:'Норвежский лес',f:['Норвежский лес','1987','#2f4f2f','#e8f0d8','rain'],place:'Книжный клуб «Полка», Чиланзар',when:'вс, 13 дек · 16:00',price:'бесплатно',seats:'12 мест',going:9,sim:2,mine:'читаешь · 62%',kind:'Книжная встреча',pct:62,host:'ведёт Мадина'},
 pale:{t:'Бледный огонь',f:['Бледный огонь','1962','#e8e2d0','#2a2a2a','field'],place:'Кафе «Бумага», Юнусабад',when:'сб, 19 дек · 15:00',price:'50 000 сум, с кофе',seats:'8 мест',going:5,sim:1,mine:'в «Хочу»',kind:'Книжная встреча',pct:null,host:'ведёт Тимур'}
};
const FR=[['Т','Тимур','Ramayana: Rise of a Legend',3,['Ramayana','2026','#FF5A3C','#161615','sun']],['М','Мадина','Verity',1,['Verity','2025','#8C7CFF','#161615','figure']],['Н','Нигора','Сядь за руль моей машины',5,['Сядь за руль моей машины','2021','#c2201f','#fff4f0','car']]];
const MINI=[['existentialcrisis','«ищу, с кем помолчать после трёхчасового фильма.»',98,2],['kino_kafe','«плачу на титрах, не стыжусь»',87,0],['hamaguchi_fan','«уходи с показа только со мной»',81,1]];
let going={drive:true},pstate='normal',goT=false;
const poster=f=>kposter(f);
function mini(m){const p=KP[m[3]];return `<button class="mini" data-pf="dating"><div class="hd"><span>ИДЁТ НА ПОКАЗ</span><span>${m[2]}%</span></div><div class="bd"><div style="display:flex;gap:8px;align-items:center"><span style="width:28px;height:28px;border-radius:50%;background:#33508f;border:2px solid #fff;display:grid;place-items:center;color:#c9d6ff">${ic('lock',13)}</span><span class="ell" style="font:900 14px 'Inter Tight',Inter,sans-serif;letter-spacing:-.04em">${kesc(m[0])}</span></div><div style="margin-top:8px">${kesc(m[1])}</div><div class="ps4">${p.f.map(poster).join('')}</div><div class="pc"><span>совпадение вкусов</span><b>${m[2]}%</b></div></div></button>`}
function dcard(){
 const lg='<span class="lg"><i></i><i></i><i></i></span>';
 const V={
  normal:['найди свою пару<em>.</em>','по четырём любимым — фото после взаимного «Интересно»','Смотреть 9 анкет','<span class="bdg">1 взаимно</span>',true],
  noprofile:['знакомства по вкусу<em>.</em>','четыре любимых фильма вместо фото. анкету видят только те, кому она подходит','Создать анкету','',false],
  moderation:['анкету проверяют<em>.</em>','обычно до суток. пока можно сходить на показ — там проще','Изменить анкету','',false],
  limit:['на сегодня всё<em>.</em>','новые анкеты завтра в 08:56. взаимные — в чате','Открыть взаимные','<span class="bdg">1 взаимно</span>',false],
  nobody:['пока никого<em>.</em>','на ближайший показ идут 14 человек — там проще познакомиться','К показу','',false],
  blocked:['найди свою пару<em>.</em>','по четырём любимым — фото после взаимного «Интересно»','Смотреть 8 анкет','',true]}[pstate==='empty'?'noprofile':pstate];
 const go=pstate==='nobody'?'ev:drive':pstate==='noprofile'||pstate==='empty'||pstate==='moderation'?'toast:Анкета: фраза, «о себе», четыре любимых, кого ищешь':'dating';
 return `<div class="cd ld" id="pfDat">${V[3]}${lg}<div class="t">${V[0]}</div><div class="s">${V[1]}</div><button class="cta" data-pf="${go}">${V[2]}</button>${V[4]?`<div class="ps3">${KP[2].f.slice(0,3).map(poster).join('')}</div>`:''}</div>`}
function rail(keys){
 const days=[];for(const k of keys){const d=EV[k].when.split(' · ')[0];let g=days.find(x=>x.d===d);if(!g){g={d,ks:[]};days.push(g)}g.ks.push(k)}
 return `<div class="rail">${days.map(g=>{const [wd,dm]=g.d.split(', ');return `<div class="rday"><div class="rdate"><span class="D">${kesc(wd)}</span><span class="sm t3">${kesc(dm||'')}</span></div><div class="rlist">${g.ks.map(k=>{const e=EV[k];return `<div class="ritem"><span class="rtime">${kesc(e.when.split(' · ')[1]||'')}</span>${evRow(k)}</div>`}).join('')}</div></div>`}).join('')}</div>`}
function evRow(k){const e=EV[k];return `<div class="row"><button class="rb" data-pf="ev:${k}"><span class="mp">${poster(e.f)}</span><span style="min-width:0"><span class="ell" style="font-weight:700">${kesc(e.t)}</span><span class="sm t2 ell">${kesc(e.place)}</span><span class="sm t3 ell">${kesc(e.when)} · ${e.going} идут${e.pct!=null&&e.pct!==undefined?` · прочитано ${e.pct}%`:''}</span>${e.pct?`<span class="bar" style="display:block"><i style="width:${e.pct}%"></i></span>`:''}</span></button><button class="go${going[k]?' on':''}" data-pf="rsvp:${k}">${going[k]?'Иду ✓':'Иду'}</button></div>`}
function feed(){
 const empty=pstate==='empty';
 const goingKeys=Object.keys(going).filter(k=>going[k]&&!EV[k].pct&&EV[k].pct!==null);
 const gk=goingKeys[0];
 const datingOK=['normal','limit','blocked'].includes(pstate);
 let h=`<div><span class="lb">СУББОТА · 5 ДЕКАБРЯ</span><h1 class="D h1">ЛЮДИ</h1></div>
 <button class="addb" data-pf="scr:padd">${ic('plus',18)} Добавить событие</button><div class="chips"><button class="ch on" data-pf="chip:top">Всё</button><button class="ch" data-pf="chip:pfShows">Показы</button><button class="ch" data-pf="chip:pfBooks">Книги</button><button class="ch" data-pf="chip:pfDat">Знакомства</button></div>`;
 if(empty){h+=`<div class="cd" style="background:var(--butter);color:var(--on)"><span class="lb" style="color:var(--on)">С ЧЕГО НАЧАТЬ</span><div class="D h2" style="margin:8px 0">ПОКА ЗДЕСЬ ТИХО</div><div class="sm">Здесь появятся показы, книжные встречи, друзья и знакомства. Начните с одного.</div><div style="display:flex;gap:8px;margin-top:16px"><button class="go" style="background:var(--sf);color:var(--tx)" data-pf="ev:drive">Ближайший показ</button><button class="go" style="background:var(--sf);color:var(--tx)" data-pf="toast:Анкета: фраза, «о себе», четыре любимых">Создать анкету</button></div></div>`;return h+dcard()}
 if(gk){const e=EV[gk];h+=`<button class="cd" data-pf="ev:${gk}" style="background:var(--butter);color:var(--on);display:flex;gap:16px;text-align:left"><span class="mp" style="width:72px;height:108px">${poster(e.f)}</span><span style="display:flex;flex-direction:column;gap:8px;min-width:0"><span class="lb" style="color:var(--on)">ТЫ ИДЁШЬ · ${kesc(e.when.toUpperCase())}</span><span class="D h2">${kesc(e.t)}</span><span class="sm">${kesc(e.place)} · ${e.going} идут · ${e.sim} с похожим вкусом</span><span style="display:flex;gap:8px;align-items:center;font-weight:700;margin-top:auto">${ic('ticket',16)} Билет</span></span></button>`;
  if(datingOK){const list=MINI.slice(0,pstate==='blocked'?2:3);h+=`<div><div style="display:flex;justify-content:space-between;align-items:baseline"><span class="lb">ИДЁТЕ ВМЕСТЕ? · ${kesc(e.t.toUpperCase())}</span><span class="sm t3">${list.length} из ${e.going}</span></div><div class="strip" style="margin-top:8px">${list.map(mini).join('')}</div>${pstate==='blocked'?'<div class="sm t3" style="margin-top:8px">1 человек скрыт: вы заблокировали друг друга</div>':''}</div>`}}
 h+=`<div class="lbrow" style="display:flex;justify-content:space-between;align-items:baseline"><span class="lb" id="pfShows">БЛИЖАЙШИЕ ПОКАЗЫ</span><span class="sm t3">из 12 каналов · 18:07</span></div>`;h+=`${rail([...['cure','day','mood','drive'].filter(k=>k!==gk).slice(0,3),...(typeof pubDone!=='undefined'&&pubDone?['asako','happy']:[])])}${typeof pubDone!=='undefined'&&pubDone?'<div class="sm t3">«Асако» и «Счастливый час» — на проверке, видны только тебе</div>':''}`;
 h+=`<div class="cd" style="background:var(--lilac);color:var(--on)"><span class="lb" style="color:var(--on)">ХОЧУ НА БОЛЬШОМ ЭКРАНЕ</span><div style="display:flex;gap:16px;align-items:center;margin-top:8px"><span class="mp">${poster(['Сталкер','1979','#3a4a2a','#e8e0c0','field'])}</span><span style="flex:1"><span class="D h2" style="display:block">СТАЛКЕР</span><span class="sm">${bigN} человек хотят посмотреть в зале — организаторы видят спрос</span></span></div><button class="go${bigMe?' on':''}" data-pf="big" style="margin-top:8px">${bigMe?'Я тоже ✓':'Я тоже'}</button></div>`;
 h+=`<span class="lb" id="pfBooks">КНИЖНЫЕ ВСТРЕЧИ</span><div>${['norw','pale'].map(evRow).join('')}</div>`;
 h+=`<span class="lb">ДРУЗЬЯ ЗА НЕДЕЛЮ</span><div>${FR.map(f=>`<div class="row"><span class="av">${f[0]}</span><span style="flex:1;min-width:0"><span class="ell">${kesc(f[2])}</span><span class="sm t3">${f[1]} · ${'★'.repeat(f[3])}</span></span><span class="mp" style="width:32px;height:48px">${poster(f[4])}</span></div>`).join('')}</div>`;
 h+=`<span class="lb">ЗНАКОМСТВА</span>`+dcard();
 h+=`<button class="note" data-pf="scr:padd" style="border:0;text-align:left">${ic('plus',16)} Добавить показ или встречу — можно просто переслать анонс боту</button>`;
 return h}
function evScreen(k){const e=EV[k],isBook=!!e.host,g=!!going[k];
 const langs=(e.langs||[]).map(l=>`<span class="tg2">${{original:'язык оригинала',subtitles:'русские субтитры',uz:'на узбекском',ru:'на русском'}[l]}</span>`).join('');
 const extra=(g&&!isBook?`<button class="note" data-pf="toast:Отправили 20 людям с похожим вкусом, у кого фильм в «Хочу»" style="border:1.5px dashed var(--ln);text-align:left">${ic('ticket',16)} Есть лишний билет? Отдадим тем, кто хочет этот фильм</button>`:'')+(isBook&&e.pct?`<div class="note"><b>Успеваешь к встрече:</b> осталось 140 стр. — по 18 стр. в день до ${kesc(e.when.split(' · ')[0])}</div>`:'');
 let who;
 if(!g)who=`<div class="note"><b>${e.going} идут</b>, из них ${e.sim} с похожим вкусом.<br><span class="t2">Кто именно — увидишь, когда нажмёшь «Иду». Так тебя тоже видят только те, кто идёт.</span></div>`;
 else if(isBook)who=`<div class="note"><b>${e.going} идут</b> · ${e.host}<div class="bar"><i style="width:${e.pct||0}%"></i></div><span class="sm t2">${e.pct?`прочитано ${e.pct}% — до встречи успеваешь`:'книга в «Хочу» — начни сегодня'}</span></div>`;
 else who=`<div class="cd" style="background:#22396f;color:#f3f6ff;border-color:var(--tx)"><span class="lb" style="color:#c9d6ff">ИДЁТЕ ВМЕСТЕ?</span><div style="display:flex;align-items:center;gap:16px;margin-top:8px"><span class="lock"><span>${ic('lock',14)}</span><span>${ic('lock',14)}</span><span>${ic('lock',14)}</span></span><span class="sm" style="flex:1">${pstate==='noprofile'||pstate==='moderation'||pstate==='empty'?'анкеты видны, когда твоя анкета открыта':'3 анкеты с похожим вкусом идут на этот показ'}</span></div><button class="go" data-pf="${pstate==='noprofile'||pstate==='empty'?'toast:Анкета: фраза, «о себе», четыре любимых':pstate==='moderation'?'toast:Анкету проверяют, обычно до суток':'dating'}" style="margin-top:16px;background:#3fe08a;color:#0e3b22;border:0;font-weight:700">${pstate==='noprofile'||pstate==='empty'?'Создать анкету':pstate==='moderation'?'Анкета на проверке':'Смотреть анкеты'}</button></div>`;
 return `<div class="hero">${poster(e.f)}<span class="ppill">${kesc(e.mine.split(" · ")[0])}</span></div>${langs?`<div style="display:flex;gap:8px;flex-wrap:wrap">${langs}</div>`:''}<span class="lb">${e.kind.toUpperCase()}</span><h1 class="D h1" style="margin-top:-8px">${kesc(e.t)}</h1><span class="sm t2">${kesc(e.mine)}</span>
 <div class="meta"><div><span class="lb">КОГДА</span><br>${kesc(e.when)}</div><div><span class="lb">ГДЕ</span><br>${kesc(e.place)}</div><div><span class="lb">ЦЕНА</span><br>${kesc(e.price)}</div><div><span class="lb">МЕСТА</span><br>${kesc(e.seats)}</div></div>${who}${extra}<button class="note" data-pf="toast:Открываем оригинальный пост в Telegram" style="border:0;text-align:left;font-size:12px">Источник: канал ${kesc(e.src||'@ilhom_theatre')} · оригинальный пост →</button>`}

const sec=document.createElement('section');sec.className='scr pf';sec.dataset.s='people';sec.dataset.t='any';
const sec2=document.createElement('section');sec2.className='scr pf';sec2.dataset.s='pevent';sec2.dataset.t='any';
ph.insertBefore(sec,ph.querySelector('.hs'));ph.insertBefore(sec2,ph.querySelector('.hs'));
let curEv='drive';
function render(){
 sec.innerHTML=`<div class="w">${tgbar('home','Люди')}<div class="sc" id="pfSc">${feed()}</div>${nav}</div>`;
 const e=EV[curEv],g=!!going[curEv];
 sec2.innerHTML=`<div class="w">${tgbar('people',e.kind)}<div class="sc">${evScreen(curEv)}</div><div class="mb"><button class="s" data-pf="toast:${e.price==='бесплатно'?'Вход свободный — билет не нужен':'Билет — на сайте зала, ссылка от организатора'}">${e.host?'Отметить страницу':'Билет'}</button><button class="p${g?' on':''}" data-pf="rsvp:${curEv}">${g?'Иду ✓':'Иду'}</button></div></div>`;
 const dk=typeof theme!=='undefined'&&theme==='dark';sec.classList.toggle('dk',dk);sec2.classList.toggle('dk',dk);
}
ph.addEventListener('click',ev=>{const b=ev.target.closest('.pf [data-pf]');if(!b)return;const a=b.dataset.pf;
 if(a==='home'||a==='year'){hist=[];return show(a,false)}
 if(a==='people'){render();return show('people',false)}
 if(a==='dating'){kdReset();return show('ldate')}
 if(a.startsWith('toast:'))return say(a.slice(6));
 if(a.startsWith('ev:')){curEv=a.slice(3);render();document.querySelector('.pf[data-s="pevent"] .sc').scrollTop=0;return show('pevent')}
 if(a.startsWith('rsvp:')){const k=a.slice(5);going[k]=!going[k];render();say(going[k]?(EV[k].host?'Записали. Напомним за день и за 2 часа':'Идёшь. Напомним за день и за 2 часа — и откроем, кто идёт'):'Убрали «Иду»');return}
 if(a.startsWith('chip:')){const id=a.slice(5);sec.querySelectorAll('.ch').forEach(c=>c.classList.toggle('on',c===b));const sc=document.getElementById('pfSc');if(id==='top'){sc.scrollTo({top:0,behavior:'smooth'})}else{const t=document.getElementById(id);if(t)sc.scrollTo({top:t.offsetTop-sc.offsetTop-60,behavior:'smooth'})}}
});
/* letterdate: «Назад» с ленты анкет и «Люди» в меню ведут в ленту раздела */
const kb=document.getElementById('kdBack');if(kb){const old=kb.onclick;kb.onclick=()=>{const on=document.querySelector('.kd .vw.on');if(on&&on.id==='kdd'){render();show('people',false)}else old()}}
document.querySelectorAll('.kd .nv nav span.on').forEach(s=>{s.style.cursor='pointer';s.onclick=()=>{render();show('people',false)}});
window.kdReset=window.kdReset||kreset;
/* перерисовка при смене темы и при входе с Главной */
const _show=window.show;window.show=function(s,p){if(s==='people'||s==='pevent')render();return _show(s,p)};
['tl','td'].forEach(id=>{const b=document.getElementById(id);if(b)b.addEventListener('click',()=>render())});
/* сценарии в боковой панели */
const side=document.querySelector('.side');
if(side){const old8=side.querySelector('[data-jump="people"]');if(old8)old8.remove();
 const box=document.createElement('div');box.style.cssText='display:flex;flex-direction:column;gap:8px';
 box.innerHTML='<p style="margin-top:8px"><b>Люди</b></p>'+[['normal','8. Лента «Люди» → показ → Идёте вместе'],['ld','9. Знакомства как в видео'],['noprofile','10. Нет своей анкеты'],['moderation','11. Анкета на проверке'],['limit','12. Лимит анкет на сегодня'],['nobody','13. Никого нет'],['blocked','14. Человек заблокирован'],['empty','15. Пустая лента']].map(([k,t])=>`<button data-pstate="${k}">${t}</button>`).join('');
 side.appendChild(box);
 box.addEventListener('click',e=>{const b=e.target.closest('[data-pstate]');if(!b)return;hist=[];const k=b.dataset.pstate;
  if(k==='ld'){pstate='normal';kdReset();return show('ldate',false)}
  pstate=k;going=k==='empty'?{}:{drive:true};render();document.getElementById('pfSc').scrollTop=0;show('people',false)});
}

/* ---------- добавление событий и фишки (docs/events.md) ---------- */
let bigN=42,bigMe=false,pubDone=false,draftFix=false,guests={t:false,m:true,n:false};
const css2=`.pf .addb{display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border-radius:16px;border:1.5px solid var(--tx);background:var(--lime);color:var(--on);font-weight:700}
.pf .tg2{display:inline-flex;height:24px;align-items:center;padding:0 8px;border-radius:999px;background:var(--rs);font-size:11px}
.pf .opt{display:flex;gap:16px;align-items:flex-start;text-align:left;border-radius:20px;border:1.5px solid var(--tx);padding:16px;background:var(--sf)}
.pf .opt .ico{width:40px;height:40px;border-radius:20px;display:grid;place-items:center;flex:none;border:1.5px solid var(--tx)}
.pf .chat{background:#9db8d6;margin:-16px -16px 0;padding:16px;display:flex;flex-direction:column;gap:8px;min-height:560px}
.pf.dk .chat{background:#0e1621}
.pf .bub{max-width:86%;background:#fff;color:#161615;border-radius:14px 14px 14px 4px;padding:8px 16px;font:13px/1.4 system-ui,sans-serif;white-space:pre-line}
.pf.dk .bub{background:#182533;color:#f2f2f2}
.pf .bub.me{align-self:flex-end;background:#e2ffc7;border-radius:14px 14px 4px 14px}.pf.dk .bub.me{background:#2b5278}
.pf .fwd{font-size:12px;color:#3a7bd5;margin-bottom:4px}
.pf .bbtn{align-self:flex-start;margin-top:-4px;min-height:40px;padding:0 14px;border-radius:10px;border:0;background:rgba(255,255,255,.75);color:#2a5a9a;font:600 13px system-ui,sans-serif}
.pf .fl{display:flex;flex-direction:column;gap:4px;background:var(--sf);border:1.5px solid var(--ln);border-radius:16px;padding:16px}
.pf .flag{background:var(--butter);color:var(--on);border-radius:12px;padding:8px 16px;font-size:12px;margin-top:8px}
.pf .flag button{margin:6px 6px 0 0;min-height:36px;padding:0 8px;border-radius:999px;border:1.5px solid var(--on);background:transparent;font-size:12px}
.pf .dup{opacity:.55}
.pf .big{font:700 56px/1 Oswald,sans-serif}
.pf .hb{display:flex;align-items:flex-end;gap:4px;height:70px}.pf .hb i{flex:1;background:var(--tomato);border-radius:4px 4px 0 0}`;
const st2=document.createElement('style');st2.textContent=css2;document.head.appendChild(st2);
EV.asako={t:'Асако',f:['Асако','2018','#e9d8c8','#2a2a2a','pair'],place:'Ilhom, фойе',when:'чт, 8 янв · 19:30',price:'45 000 сум',seats:'40 мест',going:3,sim:1,mine:'в «Хочу»',kind:'Показ',langs:['original','subtitles']};
EV.happy={t:'Счастливый час',f:['Счастливый час','2015','#2a3a5a','#f0e6d0','city'],place:'Ilhom, фойе',when:'чт, 15 янв · 19:30',price:'45 000 сум',seats:'40 мест',going:1,sim:1,mine:'ещё не смотрел',kind:'Показ',langs:['original','subtitles']};
EV.drive.langs=['original','subtitles'];EV.drive.src='@magiccinema_uz';EV.cure.src='@kinoxona';EV.day.src='@ilhom_theatre';EV.mood.src='@magiccinema_uz';EV.norw.src='@polka_bookclub';EV.pale.src='@bumaga_cafe';EV.mood.langs=['original','subtitles'];
const POST='Хамагути в Ilhom: 8 января в 19:30 — «Асако», 15 января в 19:30 — «Счастливый час», 22 января в 19:30 — «Зло не существует». Язык оригинала, русские субтитры. 45 000 сум за вечер.';
const mk=(id)=>{const x=document.createElement('section');x.className='scr pf';x.dataset.s=id;x.dataset.t='any';ph.insertBefore(x,ph.querySelector('.hs'));return x};
const S={padd:mk('padd'),pbot:mk('pbot'),pdraft:mk('pdraft'),phome:mk('phome'),pafter:mk('pafter')};
const mb=(btns)=>`<div class="mb">${btns}</div>`;
function draw(){
 const dk=typeof theme!=='undefined'&&theme==='dark';Object.values(S).forEach(x=>x.classList.toggle('dk',dk));
 S.padd.innerHTML=`<div class="w">${tgbar('people','Новое событие')}<div class="sc"><div><span class="lb">ДОБАВИТЬ</span><h1 class="D h1">ПОКАЗ ИЛИ ВСТРЕЧУ</h1></div>
 <button class="opt" data-pf="scr:pbot"><span class="ico" style="background:var(--lime)">${ic('people')}</span><span><b>Переслать анонс боту</b><br><span class="sm t2">Перешли пост из канала в @kinokubrik_bot — соберём афишу на все сеансы сразу. Даты, время, цену и запись найдём сами.</span></span></button>
 <button class="opt" data-pf="toast:Форма: фильм или книга из поиска, место из недавних, дата, цена, места. Повтор «каждую неделю» — серия"><span class="ico" style="background:var(--butter)">${ic('plus')}</span><span><b>Заполнить форму</b><br><span class="sm t2">Один показ или серия «каждую среду, 8 недель». Поля из прошлого события подставятся сами.</span></span></button>
 <button class="opt" data-pf="scr:phome"><span class="ico" style="background:var(--lilac)">${ic('home')}</span><span><b>Домашний показ</b><br><span class="sm t2">Закрыто, по ссылке. Гостей подтверждаешь ты, адрес они увидят за 3 часа до начала.</span></span></button>
 <div class="note"><b>Афишу приложение собирает само</b> — раз в час читает каналы 12 организаторов (Ilhom, kinoxona, CCA, киноклубы, книжные клубы). Добавлять вручную нужно, только если показа нет.</div><div class="note">Проверенные организаторы публикуют сразу. Остальные события смотрит админ — обычно в течение часа.</div></div>${nav}</div>`;
 S.pbot.innerHTML=`<div class="w">${tgbar('padd','Кинокубрик')}<div class="sc"><div class="chat">
 <div class="bub me"><div class="fwd">Переслано из Ilhom Theatre</div>${kesc(POST)}</div>
 <div class="bub">Нашёл 3 показа · Ilhom · 08.01–22.01
45 000 сум · язык оригинала, субтитры
проверь: 1 — название
уже есть в афише: 1 — не задвоим
Проверь и опубликуй:</div>
 <button class="bbtn" data-pf="scr:pdraft">Открыть</button></div></div>${nav}</div>`;
 const row=(k,t,d,flag,dup)=>`<div class="row${dup?' dup':''}" style="align-items:flex-start"><span class="mp">${poster(EV[k]?EV[k].f:['Зло не существует','2023','#d8e0d0','#1d2a24','field'])}</span><span style="flex:1;min-width:0"><span style="font-weight:700">${kesc(t)}</span><br><span class="sm t2">${d}</span>${dup?'<br><span class="sm">уже в афише — добавим источник, второе событие не создаём</span>':''}${flag&&!draftFix?`<div class="flag">Проверь название: правила прочитали «Счастливый час», ИИ — «Happy Hour»<br><button data-pf="fix">Счастливый час</button><button data-pf="fix">Happy Hour</button></div>`:''}</span></div>`;
 S.pdraft.innerHTML=`<div class="w">${tgbar('pbot','Черновик')}<div class="sc"><div><span class="lb">ИЗ ПОСТА · 3 ПОКАЗА</span><h1 class="D h1">ХАМАГУТИ В ILHOM</h1></div>
 <div class="meta"><div class="fl"><span class="lb">МЕСТО</span>Ilhom, фойе</div><div class="fl"><span class="lb">ЦЕНА</span>45 000 сум</div><div class="fl"><span class="lb">ЯЗЫК</span>оригинал, субтитры</div><div class="fl"><span class="lb">ЗАПИСЬ</span>не указана</div></div>
 <div>${row('asako','Асако','чт, 8 января · 19:30',false,false)}${row('happy','Счастливый час','чт, 15 января · 19:30',true,false)}${row('zlo','Зло не существует','чт, 22 января · 19:30',false,true)}</div>
 <div class="note sm">Разбор: правила + ИИ. Правила находят даты, время и цену; ИИ не может их переписать — только пометить «проверь».</div></div>
 ${mb(`<button class="s" data-pf="toast:Черновик удалён">Удалить</button><button class="p" data-pf="publish">Опубликовать 2</button>`)}</div>`;
 const gst=(k,n,a)=>`<div class="row"><span class="av">${a}</span><span style="flex:1"><b>${n}</b><br><span class="sm t3">${guests[k]?'подтверждён — увидит адрес за 3 часа':'ждёт подтверждения'}</span></span>${guests[k]?`<button class="go on" data-pf="g:${k}">✓</button>`:`<button class="go" data-pf="g:${k}">Принять</button>`}</div>`;
 S.phome.innerHTML=`<div class="w">${tgbar('padd','Домашний показ')}<div class="sc"><div class="hero" style="height:200px">${poster(['Сталкер','1979','#3a4a2a','#e8e0c0','field'])}</div><span class="lb">ДОМАШНИЙ ПОКАЗ · ЗАКРЫТО</span><h1 class="D h1" style="margin-top:-8px">СТАЛКЕР У МЕНЯ</h1>
 <div class="meta"><div><span class="lb">КОГДА</span><br>сб, 20 дек · 19:00</div><div><span class="lb">МЕСТ</span><br>6, занято ${Object.values(guests).filter(Boolean).length}</div><div style="grid-column:span 2"><span class="lb">АДРЕС</span><br>${ic('lock',14)} Юнусабад, 11-й квартал — гости увидят в 16:00 в день показа</div></div>
 <button class="opt" data-pf="toast:Ссылка скопирована: по ней не найти показ в афише — только по приглашению"><span class="ico" style="background:var(--lime)">${ic('ticket')}</span><span><b>Ссылка-приглашение</b><br><span class="sm t2">t.me/kinokubrik_bot?startapp=join_…</span></span></button>
 <span class="lb">ГОСТИ</span><div>${gst('t','Тимур','Т')}${gst('m','Мадина','М')}${gst('n','Нигора','Н')}</div></div>${nav}</div>`;
 S.pafter.innerHTML=`<div class="w">${tgbar('people','После показа')}<div class="sc"><span class="lb">ВЧЕРА · MAGIC CINEMA</span><h1 class="D h1">ЛЮБОВНОЕ НАСТРОЕНИЕ</h1>
 <div class="cd" style="background:var(--lime);color:var(--on)"><span class="lb" style="color:var(--on)">ТЫ БЫЛ ✓ · ОТМЕТКА ПО QR</span><div style="margin:8px 0 16px">Записать в дневник: 16 декабря, Magic Cinema, «в зале»</div><button class="go" style="background:var(--sf);color:var(--tx)" data-pf="toast:Записано · 5 — выше 94% твоих">Оценить и записать</button></div>
 <div class="cd" style="background:var(--sf)"><span class="lb">ШКАЛА ЗАЛА · 19 ОТМЕТИЛИСЬ</span><div style="display:flex;align-items:baseline;gap:8px;margin-top:8px"><span class="big">4,4</span><span class="sm t2">зал оценил выше всех зрителей Кинокубрика (3,9) на 0,5</span></div><div class="hb" style="margin-top:8px">${[1,1,0,2,1,3,2,4,5,7].map(v=>`<i style="height:${8+v*9}%"></i>`).join('')}</div><div style="display:flex;justify-content:space-between" class="sm t3"><span>0,5</span><span>5</span></div></div>
 <div class="cd" style="background:var(--butter);color:var(--on)"><span class="lb" style="color:var(--on)">ЗАЛ РАЗДЕЛИЛСЯ</span><div style="margin:8px 0 16px">7 поставили 5, а 4 — не выше 2. Обсуждение открыто сутки — только для тех, кто был.</div><button class="go" style="background:var(--sf);color:var(--tx)" data-pf="toast:Обсуждение: 11 сообщений">Обсудить</button></div>
 <button class="cd" data-pf="dating" style="background:#22396f;color:#f3f6ff;text-align:left"><span class="lb" style="color:#c9d6ff">ВЫ ОБА БЫЛИ</span><br>2 человека с открытой анкетой тоже отметились — «вы оба были на «Любовном настроении» сильнее, чем «оба нажали Иду»</button></div>${nav}</div>`;
}
ph.addEventListener('click',ev=>{const b=ev.target.closest('.pf [data-pf]');if(!b)return;const a=b.dataset.pf;
 if(a.startsWith('scr:')){draw();const id=a.slice(4);S[id].querySelector('.sc').scrollTop=0;return show(id)}
 if(a==='fix'){draftFix=true;draw();return say('Название: «'+b.textContent+'»')}
 if(a==='publish'){pubDone=true;hist=[];render();show('people',false);return say('На проверке у админа — обычно в течение часа. 1 показ уже был в афише — не задвоили')}
 if(a==='big'){bigMe=!bigMe;bigN+=bigMe?1:-1;render();return say(bigMe?'Сообщим, как только «Сталкер» появится в зале':'Убрали')}
 if(a.startsWith('g:')){const k=a.slice(2);guests[k]=!guests[k];draw();return say(guests[k]?'Гость подтверждён — адрес откроется за 3 часа':'Убрали из гостей')}
 if(['padd','pbot','pdraft','phome','pafter'].includes(a)){draw();return show(a,false)}
});
const _show2=window.show;window.show=function(s,p){if(S[s])draw();return _show2(s,p)};
['tl','td'].forEach(id=>{const b=document.getElementById(id);if(b)b.addEventListener('click',()=>draw())});
if(side){const box2=document.createElement('div');box2.style.cssText='display:flex;flex-direction:column;gap:8px';
 box2.innerHTML='<p style="margin-top:8px"><b>События</b></p>'+[['pbot','16. Переслать анонс → афиша'],['phome','17. Домашний показ'],['pafter','18. После показа'],['pevent','19. Показ: язык и лишний билет']].map(([k,t])=>`<button data-pscn="${k}">${t}</button>`).join('');
 side.appendChild(box2);
 box2.addEventListener('click',e=>{const b=e.target.closest('[data-pscn]');if(!b)return;hist=[];pstate='normal';going={drive:true};const k=b.dataset.pscn;
  if(k==='pevent'){curEv='drive';render();return show('pevent',false)}
  draw();show(k,false)});}


/* ---------- отступы по 5 правилам: шкала 8/16/24 ---------- */
const css3=`.pf{--s1:8px;--s2:16px;--s3:24px;--tap:48px}
.pf button{padding:0}
.pf .sc{gap:var(--s3);padding:var(--s2) var(--s2) var(--s3)}
.pf .sc>.lb,.pf .sc>.lbrow{margin-bottom:calc(var(--s1) - var(--s3))}
.pf .sc>div:first-child+.addb,.pf .addb{min-height:var(--tap);border-radius:var(--s2);gap:var(--s1)}
.pf .chips{gap:var(--s1);margin:calc(var(--s1) * -1) calc(var(--s2) * -1);padding:var(--s1) var(--s2)}
.pf .ch{height:40px;padding:0 var(--s2);position:relative}.pf .ch::after{content:'';position:absolute;inset:-4px 0}
.pf .cd{padding:var(--s2)}
.pf .note{padding:var(--s2)}
.pf .opt{padding:var(--s2);gap:var(--s2)}
.pf .fl{padding:var(--s2);gap:var(--s1)}
.pf .meta{gap:var(--s1)}.pf .meta div{padding:var(--s2)}
.pf .row{gap:var(--s2);min-height:72px;padding:var(--s1) 0}
.pf .rb{gap:var(--s2)}
.pf .go{height:var(--tap);min-width:72px;padding:0 var(--s2)}
.pf .ld .cta{min-height:var(--tap);padding:0 var(--s3)}
.pf .strip{gap:var(--s1)}
.pf .flag{padding:var(--s1) var(--s2) var(--s2)}.pf .flag button{min-height:var(--tap);padding:0 var(--s2);margin:var(--s1) var(--s1) 0 0}
.pf .mb{padding:var(--s1) var(--s2) 32px;gap:var(--s1)}.pf .mb button{min-height:var(--tap)}
.pf .nav{padding:var(--s1) var(--s2) 32px;gap:var(--s1)}
.pf .nav nav button,.pf .nav nav span{height:var(--tap);justify-content:center}
.pf .tgb button{min-height:var(--tap)}
.pf .bbtn{min-height:var(--tap);padding:0 var(--s2)}
.pf .hero{margin:calc(var(--s2) * -1) calc(var(--s2) * -1) 0}
.pf .lock span{margin-left:calc(var(--s1) * -1)}.pf .lock span:first-child{margin:0}`;
const st3=document.createElement('style');st3.textContent=css3;document.head.appendChild(st3);


/* ---------- те же 5 правил для всех экранов прототипа: 8 / 16 / 24, кнопки 48 ---------- */
const css4=`.j button{padding:0}
.j .cd{padding:24px}
.j .cd2{padding:16px}
.j .ch{gap:8px;height:40px;padding:0 16px;position:relative}.j .ch::after{content:'';position:absolute;inset:-4px 0}
.j .row{gap:16px}
.j [style*="gap:14px"]{gap:24px!important}
.j [style*="gap:14px"]>.lb,.j [style*="gap:14px"]>span.lb{margin-bottom:-16px}
.j [style*="gap:10px"]{gap:8px!important}
.j [style*="gap:12px"]{gap:16px!important}
.j [style*="gap:6px"]{gap:8px!important}
.j [style*="margin-top:6px"],.j [style*="margin-top:10px"]{margin-top:8px!important}
.j [style*="padding:10px 16px 34px"]{padding:8px 16px 32px!important}
.j [style*="padding:8px 16px 34px"]{padding:8px 16px 32px!important}
.j [style*="padding:12px 20px 0"]{padding:16px 24px 0!important}
.j [style*="padding:0 12px"]{padding:0 16px!important}
.j [style*="padding:0 14px"]{padding:0 16px!important}
.j .lb[style*="margin"]{margin-top:8px!important}
.kd.scr .kw button{padding:0}
.kd.scr .pad{padding:16px 16px 0}.kd.scr .eb{gap:8px}.kd.scr .big{margin:8px 0 0}.kd.scr .sub{margin-bottom:8px}
.kd.scr .chd{padding:0 16px}.kd.scr .who{padding:0 16px;gap:16px;margin-top:-8px}.kd.scr .q{padding:8px 16px 0}.kd.scr .ab{padding:8px 16px}
.kd.scr .sec{padding:8px 16px 0}.kd.scr .ff{margin:0 0 8px}.kd.scr .ps{gap:8px}.kd.scr .st{margin:8px 16px 0;padding:8px 0}
.kd.scr .rw{padding:8px 16px 0}.kd.scr .mt{padding:0 16px}.kd.scr .ac{padding:8px 8px 0}
.kd.scr .sp.l,.kd.scr .sp.p{padding:8px}.kd.scr .pl{padding:8px 16px}.kd.scr .pa{margin-top:24px}.kd.scr .pn{margin-top:8px}
.kd.scr #kdm .lg{margin-top:72px}.kd.scr #kdm h2{margin:24px 0 8px}.kd.scr .mb{margin-top:16px;min-height:48px;padding:0 24px}
.kd.scr .go{min-height:48px;padding:0 16px;margin-bottom:16px}
.kd.scr .chh{padding:8px 16px;gap:8px}.kd.scr .th{padding:16px}.kd.scr .wy{margin:8px 0 16px}.kd.scr .ms{gap:8px;margin-bottom:8px}.kd.scr .bb{padding:8px 16px}
.kd.scr .cp{padding:8px 16px}.kd.scr .fd{padding:0 0 0 16px;min-height:48px}.kd.scr .sd{width:48px;height:48px}.kd.scr .tp{padding:8px 0 0}
.kd.scr .nv{padding:8px 16px 32px;gap:8px}.kd.scr .kbtn{min-height:48px}.kd.scr .nv nav span{height:48px;justify-content:center}
.kd.scr .tg button{min-height:48px}
.kd.scr .fd input{padding:0}.kd.scr .pl{padding:8px 16px}
.pf .mini .bd{padding:8px 16px 16px}.pf .ld .bdg{padding:0 8px}.pf .ld .t{margin:8px 0}.pf .mini .hd{padding:0 16px}`;
const st4=document.createElement('style');st4.textContent=css4;document.head.appendChild(st4);


/* ---------- DESIGN.md: приёмы и починка контраста ---------- */
const css5=`.pf .rail{display:flex;flex-direction:column;gap:16px}
.pf .rday{display:grid;grid-template-columns:48px minmax(0,1fr);gap:8px}
.pf .rdate{display:flex;flex-direction:column;align-items:flex-start;padding-top:8px}.pf .rdate .D{font-size:16px;line-height:16px}
.pf .rlist{border-left:1.5px solid var(--tx);padding-left:16px;display:flex;flex-direction:column}
.pf .ritem{position:relative}.pf .ritem::before{content:'';position:absolute;left:-22px;top:20px;width:9px;height:9px;border-radius:50%;background:var(--butter);border:1.5px solid var(--tx)}
.pf .rtime{display:block;font:700 11px 'JetBrains Mono',monospace;color:var(--t3);padding-top:8px}
.pf .ritem .row{min-height:64px;padding-top:0}
.pf .ppill{position:absolute;left:16px;bottom:16px;background:var(--bg);color:var(--tx);border:1.5px solid var(--tx);border-radius:999px;padding:0 16px;height:32px;display:inline-flex;align-items:center;font-size:12px;font-weight:700}
.pf .cd[style*="--butter"],.pf .cd[style*="--lilac"],.pf .cd[style*="--lime"]{background-image:radial-gradient(rgba(22,22,21,.16) 1px,transparent 1.4px);background-size:6px 6px}
.pf .ld{background-image:radial-gradient(rgba(255,255,255,.08) 1px,transparent 1.4px),linear-gradient(180deg,#1c2d59,#22396f);background-size:6px 6px,auto}
.pf .cd .go{color:var(--tx)}
.pf .fwd{color:#1f5bb0}.pf.dk .fwd{color:#a8d4ff}
.pf .mini .hd{font-size:11px;height:32px}.pf .mini .pc{font-size:11px}.pf .ld .bdg{font-size:11px}
.kd.scr .chd,.kd.scr .lb,.kd.scr .eb,.kd.scr .ph,.kd.scr .act,.kd.scr .pt,.kd.scr .st span,.kd.scr .rw,.kd.scr .mt,.kd.scr .hn,.kd.scr .cs,.kd.scr .dy,.kd.scr .tp,.kd.scr .pl,.kd.scr .pn{font-size:11px}
.kd.scr .bt{font-size:11px}.kd.scr .sec .eb,.kd.scr .lb{color:#c3d0f5}.kd.scr .st span{color:#c3d0f5}.kd.scr .bp svg{stroke:#ff8a7a}.kd.scr .sp.p{color:#ff8a7a}
.kd.scr .pl{background:rgba(63,211,198,.38);color:#fff}.kd.scr .pl b{color:#fff}
.kd.scr .deck{height:500px}.kd.scr .ab{-webkit-line-clamp:2;padding:8px 16px 0;border-bottom:0}.kd.scr .ab+.sec{border-top:1px solid var(--kl);margin-top:8px}`;
const st5=document.createElement('style');st5.textContent=css5;document.head.appendChild(st5);

render();
}
}
