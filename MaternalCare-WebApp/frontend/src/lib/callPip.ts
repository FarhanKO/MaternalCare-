/**
 * A call that stays on the screen after leaving the app.
 *
 * Android calls it picture-in-picture: the app itself, as a small window over
 * whatever is opened next. The native side (CallPipPlugin.java) does the
 * shrinking; this tells it when there is a call to keep, and tells the call
 * screen when it is inside that window and has to show the call and nothing
 * else. In a browser this file does nothing: components/call/useCallPip has
 * what a page can do.
 */
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isNative } from '@/lib/native';

export interface CallPipState {
  /** there is a call: leaving the app makes it small instead of hiding it */
  active: boolean;
  muted?: boolean;
  /** names of the window's own two buttons, for a screen reader */
  mute?: string;
  unmute?: string;
  end?: string;
}

interface CallPipPlugin {
  set(state: CallPipState): Promise<void>;
  enter(): Promise<{ entered: boolean }>;
  addListener(event: 'pip', fn: (e: { inside: boolean }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'action', fn: (e: { id: 'mic' | 'end' }) => void): Promise<PluginListenerHandle>;
}

const plugin = isNative ? registerPlugin<CallPipPlugin>('CallPip') : null;
let live = false;

/** an app built before this existed has no such plugin: it goes on as it did */
export function setCallPip(state: CallPipState) {
  live = state.active;
  plugin?.set(state).catch(() => {});
}

/** "Back" with nothing left to go back to: true if a call is there to be kept. */
export async function keepCallOnScreen(): Promise<boolean> {
  if (!live || !plugin) return false;
  return plugin.enter().then((r) => r.entered).catch(() => false);
}

export const callIsLive = () => live;

export function onCallPip(pip: (inside: boolean) => void, action: (id: 'mic' | 'end') => void) {
  if (!plugin) return () => {};
  const handles = [
    plugin.addListener('pip', (e) => pip(e.inside)),
    plugin.addListener('action', (e) => action(e.id)),
  ];
  return () => { handles.forEach((h) => { void h.then((x) => x.remove()).catch(() => {}); }); };
}
