import { useEffect, useRef, useState, type RefObject } from 'react';
import { isNative } from '@/lib/native';
import { onCallPip, setCallPip } from '@/lib/callPip';
import { useT } from '@/i18n';

type SessionAction = 'enterpictureinpicture' | 'togglemicrophone' | 'togglecamera' | 'hangup';
type CallMediaSession = {
  setActionHandler: (a: SessionAction, fn: (() => void) | null) => void;
  setMicrophoneActive?: (on: boolean) => void;
  setCameraActive?: (on: boolean) => void;
};

async function popOut(el: HTMLVideoElement | null, showing: boolean) {
  if (el && showing && document.pictureInPictureElement !== el) await el.requestPictureInPicture();
}

/**
 * The call over other apps, once this one is left.
 *
 *   the Android app   the app itself becomes the small window, by itself, on
 *                     the way out (lib/callPip). `inside` is true meanwhile.
 *   a browser         only the other person's picture can leave the page.
 *                     Chrome on a computer lets it go by itself when another
 *                     tab is opened; elsewhere a press of the button does it
 *                     (`float`). An iPhone may refuse: then the button goes.
 */
export function useCallPip({ picture, showing, micOn, camOn, onMic, onCam, onEnd }: {
  /** the other person's picture */
  picture: RefObject<HTMLVideoElement>;
  /** and whether it is there to be seen */
  showing: boolean;
  micOn: boolean; camOn: boolean;
  onMic: () => void; onCam: () => void; onEnd: () => void;
}) {
  const { t } = useT();
  const [inside, setInside] = useState(false);
  const [floating, setFloating] = useState(false);
  const [refused, setRefused] = useState(false);
  const latest = useRef({ onMic, onCam, onEnd, showing });
  latest.current = { onMic, onCam, onEnd, showing };

  /* ------------------------------------------------ the Android app */
  const labels = useRef({ mute: '', unmute: '', end: '' });
  labels.current = { mute: t('call.ctl.mute'), unmute: t('call.ctl.unmute'), end: t('call.ctl.end') };
  useEffect(() => { setCallPip({ active: true, muted: !micOn, ...labels.current }); }, [micOn]);
  useEffect(() => {
    const off = onCallPip(setInside, (id) => { if (id === 'mic') latest.current.onMic(); else latest.current.onEnd(); });
    return () => { off(); setCallPip({ active: false }); };
  }, []);

  /* ----------------------------------------------------- a browser */
  const can = !isNative && !refused && typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled);
  const float = async () => {
    if (document.pictureInPictureElement) { await document.exitPictureInPicture().catch(() => {}); return; }
    try { await popOut(picture.current, showing); } catch (err) {
      // not merely "press again": this browser does not do it for a call
      if (err instanceof Error && err.name !== 'NotAllowedError' && err.name !== 'InvalidStateError') setRefused(true);
    }
  };

  useEffect(() => {
    const el = picture.current;
    if (!can || !el) return undefined;
    const enter = () => setFloating(true);
    const leave = () => setFloating(false);
    // back on the page: the call is here again, one of it is enough
    const back = () => {
      if (document.visibilityState === 'visible' && document.pictureInPictureElement === el) void document.exitPictureInPicture().catch(() => {});
    };
    el.addEventListener('enterpictureinpicture', enter);
    el.addEventListener('leavepictureinpicture', leave);
    document.addEventListener('visibilitychange', back);
    return () => {
      el.removeEventListener('enterpictureinpicture', enter);
      el.removeEventListener('leavepictureinpicture', leave);
      document.removeEventListener('visibilitychange', back);
      if (document.pictureInPictureElement === el) void document.exitPictureInPicture().catch(() => {});
    };
  }, [can, picture]);

  /* the floating picture's own buttons, and leaving by itself where that is allowed */
  useEffect(() => {
    const media = (navigator as unknown as { mediaSession?: CallMediaSession }).mediaSession;
    if (isNative || !media) return undefined;
    const handlers: [SessionAction, () => void][] = [
      ['enterpictureinpicture', () => { popOut(picture.current, latest.current.showing).catch(() => { /* it stays on the page */ }); }],
      ['togglemicrophone', () => latest.current.onMic()],
      ['togglecamera', () => latest.current.onCam()],
      ['hangup', () => latest.current.onEnd()],
    ];
    const set = (a: SessionAction, fn: (() => void) | null) => { try { media.setActionHandler(a, fn); } catch { /* not known here */ } };
    handlers.forEach(([a, fn]) => set(a, fn));
    return () => handlers.forEach(([a]) => set(a, null));
  }, [picture]);
  useEffect(() => {
    const media = (navigator as unknown as { mediaSession?: CallMediaSession }).mediaSession;
    try { media?.setMicrophoneActive?.(micOn); media?.setCameraActive?.(camOn); } catch { /* not known here */ }
  }, [micOn, camOn]);

  return { inside, floating, canFloat: can && showing, float };
}
