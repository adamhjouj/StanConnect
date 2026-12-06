import type { SupabaseClient } from '@supabase/supabase-js';
import { gatewayFailure } from '../web/lib/contracts/gateway';

/** What a reset left: the contact Stanley will research again, and how many others come back from his memory. */
export type DemoReset = { userId: string; live: string | null; remembered: number };

/**
 * Takes a member back to the start of onboarding, so a run-through can be repeated: `sc_demo_reset` clears what they
 * did and keeps what Stanley and Studio made. `live` picks the contact he researches again (see the migration).
 */
export async function resetDemo(admin: SupabaseClient, user: string, live?: string): Promise<DemoReset> {
  const { data, error } = await admin.rpc('sc_demo_reset', { p_user: user, ...(live !== undefined && { p_live: live }) });
  if (error || !data) throw gatewayFailure(error ?? { code: 'unavailable' });
  // Onboarding progress lives on the account. Instagram stays connected, so the wizard reopens on contacts.
  const found = await admin.auth.admin.getUserById(user);
  if (found.error || !found.data.user) throw gatewayFailure({ code: 'unavailable' });
  const saved = await admin.auth.admin.updateUserById(user, {
    user_metadata: { ...found.data.user.user_metadata, onboarding: { step: 'contacts', inspirations: [] } },
  });
  if (saved.error) throw gatewayFailure({ code: 'unavailable' });
  return data as DemoReset;
}
