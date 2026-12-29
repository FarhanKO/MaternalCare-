import { Baby, HeartHandshake, HeartPulse, Sprout, Trees, type LucideIcon } from 'lucide-react';

/** The stages she can say she is in. */
export type KnownStage = 'planning' | 'pregnant' | 'new-mother' | 'parent' | 'loss';

export const isKnownStage = (s: string): s is KnownStage => s in STAGE_THEME;

/**
 * One colour to a stage, everywhere it is named: the card on her dashboard,
 * the pop-up that asks, and the screen that welcomes her.
 */
export const STAGE_THEME: Record<KnownStage, {
  /** the hero card */
  hero: string;
  /** the welcome screen: the same colour, deep enough at the foot for small white text */
  full: string;
  /** behind the box while the message is read */
  wash: string;
  /** words and lines in this colour on white */
  deep: string;
  mid: string;
  icon: LucideIcon;
}> = {
  planning: {
    hero: 'linear-gradient(148deg, #a78bfa 0%, #8b7bf3 46%, #7c5cf0 100%)',
    full: 'linear-gradient(160deg, #9b85f7 0%, #7457e2 48%, #4b31b3 100%)',
    wash: 'linear-gradient(160deg, #f1eeff 0%, #ddd6fe 100%)', deep: '#5b3fd0', mid: '#8b7bf3', icon: Sprout,
  },
  pregnant: {
    hero: 'linear-gradient(148deg, #ff9db9 0%, #ff7ba6 46%, #f76592 100%)',
    full: 'linear-gradient(160deg, #ff8fb1 0%, #e9517f 48%, #b02357 100%)',
    wash: 'linear-gradient(160deg, #fff1f5 0%, #ffd3e0 100%)', deep: '#c22e63', mid: '#ff7ba6', icon: HeartPulse,
  },
  'new-mother': {
    hero: 'linear-gradient(148deg, #7dd3c0 0%, #4fc3a1 46%, #2fbf9b 100%)',
    full: 'linear-gradient(160deg, #55c7a8 0%, #1f9474 48%, #0e5f4b 100%)',
    wash: 'linear-gradient(160deg, #effcf7 0%, #c4efe1 100%)', deep: '#0f7a5f', mid: '#4fc3a1', icon: Baby,
  },
  parent: {
    hero: 'linear-gradient(148deg, #fbbf6c 0%, #fb9f4c 46%, #fb7534 100%)',
    full: 'linear-gradient(160deg, #fdb45e 0%, #e4672a 48%, #a83c10 100%)',
    wash: 'linear-gradient(160deg, #fff7ec 0%, #ffdcb8 100%)', deep: '#b9480f', mid: '#fb9f4c', icon: Trees,
  },
  // quiet, and unlike the pregnancy card
  loss: {
    hero: 'linear-gradient(148deg, #7f93b8 0%, #647aa3 46%, #52688f 100%)',
    full: 'linear-gradient(160deg, #7f93b8 0%, #52688f 100%)',
    wash: 'linear-gradient(160deg, #eef2f8 0%, #cdd8e8 100%)', deep: '#40557b', mid: '#7f93b8', icon: HeartHandshake,
  },
};
