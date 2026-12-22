import type { NavkoloApiVersion } from './navkolo/client';
import { navkoloV1 } from './navkolo/v1';
import { navkoloV2 } from './navkolo/v2';

const defaultUrls: Record<NavkoloApiVersion, string> = {
  v1: 'https://crm.navkolo.one/bapi/',
  v2: 'https://crm.navkolo.one/bapi-v2/',
};

export function navkolo(
  key: string,
  version?: NavkoloApiVersion,
  base?: string,
) {
  const apiVersion = version ?? (/^hp_[a-z0-9]+_/i.test(key) ? 'v2' : 'v1');
  const url = base ?? defaultUrls[apiVersion];

  return apiVersion === 'v2' ? navkoloV2(url, key) : navkoloV1(url, key);
}
