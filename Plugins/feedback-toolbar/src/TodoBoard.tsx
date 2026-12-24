/**
 * The assistant's to-do list, as it really is: the numbered notes of each feedback session in the feedback repo, with the
 * assistant's marks (read-only here) and your own mark beside each. You can mark work the assistant says is done or partly done
 * as done, partly done or not done; a mark of yours that disagrees tells the next session to look at that note again.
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
  applyEdits, needsReassessing, OWNER_MARKS, ownerCanMark, parseNotes, progress, resolved, sessionFolders, writeNotes,
  type Note, type NoteEdit, type NotesDoc,
} from './notesDoc.ts';
import { FILTERS, MARK_WORDS, markKind, orderSessions, passes, readFilter, viewNotes, type Filter, type Order } from './boardPure.ts';
import type { PageInfo } from './notesDoc.ts';

interface SessionRef { path: string; name: string; done: boolean }
interface Loaded { doc: NotesDoc; sha: string }
type Edits = Record<string, Record<string, NoteEdit>>;
type ViewNote = Note & { edited: boolean; pending: { text: string; date: string }[] };
interface Item { s: SessionRef; note: ViewNote; orig: Note; page: PageInfo }
const today = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const STEP = 40;
/** The notes with your unsent marks applied, so the percentages move as you mark. */
const applyAll = (notes: Note[], e: Record<string, NoteEdit> | undefined): Note[] => notes.map((n) => (e?.[n.key]?.owner !== undefined ? { ...n, owner: e[n.key].owner!, reopened: false } : n));

