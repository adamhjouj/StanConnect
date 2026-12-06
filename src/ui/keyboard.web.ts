import { useSharedValue } from 'react-native-reanimated';

export function useKeyboardHeight() {
  return useSharedValue(0);
}
