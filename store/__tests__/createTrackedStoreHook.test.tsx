// The selector readers below are the baseline the tracked hook is compared against.
// oxlint-disable local/no-field-store-selector
import { transformSync } from '@babel/core';
import { act, render } from '@testing-library/react-native';
import { StrictMode, type ComponentType } from 'react';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';

import { createTrackedStoreHook } from '@/store/createTrackedStoreHook';
import { useSettingsStore, useTrackedSettingsStore } from '@/store/settingsStore';

type TestState = {
  a: number;
  b: number;
  c: { n: number };
  d: string;
  incrementA: () => void;
};

const INITIAL_VALUES = { a: 0, b: 0, c: { n: 0 }, d: '' };

const useTestStore = create<TestState>()((set) => ({
  ...INITIAL_VALUES,
  incrementA: () => set((state) => ({ a: state.a + 1 })),
}));
const useTrackedTestStore = createTrackedStoreHook(useTestStore);

type RenderEntry = { variant: 'selector' | 'tracked'; reader: string; values: unknown[] };
type ReaderProps = { log: RenderEntry[]; Probe?: ComponentType<ProbeProps> };
type Readers = Record<string, ComponentType<ReaderProps>>;

// Readers with selectors: the behavior the tracked readers must match.
function SelectA({ log }: ReaderProps) {
  const a = useTestStore((state) => state.a);
  log.push({ variant: 'selector', reader: 'a', values: [a] });
  return null;
}
function SelectAB({ log }: ReaderProps) {
  const a = useTestStore((state) => state.a);
  const b = useTestStore((state) => state.b);
  log.push({ variant: 'selector', reader: 'ab', values: [a, b] });
  return null;
}
function SelectCD({ log }: ReaderProps) {
  const c = useTestStore((state) => state.c);
  const d = useTestStore((state) => state.d);
  log.push({ variant: 'selector', reader: 'cd', values: [c, d] });
  return null;
}
function SelectAction({ log }: ReaderProps) {
  const incrementA = useTestStore((state) => state.incrementA);
  log.push({ variant: 'selector', reader: 'action', values: [incrementA] });
  return null;
}

function describeAB(state: { a: number; b: number }) {
  return `${state.a}:${state.b}`;
}
function SelectSummary({ log }: ReaderProps) {
  const a = useTestStore((state) => state.a);
  const b = useTestStore((state) => state.b);
  log.push({ variant: 'selector', reader: 'summary', values: [describeAB({ a, b })] });
  return null;
}

function TrackA({ log }: ReaderProps) {
  const { a } = useTrackedTestStore();
  log.push({ variant: 'tracked', reader: 'a', values: [a] });
  return null;
}
function TrackAB({ log }: ReaderProps) {
  const { a, b } = useTrackedTestStore();
  log.push({ variant: 'tracked', reader: 'ab', values: [a, b] });
  return null;
}
function TrackCD({ log }: ReaderProps) {
  const { c, d } = useTrackedTestStore();
  log.push({ variant: 'tracked', reader: 'cd', values: [c, d] });
  return null;
}
function TrackAction({ log }: ReaderProps) {
  const { incrementA } = useTrackedTestStore();
  log.push({ variant: 'tracked', reader: 'action', values: [incrementA] });
  return null;
}
// Passes the state object on instead of destructuring, which the React Compiler memoizes by
// the object's identity.
function TrackSummary({ log }: ReaderProps) {
  const state = useTrackedTestStore();
  const summary = describeAB(state);
  log.push({ variant: 'tracked', reader: 'summary', values: [summary] });
  return null;
}

const PLAIN_READERS: Readers = {
  SelectA,
  SelectAB,
  SelectCD,
  SelectAction,
  SelectSummary,
  TrackA,
  TrackAB,
  TrackCD,
  TrackAction,
  TrackSummary,
};

/**
 * The same readers compiled with the React Compiler, as the app build compiles them (Jest does
 * not run the compiler). The module owns its store, like an app store module.
 */
