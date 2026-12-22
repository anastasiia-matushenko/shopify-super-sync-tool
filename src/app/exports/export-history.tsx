import Link from 'next/link';
import { Empty, formatDate, Section } from '@/components/ui';
import type { getExportPageData } from './queries';

type ExportHistoryRow = Awaited<
  ReturnType<typeof getExportPageData>
>['history'][number];

export function ExportHistory({ history }: { history: ExportHistoryRow[] }) {
  return (
    <Section title="Export history">
      {!history.length ? (
        <Empty>Generated CSV files will appear here.</Empty>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Profile</th>
                <th>Generated</th>
                <th>Products</th>
                <th>Inventory rows</th>
                <th>Issues</th>
                <th>Downloads</th>
              </tr>
            </thead>
            <tbody>
              {history.map((run) => (
                <tr key={run.id}>
                  <td className="box-title">{run.name}</td>
                  <td className="whitespace-nowrap">
                    {formatDate(run.createdAt)}
                  </td>
                  <td>{run.productCount}</td>
                  <td>{run.inventoryCount}</td>
                  <td>{run.issueCount}</td>
                  <td>
                    <div className="button-row">
                      <Link
                        prefetch={false}
                        className="text-link"
                        href={`/api/exports/${run.id}/products`}
                      >
                        Products
                      </Link>
                      {run.hasInventory && (
                        <Link
                          prefetch={false}
                          className="text-link"
                          href={`/api/exports/${run.id}/inventory`}
                        >
                          Inventory
                        </Link>
                      )}
                      <Link
                        prefetch={false}
                        className="text-link"
                        href={`/api/exports/${run.id}/report`}
                      >
                        Report
                      </Link>
                    </div>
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
