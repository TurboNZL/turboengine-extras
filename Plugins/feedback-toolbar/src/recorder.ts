/**
 * The recorder: a ring buffer of what the page did while you reproduce a problem, as the recipe asks (recordRecipe.ts). No video,
 * no page text. A finished recording is sent to the feedback repository (`<app>/debug-<time>/recording.json`); if that fails it is
 * kept on this device until you send or delete it from the plugin page.
 */
import { describe, keepCrumb, keyName, probeState, watchState, type RecordRecipe } from './recordRecipe.ts';
import { parseRepo } from './feedbackPure.ts';
import { deleteFile, getText, listDir, putText, GitHubError } from './github.ts';

export interface Ev { t: number; k: string; d?: unknown }
export interface Recording {
  /** The folder name: debug-YYYY-MM-DD-HHMMSS. */
  id: string;
  app: string;
  startedAt: string;
  seconds: number;
  recipe: { version: number; note?: string; source: string };
  /** Your words about what you were doing (editable on the plugin page). */
  note: string;
  /** Why it stopped: you, or the recipe's time or size limit. */
  stopped: 'you' | 'time' | 'size';
  events: Ev[];
}

let buf: Ev[] = [];
let on = false;
let t0 = 0;
let startedAt = '';
let recipe: RecordRecipe | null = null;
let source = '';
let cleanup: Array<() => void> = [];
let onAutoStop: ((r: Recording) => void) | null = null;
let full = false;

export const recording = () => on;
export const elapsed = () => (on ? Math.round((performance.now() - t0) / 1000) : 0);

function note(k: string, d?: unknown) {
  if (!on || !recipe) return;
  buf.push({ t: Math.round(performance.now() - t0), k, ...(d === undefined ? {} : { d }) });
  if (buf.length > recipe.maxEvents) { buf.splice(0, buf.length - recipe.maxEvents); full = true; }
}

const r1 = (n: number) => Math.round(n * 10) / 10;
function pointer(e: { clientX: number; clientY: number }, k: string, extra?: Record<string, unknown>, withWatch = false) {
  const hit = document.elementFromPoint(e.clientX, e.clientY);
  note(k, { x: r1(e.clientX), y: r1(e.clientY), hit: describe(hit), hitPe: hit ? getComputedStyle(hit).pointerEvents : '', ...extra, ...(withWatch && recipe ? { watch: watchState(recipe) } : {}) });
}

