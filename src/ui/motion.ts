import { cubicBezier, Easing, ReduceMotion } from 'react-native-reanimated';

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

export const reduceMotion = ReduceMotion.System;

/** Every button sinks as Stan's store buttons do (`active:scale-97`, 180ms on their press curve). */
export const buttonFeedback = {
  scale: {
    value: 0.97,
    ignoreScaleCoefficient: true,
    timingConfig: { duration: 180, easing: pressEase, reduceMotion },
  },
};
