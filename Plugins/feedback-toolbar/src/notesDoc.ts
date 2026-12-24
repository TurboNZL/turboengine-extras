/**
 * Reads and writes a feedback session's `notes.md` (the file the toolbar uploads and the assistant works from) without losing
 * anything: every line that is not a numbered note is kept as it is, and a note keeps its number, its page and its "(on …)"
 * element. The assistant's marks: ✅ done · 🟡 partly done · ⬜ not done · none = not looked at yet. (Partly always means it is not confirmed; there is no separate "unconfirmed" mark.)
 *
 * The owner's own mark sits right after the assistant's, as `[owner: done]`, `[owner: partly]` or `[owner: not done]`, and only
 * on a note the assistant marked ✅ or 🟡. The two never overwrite each other: the app only ever changes the owner's mark (and
 * the note's words), and a coding session that finds an owner's mark that differs from its own reassesses its own mark and
 * leaves the owner's alone. Example: `3. ✅ [owner: not done] The menu still jumps. (on button.btn)`
 *
 * Follow-ups sit under a note, indented, one per `↳` line (more lines of the same follow-up are indented further):
 *
 *     3. ✅ [owner: not done] The menu still jumps. (on button.btn)
 *        ↳ owner 2026-12-14: It only jumps when the list is scrolled.
 *        ↳ claude 2026-12-15: Fixed the scroll offset.
 *
 * A note is a THREAD. Marks are never overwritten: each time the assistant works on a note it adds a follow-up that carries its new mark, and
 * each time the owner reviews it adds one that carries the verdict:
 *
 *     3. ⬜ The menu still jumps. (on button.btn)
 *        ↳ claude 2026-12-15 🟡: Fixed the scroll offset, not seen on a phone.
 *        ↳ owner 2026-12-16 [not done]:
 *        ↳ owner 2026-12-16: It still jumps when the list is scrolled.
 *        ↳ claude 2026-12-17 ✅: Fixed the second cause.
 *        ↳ owner 2026-12-18 [done]:
 *
 * The note shows the LATEST of each: the assistant's latest mark, and the owner's latest verdict as long as no newer assistant mark has come
 * since (then it is waiting for a new review). A thread is finished when the owner's latest verdict is "done" (or "irrelevant", which only the
 * owner can give) and the owner wrote no follow-up text after it. The head line's own mark and `[owner: …]` still read as the first events of
 * the thread (older files), and are written back unchanged.
 *
 * The note itself (its first words) is never changed by the app; the owner adds follow-ups instead.
 */

export type Mark = '✅' | '🟡' | '⬜' | '';
/** One vocabulary for every mark, everywhere it is shown: the symbol and the words together. Claude: Done, Partly done, Not done. You: the same three, plus Irrelevant. */
export const MARKS: { mark: Mark; label: string }[] = [
  { mark: '✅', label: '✅ Done' }, { mark: '🟡', label: '🟡 Partly done' }, { mark: '⬜', label: '⬜ Not done' }, { mark: '', label: 'Not looked at yet' },
];

export type OwnerMark = '' | 'done' | 'partly' | 'not done' | 'irrelevant';
export const OWNER_MARKS: { mark: OwnerMark; label: string }[] = [
  { mark: 'done', label: '✅ Done' }, { mark: 'partly', label: '🟡 Partly done' }, { mark: 'not done', label: '⬜ Not done' }, { mark: 'irrelevant', label: '🚫 Irrelevant' },
];
export const ownerWords = (m: OwnerMark) => OWNER_MARKS.find((x) => x.mark === m)?.label ?? '';
/** The owner judges work the assistant says it did (fully or partly); "irrelevant" can go on any note. */
export const ownerCanMark = (assistant: Mark, owner: OwnerMark = 'done') => owner === '' || owner === 'irrelevant' || assistant === '✅' || assistant === '🟡';
/**
 * True when the owner's mark asks the assistant to look again: "not done", or "partly" on work the assistant called done.
 * "done" (also on 🟡: the owner checked it and it is done) and "irrelevant" never do.
 */
export const needsReassessing = (n: Pick<Note, 'mark' | 'owner'> & { reopened?: boolean }) =>
  n.owner === 'not done' || (n.owner === 'partly' && n.mark !== '🟡') || (n.owner === 'done' && !!n.reopened);

