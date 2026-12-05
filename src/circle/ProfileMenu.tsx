import type { Me } from '../../web/lib/contracts/member';

// ponytail: the More menu (Montage debug and Log out) is iOS-only; web and Android keep Sign out at the bottom of Profile.
export function ProfileMenu(_: { me: Me }) {
  return null;
}
