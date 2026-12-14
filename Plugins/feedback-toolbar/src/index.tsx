/**
 * Feedback toolbar plugin (turboengine-extras Plugins/feedback-toolbar). Works in any app that has the turboengine `plugins`
 * module (plugin API 2): the app's name and folder come from `host.app`, so nothing here is tied to one app.
 *
 * While it is on and "Show the feedback toolbar" is ticked: the drawing toolbar (send a session to the feedback repo) and the
 * Record chip. Its page: the toolbar's settings and the notes board (Claude's marks, your marks, the mini view).
 */
import * as React from 'react';
import { toPng } from 'html-to-image';
import { useHostReact } from './react-shim.ts';
import { bindStorage, host, onSettings, readSettings, setHost } from './host.ts';
import type { PluginContext, PluginHost, TurboPlugin } from './hostTypes.ts';
import { PLUGIN_API } from './hostTypes.ts';
import { createFeedback } from './feedback.ts';
import { recorderChip } from './debugRec.ts';
import { ensureStyles } from './styles.ts';
import { SettingsCard } from './SettingsCard.tsx';
import { TodoBoard } from './TodoBoard.tsx';

export const VERSION = '2.0.0';

let fb: ReturnType<typeof createFeedback> | null = null;
let running = false;
let chip: ReturnType<typeof recorderChip> | null = null;
let navHooked = false;

function syncChip() {
  const want = running && readSettings().on;
  if (want && !chip) {
    const h = host();
    chip = recorderChip({ listen: h.debug.listen, settings: () => readSettings(), appSlug: h.app.slug, appName: h.app.name });
    document.body.append(chip.el);
  } else if (!want && chip) { chip.destroy(); chip = null; }
}

function activate(ctx: PluginContext) {
  bindStorage(ctx.storage);
  ensureStyles();
  running = true;
  const h = host();
  if (!fb) {
    const f = createFeedback({
      app: h.app.name,
      settings: () => { const s = readSettings(); return { enabled: running && s.on, repo: s.repo, token: s.token }; },
      context: () => h.app.appearance(),
      capture: (el) => toPng(el, { pixelRatio: 1, cacheBust: false }),
    });
    fb = f;
    onSettings(() => { f.refresh(); syncChip(); });
  }
  if (!navHooked) {
    // pins belong to a page: tell the toolbar when the app's page changes
    navHooked = true;
    addEventListener('popstate', () => fb?.pageChanged());
    const push = history.pushState.bind(history);
    history.pushState = (...a: Parameters<History['pushState']>) => { push(...a); fb?.pageChanged(); };
  }
  fb.refresh(); syncChip();
  return () => { running = false; fb?.refresh(); syncChip(); };
}

function Page({ ctx }: { ctx: PluginContext }) {
  bindStorage(ctx.storage);
  React.useEffect(() => { ensureStyles(); }, []);
  const { Section } = host().ui;
  return <>
    <Section title="Feedback toolbar"><SettingsCard /></Section>
    <Section title="Notes and marks">
      <p className="tfb-small tfb-muted">Every note you have sent, with Claude's mark (✅ done, 🟡 partly or not confirmed on a real device, ⬜ not done yet). Claude's marks cannot be changed here. Where Claude says a note is done or partly done, add your own mark: done, partly done or not actually done. When your mark disagrees, the next session looks at that note again. <span className="tfb-mono">Open page</span> shows the page in a small window with the look the note was made with; <span className="tfb-mono">Screenshot</span> shows the picture taken then, and Compare puts the two side by side.</p>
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
    description: 'Draw and write notes on the app and send them to a private repository; mark whether the work on each note is really done.',
    version: VERSION,
    api: PLUGIN_API,
    author: 'TurboNZL',
    activate,
    Page,
  };
}
