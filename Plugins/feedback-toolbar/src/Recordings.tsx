/**
 * Recordings on the plugin page: what a recording records (the recipe, and where it comes from), recordings kept on this device
 * because they could not be sent, and the ones in the feedback repository (details, your note, download, delete).
 */
import * as React from 'react';
import { host, readSettings, storage, writeSettings } from './host.ts';
import { useSettings } from './useSettings.ts';
import type { PluginContext } from './hostTypes.ts';
import * as rec from './recorder.ts';
import { currentRecipe, recipeSource, updateRecipe } from './recipeStore.ts';
import { defaultRecipeSource } from './recordRecipe.ts';
import { Icon } from './icons.tsx';

const subs = new Set<() => void>();
export const recordingsChanged = () => { for (const f of subs) f(); };

const when = (id: string) => { const m = /^debug-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(id); return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}` : id; };

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function RecordingsPanel({ ctx }: { ctx: PluginContext }) {
  const s = useSettings();
  const app = host().app;
  const [, bump] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => { subs.add(bump); return () => { subs.delete(bump); }; }, []);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [showRecipe, setShowRecipe] = React.useState(false);
  const [sent, setSent] = React.useState<rec.SentRef[] | null>(null);
  const [sentErr, setSentErr] = React.useState<string | null>(null);
  const w: rec.Where = { repo: s.repo, token: s.token, slug: app.slug, app: app.name };
  const kept = currentRecipe(app.slug);
  const local = storage() ? rec.unsent(storage()!) : [];

  const loadSent = React.useCallback(async () => {
    if (!s.repo || !s.token) return;
    setSentErr(null);
    try { setSent(await rec.listSent({ repo: s.repo, token: s.token, slug: app.slug, app: app.name })); } catch (e) { setSentErr((e as Error).message); }
  }, [s.repo, s.token, app.slug, app.name]);
  React.useEffect(() => { void loadSent(); }, [loadSent]);
  React.useEffect(() => { const f = () => void loadSent(); subs.add(f); return () => { subs.delete(f); }; }, [loadSent]);

  async function update() {
    setBusy(true); setMsg(null);
    const r = await updateRecipe(app.slug);
    setBusy(false); bump();
    setMsg(r.ok ? (r.changed ? `Updated: recordings now use recipe v${r.kept.recipe.version}${r.kept.source === 'built in' ? ' (built in: no recipe file yet)' : ''}.` : 'The recipe has not changed.') : r.message);
  }

  async function sendLocal(r: rec.Recording) {
    try { await rec.send(w, r); rec.forget(storage()!, r.id); ctx.toast('Recording sent.'); recordingsChanged(); }
    catch (e) { setMsg(`Not sent: ${(e as Error).message}`); }
  }

  const rc = kept.recipe;
  return <div className="tfb-stack">
    <div className="tfb-stack">
      <p className="tfb-small">What a recording records is set by a recipe file, so it can be changed without updating the app. Now: <b>recipe v{rc.version}</b> <span className="tfb-muted">({kept.source === 'built in' ? 'built in' : `from ${kept.source}`}{kept.at ? `, read ${new Date(kept.at).toLocaleString()}` : ''})</span>.</p>
      {rc.note && <p className="tfb-small tfb-muted">{rc.note}</p>}
      <div className="tfb-row">
        <button className="btn" onClick={() => void update()} disabled={busy}><Icon name="refresh" />{busy ? 'Reading…' : 'Update what recordings record'}</button>
        <button className="btn btn-ghost" onClick={() => setShowRecipe((v) => !v)} aria-expanded={showRecipe}>{showRecipe ? 'Hide the details' : 'Show what is recorded'}</button>
      </div>
      {showRecipe && <div className="tfb-small tfb-muted tfb-stack">
        <p>Events: {rc.events.join(', ') || 'none'}. Pointer moves at most every {rc.moveEveryMs} ms; snapshots {rc.snapEveryMs ? `every ${rc.snapEveryMs} ms` : 'only around presses'}; at most {rc.maxEvents} events and {Math.round(rc.maxSeconds / 60)} minutes.{rc.breadcrumbs.length ? ` App breadcrumbs starting with: ${rc.breadcrumbs.join(', ')}.` : ''}</p>
        {rc.watch.length > 0 && <p>Watched elements: {rc.watch.map((x) => `${x.id} (${x.selector}${x.props?.length ? `; ${x.props.join(', ')}` : ''})`).join(' · ')}</p>}
        {rc.probes.length > 0 && <p>Checks: {rc.probes.map((p) => `${p.id} (${p.measure}${p.pages?.length ? ` on ${p.pages.join(', ')}` : ''})`).join(' · ')}</p>}
        <p>Never recorded: page text, what you type (a letter is just "char"), pictures.</p>
        <label className="tfb-label"><span>Recipe file (Owner/Repo/path.json)</span>
          <input className="input tfb-full tfb-mono" value={s.recipe} onChange={(e) => writeSettings({ recipe: e.target.value.trim() })} placeholder={defaultRecipeSource(readSettings().repo, app.slug)} spellCheck={false} autoCapitalize="off" /></label>
        <p>Read from {recipeSource(app.slug)} with the token above. If the file does not exist, the built-in recipe is used.</p>
      </div>}
    </div>
    {msg && <p className="tfb-small tfb-muted" role="status" aria-live="polite">{msg}</p>}

    {local.length > 0 && <div className="tfb-stack">
      <h3 className="tfb-h3">On this device, not sent yet</h3>
      {local.map((r) => <div key={r.id} className="tfb-page tfb-stack">
        <div className="tfb-row"><span className="tfb-mono tfb-small" style={{ flex: '1 1 auto' }}>{when(r.id)}</span>
          <button className="btn tfb-tight" onClick={() => void sendLocal(r)}><Icon name="send" size={13} />Send</button>
          <button className="btn btn-ghost tfb-tight" onClick={() => download(`${r.id}.json`, r)}>Download</button>
          <button className="btn btn-ghost tfb-tight" onClick={() => { if (confirm('Delete this recording from this device?')) { rec.forget(storage()!, r.id); bump(); } }}>Delete</button></div>
        <p className="tfb-small tfb-muted">{rec.summary(r)}</p>
        <input className="input tfb-full" value={r.note} placeholder="What were you doing? (optional)" aria-label="Your note on this recording"
          onChange={(e) => { const st = storage()!; st.set('unsent', rec.unsent(st).map((x) => (x.id === r.id ? { ...x, note: e.target.value } : x))); bump(); }} />
      </div>)}
    </div>}

    <div className="tfb-stack">
      <div className="tfb-row"><h3 className="tfb-h3" style={{ flex: '1 1 auto' }}>In the feedback repository</h3><button className="btn btn-ghost tfb-tight" onClick={() => void loadSent()}><Icon name="refresh" size={13} />Reload</button></div>
      {!s.repo || !s.token ? <p className="tfb-small tfb-muted">Fill in the repository and token above to see them.</p>
        : sentErr ? <p className="tfb-small" style={{ color: 'hsl(var(--bad))' }}>{sentErr}</p>
        : !sent ? <p className="tfb-small tfb-muted">Reading…</p>
        : !sent.length ? <p className="tfb-small tfb-muted">No recordings yet.</p>
        : sent.map((ref) => <SentRow key={ref.id} w={w} refr={ref} onGone={() => setSent((l) => (l ?? []).filter((x) => x.id !== ref.id))} toast={ctx.toast} />)}
    </div>
  </div>;
}

function SentRow({ w, refr, onGone, toast }: { w: rec.Where; refr: rec.SentRef; onGone: () => void; toast: (t: string) => void }) {
  const [open, setOpen] = React.useState(false);
  const [data, setData] = React.useState<Partial<rec.Recording> | null>(null);
  const [noteText, setNoteText] = React.useState('');
  const [err, setErr] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!open || data) return;
    rec.loadSent(w, refr).then((r) => { setData(r.rec); setNoteText(r.rec.note ?? ''); }).catch((e) => setErr((e as Error).message));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="tfb-page tfb-stack">
    <div className="tfb-row">
      <span className="tfb-mono tfb-small" style={{ flex: '1 1 auto' }}>{when(refr.id)}</span>
      <button className="btn btn-ghost tfb-tight" onClick={() => setOpen((v) => !v)} aria-expanded={open}>{open ? 'Hide' : 'Details'}</button>
      {data && <button className="btn btn-ghost tfb-tight" onClick={() => download(`${refr.id}.json`, data)}>Download</button>}
      <button className="btn btn-ghost tfb-tight" disabled={busy} onClick={async () => {
        if (!confirm('Delete this recording from the feedback repository?')) return;
        setBusy(true);
        try { await rec.remove(w, refr); onGone(); toast('Recording deleted.'); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
      }}>Delete</button>
    </div>
    {err && <p className="tfb-small" style={{ color: 'hsl(var(--bad))' }}>{err}</p>}
    {open && !data && !err && <p className="tfb-small tfb-muted">Reading…</p>}
    {open && data && <>
      <p className="tfb-small tfb-muted">{rec.summary(data)}</p>
      <div className="tfb-row">
        <input className="input tfb-grow" value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="What were you doing? (optional)" aria-label="Your note on this recording" />
        <button className="btn tfb-tight" disabled={busy || noteText === (data.note ?? '')} onClick={async () => {
          setBusy(true);
          try { await rec.saveNote(w, refr, noteText); setData({ ...data, note: noteText }); toast('Note saved.'); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
        }}>Save note</button>
      </div>
    </>}
  </div>;
}
