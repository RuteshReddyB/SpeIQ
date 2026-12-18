'use client';

import { useEffect, useRef } from 'react';

export const DEMO_RESET_EVENT = 'speiq:demo-reset';

export function dispatchDemoReset(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(DEMO_RESET_EVENT));
}

export function useDemoReset(handler: () => void): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const listener = () => handlerRef.current();
    window.addEventListener(DEMO_RESET_EVENT, listener);
    return () => window.removeEventListener(DEMO_RESET_EVENT, listener);
  }, []);
}
