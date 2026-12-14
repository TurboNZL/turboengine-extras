import * as React from 'react';
import { onSettings, readSettings, type FbSettings } from './host.ts';

/** The plugin's settings, re-read whenever they change. */
export function useSettings(): FbSettings {
  const [, bump] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => onSettings(bump), []);
  return readSettings();
}
