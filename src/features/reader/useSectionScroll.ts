import { useEffect, useRef } from 'react';
import type { TextLocation } from '../../domain/types';

const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function absoluteTop(el: Element): number {
  return el.getBoundingClientRect().top + window.scrollY;
}

/** Fraction of `el` scrolled past the top of the viewport. */
export function scrolledFraction(el: Element): number {
  const height = el.getBoundingClientRect().height;
  if (height <= window.innerHeight) return 0;
  return clamp((window.scrollY - absoluteTop(el)) / (height - window.innerHeight * 0.5));
}

export function scrollToFraction(el: Element, offset: number): void {
  const height = el.getBoundingClientRect().height;
  const y = absoluteTop(el) + clamp(offset) * Math.max(0, height - window.innerHeight * 0.5);
  window.scrollTo({ top: offset > 0 ? y : Math.max(0, absoluteTop(el) - 80), behavior: 'instant' });
}

/**
 * Reports the reading position of a single rendered section while the page
 * scrolls (window scrolling, so mobile browser bars collapse naturally).
 */
export function useReportScroll(
  ref: React.RefObject<Element | null>,
  section: number,
  report: (location: TextLocation) => void,
  enabled: boolean,
): void {
  const frame = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    const onScroll = () => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        if (ref.current) report({ section, offset: scrolledFraction(ref.current) });
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame.current);
    };
  }, [ref, section, report, enabled]);
}
