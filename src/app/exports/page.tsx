import { Download } from 'lucide-react';
import Link from 'next/link';
import { Header, Notice, Section, type Search } from '@/components/ui';
import { generateExport } from './actions';
import { ExportHistory } from './export-history';
import { ProfileForm } from './profile-form';
import { getExportPageData } from './queries';

export const metadata = { title: 'Exports' };

export default async function Exports({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const [query, { outputs, availableWarehouses, groupRows, history }] =
    await Promise.all([searchParams, getExportPageData()]);

  return (
    <>
      <Header
        title="Store exports"
        description="Create reusable Shopify outputs from your Prom catalog and selected Navkolo warehouses."
      >
        <Link
          className="btn btn-secondary"
          href="/connections/navkolo-catalog#stock-warehouses"
          prefetch={false}
        >
          Stock warehouses
        </Link>
      </Header>
      <Notice query={query} />
      <Section title="Output profiles">
        {outputs.map((profile) => (
          <div className="details-box" key={profile.id}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="box-title">{profile.name}</p>
                <p className="subtle">
                  Shopify CSV · {profile.settings.currency} ·{' '}
                  {profile.settings.locations.length}{' '}
                  {profile.settings.locations.length === 1
                    ? 'warehouse'
                    : 'warehouses'}
                </p>
              </div>
              <form action={generateExport}>
                <input type="hidden" name="id" value={profile.id} />
                <button className="btn btn-primary" type="submit">
                  <Download size={15} aria-hidden /> Generate export
                </button>
              </form>
            </div>
            <details>
              <summary className="subtle">Edit profile</summary>
              <ProfileForm
                profile={profile}
                availableWarehouses={availableWarehouses}
                groups={groupRows}
              />
            </details>
          </div>
        ))}
        <details className="details-box" open={!outputs.length}>
          <summary>New output profile</summary>
          <ProfileForm
            availableWarehouses={availableWarehouses}
            groups={groupRows}
          />
        </details>
      </Section>
      <ExportHistory history={history} />
    </>
  );
}
