import * as React from 'react';
import { writeSettings } from './host.ts';
import { useSettings } from './useSettings.ts';

export function SettingsCard() {
  const s = useSettings();
  return <div className="tfb-stack">
    <label className="tfb-check"><input type="checkbox" checked={s.on} onChange={(e) => writeSettings({ on: e.target.checked })} />
      <span>Show the feedback toolbar <span className="tfb-muted">(draw on any page, drop numbered notes, then Send. The session is kept as a draft until you send it.)</span></span></label>
    <label className="tfb-check"><input type="checkbox" checked={s.rec} onChange={(e) => writeSettings({ rec: e.target.checked })} />
      <span>Show the Record button <span className="tfb-muted">(a button on the toolbar that records what the page does while you reproduce a problem; with the drawing tools off, the toolbar shows just this button. Recordings are listed below.)</span></span></label>
    <label className="tfb-label"><span>Repository</span><input className="input tfb-full" value={s.repo} onChange={(e) => writeSettings({ repo: e.target.value.trim() })} placeholder="TurboNZL/turbofeedback" spellCheck={false} autoCapitalize="off" /></label>
    <label className="tfb-label"><span>GitHub token</span><input className="input tfb-full" type="password" autoComplete="off" value={s.token} onChange={(e) => writeSettings({ token: e.target.value.trim() })} placeholder="fine-grained token, Contents: read and write on that repository only" /></label>
    <p className="tfb-small tfb-muted">The token stays on this device. Use one that can only touch the feedback repository.</p>
  </div>;
}
