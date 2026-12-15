// @vitest-environment jsdom
import { test, expect } from 'vitest';
import { createFeedback } from '../src/feedback.ts';
// Select on a phone (no hover: tap outlines, a second tap marks) and Discard with nothing to discard closing the toolbar.
test('touch select and discard', () => {
  const ctx = new Proxy({}, { get: () => () => undefined });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  (window as any).matchMedia = (q: string) => ({ matches: q.includes('hover: none') });
  document.body.innerHTML = '<div id="a" style="width:100px;height:50px">A</div>';
  const a = document.getElementById('a')!;
  (document as any).elementFromPoint = () => a;
  a.getBoundingClientRect = () => ({ left: 10, top: 20, width: 100, height: 50 } as DOMRect);
  let closed = 0;
  const f = createFeedback({ app: 'T', settings: () => ({ enabled: true, repo: '', token: '' }), onClose: () => closed++ });
  f.refresh();
  const btn = (l: string) => [...document.querySelectorAll<HTMLButtonElement>('.fb-bar button')].find((b) => b.getAttribute('aria-label') === l)!;
  expect(btn('Select').querySelector('svg')).toBeTruthy();
  btn('Select').click();
  const pe = (type: string, x: number, y: number) => { const e = new Event(type, { bubbles: true, cancelable: true }); Object.assign(e, { pointerType: 'touch', clientX: x, clientY: y }); a.dispatchEvent(e); };
  pe('pointerdown', 30, 30); pe('pointerup', 31, 30);
  expect((document.querySelector('.fb-hl') as HTMLElement).style.display).toBe('block');
  expect(f.session().marks.length).toBe(0);
  pe('pointerdown', 30, 30); pe('pointerup', 30, 30);
  expect(f.session().marks.length).toBe(1);
  btn('Undo').click();
  expect(f.session().marks.length).toBe(0);
  btn('Discard').click();
  expect(closed).toBe(1);
});
