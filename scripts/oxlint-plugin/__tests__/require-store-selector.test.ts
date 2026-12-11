import rule from '../require-store-selector.ts';
import { createRuleTester } from './rule-tester.ts';

createRuleTester().run('require-store-selector', rule, {
  valid: [
    `useGameStore((state) => state.events.length);`,
    `useGameStore(useShallow((state) => state.ids.map((id) => state.byId[id])));`,
    `useGameStore.getState();`,
    `useStoreSomething();`,
    `useTheme();`,
    `const { a, b } = useTrackedGameStore();`,
  ],
  invalid: [
    {
      code: `const { score } = useGameStore();`,
      errors: [{ messageId: 'missingSelector' }],
    },
    {
      code: `useUIStore();`,
      errors: [{ messageId: 'missingSelector' }],
    },
  ],
});
