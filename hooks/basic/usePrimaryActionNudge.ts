import {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

/**
 * Points at the between-points panel's primary button when a tap on a team half scores nothing:
 * the button pulses. The pulse is the only feedback for the tap, so it ignores Reduce Motion.
 */
export function usePrimaryActionNudge() {
  const scale = useSharedValue(1);

  const nudgePrimaryAction = () => {
    scale.set(
      withSequence(
        ReduceMotion.Never,
        withTiming(1.06, { duration: 110, reduceMotion: ReduceMotion.Never }),
        withTiming(1, { duration: 220, reduceMotion: ReduceMotion.Never }),
      ),
    );
  };

  const primaryActionNudgeStyle = useAnimatedStyle(() => {
    'worklet';
    return { transform: [{ scale: scale.get() }] };
  });

  return { nudgePrimaryAction, primaryActionNudgeStyle };
}
