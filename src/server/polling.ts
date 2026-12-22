import { eq, ne } from 'drizzle-orm';
import type { PollTiming } from '../domain/polling';
import { catalogImporters } from './catalog/importers';
import { env } from './config';
import { db } from './db';
import {
  importer as importerEnum,
  pollSchedules,
  type Importer,
} from './schema';

function defaultTiming(
  importer: Importer,
  settings: ReturnType<typeof env>,
): PollTiming {
  const definition = catalogImporters[importer];
  const minutes = settings[definition.pollInterval];

  return minutes === undefined
    ? { kind: 'cron', expression: definition.defaultCron }
    : { kind: 'interval', minutes };
}

export async function getPollingSchedules(settings = env()) {
  const overrides = new Map(
    (await db().select().from(pollSchedules)).map((row) => [row.importer, row]),
  );

  return importerEnum.enumValues.map((importer) => {
    const override = overrides.get(importer);
    const fallback = defaultTiming(importer, settings);
    const timing: PollTiming = override
      ? { kind: 'cron', expression: override.cron }
      : fallback;

    return { importer, override, fallback, timing };
  });
}

export async function savePollingSchedule(
  importer: Importer,
  cron: string | null,
) {
  if (cron === null) {
    await db()
      .delete(pollSchedules)
      .where(eq(pollSchedules.importer, importer));

    return;
  }

  const updatedAt = new Date();
  await db()
    .insert(pollSchedules)
    .values({ importer, cron, updatedAt })
    .onConflictDoUpdate({
      target: pollSchedules.importer,
      set: { cron, updatedAt },
      setWhere: ne(pollSchedules.cron, cron),
    });
}
