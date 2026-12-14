/** The host handed over at load time (one per page load). */
import type { PluginContext, PluginHost } from './hostTypes.ts';

let h: PluginHost | null = null;
export const setHost = (x: PluginHost) => { h = x; };
export const host = (): PluginHost => { if (!h) throw new Error('feedback plugin used before it was loaded'); return h; };

/** Settings of this plugin, kept in the app's per-plugin storage (`turbo.plugin.feedback.*`). */
export interface FbSettings {
  /** The drawing toolbar. */
  on: boolean;
  /** The Record button (on the toolbar; the toolbar shows for it alone when the drawing tools are off). */
  rec: boolean;
  repo: string;
  token: string;
  /** Where the recording recipe is read from (Owner/Repo/path.json); '' = `<feedback repo>/<app>/recording-recipe.json`. */
  recipe: string;
}
export const DEFAULT_REPO = 'TurboNZL/turbofeedback';

let store: PluginContext['storage'] | null = null;
const subs = new Set<() => void>();
export const bindStorage = (s: PluginContext['storage']) => { store ??= s; };
export const readSettings = (): FbSettings => ({
  on: store?.get('on', false) ?? false,
  rec: store?.get('rec', false) ?? false,
  recipe: store?.get('recipe', '') ?? '',
  repo: store?.get('repo', DEFAULT_REPO) || DEFAULT_REPO,
  token: store?.get('token', '') ?? '',
});
export function writeSettings(patch: Partial<FbSettings>) {
  for (const [k, v] of Object.entries(patch)) store?.set(k, v);
  for (const f of subs) f();
}
export const onSettings = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const storage = () => store;
