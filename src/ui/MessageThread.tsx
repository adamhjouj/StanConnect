import { useEffect, useRef, type ReactNode } from 'react';

export function MessageThread({ count, children }: { count: number; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [count]);
  return <div className="thread" role="log" aria-label="Match messages" ref={list} tabIndex={0}>{children}</div>;
}

export function MessageComposer({ children }: { children: ReactNode }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const fitComposer = () => {
      const element = container.current;
      if (element?.contains(document.activeElement) && viewport && element.getBoundingClientRect().bottom > viewport.height + viewport.offsetTop - 10) {
        element.scrollIntoView({ block: 'end' });
      }
    };
    viewport?.addEventListener('resize', fitComposer);
    return () => viewport?.removeEventListener('resize', fitComposer);
  }, []);
  return <div ref={container}>{children}</div>;
}
