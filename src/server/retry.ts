import { ProviderError } from '../integrations/http';

export function retryDelay(attempts: number, error: unknown) {
  const suggested =
    error instanceof ProviderError ? error.retryAfterSeconds : 0;

  return Math.max(Math.min(600, 5 * 2 ** (attempts - 1)), suggested) * 1000;
}
