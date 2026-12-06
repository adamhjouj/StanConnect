import { useAnimatedKeyboard } from 'react-native-reanimated';

export function useKeyboardHeight() {
  return useAnimatedKeyboard().height;
}
