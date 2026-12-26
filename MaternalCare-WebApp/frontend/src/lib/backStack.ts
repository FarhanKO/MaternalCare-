/**
 * What "back" should do before it means leaving the page.
 *
 * Whatever is open on top registers here: a full-screen call shrinks, a photo
 * or the call summary closes. "Back" arrives in two ways, and both end here:
 *
 *   in a browser    the back button, or a slide in from the edge of the
 *                   screen, takes one step of history. While anything is
 *                   registered there is one extra step for it to take.
 *   in the app      Android hands the press to native/AppShell, which asks
 *                   runBack first.
 *
 * One shared step, not one for each thing opened: a photo that replaces the
 * camera would otherwise be removing its step while the next adds another.
 */
type Handler = () => void;
const stack: Handler[] = [];
/** our step is on the history */
let guarded = false;
/** history.back() was asked for and has not happened yet */
let leaving = 0;
let timer = 0;

function settle() {
  timer = 0;
  if (leaving) return;                       // the popstate below comes back here
  if (stack.length && !guarded) {
    guarded = true;
    window.history.pushState({ ...window.history.state, mcBack: true }, '');
  } else if (!stack.length && guarded) {
    guarded = false;
    // gone already if the page itself moved on
    if (!window.history.state?.mcBack) return;
    leaving = window.setTimeout(arrived, 600);
    window.history.back();
  }
}
const later = () => { if (!timer) timer = window.setTimeout(settle, 0); };
function arrived() { window.clearTimeout(leaving); leaving = 0; later(); }

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (leaving) { arrived(); return; }
    if (!guarded || window.history.state?.mcBack) return;
    guarded = false;                         // the browser has taken the step back
    runBack();
    later();
  });
}

/** The newest handler gets the press. Register only while there is something to close. */
export function onBack(handler: Handler) {
  stack.push(handler);
  later();
  return () => {
    const i = stack.lastIndexOf(handler);
    if (i >= 0) stack.splice(i, 1);
    later();
  };
}

/** true when something used the press */
export function runBack() {
  const top = stack[stack.length - 1];
  top?.();
  return Boolean(top);
}
