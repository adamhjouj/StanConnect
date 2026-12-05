export const pageVisible = () => !document.hidden;

export function onPageVisibilityChange(listener: () => void) {
  document.addEventListener('visibilitychange', listener);
  return () => document.removeEventListener('visibilitychange', listener);
}

export async function confirmAction(message: string) {
  return window.confirm(message);
}

export async function copyInvitation(link: string) {
  try {
    await navigator.clipboard.writeText(link);
    return true;
  } catch {
    const field = document.querySelector<HTMLInputElement>('.link-box input');
    field?.focus();
    field?.select();
    return false;
  }
}
