# Feedback toolbar plugin

For any TurboNZL app that has the turboengine **`plugins`** module (plugin API 2). Download it in the app under **Settings > Plugins** by pasting `TurboNZL/turboengine-extras/Plugins/feedback-toolbar` (TurboMusic lists it under Featured). It starts switched off.

Two switches on its page (Settings > Plugins > Feedback toolbar > Open):

- **Show the feedback toolbar**: pen, pin with a note, select an element, eraser, next page, Send. A session is a draft on the device until sent; Send uploads `notes.md`, `annotations.json` and one screenshot per page to the feedback repository (default `TurboNZL/turbofeedback`), folder `<app>/<YYYY-MM-DD-HHMM>/`. The app's name and folder come from the app (`host.app`).
The toolbar sits in the browser's top layer (above every dialog, popup and overlay of the app; raised again when the app opens a new one). If a switch is on but the toolbar is not running (after downloading a new version the old copy stops and the new one only starts when the plugin is switched off and on, or the app restarts), the page says so.

- **Show the Record button**: a **Record** button on the same toolbar (with the drawing tools off, the toolbar shows just this button). It records what the page does while you reproduce a problem and, on Stop, sends `recording.json` to `<app>/debug-<time>/`. A recording that cannot be sent stays on the device.

## Recordings and their recipe

What a recording records is set by a **recipe**, a JSON file a coding session can change without any app update (the same idea as TurboViewer's diagnostics reports, turboengine module `diagnostics-recipe`, whose probes a recipe may also carry). It is read from `<feedback repo>/<app>/recording-recipe.json` (another `Owner/Repo/path.json` can be set on the page) each time a recording starts and with **Update what recordings record**; if it cannot be read, the last good copy is used, and with no file at all the built-in recipe (`DEFAULT_RECIPE` in `src/recordRecipe.ts`).

```json
{
  "version": 2,
  "note": "Why this recipe: what the next recording should show.",
  "events": ["pointer", "touch", "click", "keys", "scroll", "nav", "visibility", "errors", "breadcrumbs", "resize"],
  "moveEveryMs": 60, "snapEveryMs": 1000, "maxEvents": 4000, "maxSeconds": 600,
  "breadcrumbs": ["rank:", "swipe:"],
  "watch": [{ "id": "cards", "selector": "[data-debug-watch]", "props": ["opacity", "transform"], "attrs": ["data-flung"], "rect": true, "max": 12 }],
  "probes": [{ "id": "buttons", "measure": "count", "selector": "button", "pages": ["vote"] }]
}
```

`events` picks what is logged; `watch` describes elements around every press and in each snapshot (box, computed styles, `data-*`/`aria-pressed`-type attributes with short token values only); `breadcrumbs` filters the app's own `dbg()` calls by prefix; `probes` are the diagnostics recipe's checks (`count`, `tags`, `attrNames`, `srcHost`, `rect`, `style`), run at the start, on every page change and with each snapshot (`pages` = the first part of the path, `home` for `/`). Everything is validated: unknown fields are dropped, numbers clamped. A recipe is data, never code, and nothing recorded carries page text (elements are `tag#id.class`, a typed letter is just `char`).

The page lists recordings kept on this device (Send, Download, Delete, a note) and those in the feedback repository (Details, a note saved into the file, Download, Delete).

## Notes and marks: every note is a thread

One card per note, newest or oldest session first. A note stays open until you mark it **done with no follow-up text**; marks are never overwritten, each one is a new step in the thread and the older ones stay (with the screenshot taken when the note was raised).

- **Claude** works on a note and adds a follow-up that carries its new mark: ✅ done, 🟡 partly done, ⬜ not done (three marks only: partly always means it is not confirmed). The card shows the latest one; the thread lists them all. Claude never gets an "irrelevant" mark.
- **You** review it against the live page and the screenshot and give a verdict: done, partly done, not done, or **irrelevant** (it stopped being an issue; only you can say that, and it works on any note). A verdict is another step in the thread, so you can change your mind by giving a new one. **Send marks** writes your new verdicts and follow-ups.
- If it is not resolved, Claude adds a **new** mark after more work and the card waits for your review again. You can also **Add a follow-up** with more words at any time; text after a "done" opens the thread again.
- Every note is in exactly one stage, and the **Show** list is those stages: **Waiting for your mark** (the default: Claude says done or partly done and you have not judged it), **In progress** (Claude has not looked at it, says not done, or you said partly / not actually done / wrote more after done), **Finished** (your latest verdict is done with no text after it, or irrelevant: an irrelevant note is closed, so it counts as finished) and **All**. Only you finish a note; Claude's ✅ never does. A note that is not finished is somebody's turn: waiting ones are yours, in-progress ones are Claude's (a note you marked partly or not done is Claude's work, not yours). The bars above the cards say so: **done by Claude** (nothing left for Claude) and **marked by you** (nothing left for you), with the counts underneath. A session in which every note is finished is not listed at all (and `done/` folders are never read), so the board only holds sessions with something left to do. Every mark is written the same way everywhere: ✅ Done, 🟡 Partly done, ⬜ Not done (yours also 🚫 Irrelevant). The top of the page shows the plugin version and the app build your marks are stamped with.

