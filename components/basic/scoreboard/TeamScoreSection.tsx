import { Pressable, StyleSheet, View } from 'react-native';

import { TimeoutDots, TimeoutIndicator } from '@/components/basic/scoreboard/TimeoutDots';
import ScoreDisplay from '@/components/ScoreDisplay';
import TeamText from '@/components/TeamText';
import { ThemedView } from '@/components/ThemedView';
import { useHaptics } from '@/hooks/useHaptics';
import { getSizeClassValue, SizeClass, useLayout } from '@/hooks/useLayout';

interface TeamScoreSectionProps {
  teamName: string;
  score: number;
  scoreTestID: string;
  onIncrement: () => void;
  /** No point is in play, so a tap on the half scores nothing. */
  isScoringDisabled?: boolean;
  textColor: string;
  backgroundColor: string;
  isCompactVertical?: boolean;
  contentInsetTop?: number;
  contentInsetBottom?: number;

  timeouts?: TimeoutIndicator[];
  onTimeoutUse?: (index: number) => void;

  // Possession tracking (optional - only when stat tracking is enabled)
  hasPossession?: boolean;
}

const EMPTY_TIMEOUTS: TimeoutIndicator[] = [];

export default function TeamScoreSection({
  teamName,
  score,
  scoreTestID,
  onIncrement,
  isScoringDisabled = false,
  textColor,
  backgroundColor,
  isCompactVertical = false,
  contentInsetTop = 0,
  contentInsetBottom = 0,
  timeouts = EMPTY_TIMEOUTS,
  onTimeoutUse,
  hasPossession,
}: TeamScoreSectionProps) {
  const { triggerScoreHaptic } = useHaptics();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass, isCompactVertical);
  const timeoutSize = getTimeoutSize(sizeClass, isCompactVertical);
  const timeoutGap = isCompactVertical ? 12 : 15;

  // If possession tracking is enabled (hasPossession is defined):
  //   - If this team HAS possession: tap = score (they scored)
  //   - If this team does NOT have possession: tap does nothing (turnovers come from the action bar)
  // If possession tracking is disabled (hasPossession is undefined): tap = score (original behavior)
  const handleTap = () => {
    if (hasPossession === undefined) {
      triggerScoreHaptic();
      onIncrement();
    } else if (hasPossession) {
      triggerScoreHaptic();
      onIncrement();
    }
  };

  return (
    <ThemedView style={[styles.container, { backgroundColor }]}>
      <Pressable
        accessibilityLabel={`Score for ${teamName}`}
        accessibilityRole="button"
        disabled={isScoringDisabled}
        onPress={handleTap}
        style={styles.scoreTapArea}
      />

      <View
        pointerEvents="box-none"
        style={[
          styles.overlayContent,
          {
            paddingTop: contentInsetTop,
            paddingBottom: contentInsetBottom,
          },
        ]}>
        <TimeoutDots
          timeouts={timeouts}
          teamName={teamName}
          color={textColor}
          size={timeoutSize}
          gap={timeoutGap}
          onTimeoutUse={onTimeoutUse}
        />

        <View pointerEvents="none">
          <TeamText
            color={textColor}
            teamName={teamName}
            hasPossession={hasPossession}
            isCompactVertical={isCompactVertical}
          />
        </View>
        <View pointerEvents="none" testID={scoreTestID} accessible>
          <ScoreDisplay
            bgColor={backgroundColor}
            textColor={textColor}
            score={score}
            isCompactVertical={isCompactVertical}
          />
        </View>
      </View>
    </ThemedView>
  );
}

function getTimeoutSize(sizeClass: SizeClass, isCompactVertical: boolean) {
  const timeoutSize = getSizeClassValue({ small: 20, medium: 22, large: 24 }, sizeClass);
  return isCompactVertical ? Math.max(16, Math.round(timeoutSize * 0.8)) : timeoutSize;
}

function createStyles(sizeClass: SizeClass, isCompactVertical: boolean) {
  // Tablets get a deliberately larger jump than the size-class scale gives.
  const gap = getSizeClassValue({ small: 6, medium: 10, large: 12 }, sizeClass);
  const effectiveGap = isCompactVertical ? Math.max(4, Math.round(gap * 0.75)) : gap;

  return StyleSheet.create({
    container: {
      flex: 1,
      position: 'relative',
    },
    scoreTapArea: {
      ...StyleSheet.absoluteFill,
    },
    overlayContent: {
      ...StyleSheet.absoluteFill,
      justifyContent: 'center',
      alignItems: 'center',
      gap: effectiveGap,
    },
  });
}
