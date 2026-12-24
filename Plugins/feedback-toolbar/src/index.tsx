/**
 * Feedback toolbar plugin (turboengine-extras Plugins/feedback-toolbar). Works in any app that has the turboengine `plugins`
 * module (plugin API 2): the app's name and folder come from `host.app`, so nothing here is tied to one app.
 *
 * Two switches on its page: the drawing toolbar, and the Record button (a button on the same toolbar; the toolbar shows for it
 * alone when the drawing tools are off). What a recording records is set by a recipe file (recordRecipe.ts).
 */
import * as React from 'react';
import { toPng, getFontEmbedCSS } from 'html-to-image';
import { useHostReact } from './react-shim.ts';
import { bindStorage, host, onSettings, readSettings, setHost, storage, writeSettings } from './host.ts';
import type { PluginContext, PluginHost, TurboPlugin } from './hostTypes.ts';
import { PLUGIN_API } from './hostTypes.ts';
import { createFeedback } from './feedback.ts';
import * as rec from './recorder.ts';
import { currentRecipe, updateRecipe } from './recipeStore.ts';
import { ensureStyles } from './styles.ts';
import { SettingsCard } from './SettingsCard.tsx';
import { RecordingsPanel, recordingsChanged } from './Recordings.tsx';
import { TodoBoard } from './TodoBoard.tsx';
import { useSettings } from './useSettings.ts';
import { VERSION } from './version.ts';

export { VERSION };

let fb: ReturnType<typeof createFeedback> | null = null;
let running = false;
let navHooked = false;
let tick = 0;
let toast: (t: string) => void = () => undefined;

const where = (): rec.Where => { const s = readSettings(); const h = host(); return { repo: s.repo, token: s.token, slug: h.app.slug, app: h.app.name }; };

/** Sends a finished recording; one that cannot be sent is kept on this device (the plugin page lists it). */
async function finish(r: rec.Recording) {
  r.app = host().app.name;
  fb?.redrawBar();
  try { await rec.send(where(), r); toast('Recording sent to the feedback repository.'); }
  catch (e) { const st = storage(); if (st) rec.keep(st, r); toast(`Recording kept on this device (not sent: ${(e as Error).message}).`); }
  recordingsChanged();
}

async function toggleRecording() {
  if (rec.recording()) { clearInterval(tick); const r = rec.stop('you'); if (r) await finish(r); return; }
  const slug = host().app.slug;
  // the newest recipe, if it can be read quickly; otherwise the last good one
  const got = await Promise.race([updateRecipe(slug), new Promise<null>((res) => setTimeout(() => res(null), 2500))]);
  const kept = got ? got.kept : currentRecipe(slug);
  rec.start(kept.recipe, kept.source, host().debug.listen, (r) => { clearInterval(tick); void finish(r); });
  clearInterval(tick); tick = window.setInterval(() => fb?.redrawBar(), 1000);
  fb?.redrawBar();
}

