import { and, asc, eq, ilike, or, sql } from 'drizzle-orm';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { updateMatch } from '@/app/catalog/actions';
import { Empty, field, Header, Section, type Search } from '@/components/ui';
import { db } from '@/server/db';
import { catalog, links, navItems } from '@/server/schema';

export default async function MatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [variant] = await db()
    .select()
    .from(catalog)
    .where(and(eq(catalog.id, id), eq(catalog.active, true)));
  if (!variant) {
    notFound();
  }

  const [current] = await db()
    .select({ id: navItems.id, name: navItems.name })
    .from(links)
    .innerJoin(navItems, eq(navItems.id, links.itemId))
    .where(eq(links.variantId, id));
  const search = (query.q === undefined ? variant.sku : field(query.q))
    .trim()
    .slice(0, 100);
  const needle = `%${search}%`;
  const options = await db()
    .select()
    .from(navItems)
    .where(
      and(
        eq(navItems.active, true),
        search
          ? or(
              ilike(navItems.name, needle),
              ilike(navItems.id, needle),
              sql`exists (select 1 from jsonb_array_elements_text(${navItems.skus}) as sku where sku ilike ${needle})`,
            )
          : undefined,
      ),
    )
    .orderBy(asc(navItems.name))
    .limit(50);

  return (
    <>
      <Link
        href="/catalog"
        className="text-link mb-5 inline-flex items-center gap-2"
      >
        <ArrowLeft size={16} aria-hidden /> Catalog
      </Link>
      <Header
        title="Match variant"
        description={`${variant.name}${variant.sku ? ` · ${variant.sku}` : ''}`}
      />
      <Section title="Navkolo item">
        {current && (
          <form
            action={updateMatch}
            className="panel-body button-row border-b border-[var(--line)]"
          >
            <input type="hidden" name="variantId" value={id} />
            <input type="hidden" name="itemId" value="" />
            <span className="grow">
              Current match <strong>{current.name}</strong>
            </span>
            <button className="btn btn-secondary" type="submit">
              Remove match
            </button>
          </form>
        )}
        <form className="panel-body filters">
          <label className="input-label grow">
            Search Navkolo items
            <input
              className="input"
              name="q"
              type="search"
              placeholder="Name, SKU, or item ID"
              defaultValue={search}
            />
          </label>
          <button className="btn btn-secondary" type="submit">
            Search
          </button>
        </form>
        {!options.length ? (
          <Empty>No Navkolo items match this search.</Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>SKUs</th>
                  <th>
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {options.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <p className="box-title">{item.name}</p>
                      <p className="subtle">{item.id}</p>
                    </td>
                    <td className="code">{item.skus.join(', ') || '—'}</td>
                    <td>
                      <form action={updateMatch}>
                        <input type="hidden" name="variantId" value={id} />
                        <input type="hidden" name="itemId" value={item.id} />
                        <button
                          type="submit"
                          disabled={current?.id === item.id}
                          className="btn btn-secondary btn-small"
                        >
                          {current?.id === item.id
                            ? 'Current match'
                            : 'Link item'}
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </>
  );
}
