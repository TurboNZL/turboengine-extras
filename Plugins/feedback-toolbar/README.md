# Feedback toolbar plugin

For any TurboNZL app that has the turboengine **`plugins`** module (plugin API 2). Download it in the app under **Settings > Plugins** by pasting `TurboNZL/turboengine-extras/Plugins/feedback-toolbar` (TurboMusic lists it under Featured). It starts switched off.

What it does while it is on and **Show the feedback toolbar** is ticked:

- **The toolbar**: pen, pin with a note, select an element, eraser, next page, Send. A session is a draft on the device until sent; Send uploads `notes.md`, `annotations.json` and one screenshot per page to the feedback repository (default `TurboNZL/turbofeedback`), folder `<app>/<YYYY-MM-DD-HHMM>/`. The app's name and folder come from the app (`host.app`).
- **Record** (top-left chip): records pointer and touch events, the app's breadcrumbs (`host.debug`), elements marked `data-debug-watch`, and errors while you reproduce a problem; Stop sends `recording.json` to `<app>/debug-<time>/`.

Its page (Settings > Plugins > Feedback toolbar > Open):

- **Settings**: the toolbar switch, the repository and a fine-grained GitHub token (Contents: read and write on that repository only; it stays on the device).
- **Notes and marks**: every session's numbered notes, newest or oldest first, with Claude's mark (✅ done, 🟡 partly or not confirmed, ⬜ not done, none = not looked at). Claude's marks are read-only here. On a note Claude marked ✅ or 🟡 you can add **your** mark: done, partly done or not actually done (press it again to take it off). The words of a note can still be edited. **Send marks** writes only your changes back.
- **Open page** opens a small window with the page as it is now, drawn with the look, colours, glass, layout, interface size and window size the note was made with (the app's embed mode; your own settings are not changed). If that look or those colours no longer exist, it says so and uses yours. **Screenshot** shows the picture taken when the note was made (your marks are in it). **Compare** puts both on top of each other with a slider; the live page cannot be used while comparing. **Go there** leaves for the real page.

## Owner marks in notes.md

```
3. ✅ [owner: not done] The menu still jumps. (on button.btn)
```

The owner's mark comes right after Claude's, only on ✅ or 🟡 notes. The app never changes Claude's mark, and a coding session never changes the owner's: when an owner's mark disagrees with its own (anything other than ✅ + done or 🟡 + partly), the session looks at that note again and updates **its own** mark. `src/notesDoc.ts` reads and writes the file without changing anything else (an untouched file is written back byte for byte).

## Building

```sh
pnpm install --ignore-workspace
pnpm typecheck && pnpm test
pnpm build        # writes index.js (commit it: the app downloads index.js and plugin.json)
```

`index.js` is one ES module with no imports. React is not bundled: `build.mjs` points every `react` import at `src/react-shim.ts`, which the plugin fills from `host.React` when the app loads it, so the plugin's components use the app's React. `html-to-image` (the screenshots) is bundled. Bump `version` in `plugin.json`, `package.json` and `src/index.tsx` together.

Not checked on real devices from where it was written: the iframe mini view inside the Android app and Electron, and a real upload to GitHub (it was run against a mocked GitHub in jsdom through the app's real downloader).
