import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

/** Names a between-points panel row, so the last point and the next one do not read as one. */
export function BetweenPointsRowLabel({ label }: { label: 'Last' | 'Next' }) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return <ThemedText style={[styles.label, { color: palette.textMuted }]}>{label}</ThemedText>;
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    // Both labels share a width so the rows' content lines up.
    label: {
      width: scaleBySizeClass(40, sizeClass),
      fontSize: scaleBySizeClass(11, sizeClass),
      fontFamily: Fonts.semiBold,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
    },
  });
}