export type Who = 'owner' | 'claude';
export interface Followup {
  who: Who;
  /** YYYY-MM-DD, or '' when the file did not say. */
  date: string;
  text: string;
  /** The app build the owner was looking at (`↳ owner 2026-12-22 v2026.12.144 [done]:`), when the app told the plugin. */
  build?: string;
  /** The assistant's mark carried by this follow-up (`↳ claude 2026-12-15 🟡: …`). */
  mark?: Mark;
  /** The owner's verdict carried by this follow-up (`↳ owner 2026-12-16 [not done]:`). */
  verdict?: OwnerMark;
  /** The lines as they were in the file, so an untouched follow-up is written back unchanged. */
  raw?: string[];
}

export interface Note {
  /** `<page>#<number>`, stable while nobody renumbers the file. */
  key: string;
  page: string;
  n: number;
  /** The assistant's LATEST mark (head line, or the newest follow-up that carries one). Read-only in the app. */
  mark: Mark;
  /** The owner's latest verdict ('' = none yet, or a newer assistant mark has come since and it waits for a new review). */
  owner: OwnerMark;
  /** The owner wrote follow-up text after saying "done": the thread is open again. */
  reopened?: boolean;
  /** What the head line says itself, written back unchanged. */
  head?: { mark: Mark; owner: OwnerMark };
  /** The note's words (may hold line breaks), without the mark and without the "(on …)" element. */
  text: string;
  /** The element it was left on, e.g. `button.btn.btn-ghost`. */
  on: string;
  /** Later words on this note, oldest first. */
  followups: Followup[];
}

export interface PageInfo { page: string; context: string; image: string | null }

type Line = { kind: 'raw'; text: string } | { kind: 'note'; note: Note };

export interface NotesDoc { lines: Line[]; notes: Note[]; pages: PageInfo[] }

const NOTE = /^(\d+)\.\s(.*)$/;
const MARK = /^(✅|🟡|⬜)️?\s*/u;
const OWNER = /^\[owner:\s*(done|partly|not done|irrelevant)\]\s*/i;
const FOLLOW = /^\s+↳\s*(owner|claude)\b\s*(\d{4}-\d{2}-\d{2})?(?:\s+v([\w.+-]+))?\s*(✅|🟡|⬜|\[(?:done|partly|not done|irrelevant)\])?️?\s*:\s*(.*)$/iu;

function carried(who: Who, tag: string | undefined): { mark?: Mark; verdict?: OwnerMark } {
  if (!tag) return {};
  if (who === 'claude') return tag.startsWith('[') ? {} : { mark: tag as Mark };
  return tag.startsWith('[') ? { verdict: tag.slice(1, -1).toLowerCase() as OwnerMark } : {};
}

/**
 * The thread's current state: the assistant's latest mark, the owner's latest verdict (cleared by a newer assistant mark, except "irrelevant"),
 * and whether the owner wrote text after saying done. The head line's marks are the first events.
 */
export function derive(head: { mark: Mark; owner: OwnerMark }, followups: Followup[]): { mark: Mark; owner: OwnerMark; reopened: boolean } {
  let mark = head.mark, owner = head.owner, reopened = false;
  for (const f of followups) {
    if (f.who === 'claude' && f.mark) { mark = f.mark; if (owner !== 'irrelevant') { owner = ''; reopened = false; } }
    else if (f.who === 'owner' && f.verdict) { owner = f.verdict; reopened = false; }
    else if (f.who === 'owner' && f.text.trim() && owner === 'done') reopened = true;
  }
  return { mark, owner, reopened };
}

function splitOn(body: string): { text: string; on: string } {
  const t = body.replace(/\s+$/, '');
  const i = t.lastIndexOf(' (on ');
  if (i >= 0 && t.endsWith(')')) return { text: t.slice(0, i), on: t.slice(i + 5, -1) };
  return { text: t, on: '' };
}