function compileReadersWithReactCompiler() {
  // Readers render a probe instead of logging, as real components render JSX: the compiler
  // skips components with render side effects, and memoizes the probe's props. The probe logs.
  const source = `
    import { create } from 'zustand';
    import { createTrackedStoreHook } from '@/store/createTrackedStoreHook';

    export const useTestStore = create()((set) => ({
      a: 0, b: 0, c: { n: 0 }, d: '',
      incrementA: () => set((state) => ({ a: state.a + 1 })),
    }));
    const useTrackedTestStore = createTrackedStoreHook(useTestStore);

    function describeAB(state) {
      return state.a + ':' + state.b;
    }

    export function SelectA({ log, Probe }) {
      const a = useTestStore((state) => state.a);
      return <Probe log={log} variant="selector" reader="a" values={[a]} />;
    }
    export function SelectAB({ log, Probe }) {
      const a = useTestStore((state) => state.a);
      const b = useTestStore((state) => state.b);
      return <Probe log={log} variant="selector" reader="ab" values={[a, b]} />;
    }
    export function SelectCD({ log, Probe }) {
      const c = useTestStore((state) => state.c);
      const d = useTestStore((state) => state.d);
      return <Probe log={log} variant="selector" reader="cd" values={[c, d]} />;
    }
    export function SelectAction({ log, Probe }) {
      const incrementA = useTestStore((state) => state.incrementA);
      return <Probe log={log} variant="selector" reader="action" values={[incrementA]} />;
    }
    export function SelectSummary({ log, Probe }) {
      const a = useTestStore((state) => state.a);
      const b = useTestStore((state) => state.b);
      const summary = describeAB({ a, b });
      return <Probe log={log} variant="selector" reader="summary" values={[summary]} />;
    }
    export function TrackA({ log, Probe }) {
      const { a } = useTrackedTestStore();
      return <Probe log={log} variant="tracked" reader="a" values={[a]} />;
    }
    export function TrackAB({ log, Probe }) {
      const { a, b } = useTrackedTestStore();
      return <Probe log={log} variant="tracked" reader="ab" values={[a, b]} />;
    }
    export function TrackCD({ log, Probe }) {
      const { c, d } = useTrackedTestStore();
      return <Probe log={log} variant="tracked" reader="cd" values={[c, d]} />;
    }
    export function TrackAction({ log, Probe }) {
      const { incrementA } = useTrackedTestStore();
      return <Probe log={log} variant="tracked" reader="action" values={[incrementA]} />;
    }
    export function TrackSummary({ log, Probe }) {
      const state = useTrackedTestStore();
      const summary = describeAB(state);
      return <Probe log={log} variant="tracked" reader="summary" values={[summary]} />;
    }
  `;
  const compiledComponents: string[] = [];
  const result = transformSync(source, {
    babelrc: false,
    configFile: false,
    filename: 'compiled-readers.js',
    parserOpts: { plugins: ['jsx'] },
    plugins: [
      [
        require.resolve('babel-plugin-react-compiler'),
        {
          // Without this, a reader the compiler cannot handle silently stays uncompiled.
          panicThreshold: 'all_errors',
          logger: {
            logEvent: (_filename: string | null, event: { kind: string; fnName?: string }) => {
              if (event.kind === 'CompileSuccess' && event.fnName) {
                compiledComponents.push(event.fnName);
              }
            },
          },
        },
      ],
      [require.resolve('@babel/plugin-transform-react-jsx'), { runtime: 'automatic' }],
      require.resolve('@babel/plugin-transform-modules-commonjs'),
    ],
  });
  if (!result?.code) throw new Error('React Compiler produced no code');
  const compiledModule = { exports: {} };
  // The compiled module must load through this test's module registry to share React and the
  // hook under test.
  // oxlint-disable-next-line typescript/no-implied-eval
  new Function('require', 'module', 'exports', result.code)(
    require,
    compiledModule,
    compiledModule.exports,
  );
  const { useTestStore: compiledStore, ...readers } = compiledModule.exports as Readers & {
    useTestStore: typeof useTestStore;
  };
  return { readers, store: compiledStore, compiledComponents };
}

type ProbeProps = ReaderProps & Omit<RenderEntry, 'values'> & { values: unknown[] };

/** Logs each render of a compiled reader's output. */
function Probe({ log, variant, reader, values }: ProbeProps) {
  log.push({ variant, reader, values });
  return null;
}

function Harness({ readers, log }: { readers: Readers } & ReaderProps) {
  return (
    <>
      {Object.entries(readers).map(([name, Reader]) => (
        <Reader key={name} log={log} Probe={Probe} />
      ))}
    </>
  );
}

function summarize(log: RenderEntry[], variant: RenderEntry['variant']) {
  const byReader: Record<string, { renders: number; lastValues: unknown[] }> = {};
  for (const entry of log) {
    if (entry.variant !== variant) continue;
    byReader[entry.reader] = {
      renders: (byReader[entry.reader]?.renders ?? 0) + 1,
      lastValues: entry.values,
    };
  }
  return byReader;
}

/** Deterministic pseudo-random numbers so a failing seed can be replayed. */
function createRandom(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1_103_515_245 + 12_345) % 2_147_483_648;
    return value / 2_147_483_648;
  };
}

const NUMBER_VALUES = [0, 1, 2, -0, Number.NaN];

function pickNumber(random: () => number) {
  return NUMBER_VALUES[Math.floor(random() * NUMBER_VALUES.length)];
}

