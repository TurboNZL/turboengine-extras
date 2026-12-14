/**
 * The window frame the app draws itself (theme-drawn title bar, `.bt-wf`, turboengine window-frame module) exists only in the
 * top window, so the page inside the mini view has none and sits higher than in the screenshot. A copy is put in the same place
 * inside the preview (picture only: its buttons do nothing and it never drags the real window).
 */
const esc = (c: string) => (typeof CSS !== "undefined" && CSS.escape ? CSS.escape(c) : c.replace(/([^\w-])/g, "\\$1"));

export function addFrame(frame: HTMLIFrameElement, top: Document = document): () => void {
  const mine = top.querySelector<HTMLElement>('.bt-wf:not([data-feedback-copy])');
  const parent = mine?.parentElement;
  if (!mine || !parent) return () => undefined;
  const sel = [...parent.classList].map((c) => `.${esc(c)}`).join('') || parent.tagName.toLowerCase();
  let obs: MutationObserver | null = null;
  const place = () => {
    const doc = frame.contentDocument; if (!doc) return false;
    if (doc.querySelector('.bt-wf')) return true;
    const host = doc.querySelector(sel); if (!host) return false;
    const copy = mine.cloneNode(true) as HTMLElement;
    copy.dataset.feedbackCopy = '';
    for (const el of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) { el.style.setProperty('-webkit-app-region', 'no-drag'); el.removeAttribute('id'); }
    copy.style.pointerEvents = 'none';
    host.insertBefore(copy, host.firstChild);
    return true;
  };
  const onLoad = () => {
    obs?.disconnect();
    const doc = frame.contentDocument; if (!doc) return;
    if (place()) return;
    obs = new MutationObserver(() => { if (place()) obs?.disconnect(); });
    obs.observe(doc.documentElement, { childList: true, subtree: true });
    setTimeout(() => obs?.disconnect(), 15000);
  };
  frame.addEventListener('load', onLoad);
  if (frame.contentDocument?.readyState === 'complete') onLoad();
  return () => { frame.removeEventListener('load', onLoad); obs?.disconnect(); };
}
