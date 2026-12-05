// Точность разбора постов правилами: node test/eval-events.ts dev|holdout
import { readFileSync } from 'node:fs';
import { parsePost } from '../src/domain/eventText.ts';

export function evaluate(set: 'dev' | 'holdout', verbose = false) {
  const f = JSON.parse(readFileSync(new URL(`./fixtures/posts-${set}.json`, import.meta.url), 'utf8'));
  const posted = new Date(f.posted + 'T12:00:00Z');
  let tp = 0, fp = 0, fn = 0, fields = 0, fieldsOk = 0;
  for (const [i, p] of f.posts.entries()) {
    const r = parsePost(p.text, posted);
    const got = new Set(r.sessions.map((s) => `${s.date} ${s.time} ${s.title}`));
    const want = new Set(p.sessions.map((s: any) => `${s.date} ${s.time} ${s.title}`));
    for (const g of got) want.has(g) ? tp++ : fp++;
    for (const w of want) if (!got.has(w)) fn++;
    const checks: [string, unknown, unknown][] = [['price', r.price, p.price], ['free', r.free, p.free], ['reg', r.registration, p.reg]];
    for (const [k, a, b] of checks) { fields++; if (a === b) fieldsOk++; else if (verbose) console.log(`#${i} ${k}: ${a} ≠ ${b}`); }
    if (verbose) for (const g of got) if (!want.has(g)) console.log(`#${i} лишний: ${g}`);
    if (verbose) for (const w of want) if (!got.has(w)) console.log(`#${i} пропущен: ${w}`);
  }
  return { precision: tp / (tp + fp || 1), recall: tp / (tp + fn || 1), fields: fieldsOk / fields, sessions: tp + fn };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const set = (process.argv[2] ?? 'dev') as 'dev' | 'holdout';
  console.log(set, evaluate(set, true));
}
