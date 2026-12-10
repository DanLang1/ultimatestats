import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { useTimeoutTimer } from '@/hooks/basic/useTimeoutTimer';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

interface PendingTimeoutHeaderProps {
  teamName: string;
}

/** The panel header during a timeout taken between points: whose it is, and its countdown. */
export function PendingTimeoutHeader({ teamName }: PendingTimeoutHeaderProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { formattedTime, timeLeft, isRunning, isOvertime, toggleTimer } = useTimeoutTimer();

  let countdownColor: string = palette.textInverse;
  if (isOvertime) {
    countdownColor = palette.danger;
  } else if (timeLeft <= 15) {
    countdownColor = palette.warning;
  }

  return (
    <View testID="between-points-timeout" style={styles.row}>
      <ThemedText style={[styles.title, { color: palette.textInverse }]} numberOfLines={1}>
        Timeout · {teamName}
      </ThemedText>
      <Pressable
        onPress={toggleTimer}
        accessibilityRole="button"
        accessibilityLabel={isRunning ? 'Pause timeout' : 'Start timeout'}
        hitSlop={8}
        style={({ pressed }) => [
          styles.timerPill,
          { backgroundColor: palette.overlay08 },
          pressed && styles.pressed,
        ]}>
        <ThemedText
          testID="between-points-timeout-countdown"
          style={[styles.countdown, { color: countdownColor }]}>
          {formattedTime}
        </ThemedText>
        <MaterialCommunityIcons
          name={isRunning ? 'pause' : 'play'}
          size={scaleBySizeClass(20, sizeClass)}
          color={palette.textInverse}
        />
      </Pressable>
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleBySizeClass(10, sizeClass),
    },
    title: {
      flex: 1,
      minWidth: 0,
      fontSize: scaleBySizeClass(20, sizeClass),
      fontFamily: Fonts.bold,
    },
    timerPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleBySizeClass(6, sizeClass),
      paddingHorizontal: scaleBySizeClass(12, sizeClass),
      paddingVertical: scaleBySizeClass(6, sizeClass),
      borderRadius: scaleBySizeClass(14, sizeClass),
      borderCurve: 'continuous',
    },
    countdown: {
      fontSize: scaleBySizeClass(18, sizeClass),
      fontFamily: Fonts.bold,
      fontVariant: ['tabular-nums'],
    },
    pressed: {
      opacity: 0.7,
    },
  });
}
