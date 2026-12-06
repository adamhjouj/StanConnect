import { facebookReturn, inviteTokenFromUrl } from '../auth';
import { instagramCallback } from '../auth/instagramFlow';

export function redirectSystemPath({ path }: { path: string | null }) {
  // The app's auth flow handles these links, including the pending invite and callback ticket.
  // So does demo mode, for the links that hand the phone to the other persona.
  if (path && (path.startsWith(facebookReturn) || instagramCallback(path) || inviteTokenFromUrl(path) ||
    /(^|\/)demo\/(leon|parth|reset)\/?$/.test(path))) return null;
  return path;
}
