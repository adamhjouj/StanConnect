/** Implement this function with the Stanley SDK or HTTP client when its contract is available. */
export type StanleyProvider = (input: { instagramHandle: string; prompt: string }) => Promise<string>;

type StanleyResult =
  | { status: 'unconfigured' | 'unavailable' }
  | { status: 'ready'; response: string };

export async function submitInstagramHandle(
  handle: string,
  provider?: StanleyProvider,
): Promise<StanleyResult> {
  if (!provider) return { status: 'unconfigured' };
  try {
    const response = await provider({
      instagramHandle: handle,
      prompt: `Prepare a creator onboarding response for the verified Instagram account @${handle}.`,
    });
    return response.trim() ? { status: 'ready', response } : { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}
