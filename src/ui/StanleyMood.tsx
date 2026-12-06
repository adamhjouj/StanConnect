import { Image } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

const moods = {
  idle: require('../../assets/stanley/idle.gif'),
  waving: require('../../assets/stanley/waving.gif'),
  sleeping: require('../../assets/stanley/sleeping.gif'),
  scrolling: require('../../assets/stanley/scrolling-phone.gif'),
};
const still = require('../../assets/stanley-character.webp');
export type StanleyMoodName = keyof typeof moods;

/**
 * Stanley in a mood, from his own animations: idle while there's nothing to do, waving hello or well done,
 * sleeping when a page is empty, scrolling his phone while he looks something up. Reduce Motion shows him still.
 */
export function StanleyMood({ mood, size = 96 }: { mood: StanleyMoodName; size?: number }) {
  const reduce = useReducedMotion();
  return <Image source={reduce ? still : moods[mood]} accessible={false} resizeMode="contain"
    style={{ width: size, height: Math.round(size * 316 / 279) }} />;
}
