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
.tfb-stage{position:relative;overflow:hidden;border-radius:calc(var(--radius) * .5);background:hsl(var(--bg));border:1px solid hsl(var(--line))}
.tfb-inner{position:absolute;left:0;top:0;transform-origin:0 0}
.tfb-inner iframe{border:0;display:block;width:100%;height:100%;background:hsl(var(--bg))}
.tfb-layer{position:absolute;inset:0;overflow:hidden}
.tfb-layer img{display:block;width:100%;height:auto}
.tfb-split{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:hsl(var(--accent));box-shadow:0 0 0 1px rgba(0,0,0,.35);pointer-events:none}
.tfb-tag{position:absolute;top:6px;padding:.1rem .45rem;border-radius:6px;font-size:.7rem;background:rgba(0,0,0,.65);color:#fff;pointer-events:none}
.tfb-range{width:100%}
`;

export function ensureStyles() {
  if (document.getElementById('tfb-style')) return;
  const st = document.createElement('style'); st.id = 'tfb-style'; st.textContent = css; document.head.append(st);
}
