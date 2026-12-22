/** The board's filters and session order (pure, tested). */
import { stageOf, type Note, type Stage } from './notesDoc.ts';

/** The four lists: what waits for your mark (the default), what is in progress, what is finished, and every note. */
export type Filter = 'waiting' | 'progress' | 'finished' | 'all';
export type Order = 'newest' | 'oldest';

export const FILTERS: { value: Filter; label: string }[] = [
  { value: 'waiting', label: 'Waiting for your mark' },
  { value: 'progress', label: 'In progress' },
  { value: 'finished', label: 'Finished' },
  { value: 'all', label: 'All' },
];
export const DEFAULT_FILTER: Filter = 'waiting';
/** A filter saved by an older version (they had ten) falls back to the default. */
export const readFilter = (v: unknown): Filter => (FILTERS.some((f) => f.value === v) ? (v as Filter) : DEFAULT_FILTER);
export const passes = (f: Filter, n: Pick<Note, 'mark' | 'owner'> & { reopened?: boolean }) => f === 'all' || stageOf(n) === (f as Stage);

export const MARK_WORDS: Record<Note['mark'], string> = { '✅': '✅ Done', '🟡': '🟡 Partly done', '⬜': '⬜ Not done', '': 'Not looked at yet' };
export const markKind = (m: Note['mark']) => (m === '✅' ? 'done' : m === '🟡' ? 'part' : '');

/** Sorts session folders by their name (a date and time): newest or oldest first. Open and done/ sessions are mixed by date. */
export const orderSessions = <T extends { name: string }>(list: T[], order: Order) => [...list].sort((a, b) => (order === 'newest' ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name)));


/** A session in the `done/` folder is finished: a note there you never marked counts as done and verified. A verdict you did write stays as it is. */
export const inDoneFolder = <T extends Pick<Note, 'owner'>>(n: T): T => (n.owner ? n : { ...n, owner: 'done' as Note['owner'], reopened: false });
export const viewNotes = <T extends Pick<Note, 'owner'>>(done: boolean, notes: T[]): T[] => (done ? notes.map(inDoneFolder) : notes);
