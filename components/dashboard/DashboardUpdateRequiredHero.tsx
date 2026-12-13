import { StyleSheet, View } from 'react-native';

import DashboardPrimaryButton from '@/components/dashboard/DashboardPrimaryButton';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

interface DashboardUpdateRequiredHeroProps {
  onUpdate: () => void;
}

/** Replaces Start game once the installed build is older than the published minimum version. */
export default function DashboardUpdateRequiredHero({
  onUpdate,
}: DashboardUpdateRequiredHeroProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <View style={[styles.card, { backgroundColor: palette.overlay05 }]}>
      <View style={styles.message}>
        <ThemedText style={styles.title}>Update required</ThemedText>
        <ThemedText style={[styles.body, { color: palette.textMuted }]}>
          This version of U-Stat is no longer supported. Your saved games and rosters stay on this
          device.
        </ThemedText>
      </View>
      <DashboardPrimaryButton
        testID="dashboard-update-required-button"
        label="Update U-Stat"
        onPress={onUpdate}
      />
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    card: {
      borderRadius: 18,
      padding: scaleBySizeClass(20, sizeClass),
      gap: scaleBySizeClass(16, sizeClass),
    },
    message: {
      gap: scaleBySizeClass(4, sizeClass),
    },
    title: {
      fontSize: scaleBySizeClass(22, sizeClass),
      fontFamily: Fonts.bold,
      lineHeight: scaleBySizeClass(28, sizeClass),
    },
    body: {
      fontSize: scaleBySizeClass(15, sizeClass),
      lineHeight: scaleBySizeClass(21, sizeClass),
    },
  });
}
