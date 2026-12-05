import type { PickedWebContact } from './people';

export const canPickContacts = false;
export async function pickContact(): Promise<PickedWebContact | null> { return null; }
