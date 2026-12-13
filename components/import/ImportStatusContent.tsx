import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { useLayout } from '@/hooks/useLayout';
import { openStoreListing } from '@/lib/remoteVersionUtils';

import { createImportContentMetrics, createImportContentStyles } from './importContentStyles';

type ImportStatusContentProps =
  | { status: 'loading' | 'saving' }
  | { status: 'error'; message: string; onDismiss: () => void }
  | { status: 'update-required'; onDismiss: () => void };

export function ImportStatusContent(props: ImportStatusContentProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createImportContentStyles(sizeClass);
  const metrics = createImportContentMetrics(sizeClass);

  if (props.status === 'update-required') {
    return (
      <View style={styles.content}>
        <MaterialCommunityIcons
          name="download-circle-outline"
          size={metrics.statusIconLarge}
          color={palette.accent}
        />
        <ThemedText style={[styles.title, { color: palette.text }]}>Update required</ThemedText>
        <ThemedText style={[styles.subtitle, { color: palette.textMuted }]}>
          This version of U-Stat is no longer supported. Update the app, then open the link again.
        </ThemedText>
        <View style={styles.buttonRow}>
          <Pressable
            style={[styles.button, { backgroundColor: palette.overlay10 }]}
            onPress={props.onDismiss}>
            <ThemedText style={[styles.buttonText, { color: palette.text }]}>Not now</ThemedText>
          </Pressable>
          <Pressable
            testID="import-update-required-button"
            style={[styles.button, { backgroundColor: palette.accent }]}
            onPress={openStoreListing}>
            <ThemedText style={[styles.buttonText, { color: palette.textOnAccent }]}>
              Update U-Stat
            </ThemedText>
          </Pressable>
        </View>
      </View>
    );
  }

  if (props.status !== 'error') {
    return (
      <View style={styles.content}>
        <ActivityIndicator size="large" color={palette.accent} />
        <ThemedText style={[styles.title, { color: palette.text }]}>
          {props.status === 'saving' ? 'Importing...' : 'Loading shared data...'}
        </ThemedText>
      </View>
    );
  }

  return (
    <View style={styles.content}>
      <MaterialCommunityIcons
        name="alert-circle-outline"
        size={metrics.statusIconLarge}
        color={palette.danger}
      />
      <ThemedText style={[styles.title, { color: palette.text }]}>Import Failed</ThemedText>
      <ThemedText style={[styles.subtitle, { color: palette.textMuted }]}>
        {props.message}
      </ThemedText>
      <Pressable
        style={[styles.button, { backgroundColor: palette.overlay10 }]}
        onPress={props.onDismiss}>
        <ThemedText style={[styles.buttonText, { color: palette.text }]}>OK</ThemedText>
      </Pressable>
    </View>
  );
}
