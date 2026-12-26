import { motion, type Variants } from 'framer-motion';
import { createContext, useContext, type ReactNode } from 'react';
import { calmRevealVariants, isPhone, revealVariants } from '@/lib/motion';

interface RevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  variants?: Variants;
  once?: boolean;
  as?: 'div' | 'section' | 'li' | 'span';
}

/**
 * Turned on around the signed-in portal. On a phone, everything inside a
 * calm area settles just before it is scrolled to instead of after: a card
 * that is blank until it is already on screen reads as one popping up at
 * random. Wider screens, and the public pages, keep the full reveal.
 */
const CalmContext = createContext(false);

export function CalmReveals({ children }: { children: ReactNode }) {
  return <CalmContext.Provider value={isPhone()}>{children}</CalmContext.Provider>;
}

/**
 * Scroll-reveal wrapper. Content animates in with a blur+fade+rise as it
 * enters the viewport — nothing appears instantly.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  variants,
  once = true,
  as = 'div',
}: RevealProps) {
  const calm = useContext(CalmContext);
  const MotionTag = motion[as];
  return (
    <MotionTag
      className={className}
      variants={variants ?? (calm ? calmRevealVariants : revealVariants)}
      initial="hidden"
      whileInView="visible"
      viewport={{ once, margin: calm ? '0px 0px 240px 0px' : '-80px' }}
      transition={{ delay }}
    >
      {children}
    </MotionTag>
  );
}
