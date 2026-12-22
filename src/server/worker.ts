import { setTimeout as delay } from 'node:timers/promises';
import { and, eq } from 'drizzle-orm';
import { db } from './db';
import { enqueueDueSyncs, runSync } from './jobs';
import { deliverOrder } from './orders/deliver';
import { orders, runs } from './schema';

const database = db();
const lock = await database.$client.connect();
const controller = new AbortController();
const stop = () => controller.abort();
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
lock.on('error', () => {
  console.error('Worker lost its PostgreSQL connection.');
  process.exitCode = 1;
  stop();
});

async function loop(run: () => Promise<boolean>, idleMs: number) {
  while (!controller.signal.aborted) {
    let busy = false;
    try {
      busy = await run();
    } catch (error) {
      console.error(
        'Worker iteration failed.',
        error instanceof Error ? error.name : 'Unknown error',
      );
    }

    if (!busy && !controller.signal.aborted) {
      await delay(idleMs, undefined, { signal: controller.signal }).catch(
        () => undefined,
      );
    }
  }
}

try {
  const result = await lock.query<{ acquired: boolean }>(
    'select pg_try_advisory_lock(75283035) as acquired',
  );
  if (!result.rows[0]?.acquired) {
    throw new Error('A sync worker is already running for this database.');
  }

  await database.transaction(async (tx) => {
    await tx
      .update(runs)
      .set({ status: 'queued', eligibleAt: new Date() })
      .where(eq(runs.status, 'running'));
    await tx
      .update(orders)
      .set({ status: 'queued', eligibleAt: new Date() })
      .where(and(eq(orders.status, 'sending'), eq(orders.cancelled, false)));
    await tx
      .update(orders)
      .set({
        status: 'blocked',
        error: 'Worker stopped during forwarding. Verify the order in Navkolo.',
      })
      .where(and(eq(orders.status, 'sending'), eq(orders.cancelled, true)));
  });
  console.log('Sync worker ready.');
  let checkScheduleAt = 0;
  await Promise.all([
    loop(async () => {
      if (Date.now() >= checkScheduleAt) {
        await enqueueDueSyncs();
        checkScheduleAt = Date.now() + 15000;
      }

      return runSync();
    }, 2500),
    loop(deliverOrder, 1250),
  ]);
} finally {
  lock.release(true);
  await database.$client.end();
}
