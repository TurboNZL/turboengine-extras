/**
 * The plugin never ships its own React: the app hands its copy over (`host.React`) when the plugin is loaded. The build points
 * every `import ... from 'react'` here, and these bindings are filled in by `useHostReact` before anything renders, so hooks and
 * elements belong to the app's React. Nothing here may run React at module load time.
 */
import type * as R from 'react';

export let createElement: typeof R.createElement;
export let Fragment: typeof R.Fragment;
export let useState: typeof R.useState;
export let useEffect: typeof R.useEffect;
export let useLayoutEffect: typeof R.useLayoutEffect;
export let useMemo: typeof R.useMemo;
export let useCallback: typeof R.useCallback;
export let useRef: typeof R.useRef;
export let useReducer: typeof R.useReducer;
export let useSyncExternalStore: typeof R.useSyncExternalStore;

export function useHostReact(r: typeof R) {
  createElement = r.createElement; Fragment = r.Fragment;
  useState = r.useState; useEffect = r.useEffect; useLayoutEffect = r.useLayoutEffect; useMemo = r.useMemo;
  useCallback = r.useCallback; useRef = r.useRef; useReducer = r.useReducer; useSyncExternalStore = r.useSyncExternalStore;
}
