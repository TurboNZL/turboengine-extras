import { describe, expect, it } from 'vitest';
import { applyEdits, finished, needsReassessing, parseNotes, progress, stageOf, writeNotes } from '../src/notesDoc.ts';

const FILE = [
  '## /albums', '_look: liquid_', '',
  '1. ⬜ The menu still jumps. (on button.btn)',
  '   ↳ claude 2026-12-15 🟡: Fixed the scroll offset, not seen on a phone.',
  '   ↳ owner 2026-12-16 [not done]:',
  '   ↳ owner 2026-12-16: It still jumps when the list is scrolled.',
  '   ↳ claude 2026-12-17 ✅: Fixed the second cause.',
  '   ↳ owner 2026-12-18 [done]:',
  '2. ✅ Another one.',
  '3. 🟡 [owner: partly] Old style note.',
  '   ↳ claude 2026-12-01: just words, no mark',
].join('\n');

describe('a note is a thread', () => {
  const doc = parseNotes(FILE);
  const [a, b, c] = doc.notes;
  it('shows the latest mark of each side and keeps every step', () => {
    expect(a.mark).toBe('✅'); expect(a.owner).toBe('done'); expect(a.followups).toHaveLength(5);
    expect(a.followups[0]).toMatchObject({ who: 'claude', mark: '🟡', date: '2026-12-15' });
    expect(a.followups[1]).toMatchObject({ who: 'owner', verdict: 'not done' });
    expect(finished(a)).toBe(true);
  });
  it('a new assistant mark sends the owner back to review', () => {
    const t = parseNotes(FILE.split('\n').slice(0, 8).join('\n')); // up to "claude ✅", before the owner's final done
    expect(t.notes[0].mark).toBe('✅'); expect(t.notes[0].owner).toBe('');
    expect(finished(t.notes[0])).toBe(false); expect(stageOf(t.notes[0])).toBe('waiting'); // the assistant says done: that waits for YOUR mark, it does not finish the note
    const u = parseNotes(FILE.split('\n').slice(0, 6).join('\n')); // the owner said not done
    expect(u.notes[0].owner).toBe('not done'); expect(needsReassessing(u.notes[0])).toBe(true);
  });
  it('text after a done reopens it', () => {
    const t = parseNotes(FILE.replace('2. ✅ Another one.', '   ↳ owner 2026-12-19: Actually the cover is wrong too.\n2. ✅ Another one.'));
    expect(t.notes[0].owner).toBe('done'); expect(t.notes[0].reopened).toBe(true);
    expect(finished(t.notes[0])).toBe(false); expect(needsReassessing(t.notes[0])).toBe(true);
    expect(progress(t.notes).finished).toBe(0);
  });
  it('old head-line marks still work and a mark-less reply changes nothing', () => {
    expect(b.mark).toBe('✅'); expect(c.mark).toBe('🟡'); expect(c.owner).toBe('partly');
  });
  it('writes an untouched file back unchanged', () => { expect(writeNotes(doc)).toBe(FILE); });
  it('an owner verdict is appended to the thread, never replacing an older one', () => {
    const r = applyEdits(parseNotes(FILE), { '/albums#2': { owner: 'not done', ownerDate: '2026-12-22' }, '/albums#3': { owner: 'done', ownerDate: '2026-12-22' } });
    const out = writeNotes(r.doc);
    expect(out).toContain('2. ✅ Another one.\n   ↳ owner 2026-12-22 [not done]:');
    expect(out).toContain('3. 🟡 [owner: partly] Old style note.');
    expect(out).toContain('   ↳ owner 2026-12-22 [done]:');
    const again = parseNotes(out);
    expect(again.notes[1].owner).toBe('not done'); expect(again.notes[2].owner).toBe('done');
    expect(again.notes[2].head).toEqual({ mark: '🟡', owner: 'partly' });
  });
  it('refuses a verdict on work the assistant has not claimed', () => {
    const r = applyEdits(parseNotes('## /x\n1. ⬜ Not yet.'), { '/x#1': { owner: 'done', ownerDate: '2026-12-22' } });
    expect(r.refused).toEqual(['/x#1']); expect(writeNotes(r.doc)).toBe('## /x\n1. ⬜ Not yet.');
  });
});

import { viewNotes } from '../src/boardPure.ts';
describe('done folder', () => {
  it('counts unmarked notes as done and verified, keeps explicit verdicts', () => {
    const mk = (owner: string) => ({ key: owner, n: 1, mark: '✅', owner, followups: [], reopened: false }) as never;
    const v = viewNotes(true, [mk(''), mk('not done')]) as { owner: string }[];
    expect(v.map((x) => x.owner)).toEqual(['done', 'not done']);
    expect(viewNotes(false, [mk('')]).map((x) => (x as { owner: string }).owner)).toEqual(['']);
    expect(progress(viewNotes(true, [mk('')]) as never).pctVerified).toBe(100);
  });
});

describe('build tag', () => {
  it('writes and reads the app build next to the owner mark', () => {
    const file = ['## /a', '', '1. ✅ Text', '   ↳ claude 2026-12-22 ✅: done'].join('\n');
    const out = applyEdits(parseNotes(file), { '/a#1': { owner: 'done', ownerDate: '2026-12-22' } }, '2026.12.144');
    const text = writeNotes(out.doc);
    expect(text).toContain('↳ owner 2026-12-22 v2026.12.144 [done]:');
    const back = parseNotes(text).notes[0];
    expect(back.followups.at(-1)).toMatchObject({ who: 'owner', build: '2026.12.144', verdict: 'done' });
  });
});
