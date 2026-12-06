import { cubicBezier, Easing, ReduceMotion, withTiming } from 'react-native-reanimated';

/** Anything entering, leaving or answering a touch: it starts at full speed, so the app never feels like it is catching up. */
export const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
/** The same curve for a style that changes by transition. */
export const cssEaseOut = cubicBezier(0.23, 1, 0.32, 1);
/** Something already on screen that moves or changes size. */
export const easeInOut = Easing.bezier(0.77, 0, 0.175, 1);
/** Stan's overshoot (home `--sx-pop`): a card or badge that lands with a little bounce. */
export const pop = Easing.bezier(0.34, 1.56, 0.64, 1);
export const cssPop = cubicBezier(0.34, 1.56, 0.64, 1);
/** Stan's press curve (creator stores' buttons: scale .98 over 180ms). */
export const pressEase = Easing.bezier(0.2, 0.8, 0.2, 1);

const reduceMotion = ReduceMotion.System;

/** Every button sinks as Stan's store buttons do (`active:scale-97`, 180ms on their press curve). */
export const buttonFeedback = {
  scale: {
    value: 0.97,
    ignoreScaleCoefficient: true,
    timingConfig: { duration: 180, easing: pressEase, reduceMotion },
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

const landTiming = { duration: 500, easing: pop, reduceMotion };

/**
 * How a card lands on the page, as Stan's plan nudge does (.96 to 1 on their overshoot): it rises a little and settles
 * with a small bounce. Reduce Motion keeps the fade.
 */
export function landIn() {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.94 }, { translateY: 14 }] },
    animations: { opacity: withTiming(1, settleFade), transform: [{ scale: withTiming(1, landTiming) }, { translateY: withTiming(0, landTiming) }] },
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
