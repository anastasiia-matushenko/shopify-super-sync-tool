import { ProviderError } from '../../integrations/http';
import { navkolo } from '../../integrations/navkolo';
import { connectionSettings } from '../connections';

export async function navkoloCatalogClient() {
  const settings = await connectionSettings();
  if (!settings.NAVKOLO_API_KEY) {
    throw new ProviderError('Add a Navkolo API key in Connections.', false);
  }

  return navkolo(
    settings.NAVKOLO_API_KEY,
    settings.NAVKOLO_API_VERSION,
    settings.NAVKOLO_API_BASE_URL,
  );
}
