import { cubicBezier, Easing, ReduceMotion, withTiming } from 'react-native-reanimated';

/** Anything entering, leaving or answering a touch: it starts at full speed, so the app never feels like it is catching up. */
export const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
/** The same curve for a style that changes by transition. */
export const cssEaseOut = cubicBezier(0.23, 1, 0.32, 1);
/** Something already on screen that moves or changes size. */
export const easeInOut = Easing.bezier(0.77, 0, 0.175, 1);

const reduceMotion = ReduceMotion.System;

/** Every custom button sinks the same 3% as the HeroUI ones, through `PressableFeedback` or a HeroUI `Button`. */
export const buttonFeedback = {
  scale: {
    value: 0.97,
    ignoreScaleCoefficient: true,
    timingConfig: { duration: 140, easing: easeOut, reduceMotion },
  },
};

const settleTiming = { duration: 220, easing: easeOut, reduceMotion };
// Reduce Motion drops the growth and keeps the fade.
const settleFade = { ...settleTiming, reduceMotion: ReduceMotion.Never };

/** How a result arrives in place: it fades up from 95%, never from nothing. */
export function settleIn() {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.95 }] },
    animations: { opacity: withTiming(1, settleFade), transform: [{ scale: withTiming(1, settleTiming) }] },
  };
}

/** How a step or a new message arrives: it fades up a few points. Reduce Motion keeps the fade and drops the rise. */
export function riseIn() {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 8 }] },
    animations: { opacity: withTiming(1, settleFade), transform: [{ translateY: withTiming(0, settleTiming) }] },
  };
}
