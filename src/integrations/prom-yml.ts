import { SaxesParser } from 'saxes';
import type {
  PromCharacteristic,
  PromCharacteristics,
} from '../domain/prom-characteristics';
import { ProviderError } from './http';

const promHosts = new Set(['prom.ua', 'my.prom.ua', 'www.prom.ua']);
const maxBytes = 180_000_000;

export function promYmlUrl(
  value: string,
  storefrontHosts: readonly string[] = [],
) {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (
    !url ||
    url.protocol !== 'https:' ||
    (!promHosts.has(url.hostname) && !storefrontHosts.includes(url.hostname)) ||
    url.port ||
    url.username ||
    url.password
  ) {
    return null;
  }

  return url;
}

export interface PromYmlOffer extends PromCharacteristics {
  offerId: string;
  productId: string | null;
  sku: string;
}

interface OfferFields {
  id: string;
  vendorCode: string;
  article: string;
  vendor: string;
  country: string;
  url: string;
  attributes: PromCharacteristic[];
}

function offerParser() {
  const parser = new SaxesParser();
  const stack: string[] = [];
  const offers: PromYmlOffer[] = [];
  let current: OfferFields | undefined;
  let field = '';
  let param: { name: string; unit: string | null } | undefined;
  let value = '';
  let root = false;
  parser.on('doctype', (doctype) => {
    if (doctype.includes('[')) {
      throw new ProviderError(
        'Prom YML contains an unsupported XML document type.',
        false,
      );
    }
  });
  parser.on('opentag', ({ name, attributes }) => {
    const tag = name.toLowerCase();
    stack.push(tag);
    if (stack.length === 1) {
      root = tag === 'yml_catalog';
    }

    if (
      root &&
      stack.length === 4 &&
      stack[1] === 'shop' &&
      stack[2] === 'offers' &&
      tag === 'offer'
    ) {
      current = {
        id: attributes.id ?? '',
        vendorCode: '',
        article: '',
        vendor: '',
        country: '',
        url: '',
        attributes: [],
      };
    }

    if (
      current &&
      stack.length === 5 &&
      [
        'vendorcode',
        'article',
        'vendor',
        'country',
        'country_of_origin',
        'url',
        'param',
      ].includes(tag)
    ) {
      field = tag;
      value = '';
      param =
        tag === 'param'
          ? {
              name: (attributes.name ?? '').trim(),
              unit: attributes.unit?.trim() || null,
            }
          : undefined;
    }
  });
  const append = (text: string) => {
    if (field && stack.length === 5) {
      value += text;
    }
  };

  parser.on('text', append);
  parser.on('cdata', append);
  parser.on('closetag', () => {
    const tag = stack.pop();
    if (current && stack.length === 4 && tag === field) {
      const clean = value.trim().normalize('NFC');
      if (field === 'param') {
        if (param?.name && clean) {
          current.attributes.push({ ...param, value: clean });
        }
      } else if (field === 'vendorcode') {
        current.vendorCode = clean;
      } else if (field === 'country_of_origin') {
        current.country = clean;
      } else if (
        field === 'article' ||
        field === 'vendor' ||
        field === 'country' ||
        field === 'url'
      ) {
        current[field] = clean;
      }

      field = '';
      param = undefined;
      value = '';
    }

    if (current && stack.length === 3 && tag === 'offer') {
      const url = URL.canParse(current.url) ? new URL(current.url) : null;
      const productId =
        url?.pathname.match(/(?:^|\/)p([1-9]\d*)(?=[-.\/]|$)/u)?.[1] ?? null;
      offers.push({
        offerId: current.id.trim(),
        productId,
        sku: current.vendorCode || current.article,
        vendor: current.vendor || null,
        country: current.country || null,
        attributes: current.attributes,
      });
      current = undefined;
    }
  });

  return {
    write: (chunk: string) => parser.write(chunk),
    finish: () => {
      parser.close();
      if (!root || !offers.length) {
        throw new ProviderError(
          'The link did not return a Prom YML catalog with offers.',
          false,
        );
      }

      return offers;
    },
  };
}

export async function readPromYml(
  value: string,
  storefrontHosts: readonly string[] = [],
) {
  let url = promYmlUrl(value, storefrontHosts);
  if (!url) {
    throw new ProviderError(
      'Enter an HTTPS YML export link from Prom.ua.',
      false,
    );
  }

  const signal = AbortSignal.timeout(90_000);
  let response: Response;
  try {
    response = await fetch(url, {
      signal,
      redirect: 'manual',
      cache: 'no-store',
    });
    for (
      let redirects = 0;
      response.status >= 300 && response.status < 400;
      redirects++
    ) {
      const location = response.headers.get('Location');
      const next: URL | null = location
        ? promYmlUrl(new URL(location, url).href, storefrontHosts)
        : null;
      if (!next || redirects >= 2) {
        throw new ProviderError(
          'The YML link redirected outside the supported Prom export hosts.',
          false,
        );
      }

      url = next;
      await response.body?.cancel();
      response = await fetch(url, {
        signal,
        redirect: 'manual',
        cache: 'no-store',
      });
    }
  } catch (error) {
    if (error instanceof ProviderError) {
      throw error;
    }

    throw new ProviderError('Prom YML did not respond.', true);
  }

  if (!response.ok || !response.body) {
    throw new ProviderError(
      `Prom YML returned HTTP ${response.status}.`,
      response.status === 429 || response.status >= 500,
    );
  }

  const parser = offerParser();
  const reader = response.body.getReader();
  let bytes = 0;
  let prefix = Buffer.alloc(0);
  let decoder: TextDecoder | undefined;
  let finished = false;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) {
        finished = true;
        break;
      }

      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) {
        throw new ProviderError('Prom YML exceeds 180 MB.', false);
      }

      if (!decoder) {
        prefix = Buffer.concat([prefix, chunk.value]);
        if (prefix.length < 512) {
          continue;
        }

        decoder = xmlDecoder(prefix);
        parser.write(decoder.decode(prefix, { stream: true }));
        prefix = Buffer.alloc(0);
      } else {
        parser.write(decoder.decode(chunk.value, { stream: true }));
      }
    }

    parser.write(
      decoder ? decoder.decode() : xmlDecoder(prefix).decode(prefix),
    );

    return parser.finish();
  } catch (error) {
    if (error instanceof ProviderError) {
      throw error;
    }

    if (signal.aborted) {
      throw new ProviderError('Prom YML download timed out.', true);
    }

    throw new ProviderError(
      'Prom returned unreadable YML. Check the export link.',
      false,
    );
  } finally {
    if (!finished) {
      await reader.cancel().catch(() => undefined);
    }

    reader.releaseLock();
  }
}

function xmlDecoder(prefix: Buffer) {
  const encoding = prefix
    .subarray(0, 512)
    .toString('ascii')
    .match(/<\?xml\s[^>]*\bencoding\s*=\s*["']([^"']+)["']/iu)?.[1];

  return new TextDecoder(encoding ?? 'utf-8', { fatal: true });
}
