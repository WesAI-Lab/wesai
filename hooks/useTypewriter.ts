import { useState, useEffect, useRef } from 'react';

const STREAM_TICK_MS = 55;

/**
 * Smoothly reveals streaming text in calm word/phrase chunks rather than
 * re-parsing the entire markdown tree character-by-character at 60fps.
 */
export const useTypewriter = (content: string, isStreaming: boolean) => {
  const [displayedContent, setDisplayedContent] = useState(content);
  const contentRef = useRef(content);

  useEffect(() => {
    contentRef.current = content;
  }, [content]);

  useEffect(() => {
    // Snap immediately when not streaming
    if (!isStreaming) {
      setDisplayedContent(content);
      return;
    }

    const timer = window.setInterval(() => {
      setDisplayedContent((prev) => {
        const target = contentRef.current;
        if (prev.length >= target.length) {
          return prev.length > target.length ? target : prev;
        }

        const remaining = target.length - prev.length;
        // Reveal in smooth proportional chunks (minimum ~18 chars, capped cleanly)
        let step = Math.max(18, Math.ceil(remaining / 4));
        step = Math.min(step, 240);

        let nextEnd = Math.min(target.length, prev.length + step);

        // Snap forward to the nearest whitespace boundary when close so words stay intact
        if (nextEnd < target.length) {
          const lookahead = target.slice(nextEnd, Math.min(target.length, nextEnd + 16));
          const wsOffset = lookahead.search(/\s/);
          if (wsOffset !== -1) {
            nextEnd += wsOffset + 1;
          }
        }

        return target.slice(0, nextEnd);
      });
    }, STREAM_TICK_MS);

    return () => window.clearInterval(timer);
  }, [isStreaming, content]);

  return displayedContent;
};