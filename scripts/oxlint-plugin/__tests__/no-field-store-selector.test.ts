import rule from '../no-field-store-selector.ts';
import { createRuleTester } from './rule-tester.ts';

createRuleTester().run('no-field-store-selector', rule, {
  valid: [
    `const { score } = useTrackedGameStore();`,
    `useTeamStore((state) => selectCurrentTeam(state).name);`,
    `useTeamStore((state) => state.roster.length);`,
    `useGameStore((state) => state.events.find((event) => event.id === id));`,
    `useGameStore(selectIsBetweenPoints);`,
    `useGameStore((state) => state.a ?? state.b);`,
    `useGameStore((state) => state?.score);`,
    `useGameStore((state) => state[key]);`,
    `useGameStore((state) => other.score);`,
    `useSavedGamesStore(useShallow((state) => ids.map((id) => state.gamesById[id])));`,
    `useGameStore(useShallow((state) => ({ a: state.a, count: state.items.length })));`,
    `useGameStore(({ items }) => items.length);`,
    `useTheme((state) => state.palette);`,
  ],
  invalid: [
    {
      code: `const score = useGameStore((state) => state.score);`,
      errors: [{ messageId: 'fieldSelector' }],
    },
    {
      code: `const open = useNumberPickerStore((s) => s.open);`,
      errors: [{ messageId: 'fieldSelector' }],
    },
    {
      code: `const score = useGameStore((state) => { return state.score; });`,
      errors: [{ messageId: 'fieldSelector' }],
    },
    {
      code: `const score = useGameStore(function (state) { return state.score; });`,
      errors: [{ messageId: 'fieldSelector' }],
    },
    {
      code: `const score = useGameStore((state) => state['score']);`,
      errors: [{ messageId: 'fieldSelector' }],
    },
    {
      code: `function useGames() { return useSavedBasicGamesStore((state) => state.savedGames); }`,
      errors: [{ messageId: 'fieldSelector' }],
    },
    {
      code: `const { a, b } = useGameStore(useShallow((state) => ({ a: state.a, b: state.b })));`,
      errors: [{ messageId: 'fieldSelector' }],
    },
    {
      code: `const score = useGameStore(({ score }) => score);`,
      errors: [{ messageId: 'fieldSelector' }],
    },
    {
      code: `const total = useGameStore(({ score: total }) => total);`,
      errors: [{ messageId: 'fieldSelector' }],
    },
  ],
});
