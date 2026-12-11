import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';

import { reportError } from '@/lib/sentry';
import { darkPalette, lightPalette, Palette } from '@/theme/theme';

/** The theme in use. */
type ThemeMode = 'light' | 'dark';
/** The user's choice in Settings; 'system' follows the phone's appearance setting. */
export type ThemePreference = ThemeMode | 'system';

interface ThemeContextValue {
  palette: Palette;
  themeMode: ThemeMode;
  themePreference: ThemePreference;
  setThemePreference: (preference: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const THEME_STORAGE_KEY = 'ultimatestats-theme-mode';
const DEFAULT_THEME_PREFERENCE: ThemePreference = 'dark';

interface ThemeProviderProps {
  children: ReactNode;
}

// The theme most recently loaded or chosen this session. A provider mounted later (the root error
// boundary remounts one after a crash) starts here instead of flashing the default.
let sessionThemePreference: ThemePreference | null = null;

/** Clears the session theme so each test starts from persisted storage. */
export function resetSessionThemeModeForTests() {
  sessionThemePreference = null;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(
    sessionThemePreference ?? DEFAULT_THEME_PREFERENCE,
  );
  const systemColorScheme = useColorScheme();

  useEffect(() => {
    let isActive = true;

    void loadPersistedThemePreference().then((persistedPreference) => {
      sessionThemePreference = persistedPreference;
      if (isActive) {
        setThemePreferenceState(persistedPreference);
      }
    });

    return () => {
      isActive = false;
    };
  }, []);

  const setThemePreference = (preference: ThemePreference) => {
    sessionThemePreference = preference;
    setThemePreferenceState(preference);
    AsyncStorage.setItem(THEME_STORAGE_KEY, preference).catch((error: unknown) => {
      reportError('theme-persist', error);
    });
  };

  const systemThemeMode: ThemeMode = systemColorScheme === 'light' ? 'light' : 'dark';
  const themeMode = themePreference === 'system' ? systemThemeMode : themePreference;
  const palette = themeMode === 'light' ? lightPalette : darkPalette;

  return (
    <ThemeContext.Provider value={{ palette, themeMode, themePreference, setThemePreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}

async function loadPersistedThemePreference(): Promise<ThemePreference> {
  try {
    const stored = await AsyncStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
    return DEFAULT_THEME_PREFERENCE;
  } catch (error) {
    reportError('theme-load', error);
    return DEFAULT_THEME_PREFERENCE;
  }
}
