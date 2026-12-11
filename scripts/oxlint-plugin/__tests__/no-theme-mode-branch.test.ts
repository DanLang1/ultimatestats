import rule from '../no-theme-mode-branch.ts';
import { createRuleTester } from './rule-tester.ts';

createRuleTester().run('no-theme-mode-branch', rule, {
  valid: [
    `const { palette, themeMode } = useTheme();`,
    `<DateTimePicker themeVariant={themeMode} />;`,
    `<SegmentedControl value={themeMode} onChange={setThemeMode} />;`,
    `setThemeMode('light');`,
    `const isLight = mode === 'light';`,
    `const color = palette.accent;`,
  ],
  invalid: [
    {
      code: `const isLightTheme = themeMode === 'light';`,
      errors: [{ messageId: 'noThemeModeBranch' }],
    },
    {
      code: `const width = themeMode !== 'dark' ? 4 : 3;`,
      errors: [{ messageId: 'noThemeModeBranch' }],
    },
    {
      code: `const color = 'light' === theme.themeMode ? a : b;`,
      errors: [{ messageId: 'noThemeModeBranch' }],
    },
    {
      code: `switch (themeMode) { case 'light': break; case 'dark': break; }`,
      errors: [{ messageId: 'noThemeModeBranch' }],
    },
  ],
});
