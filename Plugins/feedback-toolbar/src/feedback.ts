/**
 * Feedback toolbar. Off until the app's Settings switch turns it on. Pen and pin-with-a-note marks are kept per page; the
 * session is a draft in localStorage (survives a reload) until "Send" uploads it to a private GitHub repo.
 *
 *   const fb = createFeedback({ app: 'TurboMusic', settings: () => ({ enabled, repo, token }), capture });
 *   fb.refresh();   // call when the setting changes
 *
 * `capture` turns the page into a PNG data URL (apps pass html-to-image's `toPng`); without it the upload has notes and marks only.
 * The token is a fine-grained GitHub token with Contents: read and write on the feedback repo only. It is the owner's, kept on the device.
 */
import { emptySession, parseRepo, toBase64, uploadPlan, type Mark, type Session } from './feedbackPure.ts';

export interface FeedbackSettings {
  /** The toolbar is shown. */
  enabled: boolean;
  /** The drawing tools (Draw, Note, Select, Undo, Send, Discard) are on it; false leaves only the extra buttons. Default true. */
  draw?: boolean;
  repo: string;
  token: string;
}
/** A button an app or plugin adds to the toolbar (after the drawing tools). */
export interface ToolbarButton { label: string; title?: string; on: boolean; onClick: () => void; /** SVG path data (24x24, stroked) for the icon-only bar on a narrow screen; without one the label shows there too. */ icon?: string[] }
export interface FeedbackOptions {
  app: string;
  settings: () => FeedbackSettings;
  capture?: (el: HTMLElement) => Promise<string>;
  /** The page key for a mark (default: the path and query). */
  page?: () => string;
  /** Extra facts about how the app looks right now (look, colours, size); stored with the notes of each page. */
  context?: () => Record<string, string>;
  storageKey?: string;
  /** Extra buttons, read every time the toolbar is drawn (call `redrawBar()` when they change). */
  extra?: () => ToolbarButton[];
  /** Discard pressed with nothing to discard: the person is done with the toolbar (the app turns it off). */
  onClose?: () => void;
}

const css = `
:where(.fb-bar,.fb-pin,.fb-note,.fb-view,.fb-ov,.fb-hl,.fb-toast)[popover]{inset:auto;margin:0;border:0;padding:0;overflow:visible;color:inherit;background:transparent;width:auto;height:auto;max-width:none;max-height:none}
.fb-bar{position:fixed;z-index:2147483000;right:12px;bottom:84px;display:flex;gap:4px;padding:6px;border-radius:14px;background:rgba(20,20,26,.92);color:#fff;font:13px system-ui;box-shadow:0 6px 24px rgba(0,0,0,.45);align-items:center}
.fb-bar button{all:unset;cursor:pointer;padding:6px 10px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;gap:6px}.fb-bar .fb-ico{display:none;flex:none}.fb-bar button:hover,.fb-bar button[data-on=true]{background:rgba(255,255,255,.18)}
.fb-bar{user-select:none}.fb-bar .fb-grip{cursor:grab;padding:6px 4px;opacity:.6;touch-action:none;user-select:none}.fb-bar .fb-grip:active{cursor:grabbing}.fb-bar .fb-count{opacity:.7;padding:0 6px}.fb-ov{position:fixed;inset:0;z-index:2147482990;cursor:crosshair;touch-action:none}
.fb-pin{position:fixed;z-index:2147482995;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:#e5484d;color:#fff;font:700 12px/22px system-ui;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.5);cursor:pointer}
.fb-note{position:fixed;z-index:2147483001;width:240px;padding:8px;border-radius:12px;background:#1b1b22;color:#fff;box-shadow:0 8px 28px rgba(0,0,0,.5);font:13px system-ui}
.fb-note textarea{width:100%;box-sizing:border-box;height:70px;border-radius:8px;border:1px solid #444;background:#111;color:#fff;padding:6px;font:inherit}
.fb-note button{all:unset;cursor:pointer;padding:5px 10px;border-radius:8px;background:rgba(255,255,255,.15);margin:6px 6px 0 0}
.fb-view{position:fixed;inset:0;z-index:2147482980;pointer-events:none}
.fb-hl{position:fixed;z-index:2147482992;pointer-events:none;border:2px solid #4da3ff;background:rgba(77,163,255,.18);border-radius:4px;transition:all .06s}
.fb-toast{position:fixed;z-index:2147483002;left:50%;bottom:24px;transform:translateX(-50%);padding:8px 14px;border-radius:10px;background:#1b1b22;color:#fff;font:13px system-ui}
@media (max-width:700px){.fb-bar{flex-direction:column;right:8px;gap:2px;padding:4px;border-radius:12px}.fb-bar button{padding:8px;width:22px;height:22px}.fb-bar button[data-ico] .fb-lbl{display:none}.fb-bar .fb-ico{display:block}.fb-bar .fb-grip{padding:2px 0;text-align:center}.fb-bar .fb-count{padding:2px 0;text-align:center;font-size:12px}.fb-bar .fb-count .fb-lbl{display:none}}`;

