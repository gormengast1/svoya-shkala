import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alike } from '../src/domain/quiz.ts';
import { filmsIn, makeQuiz } from '../src/services/quiz.ts';
import { quizTmdb } from './quizTmdb.ts';

// простой генератор: тест повторяется одинаково
const seeded = (s: number) => () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

test('квиз: на разных днях у каждого вопроса один верный ответ, фильмы не повторяются', async () => {
  const tmdb = quizTmdb();
  for (let day = 1; day <= 60; day++) {
    const qs = await makeQuiz(tmdb, new Set(), seeded(day * 7919));
    assert.deepEqual(qs.map((q) => q.kind), ['still', 'higher', 'director', 'higher', 'still']);
    const ids = filmsIn(qs);
    assert.equal(new Set(ids).size, ids.length);
    for (const q of qs) {
      assert.ok(q.right >= 0 && q.right < q.options.length);
      if (q.kind === 'still') {
        assert.equal(q.options.length, 4);
        assert.match(q.image, new RegExp(`^/s${q.options[q.right]!.id}[ab]`)); // кадр из верного фильма и не главный
      } else if (q.kind === 'higher') {
        const [a, b] = q.options;
        assert.ok(Math.abs(a!.rating - b!.rating) >= 0.39);
        assert.equal(q.right, a!.rating > b!.rating ? 0 : 1);
      } else {
        assert.equal(new Set(q.options.map((o) => o.en)).size, 4);
        assert.equal(q.options[q.right]!.en, `Dir ${q.film.id % 30}`);
      }
    }
  }
});

test('квиз: недавние фильмы не возвращаются, части одной серии рядом не стоят', async () => {
  const used = new Set(filmsIn(await makeQuiz(quizTmdb(), new Set(), seeded(5))));
  assert.ok(filmsIn(await makeQuiz(quizTmdb(), used, seeded(5))).every((id) => !used.has(id)));
  assert.equal(alike({ ru: 'Гарри Поттер и Кубок огня', en: 'x' }, { ru: 'Гарри Поттер и узник Азкабана', en: 'y' }), true);
  assert.equal(alike({ ru: 'Чужой', en: 'Alien' }, { ru: 'Чужие', en: 'Aliens' }), false);
  assert.equal(alike({ ru: 'Сталкер', en: 'Stalker' }, { ru: 'Солярис', en: 'Solaris' }), false);
});
