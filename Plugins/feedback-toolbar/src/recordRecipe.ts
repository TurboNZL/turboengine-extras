/**
 * What a recording records is decided by a recipe, a JSON file the app's sessions can change without any build (the same idea as
 * TurboViewer's diagnostics reports, turboengine module `diagnostics-recipe`, whose probes a recipe may also carry). It lives by
 * default in the feedback repository at `<app>/recording-recipe.json`; the plugin fetches it when a recording starts (and from the
 * Update button) and falls back to the last good copy, then to `DEFAULT_RECIPE`.
 *
 * A recipe is data, never code. Nothing recorded carries page text: elements are described by tag, id and up to three class
 * names, attributes only when their value is a short token, keys only as named keys (a letter typed is recorded as "char").
 */
import { MEASURES, validateRecipe, runRecipe, safeValue, type RecipeProbe } from './diagRecipe.ts';

export const EVENT_KINDS = ['pointer', 'touch', 'click', 'keys', 'scroll', 'nav', 'visibility', 'errors', 'breadcrumbs', 'resize'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export interface WatchRule {
  /** Name in the recording. */
  id: string;
  /** Which elements (at most `max` of them). */
  selector: string;
  /** Computed style properties to read. */
  props?: string[];
  /** Attributes to read (data-*, aria-pressed/expanded/selected/hidden/current/checked/disabled); only short token values are kept. */
  attrs?: string[];
  /** Read the element's box. */
  rect?: boolean;
  max?: number;
}

export interface RecordRecipe {
  version: number;
  note?: string;
  events: EventKind[];
  /** At most one pointer-move event per this many ms. */
  moveEveryMs: number;
  /** A snapshot of the watched elements every this many ms (0 = only around presses). */
  snapEveryMs: number;
  /** The ring buffer's size. */
  maxEvents: number;
  /** A recording stops by itself after this long. */
  maxSeconds: number;
  /** Keep only the app's breadcrumbs whose kind starts with one of these (empty = all). */
  breadcrumbs: string[];
  /** Elements to describe around every press and in each snapshot. */
  watch: WatchRule[];
  /** Diagnostics probes run at the start, after every page change and with each snapshot. `pages` are the first part of the path ('home' for /). */
  probes: RecipeProbe[];
}

export const DEFAULT_RECIPE: RecordRecipe = {
  version: 1,
  note: 'Built-in default: presses, touches, keys by name, page changes, errors, the app breadcrumbs, and elements marked data-debug-watch.',
  events: ['pointer', 'touch', 'click', 'keys', 'nav', 'visibility', 'errors', 'breadcrumbs', 'resize'],
  moveEveryMs: 60, snapEveryMs: 1000, maxEvents: 4000, maxSeconds: 600, breadcrumbs: [],
  watch: [{ id: 'watched', selector: '[data-debug-watch]', props: ['pointer-events', 'opacity', 'transform', 'z-index', 'animation-name'], attrs: ['data-debug-watch', 'data-flung', 'data-selected'], rect: true, max: 12 }],
  probes: [],
};

const ID = /^[a-z][a-zA-Z0-9-]{0,40}$/;
const PROP = /^[a-z-]{3,30}$/;
const ATTR = /^(data-[a-z0-9-]{1,40}|aria-(pressed|expanded|selected|hidden|current|checked|disabled|busy)|role|disabled|hidden|open)$/;
const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);

