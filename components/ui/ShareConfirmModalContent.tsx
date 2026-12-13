import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { useRemoteVersionCheck } from '@/hooks/useRemoteVersionCheck';
import { openStoreListing } from '@/lib/remoteVersionUtils';
import { reportError } from '@/lib/sentry';
import {
  getShareUploadErrorMessage,
  getShareUploadErrorReport,
  type ShareAction,
} from '@/lib/sharing/shareActionUtils';
import { Fonts } from '@/theme/theme';

import { AlertModal } from './AlertModal';

export interface ShareConfirmModalContentProps {
  onConfirm: ShareAction;
  /** Offers an "Include notes" switch, off by default, when the shared games have notes. */
  canIncludeNotes?: boolean;
  /** Shown for server and unknown failures; size, network, and data errors get specific copy. */
  errorMessage: string;
  onCancel: () => void;
  onCloseReady?: () => void;
}

export function ShareConfirmModalContent({
  onConfirm,
  canIncludeNotes = false,
  errorMessage,
  onCancel,
  onCloseReady,
}: ShareConfirmModalContentProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const [isLoading, setIsLoading] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [didCopy, setDidCopy] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [includeNotes, setIncludeNotes] = useState(false);
  const { isUpdateRequired } = useRemoteVersionCheck();
  const sharedFields = includeNotes
    ? ' names, lines, stats, and notes.'
    : ' names, lines, and stats.';

  const handleProceed = async () => {
    setIsLoading(true);
    setInlineError(null);
    try {
      const url = await onConfirm({ includeNotes });
      setShareUrl(url);
      setDidCopy(false);
    } catch (error) {
      const report = getShareUploadErrorReport(error);
      if (report.shouldReport) reportError('share-link-create', error, report.extra);
      setInlineError(getShareUploadErrorMessage(error, errorMessage));
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancel = () => {
    if (isLoading) return;
    if (shareUrl) {
      onCloseReady?.();
      return;
    }
    onCancel();
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    await Clipboard.setStringAsync(shareUrl);
    setDidCopy(true);
  };

  const title = shareUrl ? 'Share Link Ready' : 'Share Data?';
  let primaryButtonLabel = 'Proceed';
  if (shareUrl) {
    primaryButtonLabel = didCopy ? 'Copied' : 'Copy';
  }

  if (isUpdateRequired) {
    return (
      <AlertModal visible title="Update required" onClose={onCancel}>
        <ThemedText style={[styles.body, { color: palette.textMuted }]}>
          This version of U-Stat is no longer supported. Update to share games and teams.
        </ThemedText>
        <View style={styles.buttonContainer}>
          <Pressable
            style={({ pressed }) => [
              styles.button,
              styles.cancelButton,
              { backgroundColor: palette.overlay10, borderColor: palette.overlay20 },
              pressed && styles.buttonPressed,
            ]}
            onPress={onCancel}>
            <ThemedText style={[styles.buttonText, { color: palette.text }]}>Cancel</ThemedText>
          </Pressable>
          <Pressable
            testID="share-update-required-button"
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: palette.accent },
              pressed && styles.buttonPressed,
            ]}
            onPress={openStoreListing}>
            <ThemedText style={[styles.buttonText, { color: palette.textOnAccent }]}>
              Update U-Stat
            </ThemedText>
          </Pressable>
        </View>
      </AlertModal>
    );
  }

  return (
    <AlertModal visible title={title} onClose={handleCancel}>
      {shareUrl ? (
        <View style={styles.readyContent}>
          <View
            style={[
              styles.linkBox,
              { backgroundColor: palette.overlay05, borderColor: palette.overlay10 },
            ]}>
            <ThemedText style={[styles.linkText, { color: palette.text }]} numberOfLines={2}>
              {shareUrl}
            </ThemedText>
          </View>
          <ThemedText style={[styles.body, styles.readyBody, { color: palette.textMuted }]}>
            Anyone with this link can view the shared data. The link expires after 30 days.
          </ThemedText>
        </View>
      ) : (
        <>
          <ThemedText style={[styles.body, { color: palette.textMuted }]}>
            By proceeding, anyone with the generated link can view your game/team data including
            {sharedFields} The link expires after 30 days.
          </ThemedText>
          {canIncludeNotes && (
            <View
              style={[
                styles.notesOption,
                { backgroundColor: palette.overlay05, borderColor: palette.overlay10 },
              ]}>
              <ThemedText style={[styles.notesOptionLabel, { color: palette.text }]}>
                Include notes
              </ThemedText>
              <Switch
                value={includeNotes}
                onValueChange={setIncludeNotes}
                trackColor={{ false: palette.overlay20, true: palette.accent }}
                thumbColor={includeNotes ? palette.textOnAccent : palette.textMuted}
                accessibilityLabel="Include notes"
                testID="share-include-notes-switch"
              />
            </View>
          )}
          {inlineError && (
            <ThemedText style={[styles.errorText, { color: palette.danger }]}>
              {inlineError}
            </ThemedText>
          )}
        </>
      )}

      <View style={styles.buttonContainer}>
        {shareUrl ? (
          <Pressable
            style={({ pressed }) => [
              styles.button,
              styles.cancelButton,
              { backgroundColor: palette.overlay10, borderColor: palette.overlay20 },
              pressed && styles.buttonPressed,
            ]}
            onPress={handleCancel}>
            <ThemedText style={[styles.buttonText, { color: palette.text }]}>Close</ThemedText>
          </Pressable>
        ) : (
          <Pressable
            style={({ pressed }) => [
              styles.button,
              styles.cancelButton,
              { backgroundColor: palette.overlay10, borderColor: palette.overlay20 },
              pressed && !isLoading && styles.buttonPressed,
              isLoading && { opacity: 0.5 },
            ]}
            testID="share-confirm-cancel"
            onPress={handleCancel}
            disabled={isLoading}>
            <ThemedText style={[styles.buttonText, { color: palette.text }]}>Cancel</ThemedText>
          </Pressable>
        )}
        <Pressable
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: palette.accent },
            pressed && !isLoading && styles.buttonPressed,
            isLoading && { opacity: 0.8 },
          ]}
          onPress={shareUrl ? handleCopy : handleProceed}
          disabled={isLoading}>
          {isLoading ? (
            <ActivityIndicator size="small" color={palette.textOnAccent} />
          ) : (
            <ThemedText style={[styles.buttonText, { color: palette.textOnAccent }]}>
              {primaryButtonLabel}
            </ThemedText>
          )}
        </Pressable>
      </View>
    </AlertModal>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    body: {
      fontSize: scaleBySizeClass(14, sizeClass),
      lineHeight: scaleBySizeClass(20, sizeClass),
      textAlign: 'center',
      marginBottom: 20,
    },
    notesOption: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      borderWidth: 1,
      borderRadius: 10,
      paddingVertical: 10,
      paddingHorizontal: 14,
      marginBottom: 20,
    },
    notesOptionLabel: {
      flex: 1,
      fontSize: scaleBySizeClass(15, sizeClass),
      fontFamily: Fonts.semiBold,
    },
    buttonContainer: {
      flexDirection: 'row',
      gap: 12,
    },
    errorText: {
      fontSize: scaleBySizeClass(13, sizeClass),
      lineHeight: scaleBySizeClass(18, sizeClass),
      textAlign: 'center',
      marginBottom: 16,
      fontFamily: Fonts.semiBold,
    },
    readyContent: {
      gap: 14,
    },
    readyBody: {
      marginBottom: 4,
    },
    linkBox: {
      borderWidth: 1,
      borderRadius: 8,
      padding: 12,
    },
    linkText: {
      fontSize: scaleBySizeClass(13, sizeClass),
      lineHeight: scaleBySizeClass(18, sizeClass),
    },
    button: {
      flex: 1,
      paddingVertical: 12,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 44,
    },
    cancelButton: {
      borderWidth: 1,
    },
    buttonText: {
      fontSize: scaleBySizeClass(15, sizeClass),
      fontFamily: Fonts.semiBold,
    },
    buttonPressed: {
      opacity: 0.8,
      transform: [{ scale: 0.98 }],
    },
  });
}
