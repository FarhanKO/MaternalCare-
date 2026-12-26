/**
 * The code for each portal, loaded on demand.
 *
 * Shared by the routes (App.tsx) and the sign-in form, which loads the right
 * one before it leaves: the form then stays on screen until the portal can
 * replace it, instead of being swapped for a loading screen half-way.
 */
export const loadPortal = {
  mother: () => import('@/pages/Mother'),
  clinician: () => import('@/pages/Doctor'),
  admin: () => import('@/pages/Admin'),
};
