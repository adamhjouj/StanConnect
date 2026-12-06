import type { SupabaseClient } from '@supabase/supabase-js';
import { gatewayFailure } from '../web/lib/contracts/gateway';
import type { PlacementStatus } from '../web/lib/contracts/placement';

/** Reads where the member stands, or with picks joins their Inspo Groups at once: the first pick is the home group. */
export async function creatorPlacement(admin: SupabaseClient, actor: string, inspirations?: string[]): Promise<PlacementStatus> {
  const { data, error } = await admin.rpc('sc_placement', { p_user: actor, ...(inspirations && { p_inspirations: inspirations }) });
  if (error || !data) throw gatewayFailure(error ?? { code: 'unavailable' });
  return data as PlacementStatus;
}
