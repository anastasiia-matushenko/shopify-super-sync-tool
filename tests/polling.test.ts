import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPollDue, normalizePollingCron } from '../src/domain/polling';

const zone = 'Europe/Tallinn';
const at = (time: string) => new Date(`2026-12-22T${time}Z`);
const schedule = { kind: 'cron', expression: '*/5 * * * *' } as const;

await test('accepts standard five-field cron expressions and rejects invalid ones', () => {
  assert.equal(
    normalizePollingCron(' 0  9 * * MON-FRI ', zone),
    '0 9 * * MON-FRI',
  );
  assert.equal(normalizePollingCron('@hourly', zone), null);
  assert.equal(normalizePollingCron('0 */5 * * * *', zone), null);
  assert.equal(normalizePollingCron('60 * * * *', zone), null);
});

await test('schedules the first import immediately and uses wall-clock slots thereafter', () => {
  assert.equal(isPollDue(schedule, at('10:03:00'), null, zone), true);
  assert.equal(
    isPollDue(schedule, at('10:04:59'), at('10:02:12'), zone),
    false,
  );
  assert.equal(isPollDue(schedule, at('10:05:00'), at('10:02:12'), zone), true);
  assert.equal(
    isPollDue(schedule, at('10:05:20'), at('10:05:00'), zone),
    false,
  );
  assert.equal(
    isPollDue(schedule, at('10:10:00'), at('10:02:12'), zone, at('10:10:00')),
    false,
  );
});

await test('uses the configured time zone and honors legacy elapsed-minute polling', () => {
  const weekday = { kind: 'cron', expression: '0 9 * * MON-FRI' } as const;
  assert.equal(isPollDue(weekday, at('06:59:59'), at('03:00:00'), zone), false);
  assert.equal(isPollDue(weekday, at('07:00:00'), at('03:00:00'), zone), true);
  assert.equal(
    isPollDue(weekday, at('07:00:00'), at('03:00:00'), 'UTC'),
    false,
  );
  const legacy = { kind: 'interval', minutes: 5 } as const;
  assert.equal(isPollDue(legacy, at('10:05:00'), at('10:02:12'), zone), false);
  assert.equal(isPollDue(legacy, at('10:07:12'), at('10:02:12'), zone), true);
});
