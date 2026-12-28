/**
 * One tap, and the phone is calling.
 *
 * Only the Android app can start a call by itself. A website can only hand the
 * number to the phone's dialler, which is what the plain `tel:` link does.
 */
import { registerPlugin } from '@capacitor/core';
import type { MouseEvent } from 'react';
import { platform } from '@/lib/native';

interface DirectCallPlugin {
  /** direct: the call started. Not direct: the dialler opened, for 911 or 999 or without her permission. */
  call(options: { number: string }): Promise<{ direct: boolean }>;
}
const plugin = registerPlugin<DirectCallPlugin>('DirectCall');

/** For the click of a `tel:` link. In a browser the link does its own work. */
export function callDirectly(e: MouseEvent<HTMLAnchorElement>): void {
  if (platform !== 'android') return;
  e.preventDefault();
  const { href } = e.currentTarget;
  // an app installed before this has no such plugin: its dialler opens as before
  plugin.call({ number: href.replace(/^tel:/, '') }).catch(() => { window.location.href = href; });
}
