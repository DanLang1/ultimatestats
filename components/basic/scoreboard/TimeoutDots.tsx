import { Pressable, StyleSheet, View } from 'react-native';

/** One timeout slot on the scoreboard: a regular timeout or the once-per-game floater. */
export interface TimeoutIndicator {
  active: boolean;
  isFloater: boolean;
  /** The floater is unusable while regular timeouts remain. */
  disabled?: boolean;
}

interface TimeoutDotsProps {
  timeouts: TimeoutIndicator[];
  teamName: string;
  color: string;
  size: number;
  gap: number;
  onTimeoutUse?: (index: number) => void;
}

const TIMEOUT_HIT_SLOP = {
  top: 16,
  bottom: 16,
  left: 12,
  right: 12,
} as const;

// The floater diamond was 14pt beside 20pt dots on phones.
const FLOATER_SIZE_RATIO = 0.7;

export function TimeoutDots({
  timeouts,
  teamName,
  color,
  size,
  gap,
  onTimeoutUse,
}: TimeoutDotsProps) {
  const styles = createStyles(size, gap);

  return (
    <View style={styles.container}>
      {timeouts.map((timeout, index) => (
        <Pressable
          key={index}
          accessibilityLabel={`Use timeout ${index + 1} for ${teamName}`}
          accessibilityRole="button"
          hitSlop={TIMEOUT_HIT_SLOP}
          disabled={!onTimeoutUse || !timeout.active || timeout.disabled === true}
          onPress={() => onTimeoutUse?.(index)}
          style={[
            styles.dot,
            timeout.isFloater && styles.floater,
            {
              backgroundColor: timeout.active ? color : 'transparent',
              borderColor: color,
            },
          ]}
        />
      ))}
    </View>
  );
}

function createStyles(size: number, gap: number) {
  return StyleSheet.create({
    container: {
      flexDirection: 'row',
      gap,
      alignItems: 'center',
    },
    dot: {
      width: size,
      height: size,
      borderRadius: size / 2,
      borderWidth: 2,
    },
    // A rotated square; sized from the dot so it keeps the same proportion on tablets.
    floater: {
      width: Math.round(size * FLOATER_SIZE_RATIO),
      height: Math.round(size * FLOATER_SIZE_RATIO),
      borderRadius: 0,
      transform: [{ rotate: '45deg' }],
    },
  });
}
