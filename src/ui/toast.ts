/** The web app shows errors inline, so this returns the message for the caller to render. */
export function useErrorToast(message: string | null | undefined): string | null {
  return message || null;
}