**Open page** opens a small window with the note at the top and the page as it is now, drawn with the look, colours, glass, layout, interface size and window size the note was made with (the app's embed mode; your own settings are not changed), with a ring where the note was left. If the app draws its own window frame, a copy of it is put on the preview so it lines up with the screenshot. If that look or those colours no longer exist, it says so and uses yours. **Screenshot** shows the picture taken when the note was made. **Compare** puts both on top of each other with a slider; the live page cannot be used while comparing. **Go there** leaves for the real page.

## In notes.md

```
3. ⬜ The menu still jumps. (on button.btn)
   ↳ claude 2026-12-15 🟡: Fixed the scroll offset, not seen on a phone.
   ↳ owner 2026-12-16 [not done]:
   ↳ owner 2026-12-16: It still jumps when the list is scrolled.
   ↳ claude 2026-12-17 ✅: Fixed the second cause.
   ↳ owner 2026-12-18 [done]:
```

A follow-up is an indented `↳ owner|claude YYYY-MM-DD` line; a Claude follow-up may carry a mark (`✅ 🟡 ⬜`) and an owner follow-up a verdict (`[done]`, `[partly]`, `[not done]`, `[irrelevant]`) before the colon; more lines of one follow-up are indented further. The note shows the latest Claude mark, and your latest verdict unless Claude has marked it again since (then it is waiting for your review). The head line's own mark and `[owner: done]` (older files) read as the first steps and are written back unchanged. **For the assistant:** do not start a new session of notes for your own work; reply inside the owner's notes with a `↳ claude <date> <mark>:` line, and when your latest mark differs from the owner's verdict (a "not done", or "partly" on a ✅) reassess that note, do the work and add a NEW mark; never edit or remove the owner's lines. `src/notesDoc.ts` reads and writes the file without changing anything else (an untouched file is written back byte for byte).

## Building

```sh
pnpm install --ignore-workspace
pnpm typecheck && pnpm test
pnpm build        # writes index.js (commit it: the app downloads index.js and plugin.json)
```

`index.js` is one ES module with no imports. React is not bundled: `build.mjs` points every `react` import at `src/react-shim.ts`, which the plugin fills from `host.React` when the app loads it, so the plugin's components use the app's React. `html-to-image` (the screenshots) is bundled. Bump `version` in `plugin.json`, `package.json` and `src/index.tsx` together.

Not checked on real devices from where it was written: the iframe mini view inside the Android app and Electron, the copied window frame (jsdom does not load iframes), real recordings on a phone, and real uploads to GitHub (everything else was run against a mocked GitHub in jsdom through the app's real downloader).
