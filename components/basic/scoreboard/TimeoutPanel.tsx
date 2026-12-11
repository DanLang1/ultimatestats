import { Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, { AnimatedStyle } from 'react-native-reanimated';

import { PendingTimeoutHeader } from '@/components/basic/scoreboard/PendingTimeoutHeader';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

/**
 * Docked under the scoreboard for a timeout taken during a point: its countdown and End timeout.
 * A timeout taken between points shows on the between-points panel instead.
 */
interface TimeoutPanelProps {
  /** Pulses End timeout when a tap on a team half scores nothing. */
  primaryActionNudgeStyle: AnimatedStyle<ViewStyle>;
  onEndTimeout: () => void;
}

export function TimeoutPanel({ primaryActionNudgeStyle, onEndTimeout }: TimeoutPanelProps) {
  const { palette } = useTheme();
  const { isLandscape, sizeClass } = useLayout();
  const styles = createStyles(isLandscape, sizeClass);

  return (
    <View
      key={isLandscape ? 'landscape' : 'portrait'}
      testID="timeout-panel"
      style={[
        styles.panel,
        { backgroundColor: palette.statsCardBg, borderTopColor: palette.overlay10 },
      ]}>
      <View style={styles.header}>
        <PendingTimeoutHeader />
      </View>
      <Animated.View style={primaryActionNudgeStyle}>
        <Pressable
          testID="timeout-panel-end"
          onPress={onEndTimeout}
          accessibilityRole="button"
          accessibilityLabel="End timeout"
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: palette.accent },
            pressed && styles.pressed,
          ]}>
          <ThemedText
            style={[styles.buttonText, { color: palette.textOnAccent }]}
            numberOfLines={1}>
            End timeout
          </ThemedText>
        </Pressable>
      </Animated.View>
    </View>
  );
}

function createStyles(isLandscape: boolean, sizeClass: SizeClass) {
  return StyleSheet.create({
    // Portrait stacks the countdown over the button; landscape puts them in one row to stay short.
    panel: {
      flexDirection: isLandscape ? 'row' : 'column',
      alignItems: isLandscape ? 'center' : 'stretch',
      gap: scaleBySizeClass(14, sizeClass),
      borderTopWidth: StyleSheet.hairlineWidth,
      // The (main) layout already insets the screen for the safe area.
      paddingVertical: scaleBySizeClass(isLandscape ? 12 : 18, sizeClass),
      paddingHorizontal: scaleBySizeClass(16, sizeClass),
    },
    header: isLandscape ? { flexGrow: 1, flexShrink: 1, minWidth: 0 } : {},
    button: {
      minHeight: scaleBySizeClass(56, sizeClass),
      minWidth: scaleBySizeClass(isLandscape ? 156 : 180, sizeClass),
      borderRadius: scaleBySizeClass(16, sizeClass),
      borderCurve: 'continuous',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: scaleBySizeClass(16, sizeClass),
    },
    buttonText: {
      fontSize: scaleBySizeClass(18, sizeClass),
      fontFamily: Fonts.bold,
    },
    pressed: {
      opacity: 0.8,
    },
  });
}
