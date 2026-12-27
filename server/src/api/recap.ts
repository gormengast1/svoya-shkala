import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { requireUser } from '../app.ts';
import { entries, works } from '../db/schema.ts';
import { fromRating2 } from '../services/scaleStore.ts';
import { shownTitle } from '../services/titles.ts';
import { buildRecap } from '../domain/recap.ts';

// «Итоги года»: только фильмы, «не досмотрел» не считается.
export async function recapRoutes(app: FastifyInstance, { db }: Deps) {
  app.get('/me/recap', async (req) => {
    const userId = requireUser(req);
    const { year } = z.object({ year: z.coerce.number().int().min(1900).max(2100).default(new Date().getFullYear()) }).parse(req.query);
    const rows = await db
      .select({ e: entries, w: works, title: shownTitle(req.lang) })
      .from(entries)
      .innerJoin(works, eq(works.id, entries.workId))
      .where(
        and(
          eq(entries.userId, userId),
          inArray(works.kind, ['film']),
          gte(entries.watchedOn, `${year}-01-01`),
          lte(entries.watchedOn, `${year}-12-31`),
        ),
      );
    return buildRecap(
      year,
      rows
        .filter((r) => r.e.unfinishedAtMin == null && r.e.watchedOn)
        .map((r) => ({
          workId: r.w.id,
          title: r.title,
          poster: r.w.posterPath,
          watchedOn: r.e.watchedOn!,
          rating: fromRating2(r.e.rating2),
          rewatch: r.e.rewatch,
          liked: r.e.liked,
          inCinema: r.e.inCinema,
          runtimeMin: r.w.runtimeMin,
          genres: r.w.genres,
          countries: r.w.countries,
          released: r.w.year,
        })),
    );
  });
}
