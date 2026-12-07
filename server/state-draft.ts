import type { AppState } from "./types.js";

/**
 * A transaction starts with immutable collections. Clone a collection only when
 * the callback accesses it; direct nested edits and db.update both work without
 * exposing the committed snapshot. Unaccessed collections keep their identity.
 */
export function createStateDraft(before: AppState): { state: AppState; finish: () => AppState } {
  const values = new Map<string, unknown>();
  const state = {} as AppState;
  for (const key of Object.keys(before)) {
    Object.defineProperty(state, key, {
      enumerable: true,
      configurable: true,
      get() {
        if (!values.has(key)) values.set(key, structuredClone(before[key]));
        return values.get(key);
      },
      set(value: unknown) { values.set(key, value); },
    });
  }
  return {
    state,
    finish: () => {
      const result: Record<string, unknown> = {};
      for (const key of Object.keys(state)) {
        const property = Object.getOwnPropertyDescriptor(state, key);
        result[key] = property?.get
          ? (values.has(key) ? values.get(key) : before[key])
          : state[key];
      }
      return result as AppState;
    },
  };
}
