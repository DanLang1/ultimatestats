import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { useHalftimeTimer } from '@/hooks/basic/useHalftimeTimer';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

/** The panel header during the halftime break: its countdown, adjusted in whole minutes. */
export function HalftimeHeader() {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const {
    formattedTime,
    isRunning,
    isComplete,
    isOvertime,
    toggleTimer,
    adjustTimer,
    canDecrement,
    canIncrement,
  } = useHalftimeTimer();
  const adjustIconSize = scaleBySizeClass(18, sizeClass);

  let countdownColor: string = palette.textInverse;
  if (isOvertime) {
    countdownColor = palette.danger;
  } else if (isComplete) {
    countdownColor = palette.success;
  }

  return (
    <View testID="between-points-halftime" style={styles.row}>
      <ThemedText style={[styles.title, { color: palette.textInverse }]} numberOfLines={1}>
        Halftime
      </ThemedText>
      <Pressable
        onPress={() => adjustTimer(-1)}
        accessibilityRole="button"
        accessibilityLabel="Decrease halftime by one minute"
        disabled={!canDecrement}
        hitSlop={8}
        style={({ pressed }) => [
          styles.adjustButton,
          { backgroundColor: palette.overlay08 },
          pressed && styles.pressed,
        ]}>
        <MaterialCommunityIcons
          name="minus"
          size={adjustIconSize}
          color={canDecrement ? palette.textInverse : palette.textMuted}
        />
      </Pressable>
      <Pressable
        testID="between-points-halftime-timer"
        onPress={toggleTimer}
        accessibilityRole="button"
        accessibilityLabel={isRunning ? 'Pause halftime' : 'Start halftime'}
        hitSlop={8}
        style={({ pressed }) => [
          styles.timerPill,
          { backgroundColor: palette.overlay08 },
          pressed && styles.pressed,
        ]}>
        <ThemedText
          testID="between-points-halftime-countdown"
          style={[styles.countdown, { color: countdownColor }]}>
          {formattedTime}
        </ThemedText>
        <MaterialCommunityIcons
          name={isRunning ? 'pause' : 'play'}
          size={scaleBySizeClass(20, sizeClass)}
          color={palette.textInverse}
        />
      </Pressable>
      <Pressable
        onPress={() => adjustTimer(1)}
        accessibilityRole="button"
        accessibilityLabel="Increase halftime by one minute"
        disabled={!canIncrement}
        hitSlop={8}
        style={({ pressed }) => [
          styles.adjustButton,
          { backgroundColor: palette.overlay08 },
          pressed && styles.pressed,
        ]}>
        <MaterialCommunityIcons
          name="plus"
          size={adjustIconSize}
          color={canIncrement ? palette.textInverse : palette.textMuted}
        />
      </Pressable>
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  const adjustButtonSize = scaleBySizeClass(32, sizeClass);

  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleBySizeClass(8, sizeClass),
    },
    title: {
      flex: 1,
      minWidth: 0,
      fontSize: scaleBySizeClass(20, sizeClass),
      fontFamily: Fonts.bold,
    },
    adjustButton: {
      width: adjustButtonSize,
      height: adjustButtonSize,
      borderRadius: adjustButtonSize / 2,
      alignItems: 'center',
      justifyContent: 'center',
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