/** Line icons for the narrow, icons-only bar (paths from Lucide, ISC licence). */
const ICONS: Record<string, string[]> = {
  draw: ['M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z', 'm15 5 4 4'],
  note: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', 'M12 7v6', 'M9 10h6'],
  select: ['M14 4.1 12 6', 'm5.1 8-2.9-.8', 'm6 12-1.9 2', 'M7.2 2.2 8 5.1', 'M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z'],
  undo: ['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11'],
  hide: ['M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49', 'M14.084 14.158a3 3 0 0 1-4.242-4.242', 'M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143', 'm2 2 20 20'],
  show: ['M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0', 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6'],
  send: ['M14.54 21.69a.5.5 0 0 0 .94-.03l6.5-19a.5.5 0 0 0-.64-.64l-19 6.5a.5.5 0 0 0-.03.94l7.93 3.18a2 2 0 0 1 1.11 1.11z', 'm21.85 2.15-10.94 10.93'],
  discard: ['M3 6h18', 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6', 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2'],
};
function icon(paths: string[]): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ class: 'fb-ico', width: '20', height: '20', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  for (const d of paths) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); svg.append(p); }
  return svg;
}
/** The element under a point, looking inside open shadow roots: `document.elementFromPoint` stops at a shadow host, so an app whose screens live in
 *  shadow roots would only ever offer the whole screen. */
function deepAt(x: number, y: number): Element | null {
  let t = document.elementFromPoint(x, y);
  for (let i = 0; i < 20 && t?.shadowRoot; i++) {
    const inner = t.shadowRoot.elementFromPoint(x, y);
    if (!inner || inner === t) break;
    t = inner;
  }
  return t;
}

/** Phones and tablets: no hover, so Select outlines on the first tap and marks on the second. */
const touchFirst = () => typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;

/**
 * Everything the toolbar draws goes in the browser's top layer (as a manual popover), which sits above every z-index and every
 * dialog or popover the app opens before it. When the app opens one later, ours are raised again so they stay on top.
 * Browsers without popovers fall back to the highest z-index.
 */
const TOP_ORDER = '.fb-view,.fb-ov,.fb-hl,.fb-pin,.fb-bar,.fb-note,.fb-toast';
const canTop = () => typeof HTMLElement !== 'undefined' && typeof (HTMLElement.prototype as { showPopover?: unknown }).showPopover === 'function';
function raise(e: HTMLElement) {
  if (!canTop() || !e.isConnected) return;
  const focused = e.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
  try {
    if (!e.hasAttribute('popover')) e.setAttribute('popover', 'manual');
    if (e.matches(':popover-open')) e.hidePopover();
    e.showPopover();
  } catch { /* stays a plain fixed element */ }
  focused?.focus();
}
export function lift(e: HTMLElement) { document.body.append(e); raise(e); }
let watching = false;
function keepOnTop() {
  if (watching || typeof MutationObserver === 'undefined' || !canTop()) return;
  watching = true;
  let queued = false;
  const again = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; document.querySelectorAll<HTMLElement>(TOP_ORDER).forEach(raise); }); };
  const foreign = (n: Node) => n instanceof HTMLElement && !n.closest(TOP_ORDER) && (n.matches('dialog[open], [popover]') || !!n.querySelector?.('dialog[open], [popover]'));
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes' ? foreign(m.target) : [...m.addedNodes].some(foreign)) { again(); return; }
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
  // an app popover opening (showPopover) changes no attribute: its toggle event does not bubble, so listen while it is captured
  document.addEventListener('toggle', (e) => { const t = e.target; if (t instanceof HTMLElement && !t.closest(TOP_ORDER) && (e as Event & { newState?: string }).newState === 'open') again(); }, true);
}

