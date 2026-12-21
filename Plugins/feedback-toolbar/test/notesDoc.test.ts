import { describe, expect, it } from 'vitest';
import { applyEdits, finished, needsReassessing, progress, parseContext, parseNotes, parseWindow, sessionFolders, tally, writeNotes } from '../src/notesDoc.ts';
import { orderSessions, passes } from '../src/boardPure.ts';

const SAMPLE = `# Feedback for TurboMusic

Started 2026-12-11T10:07:11.562Z

## /settings?tab=app

_look: expressive · glass: real · window: 1536x810 @1.25x_

![/settings?tab=app](settings-tab-app.png)

1. right so you still haven't fixed this bar. (on input.bt-range.bt-hit)
2. ✅ Oh and second note (on input.min-w-[3.5rem].flex-1)
3. 🟡 [owner: not done] This menu is so dumb.
When merging, I want to pick (and see covers). (on h2.font-semibold)

## /
4. no element here
1. ⬜ first`;

describe('feedback notes', () => {
  it("reads Claude's marks, owner marks, multi-line notes, elements, pages and screenshots", () => {
    const d = parseNotes(SAMPLE);
    expect(d.notes.map((n) => [n.key, n.mark, n.owner, n.on])).toEqual([
      ['/settings?tab=app#1', '', '', 'input.bt-range.bt-hit'],
      ['/settings?tab=app#2', '✅', '', 'input.min-w-[3.5rem].flex-1'],
      ['/settings?tab=app#3', '🟡', 'not done', 'h2.font-semibold'],
      ['/#4', '', '', ''],
      ['/#1', '⬜', '', ''],
    ]);
    expect(d.notes[2].text).toBe('This menu is so dumb.\nWhen merging, I want to pick (and see covers).');
    expect(d.pages[0]).toEqual({ page: '/settings?tab=app', context: 'look: expressive · glass: real · window: 1536x810 @1.25x', image: 'settings-tab-app.png' });
    expect(tally(d.notes)).toEqual({ done: 1, part: 1, open: 1, unmarked: 2, total: 5, reassess: 1 });
  });
  it('writes an untouched file back unchanged', () => {
    expect(writeNotes(parseNotes(SAMPLE))).toBe(SAMPLE);
  });
  it("writes owner marks and words but never Claude's marks", () => {
    const { doc, missing, refused } = applyEdits(parseNotes(SAMPLE), {
      '/settings?tab=app#2': { owner: 'partly' },
      '/settings?tab=app#3': { owner: '' },
      '/#1': { owner: 'done', add: [{ text: 'still there\nsecond line', date: '2026-12-14' }] },
      '/gone#9': { owner: 'done' },
      // an old edit shape that tried to change Claude's mark is ignored
      '/#4': { mark: '✅' } as never,
    });
    const out = writeNotes(doc);
    expect(out).toContain('2. ✅ Oh and second note (on input.min-w-[3.5rem].flex-1)\n   ↳ owner [partly]:'); // the verdict is a new event on the thread
    expect(out).toContain('3. 🟡 [owner: not done] This menu is so dumb.'); // a verdict that was sent stays: a new one is added instead
    expect(out).toContain('1. ⬜ first\n   ↳ owner 2026-12-14: still there\n     second line'); // a follow-up goes in, the owner mark on a ⬜ note is refused
    expect(out).toContain('4. no element here');
    expect(missing).toEqual(['/gone#9']);
    expect(refused).toEqual(['/#1']);
    // "irrelevant" can go on any note
    expect(writeNotes(applyEdits(parseNotes(SAMPLE), { '/#1': { owner: 'irrelevant' } }).doc)).toContain('1. ⬜ first\n   ↳ owner [irrelevant]:');
    expect(parseNotes(out).notes.map((n) => `${n.mark}|${n.owner}`)).toEqual(['|', '✅|partly', '🟡|not done', '|', '⬜|']);
  });
  it('reads follow-ups back and keeps untouched ones byte for byte', () => {
    const md = `## /a\n\n1. ✅ [owner: partly] It jumps.\nStill on two lines. (on div.x)\n   ↳ owner 2026-12-14: only when scrolled\n   ↳  claude:   fixed the offset\n       and the timer\n2. next`;
    const d = parseNotes(md);
    expect(d.notes[0]).toMatchObject({ mark: '✅', owner: 'partly', text: 'It jumps.\nStill on two lines.', on: 'div.x' });
    expect(d.notes[0].followups.map((f) => [f.who, f.date, f.text])).toEqual([['owner', '2026-12-14', 'only when scrolled'], ['claude', '', 'fixed the offset\nand the timer']]);
    expect(writeNotes(d)).toBe(md);
    const { doc } = applyEdits(d, { '/a#1': { add: [{ text: 'thanks', date: '2026-12-15' }] } });
    const out = writeNotes(doc);
    expect(out).toContain('       and the timer\n   ↳ owner 2026-12-15: thanks\n2. next');
    expect(parseNotes(out).notes[0].followups).toHaveLength(3);
  });
  it('never changes the note itself', () => {
    const { doc } = applyEdits(parseNotes(SAMPLE), { '/#4': { text: 'changed' } as never });
    expect(writeNotes(doc)).toBe(SAMPLE);
  });
  it('knows when Claude has to look again and what is finished', () => {
    expect(needsReassessing({ mark: '✅', owner: 'done' })).toBe(false);
    expect(needsReassessing({ mark: '✅', owner: 'partly' })).toBe(true);
    expect(needsReassessing({ mark: '🟡', owner: 'partly' })).toBe(false);
    expect(needsReassessing({ mark: '🟡', owner: 'done' })).toBe(false); // you checked it: done
    expect(needsReassessing({ mark: '🟡', owner: 'not done' })).toBe(true);
    expect(needsReassessing({ mark: '⬜', owner: 'irrelevant' })).toBe(false);
    expect(finished({ mark: '🟡', owner: 'done' })).toBe(true);
    expect(finished({ mark: '', owner: 'irrelevant' })).toBe(true);
    expect(progress([{ mark: '✅', owner: 'done' }, { mark: '✅', owner: '' }, { mark: '🟡', owner: '' }, { mark: '⬜', owner: 'irrelevant' }]))
      .toEqual({ relevant: 3, done: 2, verified: 1, pctDone: 67, pctVerified: 33 });
    expect(needsReassessing({ mark: '✅', owner: '' })).toBe(false);
    expect(finished({ mark: '✅', owner: '' })).toBe(true);
    expect(finished({ mark: '✅', owner: 'not done' })).toBe(false);
  });
  it('filters', () => {
    const n = (mark: '✅' | '🟡' | '⬜' | '', owner: '' | 'done' | 'partly' | 'not done' | 'irrelevant' = '') => ({ mark, owner });
    expect(passes('open', n('✅'))).toBe(true);
    expect(passes('open', n('✅', 'done'))).toBe(false);
    expect(passes('todo', n('✅'))).toBe(false);
    expect(passes('todo', n('✅', 'not done'))).toBe(true);
    expect(passes('todo', n('⬜'))).toBe(true);
    expect(passes('judge', n('🟡'))).toBe(true);
    expect(passes('judge', n('🟡', 'partly'))).toBe(false);
    expect(passes('judge', n('⬜'))).toBe(false);
    expect(passes('open', n('⬜', 'irrelevant'))).toBe(false);
    expect(passes('irrelevant', n('⬜', 'irrelevant'))).toBe(true);
    expect(passes('reassess', n('🟡', 'done'))).toBe(false);
    expect(passes('reassess', n('✅', 'partly'))).toBe(true);
    expect(passes('none', n(''))).toBe(true);
  });
  it('lists session folders newest or oldest first', () => {
    const names = [{ name: '2026-12-10-2354', type: 'dir' }, { name: 'done', type: 'dir' }, { name: '2026-12-14-2103', type: 'dir' }, { name: 'README.md', type: 'file' }, { name: 'debug-2026-12-10-190534', type: 'dir' }];
    expect(sessionFolders(names)).toEqual(['2026-12-14-2103', '2026-12-10-2354']);
    expect(sessionFolders(names, 'oldest')).toEqual(['2026-12-10-2354', '2026-12-14-2103']);
    const refs = [{ name: '2026-12-14-2103' }, { name: '2026-11-01-0900' }, { name: '2026-12-10-2354' }];
    expect(orderSessions(refs, 'oldest').map((r) => r.name)).toEqual(['2026-11-01-0900', '2026-12-10-2354', '2026-12-14-2103']);
    expect(orderSessions(refs, 'newest').map((r) => r.name)).toEqual(['2026-12-14-2103', '2026-12-10-2354', '2026-11-01-0900']);
  });
  it('reads the context line', () => {
    const c = parseContext('look: expressive · glass: real · layout: dock · theme: lavender · colours: lavender · ui scale: 0.8 · window: 1536x810 @1.25x');
    expect(c).toEqual({ look: 'expressive', glass: 'real', layout: 'dock', theme: 'lavender', colours: 'lavender', 'ui scale': '0.8', window: '1536x810 @1.25x' });
    expect(parseWindow(c.window)).toEqual({ w: 1536, h: 810 });
    expect(parseWindow(undefined)).toBeNull();
  });
});
