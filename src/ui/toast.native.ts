import { useEffect } from 'react';
import { toast } from 'sonner-native';

export function showError(message: string) {
  // The message doubles as the ID, so a repeated error updates the visible toast instead of stacking.
  toast.error(message, { id: message });
}

/** Shows each new error as a toast. Native screens render no inline error, so this returns null. */
export function useErrorToast(message: string | null | undefined): string | null {
  useEffect(() => { if (message) showError(message); }, [message]);
  return null;
}