export function TodoBoard({ ctx }: { ctx: PluginContext }) {
  const { Select } = host().ui;
  const app = host().app;
  const { repo: repoText, token } = useSettings();
  const repo = parseRepo(repoText);
  const [sessions, setSessions] = React.useState<SessionRef[] | null>(null);
  const [loaded, setLoaded] = React.useState<Record<string, Loaded>>({});
  const [which, setWhich] = React.useState<string>(() => ctx.storage.get('session', '*'));
  const [filter, setFilter] = React.useState<Filter>(() => readFilter(ctx.storage.get<string>('filter', '')));
  const [order, setOrder] = React.useState<Order>(() => (ctx.storage.get<string>('order', 'newest') === 'oldest' ? 'oldest' : 'newest'));
  const [edits, setEditsState] = React.useState<Edits>(() => cleanOldEdits(ctx.storage.get('edits', {})));
  const [busy, setBusy] = React.useState<'load' | 'send' | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [mini, setMini] = React.useState<MiniTarget | null>(null);
  const [shown, setShown] = React.useState(STEP);

  const setEdits = (fn: (e: Edits) => Edits) => setEditsState((prev) => { const next = fn(prev); ctx.storage.set('edits', next); return next; });
  React.useEffect(() => ctx.storage.set('session', which), [which, ctx]);
  React.useEffect(() => ctx.storage.set('filter', filter), [filter, ctx]);
  React.useEffect(() => ctx.storage.set('order', order), [order, ctx]);
  React.useEffect(() => setShown(STEP), [which, filter, order]);

  const load = React.useCallback(async () => {
    if (!repo || !token) return;
    setBusy('load'); setMsg(null);
    try {
      const top = await listDir(repo.owner, repo.repo, app.slug, token);
      const open = sessionFolders(top).map((name) => ({ path: `${app.slug}/${name}`, name, done: false }));
      // a `done/` folder is finished work: it is not read or listed (it only cluttered the sessions you are still working through)
      const all = open;
      const got: Record<string, Loaded> = {};
      await Promise.all(all.map(async (sess) => {
        try { const f = await getText(repo.owner, repo.repo, `${sess.path}/notes.md`, token); got[sess.path] = { doc: parseNotes(f.text), sha: f.sha }; }
        catch (e) { if (!(e instanceof GitHubError && e.status === 404)) throw e; }
      }));
      setSessions(all.filter((sess) => got[sess.path])); setLoaded(got);
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(null); }
  }, [repo?.owner, repo?.repo, token, app.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => { void load(); }, [load]);

  const changeCount = Object.values(edits).reduce((n, e) => n + Object.values(e).reduce((m, x) => m + (x.owner !== undefined ? 1 : 0) + (x.add?.length ?? 0), 0), 0);

  async function send() {
    if (!repo || !token) return;
    setBusy('send'); setMsg(null);
    const sent: string[] = []; const problems: string[] = [];
    for (const [path, e] of Object.entries(edits)) {
      if (!Object.keys(e).length) continue;
      const name = path.split('/').pop()!;
      try {
        // always start from what is on GitHub now, so Claude's marks and follow-ups written meanwhile are kept
        for (let attempt = 0; ; attempt++) {
          const cur = await getText(repo.owner, repo.repo, `${path}/notes.md`, token);
          const { doc, missing, refused } = applyEdits(parseNotes(cur.text), e, (app.version ?? '').replace(/^v/, ''));
          const text = writeNotes(doc);
          if (missing.length) problems.push(`${name}: ${missing.length} note${missing.length === 1 ? '' : 's'} no longer in the file (${missing.join(', ')}), not sent`);
          if (refused.length) problems.push(`${name}: Claude took back its "done" on ${refused.join(', ')}, so your mark there was not sent`);
          try {
            const sha = text === cur.text.replace(/\r\n/g, '\n') ? cur.sha : await putText(repo.owner, repo.repo, `${path}/notes.md`, text, cur.sha, `feedback: ${app.name} owner marks and follow-ups for ${name}`, token);
            setLoaded((l) => ({ ...l, [path]: { doc, sha } }));
            setEdits((all) => { const n = { ...all }; delete n[path]; return n; });
            sent.push(name); break;
          } catch (err) { if (err instanceof GitHubError && err.status === 409 && attempt < 2) continue; throw err; }
        }
      } catch (err) { problems.push(`${name}: ${(err as Error).message}`); }
    }
    setBusy(null);
    const text = [sent.length ? `Sent your marks and follow-ups for ${sent.join(', ')}.` : '', ...problems].filter(Boolean).join(' ');
    setMsg(text || 'Nothing to send.');
    if (sent.length && !problems.length) ctx.toast('Sent to the feedback repo.');
  }

  // a session whose every note is finished is not listed (unless you have unsent marks on it, so it does not vanish under your hand)
  const active = React.useMemo(() => (sessions ?? []).filter((x) => !resolved(loaded[x.path].doc.notes) || !!edits[x.path]), [sessions, loaded, edits]);
  const items = React.useMemo((): Item[] => {
    if (!sessions) return [];
    const list = orderSessions(which === '*' ? active : active.filter((x) => x.path === which), order);
    return list.flatMap((sess) => {
      const doc = loaded[sess.path].doc; const e = edits[sess.path] ?? {};
      return viewNotes(sess.done, doc.notes).map((orig): Item => {
        const ed = e[orig.key];
        const note: ViewNote = { ...orig, ...(ed?.owner !== undefined ? { owner: ed.owner, reopened: false } : {}), edited: !!ed, pending: ed?.add ?? [] };
        return { s: sess, note, orig, page: doc.pages.find((p) => p.page === orig.page) ?? { page: orig.page, context: '', image: null } };
      // a note you just changed stays in view even when it no longer matches the filter, until it is sent
      }).filter((it) => passes(filter, it.note) || it.note.edited);
    });
  }, [sessions, active, loaded, edits, which, filter, order]);

  if (!repo || !token) return <p className="tfb-small tfb-muted">Fill in the repository and a GitHub token above (Contents: read and write on that repository) to see the notes and send your marks.</p>;

  const options = [{ value: '*', label: 'Every session' }, ...orderSessions(active, order).map((sess) => {
    const notes = applyAll(viewNotes(sess.done, loaded[sess.path].doc.notes), edits[sess.path]);
    const p = progress(notes); const again = notes.filter(needsReassessing).length;
    return { value: sess.path, label: `${sess.name} · ${[p.waiting ? `${p.waiting} waiting for you` : '', p.inProgress ? `${p.inProgress} left for Claude` : ''].filter(Boolean).join(' · ') || 'finished'}${again ? ` · ${again} to look at again` : ''}` };
  })];
  const shownSessions = which === '*' ? active : active.filter((x) => x.path === which);
  const allNotes = shownSessions.flatMap((sess) => applyAll(viewNotes(sess.done, loaded[sess.path].doc.notes), edits[sess.path]));
  const total = progress(allNotes);

  const edit = (path: string, original: Note, patch: NoteEdit) => setEdits((all) => {
    const cur: NoteEdit = { ...(all[path]?.[original.key] ?? {}), ...patch };
    // an edit that puts a note back as it is on GitHub is no edit
    if (cur.owner === original.owner || cur.owner === undefined) { delete cur.owner; delete cur.ownerDate; }
    if (!cur.add?.length) delete cur.add;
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
      {sessions && allNotes.length > 0 && <div className="tfb-progress" role="status">
        <span><b>{total.pctClaude}%</b>{' '}done by Claude</span><span className="tfb-bar"><i style={{ width: `${total.pctClaude}%` }} /></span>
        <span><b>{total.pctMarked}%</b>{' '}marked by you</span><span className="tfb-bar"><i data-v="" style={{ width: `${total.pctMarked}%` }} /></span>
        <span className="tfb-small tfb-muted">{total.finished} finished{total.irrelevant ? ` (${total.irrelevant} of them irrelevant)` : ''} · {total.waiting} waiting for your mark · {total.inProgress} left for Claude{total.unanswered ? ` (${total.unanswered} not looked at yet)` : ''}</span>
      </div>}
      {sessions && !items.length && <p className="tfb-small tfb-muted">No notes match.</p>}
      <ol className="tfb-cards">
        {items.slice(0, shown).map((it) => (
          <NoteCard key={`${it.s.path}|${it.note.key}`} item={it} showSession={which === '*'}
            open={(mode) => setMini({ page: it.page.page, context: it.page.context, image: it.page.image, sessionPath: it.s.path, mode, note: it.note })}
            onEdit={(patch) => edit(it.s.path, it.orig, patch)} />))}
      </ol>
      {items.length > shown && <button className="btn" onClick={() => setShown((n) => n + STEP)}>Show more ({items.length - shown} left)</button>}
      {mini && <MiniView target={mini} repo={repo} token={token} ctx={ctx} onClose={() => setMini(null)} />}
    </div>
  );
}

/** Edits saved by older versions could change Claude's mark or a note's words; only your own mark and follow-ups are kept. */
function cleanOldEdits(e: Edits): Edits {
  const out: Edits = {};
  for (const [path, notes] of Object.entries(e ?? {})) {
    const keep: Record<string, NoteEdit> = {};
    for (const [k, v] of Object.entries(notes ?? {})) {
      const n: NoteEdit = {};
      if (v && typeof v.owner === 'string') n.owner = v.owner;
      if (v && Array.isArray(v.add)) n.add = v.add.filter((a) => a && typeof a.text === 'string');
      if (n.owner !== undefined || n.add?.length) keep[k] = n;
    }
    if (Object.keys(keep).length) out[path] = keep;
  }
  return out;
}

function NoteCard({ item, showSession, open, onEdit }: { item: Item; showSession: boolean; open: (mode: MiniTarget['mode']) => void; onEdit: (patch: NoteEdit) => void }) {
  const { s, note: n, orig, page } = item;
  const [writing, setWriting] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  // feedback pages are app paths; anything else (a full address) is not opened from here
  const canOpen = page.page.startsWith('/') && !page.page.startsWith('//');
  const can = n.mark === '✅' || n.mark === '🟡';
  const again = needsReassessing(n);
  const pendingOwner = n.edited && n.owner !== orig.owner ? n.owner : undefined;
  const add = () => { if (!draft.trim()) return; onEdit({ add: [...n.pending, { text: draft.trim(), date: today() }] }); setDraft(''); setWriting(false); };
  return (
    <li className="tfb-page tfb-stack" data-edited={n.edited || undefined}>
      <div className="tfb-row">
        <span className="tfb-num">{n.n}.</span>
        <span className="tfb-where" title={page.page}>{showSession && <span className="tfb-muted">{s.name} · </span>}<span className="tfb-mono">{page.page}</span></span>
        {canOpen && <button className="btn btn-ghost tfb-tight" onClick={() => open('live')} title="Look at this page in a small window, drawn with the look the note was made with"><Icon name="open" size={14} />Open page</button>}
        {page.image && <button className="btn btn-ghost tfb-tight" onClick={() => open('shot')} title="The picture taken when the note was made, with your marks drawn in"><Icon name="image" size={14} />Screenshot</button>}
      </div>
      <p className="tfb-note-text">{n.text}</p>
      {n.on && <p className="tfb-small tfb-muted tfb-mono">on {n.on}</p>}
      {(n.followups.length > 0 || n.pending.length > 0) && <ul className="tfb-follow">
        {n.followups.map((f, i) => <li key={i}><span className="tfb-small tfb-muted">{f.who === 'owner' ? 'You' : 'Claude'}{f.date ? `, ${f.date}` : ''}</span>
          {f.mark && <span className="tfb-badge" data-k={markKind(f.mark)} style={{ marginInline: '.35rem' }}>{MARK_WORDS[f.mark]}</span>}
          {f.verdict && <span className="tfb-badge" data-k={f.verdict === 'done' ? 'done' : f.verdict === 'partly' ? 'part' : ''} style={{ marginInline: '.35rem' }}>{OWNER_MARKS.find((m) => m.mark === f.verdict)?.label ?? f.verdict}</span>}
          <span className="tfb-small tfb-muted">:</span> <span className="tfb-pre">{f.text}</span></li>)}
        {n.pending.map((f, i) => <li key={`p${i}`} data-pending=""><span className="tfb-small tfb-muted">You, {f.date} (not sent):</span> <span className="tfb-pre">{f.text}</span>
          <button className="btn btn-ghost tfb-tight" aria-label="Remove this follow-up" onClick={() => onEdit({ add: n.pending.filter((_, j) => j !== i) })}><Icon name="x" size={12} /></button></li>)}
      </ul>}
      <div className="tfb-row">
        <span className="tfb-badge" data-k={markKind(n.mark)} title="Claude's latest mark. Each time Claude works on this note it adds a new one to the thread; the older ones stay.">Claude: {MARK_WORDS[n.mark]}</span>
        <div role="radiogroup" aria-label={`Your mark for note ${n.n}`} className="tfb-row" style={{ gap: '.25rem' }}>
          <span className="tfb-small tfb-muted">You:</span>
          {OWNER_MARKS.filter((m) => ownerCanMark(n.mark, m.mark)).map((m) => (
            <button key={m.mark} role="radio" aria-checked={n.owner === m.mark} data-selected={n.owner === m.mark || undefined}
              className={`btn tfb-chip ${n.owner === m.mark ? 'btn-accent' : ''}`} onClick={() => onEdit(pendingOwner === m.mark ? { owner: undefined } : { owner: m.mark, ownerDate: today() })}>{m.label}</button>))}
          {!can && <span className="tfb-small tfb-muted">{n.mark === '⬜' ? '(Claude says it is not done yet)' : '(Claude has not worked on it yet)'}</span>}
        </div>
        {again && <span className="tfb-badge" data-k="re">Claude looks at it again</span>}
        {n.edited && <span className="tfb-small tfb-muted">changed, not sent</span>}
        {!writing && <button className="btn btn-ghost tfb-tight" onClick={() => setWriting(true)}>Add a follow-up</button>}
      </div>
      {writing && <div className="tfb-stack">
        <textarea className="input tfb-textarea" rows={2} value={draft} autoFocus aria-label={`Follow-up on note ${n.n}`} placeholder="More about this note: what still happens, what you tried, what you want instead"
          onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(); }} />
        <div className="tfb-row"><button className="btn tfb-tight" onClick={add} disabled={!draft.trim()}>Add (sent with Send marks)</button><button className="btn btn-ghost tfb-tight" onClick={() => { setWriting(false); setDraft(''); }}>Cancel</button></div>
      </div>}
      {page.context && <p className="tfb-small tfb-muted">{page.context}</p>}
      <span hidden>{orig.key}</span>
    </li>
  );
}
