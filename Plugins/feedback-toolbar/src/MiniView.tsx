/**
 * The small window a note's page opens in. Three ways to look at it:
 * - Live: the page as it is now, in this app, drawn with the look the note was made with (the app's embed mode; your own saved
 *   look is not touched). You can use it.
 * - Screenshot: the picture the toolbar took when the note was made (your marks are drawn in it).
 * - Compare: both on top of each other with a slider; the live page cannot be used while comparing.
 */
import * as React from 'react';
import { host } from './host.ts';
import { getBlob } from './github.ts';
import { Icon } from './icons.tsx';
import { getText } from './github.ts';
import { MARK_WORDS } from './boardPure.ts';
import { parseContext, parseWindow, type Note } from './notesDoc.ts';
import type { PluginContext } from './hostTypes.ts';

export type MiniMode = 'live' | 'shot' | 'compare';
export interface MiniTarget { page: string; context: string; image: string | null; sessionPath: string; mode: MiniMode; note?: Note }

/** Where the note was left, from the session's annotations.json (the n-th mark of that page), in page pixels. */
type Spot = { x: number; y: number } | { rect: [number, number, number, number] } | null;
function spotOf(json: string, page: string, n: number): Spot {
  try {
    const j = JSON.parse(json) as { marks?: { page: string; kind: string; x?: number; y?: number; rect?: [number, number, number, number] }[] };
    const m = (j.marks ?? []).filter((x) => x.page === page)[n - 1];
    if (!m) return null;
    if (m.rect && m.rect.length === 4) return { rect: m.rect };
    if (typeof m.x === 'number' && typeof m.y === 'number') return { x: m.x, y: m.y };
  } catch { /* no spot */ }
  return null;
}

/**
 * The window frame the app draws itself (theme-drawn title bar, `.bt-wf`, turboengine window-frame module) exists only in the
 * top window, so the page inside the mini view has none and sits higher than in the screenshot. A copy is put in the same place
 * inside the preview (picture only: its buttons do nothing and it never drags the real window).
 */
function addFrame(frame: HTMLIFrameElement): () => void {
  const mine = document.querySelector<HTMLElement>('.bt-wf');
  const parent = mine?.parentElement;
  if (!mine || !parent) return () => undefined;
  const sel = [...parent.classList].map((c) => `.${CSS.escape(c)}`).join('') || parent.tagName.toLowerCase();
  let obs: MutationObserver | null = null;
  const place = () => {
    const doc = frame.contentDocument; if (!doc) return false;
    if (doc.querySelector('.bt-wf')) return true;
    const host = doc.querySelector(sel); if (!host) return false;
    const copy = mine.cloneNode(true) as HTMLElement;
    copy.dataset.feedbackCopy = '';
    for (const el of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) { el.style.setProperty('-webkit-app-region', 'no-drag'); el.removeAttribute('id'); }
    copy.style.pointerEvents = 'none';
    host.insertBefore(copy, host.firstChild);
    return true;
  };
  const onLoad = () => {
    obs?.disconnect();
    const doc = frame.contentDocument; if (!doc) return;
    if (place()) return;
    obs = new MutationObserver(() => { if (place()) obs?.disconnect(); });
    obs.observe(doc.documentElement, { childList: true, subtree: true });
    setTimeout(() => obs?.disconnect(), 15000);
  };
  frame.addEventListener('load', onLoad);
  if (frame.contentDocument?.readyState === 'complete') onLoad();
  return () => { frame.removeEventListener('load', onLoad); obs?.disconnect(); };
}

