import { CronExpressionParser } from 'cron-parser';

const MILLISECONDS_PER_MINUTE = 60_000;

export type PollTiming =
  { kind: 'cron'; expression: string } | { kind: 'interval'; minutes: number };

function nextCronAt(expression: string, after: Date, timeZone: string) {
  return CronExpressionParser.parse(expression, {
    currentDate: after,
    tz: timeZone,
    hashSeed: expression,
  })
    .next()
    .toDate();
}

export function normalizePollingCron(value: string, timeZone: string) {
  const expression = value.trim().replace(/\s+/g, ' ');
  if (expression.split(' ').length !== 5) {
    return null;
  }

  try {
    nextCronAt(expression, new Date(), timeZone);

    return expression;
  } catch {
    return null;
  }
}

export function isPollDue(
  timing: PollTiming,
  now: Date,
  lastRun: Date | null,
  timeZone: string,
  updatedAt?: Date,
) {
  if (!lastRun) {
    return true;
  }

  const after = updatedAt && updatedAt > lastRun ? updatedAt : lastRun;
  const next =
    timing.kind === 'cron'
      ? nextCronAt(timing.expression, after, timeZone).getTime()
      : after.getTime() + timing.minutes * MILLISECONDS_PER_MINUTE;

  return next <= now.getTime();
}