function applyRandomWrite(store: typeof useTestStore, random: () => number) {
  const pick = random();
  const state = store.getState();
  if (pick < 0.2) store.setState({ a: pickNumber(random) });
  else if (pick < 0.4) store.setState({ b: pickNumber(random) });
  // An equal-looking new object still changes identity, which a selector treats as a change.
  else if (pick < 0.5) store.setState({ c: random() < 0.5 ? state.c : { n: state.c.n } });
  else if (pick < 0.6) store.setState({ d: random() < 0.5 ? state.d : `${state.d}x` });
  else if (pick < 0.7) state.incrementA();
  else if (pick < 0.8) store.setState({});
  else if (pick < 0.9) store.setState({ ...state }, true);
  else {
    store.setState({ a: state.a + 1 });
    store.setState({ b: state.b + 1 });
  }
}

async function expectRandomWritesToMatchSelectors({
  readers,
  store,
  seed,
  strictMode = false,
}: {
  readers: Readers;
  store: typeof useTestStore;
  seed: number;
  strictMode?: boolean;
}) {
  store.setState(INITIAL_VALUES);
  const log: RenderEntry[] = [];
  const random = createRandom(seed);
  const harness = <Harness readers={readers} log={log} />;
  const ui = strictMode ? <StrictMode>{harness}</StrictMode> : harness;
  const { rerender, unmount } = await render(ui);
  expect(summarize(log, 'tracked')).toStrictEqual(summarize(log, 'selector'));

  for (let step = 0; step < 150; step += 1) {
    if (random() < 0.1) {
      // A parent re-render with no store change.
      await rerender(ui);
    } else {
      await act(() => applyRandomWrite(store, random));
    }
    expect(summarize(log, 'tracked')).toStrictEqual(summarize(log, 'selector'));
  }
  // Guard against a harness that never re-rendered anything.
  expect(summarize(log, 'selector').ab.renders).toBeGreaterThan(20);
  await unmount();
}

describe('tracked store hook renders exactly like per-field selectors', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('random writes, seed %i', async (seed) => {
    await expectRandomWritesToMatchSelectors({ readers: PLAIN_READERS, store: useTestStore, seed });
  });

  it.each([11, 12, 13])('random writes under StrictMode, seed %i', async (seed) => {
    await expectRandomWritesToMatchSelectors({
      readers: PLAIN_READERS,
      store: useTestStore,
      seed,
      strictMode: true,
    });
  });

  describe('compiled with the React Compiler', () => {
    const compiled = compileReadersWithReactCompiler();

    it('compiles every reader', () => {
      expect(compiled.compiledComponents.toSorted()).toStrictEqual(
        Object.keys(compiled.readers).toSorted(),
      );
    });

    it.each([21, 22, 23, 24, 25, 26])('random writes, seed %i', async (seed) => {
      await expectRandomWritesToMatchSelectors({
        readers: compiled.readers,
        store: compiled.store,
        seed,
      });
    });

    it.each([31, 32])('random writes under StrictMode, seed %i', async (seed) => {
      await expectRandomWritesToMatchSelectors({
        readers: compiled.readers,
        store: compiled.store,
        seed,
        strictMode: true,
      });
    });
  });
});

type Recorder<Value> = (value: Value) => void;

/** Collects what each render saw, through a prop so components make no outside writes. */
function createRecorder<Value>() {
  const values: Value[] = [];
  const record: Recorder<Value> = (value) => {
    values.push(value);
  };
  return { values, record };
}

function ConditionalReader({ record }: { record: Recorder<number | null> }) {
  const state = useTrackedTestStore();
  record(state.a > 0 ? state.b : null);
  return null;
}

