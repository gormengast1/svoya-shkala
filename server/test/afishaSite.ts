// Страницы афиши для проверок: порядок и слова как на goldenpages.uz, сама вёрстка придумана
export const cityPage = (films: string[], places: number[]) => `<html><body>
<a href="/afisha/1/">Узбекистан</a>${films.map((f) => `<div><a href="/afisha/movie/${f}/"><img alt=""></a><a href='https://www.goldenpages.uz/afisha/movie/${f}/'>Фильм</a></div>`).join('')}
<h2>Ташкент</h2>${places.map((p) => `<a href="/afisha/cinema/${p}/">Кинотеатр</a>`).join('')}<!-- <a href="/afisha/movie/старый/"> --></body></html>`;

export const filmHtml = (title = 'Дюна: Часть третья', original = 'Dune: Part Three') => `<html><head><title>19:30</title></head><body><nav><a href="/afisha/">Афиша</a></nav>
<h1 class="x">${title} <span>(2026)</span></h1><ul><li>${original}</li></ul><img src="/p.jpg">
<div><b>Год производства:</b> 2026</div><div><b>Страна:</b> <span>США</span></div><div><b>Жанр:</b><span>фантастика</span> <span>боевик</span></div>
<div><b>Возраст:</b> 12+</div><div><b>Длительность:</b> 02:20 ч.</div><div>Режиссёр: Дени Вильнёв</div><p>Декабрь <b>29</b> Вт.</p>
<div>Ташкент</div><table><tr><td><a href="/afisha/cinema/5/#zal-21">Riviera Cinema, Зал №1</a><br>язык показа: Русский<br><b>2D</b></td><td>12:00<br>40&nbsp;000 сум<br>22:20<br>60 000 сум<br>00:30</td></tr>
<tr><td><a href="https://www.goldenpages.uz/afisha/cinema/9/#zal-46">Compass &amp; Co, VIP зал</a><br>язык показа: Узбекский<br><b>3D</b></td><td>17:55<br>130 000 сум</td></tr></table>
<div>Бухара</div><table><tr><td><a href="/afisha/cinema/40/#zal-90">Bukhara Cinema, Зал №1</a></td><td>10:00<br>30 000 сум</td></tr></table>
<p>Отзыв: ходил в 19:30, понравилось</p></body></html>`;
