import { describe, expect, it } from 'vitest';
import { DEFAULT_RECIPE, keepCrumb, keyName, pageKind, parseRecipeSource, validateRecordRecipe } from '../src/recordRecipe.ts';
import { summary } from '../src/recorder.ts';

describe('recording recipe', () => {
  it('keeps only known events, safe attributes and limits', () => {
    const r = validateRecordRecipe({
      version: 3, note: 'look at the rank cards', events: ['pointer', 'keys', 'eval', 'nav'], moveEveryMs: 1, snapEveryMs: 0, maxEvents: 999999, maxSeconds: 5,
      breadcrumbs: ['rank:', 'bad prefix!'],
      watch: [{ id: 'cards', selector: '.vote-card', props: ['opacity', 'BAD', 'transform'], attrs: ['data-flung', 'aria-label', 'onclick', 'aria-pressed'] }, { id: 'Bad Id', selector: 'x' }],
      probes: [{ id: 'buttons', measure: 'count', selector: 'button', pages: ['vote', '../x'] }, { id: 'shape', measure: 'shape', data: 'vote' }, { id: 'evil', measure: 'eval', selector: 'x' }],
    })!;
    expect(r.events).toEqual(['pointer', 'keys', 'nav']);
    expect([r.moveEveryMs, r.snapEveryMs, r.maxEvents, r.maxSeconds]).toEqual([16, 0, 20000, 10]);
    expect(r.breadcrumbs).toEqual(['rank:']);
    expect(r.watch).toEqual([{ id: 'cards', selector: '.vote-card', rect: true, max: 12, props: ['opacity', 'transform'], attrs: ['data-flung', 'aria-pressed'] }]);
    expect(r.probes.map((p) => [p.id, p.pages])).toEqual([['buttons', ['vote']]]);
    expect(validateRecordRecipe({ probes: [] })).toBeNull();
    expect(validateRecordRecipe(DEFAULT_RECIPE)).toEqual(DEFAULT_RECIPE);
  });
  it('records keys by name only', () => {
    expect(keyName('a')).toBe('char');
    expect(keyName('ArrowLeft')).toBe('ArrowLeft');
    expect(keyName(' ')).toBe('Space');
    expect(keyName('é')).toBe('char');
  });
  it('page kinds, breadcrumb filters, recipe sources', () => {
    expect(pageKind('/')).toBe('home');
    expect(pageKind('/settings?tab=app')).toBe('settings');
    expect(keepCrumb({ ...DEFAULT_RECIPE, breadcrumbs: [] }, 'x')).toBe(true);
    expect(keepCrumb({ ...DEFAULT_RECIPE, breadcrumbs: ['rank:'] }, 'swipe:end')).toBe(false);
    expect(parseRecipeSource('TurboNZL/turbofeedback/turbomusic/recording-recipe.json')).toEqual({ owner: 'TurboNZL', repo: 'turbofeedback', path: 'turbomusic/recording-recipe.json' });
    expect(parseRecipeSource('a/b/../c.json')).toBeNull();
    expect(parseRecipeSource('a/b')).toBeNull();
  });
  it('summarises a recording', () => {
    expect(summary({ seconds: 75, events: [{ t: 0, k: 'start' }, { t: 1, k: 'pdown' }, { t: 2, k: 'pdown' }, { t: 3, k: 'app:rank:vote' }], recipe: { version: 2, source: 'x' }, stopped: 'time' }))
      .toBe('1:15 long · 4 events (2 pdown, 1 start, 1 app) · recipe v2 · stopped by the time limit');
  });
});