export function parseNotes(md: string): NotesDoc {
  const src = md.replace(/\r\n/g, '\n').split('\n');
  const lines: Line[] = [];
  const notes: Note[] = [];
  const pages: PageInfo[] = [];
  let page = '';
  for (let i = 0; i < src.length; i++) {
    const l = src[i];
    const h = /^##\s+(.*)$/.exec(l);
    if (h) { page = h[1].trim(); pages.push({ page, context: '', image: null }); lines.push({ kind: 'raw', text: l }); continue; }
    const cur = pages[pages.length - 1];
    if (cur && /^_.*_$/.test(l.trim()) && !cur.context) cur.context = l.trim().slice(1, -1);
    const img = /^!\[[^\]]*\]\(([^)]+)\)\s*$/.exec(l.trim());
    if (cur && img && !cur.image) cur.image = img[1];
    const m = page ? NOTE.exec(l) : null;
    if (!m) { lines.push({ kind: 'raw', text: l }); continue; }
    // a note runs on over the following lines until a blank line, the next note or a heading
    let body = m[2];
    const followups: Followup[] = [];
    while (i + 1 < src.length && src[i + 1].trim() !== '' && !NOTE.test(src[i + 1]) && !/^#/.test(src[i + 1])) {
      const next = src[++i];
      const f = FOLLOW.exec(next);
      if (f) { followups.push({ who: f[1].toLowerCase() as Who, date: f[2] ?? '', ...(f[3] ? { build: f[3] } : {}), text: f[5], ...carried(f[1].toLowerCase() as Who, f[4]), raw: [next] }); continue; }
      const last = followups[followups.length - 1];
      if (last && /^\s{4,}/.test(next)) { last.text += `\n${next.trim()}`; last.raw!.push(next); continue; }
      body += `\n${next}`;
    }
    const mk = MARK.exec(body);
    const mark = (mk ? mk[1] : '') as Mark;
    if (mk) body = body.slice(mk[0].length);
    const ow = OWNER.exec(body);
    const owner = (ow ? ow[1].toLowerCase() : '') as OwnerMark;
    if (ow) body = body.slice(ow[0].length);
    const { text, on } = splitOn(body);
    let key = `${page}#${m[1]}`;
    for (let k = 2; notes.some((x) => x.key === key); k++) key = `${page}#${m[1]}~${k}`;
    const note: Note = { key, page, n: Number(m[1]), text, on, followups, head: { mark, owner }, ...derive({ mark, owner }, followups) };
    notes.push(note); lines.push({ kind: 'note', note });
  }
  return { lines, notes, pages };
}

/** A follow-up as lines of the file. */
export const followupLines = (f: Followup): string[] => {
  if (f.raw) return f.raw;
  const [first, ...rest] = f.text.trim().replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter((l, i) => l || i === 0);
  const tag = f.who === 'claude' ? (f.mark ? ` ${f.mark}` : '') : f.verdict ? ` [${f.verdict}]` : '';
  return [`   ↳ ${f.who}${f.date ? ` ${f.date}` : ''}${f.build ? ` v${f.build}` : ''}${tag}:${first ? ` ${first}` : ''}`, ...rest.map((l) => `     ${l}`)];
};

export const noteLine = (n: Note) => [
  `${n.n}. ${(n.head?.mark ?? n.mark) ? `${n.head?.mark ?? n.mark} ` : ''}${(n.head?.owner ?? n.owner) ? `[owner: ${n.head?.owner ?? n.owner}] ` : ''}${n.text.trim()}${n.on ? ` (on ${n.on})` : ''}`,
  ...(n.followups ?? []).flatMap(followupLines),
].join('\n');

/** The file again, with the notes' current marks and words. Untouched files come back byte for byte (apart from CRLF). */
export function writeNotes(doc: NotesDoc): string {
  return doc.lines.map((l) => (l.kind === 'raw' ? l.text : noteLine(l.note))).join('\n');
}

/** What the app may change on a note: the owner's mark, and new follow-ups from the owner. Never the assistant's mark or the note's words. */
export interface NoteEdit { owner?: OwnerMark; /** the day the verdict was given (YYYY-MM-DD) */ ownerDate?: string; add?: { text: string; date: string }[] }

/**
 * Applies edits by note key on the file as it is on GitHub now. Notes that no longer exist are reported in `missing`; an owner's
 * mark on a note the assistant has since marked ⬜ or left unmarked is not written and is reported in `refused` (the assistant
 * took the claim back, so there is nothing to judge).
 */
export function applyEdits(doc: NotesDoc, edits: Record<string, NoteEdit>, build = ''): { doc: NotesDoc; missing: string[]; refused: string[] } {
  const byKey = new Map(doc.notes.map((n) => [n.key, n]));
  const missing: string[] = [];
  const refused: string[] = [];
  const changed = new Map<string, Note>();
  for (const [k, e] of Object.entries(edits)) {
    const n = byKey.get(k); if (!n) { missing.push(k); continue; }
    const verdictFollowups: Followup[] = [];
    if (e.owner && e.owner !== n.owner) {
      // a verdict is a new event on the thread, never a replacement of an older one
      if (ownerCanMark(n.mark, e.owner)) verdictFollowups.push({ who: 'owner', date: /^\d{4}-\d{2}-\d{2}$/.test(e.ownerDate ?? '') ? e.ownerDate! : '', ...(build ? { build } : {}), text: '', verdict: e.owner });
      else refused.push(k);
    }
    const add = (e.add ?? []).filter((a) => a && typeof a.text === 'string' && a.text.trim()).map((a): Followup => ({ who: 'owner', date: /^\d{4}-\d{2}-\d{2}$/.test(a.date) ? a.date : '', ...(build ? { build } : {}), text: a.text.trim() }));
    const followups = [...n.followups, ...verdictFollowups, ...add];
    changed.set(k, { ...n, followups, ...derive(n.head ?? { mark: n.mark, owner: n.owner }, followups) });
  }
  const lines: Line[] = doc.lines.map((l) => (l.kind === 'note' && changed.has(l.note.key) ? { kind: 'note', note: changed.get(l.note.key)! } : l));
  return { doc: { lines, notes: lines.flatMap((l) => (l.kind === 'note' ? [l.note] : [])), pages: doc.pages }, missing, refused };
}

