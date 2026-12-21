/** The board's filters and session order (pure, tested). */
import { finished, needsReassessing, type Note } from './notesDoc.ts';

export type Filter = 'open' | 'todo' | 'judge' | 'irrelevant' | 'reassess' | 'all' | '✅' | '🟡' | '⬜' | 'none';
export type Order = 'newest' | 'oldest';

export const FILTERS: { value: Filter; label: string }[] = [
  { value: 'open', label: 'Not confirmed done by you yet' },
  { value: 'todo', label: 'Claude still has work to do' },
  { value: 'judge', label: 'Waiting for your mark (Claude says done or partly)' },
  { value: 'reassess', label: 'You disagreed (Claude looks again)' },
  { value: 'irrelevant', label: 'Marked irrelevant by you' },
  { value: 'all', label: 'Every note' },
  { value: '✅', label: '✅ Claude: done' }, { value: '🟡', label: '🟡 Claude: partly / unconfirmed' }, { value: '⬜', label: '⬜ Claude: not done' }, { value: 'none', label: 'Claude has not looked yet' },
];
export const passes = (f: Filter, n: Pick<Note, 'mark' | 'owner'> & { reopened?: boolean }) =>
  f === 'all' ? true : f === 'open' ? (n.owner !== 'done' || !!n.reopened) && n.owner !== 'irrelevant' : f === 'todo' ? !finished(n) : f === 'judge' ? (n.mark === '✅' || n.mark === '🟡') && !n.owner : f === 'irrelevant' ? n.owner === 'irrelevant' : f === 'reassess' ? needsReassessing(n)
    : f === 'none' ? n.mark === '' : n.mark === f;

export const MARK_WORDS: Record<Note['mark'], string> = { '✅': 'Done', '🟡': 'Partly / unconfirmed', '⬜': 'Not done', '': 'Not looked at' };
export const markKind = (m: Note['mark']) => (m === '✅' ? 'done' : m === '🟡' ? 'part' : '');

/** Sorts session folders by their name (a date and time): newest or oldest first. Open and done/ sessions are mixed by date. */
export const orderSessions = <T extends { name: string }>(list: T[], order: Order) => [...list].sort((a, b) => (order === 'newest' ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name)));


/** A session in the `done/` folder is finished: a note there you never marked counts as done and verified. A verdict you did write stays as it is. */
export const inDoneFolder = <T extends Pick<Note, 'owner'>>(n: T): T => (n.owner ? n : { ...n, owner: 'done' as Note['owner'], reopened: false });
export const viewNotes = <T extends Pick<Note, 'owner'>>(done: boolean, notes: T[]): T[] => (done ? notes.map(inDoneFolder) : notes);
