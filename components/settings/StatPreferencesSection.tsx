import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { useTrackedSettingsStore } from '@/store/settingsStore';
import { Fonts } from '@/theme/theme';

export function StatPreferencesSection() {
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { statEntryOrder, setStatEntryOrder, linePlayerSortOrder, setLinePlayerSortOrder } =
    useTrackedSettingsStore();

  return (
    <>
      <ThemedText style={styles.sectionTitle}>STAT PREFERENCES</ThemedText>
      <View style={styles.preferencesStack}>
        <SegmentedControl
          label="STAT ENTRY (BASIC)"
          options={[
            { value: 'goal_first', label: 'Goal First' },
            { value: 'assist_first', label: 'Assist First' },
          ]}
          value={statEntryOrder}
          onChange={setStatEntryOrder}
        />
        <SegmentedControl
          label="SORT PLAYERS"
          options={[
            { value: 'alpha', label: 'A-Z' },
            { value: 'number', label: '#s' },
            { value: 'points', label: 'Points Played' },
          ]}
          value={linePlayerSortOrder}
          onChange={setLinePlayerSortOrder}
        />
      </View>
    </>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    sectionTitle: {
      fontSize: scaleBySizeClass(12, sizeClass),
      fontFamily: Fonts.bold,
      letterSpacing: scaleBySizeClass(1.5, sizeClass, { rounding: 'none' }),
      marginBottom: scaleBySizeClass(4, sizeClass),
    },
    preferencesStack: {
      gap: scaleBySizeClass(12, sizeClass),
    },
  });
}
