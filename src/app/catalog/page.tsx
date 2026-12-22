import { Search as SearchIcon } from 'lucide-react';
import Link from 'next/link';
import { Select } from '@/components/select';
import {
  Empty,
  field,
  Header,
  Notice,
  formatNumber,
  pageNumber,
  Pagination,
  Section,
  type Search,
} from '@/components/ui';
import { listVariants } from './queries';
import { VariantTable } from './variant-table';

export const metadata = { title: 'Catalog' };
const limit = 25;

export default async function Catalog({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const query = await searchParams;
  const search = field(query.q).trim().slice(0, 100);
  const unmatched = field(query.match) === 'unmatched';
  const page = pageNumber(field(query.page));
  const { rows, total } = await listVariants({
    search,
    unmatched,
    page,
    limit,
  });

  return (
    <>
      <Header
        title="Catalog"
        description="Review Prom variants, their Navkolo matches, and the latest available stock."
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
      <Section
        title="Prom variants"
        actions={<span className="subtle">{formatNumber(total)} variants</span>}
      >
        <form className="filters panel-body" action="/catalog">
          <label className="input-label min-w-48 grow">
            Search
            <input
              className="input"
              name="q"
              type="search"
              defaultValue={search}
              placeholder="Product name or SKU"
            />
          </label>
          <label className="input-label">
            Match status
            <Select name="match" defaultValue={unmatched ? 'unmatched' : ''}>
              <option value="">All variants</option>
              <option value="unmatched">Unmatched</option>
            </Select>
          </label>
          <button className="btn btn-secondary" type="submit">
            <SearchIcon size={15} aria-hidden /> Search
          </button>
        </form>
        {!rows.length ? (
          <Empty>
            {search || unmatched
              ? 'No variants match these filters.'
              : 'Run a Prom product import to see your catalog.'}
          </Empty>
        ) : (
          <VariantTable rows={rows} />
        )}
        <Pagination
          path="/catalog"
          page={page}
          size={limit}
          total={total}
          query={{ q: search, match: unmatched ? 'unmatched' : '' }}
        />
      </Section>
    </>
  );
}
