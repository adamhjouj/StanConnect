import { inviteTokenFromUrl } from '../auth';
import { instagramCallback } from '../auth/instagramFlow';

export function redirectSystemPath({ path }: { path: string | null }) {
  // The app's auth flow handles these links, including the pending invite and callback ticket.
  if (path && (instagramCallback(path) || inviteTokenFromUrl(path))) return null;
  return path;
}
