/**
 * The assistant's to-do list, as it really is: the numbered notes of each feedback session in the feedback repo, with the
 * assistant's marks (read-only here) and your own mark beside each. You can mark work the assistant says is done or partly done
 * as done, partly done or not actually done; a mark of yours that disagrees tells the next session to look at that note again.
 * "Send marks" writes the notes.md files back to the repo. Edits wait on this device until they are sent.
 */
import * as React from 'react';
import { host } from './host.ts';
import { useSettings } from './useSettings.ts';
import { parseRepo } from './feedbackPure.ts';
import type { PluginContext } from './hostTypes.ts';
import { getText, listDir, putText, GitHubError } from './github.ts';
import { Icon } from './icons.tsx';
import { MiniView, type MiniTarget } from './MiniView.tsx';
import {
  applyEdits, finished, needsReassessing, OWNER_MARKS, ownerCanMark, parseNotes, sessionFolders, tally, writeNotes,
  type Note, type NoteEdit, type NotesDoc,
} from './notesDoc.ts';
import { FILTERS, MARK_WORDS, markKind, orderSessions, passes, type Filter, type Order } from './boardPure.ts';

interface SessionRef { path: string; name: string; done: boolean }
interface Loaded { doc: NotesDoc; sha: string }
type Edits = Record<string, Record<string, NoteEdit>>;
type ViewNote = Note & { edited: boolean };

