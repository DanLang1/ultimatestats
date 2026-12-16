import testingLibrary from 'eslint-plugin-testing-library';
import { defineConfig } from 'oxlint';

const TYPESCRIPT_FILES = ['**/*.ts', '**/*.tsx'];
const TEST_FILES = ['**/__tests__/**/*.{js,jsx,ts,tsx}', '**/*.test.{js,jsx,ts,tsx}'];
const TOOLING_FILES = [
  'scripts/**/*.{js,jsx,ts,tsx}',
  'plugins/**/*.{js,jsx,ts,tsx}',
  'test/**/*.{js,jsx,ts,tsx}',
  '.{agents,claude}/skills/**/*.{js,jsx,ts,tsx}',
  ...TEST_FILES,
  '*.config.{js,cjs,mjs,ts,cts,mts}',
  '**/*.config.{js,cjs,mjs,ts,cts,mts}',
];

const RESTRICTED_IMPORTS = [
  {
    name: 'react-native',
    importNames: ['Alert', 'useWindowDimensions'],
    message:
      'Use AlertProvider for alerts and useLayout() for dimensions instead of importing this API directly.',
  },
  {
    name: '@testing-library/react-native',
    importNames: ['fireEvent'],
    message:
      'Use userEvent instead. To change a Switch, use setSwitchValue from test/switch.ts (userEvent cannot toggle one).',
  },
  {
    name: 'react-native-reanimated',
    importNames: ['runOnJS'],
    message: 'Use scheduleOnRN from react-native-worklets instead of runOnJS.',
  },
  {
    name: 'react-native-safe-area-context',
    importNames: ['SafeAreaProvider'],
    message: 'Keep the single SafeAreaProvider in app/_layout.tsx.',
  },
  {
    name: 'react-native-worklets',
    importNames: ['runOnJS'],
    message: 'Use scheduleOnRN instead of runOnJS.',
  },
  {
    name: '@sentry/react-native',
    message:
      'Use or add a helper in @/lib/sentry; it is the only module that imports the Sentry SDK.',
  },
];

