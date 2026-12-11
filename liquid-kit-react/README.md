# liquid-kit-react

An optional **React plugin** for TurboNZL apps: the real components of the liquid-glass kit (github.com/bilalgursen/liquid-glass, MIT, registry at liquidglass.onemorethink.dev) plus small adapters that draw an app's own menus with them. It exists to test whether the kit's own WebGL material and animation look better than the engine's CSS/canvas Liquid Glass.

- `kit/`: the files of the registry item `dropdown-menu` (`glass-dropdown-menu`, `glass-popup`, `glass-layer`, `engine`, `dom-snapshot`), copied verbatim. Fetched from `https://liquidglass.onemorethink.dev/r/dropdown-menu.json`.
- `adapters/`: ours. `KitAddMenu` draws TurboMusic's Add menu with `GlassDropdownMenu`.
- `install.mjs <app/web folder>`: copies both into `<app>/src/kit`. The app also needs `@ui-sdk/core` and `@ui-sdk/react` (`0.1.0-beta.13`).
- Needs React 19 and Tailwind 3.4+ scanning `src/kit`.

In TurboMusic it is switched on in Settings > Appearance ("Try the kit's own menu"). Only the Add menu uses it; everything else stays on the engine.