const recordLabel = () => { const s = rec.elapsed(); return rec.recording() ? `■ Stop ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '● Record'; };

/**
 * The screenshot after a mark. html-to-image copies every element with its computed style and inlines every font file and picture as
 * base64, which froze the page for seconds on a long list (every thumbnail fetched again, every web font of the theme re-encoded on each
 * mark). Now: only elements that touch the window are copied (the shot is the window anyway), the toolbar's own pins and strokes are left
 * out (they are drawn on top afterwards), and the font CSS is worked out once per look and reused.
 */
let fontCss: { key: string; css: Promise<string> } | null = null;
const inView = (n: HTMLElement) => {
  if (n.nodeType !== 1) return true;
  if (n.classList?.length && [...n.classList].some((c) => c.startsWith('fb-'))) return false;
  const r = n.getBoundingClientRect();
  if (!r.width && !r.height) return true; // display: contents and the like: its children decide
  return r.bottom >= 0 && r.right >= 0 && r.top <= innerHeight && r.left <= innerWidth;
};
/** A picture with no file (an empty `src` reads as the page's own address) made the whole shot fail: it was fetched as an image and got a web page. */
const drawable = (n: HTMLElement) => !(n instanceof HTMLImageElement && !(n.complete && n.naturalWidth > 0));
/** html-to-image does not see into shadow roots. The ones on screen (an app's player drawn over its page) are drawn as layers of their own. */
function shadowLayers(el: HTMLElement): { root: HTMLElement; rect: DOMRect }[] {
  const out: { root: HTMLElement; rect: DOMRect }[] = [];
  for (const n of el.querySelectorAll<HTMLElement>('*')) {
    if (!n.shadowRoot) continue;
    const rect = n.getBoundingClientRect();
    if (rect.width * rect.height < innerWidth * innerHeight * 0.02 || !inView(n) || getComputedStyle(n).visibility === 'hidden') continue;
    const root = [...n.shadowRoot.children].find((c): c is HTMLElement => c instanceof HTMLElement && !/^(STYLE|LINK|SCRIPT)$/.test(c.tagName));
    if (root) out.push({ root, rect });
  }
  return out;
}
const picture = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = src; });
async function capture(el: HTMLElement): Promise<string> {
  const own = await host().app.capture?.().catch(() => null); // the app can do it better (a native window, video included)
  if (own) return own;
  const d = document.documentElement.dataset, key = `${d.ui}|${d.theme}|${d.glass}`;
  if (fontCss?.key !== key) fontCss = { key, css: getFontEmbedCSS(el).catch(() => '') };
  const opts = { pixelRatio: 1, cacheBust: false, filter: (n: HTMLElement) => inView(n) && drawable(n), imagePlaceholder: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', fontEmbedCSS: await fontCss.css };
  const layers = shadowLayers(el);
  if (!layers.length) return toPng(el, opts);
  const c = document.createElement('canvas'); c.width = innerWidth; c.height = innerHeight; const g = c.getContext('2d')!;
  try { g.drawImage(await picture(await toPng(el, opts)), 0, 0); } catch (e) { console.warn('[feedback] page under the player not drawn', e); }
  for (const l of layers) g.drawImage(await picture(await toPng(l.root, opts)), l.rect.left, l.rect.top);
  return c.toDataURL('image/png');
}

function activate(ctx: PluginContext) {
  bindStorage(ctx.storage);
  ensureStyles();
  toast = ctx.toast;
  running = true;
  const h = host();
  if (!fb) {
    const f = createFeedback({
      app: h.app.name,
      settings: () => { const s = readSettings(); return { enabled: running && (s.on || s.rec), draw: s.on, repo: s.repo, token: s.token }; },
      context: () => h.app.appearance(),
      capture,
      extra: () => (readSettings().rec || rec.recording() ? [{ label: recordLabel(), on: rec.recording(), onClick: () => void toggleRecording(), title: rec.recording() ? 'Stop and send the recording' : 'Record what the page does (as the recording recipe asks) while you reproduce a problem', icon: ['M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18', 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6'] }] : []),
      // Discard with nothing to discard turns the toolbar off (a recording that is running keeps its button)
      onClose: () => writeSettings(rec.recording() ? { on: false } : { on: false, rec: false }),
    });
    fb = f;
    onSettings(() => { f.refresh(); });
  }
  if (!navHooked) {
    // pins belong to a page: tell the toolbar when the app's page changes
    navHooked = true;
    addEventListener('popstate', () => fb?.pageChanged());
    const push = history.pushState.bind(history);
    history.pushState = (...a: Parameters<History['pushState']>) => { push(...a); fb?.pageChanged(); };
  }
  fb.refresh();
  writeSettings({}); // the plugin page redraws (its "not running" line goes)
  return () => {
    running = false;
    if (rec.recording()) { clearInterval(tick); const r = rec.stop('you'); if (r) void finish(r); }
    fb?.refresh();
    writeSettings({});
  };
}

function Page({ ctx }: { ctx: PluginContext }) {
  bindStorage(ctx.storage);
  toast = ctx.toast;
  React.useEffect(() => { ensureStyles(); }, []);
  const { Section } = host().ui;
  const s = useSettings();
  const app = host().app;
  return <>
    <p className="tfb-small tfb-muted tfb-mono" data-testid="versions">Plugin {VERSION} · {app.name} {app.version ? `build ${app.version.replace(/^v/, 'v')}` : 'build: not reported here (open the app, not a browser tab, to stamp your marks)'}</p>
    <Section title="Feedback toolbar">
      {(s.on || s.rec) && !running && <p className="tfb-warn" role="status">The toolbar is not running, so it cannot show yet. Switch this plugin off and on again with the switch at the top of this page{' '}(after downloading a new version the old one stops and the new one only starts then, or when the app restarts).</p>}
      <SettingsCard />
    </Section>
    <Section title="Recordings"><RecordingsPanel ctx={ctx} /></Section>
    <Section title="Notes and marks">
      <p className="tfb-small tfb-muted">Every note you have sent, one card each, with Claude's mark (✅ Done, 🟡 Partly done, ⬜ Not done). Your notes and Claude's marks cannot be changed here. Where Claude says a note is done or partly done, add your own mark: ✅ Done, 🟡 Partly done, ⬜ Not done or 🚫 Irrelevant; when it disagrees, the next session looks at that note again. "Waiting for your mark" is what needs you, "In progress" is what Claude still has to do, "Finished" is what you closed. Add a follow-up to say more about any note. <span className="tfb-mono">Open page</span> shows the page in a small window with the look the note was made with; <span className="tfb-mono">Screenshot</span> shows the picture taken then, and Compare puts the two side by side.</p>
      <TodoBoard ctx={ctx} />
    </Section>
  </>;
}

/** The module's default export: the app calls it once with its host. */
export default function load(h: PluginHost): TurboPlugin {
  useHostReact(h.React);
  setHost(h);
  return {
    id: 'feedback',
    name: 'Feedback toolbar',
    description: 'Draw and write notes on the app, record what a page does, and mark whether the work on each note is really done.',
    version: VERSION,
    api: PLUGIN_API,
    author: 'TurboNZL',
    activate,
    Page,
  };
}
