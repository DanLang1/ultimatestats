import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

interface BreakCountdownHeaderProps {
  /** Prefixes the testIDs: `<testID>`, `<testID>-timer` and `<testID>-countdown`. */
  testID: string;
  title: string;
  /** A second line under the title, e.g. the team that called the timeout. */
  subtitle?: string;
  /** Names the break in the controls' accessibility labels, e.g. "timeout". */
  breakName: string;
  /** How far minus and plus move the countdown, e.g. "10 seconds". */
  adjustStepLabel: string;
  formattedTime: string;
  countdownColor: string;
  isRunning: boolean;
  canDecrement: boolean;
  canIncrement: boolean;
  onToggle: () => void;
  onDecrement: () => void;
  onIncrement: () => void;
}

/** A break's title beside its countdown: tap the time to start or pause, minus and plus adjust it. */
export function BreakCountdownHeader({
  testID,
  title,
  subtitle,
  breakName,
  adjustStepLabel,
  formattedTime,
  countdownColor,
  isRunning,
  canDecrement,
  canIncrement,
  onToggle,
  onDecrement,
  onIncrement,
}: BreakCountdownHeaderProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const adjustIconSize = scaleBySizeClass(18, sizeClass);

  return (
    <View testID={testID} style={styles.row}>
      <View style={styles.titles}>
        <ThemedText style={[styles.title, { color: palette.textInverse }]} numberOfLines={1}>
          {title}
        </ThemedText>
        {subtitle !== undefined && (
          <ThemedText style={[styles.subtitle, { color: palette.textMuted }]} numberOfLines={1}>
            {subtitle}
          </ThemedText>
        )}
      </View>
      <Pressable
        onPress={onDecrement}
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${breakName} by ${adjustStepLabel}`}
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
        testID={`${testID}-timer`}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={isRunning ? `Pause ${breakName}` : `Start ${breakName}`}
        hitSlop={8}
        style={({ pressed }) => [
          styles.timerPill,
          { backgroundColor: palette.overlay08 },
          pressed && styles.pressed,
        ]}>
        <ThemedText
          testID={`${testID}-countdown`}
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
        onPress={onIncrement}
        accessibilityRole="button"
        accessibilityLabel={`Increase ${breakName} by ${adjustStepLabel}`}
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
    titles: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      fontSize: scaleBySizeClass(20, sizeClass),
      fontFamily: Fonts.bold,
    },
    subtitle: {
      fontSize: scaleBySizeClass(14, sizeClass),
      fontFamily: Fonts.regular,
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