/** A usable recipe, or null. Unknown fields, event kinds, attributes and measures are dropped, numbers kept within limits. */
export function validateRecordRecipe(raw: unknown): RecordRecipe | null {
  const r = raw as Partial<RecordRecipe> | null;
  if (!r || typeof r !== 'object' || !Number.isInteger(r.version)) return null;
  const events = Array.isArray(r.events) ? r.events.filter((e): e is EventKind => EVENT_KINDS.includes(e as EventKind)) : DEFAULT_RECIPE.events;
  const watch: WatchRule[] = [];
  for (const w of (Array.isArray(r.watch) ? r.watch : []).slice(0, 12) as Partial<WatchRule>[]) {
    if (!w || typeof w.id !== 'string' || !ID.test(w.id) || typeof w.selector !== 'string' || !w.selector || w.selector.length > 300) continue;
    if (typeof document !== 'undefined') { try { document.createDocumentFragment().querySelector(w.selector); } catch { continue; } }
    watch.push({
      id: w.id, selector: w.selector, rect: w.rect !== false, max: clamp(w.max, 1, 40, 12),
      props: Array.isArray(w.props) ? w.props.filter((p): p is string => typeof p === 'string' && PROP.test(p)).slice(0, 12) : [],
      attrs: Array.isArray(w.attrs) ? w.attrs.filter((a): a is string => typeof a === 'string' && ATTR.test(a)).slice(0, 12) : [],
    });
  }
  // probes: the diagnostics recipe's own checks, with page names taken from the probes themselves
  const rawProbes = Array.isArray(r.probes) ? (r.probes as RecipeProbe[]) : [];
  const pages = [...new Set(rawProbes.flatMap((p) => (Array.isArray(p?.pages) ? p.pages : [])).filter((x): x is string => typeof x === 'string' && /^[a-z0-9-]{1,30}$/.test(x)))];
  const diag = validateRecipe({ version: r.version, probes: rawProbes.filter((p) => p && p.measure !== 'shape' && MEASURES.includes(p.measure)) }, { pages });
  return {
    version: r.version as number,
    ...(typeof r.note === 'string' ? { note: r.note.slice(0, 300) } : {}),
    events,
    moveEveryMs: clamp(r.moveEveryMs, 16, 2000, DEFAULT_RECIPE.moveEveryMs),
    snapEveryMs: r.snapEveryMs === 0 ? 0 : clamp(r.snapEveryMs, 250, 30000, DEFAULT_RECIPE.snapEveryMs),
    maxEvents: clamp(r.maxEvents, 200, 20000, DEFAULT_RECIPE.maxEvents),
    maxSeconds: clamp(r.maxSeconds, 10, 3600, DEFAULT_RECIPE.maxSeconds),
    breadcrumbs: Array.isArray(r.breadcrumbs) ? r.breadcrumbs.filter((b): b is string => typeof b === 'string' && /^[a-zA-Z0-9:._-]{1,40}$/.test(b)).slice(0, 20) : [],
    watch,
    probes: diag?.probes ?? [],
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const TOKEN = /^[a-zA-Z0-9_.:%#()+-]{0,40}$/;

/** An element as `tag#id.class.class` (never its text). */
export function describe(el: Element | null): string {
  if (!el) return 'null';
  let s = el.tagName.toLowerCase();
  if (el.id && /^[a-zA-Z][\w-]{0,40}$/.test(el.id)) s += '#' + el.id;
  const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter((x) => /^[\w:[\].%/#-]{1,60}$/.test(x)).slice(0, 3).join('.') : '';
  if (c) s += '.' + c;
  return s;
}

/** The watched elements, as the recipe asks. */
export function watchState(recipe: RecordRecipe, doc: Document = document): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  for (const w of recipe.watch) {
    let list: Element[] = [];
    try { list = [...doc.querySelectorAll(w.selector)].slice(0, w.max ?? 12); } catch { continue; }
    out[w.id] = list.map((el) => {
      const o: Record<string, unknown> = { el: describe(el) };
      if (w.rect) { const b = el.getBoundingClientRect(); o.r = [r1(b.x), r1(b.y), r1(b.width), r1(b.height)]; }
      if (w.props?.length) { const cs = doc.defaultView!.getComputedStyle(el); for (const p of w.props) { const v = cs.getPropertyValue(p).trim(); o[p] = v.length <= 80 && !/["'<>]/.test(v) ? v : 'other'; } }
      for (const a of w.attrs ?? []) { const v = el.getAttribute(a); if (v !== null) o[a] = TOKEN.test(v) ? v : 'text'; }
      return o;
    });
  }
  return out;
}

/** The first part of the path, the "kind of page" probes are tied to ('home' for /). */
export const pageKind = (path: string) => (path.split(/[/?#]/).filter(Boolean)[0] ?? 'home').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30) || 'home';

/** Runs the recipe's probes on this page, as report-safe text values. */
export function probeState(recipe: RecordRecipe, path: string, doc: Document = document): Record<string, string> {
  if (!recipe.probes.length) return {};
  const res = runRecipe({ version: recipe.version, probes: recipe.probes }, pageKind(path), doc);
  return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, safeValue(v)]));
}

const NAMED_KEY = /^(Escape|Enter|Tab|Backspace|Delete|Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|F\d{1,2}| |Shift|Control|Alt|Meta)$/;
/** A key as recorded: named keys by name, everything typed as "char". */
export const keyName = (key: string) => (key === ' ' ? 'Space' : NAMED_KEY.test(key) ? key : 'char');

export const keepCrumb = (recipe: RecordRecipe, kind: string) => !recipe.breadcrumbs.length || recipe.breadcrumbs.some((b) => kind.startsWith(b));

/** Where the recipe is read from: `Owner/Repo/path/to/file.json`. */
export function parseRecipeSource(v: string): { owner: string; repo: string; path: string } | null {
  const m = /^\s*([\w.-]+)\/([\w.-]+)\/([\w./-]+\.json)\s*$/.exec(v);
  if (!m || m[3].split('/').includes('..')) return null;
  return { owner: m[1], repo: m[2], path: m[3] };
}
export const defaultRecipeSource = (feedbackRepo: string, slug: string) => `${feedbackRepo.replace(/\/+$/, '')}/${slug}/recording-recipe.json`;
