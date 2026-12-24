/**
 * The plugin's own CSS. The app's utility classes (Tailwind) only exist for what the app itself uses, so the plugin draws with the
 * look's shared classes (btn, input, card) and these `tfb-` rules, which read the look's colour variables.
 */
const css = `
.tfb-muted{color:hsl(var(--muted))}
.tfb-small{font-size:.75rem}
.tfb-stack>*+*{margin-top:.75rem}
.tfb-row{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem}
.tfb-grow{flex:1 1 14rem;min-width:0}
.tfb-label{display:block;font-size:.875rem}
.tfb-label>span{display:block;margin-bottom:.25rem;color:hsl(var(--muted))}
.tfb-full{width:100%}
.tfb-check{display:flex;align-items:flex-start;gap:.5rem;font-size:.875rem}
.tfb-check input{margin-top:.15rem;flex-shrink:0}
.tfb-page{border:1px solid hsl(var(--line));border-radius:var(--radius);padding:.75rem}
.tfb-page h4{flex:1 1 auto;min-width:0;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,monospace;font-size:.875rem}
.tfb-h3{margin:0;font-size:.875rem;font-weight:600}
.tfb-notes{list-style:none;margin:.75rem 0 0;padding:0}
.tfb-notes>li+li{margin-top:.9rem}
.tfb-num{width:1.75rem;flex-shrink:0;font-size:.875rem;font-weight:600;color:hsl(var(--muted));font-variant-numeric:tabular-nums}
.tfb-badge{display:inline-flex;align-items:center;gap:.3rem;padding:.1rem .5rem;border-radius:999px;font-size:.75rem;border:1px solid hsl(var(--line));background:hsl(var(--surface))}
.tfb-badge[data-k="done"]{border-color:hsl(var(--good)/.5)}
.tfb-badge[data-k="part"]{border-color:hsl(var(--warn)/.5)}
.tfb-badge[data-k="re"]{border-color:hsl(var(--bad)/.6);color:hsl(var(--bad))}
.tfb-chip{font-size:.75rem;padding:.15rem .55rem}
.tfb-textarea{width:100%;font-size:.875rem;field-sizing:content;min-height:2.6rem}
.tfb-mono{font-family:ui-monospace,monospace}
.tfb-tight{padding:.25rem .5rem;font-size:.75rem}
.tfb-rec{position:fixed;left:8px;top:8px;z-index:2147482999;display:flex;align-items:center;gap:.5rem;font-size:.75rem}
.tfb-rec-btn{padding:.25rem .5rem;font-size:.75rem}
.tfb-rec-msg{border-radius:6px;background:rgba(0,0,0,.72);color:#fff;padding:.25rem .5rem}
.tfb-mini{position:fixed;z-index:2147482996;right:16px;bottom:16px;width:min(var(--tfb-w,560px),calc(100vw - 24px));max-height:calc(100dvh - 32px);display:flex;flex-direction:column;gap:.5rem;padding:.6rem;border-radius:calc(var(--radius) + 4px);background:hsl(var(--surface));color:hsl(var(--fg));border:1px solid hsl(var(--line));box-shadow:0 14px 48px rgba(0,0,0,.45)}
.tfb-mini[data-size="big"]{--tfb-w:min(1100px,calc(100vw - 24px))}
.tfb-mini header{display:flex;align-items:center;gap:.4rem}
.tfb-mini header .tfb-title{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,monospace;font-size:.8rem}
.tfb-seg{display:inline-flex;gap:2px}
.tfb-seg .btn{padding:.25rem .55rem;font-size:.75rem}
.tfb-stagewrap{flex:0 0 auto;display:flex;justify-content:center}
.tfb-stage{position:relative;overflow:hidden;box-sizing:content-box;flex:0 0 auto;border-radius:calc(var(--radius) * .5);background:hsl(var(--bg));border:1px solid hsl(var(--line))}
.tfb-inner{position:absolute;left:0;top:0;transform-origin:0 0}
.tfb-inner iframe{border:0;display:block;width:100%;height:100%;background:hsl(var(--bg))}
.tfb-layer{position:absolute;inset:0;overflow:hidden}
.tfb-layer img{display:block;width:100%;height:auto}
.tfb-split{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:hsl(var(--accent));box-shadow:0 0 0 1px rgba(0,0,0,.35);pointer-events:none}
.tfb-tag{position:absolute;top:6px;padding:.1rem .45rem;border-radius:6px;font-size:.7rem;background:rgba(0,0,0,.65);color:#fff;pointer-events:none}
.tfb-range{width:100%}
.tfb-progress{display:grid;grid-template-columns:auto minmax(4rem,1fr);gap:.5rem .9rem;align-items:center;font-size:.85rem;line-height:1.4;margin:.6rem 0 .9rem;padding:.7rem .9rem;border-radius:.75rem;background:color-mix(in srgb,currentColor 6%,transparent)}
.tfb-progress>span{white-space:nowrap}
.tfb-progress>.tfb-small{grid-column:1/-1}
.tfb-bar{display:block;height:.5rem;border-radius:999px;background:hsl(var(--line));overflow:hidden}
.tfb-bar>i{display:block;height:100%;background:hsl(var(--accent));border-radius:inherit}
.tfb-bar>i[data-v]{background:hsl(var(--good))}
.tfb-warn{padding:.6rem .75rem;border-radius:calc(var(--radius) * .5);border:1px solid hsl(var(--warn)/.6);background:hsl(var(--warn)/.12);font-size:.875rem}
.tfb-cards{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.6rem}
.tfb-where{flex:1 1 12rem;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.8rem}
.tfb-note-text{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:.9rem;line-height:1.45}
.tfb-pre{white-space:pre-wrap;overflow-wrap:anywhere}
.tfb-follow{list-style:none;margin:0;padding:0 0 0 .75rem;border-left:2px solid hsl(var(--line));display:flex;flex-direction:column;gap:.3rem;font-size:.85rem}
.tfb-follow li[data-pending]{opacity:.85}
.tfb-page[data-edited]{border-color:hsl(var(--accent)/.6)}
.tfb-mini-note{max-height:9rem;overflow:auto;padding:.45rem .6rem;border-radius:calc(var(--radius) * .5);background:hsl(var(--bg)/.6);border:1px solid hsl(var(--line))}
.tfb-mini-note p{margin:0}.tfb-mini-note p+p{margin-top:.25rem}
.tfb-spot{position:absolute;width:calc(34px * var(--s,1));height:calc(34px * var(--s,1));margin:calc(-17px * var(--s,1)) 0 0 calc(-17px * var(--s,1));border-radius:50%;border:calc(3px * var(--s,1)) solid #e5484d;box-shadow:0 0 0 calc(2px * var(--s,1)) rgba(255,255,255,.7);pointer-events:none;animation:tfb-pulse 1.6s ease-in-out infinite}
.tfb-spot-rect{margin:0;border-radius:6px;width:auto;height:auto}
@keyframes tfb-pulse{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){.tfb-spot{animation:none}}
`;

export function ensureStyles() {
  if (document.getElementById('tfb-style')) return;
  const st = document.createElement('style'); st.id = 'tfb-style'; st.textContent = css; document.head.append(st);
}
