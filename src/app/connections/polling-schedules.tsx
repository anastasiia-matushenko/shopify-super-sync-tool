import { Section } from '@/components/ui';
import type { getPollingSchedules } from '@/server/polling';
import type { Importer } from '@/server/schema';
import { savePollingScheduleAction } from './actions';

const labels = {
  'prom-products': 'Prom product polling',
  'prom-characteristics': 'Prom characteristics sync',
  'navkolo-stock': 'Navkolo stock polling',
  'shopify-catalog': 'Shopify catalog sync',
} satisfies Record<Importer, string>;

export function PollingSchedules({
  schedules,
  timeZone,
}: {
  schedules: Awaited<ReturnType<typeof getPollingSchedules>>;
  timeZone: string;
}) {
  return (
    <Section title="Polling schedules">
      <div className="panel-body stack">
        <p className="subtle">
          Use five cron fields in {timeZone}. Enter minute, hour, day of month,
          month, and day of week. For example,{' '}
          <code className="code">*/15 * * * *</code> runs every 15 minutes.
        </p>
        <div className="split">
          {schedules.map(({ importer, override, fallback, timing }) => (
            <form
              key={importer}
              action={savePollingScheduleAction}
              className="stack"
            >
              <input type="hidden" name="importer" value={importer} />
              <label className="input-label">
                {labels[importer]}
                <input
                  className="input code"
                  name="schedule"
                  maxLength={120}
                  autoComplete="off"
                  spellCheck={false}
                  defaultValue={override?.cron ?? ''}
                  placeholder={
                    fallback.kind === 'cron'
                      ? fallback.expression
                      : '*/15 * * * *'
                  }
                />
              </label>
              <p className="subtle">
                Active schedule{' '}
                {timing.kind === 'cron' ? (
                  <code className="code">{timing.expression}</code>
                ) : (
                  `every ${timing.minutes} minutes`
                )}
                . Clear the field and save to use the default.
              </p>
              <div>
                <button className="btn btn-secondary" type="submit">
                  Save schedule
                </button>
              </div>
            </form>
          ))}
        </div>
      </div>
    </Section>
  );
}
