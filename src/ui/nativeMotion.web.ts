import { FadeIn, FadeInUp, ZoomIn } from 'react-native-reanimated';
import { easeOut, pop } from './motion';

export * from './motion';
export const settleIn = ZoomIn.duration(220).easing(easeOut);
export const landIn = FadeInUp.duration(500).easing(pop);
export const landInAfter = (delay: number) => FadeInUp.duration(500).easing(pop).delay(delay);
export const riseIn = FadeIn.duration(260).easing(easeOut);