export interface Tally { done: number; part: number; open: number; unmarked: number; total: number; reassess: number }
export function tally(notes: Note[]): Tally {
  const t: Tally = { done: 0, part: 0, open: 0, unmarked: 0, total: notes.length, reassess: 0 };
  for (const n of notes) {
    if (n.mark === '✅') t.done++; else if (n.mark === '🟡') t.part++; else if (n.mark === '⬜') t.open++; else t.unmarked++;
    if (needsReassessing(n)) t.reassess++;
  }
  return t;
}

type Judged = Pick<Note, 'mark' | 'owner'> & { reopened?: boolean };

/** Finished: only YOU finish a note: your latest verdict is done and you wrote nothing after it, or you called it irrelevant. */
export const finished = (n: Judged) => (n.owner === 'done' && !n.reopened) || n.owner === 'irrelevant';

/**
 * Every note is in exactly one stage:
 *  - `finished`: see `finished`;
 *  - `waiting`: Claude says done or partly done and you have not given a verdict on that yet (this is what you mark);
 *  - `progress`: everything else (Claude has not looked, or says not done, or you said partly / not done / wrote more after done).
 */
export type Stage = 'waiting' | 'progress' | 'finished';
export const stageOf = (n: Judged): Stage => (finished(n) ? 'finished' : (n.mark === '✅' || n.mark === '🟡') && n.owner === '' ? 'waiting' : 'progress');

/**
 * The shares shown above the cards. An irrelevant note counts as finished (it stopped mattering, so it is closed), and is also counted on its own.
 * Every note that is not finished is somebody's turn: `waiting` ones are yours, `inProgress` ones are Claude's (also the ones you marked partly or not done: you did your part).
 * `pctMarked` = the share you have nothing left to do on; `pctClaude` = the share Claude has nothing left to do on.
 */
export function progress(notes: Judged[]): {
  total: number; irrelevant: number; finished: number; waiting: number; inProgress: number; unanswered: number; answered: number;
  pctMarked: number; pctClaude: number;
} {
  const stages = notes.map(stageOf);
  const count = (s: Stage) => stages.filter((x) => x === s).length;
  const fin = count('finished');
  const unanswered = notes.filter((n) => !finished(n) && n.mark === '').length;
  const answered = notes.length - unanswered;
  const pct = (x: number) => (notes.length ? Math.round((x / notes.length) * 100) : 100);
  return { total: notes.length, irrelevant: notes.filter((n) => n.owner === 'irrelevant').length, finished: fin, waiting: count('waiting'), inProgress: count('progress'), unanswered, answered, pctMarked: pct(notes.length - count('waiting')), pctClaude: pct(notes.length - count('progress')) };
}

/** A session whose every note is finished (done with nothing after it, or irrelevant): nothing left to do, so the board does not list it. */
export const resolved = (notes: Judged[]) => notes.length > 0 && notes.every(finished);

/** Session folders of one app in the feedback repo (names like 2026-12-14-2103), newest first, or oldest first. */
export function sessionFolders(names: { name: string; type: string }[], order: 'newest' | 'oldest' = 'newest'): string[] {
  const list = names.filter((e) => e.type === 'dir' && /^\d{4}-\d{2}-\d{2}-\d{4}$/.test(e.name)).map((e) => e.name).sort();
  return order === 'newest' ? list.reverse() : list;
}

/** The context line of a page (`look: expressive · glass: real · window: 1536x810 @1.25x`) as key/value pairs. */
export function parseContext(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of line.split(' · ')) { const i = part.indexOf(': '); if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 2).trim(); }
  return out;
}

/** `1536x810 @1.25x` -> the window's size in CSS pixels, or null. */
export function parseWindow(v: string | undefined): { w: number; h: number } | null {
  const m = /^(\d+)x(\d+)/.exec(v ?? '');
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
}
