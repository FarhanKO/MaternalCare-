/**
 * What "back" should do before it means leaving the page.
 *
 * A full-screen call registers here so that the phone's back button shrinks
 * it instead of closing the app (native/AppShell asks runBack first).
 */
type Handler = () => boolean;
const stack: Handler[] = [];

/** The newest handler is asked first; it answers true when it used the press. */
export function onBack(handler: Handler) {
  stack.push(handler);
  return () => {
    const i = stack.lastIndexOf(handler);
    if (i >= 0) stack.splice(i, 1);
  };
}

export const runBack = () => stack.slice().reverse().some((h) => h());
