import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { MOODS, THEMES } from '../../server/src/domain/themes.ts';
import { HOT } from '../../server/src/domain/hotBooks.ts';
import { TEXTS } from '../src/texts.ts';

// Надпись без перевода на экране видна только тому, кто выбрал этот язык. Ищем их в коде.
const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const API = fileURLToPath(new URL('../../server/src/', import.meta.url));
const CYRILLIC = /[А-Яа-яЁё]/;
// демо живёт на русских данных; отчёт о сбое читает только автор
const SKIP = /demo\.ts$|texts\.ts$|i18n\.ts$|icons-data\.ts$|report\.ts$/;

const files = (dir: string) => (readdirSync(dir, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !SKIP.test(f));

function scan(file: string) {
  const sf = ts.createSourceFile(file, readFileSync(SRC + file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const used: string[] = [];
  const bare: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n)) return;
    if (ts.isCallExpression(n)) {
      const fn = n.expression.getText();
      if (fn === 'report') return;
      if (fn === 'tr' && ts.isStringLiteral(n.arguments[0]!)) {
        used.push(n.arguments[0].text);
        n.arguments.slice(1).forEach(visit);
        return;
      }
      if (fn === 'plural') {
        const [, one, few] = n.arguments;
        for (const a of [one!, few!]) used.push(`n:${(a as ts.StringLiteral).text}`);
        return;
      }
    }
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) && CYRILLIC.test(n.text)) bare.push(`${file}: ${n.text.trim()}`);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return { used, bare };
}

const all = files(SRC).map(scan);

test('все надписи идут через словарь', () => {
  assert.deepEqual(all.flatMap((x) => x.bare), []);
});

test('у каждой надписи есть английский и узбекский', () => {
  assert.deepEqual(all.flatMap((x) => x.used).filter((k) => !TEXTS[k]), []);
});

test('темы и настроения переведены', () => {
  assert.deepEqual([...Object.keys(THEMES), ...Object.keys(MOODS)].filter((k) => !TEXTS[`t:${k}`]), []);
});

test('подписи рейтингов книг переведены', () => {
  assert.deepEqual(HOT.map((l) => l.basis).filter((k) => !TEXTS[k]), []);
});

test('ответы сервера переведены', () => {
  const lost: string[] = [];
  for (const f of ['app.ts', 'limits.ts', 'services/events.ts', ...['auth', 'books', 'entries', 'imports', 'me', 'profile', 'want', 'works', 'recap', 'pairs', 'people', 'lists', 'quiz', 'bookNotes', 'story', 'trash', 'series', 'splices', 'events', 'clubs', 'dating', 'now'].map((x) => `api/${x}.ts`)]) {
    for (const m of readFileSync(API + f, 'utf8').matchAll(/(?:ApiError\(\d+, '[^']+', |message: )(['`])((?:(?!\1).)+)\1/g)) {
      let i = 0;
      const key = m[2]!.replace(/\$\{[^}]+\}/g, () => `{${i++}}`);
      if (CYRILLIC.test(key) && !TEXTS[key]) lost.push(`${f}: ${key}`);
    }
  }
  assert.deepEqual(lost, []);
});

test('подстановки в переводах те же', () => {
  const marks = (s: string) => [...new Set(s.match(/\{\d\}/g))].sort().join();
  assert.deepEqual(Object.entries(TEXTS).filter(([k, v]) => v.some((x) => !x.trim() || marks(x) !== marks(k))).map(([k]) => k), []);
});
