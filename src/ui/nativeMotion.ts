import { Easing, ReduceMotion } from 'react-native-reanimated';

const easeOut = Easing.bezier(0.23, 1, 0.32, 1);

export const buttonFeedback = {
  scale: {
    value: 0.97,
    ignoreScaleCoefficient: true,
    timingConfig: { duration: 140, easing: easeOut, reduceMotion: ReduceMotion.System },
  },
};

export const cameraTiming = { duration: 200, easing: easeOut, reduceMotion: ReduceMotion.System };