export default defineConfig({
  plugins: ['eslint', 'import', 'oxc', 'react', 'typescript', 'unicorn'],
  jsPlugins: [
    'eslint-plugin-expo',
    'eslint-plugin-testing-library',
    './scripts/oxlint-plugin/index.ts',
  ],
  categories: {
    correctness: 'error',
    perf: 'error',
    suspicious: 'error',
  },
  options: {
    typeAware: true,
    denyWarnings: true,
    reportUnusedDisableDirectives: 'error',
  },
  env: {
    builtin: true,
    browser: true,
  },
  globals: {
    __DEV__: 'readonly',
    process: 'readonly',
  },
  settings: {
    'import/ignore': ['node_modules[\\\\/]+@?react-native'],
    react: {
      version: '19.2.3',
    },
  },
  ignorePatterns: ['android/app/build', '.expo/**', 'dist/*', 'expo-env.d.ts'],
  rules: {
    complexity: ['error', { max: 70 }],
    eqeqeq: ['error', 'smart'],
    'import/export': 'error',
    'import/first': 'error',
    'import/named': 'error',
    'import/namespace': 'error',
    'import/no-duplicates': 'error',
    'import/no-named-as-default': 'error',
    'import/no-named-as-default-member': 'error',
    'import/no-unassigned-import': [
      'error',
      {
        allow: ['react-native-reanimated', 'react-native-gesture-handler/jestSetup'],
      },
    ],
    'no-await-in-loop': 'off',
    'no-extend-native': 'error',
    'no-restricted-imports': ['error', { paths: RESTRICTED_IMPORTS }],
    'no-useless-assignment': 'error',
    'no-unused-expressions': [
      'error',
      {
        allowShortCircuit: true,
        enforceForJSX: true,
      },
    ],
    'no-unused-vars': [
      'error',
      {
        vars: 'all',
        args: 'all',
        argsIgnorePattern: '^_',
        ignoreRestSiblings: true,
        caughtErrors: 'all',
        caughtErrorsIgnorePattern: '^_',
        reportUsedIgnorePattern: true,
      },
    ],
    'no-var': 'error',
    'oxc/no-map-spread': 'off',
    'react/exhaustive-deps': 'error',
    'react/jsx-no-constructed-context-values': 'off',
    'react/no-array-index-key': 'off',
    'react/no-multi-comp': 'error',
    'react/no-unstable-nested-components': ['error', { allowAsProps: true }],
    'react/no-unknown-property': 'error',
    'react/react-in-jsx-scope': 'off',
    'react/rules-of-hooks': 'error',
    'react/style-prop-object': 'off',
    'unicode-bom': ['error', 'never'],
    'unicorn/consistent-function-scoping': 'off',
    'unicorn/no-array-reverse': 'off',
    'unicorn/no-array-sort': 'off',
    'expo/no-dynamic-env-var': 'error',
    'expo/no-env-var-destructuring': 'error',
    'expo/use-dom-exports': 'error',
  },
  overrides: [
    {
      files: ['**/metro.config.js'],
      env: {
        browser: false,
        node: true,
      },
    },
    {
      files: TYPESCRIPT_FILES,
      rules: {
        'no-array-constructor': 'error',
        'no-nested-ternary': 'error',
        'no-undef': 'off',
        'no-unneeded-ternary': 'error',
        'no-unused-expressions': [
          'error',
          {
            allowShortCircuit: false,
            allowTaggedTemplates: false,
            allowTernary: false,
          },
        ],
        'typescript/array-type': ['error', { default: 'array' }],
        'typescript/ban-ts-comment': 'error',
        'typescript/consistent-type-assertions': [
          'error',
          {
            assertionStyle: 'as',
            objectLiteralTypeAssertions: 'allow',
          },
        ],
        'typescript/no-duplicate-enum-values': 'error',
        'typescript/no-empty-object-type': 'error',
        'typescript/no-explicit-any': 'error',
        'typescript/no-extra-non-null-assertion': 'error',
        'typescript/no-floating-promises': 'error',
        'typescript/no-misused-new': 'error',
        'typescript/no-namespace': 'error',
        'typescript/no-non-null-assertion': 'error',
        'typescript/switch-exhaustiveness-check': [
          'error',
          {
            allowDefaultCaseForExhaustiveSwitch: true,
            considerDefaultExhaustiveForUnions: false,
            requireDefaultForNonUnion: false,
          },
        ],
        'typescript/no-non-null-asserted-optional-chain': 'error',
        'typescript/no-unnecessary-boolean-literal-compare': 'off',
        'typescript/no-require-imports': [
          'error',
          {
            allow: [
              '\\.(aac|aiff|avif|bmp|caf|db|gif|heic|html|jpeg|jpg|json|m4a|m4v|mov|mp3|mp4|mpeg|mpg|otf|pdf|png|psd|svg|ttf|wav|webm|webp|xml|yaml|yml|zip)$',
            ],
          },
        ],
        'typescript/no-this-alias': 'error',
        'typescript/no-unnecessary-type-constraint': 'error',
        'typescript/no-unsafe-declaration-merging': 'error',
        'typescript/no-unsafe-function-type': 'error',
        'typescript/no-unsafe-type-assertion': 'error',
        'typescript/no-wrapper-object-types': 'error',
        'typescript/prefer-as-const': 'error',
        'typescript/prefer-namespace-keyword': 'error',
        'typescript/triple-slash-reference': 'error',
        'local/no-advanced-storage-boundary': 'error',
        'local/no-field-store-selector': 'error',
        'local/no-font-weight': 'error',
        'local/no-raw-colors': 'error',
        'local/no-raw-text': 'error',
        'local/no-react-namespace-hooks': 'error',
        'local/no-restricted-hooks': 'error',
        'local/no-sizeclass-prop': 'error',
        'local/no-theme-mode-branch': 'error',
        'local/no-unscaled-sizes': 'error',
        'local/require-store-selector': 'error',
      },
    },
    {
      files: ['app/_layout.tsx'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: RESTRICTED_IMPORTS.filter(
              ({ name }) => name !== 'react-native-safe-area-context',
            ),
          },
        ],
      },
    },
    {
      files: ['app/(modals)/**/*.tsx'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              ...RESTRICTED_IMPORTS,
              {
                name: '@/components/ui/AlertProvider',
                importNames: ['useAlert'],
                message:
                  "showAlert's root <Modal> cannot present over a modal route on iOS and keeps swallowing touches. Confirm inside the sheet instead (see docs/ui-patterns.md).",
              },
            ],
          },
        ],
      },
    },
    {
      // The one place a theme picks its palette.
      files: ['context/ThemeContext.tsx'],
      rules: { 'local/no-theme-mode-branch': 'off' },
    },
    {
      files: ['hooks/useLayout.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: RESTRICTED_IMPORTS.map((restriction) => {
              if (restriction.name !== 'react-native') return restriction;
              return { ...restriction, importNames: ['Alert'] };
            }),
          },
        ],
      },
    },
    {
      // lib/sentry.ts is the Sentry boundary; tests observe it through the SDK mock in test/setup.ts.
      files: ['lib/sentry.ts', 'test/**/*.{ts,tsx}', ...TEST_FILES],
      rules: {
        'no-restricted-imports': [
          'error',
          { paths: RESTRICTED_IMPORTS.filter(({ name }) => name !== '@sentry/react-native') },
        ],
      },
    },
    {
      files: TEST_FILES,
      env: {
        jest: true,
        node: true,
      },
      rules: {
        ...testingLibrary.configs['flat/react'].rules,
        'no-underscore-dangle': 'off',
        'testing-library/no-debugging-utils': 'error',
        'testing-library/prefer-explicit-assert': 'error',
        'testing-library/prefer-user-event': 'error',
        'testing-library/prefer-user-event-setup': 'error',
        'typescript/no-unsafe-type-assertion': 'off',
      },
    },
    {
      files: TOOLING_FILES,
      env: {
        node: true,
      },
      rules: {
        'expo/no-dynamic-env-var': 'off',
        'expo/no-env-var-destructuring': 'off',
        'expo/use-dom-exports': 'off',
        'typescript/no-non-null-assertion': 'off',
      },
    },
  ],
});
