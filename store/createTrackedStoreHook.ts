import { useState, useSyncExternalStore } from 'react';

type StoreState = object;

/** The part of a Zustand store this needs; every `create()` store satisfies it. */
type TrackableStore<State extends StoreState> = {
  getState: () => State;
  subscribe: (listener: () => void) => () => void;
};

type ReadTracker<State extends StoreState> = {
  getVersion: () => number;
  getView: (version: number) => State;
};

const READ_ONLY_MESSAGE = 'Tracked store state is read-only; call a store action instead.';

/**
 * Creates a hook that reads a Zustand store by destructuring and re-renders only when a field the
 * component read changes (compared with `Object.is`, like a selector). Define it once next to the
 * store:
 *
 *   export const useTrackedSettingsStore = createTrackedStoreHook(useSettingsStore);
 *   const { gameTo, setGameTo } = useTrackedSettingsStore();
 *
 * This renders like one `useSettingsStore((state) => state.field)` call per field read. Edge cases:
 * - A field is tracked from its first read for the life of the component, so a field read only
 *   in some renders keeps causing re-renders after that. Destructure at the top of the component.
 * - Reads come from the store's current state, so a field read for the first time is never stale.
 *   Reading through the returned object later (a handler, an effect) also starts tracking that
 *   field; use `store.getState()` there.
 * - Spreading the state (`...rest`, `{ ...state }`) reads, and so tracks, every field.
 * - An effect that reads a field and writes a new value to it loops, as the same selector would.
 * - `'key' in state` and `Object.keys(state)` miss keys added as `undefined` or removed.
 */
export function createTrackedStoreHook<State extends StoreState>(store: TrackableStore<State>) {
  return function useTrackedStore(): State {
    const [tracker] = useState(() => createReadTracker(store));
    const version = useSyncExternalStore(store.subscribe, tracker.getVersion);
    return tracker.getView(version);
  };
}

function createReadTracker<State extends StoreState>(
  store: TrackableStore<State>,
): ReadTracker<State> {
  const readKeys = new Set<PropertyKey>();
  let version = 0;
  let lastState = store.getState();
  let lastView: { version: number; view: State } | undefined;

  const hasReadKeyChanged = (previous: State, next: State) => {
    for (const key of readKeys) {
      if (!Object.is(Reflect.get(previous, key), Reflect.get(next, key))) return true;
    }
    return false;
  };

  const readOnly = (): never => {
    throw new TypeError(READ_ONLY_MESSAGE);
  };

  // The target stays empty: a Proxy over a frozen object (Immer freezes what it produces) must
  // return the target's own values, which would pin reads to the state at creation time.
  const createView = (): State =>
    // Every read goes through the traps, which answer from the store's current State.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    new Proxy(
      {},
      {
        get(_target, key) {
          readKeys.add(key);
          return Reflect.get(store.getState(), key);
        },
        has(_target, key) {
          readKeys.add(key);
          return Reflect.has(store.getState(), key);
        },
        // Listing keys tracks nothing by itself; spread and rest then read each value.
        ownKeys() {
          return Reflect.ownKeys(store.getState());
        },
        getOwnPropertyDescriptor(_target, key) {
          readKeys.add(key);
          const descriptor = Reflect.getOwnPropertyDescriptor(store.getState(), key);
          return descriptor && { ...descriptor, configurable: true };
        },
        set: readOnly,
        defineProperty: readOnly,
        deleteProperty: readOnly,
      },
    ) as State;

  return {
    // Called by React to decide whether to re-render: the version moves only when a read field
    // changed, so unrelated writes return the same snapshot and are skipped.
    getVersion() {
      const state = store.getState();
      if (state !== lastState && hasReadKeyChanged(lastState, state)) version += 1;
      lastState = state;
      return version;
    },
    // A new view per version, so React Compiler memoization keyed on it reruns after a change.
    getView(currentVersion) {
      if (lastView?.version !== currentVersion) {
        lastView = { version: currentVersion, view: createView() };
      }
      return lastView.view;
    },
  };
}