export function MiniView({ target, repo, token, ctx, onClose }: { target: MiniTarget; repo: { owner: string; repo: string }; token: string; ctx: PluginContext; onClose: () => void }) {
  const [mode, setMode] = React.useState<MiniMode>(target.mode);
  const [split, setSplit] = React.useState(50);
  const [big, setBig] = React.useState<boolean>(() => ctx.storage.get('miniBig', false));
  const [shot, setShot] = React.useState<string | null>(null);
  const [shotErr, setShotErr] = React.useState<string | null>(null);
  const [liveOnce, setLiveOnce] = React.useState(target.mode !== 'shot');
  const stageRef = React.useRef<HTMLDivElement>(null);
  const frameRef = React.useRef<HTMLIFrameElement>(null);
  const hasFrame = !!document.querySelector('.bt-wf');
  const [spot, setSpot] = React.useState<Spot>(null);
  const [stageW, setStageW] = React.useState(0);

  React.useEffect(() => { setMode(target.mode); if (target.mode !== 'shot') setLiveOnce(true); }, [target]);
  React.useEffect(() => { if (mode !== 'shot') setLiveOnce(true); }, [mode]);
  React.useEffect(() => ctx.storage.set('miniBig', big), [big, ctx]);

  const look = React.useMemo(() => parseContext(target.context), [target.context]);
  const win = parseWindow(look.window) ?? { w: Math.max(360, innerWidth), h: Math.max(480, innerHeight) };
  const preview = React.useMemo(() => host().app.preview(target.page, look), [target.page, look]);

  // the screenshot is only fetched once it is wanted
  React.useEffect(() => {
    if (!target.image || mode === 'live' || shot) return;
    let live = true; let url: string | null = null;
    getBlob(repo.owner, repo.repo, `${target.sessionPath}/${target.image}`, token)
      .then((b) => { url = URL.createObjectURL(b); if (live) setShot(url); else URL.revokeObjectURL(url); })
      .catch((e) => { if (live) setShotErr((e as Error).message); });
    return () => { live = false; };
  }, [mode, target.image, target.sessionPath, repo.owner, repo.repo, token, shot]);
  React.useEffect(() => () => { if (shot) URL.revokeObjectURL(shot); }, [shot]);
  React.useEffect(() => { setShot(null); setShotErr(null); }, [target.sessionPath, target.image]);

  // where the note was left
  React.useEffect(() => {
    setSpot(null);
    if (!target.note) return;
    let live = true;
    getText(repo.owner, repo.repo, `${target.sessionPath}/annotations.json`, token).then((f) => { if (live) setSpot(spotOf(f.text, target.page, target.note!.n)); }).catch(() => undefined);
    return () => { live = false; };
  }, [target.sessionPath, target.page, target.note, repo.owner, repo.repo, token]);

  React.useEffect(() => { const f = frameRef.current; return f && hasFrame ? addFrame(f) : undefined; }, [liveOnce, hasFrame, preview.url]);

  React.useLayoutEffect(() => {
    const el = stageRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setStageW(el.clientWidth));
    ro.observe(el); setStageW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  React.useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onClose]);

  const scale = stageW ? stageW / win.w : 0;
  const stageH = Math.round(win.h * scale);
  const showLive = mode !== 'shot';
  const showShot = mode !== 'live';
  const modes: { id: MiniMode; label: string; icon: 'live' | 'image' | 'compare'; off?: boolean }[] = [
    { id: 'live', label: 'Live page', icon: 'live' },
    { id: 'shot', label: 'Screenshot', icon: 'image', off: !target.image },
    { id: 'compare', label: 'Compare', icon: 'compare', off: !target.image },
  ];

  const node = <div className="tfb-mini card" data-feedback="" data-size={big ? 'big' : 'small'} role="dialog" aria-label={`The page ${target.page}`}>
    <header>
      <span className="tfb-title" title={target.page}>{target.page}</span>
      <button className="btn btn-ghost tfb-tight" onClick={() => setBig((b) => !b)} title={big ? 'Make the window smaller' : 'Make the window bigger'}>{big ? 'Smaller' : 'Bigger'}</button>
      <button className="btn btn-ghost tfb-tight" onClick={() => { ctx.navigate(target.page); onClose(); }} title="Leave this page and go to the real one"><Icon name="go" size={14} />Go there</button>
      <button className="btn btn-ghost tfb-tight" onClick={onClose} aria-label="Close"><Icon name="x" size={14} /></button>
    </header>
    <div className="tfb-row">
      <div className="tfb-seg" role="tablist" aria-label="What to show">
        {modes.map((m) => <button key={m.id} role="tab" aria-selected={mode === m.id} disabled={m.off} title={m.off ? 'This page has no screenshot' : undefined}
          className={`btn ${mode === m.id ? 'btn-accent' : ''}`} onClick={() => setMode(m.id)}><Icon name={m.icon} size={13} />{m.label}</button>)}
      </div>
      {mode === 'compare' && <span className="tfb-small tfb-muted">Left: now. Right: when the note was made.</span>}
    </div>
    {target.note && <div className="tfb-mini-note">
      <p className="tfb-small tfb-muted">Note {target.note.n} · Claude: {MARK_WORDS[target.note.mark]}{target.note.owner ? ` · You: ${target.note.owner}` : ''}{spot ? ' · the ring shows where it was left' : ''}</p>
      <p className="tfb-note-text">{target.note.text}</p>
      {target.note.followups.map((f, i) => <p key={i} className="tfb-small"><span className="tfb-muted">{f.who === 'owner' ? 'You' : 'Claude'}{f.date ? `, ${f.date}` : ''}:</span> <span className="tfb-pre">{f.text}</span></p>)}
    </div>}
    {preview.notes.length > 0 && showLive && <p className="tfb-small tfb-muted">{preview.notes.join(' ')}</p>}
    {showShot && shotErr && <p className="tfb-small" style={{ color: 'hsl(var(--bad))' }}>Could not load the screenshot: {shotErr}</p>}
    <div ref={stageRef} className="tfb-stage" style={{ height: stageH || 240 }}>
      {scale > 0 && <div className="tfb-inner" style={{ width: win.w, height: win.h, transform: `scale(${scale})` }}>
        {liveOnce && <iframe ref={frameRef} src={preview.url} title={`Live: ${target.page}`} style={{ visibility: showLive ? 'visible' : 'hidden', pointerEvents: mode === 'live' ? 'auto' : 'none' }} />}
        {showShot && shot && <div className="tfb-layer" style={{ clipPath: mode === 'compare' ? `inset(0 0 0 ${split}%)` : undefined, background: 'hsl(var(--bg))' }}><img src={shot} alt={`Screenshot of ${target.page} when the note was made`} /></div>}
        {showShot && !shot && !shotErr && <p className="tfb-tag" style={{ left: 8 }}>Loading the screenshot…</p>}
        {spot && ('rect' in spot
          ? <div className="tfb-spot tfb-spot-rect" style={{ left: spot.rect[0], top: spot.rect[1], width: spot.rect[2], height: spot.rect[3], ['--s' as string]: 1 / (scale || 1) }} />
          : <div className="tfb-spot" style={{ left: spot.x, top: spot.y, ['--s' as string]: 1 / (scale || 1) }} />)}
      </div>}
      {mode === 'compare' && shot && <>
        <div className="tfb-split" style={{ left: `${split}%` }} />
        <span className="tfb-tag" style={{ left: 6 }}>Now</span>
        <span className="tfb-tag" style={{ right: 6 }}>Then</span>
      </>}
    </div>
    {mode === 'compare' && <input className="tfb-range bt-range" type="range" min={0} max={100} step={0.5} value={split} onChange={(e) => setSplit(Number(e.target.value))} aria-label="Where the two pictures meet" />}
    {showLive && <p className="tfb-small tfb-muted">Shown at the window size the note was made at ({win.w} x {win.h}), scaled to fit.</p>}
  </div>;
  return host().ReactDOM.createPortal(node, document.body);
}
