import { setStringAsync } from 'expo-clipboard';
import { Alert, AppState } from 'react-native';

export const pageVisible = () => AppState.currentState !== 'background' && AppState.currentState !== 'inactive';

export function onPageVisibilityChange(listener: () => void) {
  const subscription = AppState.addEventListener('change', listener);
  return () => subscription.remove();
}

export function confirmAction(message: string) {
  return new Promise<boolean>(resolve => Alert.alert('Confirm', message, [
    { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
    { text: 'Continue', onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) }));
}

export async function copyInvitation(link: string) {
  try { return await setStringAsync(link); }
  catch { return false; }
}
