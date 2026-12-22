import jsonBigint from 'json-bigint';
import type { z } from 'zod';

const json = jsonBigint({
  storeAsString: true,
  protoAction: 'error',
  constructorAction: 'error',
});

export function parseJson(text: string): unknown {
  const value: unknown = json.parse(text);

  return value;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly retryAfterSeconds = 0,
  ) {
    super(message);
  }
}

export function endpoint(
  base: string,
  path: string,
  params = new URLSearchParams(),
) {
  const url = new URL(path, base.endsWith('/') ? base : `${base}/`);
  url.search = params.toString();

  return url;
}

export async function fetchJson<T>(
  provider: string,
  url: URL,
  init: RequestInit,
  schema: z.ZodType<T>,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new ProviderError(
      `${provider} ${url.pathname} did not respond.`,
      true,
    );
  }

  if (!response.ok) {
    const retryAfter = response.headers.get('Retry-After') ?? '';
    const seconds =
      Number(retryAfter) ||
      Math.max(0, (Date.parse(retryAfter) - Date.now()) / 1000) ||
      0;
    throw new ProviderError(
      `${provider} ${url.pathname} returned HTTP ${response.status}.`,
      response.status === 429 || response.status >= 500,
      seconds,
    );
  }

  let raw: unknown;
  try {
    raw = parseJson(await response.text());
  } catch {
    throw new ProviderError(
      `${provider} ${url.pathname} returned unreadable JSON.`,
      true,
    );
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const paths = [
      ...new Set(
        parsed.error.issues.map((issue) =>
          issue.path.filter((part) => typeof part !== 'number').join('.'),
        ),
      ),
    ];
    throw new ProviderError(
      `${provider} ${url.pathname} response could not be validated (${paths.slice(0, 5).join(', ') || 'response'}).`,
      false,
    );
  }

  return parsed.data;
}