describe('createTrackedStoreHook', () => {
  beforeEach(() => {
    useTestStore.setState(INITIAL_VALUES);
  });

  it('re-renders once for writes batched in one act', async () => {
    const log: RenderEntry[] = [];
    await render(<Harness readers={{ TrackAB }} log={log} />);

    await act(() => {
      useTestStore.setState({ a: 1 });
      useTestStore.setState({ b: 1 });
    });

    expect(summarize(log, 'tracked').ab).toStrictEqual({ renders: 2, lastValues: [1, 1] });
  });

  it('reads a conditionally used field fresh on its first read, then tracks it', async () => {
    const { values, record } = createRecorder<number | null>();
    await render(<ConditionalReader record={record} />);

    await act(() => useTestStore.setState({ b: 5 }));
    await act(() => useTestStore.setState({ a: 1 }));
    await act(() => useTestStore.setState({ b: 6 }));

    expect(values).toStrictEqual([null, 5, 6]);
  });

  it('keeps tracking a field after the component stops reading it', async () => {
    const { values, record } = createRecorder<number | null>();
    await render(<ConditionalReader record={record} />);
    await act(() => useTestStore.setState({ a: 1 }));
    await act(() => useTestStore.setState({ a: 0 }));

    await act(() => useTestStore.setState({ b: 9 }));

    expect(values).toStrictEqual([null, 0, null, null]);
  });

  it('tracks every field when the state is spread', async () => {
    const { values, record } = createRecorder<number>();
    function SpreadReader() {
      const { a, ...rest } = useTrackedTestStore();
      record(a + Object.keys(rest).length);
      return null;
    }
    await render(<SpreadReader />);

    await act(() => useTestStore.setState({ d: 'changed' }));

    expect(values).toHaveLength(2);
  });

  it('tracks a field checked with `in`', async () => {
    const { values, record } = createRecorder<boolean>();
    function InReader() {
      const state = useTrackedTestStore();
      record('d' in state);
      return null;
    }
    await render(<InReader />);

    await act(() => useTestStore.setState({ d: 'changed' }));
    await act(() => useTestStore.setState({ a: 1 }));

    expect(values).toStrictEqual([true, true]);
  });

  it('reads a frozen state object and sees later updates', async () => {
    const { values, record } = createRecorder<number>();
    function Reader() {
      const { a } = useTrackedTestStore();
      record(a);
      return null;
    }
    await render(<Reader />);

    await act(() =>
      useTestStore.setState(Object.freeze({ ...useTestStore.getState(), a: 1 }), true),
    );
    await act(() =>
      useTestStore.setState(Object.freeze({ ...useTestStore.getState(), a: 2 }), true),
    );

    expect(Object.isFrozen(useTestStore.getState())).toBe(true);
    expect(values).toStrictEqual([0, 1, 2]);
  });

  it('sees updates from an Immer store', async () => {
    const useImmerStore = create<{ nested: { count: number }; increment: () => void }>()(
      immer((set) => ({
        nested: { count: 0 },
        increment: () =>
          set((state) => {
            state.nested.count += 1;
          }),
      })),
    );
    const useTrackedImmerStore = createTrackedStoreHook(useImmerStore);
    const { values, record } = createRecorder<number>();
    function Reader() {
      const { nested } = useTrackedImmerStore();
      record(nested.count);
      return null;
    }
    await render(<Reader />);

    await act(() => useImmerStore.getState().increment());
    await act(() => useImmerStore.getState().increment());

    expect(Object.isFrozen(useImmerStore.getState().nested)).toBe(true);
    expect(values).toStrictEqual([0, 1, 2]);
  });

  it('rejects writes to the returned state', async () => {
    const { values, record } = createRecorder<unknown>();
    function Writer() {
      const state = useTrackedTestStore();
      try {
        Object.assign(state, { a: 5 });
      } catch (error) {
        record(error);
      }
      return null;
    }
    await render(<Writer />);

    expect(values[0]).toBeInstanceOf(TypeError);
    expect(useTestStore.getState().a).toBe(0);
  });

  it('unsubscribes on unmount', async () => {
    let listenerCount = 0;
    const useTrackedCountingStore = createTrackedStoreHook({
      getState: useTestStore.getState,
      subscribe: (listener: () => void) => {
        listenerCount += 1;
        const unsubscribe = useTestStore.subscribe(listener);
        return () => {
          listenerCount -= 1;
          unsubscribe();
        };
      },
    });
    const { record } = createRecorder<number>();
    function Reader() {
      const { a } = useTrackedCountingStore();
      record(a);
      return null;
    }
    const { unmount } = await render(<Reader />);
    expect(listenerCount).toBe(1);

    await unmount();

    expect(listenerCount).toBe(0);
  });

  it('tracks each component separately', async () => {
    const readsA = createRecorder<number>();
    const readsB = createRecorder<number>();
    function ReaderA() {
      readsA.record(useTrackedTestStore().a);
      return null;
    }
    function ReaderB() {
      readsB.record(useTrackedTestStore().b);
      return null;
    }
    await render(
      <>
        <ReaderA />
        <ReaderB />
      </>,
    );

    await act(() => useTestStore.setState({ a: 1 }));

    expect(readsA.values).toStrictEqual([0, 1]);
    expect(readsB.values).toStrictEqual([0]);
  });

  it('works with an app store and its actions', async () => {
    const initialGameTo = useSettingsStore.getState().gameTo;
    const { values, record } = createRecorder<{
      gameTo: number;
      setGameTo: (value: number) => void;
    }>();
    function GameToReader() {
      const { gameTo, setGameTo } = useTrackedSettingsStore();
      record({ gameTo, setGameTo });
      return null;
    }
    await render(<GameToReader />);

    await act(() => values[0].setGameTo(initialGameTo + 2));

    expect(values.map(({ gameTo }) => gameTo)).toStrictEqual([initialGameTo, initialGameTo + 2]);
  });
});
