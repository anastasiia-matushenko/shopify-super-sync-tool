import Link from 'next/link';
import { Section, Status } from '@/components/ui';
import { savePromYmlAction } from './actions';

export function PromYmlSettings({
  stored,
  automatic,
  canStore,
}: {
  stored: boolean;
  automatic: boolean;
  canStore: boolean;
}) {
  return (
    <Section
      title="Prom YML characteristics"
      actions={
        <Status tone={stored ? 'good' : 'muted'}>
          {automatic ? 'Automatic sync enabled' : stored ? 'Saved' : 'Missing'}
        </Status>
      }
    >
      <form className="panel-body stack" action={savePromYmlAction}>
        <label className="input-label max-w-2xl">
          Prom YML export link
          <input
            className="input"
            type="password"
            name="url"
            maxLength={4096}
            autoComplete="new-password"
            disabled={!canStore}
            placeholder={
              stored
                ? 'Paste a replacement link'
                : 'Paste the generated YML link'
            }
          />
        </label>
        {stored && (
          <label className="check">
            <input type="checkbox" name="clearYml" /> Remove the saved YML link
          </label>
        )}
        <label className="check">
          <input
            type="checkbox"
            name="automaticYml"
            defaultChecked={automatic}
          />
          Refresh the feed on its polling schedule and update linked Shopify
          products
        </label>
        <div className="button-row">
          <button className="btn btn-primary" type="submit">
            Save YML settings
          </button>
          {stored && (
            <Link
              className="btn btn-secondary"
              href="/connections/prom-characteristics"
            >
              Test a SKU
            </Link>
          )}
          {stored && (
            <Link
              className="btn btn-secondary"
              href="/connections/prom-mappings"
              prefetch={false}
            >
              Map characteristics
            </Link>
          )}
        </div>
      </form>
    </Section>
  );
}
