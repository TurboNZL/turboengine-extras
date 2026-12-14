import { toBase64, parseRepo } from './feedbackPure.ts';

/**
 * Low-quality debug recorder: a ring buffer of what the page did behind the scenes (pointer/touch events with a hit test, the
 * state of every element the app marked `data-debug-watch`, the app's own breadcrumbs through `host.debug`, errors). No video;
 * small enough to send as one JSON file.
 */
interface Ev { t: number; k: string; d?: unknown }
const MAX = 4000;
let buf: Ev[] = [];
let on = false;
let t0 = 0;
let cleanup: Array<() => void> = [];

const r1 = (n: number) => Math.round(n * 10) / 10;
function desc(el: Element | null): string {
  if (!el) return 'null';
  let s = el.tagName.toLowerCase();
  if (el.id) s += '#' + el.id;
  const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
  if (c) s += '.' + c;
  return s;
}

export const recording = () => on;

export function note(k: string, d?: unknown) {
  if (!on) return;
  buf.push({ t: Math.round(performance.now() - t0), k, d });
  if (buf.length > MAX) buf.splice(0, buf.length - MAX);
}

/** Elements the app asked to be watched: where they are and how they are drawn. */
function watched() {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-debug-watch]')).slice(0, 12).map((c) => {
    const cs = getComputedStyle(c); const b = c.getBoundingClientRect();
    return { w: c.dataset.debugWatch, r: [r1(b.x), r1(b.y), r1(b.width), r1(b.height)], pe: cs.pointerEvents, op: cs.opacity, tf: cs.transform === 'none' ? '' : cs.transform.slice(0, 60), z: cs.zIndex, flung: c.dataset.flung ?? '', anim: cs.animationName };
  });
}

function pointer(e: PointerEvent | MouseEvent | Touch, k: string, extra?: Record<string, unknown>) {
  const x = e.clientX; const y = e.clientY;
  const hit = document.elementFromPoint(x, y);
  const w = hit?.closest<HTMLElement>('[data-debug-watch]');
  note(k, { x: r1(x), y: r1(y), hit: desc(hit), inWatched: w?.dataset.debugWatch ?? '', hitPe: hit ? getComputedStyle(hit).pointerEvents : '', ...extra });
}

/** Starts recording. `listen` is the app's breadcrumb feed (host.debug.listen). */
export function start(listen: (fn: (k: string, d?: unknown) => void) => () => void) {
  if (on) return;
  buf = []; t0 = performance.now(); on = true;
  note('start', { url: location.pathname + location.search, ua: navigator.userAgent, size: [innerWidth, innerHeight], dpr: devicePixelRatio });
  const add = <T extends Event>(t: EventTarget, name: string, fn: (e: T) => void) => {
    t.addEventListener(name, fn as EventListener, true); cleanup.push(() => t.removeEventListener(name, fn as EventListener, true));
  };
  let lastMove = 0;
  add<PointerEvent>(document, 'pointerdown', (e) => pointer(e, 'pdown', { type: e.pointerType, id: e.pointerId, watched: watched() }));
  add<PointerEvent>(document, 'pointermove', (e) => { if (e.buttons === 0 && e.pointerType === 'mouse') return; const n = performance.now(); if (n - lastMove < 60) return; lastMove = n; pointer(e, 'pmove', { type: e.pointerType }); });
  add<PointerEvent>(document, 'pointerup', (e) => pointer(e, 'pup', { type: e.pointerType, watched: watched() }));
  add<PointerEvent>(document, 'pointercancel', (e) => pointer(e, 'pcancel', { type: e.pointerType }));
  add<MouseEvent>(document, 'click', (e) => pointer(e, 'click', { watched: watched() }));
  add<TouchEvent>(document, 'touchstart', (e) => { const t = e.touches[0]; if (t) pointer(t, 'tstart', { n: e.touches.length }); });
  add<TouchEvent>(document, 'touchend', (e) => { const t = e.changedTouches[0]; if (t) pointer(t, 'tend'); });
  add<TouchEvent>(document, 'touchcancel', () => note('tcancel'));
  add<Event>(document, 'visibilitychange', () => note('visibility', document.visibilityState));
  add<ErrorEvent>(window, 'error', (e) => note('error', { msg: e.message, at: `${e.filename}:${e.lineno}` }));
  add<PromiseRejectionEvent>(window, 'unhandledrejection', (e) => note('rejection', String(e.reason).slice(0, 300)));
  add<Event>(window, 'popstate', () => note('nav', location.pathname));
  const ce = console.error.bind(console); console.error = (...a: unknown[]) => { note('console.error', a.map((x) => String(x)).join(' ').slice(0, 300)); ce(...a); };
  cleanup.push(() => { console.error = ce; });
  cleanup.push(listen((k, d) => note(k, d)));
  // a slow heartbeat: what the watched elements look like when nothing is happening
  const timer = window.setInterval(() => { if (document.querySelector('[data-debug-watch]')) note('snap', { watched: watched() }); }, 1000);
  cleanup.push(() => clearInterval(timer));
}

export function stop() {
  if (!on) return;
  note('stop');
  on = false; cleanup.forEach((f) => f()); cleanup = [];
}

export const dump = () => ({ startedAt: new Date(Date.now() - (performance.now() - t0)).toISOString(), events: buf });

export async function send(settings: { repo: string; token: string }, appSlug: string, appName: string): Promise<string> {
  const r = parseRepo(settings.repo);
  if (!r || !settings.token) throw new Error('Set the feedback repository and token on the plugin page first.');
  const d = new Date(); const p = (n: number) => String(n).padStart(2, '0');
  const dir = `${appSlug}/debug-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  const res = await fetch(`https://api.github.com/repos/${r.owner}/${r.repo}/contents/${dir}/recording.json`, {
    method: 'PUT', headers: { Authorization: `Bearer ${settings.token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: `debug recording: ${appName} ${dir}`, content: toBase64(JSON.stringify(dump())) }),
  });
  if (!res.ok) throw new Error(`GitHub says ${res.status}. ${(await res.text()).slice(0, 120)}`);
  return dir;
}

/** The small Record / Stop and send chip in the top-left corner, shown while the toolbar is. */
export function recorderChip(opts: { listen: (fn: (k: string, d?: unknown) => void) => () => void; settings: () => { repo: string; token: string }; appSlug: string; appName: string }) {
  const wrap = document.createElement('div');
  wrap.dataset.feedback = ''; wrap.className = 'tfb-rec';
  const btn = document.createElement('button'); btn.className = 'btn tfb-rec-btn'; btn.type = 'button';
  const msg = document.createElement('span'); msg.className = 'tfb-rec-msg'; msg.hidden = true;
  wrap.append(btn, msg);
  const draw = () => { btn.textContent = on ? '■ Stop and send' : '● Record'; btn.setAttribute('aria-pressed', String(on)); btn.title = on ? 'Stop recording and send it to the feedback repository' : 'Record what the page does (taps, the app\'s own notes, errors) while you reproduce a problem'; };
  const say = (t: string) => { msg.textContent = t; msg.hidden = !t; };
  btn.addEventListener('click', async () => {
    if (!on) { start(opts.listen); draw(); say(''); return; }
    stop(); draw(); say('Sending…');
    try { say(`Sent: ${await send(opts.settings(), opts.appSlug, opts.appName)}`); } catch (e) { say(`Not sent: ${(e as Error).message}`); }
    setTimeout(() => say(''), 6000);
  });
  draw();
  return { el: wrap, destroy: () => { stop(); wrap.remove(); } };
}
