'use client';

// One line of text sized to the width of its box, such as a footer wordmark
// set as wide as the page. A size in `vw` cannot know how long the words are:
// a long name runs past the edge and is cut off, or wraps mid-name, and a
// short one leaves a gap. The server sends a size estimated from the letter
// count; the browser then measures the line and sets the size that fills the
// box, again whenever the box changes width or the fonts arrive.
//
// Usage: <FitText className="font-display uppercase leading-none">{brandName}</FitText>
// The className styles the box (font, colour, tracking, line height); the
// size is FitText's. It fills its parent's width, so the parent needs one: a
// block, a grid cell or a flex child that stretches, not an inline-flex or
// absolute box that shrinks to its content. Wrap it in your own element for
// a tag other than <span>.
import { useEffect, useRef, type HTMLAttributes } from 'react';

// Average advance of a letter in em across display faces. The estimate only
// has to be close: the measurement corrects it before the box is seen in most
// pages, since a wordmark sits in the footer.
const LETTER_EM = 0.6;
// The size the line is first measured at.
const PROBE_PX = 100;
// A box with no width of its own (in a shrink-to-fit parent) is 0 wide under
// `container-type`, which would size the text to 0: it keeps this floor, and
// the measurement leaves it, so the text is never invisible.
const MIN_REM = 0.75;

export function FitText({
  children,
  className = '',
  ...rest
}: Omit<HTMLAttributes<HTMLSpanElement>, 'children'> & { children: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const line = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const outer = box.current;
    const inner = line.current;
    if (!outer || !inner) return;
    const fit = () => {
      const style = getComputedStyle(outer);
      const room =
        outer.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      if (room <= 0) return;
      // Both widths as drawn, so a scale on an ancestor cancels out; the
      // content box's share of the box's width takes its padding off.
      const available =
        (outer.getBoundingClientRect().width * room) / outer.clientWidth;
      // Glyph widths are rounded per size, so a line is not exactly
      // proportional to its size: a second measurement at the first answer
      // corrects the few pixels a large size would otherwise run over.
      let size = PROBE_PX;
      for (let pass = 0; pass < 2; pass++) {
        inner.style.fontSize = `${size}px`;
        const width = inner.getBoundingClientRect().width;
        if (width <= 0) return;
        // Rounded down so a sub-pixel remainder never pushes the line past the edge.
        size = Math.floor((size * available * 10) / width) / 10;
      }
      inner.style.fontSize = `${size}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(outer);
    let mounted = true;
    void document.fonts.ready.then(() => {
      if (mounted) fit();
    });
    return () => {
      mounted = false;
      observer.disconnect();
    };
  }, [children]);

  const estimate = 100 / (Math.max(children.length, 1) * LETTER_EM);
  return (
    <span
      ref={box}
      {...rest}
      className={`block w-full [container-type:inline-size] ${className}`}
    >
      <span
        ref={line}
        className="inline-block whitespace-nowrap"
        style={{ fontSize: `max(${MIN_REM}rem, ${estimate.toFixed(2)}cqw)` }}
      >
        {children}
      </span>
    </span>
  );
}