export function createFeedback(o: FeedbackOptions) {
  const key = o.storageKey ?? 'turbo.feedbackDraft';
  const page = o.page ?? (() => location.pathname + location.search);
  let session: Session = load();
  let bar: HTMLElement | null = null, overlay: HTMLCanvasElement | null = null, view: HTMLCanvasElement | null = null, mode: 'pen' | 'pin' | 'element' | null = null;
  let stopElement: (() => void) | null = null;
  const pins = new Map<Mark, HTMLElement>();

  function load(): Session { try { const s = JSON.parse(localStorage.getItem(key) ?? ''); if (s && s.app === o.app && Array.isArray(s.marks)) return s; } catch { /* none */ } return emptySession(o.app); }
  const save = () => { try { localStorage.setItem(key, JSON.stringify(session)); } catch { /* full */ } };
  const toast = (t: string) => { const d = document.createElement('div'); d.className = 'fb-toast'; d.textContent = t; lift(d); setTimeout(() => d.remove(), 3500); };
  const count = () => session.marks.length;

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; }

  function describe(target: Element | null): string | undefined {
    // nodeType, not instanceof: in a browser extension's isolated world `instanceof HTMLElement` can be false for the page's elements
    if (!target || target.nodeType !== 1) return undefined;
    const one = (t: Element) => {
      const id = t.id ? `#${t.id}` : '';
      const cls = typeof t.className === 'string' ? t.className.split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${c}`).join('') : '';
      return `${t.tagName.toLowerCase()}${id}${cls}`;
    };
    // inside a shadow root, name the screen (the shadow host) too
    const root = target.getRootNode() as ShadowRoot;
    return root && root.host ? `${one(root.host)} > ${one(target)}` : one(target);
  }

  /** The page's main scroller (the app's <main> when it scrolls, else the document). Marks keep its offsets so they move with the page. */
  const scroller = (): Element => { const m = document.querySelector('main'); return m && m.scrollHeight > m.clientHeight + 1 ? m : (document.scrollingElement ?? document.documentElement); };
  const scrollNow = () => { const s = scroller(); return { sx: s.scrollLeft, sy: s.scrollTop }; };
  /** How far a mark has to move to stay on what it was drawn on. */
  const shift = (m: Mark) => { const n = scrollNow(); return { dx: (m.sx ?? n.sx) - n.sx, dy: (m.sy ?? n.sy) - n.sy }; };
  let hideMarks = false;
  /** The persistent layer: saved pen strokes and element outlines of this page. */
  function sizeView() { if (!view) return; view.width = innerWidth; view.height = innerHeight; paintView(); }
  function paintView() {
    if (!view) return;
    const ctx = view.getContext('2d')!; ctx.clearRect(0, 0, view.width, view.height);
    paintMarks(ctx);
  }
  function paintMarks(ctx: CanvasRenderingContext2D) {
    ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#e5484d';
    if (hideMarks) return;
    for (const m of session.marks) {
      if (m.page !== page()) continue;
      const { dx, dy } = shift(m);
      if (m.kind === 'pen' && m.points) { ctx.beginPath(); m.points.forEach(([x, y], i) => (i ? ctx.lineTo(x + dx, y + dy) : ctx.moveTo(x + dx, y + dy))); ctx.stroke(); }
      if (m.kind === 'element' && m.rect) { ctx.save(); ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.strokeRect(m.rect[0] + dx, m.rect[1] + dy, m.rect[2], m.rect[3]); ctx.restore(); }
    }
  }
  /** Everything that shows the marks: pins, strokes, outlines and the bar's count. */
  function redraw() { drawPins(); paintView(); renderBar(); }

  function drawPins() {
    pins.forEach((e) => e.remove()); pins.clear();
    let n = 0;
    for (const m of session.marks) {
      if (m.page !== page()) continue;
      n++;
      if (m.kind === 'pin' || m.kind === 'element') {
        const { dx, dy } = shift(m);
        const p = el('div', 'fb-pin', String(n)); p.style.left = `${m.x! + dx}px`; p.style.top = `${m.y! + dy}px`; p.title = m.note ?? ''; if (hideMarks) p.style.display = 'none';
        p.onclick = () => editNote(m, p); lift(p); pins.set(m, p);
      }
    }
  }

  function editNote(m: Mark, anchor: HTMLElement) {
    const box = el('div', 'fb-note'); const ta = document.createElement('textarea'); ta.value = m.note ?? ''; ta.placeholder = 'What should change here?';
    const ok = el('button', '', 'Save'), del = el('button', '', 'Delete');
    box.append(ta, ok, del);
    const r = anchor.getBoundingClientRect(); box.style.left = `${Math.min(r.left, innerWidth - 256)}px`; box.style.top = `${Math.min(r.bottom + 8, innerHeight - 160)}px`;
    ok.onclick = () => { m.note = ta.value; save(); box.remove(); redraw(); };
    del.onclick = () => { session.marks = session.marks.filter((x) => x !== m); save(); box.remove(); redraw(); };
    lift(box); ta.focus();
  }

  function stopOverlay() { overlay?.remove(); overlay = null; stopElement?.(); stopElement = null; mode = null; renderBar(); }

  function startElement() {
    stopOverlay(); mode = 'element';
    const hl = el('div', 'fb-hl'); lift(hl);
    let target: Element | null = null;
    const isOurs = (t: Element | null) => !t || !!t.closest('.fb-bar, .fb-note, .fb-pin, .fb-hl');
    const pick = (x: number, y: number) => { const t = deepAt(x, y); return isOurs(t) ? null : t; };
    const outline = (t: Element | null) => {
      target = t;
      if (!t) { hl.style.display = 'none'; return; }
      const r = t.getBoundingClientRect(); hl.style.display = 'block';
      hl.style.left = `${r.left}px`; hl.style.top = `${r.top}px`; hl.style.width = `${r.width}px`; hl.style.height = `${r.height}px`;
    };
    hl.style.display = 'none';
    // a finger has no hover: moving it scrolls the page as usual, a tap outlines, a second tap on the outlined part marks it.
    // This runs on pointerup, not click, so a page that cancels or eats taps on its own controls cannot stop it.
    const move = (e: PointerEvent) => { if (e.pointerType === 'mouse') outline(pick(e.clientX, e.clientY)); };
    let down: { x: number; y: number } | null = null, tappedAt = 0;
    const swallow = (e: Event) => {
      const pe = e as PointerEvent;
      if (e.type === 'pointerdown' && pe.pointerType && pe.pointerType !== 'mouse') down = isOurs(e.target as Element) ? null : { x: pe.clientX, y: pe.clientY };
      if (isOurs(e.target as Element)) return;
      e.preventDefault(); e.stopPropagation();
      if (e.type !== 'pointerup' || !pe.pointerType || pe.pointerType === 'mouse' || !down) return;
      const moved = Math.hypot(pe.clientX - down.x, pe.clientY - down.y) > 12; down = null;
      if (moved) return; // a scroll
      tappedAt = performance.now();
      const t = pick(pe.clientX, pe.clientY); if (!t) return;
      if (t === target && hl.style.display !== 'none') choose(t); else outline(t);
    };
    const click = (e: MouseEvent) => {
      if (isOurs(e.target as Element)) return;
      e.preventDefault(); e.stopPropagation();
      if (performance.now() - tappedAt < 800) return; // the tap was handled on pointerup
      const t = pick(e.clientX, e.clientY) ?? target; if (t) choose(t);
    };
    const choose = (t: Element) => {
      const r = t.getBoundingClientRect();
      const mark: Mark = { kind: 'element', page: page(), x: Math.max(11, r.left), y: Math.max(11, r.top), rect: [r.left, r.top, r.width, r.height], note: '', element: describe(t), ...scrollNow() };
      session.marks.push(mark); save(); stopOverlay(); redraw(); marked();
      const p = pins.get(mark); if (p) editNote(mark, p);
    };
    if (touchFirst()) toast('Tap a part of the page to outline it, then tap it again to mark it.');
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') stopOverlay(); };
    document.addEventListener('pointermove', move, true);
    for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup']) document.addEventListener(t, swallow, true);
    document.addEventListener('click', click, true); document.addEventListener('keydown', key, true);
    stopElement = () => {
      hl.remove(); document.removeEventListener('pointermove', move, true);
      for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup']) document.removeEventListener(t, swallow, true);
      document.removeEventListener('click', click, true); document.removeEventListener('keydown', key, true);
    };
    renderBar();
  }

  function startOverlay(m: 'pen' | 'pin') {
    stopOverlay(); mode = m;
    const c = el('canvas', 'fb-ov'); c.width = innerWidth; c.height = innerHeight; lift(c); overlay = c; document.querySelectorAll<HTMLElement>('.fb-bar,.fb-note').forEach(raise);
    const ctx = c.getContext('2d')!; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#e5484d';
    let cur: [number, number][] | null = null;
    c.onpointerdown = (e) => {
      if (m === 'pin') {
        c.style.pointerEvents = 'none';
        const under = deepAt(e.clientX, e.clientY); c.style.pointerEvents = '';
        const mark: Mark = { kind: 'pin', page: page(), x: e.clientX, y: e.clientY, note: '', element: describe(under), ...scrollNow() };
        session.marks.push(mark); save(); stopOverlay(); redraw(); marked();
        const p = pins.get(mark); if (p) editNote(mark, p);
        return;
      }
      cur = [[e.clientX, e.clientY]]; c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(e.clientX, e.clientY);
    };
    c.onpointermove = (e) => { if (!cur) return; cur.push([e.clientX, e.clientY]); ctx.lineTo(e.clientX, e.clientY); ctx.stroke(); };
    c.onpointerup = () => {
      // The stroke joins the saved marks and is drawn by the persistent layer; the input canvas is wiped so Undo/Discard show at once.
      if (cur && cur.length > 1) { session.marks.push({ kind: 'pen', page: page(), points: cur.filter((_, i) => i % 2 === 0 || i === cur!.length - 1), ...scrollNow() }); save(); ctx.clearRect(0, 0, c.width, c.height); redraw(); marked(); }
      cur = null;
    };
    renderBar();
  }

  /** Draws saved pen strokes of this page onto a canvas; used for the screenshot overlay. */
  function strokesCanvas(): HTMLCanvasElement {
    const c = el('canvas', ''); c.width = innerWidth; c.height = innerHeight; paintMarks(c.getContext('2d')!);
    return c;
  }

  /** Remembers how the app looked when a mark was made on this page, and refreshes its screenshot a moment later (once any note box has closed). */
  let shotTimer: ReturnType<typeof setTimeout> | undefined;
  function marked() {
    const root = document.documentElement.dataset;
    (session.context ??= {})[page()] = { ...Object.fromEntries(Object.entries({ look: root.ui, glass: root.glass, layout: root.layout, theme: root.theme }).filter(([, v]) => v) as [string, string][]), ...(o.context?.() ?? {}), window: `${innerWidth}x${innerHeight} @${devicePixelRatio}x` };
    save();
    const pg = page(); clearTimeout(shotTimer); shotTimer = setTimeout(() => void shootPage(pg), 450);
  }

  async function shootPage(pg: string = page()) {
    if (!o.capture || pg !== page() || !session.marks.some((m) => m.page === pg)) return;
    try {
      const base = await o.capture(document.body);
      const img = new Image(); await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('image')); img.src = base; });
      const c = el('canvas', ''); c.width = img.naturalWidth || innerWidth; c.height = img.naturalHeight || innerHeight; const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const k = c.width / innerWidth; ctx.scale(k, k);
      ctx.drawImage(strokesCanvas(), 0, 0);
      let n = 0;
      for (const m of session.marks) if (m.page === page()) { n++; if (m.kind === 'pen') continue; ctx.fillStyle = '#e5484d'; ctx.beginPath(); ctx.arc(m.x!, m.y!, 11, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.fillText(String(n), m.x!, m.y! + 4); }
      const png = c.toDataURL('image/png');
      session.pages = session.pages.filter((p) => p.page !== pg); session.pages.push({ page: pg, png }); save();
    } catch { toast('Could not take a screenshot of this page; the notes are still saved.'); }
  }

  async function send() {
    const s = o.settings(); const r = parseRepo(s.repo);
    if (!r || !s.token) { toast('Set the feedback repository and token in Settings first.'); return; }
    await shootPage();
    const when = new Date(); const files = uploadPlan(session, when);
    try {
      for (const f of files) {
        const res = await fetch(`https://api.github.com/repos/${r.owner}/${r.repo}/contents/${f.path.split('/').map(encodeURIComponent).join('/')}`, {
          method: 'PUT', headers: { Authorization: `Bearer ${s.token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: `feedback: ${o.app} ${f.path.split('/')[1]}`, content: f.base64 ? f.content : toBase64(f.content) }),
        });
        if (!res.ok) {
          if (res.status === 404 || res.status === 403 || res.status === 401) throw new Error(`GitHub says ${res.status}. For a private repository that means the token cannot write to ${r.owner}/${r.repo}: make the token fine-grained, give it that repository with Contents: Read and write (or a classic token with the repo scope), and check the repository name in Settings.`);
          throw new Error(`${res.status} ${(await res.text()).slice(0, 120)}`);
        }
      }
      session = emptySession(o.app); save(); redraw(); toast('Feedback sent.');
    } catch (e) { toast(`Not sent (the draft is kept): ${(e as Error).message}`); }
  }

  /** Moves the bar to a left/top position kept inside the window. */
  function place(x: number, y: number) {
    if (!bar) return;
    const nx = Math.max(0, Math.min(innerWidth - bar.offsetWidth, x)), ny = Math.max(0, Math.min(innerHeight - bar.offsetHeight, y));
    Object.assign(bar.style, { left: `${nx}px`, top: `${ny}px`, right: 'auto', bottom: 'auto' });
  }
  function restoreBarPlace() {
    try { const v = JSON.parse(localStorage.getItem('feedback.bar') || 'null'); if (v && typeof v.x === 'number' && typeof v.y === 'number') place(v.x, v.y); } catch { /* default place */ }
  }

  function renderBar() {
    if (!bar) return;
    bar.textContent = '';
    const grip = el('span', 'fb-grip', '⠿'); grip.title = 'Drag to move the toolbar'; bar.append(grip);
    const b = (label: string, on: boolean, fn: () => void, title?: string, ico?: string[]) => {
      const x = el('button', ''); x.dataset.on = String(on); x.onclick = fn; x.title = title ?? label; x.setAttribute('aria-label', label);
      if (ico) { x.dataset.ico = ''; x.append(icon(ico)); }
      x.append(el('span', 'fb-lbl', label)); bar!.append(x);
    };
    const extras = o.extra?.() ?? [];
    if (o.settings().draw === false) { for (const x of extras) b(x.label, x.on, x.onClick, x.title, x.icon); if (bar.style.left) place(bar.offsetLeft, bar.offsetTop); return; }
    b('Draw', mode === 'pen', () => (mode === 'pen' ? stopOverlay() : startOverlay('pen')), undefined, ICONS.draw);
    b('Note', mode === 'pin', () => (mode === 'pin' ? stopOverlay() : startOverlay('pin')), undefined, ICONS.note);
    b('Select', mode === 'element', () => (mode === 'element' ? stopOverlay() : startElement()), touchFirst() ? 'Select: tap a part of the page to outline it, tap it again to mark it' : undefined, ICONS.select);
    b('Undo', false, () => { const i = session.marks.map((m) => m.page).lastIndexOf(page()); if (i < 0) return; session.marks.splice(i, 1); save(); redraw(); }, undefined, ICONS.undo);
    b(hideMarks ? 'Show marks' : 'Hide marks', hideMarks, () => { hideMarks = !hideMarks; drawPins(); paintView(); renderBar(); }, 'Hide the pins, strokes and outlines for a moment to see the page under them (they stay in the draft)', hideMarks ? ICONS.show : ICONS.hide);
    const cnt = el('span', 'fb-count', String(count())); cnt.append(el('span', 'fb-lbl', ` mark${count() === 1 ? '' : 's'}`)); cnt.title = `${count()} mark${count() === 1 ? '' : 's'}`; bar.append(cnt);
    b('Send', false, () => void send(), undefined, ICONS.send);
    b('Discard', false, () => { if (!count()) { stopOverlay(); o.onClose?.(); return; } if (confirm('Throw away this feedback draft?')) { stopOverlay(); session = emptySession(o.app); save(); redraw(); } }, count() ? undefined : 'Nothing to discard: close the toolbar', ICONS.discard);
    for (const x of extras) b(x.label, x.on, x.onClick, x.title, x.icon);
    if (bar.style.left) place(bar.offsetLeft, bar.offsetTop);
  }

  // pressing the toolbar must not count as a press outside the page's own menus and popovers (they listen on the window and would close before you can pick them): by then the toolbar's own handlers have run, so the press stops at the document
  document.addEventListener('mousedown', (e) => { if ((e.target as Element | null)?.closest?.('.fb-bar, .fb-note, .fb-pin')) e.stopPropagation(); });

  function refresh() {
    let created = false;
    const on = o.settings().enabled;
    if (on && !bar) {
      const st = el('style', ''); st.id = 'fb-style'; st.textContent = css; document.head.append(st);
      bar = el('div', 'fb-bar'); lift(bar); created = true; keepOnTop();
      // the grip is redrawn with the buttons, so the drag lives on the bar itself
      bar.onpointerdown = (e) => {
        if (!(e.target as Element).closest(".fb-grip")) return; e.preventDefault();
        const r = bar!.getBoundingClientRect(); const dx = e.clientX - r.left, dy = e.clientY - r.top; bar!.setPointerCapture(e.pointerId);
        bar!.onpointermove = (m) => place(m.clientX - dx, m.clientY - dy);
        bar!.onpointerup = () => { bar!.onpointermove = null; bar!.onpointerup = null; try { localStorage.setItem('feedback.bar', JSON.stringify({ x: bar!.offsetLeft, y: bar!.offsetTop })); } catch { /* not saved */ } };
      };
      view = el('canvas', 'fb-view'); lift(view); raise(bar); sizeView(); drawPins();
    }
    if (on && o.settings().draw === false && mode) stopOverlay();
    if (!on && bar) { stopOverlay(); bar.remove(); bar = null; view?.remove(); view = null; pins.forEach((e) => e.remove()); pins.clear(); document.getElementById('fb-style')?.remove(); }
    renderBar();
    // the saved place is applied once the buttons are in, so the whole bar is kept inside the window (an empty bar measured
    // a few pixels wide, so a bar saved near the right edge used to end up almost entirely off the screen)
    if (created) restoreBarPlace();
  }
  const onNav = () => { if (bar) { drawPins(); paintView(); } };
  // marks move with the page as it scrolls (any scroller; one redraw per frame)
  let scrollQueued = false;
  if (typeof document !== 'undefined') document.addEventListener('scroll', () => { if (!bar || scrollQueued) return; scrollQueued = true; requestAnimationFrame(() => { scrollQueued = false; drawPins(); paintView(); }); }, { capture: true, passive: true });
  if (typeof window !== 'undefined') { window.addEventListener('popstate', onNav); window.addEventListener('resize', () => { sizeView(); if (bar && bar.style.left) place(bar.offsetLeft, bar.offsetTop); }); window.addEventListener('hashchange', onNav); }
  return { refresh, send, session: () => session, pageChanged: onNav, redrawBar: renderBar };
}
