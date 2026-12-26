import { useEffect, useState } from 'react';

export interface Visible { top: number; height: number }

/**
 * What the on-screen keyboard leaves of the screen while someone types, or
 * null. Browsers differ in what they do about it: some shrink the page, some
 * only cover it, so the space left is compared with the most there has been.
 */
export function useKeyboard(on: boolean): Visible | null {
  const [left, setLeft] = useState<Visible | null>(null);
  useEffect(() => {
    const view = window.visualViewport;
    if (!on || !view) { setLeft(null); return undefined; }
    let most = 0;
    let width = 0;
    const look = () => {
      if (Math.abs(view.width - width) > 40) { width = view.width; most = 0; }     // turned on its side
      if (view.scale > 1.05) return;                                               // zoomed in, not typing
      most = Math.max(most, view.height, window.innerHeight);
      const typing = document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement;
      const next = typing && most - view.height > 140 ? { top: Math.round(view.offsetTop), height: Math.round(view.height) } : null;
      setLeft((cur) => (cur?.top === next?.top && cur?.height === next?.height ? cur : next));
    };
    look();
    view.addEventListener('resize', look);
    view.addEventListener('scroll', look);
    return () => { view.removeEventListener('resize', look); view.removeEventListener('scroll', look); };
  }, [on]);
  return left;
}
