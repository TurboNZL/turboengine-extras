// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { addFrame } from '../src/frameCopy.ts';

describe('window frame copy', () => {
  it('puts a copy of the app frame at the top of the preview once the page has drawn its layout', async () => {
    document.body.innerHTML = '<div class="flex h-full flex-col"><div class="bt-wf"><span class="bt-wf-title">TurboMusic</span><button class="bt-wf-btn">x</button></div><main></main></div>';
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const stop = addFrame(frame);
    const doc = frame.contentDocument!;
    expect(doc.querySelector('.bt-wf')).toBeNull();
    // the app inside renders a moment later
    doc.body.innerHTML = '<div id="root"></div>';
    doc.getElementById('root')!.innerHTML = '<div class="flex h-full flex-col"><main>page</main></div>';
    await new Promise((r) => setTimeout(r, 10));
    const copy = doc.querySelector<HTMLElement>('.bt-wf');
    expect(copy).not.toBeNull();
    expect(copy!.parentElement!.firstElementChild).toBe(copy);
    expect(copy!.dataset.feedbackCopy).toBe('');
    expect(copy!.style.pointerEvents).toBe('none');
    expect(doc.querySelectorAll('.bt-wf')).toHaveLength(1);
    stop();
  });
  it('does nothing when the app draws no frame', () => {
    document.body.innerHTML = '<main></main>';
    const frame = document.createElement('iframe'); document.body.append(frame);
    addFrame(frame)();
    expect(frame.contentDocument!.querySelector('.bt-wf')).toBeNull();
  });
});
