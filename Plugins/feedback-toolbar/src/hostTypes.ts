/**
 * The parts of the app's plugin API (turboengine module `plugins`, API 2) this plugin uses. Copied as types only: a plugin
 * cannot import from the app.
 */
import type { ComponentType, ReactNode } from 'react';

export const PLUGIN_API = 2;

export interface PluginContext {
  id: string;
  storage: { get<T>(key: string, fallback: T): T; set(key: string, value: unknown): void };
  toast(text: string): void;
  navigate(to: string): void;
}

export interface HostApp {
  name: string;
  slug: string;
  appearance(): Record<string, string>;
  preview(path: string, look: Record<string, string>): { url: string; notes: string[] };
  embedded: boolean;
  /** A picture of the window as a data address when the app can take one itself (else null); optional. */
  capture?(): Promise<string | null>;
  /** The build of the app the owner is looking at (the release version), when it knows it; stamped on the owner's marks. */
  version?: string;
}

export interface PluginHost {
  api: number;
  React: typeof import('react');
  ReactDOM: typeof import('react-dom');
  app: HostApp;
  debug: { listen(fn: (kind: string, data?: unknown) => void): () => void };
  ui: {
    Section: ComponentType<{ title: string; children: ReactNode }>;
    Select: ComponentType<{ value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }>;
  };
}

export interface TurboPlugin {
  id: string; name: string; description: string; version: string; api: number; author?: string;
  activate?(ctx: PluginContext): void | (() => void);
  Page?: ComponentType<{ ctx: PluginContext }>;
}
