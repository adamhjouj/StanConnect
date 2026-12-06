import { ReduceMotion, withDelay, withTiming } from 'react-native-reanimated';
import { easeOut, pop, reduceMotion } from './motion';

export * from './motion';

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

/** `landIn` after `delay` ms, for a list whose first cards land one after another. */
export function landInAfter(delay: number) {
  return () => {
    'worklet';
    return {
      initialValues: { opacity: 0, transform: [{ scale: 0.94 }, { translateY: 14 }] },
      animations: {
        opacity: withDelay(delay, withTiming(1, settleFade)),
        transform: [{ scale: withDelay(delay, withTiming(1, landTiming)) }, { translateY: withDelay(delay, withTiming(0, landTiming)) }],
      },
    };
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
