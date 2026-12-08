# turboengine-extras

Extra things for TurboNZL apps that do not belong in the engine itself.

- `themes-more/`: the trusted "More looks" theme pack (see its README). Apps add it with `TurboNZL/turboengine-extras/themes-more/dist`. The pack builder lives in `TurboNZL/turboengine` (`themes/scripts/build-pack.mjs`); CI here rebuilds `dist/` on every push.

This repository must be public for apps to download the pack.
