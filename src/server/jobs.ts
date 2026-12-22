import { and, asc, eq, lte } from 'drizzle-orm';
import { isPollDue } from '../domain/polling';
import { ProviderError } from '../integrations/http';
import { catalogImporters, isImporterConfigured } from './catalog/importers';
import { getNavkoloCatalogSettings } from './catalog/navkolo-settings';
import { lockCatalog } from './catalog/persistence';
import { connectionSettings } from './connections';
import { db, type Transaction } from './db';
import { getPollingSchedules } from './polling';
import { retryDelay } from './retry';
import { runs, syncState, type Importer } from './schema';
import {
  catalogTarget,
  getShopifyCatalogSettings,
  lockShopifyCatalog,
  type ShopifySettings,
} from './shopify-catalog/settings';

export async function enqueueSync(
  importer: Importer,
  full = false,
  approvedShopify?: ShopifySettings,
) {
  async function enqueue(database: ReturnType<typeof db> | Transaction) {
    const [run] = await database
      .insert(runs)
      .values({ importer, full })
      .onConflictDoNothing()
      .returning({ id: runs.id });

    return run ? 'queued' : 'busy';
  }

  if (importer === 'shopify-catalog') {
    return db().transaction(async (tx) => {
      await lockShopifyCatalog(tx);
      const current = await getShopifyCatalogSettings(tx);
      if (
        !current ||
        (full &&
          (!approvedShopify ||
            catalogTarget(current) !== catalogTarget(approvedShopify))) ||
        (!full && !current.scheduled)
      ) {
        return 'paused';
      }

      return enqueue(tx);
    });
  }

  if (importer !== 'navkolo-stock') {
    return enqueue(db());
  }

  return db().transaction(async (tx) => {
    await lockCatalog(tx);
    if ((await getNavkoloCatalogSettings(tx)).paused) {
      return 'paused';
    }

    return enqueue(tx);
  });
}

export async function enqueueDueSyncs() {
  const settings = await connectionSettings();
  const [schedules, navkoloCatalog, shopifyCatalog] = await Promise.all([
    getPollingSchedules(settings),
    getNavkoloCatalogSettings(),
    getShopifyCatalogSettings(),
  ]);
  const now = new Date();
  for (const { importer, override, timing } of schedules) {
    if (
      !isImporterConfigured(importer, settings) ||
      (importer === 'navkolo-stock' && navkoloCatalog.paused) ||
      (importer === 'shopify-catalog' &&
        (!shopifyCatalog?.scheduled ||
          shopifyCatalog.shop !== settings.SHOPIFY_SHOP_DOMAIN))
    ) {
      continue;
    }

    const latest = await db().query.runs.findFirst({
      where: eq(runs.importer, importer),
      orderBy: (run, { desc }) => desc(run.createdAt),
    });
    if (latest?.status === 'queued' || latest?.status === 'running') {
      continue;
    }

    const [state] = await db()
      .select()
      .from(syncState)
      .where(eq(syncState.importer, importer));
    const lastActivity = Math.max(
      state?.syncedAt.getTime() ?? 0,
      latest?.finishedAt?.getTime() ?? 0,
    );
    const lastRun = lastActivity ? new Date(lastActivity) : null;
    if (
      isPollDue(
        timing,
        now,
        lastRun,
        settings.APP_TIME_ZONE,
        override?.updatedAt,
      )
    ) {
      await enqueueSync(importer);
    }
  }
}

export async function runSync() {
  const claimed = await db().transaction(async (tx) => {
    const [next] = await tx
      .select()
      .from(runs)
      .where(and(eq(runs.status, 'queued'), lte(runs.eligibleAt, new Date())))
      .orderBy(asc(runs.eligibleAt))
      .limit(1)
      .for('update', { skipLocked: true });
    if (!next) {
      return undefined;
    }

    const [run] = await tx
      .update(runs)
      .set({
        status: 'running',
        attempts: next.attempts + 1,
        startedAt: new Date(),
        updatedAt: new Date(),
        error: null,
      })
      .where(eq(runs.id, next.id))
      .returning();

    return run;
  });
  if (!claimed) {
    return false;
  }

  const activeRun = and(eq(runs.id, claimed.id), eq(runs.status, 'running'));
  try {
    const result = await catalogImporters[claimed.importer].run(claimed);
    const { count, note } =
      typeof result === 'number' ? { count: result, note: null } : result;
    await db()
      .update(runs)
      .set({
        count,
        status: 'completed',
        error: note,
        finishedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(activeRun);
  } catch (error) {
    const retry =
      error instanceof ProviderError && error.retryable && claimed.attempts < 4;
    await db()
      .update(runs)
      .set({
        status: retry ? 'queued' : 'failed',
        error:
          error instanceof ProviderError
            ? error.message
            : 'Sync failed. Check the connector settings and worker logs.',
        eligibleAt: new Date(Date.now() + retryDelay(claimed.attempts, error)),
        finishedAt: retry ? null : new Date(),
        updatedAt: new Date(),
      })
      .where(activeRun);
    if (!(error instanceof ProviderError)) {
      console.error(
        'Sync stopped outside the provider request.',
        claimed.importer,
        error instanceof Error ? error.name : 'Unknown error',
      );
    }
  }

  return true;
}
