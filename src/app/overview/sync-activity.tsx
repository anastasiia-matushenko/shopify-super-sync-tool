import { Empty, formatDate, Section, Status } from '@/components/ui';
import type { runs } from '@/server/schema';

const sourceLabels = {
  'prom-products': 'Prom products',
  'prom-characteristics': 'Prom characteristics',
  'navkolo-stock': 'Navkolo stock',
  'shopify-catalog': 'Shopify catalog',
};
const runTone = {
  queued: 'warn',
  running: 'warn',
  completed: 'good',
  failed: 'bad',
  cancelled: 'muted',
} as const;

export function SyncActivity({
  activity,
}: {
  activity: (typeof runs.$inferSelect)[];
}) {
  return (
    <Section title="Recent sync runs">
      {!activity.length ? (
        <Empty>Sync runs will appear here after you connect a source.</Empty>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th>Status</th>
                <th>Records</th>
                <th>Queued</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {activity.map((run) => (
                <tr key={run.id}>
                  <td className="box-title">{sourceLabels[run.importer]}</td>
                  <td>
                    <Status tone={runTone[run.status]}>{run.status}</Status>
                  </td>
                  <td>{run.count ?? '—'}</td>
                  <td className="whitespace-nowrap">
                    {formatDate(run.createdAt)}
                  </td>
                  <td className="subtle">
                    {run.error ?? (run.full ? 'Full import' : '—')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}
