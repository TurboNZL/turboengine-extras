# turboengine-extras

Extra things for TurboNZL apps that do not belong in the engine itself.

- `themes-more/`: the trusted "More looks" theme pack (see its README). Apps add it with `TurboNZL/turboengine-extras/themes-more/dist`. The pack builder lives in `TurboNZL/turboengine` (`themes/scripts/build-pack.mjs`); CI here rebuilds `dist/` on every push.
- `Plugins/`: downloadable plugins for apps that have the turboengine `plugins` module. App-agnostic plugins go in `Plugins/<name>` (for example `Plugins/feedback-toolbar`), plugins for one app in `Plugins/<app>/<name>` (for example `Plugins/turbomusic/spotify`). Each folder holds `plugin.json` and a built `index.js`; apps download them from Settings > Plugins (`Author/Repo/Folder`). Nothing here is pre-installed in any app.

This repository must be public for apps to download the pack and the plugins without a token.
