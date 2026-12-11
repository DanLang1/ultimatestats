import AsyncStorage from '@react-native-async-storage/async-storage';
import { screen, userEvent } from '@testing-library/react-native';

import { AppearanceSettingsSection } from '@/components/settings/AppearanceSettingsSection';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { renderScreen } from '@/test/render';
import { darkPalette, lightPalette } from '@/theme/theme';

const mockColorScheme = jest.fn<'light' | 'dark', []>();
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockColorScheme(),
}));

const THEME_STORAGE_KEY = 'ultimatestats-theme-mode';

function ThemeProbe() {
  const { palette, themeMode } = useTheme();
  return <ThemedText>{`${themeMode} ${palette.background}`}</ThemedText>;
}

async function renderSettings() {
  await renderScreen(
    <>
      <AppearanceSettingsSection />
      <ThemeProbe />
    </>,
  );
}

describe('ThemeProvider', () => {
  it('uses dark when nothing is stored', async () => {
    mockColorScheme.mockReturnValue('light');
    await renderSettings();

    expect(await screen.findByText(`dark ${darkPalette.background}`)).toBeOnTheScreen();
  });

  it('follows the phone appearance when the stored preference is system', async () => {
    mockColorScheme.mockReturnValue('light');
    await AsyncStorage.setItem(THEME_STORAGE_KEY, 'system');

    await renderSettings();

    expect(await screen.findByText(`light ${lightPalette.background}`)).toBeOnTheScreen();
  });

  it('keeps an explicit preference when the phone appearance differs', async () => {
    mockColorScheme.mockReturnValue('light');
    await AsyncStorage.setItem(THEME_STORAGE_KEY, 'dark');

    await renderSettings();

    expect(await screen.findByText(`dark ${darkPalette.background}`)).toBeOnTheScreen();
  });

  it('persists System when chosen in settings', async () => {
    mockColorScheme.mockReturnValue('light');
    await renderSettings();

    await userEvent.setup().press(screen.getByTestId('theme-option-system'));

    expect(await screen.findByText(`light ${lightPalette.background}`)).toBeOnTheScreen();
    expect(await AsyncStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
  });
});
