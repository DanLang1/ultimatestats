import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { useRemoteVersionCheck } from '@/hooks/useRemoteVersionCheck';
import { openStoreListing } from '@/lib/remoteVersionUtils';
import { reportError } from '@/lib/sentry';
import { Fonts } from '@/theme/theme';

interface DashboardUpdateBannerProps {
  hasLiveGame: boolean;
}

/**
 * The store-update banner above the dashboard hero. An optional update can be dismissed; a
 * required one cannot, and only shows here during a live game (between games it takes the hero).
 */
export default function DashboardUpdateBanner({ hasLiveGame }: DashboardUpdateBannerProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const iconSize = scaleBySizeClass(24, sizeClass);
  const { hasUpdate, isUpdateRequired, dismiss } = useRemoteVersionCheck();
  const showsRequiredUpdate = isUpdateRequired && hasLiveGame;
  const showsOptionalUpdate = hasUpdate && !isUpdateRequired;

  if (!showsRequiredUpdate && !showsOptionalUpdate) return null;

  const title = showsRequiredUpdate ? 'Update required' : 'New Version Available';
  // An update can change how a saved in-progress game is read, so suggest finishing it first.
  const subtitle = hasLiveGame ? 'Finish your current game, then tap to update' : 'Tap to update';

  const handleDismiss = async () => {
    try {
      await dismiss();
    } catch (error) {
      reportError('remote-update-dismiss', error);
    }
  };

  const handleOptionalUpdatePress = async () => {
    await Promise.all([handleDismiss(), openStoreListing()]);
  };

  return (
    <Pressable
      testID="dashboard-update-banner"
      accessibilityRole="button"
      onPress={showsRequiredUpdate ? openStoreListing : handleOptionalUpdatePress}
      style={({ pressed }) => [
        styles.banner,
        { backgroundColor: palette.accentTint, borderColor: palette.accentTintBorder },
        pressed && styles.pressed,
      ]}>
      <MaterialCommunityIcons
        name="download-circle-outline"
        size={iconSize}
        color={palette.accent}
      />
      <View style={styles.text}>
        <ThemedText style={[styles.title, { color: palette.accent }]}>{title}</ThemedText>
        <ThemedText style={[styles.subtitle, { color: palette.textMuted }]}>{subtitle}</ThemedText>
      </View>
      {showsOptionalUpdate && (
        <Pressable onPress={handleDismiss} hitSlop={8}>
          <MaterialCommunityIcons name="close" size={iconSize} color={palette.textMuted} />
        </Pressable>
      )}
    </Pressable>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: scaleBySizeClass(16, sizeClass),
      borderRadius: scaleBySizeClass(14, sizeClass),
      gap: scaleBySizeClass(14, sizeClass),
      width: '100%',
      borderWidth: 1,
    },
    text: {
      flex: 1,
      gap: scaleBySizeClass(2, sizeClass),
    },
    title: {
      fontSize: scaleBySizeClass(15, sizeClass),
      fontFamily: Fonts.semiBold,
    },
    subtitle: {
      fontSize: scaleBySizeClass(12, sizeClass),
    },
    pressed: {
      opacity: 0.8,
      transform: [{ scale: 0.98 }],
    },
  });
}
