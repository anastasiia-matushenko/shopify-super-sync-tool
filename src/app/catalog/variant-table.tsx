import Link from 'next/link';
import { formatNumber, Status } from '@/components/ui';
import type { listVariants } from './queries';

type VariantRow = Awaited<ReturnType<typeof listVariants>>['rows'][number];

export function VariantTable({ rows }: { rows: VariantRow[] }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Prom variant</th>
            <th>SKU</th>
            <th>Navkolo match</th>
            <th>Available stock</th>
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>
                <p className="box-title">{row.title}</p>
                <p className="subtle">{row.group || row.category}</p>
              </td>
              <td className="code">{row.sku || '—'}</td>
              <td>
                {row.match ? (
                  <>
                    <p>{row.match}</p>
                    <p className="subtle">
                      {row.matchedManually ? 'Manual match' : 'SKU match'}
                    </p>
                  </>
                ) : (
                  <Status tone="warn">Unmatched</Status>
                )}
              </td>
              <td>
                {row.available === null ? (
                  <span className="subtle">Unknown</span>
                ) : (
                  formatNumber(Number(row.available))
                )}
              </td>
              <td>
                <Link className="text-link" href={`/catalog/match/${row.id}`}>
                  Manage match
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