export function TodoBoard({ ctx }: { ctx: PluginContext }) {
  const { Select } = host().ui;
  const app = host().app;
  const { repo: repoText, token } = useSettings();
  const repo = parseRepo(repoText);
  const [sessions, setSessions] = React.useState<SessionRef[] | null>(null);
  const [loaded, setLoaded] = React.useState<Record<string, Loaded>>({});
  const [which, setWhich] = React.useState<string>(() => ctx.storage.get('session', '*'));
  const [filter, setFilter] = React.useState<Filter>(() => { const f = ctx.storage.get<string>('filter', 'open'); return (FILTERS.some((x) => x.value === f) ? f : 'open') as Filter; });
  const [order, setOrder] = React.useState<Order>(() => (ctx.storage.get<string>('order', 'newest') === 'oldest' ? 'oldest' : 'newest'));
  const [edits, setEditsState] = React.useState<Edits>(() => cleanOldEdits(ctx.storage.get('edits', {})));
  const [busy, setBusy] = React.useState<'load' | 'send' | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [mini, setMini] = React.useState<MiniTarget | null>(null);

  const setEdits = (fn: (e: Edits) => Edits) => setEditsState((prev) => { const next = fn(prev); ctx.storage.set('edits', next); return next; });
  React.useEffect(() => ctx.storage.set('session', which), [which, ctx]);
  React.useEffect(() => ctx.storage.set('filter', filter), [filter, ctx]);
  React.useEffect(() => ctx.storage.set('order', order), [order, ctx]);

  const load = React.useCallback(async () => {
    if (!repo || !token) return;
    setBusy('load'); setMsg(null);
    try {
      const top = await listDir(repo.owner, repo.repo, app.slug, token);
      const open = sessionFolders(top).map((name) => ({ path: `${app.slug}/${name}`, name, done: false }));
      let done: SessionRef[] = [];
      if (top.some((e) => e.name === 'done' && e.type === 'dir')) done = sessionFolders(await listDir(repo.owner, repo.repo, `${app.slug}/done`, token)).map((name) => ({ path: `${app.slug}/done/${name}`, name, done: true }));
      const all = [...open, ...done];
      const got: Record<string, Loaded> = {};
      await Promise.all(all.map(async (s) => {
        try { const f = await getText(repo.owner, repo.repo, `${s.path}/notes.md`, token); got[s.path] = { doc: parseNotes(f.text), sha: f.sha }; }
        catch (e) { if (!(e instanceof GitHubError && e.status === 404)) throw e; }
      }));
      setSessions(all.filter((s) => got[s.path])); setLoaded(got);
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(null); }
  }, [repo?.owner, repo?.repo, token, app.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => { void load(); }, [load]);

  const changeCount = Object.values(edits).reduce((n, e) => n + Object.keys(e).length, 0);

  async function send() {
    if (!repo || !token) return;
    setBusy('send'); setMsg(null);
    const sent: string[] = []; const problems: string[] = [];
    for (const [path, e] of Object.entries(edits)) {
      if (!Object.keys(e).length) continue;
      const name = path.split('/').pop()!;
      try {
        // always start from what is on GitHub now, so the assistant's marks set meanwhile are kept
        for (let attempt = 0; ; attempt++) {
          const cur = await getText(repo.owner, repo.repo, `${path}/notes.md`, token);
          const { doc, missing, refused } = applyEdits(parseNotes(cur.text), e);
          const text = writeNotes(doc);
          if (missing.length) problems.push(`${name}: ${missing.length} note${missing.length === 1 ? '' : 's'} no longer in the file (${missing.join(', ')}), not sent`);
          if (refused.length) problems.push(`${name}: Claude took back its "done" on ${refused.join(', ')}, so your mark there was not sent`);
          try {
            const sha = text === cur.text.replace(/\r\n/g, '\n') ? cur.sha : await putText(repo.owner, repo.repo, `${path}/notes.md`, text, cur.sha, `feedback: ${app.name} owner marks for ${name}`, token);
            setLoaded((l) => ({ ...l, [path]: { doc, sha } }));
            setEdits((all) => { const n = { ...all }; delete n[path]; return n; });
            sent.push(name); break;
          } catch (err) { if (err instanceof GitHubError && err.status === 409 && attempt < 2) continue; throw err; }
        }
      } catch (err) { problems.push(`${name}: ${(err as Error).message}`); }
    }
    setBusy(null);
    const text = [sent.length ? `Sent your marks for ${sent.join(', ')}.` : '', ...problems].filter(Boolean).join(' ');
    setMsg(text || 'Nothing to send.');
    if (sent.length && !problems.length) ctx.toast('Your marks are in the feedback repo.');
  }

  const view = React.useMemo(() => {
    if (!sessions) return [];
    const list = orderSessions(which === '*' ? sessions : sessions.filter((s) => s.path === which), order);
    return list.map((s) => {
      const doc = loaded[s.path].doc; const e = edits[s.path] ?? {};
      const notes: ViewNote[] = doc.notes.map((n) => ({ ...n, ...e[n.key], edited: !!e[n.key] }));
      // a note you just changed stays in view even when it no longer matches the filter, until it is sent
      return { s, doc, notes: notes.filter((n) => passes(filter, n) || n.edited), all: notes };
    }).filter((v) => v.notes.length > 0 || which !== '*');
  }, [sessions, loaded, edits, which, filter, order]);

  if (!repo || !token) return <p className="tfb-small tfb-muted">Fill in the repository and a GitHub token above (Contents: read and write on that repository) to see the notes and send your marks.</p>;

  const options = [{ value: '*', label: 'Every session' }, ...orderSessions(sessions ?? [], order).map((s) => {
    const t = tally(loaded[s.path].doc.notes);
    return { value: s.path, label: `${s.name}${s.done ? ' (done folder)' : ''} · ${t.total - t.done} of ${t.total} not done${t.reassess ? ` · ${t.reassess} to look at again` : ''}` };
  })];

  const edit = (path: string, original: Note, patch: NoteEdit) => setEdits((all) => {
    const cur = { ...(all[path]?.[original.key] ?? {}), ...patch };
    // an edit that puts a note back as it is on GitHub is no edit
    if (cur.owner === original.owner) delete cur.owner;
    if (cur.text === original.text) delete cur.text;
    const forPath = { ...(all[path] ?? {}) };
    if (Object.keys(cur).length) forPath[original.key] = cur; else delete forPath[original.key];
    const n = { ...all, [path]: forPath }; if (!Object.keys(forPath).length) delete n[path];
    return n;
  });

  return (
    <div className="tfb-stack">
      <div className="tfb-row" style={{ alignItems: 'flex-end' }}>
        <label className="tfb-label tfb-grow"><span>Session</span><Select value={which} onChange={setWhich} options={options} /></label>
        <label className="tfb-label tfb-grow"><span>Show</span><Select value={filter} onChange={(v) => setFilter(v as Filter)} options={FILTERS} /></label>
        <button className="btn" onClick={() => setOrder((o) => (o === 'newest' ? 'oldest' : 'newest'))} title="Change the order of the sessions" aria-label={order === 'newest' ? 'Newest first. Switch to oldest first' : 'Oldest first. Switch to newest first'}>
          <Icon name="sort" />{order === 'newest' ? 'Newest first' : 'Oldest first'}</button>
        <button className="btn" onClick={() => void load()} disabled={busy !== null} title="Read the notes from GitHub again"><Icon name="refresh" />Reload</button>
        <button className="btn btn-accent" onClick={() => void send()} disabled={busy !== null || !changeCount}><Icon name="send" />{busy === 'send' ? 'Sending…' : `Send marks${changeCount ? ` (${changeCount})` : ''}`}</button>
      </div>
      {msg && <p className="tfb-small tfb-muted" role="status" aria-live="polite">{msg}</p>}
      {busy === 'load' && !sessions && <p className="tfb-small tfb-muted">Reading the notes…</p>}
      {sessions && !view.length && <p className="tfb-small tfb-muted">No notes match.</p>}
      {view.map(({ s, doc, notes, all }) => (
        <div key={s.path} className="tfb-stack">
          {which === '*' && <h3 className="tfb-h3">{s.name}{s.done && <span className="tfb-muted" style={{ fontWeight: 400 }}> · done folder</span>} <span className="tfb-muted" style={{ fontWeight: 400 }}>· {all.filter((n) => !finished(n)).length} of {all.length} not finished</span></h3>}
          {doc.pages.filter((p) => notes.some((n) => n.page === p.page)).map((p) => (
            <PageNotes key={p.page} page={p.page} context={p.context} image={p.image}
              open={(mode) => setMini({ page: p.page, context: p.context, image: p.image, sessionPath: s.path, mode })}
              notes={notes.filter((n) => n.page === p.page)} originals={doc.notes} onEdit={(orig, patch) => edit(s.path, orig, patch)} />))}
        </div>))}
      {mini && <MiniView target={mini} repo={repo} token={token} ctx={ctx} onClose={() => setMini(null)} />}
    </div>
  );
}

/** Edits saved by the built-in version could change the assistant's mark; those are dropped (only words and your own mark remain). */
function cleanOldEdits(e: Edits): Edits {
  const out: Edits = {};
  for (const [path, notes] of Object.entries(e ?? {})) {
    const keep: Record<string, NoteEdit> = {};
    for (const [k, v] of Object.entries(notes ?? {})) {
      const n: NoteEdit = {};
      if (typeof v?.text === 'string') n.text = v.text;
      if (v && 'owner' in v && typeof v.owner === 'string') n.owner = v.owner;
      if (Object.keys(n).length) keep[k] = n;
    }
    if (Object.keys(keep).length) out[path] = keep;
  }
  return out;
}

function PageNotes({ page, context, image, notes, originals, onEdit, open }: {
  page: string; context: string; image: string | null; open: (mode: MiniTarget['mode']) => void;
  notes: ViewNote[]; originals: Note[]; onEdit: (original: Note, patch: NoteEdit) => void;
}) {
  // feedback pages are app paths; anything else (a full address) is not opened from here
  const canOpen = page.startsWith('/') && !page.startsWith('//');
  return (
    <section className="tfb-page">
      <div className="tfb-row">
        <h4 title={page}>{page}</h4>
        {canOpen && <button className="btn btn-ghost tfb-tight" onClick={() => open('live')} title="Look at this page in a small window, drawn with the look the notes were made with"><Icon name="open" size={14} />Open page</button>}
        {image && <button className="btn btn-ghost tfb-tight" onClick={() => open('shot')} title="The picture taken when the notes were made, with your marks drawn in"><Icon name="image" size={14} />Screenshot</button>}
      </div>
      {context && <p className="tfb-small tfb-muted" style={{ marginTop: '.25rem' }}>{context}</p>}
      <ol className="tfb-notes">
        {notes.map((n) => {
          const orig = originals.find((o) => o.key === n.key)!;
          const can = ownerCanMark(n.mark);
          const again = needsReassessing(n);
          return (
            <li key={n.key} className="tfb-stack" data-edited={n.edited || undefined}>
              <div className="tfb-row">
                <span className="tfb-num">{n.n}.</span>
                <span className="tfb-badge" data-k={markKind(n.mark)} title="Claude's mark. Only Claude changes it.">{n.mark ? `${n.mark} ` : ''}Claude: {MARK_WORDS[n.mark]}</span>
                {can ? <div role="radiogroup" aria-label={`Your mark for note ${n.n}`} className="tfb-row" style={{ gap: '.25rem' }}>
                  <span className="tfb-small tfb-muted">You:</span>
                  {OWNER_MARKS.map((m) => (
                    <button key={m.mark} role="radio" aria-checked={n.owner === m.mark} data-selected={n.owner === m.mark || undefined}
                      className={`btn tfb-chip ${n.owner === m.mark ? 'btn-accent' : ''}`} onClick={() => onEdit(orig, { owner: n.owner === m.mark ? '' : m.mark })}>{m.label}</button>))}
                </div> : <span className="tfb-small tfb-muted">{n.mark === '⬜' ? 'Nothing to judge yet: Claude says it is not done.' : 'Nothing to judge yet: Claude has not worked on it.'}</span>}
                {again && <span className="tfb-badge" data-k="re">Claude looks at it again</span>}
                {n.edited && <span className="tfb-small tfb-muted">changed, not sent</span>}
              </div>
              <textarea className="input tfb-textarea" rows={2} value={n.text} aria-label={`Note ${n.n}`} onChange={(e) => onEdit(orig, { text: e.target.value })} />
              {n.on && <p className="tfb-small tfb-muted tfb-mono">on {n.on}</p>}
            </li>);
        })}
      </ol>
    </section>
  );
}