const folder = (d: Date) => { const p = (n: number) => String(n).padStart(2, '0'); return `debug-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

/** Starts recording with this recipe. `listen` is the app's breadcrumb feed (host.debug.listen); `autoStop` gets the recording when a limit ends it. */
export function start(r: RecordRecipe, from: string, listen: (fn: (k: string, d?: unknown) => void) => () => void, autoStop: (rec: Recording) => void) {
  if (on) return;
  buf = []; full = false; t0 = performance.now(); startedAt = new Date().toISOString(); on = true; recipe = r; source = from; onAutoStop = autoStop;
  const has = (k: (typeof r.events)[number]) => r.events.includes(k);
  note('start', { path: location.pathname, size: [innerWidth, innerHeight], dpr: devicePixelRatio, ua: navigator.userAgent, ...(r.probes.length ? { probes: probeState(r, location.pathname) } : {}) });
  const add = <T extends Event>(t: EventTarget, name: string, fn: (e: T) => void) => {
    t.addEventListener(name, fn as EventListener, true); cleanup.push(() => t.removeEventListener(name, fn as EventListener, true));
  };
  if (has('pointer')) {
    let lastMove = 0;
    add<PointerEvent>(document, 'pointerdown', (e) => pointer(e, 'pdown', { type: e.pointerType, id: e.pointerId }, true));
    add<PointerEvent>(document, 'pointermove', (e) => { if (e.buttons === 0 && e.pointerType === 'mouse') return; const n = performance.now(); if (n - lastMove < r.moveEveryMs) return; lastMove = n; pointer(e, 'pmove', { type: e.pointerType }); });
    add<PointerEvent>(document, 'pointerup', (e) => pointer(e, 'pup', { type: e.pointerType }, true));
    add<PointerEvent>(document, 'pointercancel', (e) => pointer(e, 'pcancel', { type: e.pointerType }));
  }
  if (has('click')) add<MouseEvent>(document, 'click', (e) => pointer(e, 'click', undefined, true));
  if (has('touch')) {
    add<TouchEvent>(document, 'touchstart', (e) => { const t = e.touches[0]; if (t) pointer(t, 'tstart', { n: e.touches.length }); });
    add<TouchEvent>(document, 'touchend', (e) => { const t = e.changedTouches[0]; if (t) pointer(t, 'tend'); });
    add<TouchEvent>(document, 'touchcancel', () => note('tcancel'));
  }
  if (has('keys')) add<KeyboardEvent>(document, 'keydown', (e) => note('key', { key: keyName(e.key), ...(e.ctrlKey || e.metaKey || e.altKey ? { mod: true } : {}), target: describe(e.target as Element | null) }));
  if (has('scroll')) { let last = 0; add<Event>(document, 'scroll', (e) => { const n = performance.now(); if (n - last < r.moveEveryMs * 3) return; last = n; const el = e.target instanceof Element ? e.target : document.scrollingElement; note('scroll', { el: describe(el), y: el ? Math.round(el.scrollTop) : 0 }); }); }
  if (has('visibility')) add<Event>(document, 'visibilitychange', () => note('visibility', document.visibilityState));
  if (has('resize')) add<Event>(window, 'resize', () => note('resize', [innerWidth, innerHeight]));
  if (has('errors')) {
    add<ErrorEvent>(window, 'error', (e) => note('error', { msg: String(e.message).slice(0, 300), at: `${e.filename}:${e.lineno}` }));
    add<PromiseRejectionEvent>(window, 'unhandledrejection', (e) => note('rejection', String(e.reason).slice(0, 300)));
    const ce = console.error.bind(console); console.error = (...a: unknown[]) => { note('console.error', a.map((x) => String(x)).join(' ').slice(0, 300)); ce(...a); };
    cleanup.push(() => { console.error = ce; });
  }
  if (has('nav')) {
    let path = location.pathname + location.search;
    const check = () => { const p = location.pathname + location.search; if (p === path) return; path = p; note('nav', { path: location.pathname, ...(r.probes.length ? { probes: probeState(r, location.pathname) } : {}) }); };
    add<Event>(window, 'popstate', check);
    const t = window.setInterval(check, 300); cleanup.push(() => clearInterval(t));
  }
  if (has('breadcrumbs')) cleanup.push(listen((k, d) => { if (keepCrumb(r, k)) note(`app:${k}`, d); }));
  if (r.snapEveryMs > 0 && (r.watch.length || r.probes.length)) {
    const t = window.setInterval(() => {
      const w = watchState(r); const any = Object.values(w).some((x) => x.length);
      if (any || r.probes.length) note('snap', { ...(any ? { watch: w } : {}), ...(r.probes.length ? { probes: probeState(r, location.pathname) } : {}) });
    }, r.snapEveryMs);
    cleanup.push(() => clearInterval(t));
  }
  const limit = window.setTimeout(() => { const rec = stop('time'); if (rec) onAutoStop?.(rec); }, r.maxSeconds * 1000);
  cleanup.push(() => clearTimeout(limit));
}

export function stop(why: Recording['stopped'] = 'you'): Recording | null {
  if (!on || !recipe) return null;
  note('stop', { why: full && why === 'you' ? 'you (oldest events dropped: the recipe size limit was reached)' : why });
  on = false; cleanup.forEach((f) => f()); cleanup = [];
  const rec: Recording = {
    id: folder(new Date(startedAt)), app: '', startedAt, seconds: Math.round((performance.now() - t0) / 1000),
    recipe: { version: recipe.version, ...(recipe.note ? { note: recipe.note } : {}), source }, note: '', stopped: full && why === 'you' ? 'size' : why, events: buf,
  };
  buf = []; recipe = null;
  return rec;
}

// ---- keeping and sending ----

export interface Store { get<T>(k: string, fb: T): T; set(k: string, v: unknown): void }
const UNSENT = 'unsent';
export const unsent = (s: Store): Recording[] => s.get<Recording[]>(UNSENT, []);
export function keep(s: Store, r: Recording) {
  const list = [r, ...unsent(s).filter((x) => x.id !== r.id)];
  // localStorage is small: keep at most four, and drop the oldest when it will not fit
  for (let n = Math.min(list.length, 4); n > 0; n--) { try { s.set(UNSENT, list.slice(0, n)); return; } catch { /* too big */ } }
}
export const forget = (s: Store, id: string) => s.set(UNSENT, unsent(s).filter((x) => x.id !== id));

export interface Where { repo: string; token: string; slug: string; app: string }
const need = (w: Where) => { const r = parseRepo(w.repo); if (!r || !w.token) throw new Error('Set the feedback repository and token on the plugin page first.'); return r; };

export async function send(w: Where, rec: Recording): Promise<string> {
  const r = need(w);
  const path = `${w.slug}/${rec.id}/recording.json`;
  await putText(r.owner, r.repo, path, JSON.stringify({ ...rec, app: rec.app || w.app }), undefined, `debug recording: ${w.app} ${rec.id}`, w.token);
  return path;
}

export interface SentRef { id: string; path: string }
/** Recordings in the feedback repository, newest first. */
export async function listSent(w: Where): Promise<SentRef[]> {
  const r = need(w);
  const top = await listDir(r.owner, r.repo, w.slug, w.token);
  return top.filter((e) => e.type === 'dir' && /^debug-\d{4}-\d{2}-\d{2}-\d{6}$/.test(e.name)).map((e) => ({ id: e.name, path: `${w.slug}/${e.name}/recording.json` })).sort((a, b) => b.id.localeCompare(a.id));
}

export async function loadSent(w: Where, ref: SentRef): Promise<{ rec: Partial<Recording>; sha: string }> {
  const r = need(w);
  const f = await getText(r.owner, r.repo, ref.path, w.token);
  return { rec: JSON.parse(f.text) as Partial<Recording>, sha: f.sha };
}

export async function saveNote(w: Where, ref: SentRef, noteText: string): Promise<void> {
  const r = need(w);
  for (let attempt = 0; ; attempt++) {
    const cur = await loadSent(w, ref);
    try { await putText(r.owner, r.repo, ref.path, JSON.stringify({ ...cur.rec, note: noteText }), cur.sha, `debug recording: note on ${ref.id}`, w.token); return; }
    catch (e) { if (e instanceof GitHubError && e.status === 409 && attempt < 2) continue; throw e; }
  }
}

export async function remove(w: Where, ref: SentRef): Promise<void> {
  const r = need(w);
  const files = await listDir(r.owner, r.repo, `${w.slug}/${ref.id}`, w.token);
  for (const f of files) if (f.type === 'file' && f.sha) await deleteFile(r.owner, r.repo, f.path, f.sha, `debug recording: delete ${ref.id}`, w.token);
}

/** A short summary of a recording for the list. */
export function summary(rec: Partial<Recording>): string {
  const ev = rec.events ?? [];
  const kinds = new Map<string, number>();
  for (const e of ev) { const k = e.k.startsWith('app:') ? 'app' : e.k; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  const top = [...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${n} ${k}`).join(', ');
  const len = rec.seconds ?? 0;
  return `${Math.floor(len / 60)}:${String(len % 60).padStart(2, '0')} long · ${ev.length} events${top ? ` (${top})` : ''} · recipe v${rec.recipe?.version ?? '?'}${rec.stopped && rec.stopped !== 'you' ? ` · stopped by the ${rec.stopped} limit` : ''}`;
}
